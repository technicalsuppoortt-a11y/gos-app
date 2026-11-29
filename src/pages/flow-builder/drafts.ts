import { auth } from '../../backend/firebase'
import type { Graph } from './types'

/**
 * Automation work that is not saved yet, kept in this browser per signed-in user.
 * A new automation lives here until it is named and saved; an existing one keeps its
 * unsaved edits here. Leaving the page never loses work. Saving removes the draft.
 */
export type FlowWorkDraft = {
  /** "new_…" for an automation that was never saved, otherwise the flow id. */
  id: string
  flowId: string | null
  /** For a new automation: the suggested name (from a template or AI), confirmed in the last step. */
  name: string
  graph: Graph
  updatedAt: number
}

const KEY = 'upklick.flowDrafts.v1'
type Store = Record<string, FlowWorkDraft[]>

const scope = () => auth.currentUser?.uid ?? 'local'

function read(): Store {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? parsed as Store : {}
  } catch { return {} }
}

function write(store: Store) {
  try { window.localStorage.setItem(KEY, JSON.stringify(store)) } catch { /* storage full or blocked: work stays in memory */ }
}

export function listFlowDrafts(): FlowWorkDraft[] {
  const list = read()[scope()]
  return Array.isArray(list) ? [...list].sort((a, b) => b.updatedAt - a.updatedAt) : []
}

export function getFlowDraft(id: string): FlowWorkDraft | null {
  return listFlowDrafts().find(d => d.id === id) ?? null
}

export function saveFlowDraft(draft: Omit<FlowWorkDraft, 'updatedAt'>): FlowWorkDraft {
  const store = read()
  const saved = { ...draft, updatedAt: Date.now() }
  store[scope()] = [saved, ...(store[scope()] ?? []).filter(d => d.id !== draft.id)]
  write(store)
  return saved
}

export function deleteFlowDraft(id: string) {
  const store = read()
  store[scope()] = (store[scope()] ?? []).filter(d => d.id !== id)
  write(store)
}

/** Starts a new, unsaved automation (blank, or from a template or an AI draft). */
export function startFlowDraft(name: string, graph: Graph): FlowWorkDraft {
  const id = `new_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
  return saveFlowDraft({ id, flowId: null, name, graph })
}

export const emptyGraph = (): Graph => ({ triggers: [], rootId: null, nodes: {}, coordinates: {} })
