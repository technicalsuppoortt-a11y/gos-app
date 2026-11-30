import test from 'node:test';
import assert from 'node:assert/strict';
import { adminDashboardStatusRequest } from '../admin-dashboard.js';
import { stripeGatewayRequest } from '../stripe-gateway.js';

function fixture(methods = [], configurations = {}) {
  const reads = [], requests = [];
  const documents = { 'settings/paymentMethods': { methods }, 'settings/paymentMethods_admin_admin': { methods }, ...configurations };
  const db = { doc: path => ({ get: async () => { reads.push(path); return { data: () => documents[path] ?? (path.startsWith('paymentGatewayConfigurations/') ? configurations[path === 'paymentGatewayConfigurations/admin_admin_stripe' ? 'stripe' : path.split('/').at(-1)] : undefined) }; } }) };
  const actor = async () => ({ uid: 'admin', role: 'ADMIN' });
  const fetcher = async (url, options) => { requests.push({ url, options }); return { ok: true, status: 200, json: async () => url.includes('stripe') ? { object: 'balance', livemode: true, available: [{ amount: 123456 }] } : url.includes('paypal') ? { access_token: 'private-token' } : { success: true, data: { status: 'ok' } } }; };
  return { db, actor, fetcher, apiBase: 'https://api.example.test', reads, requests };
}
test('dashboard status rejects non-admins before reading data or probing providers', async () => {
  const f = fixture();
  await assert.rejects(() => adminDashboardStatusRequest({}, { ...f, actor: async () => ({ role: 'USER' }) }), e => e.code === 'permission-denied');
  assert.equal(f.reads.length, 0); assert.equal(f.requests.length, 0);
});
test('unconfigured gateways stay absent and health derives from completed server operations', async () => {
  const report = await adminDashboardStatusRequest({}, fixture());
  assert.deepEqual(report.gateways, []);
  assert.equal(report.services.find(s => s.id === 'firestore').status, 'healthy');
  assert.ok(Number.isFinite(Date.parse(report.checkedAt)));
});
test('Stripe and PayPal checks use saved credentials without exposing secrets, tokens or balances', async () => {
  const methods = ['stripe', 'paypal'].map(provider => ({ provider, type: 'gateway', enabled: true, name: provider }));
  const f = fixture(methods, { stripe: { credentials: { secretKey: 'private-stripe-key', mode: 'live' } }, paypal: { credentials: { clientId: 'client', clientSecret: 'private-paypal-secret', mode: 'sandbox' } } });
  const report = await adminDashboardStatusRequest({}, f);
  assert.ok(report.gateways.every(g => g.status === 'healthy'));
  assert.equal(report.gateways[0].mode, 'live'); assert.equal(report.gateways[1].mode, 'sandbox');
  assert.equal(f.requests.find(r => r.url.includes('stripe')).options.headers.Authorization, 'Bearer private-stripe-key');
  assert.ok(f.requests.some(r => r.url === 'https://api-m.sandbox.paypal.com/v1/oauth2/token'));
  assert.doesNotMatch(JSON.stringify(report), /private-|123456|access_token|clientSecret/);
});
test('disabled, unsupported and missing-credential gateways are never promoted to healthy', async () => {
  const f = fixture([
    { provider: 'stripe', type: 'gateway', enabled: false, status: 'Connected' },
    { provider: 'paypal', type: 'gateway', enabled: true, status: 'Connected' },
    { provider: 'paddle', type: 'gateway', enabled: true, status: 'Connected' },
    { provider: 'bank', type: 'manual', enabled: true },
  ]);
  const report = await adminDashboardStatusRequest({}, f);
  assert.deepEqual(report.gateways.map(g => g.status), ['disabled', 'unverified', 'unverified']);
  assert.equal(f.requests.length, 1);
});
test('timeouts, rejected authentication and ambiguous API responses cannot report healthy', async () => {
  const f = fixture([{ provider: 'stripe', type: 'gateway', enabled: true }], { stripe: { credentials: { secretKey: 'secret' } } });
  const failed = await adminDashboardStatusRequest({}, { ...f, fetcher: async url => ({ ok: !url.includes('stripe'), status: url.includes('stripe') ? 401 : 200, json: async () => ({}) }) });
  assert.equal(failed.gateways[0].status, 'error');
  assert.equal(failed.services.find(s => s.id === 'gos-api').status, 'unverified');
  const timedOut = await adminDashboardStatusRequest({}, { ...f, fetcher: async () => { throw Error('timeout: secret-provider-payload'); } });
  assert.equal(timedOut.gateways[0].status, 'unreachable');
  assert.equal(timedOut.gateways[0].latencyMs, null);
  assert.doesNotMatch(JSON.stringify(timedOut), /secret-provider-payload/);
});
test('Firestore failure rejects the report instead of returning fabricated health', async () => {
  const f = fixture();
  await assert.rejects(() => adminDashboardStatusRequest({}, { ...f, db: { doc: () => ({ get: async () => { throw Error('Firestore unavailable'); } }) } }), /Firestore unavailable/);
});

