import { AutomationLoading } from '../AutomationLoading'
import { formatDisplayMessage, translateText, useUILanguage } from '../../i18n/display'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronDown, FilePlus2, LayoutTemplate, Play, Search, Sparkles, Workflow } from 'lucide-react'
import { api, ApiError } from './api'
import { LimitsFields } from './Inspector'
import { Simulator } from './Simulator'
import { FlowCanvas } from './canvas/FlowCanvas'
import { withCoordinates } from './canvas/tree'
import { TemplateLibrary } from './templates/TemplateLibrary'
import { AIBuild } from './templates/AIBuild'
import type { Flow, Graph } from './types'

import './flowBuilder.css'
import './builderPage.css'

/** The Automation tab of AI Follow-Up. State lives in the URL: ?tab=flows[&flow=id] (?tab=channels now redirects to Settings › Integrations). */
export function FlowBuilderTab() {
  useUILanguage()
  const params = new URLSearchParams(location.search)
  const [openId, setOpenId] = useState<string | null>(params.get('flow'))
  const open = (id: string | null) => {
    history.replaceState(history.state, '', `${location.pathname}?${id ? `tab=flows&flow=${encodeURIComponent(id)}` : 'tab=flows'}`)
    setOpenId(id)
  }
  // Channels moved to Settings › Integrations; old ?tab=channels links land there.
  if (params.get('tab') === 'channels') { location.replace('/dashboard/settings/integrations'); return null }
  return (
    <div className={`fb-root${openId ? ' fb-root-builder' : ''}`}>
      {openId ? <Builder key={openId} flowId={openId} onBack={() => open(null)} /> : <FlowList onOpen={open} />}
    </div>
  )
}

type Row = Awaited<ReturnType<typeof api.list>>[number]
type Filter = 'all' | Flow['status']
const STATUS_LABEL: Record<Flow['status'], string> = { live: 'Published', draft: 'Draft', stopped: 'Stopped' }

