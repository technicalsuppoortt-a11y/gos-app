import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { collection, doc, getDoc, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import { getBlob, getDownloadURL, ref as storageRef } from 'firebase/storage';
import { auth, backendError, callBackend, db, primaryDb, storage } from './firebase';
import { registerScopedCacheClearer } from './bootCache';
import { tightenBrandLogoSvg } from './phoenixBrand';
import { isDemoAccount } from './demoContext';
import { store, type RootState } from '../store';
import { isPlatformTeamRole } from '../router/platformAccess';
import type { AddonItem, BillingCoupon, BillingInvoice, BillingPlan, BillingRequest, BillingSubscription, BillingWallet, CommunicationWallet, CouponScope, CouponType, InvoiceLineItem, InvoiceParty, LedgerEntry, ProviderBillingSettings, WalletAnalyticsReport, WalletLedgerRow } from '../../functions/billing-engine.js';
import { DEFAULT_BILLING_SETTINGS, isLive, PLATFORM, WALLET_CURRENCY, convertMoney } from '../../functions/billing-engine.js';

export type { AddonItem, BillingCoupon, BillingInvoice, BillingPlan, BillingRequest, BillingSubscription, BillingWallet, CommunicationWallet, CouponScope, CouponType, Currency, InvoiceLineItem, InvoiceParty, LedgerEntry, LocalizedText, ProviderBillingSettings, WalletAnalyticsReport, WalletLedgerRow } from '../../functions/billing-engine.js';
export { DEFAULT_BILLING_SETTINGS, PLATFORM, TOOL_IDS, CHANNEL_IDS, COMMUNICATION_CHANNELS, WALLET_CURRENCY, EXCHANGE_RATES, convertMoney, BILLING_TYPES, CURRENCIES, DEFAULT_TRIAL, COUPON_TYPES, COUPON_SCOPES, normalizeCouponCode, effectiveStatus, entitledTools, offerableTools, isLive } from '../../functions/billing-engine.js';

type Live<T> = { data: T; loading: boolean; error: string };

/** Every balance-changing action is executed by the backend inside a transaction. */
export async function billing<T = Record<string, unknown>>(operation: string, data: Record<string, unknown> = {}): Promise<T> {
  try {
    return await callBackend<T>('billingService', { ...data, operation });
  } catch (error) {
    throw new Error(backendError(error));
  }
}

const warmDocCache = new Map<string, unknown>();

type SharedDocEntry = {
  db: typeof db;
  path: string;
  data: unknown;
  loading: boolean;
  error: string;
  listeners: Set<() => void>;
  unsubscribe: (() => void) | null;
  graceTimer: ReturnType<typeof setTimeout> | null;
};

const sharedDocStores = new Map<string, SharedDocEntry>();
const DOC_LISTENER_GRACE_MS = 1500;

function docStoreKey(firestoreDb: typeof db, path: string): string {
  return `${firestoreDb === primaryDb ? 'primary' : 'active'}:${path}`;
}

function notifyDocEntry(entry: SharedDocEntry) {
  for (const listener of entry.listeners) listener();
}

function startDocListener(entry: SharedDocEntry) {
  if (entry.unsubscribe) return;
  const [col, id] = entry.path.split('/');
  const docRef = doc(entry.db, col, id);
  entry.unsubscribe = onSnapshot(docRef, snapshot => {
    const raw = snapshot.exists() ? snapshot.data() : null;
    const value = raw ? { ...raw, id } : null;
    warmDocCache.set(entry.path, value);
    entry.data = value;
    entry.loading = false;
    entry.error = '';
    notifyDocEntry(entry);
  }, error => {
    const role = store.getState().auth.role;
    const isPermDenied = (error as { code?: string })?.code === 'permission-denied';
    if (isPermDenied && isPlatformTeamRole(role)) {
      warmDocCache.set(entry.path, null);
      entry.data = null;
      entry.loading = false;
      entry.error = '';
      notifyDocEntry(entry);
      return;
    }
    // Preserve last known live document on transient network/long-polling errors
    // so active subscribers are never falsely locked out mid-session.
    void getDoc(docRef)
      .then(snap => {
        if (!entry.unsubscribe) return;
        const raw = snap.exists() ? snap.data() : null;
        const value = raw ? { ...raw, id } : null;
        warmDocCache.set(entry.path, value);
        entry.data = value;
        entry.loading = false;
        entry.error = '';
        notifyDocEntry(entry);
      })
      .catch(() => {
        if (!entry.unsubscribe) return;
        entry.data = entry.data !== null ? entry.data : (warmDocCache.get(entry.path) ?? null);
        entry.loading = false;
        entry.error = backendError(error);
        notifyDocEntry(entry);
      });
  });
}

function subscribeSharedDoc(firestoreDb: typeof db, path: string, listener: () => void): () => void {
  const key = docStoreKey(firestoreDb, path);
  let entry = sharedDocStores.get(key);
  if (!entry) {
    const cached = warmDocCache.get(path);
    entry = {
      db: firestoreDb,
      path,
      data: cached ?? null,
      loading: cached === undefined,
      error: '',
      listeners: new Set(),
      unsubscribe: null,
      graceTimer: null,
    };
    sharedDocStores.set(key, entry);
  }
  if (entry.graceTimer !== null) {
    clearTimeout(entry.graceTimer);
    entry.graceTimer = null;
  }
  entry.listeners.add(listener);
  startDocListener(entry);
  return () => {
    const current = sharedDocStores.get(key);
    if (!current) return;
    current.listeners.delete(listener);
    if (current.listeners.size === 0 && current.graceTimer === null) {
      current.graceTimer = setTimeout(() => {
        if (current.listeners.size === 0) {
          current.unsubscribe?.();
          current.unsubscribe = null;
          current.graceTimer = null;
          sharedDocStores.delete(key);
        }
      }, DOC_LISTENER_GRACE_MS);
    }
  };
}

registerScopedCacheClearer(() => {
  warmDocCache.clear();
  for (const entry of sharedDocStores.values()) {
    if (entry.graceTimer !== null) {
      clearTimeout(entry.graceTimer);
      entry.graceTimer = null;
    }
    entry.unsubscribe?.();
    entry.unsubscribe = null;
    entry.listeners.clear();
  }
  sharedDocStores.clear();
});

function readDocSnapshot<T>(path: string | null, firestoreDb: typeof db): Live<T | null> {
  if (!path) return { data: null, loading: false, error: '' };
  const entry = sharedDocStores.get(docStoreKey(firestoreDb, path));
  if (entry) {
    return { data: entry.data as T | null, loading: entry.loading, error: entry.error };
  }
  const cached = warmDocCache.get(path) as T | null | undefined;
  return { data: cached ?? null, loading: cached === undefined, error: '' };
}

function useDoc<T>(path: string | null, firestoreDb = db): Live<T | null> {
  const [state, setState] = useState<Live<T | null> & { path: string | null; db: typeof db }>(() => ({
    ...readDocSnapshot<T>(path, firestoreDb),
    path,
    db: firestoreDb,
  }));
  useEffect(() => {
    if (!path) {
      setState({ data: null, loading: false, error: '', path, db: firestoreDb });
      return;
    }
    const sync = () => {
      const snap = readDocSnapshot<T>(path, firestoreDb);
      setState(prev =>
        prev.path === path &&
        prev.db === firestoreDb &&
        prev.data === snap.data &&
        prev.loading === snap.loading &&
        prev.error === snap.error
          ? prev
          : { ...snap, path, db: firestoreDb },
      );
    };
    const unsubscribe = subscribeSharedDoc(firestoreDb, path, sync);
    sync();
    return unsubscribe;
  }, [path, firestoreDb]);
  if (state.path === path && state.db === firestoreDb) return state;
  return readDocSnapshot<T>(path, firestoreDb);
}

function useCollection<T>(name: string, field: string, value: string | null | undefined): Live<T[]> {
  const key = value ? `${name}:${field}:${value}` : null;
  const [state, setState] = useState<Live<T[]> & { key: string | null }>({ data: [], loading: true, error: '', key });
  useEffect(() => {
    if (!value) { setState({ data: [], loading: false, error: '', key }); return; }
    setState(s => ({ ...s, loading: true, key }));
    return onSnapshot(query(collection(db, name), where(field, '==', value)), snapshot => {
      setState({ data: snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as T), loading: false, error: '', key });
    }, error => {
      const role = store.getState().auth.role;
      const isPermDenied = (error as { code?: string })?.code === 'permission-denied';
      if (isPermDenied && isPlatformTeamRole(role)) {
        setState({ data: [], loading: false, error: '', key });
        return;
      }
      setState({ data: [], loading: false, error: backendError(error), key });
    });
  }, [name, field, value, key]);
  return state.key === key ? state : { data: [], loading: true, error: '' };
}

