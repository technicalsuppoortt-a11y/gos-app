import { newNode, outputs, uid } from '../graph'
import { NODE_META, type ActionItem, type FlowNode, type Graph, type NodeType } from '../types'

/** The start of the flow: its one output is `rootId`. */
export const START = '__start'

export type Slot = { source: string; handle: string }

export type LayoutStep = { kind: 'step'; id: string; node: FlowNode; outs: LayoutOut[] }
export type LayoutGoto = { kind: 'goto'; id: string }
export type LayoutItem = LayoutStep | LayoutGoto
export type LayoutOut = { handle: string; label: string; authored?: boolean; child: LayoutItem | null }

/** Reads the target of one output. */
export function getLink(graph: Graph, { source, handle }: Slot): string | null {
  if (source === START) return graph.rootId ?? null
  const n = graph.nodes[source]
  if (!n) return null
  if (handle === 'next') return n.targetId ?? null
  if (handle === 'true') return n.trueId ?? null
  if (handle === 'false') return n.falseId ?? null
  if (handle === 'passed') return n.pastId ?? null
  if (handle === 'fail') return n.failId ?? null
  if (handle === 'done' || handle === 'handoff') return n.exits?.[handle] ?? null
  if (handle.startsWith('btn:')) return n.buttons?.find(b => `btn:${b.id}` === handle)?.targetId ?? null
  return null
}

function linkNode(n: FlowNode, handle: string, target: string | null): FlowNode {
  if (handle === 'next') return { ...n, targetId: target }
  if (handle === 'true') return { ...n, trueId: target }
  if (handle === 'false') return { ...n, falseId: target }
  if (handle === 'passed') return { ...n, pastId: target }
  if (handle === 'fail') return { ...n, failId: target }
  if (handle === 'done' || handle === 'handoff') return { ...n, exits: { ...n.exits, [handle]: target } }
  if (handle.startsWith('btn:')) return { ...n, buttons: n.buttons?.map(b => `btn:${b.id}` === handle ? { ...b, targetId: target } : b) }
  return n
}

/** Points one output at a step (or at nothing). */
export function setLink(graph: Graph, { source, handle }: Slot, target: string | null): Graph {
  if (source === START) return { ...graph, rootId: target }
  const n = graph.nodes[source]
  if (!n) return graph
  return { ...graph, nodes: { ...graph.nodes, [source]: linkNode(n, handle, target) } }
}

/** Every output that points at `id`. */
export function incoming(graph: Graph, id: string): Slot[] {
  const slots: Slot[] = []
  if (graph.rootId === id) slots.push({ source: START, handle: 'next' })
  for (const [source, n] of Object.entries(graph.nodes)) for (const o of outputs(n)) if (getLink(graph, { source, handle: o.id }) === id) slots.push({ source, handle: o.id })
  return slots
}

/** The output that continues the main line: "Next step", else the first one (If/Else: "Yes"). */
export function primaryHandle(n: FlowNode): string | null {
  const outs = outputs(n)
  return outs.find(o => o.id === 'next')?.id ?? outs[0]?.id ?? null
}

/** Where a new step lands when it is added at the end of a line: right of its parent. */
function placeAfter(graph: Graph, source: string) {
  const at = graph.coordinates?.[source] ?? { x: 0, y: 80 }
  return { x: at.x + 300, y: at.y }
}

/** Adds a step on an output; whatever followed that output now follows the new step. */
export function insertStep(graph: Graph, slot: Slot, node: FlowNode): { graph: Graph; id: string } {
  const id = uid()
  const after = getLink(graph, slot)
  let next: Graph = { ...graph, nodes: { ...graph.nodes, [id]: node }, coordinates: { ...graph.coordinates, [id]: placeAfter(graph, slot.source) } }
  next = setLink(next, slot, id)
  const handle = primaryHandle(node)
  if (after && handle) next = setLink(next, { source: id, handle }, after)
  return { graph: next, id }
}

/** Removes a step; the steps pointing at it now point at what followed it on its main line. */
export function deleteStep(graph: Graph, id: string): Graph {
  const n = graph.nodes[id]
  if (!n) return graph
  const handle = primaryHandle(n)
  const cont = handle ? getLink(graph, { source: id, handle }) : null
  let next = graph
  for (const slot of incoming(graph, id)) next = setLink(next, slot, cont === id ? null : cont)
  const nodes = { ...next.nodes }
  delete nodes[id]
  const coordinates = { ...next.coordinates }
  delete coordinates[id]
  return { ...next, nodes, coordinates }
}

