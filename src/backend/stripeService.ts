/**
 * stripeService.ts
 *
 * Client side of the multi-tenant Stripe integration (see functions/stripe-gateway.js).
 *  - The Secret Key / Webhook Secret NEVER leave server-side documents.
 *  - Only public settings (enabled, publishableKey, payment links, mode) are synced to a
 *    public Firestore projection so checkout screens can read them.
 */
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { callBackend, db, firebaseConfig } from './firebase';
import type { PaymentScope } from './paymentMethods';

const REGION = import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || 'us-central1';

export interface StripePublicConfig {
  enabled: boolean;
  publishableKey: string;
  paymentLink: string;
  paymentLinkAnnual: string;
  mode: 'sandbox' | 'live';
}

export interface StripeTestResult { ok: boolean; livemode: boolean; checkedAt: string; clientSide?: boolean }

function ownerKey(scope: PaymentScope, ownerId: string) {
  return scope === 'super_admin' ? 'platform' : ownerId;
}

/** Webhook endpoint to register in Stripe Dashboard → Developers → Webhooks. */
export function stripeWebhookUrl(scope: PaymentScope, ownerId: string) {
  const owner = `${scope}:${ownerKey(scope, ownerId)}`;
  return `https://${REGION}-${firebaseConfig.projectId}.cloudfunctions.net/stripeWebhook?owner=${encodeURIComponent(owner)}`;
}

function publicWritePaths(scope: PaymentScope, ownerId: string) {
  const owner = ownerKey(scope, ownerId);
  if (scope === 'super_admin') {
    return [['settings', 'stripePublic_super_admin_platform']];
  }
  const bare = owner.replace(/^workspace-/, '');
  const ids = Array.from(new Set([bare, owner, bare ? `workspace-${bare}` : ''].filter(Boolean)));
  return ids.map(id => ['settings', `stripePublic_${scope}_${id}`]);
}

function publicReadPaths(scope: PaymentScope, ownerId: string) {
  const owner = ownerKey(scope, ownerId);
  if (scope === 'super_admin') {
    return [
      ['settings', 'stripePublic_super_admin_platform'],
      ['tenants', 'platform', 'paymentMethods', 'stripePublic'],
    ];
  }
  const bare = owner.replace(/^workspace-/, '');
  const ids = Array.from(new Set([bare, owner, bare ? `workspace-${bare}` : ''].filter(Boolean)));
  return [
    ...ids.map(id => ['settings', `stripePublic_${scope}_${id}`]),
    ...ids.map(id => ['tenants', id, 'paymentMethods', 'stripePublic']),
  ];
}

/** Syncs public-only Stripe fields (never secrets) to the scope's public projection. */
export async function syncStripePublicConfig(scope: PaymentScope, ownerId: string, config: StripePublicConfig, updatedBy?: string) {
  if (typeof window !== 'undefined' && typeof (window as unknown as { __publicPayments?: unknown }).__publicPayments === 'function') return;
  const payload = { ...config, provider: 'stripe', scope, tenantId: ownerKey(scope, ownerId), updatedBy: updatedBy ?? 'system', updatedAt: new Date().toISOString() };
  const results = await Promise.allSettled(publicWritePaths(scope, ownerId).map(segments => setDoc(doc(db, ...(segments as [string, ...string[]])), payload)));
  if (results.every(result => result.status === 'rejected')) throw (results[0] as PromiseRejectedResult).reason;
}

export async function readStripePublicConfig(scope: PaymentScope, ownerId: string): Promise<StripePublicConfig | null> {
  for (const segments of publicReadPaths(scope, ownerId)) {
    try {
      const data = (await getDoc(doc(db, ...(segments as [string, ...string[]])))).data();
      if (data) return { enabled: Boolean(data.enabled), publishableKey: String(data.publishableKey ?? ''), paymentLink: String(data.paymentLink ?? ''), paymentLinkAnnual: String(data.paymentLinkAnnual ?? ''), mode: data.mode === 'live' ? 'live' : 'sandbox' };
    } catch { /* Try the next projection. */ }
  }
  return null;
}