/** Who am I in the billing hierarchy, and who provides my plans? */
export function useBillingIdentity() {
  const { user, role } = useSelector((state: RootState) => state.auth);
  const uid = user?.id || auth.currentUser?.uid || null;
  const email = user?.email || auth.currentUser?.email || '';
  const profile = useDoc<{ supportParentId?: string; resellerParentId?: string }>(uid && (role === 'USER' || role === 'ADMIN') ? `users/${uid}` : null);
  const providerId = role === 'ADMIN' ? (profile.data?.resellerParentId || PLATFORM) : role === 'USER' ? (profile.data?.supportParentId || (isDemoAccount ? 'demo-admin' : '')) : '';
  return { uid, role, name: user?.name ?? '', email, providerId, loading: (role === 'USER' || role === 'ADMIN') && profile.loading };
}

export const useSubscription = (uid: string | null) => useDoc<BillingSubscription>(uid ? `billingSubscriptions/${uid}` : null);
export const usePrimarySubscription = (uid: string | null) => useDoc<BillingSubscription>(uid ? `billingSubscriptions/${uid}` : null, primaryDb);
export const useWallet = (uid: string | null) => useDoc<BillingWallet>(uid ? `billingWallets/${uid}` : null);

export type AgencyBillingSummary = { active: boolean; credits: number; emailCredits?: number; communicationBalance: number; currency: string };

