import test from 'node:test';
import assert from 'node:assert/strict';
import { finishStripeReturn } from '../src/pages/settings/stripeConnectReturn.ts';
import { connectRequest, connectRoute } from '../functions/stripe-connect.js';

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
  ['agency admin after switch', 'complete', { uid: 'admin1', saved: { ...attempt, scope: 'user', agencyAdmin: 'admin1' } }, 1],
  ['unrelated admin after switch', 'session', { uid: 'admin2', saved: { ...attempt, scope: 'user', agencyAdmin: 'admin1' } }],
  ['admin scope cannot use delegation', 'session', { uid: 'admin1', saved: { ...attempt, agencyAdmin: 'admin1' } }],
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

test('Live simulation: admin returns from Stripe, confirms once and refreshes the same account', async t => {
  const values = { UPKLICK_STRIPE_LIVE_KEY: 'sk_live_mock', UPKLICK_STRIPE_LIVE_CLIENT_ID: 'ca_mock', UPKLICK_STRIPE_LIVE_WEBHOOK: 'whsec_mock' };
  for (const [key, value] of Object.entries(values)) {
    const original = process.env[key];
    t.after(() => { if (original === undefined) delete process.env[key]; else process.env[key] = original; });
    process.env[key] = value;
  }
  const docs = new Map([['stripeConnectConfig/platform', { enabled: true, mode: 'live' }]]);
  const db = {
    doc: path => ({
      path, get: async () => ({ data: () => docs.get(path) }),
      set: (value, opts) => docs.set(path, opts?.merge ? { ...docs.get(path), ...value } : value),
    }),
    runTransaction: async fn => fn({ get: ref => ref.get(), set: (ref, ...args) => ref.set(...args) }),
  };
  let tokens = 0;
  const merchant = { id: 'acct_demo', charges_enabled: true, payouts_enabled: true };
  const fetcher = async (url, options) => {
    if (url === 'https://connect.stripe.com/oauth/token') {
      tokens++;
      assert.equal(options.body.get('code'), 'mockCode');
      return { ok: true, json: async () => ({ stripe_user_id: merchant.id, scope: 'read_write', livemode: true }) };
    }
    assert.equal(url, 'https://api.stripe.com/v1/accounts/' + merchant.id);
    return { ok: true, json: async () => merchant };
  };
  const owner = { scope: 'admin', ownerId: 'merchant' };
  const run = (action, extra) => connectRequest({ data: { ...owner, action, ...extra } },
    { db, actor: async () => ({ role: 'ADMIN', uid: owner.ownerId }), fetcher });
  const { url, state } = await run('start');
  const params = new URL(url).searchParams;
  assert.equal(params.get('client_id'), 'ca_mock');
  assert.equal(params.get('state'), state);
  const page = new URL(params.get('redirect_uri'));
  assert.equal(page.href, origin + '/stripe/connect/return');
  page.search = '?code=mockCode&state=' + state;
  const storage = new Map([['upklick.stripe.connect', JSON.stringify({ ...owner, state, back })]]);
  const finish = () => finishStripeReturn(page, {
    getItem: k => storage.get(k), removeItem: k => storage.delete(k),
  }, async () => owner.ownerId, (saved, code) => run('finish', { ...saved, code }));
  assert.deepEqual(await finish(), { status: 'complete', back });
  assert.equal((await finish()).status, 'expired');
  await assert.rejects(run('finish', { state, code: 'mockCode' }), /Expired/);
  assert.equal(tokens, 1);
  assert.equal((await run('refresh')).link.account, merchant.id);
  assert.equal((await connectRoute(db, owner)).available, true);
});
