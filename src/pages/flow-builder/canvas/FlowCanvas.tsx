import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CalendarDays, Contact, CornerDownRight, Maximize2, MessageSquare, Plus, Search, Tag, X, Zap, ZoomIn, ZoomOut } from 'lucide-react'
import { ACTION_ICONS as PICK_ICONS, ACTION_LABELS, STEP_ICONS as ICONS, stepLook, triggerTitle } from './icons'
import { formatDisplayMessage, translateText, useUILanguage } from '../../../i18n/display'
import type { AnswerRule } from '../../../../functions/booking-automation.js'
import { Inspector, TriggerFields } from '../Inspector'
import { useCalendars, usePipelines } from '../workspaceData'
import { ConfirmStepDelete } from '../ConfirmStepDelete'
import { NODE_META, type FlowNode, type Graph, type NodeType, type Trigger } from '../types'
import { PICK_GROUPS, PICK_ITEMS, START, deleteStep, getLink, insertStep, layoutTree, nodeFromPick, setLink, stepTitle, type LayoutItem, type PickItem, type Slot } from './tree'
import './flowCanvas.css'


type Panel =
  | { kind: 'pick'; slot: Slot }
  | { kind: 'step'; id: string }
  | { kind: 'trigger'; index: number }
  | { kind: 'new-trigger' }

type Props = {
  graph: Graph
  onChange: (graph: Graph) => void
  stats?: Record<string, { sent: number }>
  /** Replaces the drawer (e.g. the test chat). */
  side?: ReactNode
}

