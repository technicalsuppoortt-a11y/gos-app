import { AutomationLoading } from '../AutomationLoading'
import React from 'react'
import { createPortal } from 'react-dom'
import { motion, useReducedMotion } from 'framer-motion'
import {
  AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Circle, CloudCheck, Copy, ExternalLink, FileText, Heading, Image as ImageIcon,
  LayoutGrid, Link2, MousePointerClick, PanelBottom, Phone, Plus, RefreshCw, Reply, Search, Send, Trash2, Video, X,
} from 'lucide-react'
import { uiDirection, useUILanguage, translateText as t } from '../../i18n/display'
import { showToast } from '../../utils/toast'
import { api as channelApi, isChannelLinked, type Channel } from '../flow-builder/api'
import { useWorkspaceAccess } from '../settings/useModuleAccess'
import { templatesApi, type TemplateButtonDraft, type TemplateCategory, type TemplateDraft, type WaTemplate } from './api'
import { deleteDraft, listDrafts, newDraft, saveDraft, type ButtonRow, type HeaderKind, type Section, type TemplateWorkDraft } from './drafts'
import { Select } from '../../components/ui/Select'
import { AutomationPagination } from '../automation-hub/AutomationPagination'
import '../campaigns/campaigns.css'
import './templates.css'

/** Automation & Campaign › Templates: WhatsApp message templates managed on Meta. */

type Filter = 'all' | 'approved' | 'review' | 'rejected' | 'drafts'

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
const statusGroup = (s: string): Exclude<Filter, 'all' | 'drafts'> | 'other' => {
  const v = s.toUpperCase()
  if (v === 'APPROVED') return 'approved'
  if (v === 'PENDING' || v === 'IN_APPEAL') return 'review'
  if (v === 'REJECTED') return 'rejected'
  return 'other'
}
const STATUS_LABEL: Record<string, string> = {
  APPROVED: 'Approved', PENDING: 'In review', IN_APPEAL: 'In review', REJECTED: 'Rejected', PAUSED: 'Paused',
  DISABLED: 'Disabled', PENDING_DELETION: 'Deleting', DELETED: 'Deleted', LIMIT_EXCEEDED: 'Limit reached',
}
const CATEGORY_LABEL: Record<string, string> = { MARKETING: 'Marketing', UTILITY: 'Utility', AUTHENTICATION: 'Authentication' }
const LANGUAGES: [string, string][] = [
  ['ar', 'Arabic (ar)'], ['ar_EG', 'Arabic (Egypt)'], ['ar_SA', 'Arabic (Saudi Arabia)'], ['ar_AE', 'Arabic (UAE)'],
  ['en', 'English'], ['en_US', 'English (US)'], ['en_GB', 'English (UK)'], ['fr', 'French'], ['tr', 'Turkish'],
]
const languageName = (code: string) => LANGUAGES.find(([c]) => c === code)?.[1] ?? code
const bodyOf = (tpl: WaTemplate) => tpl.components.find(c => c.type.toUpperCase() === 'BODY')?.text ?? ''
const varNumbers = (text: string) => [...new Set((text.match(/\{\{(\d+)\}\}/g) ?? []).map(v => Number(v.slice(2, -2))))].sort((a, b) => a - b)
const scopeOf = (channel: Channel) => channel.external_id ?? 'whatsapp'
const timeAgo = (at: number) => {
  const min = Math.round((Date.now() - at) / 60000)
  if (min < 1) return t('Just now')
  if (min < 60) return `${min} ${t('min ago')}`
  const h = Math.round(min / 60)
  return h < 24 ? `${h} ${t('h ago')}` : new Date(at).toLocaleDateString()
}

function WhatsAppMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="wt-wa-mark">
      <circle cx="12" cy="12" r="12" fill="#25D366" />
      <path d="M12 5.2a6.8 6.8 0 0 0-5.9 10.2l-.9 3.3 3.4-.9A6.8 6.8 0 1 0 12 5.2z" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M10 9c-.1-.3-.3-.3-.5-.3h-.4c-.2 0-.4.1-.6.3-.2.2-.7.7-.7 1.7s.7 2 .8 2.1c.1.1 1.4 2.3 3.6 3.1 1.8.7 2.1.6 2.5.5.4-.1 1.3-.5 1.4-1 .2-.5.2-.9.1-1l-.4-.3-1.4-.7c-.2-.1-.4-.1-.5.1l-.6.8c-.1.1-.2.2-.4.1-.2-.1-.9-.4-1.7-1.1-.6-.6-1.1-1.3-1.2-1.5-.1-.2 0-.3.1-.4l.3-.4.2-.4v-.3L10 9z" fill="#fff" />
    </svg>
  )
}

