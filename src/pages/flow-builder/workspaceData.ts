import { useEffect, useState } from 'react'
import { useSelector } from 'react-redux'
import type { RootState } from '../../store'
import { campaignsApi, type WaTemplate } from '../campaigns/api'
import { KEYS, readMembers, readPages, useStored } from '../booking/model'
import { ruleQuestions, type AnswerQuestion } from './AnswerRulesEditor'

export const useCalendars = () => useStored(KEYS.pages, readPages)[0]
export const useTeamMembers = () => useStored(KEYS.members, readMembers)[0]
export const usePipelines = () => useSelector((s: RootState) => s.crm.pipelines).filter(p => !p.archived)

/** Form questions of the chosen calendars (all calendars when none is chosen), once each. */
export function useCalendarQuestions(ids?: string[]): AnswerQuestion[] {
  const calendars = useCalendars().filter(c => !ids?.length || ids.includes(c.id))
  return [...new Map(calendars.flatMap(c => ruleQuestions(c.questions)).map(q => [q.id, q])).values()]
}

export function useWaTemplates(): { templates: WaTemplate[] | null; error: string | null } {
  const [state, setState] = useState<{ templates: WaTemplate[] | null; error: string | null }>({ templates: null, error: null })
  useEffect(() => {
    let active = true
    campaignsApi.templates()
      .then(all => active && setState({ templates: all.filter(t => t.status === 'APPROVED'), error: null }))
      .catch((e: Error) => active && setState({ templates: [], error: e.message }))
    return () => { active = false }
  }, [])
  return state
}

export type Variable = { key: string; label: string; group: 'Contact' | 'Appointment' | 'CRM' | 'Booking answers' }
const VARIABLES: Variable[] = [
  { key: 'first_name', label: 'First name', group: 'Contact' },
  { key: 'phone', label: 'Phone', group: 'Contact' },
  { key: 'email', label: 'Email', group: 'Contact' },
  { key: 'booking_service', label: 'Service', group: 'Appointment' },
  { key: 'booking_date', label: 'Date', group: 'Appointment' },
  { key: 'booking_time', label: 'Time', group: 'Appointment' },
  { key: 'booking_location', label: 'Location', group: 'Appointment' },
  { key: 'booking_status', label: 'Status', group: 'Appointment' },
  { key: 'booking_code', label: 'Booking code', group: 'Appointment' },
  { key: 'booking_suggestions', label: 'Suggested times', group: 'Appointment' },
  { key: 'lead_name', label: 'Lead name', group: 'CRM' },
  { key: 'lead_email', label: 'Lead email', group: 'CRM' },
  { key: 'lead_stage', label: 'Stage', group: 'CRM' },
  { key: 'lead_owner', label: 'Owner', group: 'CRM' },
]
export const VARIABLE_GROUPS: Variable['group'][] = ['Contact', 'Appointment', 'CRM', 'Booking answers']

export function useVariables(): Variable[] {
  const questions = useCalendarQuestions()
  return [...VARIABLES, ...questions.map((q): Variable => ({ key: `answer_${q.id.replace(/[^A-Za-z0-9_]/g, '_')}`, label: q.label, group: 'Booking answers' }))]
}

export const variableToken = (key: string) => key === 'first_name' ? '{{first_name}}' : `{{fields.${key}}}`
