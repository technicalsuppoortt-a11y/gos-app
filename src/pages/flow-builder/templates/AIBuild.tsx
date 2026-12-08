import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { Sparkles, X } from 'lucide-react'
import { api } from '../api'
import { translateText, uiDirection, useUILanguage } from '../../../i18n/display'
import type { Graph } from '../types'
import { cleanGraph, withCoordinates } from '../canvas/tree'
import { Outline } from './Outline'
import './templates.css'

const IDEAS = [
  'Welcome new leads and ask for their phone number',
  'Remind contacts a day before their booking',
  'Follow up twice when a lead stops replying',
  'Ask for a review after a visit',
]
const CHANNELS = ['Any channel', 'Messenger', 'Instagram', 'WhatsApp']

/** "Build with AI": describe the automation, get a draft flow, review its steps, open it in the builder. */
export function AIBuild({ onUse, onClose }: { onUse: (name: string, graph: Graph) => Promise<void>; onClose: () => void }) {
  const language = useUILanguage().startsWith('ar') ? 'ar' : 'en'
  const dir = uiDirection()
  const reduced = !!useReducedMotion()
  const [prompt, setPrompt] = useState('')
  const [channel, setChannel] = useState(CHANNELS[0])
  const [state, setState] = useState<'idle' | 'thinking' | 'opening'>('idle')
  const [draft, setDraft] = useState<{ name: string; graph: Graph } | null>(null)
  const [error, setError] = useState('')
  const busy = state !== 'idle'

  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose() }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [busy, onClose])

  const generate = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!prompt.trim()) return
    setState('thinking'); setError('')
    try {
      const out = await api.aiDraft({ prompt: prompt.trim(), channel: channel === CHANNELS[0] ? '' : channel, language })
      const graph = cleanGraph(out?.graph)
      if (!graph || !Object.keys(graph.nodes).length) throw new Error(translateText('The AI did not return a usable flow. Try describing it in more detail.'))
      setDraft({ name: String(out.name || '').slice(0, 120) || translateText('New automation'), graph: withCoordinates(graph) })
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : translateText('Draft generation is temporarily unavailable.'))
    } finally {
      setState('idle')
    }
  }

  const open = async () => {
    if (!draft) return
    setState('opening'); setError('')
    try { await onUse(draft.name, draft.graph) } catch (err) { setError((err as Error).message); setState('idle') }
  }

  if (typeof document === 'undefined') return null

  return createPortal(
    <motion.div
      className="fb-root fbt-overlay"
      dir={dir}
      initial={reduced ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduced ? 0 : 0.18 }}
      onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose() }}
    >
      <motion.div
        className="fbt-dialog fbt-ai"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fbt-ai-title"
        initial={reduced ? false : { opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: reduced ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
      >
        <header className="fbt-head">
          <span className="fbc-tile"><Sparkles size={16} /></span>
          <div><h2 id="fbt-ai-title">{translateText('Build with AI')}</h2><p>{translateText('Describe what should happen. You review the draft before anything runs.')}</p></div>
          <button type="button" className="fbc-icon-btn fbt-close-btn" aria-label={translateText('Close')} onClick={onClose} disabled={busy}><X size={18} /></button>
        </header>
        <div className="fbt-ai-body">
          {!draft ? (
            <form className="fbt-ai-form" onSubmit={generate}>
              <label htmlFor="fbt-ai-prompt">{translateText('What should this automation do?')}</label>
              <textarea id="fbt-ai-prompt" rows={5} dir="auto" value={prompt} onChange={e => setPrompt(e.target.value)} maxLength={1200}
                placeholder={translateText('Example: when someone asks about prices, ask for their budget, label them “qualified” and tell my team.')} />
              <div className="fbt-ideas" role="group" aria-label={translateText('Ideas')}>
                {IDEAS.map(i => <button key={i} type="button" onClick={() => setPrompt(translateText(i))}>{translateText(i)}</button>)}
              </div>
              <label htmlFor="fbt-ai-channel">{translateText('Channel')}</label>
              <select id="fbt-ai-channel" value={channel} onChange={e => setChannel(e.target.value)}>
                {CHANNELS.map(c => <option key={c} value={c}>{translateText(c)}</option>)}
              </select>
              {error && <p className="fb-error" role="alert">{error}</p>}
              <div className="fbt-actions">
                <span className="fb-muted">{translateText('Uses AI credits.')}</span>
                <button type="button" className="fb-btn fb-btn-secondary" onClick={onClose} disabled={busy}>{translateText('Cancel')}</button>
                <button type="submit" className="fb-btn fb-btn-primary" disabled={busy || !prompt.trim()}><Sparkles size={14} />{state === 'thinking' ? translateText('Building…') : translateText('Build draft')}</button>
              </div>
            </form>
          ) : (
            <div className="fbt-ai-form">
              <label htmlFor="fbt-ai-name">{translateText('Automation name')}</label>
              <input id="fbt-ai-name" dir="auto" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
              <p className="fbt-starts">{translateText('Draft steps')}</p>
              <div className="fbt-outline-box"><Outline graph={draft.graph} /></div>
              {error && <p className="fb-error" role="alert">{error}</p>}
              <div className="fbt-actions">
                <span className="fb-muted">{translateText('Check every message before you publish.')}</span>
                <button type="button" className="fb-btn fb-btn-secondary" onClick={() => setDraft(null)} disabled={busy}>{translateText('Change description')}</button>
                <button type="button" className="fb-btn fb-btn-primary" onClick={open} disabled={busy || !draft.name.trim()}>{state === 'opening' ? translateText('Creating…') : translateText('Open in builder')}</button>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>,
    document.body
  )
}
