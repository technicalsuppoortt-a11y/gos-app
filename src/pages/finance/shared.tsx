import { ShoppingCart, FileText, Wallet, Users, Percent, Repeat, Undo2, Layers } from 'lucide-react'
import { type ReactNode } from 'react'
import { translateText as t } from '../../i18n/display'
import { money, decimal } from './money'
import { amounts, description, useFinance, label, type Entry, type Fields } from './api'
export function Select({
  name,
  options,
  value,
  onChange,
}: {
  name: string
  options: string[]
  value: string
  onChange: (choice: string) => void
}) {
  return (
    <label>
      {label(name)}
      <select name={name} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((option) => (
          <option key={option} value={option}>
            {option
              ? name === 'currency'
                ? option
                : name === 'period' && ['week', 'month', 'year'].includes(option)
                  ? t('This ' + option)
                  : label(option)
              : t('All')}
          </option>
        ))}
      </select>
    </label>
  )
}

export function Field({
  name,
  type = 'text',
  initial,
  required = false,
}: {
  name: string
  type?: string
  initial?: string | number
  required?: boolean
}) {
  return (
    <label>
      {label(name)}
      <input name={name} type={type} required={required} defaultValue={initial} />
    </label>
  )
}

export function Empty() {
  return <p className="fn-muted">{t('No records found')}</p>
}

function display(key: string, field: unknown, code: string): ReactNode {
  if (field == null) return '—'
  if (key === 'department' && String(field).toLowerCase() === 'sales') return label('sales')
  if (typeof field === 'object') return <Facts record={field} currency={code} />
  if (typeof field === 'number' && amounts.has(key)) return <bdi>{money(field, code)}</bdi>
  if (typeof field === 'number' && key.endsWith('bps')) return decimal(field, 'USD') + '%'
  if (typeof field === 'boolean') return field ? t('Yes') : t('No')
  if (
    [
      'source',
      'status',
      'scope',
      'category',
      'kind',
      'frequency',
      'cycle',
      'direction',
      'channel',
      'type',
    ].includes(key)
  )
    return label(String(field))
  return String(field)
}

export function Cell({ name, field, code }: { name: string; field: unknown; code: string }) {
  return <>{display(name, field, code)}</>
}

export function Facts({ record, currency }: { record: Fields; currency: string }) {
  if (Array.isArray(record))
    return (
      <>
        {record.map((value, i) => (
          <div key={i}>{display('', value, currency)}</div>
        ))}
      </>
    )
  return (
    <dl>
      {Object.entries(record)
        .filter(([, field]) => field != null)
        .map(([key, field]) => (
          <div key={key}>
            <dt>{label(key)}</dt>
            <dd>{display(key, key === 'description' ? description(record) : field, record.currency || currency)}</dd>
          </div>
        ))}
    </dl>
  )
}

export function TypeIcon({ source }: { source: string }) {
  const icons: Record<string, typeof Wallet> = {
    sale: ShoppingCart,
    invoice: FileText,
    payroll: Users,
    commission: Percent,
    schedule: Repeat,
    refund: Undo2,
    expense: Layers,
  }
  const Icon = icons[source] || Wallet
  return <Icon size={19} />
}

export function direction(row: Entry) {
  if (['refunded', 'pending', 'cancelled', 'void', 'failed', 'rejected'].includes(row.status))
    return { tone: '', sign: '' }
  const out =
    ['expense', 'refund', 'payroll', 'commission'].includes(row.source) || row.details.direction === 'expense'
  return out ? { tone: 'fn-out', sign: '−' } : { tone: 'fn-in', sign: '+' }
}

export function Signed({ row }: { row: Entry }) {
  const { currency, approx } = useFinance()
  const { tone, sign } = direction(row)
  const value = approx?.(row.amount, row.currency) ?? null
  return (
    <bdi dir="ltr" className={tone}>
      {sign}
      {money(row.amount, row.currency)}
      {value !== null && <small className="fn-near">≈ {money(value, currency)}</small>}
    </bdi>
  )
}
export function Entries({ rows }: { rows: Entry[] }) {
  const { open } = useFinance()
  return rows.length ? (
    <>
      {rows.map((row) => (
        <button className="fn-line" key={row.id} onClick={() => open(row.id)}>
          <TypeIcon source={row.source} />
          <span>
            {description(row.details) || row.details.name || row.details.party || label(row.source)}
            <small>
              <time>{row.date}</time> {label(row.status)}
            </small>
          </span>
          {row.source === 'product' ? decimal(row.details.bps, 'USD') + '%' : <Signed row={row} />}
        </button>
      ))}
    </>
  ) : (
    <Empty />
  )
}
