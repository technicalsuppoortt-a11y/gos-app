import { useProducts } from '../commerce/repository'
import { translateText as t } from '../../i18n/display'
import { useRead, useList } from './useRead'
import { label, query, useFinance, type Member } from './api'
import { money } from './money'

function Products({ required }: { required: boolean }) {
  const products = useProducts()
  return (
    <select name="product_id" required={required}>
      <option value="">—</option>
      {products.map((p) => (
        <option value={p.id} key={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  )
}
export function Product({ required = false }) {
  const { demo } = useFinance()
  return (
    <label>
      {t('Product')}
      {demo ? (
        <select name="product_id">
          <option value="">—</option>
          <option value="course">{t('Course')}</option>
        </select>
      ) : (
        <Products required={required} />
      )}
    </label>
  )
}
export function People({ employee = false }: { employee?: boolean }) {
  const { record, notice } = useRead<{ members: Member[] }>('team')
  const members = record?.members || []
  return (
    <>
      {notice}
      <label>
        {label('department')}
        <select name="department">
          <option value="">—</option>
          {[...new Set(members.map((m) => m.department).filter(Boolean))].map((d) => (
            <option value={d} key={d}>
              {d?.toLowerCase() === 'sales' ? label('sales') : d}
            </option>
          ))}
        </select>
      </label>
      {employee && (
        <label>
          {t('Employee')}
          <select name="uid">
            <option value="">—</option>
            {members.map((m) => (
              <option key={m.uid} value={m.uid}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  )
}
export function Sale() {
  const { currency } = useFinance()
  const { record, notice } = useList('transactions' + query({ type: 'sale', currency }))
  return (
    <>
      {notice}
      <label>
        {t('Sale')}
        <select name="sale_id">
          <option value="">—</option>
          {record?.items.map((r) => (
            <option key={r.id} value={r.id}>
              {r.details.party || r.details.customer || r.details.description || t('Sale')} {r.date}{' '}
              {money(r.amount, currency)} {r.source_id}
            </option>
          ))}
        </select>
      </label>
    </>
  )
}
