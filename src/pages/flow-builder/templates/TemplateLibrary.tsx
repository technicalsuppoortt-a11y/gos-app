import React, { useEffect, useMemo, useState } from 'react'
import { ArrowRight, CalendarDays, FilePlus2, Headphones, LayoutGrid, RefreshCw, Search, Sparkles, Tag, UserPlus, X } from 'lucide-react'
import { FacebookIcon, InstagramIcon, MessengerIcon, WhatsAppIcon } from '../../inbox/ChannelIcons'
import { formatDisplayMessage, translateText, useUILanguage } from '../../../i18n/display'
import type { Graph } from '../types'
import { stepLook, triggerTitle } from '../canvas/icons'
import { Outline } from './Outline'
import { useFlowTemplates } from './library'
import type { FlowTemplate, Lang } from './builtIn'
import './templates.css'

const SOURCE_LABEL: Record<FlowTemplate['source'], string> = { 'built-in': 'upklick', catalog: 'Platform', admin: 'Your team' }

/** "Choose a template": search and categories on the left, cards in the middle, a preview of the picked one. */
/** Categories as on the Create Automation design. Channel ones match nothing until templates carry a channel. */
type Cat = { key: string; icon: React.ReactNode; match: (category: string) => boolean; channel?: boolean }
const PURPOSE: Record<string, string> = { 'Follow-Up': 'Retention', 'Lead Generation': 'Lead capture', 'Booking & Appointments': 'Bookings', 'Sales & Offers': 'Sales', 'Customer Support': 'Support' }
const CATS: Cat[] = [
  { key: 'All Templates', icon: <LayoutGrid size={18} />, match: () => true },
  { key: 'Instagram', icon: <InstagramIcon size={20} />, match: () => false, channel: true },
  { key: 'Messenger', icon: <MessengerIcon size={20} />, match: () => false, channel: true },
  { key: 'WhatsApp', icon: <WhatsAppIcon size={20} />, match: () => false, channel: true },
  { key: 'Ads (Facebook & Instagram)', icon: <FacebookIcon size={20} />, match: () => false, channel: true },
  { key: 'Follow-Up', icon: <RefreshCw size={18} />, match: c => c === PURPOSE['Follow-Up'] },
  { key: 'Lead Generation', icon: <UserPlus size={18} />, match: c => c === PURPOSE['Lead Generation'] },
  { key: 'Booking & Appointments', icon: <CalendarDays size={18} />, match: c => c === PURPOSE['Booking & Appointments'] },
  { key: 'Sales & Offers', icon: <Tag size={18} />, match: c => c === PURPOSE['Sales & Offers'] },
  { key: 'Customer Support', icon: <Headphones size={18} />, match: c => c === PURPOSE['Customer Support'] },
]

export function TemplateLibrary({ onUse, onClose, onScratch, onAI }: { onUse: (name: string, graph: Graph) => Promise<void>; onClose: () => void; onScratch?: () => void; onAI?: () => void }) {
  const lang: Lang = useUILanguage().startsWith('ar') ? 'ar' : 'en'
  const { templates } = useFlowTemplates()
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('All Templates')
  const [picked, setPicked] = useState<FlowTemplate | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  // Categories on templates that the design list doesn't name stay reachable under their own name.
  const cats = useMemo<Cat[]>(() => {
    const known = new Set(Object.values(PURPOSE))
    const extra = Array.from(new Set(templates.map(t => t.category))).filter(c => !known.has(c))
    return [...CATS, ...extra.map(c => ({ key: c, icon: <LayoutGrid size={18} />, match: (x: string) => x === c }))]
  }, [templates])
  const cat = cats.find(c => c.key === category) ?? cats[0]
  const s = q.trim().toLowerCase()
  const list = templates.filter(t => cat.match(t.category) &&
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
          <div><h2 id="fbt-library-title">{translateText(onScratch ? 'Create Automation' : 'Choose a template')}</h2><p>{translateText(onScratch ? 'Choose how you want to start building your automation.' : 'Start from a ready flow, then change anything in the builder.')}</p></div>
          <button type="button" className="fbc-icon-btn" aria-label={translateText('Close')} onClick={onClose} disabled={busy}><X size={18} /></button>
        </header>
        {(onScratch || onAI) && (
          <div className="fbt-starts-row">
            {onScratch && <button type="button" className="fbt-start" onClick={onScratch}><span><FilePlus2 size={20} /></span><b>{translateText('Start from scratch')}</b><small>{translateText('Build your automation step by step.')}</small></button>}
            <button type="button" className="fbt-start is-on" aria-pressed="true"><span><LayoutGrid size={20} /></span><b>{translateText('Use a template')}</b><small>{translateText('Start with a ready-made template.')}</small></button>
            {onAI && <button type="button" className="fbt-start" onClick={onAI}><span><Sparkles size={20} /></span><b>{translateText('Create with AI')}</b><small>{translateText('Describe it and let AI build it.')}</small></button>}
          </div>
        )}
        <div className="fbt-body">
          <nav className="fbt-cats" aria-label={translateText('Categories')}>
            <label className="fbc-search fbt-search"><Search size={16} aria-hidden="true" /><input value={q} onChange={e => setQ(e.target.value)} placeholder={translateText('Search templates')} aria-label={translateText('Search templates')} dir="auto" /></label>
            <h3 className="fbt-cats-title">{translateText('Template Categories')}</h3>
            {cats.map((c, i) => (
              <button key={c.key} type="button" className={i === 5 ? 'fbt-cat-sep' : undefined} aria-current={category === c.key ? 'true' : undefined} onClick={() => setCategory(c.key)}>
                <span className="fbt-cat-name"><span className="fbt-cat-ic" aria-hidden="true">{c.icon}</span>{translateText(c.key)}</span><small>{templates.filter(t => c.match(t.category)).length}</small>
              </button>
            ))}
          </nav>
          <div className="fbt-grid" role="list">
            {list.map(t => (
              <article key={t.id} role="listitem" className={`fbt-card${current?.id === t.id ? ' is-selected' : ''}`}>
                <button type="button" className="fbt-card-main" onClick={() => setPicked(t)} aria-pressed={current?.id === t.id}>
                  <span className="fbt-icons" aria-hidden="true">{Object.values(t.graph[lang].nodes).slice(0, 5).map((n, i) => { const { Icon } = stepLook(n); return <span key={i} className="fbt-tile"><Icon size={14} /></span> })}</span>
                  <b dir="auto">{t.name[lang]}</b>
                  <span className="fbt-go" aria-hidden="true"><ArrowRight size={14} /></span>
                  <span className="fbt-desc" dir="auto">{t.description[lang]}</span>
                  <span className="fbt-meta">
                    <span className="fbt-tag">{translateText(t.category)}</span>
                    <span>{formatDisplayMessage('{{0}} steps', Object.keys(t.graph[lang].nodes).length)}</span>
                    <span>{translateText(SOURCE_LABEL[t.source])}</span>
                  </span>
                </button>
              </article>
            ))}
            {!list.length && <p className="fb-muted fbt-empty">{translateText(cat.channel && !s ? 'No templates for this channel yet.' : 'No templates match your search.')}</p>}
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
