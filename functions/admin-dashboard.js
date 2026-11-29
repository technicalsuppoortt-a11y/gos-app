import { HttpsError } from 'firebase-functions/v2/https';
import { isPaymobIntentionKey, resolvePaymobBaseUrl, resolvePaymobIntegrationIds } from './paymob-gateway.js';
import { readStripeCredentials, stripeOwner } from './stripe-gateway.js';

// Match the payment settings scope and its revision-based projection selection.
async function dashboardStripeSettings(db, user) {
  // /admin/payments-gateways explicitly uses scope="admin", including for super-admins.
  const tenantId = user.tenantId && user.tenantId !== 'platform' ? user.tenantId : user.uid;
  const secondaryId = user.uid !== tenantId ? user.uid : tenantId.startsWith('workspace-') ? '' : `workspace-${tenantId}`;
  const paths = [...new Set([tenantId, secondaryId].filter(Boolean))].flatMap(id => [`settings/paymentMethods_admin_${id}`, `tenants/${id}/paymentMethods/config`]);
  const settings = await Promise.all(paths.map(async path => (await db.doc(path).get()).data()));
  const valid = settings.filter(item => Array.isArray(item?.methods));
  valid.sort((a, b) => (Number(b.revision) || 0) - (Number(a.revision) || 0) || String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')));
  return {
    method: valid[0]?.methods.find(method => method.provider === 'stripe' && method.type === 'gateway'),
    owner: stripeOwner('admin', user.uid),
  };
}

async function checkStripeGateway(method, db, owner, fetcher) {
  const base = { id: 'stripe', name: method.name || 'Stripe', kind: 'Payment gateway', mode: 'unknown', status: 'unverified', detail: 'Provider credentials or environment are not configured.', latencyMs: null };
  if (!method.enabled) return { ...base, status: 'disabled', detail: 'Disabled in payment settings.' };
  let credentials;
  try { credentials = await readStripeCredentials(db, owner); }
  catch { return { ...base, status: 'error', detail: 'Gateway configuration could not be read.' }; }
  const secretKey = String(credentials?.secretKey || '').trim();
  if (!secretKey) return base;
  base.mode = credentials.mode || 'sandbox';
  if (!['sandbox', 'live'].includes(base.mode)) return base;
  const start = performance.now();
  try {
    const response = await fetcher('https://api.stripe.com/v1/balance', { headers: { Authorization: `Bearer ${secretKey}` }, redirect: 'error', signal: AbortSignal.timeout(8000) });
    const payload = await response.json().catch(() => ({}));
    const latencyMs = Math.round(performance.now() - start);
    if (!response.ok) return { ...base, status: 'error', detail: `Provider check failed (HTTP ${response.status}).`, latencyMs };
    if (payload?.object !== 'balance' || typeof payload.livemode !== 'boolean') return { ...base, detail: 'Stripe did not confirm these credentials.', latencyMs };
    const mode = payload.livemode ? 'live' : 'sandbox';
    if (mode !== base.mode) return { ...base, mode, status: 'error', detail: `These keys belong to Stripe ${payload.livemode ? 'Live' : 'Test'} mode. Switch the mode to ${payload.livemode ? 'Live' : 'Sandbox'}.`, latencyMs };
    return { ...base, mode, status: 'healthy', detail: 'Provider authentication verified. Payment delivery is not tested.', latencyMs };
  } catch { return { ...base, status: 'unreachable', detail: 'The provider check timed out or could not connect.' }; }
}

async function checkGateway(method, config, fetcher) {
  const base = { id: method.provider, name: method.name || method.provider, kind: 'Payment gateway', mode: config?.credentials?.mode ?? 'unknown', status: 'unverified', detail: 'No provider availability probe is configured.', latencyMs: null };
  if (!method.enabled) return { ...base, status: 'disabled', detail: 'Disabled in payment settings.' };
  const credentials = config?.credentials ?? {};
  let url, options;
  if (method.provider === 'paypal' && credentials.clientId && credentials.clientSecret && ['live', 'sandbox'].includes(credentials.mode)) {
    url = `https://api-m.${credentials.mode === 'sandbox' ? 'sandbox.' : ''}paypal.com/v1/oauth2/token`;
    options = { method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${credentials.clientId}:${credentials.clientSecret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' };
  } else if (method.provider === 'paymob' && credentials.secretKey) {
    const baseUrl = resolvePaymobBaseUrl(credentials);
    const integrationIds = resolvePaymobIntegrationIds(credentials, 'any');
    if (isPaymobIntentionKey(credentials.secretKey) && integrationIds.length > 0) {
      url = `${baseUrl}/v1/intention/`;
      options = {
        method: 'POST',
        headers: { Authorization: `Token ${credentials.secretKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: 100,
          currency: 'EGP',
          payment_methods: [integrationIds[0]],
          items: [{ name: 'Health Check', amount: 100, description: 'Gateway check', quantity: 1 }],
          billing_data: { apartment: 'NA', first_name: 'Health', last_name: 'Check', street: 'NA', building: 'NA', phone_number: '+201000000000', city: 'Cairo', country: 'EG', email: 'verify@upklick.net', floor: 'NA', state: 'NA', shipping_method: 'NA', postal_code: 'NA' },
        }),
      };
    } else if (!isPaymobIntentionKey(credentials.secretKey)) {
      url = `${baseUrl}/api/auth/tokens`;
      options = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ api_key: credentials.secretKey }) };
    } else {
      return { ...base, detail: 'Provider credentials or environment are not configured.' };
    }
  } else return { ...base, detail: ['stripe', 'paypal', 'paymob'].includes(method.provider) ? 'Provider credentials or environment are not configured.' : `Saved connection state: ${String(method.status ?? 'Unknown')}. Availability is unverified.` };
  const start = performance.now();
  try {
    const response = await fetcher(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(8000) });
    const payload = await response.json();
    const verified = response.ok && (
      method.provider === 'stripe'
        ? payload?.object === 'balance'
        : method.provider === 'paymob'
          ? Boolean(payload?.client_secret || typeof payload?.token === 'string')
          : typeof payload?.access_token === 'string'
    );
    const mode = method.provider === 'stripe' && typeof payload?.livemode === 'boolean' ? payload.livemode ? 'live' : 'sandbox' : base.mode;
    return { ...base, mode, status: verified ? 'healthy' : 'error', detail: verified ? 'Provider authentication verified. Payment delivery is not tested.' : `Provider check failed (HTTP ${response.status}).`, latencyMs: Math.round(performance.now() - start) };
  } catch { return { ...base, status: 'unreachable', detail: 'The provider check timed out or could not connect.', latencyMs: null }; }
}

export async function adminDashboardStatusRequest(request, { actor, db, apiBase, fetcher = fetch }) {
  const user = await actor(request);
  if (!['ADMIN', 'SUPER_ADMIN'].includes(user.role)) throw new HttpsError('permission-denied', 'Administrator access is required.');
  const start = performance.now();
  const paymentDoc = await db.doc('settings/paymentMethods').get();
  const firestoreLatency = Math.round(performance.now() - start);
  const services = [
    { id: 'firestore', name: 'Cloud Data Sync', kind: 'Infrastructure', status: 'healthy', mode: 'server', latencyMs: firestoreLatency, detail: 'Server read completed.' },
    { id: 'functions', name: 'Backend Services', kind: 'Backend', status: 'healthy', mode: 'server', latencyMs: null, detail: 'Authenticated dashboard callable completed.' },
  ];
  const apiStart = performance.now();
  const apiCheck = (async () => {
    try {
      const response = await fetcher(`${apiBase.replace(/\/$/, '')}/api/v1/health`, { redirect: 'error', signal: AbortSignal.timeout(8000) });
      const payload = await response.json();
      const status = String(payload?.data?.status ?? payload?.status ?? '').toLowerCase();
      const failed = payload?.success === false || /^(error|failed|down|degraded|unhealthy)$/.test(status);
      const verified = response.ok && !failed && (payload?.success === true || /^(ok|healthy|up|operational|ready)$/.test(status));
      return { id: 'gos-api', name: 'GOS API', kind: 'Backend gateway', status: !response.ok || failed ? 'error' : verified ? 'healthy' : 'unverified', mode: 'server', latencyMs: Math.round(performance.now() - apiStart), detail: !response.ok || failed ? `Health endpoint reported a failure (HTTP ${response.status}).` : verified ? 'Health endpoint responded successfully.' : 'The endpoint responded without a recognized health signal.' };
    } catch { return { id: 'gos-api', name: 'GOS API', kind: 'Backend gateway', status: 'unreachable', mode: 'server', latencyMs: null, detail: 'The API health endpoint could not be reached.' }; }
  })();
  const stripe = await dashboardStripeSettings(db, user);
  const methods = Array.isArray(paymentDoc.data()?.methods) ? paymentDoc.data().methods.filter(m => m.type === 'gateway') : [];
  const stripeIndex = methods.findIndex(method => method.provider === 'stripe');
  if (stripeIndex >= 0) methods.splice(stripeIndex, 1, ...(stripe.method ? [stripe.method] : []));
  else if (stripe.method) methods.push(stripe.method);
  const gateways = await Promise.all(methods.map(async method => {
    if (method.provider === 'stripe') return checkStripeGateway(method, db, stripe.owner, fetcher);
    if (!['stripe', 'paypal', 'paymob'].includes(method.provider)) return checkGateway(method, null, fetcher);
    try { return await checkGateway(method, (await db.doc(`paymentGatewayConfigurations/${method.provider}`).get()).data(), fetcher); }
    catch { return { id: method.provider, name: method.name || method.provider, kind: 'Payment gateway', status: 'error', mode: 'unknown', latencyMs: null, detail: 'Gateway configuration could not be read.' }; }
  }));
  return { checkedAt: new Date().toISOString(), services: [...services, await apiCheck], gateways };
}
