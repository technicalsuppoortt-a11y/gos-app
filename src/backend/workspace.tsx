import { startTransition, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { useKeepAliveTabActive } from '../components/layout/keepAliveActivity';
import { useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';
import { isAnalyticsRoute, isAssetCreatorRoute, isAssetHubListRoute, isAutomationOrFollowUpRoute, isDashboardHomeRoute, isMediaStorageRoute, isNonDomainsSettingsRoute, isSupportRoute, isWithoutSavesRoute, workspaceBlockingResources, workspaceResources } from './workspaceResources';
import { collection, doc, getDocs, limit, onSnapshot, query, runTransaction, setDoc, where, writeBatch, type FirestoreError, type QuerySnapshot } from 'firebase/firestore';
import { auth, db, backendError, callBackend } from './firebase';
import { forceSignOut, SessionError } from './session';
import { store, type RootState } from '../store';
import { showToast } from '../utils/toast';
import { hydrateCRM, type CanonicalLead } from '../store/slices/crmSlice';
import { isLegacyBookingMirror, mergeCRMLeads, type Pipeline } from '../pages/crm/model';
import { beginWrite, resetPendingWrites } from './writeStatus';
import { WorkspaceAccessError, WorkspaceLoading } from '../components/common/WorkspaceLoading';
import { translateText } from '../i18n/display';
import { encodeFirestoreValue, decodeFirestoreValue } from './firestoreCodec';
import { createAssetPersistence } from './assetPersistence';
import { applyAssetPublication } from './assetPublication';
import { safeDate } from '../utils/safeDate';

const CORE_WORKSPACE_RESOURCES = new Set([
  'assets',
  'domains',
  'calendars',
  'bookings',
  'products',
  'orders',
  'transactions',
  'discounts',
  'leads',
  'pipelines',
  'contacts',
  'conversations',
  'messages',
  'workflows',
  'templates',
  'events',
]);

function formatWorkspaceReadError(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  if (code === 'permission-denied') {
    return 'Workspace data could not be loaded (permission-denied). Check your permissions or Firestore rules.';
  }
  if (code === 'failed-precondition') {
    return 'Workspace data could not be loaded (missing Firestore index).';
  }
  return 'Workspace data could not be loaded.';
}

const isAuthFailure = (error: unknown) => ['permission-denied', 'unauthenticated'].includes((error as { code?: string })?.code || '');
const hasOneShotGetDocs = typeof getDocs === 'function';
const workspaceLoadTimeoutMs = hasOneShotGetDocs ? 9_000 : 4_000;

export function normalizeFirestoreData<T>(val: T): T {
  if (val === null || val === undefined) return val;
  if (typeof val === 'object') {
    const raw = val as unknown as Record<string, unknown>;
    if (val instanceof Date || typeof raw.toDate === 'function' || typeof raw.toMillis === 'function' || typeof raw.seconds === 'number') {
      return (safeDate(val)?.toISOString() ?? null) as unknown as T;
    }
    if (Array.isArray(val)) {
      return val.map(item => normalizeFirestoreData(item)) as unknown as T;
    }
    const res: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val)) {
      res[k] = normalizeFirestoreData(v);
    }
    return res as T;
  }
  return val;
}

// Compatibility boundary for existing editors. No browser persistence or sample fallback.
// All data is scoped by the authenticated tenant, and cleared on account/workspace changes.
const cache = new Map<string, string>();
const parsedEntityCache = new Map<string, { raw: string; value: unknown[] }>();
const subscribers = new Set<() => void>();
const resourceSubscribers = new Map<string, Set<() => void>>();
let tenantId = '';
let workspaceUserId = '';
let loaded = false;
const initializedResources = new Set<string>();
const liveServerInitializedResources = new Set<string>();
const revisions = new Map<string, number>();
// Guards against duplicate Firestore listeners per tenantId/resource (including conversations & scoped messages).
const activeWorkspaceListeners = new Map<string, () => void>();
const TRANSIENT_FIRESTORE_ERROR_CODES = new Set([
  'unavailable',
  'deadline-exceeded',
  'aborted',
  'resource-exhausted',
  'internal',
]);
const RECONNECT_BASE_MS = 4_000;
const RECONNECT_MAX_MS = 60_000;
const RECONNECT_MAX_ATTEMPTS = 4;
const CONVERSATIONS_LISTENER_LIMIT = 100;
const CONVERSATION_MESSAGES_PAGE_SIZE = 40;

function registerWorkspaceListener(key: string, unsubscribe: () => void): () => void {
  const existing = activeWorkspaceListeners.get(key);
  if (existing) {
    activeWorkspaceListeners.delete(key);
    try { existing(); } catch { /* ignore teardown errors */ }
  }
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    if (activeWorkspaceListeners.get(key) === release) {
      activeWorkspaceListeners.delete(key);
    }
    try { unsubscribe(); } catch { /* ignore teardown errors */ }
  };
  activeWorkspaceListeners.set(key, release);
  return release;
}

function nextReconnectDelayMs(attempt: number): number {
  const base = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * Math.pow(2, Math.max(0, attempt - 1)));
  const jitter = Math.round(base * (0.15 * Math.random()));
  return base + jitter;
}
let requestSwrSave: () => void = () => {};
let requestWorkspaceSync: () => void = () => {};
// True while the events listener leaves out automatic save records (dashboard home and Activity).
let eventsWithoutSaves = false;

const SWR_TTL_MS = 15 * 60 * 1000;
const SWR_MAX_ENTRY_CHARS = 180_000;
const ASSET_SUMMARY_SWR_TTL_MS = 30 * 60 * 1000;
const warmAssetSummaryCache = new Map<string, { ts: number; assets: Record<string, unknown>[] }>();
function assetSummaryStorageKey(scope: string, uid: string) {
  return `gos.assets.summary.v1:${scope}:${uid}`;
}
function buildLightweightAssetSummary(asset: Record<string, unknown>): Record<string, unknown> {
  const docObj = (asset.document && typeof asset.document === 'object' ? asset.document : {}) as Record<string, unknown>;
  const funnelObj = (docObj.funnel && typeof docObj.funnel === 'object' ? docObj.funnel : {}) as Record<string, unknown>;
  const rawPages = Array.isArray(docObj.pages) ? docObj.pages : [];
  const lightPages = rawPages.map((p: unknown) => {
    const page = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
    const sectionCount = Array.isArray(page.sections)
      ? page.sections.length
      : (typeof page.sectionCount === 'number' ? page.sectionCount : 0);
    return {
      id: typeof page.id === 'string' ? page.id : '',
      name: typeof page.name === 'string' ? page.name : '',
      path: typeof page.path === 'string' ? page.path : '',
      status: typeof page.status === 'string' ? page.status : 'Draft',
      ...(page.templateSelected === false ? { templateSelected: false } : {}),
      sectionCount,
      sections: [],
    };
  });
  return {
    id: asset.id,
    kind: asset.kind,
    name: asset.name ?? '',
    domain: asset.domain ?? '',
    ...(asset.currency ? { currency: asset.currency } : {}),
    ...(asset.publishedUrl ? { publishedUrl: asset.publishedUrl } : {}),
    image: typeof asset.image === 'string' && !asset.image.startsWith('data:') ? asset.image : '',
    updated: asset.updated ?? '',
    ...(asset.archived ? { archived: true } : {}),
    ...(asset.sampleData ? { sampleData: true } : {}),
    ...(asset.formAsset ? { formAsset: true } : {}),
    description: typeof asset.description === 'string' ? asset.description.slice(0, 160) : '',
    settings: (asset.settings && typeof asset.settings === 'object' ? asset.settings : { seo: '', navigation: '', color: '#7C3AED' }),
    document: {
      funnel: {
        name: funnelObj.name ?? asset.name ?? '',
        status: funnelObj.status ?? 'Draft',
        ...(funnelObj.funnelActive === false ? { funnelActive: false } : {}),
        ...(funnelObj.goalType ? { goalType: funnelObj.goalType } : {}),
        pagesFlow: [],
      },
      pages: lightPages,
      steps: [],
      theme: (docObj.theme && typeof docObj.theme === 'object' ? docObj.theme : {}),
    },
  };
}
function writeAssetSummarySwr(scope: string, uid: string, rawAssetsJson: string | undefined) {
  if (!scope || !uid || !rawAssetsJson) return;
  try {
    const parsed = JSON.parse(rawAssetsJson);
    if (!Array.isArray(parsed)) return;
    const summaries = parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && typeof (item as Record<string, unknown>).id === 'string'))
      .map(buildLightweightAssetSummary);
    const ts = Date.now();
    warmAssetSummaryCache.set(`${scope}:${uid}`, { ts, assets: summaries });
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(assetSummaryStorageKey(scope, uid), JSON.stringify({ ts, assets: summaries }));
    }
  } catch {
    /* ignore storage quota or parse errors */
  }
}
/** Tenant+user-scoped lightweight asset summaries for instant list-hub paint before full builder docs arrive. */
export function readScopedAssetSummaries<T = Record<string, unknown>>(): T[] {
  const authState = store.getState().auth;
  const scope = authState.tenant?.id || '';
  const uid = authState.user?.id || '';
  if (!scope || !uid) return EMPTY_ENTITIES as T[];
  const memKey = `${scope}:${uid}`;
  const mem = warmAssetSummaryCache.get(memKey);
  if (mem && Date.now() - mem.ts <= ASSET_SUMMARY_SWR_TTL_MS) return mem.assets as T[];
  try {
    if (typeof sessionStorage === 'undefined') return EMPTY_ENTITIES as T[];
    const raw = sessionStorage.getItem(assetSummaryStorageKey(scope, uid));
    if (!raw) return EMPTY_ENTITIES as T[];
    const parsed = JSON.parse(raw) as { ts?: number; assets?: Record<string, unknown>[] };
    if (!parsed || typeof parsed.ts !== 'number' || Date.now() - parsed.ts > ASSET_SUMMARY_SWR_TTL_MS || !Array.isArray(parsed.assets)) {
      return EMPTY_ENTITIES as T[];
    }
    warmAssetSummaryCache.set(memKey, { ts: parsed.ts, assets: parsed.assets });
    return parsed.assets as T[];
  } catch {
    return EMPTY_ENTITIES as T[];
  }
}
let cachedAssetsWorkspace: { scope: string; uid: string; rawAssets: string; rawDomains: string; value: { assets: unknown[]; domains: unknown[] } } | null = null;
/** Memoized zero-reparse reader for `entity:assets` + `entity:domains` so unrelated Firestore snapshots never re-parse megabytes of builder JSON. */
export function readCachedAssetsWorkspace(): { assets: unknown[]; domains: unknown[]; sig: string } | null {
  const currentScope = store.getState().auth.tenant?.id || '';
  const currentUid = store.getState().auth.user?.id || '';
  if (!currentScope || !currentUid || tenantId !== currentScope || workspaceUserId !== currentUid) return null;
  const rawAssets = cache.get('entity:assets') ?? '[]';
  const rawDomains = cache.get('entity:domains') ?? '[]';
  const sig = `${currentScope}:${currentUid}:${rawAssets.length}:${rawDomains.length}`;
  if (
    cachedAssetsWorkspace &&
    cachedAssetsWorkspace.scope === currentScope &&
    cachedAssetsWorkspace.uid === currentUid &&
    cachedAssetsWorkspace.rawAssets === rawAssets &&
    cachedAssetsWorkspace.rawDomains === rawDomains
  ) {
    return { ...cachedAssetsWorkspace.value, sig };
  }
  const parseArr = (key: string, raw: string) => {
    const hit = parsedEntityCache.get(key);
    if (hit && hit.raw === raw) return hit.value;
    try {
      const parsed = JSON.parse(raw);
      const arr = Array.isArray(parsed) ? parsed : [];
      parsedEntityCache.set(key, { raw, value: arr });
      return arr;
    } catch {
      return [];
    }
  };
  const value = {
    assets: parseArr('entity:assets', rawAssets),
    domains: parseArr('entity:domains', rawDomains),
  };
  cachedAssetsWorkspace = { scope: currentScope, uid: currentUid, rawAssets, rawDomains, value };
  return { ...value, sig };
}
function swrStorageKey(scope: string, uid: string) {
  return `gos.ws.swr.v2:${scope}:${uid}`;
}
function readWorkspaceSwr(scope: string, uid: string): { entries: [string, string][]; initialized: string[]; permissions?: string[]; eventsWithoutSaves?: boolean } | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(swrStorageKey(scope, uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { ts?: number; entries?: [string, string][]; initialized?: string[]; permissions?: string[]; eventsWithoutSaves?: boolean };
    if (!parsed || typeof parsed.ts !== 'number' || Date.now() - parsed.ts > SWR_TTL_MS) return null;
    if (!Array.isArray(parsed.entries) || !Array.isArray(parsed.initialized)) return null;
    return { entries: parsed.entries, initialized: parsed.initialized, permissions: parsed.permissions, eventsWithoutSaves: parsed.eventsWithoutSaves };
  } catch {
    return null;
  }
}
function writeWorkspaceSwr(scope: string, uid: string, permissions?: string[]) {
  try {
    if (typeof sessionStorage === 'undefined' || !scope || !uid) return;
    const entries: [string, string][] = [];
    const initialized: string[] = [];
    for (const res of initializedResources) {
      if (res === 'workspaceState') {
        initialized.push(res);
        continue;
      }
      const key = `entity:${res}`;
      const val = cache.get(key);
      if (typeof val === 'string' && val.length <= SWR_MAX_ENTRY_CHARS) {
        entries.push([key, val]);
        initialized.push(res);
      }
    }
    for (const [k, v] of cache.entries()) {
      if (!k.startsWith('entity:') && v.length <= 32_000) {
        entries.push([k, v]);
      }
    }
    sessionStorage.setItem(
      swrStorageKey(scope, uid),
      JSON.stringify({ ts: Date.now(), entries, initialized, permissions, eventsWithoutSaves })
    );
    if (initializedResources.has('assets')) {
      writeAssetSummarySwr(scope, uid, cache.get('entity:assets'));
    }
  } catch {
    // Ignore storage quota errors safely.
  }
}
const rawEntitySnapshots = new Map<string, Record<string, any>[]>();
const rawCheckoutRequests = new Map<'tenant' | 'mirror', Record<string, any>[]>();
const commerceResources = new Set(['products', 'orders', 'transactions', 'contacts', 'discounts', 'leads', 'bookings', 'calendars']);
const syncedCommerceLeadSignatures = new Map<string, string>();
let reconcilingCommerce = false;
function recordSignature(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)) : item);
}

