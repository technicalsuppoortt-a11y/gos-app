import { upcomingAlerts } from './series'
import { useState } from 'react'
import { translateText as t, uiDirection } from '../../i18n/display'
import { isolate, money } from './money'
import { pdf } from './pdf'
import { Chart } from './Dashboard'
import { useRead, useList } from './useRead'
import { Cell, Empty, Facts, Field, Select } from './shared'
import { amounts, description, download, fields, label, useFinance, type Fields } from './api'

const types = [
  'profit_loss',
  'income',
  'expenses',
  'cash_flow',
  'sales',
  'payroll',
  'commissions',
  'subscriptions',
  'outstanding',
  'monthly_summary',
]
export function ExternalApproval() {
  return (
    <label>
      <input type="checkbox" name="external_approved" required />
      {t('I approve sending financial reports to these email addresses.')}
    </label>
  )
}

function nextRun(options: Fields, created?: string) {
  const { timezone, time, frequency } = options
  const local = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone, dateStyle: 'short', timeStyle: 'short' })
  const now = local.format(new Date())
  const start = created ? local.format(new Date(created)).slice(0, 10) : ''
  const day = new Date(now.slice(0, 10))
  for (let i = 0; i < 65; i++, day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10)
    if (date <= start || date + ' ' + time <= now) continue
    if (frequency === 'weekly' && day.getUTCDay() !== 1) continue
    if (frequency === 'monthly' && day.getUTCDate() !== 1) continue
    return date + ' ' + time + ' ' + timezone
  }
  return '—'
}

// Scheduled payloads can contain entire ledger entries and internal metadata.
function notificationFields(record: Fields): Fields {
  const visible =
    'currency from to cards metrics groups alerts profit_loss income expenses cash_flow sales payroll commissions subscriptions outstanding monthly_summary revenue profit collected cash_in cash_out net_cash_flow recurring_revenue recurring_expenses upcoming pending_commissions pending_sales available_cash profit_margin revenue_growth expense_ratio payroll_ratio marketing_ratio commission_ratio average_monthly_expenses date source description department amount status remaining kind category party name salary gross deductions bonus advances month marketing software salaries contractors rent operations equipment travel other sale invoice payment refund'.split(
      ' '
    )
  if (Array.isArray(record)) return record.map(notificationFields)
  if (!record || typeof record !== 'object') return record
  const fields = Object.entries(record).filter(([key]) => visible.includes(key) || /^\d{4}-\d{2}$/.test(key))
  return Object.fromEntries(fields.map(([key, value]) => [key, notificationFields(key === 'description' ? description(record) : value)]))
}

