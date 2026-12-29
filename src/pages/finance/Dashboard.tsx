import { Product, People } from './Pickers'
import { useId, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  Bell,
  CalendarDays,
  ChartColumn,
  CircleAlert,
  Clock,
  FileText,
  Goal,
  Layers,
  Percent,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Users,
  Wallet,
} from 'lucide-react'
import { translateText as t, uiDirection, useUILanguage } from '../../i18n/display'
import { trend, growth, growthTone, lastMonths, upcomingAlerts } from './series'
import { compact, money, scale, symbol } from './money'
import { useRead } from './useRead'
import { direction, Empty, Field, Select, TypeIcon } from './shared'
import { description, today, fields, label, query, useFinance, type Entry, type Fields } from './api'
import { Reports } from './Reports'

const palette = ['#a259f7', '#337cff', '#2fc065', '#ffc527', '#c9c9d4', '#f0729f']
const lines = ['var(--line-main)', 'var(--line-second)']

// Smooth line through the points, with flat tangents so it never overshoots a value.
function curve(points: number[][]) {
  return points
    .map(([x, y], i) => {
      if (!i) return 'M' + x + ' ' + y
      const [px, py] = points[i - 1]
      const middle = (px + x) / 2
      return 'C' + [middle, py, middle, y, x, y].join(' ')
    })
    .join('')
}

// Round axis steps: 1, 2, 2.5 or 5 times a power of ten, giving four to six lines.
function tick(range: number) {
  const rough = (range || 1) / 5
  const power = 10 ** Math.floor(Math.log10(rough))
  return [1, 2, 2.5, 5, 10].find((n) => n * power >= rough)! * power
}

