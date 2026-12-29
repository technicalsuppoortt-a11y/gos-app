import { useState } from 'react'
import { translateText as t, uiDirection } from '../../i18n/display'
import { decimal, minor, money } from './money'
import { description, download, fields, label, query, today, useFinance, type Entry, type Fields, type Page } from './api'
import { useRead, useList } from './useRead'
import { TypeIcon, Signed, Empty, Entries, Facts, Field, Select } from './shared'
import { Create } from './Create'
import { documentContent, pdf } from './pdf'
import { Preview } from './Documents'
import { range } from './series'
import { Shares } from './Team'

export function Transactions() {
  const { currency, rates, open, writable, from, to } = useFinance()
  const [creating, create] = useState(false)
  const [filters, set] = useState({
    type: '',
    sort: 'date',
    order: 'desc',
    status: '',
    page: 1,
    q: '',
    from: from || '',
    to: to || '',
  })
  const { record, notice } = useRead<Page>('transactions' + query({ ...filters, currency: rates ? undefined : currency }))
  const [period, choose] = useState(from ? 'custom' : '')
  const states: Record<string, string[]> = {
    sale: [
      'paid',
      'pending',
      'approved',
      'completed',
      'succeeded',
      'refunded',
      'partially refunded',
      'cancelled',
      'failed',
      'rejected',
    ],
    invoice: ['paid', 'unpaid', 'partial', 'overdue', 'cancelled', 'refunded', 'partially refunded'],
    schedule: ['active', 'paused', 'cancelled'],
    subscription: ['active', 'paused', 'cancelled', 'paid', 'upcoming', 'void'],
    expense: ['paid', 'void', 'upcoming', 'paused'],
    income: ['paid', 'void', 'upcoming', 'paused'],
    payment: ['paid', 'void'],
    refund: ['paid', 'void'],
    payroll: ['pending', 'paid', 'void'],
    commission: ['pending', 'approved', 'paid', 'void'],
  }
  const options = {
    type: ['', ...Object.keys(states)],
    status: ['', ...(states[filters.type] || new Set(Object.values(states).flat()))],
    sort: ['date', 'amount', 'status', 'source', 'id'],
    order: ['desc', 'asc'],
  }
  return (
    <>
      {writable &&
        (creating ? (
          <Create close={() => create(false)} />
        ) : (
          <button className="fn-primary" onClick={() => create(true)}>
            + {t('Create Transaction')}
          </button>
        ))}
      <form
        className="fn-row"
        onSubmit={(e) => {
          e.preventDefault()
          set({ ...filters, q: '', ...fields(e.currentTarget), page: 1 })
        }}
      >
        <label>
          {t('Search')}
          <input name="q" type="search" />
        </label>
        <Select
          name="type"
          options={options.type}
          value={filters.type}
          onChange={(type) => set({ ...filters, type, status: '', page: 1 })}
        />
        <Select
          name="status"
          options={options.status}
          value={filters.status}
          onChange={(status) => set({ ...filters, status, page: 1 })}
        />
        <Select
          name="period"
          options={['', 'today', 'week', 'month', 'last_month', 'year', 'custom']}
          value={period}
          onChange={(p) => {
            choose(p)
            set({ ...filters, ...(p && p !== 'custom' ? range(p, today()) : { from: '', to: '' }), page: 1 })
          }}
        />
        {period === 'custom' && (
          <>
            <Field name="from" type="date" required initial={filters.from} />
            <Field name="to" type="date" required initial={filters.to} />
          </>
        )}
        <button>{t('Search')}</button>
        <details>
          <summary>{t('More filters')}</summary>
          <div className="fn-row">
            {(['sort', 'order'] as const).map((key) => (
              <Select
                name={key}
                key={key}
                options={options[key]}
                value={filters[key]}
                onChange={(choice) => set({ ...filters, [key]: choice, page: 1 })}
              />
            ))}
          </div>
        </details>
      </form>
      {notice}
      {record &&
        (record.items.length ? (
          <div className="fn-card">
            <div className="fn-scroll">
              <table className="fn-transactions">
                <thead>
                  <tr>
                    {['date', 'type', 'description', 'party', 'status', 'amount'].map((key) => (
                      <th key={key}>{label(key)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {record.items.map((row) => (
                    <tr
                      key={row.id}
                      tabIndex={0}
                      onClick={() => open(row.id)}
                      onKeyDown={(e) => {
                        if (['Enter', ' '].includes(e.key)) {
                          e.preventDefault()
                          open(row.id)
                        }
                      }}
                    >
                      <td>{row.date}</td>
                      <td>
                        <TypeIcon source={row.source} /> {label(row.source)}
                      </td>
                      <td>
                        {description(row.details) ||
                          row.details.name ||
                          (row.source === 'invoice' ? row.source_id : '—')}
                      </td>
                      <td>{row.details.party || row.details.customer || row.details.vendor || '—'}</td>
                      <td>
                        <span className="fn-badge" data-status={row.status}>
                          {label(row.status)}
                        </span>
                      </td>
                      <td>
                        <Signed row={row} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="fn-row">
              <button disabled={filters.page === 1} onClick={() => set({ ...filters, page: filters.page - 1 })}>
                {t('Previous')}
              </button>
              {record.page} / {record.last_page}
              <button
                disabled={filters.page >= record.last_page}
                onClick={() => set({ ...filters, page: filters.page + 1 })}
              >
                {t('Next')}
              </button>
            </div>
          </div>
        ) : (
          <Empty />
        ))}
    </>
  )
}

const recording = 'This only records a payment or refund. UpKlick does not move money.'
function Actions({ row }: { row: Entry }) {
  const { run, write, confirm } = useFinance()
  const { id, source, status, details: d, currency, amount } = row
  const base = 'entries/' + id + '/'
  const summary = [label(source), d.name || d.party || description(d), money(amount, currency)]
    .filter(Boolean)
    .join('\n')
  function confirmAction(action: string, path: string, body = {}, method = 'POST') {
    run(async () => {
      if (
        await confirm(
          label(action) +
            (uiDirection() === 'rtl' ? '؟\n' : '?\n') +
            summary +
            (action === 'void_payment' ? '\n' + (body as Fields).reason + '\n' + t(recording) : '') +
            (method === 'PATCH' ? ' ' + label((body as Fields).status) : '')
        )
      )
        await write(path, body, method)
    })
  }
  const invoice = source === 'invoice'
  const payable =
    (invoice && !d.sale_id && ['partial', 'overdue', 'unpaid'].includes(status)) ||
    status === 'upcoming' ||
    (source === 'payroll' && status === 'pending') ||
    (source === 'commission' && status === 'approved' && !d.payroll_id)
  const refundable =
    (source === 'sale' && d.collected > 0) ||
    (['income', 'payment'].includes(source) &&
      status === 'paid' &&
      d.direction !== 'expense' &&
      amount > (d.refunded || 0))
  const reversible =
    ['payment', 'payroll', 'commission'].includes(source) && status === 'paid' && !d.payroll_id && !d.refunded
  const voidable =
    ['invoice', 'income', 'expense', 'payroll'].includes(source) &&
    !d.origin &&
    !d.refunded &&
    !d.paid &&
    !(source === 'payroll' && status === 'paid')
  if (['void', 'cancelled'].includes(status)) return null
  const remaining = source === 'sale' ? d.collected : amount - (invoice ? d.paid || 0 : d.refunded || 0)
  return (
    <>
      {source === 'commission' && status === 'pending' && amount > 0 && (
        <button onClick={() => confirmAction('approve_commission', 'commissions/' + id + '/approve')}>
          {t('Approve commission')}
        </button>
      )}
      {source === 'schedule' &&
        ['active', 'paused', 'cancelled']
          .filter((choice) => choice !== status)
          .map((choice) => (
            <button
              key={choice}
              onClick={() => confirmAction('schedule', 'schedules/' + id, { status: choice }, 'PATCH')}
            >
              {label(choice)}
            </button>
          ))}
      {voidable && (
        <button onClick={() => confirmAction(invoice ? 'cancel_invoice' : 'void_entry', base + 'void')}>
          {invoice ? t('Cancel invoice') : t('Void entry')}
        </button>
      )}
      {reversible && (
        <form
          className="fn-row"
          onSubmit={(e) => {
            e.preventDefault()
            confirmAction('void_payment', base + 'void-payment', fields(e.currentTarget))
          }}
        >
          <Field name="reason" required />
          <button>{t('Void payment')}</button>
        </form>
      )}
      {(payable || refundable) && (
        <form
          className="fn-card"
          onSubmit={(e) => {
            e.preventDefault()
            const { amount: input, ...body } = fields(e.currentTarget)
            run(async () => {
              const amount = input ? minor(input, currency) : undefined
              if (
                await confirm(
                  (payable ? t('Record payment') : t('Record refund')) +
                    (uiDirection() === 'rtl' ? '؟\n' : '?\n') +
                    summary +
                    '\n' +
                    money(amount ?? remaining, currency) +
                    ' ' +
                    body.date +
                    ' ' +
                    body.method +
                    '\n' +
                    t(recording)
                )
              )
                await write(base + (payable ? 'payments' : 'refunds'), { ...body, amount })
            })
          }}
        >
          <p>{t(recording)}</p>
          <div className="fn-row">
            {(invoice || refundable) && <Field name="amount" initial={decimal(remaining, currency)} required />}
            <Field name="date" type="date" initial={today()} required />
            <Field name="method" required />
            <button>{payable ? t('Record payment') : t('Record refund')}</button>
          </div>
        </form>
      )}
      {invoice && d.direction === 'income' && (
        <form
          className="fn-row"
          onSubmit={(e) => {
            e.preventDefault()
            const body = fields(e.currentTarget)
            run(async () => {
              const preview = await write('invoices/' + id + '/preview', body)
              const { to, subject, body: text } = preview.details
              if (await confirm([t('Send invoice'), to, subject, text].join('\n')))
                await write('invoice-emails/' + preview.id + '/send', { approve: true })
            })
          }}
        >
          <Field name="to" type="email" required />
          <button>{t('Preview email')}</button>
        </form>
      )}
      {source === 'sale' && <Shares row={row} />}
    </>
  )
}

function NextBilling({ row }: { row: Entry }) {
  const { record, notice } = useList(
    'transactions' + query({ currency: row.currency, status: 'upcoming', sort: 'date', order: 'asc' })
  )
  const next = record?.items.find((entry) => entry.details.schedule_id === row.id)
  return (
    <>
      {notice}
      {record && (
        <p>
          {t('Next billing date')} {next?.date || row.details.next || '—'}
        </p>
      )}
    </>
  )
}

export function Detail({ id }: { id: number }) {
  const { settings, writable, run, write, open } = useFinance()
  const { record: row, notice } = useRead<Entry & Fields>('entries/' + id)
  const [logo, upload] = useState<File>()
  const [letterhead, design] = useState<File>()
  const content = row && ['invoice', 'payroll'].includes(row.source) && documentContent(row, settings)
  return (
    <section className="fn-detail">
      <button autoFocus onClick={() => open(0)}>
        {t('Back')}
      </button>
      {notice}
      {row && (
        <>
          <h2>
            <TypeIcon source={row.source} />
            {label(row.source)}{' '}
            <span className="fn-badge" data-status={row.status}>
              {label(row.status)}
            </span>{' '}
            <bdi>
              {row.source === 'product' ? decimal(row.details.bps, 'USD') + '%' : money(row.amount, row.currency)}
            </bdi>
          </h2>
          <section className="fn-card fn-summary">
            {' '}
            <h3>{t('Details')}</h3>
            <Facts
              record={{
                date: row.date,
                ...Object.fromEntries(
                  Object.entries({ ...row.details, description: description(row.details) }).filter(([key]) =>
                    'party customer vendor description name position department category scope method paid_by paid collected refunded remaining bonus salary gross deductions advances month cycle next due notes direction frequency auto_renew bps'
                      .split(' ')
                      .includes(key)
                  )
                ),
              }}
              currency={row.currency}
            />
            {row.source === 'schedule' && row.status === 'active' && <NextBilling row={row} />}
          </section>
          {content && (
            <section className="fn-card">
              <h3>{row.source === 'invoice' ? t('Items') : t('Payslip')}</h3>
              <Preview content={content} />
              <div className="fn-row">
                <label>
                  {t('PDF logo')}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => upload(e.target.files?.[0])}
                  />
                </label>
                <label>
                  {t('A4 letterhead image')}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => design(e.target.files?.[0])}
                  />
                </label>
                <button onClick={() => run(() => pdf(content, row.source + '-' + id, logo, letterhead))}>
                  {t('PDF')}
                </button>
              </div>
            </section>
          )}{' '}
          {writable && <Actions row={row} />}
          <div className="fn-pair">
            <section className="fn-card">
              <h3>{t('Payments')}</h3>
              <Entries rows={row.payments || []} />
            </section>
            <section className="fn-card">
              <h3>{t('Attachments')}</h3>
              {!row.attachments?.length && <Empty />}
              {row.attachments?.map((file: Entry) => (
                <button
                  key={file.id}
                  onClick={() => run(() => download('attachments/' + file.id, file.details.name))}
                >
                  {file.details.name}
                </button>
              ))}
              {writable && (
                <form
                  className="fn-row"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const body = new FormData(e.currentTarget)
                    run(() => write('entries/' + id + '/attachments', body))
                  }}
                >
                  <input
                    aria-label={t('Attachments')}
                    type="file"
                    name="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    required
                  />
                  <button>{t('Upload')}</button>
                </form>
              )}
            </section>
          </div>
          <details className="fn-card" open>
            <summary>{t('History')}</summary>
            {!row.history?.length && !row.emails?.length && <Empty />}
            {[...(row.history || []), ...(row.emails || [])].map((event, i) => (
              <div className="fn-line" key={i}>
                <time>{event.created_at || event.date}</time> <span>{event.details?.to}</span>{' '}
                <strong>{label(event.after?.status || event.status || '')}</strong>
              </div>
            ))}
          </details>
        </>
      )}
    </section>
  )
}