const stripeMethod = { provider: 'stripe', type: 'gateway', name: 'Stripe', enabled: true, status: 'Connected' };

test('admin health and the Stripe callable verify the same owner key, ignoring stale platform credentials', async () => {
  const f = fixture([stripeMethod], {
    'paymentGatewayConfigurations/stripe': { credentials: { secretKey: 'stale-platform-key', mode: 'sandbox' } },
    'settings/paymentMethods_admin_workspace-admin': { methods: [stripeMethod], revision: 4 },
    'settings/paymentMethods_admin_admin': { methods: [{ ...stripeMethod, enabled: false }], revision: 2 },
    'workspaces/admin/privateIntegrations/paymentGateway_stripe': { credentials: { secretKey: '  sk_live_owner  ', mode: 'live' } },
  });
  f.actor = async () => ({ uid: 'admin', tenantId: 'workspace-admin', role: 'ADMIN' });
  const report = await adminDashboardStatusRequest({}, f);
  const verification = await stripeGatewayRequest({ data: { operation: 'test', scope: 'admin', tenantId: 'admin' } }, f);
  assert.equal(verification.ok, true);
  assert.equal(report.gateways[0].status, 'healthy');
  assert.equal(report.gateways[0].mode, 'live');
  assert.ok(f.requests.filter(r => r.url.includes('stripe')).every(r => r.options.headers.Authorization === 'Bearer sk_live_owner'));
  assert.ok(!f.reads.includes('paymentGatewayConfigurations/stripe'));
  assert.doesNotMatch(JSON.stringify(report), /sk_live_owner|stale-platform-key|available/);
});

test('admin without a scoped Stripe method never probes another account', async () => {
  const f = fixture([stripeMethod], { 'settings/paymentMethods_admin_admin': { methods: [] }, stripe: { credentials: { secretKey: 'platform-key', mode: 'live' } } });
  f.actor = async () => ({ uid: 'admin', role: 'ADMIN' });
  assert.deepEqual((await adminDashboardStatusRequest({}, f)).gateways, []);
  assert.equal(f.requests.length, 1);
});

test('super-admin visiting the admin dashboard uses its admin scope and private fallback', async () => {
  const f = fixture([], {
    'settings/paymentMethods_admin_workspace-admin': { methods: [stripeMethod], revision: 5 },
    'tenants/admin/integrations/paymentGateway_stripe': { credentials: { secretKey: 'sk_live_fallback', mode: 'live' } },
    'paymentGatewayConfigurations/stripe': { credentials: { secretKey: 'unrelated-platform-key', mode: 'sandbox' } },
  });
  f.actor = async () => ({ uid: 'admin', role: 'SUPER_ADMIN' });
  const report = await adminDashboardStatusRequest({}, f);
  assert.equal(report.gateways[0].status, 'healthy');
  assert.equal(f.requests.find(r => r.url.includes('stripe')).options.headers.Authorization, 'Bearer sk_live_fallback');
});