function Schedules() {
  const { currency, writable, write, run, confirm } = useFinance()
  const [type, choose] = useState('summary')
  const [channel, send] = useState('in_app')
  const [frequency, repeat] = useState('monthly')
  const [schedule, inspect] = useState(0)
  const team = useRead('team')
  const members: Fields[] = team.record?.members || []
  const schedules = useList('report-schedules')
  const inbox = useList('notifications')
  const history = useList(schedule ? 'report-schedules/' + schedule + '/deliveries' : '')
  return (
    <section className="fn-card">
      <h3>{t('Scheduled reports')}</h3>
      {writable && (
        <form
          className="fn-grid"
          onSubmit={(e) => {
            e.preventDefault()
            const form = e.currentTarget
            const { time, timezone, recipients, external_approved } = fields(form)
            const addresses =
              channel === 'email'
                ? recipients.split(',').map((address) => address.trim())
                : new FormData(form).getAll('recipients').map(String)
            const names = addresses.map((value) =>
              channel === 'email' ? value : members.find((m) => m.uid === value)?.name
            )
            run(async () => {
              if (
                !(await confirm(
                  [
                    t('Schedule report?'),
                    label(type),
                    currency,
                    label(frequency),
                    time,
                    timezone,
                    label(channel),
                    ...names,
                  ].join('\n')
                ))
              )
                return
              await write('report-schedules', {
                type,
                frequency,
                time,
                timezone,
                currency,
                channel,
                recipients: addresses,
                language: uiDirection() === 'rtl' ? 'ar' : 'en',
                ...(channel === 'email' && external_approved ? { external_approved: true } : {}),
              })
              form.reset()
              choose('summary')
              repeat('monthly')
              send('in_app')
            })
          }}
        >
          <Select name="type" options={['summary', 'performance', ...types]} value={type} onChange={choose} />
          <Select name="frequency" options={['daily', 'weekly', 'monthly']} value={frequency} onChange={repeat} />
          <Field name="time" type="time" required />
          <Field name="timezone" initial={Intl.DateTimeFormat().resolvedOptions().timeZone} required />
          <Select name="channel" options={['in_app', 'email']} value={channel} onChange={send} />
          {channel === 'email' ? (
            <label>
              {t('Email addresses, comma separated')}
              <input name="recipients" required />
            </label>
          ) : (
            <label>
              {t('Recipients')}
              <select multiple required name="recipients">
                {members.filter((m) => m.finance_access === true).map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {channel === 'email' && <ExternalApproval />}
          <button>{t('Schedule report')}</button>
        </form>
      )}
      {team.notice}
      {schedules.notice}
      {schedules.record?.items.map((row) => (
        <details key={row.id}>
          <summary>
            <strong>{label(row.details.options.type)}</strong>{' '}
            <span className="fn-badge">{label(row.status)}</span>
            <small>
              {t('Recipients')}{' '}
              {row.details.options.recipients
                .map((v: string) =>
                  row.details.options.channel === 'email' ? v : members.find((m) => m.uid === v)?.name || '—'
                )
                .join(', ')}
            </small>
            {row.status === 'active' && (
              <small>
                {t('Next run')} <bdi>{nextRun(row.details.options, (row as Fields).created_at)}</bdi>
              </small>
            )}
          </summary>
          <dl>
            {['frequency', 'time', 'timezone', 'channel', 'currency'].map((key) => (
              <div key={key}>
                <dt>{label(key)}</dt>
                <dd>
                  <Cell name={key} field={row.details.options[key]} code={currency} />
                </dd>
              </div>
            ))}
          </dl>
          <button onClick={() => inspect(row.id)}>{t('Deliveries')}</button>
          {writable && row.status === 'active' && (
            <button
              onClick={() =>
                run(async () => {
                  if (
                    await confirm(
                      [
                        t('Stop future deliveries?'),
                        label(row.details.options.type),
                        label(row.details.options.frequency),
                        row.details.options.time,
                        row.details.options.currency,
                      ].join('\n')
                    )
                  )
                    await write('report-schedules/' + row.id + '/cancel')
                })
              }
            >
              {t('Cancel')}
            </button>
          )}
          {schedule === row.id &&
            (history.notice ||
              (history.record?.items.length ? (
                history.record.items.map((delivery: Fields) => (
                  <article key={delivery.id} className="fn-card">
                    <span className="fn-badge">{label(delivery.status)}</span>
                    <p>
                      {row.details.options.channel === 'email'
                        ? delivery.recipient
                        : members.find((m) => m.uid === delivery.recipient)?.name || '—'}
                    </p>
                    <time>{delivery.time}</time>
                    <p>
                      {delivery.from} — {delivery.through}
                    </p>
                  </article>
                ))
              ) : (
                <Empty />
              )))}
        </details>
      ))}
      <h3>{t('Notifications')}</h3>
      {inbox.notice}
      {inbox.record && !inbox.record.items.length && <Empty />}
      {inbox.record?.items.map((row) => (
        <details key={row.id}>
          <summary>{row.details.subject}</summary>
          <Facts record={notificationFields(JSON.parse(row.details.body))} currency={currency} />
        </details>
      ))}
    </section>
  )
}

function reportRows(type: string, report: Fields): Fields[] {
  if (type === 'alerts' || type === 'upcoming') {
    const alerts = type === 'alerts' ? report.alerts : upcomingAlerts(report)
    return alerts.map(({ id, date, kind, amount }: Fields) => ({ id, date, kind, amount }))
  }
  const rows = report.reports[type]
  if (type === 'profit_loss') return [rows]
  if (type === 'monthly_summary')
    return Object.entries<Fields>(rows).map(([month, totals]) => ({ month, ...totals }))
  return [...rows]
    .sort((a, b) => b.id - a.id)
    .map(({ details, created_at: _created, updated_at: _updated, ...row }: Fields) => ({
      ...row,
      description: description(row) || details?.name || details?.party || (details && description(details)),
      department: row.department || details?.department,
    }))
}

export function Reports({ report, search }: { report: Fields; search: string }) {
  const { currency, run, demo, open, filter } = useFinance()
  const choices = [...Object.keys(report.reports), 'alerts', 'upcoming']
  const [type, select] = useState(filter && choices.includes(filter) ? filter : 'profit_loss')
  const rows = reportRows(type, report)
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))].filter(
    (key) =>
      !['id', 'origin', 'source_id', 'uid', 'product_id'].includes(key) &&
      (!amounts.has(key) || rows.some((row) => row[key] != null && row[key] !== 0)) &&
      rows.some((row) => row[key] != null && typeof row[key] !== 'object')
  )
  const metrics = Object.entries(report.metrics).map(([key, amount]) => [
    label(key),
    amount == null ? '—' : typeof amount === 'string' ? isolate(amount + '%') : money(Number(amount), currency),
  ])
  const total = (key: string) =>
    !['alerts', 'upcoming'].includes(type) &&
    key !== 'id' &&
    rows.length &&
    rows.every((r) => typeof r[key] === 'number')
      ? money(
          rows.reduce((sum, r) => sum + r[key], 0),
          currency
        )
      : ''
  function exportPdf() {
    const tables = [{ headers: [t('Summary'), t('Amount')], rows: metrics }]
    // Keep the identifying column in each band of a wide report.
    const bands = columns.length === 1 ? 1 : Math.ceil((columns.length - 1) / 4)
    for (let band = 0; band < bands; band++) {
      const i = band * 4
      const keys = [columns[0], ...columns.slice(i + 1, i + 5)]
      const values = rows.map((row) =>
        keys.map((key) => {
          const field = row[key]
          if (field == null) return '—'
          if (typeof field === 'number' && key !== 'id') return money(field, currency)
          if (key === 'department' && String(field).toLowerCase() === 'sales') return label('sales')
          if (['source', 'status', 'category', 'kind'].includes(key)) return label(field)
          if (['date', 'month'].includes(key) || typeof field === 'number') return isolate(field)
          return String(field)
        })
      )
      if (keys.some(total))
        values.push(
          keys.map((key, index) => (index ? total(key) : [t('Total'), total(key)].filter(Boolean).join(' ')))
        )
      tables.push({ headers: keys.map(label), rows: values })
    }
    return pdf({ title: label(type), dates: [report.from, report.to, currency], tables }, type)
  }
  return (
    <>
      <div className="fn-cards">
        {metrics.map(([key, amount]) => (
          <section className="fn-card" key={key}>
            {key}
            <strong>{amount}</strong>
          </section>
        ))}
      </div>
      <div className="fn-grid">
        {choices.map((key) => (
          <button key={key} aria-pressed={type === key} onClick={() => select(key)}>
            {label(key)}
          </button>
        ))}
      </div>
      {['profit_loss', 'monthly_summary', 'cash_flow', 'subscriptions', 'income', 'expenses'].includes(type) && (
        <Chart
          wide
          title={label(type)}
          series={report.reports.monthly_summary}
          keys={
            type === 'cash_flow'
              ? ['net_cash_flow']
              : type === 'subscriptions'
                ? ['recurring_revenue', 'recurring_expenses']
                : ['revenue', 'expenses']
          }
        />
      )}
      <div className="fn-row">
        <h3>{label(type)}</h3>
        {!demo && (
          <button onClick={() => run(() => download('reports.csv' + search, 'finance.csv'))}>
            {t('All reports')} {t('CSV')}
          </button>
        )}
        <button onClick={() => run(exportPdf)}>{t('PDF')}</button>
      </div>
      {!columns.length ? (
        <Empty />
      ) : (
        <div className="fn-scroll fn-card">
          <table>
            <thead>
              <tr>
                {columns.map((key) => (
                  <th key={key}>{label(key)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i}>
                  {columns.map((key) => (
                    <td key={key}>
                      {key === (row.date ? 'date' : columns[0]) && row.id ? (
                        <button onClick={() => open(row.id)}>
                          <Cell name={key} field={row[key]} code={currency} />
                        </button>
                      ) : (
                        <Cell name={key} field={row[key]} code={currency} />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {columns.some(total) && (
              <tfoot>
                <tr>
                  {columns.map((key, i) => (
                    <th key={key}>
                      {i === 0 && <span>{t('Total')} </span>}
                      {total(key)}
                    </th>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
      <Schedules />
    </>
  )
}
