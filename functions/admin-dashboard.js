import { HttpsError } from 'firebase-functions/v2/https';
import {
  isPaymobIntentionKey,
  paymobCredentialPaths,
  paymobOwner,
  resolvePaymobBaseUrl,
  resolvePaymobIntegrationIds,
} from './paymob-gateway.js';
import { readStripeCredentials, stripeOwner } from './stripe-gateway.js';

function resolveAdminScopeIds(user) {
  const tenantId = user.tenantId && user.tenantId !== 'platform' ? user.tenantId : user.uid;
  const bareId = String(tenantId || user.uid || '').replace(/^workspace-/, '');
  const workspaceId = bareId ? `workspace-${bareId}` : '';
  const secondaryId =
    user.uid !== tenantId
      ? user.uid
      : tenantId.startsWith('workspace-')
        ? bareId
        : workspaceId;
  const candidateIds = [...new Set([tenantId, secondaryId, user.uid, bareId, workspaceId].filter(Boolean))];
  return { tenantId, secondaryId, bareId, workspaceId, candidateIds };
}

async function safeGetDocData(db, path) {
  try {
    const snap = await db.doc(path).get();
    return snap?.data?.();
  } catch {
    return undefined;
  }
}

// Match the payment settings scope and its revision-based projection selection.
async function dashboardAdminPaymentSettings(db, user) {
  // /admin/payments-gateways explicitly uses scope="admin", including for super-admins.
  const { tenantId, secondaryId } = resolveAdminScopeIds(user);
  const paths = [...new Set([tenantId, secondaryId].filter(Boolean))].flatMap(id => [
    `settings/paymentMethods_admin_${id}`,
    `tenants/${id}/paymentMethods/config`,
  ]);
  const settings = await Promise.all(paths.map(async path => (await db.doc(path).get()).data()));
  const valid = settings.filter(item => Array.isArray(item?.methods));
  valid.sort(
    (a, b) =>
      (Number(b.revision) || 0) - (Number(a.revision) || 0) ||
      String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')),
  );
  return {
    hasScopedDoc: valid.length > 0,
    methods: valid[0]?.methods ?? [],
    stripeOwner: stripeOwner('admin', user.uid),
    paymobOwner: paymobOwner('admin', user.uid),
  };
}

async function readGatewayConfiguration(db, provider, user, pmOwner) {
  const { candidateIds } = resolveAdminScopeIds(user);
  const scopedPaths =
    provider === 'paymob'
      ? [...paymobCredentialPaths(pmOwner), `paymentGatewayConfigurations/${provider}`]
      : [
          ...candidateIds.map(id => `paymentGatewayConfigurations/admin_${id}_${provider}`),
          ...candidateIds.map(id => `workspaces/${id}/privateIntegrations/paymentGateway_${provider}`),
          ...candidateIds.map(id => `tenants/${id}/integrations/paymentGateway_${provider}`),
          `paymentGatewayConfigurations/${provider}`,
        ];
  for (const path of [...new Set(scopedPaths)]) {
    const data = (await db.doc(path).get()).data();
    if (data?.credentials && Object.keys(data.credentials).length > 0) {
      return data;
    }
  }
  return undefined;
}

