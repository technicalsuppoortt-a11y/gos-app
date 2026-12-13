import type { Graph, Rule } from './types'
import { waitGraphError } from './waitValidation'

export function ruleError(rule: Rule): string | null {
  if (!['has_tag', 'not_has_tag', 'equals', 'not_equals', 'contains', 'is_set', 'not_set'].includes(rule.op)) {
    return 'Choose a valid condition operator.'
  }
  if (!rule.key?.trim()) {
    return rule.op === 'has_tag' || rule.op === 'not_has_tag'
      ? 'Enter a label name or remove this condition.'
      : 'Enter a field name or remove this condition.'
  }
  if (['equals', 'not_equals', 'contains'].includes(rule.op) && !rule.value?.trim()) {
    return 'Enter a comparison value or remove this condition.'
  }
  return null
}

export function graphValidationError(graph: Graph): string | null {
  for (const trigger of graph.triggers) {
    for (const rule of trigger.rules ?? []) {
      const error = ruleError(rule)
      if (error) return error
    }
  }
  for (const node of Object.values(graph.nodes)) {
    if (node.type !== 'condition') continue
    if (!node.rules?.length) return 'Add at least one rule to the If / Else step.'
    for (const rule of node.rules) {
      const error = ruleError(rule)
      if (error) return error
    }
  }
  return waitGraphError(graph)
}
