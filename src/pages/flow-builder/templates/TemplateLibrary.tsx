import React, { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, CalendarDays, FilePlus2, Headphones, LayoutGrid, RefreshCw, Search, Sparkles, Tag, UserPlus, X } from 'lucide-react'
import { FacebookIcon, InstagramIcon, MessengerIcon, WhatsAppIcon } from '../../inbox/ChannelIcons'
import { formatDisplayMessage, translateText, uiDirection, useUILanguage } from '../../../i18n/display'
import type { Graph } from '../types'
import { stepLook, triggerTitle } from '../canvas/icons'
import { Outline } from './Outline'
import { useFlowTemplates } from './library'
import type { FlowTemplate, Lang } from './builtIn'
import './templates.css'
import { useTemplatePurchase } from '../../admin/TemplateCheckout'
import { TemplatePriceBadge } from '../../admin/TemplatePriceControls'

const SOURCE_LABEL: Record<FlowTemplate['source'], string> = { 'built-in': 'upklick', catalog: 'Platform', admin: 'Your team' }

/** "Choose a template": search and categories on the left, cards in the middle, a preview of the picked one. */
type Cat = { key: string; icon: React.ReactNode; match: (template: FlowTemplate) => boolean; channel?: boolean }

function normCat(value: string): string {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

const PURPOSE_ALIASES: Record<string, string[]> = {
  'Follow-Up': ['retention', 'follow up', 'followup', 'nurture'],
  'Lead Generation': ['lead capture', 'lead generation', 'leads', 'capture'],
  'Booking & Appointments': ['bookings', 'booking', 'booking appointments', 'appointments'],
  'Sales & Offers': ['sales', 'sales offers', 'offers', 'commerce'],
  'Customer Support': ['support', 'customer support', 'service', 'help'],
}

function templateNodeTypes(template: FlowTemplate): Set<string> {
  const nodes = Object.values(template.graph?.en?.nodes ?? {})
  return new Set(nodes.map(n => String(n?.type || '')))
}

function matchesPurpose(template: FlowTemplate, purposeKey: string): boolean {
  const norm = normCat(template.category)
  const aliases = PURPOSE_ALIASES[purposeKey] ?? [normCat(purposeKey)]
  return aliases.includes(norm)
}

function matchesChannel(template: FlowTemplate, channel: 'whatsapp' | 'instagram' | 'messenger' | 'ads'): boolean {
  const types = templateNodeTypes(template)
  const hasInteractiveChat = types.has('send_message') || types.has('question') || types.has('ai_agent')
  const hasWhatsAppTemplate = types.has('send_template')
  if (channel === 'whatsapp') return hasWhatsAppTemplate || hasInteractiveChat
  if (channel === 'instagram' || channel === 'messenger') return hasInteractiveChat && !hasWhatsAppTemplate
  if (channel === 'ads') {
    const norm = normCat(template.category)
    return norm === 'lead capture' || norm === 'lead generation' || norm === 'sales'
  }
  return false
}

const CATS: Cat[] = [
  { key: 'All Templates', icon: <LayoutGrid size={18} />, match: () => true },
  { key: 'Instagram', icon: <InstagramIcon size={20} />, match: t => matchesChannel(t, 'instagram'), channel: true },
  { key: 'Messenger', icon: <MessengerIcon size={20} />, match: t => matchesChannel(t, 'messenger'), channel: true },
  { key: 'WhatsApp', icon: <WhatsAppIcon size={20} />, match: t => matchesChannel(t, 'whatsapp'), channel: true },
  { key: 'Ads (Facebook & Instagram)', icon: <FacebookIcon size={20} />, match: t => matchesChannel(t, 'ads'), channel: true },
  { key: 'Follow-Up', icon: <RefreshCw size={18} />, match: t => matchesPurpose(t, 'Follow-Up') },
  { key: 'Lead Generation', icon: <UserPlus size={18} />, match: t => matchesPurpose(t, 'Lead Generation') },
  { key: 'Booking & Appointments', icon: <CalendarDays size={18} />, match: t => matchesPurpose(t, 'Booking & Appointments') },
  { key: 'Sales & Offers', icon: <Tag size={18} />, match: t => matchesPurpose(t, 'Sales & Offers') },
  { key: 'Customer Support', icon: <Headphones size={18} />, match: t => matchesPurpose(t, 'Customer Support') },
]

export function TemplateLibrary({ onUse, onClose, onScratch, onAI }: { onUse: (name: string, graph: Graph) => Promise<void>; onClose: () => void; onScratch?: () => void; onAI?: () => void }) {
  const purchase = useTemplatePurchase()
  const lang: Lang = useUILanguage().startsWith('ar') ? 'ar' : 'en'
  const dir = uiDirection()
  const reduced = !!useReducedMotion()
  const { templates } = useFlowTemplates()
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('All Templates')
  const [picked, setPicked] = useState<FlowTemplate | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy && !document.querySelector('dialog[open]')) onClose() }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [busy, onClose])

  // Categories on templates that the design list doesn't name stay reachable under their own name.
  const cats = useMemo<Cat[]>(() => {
    const known = new Set(Object.values(PURPOSE_ALIASES).flat())
    const extra = Array.from(new Set(templates.map(t => t.category))).filter(c => c && !known.has(normCat(c)))
    return [...CATS, ...extra.map(c => ({ key: c, icon: <LayoutGrid size={18} />, match: (tpl: FlowTemplate) => normCat(tpl.category) === normCat(c) }))]
  }, [templates])
  const cat = cats.find(c => c.key === category) ?? cats[0]
  const s = q.trim().toLowerCase()
  const list = templates.filter(t => cat.match(t) &&
    (!s || [t.name.en, t.name.ar, t.description.en, t.description.ar].some(x => x.toLowerCase().includes(s))))
  const current = picked && templates.find(t => t.id === picked.id) || null

  const use = async (t: FlowTemplate) => {
    if (t.templatePurchase) await purchase.choose(t.templatePurchase, () => installConfirmed(t))
    else await installConfirmed(t)
  }
  const installConfirmed = async (t: FlowTemplate) => {
    setBusy(true); setError('')
    try { await onUse(t.name[lang], t.graph[lang]) } catch (e) { setError((e as Error).message); setBusy(false); return false }
  }

  if (typeof document === 'undefined') return null

  return createPortal(
    <>{purchase.checkout}<motion.div
      className="fb-root fbt-overlay"
      dir={dir}
      initial={reduced ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduced ? 0 : 0.18 }}
      onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose() }}
    >
      <motion.div
        className="fbt-dialog fbt-library"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fbt-library-title"
        initial={reduced ? false : { opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: reduced ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
      >
        <header className="fbt-head">
          <div><h2 id="fbt-library-title">{translateText(onScratch ? 'Create Automation' : 'Choose a template')}</h2><p>{translateText(onScratch ? 'Choose how you want to start building your automation.' : 'Start from a ready flow, then change anything in the builder.')}</p></div>
          <button type="button" className="fbc-icon-btn fbt-close-btn" aria-label={translateText('Close')} onClick={onClose} disabled={busy}><X size={18} /></button>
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
                <span className="fbt-cat-name"><span className="fbt-cat-ic" aria-hidden="true">{c.icon}</span>{translateText(c.key)}</span><small>{templates.filter(t => c.match(t)).length}</small>
              </button>
            ))}
          </nav>
          <div className="fbt-grid" role="list">
            {list.map(t => (
              <article key={t.id} role="listitem" className={`fbt-card${current?.id === t.id ? ' is-selected' : ''}`}>
                <button type="button" className="fbt-card-main" onClick={() => setPicked(t)} aria-pressed={current?.id === t.id}>
                  <span className="fbt-icons" aria-hidden="true">{Object.values(t.graph[lang].nodes).slice(0, 5).map((n, i) => { const { Icon } = stepLook(n); return <span key={i} className="fbt-tile"><Icon size={14} /></span> })}</span>
                  <b dir="auto">{t.name[lang]}</b>
                  <TemplatePriceBadge value={t.templatePurchase}/>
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
                <TemplatePriceBadge value={current.templatePurchase}/>
                <p className="fb-muted" dir="auto">{current.description[lang]}</p>
                <p className="fbt-starts">{translateText('Starts when')}: <b>{current.graph[lang].triggers.map(t => translateText(triggerTitle(t))).join(' · ')}</b></p>
                <div className="fbt-outline-box"><Outline graph={current.graph[lang]} /></div>
                {error && <p className="fb-error" role="alert">{error}</p>}
                <button type="button" className="fb-btn fb-btn-primary" disabled={busy} onClick={() => use(current)}>{busy ? translateText('Creating…') : translateText('Use template')}</button>
                <p className="fb-muted fbt-note">{translateText('You get your own draft copy. Nothing runs until you publish it.')}</p>
              </>
            ) : (
              <div className="fbt-preview-empty">
                <span className="fbt-preview-empty-ic" aria-hidden="true"><LayoutGrid size={22} /></span>
                <p className="fb-muted">{translateText('Pick a template to see its steps.')}</p>
              </div>
            )}
          </aside>
        </div>
      </motion.div>
    </motion.div></>,
    document.body
  )
}
