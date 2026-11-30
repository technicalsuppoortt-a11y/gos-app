import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { primaryAuth, primaryDb } from '../../backend/firebase';
import { useAdminManagement } from '../../backend/adminManagement';
import { useDashboardHealth, type DashboardHealthItem } from '../../backend/adminDashboard';
import {
  convertMoney,
  effectiveStatus,
  isPendingGatewayInvoice,
  isPendingGatewayRequest,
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
  'pipelines',
  'conversations',
  'messages',
  'assets',
  'calendars',
  'bookings',
  'products',
  'orders',
  'transactions',
  'integrations',
  'events',
  'auditLogs',
  'aiUsage',
  'modelAllocations',
] as const;

export type OverviewRange = '7d' | '30d' | '90d';
export type OverviewChartMetric = 'leads' | 'clients' | 'revenue';

export interface ChartPoint {
  dateKey: string;
  label: string;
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
  const cleanName = item.id === 'firestore'
    ? (ar ? 'مزامنة البيانات' : 'Cloud Data Sync')
    : item.id === 'functions'
      ? (ar ? 'الخدمات الخلفية' : 'Backend Services')
      : item.name;
  const modeClean = item.mode && item.mode !== 'server' && item.mode !== 'unknown'
    ? item.mode.charAt(0).toUpperCase() + item.mode.slice(1)
    : '';
  const httpMatch = item.detail.match(/HTTP\s+\d{3}/i);
  const codePart = httpMatch
    ? httpMatch[0].toUpperCase()
    : item.status === 'unreachable'
      ? (ar ? 'تعذر الاتصال' : 'Unreachable')
      : (ar ? 'فشل الفحص' : 'Check failed');
  return [cleanName, modeClean, codePart].filter(Boolean).join(' · ');
}

