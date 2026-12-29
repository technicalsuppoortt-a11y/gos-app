import { translateText } from '../../i18n/display';
import { useRef, useState } from 'react'
import { api, ApiError, type SimState } from './api'
import type { Graph, FlowNode, Trigger } from './types'
import { evaluateAnswerRules } from '../../../functions/booking-automation.js'
import { formatDisplayMessage } from '../../i18n/display'
import { EVENT_LABELS, eventType, stepLook } from './canvas/icons'
import { stepTitle } from './canvas/tree'
import { isWorkspaceStep } from './graph'
import { useCalendarQuestions } from './workspaceData'

type EventTrigger = Extract<Trigger, { type: 'booking' | 'booking_answers' | 'crm' }>
const isEvent = (t: Trigger): t is EventTrigger => t.type === 'booking' || t.type === 'booking_answers' || t.type === 'crm'
const answersOf = (fields: Record<string, string>) => ({ customAnswers: Object.fromEntries(Object.entries(fields).filter(([k]) => k.startsWith('answer_')).map(([k, v]) => [k.slice(7), v])) })
const STEP_REASONS: Record<string, string> = { simulated_failure: 'you chose to test its failure' }

type Line = { from: 'user' | 'bot' | 'system'; text?: string; buttons?: { id?: string; title: string; type: string; url?: string }[]; file?: { kind: string; name: string; url: string; caption?: string } }

function matchesTrigger(graph: Graph | undefined, message: string, tags: string[], fields: Record<string, string>): boolean {
  const triggers = graph?.triggers ?? []
  if (!triggers.length) return true
  const norm = message.trim().toLowerCase()
  return triggers.some(trigger => {
    if (trigger.type === 'keyword') {
      if (trigger.match === 'any_message') return true
      const keywords = (trigger.keywords ?? []).map(k => String(k || '').trim().toLowerCase()).filter(Boolean)
      if (!keywords.length) return true
      return trigger.match === 'equals'
        ? keywords.some(k => norm === k)
        : keywords.some(k => norm.includes(k))
    }
    if (trigger.type === 'contact_updated') {
      return (trigger.rules ?? []).every(rule => {
        if (rule.op === 'has_tag') return tags.includes(rule.key)
        if (rule.op === 'is_set') return Boolean(fields[rule.key])
        return true
      })
    }
    return false
  })
}

