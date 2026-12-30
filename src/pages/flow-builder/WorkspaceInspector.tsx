import { useId, type ReactNode } from 'react'
import { formatDisplayMessage, translateText } from '../../i18n/display'
import type { AnswerRules } from '../../../functions/booking-automation.js'
import { AnswerRulesEditor, newAnswerRule } from './AnswerRulesEditor'
import type { BookingAction, CrmAction, FlowNode, TemplateValue, Trigger } from './types'
import { useCalendarQuestions, useCalendars, usePipelines, useTeamMembers, useVariables, useWaTemplates, VARIABLE_GROUPS, variableToken } from './workspaceData'

type EventTrigger = Extract<Trigger, { type: 'booking' | 'booking_answers' | 'crm' }>
type StepProps = { node: FlowNode; set: (patch: Partial<FlowNode>) => void }

/** An empty choice is left out: the API refuses blank ids. */
const orNone = (value: string) => value || undefined

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return <div className="fb-field"><label htmlFor={id}>{translateText(label)}</label>{children(id)}</div>
}

function VariableOptions() {
  const variables = useVariables()
  return <>{VARIABLE_GROUPS.map(group => {
    const list = variables.filter(v => v.group === group)
    return list.length > 0 && <optgroup key={group} label={translateText(group)}>{list.map(v => <option key={v.key} value={v.key}>{group === 'Booking answers' ? v.label : translateText(v.label)}</option>)}</optgroup>
  })}</>
}

/** Adds a contact, appointment or CRM value to the end of a text. */
export function InsertVariable({ onInsert }: { onInsert: (token: string) => void }) {
  return <select className="fb-insert" aria-label={translateText('Insert a value')} value="" onChange={e => e.target.value && onInsert(variableToken(e.target.value))}>
    <option value="">+ {translateText('Insert a value')}</option><VariableOptions />
  </select>
}

function TextField({ label, value, onChange, rows, placeholder, variables = true }: { label: string; value?: string; onChange: (v: string) => void; rows?: number; placeholder?: string; variables?: boolean }) {
  return <Field label={label}>{id => <>
    {rows ? <textarea id={id} dir="auto" rows={rows} value={value ?? ''} onChange={e => onChange(e.target.value)} />
      : <input id={id} dir="auto" placeholder={placeholder} value={value ?? ''} onChange={e => onChange(e.target.value)} />}
    {variables && <InsertVariable onInsert={token => onChange(value ? `${value} ${token}` : token)} />}
  </>}</Field>
}

