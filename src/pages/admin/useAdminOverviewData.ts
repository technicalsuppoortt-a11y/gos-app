import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { primaryAuth, primaryDb } from '../../backend/firebase';
import { useAdminManagement } from '../../backend/adminManagement';
import { useDashboardHealth, type DashboardHealthItem } from '../../backend/adminDashboard';
import {
  convertMoney,
  effectiveStatus,
  isPendingGatewayRequest,
  isPendingGatewayInvoice,
  type BillingInvoice,
  type BillingRequest,
  type BillingSubscription,
  type Currency,
} from '../../backend/billing';
import { useTemplateLibrary } from '../../backend/templateOwnership';
import { isPlatformTeamRole } from '../../router/platformAccess';
import type { RootState } from '../../store';
import { safeDate } from '../../utils/safeDate';
import { withUniqueListIds } from '../../utils/listKeys';
import { localizeManagedTemplate } from './managed-template';
import type { LiveRecord, ManagementResource } from './live-model';
import { dateValue, numberValue, resourceOf, tokenCount } from './operations-model';

export const ADMIN_OVERVIEW_RESOURCES: readonly ManagementResource[] = [
  'leads',
  'conversations',
  'assets',
  'orders',
  'transactions',
  'events',
] as const;

const BILLING_SWR_PREFIX = 'gos.admin.billing.swr.v1:';
const BILLING_SWR_TTL_MS = 15 * 60 * 1000;

interface CachedBillingOverview {
  savedAt: number;
  subscriptions: BillingSubscription[];
  billingRequests: BillingRequest[];
  billingInvoices: BillingInvoice[];
}

