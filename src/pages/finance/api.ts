import { createContext, useContext } from 'react'
import { gosRequest } from '../../backend/gosApi'
import { GosApiError } from '../../backend/gosTransport'
import { isDemoSessionActive } from '../../demo/mode'
import { translateText as t } from '../../i18n/display'

// Server-defined detail, audit and report fields vary by entry source.
export type Fields = Record<string, any>
export type Entry = {
  id: number
  source: string
  status: string
  amount: number
  currency: string
  date: string
  source_id?: string
  details: Fields
}
export type Member = { finance_access?: boolean; uid: string; name: string; position?: string; department?: string; profile?: Entry }
export type Page = { items: Entry[]; page: number; total: number; last_page: number }
export type Write = (path: string, body?: unknown, method?: string) => Promise<Fields>
export const Workspace = createContext<{
  currency: string
  // Exchange rates sent with report requests while other currencies are included.
  rates?: string
  // Approximate amount in the page currency, or null when it is already in it.
  approx?: (amount: number, code: string) => number | null
  settings: Fields
  writable: boolean
  demo: boolean
  name?: string
  version: number
  browse: (tab: string, kind?: string, from?: string, to?: string) => void
  filter?: string
  from?: string
  to?: string
  confirm: (description: string) => Promise<boolean>
  run: (work: () => Promise<unknown>) => void
  write: Write
  deny: () => void
  open: (id: number) => void
}>(null!)
export const useFinance = () => useContext(Workspace)

export function label(key: string) {
  if (key === 'pending_sales') return t('Checkouts awaiting payment')
  if (key.toLowerCase() === 'sales') {
    const translated = t('Finance sales')
    return translated === 'Finance sales' ? 'Sales' : translated
  }
  const words = key.replaceAll('_', ' ')
  return t(words.charAt(0).toUpperCase() + words.slice(1))
}

export const amounts = new Set(
  'amount salary bonus deductions advances gross net price paid refunded collected remaining adjustment subtotal tax discount revenue expenses profit cash_in cash_out net_cash_flow recurring_revenue recurring_expenses outstanding upcoming payroll pending_commissions pending_sales available_cash personal sales marketing manual_refund threshold headroom budget cash obligations'.split(
    ' '
  )
)

export function description(data: Fields) {
  if (data.origin) {
    for (const type of ['payroll', 'commission']) {
      if (data.description === type + ' #' + data.origin) return label(type) + ' #' + data.origin
    }
  }
  return data.description
}

export function query(filters: Fields) {
  return (
    '?' +
    new URLSearchParams(Object.entries(filters).filter(([, field]) => field !== '' && field != null)).toString()
  )
}

export async function read<T = Fields>(path: string, signal?: AbortSignal): Promise<T> {
  if (isDemoSessionActive()) return (await import('./demo')).sample(path) as T
  return gosRequest<T>('/finance/' + path, { responseType: 'direct', signal })
}

export const forbidden = (error: unknown) => error instanceof GosApiError && error.status === 403
export const message = (error: unknown) => t(error instanceof Error ? error.message : 'Request failed')

export function save(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export async function download(path: string, name: string) {
  if (isDemoSessionActive()) throw Error('Read only')
  save(await gosRequest<Blob>('/finance/' + path, { responseType: 'blob' }), name)
}

export function fields(form: HTMLFormElement) {
  return Object.fromEntries(
    [...new FormData(form)].filter(([, field]) => typeof field === 'string' && field.trim())
  ) as Record<string, string>
}

export function today() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