/** Steps the picker offers. A picker item may preset the step (e.g. "Notify team" = an Actions step with one item). */
export type PickItem = { key: string; type: NodeType; label: string; hint: string; preset?: Partial<FlowNode>; group: string }
const action = (item: ActionItem): Partial<FlowNode> => ({ items: [item] })
export const PICK_ITEMS: PickItem[] = [
  { key: 'send_message', type: 'send_message', label: 'Send message', hint: 'Text and up to 3 buttons', group: 'Messages' },
  { key: 'question', type: 'question', label: 'Ask a question', hint: 'Save the answer to a field', group: 'Messages' },
  { key: 'send_file', type: 'send_file', label: 'Send file', hint: 'Video, PDF or image from the library', group: 'Messages' },
  { key: 'send_template', type: 'send_template', label: 'WhatsApp template', hint: 'An approved template, also outside the 24-hour window', group: 'Messages' },
  { key: 'send_email', type: 'send_email', label: 'Send email', hint: 'To the customer or another address', group: 'Messages' },
  { key: 'notify_team', type: 'notify_team', label: 'Notify team', hint: 'A notification inside the app', group: 'Messages' },
  { key: 'book', type: 'booking_action', label: 'Book appointment', hint: 'At the date and time saved on the contact', preset: { action: 'create' }, group: 'Calendar' },
  { key: 'confirm_booking', type: 'booking_action', label: 'Confirm appointment', hint: 'Approve a pending appointment', preset: { action: 'confirm' }, group: 'Calendar' },
  { key: 'reschedule', type: 'booking_action', label: 'Reschedule appointment', hint: 'Move it to the date and time saved on the contact', preset: { action: 'reschedule' }, group: 'Calendar' },
  { key: 'cancel_booking', type: 'booking_action', label: 'Cancel appointment', hint: 'Cancel it and free the slot', preset: { action: 'cancel' }, group: 'Calendar' },
  { key: 'upsert_lead', type: 'crm_action', label: 'Create or update lead', hint: 'Save the contact in the CRM', preset: { action: 'upsert_lead' }, group: 'CRM' },
  { key: 'move_stage', type: 'crm_action', label: 'Move to stage', hint: 'Change the lead’s pipeline stage', preset: { action: 'move_stage' }, group: 'CRM' },
  { key: 'crm_add_tag', type: 'crm_action', label: 'Add lead tag', hint: 'Tag the lead in the CRM', preset: { action: 'add_tag' }, group: 'CRM' },
  { key: 'crm_remove_tag', type: 'crm_action', label: 'Remove lead tag', hint: 'Take a tag off the lead', preset: { action: 'remove_tag' }, group: 'CRM' },
  { key: 'add_note', type: 'crm_action', label: 'Add lead note', hint: 'Write a note on the lead', preset: { action: 'add_note' }, group: 'CRM' },
  { key: 'set_owner', type: 'crm_action', label: 'Set lead owner', hint: 'Assign the lead to a teammate', preset: { action: 'set_owner' }, group: 'CRM' },
  { key: 'set_lead_fields', type: 'crm_action', label: 'Update lead fields', hint: 'Budget, company or any field', preset: { action: 'set_fields' }, group: 'CRM' },
  { key: 'condition', type: 'condition', label: 'If / Else', hint: 'Split by label, field or booking answers', group: 'Logic' },
  { key: 'smart_delay', type: 'smart_delay', label: 'Wait', hint: 'Minutes, hours or days', group: 'Logic' },
  { key: 'wait_until', type: 'wait_until', label: 'Wait until date', hint: 'Before or after a date field', group: 'Logic' },
  { key: 'add_tag', type: 'actions', label: 'Add label', hint: 'Tag the contact', preset: action({ type: 'add_tag', tag: '' }), group: 'Contact' },
  { key: 'remove_tag', type: 'actions', label: 'Remove label', hint: 'Take a label off the contact', preset: action({ type: 'remove_tag', tag: '' }), group: 'Contact' },
  { key: 'set_field', type: 'actions', label: 'Set field', hint: 'Save a value on the contact', preset: action({ type: 'set_field', field: '', value: '' }), group: 'Contact' },
  { key: 'webhook', type: 'actions', label: 'Send webhook', hint: 'Post the contact to a URL', preset: action({ type: 'webhook', url: '' }), group: 'Contact' },
  { key: 'ai_agent', type: 'ai_agent', label: 'AI agent', hint: 'Replies, and can book, reschedule or cancel', group: 'AI & more' },
]
export const PICK_GROUPS = ['Messages', 'Calendar', 'CRM', 'Logic', 'Contact', 'AI & more']

