import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { httpsCallable, getFunctions } from 'firebase/functions';
import { firebaseApp, primaryAuth, primaryDb, backendError } from './firebase';
import { gosRequest } from './gosApi';
import { testPaymobConnection, readPaymobPublicConfig } from './paymobService';
import type { RootState } from '../store';

export type DashboardHealthStatus =
  | 'healthy'
  | 'error'
  | 'unreachable'
  | 'disabled'
  | 'unverified'
  | 'not_configured';

export type DashboardHealthCategory = 'service' | 'payment' | 'connection';

export type DashboardHealthItem = {
  id: string;
  name: string;
  kind: string;
  category?: DashboardHealthCategory;
  status: DashboardHealthStatus;
  mode: string;
  detail: string;
  latencyMs: number | null;
  manageTo?: string;
};

export type DashboardHealth = {
  checkedAt: string;
  services: DashboardHealthItem[];
  gateways: DashboardHealthItem[];
  paymentMethods?: DashboardHealthItem[];
  connections?: DashboardHealthItem[];
};

const functions = getFunctions(
  firebaseApp,
  import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || 'us-central1',
);
const checkStatus = httpsCallable<undefined, DashboardHealth>(functions, 'adminDashboardStatus', {
  timeout: 30000,
});
const healthCache = new Map<string, { data: DashboardHealth; fetchedAt: number }>();
const healthRequests = new Map<string, Promise<DashboardHealth>>();

type RawChannelRow = {
  channel?: string;
  status?: string;
  enabled?: boolean;
  name?: string | null;
  external_id?: string | null;
  method?: string;
  pages?: Array<{ id?: string; name?: string | null; external_id?: string }>;
};

function normalizeSavedIntegrationStatus(raw: Record<string, unknown> | undefined): DashboardHealthStatus {
  if (!raw) return 'not_configured';
  const statusStr = String(raw.status ?? '').trim().toLowerCase().replace(/_/g, ' ');
  const hasCredential = Boolean(String(raw.account ?? raw.configuration ?? raw.webhookUrl ?? raw.external_id ?? '').trim());
  if (raw.enabled === false || statusStr === 'disabled' || statusStr === 'paused' || statusStr === 'not connected' || statusStr === 'disconnected') {
    return 'not_configured';
  }
  if (/^(error|failed|rejected|invalid|expired)$/.test(statusStr) && hasCredential) return 'error';
  if (statusStr === 'connected' && hasCredential) return 'healthy';
  return 'not_configured';
}

async function safeDocData(segments: [string, ...string[]]): Promise<Record<string, any> | null> {
  try {
    const snap = await getDoc(doc(primaryDb, ...segments));
    return snap.exists() ? (snap.data() as Record<string, any>) : null;
  } catch {
    return null;
  }
}

