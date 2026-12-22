import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { connectRequest, connectRoute } from './stripe-connect.js';
import { connectWebhook } from './stripe-connect-webhook.js';
import { stripeGatewayRequest, fulfillCheckoutSession } from './stripe-gateway.js';

Object.assign(process.env, { UPKLICK_STRIPE_TEST_KEY: 'sk_test_mock', UPKLICK_STRIPE_TEST_CLIENT_ID: 'ca_test',
  UPKLICK_STRIPE_TEST_WEBHOOK: 'whsec_test' });
const config = 'stripeConnectConfig/platform';
const owner = { scope: 'user', ownerId: 'merchant' };
const account = { id: 'acct_123', charges_enabled: true, payouts_enabled: true };
const ok = value => ({ ok: true, json: async () => value });
const stripe = async (url, { headers, body }) => {
  if (url.includes('/oauth/')) {
    assert.equal(headers.Authorization, 'Basic ' + Buffer.from(process.env.UPKLICK_STRIPE_TEST_KEY + ':').toString('base64'));
    assert.equal(body.has('client_secret'), false);
  }
  return ok(url.endsWith('/token')
    ? { stripe_user_id: account.id, livemode: false, scope: 'read_write', access_token: 'discard' } : account);
};
const actor = async () => ({ role: 'USER', uid: 'merchant', supportParentId: 'agency' });

function database(seed = {}) {
  const docs = { [config]: { mode: 'sandbox', enabled: true }, ...seed };
  const doc = path => ({ path, get: async () => ({ exists: !!docs[path], data: () => docs[path] }),
    set: (data, options) => { docs[path] = options?.merge ? { ...docs[path], ...data } : data; } });
  return { docs, doc, runTransaction: fn => fn({ get: ref => ref.get(), set: (ref, ...args) => ref.set(...args) }) };
}
const run = (db, action, data = {}, as = actor) => connectRequest({ data: { ...owner, action, ...data } }, { db, actor: as, fetcher: stripe });
async function connect(db) {
  const { state, url } = await run(db, 'start');
  assert.equal(new URL(url).searchParams.get('state'), state);
  assert.equal(new URL(url).searchParams.get('redirect_uri'), 'https://app.upklick.net/stripe/connect/return');
  await run(db, 'finish', { state, code: 'example' });
  return state;
}

test('OAuth is single use, tenant bound and stores no tokens', async () => {
  const db = database();
  await assert.rejects(run(db, 'start', { ownerId: 'unrelated' }), /owner/);
  await assert.rejects(run(db, 'configure', { scope: 'super_admin' }), /Platform/);
  const state = await connect(db);
  assert.equal((await connectRoute(db, owner)).available, true);
  assert.ok(!JSON.stringify(db.docs).includes('discard'));
  await assert.rejects(run(db, 'finish', { state, code: 'again' }), /invalid/);
  const other = async () => ({ role: 'USER', uid: 'other' });
  const next = await run(db, 'start', { ownerId: 'other' }, other);
  await assert.rejects(run(db, 'finish', { state: next.state, code: 'code', ownerId: 'other' }, other), /already assigned/);
  await run(db, 'disconnect');
  assert.equal((await connectRoute(db, owner)).available, false);
  await run(db, 'legacy');
  assert.equal(await connectRoute(db, owner), null);
});

test('expired, cancelled and wrong-mode OAuth cannot complete', async () => {
  const db = database();
  const { state } = await run(db, 'start');
  await assert.rejects(run(db, 'finish', { state }), /Invalid/);
  db.docs[config].mode = 'live';
  await assert.rejects(run(db, 'finish', { state, code: 'a' }), /disabled/);
  db.docs[config].mode = 'sandbox';
  Object.values(db.docs).find(x => x.expires).expires = new Date(0);
  await assert.rejects(run(db, 'finish', { state, code: 'a' }), /Expired/);
});

const record = { ownerId: 'agency', ownerScope: 'admin', userId: 'merchant', mode: 'sandbox', connectAccount: account.id,
  amount: 10, currency: 'EUR', fulfilled: false };
const paid = { id: 'cs_test_1', payment_status: 'paid', livemode: false, client_reference_id: 'merchant', amount_total: 1000,
  currency: 'eur', metadata: { ownerId: 'agency', ownerScope: 'admin' } };