export function WaTemplatesTab() {
  useUILanguage()
  const { isViewer, canWrite } = useWorkspaceAccess()
  const readOnly = isViewer || !canWrite('follow-up')
  const [draft, setDraft] = React.useState<TemplateWorkDraft | null>(null)
  const [channel, setChannel] = React.useState<Channel | null | undefined>(undefined)

  React.useEffect(() => {
    channelApi.channels().then(list => setChannel(list.find(c => c.channel === 'whatsapp' && isChannelLinked(c)) ?? null)).catch(() => setChannel(null))
  }, [])

  if (readOnly) {
    return (
      <div className="cp-root">
        <section className="module-access-message" role="status">
          <h1>{t('Read-only access')}</h1>
          <p>{t('Viewers have read-only access and cannot create or edit WhatsApp templates.')}</p>
        </section>
      </div>
    )
  }

  if (channel === undefined) return <div className="cp-root"><AutomationLoading label={t('Loading…')} /></div>
  if (!channel) return (
    <div className="cp-root"><div className="cp-card wt-empty">
      <span className="wt-empty-icon"><Link2 size={22} aria-hidden="true" /></span>
      <h3>{t('Connect WhatsApp first')}</h3>
      <p className="cp-muted">{t('Templates belong to your WhatsApp Business number. Connect it to create and manage them here.')}</p>
      <a className="cp-btn cp-btn-primary" href="/dashboard/settings/integrations">{t('Connect WhatsApp')}</a>
    </div></div>
  )
  const scope = scopeOf(channel)
  return draft
    ? <TemplateEditor key={draft.id} scope={scope} initial={draft} onClose={() => setDraft(null)} />
    : <TemplateList channel={channel} scope={scope} onOpen={setDraft} />
}

