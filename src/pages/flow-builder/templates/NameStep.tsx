import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, X } from 'lucide-react'
import { translateText, uiDirection, useUILanguage } from '../../../i18n/display'
import type { Graph } from '../types'
import { Outline } from './Outline'
import './templates.css'

/** What the person was doing when the automation had to be saved: saving, publishing or testing it. */
export type NameIntent = 'save' | 'publish' | 'test'

const ACTION: Record<NameIntent, string> = { save: 'Save automation', publish: 'Save and publish', test: 'Save and test' }

/** The last step of a new automation: give it a name; it is saved to the workspace only now. */
export function NameStep({ intent, suggested, graph, onDone, onClose }: {
  intent: NameIntent
  suggested: string
  graph: Graph
  onDone: (name: string) => Promise<void>
  onClose: () => void
}) {
  useUILanguage()
  const dir = uiDirection()
  const reduced = !!useReducedMotion()
  const [name, setName] = useState(suggested)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const hasSteps = Object.keys(graph.nodes).length > 0 || graph.triggers.length > 0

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

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const clean = name.trim().slice(0, 120)
    if (!clean) { setError(translateText('Give the automation a name.')); return }
    setBusy(true); setError('')
    try { await onDone(clean) } catch (err) { setError((err as Error).message || translateText('Save failed')); setBusy(false) }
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
        className="fbt-dialog fbt-ai fbt-name"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fbt-name-title"
        initial={reduced ? false : { opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: reduced ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
      >
        <header className="fbt-head">
          <span className="fbc-tile"><Check size={16} /></span>
          <div>
            <small className="fbt-step">{translateText('Last step')}</small>
            <h2 id="fbt-name-title">{translateText('Name your automation')}</h2>
            <p>{translateText('It is saved to your workspace now. Until then it stays a draft in this browser.')}</p>
          </div>
          <button type="button" className="fbc-icon-btn fbt-close-btn" aria-label={translateText('Close')} onClick={onClose} disabled={busy}><X size={18} /></button>
        </header>
        <form className="fbt-ai-body fbt-ai-form" onSubmit={submit}>
          <label htmlFor="fbt-name-input">{translateText('Automation name')}</label>
          <input id="fbt-name-input" dir="auto" autoFocus maxLength={120} value={name} onChange={e => setName(e.target.value)}
            placeholder={translateText('Example: Reply to price questions')} />
          {hasSteps && (
            <>
              <label>{translateText('What it does')}</label>
              <div className="fbt-outline-box fbt-name-outline"><Outline graph={graph} /></div>
            </>
          )}
          {error && <p className="fb-error" role="alert">{error}</p>}
          <div className="fbt-actions">
            <span />
            <button type="button" className="fb-btn fb-btn-secondary" onClick={onClose} disabled={busy}>{translateText('Back to editing')}</button>
            <button type="submit" className="fb-btn fb-btn-primary" disabled={busy}>{busy ? translateText('Saving…') : translateText(ACTION[intent])}</button>
          </div>
        </form>
      </motion.div>
    </motion.div>,
    document.body
  )
}