const sessionPath = 'stripeCheckoutSessions/cs_test_1';

test('agency direct charge uses server account, verifies price, sandbox never credits wallet', async () => {
  const db = database({ 'stripeConnectOwners/sandbox_admin_agency': { active: true, account: account.id, mode: 'sandbox', charges: true } });
  const data = { operation: 'createCheckout', scope: 'admin', ownerId: 'agency', account: 'acct_fake', kind: 'wallet_topup',
    amount: 10, currency: 'EUR', billingOrder: { checkoutType: 'wallet_topup', amount: 10, currency: 'EUR' } };
  const deps = { db, actor, fetcher: async (url, options) => {
    assert.equal(options.headers['Stripe-Account'], account.id);
    return ok(url.endsWith('/sessions') ? { id: paid.id, url: 'https://checkout.stripe.com/test' } : paid);
  } };
  const rawRequest = { headers: { origin: 'https://app.upklick.net' } };
  await assert.rejects(stripeGatewayRequest({ data: { ...data, amount: 1 }, rawRequest }, deps), /price/);
  const result = await stripeGatewayRequest({ data, rawRequest }, deps);
  assert.equal(result.simulated, true);
  const verified = await stripeGatewayRequest({ data: { operation: 'verifySession', sessionId: paid.id } }, deps);
  assert.equal(verified.status, 'test_paid');
  assert.equal(db.docs[sessionPath].fulfilled, false);
  assert.equal(db.docs['billingWallets/merchant'], undefined);
});

test('wrong account, mode and amount cannot fulfill an order', async () => {
  const db = database({ [sessionPath]: record });
  await assert.rejects(fulfillCheckoutSession(db, paid, { connectedAccount: 'acct_fake' }), /does not match/);
  for (const change of [{ livemode: true }, { amount_total: 9 }, { currency: 'usd' }]) {
    await assert.rejects(fulfillCheckoutSession(db, { ...paid, ...change }, { connectedAccount: account.id }), /does not match/);
  }
});

test('verified live product updates one workspace atomically and only once', async () => {
  const path = 'tenants/workspace-merchant/orders/order';
  const db = database({ [sessionPath]: { ...record, mode: 'live', kind: 'product', ownerScope: 'user', ownerId: 'merchant',
    planId: 'course', customerEmail: 'guest@example.com', productTenantId: 'workspace-merchant', productOrderId: 'order' },
    [path]: { productId: 'course', amount: 10, currency: 'EUR', customerEmail: 'guest@example.com' } });
  const session = { ...paid, livemode: true, metadata: { ownerId: 'merchant', ownerScope: 'user' } };
  const extra = { connectedAccount: account.id };
  assert.equal((await fulfillCheckoutSession(db, session, extra)).success, true);
  assert.equal(db.docs[path].status, 'Paid');
  assert.equal((await fulfillCheckoutSession(db, session, extra)).alreadyProcessed, true);
  assert.equal(db.docs['tenants/merchant/orders/order'], undefined);
});

test('signed webhook validates Stripe account, rejects bad signature, deduplicates delivery and handles revocation', async () => {
  const db = database({ [sessionPath]: record });
  await connect(db);
  let calls = 0;
  const handle = connectWebhook({ db, fetcher: async () => { calls++; return ok(paid); } });
  async function send(type, id, invalid = false) {
    const body = JSON.stringify({ type, id, account: account.id, livemode: false, data: { object: paid } });
    const t = Math.floor(Date.now()/1000);
    const sig = createHmac('sha256', invalid ? 'wrong' : 'whsec_test').update(t + '.' + body).digest('hex');
    return handle({ method: 'POST', rawBody: Buffer.from(body), headers: { 'stripe-signature': 't=' + t + ',v1=' + sig } },
      { status: n => ({ end: () => n }) });
  }
  assert.equal(await send('checkout.session.completed', 'evt_1', true), 400);
  assert.equal(await send('checkout.session.completed', 'evt_1'), 200);
  assert.equal(await send('checkout.session.completed', 'evt_1'), 200);
  assert.equal(calls, 1);
  assert.equal(db.docs[sessionPath].testVerified, true);
  assert.equal(await send('account.application.deauthorized', 'evt_2'), 200);
  assert.equal((await connectRoute(db, owner)).available, false);
});
