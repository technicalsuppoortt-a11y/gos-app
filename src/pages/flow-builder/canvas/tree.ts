import { newNode, outputs, uid } from '../graph'
import type { ActionItem, FlowNode, Graph, NodeType } from '../types'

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
  if (handle === 'done' || handle === 'handoff') return n.exits?.[handle] ?? null
  if (handle.startsWith('btn:')) return n.buttons?.find(b => `btn:${b.id}` === handle)?.targetId ?? null
  return null
}

function linkNode(n: FlowNode, handle: string, target: string | null): FlowNode {
  if (handle === 'next') return { ...n, targetId: target }
  if (handle === 'true') return { ...n, trueId: target }
  if (handle === 'false') return { ...n, falseId: target }
  if (handle === 'passed') return { ...n, pastId: target }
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
  { key: 'condition', type: 'condition', label: 'If / Else', hint: 'Split by label or field', group: 'Logic' },
  { key: 'smart_delay', type: 'smart_delay', label: 'Wait', hint: 'Minutes, hours or days', group: 'Logic' },
  { key: 'wait_until', type: 'wait_until', label: 'Wait until date', hint: 'Before or after a date field', group: 'Logic' },
  { key: 'add_tag', type: 'actions', label: 'Add label', hint: 'Tag the contact', preset: action({ type: 'add_tag', tag: '' }), group: 'Contact' },
  { key: 'remove_tag', type: 'actions', label: 'Remove label', hint: 'Take a label off the contact', preset: action({ type: 'remove_tag', tag: '' }), group: 'Contact' },
  { key: 'set_field', type: 'actions', label: 'Set field', hint: 'Save a value on the contact', preset: action({ type: 'set_field', field: '', value: '' }), group: 'Contact' },
  { key: 'notify_admin', type: 'actions', label: 'Notify team', hint: 'Alert the workspace admins', preset: action({ type: 'notify_admin', text: '' }), group: 'Contact' },
  { key: 'webhook', type: 'actions', label: 'Send webhook', hint: 'Post the contact to a URL', preset: action({ type: 'webhook', url: '' }), group: 'Contact' },
  { key: 'ai_agent', type: 'ai_agent', label: 'AI agent', hint: 'Reply until done or handoff', group: 'AI & more' },
]
export const PICK_GROUPS = ['Messages', 'Logic', 'Contact', 'AI & more']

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
  if ((n.type === 'send_message' || n.type === 'question' || n.type === 'comment') && text) return text.length > 40 ? text.slice(0, 40) + '…' : text
  return ''
}

/** Keeps only what the API accepts; used for AI and template graphs before they are saved. */
export function cleanGraph(raw: unknown): Graph | null {
  if (!raw || typeof raw !== 'object') return null
  const g = raw as Partial<Graph>
  if (!g.nodes || typeof g.nodes !== 'object') return null
  const types = new Set(['send_message', 'question', 'actions', 'condition', 'smart_delay', 'wait_until', 'send_file', 'ai_agent', 'comment'])
  const nodes: Graph['nodes'] = {}
  for (const [id, n] of Object.entries(g.nodes)) if (/^[\w-]{1,64}$/.test(id) && n && types.has((n as FlowNode).type)) nodes[id] = n as FlowNode
  const exists = (id: unknown) => typeof id === 'string' && id in nodes ? id : null
  for (const n of Object.values(nodes)) {
    for (const k of ['targetId', 'trueId', 'falseId', 'pastId'] as const) if (k in n) n[k] = exists(n[k])
    if (n.exits) n.exits = { done: exists(n.exits.done), handoff: exists(n.exits.handoff) }
    n.buttons = n.buttons?.slice(0, 3).map(b => ({ ...b, targetId: exists(b.targetId) }))
  }
  const triggers = Array.isArray(g.triggers) ? g.triggers.filter(t => t && (t.type === 'keyword' || t.type === 'contact_updated')) : []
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
