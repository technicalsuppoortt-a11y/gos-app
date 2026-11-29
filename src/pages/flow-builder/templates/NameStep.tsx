import { useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import { translateText } from '../../../i18n/display'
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
  const [name, setName] = useState(suggested)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const hasSteps = Object.keys(graph.nodes).length > 0 || graph.triggers.length > 0

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const clean = name.trim().slice(0, 120)
    if (!clean) { setError(translateText('Give the automation a name.')); return }
    setBusy(true); setError('')
    try { await onDone(clean) } catch (err) { setError((err as Error).message || translateText('Save failed')); setBusy(false) }
  }

  return (
    <div className="fbt-overlay" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose() }}>
      <div className="fbt-dialog fbt-ai fbt-name" role="dialog" aria-modal="true" aria-labelledby="fbt-name-title">
        <header className="fbt-head">
          <span className="fbc-tile"><Check size={16} /></span>
          <div>
            <small className="fbt-step">{translateText('Last step')}</small>
            <h2 id="fbt-name-title">{translateText('Name your automation')}</h2>
            <p>{translateText('It is saved to your workspace now. Until then it stays a draft in this browser.')}</p>
          </div>
          <button type="button" className="fbc-icon-btn" aria-label={translateText('Close')} onClick={onClose} disabled={busy}><X size={18} /></button>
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
      </div>
    </div>
  )
}
