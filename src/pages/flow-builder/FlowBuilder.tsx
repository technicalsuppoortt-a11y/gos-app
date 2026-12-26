import { AutomationLoading } from '../AutomationLoading'
import { translateText, useUILanguage } from '../../i18n/display'
import { useWorkspaceAccess } from '../settings/useModuleAccess'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, PencilLine, CalendarDays, FilePlus2, Layers, LayoutTemplate, Play, Plus, Search, Send, Sparkles, Target, Trash2, Workflow, Zap } from 'lucide-react'
import { BarsCard, KpiRow, SectionHead, SubTabs, TopList } from '../automation-hub/SectionKit'
import { api, ApiError } from './api'
import { automationCopy } from '../automation-hub/copy'
import { Select } from '../../components/ui/Select'
import { AutomationPagination } from '../automation-hub/AutomationPagination'
import { LimitsFields } from './Inspector'
import { Simulator } from './Simulator'
import { FlowCanvas } from './canvas/FlowCanvas'
import { withCoordinates } from './canvas/tree'
import { TemplateLibrary } from './templates/TemplateLibrary'
import { AIBuild } from './templates/AIBuild'
import { NameStep, type NameIntent } from './templates/NameStep'
import { deleteFlowDraft, emptyGraph, getFlowDraft, listFlowDrafts, saveFlowDraft, startFlowDraft, type FlowWorkDraft } from './drafts'
import type { Flow, Graph } from './types'
import { completionRate, retryOnRateLimit, useFlowStatistics } from './useFlowStatistics'
import { graphValidationError } from './graphValidation'

import './flowBuilder.css'
import './builderPage.css'

/** What the builder has open: a saved automation (flow) or one that was never saved (draft, kept in this browser). */
type Target = { flow: string } | { draft: string }

const targetUrl = (t: Target | null) => `${location.pathname}?tab=flows${t ? 'flow' in t ? `&flow=${encodeURIComponent(t.flow)}` : `&draft=${encodeURIComponent(t.draft)}` : ''}`

/** The Automation tab of AI Follow-Up. State lives in the URL: ?tab=flows[&flow=id | &draft=id] (?tab=channels now redirects to Settings › Integrations). */
export function FlowBuilderTab() {
  useUILanguage()
  const { isViewer, canWrite } = useWorkspaceAccess()
  const readOnly = isViewer || !canWrite('follow-up')
  const params = new URLSearchParams(location.search)
  const [target, setTarget] = useState<Target | null>(() => params.get('flow') ? { flow: params.get('flow')! } : params.get('draft') ? { draft: params.get('draft')! } : null)
  const open = (t: Target | null) => {
    if (t && readOnly) return
    history.replaceState(history.state, '', targetUrl(t))
    setTarget(t)
  }
  // Channels moved to Settings › Integrations; old ?tab=channels links land there.
  if (params.get('tab') === 'channels') { location.replace('/dashboard/settings/integrations'); return null }
  if (target && readOnly) {
    return (
      <div className="fb-root">
        <section className="module-access-message" role="status">
          <h1>{translateText('Read-only access')}</h1>
          <p>{translateText('Viewers have read-only access and cannot create or edit automation flows.')}</p>
          <button type="button" className="ak-btn ak-btn-outline" onClick={() => open(null)}>{translateText('Back to Automation Flows')}</button>
        </section>
      </div>
    )
  }
  return (
    <div className={`fb-root${target ? ' fb-root-builder' : ''}`}>
      {target
        ? <Builder key={'flow' in target ? target.flow : target.draft} target={target} onBack={() => open(null)}
            // Naming a draft saves it as an automation: only the URL changes, the builder stays open.
            onSaved={id => history.replaceState(history.state, '', targetUrl({ flow: id }))} />
        : <FlowList onOpen={open} readOnly={readOnly} />}
    </div>
  )
}