export function useAgencyBilling(uid: string | null): Live<AgencyBillingSummary | null> {
  const impersonationAdminId = useSelector((s: RootState) => s.auth.impersonation?.user?.id ?? '');
  const userBillingOwnerId = useSelector((s: RootState) => s.auth.user?.billingOwnerId || s.auth.user?.supportParentId || s.auth.user?.ownerId || '');
  const tenantId = useSelector((s: RootState) => s.auth.tenant?.id ?? '');
  const [resolvedOwnerId, setResolvedOwnerId] = useState<string>('');
  const [state, setState] = useState<Live<AgencyBillingSummary | null> & { uid: string | null }>({ uid: null, data: null, loading: false, error: '' });

  // Resolve Parent Admin UID from auth state, users/{uid}, or tenants/{tenantId}
  useEffect(() => {
    if (!uid) {
      setResolvedOwnerId('');
      return;
    }
    const direct = userBillingOwnerId || impersonationAdminId;
    if (direct) {
      setResolvedOwnerId(direct);
      return;
    }
    let cancelled = false;
    const targetDb = impersonationAdminId ? primaryDb : db;
    void (async () => {
      try {
        const userSnap = await getDoc(doc(targetDb, 'users', uid)).catch(() => null);
        const uData = userSnap?.data();
        const fromUser = uData?.billingOwnerId || uData?.createdBy || uData?.supportParentId || uData?.ownerId || uData?.ownerUid;
        if (!cancelled && typeof fromUser === 'string' && fromUser) {
          setResolvedOwnerId(fromUser);
          return;
        }
        if (tenantId) {
          const tenantSnap = await getDoc(doc(targetDb, 'tenants', tenantId)).catch(() => null);
          const tData = tenantSnap?.data();
          const fromTenant = tData?.billingOwnerId || tData?.createdBy;
          if (!cancelled && typeof fromTenant === 'string' && fromTenant) {
            setResolvedOwnerId(fromTenant);
          }
        }
      } catch {
        /* Fallback handled by sharedBilling callable below */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uid, userBillingOwnerId, impersonationAdminId, tenantId]);

  useEffect(() => {
    if (!uid) {
      setState({ uid: null, data: null, loading: false, error: '' });
      return;
    }
    let mounted = true;
    let hasLiveSnapshot = false;
    setState(prev => (prev.uid === uid && prev.data ? prev : { uid, data: null, loading: true, error: '' }));

    const unsubs: Array<() => void> = [];

    // 1. Live Firebase onSnapshot synchronization with Parent Admin's Wallet & Credits
    if (resolvedOwnerId && !isDemoAccount) {
      const targetDb = impersonationAdminId ? primaryDb : db;
      let creditSnapData: Record<string, any> | null | undefined = undefined;
      let commSnapData: Record<string, any> | null | undefined = undefined;
      let subSnapData: Record<string, any> | null | undefined = undefined;

      const emitFromSnapshots = () => {
        if (!mounted) return;
        if (creditSnapData === undefined && commSnapData === undefined) return;
        hasLiveSnapshot = true;
        const credits = Number(creditSnapData?.balance ?? 0);
        const emailCredits = Number(creditSnapData?.emailCredits ?? 0);
        const commBal = commSnapData
          ? Math.max(0, Math.round(((Number(commSnapData.balance) || 0) - (Number(commSnapData.held) || 0)) * 10000) / 10000)
          : 0;
        const currency = typeof commSnapData?.currency === 'string' && commSnapData.currency ? commSnapData.currency : WALLET_CURRENCY;
        const active = subSnapData ? isLive(subSnapData as BillingSubscription) : (credits > 0 || commBal > 0 || Boolean(impersonationAdminId));
        setState({
          uid,
          data: {
            active,
            credits: Number.isFinite(credits) ? credits : 0,
            emailCredits: Number.isFinite(emailCredits) ? emailCredits : 0,
            communicationBalance: Number.isFinite(commBal) ? commBal : 0,
            currency,
          },
          loading: false,
          error: '',
        });
      };

      unsubs.push(
        onSnapshot(
          doc(targetDb, 'billingWallets', resolvedOwnerId),
          snap => {
            creditSnapData = snap.exists() ? snap.data() : null;
            emitFromSnapshots();
          },
          () => {}
        ),
        onSnapshot(
          doc(targetDb, 'communicationWallets', resolvedOwnerId),
          snap => {
            commSnapData = snap.exists() ? snap.data() : null;
            emitFromSnapshots();
          },
          () => {}
        ),
        onSnapshot(
          doc(targetDb, 'billingSubscriptions', resolvedOwnerId),
          snap => {
            subSnapData = snap.exists() ? snap.data() : null;
            emitFromSnapshots();
          },
          () => {}
        )
      );
    }

    // 2. Authoritative callable sync (works even before firestore.rules redeployment & triggers lazy billing cycle refresh)
    let lastCallableSignature = '';
    const refreshFromCallable = async () => {
      try {
        if (!isDemoAccount) {
          await auth.authStateReady();
          // Skip callable only if primary admin fallback is active without an agency auth token
          if (auth.currentUser && auth.currentUser.uid !== uid) {
            return;
          }
          if (!auth.currentUser) return;
        }
        const data = await billing<AgencyBillingSummary>('sharedBilling');
        if (mounted && data) {
          // The 20s poll usually returns identical data; skip the state update (and the
          // app-wide re-render it caused) unless something actually changed.
          const signature = JSON.stringify(data);
          if (signature === lastCallableSignature) return;
          lastCallableSignature = signature;
          setState({ uid, data, loading: false, error: '' });
        }
      } catch (error) {
        if (mounted && !hasLiveSnapshot) {
          setState(prev =>
            prev.uid === uid && prev.data
              ? prev
              : { uid, data: null, loading: false, error: backendError(error) }
          );
        }
      }
    };

    void refreshFromCallable();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void refreshFromCallable();
    }, 20000);
    const onFocusOrChange = () => {
      void refreshFromCallable();
    };
    window.addEventListener('focus', onFocusOrChange);
    window.addEventListener('gos:credits-changed', onFocusOrChange);
    return () => {
      mounted = false;
      unsubs.forEach(fn => fn());
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocusOrChange);
      window.removeEventListener('gos:credits-changed', onFocusOrChange);
    };
  }, [uid, resolvedOwnerId, impersonationAdminId]);

  return state.uid === uid ? state : { data: null, loading: Boolean(uid), error: '' };
}
export const useTrial = (ownerId: string | null) => useDoc<BillingPlan>(ownerId ? `billingPlans/${ownerId}__trial` : null);
export const useSubscribers = (providerId: string | null) => useCollection<BillingSubscription>('billingSubscriptions', 'providerId', providerId);
export const useProviderWallets = (providerId: string | null) => useCollection<BillingWallet>('billingWallets', 'providerId', providerId);
export const useProviderCommunicationWallets = (providerId: string | null) => useCollection<CommunicationWallet>('communicationWallets', 'providerId', providerId);

/** Live subscription & credit wallet lookup by owned client UIDs so Sub-Accounts list, Account Details, and Plans KPIs stay 100% in sync even when providerId differs. */
export function useOwnedClientBilling(clientIds: readonly string[]) {
  const stableKey = useMemo(() => [...new Set(clientIds.filter(Boolean))].sort().join(','), [clientIds]);
  const [subscriptions, setSubscriptions] = useState<Record<string, BillingSubscription>>({});
  const [wallets, setWallets] = useState<Record<string, BillingWallet>>({});

  useEffect(() => {
    const ids = stableKey ? stableKey.split(',') : [];
    if (!ids.length) {
      setSubscriptions({});
      setWallets({});
      return;
    }
    const unsubs: Array<() => void> = [];
    for (const id of ids) {
      unsubs.push(
        onSnapshot(
          doc(db, 'billingSubscriptions', id),
          snap => {
            setSubscriptions(prev => {
              if (!snap.exists()) {
                if (!(id in prev)) return prev;
                const next = { ...prev };
                delete next[id];
                return next;
              }
              return { ...prev, [id]: { ...(snap.data() as BillingSubscription), id } };
            });
          },
          () => {},
        ),
        onSnapshot(
          doc(db, 'billingWallets', id),
          snap => {
            setWallets(prev => {
              if (!snap.exists()) {
                if (!(id in prev)) return prev;
                const next = { ...prev };
                delete next[id];
                return next;
              }
              return { ...prev, [id]: { ...(snap.data() as BillingWallet), id } };
            });
          },
          () => {},
        ),
      );
    }
    return () => {
      unsubs.forEach(fn => fn());
    };
  }, [stableKey]);

  return { subscriptions, wallets };
}

