import { Product, People } from './Pickers'
import { useId, useState } from 'react'
import {
  Bell,
  CalendarDays,
  ChartColumn,
  Clock,
  Layers,
  Percent,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react'
import { translateText as t, useUILanguage } from '../../i18n/display'
import { trend, growth, growthTone, upcomingAlerts } from './series'
import { money, scale } from './money'
import { useRead } from './useRead'
import { Empty, Entries, Field, Select } from './shared'
import { today, fields, label, query, useFinance, type Fields } from './api'
import { Reports } from './Reports'

const palette = ['#751ce4', '#bb92f6', '#337cff', '#2ab578', '#ffc432', '#a9a9ba']
export function Chart({ title, series, keys }: { title: string; series: Record<string, Fields>; keys: string[] }) {
  const { currency } = useFinance()
  const locale = useUILanguage()
  const axis = new Intl.NumberFormat(locale, { notation: 'compact' })
  const id = useId()
  const months = Object.keys(series)
  const values = months.flatMap((month) => keys.map((key) => series[month][key]))
  const low = Math.min(0, ...values),
    high = Math.max(0, ...values)
  const y = (amount: number) => 135 - (115 * (amount - low)) / (high - low || 1)
  const x = (i: number) => (months.length === 1 ? 320 : 65 + (515 * i) / (months.length - 1))
  return (
    <section className="fn-card">
      <h3>{t(title)}</h3>
      <div className="fn-row">
        {keys.map((key, i) => (
          <span key={key}>
            <i style={{ background: palette[i] }} />
            {label(key)}
          </span>
        ))}
      </div>
      {!months.length ? (
        <Empty />
      ) : (
        <>
          <svg viewBox="0 0 605 168" className="fn-chart" aria-hidden="true" direction="ltr">
            {[0, 0.25, 0.5, 0.75, 1].map((v) => {
              const amount = low + v * (high - low || 1)
              return (
                <g key={v}>
                  <path d={'M62 ' + y(amount) + 'H584'} stroke="currentColor" opacity=".12" />
                  <text x="56" y={y(amount) + 4} textAnchor="end">
                    {axis.format(amount / 10 ** scale(currency))}
                  </text>
                </g>
              )
            })}
            {months.map(
              (month, i) =>
                i % Math.ceil(months.length / 6) === 0 && (
                  <text key={month} x={x(i)} y="158" textAnchor="middle">
                    {new Date(month).toLocaleDateString(locale, {
                      timeZone: 'UTC',
                      month: 'short',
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
                    x={320 + (j - keys.length / 2) * 90}
                    width="80"
                    y={Math.min(y(value), y(0))}
                    height={Math.max(2, Math.abs(y(value) - y(0)))}
                    fill={palette[j]}
                  >
                    <title>{label(key) + ' ' + money(value, currency)}</title>
                  </rect>
                )
              }
              const points = months.map((month, i) => x(i) + ',' + y(series[month][key])).join(' ')
              const gradient = id + '-' + j
              return (
                <g key={key}>
                  <defs>
                    <linearGradient id={gradient} x2="0" y2="1">
                      <stop stopColor={palette[j]} stopOpacity=".32" />
                      <stop offset="1" stopColor={palette[j]} stopOpacity=".03" />
                    </linearGradient>
                  </defs>
                  <polygon
                    points={x(0) + ',' + y(0) + ' ' + points + ' ' + x(months.length - 1) + ',' + y(0)}
                    fill={'url(#' + gradient + ')'}
                  />
                  <polyline
                    points={points}
                    fill="none"
                    stroke={palette[j]}
                    strokeWidth="3"
                    vectorEffect="non-scaling-stroke"
                  />
                  {months.map((month, i) => (
                    <circle key={month} r="3" cx={x(i)} cy={y(series[month][key])} fill={palette[j]}>
                      <title>{month + ' ' + money(series[month][key], currency)}</title>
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
  const rows = Object.entries(groups)
  const total = rows.reduce((sum, [, amount]) => sum + Math.abs(amount), 0)
  let offset = 0
  const slices = rows.map(([, amount], i) => {
    const start = offset
    offset += (100 * Math.abs(amount)) / (total || 1)
    return palette[i % palette.length] + ' ' + start + '% ' + offset + '%'
  })
  return (
    <section className="fn-card">
      <h3>{t(title)}</h3>
      {!total ? (
        <Empty />
      ) : (
        <div className="fn-row">
          <div className="fn-ring" style={{ background: 'conic-gradient(' + slices.join(',') + ')' }}>
            <bdi>
              {money(
                rows.reduce((sum, [, n]) => sum + n, 0),
                currency
              )}
            </bdi>
          </div>
          <div>
            {rows.map(([key, amount], i) => (
              <p key={key}>
                <i style={{ background: palette[i % palette.length] }} />
                {label(key)}{' '}
                <bdi title={money(amount, currency)}>{((100 * Math.abs(amount)) / total).toFixed(1)}%</bdi>
              </p>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

function Overview({ report }: { report: Fields }) {
  const { currency, demo, open, writable, write, run } = useFinance()
  const [planning, plan] = useState(false)
  const language = useUILanguage().slice(0, 2)
  const { record, notice } = useRead(planning ? 'plan' + query({ currency, language }) : '')
  const recommendation =
    record?.commentary || (typeof report.recommendation === 'string' ? report.recommendation : null)
  const months = report.reports.monthly_summary
  const series = trend(report.from, report.to, report.reports, months)

  const end = report.to < today() ? report.to : today()
  const start = Date.parse(report.from)
  const before = (days: number) => new Date(start - days * 86400000).toISOString().slice(0, 10)
  const previous = useRead(
    end >= report.from
      ? 'overview' +
          query({
            currency,
            period: 'custom',
            from: before(1 + (Date.parse(end) - start) / 86400000),
            to: before(1),
          })
      : ''
  )
  const current = useRead(
    end >= report.from && end !== report.to
      ? 'overview' + query({ currency, period: 'custom', from: report.from, to: end })
      : ''
  )
  const { browse } = useFinance()
  const icons = [ChartColumn, Layers, TrendingUp, Clock, CalendarDays, Users, Percent, Wallet, Wallet, Clock]
  const upcoming = upcomingAlerts(report)
  function viewAll(name: string) {
    return (
      <button className="fn-link" onClick={() => browse('reports', name, report.from, report.to)}>
        {t('View all')}
      </button>
    )
  }
  return (
    <>
      <div className="fn-cards">
        {[
          'revenue',
          'expenses',
          'profit',
          'outstanding',
          'upcoming',
          'payroll',
          'pending_commissions',
          'collected',
          'available_cash',
          'pending_sales',
        ].map((key, i) => {
          const Icon = icons[i]
          const delta = growth(
            (end === report.to ? report : current.record)?.cards[key],
            previous.record?.cards[key]
          )
          return (
            <section className="fn-card" key={key}>
              <Icon />
              <h4>{key === 'pending_sales' ? t('Checkouts awaiting payment') : label(key)}</h4>
              <strong className="fn-figure">
                <bdi>{money(report.cards[key], currency)}</bdi>
              </strong>
              {key === 'available_cash' && report.opening_missing && <small>{t('No opening balance')}</small>}
              {delta != null && (
                <span className={'fn-badge ' + growthTone(key, delta)}>
                  <bdi>
                    {delta > 0 ? '+' : ''}
                    {delta}%
                  </bdi>
                </span>
              )}
            </section>
          )
        })}
      </div>
      <div className="fn-wide">
        <div className="fn-cash">
          <h3>
            <Wallet />
            {t('Net cash flow')}
          </h3>
          <strong>{money(report.cards.net_cash_flow, currency)}</strong>
          <Chart title="Cash flow" keys={['net_cash_flow']} series={series} />
          <button className="fn-link" onClick={() => browse('reports', 'cash_flow', report.from, report.to)}>
            {t('View all')}
          </button>
        </div>
        <Chart title="Revenue vs expenses" keys={['revenue', 'expenses']} series={series} />
      </div>
      <div className="fn-three">
        <section className="fn-card">
          <h3>
            {t('Latest transactions')}
            <button className="fn-link" onClick={() => browse('transactions', '', report.from, report.to)}>
              {t('View all')}
            </button>
          </h3>
          <Entries rows={report.latest} />
        </section>
        <Breakdown groups={report.groups.expenses} title="Expense breakdown" />
        <section className="fn-card">
          <h3>
            <Bell />
            {t('Alerts')}
            {viewAll('alerts')}
          </h3>
          {!report.alerts.length && <Empty />}
          {report.alerts.slice(0, 4).map((alert: Fields) => (
            <details key={alert.key}>
              <summary>
                {label(alert.kind)} <bdi>{money(alert.amount, currency)}</bdi>
              </summary>
              <p>
                {alert.date} {t(alert.why)} {t(alert.action)}
              </p>
              {alert.id && <button onClick={() => open(alert.id)}>{t('Details')}</button>}
              {writable && (
                <button onClick={() => run(() => write('alerts/' + alert.key + '/dismiss'))}>
                  {t('Dismiss')}
                </button>
              )}
            </details>
          ))}
        </section>
      </div>
      <section className="fn-card">
        <h3>
          <CalendarDays />
          {label('upcoming')}
          {viewAll('upcoming')}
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
      {recommendation && (
        <section className="fn-card fn-tint">
          <h3>
            <Sparkles />
            {t('AI Accountant recommendation')}
          </h3>
          {recommendation}
        </section>
      )}
      <div className="fn-three">
        <Chart title="Monthly profit" keys={['profit']} series={months} />
        <Breakdown groups={report.groups.income} title="Income breakdown" />
        <Chart
          title="Recurring revenue vs expenses"
          keys={['recurring_revenue', 'recurring_expenses']}
          series={series}
        />
      </div>
      <div className="fn-row">
        {t('Personal expenses')} {money(report.cards.personal, currency)}
        {!demo && <button onClick={() => plan(!planning)}>{t('Monthly plan')}</button>}
        {notice}
      </div>
      {record && (
        <section className="fn-card">
          {['cash', 'obligations', 'headroom', 'budget'].map((key) => (
            <p key={key}>
              {label(key)} {money(record[key], currency)}
            </p>
          ))}
          {Object.entries<number>(record.limits).map(([dept, amount]) => (
            <p key={dept}>
              {dept} {money(amount, currency)}
            </p>
          ))}
          <h3>
            {t('Forecast')} {t('Estimate')}
          </h3>
          {['income', 'expenses', 'net'].map((key) => (
            <p key={key}>
              {label(key)} {money(record.forecast[key], currency)}
            </p>
          ))}
          {record.risks.map((risk: string) => (
            <p key={risk}>{label(risk)}</p>
          ))}
        </section>
      )}
    </>
  )
}

export function Dashboard({ reports, toolbar }: { reports: boolean; toolbar?: import('react').ReactNode }) {
  const { currency, from, to } = useFinance()
  const [period, select] = useState(from && to ? 'custom' : 'month')
  const [filters, apply] = useState<Fields>({ period, from, to })
  const search = query({ ...filters, currency })
  const { record, notice } = useRead((reports ? 'reports' : 'overview') + search)
  return (
    <>
      <div className="fn-row fn-toolbar">
        {toolbar}
        <form
          className="fn-row"
          onSubmit={(e) => {
            e.preventDefault()
            apply(fields(e.currentTarget))
          }}
        >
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
          <small>
            {record.from} — {record.to}
          </small>
          {reports ? <Reports report={record} search={search} /> : <Overview report={record} />}
        </>
      )}
    </>
  )
}
