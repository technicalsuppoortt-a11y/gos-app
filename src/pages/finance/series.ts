import type { Fields } from './api'
type EventRow = { date: string } & Record<string, string | number>
type Reports = Record<string, EventRow[]>

// The same event can occur in both cash and accrual reports. Read each measure from one source.
export function dailySeries(from: string, to: string, reports: Reports) {
  const days: Record<string, Record<string, number>> = {}
  const cursor = new Date(from)
  while (cursor.toISOString().slice(0, 10) <= to) {
    const day = cursor.toISOString().slice(0, 10)
    days[day] = { revenue: 0, expenses: 0, net_cash_flow: 0, recurring_revenue: 0, recurring_expenses: 0 }
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  const measures = {
    income: ['revenue'],
    expenses: ['expenses'],
    cash_flow: ['net_cash_flow'],
    subscriptions: ['recurring_revenue', 'recurring_expenses'],
  }
  for (const [source, keys] of Object.entries(measures)) {
    for (const event of reports[source]) {
      for (const key of keys) days[event.date][key] += Number(event[key])
    }
  }
  return days
}

export function trend(from: string, to: string, reports: Reports, months: Record<string, Record<string, number>>) {
  return Date.parse(to) - Date.parse(from) < 45 * 86400000 ? dailySeries(from, to, reports) : months
}

// Six calendar months ending with the selected period, including months without activity.
export function lastMonths(to: string, count = 6) {
  const [year, month] = to.split('-').map(Number)
  return Array.from({ length: count }, (_, i) =>
    new Date(Date.UTC(year, month - count + i, 1)).toISOString().slice(0, 7)
  )
}

export function growth(current: number | null, previous?: number | null) {
  if (current == null || !previous) return null
  return Math.round(((current - previous) * 1000) / Math.abs(previous)) / 10
}

export function growthTone(key: string, delta: number) {
  if (!delta) return 'fn-neutral'
  const cost = ['expenses', 'outstanding', 'upcoming', 'payroll', 'pending_commissions', 'pending_sales'].includes(
    key
  )
  return delta > 0 !== cost ? 'fn-in' : 'fn-out'
}

export function range(period: string, day: string) {
  const date = new Date(day)
  const year = date.getUTCFullYear(),
    month = date.getUTCMonth()
  const at = (m: number, d: number) => new Date(Date.UTC(year, m, d)).toISOString().slice(0, 10)
  const monday = date.getUTCDate() - ((date.getUTCDay() + 6) % 7)
  switch (period) {
    case 'today':
      return { from: day, to: day }
    case 'week':
      return { from: at(month, monday), to: at(month, monday + 6) }
    case 'year':
      return { from: at(0, 1), to: at(12, 0) }
    case 'last_month':
      return { from: at(month - 1, 1), to: at(month, 0) }
    default:
      return { from: at(month, 1), to: at(month + 1, 0) }
  }
}

export function upcomingAlerts(report: Fields) {
  return report.alerts.filter(
    (a: Fields) =>
      ['salary', 'recurring_expense'].includes(a.kind) ||
      (a.kind === 'pending_commission' &&
        report.reports.commissions.some(
          (row: Fields) => row.id === a.id && row.status === 'approved' && !row.details?.payroll_id
        )) ||
      (a.kind === 'renewal' &&
        !report.reports.subscriptions?.some((item: Fields) => item.id === a.id && item.recurring_revenue)) ||
      report.reports.payables?.some((item: Fields) => item.id === a.id)
  )
}