async function checkStripeGateway(method, db, owner, fetcher) {
  const base = {
    id: 'stripe',
    name: method.name || 'Stripe',
    kind: 'Payment gateway',
    category: 'payment',
    mode: 'unknown',
    status: 'unverified',
    detail: 'Provider credentials or environment are not configured.',
    latencyMs: null,
  };
  if (!method.enabled) return { ...base, status: 'disabled', detail: 'Disabled in payment settings.' };
  let credentials;
  try {
    credentials = await readStripeCredentials(db, owner);
  } catch {
    return { ...base, status: 'error', detail: 'Gateway configuration could not be read.' };
  }
  const secretKey = String(credentials?.secretKey || '').trim();
  if (!secretKey) return base;
  base.mode = credentials.mode || 'sandbox';
  if (!['sandbox', 'live'].includes(base.mode)) return base;
  const start = performance.now();
  try {
    const response = await fetcher('https://api.stripe.com/v1/balance', {
      headers: { Authorization: `Bearer ${secretKey}` },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    const payload = await response.json().catch(() => ({}));
    const latencyMs = Math.round(performance.now() - start);
    if (!response.ok) {
      return { ...base, status: 'error', detail: `Provider check failed (HTTP ${response.status}).`, latencyMs };
    }
    if (payload?.object !== 'balance' || typeof payload.livemode !== 'boolean') {
      return { ...base, detail: 'Stripe did not confirm these credentials.', latencyMs };
    }
    const mode = payload.livemode ? 'live' : 'sandbox';
    if (mode !== base.mode) {
      return {
        ...base,
        mode,
        status: 'error',
        detail: `These keys belong to Stripe ${payload.livemode ? 'Live' : 'Test'} mode. Switch the mode to ${payload.livemode ? 'Live' : 'Sandbox'}.`,
        latencyMs,
      };
    }
    return {
      ...base,
      mode,
      status: 'healthy',
      detail: 'Provider authentication verified. Payment delivery is not tested.',
      latencyMs,
    };
  } catch {
    return { ...base, status: 'unreachable', detail: 'The provider check timed out or could not connect.' };
  }
}

async function checkGateway(method, config, fetcher) {
  const base = {
    id: method.provider,
    name: method.name || method.provider,
    kind: 'Payment gateway',
    category: 'payment',
    mode: config?.credentials?.mode ?? 'unknown',
    status: 'unverified',
    detail: 'No provider availability probe is configured.',
    latencyMs: null,
  };
  if (!method.enabled) return { ...base, status: 'disabled', detail: 'Disabled in payment settings.' };
  const credentials = config?.credentials ?? {};
  let url;
  let options;
  if (
    method.provider === 'paypal' &&
    credentials.clientId &&
    credentials.clientSecret &&
    ['live', 'sandbox'].includes(credentials.mode)
  ) {
    url = `https://api-m.${credentials.mode === 'sandbox' ? 'sandbox.' : ''}paypal.com/v1/oauth2/token`;
    options = {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${credentials.clientId}:${credentials.clientSecret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    };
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
          billing_data: {
            apartment: 'NA',
            first_name: 'Health',
            last_name: 'Check',
            street: 'NA',
            building: 'NA',
            phone_number: '+201000000000',
            city: 'Cairo',
            country: 'EG',
            email: 'verify@upklick.net',
            floor: 'NA',
            state: 'NA',
            shipping_method: 'NA',
            postal_code: 'NA',
          },
        }),
      };
    } else if (!isPaymobIntentionKey(credentials.secretKey)) {
      url = `${baseUrl}/api/auth/tokens`;
      options = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: credentials.secretKey }),
      };
    } else {
      return { ...base, detail: 'Provider credentials or environment are not configured.' };
    }
  } else {
    return {
      ...base,
      detail: ['stripe', 'paypal', 'paymob'].includes(method.provider)
        ? 'Provider credentials or environment are not configured.'
        : `Saved connection state: ${String(method.status ?? 'Unknown')}. Availability is unverified.`,
    };
  }
  const start = performance.now();
  try {
    const response = await fetcher(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(8000) });
    const payload = await response.json();
    const verified =
      response.ok &&
      (method.provider === 'stripe'
        ? payload?.object === 'balance'
        : method.provider === 'paymob'
          ? Boolean(payload?.client_secret || typeof payload?.token === 'string')
          : typeof payload?.access_token === 'string');
    const mode =
      method.provider === 'stripe' && typeof payload?.livemode === 'boolean'
        ? payload.livemode
          ? 'live'
          : 'sandbox'
        : base.mode;
    return {
      ...base,
      mode,
      status: verified ? 'healthy' : 'error',
      detail: verified
        ? 'Provider authentication verified. Payment delivery is not tested.'
        : `Provider check failed (HTTP ${response.status}).`,
      latencyMs: Math.round(performance.now() - start),
    };
  } catch {
    return {
      ...base,
      status: 'unreachable',
      detail: 'The provider check timed out or could not connect.',
      latencyMs: null,
    };
  }
}

function checkManualPaymentMethod(method) {
  const cleanName = method.name || method.provider || 'Manual payment';
  const hasAccount = Boolean(String(method.account || '').trim());
  if (!method.enabled) {
    return {
      id: `manual-${method.provider}`,
      name: cleanName,
      kind: 'Manual payment method',
      category: 'payment',
      mode: 'manual',
      status: 'disabled',
      detail: 'Disabled in payment settings.',
      latencyMs: null,
    };
  }
  return {
    id: `manual-${method.provider}`,
    name: cleanName,
    kind: 'Manual payment method',
    category: 'payment',
    mode: 'manual',
    status: hasAccount ? 'healthy' : 'unverified',
    detail: hasAccount
      ? 'Manual payment method configured and active.'
      : 'Account reference details are missing.',
    latencyMs: null,
  };
}