function simulateGraphLocally(
  graph: Graph,
  input: string | null,
  current: SimState | null,
  contactPatch?: { tags?: string[]; fields?: Record<string, string> },
  skipWait = false,
  failNodes: string[] = [],
  event = false,
): SimState {
  const tags = [...new Set(contactPatch?.tags ?? current?.contact?.tags ?? [])]
  const fields: Record<string, string> = { ...(current?.contact?.fields ?? {}), ...(contactPatch?.fields ?? {}) }
  const messages: SimState['messages'] = []
  let nodeId: string | null = null
  const results: NonNullable<NonNullable<SimState['run']>['step_results']> = []

  if (event) {
    nodeId = graph.rootId ?? null
  } else if (skipWait && current?.run?.node_id) {
    const delayed = graph.nodes[current.run.node_id] as FlowNode | undefined
    nodeId = delayed?.targetId ?? null
  } else if (current?.run?.waiting_for && input !== null) {
    const waiting = graph.nodes[current.run.waiting_for] as FlowNode | undefined
    if (waiting?.type === 'question' && waiting.field) {
      fields[waiting.field] = input
      nodeId = waiting.targetId ?? null
    } else if (waiting?.type === 'send_message' && waiting.buttons?.length) {
      const btn = waiting.buttons.find(b => b.title.trim().toLowerCase() === input.trim().toLowerCase())
      nodeId = btn?.targetId ?? waiting.targetId ?? null
    } else {
      nodeId = waiting?.targetId ?? null
    }
  } else if (input !== null) {
    if (matchesTrigger(graph, input, tags, fields)) nodeId = graph.rootId ?? null
  } else if (contactPatch && matchesTrigger(graph, '', tags, fields)) {
    nodeId = graph.rootId ?? null
  }

  let run: SimState['run'] = null
  const visited = new Set<string>()
  while (nodeId && visited.size < 20 && !visited.has(nodeId)) {
    visited.add(nodeId)
    const node = graph.nodes[nodeId] as Record<string, any> | undefined
    if (!node) break
    if (isWorkspaceStep(node.type)) {
      const ok = !failNodes.includes(nodeId)
      results.push({ node_id: nodeId, ok, reason: ok ? null : 'simulated_failure' })
      nodeId = (ok ? node.targetId : node.failId) ?? null
    } else if (node.type === 'send_message') {
      const text = String(node.text || '').replace(/\{\{first_name\}\}/g, 'Visitor').replace(/\{\{fields\.([\w-]+)\}\}/g, (_, k) => fields[k] || '')
      const buttons = Array.isArray(node.buttons) ? node.buttons.map((b: any) => ({ id: b.id, title: String(b.title || ''), type: b.type || 'node', url: b.url })) : undefined
      messages.push({ text, ...(buttons?.length ? { buttons } : {}) })
      if (buttons?.some(b => b.type !== 'url')) {
        run = { state: 'waiting_reply', node_id: nodeId, waiting_for: nodeId, wake_at: null }
        break
      }
      nodeId = node.targetId ?? null
    } else if (node.type === 'question') {
      const text = String(node.text || '').replace(/\{\{first_name\}\}/g, 'Visitor')
      messages.push({ text })
      run = { state: 'waiting_reply', node_id: nodeId, waiting_for: nodeId, wake_at: null }
      break
    } else if (node.type === 'actions') {
      for (const act of Array.isArray(node.items) ? node.items : []) {
        if (act.type === 'add_tag' && act.tag && !tags.includes(act.tag)) tags.push(act.tag)
        if (act.type === 'remove_tag' && act.tag) {
          const idx = tags.indexOf(act.tag)
          if (idx >= 0) tags.splice(idx, 1)
        }
        if (act.type === 'set_field' && act.field) fields[act.field] = String(act.value ?? '')
        if (act.type === 'notify_admin' && act.text) messages.push({ text: `[Team notification] ${act.text}` })
      }
      nodeId = node.targetId ?? null
    } else if (node.type === 'condition') {
      if (node.source === 'answers') {
        nodeId = (evaluateAnswerRules(node.answerRules, answersOf(fields)).passed ? node.trueId : node.falseId) ?? null
        continue
      }
      const rules = Array.isArray(node.rules) ? node.rules : []
      const evalRule = (r: any) => r.op === 'has_tag' ? tags.includes(r.key) : r.op === 'is_set' ? Boolean(fields[r.key]) : true
      const matched = node.match === 'any' ? rules.some(evalRule) : rules.every(evalRule)
      nodeId = matched ? (node.trueId ?? null) : (node.falseId ?? null)
    } else if (node.type === 'wait_until') {
      run = { state: 'waiting_delay', node_id: nodeId, waiting_for: null, wake_at: new Date(Date.now() + 3600000).toISOString() }
      break
    } else if (node.type === 'smart_delay') {
      const mult = node.unit === 'days' ? 86400000 : node.unit === 'minutes' ? 60000 : 3600000
      const wakeAt = new Date(Date.now() + Math.max(1, Number(node.value) || 1) * mult).toISOString()
      run = { state: 'waiting_delay', node_id: nodeId, waiting_for: null, wake_at: wakeAt }
      break
    } else if (node.type === 'ai_agent') {
      messages.push({ text: node.instructions ? `[AI preview] ${String(node.instructions).slice(0, 200)}` : '[AI agent step]' })
      nodeId = node.exits?.done ?? node.targetId ?? null
    } else {
      nodeId = node.targetId ?? null
    }
  }

  if (results.length) run = { state: 'completed', node_id: null, waiting_for: null, wake_at: null, ...run, step_results: results }
  return { messages, run, contact: { tags, fields } }
}

