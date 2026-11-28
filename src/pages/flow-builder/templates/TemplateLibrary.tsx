import { useEffect, useMemo, useState } from 'react'
import { Search, X } from 'lucide-react'
import { formatDisplayMessage, translateText, useUILanguage } from '../../../i18n/display'
import type { Graph } from '../types'
import { stepLook, triggerTitle } from '../canvas/icons'
import { Outline } from './Outline'
import { useFlowTemplates } from './library'
import type { FlowTemplate, Lang } from './builtIn'
import './templates.css'

const SOURCE_LABEL: Record<FlowTemplate['source'], string> = { 'built-in': 'upklick', catalog: 'Platform', admin: 'Your team' }

/** "Choose a template": search and categories on the left, cards in the middle, a preview of the picked one. */
export function TemplateLibrary({ onUse, onClose }: { onUse: (name: string, graph: Graph) => Promise<void>; onClose: () => void }) {
  const lang: Lang = useUILanguage().startsWith('ar') ? 'ar' : 'en'
  const { templates } = useFlowTemplates()
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('All')
  const [picked, setPicked] = useState<FlowTemplate | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  const categories = useMemo(() => ['All', ...Array.from(new Set(templates.map(t => t.category)))], [templates])
  const s = q.trim().toLowerCase()
  const list = templates.filter(t => (category === 'All' || t.category === category) &&
    (!s || [t.name.en, t.name.ar, t.description.en, t.description.ar].some(x => x.toLowerCase().includes(s))))
  const current = picked && templates.find(t => t.id === picked.id) || null

  const use = async (t: FlowTemplate) => {
    setBusy(true); setError('')
    try { await onUse(t.name[lang], t.graph[lang]) } catch (e) { setError((e as Error).message); setBusy(false) }
  }

  return (
    <div className="fbt-overlay" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose() }}>
      <div className="fbt-dialog fbt-library" role="dialog" aria-modal="true" aria-labelledby="fbt-library-title">
        <header className="fbt-head">
          <div><h2 id="fbt-library-title">{translateText('Choose a template')}</h2><p>{translateText('Start from a ready flow, then change anything in the builder.')}</p></div>
          <button type="button" className="fbc-icon-btn" aria-label={translateText('Close')} onClick={onClose} disabled={busy}><X size={18} /></button>
        </header>
        <div className="fbt-body">
          <nav className="fbt-cats" aria-label={translateText('Categories')}>
            <label className="fbc-search fbt-search"><Search size={16} aria-hidden="true" /><input value={q} onChange={e => setQ(e.target.value)} placeholder={translateText('Search templates')} aria-label={translateText('Search templates')} dir="auto" /></label>
            {categories.map(c => (
              <button key={c} type="button" aria-current={category === c ? 'true' : undefined} onClick={() => setCategory(c)}>
                <span>{translateText(c)}</span><small>{c === 'All' ? templates.length : templates.filter(t => t.category === c).length}</small>
              </button>
            ))}
          </nav>
          <div className="fbt-grid" role="list">
            {list.map(t => (
              <article key={t.id} role="listitem" className={`fbt-card${current?.id === t.id ? ' is-selected' : ''}`}>
                <button type="button" className="fbt-card-main" onClick={() => setPicked(t)} aria-pressed={current?.id === t.id}>
                  <span className="fbt-icons" aria-hidden="true">{Object.values(t.graph[lang].nodes).slice(0, 5).map((n, i) => { const { Icon } = stepLook(n); return <span key={i} className="fbt-tile"><Icon size={14} /></span> })}</span>
                  <b dir="auto">{t.name[lang]}</b>
                  <span className="fbt-desc" dir="auto">{t.description[lang]}</span>
                  <span className="fbt-meta">
                    <span className="fbt-tag">{translateText(t.category)}</span>
                    <span>{formatDisplayMessage('{{0}} steps', Object.keys(t.graph[lang].nodes).length)}</span>
                    <span>{translateText(SOURCE_LABEL[t.source])}</span>
                  </span>
                </button>
              </article>
            ))}
            {!list.length && <p className="fb-muted fbt-empty">{translateText('No templates match your search.')}</p>}
          </div>
          <aside className="fbt-preview" aria-label={translateText('Template preview')}>
            {current ? (
              <>
                <h3 dir="auto">{current.name[lang]}</h3>
                <p className="fb-muted" dir="auto">{current.description[lang]}</p>
                <p className="fbt-starts">{translateText('Starts when')}: <b>{current.graph[lang].triggers.map(t => translateText(triggerTitle(t))).join(' · ')}</b></p>
                <div className="fbt-outline-box"><Outline graph={current.graph[lang]} /></div>
                {error && <p className="fb-error" role="alert">{error}</p>}
                <button type="button" className="fb-btn fb-btn-primary" disabled={busy} onClick={() => use(current)}>{busy ? translateText('Creating…') : translateText('Use template')}</button>
                <p className="fb-muted fbt-note">{translateText('You get your own draft copy. Nothing runs until you publish it.')}</p>
              </>
            ) : <p className="fb-muted fbt-empty">{translateText('Pick a template to see its steps.')}</p>}
          </aside>
        </div>
      </div>
    </div>
  )
}
