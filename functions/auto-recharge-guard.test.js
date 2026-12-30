import test from 'node:test';
import assert from 'node:assert/strict';
import { executeBilling } from './billing-engine.js';

function memoryStore(seed = {}, nowRef = { id: 0 }) {
  const docs = new Map(Object.entries(structuredClone(seed)));
  return {
    docs,
    async get(path) {
      const value = docs.get(path);
      return value ? structuredClone(value) : undefined;
    },
    async query(collection, field, value) {
      const prefix = `${collection}/`;
      const rows = [];
      for (const [path, data] of docs.entries()) {
        if (path.startsWith(prefix) && !path.slice(prefix.length).includes('/') && data?.[field] === value) {
          rows.push(structuredClone(data));
        }
      }
      return rows;
    },
    id() {
      nowRef.id += 1;
      return `id_${nowRef.id}`;
    },
    async commit(writes) {
      for (const [path, data] of writes) {
        if (data === null || data === undefined) docs.delete(path);
        else docs.set(path, structuredClone(data));
      }
    },
  };
}

function baseSeed({ maxPerDay = 2, maxMonthlyAmount = 15, balance = 100 } = {}) {
  const start = '2026-12-01T00:00:00.000Z';
  const end = '2027-01-01T00:00:00.000Z';
  return {
    'users/u1': { uid: 'u1', id: 'u1', role: 'USER', name: 'Buyer', email: 'buyer@example.com', supportParentId: 'platform' },
    'billingSettings/platform': {
      unitRate: { creditsPerUnit: 100, pricePerUnit: 5, currency: 'EUR' },
    },
    'billingSubscriptions/u1': {
      id: 'u1',
      subscriberId: 'u1',
      subscriberRole: 'USER',
      subscriberName: 'Buyer',
      subscriberEmail: 'buyer@example.com',
      providerId: 'platform',
      status: 'active',
      billingType: 'monthly',
      periodStart: start,
      periodEnd: end,
      cycleStart: start,
      cycleEnd: end,
      tools: ['ai-copilot'],
      channels: ['ai'],
    },
    'billingWallets/u1': {
      id: 'u1',
      role: 'USER',
      providerId: 'platform',
      balance: 0,
      aiCredits: 0,
      emailCredits: 0,
    },
    'communicationWallets/u1': {
      id: 'u1',
      ownerId: 'u1',
      role: 'USER',
      providerId: 'platform',
      currency: 'EUR',
      balance,
      held: 0,
      lifetimeTopup: balance,
      lifetimeSpent: 0,
      lowBalanceThreshold: 0,
      lowBalance: false,
      autoRenew: false,
      autoRecharge: { enabled: false, below: '', amount: '', method: 'wallet' },
      creditAutoRecharge: {
        enabled: true,
        belowCredits: 50,
        addCredits: 100,
        maxPerDay,
        maxMonthlyAmount,
      },
    },
  };
}

test('auto-recharge stops at daily count cap and resets on a new UTC day', async () => {
  const store = memoryStore(baseSeed({ maxPerDay: 2, maxMonthlyAmount: 100, balance: 100 }));
  const sys = { uid: 'system', role: 'SYSTEM' };

  // Call 1 triggers pre-recharge (0->100, -5 EUR), spends 100, then post-recharge (0->100, -5 EUR) => dayCount=2, balance=90
  await executeBilling('consume', { subscriberId: 'u1', amount: 100, description: 'job 1', idempotencyKey: 'k1' }, sys, store, '2026-12-10T10:00:00.000Z');
  assert.equal(store.docs.get('communicationWallets/u1').balance, 90);
  assert.equal(store.docs.get('communicationWallets/u1').autoRechargeGuard.dayCount, 2);

  // Call 2 spends the 100 credits buffered by post-recharge; next post-recharge is capped at maxPerDay=2
  await executeBilling('consume', { subscriberId: 'u1', amount: 100, description: 'job 2', idempotencyKey: 'k2' }, sys, store, '2026-12-10T11:00:00.000Z');
  assert.equal(store.docs.get('communicationWallets/u1').balance, 90);
  assert.equal(store.docs.get('billingWallets/u1').balance, 0);

  // Call 3 on same UTC day -> BLOCKED by daily cap; cash wallet remains untouched at 90 EUR!
  await assert.rejects(
    executeBilling('consume', { subscriberId: 'u1', amount: 100, description: 'job 3', idempotencyKey: 'k3' }, sys, store, '2026-12-10T12:00:00.000Z'),
    e => e.code === 'resource-exhausted'
  );
  assert.equal(store.docs.get('communicationWallets/u1').balance, 90);

  // Next UTC day -> daily counter resets while month counter continues accumulating
  await executeBilling('consume', { subscriberId: 'u1', amount: 100, description: 'job 4', idempotencyKey: 'k4' }, sys, store, '2026-12-11T00:05:00.000Z');
  assert.equal(store.docs.get('communicationWallets/u1').balance, 80);
  assert.equal(store.docs.get('communicationWallets/u1').autoRechargeGuard.dayCount, 2);
  assert.equal(store.docs.get('communicationWallets/u1').autoRechargeGuard.monthCount, 4);
});

test('auto-recharge stops at monthly EUR cap and resets on a new UTC month', async () => {
  const store = memoryStore(baseSeed({ maxPerDay: 10, maxMonthlyAmount: 10, balance: 100 }));
  const sys = { uid: 'system', role: 'SYSTEM' };

  // Call 1 uses full 10 EUR monthly cap (pre-recharge 5 EUR + post-recharge 5 EUR)
  await executeBilling('consume', { subscriberId: 'u1', amount: 100, description: 'm1', idempotencyKey: 'mk1' }, sys, store, '2026-12-10T10:00:00.000Z');
  assert.equal(store.docs.get('communicationWallets/u1').balance, 90);
  assert.equal(store.docs.get('communicationWallets/u1').autoRechargeGuard.monthAmount, 10);

  // Call 2 spends buffered credits; post-recharge is capped at maxMonthlyAmount=10
  await executeBilling('consume', { subscriberId: 'u1', amount: 100, description: 'm2', idempotencyKey: 'mk2' }, sys, store, '2026-12-11T10:00:00.000Z');
  assert.equal(store.docs.get('communicationWallets/u1').balance, 90);

  // Call 3 would bring monthAmount to 15 > maxMonthlyAmount 10 -> BLOCKED
  await assert.rejects(
    executeBilling('consume', { subscriberId: 'u1', amount: 100, description: 'm3', idempotencyKey: 'mk3' }, sys, store, '2026-12-12T10:00:00.000Z'),
    e => e.code === 'resource-exhausted'
  );
  assert.equal(store.docs.get('communicationWallets/u1').balance, 90);

  // Move to next month -> monthly cap resets cleanly
  const sub = store.docs.get('billingSubscriptions/u1');
  sub.periodEnd = '2027-02-01T00:00:00.000Z';
  sub.cycleEnd = '2027-02-01T00:00:00.000Z';
  store.docs.set('billingSubscriptions/u1', sub);

  await executeBilling('consume', { subscriberId: 'u1', amount: 100, description: 'm4', idempotencyKey: 'mk4' }, sys, store, '2027-01-02T10:00:00.000Z');
  assert.equal(store.docs.get('communicationWallets/u1').balance, 80);
  assert.equal(store.docs.get('communicationWallets/u1').autoRechargeGuard.monthAmount, 10);
});