export function nodeFromPick(item: PickItem): FlowNode {
  return { ...newNode(item.type), ...item.preset }
}

/** Lays the graph out as a tree from the trigger. A step reached a second time shows as "Go to". */
export function layoutTree(graph: Graph): { main: LayoutItem | null; unconnected: LayoutItem[] } {
  const seen = new Set<string>()
  const visit = (id: string | null | undefined): LayoutItem | null => {
    if (!id || !graph.nodes[id]) return null
    if (seen.has(id)) return { kind: 'goto', id }
    seen.add(id)
    const node = graph.nodes[id]
    return { kind: 'step', id, node, outs: outputs(node).map(o => ({ handle: o.id, label: o.label, authored: o.authored, child: visit(getLink(graph, { source: id, handle: o.id })) })) }
  }
  const main = visit(graph.rootId)
  const pointed = new Set(Object.keys(graph.nodes).flatMap(id => outputs(graph.nodes[id]).map(o => getLink(graph, { source: id, handle: o.id })).filter(Boolean) as string[]))
  const unconnected: LayoutItem[] = []
  // Heads first (nothing points at them), then whatever is left (loops among themselves).
  for (const id of Object.keys(graph.nodes)) if (!seen.has(id) && !pointed.has(id)) unconnected.push(visit(id)!)
  for (const id of Object.keys(graph.nodes)) if (!seen.has(id)) unconnected.push(visit(id)!)
  return { main, unconnected }
}

/** A readable name for a step (cards, "Go to" pills, the step list). */
export function stepTitle(n: FlowNode): string {
  const text = (n.text ?? '').trim()
  if (n.type === 'send_template') return n.templateName ?? ''
  if (n.type === 'send_email') return n.subject ?? ''
  if (n.type === 'notify_team') return n.title ?? ''
  if ((n.type === 'send_message' || n.type === 'question' || n.type === 'comment') && text) return text.length > 40 ? text.slice(0, 40) + '…' : text
  return ''
}

/** Keeps only what the API accepts; used for AI and template graphs before they are saved. */
export function cleanGraph(raw: unknown): Graph | null {
  if (!raw || typeof raw !== 'object') return null
  const g = raw as Partial<Graph>
  if (!g.nodes || typeof g.nodes !== 'object') return null
  const types = new Set(Object.keys(NODE_META))
  const nodes: Graph['nodes'] = {}
  for (const [id, n] of Object.entries(g.nodes)) if (/^[\w-]{1,64}$/.test(id) && n && types.has((n as FlowNode).type)) nodes[id] = n as FlowNode
  const exists = (id: unknown) => typeof id === 'string' && id in nodes ? id : null
  for (const n of Object.values(nodes)) {
    for (const k of ['targetId', 'trueId', 'falseId', 'pastId', 'failId'] as const) if (k in n) n[k] = exists(n[k])
    if (n.exits) n.exits = { done: exists(n.exits.done), handoff: exists(n.exits.handoff) }
    n.buttons = n.buttons?.slice(0, 3).map(b => ({ ...b, targetId: exists(b.targetId) }))
  }
  const triggers = Array.isArray(g.triggers) ? g.triggers.filter(t => t && ['keyword', 'contact_updated', 'booking', 'booking_answers', 'crm'].includes(t.type)) : []
  return { triggers, rootId: exists(g.rootId), nodes, coordinates: g.coordinates && typeof g.coordinates === 'object' ? g.coordinates : {}, limits: g.limits ?? null }
}

/** Lays coordinates out left to right so the saved graph stays tidy for any other viewer. */
export function withCoordinates(graph: Graph): Graph {
  const coordinates: Graph['coordinates'] = { [START]: { x: 0, y: 80 } }
  let row = 0
  const place = (item: LayoutItem | null, col: number) => {
    if (!item || item.kind === 'goto') return
    coordinates[item.id] = { x: col * 300, y: 80 + row * 180 }
    item.outs.forEach((o, i) => { if (i > 0) row++; place(o.child, col + 1) })
  }
  const { main, unconnected } = layoutTree(graph)
  place(main, 1)
  for (const u of unconnected) { row++; place(u, 1) }
  return { ...graph, coordinates }
}