async function probeLiveAdminSupplements(
  uid: string,
  userTenantId: string | undefined,
  existingGatewayIds: Set<string>,
  isSuperAdmin = false,
): Promise<{
  extraGateways: DashboardHealthItem[];
  paymentMethods: DashboardHealthItem[];
  connections: DashboardHealthItem[];
}> {
  const ownTenant = userTenantId && userTenantId !== 'platform' ? userTenantId : uid;
  const bareId = ownTenant.replace(/^workspace-/, '');
  const wsId = bareId ? `workspace-${bareId}` : '';
  const candidateIds = [...new Set([ownTenant, uid, bareId, wsId].filter(Boolean))];

  // 1. Read Admin-scoped payment methods from Firestore
  const paymentSnapshots = await Promise.all(
    candidateIds.flatMap(id => [
      safeDocData(['settings', `paymentMethods_admin_${id}`]),
      safeDocData(['tenants', id, 'paymentMethods', 'config']),
    ]),
  );
  const validPaymentDocs = paymentSnapshots.filter(
    (d): d is Record<string, any> => Boolean(d && Array.isArray(d.methods)),
  );
  validPaymentDocs.sort(
    (a, b) =>
      (Number(b.revision) || 0) - (Number(a.revision) || 0) ||
      String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')),
  );
  const scopedMethods: Array<Record<string, any>> = validPaymentDocs[0]?.methods ?? [];

  const extraGateways: DashboardHealthItem[] = [];
  const paymentMethods: DashboardHealthItem[] = [];

  for (const m of scopedMethods) {
    if (!m || typeof m !== 'object') continue;
    const provider = String(m.provider || m.id || '').trim().toLowerCase();
    const displayName = String(m.name || provider || 'Payment method');
    if (m.type === 'gateway') {
      if (existingGatewayIds.has(provider)) continue;
      if (!m.enabled) {
        extraGateways.push({
          id: provider,
          name: displayName,
          kind: 'Payment gateway',
          category: 'payment',
          mode: 'unknown',
          status: 'disabled',
          detail: 'Disabled in payment settings.',
          latencyMs: null,
          manageTo: '/admin/payments-gateways',
        });
      } else if (provider === 'paymob') {
        const pmStart = performance.now();
        try {
          const res = await testPaymobConnection({ scope: 'admin', tenantId: uid });
          const latencyMs = Math.round(performance.now() - pmStart);
          extraGateways.push({
            id: 'paymob',
            name: displayName || 'Paymob',
            kind: 'Payment gateway',
            category: 'payment',
            mode: res.livemode ? 'live' : 'sandbox',
            status: res.ok ? 'healthy' : 'error',
            detail: res.ok
              ? 'Provider authentication verified. Payment delivery is not tested.'
              : 'Provider check failed.',
            latencyMs,
            manageTo: '/admin/payments-gateways',
          });
        } catch {
          const pubCfg = await readPaymobPublicConfig('admin', uid).catch(() => null);
          extraGateways.push({
            id: 'paymob',
            name: displayName || 'Paymob',
            kind: 'Payment gateway',
            category: 'payment',
            mode: pubCfg?.mode ?? 'unknown',
            status: pubCfg?.publicKey ? 'unverified' : 'error',
            detail: pubCfg?.publicKey
              ? 'Gateway configured. Re-verify credentials in Payment Methods.'
              : 'Provider credentials or environment are not configured.',
            latencyMs: Math.round(performance.now() - pmStart),
            manageTo: '/admin/payments-gateways',
          });
        }
      } else {
        extraGateways.push({
          id: provider,
          name: displayName,
          kind: 'Payment gateway',
          category: 'payment',
          mode: 'unknown',
          status: m.status === 'Connected' ? 'healthy' : 'unverified',
          detail:
            m.status === 'Connected'
              ? 'Gateway connected in payment settings.'
              : 'Gateway saved in payment settings. Live availability is unverified.',
          latencyMs: null,
          manageTo: '/admin/payments-gateways',
        });
      }
    } else if (m.type === 'manual') {
      const hasAccount = Boolean(String(m.account || '').trim());
      paymentMethods.push({
        id: `manual-${provider}`,
        name: displayName,
        kind: 'Manual payment method',
        category: 'payment',
        mode: 'manual',
        status: !m.enabled ? 'disabled' : hasAccount ? 'healthy' : 'unverified',
        detail: !m.enabled
          ? 'Disabled in payment settings.'
          : hasAccount
            ? 'Manual payment method configured and active.'
            : 'Account reference details are missing.',
        latencyMs: null,
        manageTo: '/admin/payments-gateways',
      });
    }
  }

  // 2. Live Meta Channels probe via authenticated GOS API (/ai/channels) + Firestore integrations
  let liveChannels: RawChannelRow[] | null = null;
  let channelsLatency: number | null = null;
  let channelsFetchFailed = false;
  const chStart = performance.now();
  try {
    const chResp = await gosRequest<{ channels?: RawChannelRow[] | Record<string, boolean> }>(
      '/ai/channels',
      { method: 'GET' },
    );
    channelsLatency = Math.round(performance.now() - chStart);
    if (Array.isArray(chResp?.channels)) {
      liveChannels = chResp.channels;
    } else if (chResp?.channels && typeof chResp.channels === 'object') {
      liveChannels = Object.entries(chResp.channels).map(([channel, enabled]) => ({
        channel,
        status: enabled ? 'connected' : 'idle',
        enabled: Boolean(enabled),
      }));
    }
  } catch {
    channelsFetchFailed = true;
    liveChannels = null;
  }

  // Saved workspace & profile integrations (parallelized across candidate IDs)
  const [savedProfileSettings, ...tenantIntegrationSnaps] = await Promise.all([
    safeDocData(['users', uid, 'preferences', 'settings']),
    ...candidateIds.map(scopeId =>
      getDocs(collection(primaryDb, 'tenants', scopeId, 'integrations')).catch(() => null),
    ),
  ]);
  const savedIntegrationsMap: Record<string, Record<string, any>> = {
    ...(savedProfileSettings?.value?.integrations ?? {}),
  };

  for (const snap of tenantIntegrationSnaps) {
    snap?.docs.forEach(d => {
      if (!d.id.startsWith('paymentGateway_')) {
        savedIntegrationsMap[d.id] = { ...(savedIntegrationsMap[d.id] ?? {}), ...d.data() };
      }
    });
  }

  const connections: DashboardHealthItem[] = [];

  // Meta Channels: Facebook Messenger, Instagram, WhatsApp Business
  const metaSpecs = [
    {
      id: 'meta-messenger',
      channel: 'messenger',
      savedKey: 'meta',
      name: 'Meta — Facebook Messenger',
      kind: 'Meta channel',
    },
    {
      id: 'meta-instagram',
      channel: 'instagram',
      savedKey: 'instagram',
      name: 'Meta — Instagram',
      kind: 'Meta channel',
    },
    {
      id: 'meta-whatsapp',
      channel: 'whatsapp',
      savedKey: 'whatsapp',
      name: 'Meta — WhatsApp Business',
      kind: 'Meta channel',
    },
  ] as const;

  for (const spec of metaSpecs) {
    const liveMatch = liveChannels?.find(
      c => String(c?.channel || '').toLowerCase() === spec.channel,
    );
    const savedFallback =
      savedIntegrationsMap[spec.savedKey] ??
      (spec.channel === 'instagram' ? savedIntegrationsMap.meta : undefined);

    if (liveMatch) {
      const hasLinked = Boolean(liveMatch.external_id || liveMatch.name || (Array.isArray(liveMatch.pages) && liveMatch.pages.length > 0));
      const isConnected = liveMatch.status === 'connected' && hasLinked;
      const pageCount = Array.isArray(liveMatch.pages) ? liveMatch.pages.length : 0;
      connections.push({
        id: spec.id,
        name: spec.name,
        kind: spec.kind,
        category: 'connection',
        mode: liveMatch.method ? String(liveMatch.method) : 'oauth',
        status: isConnected ? 'healthy' : 'not_configured',
        detail: isConnected
          ? pageCount > 1
            ? `Connected (${pageCount} linked accounts/pages).`
            : liveMatch.name
              ? `Connected (${liveMatch.name}).`
              : 'Channel connected and active.'
          : 'Not connected yet.',
        latencyMs: channelsLatency,
        manageTo: '/admin/integrations',
      });
    } else if (savedFallback) {
      const st = normalizeSavedIntegrationStatus(savedFallback);
      connections.push({
        id: spec.id,
        name: spec.name,
        kind: spec.kind,
        category: 'connection',
        mode: 'cloud',
        status: st,
        detail:
          st === 'healthy'
            ? savedFallback.account
              ? `Connected (${String(savedFallback.account)}).`
              : 'Channel connected in workspace settings.'
            : st === 'disabled'
              ? 'Paused in integration settings.'
              : st === 'error'
                ? 'Connection requires re-authorization.'
                : 'Not connected yet.',
        latencyMs: null,
        manageTo: '/admin/integrations',
      });
    } else {
      connections.push({
        id: spec.id,
        name: spec.name,
        kind: spec.kind,
        category: 'connection',
        mode: 'oauth',
        status: channelsFetchFailed ? 'unverified' : 'not_configured',
        detail: channelsFetchFailed
          ? 'Channel status endpoint could not be verified.'
          : 'Not connected yet.',
        latencyMs: null,
        manageTo: '/admin/integrations',
      });
    }
  }

  // Gmail & Google Calendar
  for (const [key, label, kindLabel] of [
    ['gmail', 'Gmail / Google Workspace', 'Email integration'],
    ['google-calendar', 'Google Calendar', 'Calendar sync'],
  ] as const) {
    const raw = savedIntegrationsMap[key];
    const st = normalizeSavedIntegrationStatus(raw);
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
      manageTo: '/admin/integrations',
    });
  }

  // Meta Pixel, GA4 & Marketing Webhook Tracking (strictly per-admin unless SUPER_ADMIN)
  const trackingCandidates = await Promise.all(
    candidateIds.map(scopeId =>
      safeDocData(['tenants', scopeId, 'preferences', 'marketingTracking']),
    ),
  );
  let trackingDoc: Record<string, any> | null =
    trackingCandidates.find(
      (t): t is Record<string, any> =>
        Boolean(t && (t.metaId || t.googleId || t.webhookUrl || t.enabled)),
    ) ?? null;
  if (!trackingDoc && isSuperAdmin) {
    const globalTracking = await safeDocData(['settings', 'marketingTracking']);
    if (
      globalTracking &&
      (globalTracking.metaId ||
        globalTracking.googleId ||
        globalTracking.webhookUrl ||
        globalTracking.enabled)
    ) {
      trackingDoc = globalTracking;
    }
  }
  if (trackingDoc && trackingDoc.enabled !== false && (trackingDoc.metaId || trackingDoc.googleId || trackingDoc.webhookUrl)) {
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
      status: 'healthy',
      detail: `Connected (${parts.join(' · ')}).`,
      latencyMs: null,
      manageTo: '/admin/integrations',
    });
  } else {
    connections.push({
      id: 'marketing-tracking',
      name: 'Meta Pixel & Marketing Tracking',
      kind: 'Marketing & Webhooks',
      category: 'connection',
      mode: 'cloud',
      status: 'not_configured',
      detail: 'Not connected.',
      latencyMs: null,
      manageTo: '/admin/integrations',
    });
  }

  // Platform Email (SMTP) — strictly scoped per Admin
  const adminGeneral = await safeDocData([
    'settings',
    isSuperAdmin ? 'adminGeneral' : `adminGeneral_${uid}`,
  ]);
  const smtpVals = adminGeneral?.values ?? adminGeneral;
  if (smtpVals?.smtpHost) {
    connections.push({
      id: 'platform-smtp',
      name: 'Platform Email (SMTP)',
      kind: 'Email delivery',
      category: 'connection',
      mode: 'server',
      status: smtpVals.senderEmail ? 'healthy' : 'unverified',
      detail: smtpVals.senderEmail
        ? `Configured (${String(smtpVals.smtpHost)}).`
        : 'SMTP host saved without sender address.',
      latencyMs: null,
      manageTo: '/admin/settings',
    });
  }

  // Custom Domains & SSL (parallelized)
  try {
    let activeDomains = 0;
    let pendingDomains = 0;
    const [ownedSnap, ...domSnaps] = await Promise.all([
      getDocs(query(collection(primaryDb, 'domains'), where('ownerUid', '==', uid))).catch(() => null),
      ...candidateIds.slice(0, 2).map(scopeId =>
        getDocs(collection(primaryDb, 'tenants', scopeId, 'domains')).catch(() => null),
      ),
    ]);
    domSnaps.forEach(domSnap => {
      domSnap?.docs.forEach(d => {
        const st = String(d.data()?.status || '').toLowerCase();
        if (/^(active|verified|connected|live)$/.test(st)) activeDomains++;
        else pendingDomains++;
      });
    });
    ownedSnap?.docs.forEach(d => {
      const st = String(d.data()?.status || '').toLowerCase();
      if (/^(active|verified|connected|live|registered)$/.test(st)) activeDomains++;
      else pendingDomains++;
    });

    if (activeDomains > 0 || pendingDomains > 0) {
      connections.push({
        id: 'custom-domains',
        name: 'Custom Domains & SSL',
        kind: 'Domains & SSL',
        category: 'connection',
        mode: 'ssl',
        status: activeDomains > 0 ? 'healthy' : 'unverified',
        detail:
          activeDomains > 0
            ? `${activeDomains} verified domain${activeDomains === 1 ? '' : 's'} active.`
            : `${pendingDomains} domain${pendingDomains === 1 ? '' : 's'} pending DNS/SSL verification.`,
        latencyMs: null,
        manageTo: '/admin/domains',
      });
    } else {
      connections.push({
        id: 'custom-domains',
        name: 'Custom Domains & SSL',
        kind: 'Domains & SSL',
        category: 'connection',
        mode: 'ssl',
        status: 'not_configured',
        detail: 'No custom domains connected yet.',
        latencyMs: null,
        manageTo: '/admin/domains',
      });
    }
  } catch {
    /* Optional domain read skipped */
  }

  // Any extra custom integrations / webhooks stored in tenants/${scope}/integrations
  const knownKeys = new Set([
    'meta',
    'instagram',
    'whatsapp',
    'gmail',
    'google-calendar',
    'email',
  ]);
  for (const [key, raw] of Object.entries(savedIntegrationsMap)) {
    if (knownKeys.has(key) || key.startsWith('paymentGateway_')) continue;
    if (!raw || typeof raw !== 'object') continue;
    const st = normalizeSavedIntegrationStatus(raw);
    if (st === 'not_configured') continue;
    connections.push({
      id: `custom-int-${key}`,
      name: String(raw.name || raw.provider || key),
      kind: String(raw.category || raw.type || 'External integration'),
      category: 'connection',
      mode: 'webhook',
      status: st,
      detail: String(
        raw.account || raw.webhookUrl || raw.endpoint || 'Custom workspace integration.',
      ),
      latencyMs: null,
      manageTo: '/admin/integrations',
    });
  }

  return { extraGateways, paymentMethods, connections };
}