function resetRawCommerceCache() {
  rawEntitySnapshots.clear();
  rawCheckoutRequests.clear();
  syncedCommerceLeadSignatures.clear();
}

function reconcileCommerceFromRequests() {
  if (reconcilingCommerce) return;
  reconcilingCommerce = true;
  try { reconcileCommerceSnapshot(); }
  finally { reconcilingCommerce = false; }
}
function reconcileCommerceSnapshot() {
  const byId = new Map<string, Record<string, any>>();
  for (const sourceKey of ['tenant', 'mirror'] as const) {
    for (const item of rawCheckoutRequests.get(sourceKey) ?? []) {
      if (!item || typeof item.id !== 'string' || !item.id) continue;
      const prev = byId.get(item.id);
      if (!prev) {
        byId.set(item.id, item);
      } else {
        const prevDecided = prev.status === 'Approved' || prev.status === 'Rejected';
        const nextDecided = item.status === 'Approved' || item.status === 'Rejected';
        if (nextDecided && !prevDecided) {
          byId.set(item.id, { ...prev, ...item });
        } else if (String(item.decidedAt ?? item.createdAt ?? '') >= String(prev.decidedAt ?? prev.createdAt ?? '')) {
          byId.set(item.id, { ...prev, ...item });
        }
      }
    }
  }
  const requests = [...byId.values()].sort((a, b) =>
    String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''))
  );

  const readEntityList = (res: string): Record<string, any>[] => {
    if (rawEntitySnapshots.has(res)) return [...(rawEntitySnapshots.get(res) ?? [])];
    try {
      const parsed = JSON.parse(cache.get(`entity:${res}`) ?? '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  // 1. Orders
  const baseOrders = readEntityList('orders');
  const ordersById = new Map<string, Record<string, any>>(
    baseOrders.filter(o => o && typeof o.id === 'string').map(o => [o.id, o])
  );
  for (const req of requests) {
    const existing = ordersById.get(req.id) ?? {};
    const orderStatus =
      req.status === 'Approved' || req.status === 'Paid'
        ? 'Paid'
        : req.status === 'Rejected'
          ? 'Rejected'
          : 'Pending';
    const amount = Number(req.totals?.dueToday ?? req.total ?? req.amount ?? existing.amount ?? 0);
    const discount = Number(req.totals?.discount ?? req.discount ?? existing.discount ?? 0);
    const productId = req.productId || req.items?.[0]?.productId || existing.productId || '';
    const productName = req.productName || req.items?.[0]?.productName || existing.productName || 'Product';
    const emailSlug = String(req.customerEmail || existing.customerEmail || req.id)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 24);
    const contactId = req.contactId || existing.contactId || `contact-${emailSlug || req.id.slice(0, 12)}`;
    const items =
      Array.isArray(req.items) && req.items.length
        ? req.items
        : [{ productId, productName, amount, quantity: 1 }];
    const cName = req.customerName || existing.customerName || 'Customer';
    const cEmail = req.customerEmail || existing.customerEmail || '';
    const cPhone = req.customerPhone || existing.customerPhone || '';
    const customerObj = { name: cName, email: cEmail, phone: cPhone };
    ordersById.set(req.id, {
      ...existing,
      id: req.id,
      orderId: req.id,
      source: req.source || existing.source || 'Product checkout',
      productId,
      productName,
      items,
      contactId,
      customer: customerObj,
      customerName: cName,
      customerEmail: cEmail,
      customerPhone: cPhone,
      currency: req.currency || req.totals?.currency || existing.currency || 'USD',
      amount,
      total: amount,
      discountCode: req.discountCode ?? existing.discountCode ?? '',
      discount,
      method: req.method || existing.method || 'Manual transfer',
      transferAccount: req.transferAccount || existing.transferAccount || '',
      createdAt: req.createdAt || existing.createdAt || new Date().toISOString(),
      ...(req.decidedAt ? { decidedAt: req.decidedAt } : {}),
      ...(req.reviewNote ? { reviewNote: req.reviewNote } : {}),
      status: orderStatus,
    });
  }
  const ordersList = [...ordersById.values()].sort((a, b) =>
    String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''))
  );
  if (initializedResources.has('orders') || rawEntitySnapshots.has('orders') || requests.length > 0) {
    cache.set('entity:orders', JSON.stringify(ordersList));
  }

  // 2. Transactions
  const baseTxns = readEntityList('transactions');
  const txnsById = new Map<string, Record<string, any>>(
    baseTxns.filter(t => t && typeof t.id === 'string').map(t => [t.id, t])
  );
  for (const req of requests) {
    const derivedOrder = ordersById.get(req.id);
    if (!derivedOrder) continue;
    const existing = txnsById.get(req.id) ?? {};
    txnsById.set(req.id, {
      ...existing,
      ...derivedOrder,
      customerName: derivedOrder.customerName,
      customerEmail: derivedOrder.customerEmail,
      customerPhone: derivedOrder.customerPhone,
      customer: derivedOrder.customer,
      date: derivedOrder.createdAt,
    });
  }
  const txnsList = [...txnsById.values()].sort((a, b) =>
    String(b.createdAt ?? b.date ?? '').localeCompare(String(a.createdAt ?? a.date ?? ''))
  );
  if (initializedResources.has('transactions') || rawEntitySnapshots.has('transactions') || requests.length > 0) {
    cache.set('entity:transactions', JSON.stringify(txnsList));
  }

  // 3. Contacts (Customers)
  if (initializedResources.has('contacts') || rawEntitySnapshots.has('contacts') || requests.length > 0) {
    const contactsList = [...readEntityList('contacts')];
    for (const order of ordersList) {
      const email = String(order.customerEmail || '').trim().toLowerCase();
      const name = String(order.customerName || '').trim();
      if (!email && !name) continue;
      const exists = contactsList.some(
        c =>
          (email && String(c.email || '').trim().toLowerCase() === email) ||
          (order.contactId && c.id === order.contactId)
      );
      if (!exists) {
        contactsList.push({
          id: order.contactId || `contact-${order.id.slice(0, 12)}`,
          name: name || email.split('@')[0] || 'Customer',
          email: order.customerEmail || '',
          phone: order.customerPhone && order.customerPhone !== '—' ? order.customerPhone : '',
          status: 'Active',
          source: 'Checkout',
          createdAt: order.createdAt || new Date().toISOString(),
        });
      }
    }
    cache.set('entity:contacts', JSON.stringify(contactsList));
  }

  // 4. Discounts
  if (initializedResources.has('discounts') || rawEntitySnapshots.has('discounts')) {
    const discountsList = readEntityList('discounts');
    const nonRejectedOrders = ordersList.filter(o => !/^rejected$/i.test(String(o.status || '')));
    const enrichedDiscounts = discountsList.map(discount => {
      const code = String(discount.code || '').trim().toLowerCase();
      if (!code) return discount;
      const matchingCount = nonRejectedOrders.filter(o => {
        const orderCode = String(o.discountCode || '').trim().toLowerCase();
        if (orderCode && orderCode === code) return true;
        if (!orderCode && Number(o.discount) > 0 && discountsList.length === 1) return true;
        return false;
      }).length;
      return {
        ...discount,
        uses: Math.max(Number(discount.uses) || 0, matchingCount),
      };
    });
    cache.set('entity:discounts', JSON.stringify(enrichedDiscounts));
  }

  // 5. Products & Purchased Product IDs
  const paidOrders = ordersList.filter(o => /^(paid|completed|succeeded)$/i.test(String(o.status || '')));
  let existingPurchased: string[] = [];
  try {
    const parsed = JSON.parse(cache.get('gos_purchased_product_ids') ?? '[]');
    if (Array.isArray(parsed)) existingPurchased = parsed.filter(id => typeof id === 'string');
  } catch {
    existingPurchased = [];
  }
  const purchasedSet = new Set<string>(existingPurchased);
  for (const o of paidOrders) {
    if (o.productId) purchasedSet.add(String(o.productId));
    if (o.productName) purchasedSet.add(String(o.productName));
    if (Array.isArray(o.items)) {
      for (const item of o.items) {
        if (item?.productId) purchasedSet.add(String(item.productId));
        if (item?.productName) purchasedSet.add(String(item.productName));
      }
    }
  }

  if (initializedResources.has('products') || rawEntitySnapshots.has('products')) {
    const productsList = readEntityList('products');
    const enrichedProducts = productsList.map(product => {
      if (!product || typeof product.id !== 'string') return product;
      const pNameLower = String(product.name || '').trim().toLowerCase();
      const matchingOrders = ordersList.filter(o => {
        if (o.productId === product.id) return true;
        if (pNameLower && String(o.productName || '').trim().toLowerCase() === pNameLower) return true;
        if (
          Array.isArray(o.items) &&
          o.items.some(
            (item: any) =>
              (item?.productId || item?.product_id) === product.id ||
              (pNameLower && String(item?.productName || item?.name || '').trim().toLowerCase() === pNameLower)
          )
        ) {
          return true;
        }
        return false;
      });
      if (!matchingOrders.length) return product;

      const prodOrdersMap = new Map<string, Record<string, any>>(
        (Array.isArray(product.config?.orders) ? product.config.orders : [])
          .filter((o: any) => o && typeof o.id === 'string')
          .map((o: any) => [o.id, o])
      );
      for (const o of matchingOrders) {
        const normStatus = /refund/i.test(String(o.status || ''))
          ? 'Refunded'
          : /^rejected$/i.test(String(o.status || ''))
            ? 'Rejected'
            : /^(paid|completed|succeeded)$/i.test(String(o.status || ''))
              ? 'Paid'
              : 'Pending';
        if (normStatus === 'Paid') {
          purchasedSet.add(product.id);
          if (product.name) purchasedSet.add(product.name);
        }
        prodOrdersMap.set(o.id, {
          id: o.id,
          customer: o.customerName || 'Customer',
          email: o.customerEmail || '',
          at: o.createdAt || new Date().toISOString(),
          amount: Number(o.amount ?? o.total ?? 0),
          currency: o.currency || product.config?.currency || 'USD',
          status: normStatus,
          productName: product.name,
        });
      }
      const mergedProdOrders = [...prodOrdersMap.values()].sort((a, b) =>
        String(b.at ?? '').localeCompare(String(a.at ?? ''))
      );
      const paidProdOrders = mergedProdOrders.filter(o => o.status === 'Paid');
      const salesCount = Math.max(Number.parseInt(String(product.sales || '0'), 10) || 0, paidProdOrders.length);
      const currency = product.config?.currency || paidProdOrders[0]?.currency || 'USD';
      const revenueSum = paidProdOrders.reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
      let revenueStr = product.revenue || '$0';
      if (paidProdOrders.length > 0) {
        try {
          revenueStr = new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency,
            maximumFractionDigits: 2,
          }).format(revenueSum).replace(/\u00A0/g, ' ');
        } catch {
          revenueStr = `${currency} ${revenueSum.toFixed(2)}`;
        }
      }
      const prevStats = Array.isArray(product.stats) ? product.stats : [['sales', '0 sales']];
      const hasSalesStat = prevStats.some((s: any) => Array.isArray(s) && s[0] === 'sales');
      const nextStats = hasSalesStat
        ? prevStats.map((s: any) => (Array.isArray(s) && s[0] === 'sales' ? ['sales', `${salesCount} sales`] : s))
        : [['sales', `${salesCount} sales`], ...prevStats];

      const prevStudents = Array.isArray(product.config?.students) ? [...product.config.students] : [];
      for (const po of paidProdOrders) {
        const emailLower = String(po.email || '').trim().toLowerCase();
        if (
          emailLower &&
          !prevStudents.some((s: any) => String(s?.email || '').trim().toLowerCase() === emailLower)
        ) {
          prevStudents.push({
            id: `student-${po.id.slice(0, 10)}`,
            name: po.customer || emailLower.split('@')[0] || 'Student',
            email: po.email,
            status: 'Active',
            progress: 0,
            enrolledAt: String(po.at || new Date().toISOString()).slice(0, 10),
          });
        }
      }

      return {
        ...product,
        sales: String(salesCount),
        revenue: revenueStr,
        stats: nextStats,
        config: product.config
          ? {
              ...product.config,
              orders: mergedProdOrders,
              students: prevStudents,
              experience: product.config.experience
                ? {
                    ...product.config.experience,
                    activeStudents: Math.max(
                      Number(product.config.experience.activeStudents) || 0,
                      prevStudents.filter((s: any) => s?.status === 'Active').length
                    ),
                  }
                : product.config.experience,
            }
          : product.config,
      };
    });
    cache.set('entity:products', JSON.stringify(enrichedProducts));
  }

  cache.set('gos_purchased_product_ids', JSON.stringify([...purchasedSet]));

  // 6. CRM Leads & Contacts Sync from Product Purchases & Orders
  const productsForCrm = readEntityList('products');
  const productByIdOrName = (prodId?: string, prodName?: string): Record<string, any> | undefined => {
    const idStr = String(prodId || '').trim();
    const nameLower = String(prodName || '').trim().toLowerCase();
    return productsForCrm.find(
      p =>
        (idStr && p?.id === idStr) ||
        (nameLower && String(p?.name || '').trim().toLowerCase() === nameLower)
    );
  };

  const normalizePurchasedProductType = (
    rawType?: string,
    rawName?: string
  ): 'Course' | 'Digital Product' | 'Service' => {
    const t = String(rawType || '').trim().toLowerCase();
    if (t.includes('course')) return 'Course';
    if (t.includes('service') || t.includes('booking') || t.includes('consult') || t.includes('session')) {
      return 'Service';
    }
    if (t.includes('digital')) return 'Digital Product';
    const n = String(rawName || '').trim().toLowerCase();
    if (/course|academy|masterclass|bootcamp|cohort|lesson|curriculum/.test(n)) return 'Course';
    if (/service|consult|coaching|session|retainer|agency|audit/.test(n)) return 'Service';
    return 'Digital Product';
  };

  type PurchaseLeadEvent = {
    id: string;
    leadId?: string;
    name: string;
    email: string;
    phone: string;
    productId: string;
    productName: string;
    productType: 'Course' | 'Digital Product' | 'Service';
    amount: number;
    currency: string;
    isPaid: boolean;
    at: string;
    routingPipeline?: string;
    routingStage?: string;
    crmTag?: string;
  };

  const purchaseEventsById = new Map<string, PurchaseLeadEvent>();
  const pushPurchaseEvent = (evt: PurchaseLeadEvent) => {
    if (!evt.id) return;
    const prev = purchaseEventsById.get(evt.id);
    if (!prev || (evt.isPaid && !prev.isPaid)) {
      purchaseEventsById.set(evt.id, evt);
    }
  };

  // (a) From ordersList (includes checkoutRequests + entity:orders)
  for (const o of ordersList) {
    if (!o || /^rejected$/i.test(String(o.status || ''))) continue;
    const matchedProd = productByIdOrName(o.productId || o.items?.[0]?.productId, o.productName || o.items?.[0]?.productName);
    const prodId = String(o.productId || o.items?.[0]?.productId || matchedProd?.id || '').trim();
    const prodName = String(o.productName || o.items?.[0]?.productName || matchedProd?.name || 'Product').trim();
    const prodType = normalizePurchasedProductType(o.productType || o.items?.[0]?.productType || matchedProd?.type, prodName);
    const isPaid = /^(paid|completed|succeeded|approved)$/i.test(String(o.status || ''));
    pushPurchaseEvent({
      id: String(o.id || o.orderId),
      leadId: typeof o.leadId === 'string' ? o.leadId : undefined,
      name: String(o.customerName || o.name || '').trim(),
      email: String(o.customerEmail || o.email || '').trim().toLowerCase(),
      phone: String(o.customerPhone && o.customerPhone !== '—' ? o.customerPhone : (o.phone || '')).trim(),
      productId: prodId,
      productName: prodName,
      productType: prodType,
      amount: Number(o.amount ?? o.total ?? matchedProd?.config?.amount ?? 0) || 0,
      currency: String(o.currency || matchedProd?.config?.currency || 'USD'),
      isPaid,
      at: String(o.decidedAt || o.createdAt || new Date().toISOString()),
      routingPipeline: matchedProd?.config?.crmRouting?.pipelineId,
      routingStage: matchedProd?.config?.crmRouting?.stageId,
      crmTag: matchedProd?.config?.automations?.crmTag,
    });
  }

  // (b) From txnsList (any product transaction not already covered)
  for (const t of txnsList) {
    if (!t || /^rejected$/i.test(String(t.status || ''))) continue;
    const hasProdRef = Boolean(t.productId || t.productName || (Array.isArray(t.items) && t.items.length > 0));
    if (!hasProdRef) continue;
    const matchedProd = productByIdOrName(t.productId || t.items?.[0]?.productId, t.productName || t.items?.[0]?.productName);
    const prodId = String(t.productId || t.items?.[0]?.productId || matchedProd?.id || '').trim();
    const prodName = String(t.productName || t.items?.[0]?.productName || matchedProd?.name || 'Product').trim();
    const prodType = normalizePurchasedProductType(t.productType || t.items?.[0]?.productType || matchedProd?.type, prodName);
    const isPaid = /^(paid|completed|succeeded|approved)$/i.test(String(t.status || 'Paid'));
    pushPurchaseEvent({
      id: String(t.id || t.orderId),
      leadId: typeof t.leadId === 'string' ? t.leadId : undefined,
      name: String(t.customerName || t.customer || t.name || '').trim(),
      email: String(t.customerEmail || t.email || '').trim().toLowerCase(),
      phone: String(t.customerPhone && t.customerPhone !== '—' ? t.customerPhone : (t.phone || '')).trim(),
      productId: prodId,
      productName: prodName,
      productType: prodType,
      amount: Number(t.amount ?? t.total ?? matchedProd?.config?.amount ?? 0) || 0,
      currency: String(t.currency || matchedProd?.config?.currency || 'USD'),
      isPaid,
      at: String(t.createdAt || t.date || new Date().toISOString()),
      routingPipeline: matchedProd?.config?.crmRouting?.pipelineId,
      routingStage: matchedProd?.config?.crmRouting?.stageId,
      crmTag: matchedProd?.config?.automations?.crmTag,
    });
  }

  // (c) From product.config.orders, product.config.students, and retroactive My Purchases / sales > 0
  const currentUser = store.getState().auth.user;
  let synthesizedOrderAdded = false;
  for (const prod of productsForCrm) {
    if (!prod || typeof prod.id !== 'string') continue;
    const prodType = normalizePurchasedProductType(prod.type, prod.name);
    const prodAmount =
      Number(prod.config?.amount) ||
      Number.parseFloat(String(prod.price || '').replace(/[^0-9.]/g, '')) ||
      0;
    const prodCurrency = String(prod.config?.currency || 'USD');
    const configOrders = Array.isArray(prod.config?.orders) ? prod.config.orders : [];
    for (const co of configOrders) {
      if (!co || /^rejected$/i.test(String(co.status || ''))) continue;
      const evtId = String(co.id || `prod-order-${prod.id}-${String(co.email || co.customer || 'buyer').replace(/[^a-z0-9]/gi, '').slice(0, 16)}`);
      pushPurchaseEvent({
        id: evtId,
        name: String(co.customer || co.customerName || co.name || '').trim(),
        email: String(co.email || co.customerEmail || '').trim().toLowerCase(),
        phone: String(co.phone || co.customerPhone || '').trim(),
        productId: prod.id,
        productName: String(prod.name || 'Product'),
        productType: prodType,
        amount: Number(co.amount ?? prodAmount) || 0,
        currency: String(co.currency || prodCurrency),
        isPaid: /^(paid|completed|succeeded|approved)$/i.test(String(co.status || 'Paid')),
        at: String(co.at || co.createdAt || prod.createdAt || new Date().toISOString()),
        routingPipeline: prod.config?.crmRouting?.pipelineId,
        routingStage: prod.config?.crmRouting?.stageId,
        crmTag: prod.config?.automations?.crmTag,
      });
    }
    const configStudents = Array.isArray(prod.config?.students) ? prod.config.students : [];
    for (const st of configStudents) {
      if (!st || /^suspended$/i.test(String(st.status || ''))) continue;
      const stEmail = String(st.email || '').trim().toLowerCase();
      if (!stEmail && !st.name) continue;
      const alreadyCovered = [...purchaseEventsById.values()].some(
        e => e.productId === prod.id && stEmail && e.email === stEmail
      );
      if (alreadyCovered) continue;
      const evtId = String(st.id || `student-${prod.id}-${stEmail.replace(/[^a-z0-9]/g, '').slice(0, 16)}`);
      pushPurchaseEvent({
        id: evtId,
        name: String(st.name || stEmail.split('@')[0] || 'Student').trim(),
        email: stEmail,
        phone: String(st.phone || '').trim(),
        productId: prod.id,
        productName: String(prod.name || 'Product'),
        productType: prodType,
        amount: prodAmount,
        currency: prodCurrency,
        isPaid: !/^pending$/i.test(String(st.status || 'Active')),
        at: String(st.enrolledAt || prod.createdAt || new Date().toISOString()),
        routingPipeline: prod.config?.crmRouting?.pipelineId,
        routingStage: prod.config?.crmRouting?.stageId,
        crmTag: prod.config?.automations?.crmTag,
      });
    }

    // (d) Retroactive My Purchases / recorded product sales without an explicit buyer record yet
    const inPurchasedSet =
      purchasedSet.has(prod.id) ||
      (prod.name && purchasedSet.has(String(prod.name))) ||
      [...purchasedSet].some(
        k =>
          k.toLowerCase() === prod.id.toLowerCase() ||
          (prod.name && k.toLowerCase() === String(prod.name).toLowerCase())
      );
    const hasRecordedSale = (Number.parseInt(String(prod.sales || '0'), 10) || 0) > 0;
    const hasAnyEventForProduct = [...purchaseEventsById.values()].some(
      e =>
        e.productId === prod.id ||
        (prod.name && e.productName.toLowerCase() === String(prod.name).toLowerCase())
    );
    if ((inPurchasedSet || hasRecordedSale) && !hasAnyEventForProduct && currentUser) {
      const fallbackEmail = String(currentUser.email || '').trim().toLowerCase();
      const fallbackName = String(currentUser.name || fallbackEmail.split('@')[0] || 'Customer').trim();
      const synthId = `purchase-${prod.id.replace(/[^a-z0-9_-]/gi, '').slice(0, 28)}`;
      const at = String(prod.updatedAt || prod.createdAt || new Date().toISOString());
      pushPurchaseEvent({
        id: synthId,
        name: fallbackName,
        email: fallbackEmail,
        phone: '',
        productId: prod.id,
        productName: String(prod.name || 'Product'),
        productType: prodType,
        amount: prodAmount,
        currency: prodCurrency,
        isPaid: true,
        at,
        routingPipeline: prod.config?.crmRouting?.pipelineId,
        routingStage: prod.config?.crmRouting?.stageId,
        crmTag: prod.config?.automations?.crmTag,
      });
      if (!ordersById.has(synthId)) {
        const synthOrder = {
          id: synthId,
          orderId: synthId,
          source: 'Services',
          productId: prod.id,
          productName: String(prod.name || 'Product'),
          productType: prodType,
          items: [{ productId: prod.id, productName: String(prod.name || 'Product'), productType: prodType, amount: prodAmount, quantity: 1 }],
          customerName: fallbackName,
          customerEmail: fallbackEmail,
          customerPhone: '',
          currency: prodCurrency,
          amount: prodAmount,
          total: prodAmount,
          discount: 0,
          method: 'Verified purchase',
          createdAt: at,
          status: 'Paid',
        };
        ordersById.set(synthId, synthOrder);
        txnsById.set(synthId, { ...synthOrder, date: at });
        synthesizedOrderAdded = true;
      }
    }
  }

  if (synthesizedOrderAdded) {
    const updatedOrders = [...ordersById.values()].sort((a, b) =>
      String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''))
    );
    const updatedTxns = [...txnsById.values()].sort((a, b) =>
      String(b.createdAt ?? b.date ?? '').localeCompare(String(a.createdAt ?? a.date ?? ''))
    );
    cache.set('entity:orders', JSON.stringify(updatedOrders));
    cache.set('entity:transactions', JSON.stringify(updatedTxns));
  }

  if (
    purchaseEventsById.size > 0 &&
    (initializedResources.has('leads') || rawEntitySnapshots.has('leads') || requests.length > 0 || purchasedSet.size > 0)
  ) {
    const buyerGroups = new Map<string, PurchaseLeadEvent[]>();
    for (const evt of purchaseEventsById.values()) {
      const phoneDigits = evt.phone.replace(/\D/g, '');
      const buyerKey = evt.email
        ? `email:${evt.email}`
        : phoneDigits.length >= 7
          ? `phone:${phoneDigits}`
          : evt.name
            ? `name:${evt.name.toLowerCase()}:${evt.productId}`
            : `order:${evt.id}`;
      const list = buyerGroups.get(buyerKey) ?? [];
      list.push(evt);
      buyerGroups.set(buyerKey, list);
    }

    const mergedLeads = [...readEntityList('leads')];
    const leadsToPersistInFirestore: Record<string, any>[] = [];
    const earlyStages = new Set(['LEAD_CAPTURED', 'CONTACT_CREATED', 'QUALIFIED', 'BOOKING']);

    for (const [buyerKey, events] of buyerGroups.entries()) {
      events.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
      const latest = events[0];
      const slug = buyerKey.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 24) || latest.id.slice(0, 16);
      const defaultLeadId = latest.leadId || `lead-order-${slug}`;
      const eventOrderIds = new Set(events.map(e => e.id));

      const existingIdx = mergedLeads.findIndex(lead => {
        if (!lead || typeof lead.id !== 'string') return false;
        if (lead.id === defaultLeadId || (latest.leadId && lead.id === latest.leadId)) return true;
        if (latest.email && String(lead.email || '').trim().toLowerCase() === latest.email) return true;
        if (lead.orderId && eventOrderIds.has(String(lead.orderId))) return true;
        const leadPhone = String(lead.phone || '').replace(/\D/g, '');
        const evtPhone = latest.phone.replace(/\D/g, '');
        if (evtPhone.length >= 7 && leadPhone === evtPhone) return true;
        return false;
      });

      const existing = existingIdx >= 0 ? mergedLeads[existingIdx] : undefined;
      const paidEvents = events.filter(e => e.isPaid);
      const hasPaid = paidEvents.length > 0;
      const primaryEvents = hasPaid ? paidEvents : events;
      const primaryCurrency = primaryEvents[0]?.currency || existing?.currency || 'USD';
      const sumValue = primaryEvents.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      const productNames = [...new Set(events.map(e => e.productName).filter(Boolean))];
      const productTypes = [...new Set(events.map(e => e.productType).filter(Boolean))];
      const routingPipeline = paidEvents.find(e => e.routingPipeline)?.routingPipeline || events.find(e => e.routingPipeline)?.routingPipeline;
      const routingStage = paidEvents.find(e => e.routingStage)?.routingStage || events.find(e => e.routingStage)?.routingStage;
      const crmTags = [...new Set(events.map(e => e.crmTag).filter((t): t is string => Boolean(t && t.trim())))];

      const resolvedId = existing?.id || defaultLeadId;
      const resolvedName =
        existing?.name ||
        events.find(e => e.name)?.name ||
        (latest.email ? latest.email.split('@')[0] : 'Customer');
      const resolvedEmail = existing?.email || latest.email || '';
      const resolvedPhone = existing?.phone || events.find(e => e.phone)?.phone || '';

      let resolvedStage = existing?.lifecycleStage || existing?.stage || (hasPaid ? (routingStage || 'PAYMENT_COMPLETED') : 'CONTACT_CREATED');
      if (hasPaid && (!existing || earlyStages.has(String(resolvedStage)))) {
        resolvedStage = routingStage || 'PAYMENT_COMPLETED';
      }

      const prevAttached: Record<string, any>[] = Array.isArray(existing?.attachedProducts) ? [...existing.attachedProducts] : [];
      for (const e of events) {
        if (!e.productId && !e.productName) continue;
        const pid = e.productId || `prod-${e.productName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16)}`;
        const existingIdxAtt = prevAttached.findIndex(
          item =>
            item?.productId === pid ||
            (e.productName && String(item?.productName || '').toLowerCase() === e.productName.toLowerCase())
        );
        if (existingIdxAtt < 0) {
          prevAttached.push({
            productId: pid,
            productName: e.productName || 'Product',
            productType: e.productType,
            attachedAt: e.at || new Date().toISOString(),
          });
        } else if (!prevAttached[existingIdxAtt]?.productType) {
          prevAttached[existingIdxAtt] = {
            ...prevAttached[existingIdxAtt],
            productType: e.productType,
          };
        }
      }

      const prevActivities: Record<string, any>[] = Array.isArray(existing?.activities) ? [...existing.activities] : [];
      for (const e of events) {
        const actId = e.isPaid ? `act-paid-${e.id}` : `act-checkout-${e.id}`;
        const altActId = `act-order-${e.id}`;
        if (!prevActivities.some(a => a?.id === actId || a?.id === altActId)) {
          prevActivities.unshift({
            id: actId,
            type: 'payment',
            title: e.isPaid ? `${e.productType} purchased` : 'Order submitted',
            detail: `${e.productType}: ${e.productName} · ${e.currency} ${Number(e.amount || 0).toFixed(2)}`,
            at: e.at || new Date().toISOString(),
          });
        }
      }

      const prevTags: string[] = Array.isArray(existing?.tags)
        ? existing.tags.filter(t => !/^checkout$/i.test(String(t || '').trim()))
        : [];
      const nextTags = [
        ...new Set([
          ...productTypes,
          ...(productNames.slice(0, 2)),
          ...(hasPaid ? ['Customer'] : []),
          ...crmTags,
          ...prevTags,
        ]),
      ];

      const avatarInitials =
        existing?.avatar ||
        resolvedName
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((part: string) => part[0])
          .join('')
          .toUpperCase() ||
        'C';

      const resolvedSource =
        !existing?.source || /^(checkout|service|services)$/i.test(String(existing.source).trim())
          ? 'Services'
          : existing.source;

      const typedInterest = events
        .map(e => `${e.productType}: ${e.productName}`)
        .filter((v, idx, arr) => arr.indexOf(v) === idx)
        .join(', ');

      const nextLead: Record<string, any> = {
        ...(existing || {
          company: '',
          owner: 'Unassigned',
          color: 'mint',
          bookingStatus: 'Not Scheduled',
          hasWhatsAppConsent: Boolean(resolvedPhone),
          hasMessagingConsent: true,
          hasEmailConsent: Boolean(resolvedEmail),
          notes: [],
          createdAt: events[events.length - 1]?.at || new Date().toISOString(),
        }),
        id: resolvedId,
        name: resolvedName,
        email: resolvedEmail,
        phone: resolvedPhone,
        avatar: avatarInitials,
        source: resolvedSource,
        pipelineId: existing?.pipelineId || routingPipeline || 'main',
        stage: resolvedStage,
        lifecycleStage: resolvedStage,
        value: Math.max(Number(existing?.value) || 0, sumValue),
        currency: existing?.currency || primaryCurrency,
        interest:
          existing?.interest && !productNames.includes(String(existing.interest).trim())
            ? existing.interest
            : typedInterest || productNames.join(', '),
        orderId: latest.id || existing?.orderId,
        qualificationStatus: hasPaid ? 'Qualified' : (existing?.qualificationStatus || 'Pending'),
        followUpState: hasPaid ? 'CUSTOMER' : (existing?.followUpState || 'CONTACTED'),
        tags: nextTags,
        attachedProducts: prevAttached,
        activities: prevActivities,
        lastActivity: existing?.lastActivity && String(existing.lastActivity) > String(latest.at || '') ? existing.lastActivity : (latest.at || 'Just now'),
      };

      if (existingIdx >= 0) {
        if (JSON.stringify(mergedLeads[existingIdx]) !== JSON.stringify(nextLead)) {
          mergedLeads[existingIdx] = nextLead;
          leadsToPersistInFirestore.push(nextLead);
        }
      } else {
        mergedLeads.unshift(nextLead);
        leadsToPersistInFirestore.push(nextLead);
      }
    }

    cache.set('entity:leads', JSON.stringify(mergedLeads));

    const activeScope = tenantId || store.getState().auth.tenant?.id || '';
    if (activeScope && leadsToPersistInFirestore.length > 0) {
      for (const lead of leadsToPersistInFirestore) {
        store.dispatch({ type: 'crm/setLeadBackend', payload: { scope: activeScope, id: lead.id, backend: 'firestore' } });
        const sigKey = `${activeScope}:${lead.id}`;
        const sig = recordSignature(lead)!;
        if (syncedCommerceLeadSignatures.get(sigKey) !== sig) {
          syncedCommerceLeadSignatures.set(sigKey, sig);
          void setDoc(doc(db, 'tenants', activeScope, 'leads', lead.id), encodeFirestoreValue(lead), { merge: true }).catch(() => {});
        }
      }
    }

    try {
      const currentCrm = store.getState().crm;
      const combinedLeads = mergeCRMLeads(mergedLeads as CanonicalLead[], currentCrm.leads);
      if (combinedLeads.length !== currentCrm.leads.length || JSON.stringify(combinedLeads) !== JSON.stringify(currentCrm.leads)) {
        store.dispatch(hydrateCRM({
          leads: combinedLeads,
          pipelines: currentCrm.pipelines,
          workspaceScope: activeScope || currentCrm.apiLeadScope,
        }));
      }
      scheduleNotify();
    } catch {
      /* ignore sync error */
    }
  }

  // 7. CRM Leads Sync from Pending Screening Submissions & Bookings
  let pendingScreeningLeads: Record<string, any>[] = [];
  if (typeof window !== 'undefined') {
    try {
      const rawPending = window.localStorage.getItem('gos.booking.pending-leads.v1');
      if (rawPending) {
        const parsedPending = JSON.parse(rawPending);
        if (Array.isArray(parsedPending)) {
          pendingScreeningLeads = parsedPending.filter(item => item && typeof item.id === 'string');
        }
      }
    } catch {
      pendingScreeningLeads = [];
    }
  }

  const bookingsList = readEntityList('bookings');
  if (
    (pendingScreeningLeads.length > 0 || bookingsList.length > 0) &&
    (initializedResources.has('leads') || rawEntitySnapshots.has('leads') || pendingScreeningLeads.length > 0)
  ) {
    const currentLeads = (() => {
      try {
        const parsed = JSON.parse(cache.get('entity:leads') ?? 'null');
        if (Array.isArray(parsed)) return [...parsed];
      } catch {}
      return [...readEntityList('leads')];
    })();
    const bookingLeadsToPersist: Record<string, any>[] = [];

    // (a) Reconcile pending screening leads (disqualified screening submissions)
    for (const pLead of pendingScreeningLeads) {
      const pEmail = String(pLead.email || '').trim().toLowerCase();
      const pPhone = String(pLead.phone || '').replace(/\D/g, '');
      const idx = currentLeads.findIndex(lead => {
        if (!lead || typeof lead.id !== 'string') return false;
        if (lead.id === pLead.id) return true;
        if (pEmail && String(lead.email || '').trim().toLowerCase() === pEmail) return true;
        if (pPhone.length >= 7 && String(lead.phone || '').replace(/\D/g, '') === pPhone) return true;
        return false;
      });
      if (idx < 0) {
        currentLeads.unshift(pLead);
        if (/^[a-f0-9]{32}$/.test(pLead.id)) bookingLeadsToPersist.push(pLead);
      } else {
        const existing = currentLeads[idx];
        const alreadyBooked = existing.bookingStatus === 'Booked' || existing.bookingStatus === 'Completed';
        const mergedTags = [
          ...new Set([
            ...(Array.isArray(existing.tags) ? existing.tags : []),
            ...(alreadyBooked ? ['Booking'] : Array.isArray(pLead.tags) ? pLead.tags : ['Booking', 'Pending Booking']),
          ]),
        ];
        const mergedNotes = [
          ...new Set([
            ...(Array.isArray(pLead.notes) ? pLead.notes : []),
            ...(Array.isArray(existing.notes) ? existing.notes : []),
          ]),
        ];
        const mergedActivities = [
          ...(Array.isArray(pLead.activities) ? pLead.activities : []),
          ...(Array.isArray(existing.activities) ? existing.activities : []).filter(
            (a: any) => !Array.isArray(pLead.activities) || !pLead.activities.some((pa: any) => pa?.id === a?.id)
          ),
        ];
        const nextLead = {
          ...existing,
          name: existing.name || pLead.name,
          email: existing.email || pLead.email,
          phone: existing.phone || pLead.phone,
          source: existing.source || 'Booking',
          pipelineId: existing.pipelineId || pLead.pipelineId || 'main',
          stage: existing.stage || pLead.stage || 'LEAD_CAPTURED',
          lifecycleStage: existing.lifecycleStage || pLead.lifecycleStage || 'LEAD_CAPTURED',
          bookingStatus: alreadyBooked ? existing.bookingStatus : 'Pending Booking',
          qualificationStatus: alreadyBooked ? existing.qualificationStatus : 'Unqualified',
          interest: existing.interest || pLead.interest,
          tags: mergedTags,
          notes: mergedNotes,
          activities: mergedActivities,
          lastActivity:
            String(pLead.lastActivity || '') > String(existing.lastActivity || '')
              ? pLead.lastActivity
              : existing.lastActivity,
        };
        if (JSON.stringify(existing) !== JSON.stringify(nextLead)) {
          currentLeads[idx] = nextLead;
          if (/^[a-f0-9]{32}$/.test(nextLead.id)) bookingLeadsToPersist.push(nextLead);
        }
      }
    }

    // (b) Reconcile appointments from entity:bookings
    const calendarsList = readEntityList('calendars');
    for (const b of bookingsList) {
      if (!b || typeof b.id !== 'string' || b.status === 'Canceled') continue;
      const bEmail = String(b.email || '').trim().toLowerCase();
      const bPhone = String(b.whatsapp || '').replace(/\D/g, '');
      const cal = calendarsList.find(c => c?.id === b.calendarId);
      const isPendingApt = b.status === 'Pending';
      const idx = currentLeads.findIndex(lead => {
        if (!lead || typeof lead.id !== 'string') return false;
        if (lead.bookingId === b.id || lead.id === `lead-booking-${b.id}`) return true;
        if (bEmail && String(lead.email || '').trim().toLowerCase() === bEmail) return true;
        if (bPhone.length >= 7 && String(lead.phone || '').replace(/\D/g, '') === bPhone) return true;
        return false;
      });
      if (idx < 0 && (bEmail || b.name)) {
        const fullName = String(b.name || (bEmail ? bEmail.split('@')[0] : 'Invitee')).trim();
        const stage = isPendingApt
          ? cal?.crmRouting?.stageId || 'LEAD_CAPTURED'
          : cal?.crmRouting?.stageId || 'BOOKING';
        const now = b.createdAt || b.start || new Date().toISOString();
        const newLead = {
          id: b.leadId || `lead-booking-${b.id}`,
          bookingId: b.id,
          name: fullName,
          email: bEmail,
          phone: String(b.whatsapp || '').trim(),
          company: '',
          source: 'Booking',
          owner: 'Unassigned',
          value: Number(b.payment?.amount || 0) || 0,
          currency: b.payment?.currency || 'USD',
          pipelineId: cal?.crmRouting?.pipelineId || 'main',
          stage,
          lifecycleStage: stage,
          bookingStatus: isPendingApt ? 'Pending Booking' : 'Booked',
          qualificationStatus: isPendingApt ? 'Pending' : 'Qualified',
          followUpState: isPendingApt ? 'NEW' : 'BOOKED',
          interest: `${b.serviceName || cal?.name || 'Booking'} (${b.date || ''} ${b.time || ''})`.trim(),
          avatar:
            fullName
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((part: string) => part[0])
              .join('')
              .toUpperCase() || 'B',
          color: isPendingApt ? 'amber' : 'lilac',
          hasWhatsAppConsent: Boolean(b.whatsapp),
          hasMessagingConsent: true,
          hasEmailConsent: Boolean(bEmail),
          tags: isPendingApt ? ['Booking', 'Pending Booking'] : ['Booking'],
          notes: [],
          activities: [
            {
              id: `act-booking-${b.id}`,
              type: 'booking',
              title: isPendingApt ? 'Booking request pending' : 'Appointment booked',
              detail: `${b.serviceName || cal?.name || 'Appointment'} · ${b.date || ''} ${b.time || ''}`.trim(),
              at: now,
            },
          ],
          lastActivity: now,
          createdAt: now,
        };
        currentLeads.unshift(newLead);
        // Only the booking backend owns contact creation. Provisional rows stay local.
      }
    }

    // Retire only the known legacy mirror when its server-owned booking contact
    // has arrived. Preserve notes, activities and CRM settings atomically.
    const cleanupScope = tenantId || store.getState().auth.tenant?.id || '';
    if (cleanupScope) for (const legacy of currentLeads) {
      if (!/^lead-(booking|screening)-/.test(legacy?.id || '')) continue;
      const canonical = currentLeads.find(item => isLegacyBookingMirror(legacy, item));
      if (!canonical) continue;
      const signatureKey = `booking-cleanup:${cleanupScope}:${legacy.id}`;
      const signature = JSON.stringify([canonical, legacy]);
      if (syncedCommerceLeadSignatures.get(signatureKey) === signature) continue;
      syncedCommerceLeadSignatures.set(signatureKey, signature);
      void runTransaction(db, async transaction => {
        const canonicalRef = doc(db, 'tenants', cleanupScope, 'leads', canonical.id);
        const legacyRef = doc(db, 'tenants', cleanupScope, 'leads', legacy.id);
        const [server, mirror] = await Promise.all([transaction.get(canonicalRef), transaction.get(legacyRef)]);
        if (!server.exists() || !mirror.exists()) return;
        const primary = { ...decodeFirestoreValue(server.data()), id: server.id };
        const secondary = { ...decodeFirestoreValue(mirror.data()), id: mirror.id };
        const merged = mergeCRMLeads([primary], [secondary]);
        if (merged.length !== 1) return;
        transaction.set(canonicalRef, encodeFirestoreValue(merged[0]), { merge: true });
        transaction.delete(legacyRef);
      }).catch(() => { syncedCommerceLeadSignatures.delete(signatureKey); });
    }
    cache.set('entity:leads', JSON.stringify(mergeCRMLeads([], currentLeads)));
    const activeScopeBooking = tenantId || store.getState().auth.tenant?.id || '';
    if (activeScopeBooking && bookingLeadsToPersist.length > 0) {
      for (const lead of bookingLeadsToPersist) {
        store.dispatch({ type: 'crm/setLeadBackend', payload: { scope: activeScopeBooking, id: lead.id, backend: 'firestore' } });
        const sigKey = `${activeScopeBooking}:${lead.id}`;
        const sig = recordSignature(lead)!;
        if (syncedCommerceLeadSignatures.get(sigKey) !== sig) {
          syncedCommerceLeadSignatures.set(sigKey, sig);
          void setDoc(doc(db, 'tenants', activeScopeBooking, 'leads', lead.id), encodeFirestoreValue(lead), { merge: true }).catch(() => {});
        }
      }
      try {
        const currentCrm = store.getState().crm;
        const combinedLeads = mergeCRMLeads(currentLeads as CanonicalLead[], currentCrm.leads);
        store.dispatch(hydrateCRM({
          leads: combinedLeads,
          pipelines: currentCrm.pipelines,
          workspaceScope: activeScopeBooking || currentCrm.apiLeadScope,
        }));
        scheduleNotify();
      } catch {
        /* ignore sync error */
      }
    }
  }
}
const entityCollections = ['products', 'calendars', 'bookings', 'contacts', 'leads', 'pipelines', 'conversations', 'messages', 'workflows', 'knowledge', 'templates', 'discounts', 'transactions', 'orders', 'events', 'assets', 'domains', 'copilotConversations', 'members', 'userTemplates'] as const;
function entityFor(key: string): string | undefined {
  if (key.startsWith('gos-commerce-products-v1:') && !key.includes(':preview:') && !key.endsWith(':settings') && !key.endsWith(':order-drafts')) return 'products';
  return ({ 'gos.booking-links.v1': 'calendars', 'gos.booking.appointments.v2': 'bookings', 'gos.booking.contacts.v2': 'contacts', 'gos-crm-leads-v1': 'leads', 'gos-crm-pipelines-v1': 'pipelines', 'gos.inbox.conversations.v1': 'conversations', 'gos.ai-followup.workflows.v1': 'workflows', 'gos.ai-followup.knowledge.v1': 'knowledge', 'gos.ai-followup.templates.v1': 'templates', 'gos-discounts-v1': 'discounts', 'gos-commerce-transactions': 'transactions' } as Record<string, string>)[key] ?? (key.startsWith('entity:') ? key.slice(7) : undefined);
}
const cacheKey = (key: string) => entityFor(key) ? `entity:${entityFor(key)}` : key;
const resourcePermissions: Record<string, string> = { products: 'products', discounts: 'products', transactions: 'products', orders: 'products', calendars: 'booking', bookings: 'booking', leads: 'crm', contacts: 'crm', pipelines: 'crm', conversations: 'inbox', messages: 'inbox', workflows: 'follow-up', templates: 'follow-up', knowledge: 'settings', assets: 'funnels', domains: 'funnels', copilotConversations: 'copilot', events: 'home', userTemplates: 'home' };
function notify(key: string | null = null, resources: readonly string[] | 'all' = 'all') {
  subscribers.forEach(fn => fn());
  if (resources === 'all') {
    resourceSubscribers.forEach(set => set.forEach(fn => fn()));
  } else {
    for (const resource of resources) {
      resourceSubscribers.get(resource)?.forEach(fn => fn());
    }
  }
  window.dispatchEvent(new StorageEvent('storage', { key }));
  window.dispatchEvent(new CustomEvent('gos-booking-change', { detail: key }));
  window.dispatchEvent(new Event('gos-settings-changed'));
}
function subscribe(fn: () => void) { subscribers.add(fn); return () => { subscribers.delete(fn); }; }
function subscribeResource(resource: string, fn: () => void) {
  let set = resourceSubscribers.get(resource);
  if (!set) {
    set = new Set();
    resourceSubscribers.set(resource, set);
  }
  set.add(fn);
  return () => {
    set?.delete(fn);
    if (set && set.size === 0) resourceSubscribers.delete(resource);
  };
}
// Firestore delivers each collection snapshot in its own task. Notifying synchronously on every
// one re-rendered every workspace consumer (and every `storage`/settings listener) N times in a
// row. Snapshot-driven changes are coalesced into a single batched frame update instead.
let scheduledNotify: ReturnType<typeof setTimeout> | null = null;
let scheduledNotifyFrame: number | null = null;
let pendingNotifyResources: Set<string> | 'all' | null = null;
let pendingCommerceReconcile: (() => void) | null = null;
let scheduledCommerceReconcile: ReturnType<typeof setTimeout> | null = null;
let scheduledCommerceIdle: number | null = null;
function flushScheduledCommerceReconcile() {
  if (scheduledCommerceReconcile !== null) {
    clearTimeout(scheduledCommerceReconcile);
    scheduledCommerceReconcile = null;
  }
  if (scheduledCommerceIdle !== null && typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
    window.cancelIdleCallback(scheduledCommerceIdle);
    scheduledCommerceIdle = null;
  }
  const run = pendingCommerceReconcile;
  pendingCommerceReconcile = null;
  run?.();
}
function scheduleCommerceReconcile(onAfter: () => void) {
  pendingCommerceReconcile = onAfter;
  if (scheduledCommerceReconcile !== null || scheduledCommerceIdle !== null) return;
  // Debounce snapshot bursts and defer heavy reconciliation to idle time so it never triggers
  // main-thread setTimeout violations on routes like /dashboard/inbox.
  scheduledCommerceReconcile = setTimeout(() => {
    scheduledCommerceReconcile = null;
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      scheduledCommerceIdle = window.requestIdleCallback(() => {
        scheduledCommerceIdle = null;
        flushScheduledCommerceReconcile();
      }, { timeout: 2000 });
    } else {
      flushScheduledCommerceReconcile();
    }
  }, 120);
}
function cancelScheduledCommerceReconcile() {
  if (scheduledCommerceReconcile !== null) {
    clearTimeout(scheduledCommerceReconcile);
    scheduledCommerceReconcile = null;
  }
  if (scheduledCommerceIdle !== null && typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
    window.cancelIdleCallback(scheduledCommerceIdle);
    scheduledCommerceIdle = null;
  }
  pendingCommerceReconcile = null;
}
function scheduleNotify(resource?: string | readonly string[]) {
  if (!resource) {
    pendingNotifyResources = 'all';
  } else if (pendingNotifyResources !== 'all') {
    const next = pendingNotifyResources ?? new Set<string>();
    if (typeof resource === 'string') next.add(resource);
    else for (const item of resource) next.add(item);
    pendingNotifyResources = next;
  }
  if (scheduledNotify !== null || scheduledNotifyFrame !== null) return;
  scheduledNotify = setTimeout(() => {
    scheduledNotify = null;
    const dispatch = () => {
      scheduledNotifyFrame = null;
      const pending = pendingNotifyResources;
      pendingNotifyResources = null;
      notify(null, pending === null || pending === 'all' ? 'all' : [...pending]);
    };
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function' && typeof document !== 'undefined' && !document.hidden) {
      scheduledNotifyFrame = window.requestAnimationFrame(dispatch);
    } else {
      dispatch();
    }
  }, 80);
}
function cancelScheduledNotify() {
  if (scheduledNotify !== null) { clearTimeout(scheduledNotify); scheduledNotify = null; }
  if (scheduledNotifyFrame !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
    window.cancelAnimationFrame(scheduledNotifyFrame);
    scheduledNotifyFrame = null;
  }
  pendingNotifyResources = null;
  cancelScheduledCommerceReconcile();
}
const assetPersistence = createAssetPersistence({
  scope: () => loaded ? tenantId : '',
  read: () => ({ assets: JSON.parse(cache.get('entity:assets') ?? '[]'), domains: JSON.parse(cache.get('entity:domains') ?? '[]') }),
  publish: value => {
    cache.set('entity:assets', JSON.stringify(value.assets));
    cache.set('entity:domains', JSON.stringify(value.domains));
    requestSwrSave();
    notify('gos.assets.workspace.v1', ['assets', 'domains']);
  },
  commit: async (scope, writes) => {
    const batch = writeBatch(db);
    let mutations = 0;
    for (const write of writes) {
      const ref = doc(db, 'tenants', scope, write.resource, write.id);
      if (write.value) {
        const value = { ...write.value };
        // Domain binding is owned by the Hosting callable. A draft save must
        // never overwrite a domain verified concurrently by another member.
        if (write.resource === 'assets') { delete value.domain; delete value.publishedUrl; }
        batch.set(ref, encodeFirestoreValue(value), { mergeFields: Object.keys(value) });
        mutations++;
      } else if (liveServerInitializedResources.has(write.resource)) {
        batch.delete(ref);
        mutations++;
      }
    }
    if (!mutations) return;
    await batch.commit();
  },
});
export const flushAssetWrites = () => assetPersistence.flush();
/** Reflect the committed release without issuing a second, potentially stale editor save. */
export function reflectAssetPublication(published: import('../pages/asset-model').Asset, result: { url: string; draftChanged: boolean }) {
  const assets = JSON.parse(cache.get('entity:assets') ?? '[]');
  cache.set('entity:assets', JSON.stringify(assets.map((asset: import('../pages/asset-model').Asset) => applyAssetPublication(asset, published, result))));
  requestSwrSave();
  notify('gos.assets.workspace.v1', ['assets', 'domains']);
}