function TemplateList({ channel, scope, onOpen }: { channel: Channel; scope: string; onOpen: (draft: TemplateWorkDraft) => void }) {
  const [items, setItems] = React.useState<WaTemplate[] | null>(null)
  const [drafts, setDrafts] = React.useState<TemplateWorkDraft[]>(() => listDrafts(scope))
  const [error, setError] = React.useState('')
  const [filter, setFilter] = React.useState<Filter>('all')
  const [category, setCategory] = React.useState('')
  const [query, setQuery] = React.useState('')
  const [page, setPage] = React.useState(1)
  const [pageSize, setPageSize] = React.useState(10)
  const [deleting, setDeleting] = React.useState<WaTemplate | null>(null)
  const [busy, setBusy] = React.useState(false)

  const load = React.useCallback((refresh = false) => {
    setError('')
    templatesApi.list(refresh).then(setItems).catch(e => { setItems([]); setError(errorText(e)) })
  }, [])
  React.useEffect(() => { load() }, [load])

  const all = items ?? []
  const q = query.trim().toLowerCase()
  const count = (f: Filter) => (f === 'all' ? all.length + drafts.length : f === 'drafts' ? drafts.length : all.filter(x => statusGroup(x.status) === f).length)
  const shown = filter === 'drafts' ? [] : all.filter(x => (filter === 'all' || statusGroup(x.status) === filter)
    && (!category || x.category.toUpperCase() === category)
    && (!q || x.name.toLowerCase().includes(q) || bodyOf(x).toLowerCase().includes(q)))
  const shownDrafts = filter === 'all' || filter === 'drafts'
    ? drafts.filter(d => (!category || d.category === category) && (!q || d.name.toLowerCase().includes(q) || d.body.toLowerCase().includes(q)))
    : []

  // Page the combined directory so saved templates and browser drafts share one range.
  const total = shownDrafts.length + shown.length
  const currentPage = Math.min(page, Math.max(1, Math.ceil(total / pageSize)))
  const first = (currentPage - 1) * pageSize
  const last = first + pageSize
  const pageDrafts = shownDrafts.slice(first, last)
  const pageTemplates = shown.slice(Math.max(0, first - shownDrafts.length), Math.max(0, last - shownDrafts.length))

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      await templatesApi.remove(deleting.name)
      setItems(list => (list ?? []).filter(x => x.name !== deleting.name))
      showToast.success(t('Template deleted'))
      setDeleting(null)
    } catch (e) { showToast.error(errorText(e)) } finally { setBusy(false) }
  }
  const removeDraft = (id: string) => { deleteDraft(scope, id); setDrafts(listDrafts(scope)) }

  return (
    <div className="cp-root cp-stack">
      <div className="wt-list-head">
        <div className="wt-list-title">
          <h2>{t('Message templates')}</h2>
          <p className="cp-muted">{t('Meta-approved messages you can send to customers any time, even after the 24-hour window closes.')}</p>
          <p className="wt-wa-note"><WhatsAppMark />{t('These templates are for WhatsApp Business messages only')}</p>
        </div>
        <div className="cp-row cp-wrap">
          <span className="cp-muted cp-small" dir="ltr">{channel.name ?? channel.external_id ?? t('WhatsApp')}</span>
          <button type="button" className="cp-btn" onClick={() => { setItems(null); load(true) }}><RefreshCw size={16} aria-hidden="true" />{t('Sync with Meta')}</button>
          <button type="button" className="cp-btn cp-btn-primary" onClick={() => onOpen(newDraft())}><Plus size={16} aria-hidden="true" />{t('New template')}</button>
        </div>
      </div>

      {error && <p className="cp-error" role="alert">{error}</p>}

      <section className="cp-card cp-flush">
        <div className="wt-tabs" role="tablist" aria-label={t('Filter by status')}>
          {(['all', 'approved', 'review', 'rejected', 'drafts'] as Filter[]).map(f => (
            <button key={f} type="button" role="tab" aria-selected={filter === f} className={filter === f ? 'is-active' : ''} onClick={() => { setFilter(f); setPage(1) }}>
              {t({ all: 'All', approved: 'Approved', review: 'In review', rejected: 'Rejected', drafts: 'Drafts' }[f])}
              <span className="wt-count">{count(f)}</span>
            </button>
          ))}
        </div>
        <div className="wt-toolbar">
          <label className="wt-search">
            <Search size={16} aria-hidden="true" />
            <input type="search" value={query} onChange={e => { setQuery(e.target.value); setPage(1) }} placeholder={t('Search by template name')} aria-label={t('Search templates')} />
          </label>
          <Select className="au-select wt-category-select" aria-label={t('Category')} value={category} onChange={value => { setCategory(value); setPage(1) }}
            options={[{ value: '', label: t('All categories') }, ...Object.entries(CATEGORY_LABEL).map(([value, label]) => ({ value, label: t(label) }))]} />
        </div>

        {items === null ? <AutomationLoading label={t('Loading templates…')} />
          : all.length === 0 && drafts.length === 0 && !error ? (
            <div className="wt-empty">
              <span className="wt-empty-icon"><LayoutGrid size={22} aria-hidden="true" /></span>
              <h3>{t('No templates yet')}</h3>
              <p className="cp-muted">{t('Create your first template. Meta usually reviews it within minutes, then you can use it in a campaign.')}</p>
              <button type="button" className="cp-btn cp-btn-primary" onClick={() => onOpen(newDraft())}>{t('New template')}</button>
            </div>
          ) : (
            <div className="cp-table-wrap">
              <table className="cp-table wt-directory-table">
                <thead><tr><th scope="col">{t('Template')}</th><th scope="col">{t('Category')}</th><th scope="col">{t('Language')}</th><th scope="col">{t('Status')}</th><th scope="col">{t('Actions')}</th></tr></thead>
                <tbody className="au-result-enter" key={[currentPage, pageSize, filter, category, query].join('|')}>
                  {pageDrafts.map(d => (
                    <tr key={d.id}>
                      <td data-label={t('Template')}>
                        <div className="wt-name">
                          <button type="button" className="cp-row-link" onClick={() => onOpen(d)}>{d.name ? <span dir="ltr">{d.name}</span> : t('Untitled template')}</button>
                          <span className="cp-muted wt-body" dir="auto">{d.body}</span>
                          <span className="cp-muted cp-small">{t('Saved automatically')} · {timeAgo(d.updatedAt)}</span>
                        </div>
                      </td>
                      <td data-label={t('Category')}>{d.name ? <span className="wt-tag">{t(CATEGORY_LABEL[d.category])}</span> : <span className="cp-muted">{t('Not set yet')}</span>}</td>
                      <td data-label={t('Language')}>{d.name ? t(languageName(d.language)) : <span className="cp-muted">{t('Not set yet')}</span>}</td>
                      <td data-label={t('Status')}><span className="wt-pill wt-pill-draft">{t('Draft')}</span></td>
                      <td data-label={t('Actions')} className="cp-end wt-actions">
                        <button type="button" className="cp-btn wt-continue" onClick={() => onOpen(d)}>{t('Continue')}</button>
                        <button type="button" className="cp-btn cp-btn-ghost cp-danger" aria-label={t('Delete draft')} title={t('Delete draft')} onClick={() => removeDraft(d.id)}><Trash2 size={16} aria-hidden="true" /></button>
                      </td>
                    </tr>
                  ))}
                  {pageTemplates.map(x => (
                    <tr key={`${x.name}-${x.language}`}>
                      <td data-label={t('Template')}>
                        <div className="wt-name">
                          <div className="wt-template-identity"><span className="au-row-symbol" aria-hidden="true"><FileText size={17} /></span><code dir="ltr">{x.name}</code></div>
                          <span className="cp-muted wt-body" dir="auto">{bodyOf(x)}</span>
                          {statusGroup(x.status) === 'rejected' && x.rejected_reason && (
                            <span className="wt-reason"><AlertCircle size={14} aria-hidden="true" />{t('Meta:')} {x.rejected_reason}</span>
                          )}
                        </div>
                      </td>
                      <td data-label={t('Category')}><span className="wt-tag">{t(CATEGORY_LABEL[x.category.toUpperCase()] ?? x.category)}</span></td>
                      <td data-label={t('Language')}>{t(languageName(x.language))} <span className="cp-muted cp-small" dir="ltr">{x.language}</span></td>
                      <td data-label={t('Status')}><span className={`wt-pill wt-pill-${statusGroup(x.status)}`}>{t(STATUS_LABEL[x.status.toUpperCase()] ?? x.status)}</span></td>
                      <td data-label={t('Actions')} className="cp-end wt-actions">
                        <button type="button" className="cp-btn cp-btn-ghost" aria-label={t('Duplicate template')} title={t('Duplicate template')} onClick={() => onOpen(newDraft(x))}><Copy size={16} aria-hidden="true" /></button>
                        <button type="button" className="cp-btn cp-btn-ghost cp-danger" aria-label={t('Delete template')} title={t('Delete template')} onClick={() => setDeleting(x)}><Trash2 size={16} aria-hidden="true" /></button>
                      </td>
                    </tr>
                  ))}
                  {shown.length === 0 && shownDrafts.length === 0 && <tr><td colSpan={5} className="cp-center cp-muted">{t('No templates match.')}</td></tr>}
                </tbody>
              </table>
            </div>
          )}
      </section>

      {items !== null && (all.length > 0 || drafts.length > 0) && <AutomationPagination total={total} page={currentPage} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1) }} />}

      {deleting && typeof document !== 'undefined' && createPortal(
        <div className="cp-root wt-backdrop" dir={uiDirection()} onClick={() => !busy && setDeleting(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="wt-del-title" className="cp-card wt-dialog" onClick={e => e.stopPropagation()}>
            <h3 id="wt-del-title">{t('Delete')} “<span dir="ltr">{deleting.name}</span>”?</h3>
            <p className="cp-muted">{t('It will be deleted from Meta in every language. You can’t reuse this name for 30 days, and scheduled campaigns using it will stop.')}</p>
            <div className="cp-row wt-dialog-actions">
              <button type="button" className="cp-btn" disabled={busy} onClick={() => setDeleting(null)}>{t('Cancel')}</button>
              <button type="button" className="cp-btn wt-btn-danger" disabled={busy} onClick={() => void remove()}>{busy ? t('Deleting…') : t('Delete template')}</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}

const SECTION_META: Record<Section, { title: string; en: string; desc: string; Icon: typeof Heading }> = {
  header: { title: 'Message header', en: 'Header', desc: 'A title line or a media file shown at the top of the message.', Icon: Heading },
  body: { title: 'Message text', en: 'Body', desc: 'The main content. Use variables for the customer name, the appointment and anything that changes.', Icon: FileText },
  footer: { title: 'Message footer', en: 'Footer', desc: 'A short note under the message, like how to unsubscribe.', Icon: PanelBottom },
  buttons: { title: 'Buttons', en: 'Buttons', desc: 'Quick replies the customer taps, or links and call numbers.', Icon: MousePointerClick },
}
const HEADER_KINDS: { kind: HeaderKind; label: string; Icon: typeof Heading }[] = [
  { kind: 'TEXT', label: 'Text', Icon: Heading }, { kind: 'IMAGE', label: 'Image', Icon: ImageIcon },
  { kind: 'VIDEO', label: 'Video', Icon: Video }, { kind: 'DOCUMENT', label: 'Document', Icon: FileText },
]
const MEDIA_RULE: Record<string, string> = { IMAGE: 'JPG or PNG, up to 5 MB', VIDEO: 'MP4, up to 16 MB', DOCUMENT: 'PDF, up to 100 MB' }

/** Fits the editor to the space left under it, so the page itself never scrolls. */
function useFitHeight<T extends HTMLElement>() {
  const ref = React.useRef<T>(null)
  const [height, setHeight] = React.useState<number>()
  React.useLayoutEffect(() => {
    const fit = () => { const el = ref.current; if (el) setHeight(Math.max(520, window.innerHeight - el.getBoundingClientRect().top - 16)) }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])
  return [ref, height] as const
}

function TemplateEditor({ scope, initial, onClose }: { scope: string; initial: TemplateWorkDraft; onClose: () => void }) {
  const [d, setD] = React.useState(initial)
  const [sel, setSel] = React.useState<Section>('body')
  const [mode, setMode] = React.useState<'sample' | 'raw'>('sample')
  const [saved, setSaved] = React.useState(true)
  const [finalStep, setFinalStep] = React.useState(false)
  const bodyRef = React.useRef<HTMLTextAreaElement>(null)
  const latest = React.useRef(d)
  const touched = React.useRef(false)
  const [fitRef, fitHeight] = useFitHeight<HTMLDivElement>()

  const patch = (p: Partial<TemplateWorkDraft>) => { touched.current = true; setSaved(false); setD(prev => ({ ...prev, ...p })) }

  // Autosave: every change lands in the drafts list, so leaving the page never loses work.
  React.useEffect(() => {
    latest.current = d
    if (!touched.current) return
    const id = window.setTimeout(() => { saveDraft(scope, d); setSaved(true) }, 500)
    return () => window.clearTimeout(id)
  }, [d, scope])
  React.useEffect(() => {
    const flush = () => { if (touched.current) saveDraft(scope, latest.current) }
    window.addEventListener('beforeunload', flush)
    return () => { window.removeEventListener('beforeunload', flush); flush() }
  }, [scope])

  const vars = varNumbers(d.body)
  const examples = vars.map(n => d.examples[n - 1] ?? '')
  const body = d.body.trim()
  const checks = [
    { ok: body.length > 0, label: 'Message text is written' },
    { ok: vars.every((n, i) => n === i + 1), label: 'Variables are numbered in order from 1' },
    { ok: examples.every(v => v.trim()), label: 'Every variable has a sample value' },
    { ok: !/^\{\{\d+\}\}|\{\{\d+\}\}$/.test(body), label: 'Text doesn’t start or end with a variable' },
    { ok: !d.on.header || (d.headerKind === 'TEXT' ? !!d.headerText.trim() : !!d.mediaHandle.trim()), label: 'Header has content' },
    { ok: !d.on.buttons || d.buttons.every(b => b.text.trim() && (b.type !== 'URL' || /^https?:\/\//.test(b.url)) && (b.type !== 'PHONE_NUMBER' || b.phone_number.trim())), label: 'Every button is filled in' },
  ]
  const okCount = checks.filter(c => c.ok).length
  const ready = okCount === checks.length

  const toggle = (s: Section) => {
    if (s === 'body') return
    patch({ on: { ...d.on, [s]: !d.on[s] } })
    setSel(s)
  }
  const addVariable = () => {
    const tag = `{{${(vars[vars.length - 1] ?? 0) + 1}}}`
    const el = bodyRef.current
    const at = el ? el.selectionStart : d.body.length
    patch({ body: d.body.slice(0, at) + tag + d.body.slice(at) })
  }
  const setExample = (n: number, value: string) => { const next = [...d.examples]; next[n - 1] = value; patch({ examples: next }) }
  const patchButton = (key: number, p: Partial<ButtonRow>) => patch({ buttons: d.buttons.map(b => (b.key === key ? { ...b, ...p } as ButtonRow : b)) })
  const setButtonType = (b: ButtonRow, type: ButtonRow['type']) => {
    const next: ButtonRow = type === 'URL' ? { key: b.key, type, text: b.text, url: '' }
      : type === 'PHONE_NUMBER' ? { key: b.key, type, text: b.text, phone_number: '' }
      : { key: b.key, type: 'QUICK_REPLY', text: b.text }
    patch({ buttons: d.buttons.map(x => (x.key === b.key ? next : x)) })
  }
  const phoneCount = d.buttons.filter(b => b.type === 'PHONE_NUMBER').length
  const urlCount = d.buttons.filter(b => b.type === 'URL').length

  const hint: Record<Section, string> = {
    header: d.on.header ? t(HEADER_KINDS.find(h => h.kind === d.headerKind)?.label ?? '') : t('Off'),
    body: `${vars.length ? `${vars.length} ${t('variables')} · ` : ''}${d.body.length} ${t('characters')}`,
    footer: d.on.footer ? `${d.footer.length}/60` : t('Off'),
    buttons: d.on.buttons ? `${d.buttons.length} ${t('buttons')}` : t('Off'),
  }
  const meta = SECTION_META[sel]
  const segments = d.body.split(/(\{\{\d+\}\})/).filter(Boolean)

  return (
    <div className="cp-root wt-builder-root">
      <header className="wt-builder-head">
        <div className="cp-row">
          <button type="button" className="cp-btn wt-icon-btn" aria-label={t('Back to templates')} onClick={onClose}><ArrowLeft size={18} aria-hidden="true" className="wt-flip" /></button>
          <div>
            <div className="cp-row">
              <h2>{d.name ? <span dir="ltr">{d.name}</span> : t('New template')}</h2>
              <span className="wt-pill wt-pill-draft">{t('Draft')}</span>
            </div>
            <span className="cp-muted cp-small">{t('You choose the name, category and language in the last step before sending.')}</span>
          </div>
        </div>
        <div className="cp-row">
          <span className="wt-saved" role="status"><CloudCheck size={16} aria-hidden="true" />{saved ? t('Saved as draft automatically') : t('Saving…')}</span>
          <button type="button" className="cp-btn cp-btn-primary" disabled={!ready} onClick={() => setFinalStep(true)}>{t('Next: name and send')}<ArrowRight size={16} aria-hidden="true" className="wt-flip" /></button>
        </div>
      </header>

      <div ref={fitRef} className="wt-builder" style={{ height: fitHeight }}>
        <aside className="wt-col" aria-label={t('Message parts')}>
          <section className="cp-card wt-parts">
            <h3>{t('Message parts')}</h3>
            {(Object.keys(SECTION_META) as Section[]).map(s => {
              const { title, en, Icon } = SECTION_META[s]
              const on = d.on[s]
              return (
                <div key={s} className={`wt-part${sel === s ? ' is-selected' : ''}`}>
                  <button type="button" className="wt-part-main" aria-pressed={sel === s} onClick={() => setSel(s)}>
                    <span className={`wt-part-icon${on ? ' is-on' : ''}`}><Icon size={18} aria-hidden="true" /></span>
                    <span className="wt-part-text"><b>{t(title)} <span className="cp-muted" dir="ltr">{en}</span></b><span className="cp-muted cp-small">{hint[s]}</span></span>
                  </button>
                  {s === 'body'
                    ? <span className="wt-required">{t('Required')}</span>
                    : <button type="button" role="switch" aria-checked={on} aria-label={`${t('Turn on')} ${t(title)}`} className="wt-switch" onClick={() => toggle(s)} />}
                </div>
              )
            })}
          </section>
          <section className="cp-card wt-checks">
            <div className="cp-row-between">
              <h3>{t('Ready for review?')}</h3>
              <span className={`wt-score${ready ? ' is-ready' : ''}`} dir="ltr">{okCount}/{checks.length}</span>
            </div>
            <ul>
              {checks.map(c => (
                <li key={c.label} className={c.ok ? 'is-ok' : 'is-bad'}>
                  {c.ok ? <CheckCircle2 size={18} aria-label={t('Done')} /> : <Circle size={18} aria-label={t('Needs work')} />}
                  <span>{t(c.label)}</span>
                </li>
              ))}
            </ul>
          </section>
        </aside>

        <section className="wt-col wt-preview-col" aria-label={t('Preview')}>
          <div className="cp-row-between wt-preview-bar">
            <h3>{t('Preview')}</h3>
            <div className="wt-seg" role="group" aria-label={t('Show variables as')}>
              <button type="button" aria-pressed={mode === 'sample'} className={mode === 'sample' ? 'is-active' : ''} onClick={() => setMode('sample')}>{t('With sample values')}</button>
              <button type="button" aria-pressed={mode === 'raw'} className={mode === 'raw' ? 'is-active' : ''} onClick={() => setMode('raw')}>{t('With variables')}</button>
            </div>
          </div>
          <div className="wt-device">
            <div className="wt-device-screen">
              <div className="wt-chat-head">
                <ArrowLeft size={18} aria-hidden="true" className="wt-flip" />
                <WhatsAppMark size={34} />
                <span className="wt-chat-title"><b>{t('WhatsApp')}</b><small dir="ltr">WhatsApp</small></span>
              </div>
              <div className="wt-chat">
                <span className="wt-chat-day">{t('Today')}</span>
                <div className="wt-bubble">
                  {d.on.header && d.headerKind === 'TEXT' && d.headerText && <b className="wt-bubble-head">{d.headerText}</b>}
                  {d.on.header && d.headerKind !== 'TEXT' && <div className="wt-bubble-media"><ImageIcon size={26} aria-hidden="true" />{t(HEADER_KINDS.find(h => h.kind === d.headerKind)?.label ?? '')}</div>}
                  <p className="wt-bubble-body">
                    {d.body ? segments.map((part, i) => {
                      const m = part.match(/^\{\{(\d+)\}\}$/)
                      if (!m) return <React.Fragment key={i}>{part}</React.Fragment>
                      const sample = d.examples[Number(m[1]) - 1]
                      return mode === 'sample' && sample
                        ? <mark key={i} className="wt-var is-sample">{sample}</mark>
                        : <mark key={i} className="wt-var" dir="ltr">{part}</mark>
                    }) : <span className="wt-placeholder">{t('Your message appears here.')}</span>}
                  </p>
                  {d.on.footer && d.footer && <span className="wt-bubble-foot">{d.footer}</span>}
                  <small className="wt-bubble-time" dir="ltr">11:14 AM</small>
                  {d.on.buttons && d.buttons.map(b => (
                    <span key={b.key} className="wt-bubble-btn">
                      {b.type === 'URL' ? <ExternalLink size={15} aria-hidden="true" /> : b.type === 'PHONE_NUMBER' ? <Phone size={15} aria-hidden="true" /> : <Reply size={15} aria-hidden="true" />}
                      {b.text || t('Button text')}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="cp-card wt-col wt-settings" aria-label={t('Part settings')}>
          <div>
            <h3>{t(meta.title)}</h3>
            <p className="cp-muted cp-small">{t(meta.desc)}</p>
          </div>

          {!d.on[sel] && (
            <div className="wt-off">
              <span className="cp-muted">{t('This part is off in the message.')}</span>
              <button type="button" className="cp-btn" onClick={() => toggle(sel)}>{t('Turn on')}</button>
            </div>
          )}

          {sel === 'header' && d.on.header && <>
            <div className="wt-seg wt-seg-full" role="group" aria-label={t('Header type')}>
              {HEADER_KINDS.map(({ kind, label, Icon }) => (
                <button key={kind} type="button" aria-pressed={d.headerKind === kind} className={d.headerKind === kind ? 'is-active' : ''} onClick={() => patch({ headerKind: kind })}>
                  <Icon size={15} aria-hidden="true" />{t(label)}
                </button>
              ))}
            </div>
            {d.headerKind === 'TEXT'
              ? <label className="cp-field">{t('Header text')}
                  <input value={d.headerText} maxLength={60} onChange={e => patch({ headerText: e.target.value })} placeholder={t('e.g. Your appointment reminder')} />
                  <span className="wt-count-row"><span>{t('Shown in bold at the top of the message.')}</span><span dir="ltr">{d.headerText.length}/60</span></span>
                </label>
              : <label className="cp-field">{t('Sample file link')}
                  <input dir="ltr" value={d.mediaHandle} onChange={e => patch({ mediaHandle: e.target.value })} placeholder="https://" />
                  <span className="wt-count-row"><span>{t(MEDIA_RULE[d.headerKind])} · {t('Meta uses this file for review only; you pick the real file for each campaign.')}</span></span>
                </label>}
          </>}

          {sel === 'body' && <>
            <div className="cp-field">
              <label htmlFor="wt-body">{t('Message text')}</label>
              <div className="wt-textarea">
                <textarea id="wt-body" ref={bodyRef} rows={6} value={d.body} maxLength={1024} onChange={e => patch({ body: e.target.value })} placeholder={t('Write the message text here…')} />
                <div className="wt-textarea-bar">
                  <button type="button" className="wt-add-var" onClick={addVariable}><Plus size={14} aria-hidden="true" />{t('Add variable')} <span dir="ltr">{`{{${(vars[vars.length - 1] ?? 0) + 1}}}`}</span></button>
                  <span className="cp-muted cp-small" dir="ltr">{d.body.length}/1024</span>
                </div>
              </div>
              <span className="cp-muted cp-small wt-hint">{t('Formatting: *bold*, _italic_, ~strikethrough~')}</span>
            </div>
            <div className="wt-samples">
              <span className="cp-field">{t('Sample values')} <span className="cp-muted cp-small">· {t('Meta needs an example for each variable. Customers never see them.')}</span></span>
              {vars.length === 0 && <span className="cp-muted cp-small">{t('No variables in the text.')}</span>}
              {vars.map(n => (
                <label key={n} className="wt-sample">
                  <code dir="ltr">{`{{${n}}}`}</code>
                  <input aria-label={`${t('Example for variable')} ${n}`} className={d.examples[n - 1]?.trim() ? '' : 'is-missing'} value={d.examples[n - 1] ?? ''} onChange={e => setExample(n, e.target.value)} placeholder={t('Example value')} />
                </label>
              ))}
            </div>
          </>}

          {sel === 'footer' && d.on.footer && (
            <label className="cp-field">{t('Footer text')}
              <input value={d.footer} maxLength={60} onChange={e => patch({ footer: e.target.value })} placeholder={t('e.g. Reply STOP to unsubscribe')} />
              <span className="wt-count-row"><span>{t('A short faded line under the message. No variables.')}</span><span dir="ltr">{d.footer.length}/60</span></span>
            </label>
          )}

          {sel === 'buttons' && d.on.buttons && <>
            {d.buttons.map((b, i) => (
              <div key={b.key} className="wt-btn-card">
                <div className="cp-row-between">
                  <div className="wt-kinds" role="group" aria-label={`${t('Button type')} ${i + 1}`}>
                    {([['QUICK_REPLY', 'Quick reply'], ['URL', 'Visit website'], ['PHONE_NUMBER', 'Call']] as const).map(([type, label]) => (
                      <button key={type} type="button" aria-pressed={b.type === type} className={b.type === type ? 'is-active' : ''}
                        disabled={b.type !== type && ((type === 'PHONE_NUMBER' && phoneCount >= 1) || (type === 'URL' && urlCount >= 2))}
                        onClick={() => setButtonType(b, type)}>{t(label)}</button>
                    ))}
                  </div>
                  <button type="button" className="cp-btn cp-btn-ghost cp-danger wt-icon-btn" aria-label={`${t('Remove button')} ${i + 1}`} onClick={() => patch({ buttons: d.buttons.filter(x => x.key !== b.key) })}><Trash2 size={16} aria-hidden="true" /></button>
                </div>
                <div className="wt-grid-2">
                  <label className="cp-field">{t('Button text')}
                    <input maxLength={25} value={b.text} className={b.text.trim() ? '' : 'is-missing'} onChange={e => patchButton(b.key, { text: e.target.value })} placeholder={t('e.g. Confirm attendance')} />
                    <span className="wt-count-row"><span /><span dir="ltr">{b.text.length}/25</span></span>
                  </label>
                  {b.type === 'URL' && <label className="cp-field">{t('Link')}<input dir="ltr" value={b.url} onChange={e => patchButton(b.key, { url: e.target.value })} placeholder="https://" /></label>}
                  {b.type === 'PHONE_NUMBER' && <label className="cp-field">{t('Phone number with country code')}<input dir="ltr" value={b.phone_number} onChange={e => patchButton(b.key, { phone_number: e.target.value })} placeholder="+20…" /></label>}
                </div>
              </div>
            ))}
            <button type="button" className="wt-add-btn" disabled={d.buttons.length >= 10} onClick={() => patch({ buttons: [...d.buttons, { key: Date.now(), type: 'QUICK_REPLY', text: '' }] })}><Plus size={16} aria-hidden="true" />{t('Add button')}</button>
            <span className="cp-muted cp-small">{t('Up to 10 buttons, with at most 2 links and 1 phone number. Quick replies come first.')}</span>
          </>}
        </section>
      </div>

      {finalStep && <FinalStep draft={d} onChange={patch} onBack={() => setFinalStep(false)} onSent={() => { deleteDraft(scope, d.id); touched.current = false; onClose() }} />}
    </div>
  )
}

function FinalStep({ draft, onChange, onBack, onSent }: { draft: TemplateWorkDraft; onChange: (p: Partial<TemplateWorkDraft>) => void; onBack: () => void; onSent: () => void }) {
  const reduced = !!useReducedMotion()
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const nameOk = /^[a-z0-9_]+$/.test(draft.name)
  const vars = varNumbers(draft.body)

  React.useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onBack() }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [busy, onBack])

  const submit = async () => {
    setBusy(true); setError('')
    const buttons: TemplateButtonDraft[] = draft.on.buttons ? draft.buttons.map(({ key: _key, ...b }) => b) : []
    const input: TemplateDraft = {
      name: draft.name, language: draft.language, category: draft.category,
      header: !draft.on.header ? null : draft.headerKind === 'TEXT' ? { format: 'TEXT', text: draft.headerText } : { format: draft.headerKind, media_handle: draft.mediaHandle },
      body: { text: draft.body, examples: vars.map(n => draft.examples[n - 1] ?? '') },
      footer: draft.on.footer && draft.footer.trim() ? { text: draft.footer } : null,
      buttons,
    }
    try {
      await templatesApi.create(input)
      showToast.success(t('Template sent to Meta for review'))
      onSent()
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  if (typeof document === 'undefined') return null

  return createPortal(
    <motion.div
      className="cp-root wt-backdrop"
      dir={uiDirection()}
      initial={reduced ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduced ? 0 : 0.18 }}
      onClick={() => !busy && onBack()}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wt-final-title"
        className="cp-card wt-dialog wt-final"
        initial={reduced ? false : { opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: reduced ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
        onClick={e => e.stopPropagation()}
      >
        <div className="cp-row-between wt-final-head">
          <div>
            <span className="wt-step">{t('Last step')}</span>
            <h3 id="wt-final-title">{t('Name the template and send it for review')}</h3>
            <p className="cp-muted cp-small">{t('Your content is saved as a draft. If you leave now, you can continue from the templates list.')}</p>
          </div>
          <button type="button" className="cp-btn cp-btn-ghost wt-icon-btn" aria-label={t('Back to editing')} onClick={onBack}><X size={18} aria-hidden="true" /></button>
        </div>

        <label className="cp-field">{t('Template name')}
          <input dir="ltr" value={draft.name} autoFocus className={draft.name && !nameOk ? 'is-missing' : ''} onChange={e => onChange({ name: e.target.value.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '') })} placeholder="booking_reminder" />
          <span className="wt-count-row"><span>{t('Lowercase English letters, numbers and _ only. Spaces become _.')}</span><span dir="ltr">{draft.name.length}/512</span></span>
        </label>

        <fieldset className="wt-fieldset">
          <legend className="cp-field">{t('Category')}</legend>
          <div className="wt-cats">
            {([['MARKETING', 'Offers, discounts, abandoned-cart reminders, new service announcements.'], ['UTILITY', 'Booking confirmations, appointment reminders, order or invoice updates.'], ['AUTHENTICATION', 'One-time verification codes (OTP) for sign-in or confirmation.']] as const).map(([value, desc]) => (
              <button key={value} type="button" role="radio" aria-checked={draft.category === value} className={draft.category === value ? 'is-active' : ''} onClick={() => onChange({ category: value as TemplateCategory })}>
                <b>{t(CATEGORY_LABEL[value])} <span className="cp-muted cp-small" dir="ltr">{CATEGORY_LABEL[value]}</span></b>
                <span className="cp-muted cp-small">{t(desc)}</span>
              </button>
            ))}
          </div>
          <span className="cp-muted cp-small">{t('If the category doesn’t match the content, Meta may change it during review and the sending price changes.')}</span>
        </fieldset>

        <fieldset className="wt-fieldset">
          <legend className="cp-field">{t('Language')}</legend>
          <div className="wt-langs" role="radiogroup" aria-label={t('Language')}>
            {LANGUAGES.slice(0, 5).map(([code, name]) => (
              <button key={code} type="button" role="radio" aria-checked={draft.language === code} className={draft.language === code ? 'is-active' : ''} onClick={() => onChange({ language: code })}>
                {t(name)} <span dir="ltr">{code}</span>
              </button>
            ))}
          </div>
          <Select className="au-select" aria-label={t('Other language')} value={LANGUAGES.slice(0, 5).some(([c]) => c === draft.language) ? '' : draft.language} onChange={value => { if (value) onChange({ language: value }) }}
            options={[{ value: '', label: t('Other language…') }, ...LANGUAGES.slice(5).map(([value, name]) => ({ value, label: t(name) + ' — ' + value }))]} />
        </fieldset>

        {error && <p className="cp-error" role="alert">{error}</p>}
        <div className="cp-row wt-dialog-actions">
          <button type="button" className="cp-btn" disabled={busy} onClick={onBack}>{t('Back to editing')}</button>
          <button type="button" className="cp-btn cp-btn-primary" disabled={!nameOk || busy} onClick={() => void submit()}><Send size={16} aria-hidden="true" />{busy ? t('Sending…') : t('Submit for review')}</button>
        </div>
      </motion.div>
    </motion.div>,
    document.body
  )
}