function readCachedBillingOverview(cacheKey: string): CachedBillingOverview | null {
  if (!cacheKey || typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(`${BILLING_SWR_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedBillingOverview;
    if (!parsed || typeof parsed.savedAt !== 'number' || Date.now() - parsed.savedAt > BILLING_SWR_TTL_MS) {
      sessionStorage.removeItem(`${BILLING_SWR_PREFIX}${cacheKey}`);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedBillingOverview(cacheKey: string, data: Omit<CachedBillingOverview, 'savedAt'>) {
  if (!cacheKey || typeof sessionStorage === 'undefined') return;
  try {
    const serialized = JSON.stringify({
      savedAt: Date.now(),
      subscriptions: data.subscriptions.slice(0, 150),
      billingRequests: data.billingRequests.slice(0, 40),
      billingInvoices: data.billingInvoices.slice(0, 150),
    });
    if (serialized.length <= 200_000) {
      sessionStorage.setItem(`${BILLING_SWR_PREFIX}${cacheKey}`, serialized);
    }
  } catch {
    /* Ignore quota errors */
  }
}

export type OverviewRange = '7d' | '30d' | '90d' | 'custom';
export type OverviewChartMetric = 'leads' | 'clients' | 'revenue';

export interface OverviewCustomDateRange {
  start: string;
  end: string;
}

export function resolveAdminDateLocale(uiLang: string): string {
  if (uiLang.startsWith('ar')) return 'ar-EG-u-nu-latn';
  if (uiLang.startsWith('nl')) return 'nl-NL';
  if (uiLang.startsWith('ne')) return 'ne-NP';
  if (uiLang.startsWith('de')) return 'de-DE';
  return 'en-US';
}

export function toLocalDateKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseLocalDateKey(key: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

export function formatAdminDateRangeLabel(
  range: { start: string; end: string },
  uiLang: string,
): string {
  const locale = resolveAdminDateLocale(uiLang);
  const startDt = parseLocalDateKey(range.start);
  const endDt = parseLocalDateKey(range.end);
  if (!startDt || !endDt) return range.start;
  const currentYear = new Date().getFullYear();
  const fmt = (dt: Date) =>
    dt.toLocaleDateString(locale, {
      month: 'short',
      day: 'numeric',
      ...(dt.getFullYear() !== currentYear ? { year: 'numeric' } : {}),
    });
  if (range.start === range.end) {
    return startDt.toLocaleDateString(locale, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
  return `${fmt(startDt)} – ${fmt(endDt)}`;
}

export interface ChartPoint {
  dateKey: string;
  label: string;
  fullLabel?: string;
  value: number;
}

export interface LeadSourceSlice {
  key: string;
  labelEn: string;
  labelAr: string;
  count: number;
  percent: number;
  color: string;
}

export interface RecentConversationItem {
  id: string;
  customerName: string;
  initials: string;
  snippet: string;
  channel: string;
  status: string;
  workspaceName: string;
  timestampIso: string;
}

export interface TopTemplateItem {
  id: string;
  name: string;
  category: string;
  categoryLabel: string;
  usageCount: number;
  status: string;
}

export interface RecentActivityItem {
  id: string;
  kind: 'subscription' | 'account' | 'template' | 'lead' | 'system';
  titleEn: string;
  titleAr: string;
  actorOrWorkspace: string;
  timestampIso: string;
}

const VIOLET_RING_PALETTE = ['#7C3AED', '#8B5CF6', '#A78BFA', '#DDD6FE'] as const;

function resolveLocaleTag(ar: boolean, uiLang: string): string {
  if (ar || uiLang.startsWith('ar')) return 'ar-EG-u-nu-latn';
  if (uiLang.startsWith('nl')) return 'nl-NL';
  if (uiLang.startsWith('ne')) return 'ne-NP';
  if (uiLang.startsWith('de')) return 'de-DE';
  return 'en-US';
}

function parseDateBounds(filter?: OverviewCustomDateRange | null): {
  startMs: number;
  endMs: number;
  isSingleDay: boolean;
} | null {
  if (!filter?.start || !filter?.end) return null;
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(filter.start);
  const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(filter.end);
  if (!m1 || !m2) return null;
  const startDt = new Date(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]), 0, 0, 0, 0);
  const endDt = new Date(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]), 23, 59, 59, 999);
  if (!Number.isFinite(startDt.getTime()) || !Number.isFinite(endDt.getTime())) return null;
  const sMs = Math.min(startDt.getTime(), endDt.getTime());
  const eMs = Math.max(startDt.getTime(), endDt.getTime());
  return {
    startMs: sMs,
    endMs: eMs,
    isSingleDay: filter.start === filter.end,
  };
}

function getInitials(name: string): string {
  const clean = (name || 'U').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

function classifyLeadSource(raw: string): { key: string; en: string; ar: string } {
  const s = raw.trim().toLowerCase();
  if (!s) return { key: 'other', en: 'Other', ar: 'أخرى' };
  if (/(meta|facebook|instagram|google|ads|ad_|campaign|paid|tiktok|snap)/i.test(s)) {
    return { key: 'paid_ads', en: 'Paid Ads', ar: 'الإعلانات المدفوعة' };
  }
  if (/(funnel|landing|page|website|site|opt-in|optin)/i.test(s)) {
    return { key: 'landing_pages', en: 'Landing Pages', ar: 'الصفحات المقصودة' };
  }
  if (/(form|survey|quiz|lead_form)/i.test(s)) {
    return { key: 'forms', en: 'Forms', ar: 'النماذج' };
  }
  if (/(whatsapp|messenger|inbox|chat|telegram|sms)/i.test(s)) {
    return { key: 'messaging', en: 'Direct Messaging', ar: 'المحادثات المباشرة' };
  }
  if (/(book|calendar|appointment)/i.test(s)) {
    return { key: 'booking', en: 'Bookings', ar: 'صفحات الحجز' };
  }
  return { key: 'other', en: 'Other', ar: 'أخرى' };
}

function safeMoneyToUsd(amount: number, currency: string): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const upper = currency.trim().toUpperCase();
  try {
    return convertMoney(amount, upper as Currency, 'USD');
  } catch {
    return amount;
  }
}

function computeDeltaPercent(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 100);
}

export function formatHealthFailureAlert(item: DashboardHealthItem, ar: boolean): string {
  const cleanName =
    item.id === 'firestore'
      ? ar
        ? 'مزامنة البيانات'
        : 'Cloud Data Sync'
      : item.id === 'functions'
        ? ar
          ? 'الخدمات الخلفية'
          : 'Backend Services'
        : item.name;
  const modeClean =
    item.mode && !['server', 'unknown', 'manual', 'oauth', 'cloud', 'ssl', 'webhook'].includes(item.mode)
      ? item.mode.charAt(0).toUpperCase() + item.mode.slice(1)
      : '';
  const httpMatch = item.detail.match(/HTTP\s+\d{3}/i);
  const codePart = httpMatch
    ? httpMatch[0].toUpperCase()
    : item.status === 'unreachable'
      ? ar
        ? 'تعذر الاتصال'
        : 'Unreachable'
      : ar
        ? 'فشل الفحص'
        : 'Check failed';
  return [cleanName, modeClean, codePart].filter(Boolean).join(' · ');
}

export function useAdminOverviewData(
  options: {
    reload?: number;
    enabled?: boolean;
    workspaceScope?: string; // 'all' | 'self' | tenantId
    ar?: boolean;
    uiLang?: string;
    dateFilter?: OverviewCustomDateRange | null;
    healthImmediate?: boolean;
  } = {},
) {
  const {
    reload = 0,
    enabled = true,
    workspaceScope = 'all',
    ar = false,
    uiLang = 'en',
    dateFilter = null,
    healthImmediate = false,
  } = options;
  const { user, role, tenant } = useSelector((s: RootState) => s.auth);
  const uid = user?.id || '';
  const superAdmin = isPlatformTeamRole(role);
  const billingCacheKey = uid ? `${uid}:${role ?? ''}` : '';

  const management = useAdminManagement(ADMIN_OVERVIEW_RESOURCES, false, false, reload, enabled, true);
  const health = useDashboardHealth(reload, !healthImmediate);

  const primaryLib = useTemplateLibrary(enabled ? (superAdmin ? 'system' : 'general') : null);
  const secondaryLib = useTemplateLibrary(enabled ? (superAdmin ? 'client' : 'mine') : null);

  const [adminCreatedMs, setAdminCreatedMs] = useState<number | null>(() => {
    const authCreation = safeDate(primaryAuth.currentUser?.metadata?.creationTime)?.getTime() ?? null;
    return authCreation && authCreation <= Date.now() + 60_000 ? authCreation : null;
  });

  useEffect(() => {
    if (!enabled || !uid || superAdmin) {
      setAdminCreatedMs(null);
      return;
    }
    const authCreation =
      primaryAuth.currentUser?.uid === uid
        ? (safeDate(primaryAuth.currentUser?.metadata?.creationTime)?.getTime() ?? null)
        : null;
    if (authCreation && authCreation <= Date.now() + 60_000) {
      setAdminCreatedMs(prev => prev ?? authCreation);
    }
    return onSnapshot(
      doc(primaryDb, 'users', uid),
      snap => {
        const d = snap.data();
        const docTs = safeDate(d?.createdAt ?? d?.created ?? d?.joined ?? d?.activatedAt)?.getTime() ?? null;
        const candidates = [docTs, authCreation].filter(
          (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= Date.now() + 5 * 60_000,
        );
        if (candidates.length > 0) {
          setAdminCreatedMs(Math.min(...candidates));
        }
      },
      () => {},
    );
  }, [enabled, uid, superAdmin]);

  const initialCachedBilling = useMemo(() => readCachedBillingOverview(billingCacheKey), [billingCacheKey]);
  const [subscriptions, setSubscriptions] = useState<BillingSubscription[]>(() => initialCachedBilling?.subscriptions ?? []);
  const [subsLoading, setSubsLoading] = useState(() => !initialCachedBilling);
  const [subsSyncing, setSubsSyncing] = useState(true);
  const [billingRequests, setBillingRequests] = useState<BillingRequest[]>(() => initialCachedBilling?.billingRequests ?? []);
  const [billingInvoices, setBillingInvoices] = useState<BillingInvoice[]>(() => initialCachedBilling?.billingInvoices ?? []);

  useEffect(() => {
    if (!enabled || !uid || !primaryAuth.currentUser) {
      setSubscriptions([]);
      setSubsLoading(false);
      setSubsSyncing(false);
      return;
    }
    const warm = reload === 0 ? readCachedBillingOverview(billingCacheKey) : null;
    if (warm) {
      setSubscriptions(warm.subscriptions);
      setBillingRequests(warm.billingRequests);
      setBillingInvoices(warm.billingInvoices);
      setSubsLoading(false);
    } else {
      setSubsLoading(true);
    }
    setSubsSyncing(true);
    const subsMap = new Map<string, BillingSubscription>();
    let latestReqs: BillingRequest[] = warm?.billingRequests ?? [];
    let latestInvs: BillingInvoice[] = warm?.billingInvoices ?? [];
    let providerReady = false;
    let selfReady = superAdmin;

    const sync = () => {
      const nextSubs = [...subsMap.values()];
      setSubscriptions(nextSubs);
      if (providerReady && selfReady) {
        setSubsLoading(false);
        setSubsSyncing(false);
        writeCachedBillingOverview(billingCacheKey, {
          subscriptions: nextSubs,
          billingRequests: latestReqs,
          billingInvoices: latestInvs,
        });
      }
    };

    const q = superAdmin
      ? collection(primaryDb, 'billingSubscriptions')
      : query(collection(primaryDb, 'billingSubscriptions'), where('providerId', '==', uid));

    const stops: (() => void)[] = [
      onSnapshot(
        q,
        snap => {
          for (const key of [...subsMap.keys()]) {
            if (superAdmin || key !== uid) subsMap.delete(key);
          }
          snap.docs.forEach(d => {
            subsMap.set(d.id, { ...(d.data() as BillingSubscription), id: d.id });
          });
          providerReady = true;
          sync();
        },
        () => {
          providerReady = true;
          sync();
        },
      ),
    ];

    if (!superAdmin) {
      stops.push(
        onSnapshot(
          doc(primaryDb, 'billingSubscriptions', uid),
          snap => {
            if (snap.exists()) {
              subsMap.set(snap.id, { ...(snap.data() as BillingSubscription), id: snap.id });
            } else {
              subsMap.delete(uid);
            }
            selfReady = true;
            sync();
          },
          () => {
            selfReady = true;
            sync();
          },
        ),
      );
    }

    const reqQuery = superAdmin
      ? collection(primaryDb, 'billingRequests')
      : query(collection(primaryDb, 'billingRequests'), where('providerId', '==', uid));
    stops.push(
      onSnapshot(
        reqQuery,
        snap => {
          const list = snap.docs
            .map(d => ({ ...(d.data() as BillingRequest), id: d.id }))
            .filter(r => !isPendingGatewayRequest(r));
          latestReqs = list;
          setBillingRequests(list);
          if (providerReady && selfReady) {
            writeCachedBillingOverview(billingCacheKey, {
              subscriptions: [...subsMap.values()],
              billingRequests: latestReqs,
              billingInvoices: latestInvs,
            });
          }
        },
        () => setBillingRequests([]),
      ),
    );

    const invQuery = superAdmin
      ? collection(primaryDb, 'billingInvoices')
      : query(collection(primaryDb, 'billingInvoices'), where('providerId', '==', uid));
    stops.push(
      onSnapshot(
        invQuery,
        snap => {
          const list = snap.docs
            .map(d => ({ ...(d.data() as BillingInvoice), id: d.id }))
            .filter(inv => !isPendingGatewayInvoice(inv));
          latestInvs = list;
          setBillingInvoices(list);
          if (providerReady && selfReady) {
            writeCachedBillingOverview(billingCacheKey, {
              subscriptions: [...subsMap.values()],
              billingRequests: latestReqs,
              billingInvoices: latestInvs,
            });
          }
        },
        () => setBillingInvoices([]),
      ),
    );

    return () => stops.forEach(fn => fn());
  }, [enabled, uid, superAdmin, reload, billingCacheKey]);

  const selfWorkspaceId = tenant?.id || (uid ? `workspace-${uid}` : '');

  const scopedRecords = useMemo(() => {
    if (workspaceScope === 'all') return management.records;
    const targetId = workspaceScope === 'self' ? selfWorkspaceId : workspaceScope;
    if (!targetId) return management.records;
    return management.records.filter(r => r.workspaceId === targetId || r.workspaceId === uid);
  }, [management.records, workspaceScope, selfWorkspaceId, uid]);

  const scopedTenants = useMemo(() => {
    if (workspaceScope === 'all') return management.tenants;
    const targetId = workspaceScope === 'self' ? selfWorkspaceId : workspaceScope;
    const picked: Record<string, Record<string, any>> = {};
    if (targetId && management.tenants[targetId]) picked[targetId] = management.tenants[targetId];
    else if (uid && management.tenants[uid]) picked[uid] = management.tenants[uid];
    return picked;
  }, [management.tenants, workspaceScope, selfWorkspaceId, uid]);

  const computed = useMemo(() => {
    const now = Date.now();
    const dayMs = 86400000;
    const parsedBounds = parseDateBounds(dateFilter);
    const hasCustomDate = parsedBounds !== null;

    const activeWindowStart = parsedBounds ? parsedBounds.startMs : now - 30 * dayMs;
    const activeWindowEnd = parsedBounds ? parsedBounds.endMs : now + 1000;
    const activeSpanMs = Math.max(dayMs, activeWindowEnd - activeWindowStart);
    const prevWindowStart = activeWindowStart - activeSpanMs;

    const resourceBuckets = new Map<string, LiveRecord[]>();
    for (const record of scopedRecords) {
      const name = resourceOf(record);
      const bucket = resourceBuckets.get(name) ?? [];
      bucket.push(record);
      resourceBuckets.set(name, bucket);
    }
    const byResource = (name: ManagementResource): LiveRecord[] => resourceBuckets.get(name) ?? [];

    const allLeads = byResource('leads');
    const leadTimestamps = allLeads.map(lead => safeDate(
      lead.data.createdAt ?? lead.data.created_at ?? lead.data.date ?? lead.data.at,
    )?.getTime());
    const conversations = byResource('conversations');
    const messages = byResource('messages');
    const assets = byResource('assets');
    const calendars = byResource('calendars');
    const bookings = byResource('bookings');
    const products = byResource('products');
    const pipelines = byResource('pipelines');
    const orders = byResource('orders');
    const transactions = byResource('transactions');
    const events = byResource('events');
    const auditLogs = byResource('auditLogs');
    const aiUsage = byResource('aiUsage');

    // Authoritative creation baseline for non-super-admin accounts so fresh accounts
    // never display pre-creation historical dates or cross-account seeded placeholders.
    const accountCreatedMs = !superAdmin && adminCreatedMs && adminCreatedMs <= now + 5 * 60_000
      ? adminCreatedMs
      : null;
    const accountCreationDayStartMs = accountCreatedMs !== null
      ? (() => {
          const dt = new Date(accountCreatedMs);
          return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 0, 0, 0, 0).getTime();
        })()
      : null;

    // Client accounts & workspaces (exclude the Admin's own self-account and auto-provisioned internal default Agency workspace)
    const rawUserEntries = Object.entries(management.users);
    const userEntries = superAdmin
      ? rawUserEntries
      : rawUserEntries.filter(([id, u]) => id !== uid && (!u.defaultAgencyFor || u.defaultAgencyFor === uid));

    const allTimeClientAccounts =
      workspaceScope === 'all'
        ? superAdmin
          ? Math.max(Object.keys(scopedTenants).length, userEntries.length)
          : userEntries.length
        : Object.keys(scopedTenants).length || 1;

    const clientCreatedTimestamps: number[] = [];
    if (superAdmin) {
      for (const [, u] of userEntries) {
        const t = safeDate(u.createdAt ?? u.created ?? u.joined)?.getTime();
        if (t && t <= now + 5 * 60_000) clientCreatedTimestamps.push(t);
      }
      if (clientCreatedTimestamps.length === 0) {
        for (const [, tn] of Object.entries(scopedTenants)) {
          const t = safeDate(tn.createdAt ?? tn.created)?.getTime();
          if (t && t <= now + 5 * 60_000) clientCreatedTimestamps.push(t);
        }
      }
    } else if (workspaceScope === 'all') {
      for (const [, u] of userEntries) {
        const rawTs = safeDate(u.createdAt ?? u.created ?? u.joined)?.getTime();
        const safeTs = rawTs && rawTs <= now + 5 * 60_000 ? rawTs : (accountCreatedMs ?? now);
        clientCreatedTimestamps.push(accountCreatedMs ? Math.max(accountCreatedMs, safeTs) : safeTs);
      }
    } else {
      for (const [, tn] of Object.entries(scopedTenants)) {
        const rawTs = safeDate(tn.createdAt ?? tn.created)?.getTime();
        const safeTs = rawTs && rawTs <= now + 5 * 60_000 ? rawTs : (accountCreatedMs ?? now);
        clientCreatedTimestamps.push(accountCreatedMs ? Math.max(accountCreatedMs, safeTs) : safeTs);
      }
    }

    const totalClientAccounts = hasCustomDate
      ? clientCreatedTimestamps.length > 0
        ? Math.max(
            0,
            allTimeClientAccounts - clientCreatedTimestamps.filter(t => t > activeWindowEnd).length,
          )
        : allTimeClientAccounts
      : allTimeClientAccounts;

    const activeClientAccounts = userEntries.filter(([, u]) =>
      /^(active|activated)$/i.test(String(u.status ?? 'Active')),
    ).length;

    let clientsCurr = 0;
    let clientsPrev = 0;
    for (const [, u] of userEntries) {
      const ts = safeDate(u.createdAt ?? u.created ?? u.joined)?.getTime();
      if (!ts) continue;
      if (ts >= activeWindowStart && ts <= activeWindowEnd) clientsCurr++;
      else if (ts >= prevWindowStart && ts < activeWindowStart) clientsPrev++;
    }
    const clientsDeltaPct = computeDeltaPercent(clientsCurr, clientsPrev);

    // Leads & Deals & Conversion Rate (filtered by custom date range when active)
    const leads = hasCustomDate
      ? allLeads.filter(l => {
          const ts = safeDate(
            l.data.createdAt ?? l.data.created_at ?? l.data.date ?? l.data.at,
          )?.getTime();
          return ts !== undefined && ts >= activeWindowStart && ts <= activeWindowEnd;
        })
      : allLeads;

    let leadsCurr = 0;
    let leadsPrev = 0;
    let wonCurr = 0;
    let wonPrev = 0;
    let wonLeadsTotal = 0;
    let activeDealsCount = 0;

    for (const lead of allLeads) {
      const stageRaw = String(lead.data.lifecycleStage ?? lead.data.stage ?? lead.data.status ?? '');
      const isWon = /^(won|customer|converted|payment_completed|closed_won)$/i.test(stageRaw);
      const isLost = /^(lost|closed_lost|cancelled|archived|unqualified)$/i.test(stageRaw);
      const ts = safeDate(
        lead.data.createdAt ?? lead.data.created_at ?? lead.data.date ?? lead.data.at,
      )?.getTime();

      const inSelectedScope =
        !hasCustomDate || (ts !== undefined && ts >= activeWindowStart && ts <= activeWindowEnd);
      if (inSelectedScope) {
        if (isWon) wonLeadsTotal++;
        else if (!isLost) activeDealsCount++;
      }

      if (ts) {
        if (ts >= activeWindowStart && ts <= activeWindowEnd) {
          leadsCurr++;
          if (isWon) wonCurr++;
        } else if (ts >= prevWindowStart && ts < activeWindowStart) {
          leadsPrev++;
          if (isWon) wonPrev++;
        }
      }
    }

    const leadsDeltaPct = computeDeltaPercent(leadsCurr, leadsPrev);
    const conversionRate =
      leads.length > 0 ? Number(((wonLeadsTotal / leads.length) * 100).toFixed(1)) : 0;
    const convCurr = leadsCurr > 0 ? (wonCurr / leadsCurr) * 100 : null;
    const convPrev = leadsPrev > 0 ? (wonPrev / leadsPrev) * 100 : null;
    const conversionDeltaPts =
      convCurr !== null && convPrev !== null ? Number((convCurr - convPrev).toFixed(1)) : null;

    // Subscriptions & Expiring Soon (within 7 days) & MRR
    const clientSubscriptions = superAdmin
      ? subscriptions
      : subscriptions.filter(s => s.subscriberId !== uid);

    const activeSubscriptions: BillingSubscription[] = [];
    const expiringSoonSubscriptions: BillingSubscription[] = [];
    const overdueSubscriptions: BillingSubscription[] = [];
    let mrrUsd = 0;
    let subsCurr = 0;
    let subsPrev = 0;

    for (const sub of clientSubscriptions) {
      const eff = effectiveStatus(sub);
      const endDate = safeDate(sub.expiresAt ?? sub.currentPeriodEnd ?? sub.creditCycleEnd);
      const startDate = safeDate(sub.startedAt ?? sub.currentPeriodStart ?? sub.updatedAt);

      if (startDate) {
        const stMs = startDate.getTime();
        if (stMs >= activeWindowStart && stMs <= activeWindowEnd) subsCurr++;
        else if (stMs >= prevWindowStart && stMs < activeWindowStart) subsPrev++;
      }

      const activeInSelectedWindow =
        !hasCustomDate ||
        ((!startDate || startDate.getTime() <= activeWindowEnd) &&
          (!endDate || endDate.getTime() >= activeWindowStart));

      if (eff === 'active' || eff === 'trialing') {
        if (activeInSelectedWindow) {
          activeSubscriptions.push(sub);
        }
        if (endDate) {
          const remainingMs = endDate.getTime() - now;
          if (remainingMs > 0 && remainingMs <= 7 * dayMs) {
            expiringSoonSubscriptions.push(sub);
          }
        }
        const planPrice = numberValue(sub.plan?.price);
        const isComplimentaryGrant = Boolean(sub.isComplimentary || sub.plan?.isComplimentary || sub.paidAmount === 0);
        if (eff === 'active' && planPrice > 0 && !isComplimentaryGrant && activeInSelectedWindow) {
          const bType = sub.plan?.billingType;
          const monthlyNative =
            bType === 'annual'
              ? planPrice / 12
              : bType === 'fixed' && sub.plan?.durationDays
                ? planPrice * (30 / Math.max(1, sub.plan.durationDays))
                : bType === 'lifetime' || bType === 'once'
                  ? 0
                  : planPrice;
          mrrUsd += safeMoneyToUsd(monthlyNative, sub.plan?.currency || 'USD');
        }
      } else if (eff === 'expired' || sub.autoRenewError) {
        overdueSubscriptions.push(sub);
      }
    }

    // Recorded revenue from completed transactions, orders, and paid invoices
    let recordedRevenueUsdTotal = 0;
    let revenueUsdCurr = 0;
    let revenueUsdPrev = 0;
    const revenueEvents: { ts: number; amountUsd: number }[] = [];

    for (const r of [...transactions, ...orders]) {
      if (!/^(completed|paid|succeeded|confirmed|approved)$/i.test(String(r.data.status ?? ''))) {
        continue;
      }
      const amt = numberValue(r.data.amount ?? r.data.total ?? r.data.price);
      if (amt <= 0) continue;
      const curr = String(r.data.currency || 'USD');
      const usd = safeMoneyToUsd(amt, curr);
      const ts = safeDate(r.data.createdAt ?? r.data.date ?? r.data.at)?.getTime();
      if (!hasCustomDate) {
        recordedRevenueUsdTotal += usd;
      }
      if (ts) {
        revenueEvents.push({ ts, amountUsd: usd });
        if (ts >= activeWindowStart && ts <= activeWindowEnd) {
          revenueUsdCurr += usd;
          if (hasCustomDate) recordedRevenueUsdTotal += usd;
        } else if (ts >= prevWindowStart && ts < activeWindowStart) {
          revenueUsdPrev += usd;
        }
      }
    }

    for (const inv of billingInvoices) {
      if (inv.status !== 'paid') continue;
      const amt = numberValue(inv.total);
      if (amt <= 0) continue;
      const usd = safeMoneyToUsd(amt, inv.currency || 'USD');
      const ts = safeDate(inv.paidAt ?? inv.issuedAt)?.getTime();
      if (!hasCustomDate) {
        recordedRevenueUsdTotal += usd;
      }
      if (ts) {
        revenueEvents.push({ ts, amountUsd: usd });
        if (ts >= activeWindowStart && ts <= activeWindowEnd) {
          revenueUsdCurr += usd;
          if (hasCustomDate) recordedRevenueUsdTotal += usd;
        } else if (ts >= prevWindowStart && ts < activeWindowStart) {
          revenueUsdPrev += usd;
        }
      }
    }

    const revenueDeltaPct = computeDeltaPercent(revenueUsdCurr, revenueUsdPrev);
    const activeDealsOrSubsDeltaPct = computeDeltaPercent(
      subsCurr + leadsCurr,
      subsPrev + leadsPrev,
    );

    // Lead Sources Breakdown (uses date-filtered leads when custom date is active)
    const sourceBuckets = new Map<string, { en: string; ar: string; count: number }>();
    for (const lead of leads) {
      const rawSrc = String(
        lead.data.source ?? lead.data.channel ?? lead.data.primary_track ?? lead.data.origin ?? '',
      );
      const bucket = classifyLeadSource(rawSrc);
      const prev = sourceBuckets.get(bucket.key) ?? { en: bucket.en, ar: bucket.ar, count: 0 };
      prev.count += 1;
      sourceBuckets.set(bucket.key, prev);
    }
    const sortedSources = [...sourceBuckets.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 4);
    const leadSources: LeadSourceSlice[] = sortedSources.map(([key, item], idx) => ({
      key,
      labelEn: item.en,
      labelAr: item.ar,
      count: item.count,
      percent: leads.length > 0 ? Math.round((item.count / leads.length) * 100) : 0,
      color: VIOLET_RING_PALETTE[idx % VIOLET_RING_PALETTE.length],
    }));
    if (leadSources.length > 0 && leads.length > 0) {
      const sumPct = leadSources.reduce((acc, s) => acc + s.percent, 0);
      if (sumPct !== 100 && sumPct > 0) {
        leadSources[0].percent = Math.max(0, leadSources[0].percent + (100 - sumPct));
      }
    }

    // Recent Conversations (merged with latest message text if needed)
    const latestMsgByConv = new Map<string, { text: string; at: string }>();
    for (const msg of messages) {
      const cid = String(msg.data.conversationId ?? msg.data.threadId ?? '');
      if (!cid) continue;
      const at = dateValue(msg.data.createdAt ?? msg.data.at);
      const existing = latestMsgByConv.get(`${msg.workspaceId}:${cid}`);
      if (!existing || at > existing.at) {
        latestMsgByConv.set(`${msg.workspaceId}:${cid}`, {
          text: String(msg.data.text ?? msg.data.body ?? msg.data.content ?? ''),
          at,
        });
      }
    }

    const recentConversations: RecentConversationItem[] = [...conversations]
      .map(conv => {
        const d = conv.data;
        const linked = latestMsgByConv.get(`${conv.workspaceId}:${conv.id}`);
        const customerName = String(
          d.customerName ??
            d.contactName ??
            d.name ??
            d.customer_name ??
            d.phone ??
            d.email ??
            conv.id,
        );
        const snippet = String(
          d.lastMessageText ??
            d.lastMessage ??
            d.snippet ??
            d.preview ??
            d.text ??
            linked?.text ??
            '',
        ).trim();
        const timestampIso =
          dateValue(d.lastMessageAt ?? d.updatedAt ?? d.createdAt ?? d.at) || linked?.at || '';
        const workspaceName = String(management.tenants[conv.workspaceId]?.name ?? conv.workspaceId);
        return {
          id: conv.path,
          customerName,
          initials: getInitials(customerName),
          snippet,
          channel: String(d.channel ?? 'webchat'),
          status: String(d.status ?? 'open'),
          workspaceName,
          timestampIso,
        };
      })
      .sort((a, b) => b.timestampIso.localeCompare(a.timestampIso))
      .slice(0, 5);

    // Top Templates by real workspace deployments
    const allTemplatesMap = new Map<string, ReturnType<typeof localizeManagedTemplate>>();
    for (const tpl of [...primaryLib.templates, ...secondaryLib.templates]) {
      if (!allTemplatesMap.has(tpl.id)) {
        allTemplatesMap.set(tpl.id, localizeManagedTemplate(tpl, ar));
      }
    }
    const usageByTemplateId = new Map<string, number>();
    for (const rec of [...assets, ...calendars, ...products, ...pipelines]) {
      const tplId = String(
        rec.data.templateId ??
          rec.data.sourceTemplateId ??
          rec.data.template_id ??
          rec.data.presetId ??
          rec.data.sourceTemplate ??
          '',
      ).trim();
      if (tplId) {
        usageByTemplateId.set(tplId, (usageByTemplateId.get(tplId) ?? 0) + 1);
      }
    }
    const topTemplates: TopTemplateItem[] = [...allTemplatesMap.values()]
      .map(tpl => {
        const recordedUses = numberValue(
          (tpl as Record<string, unknown>).usageCount ?? (tpl as Record<string, unknown>).uses,
        );
        const liveDeployments = usageByTemplateId.get(tpl.id) ?? 0;
        return {
          id: tpl.id,
          name: tpl.name,
          category: tpl.category,
          categoryLabel: tpl.categoryLabel,
          usageCount: superAdmin ? Math.max(liveDeployments, recordedUses) : liveDeployments,
          status: tpl.status || 'Published',
        };
      })
      .sort((a, b) => b.usageCount - a.usageCount || a.name.localeCompare(b.name))
      .slice(0, 5);

    // Recent Operational Activity — strictly scoped to this account's own real events & dates
    const isValidAccountEventTime = (iso: string): boolean => {
      if (!iso) return false;
      const ms = safeDate(iso)?.getTime();
      if (!ms || ms > now + 5 * 60_000) return false;
      if (accountCreatedMs !== null && ms < accountCreatedMs - 60_000) return false;
      return true;
    };

    const rawActivities: Omit<RecentActivityItem, 'id'>[] = [];
    const rawIds: string[] = [];

    for (const req of billingRequests.slice(0, 8)) {
      const ts = dateValue(req.decidedAt ?? req.createdAt);
      if (!isValidAccountEventTime(ts)) continue;
      const planEn = req.plan?.name?.en || 'Subscription Plan';
      const planAr = req.plan?.name?.ar || planEn;
      const acct = req.requesterName || req.requesterEmail || req.requesterId;
      rawIds.push(`req-${req.id}`);
      rawActivities.push({
        kind: 'subscription',
        titleEn: `${req.status === 'approved' ? 'Subscription activated' : 'Subscription request'} for "${acct}" (${planEn})`,
        titleAr: `${req.status === 'approved' ? 'تم تفعيل اشتراك لحساب' : 'طلب اشتراك لحساب'} "${acct}" (${planAr})`,
        actorOrWorkspace: acct,
        timestampIso: ts,
      });
    }

    for (const [id, u] of userEntries) {
      const ts = dateValue(u.createdAt ?? u.created ?? u.joined);
      if (!isValidAccountEventTime(ts)) continue;
      const label = String(u.name || u.email || id);
      rawIds.push(`user-${id}`);
      rawActivities.push({
        kind: 'account',
        titleEn: `Client account created "${label}"`,
        titleAr: `تم إنشاء حساب عميل جديد "${label}"`,
        actorOrWorkspace: label,
        timestampIso: ts,
      });
    }

    const ownedActivityTemplates = superAdmin
      ? [...secondaryLib.templates, ...primaryLib.templates]
      : secondaryLib.templates.filter(tpl => tpl.ownerUid === uid);

    for (const tpl of ownedActivityTemplates.slice(0, 8)) {
      const ts = dateValue((tpl as Record<string, unknown>).updatedAt ?? tpl.updated);
      if (!isValidAccountEventTime(ts)) continue;
      const loc = localizeManagedTemplate(tpl, ar);
      rawIds.push(`tpl-${tpl.id}`);
      rawActivities.push({
        kind: 'template',
        titleEn: `Template published "${tpl.title_en || tpl.name}"`,
        titleAr: `تم نشر قالب "${loc.name}"`,
        actorOrWorkspace: superAdmin ? 'Platform' : (user?.name || 'Workspace'),
        timestampIso: ts,
      });
    }

    for (const ev of [...events, ...auditLogs]) {
      const ts = dateValue(ev.data.createdAt ?? ev.data.at);
      if (!isValidAccountEventTime(ts)) continue;
      const wsName = String(management.tenants[ev.workspaceId]?.name ?? ev.workspaceId);
      const desc = String(ev.data.description ?? ev.data.type ?? ev.id);
      rawIds.push(`ev-${ev.path}`);
      rawActivities.push({
        kind: 'system',
        titleEn: `${desc} · ${wsName}`,
        titleAr: `${desc} · ${wsName}`,
        actorOrWorkspace: wsName,
        timestampIso: ts,
      });
    }

    const recentActivity: RecentActivityItem[] = withUniqueListIds(
      rawActivities.map((item, idx) => ({ ...item, id: rawIds[idx] || `act-${idx}` })),
    )
      .sort((a, b) => b.timestampIso.localeCompare(a.timestampIso))
      .slice(0, 6);

    const totalAiTokens = aiUsage.reduce((sum, r) => sum + tokenCount(r.data), 0);

    // Time-series generator for 7d / 30d / 90d AND Specific Date / Custom Date Range
    const buildSeries = (
      metric: OverviewChartMetric,
      range: OverviewRange,
      explicitCustom?: OverviewCustomDateRange | null,
    ): ChartPoint[] => {
      const locale = resolveLocaleTag(ar, uiLang);
      const customBounds = parseDateBounds(explicitCustom ?? (range === 'custom' ? dateFilter : null));

      const datedClientsAfter = (cutoffMs: number) =>
        clientCreatedTimestamps.filter(t => t > cutoffMs).length;

      const buildIntradayDaySeries = (dayStartMs: number, dayEndMs: number, dayKey: string): ChartPoint[] => {
        const hours = [0, 4, 8, 12, 16, 20, 24];
        const hourMs = 3600000;
        const dayFormatted = new Date(dayStartMs).toLocaleDateString(locale, {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        });

        return Array.from({ length: hours.length - 1 }, (_, idx) => {
          const sliceStart = dayStartMs + hours[idx] * hourMs;
          const sliceEnd =
            idx === hours.length - 2 ? dayEndMs : dayStartMs + hours[idx + 1] * hourMs - 1;
          const endLabelHour = hours[idx + 1] === 24 ? '23:59' : `${String(hours[idx + 1]).padStart(2, '0')}:00`;
          const startLabelHour = `${String(hours[idx]).padStart(2, '0')}:00`;

          if (metric === 'clients') {
            const val =
              clientCreatedTimestamps.length === 0
                ? allTimeClientAccounts
                : Math.max(0, allTimeClientAccounts - datedClientsAfter(sliceEnd));
            return {
              dateKey: `${dayKey}-h${idx}`,
              label: endLabelHour,
              fullLabel: `${dayFormatted} · ${startLabelHour}–${endLabelHour}`,
              value: val,
            };
          }

          if (metric === 'revenue') {
            const sum = revenueEvents
              .filter(ev => ev.ts >= sliceStart && ev.ts <= sliceEnd)
              .reduce((acc, ev) => acc + ev.amountUsd, 0);
            return {
              dateKey: `${dayKey}-h${idx}`,
              label: endLabelHour,
              fullLabel: `${dayFormatted} · ${startLabelHour}–${endLabelHour}`,
              value: Math.round(sum * 100) / 100,
            };
          }

          const count = leadTimestamps.filter(t => {
            return t !== undefined && t >= sliceStart && t <= sliceEnd;
          }).length;
          return {
            dateKey: `${dayKey}-h${idx}`,
            label: endLabelHour,
            fullLabel: `${dayFormatted} · ${startLabelHour}–${endLabelHour}`,
            value: count,
          };
        });
      };

      // Case A: Single Specific Date (Intraday 4-hour slices across the chosen day)
      if (customBounds && customBounds.isSingleDay) {
        return buildIntradayDaySeries(customBounds.startMs, customBounds.endMs, dateFilter?.start || 'day');
      }

      // Case B: Custom Multi-Day Range OR Standard Preset (7d / 30d / 90d)
      // For non-super-admin preset views, clamp startMs to the Admin account's own creation day
      // so a brand-new account never renders bogus past November/February dates before it existed.
      const presetStartMs = now - (range === '7d' ? 7 : range === '90d' ? 90 : 30) * dayMs;
      const startMs = customBounds
        ? customBounds.startMs
        : accountCreationDayStartMs !== null
          ? Math.max(presetStartMs, accountCreationDayStartMs)
          : presetStartMs;
      const endMs = customBounds ? customBounds.endMs : now;

      const startDayKey = toLocalDateKey(new Date(startMs));
      const endDayKey = toLocalDateKey(new Date(endMs));
      if (!customBounds && startDayKey === endDayKey) {
        const todayStart = new Date(endMs);
        const todayStartMs = new Date(
          todayStart.getFullYear(),
          todayStart.getMonth(),
          todayStart.getDate(),
          0,
          0,
          0,
          0,
        ).getTime();
        const todayEndMs = new Date(
          todayStart.getFullYear(),
          todayStart.getMonth(),
          todayStart.getDate(),
          23,
          59,
          59,
          999,
        ).getTime();
        return buildIntradayDaySeries(todayStartMs, todayEndMs, endDayKey);
      }

      // When the window spans 2..8 distinct calendar days, align 1 clean bucket per calendar day
      // so date labels never repeat and never spill before the account's creation day.
      const startDayMidnight = (() => {
        const d = new Date(startMs);
        return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
      })();
      const endDayMidnight = (() => {
        const d = new Date(endMs);
        return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
      })();
      const distinctCalendarDays = Math.round((endDayMidnight - startDayMidnight) / dayMs) + 1;

      if (distinctCalendarDays >= 2 && distinctCalendarDays <= 8) {
        return Array.from({ length: distinctCalendarDays }, (_, i) => {
          const dayDate = new Date(startDayMidnight + i * dayMs);
          const bStart = new Date(dayDate.getFullYear(), dayDate.getMonth(), dayDate.getDate(), 0, 0, 0, 0).getTime();
          const bEnd = new Date(dayDate.getFullYear(), dayDate.getMonth(), dayDate.getDate(), 23, 59, 59, 999).getTime();
          const key = `${toLocalDateKey(dayDate)}-${i}`;
          const label = dayDate.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
          const fullLabel = dayDate.toLocaleDateString(locale, {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          });
          if (metric === 'clients') {
            const val =
              clientCreatedTimestamps.length === 0
                ? allTimeClientAccounts
                : Math.max(0, allTimeClientAccounts - datedClientsAfter(bEnd));
            return { dateKey: key, label, fullLabel, value: val };
          }
          if (metric === 'revenue') {
            const sum = revenueEvents
              .filter(ev => ev.ts >= bStart && ev.ts <= bEnd)
              .reduce((acc, ev) => acc + ev.amountUsd, 0);
            return { dateKey: key, label, fullLabel, value: Math.round(sum * 100) / 100 };
          }
          const count = leadTimestamps.filter(t => t !== undefined && t >= bStart && t <= bEnd).length;
          return { dateKey: key, label, fullLabel, value: count };
        });
      }

      const totalDays = Math.max(1, Math.round((endMs - startMs) / dayMs));
      const bucketCount = customBounds
        ? totalDays <= 10
          ? Math.max(2, totalDays)
          : 8
        : range === '7d'
          ? 7
          : 8;
      const bucketSpanMs = Math.max(1, (endMs - startMs) / bucketCount);

      if (metric === 'clients') {
        if (clientCreatedTimestamps.length === 0) {
          return Array.from({ length: bucketCount }, (_, i) => {
            const pointMs = i === bucketCount - 1 ? endMs : startMs + (i + 1) * bucketSpanMs;
            const d = new Date(pointMs);
            return {
              dateKey: `${d.toISOString().slice(0, 10)}-${i}`,
              label: d.toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
              fullLabel: d.toLocaleDateString(locale, {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              }),
              value: allTimeClientAccounts,
            };
          });
        }
        return Array.from({ length: bucketCount }, (_, i) => {
          const pointMs = i === bucketCount - 1 ? endMs : startMs + (i + 1) * bucketSpanMs;
          const d = new Date(pointMs);
          const val = Math.max(0, allTimeClientAccounts - datedClientsAfter(pointMs));
          return {
            dateKey: `${d.toISOString().slice(0, 10)}-${i}`,
            label: d.toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
            fullLabel: d.toLocaleDateString(locale, {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            }),
            value: val,
          };
        });
      }

      if (metric === 'revenue') {
        return Array.from({ length: bucketCount }, (_, i) => {
          const bStart = startMs + i * bucketSpanMs;
          const bEnd = i === bucketCount - 1 ? endMs + 1000 : startMs + (i + 1) * bucketSpanMs;
          const sum = revenueEvents
            .filter(ev => ev.ts >= bStart && ev.ts < bEnd)
            .reduce((acc, ev) => acc + ev.amountUsd, 0);
          const d = new Date(Math.min(endMs, bEnd));
          return {
            dateKey: `${d.toISOString().slice(0, 10)}-${i}`,
            label: d.toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
            fullLabel: d.toLocaleDateString(locale, {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            }),
            value: Math.round(sum * 100) / 100,
          };
        });
      }

      return Array.from({ length: bucketCount }, (_, i) => {
        const bStart = startMs + i * bucketSpanMs;
        const bEnd = i === bucketCount - 1 ? endMs + 1000 : startMs + (i + 1) * bucketSpanMs;
        const count = leadTimestamps.filter(t => {
          return t !== undefined && t >= bStart && t < bEnd;
        }).length;
        const d = new Date(Math.min(endMs, bEnd));
        return {
          dateKey: `${d.toISOString().slice(0, 10)}-${i}`,
          label: d.toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
          fullLabel: d.toLocaleDateString(locale, {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          }),
          value: count,
        };
      });
    };

    return {
      hasCustomDate,
      allTimeClientAccounts,
      totalClientAccounts,
      activeClientAccounts,
      clientsDeltaPct,
      totalLeads: leads.length,
      leadsCurr30: leadsCurr,
      leadsDeltaPct,
      wonLeadsTotal,
      activeDealsCount,
      activeSubscriptions,
      expiringSoonSubscriptions,
      overdueSubscriptions,
      activeDealsOrSubsDeltaPct,
      mrrUsd: Math.round(mrrUsd * 100) / 100,
      recordedRevenueUsdTotal: Math.round(recordedRevenueUsdTotal * 100) / 100,
      revenueUsdCurr30: Math.round(revenueUsdCurr * 100) / 100,
      revenueDeltaPct,
      conversionRate,
      conversionDeltaPts,
      leadSources,
      recentConversations,
      topTemplates,
      recentActivity,
      totalAiTokens,
      bookingsCount: bookings.length,
      templatesTotalCount: allTemplatesMap.size,
      buildSeries,
    };
  }, [
    scopedRecords,
    scopedTenants,
    management.users,
    management.tenants,
    subscriptions,
    billingRequests,
    billingInvoices,
    primaryLib.templates,
    secondaryLib.templates,
    superAdmin,
    uid,
    user?.name,
    adminCreatedMs,
    workspaceScope,
    ar,
    uiLang,
    dateFilter,
  ]);

  const healthReady = !!health.data && !health.error;
  const healthItems = useMemo(
    () =>
      health.data
        ? [
            ...health.data.services,
            ...health.data.gateways,
            ...(health.data.paymentMethods ?? []),
            ...(health.data.connections ?? []),
          ]
        : [],
    [health.data],
  );
  const enabledChecks = useMemo(
    () => healthItems.filter(item => item.status !== 'disabled' && item.status !== 'not_configured'),
    [healthItems],
  );
  const healthyChecks = useMemo(
    () => enabledChecks.filter(item => item.status === 'healthy'),
    [enabledChecks],
  );
  const failedHealthItems = useMemo(
    () => healthItems.filter(item => ['error', 'unreachable'].includes(item.status)),
    [healthItems],
  );

  const pendingSet = useMemo(() => new Set(management.pendingSources), [management.pendingSources]);
  const hasPendingResource = (resName: ManagementResource) =>
    !management.error &&
    (pendingSet.has('directory') ||
      [...pendingSet].some(src => src.endsWith(`/${resName}`)));

  const leadsLoading = hasPendingResource('leads') && computed.totalLeads === 0;
  const dealsSubsLoading = (leadsLoading || subsLoading) && computed.activeSubscriptions.length === 0 && computed.activeDealsCount === 0;
  const revenueLoading =
    (subsLoading || hasPendingResource('orders') || hasPendingResource('transactions')) &&
    computed.mrrUsd === 0 &&
    computed.recordedRevenueUsdTotal === 0;
  const conversationsLoading = hasPendingResource('conversations') && computed.recentConversations.length === 0;
  const templatesLoading = (primaryLib.loading || secondaryLib.loading) && computed.topTemplates.length === 0;
  const activityLoading =
    !management.error &&
    (pendingSet.has('users') || hasPendingResource('events')) &&
    computed.recentActivity.length === 0;

  return {
    loading: !management.error && (leadsLoading && dealsSubsLoading && revenueLoading),
    leadsLoading,
    dealsSubsLoading,
    revenueLoading,
    conversationsLoading,
    templatesLoading,
    activityLoading,
    clientsLoading: !management.error && (pendingSet.has('directory') || pendingSet.has('users')) && computed.allTimeClientAccounts === 0,
    syncing: management.loading || subsSyncing,
    error: management.error,
    selfWorkspaceId,
    uid,
    tenants: management.tenants,
    users: management.users,
    health,
    healthReady,
    healthItems,
    enabledChecks,
    healthyChecks,
    failedHealthItems,
    ...computed,
  };
}
