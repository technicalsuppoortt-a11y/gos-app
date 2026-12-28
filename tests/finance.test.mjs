import test from 'node:test'
import assert from 'node:assert/strict'
import { minor, decimal, money, scale, totals, currencies } from '../src/pages/finance/money.ts'
import { createGosTransport, GosApiError } from '../src/backend/gosTransport.ts'

test('minor units survive round trips for every Finance currency', () => {
  assert.equal(scale('JPY'), 0)
  assert.equal(scale('EGP'), 2)
  assert.equal(scale('KWD'), 3)
  for (const code of currencies) {
    for (const amount of [0, 1, -1, 100, -25000, 9999999999999]) {
      assert.equal(minor(decimal(amount, code), code), amount)
    }
  }
  assert.equal(money(null, 'USD'), '—')
  assert.equal(money(-1200012, 'KWD'), '\u2066-1,200.012 KWD\u2069')
})

test('invalid or imprecise financial input cannot silently round', () => {
  for (const amount of ['1.234', '1e3', '1.2.3', 'Infinity', '', ' ', '9007199254740993']) {
    assert.throws(() => minor(amount, 'EGP'))
  }
  assert.throws(() => minor('1.0', 'JPY'))
})

test('invoice discount precedes tax and half units round up exactly', () => {
  assert.deepEqual(totals([{ quantity: 2, price: 2500 }], 500, 1400), { subtotal: 5000, tax: 630, amount: 5130 })
  assert.equal(totals([{ quantity: 1, price: 5 }], 0, 1000).tax, 1)
  assert.equal(totals([{ quantity: 10000, price: 999999999 }], 0, 10000).amount, 19999999980000)
  assert.throws(() => totals([{ quantity: 1, price: 1 }], 2, 0))
})

test('Finance accepts direct responses and protected binary downloads while default calls still require an envelope', async () => {
  const request = createGosTransport(
    'https://example.invalid',
    async () => 'fixture',
    async (url, options) => {
      assert.equal(options.headers.get('Authorization'), 'Bearer fixture')
      assert.match(url, /\/api\/v1\/finance\//)
      if (url.endsWith('/attachments/1')) return new Response(new Uint8Array([255, 0, 128]))
      return Response.json({ currency: 'KWD' })
    }
  )
  assert.deepEqual(await request('/finance/settings', { responseType: 'direct' }), { currency: 'KWD' })
  await assert.rejects(request('/finance/settings'), /unexpected response/)
  const blob = await request('/finance/attachments/1', { responseType: 'blob' })
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], [255, 0, 128])
})

test('forbidden writes propagate and are never retried as successful data', async () => {
  let count = 0
  const request = createGosTransport(
    'https://example.invalid',
    async () => 'fixture',
    async () => {
      count++
      return Response.json({ error: { code: 'finance_forbidden', message: 'Denied' } }, { status: 403 })
    }
  )
  await assert.rejects(
    request('/finance/entries/1/payments', { method: 'POST', responseType: 'direct', body: {} }),
    (error) => error instanceof GosApiError && error.status === 403 && error.code === 'finance_forbidden'
  )
  assert.equal(count, 1)
})

import { dailySeries } from '../src/pages/finance/series.ts'

test('daily series keeps cash distinct from revenue and reflects refunds once', () => {
  const sale = { date: '2026-02-01', revenue: 500, net_cash_flow: 0 }
  const payment = { date: '2026-02-03', revenue: 0, net_cash_flow: 500 }
  const refund = { date: '2026-02-03', revenue: -200, net_cash_flow: -200 }
  const days = dailySeries(sale.date, payment.date, {
    income: [sale, refund],
    expenses: [],
    cash_flow: [payment, refund],
    subscriptions: [],
  })
  assert.equal(days[sale.date].revenue, 500)
  assert.equal(days[sale.date].net_cash_flow, 0)
  assert.equal(days['2026-02-02'].revenue, 0)
  assert.equal(days[payment.date].net_cash_flow, 300)
  assert.equal(days[payment.date].revenue, -200)
})

import { trend, growth, range } from '../src/pages/finance/series.ts'

test('short periods fill daily gaps and long periods use monthly buckets', () => {
  const reports = { income: [], expenses: [], cash_flow: [], subscriptions: [] }
  const months = { '2026-01': { revenue: 10 }, '2026-02': { revenue: 20 } }
  assert.equal(trend('2026-01-01', '2026-02-28', reports, months), months)
  assert.equal(Object.keys(trend('2026-01-31', '2026-02-02', reports, months)).length, 3)
  assert.deepEqual(range('last_month', '2024-03-10'), { from: '2024-02-01', to: '2024-02-29' })
})
test('missing or zero baselines do not create a growth badge', () => {
  assert.equal(growth(100), null)
  assert.equal(growth(100, 0), null)
  assert.equal(growth(null, 100), null)
  assert.equal(growth(150, 100), 50)
  assert.equal(growth(-50, -100), 50)
})