function FlowList({ onOpen }: { onOpen: (id: string) => void }) {
  const lang = useUILanguage()
  const [flows, setFlows] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const [menu, setMenu] = useState(false)
  const [dialog, setDialog] = useState<'templates' | 'ai' | null>(null)
  const [creating, setCreating] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => { api.list().then(setFlows).catch(e => setError(e.message)) }, [])
  useEffect(() => {
    if (!menu) return
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menuRef.current?.contains(e.target as Node)) setMenu(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close) }
  }, [menu])

  const blank = async () => {
    setMenu(false); setCreating(true)
    try { onOpen((await api.create(translateText('New automation'))).id) } catch (e) { setError((e as Error).message); setCreating(false) }
  }
  /** Templates and AI drafts become the new automation's first draft. */
  const fromGraph = async (name: string, graph: Graph) => {
    const flow = await api.create(name)
    await api.saveDraft(flow.id, graph, name)
    onOpen(flow.id)
  }
  const choose = (next: 'templates' | 'ai') => { setMenu(false); setDialog(next) }

  const count = (f: Filter) => flows?.filter(x => f === 'all' || x.status === f).length ?? 0
  const s = q.trim().toLowerCase()
  const shown = flows?.filter(f => (filter === 'all' || f.status === filter) && (!s || f.name.toLowerCase().includes(s))) ?? []
  const date = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' }) }

  const Options = ({ big }: { big?: boolean }) => (
    <>
      <button type="button" role={big ? undefined : 'menuitem'} className="fbp-option" onClick={blank} disabled={creating}><span className="fbc-tile"><FilePlus2 size={16} /></span><span><b>{translateText('Start from scratch')}</b><small>{translateText('An empty flow: add a trigger and steps')}</small></span></button>
      <button type="button" role={big ? undefined : 'menuitem'} className="fbp-option" onClick={() => choose('templates')}><span className="fbc-tile"><LayoutTemplate size={16} /></span><span><b>{translateText('Choose a template')}</b><small>{translateText('Ready flows you can change')}</small></span></button>
      <button type="button" role={big ? undefined : 'menuitem'} className="fbp-option" onClick={() => choose('ai')}><span className="fbc-tile"><Sparkles size={16} /></span><span><b>{translateText('Build with AI')}</b><small>{translateText('Describe it, review the draft')}</small></span></button>
    </>
  )

  return (
    <main className="fbp-list">
      <header className="fbp-list-head">
        <div><h1>{translateText('Automations')}</h1><p className="fb-muted">{translateText('Reply, follow up and label contacts automatically.')}</p></div>
        <button type="button" className="fb-btn fb-btn-secondary fbp-icon-text" onClick={() => setDialog('templates')}><LayoutTemplate size={16} />{translateText('Templates')}</button>
        <div className="fbp-menu-wrap" ref={menuRef}>
          <button type="button" className="fb-btn fb-btn-primary fbp-icon-text" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(m => !m)} disabled={creating}>
            {creating ? translateText('Creating…') : translateText('Create automation')}<ChevronDown size={16} />
          </button>
          {menu && <div className="fbp-menu" role="menu" aria-label={translateText('Create automation')}><Options /></div>}
        </div>
      </header>

      {error && <p className="fb-error" role="alert">{translateText('Could not load automations: ')}{error}</p>}
      {flows === null && !error && <AutomationLoading label={translateText('Loading…')} />}

      {flows && flows.length === 0 && (
        <section className="fbp-empty">
          <span className="fbp-empty-icon"><Workflow size={26} /></span>
          <h2>{translateText('Create your first automation')}</h2>
          <p className="fb-muted">{translateText('Start from scratch, pick a ready template, or describe it and let AI draft it.')}</p>
          <div className="fbp-empty-options"><Options big /></div>
        </section>
      )}

      {flows && flows.length > 0 && (
        <>
          <div className="fbp-toolbar">
            <div className="fbp-filters" role="tablist" aria-label={translateText('Filter by status')}>
              {(['all', 'live', 'draft', 'stopped'] as Filter[]).map(f => (
                <button key={f} type="button" role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}>
                  {translateText(f === 'all' ? 'All' : STATUS_LABEL[f])}<span>{count(f)}</span>
                </button>
              ))}
            </div>
            <label className="fbc-search fbp-search"><Search size={16} aria-hidden="true" /><input value={q} onChange={e => setQ(e.target.value)} placeholder={translateText('Search automations')} aria-label={translateText('Search automations')} dir="auto" /></label>
          </div>
          <ul className="fbp-rows">
            {shown.map(f => (
              <li key={f.id}>
                <button type="button" className="fbp-row" onClick={() => onOpen(f.id)}>
                  <span className="fbc-tile"><Workflow size={16} /></span>
                  <span className="fbp-row-name" dir="auto">{f.name}</span>
                  {f.has_unpublished_changes && f.status === 'live' && <span className="fbp-unpub">{translateText('Unpublished changes')}</span>}
                  <span className={`fbp-status is-${f.status}`}><i />{translateText(STATUS_LABEL[f.status])}</span>
                  <span className="fbp-date">{date(f.updated_at) && formatDisplayMessage('Updated {{0}}', date(f.updated_at))}</span>
                </button>
              </li>
            ))}
            {!shown.length && <li className="fb-muted fbp-none">{translateText('No automations match.')}</li>}
          </ul>
        </>
      )}

      {dialog === 'templates' && <TemplateLibrary onUse={fromGraph} onClose={() => setDialog(null)} />}
      {dialog === 'ai' && <AIBuild onUse={fromGraph} onClose={() => setDialog(null)} />}
    </main>
  )
}