test('canonical owner credentials take precedence over mirrors even when rejected', async () => {
  const f = fixture([stripeMethod], {
    stripe: { credentials: { secretKey: 'revoked-key', mode: 'live' } },
    'tenants/admin/integrations/paymentGateway_stripe': { credentials: { secretKey: 'other-key', mode: 'live' } },
  });
  const report = await adminDashboardStatusRequest({}, { ...f, fetcher: async (url, options) => {
    if (!url.includes('stripe')) return f.fetcher(url, options);
    assert.equal(options.headers.Authorization, 'Bearer revoked-key');
    return { ok: false, status: 401, json: async () => ({ error: { message: 'private provider details' } }) };
  } });
  assert.equal(report.gateways[0].status, 'error');
  assert.equal(report.gateways[0].detail, 'Provider check failed (HTTP 401).');
  assert.doesNotMatch(JSON.stringify(report), /revoked-key|other-key|private provider details/);
});

test('Stripe test/live modes require a verified balance and matching saved environment', async () => {
  for (const [savedMode, payload, status, mode] of [
    ['sandbox', { object: 'balance', livemode: false }, 'healthy', 'sandbox'],
    ['live', { object: 'balance', livemode: true }, 'healthy', 'live'],
    ['sandbox', { object: 'balance', livemode: true }, 'error', 'live'],
    ['live', { object: 'balance', livemode: false }, 'error', 'sandbox'],
    ['live', { object: 'balance' }, 'unverified', 'live'],
    ['sandbox', { status: 'ok' }, 'unverified', 'sandbox'],
  ]) {
    const f = fixture([stripeMethod], { stripe: { credentials: { secretKey: 'saved-key', mode: savedMode } } });
    const report = await adminDashboardStatusRequest({}, { ...f, fetcher: async (url, options) => url.includes('stripe') ? { ok: true, status: 200, json: async () => payload } : f.fetcher(url, options) });
    assert.equal(report.gateways[0].status, status);
    assert.equal(report.gateways[0].mode, mode);
  }
});

test('admin health reports manual payment methods and real Meta/external connection states without fabricating healthy', async () => {
  const methods = [
    stripeMethod,
    { provider: 'instapay', type: 'manual', name: 'InstaPay', account: 'merchant@instapay', enabled: true },
    { provider: 'vodafone', type: 'manual', name: 'Vodafone Cash', account: '01000000000', enabled: false },
  ];
  const f = fixture(methods, {
    stripe: { credentials: { secretKey: 'sk_live_key', mode: 'live' } },
    'tenants/admin/preferences/marketingTracking': { metaId: '123456789012', enabled: true },
    'settings/adminGeneral': { values: { smtpHost: 'smtp.upklick.net', senderEmail: 'noreply@upklick.net' } },
  });
  const reqWithToken = { rawRequest: { headers: { authorization: 'Bearer test-jwt' } } };
  const report = await adminDashboardStatusRequest(reqWithToken, {
    ...f,
    fetcher: async (url, options) => {
      if (url.endsWith('/api/v1/ai/channels')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            channels: [
              { channel: 'messenger', status: 'connected', enabled: true, name: 'Upklick Official' },
              { channel: 'instagram', status: 'idle', enabled: false },
              { channel: 'whatsapp', status: 'connected', enabled: true, name: '+201000000000' },
            ],
          }),
        };
      }
      return f.fetcher(url, options);
    },
  });
  assert.deepEqual(
    report.paymentMethods.map(m => [m.id, m.status]),
    [
      ['manual-instapay', 'healthy'],
      ['manual-vodafone', 'disabled'],
    ],
  );
  const byId = Object.fromEntries(report.connections.map(c => [c.id, c]));
  assert.equal(byId['meta-messenger'].status, 'healthy');
  assert.equal(byId['meta-instagram'].status, 'not_configured');
  assert.equal(byId['meta-whatsapp'].status, 'healthy');
  assert.equal(byId['marketing-tracking'].status, 'healthy');
  assert.equal(byId['platform-smtp'].status, 'healthy');
  assert.equal(byId['integration-gmail'].status, 'not_configured');
});