type Row = Awaited<ReturnType<typeof api.list>>[number]
type Filter = 'all' | 'unsaved' | Flow['status']
const STATUS_LABEL: Record<Flow['status'], string> = { live: 'Published', draft: 'Draft', stopped: 'Stopped' }

function FlowList({ onOpen, readOnly }: { onOpen: (t: Target) => void; readOnly: boolean }) {
  const lang = useUILanguage()
  const [flows, setFlows] = useState<Row[] | null>(null)
  const [drafts, setDrafts] = useState<FlowWorkDraft[]>(listFlowDrafts)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const label = (key: Parameters<typeof automationCopy>[0]) => automationCopy(key, lang)
  // The Automation overview's "Create Automation" button lands here with the create dialog open.
  const [dialog, setDialog] = useState<'templates' | 'ai' | null>(() => {
    if (sessionStorage.getItem('fb-open-create') !== '1') return null
    sessionStorage.removeItem('fb-open-create')
    return readOnly ? null : 'templates'
  })

  useEffect(() => { retryOnRateLimit(() => api.list()).then(setFlows).catch(e => setError(e.message)) }, [])
  const [section, setSection] = useState<'Overview' | 'Flows' | 'Templates'>('Overview')
  const statistics = useFlowStatistics(flows)
  const { totals } = statistics
  const showStatistic = (value: string) => error || statistics.error ? '—' : statistics.loading ? '…' : value

  // A new automation starts as a draft in this browser; it is named and saved as the last step.
  const blank = () => { onOpen({ draft: startFlowDraft('', emptyGraph()).id }) }
  /** Templates and AI drafts become a new draft, with their name as the suggestion. */
  const fromGraph = async (name: string, graph: Graph) => { onOpen({ draft: startFlowDraft(name, graph).id }) }
  const choose = (next: 'templates' | 'ai') => { setDialog(next) }
  const removeDraft = (d: FlowWorkDraft) => {
    if (!window.confirm(translateText('Delete this draft? This cannot be undone.'))) return
    deleteFlowDraft(d.id); setDrafts(listFlowDrafts())
  }

  const unsaved = drafts.filter(d => !d.flowId)
  const rate = completionRate
  const edited = new Set(drafts.map(d => d.flowId).filter(Boolean))
  const count = (f: Filter) => f === 'unsaved' ? unsaved.length : (flows?.filter(x => f === 'all' || x.status === f).length ?? 0) + (f === 'all' ? unsaved.length : 0)
  const s = q.trim().toLowerCase()
  const shown = flows?.filter(f => (filter === 'all' || f.status === filter) && (!s || f.name.toLowerCase().includes(s))) ?? []
  const shownDrafts = filter === 'all' || filter === 'unsaved' ? unsaved.filter(d => !s || (d.name || translateText('Untitled automation')).toLowerCase().includes(s)) : []
  // Include browser drafts in the same sort and page as saved flows.
  const rows = [
    ...shownDrafts.map(d => ({ key: `draft-${d.id}`, name: d.name || translateText('Untitled automation'), status: 'draft' as const, updated: d.updatedAt, draft: d, flow: null })),
    ...shown.map(f => ({ key: `flow-${f.id}`, name: f.name, status: f.status, updated: Date.parse(f.updated_at) || 0, draft: null, flow: f })),
  ].sort((a, b) => {
    const order = sort === 'name' ? a.name.localeCompare(b.name, lang, { sensitivity: 'base', numeric: true })
      : sort === 'status' ? translateText(a.draft ? 'Not saved' : STATUS_LABEL[a.status] || 'Unknown status').localeCompare(translateText(b.draft ? 'Not saved' : STATUS_LABEL[b.status] || 'Unknown status'), lang)
      : sort === 'oldest' ? a.updated - b.updated : b.updated - a.updated
    return order || a.key.localeCompare(b.key)
  })
  const pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const currentPage = Math.min(page, pages)
  const pageRows = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const date = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' }) }

  const Options = ({ big }: { big?: boolean }) => (
    <>
      <button type="button" role={big ? undefined : 'menuitem'} className="fbp-option" onClick={blank}><span className="fbc-tile"><FilePlus2 size={16} /></span><span><b>{translateText('Start from scratch')}</b><small>{translateText('An empty flow: add a trigger and steps')}</small></span></button>
      <button type="button" role={big ? undefined : 'menuitem'} className="fbp-option" onClick={() => choose('templates')}><span className="fbc-tile"><LayoutTemplate size={16} /></span><span><b>{translateText('Choose a template')}</b><small>{translateText('Ready flows you can change')}</small></span></button>
      <button type="button" role={big ? undefined : 'menuitem'} className="fbp-option" onClick={() => choose('ai')}><span className="fbc-tile"><Sparkles size={16} /></span><span><b>{translateText('Build with AI')}</b><small>{translateText('Describe it, review the draft')}</small></span></button>
    </>
  )

  return (
    <main className="fbp-list">
      <div className="ak-section">
        <SectionHead icon={<Zap size={32} strokeWidth={1.8} />} title="Automation Flows" subtitle="Create automated workflows to engage, follow up and convert leads.">
          {!readOnly && (
            <>
              <button type="button" className="ak-btn ak-btn-outline" onClick={() => setDialog('templates')}><LayoutTemplate size={16} />{translateText('Templates')}</button>
              <button type="button" className="ak-btn" onClick={() => setDialog('templates')}><Plus size={16} />{translateText('Create Flow')}</button>
            </>
          )}
        </SectionHead>
        <SubTabs tabs={readOnly ? (['Overview', 'Flows'] as const) : (['Overview', 'Flows', 'Templates'] as const)} value={section} onChange={v => v === 'Templates' ? (!readOnly && setDialog('templates')) : setSection(v)} />
        {section === 'Overview' && flows !== null && <>
          <KpiRow items={[
            { label: 'Active Flows', value: flows ? String(flows.filter(f => f.status === 'live').length) : '…', icon: Layers },
            { label: 'Messages Sent', value: showStatistic(statistics.sent.toLocaleString('en-US')), icon: Send },
            { label: 'Completion Rate', value: showStatistic(`${statistics.rate}%`), icon: Target },
            { label: 'Total Flows', value: flows ? String(flows.length + unsaved.length) : '…', icon: Workflow },
          ]} />
          <div className="ak-row">
            <BarsCard title="Flow Performance" legend={['Sent', 'Completed']} empty="Publish a flow to see its results here."
              rows={(flows ?? []).filter(f => totals[f.id]?.sent).slice(0, 8).map(f => ({ label: f.name, a: totals[f.id].sent, b: totals[f.id].completed }))} />
            <TopList title="Top Performing Flows" empty="No flow results yet."
              items={(flows ?? []).filter(f => totals[f.id]?.sent).map(f => ({ name: f.name, r: rate(totals[f.id].completed, totals[f.id].sent) })).sort((x, y) => y.r - x.r).slice(0, 3).map(x => ({ name: x.name, value: `${x.r}%` }))} />
          </div>
        </>}
      </div>

      {error && <p className="fb-error" role="alert">{translateText('Could not load automations: ')}{error}</p>}
      {statistics.error && !error && <p className="fb-error" role="alert">{translateText('Some numbers could not be loaded.')} <button type="button" onClick={() => api.list().then(setFlows).catch(e => setError(e.message))}>{translateText('Retry')}</button></p>}
      {flows === null && !error && <AutomationLoading variant={section === 'Overview' ? 'overview' : 'table'} label={translateText('Loading…')} />}

      {section === 'Flows' && flows && flows.length === 0 && !unsaved.length && (
        <section className="fbp-empty">
          <span className="fbp-empty-icon"><Workflow size={26} /></span>
          <h2>{translateText('Create your first automation')}</h2>
          <p className="fb-muted">{translateText('Start from scratch, pick a ready template, or describe it and let AI draft it.')}</p>
          <div className="fbp-empty-options"><Options big /></div>
        </section>
      )}

      {section === 'Flows' && flows && (flows.length > 0 || unsaved.length > 0) && (
        <>
          <div className="fbp-toolbar">
            <div className="fbp-filters" role="tablist" aria-label={translateText('Filter by status')}>
              {(['all', 'live', 'draft', 'stopped', 'unsaved'] as Filter[]).map(f => (
                <button key={f} type="button" role="tab" aria-selected={filter === f} onClick={() => { setFilter(f); setPage(1) }}>
                  {translateText(f === 'all' ? 'All' : f === 'unsaved' ? 'Not saved' : STATUS_LABEL[f])}<span>{count(f)}</span>
                </button>
              ))}
            </div>
          </div>
          {unsaved.length > 0 && (filter === 'all' || filter === 'unsaved') && <p className="fb-muted fbp-status-help">{translateText('Not saved automations are stored only in this browser. They are separate from saved drafts and cannot run until saved and published.')}</p>}
          <div className="fbp-query-row">
            <label className="fbc-search fbp-search"><Search size={16} aria-hidden="true" /><input type="search" value={q} onChange={e => { setQ(e.target.value); setPage(1) }} placeholder={translateText('Search automations')} aria-label={translateText('Search automations')} dir="auto" /></label>
            <Select className="au-select fbp-sort-select" aria-label={label('sort')} value={sort} onChange={value => { setSort(value); setPage(1) }}
              options={(['newest', 'oldest', 'name', 'status'] as const).map(value => ({ value, label: label(value) }))} />
          </div>
          <div className="fbp-table-wrap">
            <table className="fbp-table">
              <caption className="sr-only">{translateText('Automation Flows')}</caption>
              <thead><tr>{(['name', 'status', 'updated', 'actions'] as const).map(key => <th key={key} scope="col">{label(key)}</th>)}</tr></thead>
              <tbody className="au-result-enter" key={[currentPage, pageSize, sort, filter, q].join('|')}>
                {pageRows.map(row => <tr key={row.key}>
                  <td data-label={label('name')}>
                    <div className="fbp-flow-identity"><span className="au-row-symbol" aria-hidden="true"><Workflow size={18} /></span><div>
                    <button type="button" className="fbp-name-link" dir="auto" onClick={() => onOpen(row.draft ? { draft: row.draft.id } : { flow: row.flow!.id })}>{row.name}</button>
                    <div className="fbp-row-notes">
                      {row.draft && <span className="fbp-unpub">{translateText('Continue where you left off')}</span>}
                      {row.flow && edited.has(row.flow.id) && <span className="fbp-unpub is-local">{translateText('Unsaved changes')}</span>}
                      {row.flow?.has_unpublished_changes && row.status === 'live' && <span className="fbp-unpub">{translateText('Unpublished changes')}</span>}
                    </div>
                    </div></div>
                  </td>
                  <td data-label={label('status')}><span className={'fbp-status is-' + (row.draft ? 'unsaved' : row.status)}><i aria-hidden="true" /><span>{translateText(row.draft ? 'Not saved' : STATUS_LABEL[row.status] || 'Unknown status')}</span></span></td>
                  <td data-label={label('updated')}><time dateTime={row.updated ? new Date(row.updated).toISOString() : undefined}><CalendarDays size={14} aria-hidden="true" />{row.updated ? date(new Date(row.updated).toISOString()) : '—'}</time></td>
                  <td data-label={label('actions')}><div className="fbp-table-actions">
                    {readOnly ? (
                      <span className="fb-muted">{translateText('Read-only')}</span>
                    ) : (
                      <>
                        <button type="button" className="fb-btn fb-btn-secondary" onClick={() => onOpen(row.draft ? { draft: row.draft.id } : { flow: row.flow!.id })}><PencilLine size={14} aria-hidden="true" />{translateText(row.draft ? 'Continue' : 'Edit')}</button>
                        {row.draft && <button type="button" className="fbc-icon-btn" aria-label={translateText('Delete draft')} title={translateText('Delete draft')} onClick={() => removeDraft(row.draft!)}><Trash2 size={16} /></button>}
                      </>
                    )}
                  </div></td>
                </tr>)}
                {!rows.length && <tr><td colSpan={4} className="fb-muted fbp-none">{translateText('No automations match.')}</td></tr>}
              </tbody>
            </table>
          </div>
          <AutomationPagination total={rows.length} page={currentPage} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1) }} />
        </>
      )}

      {dialog === 'templates' && <TemplateLibrary onUse={fromGraph} onClose={() => setDialog(null)} onScratch={() => { setDialog(null); blank() }} onAI={() => setDialog('ai')} />}
      {dialog === 'ai' && <AIBuild onUse={fromGraph} onClose={() => setDialog(null)} />}
    </main>
  )
}