export function reflectAssetUnpublication(assetId: string) {
  const assets = JSON.parse(cache.get('entity:assets') ?? '[]');
  cache.set(
    'entity:assets',
    JSON.stringify(
      assets.map((asset: import('../pages/asset-model').Asset) =>
        asset.id !== assetId
          ? asset
          : {
              ...asset,
              publishedUrl: '',
              document: {
                ...asset.document,
                funnel: { ...asset.document.funnel, status: 'Draft' },
                pages: asset.document.pages.map(page => ({ ...page, status: 'Draft' })),
              },
            }
      )
    )
  );
  requestSwrSave();
  notify('gos.assets.workspace.v1', ['assets', 'domains']);
}
/** True once the current tenant workspace has loaded every listed resource. */
export function workspaceResourcesReady(resources: readonly string[]) { return !!tenantId && tenantId === store.getState().auth.tenant?.id && workspaceUserId === store.getState().auth.user?.id && loaded && resources.every(resource => initializedResources.has(resource)); }
/** Waits briefly for a workspace resource to finish initializing on shell-immediate routes (e.g. cold-start template save). */
export function waitForWorkspaceResource(resource: string, timeoutMs = 6000): Promise<boolean> {
  if (workspaceResourcesReady([resource])) return Promise.resolve(true);
  requestWorkspaceSync();
  return new Promise(resolve => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      unsub();
      resolve(ok);
    };
    const unsub = subscribe(() => {
      if (workspaceResourcesReady([resource])) finish(true);
    });
    const timer = window.setTimeout(() => finish(workspaceResourcesReady([resource])), timeoutMs);
    if (workspaceResourcesReady([resource])) finish(true);
  });
}
/** True once a live server snapshot (not just SWR cache) has initialized this resource. */
export function resourceServerReady(resource: string) { return !!tenantId && tenantId === store.getState().auth.tenant?.id && workspaceUserId === store.getState().auth.user?.id && liveServerInitializedResources.has(resource); }
/** Reactive variant used to avoid flashing "not found" before the first live Firestore snapshot returns. */
export function useResourceServerReady(resource: string): boolean {
  return useSyncExternalStore(subscribe, () => resourceServerReady(resource));
}
/** Reactive variant used by streaming dashboard cards; pauses while detached in keep-alive. */
export function useWorkspaceResourcesReady(resources: readonly string[]): boolean {
  const isTabActive = useKeepAliveTabActive();
  const signature = resources.join('|');
  const resourceList = useMemo(() => (signature ? signature.split('|') : []), [signature]);
  const lastReadyRef = useRef(false);
  const sub = useCallback(
    (onChange: () => void) => (isTabActive ? subscribe(onChange) : () => {}),
    [isTabActive],
  );
  const getSnapshot = useCallback(() => {
    if (!isTabActive) return lastReadyRef.current;
    const next = workspaceResourcesReady(resourceList);
    lastReadyRef.current = next;
    return next;
  }, [isTabActive, resourceList]);
  return useSyncExternalStore(sub, getSnapshot, () => false);
}
export const cloudStorage = {
  getItem(key: string): string | null {
    if (tenantId !== store.getState().auth.tenant?.id || workspaceUserId !== store.getState().auth.user?.id) return null;
    if (key === 'gos.assets.workspace.v1') return JSON.stringify({ assets: JSON.parse(cache.get('entity:assets') ?? '[]'), domains: JSON.parse(cache.get('entity:domains') ?? '[]') });
    return cache.get(cacheKey(key)) ?? null;
  },
  setItem(key: string, value: string, options?: { silent?: boolean }): Promise<unknown> {
    const required = key === 'gos.assets.workspace.v1' ? ['assets'] : [entityFor(key) || 'workspaceState'];
    const serverRequired = key === 'gos.assets.workspace.v1' ? ['assets'] : [];
    if (
      !tenantId ||
      tenantId !== store.getState().auth.tenant?.id ||
      workspaceUserId !== store.getState().auth.user?.id ||
      !loaded ||
      required.some(resource => !initializedResources.has(resource)) ||
      serverRequired.some(resource => !liveServerInitializedResources.has(resource))
    ) {
      throw new Error('Your workspace is still loading. Please try again.');
    }
    if (key === 'gos.assets.workspace.v1') {
      const nextWorkspace = JSON.parse(value);
      if (!liveServerInitializedResources.has('domains')) {
        nextWorkspace.domains = JSON.parse(cache.get('entity:domains') ?? '[]');
      }
      return assetPersistence.save(nextWorkspace);
    }
    const resource = entityFor(key);
    key = cacheKey(key);
    if (resource && !entityCollections.includes(resource as typeof entityCollections[number])) throw new Error('Unsupported workspace resource.');
    if (resource === 'transactions' || resource === 'events') throw new Error('This record is controlled by the backend.');
    const previous = cache.get(key);
    if (previous === value) return Promise.resolve();
    const revision = (revisions.get(key) ?? 0) + 1;
    revisions.set(key, revision);
    const scope = tenantId;
    const parsed: unknown = JSON.parse(value);
    if (resource === 'bookings') {
      if (!Array.isArray(parsed)) throw new Error('Invalid booking records.');
      const before = new Map((JSON.parse(previous ?? '[]') as { id: string }[]).map(row => [row.id, row]));
      const after = new Map(parsed.map(row => [row.id, row]));
      const saveToken = !options?.silent ? `bookings:${scope}:${revision}` : '';
      const finishWrite = !options?.silent ? beginWrite() : null;
      if (saveToken) showToast.beginSaving?.(saveToken);
      const pending = callBackend('saveBookings', { upserts: parsed.filter(row => JSON.stringify(row) !== JSON.stringify(before.get(row.id))), removed: [...before.keys()].filter(id => !after.has(id)) })
        .then(result => {
          finishWrite?.();
          if (saveToken) {
            if (tenantId === scope) {
              if (showToast.endSaving) showToast.endSaving(saveToken, 'saved', 'Bookings saved');
              else showToast.success('Bookings saved');
            } else {
              showToast.endSaving?.(saveToken, 'cancelled');
            }
          }
          return result;
        })
        .catch(error => {
          finishWrite?.();
          if (saveToken) showToast.endSaving?.(saveToken, 'error');
          if (!options?.silent) showToast.error(backendError(error));
          throw error;
        });
      void pending.catch(() => {});
      return pending;
    }
    const batch = writeBatch(db);
    let mutations = 0;
    const at = new Date().toISOString();
    const actorUid = auth.currentUser?.uid || store.getState().auth.user!.id;
    if (resource) {
      if (!Array.isArray(parsed) || parsed.some(item => !item || typeof item.id !== 'string' || !item.id || item.id.includes('/'))) throw new Error('Each record must have a valid ID.');
      if (parsed.length > 400) throw new Error('Update fewer than 400 records at once.');
      const oldRows = JSON.parse(previous ?? '[]') as { id: string }[];
      const before = new Map(oldRows.map(item => [item.id, item]));
      const after = new Map(parsed.map(item => [item.id, item]));
      for (const row of parsed) if (recordSignature(before.get(row.id)) !== recordSignature(row)) {
        mutations++;
        const value = JSON.parse(JSON.stringify(row));
        // Reviews are updated transactionally by productReviews. Editor saves must
        // preserve submissions arriving after this tab's last product snapshot.
        if (resource === 'products') {
          delete value.reviews; delete value.ratingAverage; delete value.reviewsCount; delete value.ratingTotal;
          batch.set(doc(db, 'tenants', scope, resource, row.id), encodeFirestoreValue(value), { mergeFields: Object.keys(value) });
        } else if (resource === 'discounts' && before.has(row.id)) {
          delete value.uses;
          batch.update(doc(db, 'tenants', scope, resource, row.id), encodeFirestoreValue(value));
        } else batch.set(doc(db, 'tenants', scope, resource, row.id), encodeFirestoreValue(value));
      }
      for (const row of oldRows) if (!after.has(row.id) && liveServerInitializedResources.has(resource)) { mutations++; batch.delete(doc(db, 'tenants', scope, resource, row.id)); }
      if (!mutations) { cache.set(key, value); return Promise.resolve(); }
      if (commerceResources.has(resource)) {
        rawEntitySnapshots.set(resource, parsed as Record<string, any>[]);
      }
    } else batch.set(doc(db, 'tenants', scope, 'workspaceState', encodeURIComponent(key)), { key, value: encodeFirestoreValue(parsed), updatedAt: at, updatedBy: actorUid });
    const event = doc(collection(db, 'tenants', scope, 'events'));
    batch.set(event, { type: 'workspace.updated', resource: key, actorId: actorUid, createdAt: at });
    cache.set(key, value);
    if (resource && commerceResources.has(resource)) {
      reconcileCommerceFromRequests();
    }
    notify(null, resource ? [resource] : 'all');
    const saveToken = !options?.silent ? `ws:${scope}:${key}:${revision}` : '';
    const finishWrite = !options?.silent ? beginWrite() : null;
    if (saveToken) showToast.beginSaving?.(saveToken);
    const pending = batch.commit().then(() => {
      finishWrite?.();
      requestSwrSave();
      if (saveToken) {
        if (tenantId === scope) {
          if (showToast.endSaving) showToast.endSaving(saveToken, 'saved', 'Changes saved');
          else showToast.success('Changes saved');
        } else {
          showToast.endSaving?.(saveToken, 'cancelled');
        }
      }
    }).catch(error => {
      finishWrite?.();
      if (saveToken) showToast.endSaving?.(saveToken, 'error');
      if (!resource && isAuthFailure(error)) {
        // Keep local cache intact for workspaceState preferences if tenant workspaceState rules reject direct client write
        return;
      }
      if (tenantId === scope && revisions.get(key) === revision) {
        if (previous === undefined) cache.delete(key); else cache.set(key, previous);
        notify();
        if (!options?.silent) showToast.error(backendError(error));
      }
      throw error;
    });
    // Legacy synchronous editors are observed here; async editors can await the returned promise.
    void pending.catch(() => {});
    return pending;
  },
  removeItem(key: string) { return cloudStorage.setItem(key, 'null'); },
};
export function readCloud<T>(key: string, fallback: T): T {
  const raw = cloudStorage.getItem(key);
  return raw === null ? fallback : JSON.parse(raw) as T;
}
export function useCloudState<T>(key: string, fallback: T, options?: { silent?: boolean }): [T, Dispatch<SetStateAction<T>>] {
  const isTabActive = useKeepAliveTabActive();
  const lastRawRef = useRef<string | null>(null);
  const sub = useCallback(
    (onChange: () => void) => (isTabActive ? subscribe(onChange) : () => {}),
    [isTabActive],
  );
  const getSnapshot = useCallback(() => {
    if (!isTabActive) return lastRawRef.current;
    const next = cloudStorage.getItem(key);
    lastRawRef.current = next;
    return next;
  }, [isTabActive, key]);
  const raw = useSyncExternalStore(sub, getSnapshot, () => null);
  const value = raw === null ? fallback : JSON.parse(raw) as T;
  return [value, next => {
    const current = readCloud(key, fallback);
    void cloudStorage.setItem(key, JSON.stringify(typeof next === 'function' ? (next as (state: T) => T)(current) : next), options);
  }];
}
export function useEntities<T>(resource: typeof entityCollections[number]): T[] {
  const isTabActive = useKeepAliveTabActive();
  const key = `entity:${resource}`;
  const lastRawRef = useRef<string | null>(null);
  const sub = useCallback(
    (onChange: () => void) => (isTabActive ? subscribeResource(resource, onChange) : () => {}),
    [isTabActive, resource],
  );
  const getSnapshot = useCallback(() => {
    if (!isTabActive) return lastRawRef.current;
    const next = cloudStorage.getItem(key);
    lastRawRef.current = next;
    return next;
  }, [isTabActive, key]);
  const raw = useSyncExternalStore(sub, getSnapshot, () => null);
  // Memoize parsed snapshot by raw string so multiple hooks share one array reference per update.
  if (!raw) return EMPTY_ENTITIES as T[];
  const hit = parsedEntityCache.get(key);
  if (hit && hit.raw === raw) return hit.value as T[];
  try {
    const parsed = JSON.parse(raw) as T[];
    const arr = Array.isArray(parsed) ? parsed : (EMPTY_ENTITIES as T[]);
    parsedEntityCache.set(key, { raw, value: arr });
    return arr;
  } catch {
    return EMPTY_ENTITIES as T[];
  }
}
const EMPTY_ENTITIES: never[] = [];

