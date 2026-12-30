import type { FlowNode, Graph, Rule } from './types'
import { answerRulesError } from './AnswerRulesEditor'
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

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** The same required settings the API checks, in words the user can act on. */
export function workspaceStepError(n: FlowNode): string | null {
  switch (n.type) {
    case 'send_template':
      if (!n.templateName || !n.language) return 'Choose an approved template in the WhatsApp template step.'
      return Object.values(n.mapping ?? {}).every(v => v.type === 'field' ? v.field : v.value.trim()) ? null : 'Fill in every value of the WhatsApp template.'
    case 'send_email':
      if (!n.subject?.trim() || !n.body?.trim()) return 'Enter a subject and a message in the Send email step.'
      if (n.to === 'custom' && !n.address?.includes('{{') && !EMAIL.test(n.address?.trim() ?? '')) return 'Enter a valid address in the Send email step.'
      return n.ctaUrl && !/^https?:\/\//i.test(n.ctaUrl) ? 'The email button link must start with https://' : null
    case 'notify_team':
      if (!n.title?.trim() || !n.text?.trim()) return 'Enter a title and a text in the Notify team step.'
      return Array.isArray(n.recipients) && !n.recipients.length ? 'Choose who gets the notification in the Notify team step.' : null
    case 'crm_action':
      if (n.action === 'move_stage' && !n.stageId) return 'Choose a stage in the Move to stage step.'
      if ((n.action === 'add_tag' || n.action === 'remove_tag') && !n.tag?.trim()) return 'Enter a tag in the CRM step.'
      if (n.action === 'add_note' && !n.note?.trim()) return 'Enter the note in the CRM step.'
      if (n.action === 'set_owner' && !n.owner?.trim()) return 'Choose an owner in the CRM step.'
      if (n.action === 'set_fields' && !Object.keys(n.fields ?? {}).length) return 'Add at least one field in the CRM step.'
      return Object.keys(n.fields ?? {}).some(k => !k.trim()) ? 'Name every field in the CRM step.' : null
    case 'condition':
      return n.source === 'answers' ? answerRulesError(n.answerRules) : null
    default: return null
  }
}

export function graphValidationError(graph: Graph): string | null {
  for (const trigger of graph.triggers) {
    if (trigger.type === 'booking_answers' && trigger.answerRules) {
      const error = answerRulesError(trigger.answerRules)
      if (error) return error
    }
    for (const rule of trigger.rules ?? []) {
      const error = ruleError(rule)
      if (error) return error
    }
  }
  for (const node of Object.values(graph.nodes)) {
    const stepError = workspaceStepError(node)
    if (stepError) return stepError
    if (node.type !== 'condition' || node.source === 'answers') continue
    if (!node.rules?.length) return 'Add at least one rule to the If / Else step.'
    for (const rule of node.rules) {
      const error = ruleError(rule)
      if (error) return error
    }
  }
  return waitGraphError(graph)
}