export function useAdminOverviewData(options: {
  reload?: number;
  enabled?: boolean;
  workspaceScope?: string; // 'all' | 'self' | tenantId
  ar?: boolean;
  uiLang?: string;
} = {}) {
  const { reload = 0, enabled = true, workspaceScope = 'all', ar = false, uiLang = 'en' } = options;
  const { user, role, tenant } = useSelector((s: RootState) => s.auth);
  const uid = user?.id || '';
  const superAdmin = isPlatformTeamRole(role);

  const management = useAdminManagement(ADMIN_OVERVIEW_RESOURCES, false, false, reload, enabled);
  const health = useDashboardHealth(reload);

  const primaryLib = useTemplateLibrary(enabled ? (superAdmin ? 'system' : 'general') : null);
  const secondaryLib = useTemplateLibrary(enabled ? (superAdmin ? 'client' : 'mine') : null);

  const [subscriptions, setSubscriptions] = useState<BillingSubscription[]>([]);
  const [subsLoading, setSubsLoading] = useState(true);
  const [billingRequests, setBillingRequests] = useState<BillingRequest[]>([]);
  const [billingInvoices, setBillingInvoices] = useState<BillingInvoice[]>([]);

  useEffect(() => {
    if (!enabled || !uid || !primaryAuth.currentUser) {
      setSubscriptions([]);
      setSubsLoading(false);
      return;
    }
    setSubsLoading(true);
    const subsMap = new Map<string, BillingSubscription>();
    let providerReady = false;
    let selfReady = superAdmin;

    const sync = () => {
      setSubscriptions([...subsMap.values()]);
      if (providerReady && selfReady) setSubsLoading(false);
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
          setBillingRequests(list);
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
          setBillingInvoices(list);
        },
        () => setBillingInvoices([]),
      ),
    );

    return () => stops.forEach(fn => fn());
  }, [enabled, uid, superAdmin, reload]);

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
    const window30Start = now - 30 * dayMs;
    const prev30Start = now - 60 * dayMs;

    const byResource = (name: ManagementResource): LiveRecord[] =>
      scopedRecords.filter(r => resourceOf(r) === name);

    const leads = byResource('leads');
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

    // Client accounts & workspaces
    const userEntries = Object.entries(management.users);
    const totalClientAccounts = workspaceScope === 'all'
      ? Math.max(Object.keys(scopedTenants).length, userEntries.length)
      : Object.keys(scopedTenants).length || 1;
    const activeClientAccounts = userEntries.filter(([, u]) => /^(active|activated)$/i.test(String(u.status ?? 'Active'))).length;

    let clientsCurr30 = 0;
    let clientsPrev30 = 0;
    for (const [, u] of userEntries) {
      const ts = safeDate(u.createdAt ?? u.created ?? u.joined)?.getTime();
      if (!ts) continue;
      if (ts >= window30Start) clientsCurr30++;
      else if (ts >= prev30Start && ts < window30Start) clientsPrev30++;
    }
    const clientsDeltaPct = computeDeltaPercent(clientsCurr30, clientsPrev30);

    // Leads & Deals & Conversion Rate
    let leadsCurr30 = 0;
    let leadsPrev30 = 0;
    let wonCurr30 = 0;
    let wonPrev30 = 0;
    let wonLeadsTotal = 0;
    let activeDealsCount = 0;

    for (const lead of leads) {
      const stageRaw = String(lead.data.lifecycleStage ?? lead.data.stage ?? lead.data.status ?? '');
      const isWon = /^(won|customer|converted|payment_completed|closed_won)$/i.test(stageRaw);
      const isLost = /^(lost|closed_lost|cancelled|archived|unqualified)$/i.test(stageRaw);
      if (isWon) wonLeadsTotal++;
      else if (!isLost) activeDealsCount++;

      const ts = safeDate(lead.data.createdAt ?? lead.data.created_at ?? lead.data.date ?? lead.data.at)?.getTime();
      if (ts) {
        if (ts >= window30Start) {
          leadsCurr30++;
          if (isWon) wonCurr30++;
        } else if (ts >= prev30Start && ts < window30Start) {
          leadsPrev30++;
          if (isWon) wonPrev30++;
        }
      }
    }

    const leadsDeltaPct = computeDeltaPercent(leadsCurr30, leadsPrev30);
    const conversionRate = leads.length > 0 ? Number(((wonLeadsTotal / leads.length) * 100).toFixed(1)) : 0;
    const convCurr30 = leadsCurr30 > 0 ? (wonCurr30 / leadsCurr30) * 100 : null;
    const convPrev30 = leadsPrev30 > 0 ? (wonPrev30 / leadsPrev30) * 100 : null;
    const conversionDeltaPts =
      convCurr30 !== null && convPrev30 !== null ? Number((convCurr30 - convPrev30).toFixed(1)) : null;

    // Subscriptions & Expiring Soon (within 7 days) & MRR
    const clientSubscriptions = superAdmin
      ? subscriptions
      : subscriptions.filter(s => s.subscriberId !== uid || subscriptions.length === 1);

    const activeSubscriptions: BillingSubscription[] = [];
    const expiringSoonSubscriptions: BillingSubscription[] = [];
    const overdueSubscriptions: BillingSubscription[] = [];
    let mrrUsd = 0;
    let subsCurr30 = 0;
    let subsPrev30 = 0;

    for (const sub of clientSubscriptions) {
      const eff = effectiveStatus(sub);
      const endDate = safeDate(sub.expiresAt ?? sub.currentPeriodEnd ?? sub.creditCycleEnd);
      const startDate = safeDate(sub.startedAt ?? sub.currentPeriodStart ?? sub.updatedAt);

      if (startDate) {
        const stMs = startDate.getTime();
        if (stMs >= window30Start) subsCurr30++;
        else if (stMs >= prev30Start && stMs < window30Start) subsPrev30++;
      }

      if (eff === 'active' || eff === 'trialing') {
        activeSubscriptions.push(sub);
        if (endDate) {
          const remainingMs = endDate.getTime() - now;
          if (remainingMs > 0 && remainingMs <= 7 * dayMs) {
            expiringSoonSubscriptions.push(sub);
          }
        }
        const planPrice = numberValue(sub.plan?.price);
        if (eff === 'active' && planPrice > 0) {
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
    let revenueUsdCurr30 = 0;
    let revenueUsdPrev30 = 0;
    const revenueEvents: { ts: number; amountUsd: number }[] = [];

    for (const r of [...transactions, ...orders]) {
      if (!/^(completed|paid|succeeded|confirmed|approved)$/i.test(String(r.data.status ?? ''))) continue;
      const amt = numberValue(r.data.amount ?? r.data.total ?? r.data.price);
      if (amt <= 0) continue;
      const curr = String(r.data.currency || 'USD');
      const usd = safeMoneyToUsd(amt, curr);
      recordedRevenueUsdTotal += usd;
      const ts = safeDate(r.data.createdAt ?? r.data.date ?? r.data.at)?.getTime();
      if (ts) {
        revenueEvents.push({ ts, amountUsd: usd });
        if (ts >= window30Start) revenueUsdCurr30 += usd;
        else if (ts >= prev30Start && ts < window30Start) revenueUsdPrev30 += usd;
      }
    }

    for (const inv of billingInvoices) {
      if (inv.status !== 'paid') continue;
      const amt = numberValue(inv.total);
      if (amt <= 0) continue;
      const usd = safeMoneyToUsd(amt, inv.currency || 'USD');
      recordedRevenueUsdTotal += usd;
      const ts = safeDate(inv.paidAt ?? inv.issuedAt)?.getTime();
      if (ts) {
        revenueEvents.push({ ts, amountUsd: usd });
        if (ts >= window30Start) revenueUsdCurr30 += usd;
        else if (ts >= prev30Start && ts < window30Start) revenueUsdPrev30 += usd;
      }
    }

    const revenueDeltaPct = computeDeltaPercent(revenueUsdCurr30, revenueUsdPrev30);
    const activeDealsOrSubsDeltaPct = computeDeltaPercent(
      subsCurr30 + leadsCurr30,
      subsPrev30 + leadsPrev30,
    );

    // Lead Sources Breakdown
    const sourceBuckets = new Map<string, { en: string; ar: string; count: number }>();
    for (const lead of leads) {
      const rawSrc = String(lead.data.source ?? lead.data.channel ?? lead.data.primary_track ?? lead.data.origin ?? '');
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
    // Normalize rounding to 100% when leads exist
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
          d.customerName ?? d.contactName ?? d.name ?? d.customer_name ?? d.phone ?? d.email ?? conv.id,
        );
        const snippet = String(
          d.lastMessageText ?? d.lastMessage ?? d.snippet ?? d.preview ?? d.text ?? linked?.text ?? '',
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
        const recordedUses = numberValue((tpl as Record<string, unknown>).usageCount ?? (tpl as Record<string, unknown>).uses);
        const liveDeployments = usageByTemplateId.get(tpl.id) ?? 0;
        return {
          id: tpl.id,
          name: tpl.name,
          category: tpl.category,
          categoryLabel: tpl.categoryLabel,
          usageCount: Math.max(liveDeployments, recordedUses),
          status: tpl.status || 'Published',
        };
      })
      .sort((a, b) => b.usageCount - a.usageCount || a.name.localeCompare(b.name))
      .slice(0, 5);

    // Recent Operational Activity (real events, audit logs, billing requests, user creations)
    const rawActivities: Omit<RecentActivityItem, 'id'>[] = [];
    const rawIds: string[] = [];

    for (const req of billingRequests.slice(0, 8)) {
      const ts = dateValue(req.decidedAt ?? req.createdAt);
      if (!ts) continue;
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
      if (!ts) continue;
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

    for (const tpl of [...secondaryLib.templates, ...primaryLib.templates].slice(0, 8)) {
      const ts = dateValue((tpl as Record<string, unknown>).updatedAt ?? tpl.updated);
      if (!ts) continue;
      const loc = localizeManagedTemplate(tpl, ar);
      rawIds.push(`tpl-${tpl.id}`);
      rawActivities.push({
        kind: 'template',
        titleEn: `Template published "${tpl.title_en || tpl.name}"`,
        titleAr: `تم نشر قالب "${loc.name}"`,
        actorOrWorkspace: 'Platform',
        timestampIso: ts,
      });
    }

    for (const ev of [...events, ...auditLogs]) {
      const ts = dateValue(ev.data.createdAt ?? ev.data.at);
      if (!ts) continue;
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

    // Total AI Tokens Consumed
    const totalAiTokens = aiUsage.reduce((sum, r) => sum + tokenCount(r.data), 0);

    // Time-series generator for 7d / 30d / 90d
    const buildSeries = (metric: OverviewChartMetric, range: OverviewRange): ChartPoint[] => {
      const days = range === '7d' ? 7 : range === '90d' ? 90 : 30;
      const bucketCount = range === '7d' ? 7 : 8;
      const bucketSpanDays = days / bucketCount;
      const locale = ar ? 'ar-EG-u-nu-latn' : uiLang.startsWith('nl') ? 'nl-NL' : uiLang.startsWith('de') ? 'de-DE' : 'en-US';
      const startMs = now - days * dayMs;

      if (metric === 'clients') {
        // Cumulative client/workspace growth curve ending at current totalClientAccounts
        const createdTimestamps: number[] = [];
        for (const [, u] of userEntries) {
          const t = safeDate(u.createdAt ?? u.created ?? u.joined)?.getTime();
          if (t) createdTimestamps.push(t);
        }
        for (const [, tn] of Object.entries(scopedTenants)) {
          const t = safeDate(tn.createdAt ?? tn.created)?.getTime();
          if (t) createdTimestamps.push(t);
        }
        if (createdTimestamps.length === 0) {
          // Flat real baseline at current totalClientAccounts (0 if empty)
          return Array.from({ length: bucketCount }, (_, i) => {
            const pointMs = startMs + (i + 1) * bucketSpanDays * dayMs;
            const d = new Date(Math.min(now, pointMs));
            return {
              dateKey: d.toISOString().slice(0, 10),
              label: d.toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
              value: totalClientAccounts,
            };
          });
        }
        const datedCountAfter = (cutoffMs: number) => createdTimestamps.filter(t => t > cutoffMs).length;
        return Array.from({ length: bucketCount }, (_, i) => {
          const pointMs = i === bucketCount - 1 ? now : startMs + (i + 1) * bucketSpanDays * dayMs;
          const d = new Date(pointMs);
          const val = Math.max(0, totalClientAccounts - datedCountAfter(pointMs));
          return {
            dateKey: d.toISOString().slice(0, 10),
            label: d.toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
            value: val,
          };
        });
      }

      if (metric === 'revenue') {
        return Array.from({ length: bucketCount }, (_, i) => {
          const bStart = startMs + i * bucketSpanDays * dayMs;
          const bEnd = i === bucketCount - 1 ? now + 1000 : startMs + (i + 1) * bucketSpanDays * dayMs;
          const sum = revenueEvents
            .filter(ev => ev.ts >= bStart && ev.ts < bEnd)
            .reduce((acc, ev) => acc + ev.amountUsd, 0);
          const d = new Date(Math.min(now, bEnd));
          return {
            dateKey: d.toISOString().slice(0, 10),
            label: d.toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
            value: Math.round(sum * 100) / 100,
          };
        });
      }

      // Default: 'leads'
      return Array.from({ length: bucketCount }, (_, i) => {
        const bStart = startMs + i * bucketSpanDays * dayMs;
        const bEnd = i === bucketCount - 1 ? now + 1000 : startMs + (i + 1) * bucketSpanDays * dayMs;
        const count = leads.filter(l => {
          const t = safeDate(l.data.createdAt ?? l.data.created_at ?? l.data.date ?? l.data.at)?.getTime();
          return t !== undefined && t >= bStart && t < bEnd;
        }).length;
        const d = new Date(Math.min(now, bEnd));
        return {
          dateKey: d.toISOString().slice(0, 10),
          label: d.toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
          value: count,
        };
      });
    };

    return {
      totalClientAccounts,
      activeClientAccounts,
      clientsDeltaPct,
      totalLeads: leads.length,
      leadsCurr30,
      leadsDeltaPct,
      wonLeadsTotal,
      activeDealsCount,
      activeSubscriptions,
      expiringSoonSubscriptions,
      overdueSubscriptions,
      activeDealsOrSubsDeltaPct,
      mrrUsd: Math.round(mrrUsd * 100) / 100,
      recordedRevenueUsdTotal: Math.round(recordedRevenueUsdTotal * 100) / 100,
      revenueUsdCurr30: Math.round(revenueUsdCurr30 * 100) / 100,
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
    workspaceScope,
    ar,
    uiLang,
  ]);

  const healthReady = !!health.data && !health.error;
  const healthItems = useMemo(
    () => (health.data ? [...health.data.services, ...health.data.gateways] : []),
    [health.data],
  );
  const enabledChecks = useMemo(
    () => healthItems.filter(item => item.status !== 'disabled'),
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

  return {
    loading: management.loading && Object.keys(management.tenants).length === 0 && subsLoading,
    syncing: management.loading || subsLoading || health.loading,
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