export function useBillingSettings(providerId: string | null) {
  const docPath = providerId ? `billingSettings/${providerId}` : null;
  const state = useDoc<ProviderBillingSettings>(docPath);
  const data = useMemo<ProviderBillingSettings>(() => {
    if (state.data) {
      return {
        ...DEFAULT_BILLING_SETTINGS,
        ...state.data,
        providerId: providerId || '',
        unitRate: {
          ...DEFAULT_BILLING_SETTINGS.unitRate,
          ...(state.data.unitRate || {}),
        },
      };
    }
    return { ...DEFAULT_BILLING_SETTINGS, providerId: providerId || '' };
  }, [state.data, providerId]);
  return { ...state, data };
}

export function usePlans(ownerId: string | null, includeHidden = false) {
  const state = useCollection<BillingPlan>('billingPlans', 'ownerId', ownerId);
  const data = useMemo(() => state.data
    .filter(plan => plan.status === 'active' && (includeHidden || plan.visible || plan.kind === 'trial'))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.price - b.price), [state.data, includeHidden]);
  return { ...state, data };
}

export function useLedger(walletId: string | null) {
  const state = useCollection<LedgerEntry>('billingLedger', 'walletId', walletId);
  const data = useMemo(() => [...state.data].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [state.data]);
  return { ...state, data };
}

const GATEWAY_METHOD_PATTERN = /\b(paymob|stripe|paddle|fawry|kashier|gateway)\b/i;

/**
 * Returns true when a billing request represents an uncompleted external payment-gateway
 * checkout (e.g. `Paymob · Cards`, `Paymob · Mobile Wallets`, `Stripe`) rather than a manual
 * transfer receipt awaiting administrator review.
 */
export function isPendingGatewayRequest(
  request?: Partial<Pick<BillingRequest, 'status' | 'paymentType' | 'paymentMethod' | 'receiptUrl' | 'imageUrl' | 'fileUrl'>> | null
): boolean {
  if (!request || request.status !== 'pending') return false;
  const hasManualReceipt = Boolean(
    (request.receiptUrl && String(request.receiptUrl).trim()) ||
    (request.imageUrl && String(request.imageUrl).trim()) ||
    (request.fileUrl && String(request.fileUrl).trim())
  );
  if (hasManualReceipt) return false;
  if (request.paymentType === 'gateway') return true;
  return GATEWAY_METHOD_PATTERN.test(String(request.paymentMethod || '').trim());
}

/** Returns true when a pending invoice belongs to an uncompleted external payment-gateway checkout. */
export function isPendingGatewayInvoice(
  invoice?: Partial<Pick<BillingInvoice, 'status' | 'paymentType' | 'paymentMethod'>> | null
): boolean {
  if (!invoice || invoice.status !== 'pending') return false;
  if (invoice.paymentType === 'gateway') return true;
  return GATEWAY_METHOD_PATTERN.test(String(invoice.paymentMethod || '').trim());
}

export function useRequests(field: 'requesterId' | 'providerId', value: string | null) {
  const state = useCollection<BillingRequest>('billingRequests', field, value);
  const data = useMemo(
    () =>
      state.data
        .filter(req => !isPendingGatewayRequest(req))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [state.data]
  );
  return { ...state, data };
}