export async function testStripeConnection(params: { scope: PaymentScope; tenantId: string; configuration?: Record<string, string> }): Promise<StripeTestResult> {
  const configuration = params.configuration ?? {};
  const normalizedTenantId = params.scope === 'super_admin' ? 'platform' : params.tenantId.replace(/^workspace-/, '') || params.tenantId;
  return callBackend<StripeTestResult>('stripeGateway', { operation: 'test', scope: params.scope, tenantId: normalizedTenantId, configuration });
}

export async function createCheckoutSession(params: {
  scope: PaymentScope;
  ownerId: string;
  planName: string;
  planId?: string;
  credits?: number;
  amount: number;
  currency: string;
  interval?: 'month' | 'year' | 'once';
  requestId?: string;
  kind?: 'product' | 'plan' | 'addon' | 'wallet_topup' | 'domain';
  billingOrder?: Record<string, unknown>;
  productOrderId?: string;
  tenantId?: string;
  customerEmail?: string;
  buyerSessionId?: string;
  bump?: boolean;
  discountCode?: string;
  successUrl?: string;
  cancelUrl?: string;
}) {
  const normalizedOwnerId = params.scope === 'super_admin' ? 'platform' : params.ownerId.replace(/^workspace-/, '') || params.ownerId;
  return callBackend<{ url: string; sessionId: string | null; fallback?: boolean; connected?: boolean; simulated?: boolean }>('stripeGateway', {
    operation: 'createCheckout', ...params, ownerId: normalizedOwnerId,
  });
}

export async function verifyCheckoutSession(sessionId: string, options?: { scope?: PaymentScope; ownerId?: string }) {
  return callBackend<{ success: boolean; connected?: boolean; alreadyProcessed?: boolean; paid?: boolean; status?: string; planId?: string; planName?: string; credits?: number; productOrderId?: string }>(
    'stripeGateway', { operation: 'verifySession', sessionId, ...options });
}

/** Consumes Stripe return query parameters from `window.location` and verifies the session idempotently. */
export async function consumeAndVerifyStripeReturn(options?: { scope?: PaymentScope; ownerId?: string }): Promise<{
  handled: boolean;
  simulated?: boolean;
  paid: boolean;
  cancelled: boolean;
  sessionId?: string;
  error?: string;
}> {
  if (typeof window === 'undefined') return { handled: false, paid: false, cancelled: false };
  const params = new URLSearchParams(window.location.search);
  const payment = params.get('payment') || '';
  const provider = params.get('provider') || '';
  const sessionId = params.get('session_id') || '';
  if (provider === 'paymob' || payment === 'paymob_return' || /^pmob_/.test(sessionId)) {
    return { handled: false, paid: false, cancelled: false };
  }
  const isStripeSuccess = payment === 'success' && /^cs_[A-Za-z0-9_]+$/.test(sessionId);
  const isStripeCancelled = payment === 'cancelled' && (provider === 'stripe' || !provider);
  if (!isStripeSuccess && !isStripeCancelled) {
    return { handled: false, paid: false, cancelled: false };
  }
  const cleanUrl = new URL(window.location.href);
  cleanUrl.searchParams.delete('payment');
  cleanUrl.searchParams.delete('provider');
  cleanUrl.searchParams.delete('session_id');
  window.history.replaceState({}, '', `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`);
  if (isStripeCancelled) {
    return { handled: true, paid: false, cancelled: true, sessionId };
  }
  try {
    const res = await verifyCheckoutSession(sessionId, options);
    if (res.status === 'test_paid') return { handled: true, paid: false, cancelled: false, sessionId, simulated: true };
    return { handled: true, paid: Boolean(res?.success || res?.paid), cancelled: false, sessionId };
  } catch (err) {
    return {
      handled: true,
      paid: false,
      cancelled: false,
      sessionId,
      error: err instanceof Error ? err.message : 'Could not verify Stripe payment.',
    };
  }
}
