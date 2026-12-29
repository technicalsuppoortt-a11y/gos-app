import { Product } from './Pickers'
import { useState } from 'react'
import { translateText as t, uiDirection } from '../../i18n/display'
import { decimal, minor, money } from './money'
import { useRead, useList } from './useRead'
import { Empty, Entries, Field, Select } from './shared'
import { fields, label, query, today, useFinance, type Entry, type Member } from './api'

function Rate({ bps = 0 }: { bps?: number }) {
  return (
    <label>
      {t('Commission')} %<input name="rate" required defaultValue={decimal(bps, 'USD')} />
    </label>
  )
}

export function Shares({ row }: { row: Entry }) {
  const { run, write, confirm } = useFinance()
  const { record, notice } = useRead<{ members: Member[] }>('team')
  const [split, set] = useState<{ uid: string; bps: number }[]>(row.details.shares || [])
  return (
    <details>
      <summary>{t('Split commission')}</summary>
      {notice}
      {record && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            run(async () => {
              const shares = form
                .getAll('uid')
                .map((uid, i) => ({ uid, bps: minor(String(form.getAll('rate')[i]), 'USD') }))
              if (
                await confirm(
                  t('Replace commission rules for this sale?') +
                    ' #' +
                    row.id +
                    '\n' +
                    shares
                      .map(
                        (s) =>
                          record.members.find((m) => m.uid === s.uid)?.name + ' ' + decimal(s.bps, 'USD') + '%'
                      )
                      .join('\n')
                )
              )
                await write('sales/' + row.id + '/shares', { shares }, 'PUT')
            })
          }}
        >
          {split.map((share, i) => (
            <div key={i} className="fn-row">
              <label>
                {t('Employee')}
                <select name="uid" defaultValue={share.uid} required>
                  <option value="">—</option>
                  {record.members.map((member) => (
                    <option key={member.uid} value={member.uid}>
                      {member.name}
                    </option>
                  ))}
                </select>
              </label>
              <Rate bps={share.bps} />
            </div>
          ))}
          <div className="fn-row">
            <button type="button" onClick={() => set([...split, { uid: '', bps: 0 }])}>
              {t('Add employee')}
            </button>
            <button type="button" disabled={!split.length} onClick={() => set(split.slice(0, -1))}>
              {t('Remove')}
            </button>
            <button>{t('Save')}</button>
          </div>
        </form>
      )}
    </details>
  )
}

function History({ type, uid }: { type: string; uid?: string }) {
  const { currency, rates, approx } = useFinance()
  const [page, go] = useState(1)
  const { record, notice } = useList(
    'transactions' + query({ currency: type === 'product' || rates ? undefined : currency, type, uid })
  )
  const rows =
    record?.items.filter((row) => !['void', 'cancelled'].includes(row.status) && !row.details.payroll_id) || []
  const total = (rows: Entry[]) => {
    const converted = rows.some((row) => row.currency !== currency)
    const value = (row: Entry) => (row.currency === currency ? row.amount : (approx?.(row.amount, row.currency) ?? 0))
    return (converted ? '≈ ' : '') + money(rows.reduce((sum, row) => sum + value(row), 0), currency)
  }
  const sum = (pending: boolean) => total(rows.filter((row) => (row.status !== 'paid') === pending))
  return (
    <div className="fn-card">
      <h3>{label(type)}</h3>
      {notice}
      {record && (
        <>
          {uid && (
            <p>
              {t('Total earnings')}{' '}
              {total(rows)}{' '}
              {t('Paid')} {sum(false)} {t('Outstanding')} {sum(true)}
            </p>
          )}
          <Entries rows={record.items.slice((page - 1) * 25, page * 25)} />
          {record.items.length > 25 && (
            <>
              <button disabled={page === 1} onClick={() => go(page - 1)}>
                {t('Previous')}
              </button>
              <button disabled={page * 25 >= record.items.length} onClick={() => go(page + 1)}>
                {t('Next')}
              </button>
            </>
          )}
        </>
      )}
    </div>
  )
}

