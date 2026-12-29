import { translateText as t } from '../../i18n/display'
import { label, today, type Entry, type Fields } from './api'
import { currencies, money, scale } from './money'
import { range } from './series'

function ledger(currency: string, day: string) {
  const rows: Entry[] = []
  const whole = (amount: number) => Math.round(amount) * 10 ** scale(currency)
  const members = ['Nora', 'Omar', 'Lina'].map((name, i) => ({
    name,
    uid: 'sample' + i,
    department: label(['Sales', 'Marketing', 'Operations'][i]),
    position: t(['Sales manager', 'Designer', 'Accountant'][i]),
    profile: {
      amount: whole([236000, 43000, 50000][i]),
      currency,
      details: { frequency: 'monthly', method: t('Bank'), bps: i ? 0 : 500 },
    },
  }))
  const base = new Date(day)
  const at = (offset: number, n: number) =>
    new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + offset, n)).toISOString().slice(0, 10)
  function add(source: string, date: string, amount: number, details: Fields, status = 'paid') {
    const id = currencies.indexOf(currency) * 10000 + rows.length + 1
    rows.push({
      id,
      source,
      date,
      currency,
      amount,
      details,
      status,
      source_id: source === 'invoice' ? 'INV-' + id : undefined,
    })
    return id
  }
  const software = {
    party: 'Nova',
    description: t('Hosting'),
    category: 'software',
    subscription: true,
    direction: 'expense',
    cycle: 'monthly',
  }
  const schedule_id = add('schedule', at(-13, 1), whole(118000), software, 'active')
  for (let m = -13; m <= 0; m++) {
    const last = m === 0 ? base.getUTCDate() : Number(at(m + 1, 0).slice(-2))
    const date = (n: number) => at(m, Math.min(n, last))
    const sales = members[0]
    // The sample grows month by month: revenue and costs in whole units for a full month.
    const revenue = 1000 * [2490, 1800, 1500, 1250, 1380, 920][-m] || 880000 + 1000 * m
    const costs = 1000 * [842, 750, 660, 560, 590, 500][-m] || 480000 + 1000 * m
    const slots = Math.ceil(Number(at(m + 1, 0).slice(-2)) / 3)
    const salaries = costs / 842000
    const software_cost = whole(costs * 0.14)
    for (let n = 1; n <= last; n += 3) {
      const amount = whole((revenue * 0.8 * (0.8 + (0.4 * (n - 1)) / (3 * slots - 3))) / slots / 10) * 10
      const sale_id = add('sale', date(n), amount, {
        description: t('Course'),
        product_id: 'course',
        party: ['Delta', 'Atlas', 'Mira'][(n % 5) % 3],
        collected: amount,
        uid: sales.uid,
        department: sales.department,
      })
      const commission = amount / 20
      const pending = m === 0 && n + 3 > last
      add(
        'commission',
        date(n),
        commission,
        { sale_id, name: sales.name, uid: sales.uid, department: sales.department },
        pending ? 'pending' : 'paid'
      )
      if (!pending)
        add('expense', date(n), commission, {
          description: t('Commission'),
          category: 'operations',
          uid: sales.uid,
          department: sales.department,
        })
      add('expense', date(Math.min(n + 1, last)), whole((costs * (m ? 0.24 : 0.34)) / slots), {
        description: t('Marketing'),
        category: 'marketing',
        department: members[1].department,
        party: 'Orbit',
      })
    }
    add('expense', date(2), software_cost, { ...software, schedule_id })
    add('expense', date(3), whole(costs * 0.12), { description: t('Rent'), category: 'rent' })
    add('income', date(7), whole(revenue * 0.08), { description: t('Service'), party: 'Atlas' })
    for (const person of members) {
      const { name, uid, position, department, profile } = person
      const salary = whole((profile.amount / whole(1)) * salaries)
      const pending = m === 0 && person !== sales
      add(
        'payroll',
        date(24),
        salary,
        {
          name,
          uid,
          position,
          department,
          month: date(1).slice(0, 7),
          salary,
          gross: salary,
          deductions: 0,
          bonus: 0,
          advances: 0,
        },
        pending ? 'pending' : 'paid'
      )
      if (!pending) add('expense', date(24), salary, { description: name, uid, department, category: 'salaries' })
    }
    const status = m === -1 ? 'overdue' : m === 0 ? 'partial' : 'paid'
    const bill = whole((revenue * 0.12) / 6) * 6
    const paid = status === 'paid' ? bill : status === 'partial' ? bill / 3 : 0
    const invoice_id = add(
      'invoice',
      date(5),
      bill,
      {
        party: 'Delta',
        due: at(m + 1, 1),
        paid,
        direction: 'income',
        subtotal: bill,
        items: [{ description: t('Service'), quantity: 2, price: bill / 2 }],
      },
      status
    )
    if (paid) add('payment', date(6), paid, { party: 'Delta', invoice_id, direction: 'income' })
  }
  add('expense', at(1, 1), whole(118000), { ...software, schedule_id }, 'upcoming')
  return { members, rows: rows.reverse().sort((a, b) => b.date.localeCompare(a.date)) }
}

