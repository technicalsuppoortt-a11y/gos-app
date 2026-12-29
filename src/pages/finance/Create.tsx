import { Product, People, Sale } from './Pickers'
import { useState } from 'react'
import { translateText as t } from '../../i18n/display'
import { minor, totals } from './money'
import { documentContent } from './pdf'
import { Preview } from './Documents'
import { Field, Select } from './shared'
import { fields, today, useFinance } from './api'

const categories = [
  'marketing',
  'software',
  'salaries',
  'contractors',
  'rent',
  'operations',
  'equipment',
  'travel',
  'other',
]
const blank = { description: '', quantity: '1', price: '' }
export function Create({ close }: { close: () => void }) {
  const { currency, settings, write, run, open } = useFinance()
  const [type, choose] = useState('')
  const [direction, setDirection] = useState('expense')
  const [scope, setScope] = useState('company')
  const [category, setCategory] = useState('other')
  const [cycle, setCycle] = useState('monthly')
  const [kind, setKind] = useState('customer')
  const [lines, update] = useState([blank])
  const [draft, set] = useState<Record<string, string>>({ date: today() })
  const invoice = type === 'invoice'
  const schedule = ['subscription', 'recurring_expense'].includes(type)
  const expense =
    type === 'expense' || type === 'recurring_expense' || (type === 'subscription' && direction === 'expense')
  function calculate() {
    const items = lines.map((line) => ({
      ...line,
      quantity: Number(line.quantity),
      price: minor(line.price || '0', currency),
    }))
    const discount = minor(draft.discount || '0', currency)
    const tax_bps = minor(draft.tax || '0', 'USD')
    if (
      tax_bps < 0 ||
      tax_bps > 10000 ||
      discount < 0 ||
      items.some((line) => line.price < 0 || !Number.isSafeInteger(line.quantity) || line.quantity < 1)
    )
      return null
    return { items, discount, tax_bps, ...totals(items, discount, tax_bps) }
  }
  function preview() {
    try {
      return { value: calculate() }
    } catch (error) {
      if (error instanceof Error && ['Invalid amount', 'Discount must be less than the subtotal'].includes(error.message)) {
        return { value: null, problem: error.message }
      }
      throw error
    }
  }
  const { value: bill, problem = 'Invalid amount' } = invoice ? preview() : { value: null }
  if (!type)
    return (
      <section className="fn-card">
        <h2>{t('Create Transaction')}</h2>
        <div className="fn-grid">
          {['Invoice', 'Company expense', 'Personal expense', 'Subscription', 'Other income'].map((name, i) => (
            <button
              key={name}
              onClick={() => {
                choose(['invoice', 'expense', 'expense', 'subscription', 'income'][i])
                setScope(i === 2 ? 'personal' : 'company')
              }}
            >
              {t(name)}
            </button>
          ))}
          <button onClick={close}>{t('Cancel')}</button>
        </div>
      </section>
    )
  return (
    <form
      className="fn-card"
      onChange={(e) => set(fields(e.currentTarget))}
      onSubmit={(e) => {
        e.preventDefault()
        const { tax: _tax, discount: _discount, sale_id, amount, auto_renew, ...body } = fields(e.currentTarget)
        run(async () => {
          if (invoice) {
            if (!bill || !bill.amount) throw Error(problem)
            const created = await write('invoices', {
              ...body,
              currency,
              kind,
              sale_id: sale_id ? Number(sale_id) : undefined,
              items: bill.items,
              discount: bill.discount,
              tax_bps: bill.tax_bps,
            })
            open(created.id)
          } else {
            const transaction = {
              ...body,
              currency,
              amount: minor(amount, currency),
              ...(expense ? { scope, category } : {}),
            }
            const created = await (schedule
              ? write('schedules', {
                  ...transaction,
                  direction: type === 'subscription' ? direction : 'expense',
                  cycle,
                  subscription: type === 'subscription',
                  auto_renew: !!auto_renew,
                })
              : write('transactions', { ...transaction, type }))
            if (created.id) open(created.id)
          }
          close()
        })
      }}
    >
      <h2>
        {t('Create Transaction')} {currency}
      </h2>
      <div className="fn-grid">
        {['expense', 'recurring_expense'].includes(type) && (
          <>
            <strong>{scope === 'company' ? t('Company expense') : t('Personal expense')}</strong>
            <Select name="type" value={type} options={['expense', 'recurring_expense']} onChange={choose} />
          </>
        )}
        {invoice && (
          <Select
            name="kind"
            value={kind}
            options={['customer', 'product', 'service', 'supplier', 'reimbursement', 'custom']}
            onChange={setKind}
          />
        )}
        {type === 'subscription' && (
          <Select name="direction" options={['income', 'expense']} value={direction} onChange={setDirection} />
        )}
        <Field name="party" required={invoice || type === 'subscription'} />
        <Field name="date" type="date" initial={today()} required />
        {invoice ? (
          <>
            <Field name="due" type="date" required />
            {!['supplier', 'reimbursement'].includes(kind) && <Sale />}
            <Field name="discount" />
            <label>
              {t('Tax')} %<input name="tax" />
            </label>
          </>
        ) : (
          <>
            <Field name="description" required />
            <Field name="amount" required />
            <Field name="method" />
            <Field name="paid_by" />
          </>
        )}
        {expense && (
          <>
            {type === 'subscription' && (
              <Select
                name="scope"
                options={['company', 'personal']}
                value={scope}
                onChange={(choice) => {
                  setScope(choice)
                  setCategory('other')
                }}
              />
            )}
            <Select
              name="category"
              options={scope === 'company' ? categories : ['purchases', 'bills', 'other']}
              value={category}
              onChange={setCategory}
            />
          </>
        )}
        {schedule && (
          <>
            <Select
              name="cycle"
              options={['weekly', 'monthly', 'quarterly', 'yearly']}
              value={cycle}
              onChange={setCycle}
            />
            <Field name="end" type="date" />
            <label>
              <input type="checkbox" name="auto_renew" defaultChecked />
              {t('Auto renewal')}
            </label>
          </>
        )}
        <People />
        <Product />
        <Field name="notes" />
      </div>
      {invoice && (
        <>
          {lines.map((line, i) => (
            <div className="fn-grid" key={i}>
              {(['description', 'quantity', 'price'] as const).map((key) => (
                <label key={key}>
                  {t(key === 'description' ? 'Description' : key === 'quantity' ? 'Quantity' : 'Price')}
                  <input
                    required
                    type={key === 'quantity' ? 'number' : 'text'}
                    min="1"
                    max="10000"
                    value={line[key]}
                    onChange={(e) =>
                      update(lines.map((row, j) => (i === j ? { ...row, [key]: e.target.value } : row)))
                    }
                  />
                </label>
              ))}
              <button
                type="button"
                disabled={lines.length === 1}
                onClick={() => update(lines.filter((_, j) => i !== j))}
              >
                {t('Remove')}
              </button>
            </div>
          ))}
          <button type="button" disabled={lines.length >= 100} onClick={() => update([...lines, blank])}>
            {t('Add item')}
          </button>
          {bill ? (
            <Preview
              content={documentContent(
                {
                  id: 0,
                  source_id: settings.prefix + String(settings.sequence).padStart(6, '0'),
                  source: 'invoice',
                  currency,
                  date: draft.date,
                  status: 'unpaid',
                  amount: bill.amount,
                  details: { ...draft, ...bill },
                },
                settings
              )}
            />
          ) : (
            <p role="alert">{t(problem)}</p>
          )}
        </>
      )}
      <div className="fn-row">
        <button className="fn-primary" disabled={invoice && !bill}>
          {t('Save')}
        </button>
        <button type="button" onClick={close}>
          {t('Cancel')}
        </button>
      </div>
    </form>
  )
}