function Builder({ target, onBack, onSaved }: { target: Target; onBack: () => void; onSaved: (id: string) => void }) {
  const draftId = 'draft' in target ? target.draft : null
  // The saved automation's id; null while this is a draft that was never named and saved.
  const [id, setId] = useState<string | null>('flow' in target ? target.flow : null)
  const isNew = id === null
  const [flow, setFlow] = useState<Flow | null>(null)
  const [graph, setGraph] = useState<Graph | null>(null)
  const [stats, setStats] = useState<Record<string, { sent: number }>>({})
  const [tab, setTab] = useState<'builder' | 'settings'>('builder')
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState<'save' | 'publish' | 'stop' | null>(null)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [testing, setTesting] = useState(false)
  const [naming, setNaming] = useState<NameIntent | null>(null)

  useEffect(() => {
    if (draftId) {
      const d = getFlowDraft(draftId)
      if (!d) { setNotice({ tone: 'error', text: 'This draft is no longer in this browser.' }); return }
      setFlow({ id: '', name: d.name, status: 'draft', draft: d.graph, live: null, has_unpublished_changes: false, updated_at: new Date(d.updatedAt).toISOString() })
      setGraph(d.graph)
      return
    }
    const flowId = (target as { flow: string }).flow
    api.get(flowId).then(f => {
      // Edits that were never saved come back, so leaving the page loses nothing.
      const local = getFlowDraft(flowId)
      const savedAt = Date.parse(f.updated_at)
      if (local && (isNaN(savedAt) || local.updatedAt > savedAt)) {
        setFlow({ ...f, name: local.name || f.name }); setGraph(local.graph); setDirty(true)
        setNotice({ tone: 'ok', text: 'Your unsaved changes were restored' })
      } else {
        if (local) deleteFlowDraft(flowId)
        setFlow(f); setGraph(f.draft)
      }
    }).catch(e => setNotice({ tone: 'error', text: e.message }))
    api.stats(flowId).then(setStats).catch(() => {})
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Autosave: unsaved work is written to this browser shortly after each change, and when leaving.
  const draftKey = id ?? draftId ?? ''
  const pending = useRef(false)
  const latest = useRef({ key: draftKey, flowId: id, name: flow?.name ?? '', graph })
  latest.current = { key: draftKey, flowId: id, name: flow?.name ?? '', graph }
  const flush = () => {
    const { key, flowId, name, graph: g } = latest.current
    if (!pending.current || !g || !key) return
    pending.current = false
    saveFlowDraft({ id: key, flowId, name, graph: g })
  }
  useEffect(() => {
    if (!pending.current) return
    const t = window.setTimeout(flush, 500)
    return () => window.clearTimeout(t)
  }, [graph, flow?.name]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    window.addEventListener('beforeunload', flush)
    return () => { window.removeEventListener('beforeunload', flush); flush() }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // A flow that was never named and saved only exists in this browser: ask before closing the tab (QA P28).
  const unsavedNew = useRef(isNew)
  unsavedNew.current = isNew
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (unsavedNew.current) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  const edit = (next: Graph) => { pending.current = true; setGraph(next); setDirty(true); setNotice(null) }
  const rename = (name: string) => { if (flow) { pending.current = true; setFlow({ ...flow, name }); setDirty(true); setNotice(null) } }
  const saved = (f: Flow) => { pending.current = false; deleteFlowDraft(draftKey); setFlow(f); setDirty(false) }
  const validGraph = () => {
    if (!graph) return false
    const error = graphValidationError(graph)
    if (!error) return true
    setNotice({ tone: 'error', text: error })
    return false
  }

  const save = async (): Promise<boolean> => {
    if (!flow || !graph) return false
    if (!validGraph()) return false
    if (id === null) { setNaming('save'); return false }
    setBusy('save')
    try {
      saved(await api.saveDraft(id, withCoordinates(graph), flow.name.trim() || translateText('New automation')))
      setNotice({ tone: 'ok', text: 'Saved' })
      return true
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof ApiError ? [e.message, ...e.errors].join(' · ') : 'Save failed' })
      return false
    } finally { setBusy(null) }
  }
  const saveRef = useRef(save)
  saveRef.current = save
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveRef.current() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /** The last step for a new automation: it gets its name and is saved, then publishing or testing goes on. */
  const create = async (name: string, intent: NameIntent) => {
    if (!graph) return
    const error = graphValidationError(graph)
    if (error) throw new ApiError(translateText(error))
    const created = await api.create(name)
    const f = await api.saveDraft(created.id, withCoordinates(graph), name)
    deleteFlowDraft(draftKey)
    pending.current = false
    setId(f.id); setFlow(f); setDirty(false); setNaming(null); onSaved(f.id)
    setNotice({ tone: 'ok', text: 'Saved' })
    if (intent === 'publish') await publishFlow(f.id)
    if (intent === 'test') { setTab('builder'); setTesting(true) }
  }

  const publishFlow = async (flowId: string) => {
    if (!validGraph()) return
    setBusy('publish')
    try { setFlow(await api.publish(flowId)); setNotice({ tone: 'ok', text: 'The automation is live' }) }
    catch (e) { setNotice({ tone: 'error', text: e instanceof ApiError ? [e.message, ...e.errors].join(' · ') : (e as Error).message }) }
    finally { setBusy(null) }
  }
  const publish = async () => {
    if (!validGraph()) return
    if (id === null) { setNaming('publish'); return }
    if (dirty && !(await save())) return
    await publishFlow(id)
  }
  const stop = async () => {
    if (id === null) return
    setBusy('stop')
    try { setFlow(await api.stop(id)); setNotice({ tone: 'ok', text: 'The automation is stopped' }) }
    catch (e) { setNotice({ tone: 'error', text: (e as Error).message }) }
    finally { setBusy(null) }
  }
  // Work is kept as a draft, so going back never asks.
  const back = () => { flush(); onBack() }
  const test = async () => {
    if (!validGraph()) return
    if (id === null) { setNaming('test'); return }
    if (!dirty || await save()) { setTab('builder'); setTesting(true) }
  }

  if (!flow || !graph) return <main className="fbp-loading">{notice ? <p className="fb-error">{translateText(notice.text)}</p> : <AutomationLoading label={translateText('Loading…')} />}</main>

  const live = flow.status === 'live'
  const unpublished = live && (dirty || flow.has_unpublished_changes)
  return (
    <div className="fbp-builder">
      <header className="fbp-bar">
        <button type="button" className="fb-btn fb-btn-ghost fbp-icon-text" onClick={back}><ArrowLeft size={16} className="fbp-flip" />{translateText('Automations')}</button>
        <span aria-hidden="true" className="fb-muted">/</span>
        {isNew
          ? <span className="fbp-draft-title" dir="auto">{flow.name || translateText('Untitled automation')}</span>
          : <>
              <label htmlFor="flow-name" className="sr-only">{translateText('Automation name')}</label>
              <input id="flow-name" className="fb-title-input" dir="auto" value={flow.name} onChange={e => rename(e.target.value)} />
            </>}
        <span className={`fbp-save-state${dirty || isNew ? ' is-dirty' : ''}`} role="status">
          {translateText(isNew ? 'Draft · kept in this browser' : dirty ? 'Unsaved changes · kept as a draft' : 'All changes saved')}
        </span>
        <span className="fb-spacer" />
        {notice && <span className={`fb-notice tone-${notice.tone}`} role="status" title={translateText(notice.text)}>{translateText(notice.text)}</span>}
        {!notice && isNew && <span className="fb-notice tone-error" role="status" title={translateText('Not saved yet. This draft only lives in this browser until you click Name and save.')}>{translateText('Not saved yet. Click Name and save to keep it.')}</span>}
        <button type="button" className={`fb-btn ${isNew ? 'fb-btn-primary' : 'fb-btn-secondary'}`} onClick={save} disabled={busy !== null || (!isNew && !dirty)}>
          {busy === 'save' ? translateText('Saving…') : translateText(isNew ? 'Name and save' : 'Save')}
        </button>
      </header>
      <div className="fbp-bar fbp-bar-2">
        <div className="fbp-tabs" role="tablist" aria-label={translateText('Automation sections')}>
          <button type="button" role="tab" aria-selected={tab === 'builder'} onClick={() => setTab('builder')}>{translateText('Builder')}</button>
          <button type="button" role="tab" aria-selected={tab === 'settings'} onClick={() => { setTab('settings'); setTesting(false) }}>{translateText('Settings')}</button>
        </div>
        <span className="fb-spacer" />
        <button type="button" className={`fb-btn fb-btn-secondary fbp-icon-text${testing ? ' is-on' : ''}`} onClick={() => testing ? setTesting(false) : test()} disabled={busy !== null} aria-pressed={testing}><Play size={14} />{translateText('Test')}</button>
        {unpublished && <button type="button" className="fb-btn fb-btn-primary" onClick={publish} disabled={busy !== null}>{busy === 'publish' ? translateText('Publishing…') : translateText('Publish changes')}</button>}
        <span className="fbp-switch-wrap">
          <span className={live ? '' : 'is-on'}>{translateText('Draft')}</span>
          <button type="button" className={`fbp-switch${live ? ' is-on' : ''}`} aria-pressed={live} aria-label={translateText('Published')}
            title={translateText(live ? 'Stop this automation' : 'Publish this automation')}
            disabled={busy !== null} onClick={() => live ? stop() : publish()}><i /></button>
          <span className={live ? 'is-on' : ''}>{translateText('Published')}</span>
        </span>
      </div>

      {tab === 'builder'
        ? <FlowCanvas graph={graph} onChange={edit} stats={stats} side={testing && id ? <Simulator flowId={id} graph={graph} onClose={() => setTesting(false)} /> : undefined} />
        : (
          <div className="fbp-settings">
            {!isNew && (
              <section className="fbp-card">
                <h2>{translateText('General')}</h2>
                <label htmlFor="flow-name-2">{translateText('Automation name')}</label>
                <input id="flow-name-2" dir="auto" value={flow.name} onChange={e => rename(e.target.value)} />
              </section>
            )}
            <section className="fbp-card fb-inspector-body">
              <h2>{translateText('Run limits')}</h2>
              <LimitsFields limits={graph.limits ?? null} onLimits={limits => edit({ ...graph, limits })} />
            </section>
          </div>
        )}

      {naming && <NameStep intent={naming} suggested={flow.name} graph={graph} onDone={name => create(name, naming)} onClose={() => setNaming(null)} />}
    </div>
  )
}