function Profile({ member }: { member: Member }) {
  const { currency, writable, run, write } = useFinance()
  const { uid, profile } = member
  const code = profile?.currency || currency
  const [frequency, choose] = useState(profile?.details.frequency || 'monthly')
  return (
    <div className="fn-card">
      <h2>{member.name}</h2>
      <p>
        {member.position} {member.department?.toLowerCase() === 'sales' ? label('sales') : member.department}{' '}
        <bdi>{code}</bdi>
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const { salary, method, rate } = fields(e.currentTarget)
          run(() =>
            write(
              'profiles',
              { uid, currency: code, amount: minor(salary, code), method, frequency, bps: minor(rate, 'USD') },
              'PUT'
            )
          )
        }}
      >
        <fieldset disabled={!writable} className="fn-grid">
          <Field name="salary" initial={profile && decimal(profile.amount, code)} required />
          <Field name="method" initial={profile?.details.method} required />
          <Select
            name="frequency"
            options={['weekly', 'biweekly', 'monthly', 'quarterly', 'yearly']}
            value={frequency}
            onChange={choose}
          />
          <Rate bps={profile?.details.bps} />
          {writable && <button>{t('Save')}</button>}
        </fieldset>
      </form>
      <p>
        {t('History')} {currency}
      </p>
      <History type="payroll" uid={uid} />
      <History type="commission" uid={uid} />
    </div>
  )
}

function Payroll({ members, close }: { members: Member[]; close: () => void }) {
  const { currency, write, run, confirm } = useFinance()
  const [selected, set] = useState<string[]>([])
  const { record, notice } = useList('transactions' + query({ type: 'commission', status: 'approved', currency }))
  const [step, next] = useState(1)
  const [formData, capture] = useState(new FormData())
  const eligible = members.filter((m) => m.profile?.currency === currency)
  const available = record?.items.filter((c) => !c.details.payroll_id) || []
  function calculate(form: FormData) {
    return eligible
      .filter((m) => selected.includes(m.uid))
      .map(({ uid, name, profile }) => {
        const readAmount = (key: string) => minor(String(form.get(uid + ':' + key) || '0'), currency)
        const bonus = readAmount('bonus'),
          deductions = readAmount('deductions'),
          advances = readAmount('advances')
        const included = available.filter(
          (c) => c.details.uid === uid && form.getAll(uid + ':commission').includes(String(c.id))
        )
        const gross = included.reduce((sum, c) => sum + c.amount, profile!.amount + bonus)
        const net = gross - deductions - advances
        if (Math.min(bonus, deductions, advances) < 0 || !Number.isSafeInteger(gross))
          throw Error('Invalid amount')
        if (net < 0) throw Error('Net salary cannot be negative')
        return {
          name,
          gross,
          net,
          employee: { uid, bonus, deductions, advances, commissions: included.map((c) => c.id) },
        }
      })
  }
  function preview() {
    try {
      return { value: calculate(formData) }
    } catch (error) {
      if (error instanceof Error && ['Invalid amount', 'Net salary cannot be negative'].includes(error.message)) {
        return { value: null, problem: error.message }
      }
      throw error
    }
  }
  const { value: rows, problem = 'Invalid amount' } = preview()
  const total = (key: 'gross' | 'net') => rows?.reduce((sum, r) => sum + r[key], 0) || 0
  return (
    <form
      className="fn-card"
      onChange={(e) => capture(new FormData(e.currentTarget))}
      onSubmit={(e) => {
        e.preventDefault()
        if (step < 3) {
          next(step + 1)
          return
        }
        const form = new FormData(e.currentTarget)
        const month = form.get('month')
        run(async () => {
          const employees = calculate(form).map((r) => r.employee)
          if (await confirm([t('Create pending payroll?'), month, money(total('net'), currency)].join('\n'))) {
            await write('payroll', { month, employees })
            close()
          }
        })
      }}
    >
      <h3>
        {step} / 3 {step === 1 ? t('Employees') : step === 2 ? t('Deductions') : t('Review')}
      </h3>
      <div hidden={step !== 1}>
        <Field name="month" type="month" initial={today().slice(0, 7)} required />
      </div>
      {notice}
      {!eligible.length && <p>{t('Set a salary in this currency first.')}</p>}
      {eligible.map(({ uid, name, profile }) => (
        <fieldset key={uid} hidden={step === 3 || (step === 2 && !selected.includes(uid))}>
          <label>
            <input
              type="checkbox"
              disabled={step !== 1}
              checked={selected.includes(uid)}
              onChange={(e) => set(e.target.checked ? [...selected, uid] : selected.filter((key) => key !== uid))}
            />
            {name} {money(profile!.amount, currency)}
          </label>
          {selected.includes(uid) && (
            <div hidden={step === 1} className="fn-grid">
              {['bonus', 'deductions', 'advances'].map((key) => (
                <label key={key}>
                  {label(key)}
                  <input name={uid + ':' + key} defaultValue="0" required />
                </label>
              ))}
              {available
                .filter((c) => c.details.uid === uid)
                .map((c) => (
                  <label key={c.id}>
                    <input type="checkbox" name={uid + ':commission'} value={c.id} />
                    {t('Commission')} <time>{c.date}</time> {money(c.amount, currency)}
                  </label>
                ))}
            </div>
          )}
        </fieldset>
      ))}
      {rows ? (
        <>
          <div className="fn-grid">
            {rows.map((r) => (
              <section className="fn-card" key={r.employee.uid}>
                <h3>{r.name}</h3>
                <p>
                  {t('Gross')} <bdi>{money(r.gross, currency)}</bdi>
                </p>
                <p>
                  {t('Deductions')} <bdi>{money(r.gross - r.net, currency)}</bdi>
                </p>
                <strong>
                  {t('Net salary')} <bdi>{money(r.net, currency)}</bdi>
                </strong>
              </section>
            ))}
          </div>
          <div className="fn-row">
            <strong>{t('Total')}</strong>
            {t('Gross')} <bdi>{money(total('gross'), currency)}</bdi>
            {t('Deductions')} <bdi>{money(total('gross') - total('net'), currency)}</bdi>
            {t('Net salary')} <bdi>{money(total('net'), currency)}</bdi>
          </div>
        </>
      ) : (
        <p role="alert">{t(problem)}</p>
      )}
      <div className="fn-row">
        {step > 1 && (
          <button type="button" onClick={() => next(step - 1)}>
            {t('Back')}
          </button>
        )}
        <button className="fn-primary" disabled={!rows?.length || !record}>
          {step === 3 ? t('Create payroll') : t('Next')}
        </button>
      </div>
    </form>
  )
}

