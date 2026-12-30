import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createStripeWebhookHandler, fulfillCheckoutSession, stripeCredentialPaths, stripeGatewayRequest, toMinorUnits, verifyStripeSignature } from './stripe-gateway.js';

function database(seed = {}) {
  const documents = new Map(Object.entries(seed));
  const ref = path => ({ path, get: async () => ({ exists: documents.has(path), data: () => documents.get(path) }), set: async (value, options) => documents.set(path, options?.merge ? { ...documents.get(path), ...value } : value) });
  return {
    documents,
    doc: ref,
    runTransaction: async fn => {
      const pending = [];
      const result = await fn({ get: async r => r.get(), set: (r, value, options) => pending.push([r, value, options]) });
      for (const [r, value, options] of pending) await r.set(value, options);
      return result;
    },
  };
}
const credentials = { mode: 'sandbox', publishableKey: 'pk_test_1', secretKey: 'sk_test_1', webhookSecret: 'whsec_abc', paymentLink: 'https://buy.stripe.com/test' };
const paidSession = { id: 'cs_test_1', payment_status: 'paid', client_reference_id: 'buyer', amount_total: 30000, currency: 'egp', metadata: { userId: 'buyer', ownerScope: 'admin', ownerId: 'tenant-a', planId: 'pro', planName: 'Pro', credits: '500' } };
const stripeApi = (session = paidSession) => async url => ({ ok: true, json: async () => url.endsWith('/balance') ? { object: 'balance', livemode: false } : url.includes('/checkout/sessions/') ? session : { id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' } });

test('credential paths cover server-only and client fallback documents per scope', () => {
  assert.deepEqual(stripeCredentialPaths({ scope: 'super_admin', ownerId: 'platform' }), ['paymentGatewayConfigurations/stripe', 'tenants/platform/integrations/paymentGateway_stripe']);
  assert.ok(stripeCredentialPaths({ scope: 'admin', ownerId: 'tenant-a' }).includes('tenants/tenant-a/integrations/paymentGateway_stripe'));
});

test('minor units respect zero-decimal currencies and reject invalid amounts', () => {
  assert.equal(toMinorUnits(300, 'egp'), 30000);
  assert.equal(toMinorUnits(300, 'jpy'), 300);
  assert.throws(() => toMinorUnits(-1, 'usd'));
});

test('webhook signatures are verified with the signing secret and tolerance', () => {
  const body = '{"type":"checkout.session.completed"}', t = Math.floor(Date.now() / 1000);
  const sig = createHmac('sha256', 'whsec_abc').update(`${t}.${body}`).digest('hex');
  assert.equal(verifyStripeSignature(body, `t=${t},v1=${sig}`, 'whsec_abc'), true);
  assert.equal(verifyStripeSignature(body, `t=${t},v1=${sig}`, 'whsec_other'), false);
  assert.equal(verifyStripeSignature(body, `t=${t - 4000},v1=${sig}`, 'whsec_abc'), false);
});

test('fulfillment is idempotent and attaches the payment to the buyer request only', async () => {
  const db = database({ 'billingRequests/req-1': { requesterId: 'buyer', status: 'pending' }, 'stripeCheckoutSessions/cs_test_1': { userId: 'buyer', requestId: 'req-1', ownerScope: 'admin', ownerId: 'tenant-a' } });
  const first = await fulfillCheckoutSession(db, paidSession);
  assert.equal(first.alreadyProcessed, false);
  assert.equal(db.documents.get('billingRequests/req-1').gatewayPayment.status, 'paid');
  assert.equal(db.documents.get('billingRequests/req-1').status, 'pending', 'Approval remains with the billing flow');
  assert.equal((await fulfillCheckoutSession(db, paidSession)).alreadyProcessed, true);
  assert.equal((await fulfillCheckoutSession(db, { ...paidSession, payment_status: 'unpaid' })).paid, false);
});

test('checkout uses the owner secret key, records the session and verifies only for the buyer', async () => {
  const db = database({ 'tenants/tenant-a/integrations/paymentGateway_stripe': { credentials } });
  const buyer = async () => ({ uid: 'buyer', role: 'USER', email: 'b@example.com' });
  const rawRequest = { headers: { origin: 'https://app.example.com' } };
  const created = await stripeGatewayRequest({ data: { operation: 'createCheckout', scope: 'admin', ownerId: 'tenant-a', planName: 'Pro', amount: 300, currency: 'EGP' }, rawRequest }, { actor: buyer, db, fetcher: stripeApi() });
  assert.equal(created.sessionId, 'cs_test_1');
  assert.equal(db.documents.get('stripeCheckoutSessions/cs_test_1').userId, 'buyer');
  await assert.rejects(stripeGatewayRequest({ data: { operation: 'verifySession', sessionId: 'cs_test_1' } }, { actor: async () => ({ uid: 'intruder', role: 'USER' }), db, fetcher: stripeApi() }), e => e.code === 'permission-denied');
  const verified = await stripeGatewayRequest({ data: { operation: 'verifySession', sessionId: 'cs_test_1' } }, { actor: buyer, db, fetcher: stripeApi() });
  assert.equal(verified.success, true);
  await assert.rejects(stripeGatewayRequest({ data: { operation: 'createCheckout', scope: 'admin', ownerId: 'tenant-a', amount: 1, currency: 'usd', successUrl: 'https://evil.example/x' }, rawRequest }, { actor: buyer, db, fetcher: stripeApi() }), e => e.code === 'invalid-argument');
});

test('credential tests require manage permission and matching mode', async () => {
  const db = database({ 'tenants/tenant-a/integrations/paymentGateway_stripe': { credentials } });
  await assert.rejects(stripeGatewayRequest({ data: { operation: 'test', scope: 'admin', tenantId: 'tenant-a' } }, { actor: async () => ({ uid: 'x', role: 'USER' }), db, fetcher: stripeApi() }), e => e.code === 'permission-denied');
  const ok = await stripeGatewayRequest({ data: { operation: 'test', scope: 'admin', tenantId: 'tenant-a' } }, { actor: async () => ({ uid: 'tenant-a', role: 'ADMIN', tenantId: 'tenant-a' }), db, fetcher: stripeApi() });
  assert.equal(ok.ok, true);
  await assert.rejects(stripeGatewayRequest({ data: { operation: 'test', scope: 'admin', tenantId: 'tenant-a', configuration: { mode: 'live' } } }, { actor: async () => ({ uid: 'tenant-a', role: 'ADMIN', tenantId: 'tenant-a' }), db, fetcher: stripeApi() }), /Sandbox/);
});

test('webhook rejects bad signatures and trusts only Stripe’s copy of the session', async () => {
  const db = database({ 'tenants/tenant-a/integrations/paymentGateway_stripe': { credentials }, 'stripeCheckoutSessions/cs_test_1': { userId: 'buyer' } });
  const body = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_test_1', payment_status: 'paid', metadata: { ownerScope: 'admin', ownerId: 'tenant-a' } } } });
  const response = () => { const r = { code: 0, body: null, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };
  const bad = response();
  await createStripeWebhookHandler({ db, fetcher: stripeApi() })({ method: 'POST', rawBody: Buffer.from(body), headers: { 'stripe-signature': 't=1,v1=bad' }, query: {} }, bad);
  assert.equal(bad.code, 400);
  const t = Math.floor(Date.now() / 1000), sig = createHmac('sha256', 'whsec_abc').update(`${t}.${body}`).digest('hex');
  const forged = response();
  await createStripeWebhookHandler({ db, fetcher: stripeApi({ ...paidSession, payment_status: 'unpaid' }) })({ method: 'POST', rawBody: Buffer.from(body), headers: { 'stripe-signature': `t=${t},v1=${sig}` }, query: {} }, forged);
  assert.equal(forged.body.paid, false, 'Posted payload cannot claim payment');
  const good = response();
  await createStripeWebhookHandler({ db, fetcher: stripeApi() })({ method: 'POST', rawBody: Buffer.from(body), headers: { 'stripe-signature': `t=${t},v1=${sig}` }, query: {} }, good);
  assert.equal(good.code, 200);
  assert.equal(db.documents.get('stripeCheckoutSessions/cs_test_1').fulfilled, true);
});

test('workspace owners with Owner/missing role test user-scoped Stripe and fulfill guest product checkouts', async () => {
  const db = database({
    'tenants/merchant-1/integrations/paymentGateway_stripe': { credentials },
    'tenants/workspace-merchant-1/checkoutRequests/order-1': { status: 'Pending' },
    'tenants/workspace-merchant-1/orders/order-1': { status: 'Pending' },
    'settings/checkoutRequests_workspace-merchant-1/items/order-1': { status: 'Pending' },
  });
  const ownerOk = await stripeGatewayRequest(
    { data: { operation: 'test', scope: 'user', tenantId: 'workspace-merchant-1' } },
    { actor: async () => ({ uid: 'merchant-1', role: 'Owner', tenantId: 'workspace-merchant-1' }), db, fetcher: stripeApi() }
  );
  assert.equal(ownerOk.ok, true);

  const unauthActor = async () => {
    const err = new Error('Sign in to continue.');
    err.code = 'unauthenticated';
    throw err;
  };
  const rawRequest = { headers: { origin: 'https://app.example.com' } };
  const created = await stripeGatewayRequest(
    {
      data: {
        operation: 'createCheckout',
        scope: 'user',
        ownerId: 'merchant-1',
        kind: 'product',
        productOrderId: 'order-1',
        tenantId: 'workspace-merchant-1',
        customerEmail: 'customer@example.com',
        buyerSessionId: 'sub-123',
        planName: 'Sales Course',
        amount: 99,
        currency: 'USD',
        successUrl: 'https://app.example.com/p/course?payment=success&session_id={CHECKOUT_SESSION_ID}',
        cancelUrl: 'https://app.example.com/p/course?payment=cancelled',
      },
      rawRequest,
    },
    { actor: unauthActor, db, fetcher: stripeApi() }
  );
  assert.equal(created.sessionId, 'cs_test_1');

  const productPaidSession = {
    ...paidSession,
    client_reference_id: 'guest_sub-123',
    metadata: { kind: 'product', productOrderId: 'order-1', productTenantId: 'workspace-merchant-1', ownerScope: 'user', ownerId: 'merchant-1' },
  };
  const verified = await stripeGatewayRequest(
    { data: { operation: 'verifySession', sessionId: 'cs_test_1' } },
    { actor: unauthActor, db, fetcher: stripeApi(productPaidSession) }
  );
  assert.equal(verified.success, true);
  assert.equal(db.documents.get('tenants/workspace-merchant-1/checkoutRequests/order-1').status, 'Approved');
  assert.equal(db.documents.get('tenants/workspace-merchant-1/orders/order-1').status, 'Paid');
  assert.equal(db.documents.get('settings/checkoutRequests_workspace-merchant-1/items/order-1').status, 'Approved');
});

test('SaaS Stripe checkout with billingOrder creates zero premature pending requests and auto-activates plan on verified return', async () => {
  const db = database({
    'paymentGatewayConfigurations/stripe': { credentials },
    'users/admin-stripe': { uid: 'admin-stripe', role: 'ADMIN', name: 'Stripe Admin', email: 'stripe@upklick.net' },
    'billingPlans/pro_plan': {
      id: 'pro_plan',
      ownerId: 'platform',
      audience: 'admin',
      kind: 'plan',
      name: { en: 'Pro Plan', ar: 'باقة برو' },
      price: 50,
      currency: 'USD',
      billingType: 'monthly',
      credits: 2000,
      aiCredits: 2000,
      emailCredits: 1000,
      tools: ['crm-pipeline'],
      channels: ['ai'],
      limits: {},
      visible: true,
      enabled: true,
      status: 'active',
    },
  });
  const adminActor = async () => ({ uid: 'admin-stripe', role: 'ADMIN', name: 'Stripe Admin', email: 'stripe@upklick.net' });
  const rawRequest = { headers: { origin: 'https://app.upklick.net' } };

  const created = await stripeGatewayRequest(
    {
      data: {
        operation: 'createCheckout',
        scope: 'super_admin',
        ownerId: 'platform',
        kind: 'plan',
        billingOrder: { checkoutType: 'plan', planId: 'pro_plan', quantity: 1, currency: 'USD', paymentMethod: 'Stripe' },
        planId: 'pro_plan',
        planName: 'Pro Plan',
        credits: 2000,
        amount: 50,
        currency: 'USD',
      },
      rawRequest,
    },
    { actor: adminActor, db, fetcher: stripeApi() }
  );
  assert.equal([...db.documents.keys()].filter(k => k.startsWith('billingRequests/')).length, 0);

  const verified = await stripeGatewayRequest(
    { data: { operation: 'verifySession', sessionId: created.sessionId } },
    {
      actor: adminActor,
      db,
      fetcher: stripeApi({
        id: created.sessionId,
        payment_status: 'paid',
        payment_intent: 'pi_stripe_999',
        client_reference_id: 'admin-stripe',
        amount_total: 5000,
        currency: 'usd',
        metadata: { userId: 'admin-stripe', ownerScope: 'super_admin', ownerId: 'platform', kind: 'plan', planId: 'pro_plan' },
      }),
    }
  );
  assert.equal(verified.success, true);
  assert.equal(db.documents.get('billingSubscriptions/admin-stripe')?.status, 'active');
  assert.equal(db.documents.get('billingWallets/admin-stripe')?.balance, 2000);
  assert.equal(db.documents.get(`billingRequests/gtw_${created.sessionId}`)?.status, 'approved');
  assert.equal(db.documents.get(`billingInvoices/inv_gtw_${created.sessionId}`)?.status, 'paid');
});

test('createCheckout rejects Stripe when excluded by product allowedPaymentMethods', async () => {
  const db = database({
    'tenants/merchant-1/integrations/paymentGateway_stripe': { credentials },
    'tenants/workspace-merchant-1/products/course-manual-only': {
      name: 'Manual Only Course',
      config: {
        amount: 99,
        currency: 'USD',
        experience: { paymentMethodsMode: 'selected', allowedPaymentMethods: ['vodafone'] },
      },
    },
  });
  const unauthActor = async () => {
    const err = new Error('Sign in to continue.');
    err.code = 'unauthenticated';
    throw err;
  };
  await assert.rejects(
    stripeGatewayRequest(
      {
        data: {
          operation: 'createCheckout',
          scope: 'user',
          ownerId: 'merchant-1',
          kind: 'product',
          productOrderId: 'order-stripe-denied',
          tenantId: 'workspace-merchant-1',
          planId: 'course-manual-only',
          planName: 'Manual Only Course',
          amount: 99,
          currency: 'USD',
          successUrl: 'https://app.example.com/p/course',
          cancelUrl: 'https://app.example.com/p/course?payment=cancelled',
        },
        rawRequest: { headers: { origin: 'https://app.example.com' } },
      },
      { actor: unauthActor, db, fetcher: stripeApi() }
    ),
    e => e.code === 'failed-precondition'
  );
});

test('agency admin cannot test Stripe credentials for another agency sub-account', async () => {
  const db = database({
    'users/sub-a': { id: 'sub-a', role: 'USER', accountType: 'agency', billingOwnerId: 'admin-a', supportParentId: 'admin-a' },
    'users/sub-b': { id: 'sub-b', role: 'USER', accountType: 'agency', billingOwnerId: 'admin-b', supportParentId: 'admin-b' },
    'tenants/sub-a/integrations/paymentGateway_stripe': { credentials },
    'tenants/sub-b/integrations/paymentGateway_stripe': { credentials },
  });
  const adminA = async () => ({ uid: 'admin-a', role: 'ADMIN', tenantId: 'workspace-admin-a' });

  const ok = await stripeGatewayRequest(
    { data: { operation: 'test', scope: 'user', tenantId: 'workspace-sub-a' } },
    { actor: adminA, db, fetcher: stripeApi() }
  );
  assert.equal(ok.ok, true);

  await assert.rejects(
    stripeGatewayRequest(
      { data: { operation: 'test', scope: 'user', tenantId: 'workspace-sub-b' } },
      { actor: adminA, db, fetcher: stripeApi() }
    ),
    e => e.code === 'permission-denied'
  );
});