function PipelineFields({ pipelineId, stageId, change, any, own = 'The lead’s own pipeline' }: { pipelineId?: string; stageId?: string; change: (patch: { pipelineId?: string; stageId?: string }) => void; any: string; own?: string }) {
  const pipelines = usePipelines()
  const pipeline = pipelines.find(p => p.id === pipelineId) ?? (pipelines.length === 1 ? pipelines[0] : undefined)
  return <>
    <Field label="Pipeline">{id => <select id={id} value={pipelineId ?? ''} onChange={e => change({ pipelineId: orNone(e.target.value), stageId: undefined })}>
      <option value="">{translateText(own)}</option>
      {pipelines.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>}</Field>
    <Field label="Stage">{id => <select id={id} value={stageId ?? ''} onChange={e => change({ pipelineId: pipelineId ?? pipeline?.id, stageId: orNone(e.target.value) })}>
      <option value="">{translateText(pipeline ? any : 'Choose a pipeline first')}</option>
      {pipeline?.stages.map(s => <option key={s.id} value={s.id}>{translateText(s.label)}</option>)}
    </select>}</Field>
  </>
}

function CalendarChoice({ ids, onChange }: { ids?: string[]; onChange: (ids?: string[]) => void }) {
  const calendars = useCalendars()
  const chosen = ids ?? []
  return <fieldset className="fb-group">
    <legend>{translateText('Calendars')}</legend>
    <label className="fb-check"><input type="checkbox" checked={!chosen.length} onChange={() => onChange(undefined)} />{translateText('All calendars')}</label>
    {calendars.map(c => <label key={c.id} className="fb-check"><input type="checkbox" checked={chosen.includes(c.id)} onChange={e => {
      const next = e.target.checked ? [...chosen, c.id] : chosen.filter(x => x !== c.id)
      onChange(next.length ? next : undefined)
    }} /><bdi>{c.name}</bdi></label>)}
  </fieldset>
}

/** Calendar and CRM triggers: which event, and for which calendar, stage or tag. */
export function EventTriggerFields({ trigger: t, onChange }: { trigger: EventTrigger; onChange: (t: Trigger) => void }) {
  const questions = useCalendarQuestions(t.type === 'crm' ? undefined : t.calendarIds)
  if (t.type === 'crm') return <>
    <Field label="Event">{id => <select id={id} value={t.event} onChange={e => onChange({ type: 'crm', event: e.target.value as typeof t.event, pipelineId: t.pipelineId, rules: t.rules, ruleMatch: t.ruleMatch })}>
      <option value="lead_created">{translateText('New lead')}</option><option value="stage_changed">{translateText('Lead stage changed')}</option>
      <option value="tag_added">{translateText('Lead tag added')}</option><option value="owner_changed">{translateText('Lead owner changed')}</option>
    </select>}</Field>
    {t.event === 'stage_changed' ? <PipelineFields pipelineId={t.pipelineId} stageId={t.stageId} any="Any stage" own="Any pipeline" change={patch => onChange({ ...t, ...patch })} /> : null}
    {t.event === 'tag_added' && <TextField label="Tag (empty = any tag)" value={t.tag} variables={false} onChange={v => onChange({ ...t, tag: orNone(v) })} />}
  </>
  return <>
    {t.type === 'booking' && <Field label="Event">{id => <select id={id} value={t.event} onChange={e => onChange({ ...t, event: e.target.value as typeof t.event })}>
      <option value="created">{translateText('Appointment booked')}</option><option value="confirmed">{translateText('Appointment confirmed')}</option>
      <option value="rescheduled">{translateText('Appointment rescheduled')}</option><option value="canceled">{translateText('Appointment canceled')}</option>
    </select>}</Field>}
    <CalendarChoice ids={t.calendarIds} onChange={calendarIds => onChange({ ...t, calendarIds })} />
    {t.type === 'booking_answers' && <>
      <Field label="Start when the answers">{id => <select id={id} value={t.result} onChange={e => onChange({ ...t, result: e.target.value as 'passed' | 'failed' })}>
        <option value="passed">{translateText('Match the conditions')}</option><option value="failed">{translateText('Don’t match the conditions')}</option>
      </select>}</Field>
      <Field label="Conditions">{id => <select id={id} value={t.answerRules ? 'own' : 'calendar'} onChange={e => {
        const { answerRules: _old, ...rest } = t
        onChange(e.target.value === 'own' ? { ...rest, answerRules: { match: 'all', questions: [newAnswerRule(questions[0])] } } : rest)
      }}>
        <option value="calendar">{translateText('The ones set in the calendar’s Automation step')}</option><option value="own">{translateText('Set them here')}</option>
      </select>}</Field>
      {t.answerRules && <AnswerRulesEditor rules={t.answerRules} questions={questions} onChange={answerRules => onChange({ ...t, answerRules })} />}
    </>}
  </>
}

/** If / Else on the booking form answers. */
export function AnswerCondition({ node, set }: StepProps) {
  const questions = useCalendarQuestions()
  const rules: AnswerRules = node.answerRules ?? { match: 'all', questions: [] }
  return <AnswerRulesEditor rules={rules} questions={questions} onChange={answerRules => set({ answerRules })} />
}

export function WorkspaceStepFields(props: StepProps) {
  switch (props.node.type) {
    case 'send_template': return <TemplateFields {...props} />
    case 'send_email': return <EmailFields {...props} />
    case 'notify_team': return <NotifyFields {...props} />
    case 'booking_action': return <BookingFields {...props} />
    case 'crm_action': return <CrmFields {...props} />
    default: return null
  }
}

function TemplateFields({ node, set }: StepProps) {
  const { templates, error } = useWaTemplates()
  const key = (t: { name: string; language: string }) => `${t.name}|${t.language}`
  const current = templates?.find(t => t.name === node.templateName && t.language === node.language)
  const chosen = node.templateName ? key({ name: node.templateName, language: node.language ?? '' }) : ''
  const body = current?.components.find(c => c.type.toUpperCase() === 'BODY')?.text
  const map = (name: string, value: TemplateValue) => set({ mapping: { ...node.mapping, [name]: value } })
  return <>
    <Field label="Approved template">{id => <select id={id} value={chosen} onChange={e => {
      const t = templates?.find(x => key(x) === e.target.value)
      set(t ? { templateName: t.name, language: t.language, mapping: Object.fromEntries(t.variables.map((v): [string, TemplateValue] => [v.key, v.key === 'body.1' ? { type: 'field', field: 'first_name', fallback: '' } : { type: 'text', value: '' }])) }
        : { templateName: '', language: '', mapping: {} })
    }}>
      <option value="">{translateText(templates ? 'Choose a template' : 'Loading…')}</option>
      {chosen && !current && <option value={chosen}>{node.templateName} ({node.language})</option>}
      {templates?.map(t => <option key={key(t)} value={key(t)}>{t.name} ({t.language})</option>)}
    </select>}</Field>
    {error && <p className="fb-error" role="alert">{translateText(error)}</p>}
    {templates?.length === 0 && !error && <p className="fb-muted">{translateText('No approved WhatsApp templates yet. Create one in Campaigns.')}</p>}
    {chosen && templates && !current && <p className="fb-error" role="alert">{translateText('This template is no longer approved.')}</p>}
    {body && <p className="fb-template-body" dir="auto">{body}</p>}
    {current?.variables.map(v => {
      const value = node.mapping?.[v.key] ?? { type: 'text' as const, value: '' }
      return <fieldset key={v.key} className="fb-row-card">
        <legend>{v.key === 'header.media' ? translateText('Media link (https)') : <bdi>{v.placeholder}</bdi>}</legend>
        {v.key !== 'header.media' && <select aria-label={translateText('Value')} value={value.type === 'field' ? value.field : ''} onChange={e => map(v.key, e.target.value ? { type: 'field', field: e.target.value, fallback: value.type === 'field' ? value.fallback : value.value } : { type: 'text', value: value.type === 'field' ? value.fallback ?? '' : value.value })}>
          <option value="">{translateText('Fixed text')}</option><VariableOptions />
        </select>}
        {value.type === 'field'
          ? <input dir="auto" aria-label={translateText('If it is empty, use')} placeholder={translateText('If it is empty, use')} value={value.fallback ?? ''} onChange={e => map(v.key, { ...value, fallback: e.target.value })} />
          : <input dir="auto" aria-label={translateText('Text')} placeholder={v.example ?? undefined} value={value.value} onChange={e => map(v.key, { type: 'text', value: e.target.value })} />}
      </fieldset>
    })}
    <p className="fb-muted">{translateText('Goes to the customer’s WhatsApp number. It is not sent to people who opted out.')}</p>
  </>
}

function EmailFields({ node, set }: StepProps) {
  return <>
    <Field label="Send to">{id => <select id={id} value={node.to ?? 'contact'} onChange={e => set(e.target.value === 'custom' ? { to: 'custom', address: '' } : { to: 'contact', address: undefined })}>
      <option value="contact">{translateText('The customer')}</option><option value="custom">{translateText('Another address')}</option>
    </select>}</Field>
    {node.to === 'custom' && <TextField label="Email address" value={node.address} variables={false} placeholder="name@example.com" onChange={address => set({ address })} />}
    <TextField label="Subject" value={node.subject} onChange={subject => set({ subject })} />
    <TextField label="Message" rows={6} value={node.body} onChange={body => set({ body })} />
    <TextField label="Button text (optional)" variables={false} value={node.ctaLabel} onChange={v => set({ ctaLabel: orNone(v) })} />
    <TextField label="Button link (optional)" variables={false} placeholder="https://" value={node.ctaUrl} onChange={v => set({ ctaUrl: orNone(v.trim()) })} />
  </>
}

function NotifyFields({ node, set }: StepProps) {
  const members = useTeamMembers()
  const chosen = Array.isArray(node.recipients) ? node.recipients : null
  return <>
    <Field label="Who gets it">{id => <select id={id} value={chosen ? 'some' : node.recipients ?? 'all'} onChange={e => set({ recipients: e.target.value === 'some' ? [] : e.target.value as 'all' | 'owner' })}>
      <option value="all">{translateText('The whole team')}</option><option value="owner">{translateText('The workspace owner')}</option><option value="some">{translateText('Chosen teammates')}</option>
    </select>}</Field>
    {chosen && <fieldset className="fb-group">
      <legend>{translateText('Teammates')}</legend>
      {members.filter(m => m.email).map(m => <label key={m.id} className="fb-check"><input type="checkbox" checked={chosen.includes(m.email)} onChange={e => set({ recipients: e.target.checked ? [...chosen, m.email] : chosen.filter(x => x !== m.email) })} /><bdi>{m.name || m.email}</bdi></label>)}
      {!members.length && <small className="fb-muted">{translateText('No teammates in this workspace yet.')}</small>}
    </fieldset>}
    <TextField label="Title" value={node.title} onChange={title => set({ title })} />
    <TextField label="Text" rows={3} value={node.text} onChange={text => set({ text })} />
    <Field label="Opens">{id => <select id={id} value={node.link ?? ''} onChange={e => set({ link: orNone(e.target.value) })}>
      <option value="">{translateText('Dashboard')}</option><option value="/dashboard/booking">{translateText('Calendar')}</option><option value="/dashboard/crm">{translateText('CRM')}</option><option value="/dashboard/inbox">{translateText('Inbox')}</option>
    </select>}</Field>
  </>
}

function BookingFields({ node, set }: StepProps) {
  const calendars = useCalendars()
  const needsTime = node.action === 'create' || node.action === 'reschedule'
  return <>
    <Field label="Do this">{id => <select id={id} value={node.action} onChange={e => {
      const action = e.target.value as BookingAction
      set({ action, ...(action === 'create' ? { bookingRef: undefined } : { bookingRef: node.bookingRef ?? 'run', calendarId: undefined }), ...(action === 'create' || action === 'reschedule' ? {} : { dateField: undefined, timeField: undefined }) })
    }}>
      <option value="create">{translateText('Book appointment')}</option><option value="confirm">{translateText('Confirm appointment')}</option>
      <option value="reschedule">{translateText('Reschedule appointment')}</option><option value="cancel">{translateText('Cancel appointment')}</option>
    </select>}</Field>
    {node.action === 'create'
      ? <Field label="Calendar">{id => <select id={id} value={node.calendarId ?? ''} onChange={e => set({ calendarId: orNone(e.target.value) })}>
          <option value="">{translateText('The one that started this automation')}</option>
          {calendars.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>}</Field>
      : <Field label="Which appointment">{id => <select id={id} value={node.bookingRef ?? 'run'} onChange={e => set({ bookingRef: e.target.value as 'run' | 'next' })}>
          <option value="run">{translateText('The one in this automation')}</option><option value="next">{translateText('The customer’s next appointment')}</option>
        </select>}</Field>}
    {needsTime && <>
      <TextField label="Field with the date" variables={false} placeholder="date" value={node.dateField} onChange={v => set({ dateField: orNone(v.trim()) })} />
      <TextField label="Field with the time" variables={false} placeholder="time" value={node.timeField} onChange={v => set({ timeField: orNone(v.trim()) })} />
      <p className="fb-muted">{translateText('Save the customer’s answers to these fields with an “Ask a question” step first. Date like 2026-11-25, time like 14:30.')}</p>
    </>}
    <p className="fb-muted">{translateText('Working hours, busy times and the booking rules of the calendar still apply. If it can’t be done, the flow continues on “Could not be done”.')}</p>
  </>
}

function CrmFields({ node, set }: StepProps) {
  const members = useTeamMembers()
  const listId = useId()
  const rows = Object.entries(node.fields ?? {})
  const saveRows = (next: [string, string][]) => set({ fields: next.length ? Object.fromEntries(next) : undefined })
  return <>
    <Field label="Do this">{id => <select id={id} value={node.action} onChange={e => set({ action: e.target.value as CrmAction, stageId: undefined, tag: undefined, note: undefined, owner: undefined, fields: undefined })}>
      <option value="upsert_lead">{translateText('Create or update lead')}</option><option value="move_stage">{translateText('Move to stage')}</option>
      <option value="add_tag">{translateText('Add lead tag')}</option><option value="remove_tag">{translateText('Remove lead tag')}</option>
      <option value="add_note">{translateText('Add lead note')}</option><option value="set_owner">{translateText('Set lead owner')}</option><option value="set_fields">{translateText('Update lead fields')}</option>
    </select>}</Field>
    {(node.action === 'upsert_lead' || node.action === 'move_stage') && <PipelineFields pipelineId={node.pipelineId} stageId={node.stageId} any={node.action === 'move_stage' ? 'Choose a stage' : 'Keep the stage'} change={set} />}
    {(node.action === 'add_tag' || node.action === 'remove_tag') && <TextField label="Tag" variables={false} value={node.tag} onChange={v => set({ tag: orNone(v) })} />}
    {node.action === 'add_note' && <TextField label="Note" rows={3} value={node.note} onChange={v => set({ note: orNone(v) })} />}
    {(node.action === 'set_owner' || node.action === 'upsert_lead') && <Field label={node.action === 'set_owner' ? 'Owner' : 'Owner (optional)'}>{id => <>
      <input id={id} dir="auto" list={listId} value={node.owner ?? ''} onChange={e => set({ owner: orNone(e.target.value) })} />
      <datalist id={listId}>{members.map(m => <option key={m.id} value={m.name || m.email} />)}</datalist>
    </>}</Field>}
    {(node.action === 'set_fields' || node.action === 'upsert_lead') && <fieldset className="fb-group">
      <legend>{translateText('Lead fields')}</legend>
      {rows.map(([key, value], i) => <div key={i} className="fb-row-card">
        <input aria-label={translateText('Field')} placeholder={translateText('Field, e.g. company or budget')} value={key} onChange={e => { if (!rows.some(([k], j) => j !== i && k === e.target.value)) saveRows(rows.map((r, j) => j === i ? [e.target.value, r[1]] : r)) }} />
        <input aria-label={formatDisplayMessage('Value of {{0}}', key || '…')} placeholder={translateText('Value')} dir="auto" value={value} onChange={e => saveRows(rows.map((r, j) => j === i ? [r[0], e.target.value] : r))} />
        <InsertVariable onInsert={token => saveRows(rows.map((r, j) => j === i ? [r[0], r[1] ? `${r[1]} ${token}` : token] : r))} />
        <button type="button" className="fb-link-danger" onClick={() => saveRows(rows.filter((_, j) => j !== i))}>{translateText('Remove')}</button>
      </div>)}
      <button type="button" className="fb-btn fb-btn-soft" disabled={rows.some(([k]) => !k)} onClick={() => saveRows([...rows, ['', '']])}>{translateText('Add field')}</button>
    </fieldset>}
  </>
}