/** Merged user requests by UID and Email to ensure full fidelity */
export function useUserRequests(uid: string | null, email?: string | null) {
  const byId = useCollection<BillingRequest>('billingRequests', 'requesterId', uid);
  const byEmail = useCollection<BillingRequest>('billingRequests', 'requesterEmail', email && email !== uid ? email : null);
  const data = useMemo(() => {
    const map = new Map<string, BillingRequest>();
    [...byId.data, ...byEmail.data].forEach(r => {
      if (r && r.id && !isPendingGatewayRequest(r)) map.set(r.id, r);
    });
    return Array.from(map.values()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [byId.data, byEmail.data]);
  return { data, loading: byId.loading && byEmail.loading, error: byId.error || byEmail.error };
}

/** Lazily applies expiries and monthly credit cycles for the signed-in account. */
export function useBillingRefresh(enabled: boolean) {
  useEffect(() => {
    if (enabled) void billing('refresh').catch(() => undefined);
  }, [enabled]);
}

/** Communication Wallet (external carrier costs) — separate from plan credits shown in the header. */
export const useCommunicationWallet = (uid: string | null) => useDoc<CommunicationWallet>(uid ? `communicationWallets/${uid}` : null);

/** Sanitized Communication Wallet history; re-fetched whenever the wallet document changes. */
export function useCommunicationLedger(uid: string | null, revision: string | undefined) {
  const [state, setState] = useState<Live<WalletLedgerRow[]> & { key: string | null }>({ data: [], loading: true, error: '', key: null });
  const key = uid ? `${uid}:${revision ?? ''}` : null;
  useEffect(() => {
    if (!uid) return;
    let active = true;
    billing<{ entries: WalletLedgerRow[] }>('walletLedger')
      .then(result => { if (active) setState({ data: Array.isArray(result.entries) ? result.entries : [], loading: false, error: '', key }); })
      .catch(error => { if (active) setState({ data: [], loading: false, error: (error as Error).message, key }); });
    return () => { active = false; };
  }, [uid, key]);
  if (!uid) return { data: [] as WalletLedgerRow[], loading: false, error: '' };
  return state.key === key ? state : { ...state, loading: true };
}

/** Provider coupons list (for Admin / Super Admin coupons management). */
export function useProviderCoupons(ownerId: string | null) {
  const { uid } = useBillingIdentity();
  const primary = useCollection<BillingCoupon>('billingCoupons', 'ownerId', ownerId);
  const secondary = useCollection<BillingCoupon>(
    'billingCoupons',
    'ownerId',
    ownerId && uid && ownerId !== uid ? uid : null
  );
  const created = useCollection<BillingCoupon>(
    'billingCoupons',
    'createdBy',
    uid ? uid : null
  );

  const data = useMemo(() => {
    const map = new Map<string, BillingCoupon>();
    [...primary.data, ...secondary.data, ...created.data].forEach(c => {
      if (c && c.id && c.status === 'active') {
        map.set(c.id, c);
      }
    });
    return Array.from(map.values()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [primary.data, secondary.data, created.data]);

  return { data, loading: primary.loading && secondary.loading && created.loading, error: primary.error || secondary.error || created.error };
}

/** Aggregated Communication Wallet analytics for the admin billing hub. */
export function useWalletAnalytics(days = 30, revision?: string | number) {
  const [state, setState] = useState<Live<WalletAnalyticsReport | null> & { key: string | null }>({ data: null, loading: true, error: '', key: null });
  const key = `${days}:${revision ?? ''}`;
  useEffect(() => {
    let active = true;
    billing<WalletAnalyticsReport>('walletAnalytics', { days })
      .then(result => { if (active) setState({ data: result, loading: false, error: '', key }); })
      .catch(error => { if (active) setState({ data: null, loading: false, error: (error as Error).message, key }); });
    return () => { active = false; };
  }, [days, key]);
  return state.key === key ? state : { ...state, loading: true };
}

/** Synthesize a normalized invoice from a historical `BillingRequest` when no `billingInvoices` doc exists yet. */
export function synthesizeInvoiceFromRequest(r: BillingRequest): BillingInvoice {
  const day = String(r.createdAt || '').slice(0, 10).replace(/-/g, '') || '20260101';
  const suffix = String(r.id || '').replace(/[^a-zA-Z0-9]/g, '').slice(-5).toUpperCase().padStart(5, '0');
  const invoiceNumber = r.invoiceNumber || `INV-${day}-${suffix}`;
  const status: BillingInvoice['status'] = r.status === 'approved' ? 'paid' : r.status === 'rejected' ? 'rejected' : r.status === 'cancelled' ? 'cancelled' : 'pending';
  const currency = r.currency || r.plan?.currency || 'USD';
  const items: InvoiceLineItem[] = [];
  if (r.type === 'wallet_topup') {
    const amt = r.subtotal ?? r.total ?? 0;
    items.push({
      description: r.plan?.name || { en: 'Wallet Top-Up', ar: 'شحن المحفظة' },
      quantity: 1,
      unitPrice: amt,
      total: amt,
      credits: 0,
    });
  } else {
    if (r.type !== 'addon' || !(r.addons && r.addons.length)) {
      const qty = r.quantity ?? 1;
      const baseTotal = r.type === 'addon' ? (r.plan?.price ?? 0) * qty : (r.mainPlanPrice ?? (r.plan?.price ?? 0) * qty);
      items.push({
        description: r.plan?.name || { en: 'Subscription Plan', ar: 'باقة اشتراك' },
        quantity: qty,
        unitPrice: r.plan?.price ?? baseTotal,
        total: Math.round(baseTotal * 100) / 100,
        credits: (r.plan?.credits ?? 0) * qty,
        emailCredits: (r.plan?.emailCredits ?? 0) * qty,
      });
    }
    for (const addon of r.addons || []) {
      const lineName = typeof addon.name === 'string' ? { en: addon.name, ar: addon.name } : (addon.name || { en: 'Add-on', ar: 'إضافة' });
      const lineTotal = addon.type === 'unit' ? addon.price : Math.round((addon.price ?? 0) * (addon.qty ?? 1) * 100) / 100;
      items.push({
        description: lineName,
        quantity: addon.type === 'unit' ? 1 : (addon.qty ?? 1),
        unitPrice: addon.price ?? 0,
        total: lineTotal,
        credits: addon.credits ?? 0,
        emailCredits: addon.emailCredits ?? 0,
      });
    }
  }
  const subtotal = Math.round((r.subtotal ?? items.reduce((s, item) => s + (item.total || 0), 0)) * 100) / 100;
  const discount = Math.round((r.discount ?? r.coupon?.discount ?? 0) * 100) / 100;
  const total = Math.round((r.totalAmount ?? r.total ?? Math.max(0, subtotal - discount)) * 100) / 100;
  const isPlatform = !r.providerId || r.providerId === PLATFORM;
  return {
    id: r.invoiceId || `inv_${r.id}`,
    invoiceNumber,
    requestId: r.id,
    subscriberId: r.requesterId,
    subscriberRole: r.requesterRole || 'USER',
    providerId: r.providerId,
    type: r.type,
    status,
    currency,
    subtotal,
    discount,
    total,
    ...(r.walletCharged !== undefined ? { walletCharged: r.walletCharged, walletCurrency: r.walletCurrency || WALLET_CURRENCY } : {}),
    paymentType: r.paymentType || 'manual',
    paymentMethod: r.paymentMethod || (r.paymentType === 'wallet' ? 'From Wallet' : r.paymentType === 'gateway' ? 'Gateway' : 'Manual Transfer'),
    transactionId: r.transactionId || '',
    couponCode: r.coupon?.code || null,
    issuer: isPlatform
      ? { id: PLATFORM, role: 'SUPER_ADMIN', name: 'Upklick', brandName: 'Upklick', logoUrl: '/upclick-logo.svg', email: 'ops@upclick.app' }
      : { id: r.providerId, role: 'ADMIN', name: 'Upklick', brandName: 'Upklick', logoUrl: '/upclick-logo.svg', email: '' },
    customer: {
      id: r.requesterId,
      role: r.requesterRole || 'USER',
      name: r.requesterName || '',
      email: r.requesterEmail || '',
    },
    items,
    issuedAt: r.createdAt,
    paidAt: status === 'paid' ? (r.decidedAt || r.createdAt) : null,
    updatedAt: r.decidedAt || r.createdAt,
    note: r.note || '',
  };
}

/** Real-time invoices stream (`billingInvoices`) merged seamlessly with historical `billingRequests`. */
export function useInvoices(field: 'subscriberId' | 'providerId', value: string | null, email?: string | null) {
  const invoiceDocs = useCollection<BillingInvoice>('billingInvoices', field, value);
  const reqField = field === 'subscriberId' ? 'requesterId' : 'providerId';
  const reqDocs = useCollection<BillingRequest>('billingRequests', reqField, value);
  const reqByEmail = useCollection<BillingRequest>(
    'billingRequests',
    'requesterEmail',
    field === 'subscriberId' && email && email !== value ? email : null,
  );

  const data = useMemo(() => {
    const byRequestId = new Map<string, BillingInvoice>();
    const standalone: BillingInvoice[] = [];
    for (const inv of invoiceDocs.data) {
      if (!inv || isPendingGatewayInvoice(inv)) continue;
      if (inv.requestId) byRequestId.set(inv.requestId, inv);
      else standalone.push(inv);
    }
    const allReqs = [...reqDocs.data, ...reqByEmail.data];
    for (const req of allReqs) {
      if (!req || !req.id || isPendingGatewayRequest(req)) continue;
      if (!byRequestId.has(req.id)) {
        byRequestId.set(req.id, synthesizeInvoiceFromRequest(req));
      }
    }
    return [...byRequestId.values(), ...standalone].sort((a, b) => String(b.issuedAt || '').localeCompare(String(a.issuedAt || '')));
  }, [invoiceDocs.data, reqDocs.data, reqByEmail.data]);

  return {
    data,
    loading: invoiceDocs.loading || reqDocs.loading || reqByEmail.loading,
    error: invoiceDocs.error || reqDocs.error || reqByEmail.error,
  };
}

type DashboardBrandDoc = {
  values?: {
    name?: string;
    logoUrl?: string;
    supportEmail?: string;
  };
};

type ProviderUserDoc = {
  name?: string;
  businessName?: string;
  tenantName?: string;
  tenantId?: string;
  email?: string;
  logoUrl?: string;
  logo?: string;
  brandLogo?: string;
  avatar?: string;
  photoURL?: string;
};

const isDefaultIssuerName = (value?: string | null) =>
  !value ||
  /^(upklick|upclick|workspace provider|your workspace|main workspace|admin workspace|admin|administrator|platform management)$/i.test(
    value.trim(),
  );

const isDefaultIssuerLogo = (value?: string | null) => {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/^data:image\//i.test(trimmed)) return false;
  const clean = trimmed.split('#')[0].split('?')[0].trim().toLowerCase();
  return (
    !clean ||
    clean === '/upclick-logo.svg' ||
    clean === '/upclick-mark.svg' ||
    clean.endsWith('/upclick-logo.svg') ||
    clean.endsWith('/upclick-mark.svg')
  );
};

const isDefaultIssuerEmail = (value?: string | null) =>
  !value || /^(support|ops)@up[ck]lick\.app$/i.test(value.trim());

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Empty data URL')));
    reader.onerror = () => reject(reader.error || new Error('Failed to read blob'));
    reader.readAsDataURL(blob);
  });
}

function isFirebaseStorageTarget(raw: string): boolean {
  if (/^gs:\/\//i.test(raw)) return true;
  if (/^https?:\/\/[^/]*(firebasestorage\.googleapis\.com|storage\.googleapis\.com|\.firebasestorage\.app)/i.test(raw)) return true;
  if (!/^(https?:\/\/|\/|data:|blob:)/i.test(raw) && /^(tenants|users|profilePhotos|branding|businessAssets|assets)\//i.test(raw)) {
    return true;
  }
  return false;
}

const resolvedLogoCache = new Map<string, Promise<string>>();

/**
 * Resolves any configured brand logo URL/path (including Firebase Storage paths,
 * `gs://` URIs, authenticated Storage URLs, SVG data URLs, and CORS-gated URLs)
 * into a clean browser/canvas-renderable URL (`data:image/...` when possible).
 */
export function resolveRenderableLogoUrl(
  rawUrl?: string | null,
  options: { preferDataUrl?: boolean } = {},
): Promise<string> {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return Promise.resolve('');
  if (/^(data:image\/|blob:)/i.test(trimmed)) return Promise.resolve(trimmed);
  if (/^\/(?!\/)/.test(trimmed)) return Promise.resolve(trimmed);

  const preferDataUrl = Boolean(options.preferDataUrl);
  const cacheKey = `${trimmed}|${preferDataUrl ? 'data' : 'dom'}`;
  const cached = resolvedLogoCache.get(cacheKey);
  if (cached) return cached;

  const task = (async (): Promise<string> => {
    const withoutHash = /^data:/i.test(trimmed) ? trimmed : trimmed.split('#')[0].trim();

    if (isFirebaseStorageTarget(withoutHash)) {
      try {
        const ref = storageRef(storage, withoutHash);
        const blob = await getBlob(ref);
        if (blob && blob.size > 0) {
          return await blobToDataUrl(blob);
        }
      } catch {
        /* Fall through to download URL / fetch */
      }

      let downloadUrl = /^https?:\/\//i.test(withoutHash) ? withoutHash : '';
      if (!downloadUrl) {
        try {
          downloadUrl = await getDownloadURL(storageRef(storage, withoutHash));
        } catch {
          downloadUrl = '';
        }
      }

      if (downloadUrl && preferDataUrl) {
        try {
          const resp = await fetch(downloadUrl, { mode: 'cors', credentials: 'omit' });
          if (resp.ok) {
            const blob = await resp.blob();
            if (blob.size > 0) return await blobToDataUrl(blob);
          }
        } catch {
          /* Fall back to downloadUrl */
        }
      }

      return downloadUrl;
    }

    if (/^https?:\/\//i.test(withoutHash) && preferDataUrl) {
      try {
        const resp = await fetch(withoutHash, { mode: 'cors', credentials: 'omit' });
        if (resp.ok) {
          const blob = await resp.blob();
          if (blob.size > 0) return await blobToDataUrl(blob);
        }
      } catch {
        /* Fall back to direct URL */
      }
    }

    return withoutHash;
  })();

  resolvedLogoCache.set(cacheKey, task);
  return task;
}

function isLikelyImageAsset(data: Record<string, unknown>): boolean {
  const mime = String(data.mimeType || data.contentType || data.type || '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  if (mime && /^(application\/pdf|video\/|audio\/|text\/csv|application\/zip)/.test(mime)) return false;
  const candidate = String(data.url || data.path || data.name || '').trim();
  if (!candidate) return false;
  if (/^data:image\//i.test(candidate)) return true;
  const clean = candidate.split('#')[0].split('?')[0].toLowerCase();
  if (/\.(pdf|mp4|mov|webm|mp3|wav|zip|rar|doc|docx|xls|xlsx|ppt|pptx|csv|txt|json)$/i.test(clean)) {
    return false;
  }
  return /\.(png|jpe?g|svg|webp|gif|avif|ico)$/i.test(clean) || /\/branding\//i.test(clean);
}

type ExtraProviderBrandState = {
  key: string;
  brandName: string;
  logoUrl: string;
  email: string;
};

/**
 * Resolves live hierarchical issuer branding across all Admin/workspace brand stores:
 * - `dashboardBrands/{providerId}`
 * - `settings/adminGeneral_{providerId}`
 * - `tenants/{tenantId}/preferences/general` & `tenants/{tenantId}`
 * - `tenants/{tenantId}/businessAssets` (`Brand asset` logo)
 * - `tenants/{tenantId}/workspaceState/...` (`business.logo` / `business.name`)
 * - `users/{providerId}/brandEngine/current` + `brandEngineSnapshots` (Phoenix vector/raster logo)
 * - `users/{providerId}` profile fallbacks
 */
export function useProviderBranding(providerId: string | null, subscriberRole: 'ADMIN' | 'USER') {
  const shouldReadParentAdmin = subscriberRole === 'USER' && Boolean(providerId && providerId !== PLATFORM);
  const currentAuthUid = useSelector((s: RootState) => s.auth.user?.id || '');
  const currentAuthTenantId = useSelector((s: RootState) => s.auth.tenant?.id || '');
  const brandDoc = useDoc<DashboardBrandDoc>(shouldReadParentAdmin ? `dashboardBrands/${providerId}` : null);
  const userDoc = useDoc<ProviderUserDoc>(shouldReadParentAdmin ? `users/${providerId}` : null);
  const publicAppearanceDoc = useDoc<DashboardBrandDoc>(!shouldReadParentAdmin ? 'settings/publicAppearance' : null);

  const probeKey = shouldReadParentAdmin
    ? `${providerId}|${userDoc.data?.tenantId || ''}|${currentAuthUid === providerId ? currentAuthTenantId : ''}`
    : '';
  const [extraBrand, setExtraBrand] = useState<ExtraProviderBrandState | null>(null);

  useEffect(() => {
    if (!shouldReadParentAdmin || !providerId || isDemoAccount) return;
    let cancelled = false;

    void (async () => {
      const candidateNames: string[] = [];
      const candidateLogos: string[] = [];
      const candidateEmails: string[] = [];

      const pushName = (v?: unknown) => {
        if (typeof v === 'string' && v.trim() && !isDefaultIssuerName(v)) {
          candidateNames.push(v.trim());
        }
      };
      const pushLogo = (v?: unknown) => {
        if (typeof v === 'string' && v.trim() && !isDefaultIssuerLogo(v)) {
          candidateLogos.push(v.trim());
        }
      };
      const pushEmail = (v?: unknown) => {
        if (typeof v === 'string' && v.trim() && !isDefaultIssuerEmail(v)) {
          candidateEmails.push(v.trim());
        }
      };

      // 1. AdminGeneral settings (`settings/adminGeneral_{providerId}`)
      const [adminGenPrimary, adminGenScoped] = await Promise.all([
        getDoc(doc(primaryDb, 'settings', `adminGeneral_${providerId}`)).catch(() => null),
        primaryDb !== db ? getDoc(doc(db, 'settings', `adminGeneral_${providerId}`)).catch(() => null) : Promise.resolve(null),
      ]);
      for (const snap of [adminGenScoped, adminGenPrimary]) {
        const vals = snap?.exists() ? (snap.data()?.values as Record<string, unknown> | undefined) : undefined;
        if (vals) {
          pushName(vals.name);
          pushLogo(vals.logoUrl);
          pushEmail(vals.supportEmail || vals.senderEmail);
        }
      }

      // 2. Discover all candidate tenant IDs owned by or linked to this Admin
      const tenantIds = new Set<string>();
      if (userDoc.data?.tenantId) tenantIds.add(userDoc.data.tenantId);
      if (currentAuthUid === providerId && currentAuthTenantId) tenantIds.add(currentAuthTenantId);
      tenantIds.add(`workspace-${providerId}`);
      tenantIds.add(`admin-${providerId}`);

      const [ownedTenantsSnap, createdTenantsSnap] = await Promise.all([
        getDocs(query(collection(db, 'tenants'), where('ownerId', '==', providerId))).catch(() => null),
        getDocs(query(collection(db, 'tenants'), where('createdBy', '==', providerId))).catch(() => null),
      ]);
      ownedTenantsSnap?.docs.forEach(d => tenantIds.add(d.id));
      createdTenantsSnap?.docs.forEach(d => tenantIds.add(d.id));

      // 3. Probe each tenant's preferences/general, root doc, workspaceState, and businessAssets
      await Promise.all(
        Array.from(tenantIds).map(async tid => {
          const settingsStateId = encodeURIComponent(['gos-settings-v1', tid, providerId].join(':'));
          const [prefSnap, tenantSnap, wsStateSnap, bizAssetsSnap] = await Promise.all([
            getDoc(doc(db, 'tenants', tid, 'preferences', 'general')).catch(() => null),
            getDoc(doc(db, 'tenants', tid)).catch(() => null),
            getDoc(doc(db, 'tenants', tid, 'workspaceState', settingsStateId)).catch(() => null),
            getDocs(collection(db, 'tenants', tid, 'businessAssets')).catch(() => null),
          ]);

          if (prefSnap?.exists()) {
            const pVals = (prefSnap.data()?.values ?? prefSnap.data()) as Record<string, unknown> | undefined;
            pushName(pVals?.name);
            pushLogo(pVals?.logoUrl);
            pushEmail(pVals?.supportEmail);
          }

          if (tenantSnap?.exists()) {
            const tData = tenantSnap.data() as Record<string, unknown>;
            pushName(tData.brandName);
            pushLogo(tData.logoUrl || tData.brandLogo || tData.logo);
          }

          if (wsStateSnap?.exists()) {
            const wsVal = (wsStateSnap.data()?.value ?? wsStateSnap.data()) as Record<string, any> | undefined;
            pushName(wsVal?.business?.brandName);
            pushLogo(wsVal?.business?.logo);
            pushEmail(wsVal?.business?.email || wsVal?.profile?.email);
          }

          if (bizAssetsSnap && !bizAssetsSnap.empty) {
            const docs = bizAssetsSnap.docs.map(d => d.data() as Record<string, unknown>);
            const brandImages = docs.filter(
              d =>
                isLikelyImageAsset(d) &&
                (String(d.category ?? 'Brand asset') === 'Brand asset' ||
                  /logo|شعار|brand|mark|icon|هوية/i.test(String(d.name ?? ''))),
            );
            brandImages.sort((a, b) => {
              const aLogo = /logo|شعار|mark/i.test(String(a.name ?? '')) ? 0 : 1;
              const bLogo = /logo|شعار|mark/i.test(String(b.name ?? '')) ? 0 : 1;
              return aLogo - bLogo;
            });
            for (const asset of brandImages) {
              pushLogo(asset.url || asset.path);
            }
          }
        }),
      );

      // 4. Probe Phoenix Brand Engine (`users/{providerId}/brandEngine/current` + snapshot assets)
      const phoenixCurrentSnap = await getDoc(doc(db, 'users', providerId, 'brandEngine', 'current')).catch(() => null);
      if (phoenixCurrentSnap?.exists()) {
        const pCurrent = phoenixCurrentSnap.data() as Record<string, any>;
        pushName(pCurrent?.brand?.name);
        if (typeof pCurrent?.logo === 'string') pushLogo(pCurrent.logo);
        const snapId = typeof pCurrent?.snapshotId === 'string' ? pCurrent.snapshotId : '';
        const logoAssetId = typeof pCurrent?.brand?.logoAssetId === 'string' ? pCurrent.brand.logoAssetId : '';
        if (snapId && logoAssetId) {
          const assetsSnap = await getDocs(
            collection(db, 'users', providerId, 'brandEngineSnapshots', snapId, 'assets'),
          ).catch(() => null);
          if (assetsSnap && !assetsSnap.empty) {
            const assets = Object.fromEntries(assetsSnap.docs.map(a => [a.id, a.data() as Record<string, any>]));
            const asset = assets[logoAssetId];
            if (asset) {
              if (typeof asset.svg === 'string' && /^\s*<svg[\s>]/.test(asset.svg)) {
                pushLogo(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(tightenBrandLogoSvg(asset.svg))}`);
              } else {
                const rawDataUrl =
                  asset.encoding === 'chunked-data-url-v1'
                    ? Array.from({ length: Number(asset.chunkCount) || 0 }, (_, idx) => assets[`${logoAssetId}-part-${idx}`]?.dataUrl || '').join('')
                    : typeof asset.dataUrl === 'string'
                    ? asset.dataUrl
                    : '';
                if (/^data:image\//i.test(rawDataUrl)) pushLogo(rawDataUrl);
              }
            }
          }
        }
      }

      const rawWinnerLogo = candidateLogos[0] || '';
      const resolvedLogo = rawWinnerLogo ? await resolveRenderableLogoUrl(rawWinnerLogo) : '';

      if (!cancelled) {
        setExtraBrand({
          key: probeKey,
          brandName: candidateNames[0] || '',
          logoUrl: resolvedLogo || rawWinnerLogo,
          email: candidateEmails[0] || '',
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [shouldReadParentAdmin, providerId, probeKey, userDoc.data?.tenantId, currentAuthUid, currentAuthTenantId]);

  return useMemo(() => {
    if (!shouldReadParentAdmin) {
      const pub = publicAppearanceDoc.data?.values;
      const pubName = (!isDefaultIssuerName(pub?.name) ? pub!.name!.trim() : '') || pub?.name?.trim() || 'Upklick';
      const pubCustomLogo = !isDefaultIssuerLogo(pub?.logoUrl) ? pub!.logoUrl!.trim() : '';
      const pubLogo = pubCustomLogo || (pubName.toLowerCase() === 'upklick' ? pub?.logoUrl?.trim() || '/upclick-logo.svg' : '');
      const pubEmail = (!isDefaultIssuerEmail(pub?.supportEmail) ? pub!.supportEmail!.trim() : '') || pub?.supportEmail?.trim() || 'ops@upclick.app';
      return {
        role: 'SUPER_ADMIN' as const,
        brandName: pubName,
        logoUrl: pubLogo,
        email: pubEmail,
        loading: publicAppearanceDoc.loading,
      };
    }
    const vals = brandDoc.data?.values;
    const u = userDoc.data;
    const probed = extraBrand?.key === probeKey ? extraBrand : null;

    const customBrandName =
      (!isDefaultIssuerName(vals?.name) ? vals!.name!.trim() : '') ||
      probed?.brandName ||
      (!isDefaultIssuerName(u?.businessName) ? u!.businessName!.trim() : '');
    const brandName = customBrandName || vals?.name?.trim() || 'Upklick';

    const customLogo =
      (!isDefaultIssuerLogo(vals?.logoUrl) ? vals!.logoUrl!.trim() : '') ||
      probed?.logoUrl ||
      (!isDefaultIssuerLogo(u?.logoUrl) ? u!.logoUrl!.trim() : '') ||
      (!isDefaultIssuerLogo(u?.brandLogo) ? u!.brandLogo!.trim() : '') ||
      (!isDefaultIssuerLogo(u?.logo) ? u!.logo!.trim() : '');
    const logoUrl = customLogo || vals?.logoUrl?.trim() || '/upclick-logo.svg';

    const email =
      (!isDefaultIssuerEmail(vals?.supportEmail) ? vals!.supportEmail!.trim() : '') ||
      probed?.email ||
      u?.email?.trim() ||
      vals?.supportEmail?.trim() ||
      '';

    return {
      role: 'ADMIN' as const,
      brandName,
      logoUrl,
      email,
      loading: brandDoc.loading,
    };
  }, [shouldReadParentAdmin, brandDoc.data, brandDoc.loading, userDoc.data, extraBrand, probeKey, publicAppearanceDoc.data, publicAppearanceDoc.loading]);
}


