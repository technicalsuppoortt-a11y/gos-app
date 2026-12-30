import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { connectRequest, connectRoute, updateAccount } from './stripe-connect.js';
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

const agencyAdmin = { role: 'ADMIN', uid: 'agency', status: 'Active' };
const parentPath = 'stripeConnectOwners/sandbox_admin_agency';
function agencies() {
  const db = database({
    'users/agency': agencyAdmin,
    [parentPath]: { active: true, scope: 'admin', ownerId: 'agency', mode: 'sandbox', account: 'acct_parent', charges: true, payouts: true },
    'stripeConnectAccounts/sandbox_acct_parent': { path: parentPath },
  });
  for (let i = 0; i < 10; i++) db.docs['users/sub' + i] = { role: 'USER', accountType: 'agency', billingOwnerId: 'agency', status: 'Active' };
  const manage = (ownerId, action, extra = {}, fetcher = async () => assert.fail('Unexpected Stripe call')) =>
    connectRequest({ data: { scope: 'user', ownerId, action, mode: 'sandbox', ...extra } },
      { db, actor: async () => agencyAdmin, fetcher });
  return { db, manage, lookup: ownerId => connectRoute(db, { scope: 'user', ownerId }) };
}

test('ten agencies can share one admin account and detach independently without revoking OAuth', async () => {
  const { db, manage, lookup } = agencies();
  for (let i = 0; i < 10; i++) {
    const id = 'sub' + i;
    assert.equal((await manage(id, 'status')).adminAvailable, true);
    assert.equal((await manage(id, 'useAdmin')).link.shared, true);
    assert.equal((await lookup(id)).account, 'acct_parent');
    assert.equal((await lookup(id)).ownerId, id);
  }
  await manage('sub0', 'detach');
  assert.equal((await lookup('sub0')).available, false);
  assert.equal((await lookup('sub1')).available, true);
  assert.equal(db.docs[parentPath].active, true);
  await updateAccount(db, 'sandbox', { id: 'acct_parent', charges_enabled: false, payouts_enabled: true });
  assert.equal((await lookup('sub2')).available, false);
  await updateAccount(db, 'sandbox', { id: 'acct_parent' }, true);
  assert.equal((await lookup('sub3')).active, false);
  Object.assign(db.docs[parentPath], { active: true, charges: true, account: 'acct_replacement' });
  assert.equal((await lookup('sub1')).available, false);
  await manage('sub1', 'detach');
  await manage('sub1', 'useAdmin');
  assert.equal((await lookup('sub1')).account, 'acct_replacement');
});

test('only an owning admin can opt in an active agency and routing stops on ownership change', async () => {
  const { db, manage, lookup } = agencies();
  db.docs['users/sub1'].billingOwnerId = 'other';
  db.docs['users/sub2'].status = 'Suspended';
  delete db.docs['users/sub3'].accountType;
  for (const id of ['sub1','sub2','sub3','missing']) {
    for (const action of ['useAdmin','status','start','disconnect']) await assert.rejects(manage(id, action), /owner/);
  }
  await assert.rejects(run(db, 'useAdmin'), /owning administrator/);
  await assert.rejects(manage('sub0', 'useAdmin', { mode: 'live' }), /Refresh/);
  db.docs[parentPath].charges = false;
  await assert.rejects(manage('sub0', 'useAdmin'), /Refresh/);
  db.docs[parentPath].charges = true;
  await manage('sub0', 'useAdmin');
  db.docs['users/sub0'].billingOwnerId = 'other';
  assert.equal((await lookup('sub0')).available, false);
  assert.equal((await lookup('sub0')).account, '');
});

test('delegated OAuth binds both admin and agency, without replacing sibling or admin links', async () => {
  const { db, manage, lookup } = agencies();
  await manage('sub0', 'useAdmin');
  const { state } = await manage('sub1', 'start');
  const args = { state, code: 'demo' };
  await assert.rejects(manage('sub2', 'finish', args), /invalid/);
  await assert.rejects(run(db, 'finish', { ...args, ownerId: 'sub1' }, async () => ({ role: 'USER', uid: 'sub1' })), /invalid/);
  await manage('sub1', 'finish', args, stripe);
  assert.equal((await lookup('sub1')).account, account.id);
  assert.equal((await lookup('sub0')).account, 'acct_parent');
  assert.equal(await lookup('sub2'), null);
  await assert.rejects(manage('sub1', 'useAdmin'), /Refresh/);
  await assert.rejects(manage('sub1', 'detach'), /changed/);
  await manage('sub1', 'disconnect', {}, stripe);
  assert.equal((await lookup('sub0')).available, true);
  assert.equal(db.docs[parentPath].active, true);
});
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