/** The horizontal workflow canvas: trigger first, steps to the inline end, If/Else splits into rows. */
export function FlowCanvas({ graph, onChange, stats, side }: Props) {
  useUILanguage()
  const [panel, setPanel] = useState<Panel | null>(null)
  const [zoom, setZoom] = useState(1)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const tree = useMemo(() => layoutTree(graph), [graph])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPanel(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  // A step that no longer exists closes its drawer.
  useEffect(() => { if (panel?.kind === 'step' && !graph.nodes[panel.id]) setPanel(null) }, [graph, panel])

  const clampZoom = (z: number) => Math.min(1.5, Math.max(0.4, Math.round(z * 100) / 100))
  const fit = () => {
    const v = viewport.current, s = stage.current
    if (!v || !s) return
    const w = s.scrollWidth / zoom, h = s.scrollHeight / zoom
    setZoom(clampZoom(Math.min(1, (v.clientWidth - 48) / w, (v.clientHeight - 48) / h)))
  }

  // Drag the empty canvas to pan; Ctrl/⌘ + wheel zooms.
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null)
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button, input, textarea, select, a')) return
    const v = viewport.current!
    drag.current = { x: e.clientX, y: e.clientY, left: v.scrollLeft, top: v.scrollTop }
    v.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current, v = viewport.current
    if (!d || !v) return
    v.scrollLeft = d.left - (e.clientX - d.x)
    v.scrollTop = d.top - (e.clientY - d.y)
  }
  const onWheel = (e: React.WheelEvent) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(z => clampZoom(z - e.deltaY * 0.002)) } }

  const change = (next: Graph) => onChange(next)
  const addStep = (slot: Slot, item: PickItem) => {
    const { graph: next, id } = insertStep(graph, slot, nodeFromPick(item))
    change(next)
    setPanel({ kind: 'step', id })
  }
  const goTo = (slot: Slot, target: string) => { change(setLink(graph, slot, target)); setPanel(null) }
  const removeStep = (id: string) => {
    setDeleteId(id)
  }
  const setTriggers = (triggers: Trigger[]) => change({ ...graph, triggers })

  const isActive = (slot: Slot) => panel?.kind === 'pick' && panel.slot.source === slot.source && panel.slot.handle === slot.handle
  const Join = ({ slot }: { slot: Slot }) => (
    <span className="fbc-join">
      <i className="fbc-wire" />
      <button type="button" className={`fbc-plus${isActive(slot) ? ' is-active' : ''}`} aria-label={translateText('Add a step here')} title={translateText('Add a step here')} onClick={() => setPanel({ kind: 'pick', slot })}><Plus size={14} /></button>
      <i className="fbc-wire" />
    </span>
  )
  const End = () => <span className="fbc-end">{translateText('End')}</span>

  const View = ({ item, slot }: { item: LayoutItem | null; slot: Slot }): ReactNode => {
    if (!item) return <End />
    if (item.kind === 'goto') {
      const target = graph.nodes[item.id]
      return (
        <span className="fbc-goto">
          <button type="button" onClick={() => setPanel({ kind: 'step', id: item.id })}><CornerDownRight size={14} />{translateText('Go to')}: <bdi>{target ? (stepTitle(target) || translateText(stepLook(target).label)) : '…'}</bdi></button>
          <button type="button" className="fbc-goto-x" aria-label={translateText('Remove link')} onClick={() => change(setLink(graph, slot, null))}><X size={12} /></button>
        </span>
      )
    }
    const outs = item.outs
    return (
      <div className="fbc-seq">
        <StepCard id={item.id} node={item.node} selected={panel?.kind === 'step' && panel.id === item.id} stat={stats?.[item.id]?.sent} onOpen={() => setPanel({ kind: 'step', id: item.id })} />
        {outs.length === 1 && outs[0].handle === 'next' && <><Join slot={{ source: item.id, handle: 'next' }} /><View item={outs[0].child} slot={{ source: item.id, handle: 'next' }} /></>}
        {(outs.length > 1 || (outs.length === 1 && outs[0].handle !== 'next')) && (
          <>
            <i className="fbc-wire fbc-stub" />
            <div className="fbc-branches">
              {outs.map(o => {
                const s = { source: item.id, handle: o.handle }
                return (
                  <div key={o.handle} className="fbc-branch">
                    <i className="fbc-wire fbc-stub" />
                    <span className="fbc-lbl" dir="auto">{o.authored ? o.label : translateText(branchLabel(item.node, o.handle, o.label))}</span>
                    <Join slot={s} />
                    <View item={o.child} slot={s} />
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
    )
  }

  const drawer = side ?? (panel && (
    <aside className="fbc-drawer" aria-label={translateText(panel.kind === 'pick' ? 'Add a step' : 'Step settings')}>
      {panel.kind === 'pick' && <Picker graph={graph} slot={panel.slot} onPick={item => addStep(panel.slot, item)} onGoTo={id => goTo(panel.slot, id)} onClose={() => setPanel(null)} />}
      {panel.kind === 'new-trigger' && <TriggerPicker onPick={t => { setTriggers([...graph.triggers, t]); setPanel({ kind: 'trigger', index: graph.triggers.length }) }} onClose={() => setPanel(null)} />}
      {panel.kind === 'trigger' && graph.triggers[panel.index] && (
        <>
          <DrawerHead title={translateText('Trigger')} hint={translateText('Starts this automation')} onClose={() => setPanel(null)} />
          <div className="fbc-drawer-body fb-inspector-body">
            <TriggerFields trigger={graph.triggers[panel.index]} onChange={t => setTriggers(graph.triggers.map((x, i) => i === panel.index ? t : x))} />
            <button type="button" className="fb-btn fb-btn-danger" onClick={() => { setTriggers(graph.triggers.filter((_, i) => i !== panel.index)); setPanel(null) }}>{translateText('Delete trigger')}</button>
          </div>
        </>
      )}
      {panel.kind === 'step' && graph.nodes[panel.id] && (
        <>
          <DrawerHead title={translateText(stepLook(graph.nodes[panel.id]).label)} hint={translateText(NODE_META[graph.nodes[panel.id].type].hint)} icon={graph.nodes[panel.id].type} onClose={() => setPanel(null)} />
          <div className="fbc-drawer-body">
            <Inspector key={panel.id} kind="step" id={panel.id} node={graph.nodes[panel.id]}
              onChange={n => change({ ...graph, nodes: { ...graph.nodes, [panel.id]: n } })}
              onDelete={() => removeStep(panel.id)} />
          </div>
        </>
      )}
    </aside>
  ))

  return (
    <div className="fbc-wrap">
      <div className="fbc-area">
        <div ref={viewport} className="fbc-viewport" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => { drag.current = null }} onWheel={onWheel}>
          <div ref={stage} className="fbc-stage" style={{ zoom }}>
            <div className="fbc-row">
              <div className="fbc-triggers">
                {graph.triggers.map((t, i) => (
                  <button key={i} type="button" className={`fbc-card fbc-trigger${panel?.kind === 'trigger' && panel.index === i ? ' is-selected' : ''}`} onClick={() => setPanel({ kind: 'trigger', index: i })}>
                    <span className="fbc-head"><span className="fbc-tile"><Zap size={16} /></span><span className="fbc-titles"><span className="fbc-kind">{translateText('Trigger')}</span><span className="fbc-title">{translateText(triggerTitle(t))}</span></span></span>
                    <TriggerSummary trigger={t} />
                  </button>
                ))}
                <button type="button" className={`fbc-add-trigger${graph.triggers.length ? '' : ' is-empty'}`} onClick={() => setPanel({ kind: 'new-trigger' })}>
                  <Plus size={16} />{translateText(graph.triggers.length ? 'Add new trigger' : 'Add a trigger')}
                  {!graph.triggers.length && <small>{translateText('Choose what starts this automation')}</small>}
                </button>
              </div>
              <Join slot={{ source: START, handle: 'next' }} />
              <View item={tree.main} slot={{ source: START, handle: 'next' }} />
            </div>
            {tree.unconnected.length > 0 && (
              <section className="fbc-unconnected" aria-label={translateText('Unconnected steps')}>
                <p className="fbc-section-title">{translateText('Unconnected steps')}<small>{translateText('These steps never run. Link them with “Go to” or delete them.')}</small></p>
                {tree.unconnected.map(item => <div key={item.id} className="fbc-row"><View item={item} slot={{ source: '', handle: '' }} /></div>)}
              </section>
            )}
          </div>
        </div>
        <div className="fbc-zoom" role="toolbar" aria-label={translateText('Zoom')}>
          <button type="button" aria-label={translateText('Zoom out')} title={translateText('Zoom out')} onClick={() => setZoom(z => clampZoom(z - 0.1))}><ZoomOut size={16} /></button>
          <button type="button" className="fbc-zoom-value" aria-label={translateText('Reset zoom')} title={translateText('Reset zoom')} onClick={() => setZoom(1)}><span dir="ltr">{Math.round(zoom * 100)}%</span></button>
          <button type="button" aria-label={translateText('Zoom in')} title={translateText('Zoom in')} onClick={() => setZoom(z => clampZoom(z + 0.1))}><ZoomIn size={16} /></button>
          <i />
          <button type="button" aria-label={translateText('Fit to screen')} title={translateText('Fit to screen')} onClick={fit}><Maximize2 size={16} /></button>
        </div>
      </div>
      {drawer}
      {deleteId && graph.nodes[deleteId] && <ConfirmStepDelete
        name={stepTitle(graph.nodes[deleteId]) || translateText(stepLook(graph.nodes[deleteId]).label)}
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          change(deleteStep(graph, deleteId))
          setDeleteId(null)
          setPanel(null)
        }}
      />}
    </div>
  )
}

function branchLabel(node: FlowNode, handle: string, label: string) {
  if (node.type === 'condition') return handle === 'true' ? 'Yes' : 'No'
  return label
}

function TriggerSummary({ trigger: t }: { trigger: Trigger }) {
  const rules = t.rules ?? []
  if (t.type === 'keyword' && t.match !== 'any_message' && !t.keywords.length) return <span className="fbc-sum fbc-muted">{translateText('Add keywords')}</span>
  return (
    <span className="fbc-sum">
      {t.type === 'booking_answers' && t.answerRules?.questions.map((q, i) => <span key={`q${i}`} className="fbc-rule">{answerText(q)}</span>)}
      {(t.type === 'booking' || t.type === 'booking_answers') && <CalendarNames ids={t.calendarIds} />}
      {t.type === 'crm' && !t.tag && (t.stageId ? <StageName pipelineId={t.pipelineId} stageId={t.stageId} /> : translateText(t.event === 'stage_changed' ? 'Any stage' : t.event === 'tag_added' ? 'Any tag' : 'Any pipeline'))}
      {t.type === 'crm' && t.tag && <bdi className="fbc-chip">{t.tag}</bdi>}
      {t.type === 'keyword' && t.keywords.length > 0 && <span className="fbc-chips">{t.keywords.slice(0, 4).map(k => <bdi key={k} className="fbc-chip">{k}</bdi>)}{t.keywords.length > 4 && <span className="fbc-muted">+{t.keywords.length - 4}</span>}</span>}
      {rules.map((r, i) => <span key={i} className="fbc-rule">{ruleText(r)}</span>)}
    </span>
  )
}

const ANSWER_OPS: Record<AnswerRule['op'], string> = { gte: '≥', lte: '≤', gt: '>', lt: '<', equals: '=', not_equals: '≠', contains: 'contains', in: 'is one of', is_set: 'is answered' }
const answerText = (q: AnswerRule) => <><bdi>{q.label || '…'}</bdi> {translateText(ANSWER_OPS[q.op])} <bdi>{q.op === 'in' ? (q.values ?? []).join(', ') : q.op === 'is_set' ? '' : q.value}</bdi></>

function ruleText(r: NonNullable<FlowNode['rules']>[number]) {
  const key = r.key || '…'
  switch (r.op) {
    case 'has_tag': return <>{translateText('Has label')} <bdi>{key}</bdi></>
    case 'not_has_tag': return <>{translateText('Has no label')} <bdi>{key}</bdi></>
    case 'is_set': return <><bdi>{key}</bdi> {translateText('is set')}</>
    case 'not_set': return <><bdi>{key}</bdi> {translateText('is empty')}</>
    case 'equals': return <><bdi>{key}</bdi> = <bdi>{r.value ?? ''}</bdi></>
    case 'not_equals': return <><bdi>{key}</bdi> ≠ <bdi>{r.value ?? ''}</bdi></>
    case 'contains': return <><bdi>{key}</bdi> {translateText('contains')} <bdi>{r.value ?? ''}</bdi></>
  }
}

function StepCard({ id, node, selected, stat, onOpen }: { id: string; node: FlowNode; selected: boolean; stat?: number; onOpen: () => void }) {
  const { Icon, label: title } = stepLook(node)
  return (
    <button type="button" className={`fbc-card${selected ? ' is-selected' : ''}${node.type === 'comment' ? ' is-note' : ''}`} onClick={onOpen} data-step={id}>
      <span className="fbc-head">
        <span className="fbc-tile"><Icon size={16} /></span>
        <span className="fbc-titles"><span className="fbc-title">{translateText(title)}</span></span>
        {stat !== undefined && <span className="fbc-stat" title={translateText('Contacts that reached this step')}>{stat}</span>}
      </span>
      <StepSummary node={node} />
    </button>
  )
}

function StepSummary({ node }: { node: FlowNode }) {
  const empty = <span className="fbc-muted">{translateText('Click to set it up')}</span>
  switch (node.type) {
    case 'send_message': case 'question': case 'comment':
      return <span className="fbc-sum" dir="auto">{node.text?.trim() ? node.text : empty}{node.type === 'question' && node.field ? <span className="fbc-muted"> → <bdi>{node.field}</bdi></span> : null}</span>
    case 'actions':
      return <span className="fbc-sum">{(node.items ?? []).length ? node.items!.map((a, i) => <span key={i} className="fbc-rule">{(node.items!.length > 1) && <>{translateText(ACTION_LABELS[a.type])}: </>}<bdi>{a.tag || a.field || a.text || a.url || '…'}</bdi>{a.type === 'set_field' && a.value ? <> = <bdi>{a.value}</bdi></> : null}</span>) : empty}</span>
    case 'condition':
      if (node.source === 'answers') return <span className="fbc-sum">{node.answerRules?.questions.length ? node.answerRules.questions.map((q, i) => <span key={i} className="fbc-rule">{answerText(q)}</span>) : empty}</span>
      return <span className="fbc-sum">{(node.rules ?? []).length ? node.rules!.map((r, i) => <span key={i} className="fbc-rule">{i > 0 && <b>{translateText(node.match === 'any' ? 'or' : 'and')} </b>}{ruleText(r)}</span>) : empty}</span>
    case 'smart_delay':
      return <span className="fbc-sum">{formatDisplayMessage('Wait {{0}} {{1}}', node.value ?? 1, translateText(node.unit ?? 'hours'))}</span>
    case 'wait_until':
      return <span className="fbc-sum">{node.field ? <>{node.value} {translateText(node.unit ?? 'hours')} {translateText(node.direction === 'after' ? 'after' : 'before')} <bdi>{node.field}</bdi></> : empty}</span>
    case 'send_file':
      return <span className="fbc-sum" dir="auto">{node.fileId ? (node.caption || translateText('File from the library')) : empty}</span>
    case 'ai_agent':
      return <span className="fbc-sum">{translateText(node.endpoint ? 'External agent' : 'Your workspace AI agent')}</span>
    case 'send_template': case 'send_email': case 'notify_team':
      return <span className="fbc-sum" dir="auto">{stepTitle(node).trim() || empty}</span>
    case 'booking_action':
      return <span className="fbc-sum">{translateText(node.action === 'create' ? 'At the saved date and time' : node.bookingRef === 'next' ? 'The customer’s next appointment' : 'The one in this automation')}</span>
    case 'crm_action': {
      const text = node.tag || node.note || node.owner || Object.keys(node.fields ?? {}).join(', ')
      return <span className="fbc-sum" dir="auto">{node.stageId ? <StageName pipelineId={node.pipelineId} stageId={node.stageId} /> : text || (node.action === 'upsert_lead' ? translateText('Save the contact in the CRM') : empty)}</span>
    }
  }
}

function CalendarNames({ ids }: { ids?: string[] }) {
  const names = useCalendars().filter(c => ids?.includes(c.id)).map(c => c.name)
  return <bdi>{names.join(', ') || translateText('All calendars')}</bdi>
}

function StageName({ pipelineId, stageId }: { pipelineId?: string; stageId: string }) {
  const label = usePipelines().find(p => p.id === pipelineId)?.stages.find(s => s.id === stageId)?.label
  return <>{label ? translateText(label) : <bdi>{stageId}</bdi>}</>
}

function DrawerHead({ title, hint, icon, onClose }: { title: string; hint?: string; icon?: NodeType; onClose: () => void }) {
  const Icon = icon ? ICONS[icon] : null
  return (
    <header className="fbc-drawer-head">
      {Icon && <span className="fbc-tile"><Icon size={16} /></span>}
      <div><h2>{title}</h2>{hint && <p>{hint}</p>}</div>
      <button type="button" className="fbc-icon-btn" aria-label={translateText('Close')} onClick={onClose}><X size={16} /></button>
    </header>
  )
}

function Picker({ graph, slot, onPick, onGoTo, onClose }: { graph: Graph; slot: Slot; onPick: (item: PickItem) => void; onGoTo: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const match = (...texts: string[]) => { const s = q.trim().toLowerCase(); return !s || texts.some(t => t.toLowerCase().includes(s) || translateText(t).toLowerCase().includes(s)) }
  const items = PICK_ITEMS.filter(i => match(i.label, i.hint))
  const free = !getLink(graph, slot) && slot.source !== START
  const targets = free ? Object.entries(graph.nodes).filter(([id, n]) => id !== slot.source && n.type !== 'comment' && match(NODE_META[n.type].label, stepTitle(n))) : []
  return (
    <>
      <DrawerHead title={translateText('Add a step')} hint={translateText('Pick what happens next')} onClose={onClose} />
      <div className="fbc-search"><Search size={16} aria-hidden="true" /><input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={translateText('Search steps')} aria-label={translateText('Search steps')} dir="auto" /></div>
      <div className="fbc-drawer-body fbc-pick-list">
        {PICK_GROUPS.map(g => {
          const list = items.filter(i => i.group === g)
          if (!list.length) return null
          return (
            <div key={g} role="group" aria-label={translateText(g)}>
              <p className="fbc-group">{translateText(g)}</p>
              {list.map(i => {
                const Icon = PICK_ICONS[i.key] ?? ICONS[i.type]
                return <button key={i.key} type="button" className="fbc-pick" onClick={() => onPick(i)}><span className="fbc-tile"><Icon size={16} /></span><span><b>{translateText(i.label)}</b><small>{translateText(i.hint)}</small></span></button>
              })}
            </div>
          )
        })}
        {targets.length > 0 && (
          <div role="group" aria-label={translateText('Go to step')}>
            <p className="fbc-group">{translateText('Go to step')}</p>
            {targets.map(([id, n]) => {
              const Icon = ICONS[n.type]
              return <button key={id} type="button" className="fbc-pick" onClick={() => onGoTo(id)}><span className="fbc-tile"><Icon size={16} /></span><span><b>{translateText(stepLook(n).label)}</b><small dir="auto">{stepTitle(n) || translateText('Jump to this step')}</small></span></button>
            })}
          </div>
        )}
        {!items.length && !targets.length && <p className="fbc-muted fbc-empty">{translateText('No steps match your search.')}</p>}
      </div>
    </>
  )
}

const TRIGGER_CHOICES: { group: string; label: string; hint: string; make: () => Trigger }[] = [
  { group: 'Messages', label: 'Message contains', hint: 'A keyword anywhere in the message', make: () => ({ type: 'keyword', match: 'contains', keywords: [] }) },
  { group: 'Messages', label: 'Message is exactly', hint: 'The whole message matches a keyword', make: () => ({ type: 'keyword', match: 'equals', keywords: [] }) },
  { group: 'Messages', label: 'Any message', hint: 'Every incoming message', make: () => ({ type: 'keyword', match: 'any_message', keywords: [] }) },
  { group: 'Calendar', label: 'Appointment booked', hint: 'Someone books a new appointment', make: () => ({ type: 'booking', event: 'created' }) },
  { group: 'Calendar', label: 'Appointment confirmed', hint: 'An appointment is approved or paid', make: () => ({ type: 'booking', event: 'confirmed' }) },
  { group: 'Calendar', label: 'Appointment rescheduled', hint: 'The date or time changes', make: () => ({ type: 'booking', event: 'rescheduled' }) },
  { group: 'Calendar', label: 'Appointment canceled', hint: 'By the customer or your team', make: () => ({ type: 'booking', event: 'canceled' }) },
  { group: 'Calendar', label: 'Booking answers match', hint: 'For example, the budget is high enough', make: () => ({ type: 'booking_answers', result: 'passed' }) },
  { group: 'Calendar', label: 'Booking answers don’t match', hint: 'The answers miss your conditions', make: () => ({ type: 'booking_answers', result: 'failed' }) },
  { group: 'CRM', label: 'New lead', hint: 'A lead is added to the CRM', make: () => ({ type: 'crm', event: 'lead_created' }) },
  { group: 'CRM', label: 'Lead stage changed', hint: 'A lead moves to another stage', make: () => ({ type: 'crm', event: 'stage_changed' }) },
  { group: 'CRM', label: 'Lead tag added', hint: 'A lead gets a tag', make: () => ({ type: 'crm', event: 'tag_added' }) },
  { group: 'CRM', label: 'Lead owner changed', hint: 'A lead is assigned to a teammate', make: () => ({ type: 'crm', event: 'owner_changed' }) },
  { group: 'Contact', label: 'Label added', hint: 'The conversation gets a label', make: () => ({ type: 'contact_updated', rules: [{ op: 'has_tag', key: '' }] }) },
  { group: 'Contact', label: 'Field is set', hint: 'A contact field gets a value', make: () => ({ type: 'contact_updated', rules: [{ op: 'is_set', key: '' }] }) },
  { group: 'Contact', label: 'Field equals', hint: 'A contact field gets a given value', make: () => ({ type: 'contact_updated', rules: [{ op: 'equals', key: '', value: '' }] }) },
]

function TriggerPicker({ onPick, onClose }: { onPick: (t: Trigger) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const s = q.trim().toLowerCase()
  const list = TRIGGER_CHOICES.filter(c => !s || [c.label, c.hint, translateText(c.label), translateText(c.hint)].some(t => t.toLowerCase().includes(s)))
  return (
    <>
      <DrawerHead title={translateText('Add a trigger')} hint={translateText('Choose what starts this automation')} onClose={onClose} />
      <div className="fbc-search"><Search size={16} aria-hidden="true" /><input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={translateText('Search triggers')} aria-label={translateText('Search triggers')} dir="auto" /></div>
      <div className="fbc-drawer-body fbc-pick-list">
        {['Messages', 'Calendar', 'CRM', 'Contact'].map(g => list.some(c => c.group === g) && (
          <div key={g} role="group" aria-label={translateText(g)}>
            <p className="fbc-group">{translateText(g)}</p>
            {list.filter(c => c.group === g).map(c => {
              const Icon = { Messages: MessageSquare, Calendar: CalendarDays, CRM: Contact }[c.group] ?? Tag
              return <button key={c.label} type="button" className="fbc-pick" onClick={() => onPick(c.make())}><span className="fbc-tile"><Icon size={16} /></span><span><b>{translateText(c.label)}</b><small>{translateText(c.hint)}</small></span></button>
            })}
          </div>
        ))}
        {!list.length && <p className="fbc-muted fbc-empty">{translateText('No triggers match your search.')}</p>}
      </div>
    </>
  )
}