/**
 * Strictly scopes the Firestore `messages` listener to the active selected conversation
 * with bounded `limit` + pagination, duplicate-listener protection per `tenantId`/`conversationId`,
 * debounced snapshot commits, exponential backoff on transient errors, and full error surfacing
 * (never silently caching `[]` on `permission-denied`).
 */
export function useConversationMessages<T extends { id: string } = Record<string, unknown> & { id: string }>(
  conversationId: string,
  pageSize = CONVERSATION_MESSAGES_PAGE_SIZE,
): {
  messages: T[];
  loading: boolean;
  error: string;
  hasMore: boolean;
  loadMore: () => void;
} {
  const isTabActive = useKeepAliveTabActive();
  const scope = useSelector((state: RootState) => state.auth.tenant?.id || '');
  const hasToken = useSelector((state: RootState) => Boolean(state.auth.token));
  const [limitCount, setLimitCount] = useState(pageSize);
  const [state, setState] = useState<{
    key: string;
    messages: T[];
    loading: boolean;
    error: string;
    hasMore: boolean;
  }>({
    key: '',
    messages: EMPTY_ENTITIES as T[],
    loading: false,
    error: '',
    hasMore: false,
  });

  useEffect(() => {
    setLimitCount(pageSize);
  }, [conversationId, scope, pageSize]);

  useEffect(() => {
    const activeKey = scope && hasToken && conversationId && !conversationId.startsWith('crm-') && !conversationId.startsWith('demo-')
      ? `${scope}:messages:${conversationId}`
      : '';
    if (!activeKey || !isTabActive) {
      setState(prev =>
        prev.key === '' && prev.messages.length === 0 && !prev.loading && !prev.error
          ? prev
          : { key: '', messages: EMPTY_ENTITIES as T[], loading: false, error: '', hasMore: false }
      );
      return;
    }

    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let commitTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectAttempt = 0;
    let lastSignature = '';
    let pendingRows: T[] | null = null;
    let releaseListener: (() => void) | null = null;

    setState(prev => ({
      key: activeKey,
      messages: prev.key === activeKey ? prev.messages : (EMPTY_ENTITIES as T[]),
      loading: prev.key !== activeKey,
      error: '',
      hasMore: prev.key === activeKey ? prev.hasMore : false,
    }));

    const clearTimers = () => {
      if (reconnectTimer !== null) { clearTimeout(reconnectTimer); reconnectTimer = null; }
      if (commitTimer !== null) { clearTimeout(commitTimer); commitTimer = null; }
    };

    const flushCommit = () => {
      commitTimer = null;
      if (cancelled || !pendingRows) return;
      const rows = pendingRows;
      pendingRows = null;
      setState({
        key: activeKey,
        messages: rows,
        loading: false,
        error: '',
        hasMore: rows.length >= limitCount,
      });
    };

    const attach = () => {
      if (cancelled) return;
      const source = collection(db, 'tenants', scope, 'messages');
      const scopedQuery = query(source, where('conversationId', '==', conversationId), limit(limitCount));
      const unsubscribe = onSnapshot(
        scopedQuery,
        snapshot => {
          if (cancelled) return;
          reconnectAttempt = 0;
          const rows = snapshot.docs.map(item =>
            decodeFirestoreValue(normalizeFirestoreData({ ...item.data(), id: item.id })) as T
          );
          const signature = JSON.stringify(rows);
          if (signature === lastSignature) {
            setState(prev => (prev.loading || prev.error ? { ...prev, loading: false, error: '' } : prev));
            return;
          }
          lastSignature = signature;
          pendingRows = rows;
          if (commitTimer === null) {
            commitTimer = setTimeout(flushCommit, 60);
          }
        },
        (error: FirestoreError) => {
          if (cancelled) return;
          const formatted = formatWorkspaceReadError(error);
          // Surface permission/index errors immediately without silently caching [].
          setState(prev => ({
            ...prev,
            key: activeKey,
            loading: false,
            error: formatted,
          }));
          if (TRANSIENT_FIRESTORE_ERROR_CODES.has(error.code) && reconnectAttempt < RECONNECT_MAX_ATTEMPTS) {
            reconnectAttempt += 1;
            releaseListener?.();
            releaseListener = null;
            if (reconnectTimer !== null) clearTimeout(reconnectTimer);
            reconnectTimer = setTimeout(() => {
              reconnectTimer = null;
              if (!cancelled && (typeof document === 'undefined' || !document.hidden)) {
                attach();
              }
            }, nextReconnectDelayMs(reconnectAttempt));
          }
        },
      );
      releaseListener = registerWorkspaceListener(activeKey, unsubscribe);
    };

    attach();

    return () => {
      cancelled = true;
      clearTimers();
      releaseListener?.();
      releaseListener = null;
    };
  }, [scope, hasToken, conversationId, limitCount, isTabActive]);

  const loadMore = useCallback(() => {
    setLimitCount(prev => prev + pageSize);
  }, [pageSize]);

  return {
    messages: state.messages,
    loading: state.loading,
    error: state.error,
    hasMore: state.hasMore,
    loadMore,
  };
}
export function WorkspaceData({ children }: { children: ReactNode }) {
  const role = useSelector((state: RootState) => state.auth.role);
  const scope = useSelector((state: RootState) => state.auth.tenant?.id);
  const userId = useSelector((state: RootState) => state.auth.user?.id);
  const hasToken = useSelector((state: RootState) => Boolean(state.auth.token));
  const isCustomerSession = role === 'CUSTOMER' && Boolean(userId && hasToken);
  const sessionKey = JSON.stringify([role, scope, userId, hasToken]);
  const { pathname } = useLocation();
  const pathRef = useRef(pathname); pathRef.current = pathname;
  const requestResources = useRef<(forceAll?: boolean) => void>(() => {});
  const recoverBlocking = useRef<(forceEmptyFallback?: boolean) => void>(() => {});
  const allowedResources = useRef<string[]>([]);
  const [everReadySession, setEverReadySession] = useState('');
  const [status, setStatus] = useState({ sessionKey: '', ready: false, error: '', routeError: '' });
  const [retry, setRetry] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    assetPersistence.reset();
    cache.clear(); parsedEntityCache.clear(); cachedAssetsWorkspace = null; resetRawCommerceCache(); initializedResources.clear(); liveServerInitializedResources.clear(); revisions.clear(); tenantId = ''; loaded = false;
    notify();
    if (!scope || !userId || !hasToken) {
      warmAssetSummaryCache.clear();
      return;
    }
    tenantId = scope;
    workspaceUserId = userId;
    let swrTimer: ReturnType<typeof setTimeout> | null = null;
    let swrIdle: number | null = null;
    let activePermissions: string[] = ['*'];
    // Serialising the whole cache into sessionStorage is expensive (large JSON + synchronous
    // storage write). Debounce snapshot bursts generously and run the write when the main
    // thread is idle, so it never shows up as a long `setTimeout` handler.
    const scheduleSwrSave = () => {
      if (swrTimer) clearTimeout(swrTimer);
      swrTimer = setTimeout(() => {
        swrTimer = null;
        const write = () => {
          swrIdle = null;
          if (tenantId === scope) writeWorkspaceSwr(scope, userId, activePermissions);
        };
        if (typeof window.requestIdleCallback === 'function') {
          if (swrIdle !== null) window.cancelIdleCallback(swrIdle);
          swrIdle = window.requestIdleCallback(write, { timeout: 5000 });
        } else write();
      }, 1500);
    };
    requestSwrSave = scheduleSwrSave;
    requestWorkspaceSync = () => requestResources.current();
    let crmState = store.getState().crm;
    let hydrating = false;
    const unsubscribeCrm = store.subscribe(() => {
      const next = store.getState().crm;
      const previous = crmState; crmState = next;
      if (hydrating || reconcilingCommerce || !loaded || !initializedResources.has('leads') || !initializedResources.has('pipelines')) return;
      if (next.syncEpoch !== previous.syncEpoch) return;
      if (next.leads !== previous.leads) void cloudStorage.setItem('gos-crm-leads-v1', JSON.stringify(next.leads));
      if (next.pipelines !== previous.pipelines) void cloudStorage.setItem('gos-crm-pipelines-v1', JSON.stringify(next.pipelines));
    });
    const hydrate = () => {
      hydrating = true;
      try {
        store.dispatch(hydrateCRM({ leads: readCloud<CanonicalLead[]>('gos-crm-leads-v1', []), pipelines: readCloud<Pipeline[]>('gos-crm-pipelines-v1', []), workspaceScope: scope }));
      } finally {
        crmState = store.getState().crm;
        hydrating = false;
      }
    };
    let unsubscribers: (() => void)[] = [];
    let permissionSignature = '';
    let generation = 0;
    let active = true;
    const isActiveSession = () => {
      const auth = store.getState().auth;
      return active && auth.tenant?.id === scope && auth.user?.id === userId && Boolean(auth.token);
    };
    const onPendingBookingLeadEvent = (event: StorageEvent) => {
      // notify() emits generic storage events too. Only screening submissions trigger reconciliation.
      if (event.key !== 'gos.booking.pending-leads.v1' || !isActiveSession() || !initializedResources.has('leads')) return;
      reconcileCommerceFromRequests();
      hydrate();
      notify();
    };
    window.addEventListener('storage', onPendingBookingLeadEvent);
    const applyMembership = (
      member?: Record<string, any>,
      swrSeed?: { entries: [string, string][]; initialized: string[]; permissions?: string[]; eventsWithoutSaves?: boolean } | null
    ) => {
      if (!isActiveSession()) return;
      const isDeactivated =
        member?.status === 'Deactivated' ||
        member?.status === 'Inactive' ||
        member?.active === false ||
        member?.deleted === true;
      if (isDeactivated && !store.getState().auth.impersonation) {
        void forceSignOut(new SessionError('DEACTIVATED'));
        return;
      }
      const authState = store.getState().auth;
      const isOwnerScope = scope === userId || scope === `workspace-${userId}`;
      const isPrivilegedOwner =
        isOwnerScope ||
        authState.role === 'ADMIN' ||
        authState.role === 'SUPER_ADMIN' ||
        Boolean(member?.isOwner) ||
        /^owner$/i.test(String(member?.role || ''));
      const rawPermissions = Array.isArray(member?.permissions) && member.permissions.length > 0
        ? (member.permissions as string[])
        : Array.isArray(member?.allowedModules) && member.allowedModules.length > 0
          ? (member.allowedModules as string[])
          : ['*'];
      const permissions = isPrivilegedOwner ? ['*'] : rawPermissions;
      activePermissions = permissions;
      const resources = entityCollections.filter(resource => resource === 'members' || permissions.includes('*') || permissions.includes('analytics') || permissions.includes(resourcePermissions[resource]));
      const allowed = ['workspaceState', ...resources];
      const signature = JSON.stringify(allowed);
      if (signature === permissionSignature) return;
      permissionSignature = signature;
      const current = ++generation;
      cancelScheduledCommerceReconcile();
      unsubscribers.forEach(unsubscribe => unsubscribe());
      unsubscribers = [];
      assetPersistence.reset();
      cache.clear(); parsedEntityCache.clear(); resetRawCommerceCache(); initializedResources.clear(); liveServerInitializedResources.clear(); loaded = false;
      eventsWithoutSaves = false;
      let stopEvents: (() => void) | null = null;
      // Set after that swap: Firestore would first answer from its cache with the partial list.
      let serverEventsOnly = false;
      if (swrSeed) {
        const allowedSet = new Set(allowed);
        const allowPartialEvents = !swrSeed.eventsWithoutSaves || isWithoutSavesRoute(pathRef.current);
        for (const [k, v] of swrSeed.entries) {
          if (k.startsWith('entity:')) {
            const res = k.slice('entity:'.length);
            if (!allowedSet.has(res)) continue;
            if (res === 'events' && !allowPartialEvents) continue;
          }
          cache.set(k, v);
        }
        for (const res of swrSeed.initialized) {
          if (res === 'events' && !allowPartialEvents) continue;
          if (allowedSet.has(res)) initializedResources.add(res);
        }
        if (swrSeed.eventsWithoutSaves && allowPartialEvents && initializedResources.has('events')) {
          eventsWithoutSaves = true;
        }
      }
      hydrate(); notify();
      allowedResources.current = allowed;
      const initialNeeded = workspaceBlockingResources(pathRef.current, allowed);
      const swrReady = Boolean(swrSeed && initialNeeded.every(resource => initializedResources.has(resource)));
      if (swrReady) loaded = true;
      setStatus({ sessionKey, ready: swrReady, error: '', routeError: '' });
      const subscribed = new Set<string>();
      const failures = new Map<string, string>();
      const isCurrent = () => isActiveSession() && current === generation;
      const required = () => workspaceResources(pathRef.current, allowed);
      const blocking = () => workspaceBlockingResources(pathRef.current, allowed);
      const updateStatus = () => {
        if (!isCurrent()) return;
        const needed = blocking();
        const error = needed.map(resource => failures.get(resource)).find(Boolean) || '';
        const routeError = required().map(resource => failures.get(resource)).find(Boolean) || '';
        const ready = !error && needed.every(resource => initializedResources.has(resource));
        if (ready) loaded = true;
        const applyStatus = () => setStatus(previous =>
          previous.sessionKey === sessionKey &&
          previous.ready === ready &&
          previous.error === error &&
          previous.routeError === routeError
            ? previous
            : { sessionKey, ready, error, routeError }
        );
        if (ready && !error) startTransition(applyStatus);
        else applyStatus();
      };
      const failResource = (resource: string, error: unknown) => {
        initializedResources.delete(resource);
        failures.set(resource, formatWorkspaceReadError(error));
        console.error(`Could not load workspace resource ${resource}.`, error);
        updateStatus();
      };
      const runCoalescedCommerceReconcile = () => {
        if (!isCurrent()) return;
        const prevLeads = cache.get('entity:leads');
        const prevOrders = cache.get('entity:orders');
        const prevTxns = cache.get('entity:transactions');
        const prevProducts = cache.get('entity:products');
        const prevContacts = cache.get('entity:contacts');
        const prevDiscounts = cache.get('entity:discounts');
        reconcileCommerceFromRequests();
        const leadsChanged = prevLeads !== cache.get('entity:leads');
        if (leadsChanged && initializedResources.has('leads') && initializedResources.has('pipelines')) {
          hydrate();
        }
        const changedResources: string[] = [];
        if (leadsChanged) changedResources.push('leads');
        if (prevOrders !== cache.get('entity:orders')) changedResources.push('orders');
        if (prevTxns !== cache.get('entity:transactions')) changedResources.push('transactions');
        if (prevProducts !== cache.get('entity:products')) changedResources.push('products');
        if (prevContacts !== cache.get('entity:contacts')) changedResources.push('contacts');
        if (prevDiscounts !== cache.get('entity:discounts')) changedResources.push('discounts');
        if (changedResources.length > 0) {
          scheduleSwrSave();
          scheduleNotify(changedResources);
        }
      };
      requestResources.current = (forceAll = false) => {
        if (!isCurrent()) return;
        const needed = forceAll ? allowed : required();
        const isInboxRoute = /^\/(?:dashboard\/)?inbox(?:\/.*)?$/.test(pathRef.current);
        const needsCheckoutSync =
          forceAll ||
          (needed.some(resource => commerceResources.has(resource)) &&
            !isInboxRoute &&
            !isAnalyticsRoute(pathRef.current) &&
            !isSupportRoute(pathRef.current) &&
            !isMediaStorageRoute(pathRef.current) &&
            !isNonDomainsSettingsRoute(pathRef.current));
        if (needsCheckoutSync && !subscribed.has('__checkoutRequestsSync')) {
          subscribed.add('__checkoutRequestsSync');
          unsubscribers.push(
            registerWorkspaceListener(
              `${scope}:__checkoutRequestsTenant`,
              onSnapshot(
                collection(db, 'tenants', scope, 'checkoutRequests'),
                snapshot => {
                  if (!isCurrent()) return;
                  const rows = snapshot.docs.map(item =>
                    decodeFirestoreValue(normalizeFirestoreData({ ...item.data(), id: item.id }))
                  );
                  rawCheckoutRequests.set('tenant', rows);
                  scheduleCommerceReconcile(runCoalescedCommerceReconcile);
                },
                () => {}
              )
            )
          );
          unsubscribers.push(
            registerWorkspaceListener(
              `${scope}:__checkoutRequestsMirror`,
              onSnapshot(
                collection(db, 'settings', `checkoutRequests_${scope}`, 'items'),
                snapshot => {
                  if (!isCurrent()) return;
                  const rows = snapshot.docs.map(item =>
                    decodeFirestoreValue(normalizeFirestoreData({ ...item.data(), id: item.id }))
                  );
                  rawCheckoutRequests.set('mirror', rows);
                  scheduleCommerceReconcile(runCoalescedCommerceReconcile);
                },
                () => {}
              )
            )
          );
        }
        // The dashboard home and Activity never show automatic save records, so they do not download them.
        // Any other screen that needs events swaps in the full list before using it.
        const withoutSaves = !forceAll && isWithoutSavesRoute(pathRef.current);
        if (eventsWithoutSaves && !withoutSaves && needed.includes('events')) {
          stopEvents?.();
          unsubscribers = unsubscribers.filter(unsubscribe => unsubscribe !== stopEvents);
          stopEvents = null;
          eventsWithoutSaves = false;
          serverEventsOnly = true;
          subscribed.delete('events');
          initializedResources.delete('events');
          cache.delete('entity:events');
          scheduleNotify('events');
        }
        for (const resource of needed) {
          // Never subscribe to all messages across all threads globally; messages are scoped
          // strictly to the active selected conversation via `useConversationMessages` / `useGosInbox`.
          if (resource === 'messages') continue;
          if (subscribed.has(resource)) continue;
          subscribed.add(resource);
          const source = collection(db, 'tenants', scope, resource);
          if (resource === 'events') eventsWithoutSaves = withoutSaves;
          const authUid = auth.currentUser?.uid || userId;
          const listened = resource === 'copilotConversations' ? query(source, where('actorId', '==', authUid))
            : resource === 'events' && withoutSaves ? query(source, where('type', '!=', 'workspace.updated'))
            : resource === 'conversations' ? query(source, limit(CONVERSATIONS_LISTENER_LIMIT))
            : source;
          const waitForServer = resource === 'events' && !withoutSaves && serverEventsOnly;
          let fromServer = false;
          let reconnectAttempt = 0;
          let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
          let releaseCurrent: (() => void) | null = null;
          const listenerKey = `${scope}:${resource}`;
          const clearReconnectTimer = () => {
            if (reconnectTimer !== null) {
              clearTimeout(reconnectTimer);
              reconnectTimer = null;
            }
          };
          const onRows = (snapshot: QuerySnapshot) => {
            if (!isCurrent()) return;
            reconnectAttempt = 0;
            clearReconnectTimer();
            if (waitForServer) {
              if (!fromServer && snapshot.metadata.fromCache) return;
              if (fromServer && !snapshot.docChanges().length) return;
              fromServer = true;
            }
            try {
              const wasInitialized = initializedResources.has(resource);
              let changed = false;
              let crmEntitiesChanged = false;
              if (resource === 'workspaceState') {
                const prevNonEntity = new Map<string, string>();
                for (const [k, v] of cache.entries()) {
                  if (!k.startsWith('entity:')) prevNonEntity.set(k, v);
                }
                for (const key of prevNonEntity.keys()) cache.delete(key);
                let nextCount = 0;
                snapshot.forEach(item => {
                  const data = decodeFirestoreValue(normalizeFirestoreData(item.data()));
                  const serialized = JSON.stringify(data.value);
                  cache.set(data.key, serialized);
                  nextCount++;
                  if (prevNonEntity.get(data.key) !== serialized) changed = true;
                });
                if (nextCount !== prevNonEntity.size) changed = true;
                if (subscribed.has('__checkoutRequestsSync') || rawEntitySnapshots.size > 0) {
                  scheduleCommerceReconcile(runCoalescedCommerceReconcile);
                }
              } else {
                const key = 'entity:' + resource;
                const prevVal = cache.get(key);
                let rows = snapshot.docs.map(item => decodeFirestoreValue(normalizeFirestoreData({ ...item.data(), id: item.id })));
                if (resource === 'assets') rows = rows.map(row => ({ domain: '', ...row }));
                if (resource === 'assets' || resource === 'domains') rows = assetPersistence.mergeSnapshot(resource, rows);
                if (commerceResources.has(resource)) {
                  rawEntitySnapshots.set(resource, rows);
                }
                const nextVal = JSON.stringify(rows);
                cache.set(key, nextVal);
                changed = prevVal !== nextVal;
                crmEntitiesChanged = changed && (resource === 'leads' || resource === 'pipelines');
                if (commerceResources.has(resource) && subscribed.has('__checkoutRequestsSync')) {
                  scheduleCommerceReconcile(runCoalescedCommerceReconcile);
                }
              }
              initializedResources.add(resource);
              liveServerInitializedResources.add(resource);
              failures.delete(resource);
              if (crmEntitiesChanged && initializedResources.has('leads') && initializedResources.has('pipelines')) hydrate();
              updateStatus();
              // Persist the warm-start cache only when this snapshot actually changed something.
              if (changed || !wasInitialized) scheduleSwrSave();
              // First arrival must wake streaming skeletons even when the SWR seed already matched.
              if (changed || !wasInitialized) {
                if (resource === 'assets' || resource === 'domains') {
                  notify('gos.assets.workspace.v1', ['assets', 'domains']);
                } else {
                  scheduleNotify(resource);
                }
              }
            } catch (error) {
              failResource(resource, error);
            }
          };
          const attachResource = () => {
            if (!isCurrent()) return;
            const onError = (error: FirestoreError) => {
              if (!isCurrent()) return;
              // Surface real permission/index errors on core workspace resources instead of masking them as empty arrays.
              if (error.code !== 'permission-denied' || CORE_WORKSPACE_RESOURCES.has(resource)) {
                failResource(resource, error);
                // Reconnect with bounded exponential backoff only on transient transport errors;
                // never fire tight setTimeout loops or retry permission-denied / failed-precondition.
                if (TRANSIENT_FIRESTORE_ERROR_CODES.has(error.code) && reconnectAttempt < RECONNECT_MAX_ATTEMPTS) {
                  reconnectAttempt += 1;
                  releaseCurrent?.();
                  releaseCurrent = null;
                  clearReconnectTimer();
                  reconnectTimer = setTimeout(() => {
                    reconnectTimer = null;
                    if (isCurrent()) attachResource();
                  }, nextReconnectDelayMs(reconnectAttempt));
                }
                return;
              }
              try {
                const wasInitialized = initializedResources.has(resource);
                if (resource !== 'workspaceState' && !cache.has('entity:' + resource)) {
                  cache.set('entity:' + resource, '[]');
                  if (commerceResources.has(resource) && subscribed.has('__checkoutRequestsSync')) {
                    reconcileCommerceFromRequests();
                  }
                }
                initializedResources.add(resource);
                failures.delete(resource);
                if ((resource === 'leads' || resource === 'pipelines') && initializedResources.has('leads') && initializedResources.has('pipelines')) hydrate();
                updateStatus();
                if (!wasInitialized) { scheduleNotify(resource); }
              } catch (error) {
                failResource(resource, error);
              }
            };
            const rawUnsub = waitForServer
              ? onSnapshot(listened, { includeMetadataChanges: true }, onRows, onError)
              : onSnapshot(listened, onRows, onError);
            releaseCurrent = registerWorkspaceListener(listenerKey, rawUnsub);
          };
          attachResource();
          const teardownResource = () => {
            clearReconnectTimer();
            releaseCurrent?.();
            releaseCurrent = null;
          };
          unsubscribers.push(teardownResource);
          if (resource === 'events') stopEvents = teardownResource;
        }
        updateStatus();
      };
      recoverBlocking.current = (forceEmptyFallback = false) => {
        if (!isCurrent()) return;
        requestResources.current();
        const pending = blocking().filter(resource => !initializedResources.has(resource));
        if (!pending.length) {
          updateStatus();
          return;
        }
        if (!hasOneShotGetDocs) return;
        for (const resource of pending) {
          const authUid = auth.currentUser?.uid || userId;
          const ref =
            resource === 'copilotConversations'
              ? query(collection(db, 'tenants', scope, resource), where('actorId', '==', authUid))
              : collection(db, 'tenants', scope, resource);
          void getDocs(ref)
            .then(snapshot => {
              if (!isCurrent() || initializedResources.has(resource)) return;
              if (resource === 'workspaceState') {
                for (const key of cache.keys()) if (!key.startsWith('entity:')) cache.delete(key);
                snapshot.forEach(item => {
                  const data = decodeFirestoreValue(normalizeFirestoreData(item.data()));
                  cache.set(data.key, JSON.stringify(data.value));
                });
                reconcileCommerceFromRequests();
              } else {
                let rows = snapshot.docs.map(item =>
                  decodeFirestoreValue(normalizeFirestoreData({ ...item.data(), id: item.id }))
                );
                if (resource === 'assets') rows = rows.map(row => ({ domain: '', ...row }));
                if (resource === 'assets' || resource === 'domains') rows = assetPersistence.mergeSnapshot(resource, rows);
                if (commerceResources.has(resource)) rawEntitySnapshots.set(resource, rows);
                cache.set('entity:' + resource, JSON.stringify(rows));
                if (commerceResources.has(resource)) reconcileCommerceFromRequests();
              }
              initializedResources.add(resource);
              liveServerInitializedResources.add(resource);
              failures.delete(resource);
              if (
                (resource === 'leads' || resource === 'pipelines') &&
                initializedResources.has('leads') &&
                initializedResources.has('pipelines')
              ) {
                hydrate();
              }
              updateStatus();
              scheduleSwrSave();
              if (resource === 'assets' || resource === 'domains') {
                notify('gos.assets.workspace.v1', ['assets', 'domains']);
              } else {
                scheduleNotify(resource);
              }
            })
            .catch(err => {
              if (!isCurrent() || initializedResources.has(resource)) return;
              const code = (err as { code?: string })?.code || '';
              if (CORE_WORKSPACE_RESOURCES.has(resource) && (code === 'permission-denied' || code === 'failed-precondition')) {
                failResource(resource, err);
                return;
              }
              if (code === 'permission-denied' || forceEmptyFallback) {
                if (resource !== 'workspaceState' && !cache.has('entity:' + resource)) {
                  cache.set('entity:' + resource, '[]');
                  if (commerceResources.has(resource)) reconcileCommerceFromRequests();
                }
                initializedResources.add(resource);
                failures.delete(resource);
                if (
                  (resource === 'leads' || resource === 'pipelines') &&
                  initializedResources.has('leads') &&
                  initializedResources.has('pipelines')
                ) {
                  hydrate();
                }
                updateStatus();
                if (resource === 'assets' || resource === 'domains') {
                  notify('gos.assets.workspace.v1', ['assets', 'domains']);
                } else {
                  scheduleNotify(resource);
                }
              }
            });
        }
      };
      requestResources.current();
    };
    const swrInitial = readWorkspaceSwr(scope, userId);
    const isLikelyWorkspaceOwner = scope === userId || scope === `workspace-${userId}`;
    let membershipApplied = false;
    if (swrInitial || isLikelyWorkspaceOwner) {
      membershipApplied = true;
      applyMembership(swrInitial?.permissions ? { permissions: swrInitial.permissions } : undefined, swrInitial);
    }
    const membershipFallbackTimer = hasOneShotGetDocs && !membershipApplied
      ? setTimeout(() => {
          if (!membershipApplied && isActiveSession()) {
            membershipApplied = true;
            applyMembership(undefined);
          }
        }, 2000)
      : null;
    let tenantMemData: Record<string, any> | undefined;
    let settingsMemData: Record<string, any> | undefined;
    const syncMergedMembership = () => {
      membershipApplied = true;
      if (membershipFallbackTimer) clearTimeout(membershipFallbackTimer);
      applyMembership(settingsMemData ?? tenantMemData);
    };
    const membershipUnsubscribe = onSnapshot(doc(db, 'tenants', scope, 'members', userId), membership => {
      tenantMemData = typeof membership.exists === 'function' ? (membership.exists() ? membership.data() : undefined) : membership.data?.();
      syncMergedMembership();
    }, () => {
      tenantMemData = undefined;
      syncMergedMembership();
    });
    const settingsMembershipUnsubscribe = onSnapshot(doc(db, 'settings', `team_${scope}`, 'members', userId), membership => {
      settingsMemData = typeof membership.exists === 'function' ? (membership.exists() ? membership.data() : undefined) : membership.data?.();
      if (settingsMemData) syncMergedMembership();
    }, () => {});
    return () => {
      active = false;
      generation++;
      resetPendingWrites?.();
      showToast.dismissSaving?.();
      if (membershipFallbackTimer) clearTimeout(membershipFallbackTimer);
      if (swrTimer) clearTimeout(swrTimer);
      if (swrIdle !== null && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(swrIdle);
      cancelScheduledNotify();
      requestResources.current = () => {};
      recoverBlocking.current = () => {};
      requestSwrSave = () => {};
      requestWorkspaceSync = () => {};
      cachedAssetsWorkspace = null;
      window.removeEventListener('storage', onPendingBookingLeadEvent);
      assetPersistence.reset();
      unsubscribeCrm();
      membershipUnsubscribe();
      settingsMembershipUnsubscribe();
      unsubscribers.forEach(unsubscribe => unsubscribe());
      cache.clear();
      parsedEntityCache.clear();
      resetRawCommerceCache();
      initializedResources.clear();
      liveServerInitializedResources.clear();
      loaded = false;
      tenantId = '';
      workspaceUserId = '';
      hydrate();
    };
  }, [scope, userId, hasToken, sessionKey, retry]);
  const routeReady = isCustomerSession || workspaceBlockingResources(pathname, allowedResources.current).every(resource => initializedResources.has(resource));
  const ready = isCustomerSession || (status.sessionKey === sessionKey && status.ready && routeReady);
  const error = isCustomerSession ? '' : (status.sessionKey === sessionKey ? status.error : '');
  const routeError = isCustomerSession ? '' : (status.sessionKey === sessionKey ? status.routeError : '');
  const canRenderImmediately =
    ready ||
    ((isDashboardHomeRoute(pathname) || isNonDomainsSettingsRoute(pathname) || isAssetCreatorRoute(pathname)) && !error && Boolean(scope && userId && hasToken)) ||
    // Support, Media Storage, Automation, Follow-Up, and Funnels/Websites list hubs render their shell immediately once membership is applied.
    ((isSupportRoute(pathname) || isMediaStorageRoute(pathname) || isAutomationOrFollowUpRoute(pathname) || isAssetHubListRoute(pathname)) && !error && status.sessionKey === sessionKey && allowedResources.current.length > 0) ||
    (!error && everReadySession === sessionKey && initializedResources.has('workspaceState') && routeReady);
  useEffect(() => {
    if (!canRenderImmediately) {
      requestResources.current();
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      requestResources.current();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pathname, canRenderImmediately]);
  if (canRenderImmediately && scope && userId && hasToken && everReadySession !== sessionKey) {
    setEverReadySession(sessionKey);
  }
  useEffect(() => {
    setTimedOut(false);
    if (canRenderImmediately || error) return;
    const fastFallbackTimer = hasOneShotGetDocs
      ? setTimeout(() => {
          recoverBlocking.current(false);
        }, 3000)
      : null;
    const timer = setTimeout(() => setTimedOut(true), workspaceLoadTimeoutMs);
    return () => {
      if (fastFallbackTimer) clearTimeout(fastFallbackTimer);
      clearTimeout(timer);
    };
  }, [sessionKey, pathname, retry, canRenderImmediately, error]);
  const retryWorkspace = () => {
    setTimedOut(false);
    setStatus({ sessionKey, ready: false, error: '', routeError: '' });
    setRetry(value => value + 1);
  };
  // Session/role checks stay in ProtectedRoute; home reads stream through per-card readiness.
  if (canRenderImmediately) {
    if (!routeError) return children;
    return (
      <>
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
            margin: '12px 16px 0',
            padding: '10px 14px',
            borderRadius: '10px',
            border: '1px solid color-mix(in srgb, #ef4444 35%, transparent)',
            background: 'color-mix(in srgb, #ef4444 10%, transparent)',
            color: 'inherit',
            fontSize: '13px',
          }}
        >
          <span>{translateText(routeError)}</span>
          <button
            type="button"
            onClick={retryWorkspace}
            style={{
              padding: '4px 12px',
              borderRadius: '8px',
              border: '1px solid currentColor',
              background: 'transparent',
              color: 'inherit',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {translateText('Try again')}
          </button>
        </div>
        {children}
      </>
    );
  }
  if (error || timedOut) {
    return <WorkspaceAccessError message={error || 'Workspace data is taking longer than expected.'} onRetry={() => {
      setTimedOut(false);
      if (error || !hasOneShotGetDocs) {
        retryWorkspace();
      } else {
        recoverBlocking.current(true);
      }
    }}/>;
  }
  return <WorkspaceLoading/>;
}