export function Chart({
  title,
  series,
  keys,
  wide,
}: {
  title: string
  series: Record<string, Fields>
  keys: string[]
  wide?: boolean
}) {
  const { currency } = useFinance()
  const locale = useUILanguage()
  const axis = new Intl.NumberFormat('en', { notation: 'compact' })
  const id = useId()
  const months = Object.keys(series)
  const values = months.flatMap((month) => keys.map((key) => series[month][key]))
  const step = tick(Math.max(0, ...values) - Math.min(0, ...values))
  const low = Math.floor(Math.min(0, ...values) / step) * step,
    high = Math.ceil(Math.max(0, ...values) / step) * step
  const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step)
  const width = wide ? 690 : 420
  const y = (amount: number) => 116 - (106 * (amount - low)) / (high - low || 1)
  const x = (i: number) =>
    months.length === 1 ? width / 2 : 62 + ((width - 90) * i) / (months.length - 1)
  return (
    <section className="fn-card">
      <h3>
        {t(title)}
        <span className="fn-legend">
          {keys.map((key, i) => (
            <span key={key}>
              <i style={{ background: lines[i] }} />
              {label(key)}
            </span>
          ))}
        </span>
      </h3>
      {!months.length ? (
        <Empty />
      ) : (
        <>
          <svg viewBox={'0 0 ' + width + ' 140'} className="fn-chart" aria-hidden="true" direction="ltr">
            {ticks.map((amount) => {
              return (
                <g key={amount}>
                  <path
                    d={'M50 ' + y(amount) + 'H' + (width - 8)}
                    stroke="currentColor"
                    strokeDasharray="2 3"
                    opacity=".18"
                  />
                  <text x="42" y={y(amount) + 4} textAnchor="end">
                    {axis.format(amount / 10 ** scale(currency))}
                  </text>
                </g>
              )
            })}
            {months.map(
              (month, i) =>
                i % Math.ceil(months.length / 6) === 0 && (
                  <text key={month} x={x(i)} y="136" textAnchor="middle">
                    {new Date(month).toLocaleDateString(locale, {
                      timeZone: 'UTC',
                      month: month.length === 10 ? 'short' : 'long',
                      day: month.length === 10 ? 'numeric' : undefined,
                    })}
                  </text>
                )
            )}
            {keys.map((key, j) => {
              if (months.length === 1) {
                const value = series[months[0]][key]
                return (
                  <rect
                    key={key}
                    x={width / 2 + (j - keys.length / 2) * 90}
                    width="80"
                    y={Math.min(y(value), y(0))}
                    height={Math.max(2, Math.abs(y(value) - y(0)))}
                    fill={lines[j]}
                  >
                    <title>{label(key) + ' ' + money(value, currency)}</title>
                  </rect>
                )
              }
              const path = curve(months.map((month, i) => [x(i), y(series[month][key])]))
              const gradient = id + '-' + j
              return (
                <g key={key}>
                  <defs>
                    <linearGradient id={gradient} x2="0" y2="1">
                      <stop stopColor={lines[j]} stopOpacity=".26" />
                      <stop offset="1" stopColor={lines[j]} stopOpacity=".08" />
                    </linearGradient>
                  </defs>
                  <path
                    d={path + 'V' + y(0) + 'H' + x(0) + 'Z'}
                    fill={'url(#' + gradient + ')'}
                  />
                  <path d={path} fill="none" stroke={lines[j]} strokeWidth="2.5" strokeLinecap="round" />
                  {months.map((month, i) => (
                    <circle key={month} r="9" cx={x(i)} cy={y(series[month][key])} fill={lines[j]}>
                      <title>{month + ' ' + label(key) + ' ' + money(series[month][key], currency)}</title>
                    </circle>
                  ))}
                </g>
              )
            })}
          </svg>
          <table className="fn-sr">
            <caption>{t(title)}</caption>
            <thead>
              <tr>
                <th>{t('Date')}</th>
                {keys.map((k) => (
                  <th key={k}>{label(k)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m}>
                  <th>{m}</th>
                  {keys.map((k) => (
                    <td key={k}>{money(series[m][k], currency)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  )
}

function Breakdown({ groups, title }: { groups: Record<string, number>; title: string }) {
  const { currency } = useFinance()
  const sorted = Object.entries(groups).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
  // Five rows fit beside the ring. The smallest groups share the last one.
  const rest = sorted.slice(4).reduce((sum, [, amount]) => sum + amount, 0)
  const rows: [string, number][] = sorted.length > 5 ? [...sorted.slice(0, 4), ['other', rest]] : sorted
  const total = rows.reduce((sum, [, amount]) => sum + Math.abs(amount), 0)
  let offset = 0
  const slices = rows.map(([, amount], i) => {
    const start = offset
    offset += (100 * Math.abs(amount)) / (total || 1)
    const colour = palette[i % palette.length]
    return rows.length > 1
      ? colour + ' ' + start + '% ' + (offset - 0.8) + '%,var(--surface) ' + (offset - 0.8) + '% ' + offset + '%'
      : colour + ' 0% 100%'
  })
  const net = rows.reduce((sum, [, n]) => sum + n, 0)
  return (
    <section className="fn-card">
      <h3>{t(title)}</h3>
      {!total ? (
        <Empty />
      ) : (
        <div className="fn-donut">
          <div className="fn-ring" style={{ background: 'conic-gradient(' + slices.join(',') + ')' }}>
            <div title={money(net, currency)}>
              <bdi>{compact(net, currency)}</bdi>
              <span>{symbol(currency)}</span>
            </div>
          </div>
          <ul>
            {rows.map(([key, amount], i) => (
              <li key={key} title={money(amount, currency)}>
                <i style={{ background: palette[i % palette.length] }} />
                <span>{label(key)}</span>
                <bdi>{Math.round((100 * Math.abs(amount)) / total)}%</bdi>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

const cards = [
  ['revenue', 'Revenue', ChartColumn],
  ['expenses', 'Expenses', Layers],
  ['profit', 'Net profit', TrendingUp],
  ['outstanding', 'Receivables', Clock],
  ['upcoming', 'Payments due', CalendarDays],
  ['payroll', 'Total payroll', Users],
  ['pending_commissions', 'Commission due', Percent],
] as const

function Latest({ rows }: { rows: Entry[] }) {
  const { open } = useFinance()
  const locale = useUILanguage()
  function day(date: string) {
    const age = Math.round((Date.parse(date) - Date.parse(today())) / 86400000)
    if (age === 0 || age === -1) return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(age, 'day')
    return new Date(date).toLocaleDateString(locale, {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'long',
      numberingSystem: 'latn',
    })
  }
  if (!rows.length) return <Empty />
  return rows.slice(0, 4).map((row) => {
    const { tone, sign } = direction(row)
    const original = (row as Entry & Fields).original || row
    const text = description(row.details) || row.details.name
    return (
      <button className="fn-item" key={row.id} onClick={() => open(row.id)}>
        <span className="fn-tile">
          <TypeIcon source={row.source} />
        </span>
        <span>
          {label(row.source)}
          {text || row.details.party ? ' – ' + (text || row.details.party) : ''}
          <small>
            <time dateTime={row.date}>{day(row.date)}</time>
          </small>
        </span>
        <bdi
          dir={uiDirection()}
          className={tone}
          title={money(original.amount, original.currency)}
        >
          {original !== row && '≈ '}
          {compact(row.amount, row.currency, sign)} {symbol(row.currency)}
        </bdi>
      </button>
    )
  })
}

const alertNames: Record<string, string> = {
  overdue: 'Overdue invoices',
  unpaid_invoice: 'Unpaid invoices',
  renewal: 'Subscriptions renewing soon',
  salary: 'Salaries due for payment',
  recurring_expense: 'Upcoming recurring expenses',
  pending_commission: 'Commissions awaiting payment',
}

function Alerts({ alerts }: { alerts: Fields[] }) {
  const { currency, open, writable, write, run } = useFinance()
  const groups = new Map<string, Fields[]>()
  for (const alert of alerts) groups.set(alert.kind, [...(groups.get(alert.kind) || []), alert])
  if (!alerts.length) return <Empty />
  return [...groups].slice(0, 4).map(([kind, items]) => {
    const [Icon, tone] = /overdue|negative|low/.test(kind)
      ? [CircleAlert, 'fn-red']
      : /renewal|unpaid/.test(kind)
        ? [TriangleAlert, 'fn-amber']
        : /salary|payroll/.test(kind)
          ? [Users, '']
          : [CalendarDays, '']
    return (
      <details className="fn-alert" key={kind}>
        <summary className="fn-item">
          <span className={'fn-tile ' + tone}>
            <Icon size={19} />
          </span>
          <span>{alertNames[kind] ? t(alertNames[kind]) : label(kind)}</span>
          <bdi>({items.length})</bdi>
        </summary>
        {items.map((alert) => (
          <div key={alert.key}>
            <p>
              <bdi title={alert.original && money(alert.original.amount, alert.original.currency)}>
                {alert.original && '≈ '}
                {money(alert.amount, currency)}
              </bdi>{' '}
              <time>{alert.date}</time> {alert.why && t(alert.why)}{' '}
              {alert.action && t(alert.action)}
            </p>
            {alert.id && <button onClick={() => open(alert.id)}>{t('Details')}</button>}
            {writable && (
              <button onClick={() => run(() => write('alerts/' + alert.key + '/dismiss'))}>{t('Dismiss')}</button>
            )}
          </div>
        ))}
      </details>
    )
  })
}

const fill = (text: string, values: Record<string, string>) =>
  t(text).replace(/\{(\w+)\}/g, (_, key) => values[key])

// Plain statements about the figures on screen. The written plan comes from the AI accountant on request.
export function advice(report: Fields, currency: string) {
  const amount = (value: number) => compact(value, currency) + ' ' + symbol(currency)
  const [top] = Object.entries<number>(report.groups.expenses).sort((a, b) => b[1] - a[1])
  const tips: string[] = []
  if (top && top[1] > 0 && report.cards.expenses > 0)
    tips.push(
      fill('Your largest expense is {category}: {amount}, {share} of the total. Review it first to save the most.', {
        category: label(top[0]),
        amount: amount(top[1]),
        share: Math.round((100 * top[1]) / report.cards.expenses) + '%',
      })
    )
  if (report.cards.outstanding > 0)
    tips.push(
      fill('You still have {amount} to collect. Follow up on unpaid invoices to improve your cash flow.', {
        amount: amount(report.cards.outstanding),
      })
    )
  if (report.cards.profit < 0) tips.push(t('Expenses are higher than revenue in this period.'))
  return tips.slice(0, 2)
}

function Overview({ report, toolbar }: { report: Fields; toolbar?: ReactNode }) {
  const { currency, rates, demo, open, writable, browse } = useFinance()
  const [planning, plan] = useState(false)
  const language = useUILanguage().slice(0, 2)
  const { record, notice } = useRead(planning ? 'plan' + query({ currency, rates, language }) : '')
  const months = report.reports.monthly_summary
  const daily = trend(report.from, report.to, report.reports, months)

  const end = report.to < today() ? report.to : today()
  const start = Date.parse(report.from)
  const before = (days: number) => new Date(start - days * 86400000).toISOString().slice(0, 10)
  const previous = useRead(
    end >= report.from
      ? 'overview' +
          query({
            currency,
            rates,
            period: 'custom',
            from: before(1 + (Date.parse(end) - start) / 86400000),
            to: before(1),
          })
      : ''
  )
  const current = useRead(
    end >= report.from && end !== report.to
      ? 'overview' + query({ currency, rates, period: 'custom', from: report.from, to: end })
      : ''
  )
  // Short periods still show six months of history. Longer ones show their own months.
  const recent = lastMonths(report.to)
  const long = report.from.slice(0, 7) < recent[0]
  const history = useRead(
    long ? '' : 'overview' + query({ currency, rates, period: 'custom', from: recent[0] + '-01', to: report.to })
  )
  const past = history.record?.reports.monthly_summary
  const series: Record<string, Fields> = long
    ? months
    : past
      ? Object.fromEntries(
          recent.map((month) => [month, past[month] || { revenue: 0, expenses: 0, net_cash_flow: 0 }])
        )
      : {}
  let balance = 0
  const balances = Object.values(series).map((month) => (balance += month.net_cash_flow))
  const low = Math.min(...balances),
    span = Math.max(...balances) - low || 1
  const line = curve(
    balances.map((amount, i) => [(360 * i) / (balances.length - 1 || 1), 62 - (50 * (amount - low)) / span])
  )
  const available = report.cards.available_cash
  const near = report.converted?.length ? '≈ ' : ''
  const upcoming = upcomingAlerts(report)
  const tips = advice(report, currency)
  const viewAll = (tab: string, name = '') => (
    <button className="fn-link" onClick={() => browse(tab, name, report.from, report.to)}>
      {t('View all')} <ArrowRight size={14} className="fn-forward" />
    </button>
  )
  return (
    <>
      <div className="fn-cards fn-kpis">
        {cards.map(([key, title, Icon], i) => {
          const amount = report.cards[key]
          const Glyph = key === 'profit' && amount < 0 ? TrendingDown : Icon
          const delta =
            i < 3
              ? growth((end === report.to ? report : current.record)?.cards[key], previous.record?.cards[key])
              : null
          return (
            <section
              className={'fn-card' + (key === 'profit' && amount < 0 ? ' fn-loss' : '')}
              key={key}
              title={money(amount, currency)}
            >
              <span className="fn-tile">
                <Glyph size={25} />
              </span>
              <h4>{t(title)}</h4>
              <strong className="fn-figure">
                <bdi>
                  {amount !== 0 && near}
                  {compact(amount, currency)}
                </bdi>
              </strong>
              {delta != null ? (
                <span className={'fn-badge ' + growthTone(key, delta)}>
                  <bdi dir="ltr">
                    {delta < 0 ? '↓' : '↑'} {delta > 0 ? '+' : ''}
                    {Math.abs(delta) < 10 ? delta : Math.round(delta)}%
                  </bdi>
                </span>
              ) : (
                <span>{symbol(currency)}</span>
              )}
            </section>
          )
        })}
      </div>
      <div className="fn-wide">
        <section className="fn-card fn-cash">
          <span className="fn-tile">
            <Wallet size={34} />
          </span>
          <h3>{t('Cash flow')}</h3>
          <strong title={money(available ?? report.cards.net_cash_flow, currency)}>
            <bdi>
              {near}
              {compact(available ?? report.cards.net_cash_flow, currency)}
            </bdi> <span>{symbol(currency)}</span>
          </strong>
          <small>{available == null ? t('Net cash flow') : t('Balance available now')}</small>
          {balances.length > 1 && (
            <svg viewBox="0 0 360 66" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="fn-cash-area" x2="0" y2="1">
                  <stop stopColor="#a673f0" stopOpacity=".55" />
                  <stop offset="1" stopColor="#a673f0" stopOpacity=".12" />
                </linearGradient>
              </defs>
              <path d={line + 'V66H0Z'} fill="url(#fn-cash-area)" />
              <path d={line} fill="none" stroke="#b487f3" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            </svg>
          )}
        </section>
        <Chart wide title="Revenue vs expenses" keys={['revenue', 'expenses']} series={series} />
      </div>
      <div className="fn-three">
        <section className="fn-card">
          <h3>
            <FileText />
            {t('Latest transactions')}
            {viewAll('transactions')}
          </h3>
          <Latest rows={report.latest} />
        </section>
        <Breakdown groups={report.groups.expenses} title="Expense breakdown" />
        <section className="fn-card">
          <h3>
            <Bell />
            {t('Top alerts')}
            {viewAll('reports', 'alerts')}
          </h3>
          <Alerts alerts={report.alerts} />
        </section>
      </div>
      <section className="fn-advice">
        <button
          aria-expanded={demo ? undefined : planning}
          onClick={() => (demo ? browse('reports', 'expenses', report.from, report.to) : plan(!planning))}
        >
          {t('View details')} <ArrowRight size={16} className="fn-forward" />
        </button>
        <div>
          <h3>
            <Goal />
            {t('AI Accountant recommendation')}
          </h3>
          {tips.length ? tips.map((tip) => <p key={tip}>{tip}</p>) : <p>{t('No recommendations for this period yet.')}</p>}
        </div>
        <svg viewBox="0 0 96 76" aria-hidden="true">
          <defs>
            <linearGradient id="fn-bars" x2="0" y2="1">
              <stop stopColor="#6d1fd6" />
              <stop offset="1" stopColor="#c7a6f6" />
            </linearGradient>
          </defs>
          {[14, 24, 34, 50].map((height, i) => (
            <rect key={height} x={12 + i * 20} y={72 - height} width="13" height={height} rx="1.5" fill="url(#fn-bars)" />
          ))}
          <path d="M4 73H94" stroke="#c7a6f6" strokeWidth="2" />
          <path d="M10 50C36 46 52 34 80 8M68 7L81 6L81 19" fill="none" stroke="#6d1fd6" strokeWidth="3" />
        </svg>
      </section>
      {notice}
      {record && (
        <section className="fn-card">
          {record.commentary && <p dir="auto">{record.commentary}</p>}
          <div className="fn-grid">
            {['cash', 'obligations', 'headroom', 'budget'].map((key) => (
              <p key={key}>
                {label(key)} <strong>{money(record[key], currency)}</strong>
              </p>
            ))}
            {Object.entries<number>(record.limits).map(([dept, amount]) => (
              <p key={dept}>
                {dept} <strong>{money(amount, currency)}</strong>
              </p>
            ))}
            <h3>
              {t('Forecast')} {t('Estimate')}
            </h3>
            {['income', 'expenses', 'net'].map((key) => (
              <p key={key}>
                {label(key)} <strong>{money(record.forecast[key], currency)}</strong>
              </p>
            ))}
          </div>
          {[...new Set<string>(record.risks)].map((risk) => (
            <p key={risk}>{label(risk)}</p>
          ))}
        </section>
      )}
      <details className="fn-extra">
        <summary>{t('More details')}</summary>
        {toolbar}
        <div className="fn-grid">
          {['collected', 'net_cash_flow', 'pending_sales', 'personal'].map((key) => (
            <p key={key}>
              {key === 'personal' ? t('Personal expenses') : label(key)}{' '}
              <strong>{money(report.cards[key], currency)}</strong>
            </p>
          ))}
          {available == null && writable && <p>{t('No opening balance')}</p>}
        </div>
        <section className="fn-card">
          <h3>
            <CalendarDays />
            {label('upcoming')}
            {viewAll('reports', 'upcoming')}
          </h3>
          {!upcoming.length && <Empty />}
          {upcoming.slice(0, 3).map((a: Fields) => (
            <button className="fn-line" key={a.key} onClick={() => open(a.id)}>
              {label(a.kind)}
              <time>{a.date}</time>
              <bdi>{money(a.amount, currency)}</bdi>
            </button>
          ))}
        </section>
        <div className="fn-three">
          <Chart title="Monthly profit" keys={['profit']} series={months} />
          <Breakdown groups={report.groups.income} title="Income breakdown" />
          <Chart
            title="Recurring revenue vs expenses"
            keys={['recurring_revenue', 'recurring_expenses']}
            series={daily}
          />
        </div>
      </details>
    </>
  )
}

export function Dashboard({ reports, toolbar }: { reports: boolean; toolbar?: ReactNode }) {
  const { currency, rates, from, to } = useFinance()
  const [period, select] = useState(from && to ? 'custom' : 'month')
  const [filters, apply] = useState<Fields>({ period, from, to })
  const search = query({ ...filters, currency, rates })
  const { record, notice } = useRead((reports ? 'reports' : 'overview') + search)
  return (
    <>
      <div className={'fn-row fn-toolbar' + (reports ? '' : ' fn-period')}>
        {reports && toolbar}
        <form
          className="fn-row"
          onSubmit={(e) => {
            e.preventDefault()
            apply(fields(e.currentTarget))
          }}
        >
          {!reports && <CalendarDays size={20} />}
          <Select
            name="period"
            options={['today', 'week', 'month', 'last_month', 'year', 'custom']}
            value={period}
            onChange={(choice) => {
              select(choice)
              if (!reports && choice !== 'custom') apply({ period: choice })
            }}
          />
          {period === 'custom' && (
            <>
              <Field name="from" initial={from} type="date" required />
              <Field name="to" initial={to} type="date" required />
            </>
          )}
          {reports && (
            <>
              <People employee />
              <Product />
              <Field name="category" />
            </>
          )}
          {(reports || period === 'custom') && <button>{t('Apply')}</button>}
        </form>
      </div>
      {notice}
      {record && (
        <>
          {reports && (
            <small>
              {record.from} — {record.to}
            </small>
          )}
          {reports ? <Reports report={record} search={search} /> : <Overview report={record} toolbar={toolbar} />}
        </>
      )}
    </>
  )
}