export function sample(path: string) {
  const [route, search] = path.split('?')
  const f = Object.fromEntries(new URLSearchParams(search))
  const day = today()
  const currency = f.currency || currencies[Math.floor(Number(route.split('/')[1]) / 10000)] || 'USD'
  if (route === 'settings') return { currency, balances: [], colour: '#7225dc', company: { name: 'Atlas Studio' } }
  const { members, rows } = ledger(currency, day)
  const list = (items: unknown[]) => ({ items, last_page: 1, page: 1, total: items.length })
  if (route === 'team') return { members }
  if (route === 'report-schedules')
    return list([
      {
        id: 1,
        status: 'active',
        details: {
          options: {
            type: 'profit_loss',
            frequency: 'monthly',
            timezone: 'Africa/Cairo',
            time: '09:30',
            channel: 'in_app',
            recipients: ['sample0'],
            currency,
          },
        },
      },
    ])
  if (route.startsWith('assistant/')) {
    const topics = [
      'Full monthly financial report',
      'Analyze expenses and suggest savings',
      'Prepare next month’s budget',
      'Create a customer invoice',
      'Prepare team payroll',
      'Review subscriptions and cheaper alternatives',
    ]
    if (route === 'assistant/conversations')
      return list(topics.map((title, index) => ({ id: index + 1, details: { title: t(title) } })))
    const index = Number(route.split('/')[2]) - 1
    const summary = sample('overview?currency=' + currency) as Fields
    const keys = [
      ['revenue', 'expenses', 'profit'],
      ['expenses', 'recurring_expenses'],
      ['revenue', 'expenses', 'upcoming'],
      [],
      ['payroll', 'pending_commissions'],
      ['recurring_expenses'],
    ][index]
    const text = keys.length
      ? keys.map((key) => label(key) + ' ' + money(summary.cards[key], currency)).join('\n')
      : t('Review the overdue invoice for Delta.')
    return list([
      { id: 2, details: { role: 'assistant', text } },
      { id: 1, details: { role: 'user', text: t(topics[index]) } },
    ])
  }
  if (route.startsWith('entries/')) {
    const row = rows.find((r) => route === 'entries/' + r.id)
    return (
      row && {
        ...row,
        payments: rows.filter((r) => r.details.invoice_id === row.id),
        history: [{ date: row.date, status: row.status }],
      }
    )
  }
  const filtered = rows.filter((r) =>
    ['uid', 'department', 'category', 'product_id'].every((k) => !f[k] || r.details[k] === f[k])
  )
  if (route === 'transactions') {
    const items = filtered.filter(
      (r) =>
        (!f.type || r.source === f.type || (f.type === 'subscription' && r.details.subscription)) &&
        (!f.status || r.status === f.status) &&
        (!f.from || r.date >= f.from) &&
        (!f.to || r.date <= f.to) &&
        (!f.q ||
          [r.details.description, r.details.party, r.details.name, r.source_id]
            .join(' ')
            .toLowerCase()
            .includes(f.q.toLowerCase()))
    )
    const key = (f.sort || 'date') as keyof Entry
    items.sort(
      (a, b) =>
        String(a[key]).localeCompare(String(b[key]), 'en', { numeric: true }) * (f.order === 'asc' ? 1 : -1)
    )
    const page = Number(f.page || 1),
      size = Number(f.per_page || 25)
    return {
      items: items.slice((page - 1) * size, page * size),
      page,
      total: items.length,
      last_page: Math.ceil(items.length / size),
    }
  }
  if (!['overview', 'reports'].includes(route)) return list([])
  const { from, to } = f.period === 'custom' ? f : range(f.period, day)
  const current = filtered.filter((r) => r.date >= from && r.date <= to)
  const zero = {
    revenue: 0,
    expenses: 0,
    profit: 0,
    cash_in: 0,
    cash_out: 0,
    net_cash_flow: 0,
    recurring_revenue: 0,
    recurring_expenses: 0,
  }
  // The sample account opens with nothing at the start of the previous month.
  const opened = range('last_month', day).from
  const cards = {
    ...zero,
    collected: 0,
    outstanding: 0,
    upcoming: 0,
    payroll: 0,
    pending_commissions: 0,
    pending_sales: 0,
    personal: 0,
    available_cash: filtered
      .filter((r) => r.date <= to && r.date >= opened && r.status !== 'upcoming')
      .reduce(
        (sum, r) =>
          sum + (['sale', 'income', 'payment'].includes(r.source) ? r.amount : r.source === 'expense' ? -r.amount : 0),
        0
      ),
  }
  const groups: Record<string, Record<string, number>> = { income: {}, expenses: {} }
  const monthly_summary: Record<string, typeof zero> = {}
  const reports: Record<string, Fields[]> = {
    income: [],
    expenses: [],
    cash_flow: [],
    sales: [],
    payroll: [],
    commissions: [],
    subscriptions: [],
    outstanding: [],
  }
  const alerts: Fields[] = []
  for (const r of filtered) {
    const { id, source, status, date, amount, details: d } = r
    if (date <= to && source === 'invoice' && status !== 'paid') {
      const remaining = amount - d.paid
      cards.outstanding += remaining
      reports.outstanding.push({ ...r, remaining })
      alerts.push({
        key: id,
        id,
        date: d.due,
        kind: status === 'overdue' ? 'overdue' : 'unpaid_invoice',
        amount: remaining,
      })
    }
    if (to >= day && ['pending', 'upcoming'].includes(status)) {
      const kind = source === 'commission' ? 'pending_commission' : source === 'payroll' ? 'salary' : 'renewal'
      alerts.push({ key: id, id, date, kind, amount })
      if (source === 'commission') cards.pending_commissions += amount
      else cards.upcoming += amount
    }
  }
  for (const r of current.slice().reverse()) {
    const { source, amount, date, details: d, status, id } = r
    if (source === 'payroll') {
      cards.payroll += amount
      reports.payroll.push(r)
    }
    if (source === 'commission') reports.commissions.push(r)
    if (source === 'sale') reports.sales.push(r)
    if (status === 'upcoming' || !['sale', 'income', 'invoice', 'expense', 'payment'].includes(source)) continue
    const revenue = ['sale', 'income', 'invoice'].includes(source) ? amount : 0
    const expenses = source === 'expense' ? amount : 0
    const cash_in = source === 'invoice' ? 0 : source === 'payment' ? amount : revenue
    const event = {
      revenue,
      expenses,
      profit: revenue - expenses,
      cash_in,
      cash_out: expenses,
      net_cash_flow: cash_in - expenses,
      recurring_revenue: 0,
      recurring_expenses: d.subscription ? expenses : 0,
    }
    const month = (monthly_summary[date.slice(0, 7)] ??= { ...zero })
    for (const key of Object.keys(event) as (keyof typeof zero)[]) {
      cards[key] += event[key]
      month[key] += event[key]
    }
    const item = { id, date, source, description: d.description || d.party, ...event }
    if (revenue || expenses) {
      const group = revenue ? 'income' : 'expenses'
      reports[group].push(item)
      const key = d.category || source
      groups[group][key] = (groups[group][key] || 0) + amount
    }
    if (event.net_cash_flow) reports.cash_flow.push(item)
    if (d.subscription) reports.subscriptions.push(item)
  }
  cards.collected = cards.cash_in
  const { revenue, expenses, profit } = cards
  return {
    currency,
    from,
    to,
    cards,
    groups,
    alerts,
    opening_missing: false,
    latest: current.slice(0, 5),
    metrics: Object.fromEntries(
      Object.entries({
        profit_margin: profit,
        expense_ratio: cards.expenses,
        payroll_ratio: groups.expenses.salaries || 0,
        marketing_ratio: groups.expenses.marketing || 0,
      }).map(([key, part]) => [key, revenue ? ((100 * part) / revenue).toFixed(2) : null])
    ),
    reports: { ...reports, monthly_summary, profit_loss: { revenue, expenses, profit } },
  }
}