/** Chats with the saved draft. Falls back to safe local graph simulation if the remote API is unreachable. */
export function Simulator({ flowId, graph, onClose }: { flowId: string; graph?: Graph; onClose: () => void }) {
  const [session, setSession] = useState(() => `s${Date.now()}`)
  const [lines, setLines] = useState<Line[]>([])
  const [state, setState] = useState<SimState | null>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [localMode, setLocalMode] = useState(false)

  const [failNodes, setFailNodes] = useState<string[]>([])
  const seenSteps = useRef(0)
  /** Steps that would book, save or send something only report here what they would have done. */
  const stepLines = (res: SimState, local: boolean): Line[] => {
    const all = res.run?.step_results ?? []
    const fresh = local ? all : all.slice(all.length < seenSteps.current ? 0 : seenSteps.current)
    seenSteps.current = local ? 0 : all.length
    return fresh.flatMap(r => {
      const node = graph?.nodes[r.node_id]
      if (!node) return []
      const name = [translateText(stepLook(node).label), stepTitle(node)].filter(Boolean).join(': ')
      return [{ from: 'system' as const, text: r.ok ? formatDisplayMessage('✓ {{0}} (test: nothing was really done)', name) : formatDisplayMessage('✗ {{0}} could not be done: {{1}}', name, translateText(STEP_REASONS[r.reason ?? ''] ?? r.reason ?? '')) }]
    })
  }

  const apply = (res: SimState, sent?: string, note?: string, local = localMode) => {
    const steps = stepLines(res, local)
    setLines(l => [
      ...l,
      ...(note ? [{ from: 'system' as const, text: note }] : []),
      ...(sent ? [{ from: 'user' as const, text: sent }] : []),
      ...steps,
      ...res.messages.map(m => ({ from: 'bot' as const, ...m })),
    ])
    setState(res)
  }

  const send = async (value: string) => {
    if (!value.trim()) return
    setError(null)
    if (localMode && graph) {
      apply(simulateGraphLocally(graph, value, state, undefined, false, failNodes), value)
      setText('')
      return
    }
    try {
      apply(await api.simulate(flowId, session, value, failNodes), value)
      setText('')
    } catch (e) {
      if (graph) {
        setLocalMode(true)
        apply(simulateGraphLocally(graph, value, state, undefined, false, failNodes), value, translateText('Simulating locally using the current flow draft (remote simulator unavailable).'), true)
        setText('')
        return
      }
      setError(e instanceof ApiError ? [e.message, ...e.errors].join(' ') : (e instanceof Error && e.message ? e.message : 'The simulator could not reach the API.'))
    }
  }

  const triggers = (graph?.triggers ?? []).filter(isEvent)
  const [eventIndex, setEventIndex] = useState(0)
  const [sample, setSample] = useState<Record<string, string>>({})
  const trigger = triggers[eventIndex] ?? triggers[0]
  const calendarQuestions = useCalendarQuestions(trigger && trigger.type !== 'crm' ? trigger.calendarIds : undefined)
  const usesAnswers = trigger?.type === 'booking_answers' || Object.values(graph?.nodes ?? {}).some(n => n.source === 'answers')
  const tomorrow = new Date(Date.now() + 86400000)
  const samples: { key: string; label: string; own?: boolean; value: string }[] = !trigger ? [] : [
    ...(trigger.type === 'crm' ? [{ key: 'lead_name', label: 'Lead name', value: 'Sara' }] : [
      { key: 'booking_service', label: 'Service', value: 'Consultation' },
      { key: 'booking_date', label: 'Date', value: `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}` },
      { key: 'booking_time', label: 'Time', value: '14:00' },
    ]),
    ...(usesAnswers ? calendarQuestions.map(q => ({ key: `answer_${q.id}`, label: q.label, own: true, value: '' })) : []),
  ]
  const runEvent = async () => {
    if (!trigger) return
    setError(null)
    const values = Object.fromEntries(samples.map(s => [s.key, sample[s.key] ?? s.value]).filter(([, v]) => v !== ''))
    if (values.booking_date && values.booking_time) {
      const at = new Date(`${values.booking_date}T${values.booking_time}`)
      if (!isNaN(at.getTime())) values.booking_at = at.toISOString()
    }
    const type = trigger.type === 'booking_answers' && trigger.answerRules ? 'booking.created' : eventType(trigger)
    const event = trigger.type === 'crm'
      ? { type, ...(trigger.pipelineId ? { pipelineId: trigger.pipelineId } : {}), ...(trigger.stageId ? { stageId: trigger.stageId } : {}), ...(trigger.event === 'tag_added' ? { tag: trigger.tag ?? 'vip' } : {}) }
      : { type, ...(trigger.calendarIds?.[0] ? { calendarId: trigger.calendarIds[0] } : {}) }
    const sent = `${translateText('Event')}: ${translateText(EVENT_LABELS[eventType(trigger)])}`
    const local = (note?: string) => {
      const starts = trigger.type !== 'booking_answers' || !trigger.answerRules
        || evaluateAnswerRules(trigger.answerRules, answersOf(values)).passed === (trigger.result === 'passed')
      seenSteps.current = 0
      apply(starts ? simulateGraphLocally(graph!, null, null, { fields: values }, false, failNodes, true) : { messages: [], run: null, contact: { tags: [], fields: values } }, sent, note, true)
      if (!starts) setLines(l => [...l, { from: 'system', text: translateText('The flow did not start: the answers don’t fit the trigger.') }])
    }
    if (localMode) { local(); return }
    try {
      seenSteps.current = 0
      const res = await api.simulateEvent(flowId, session, event, values, failNodes)
      apply(res, sent)
      if (!res.run) setLines(l => [...l, { from: 'system', text: translateText('The flow did not start: the trigger or its run limits don’t allow it.') }])
    } catch (e) {
      // A refusal is the answer; only an unreachable API falls back to the browser.
      if (e instanceof ApiError && e.status && e.status < 500) { setError([e.message, ...e.errors].join(' ')); return }
      setLocalMode(true)
      local(translateText('Simulating locally using the current flow draft (remote simulator unavailable).'))
    }
  }
  const testable = Object.entries(graph?.nodes ?? {}).filter(([, n]) => isWorkspaceStep(n.type))

  const skip = async () => {
    setError(null)
    if (localMode && graph) {
      apply(simulateGraphLocally(graph, null, state, undefined, true, failNodes))
      return
    }
    try {
      apply(await api.skipDelay(flowId, session))
    } catch (e) {
      if (graph) {
        setLocalMode(true)
        apply(simulateGraphLocally(graph, null, state, undefined, true, failNodes), undefined, translateText('Simulating locally using the current flow draft.'), true)
        return
      }
      setError(e instanceof ApiError ? [e.message, ...e.errors].join(' ') : (e instanceof Error && e.message ? e.message : 'The simulator could not reach the API.'))
    }
  }

  // Labels and fields of the test contact, set the way the inbox sets them.
  const [tags, setTags] = useState('')
  const [fieldKey, setFieldKey] = useState('')
  const [fieldValue, setFieldValue] = useState('')
  const updateContact = async (body: { tags?: string[]; fields?: Record<string, string> }, note: string) => {
    setError(null)
    if (localMode && graph) {
      const res = simulateGraphLocally(graph, null, state, body, false, failNodes)
      const steps = stepLines(res, true)
      setLines(l => [...l, { from: 'system', text: note }, ...steps, ...res.messages.map(m => ({ from: 'bot' as const, ...m }))])
      setState(s => ({ ...res, run: res.run ?? s?.run ?? null }))
      return
    }
    try {
      const res = await api.simulateContact(flowId, session, { ...body, failNodes })
      const steps = stepLines(res, false)
      setLines(l => [...l, { from: 'system', text: note }, ...steps, ...res.messages.map(m => ({ from: 'bot' as const, ...m }))])
      setState(s => ({ ...res, run: res.run ?? s?.run ?? null }))
    } catch (e) {
      if (graph) {
        setLocalMode(true)
        const res = simulateGraphLocally(graph, null, state, body, false, failNodes)
        const steps = stepLines(res, true)
        setLines(l => [...l, { from: 'system', text: note }, ...steps, ...res.messages.map(m => ({ from: 'bot' as const, ...m }))])
        setState(s => ({ ...res, run: res.run ?? s?.run ?? null }))
        return
      }
      setError(e instanceof ApiError ? [e.message, ...e.errors].join(' ') : (e instanceof Error && e.message ? e.message : 'The simulator could not reach the API.'))
    }
  }

  return (
    <aside className="fb-sim" aria-label={translateText("Test this flow")}>
      <header className="fb-sim-head">
        <strong>{translateText("Test")}</strong>
        <button type="button" className="fb-btn fb-btn-ghost" onClick={() => { setSession(`s${Date.now()}`); setLines([]); setState(null); seenSteps.current = 0; setLocalMode(false); setError(null) }}>{translateText("Restart")}</button>
        <button type="button" className="fb-btn fb-btn-ghost" onClick={onClose} aria-label={translateText("Close test panel")}>{translateText("Close")}</button>
      </header>
      <div className="fb-sim-log" aria-live="polite">
        {lines.length === 0 && <p className="fb-muted">{translateText(triggers.length ? "Run the event below to start the draft." : "Send a trigger keyword, or set a label or field below, to start the draft.")}</p>}
        {lines.map((l, i) => (
          <div key={i} className={`fb-bubble from-${l.from}`} dir="auto">
            {l.text}
            {l.file && <a className="fb-bubble-file" href={l.file.url} target="_blank" rel="noreferrer">📎 {translateText(l.file.kind)}: {l.file.name}{l.file.caption ? ` — ${l.file.caption}` : ''}</a>}
            {l.buttons?.map((b, j) => b.type === 'url'
              ? <a key={j} className="fb-bubble-btn" href={b.url} target="_blank" rel="noreferrer">{b.title}</a>
              : <button key={j} type="button" className="fb-bubble-btn" onClick={() => send(b.title)}>{b.title}</button>)}
          </div>
        ))}
      </div>
      {state?.run?.state === 'waiting_delay' && (
        <div className="fb-sim-note">{translateText("Waiting until ")}{new Date(state.run.wake_at!).toLocaleString('en-US')} <button type="button" className="fb-btn fb-btn-soft" onClick={skip}>{translateText("Skip wait")}</button></div>
      )}
      {state?.contact && (
        <dl className="fb-sim-contact">
          <dt>{translateText("Tags")}</dt><dd>{state.contact.tags.join(', ') || '—'}</dd>
          {Object.entries(state.contact.fields).map(([k, v]) => <div key={k}><dt>{k}</dt><dd dir="auto">{v}</dd></div>)}
        </dl>
      )}
      {trigger && (
        <details key={session} className="fb-sim-contact-edit" open>
          <summary>{translateText('Calendar or CRM event')}</summary>
          <form className="fb-sim-event" onSubmit={e => { e.preventDefault(); e.currentTarget.closest('details')!.open = false; runEvent() }}>
            <select aria-label={translateText('Event')} value={triggers.indexOf(trigger)} onChange={e => setEventIndex(Number(e.target.value))}>
              {triggers.map((t, i) => <option key={i} value={i}>{translateText(EVENT_LABELS[eventType(t)])}</option>)}
            </select>
            {samples.map(s => <label key={s.key}><span>{s.own ? <bdi>{s.label}</bdi> : translateText(s.label)}</span><input dir="auto" value={sample[s.key] ?? s.value} onChange={e => setSample({ ...sample, [s.key]: e.target.value })} /></label>)}
            <button type="submit" className="fb-btn fb-btn-primary">{translateText('Run event')}</button>
          </form>
        </details>
      )}
      {testable.length > 0 && (
        <details className="fb-sim-contact-edit">
          <summary>{translateText('Test a failure')}</summary>
          {testable.map(([id, n]) => <label key={id} className="fb-check"><input type="checkbox" checked={failNodes.includes(id)} onChange={e => setFailNodes(f => e.target.checked ? [...f, id] : f.filter(x => x !== id))} /><span>{translateText(stepLook(n).label)} <bdi className="fb-muted">{stepTitle(n)}</bdi></span></label>)}
        </details>
      )}
      <details className="fb-sim-contact-edit">
        <summary>{translateText("Labels and fields (as in the inbox)")}</summary>
        <form className="fb-inline" onSubmit={e => { e.preventDefault(); const list = tags.split(/[,،]/).map(t => t.trim()).filter(Boolean); updateContact({ tags: list }, `${translateText("Labels")}: ${list.join(', ') || '—'}`) }}>
          <label htmlFor="sim-tags" className="sr-only">{translateText("Labels")}</label>
          <input id="sim-tags" dir="auto" placeholder={translateText("Labels, comma separated")} value={tags} onChange={e => setTags(e.target.value)} />
          <button type="submit" className="fb-btn fb-btn-soft">{translateText("Set")}</button>
        </form>
        <form className="fb-inline" onSubmit={e => { e.preventDefault(); if (fieldKey.trim()) updateContact({ fields: { [fieldKey.trim()]: fieldValue } }, `${fieldKey.trim()} = ${fieldValue || '—'}`) }}>
          <label htmlFor="sim-fk" className="sr-only">{translateText("Field")}</label>
          <input id="sim-fk" placeholder="booking_at" value={fieldKey} onChange={e => setFieldKey(e.target.value)} />
          <label htmlFor="sim-fv" className="sr-only">{translateText("Value")}</label>
          <input id="sim-fv" dir="auto" placeholder="2026-11-25 20:30" value={fieldValue} onChange={e => setFieldValue(e.target.value)} />
          <button type="submit" className="fb-btn fb-btn-soft">{translateText("Set")}</button>
        </form>
      </details>
      {error && <p className="fb-error" role="alert">{translateText(error)}</p>}
      <form className="fb-sim-input" onSubmit={e => { e.preventDefault(); send(text) }}>
        <label htmlFor="sim-text" className="sr-only">{translateText("Message")}</label>
        <input id="sim-text" dir="auto" value={text} onChange={e => setText(e.target.value)} placeholder={translateText("Type a message")} />
        <button type="submit" className="fb-btn fb-btn-primary">{translateText("Send")}</button>
      </form>
    </aside>
  )
}