function normalizeIntegrationStatus(raw) {
  const s = String(raw?.status ?? '').trim().toLowerCase();
  if (raw?.enabled === false || s === 'disabled' || s === 'paused') return 'disabled';
  if (/^(error|failed|rejected|invalid|expired)$/.test(s)) return 'error';
  if (/^(connected|active|healthy|operational|verified)$/.test(s)) return 'healthy';
  if (/^(needs attention|warning|pending)$/.test(s)) return 'unverified';
  return 'not_configured';
}

async function collectAdminConnections({ request, db, user, apiBase, fetcher }) {
  const { candidateIds } = resolveAdminScopeIds(user);
  const connections = [];

  // 1. Live Meta & AI Channels probe when an authenticated Bearer header is available
  let liveChannels = null;
  let channelsLatency = null;
  const authHeader = request?.rawRequest?.headers?.authorization;
  if (typeof authHeader === 'string' && /^Bearer\s+\S+/i.test(authHeader) && apiBase) {
    const chStart = performance.now();
    try {
      const chRes = await fetcher(`${apiBase.replace(/\/$/, '')}/api/v1/ai/channels`, {
        headers: { Authorization: authHeader, Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(6000),
      });
      channelsLatency = Math.round(performance.now() - chStart);
      if (chRes.ok) {
        const chPayload = await chRes.json().catch(() => null);
        const rawList = chPayload?.data?.channels ?? chPayload?.channels;
        if (Array.isArray(rawList)) {
          liveChannels = rawList;
        } else if (rawList && typeof rawList === 'object') {
          liveChannels = Object.entries(rawList).map(([channel, enabled]) => ({
            channel,
            status: enabled ? 'connected' : 'idle',
            enabled: Boolean(enabled),
          }));
        }
      }
    } catch {
      liveChannels = null;
    }
  }

  // 2. Read saved integrations & preferences in Firestore for the Admin account
  const savedSettingsDoc = await safeGetDocData(db, `users/${user.uid}/preferences/settings`);
  const savedIntMap = { ...(savedSettingsDoc?.value?.integrations ?? {}) };
  for (const scopeId of candidateIds) {
    for (const providerKey of ['meta', 'instagram', 'whatsapp', 'gmail', 'google-calendar', 'email']) {
      const docData = await safeGetDocData(db, `tenants/${scopeId}/integrations/${providerKey}`);
      if (docData && typeof docData === 'object') {
        savedIntMap[providerKey] = { ...(savedIntMap[providerKey] ?? {}), ...docData };
      }
    }
  }

  // Meta Channels: Messenger, Instagram, WhatsApp Business
  const metaSpecs = [
    { id: 'meta-messenger', channel: 'messenger', savedKey: 'meta', name: 'Meta — Facebook Messenger', kind: 'Meta channel' },
    { id: 'meta-instagram', channel: 'instagram', savedKey: 'instagram', name: 'Meta — Instagram', kind: 'Meta channel' },
    { id: 'meta-whatsapp', channel: 'whatsapp', savedKey: 'whatsapp', name: 'Meta — WhatsApp Business', kind: 'Meta channel' },
  ];

  for (const spec of metaSpecs) {
    const live = Array.isArray(liveChannels)
      ? liveChannels.find(c => String(c?.channel || '').toLowerCase() === spec.channel)
      : null;
    const fallbackSaved =
      savedIntMap[spec.savedKey] ?? (spec.channel === 'instagram' ? savedIntMap.meta : undefined);

    if (live) {
      const connected = live.status === 'connected' && Boolean(live.external_id || live.name || (Array.isArray(live.pages) && live.pages.length > 0));
      const pageCount = Array.isArray(live.pages) ? live.pages.length : 0;
      connections.push({
        id: spec.id,
        name: spec.name,
        kind: spec.kind,
        category: 'connection',
        mode: live.method ? String(live.method) : 'oauth',
        status: connected ? 'healthy' : 'not_configured',
        detail: connected
          ? pageCount > 1
            ? `Connected (${pageCount} linked accounts/pages).`
            : live.name
              ? `Connected (${String(live.name)}).`
              : 'Channel connected and active.'
          : 'Not connected yet.',
        latencyMs: channelsLatency,
      });
    } else if (fallbackSaved) {
      const st = normalizeIntegrationStatus(fallbackSaved);
      connections.push({
        id: spec.id,
        name: spec.name,
        kind: spec.kind,
        category: 'connection',
        mode: 'cloud',
        status: st,
        detail:
          st === 'healthy'
            ? fallbackSaved.account
              ? `Connected (${String(fallbackSaved.account)}).`
              : 'Channel connected in workspace settings.'
            : st === 'disabled'
              ? 'Paused in integration settings.'
              : st === 'error'
                ? 'Connection requires re-authorization.'
                : 'Not connected yet.',
        latencyMs: null,
      });
    } else {
      connections.push({
        id: spec.id,
        name: spec.name,
        kind: spec.kind,
        category: 'connection',
        mode: 'oauth',
        status: 'not_configured',
        detail: 'Not connected yet.',
        latencyMs: channelsLatency,
      });
    }
  }

  // Gmail & Google Calendar workspace integrations
  for (const [key, label, kindLabel] of [
    ['gmail', 'Gmail / Google Workspace', 'Email integration'],
    ['google-calendar', 'Google Calendar', 'Calendar sync'],
  ]) {
    const raw = savedIntMap[key];
    const st = raw ? normalizeIntegrationStatus(raw) : 'not_configured';
    connections.push({
      id: `integration-${key}`,
      name: label,
      kind: kindLabel,
      category: 'connection',
      mode: 'oauth',
      status: st,
      detail:
        st === 'healthy'
          ? raw?.account
            ? `Connected (${String(raw.account)}).`
            : 'Integration connected and active.'
          : st === 'disabled'
            ? 'Paused in integration settings.'
            : st === 'error'
              ? 'Integration reported a sync error.'
              : 'Not connected yet.',
      latencyMs: null,
    });
  }

  // Meta Pixel, GA4 & Marketing Webhook Tracking
  let trackingDoc = null;
  for (const scopeId of candidateIds) {
    const t = await safeGetDocData(db, `tenants/${scopeId}/preferences/marketingTracking`);
    if (t && (t.metaId || t.googleId || t.webhookUrl || t.enabled)) {
      trackingDoc = t;
      break;
    }
  }
  if (!trackingDoc && user.role === 'SUPER_ADMIN') {
    const globalTracking = await safeGetDocData(db, 'settings/marketingTracking');
    if (globalTracking && (globalTracking.metaId || globalTracking.googleId || globalTracking.webhookUrl || globalTracking.enabled)) {
      trackingDoc = globalTracking;
    }
  }
  if (trackingDoc && (trackingDoc.metaId || trackingDoc.googleId || trackingDoc.webhookUrl)) {
    const parts = [
      trackingDoc.metaId ? 'Meta Pixel' : '',
      trackingDoc.googleId ? 'Google Analytics (GA4)' : '',
      trackingDoc.webhookUrl ? 'Webhook' : '',
    ].filter(Boolean);
    connections.push({
      id: 'marketing-tracking',
      name: 'Meta Pixel & Marketing Tracking',
      kind: 'Marketing & Webhooks',
      category: 'connection',
      mode: 'cloud',
      status: trackingDoc.enabled !== false ? 'healthy' : 'disabled',
      detail:
        trackingDoc.enabled !== false
          ? `Active (${parts.join(' · ')}).`
          : `Configured (${parts.join(' · ')}) · Currently paused.`,
      latencyMs: null,
    });
  } else {
    connections.push({
      id: 'marketing-tracking',
      name: 'Meta Pixel & Marketing Tracking',
      kind: 'Marketing & Webhooks',
      category: 'connection',
      mode: 'cloud',
      status: 'not_configured',
      detail: 'No Meta Pixel, GA4, or marketing webhook configured.',
      latencyMs: null,
    });
  }

  // Platform Email (SMTP) — strictly scoped per Admin unless SUPER_ADMIN
  const smtpDocPath = user.role === 'SUPER_ADMIN' ? 'settings/adminGeneral' : `settings/adminGeneral_${user.uid}`;
  const adminGeneral = await safeGetDocData(db, smtpDocPath);
  const smtpValues = adminGeneral?.values ?? adminGeneral;
  if (smtpValues?.smtpHost) {
    connections.push({
      id: 'platform-smtp',
      name: 'Platform Email (SMTP)',
      kind: 'Email delivery',
      category: 'connection',
      mode: 'server',
      status: smtpValues.senderEmail ? 'healthy' : 'unverified',
      detail: smtpValues.senderEmail
        ? `Configured (${String(smtpValues.smtpHost)}).`
        : 'SMTP host saved without sender address.',
      latencyMs: null,
    });
  }

  return connections;
}

export async function adminDashboardStatusRequest(request, { actor, db, apiBase, fetcher = fetch }) {
  const user = await actor(request);
  if (!['ADMIN', 'SUPER_ADMIN'].includes(user.role)) {
    throw new HttpsError('permission-denied', 'Administrator access is required.');
  }
  const start = performance.now();
  const paymentDoc = await db.doc('settings/paymentMethods').get();
  const firestoreLatency = Math.round(performance.now() - start);
  const services = [
    {
      id: 'firestore',
      name: 'Cloud Data Sync',
      kind: 'Infrastructure',
      category: 'service',
      status: 'healthy',
      mode: 'server',
      latencyMs: firestoreLatency,
      detail: 'Server read completed.',
    },
    {
      id: 'functions',
      name: 'Backend Services',
      kind: 'Backend',
      category: 'service',
      status: 'healthy',
      mode: 'server',
      latencyMs: null,
      detail: 'Authenticated dashboard callable completed.',
    },
  ];
  const apiStart = performance.now();
  const apiCheck = (async () => {
    try {
      const response = await fetcher(`${apiBase.replace(/\/$/, '')}/api/v1/health`, {
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      const payload = await response.json();
      const status = String(payload?.data?.status ?? payload?.status ?? '').toLowerCase();
      const failed = payload?.success === false || /^(error|failed|down|degraded|unhealthy)$/.test(status);
      const verified =
        response.ok && !failed && (payload?.success === true || /^(ok|healthy|up|operational|ready)$/.test(status));
      return {
        id: 'gos-api',
        name: 'GOS API',
        kind: 'Backend gateway',
        category: 'service',
        status: !response.ok || failed ? 'error' : verified ? 'healthy' : 'unverified',
        mode: 'server',
        latencyMs: Math.round(performance.now() - apiStart),
        detail:
          !response.ok || failed
            ? `Health endpoint reported a failure (HTTP ${response.status}).`
            : verified
              ? 'Health endpoint responded successfully.'
              : 'The endpoint responded without a recognized health signal.',
      };
    } catch {
      return {
        id: 'gos-api',
        name: 'GOS API',
        kind: 'Backend gateway',
        category: 'service',
        status: 'unreachable',
        mode: 'server',
        latencyMs: null,
        detail: 'The API health endpoint could not be reached.',
      };
    }
  })();

  const isSuper = user.role === 'SUPER_ADMIN';
  const scopedPayments = await dashboardAdminPaymentSettings(db, user);
  const fallbackMethods = Array.isArray(paymentDoc.data()?.methods) ? paymentDoc.data().methods : [];
  const effectiveMethods = scopedPayments.hasScopedDoc
    ? scopedPayments.methods
    : isSuper
      ? fallbackMethods
      : [];

  // Preserve exact Stripe override semantics when SUPER_ADMIN fallback settings/paymentMethods was used
  const gatewayMethods = effectiveMethods.filter(m => m && m.type === 'gateway');
  if (!scopedPayments.hasScopedDoc && isSuper) {
    const stripeScoped = scopedPayments.methods.find(m => m.provider === 'stripe' && m.type === 'gateway');
    const stripeIdx = gatewayMethods.findIndex(m => m.provider === 'stripe');
    if (stripeIdx >= 0) gatewayMethods.splice(stripeIdx, 1, ...(stripeScoped ? [stripeScoped] : []));
    else if (stripeScoped) gatewayMethods.push(stripeScoped);
  }

  const manualMethods = effectiveMethods.filter(m => m && m.type === 'manual');

  const [resolvedApiCheck, gateways, connections] = await Promise.all([
    apiCheck,
    Promise.all(
      gatewayMethods.map(async method => {
        if (method.provider === 'stripe') {
          return checkStripeGateway(method, db, scopedPayments.stripeOwner, fetcher);
        }
        if (!['stripe', 'paypal', 'paymob'].includes(method.provider)) {
          return checkGateway(method, null, fetcher);
        }
        try {
          const cfg = await readGatewayConfiguration(db, method.provider, user, scopedPayments.paymobOwner);
          return await checkGateway(method, cfg, fetcher);
        } catch {
          return {
            id: method.provider,
            name: method.name || method.provider,
            kind: 'Payment gateway',
            category: 'payment',
            status: 'error',
            mode: 'unknown',
            latencyMs: null,
            detail: 'Gateway configuration could not be read.',
          };
        }
      }),
    ),
    collectAdminConnections({ request, db, user, apiBase, fetcher }),
  ]);

  const paymentMethods = manualMethods.map(checkManualPaymentMethod);

  return {
    checkedAt: new Date().toISOString(),
    services: [...services, resolvedApiCheck],
    gateways,
    paymentMethods,
    connections,
  };
}
