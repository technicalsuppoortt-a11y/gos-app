import { ArrowLeftRight, Bell, Bot, CalendarCheck, CalendarClock, Contact, LayoutTemplate, Mail, Clock, GitBranch, HelpCircle, MessageSquare, Paperclip, StickyNote, Tag, Zap, type LucideIcon } from 'lucide-react'
import { PICK_ITEMS } from './tree'
import { NODE_META, type FlowNode, type NodeType, type Trigger } from '../types'

export const STEP_ICONS: Record<NodeType, LucideIcon> = {
  send_message: MessageSquare, question: HelpCircle, actions: Tag, condition: GitBranch, smart_delay: Clock,
  wait_until: CalendarClock, send_file: Paperclip, ai_agent: Bot, comment: StickyNote,
  send_template: LayoutTemplate, send_email: Mail, notify_team: Bell, booking_action: CalendarCheck, crm_action: Contact,
}
export const ACTION_ICONS: Record<string, LucideIcon> = { add_tag: Tag, remove_tag: Tag, set_field: ArrowLeftRight, notify_admin: Zap, webhook: Zap }
export const ACTION_LABELS: Record<string, string> = { add_tag: 'Add label', remove_tag: 'Remove label', set_field: 'Set field', notify_admin: 'Notify team', webhook: 'Send webhook' }

/** The names the step picker uses, so cards match what was picked. */
const STEP_LABELS: Partial<Record<NodeType, string>> = { condition: 'If / Else', question: 'Ask a question', smart_delay: 'Wait', wait_until: 'Wait until date' }

/** An Actions step with one item shows as that item ("Add label"), otherwise as the step type. English; translate when shown. */
export function stepLook(node: FlowNode): { Icon: LucideIcon; label: string } {
  if (node.type === 'actions' && node.items?.length === 1) return { Icon: ACTION_ICONS[node.items[0].type] ?? Tag, label: ACTION_LABELS[node.items[0].type] }
  if (node.type === 'booking_action' || node.type === 'crm_action') {
    const label = PICK_ITEMS.find(i => i.type === node.type && i.preset?.action === node.action)?.label
    if (label) return { Icon: STEP_ICONS[node.type], label }
  }
  return { Icon: STEP_ICONS[node.type], label: STEP_LABELS[node.type] ?? NODE_META[node.type].label }
}

export const EVENT_LABELS: Record<string, string> = {
  'booking.created': 'Appointment booked', 'booking.confirmed': 'Appointment confirmed', 'booking.rescheduled': 'Appointment rescheduled', 'booking.canceled': 'Appointment canceled',
  'booking_answers.passed': 'Booking answers match', 'booking_answers.failed': 'Booking answers don’t match',
  'crm.lead_created': 'New lead', 'crm.stage_changed': 'Lead stage changed', 'crm.tag_added': 'Lead tag added', 'crm.owner_changed': 'Lead owner changed',
}
export const eventType = (t: Extract<Trigger, { type: 'booking' | 'booking_answers' | 'crm' }>) => `${t.type}.${t.type === 'booking_answers' ? t.result : t.event}`

export function triggerTitle(t: Trigger) {
  if (t.type === 'booking' || t.type === 'booking_answers' || t.type === 'crm') return EVENT_LABELS[eventType(t)]
  if (t.type === 'contact_updated') return 'Conversation updated'
  return t.match === 'any_message' ? 'Any message' : t.match === 'equals' ? 'Message is exactly' : 'Message contains'
}