function mergeById(
  primary: DashboardHealthItem[] = [],
  secondary: DashboardHealthItem[] = [],
  defaultCategory: DashboardHealthCategory,
  defaultManageTo?: string,
): DashboardHealthItem[] {
  const map = new Map<string, DashboardHealthItem>();
  for (const item of primary) {
    map.set(item.id, {
      ...item,
      category: item.category ?? defaultCategory,
      manageTo: item.manageTo ?? defaultManageTo,
    });
  }
  for (const item of secondary) {
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, {
        ...item,
        category: item.category ?? defaultCategory,
        manageTo: item.manageTo ?? defaultManageTo,
      });
    } else if (existing.status === 'not_configured' && item.status !== 'not_configured') {
      // Upgrade unconfigured server placeholder when authenticated client probe has live channel state
      map.set(item.id, {
        ...existing,
        ...item,
        category: item.category ?? existing.category ?? defaultCategory,
        manageTo: item.manageTo ?? existing.manageTo ?? defaultManageTo,
      });
    } else if (existing.latencyMs === null && item.latencyMs !== null) {
      map.set(item.id, { ...existing, latencyMs: item.latencyMs });
    }
  }
  return [...map.values()];
}

export function useDashboardHealth(reload: number, deferInitial = false) {
  const { user, role, tenant, impersonation } = useSelector((s: RootState) => s.auth);
  const tenantId = tenant?.id;
  const sessionKey = `${user?.id ?? ''}:${tenantId ?? ''}:${role}:${!!impersonation}`;
  const scope = `${sessionKey}:${reload}`;
  const cached = reload === 0 ? healthCache.get(sessionKey) : undefined;
  const [state, setState] = useState<{
    scope: string;
    data: DashboardHealth | null;
    loading: boolean;
    error: string;
  }>(() => ({
    scope,
    data: cached?.data ?? null,
    loading: !cached,
    error: '',
  }));

  useEffect(() => {
    let active = true;
    let generation = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const prevData = healthCache.get(sessionKey)?.data ?? null;
    const empty = { scope, data: prevData, loading: true, error: '' };
    if (!user || impersonation || !['ADMIN', 'SUPER_ADMIN'].includes(role ?? '')) {
      setState({ scope, data: null, loading: false, error: 'Administrator access is required.' });
      return;
    }
    const freshEntry = reload === 0 ? healthCache.get(sessionKey) : undefined;
    if (freshEntry && Date.now() - freshEntry.fetchedAt < 45000) {
      setState({ scope, data: freshEntry.data, loading: false, error: '' });
    } else {
      setState(empty);
    }
    const stop = () => {
      generation++;
      clearTimeout(timer);
    };
    const unsubscribe = onAuthStateChanged(primaryAuth, account => {
      stop();
      if (account?.uid !== user.id) {
        setState({
          scope,
          data: null,
          loading: false,
          error: 'Waiting for the administrator session.',
        });
        return;
      }
      const session = generation;
      const check = async (preserveExisting = false) => {
        if (!active || generation !== session) return;
        const latest = healthCache.get(sessionKey)?.data ?? null;
        if (!preserveExisting || !latest) {
          setState(prev => ({ scope, data: latest ?? prev.data, loading: true, error: '' }));
        }
        try {
          let request = healthRequests.get(sessionKey);
          if (!request) {
            request = (async () => {
              const result = await checkStatus();
              if (
                !result.data ||
                typeof result.data.checkedAt !== 'string' ||
                !Array.isArray(result.data.services) ||
                !Array.isArray(result.data.gateways)
              ) {
                throw new Error('The backend returned an invalid health report.');
              }
              const isSuper = role === 'SUPER_ADMIN';
              const serverGatewayIds = isSuper
                ? new Set(result.data.gateways.map(g => g.id))
                : new Set<string>();
              const supplements = await probeLiveAdminSupplements(
                user.id,
                tenantId,
                serverGatewayIds,
                isSuper,
              );

              // For non-SUPER_ADMIN, never trust global payment/SMTP/tracking fallbacks from legacy callable builds
              const baseGateways = isSuper ? result.data.gateways : [];
              const basePaymentMethods = isSuper ? (result.data.paymentMethods ?? []) : [];
              const baseConnections = isSuper
                ? (result.data.connections ?? [])
                : (result.data.connections ?? []).filter(
                    c => c.id !== 'marketing-tracking' && c.id !== 'platform-smtp',
                  );

              const mergedData: DashboardHealth = {
                checkedAt: result.data.checkedAt,
                services: mergeById(result.data.services, [], 'service'),
                gateways: mergeById(
                  baseGateways,
                  supplements.extraGateways,
                  'payment',
                  '/admin/payments-gateways',
                ),
                paymentMethods: mergeById(
                  basePaymentMethods,
                  supplements.paymentMethods,
                  'payment',
                  '/admin/payments-gateways',
                ),
                connections: mergeById(
                  baseConnections,
                  supplements.connections,
                  'connection',
                  '/admin/integrations',
                ),
              };

              healthCache.set(sessionKey, { data: mergedData, fetchedAt: Date.now() });
              return mergedData;
            })();
            healthRequests.set(sessionKey, request);
            const release = () => { if (healthRequests.get(sessionKey) === request) healthRequests.delete(sessionKey); };
            void request.then(release, release);
          }
          const mergedData = await request;
          if (active && generation === session) {
            setState({ scope, data: mergedData, loading: false, error: '' });
          }
        } catch (error) {
          if (active && generation === session) {
            setState(prev => ({
              scope,
              data: latest ?? prev.data,
              loading: false,
              error: backendError(error),
            }));
          }
        }
        if (active && generation === session) {
          timer = setTimeout(() => void check(true), 60000);
        }
      };
      const existing = reload === 0 ? healthCache.get(sessionKey) : undefined;
      if (existing && Date.now() - existing.fetchedAt < 45000) {
        setState({ scope, data: existing.data, loading: false, error: '' });
        timer = setTimeout(
          () => void check(true),
          Math.max(5000, 60000 - (Date.now() - existing.fetchedAt)),
        );
      } else {
        // Let the primary overview listeners and first paint run before optional probes.
        // Explicit status checks still start immediately.
        timer = setTimeout(() => void check(Boolean(prevData)), deferInitial && reload === 0 ? 2500 : 0);
      }
    });
    return () => {
      active = false;
      stop();
      unsubscribe();
    };
  }, [scope, sessionKey, reload, user?.id, tenantId, role, !!impersonation, deferInitial]);

  return state.scope === scope
    ? state
    : { data: healthCache.get(sessionKey)?.data ?? null, loading: true, error: '' };
}