export function Team({ uid, select }: { uid: string; select: (uid: string) => void }) {
  const { run, write, writable, currency, rates, demo } = useFinance()
  const { record, notice } = useRead<{ members: Member[] }>(demo ? 'team' + query({ currency }) : 'team')
  const slips = useList('transactions' + query({ type: 'payroll', currency: rates ? undefined : currency }))
  const [creating, create] = useState(false)
  const members = record?.members || []
  const member = members.find((m) => m.uid === uid)
  if (member)
    return (
      <>
        <button onClick={() => select('')}>{uiDirection() === 'rtl' ? '→' : '←'} {t('Back')}</button>
        <Profile member={member} />
      </>
    )
  const departments = [...new Set(members.map((m) => m.department || t('Other')))]
  return (
    <>
      {notice}
      {writable && (
        <div className="fn-row">
          <button className="fn-primary" onClick={() => create(!creating)}>
            {creating ? t('Cancel') : t('Create payroll')}
          </button>
          <details>
            <summary>{t('Product commission')}</summary>
            <form
              className="fn-row"
              onSubmit={(e) => {
                e.preventDefault()
                const { product_id, rate } = fields(e.currentTarget)
                run(() => write('products', { product_id, bps: minor(rate, 'USD') }, 'PUT'))
              }}
            >
              <Product required />
              <Rate />
              <button>{t('Save')}</button>
            </form>
            <History type="product" />
          </details>
        </div>
      )}
      {creating && record && <Payroll members={members} close={() => create(false)} />}
      {record && !members.length && <Empty />}
      {slips.notice}
      {members.length > 0 && (
        <div className="fn-card fn-scroll">
          <table className="fn-transactions fn-team">
            <thead>
              <tr>
                {['name', 'position', 'department', 'salary', 'commission', 'payslip'].map((key) => (
                  <th key={key}>{label(key)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {departments.flatMap((dept) =>
                members
                  .filter((m) => (m.department || t('Other')) === dept)
                  .map((m) => {
                    const status = slips.record?.items.find((r) => r.details.uid === m.uid)?.status
                    return (
                      <tr key={m.uid} onClick={() => select(m.uid)}>
                        <td>
                          <button className="fn-link">{m.name}</button>
                        </td>
                        <td>{m.position || '—'}</td>
                        <td>{dept.toLowerCase() === 'sales' ? label('sales') : dept}</td>
                        <td>
                          <bdi>{m.profile ? money(m.profile.amount, m.profile.currency) : '—'}</bdi>
                        </td>
                        <td>
                          <span className="fn-mobile-label">{t('Commission')} </span>
                          <bdi>{m.profile ? decimal(m.profile.details.bps || 0, 'USD') + '%' : '—'}</bdi>
                        </td>
                        <td>
                          <span className="fn-mobile-label">{t('Payslip')} </span>
                          <span className="fn-badge" data-status={status}>
                            {status ? label(status) : '—'}
                          </span>
                        </td>
                      </tr>
                    )
                  })
              )}
            </tbody>
          </table>
        </div>
      )}
      {
        <div className="fn-pair">
          <History type="payroll" />
          <History type="commission" />
        </div>
      }
    </>
  )
}
