import test from 'node:test';
import assert from 'node:assert/strict';
import { finishStripeReturn } from '../src/pages/settings/stripeConnectReturn.ts';

const origin = 'https://app.upklick.net';
const back = origin + '/admin/plans?area=payment-methods';
const attempt = { state: 'abc', ownerId: 'merchant', scope: 'admin', back };
const linked = { enabled: true, link: { active: true, account: 'acct_test' } };
for (const [label, expected, opts, submits = 0] of [
  ['approved', 'complete', {}, 1],
  ['merchant cancelled', 'cancelled', { query: 'error=access_denied' }],
  ['invalid request', 'failed', { query: 'error=invalid_request' }],
  ['no code', 'failed', { query: '' }],
  ['missing tab session', 'expired', { saved: null }],
  ['unrelated attempt', 'expired', { saved: { ...attempt, state: 'other' } }],
  ['switched account', 'session', { uid: 'other' }],
  ['signed out', 'session', { uid: '' }],
  ['server expired', 'expired', { error: new Error('Expired or invalid Stripe connection. Start again.') }, 1],
  ['duplicate workspace', 'assigned', { error: new Error('This Stripe account is already assigned to another workspace.') }, 1],
  ['timeout', 'interrupted', { error: { code: 'functions/deadline-exceeded' } }, 1],
  ['server failure', 'failed', { error: new Error('internal') }, 1],
  ['missing link', 'unconfirmed', { result: { enabled: true } }, 1],
  ['inactive', 'unconfirmed', { result: { ...linked, link: { ...linked.link, active: false } } }, 1],
  ['disabled', 'unconfirmed', { result: { ...linked, enabled: false } }, 1],
  ['external return blocked', 'complete', { saved: { ...attempt, back: 'https://example.org/' } }, 1],
]) test('Stripe return: ' + label, async () => {
  const saved = 'saved' in opts ? opts.saved : attempt;
  let removed = false, calls = 0;
  const page = { origin, pathname: '/stripe/connect/return', search: '?state=abc&' + (opts.query ?? 'code=example') };
  const result = await finishStripeReturn(page, {
    getItem: () => JSON.stringify(saved), removeItem: () => { removed = true; },
  }, async () => opts.uid ?? 'merchant', async (session, code) => {
    calls++;
    assert.equal(session.state, 'abc');
    assert.equal(code, 'example');
    if (opts.error) throw opts.error;
    return opts.result ?? linked;
  });
  assert.equal(result.status, expected);
  assert.equal(calls, submits);
  assert.equal(removed, saved?.state === 'abc');
  assert.equal(result.back, saved?.back === back ? back : '/dashboard/settings/payment-methods');
});