function Builder({ flowId, onBack }: { flowId: string; onBack: () => void }) {
  const [flow, setFlow] = useState<Flow | null>(null)
  const [graph, setGraph] = useState<Graph | null>(null)
  const [stats, setStats] = useState<Record<string, { sent: number }>>({})
  const [tab, setTab] = useState<'builder' | 'settings'>('builder')
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState<'save' | 'publish' | 'stop' | null>(null)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [testing, setTesting] = useState(false)

  useEffect(() => {
    api.get(flowId).then(f => { setFlow(f); setGraph(f.draft) }).catch(e => setNotice({ tone: 'error', text: e.message }))
    api.stats(flowId).then(setStats).catch(() => {})
  }, [flowId])
  // Leaving the page with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const edit = (next: Graph) => { setGraph(next); setDirty(true); setNotice(null) }
  const rename = (name: string) => { if (flow) { setFlow({ ...flow, name }); setDirty(true); setNotice(null) } }

  const save = async (): Promise<boolean> => {
    if (!flow || !graph) return false
    setBusy('save')
    try {
      const f = await api.saveDraft(flowId, withCoordinates(graph), flow.name.trim() || translateText('New automation'))
      setFlow(f); setDirty(false); setNotice({ tone: 'ok', text: 'Saved' })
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

  const publish = async () => {
    if (dirty && !(await save())) return
    setBusy('publish')
    try { setFlow(await api.publish(flowId)); setNotice({ tone: 'ok', text: 'The automation is live' }) }
    catch (e) { setNotice({ tone: 'error', text: e instanceof ApiError ? [e.message, ...e.errors].join(' · ') : (e as Error).message }) }
    finally { setBusy(null) }
  }
  const stop = async () => {
    setBusy('stop')
    try { setFlow(await api.stop(flowId)); setNotice({ tone: 'ok', text: 'The automation is stopped' }) }
    catch (e) { setNotice({ tone: 'error', text: (e as Error).message }) }
    finally { setBusy(null) }
  }
  const back = () => { if (!dirty || window.confirm(translateText('Leave without saving? Your changes will be lost.'))) onBack() }
  const test = async () => { if (!dirty || await save()) { setTab('builder'); setTesting(true) } }

  if (!flow || !graph) return <main className="fbp-loading">{notice ? <p className="fb-error">{translateText(notice.text)}</p> : <AutomationLoading label={translateText('Loading…')} />}</main>

  const live = flow.status === 'live'
  const pending = live && (dirty || flow.has_unpublished_changes)
  return (
    <div className="fbp-builder">
      <header className="fbp-bar">
        <button type="button" className="fb-btn fb-btn-ghost fbp-icon-text" onClick={back}><ArrowLeft size={16} className="fbp-flip" />{translateText('Automations')}</button>
        <span aria-hidden="true" className="fb-muted">/</span>
        <label htmlFor="flow-name" className="sr-only">{translateText('Automation name')}</label>
        <input id="flow-name" className="fb-title-input" dir="auto" value={flow.name} onChange={e => rename(e.target.value)} />
        <span className={`fbp-save-state${dirty ? ' is-dirty' : ''}`} role="status">{translateText(dirty ? 'Unsaved changes' : 'All changes saved')}</span>
        <span className="fb-spacer" />
        {notice && <span className={`fb-notice tone-${notice.tone}`} role="status" title={translateText(notice.text)}>{translateText(notice.text)}</span>}
        <button type="button" className="fb-btn fb-btn-secondary" onClick={save} disabled={busy !== null || !dirty}>{busy === 'save' ? translateText('Saving…') : translateText('Save')}</button>
      </header>
      <div className="fbp-bar fbp-bar-2">
        <div className="fbp-tabs" role="tablist" aria-label={translateText('Automation sections')}>
          <button type="button" role="tab" aria-selected={tab === 'builder'} onClick={() => setTab('builder')}>{translateText('Builder')}</button>
          <button type="button" role="tab" aria-selected={tab === 'settings'} onClick={() => { setTab('settings'); setTesting(false) }}>{translateText('Settings')}</button>
        </div>
        <span className="fb-spacer" />
        <button type="button" className={`fb-btn fb-btn-secondary fbp-icon-text${testing ? ' is-on' : ''}`} onClick={() => testing ? setTesting(false) : test()} disabled={busy !== null} aria-pressed={testing}><Play size={14} />{translateText('Test')}</button>
        {pending && <button type="button" className="fb-btn fb-btn-primary" onClick={publish} disabled={busy !== null}>{busy === 'publish' ? translateText('Publishing…') : translateText('Publish changes')}</button>}
        <span className="fbp-switch-wrap">
          <span className={live ? '' : 'is-on'}>{translateText('Draft')}</span>
          <button type="button" className={`fbp-switch${live ? ' is-on' : ''}`} aria-pressed={live} aria-label={translateText('Published')}
            title={translateText(live ? 'Stop this automation' : 'Publish this automation')}
            disabled={busy !== null} onClick={() => live ? stop() : publish()}><i /></button>
          <span className={live ? 'is-on' : ''}>{translateText('Published')}</span>
        </span>
      </div>

      {tab === 'builder'
        ? <FlowCanvas graph={graph} onChange={edit} stats={stats} side={testing ? <Simulator flowId={flowId} onClose={() => setTesting(false)} /> : undefined} />
        : (
          <div className="fbp-settings">
            <section className="fbp-card">
              <h2>{translateText('General')}</h2>
              <label htmlFor="flow-name-2">{translateText('Automation name')}</label>
              <input id="flow-name-2" dir="auto" value={flow.name} onChange={e => rename(e.target.value)} />
            </section>
            <section className="fbp-card fb-inspector-body">
              <h2>{translateText('Run limits')}</h2>
              <LimitsFields limits={graph.limits ?? null} onLimits={limits => edit({ ...graph, limits })} />
            </section>
          </div>
        )}
    </div>
  )
}
