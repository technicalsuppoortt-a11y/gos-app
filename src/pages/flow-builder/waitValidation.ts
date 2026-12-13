import type { FlowNode, Graph } from './types'

export const WAIT_VALUE_ERROR = 'Enter a whole number greater than zero for the Wait duration.'
export const WAIT_UNIT_ERROR = 'Choose minutes, hours or days for the Wait duration.'

export function waitNodeError(node: FlowNode): string | null {
  if (node.type !== 'smart_delay') return null
  if (!Number.isSafeInteger(node.value) || (node.value ?? 0) < 1) return WAIT_VALUE_ERROR
  if (!['minutes', 'hours', 'days'].includes(node.unit ?? '')) return WAIT_UNIT_ERROR
  return null
}

export function waitGraphError(graph: Graph): string | null {
  for (const node of Object.values(graph.nodes)) {
    const error = waitNodeError(node)
    if (error) return error
  }
  return null
}
