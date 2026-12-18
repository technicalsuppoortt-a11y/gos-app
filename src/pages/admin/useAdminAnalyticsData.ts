import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { primaryAuth, primaryDb } from '../../backend/firebase';
import { useAdminManagement } from '../../backend/adminManagement';
import {
  effectiveStatus,
  isPendingGatewayInvoice,
  isPendingGatewayRequest,
  type BillingInvoice,
  type BillingRequest,
  type BillingSubscription,
  type BillingWallet,
  type LedgerEntry,
} from '../../backend/billing';
import { CREDIT_ACTIONS } from '../../../functions/credit-actions.js';
import { isPlatformTeamRole } from '../../router/platformAccess';
import type { RootState } from '../../store';
import { safeDate } from '../../utils/safeDate';
import type { LiveRecord, ManagementResource } from './live-model';
import { dateValue, numberValue, resourceOf, tokenCount } from './operations-model';
import {
  parseLocalDateKey,
  resolveAdminDateLocale,
  toLocalDateKey,
  type ChartPoint,
} from './useAdminOverviewData';

export const ADMIN_ANALYTICS_RESOURCES: readonly ManagementResource[] = [
  'transactions',
  'orders',
  'aiUsage',
  'modelAllocations',
] as const;

export type AnalyticsTabId = 'overview' | 'revenue' | 'ai';
export type AnalyticsPeriodPreset = '7d' | '30d' | 'this_month' | '90d' | 'all' | 'custom';

export interface AnalyticsDateRange {
  start: string;
  end: string;
}

export interface AnalyticsPeriodState {
  preset: AnalyticsPeriodPreset;
  custom: AnalyticsDateRange | null;
}

export interface AccountStatusSlice {
  key: 'active' | 'inactive';
  count: number;
  percent: number;
  color: string;
}

export interface RevenueTransactionItem {
  id: string;
  reference: string;
  invoiceNumber?: string;
  workspaceId: string;
  workspaceName: string;
  customerName: string;
  amountNative: number;
  currencyNative: string;
  amountSelected: number;
  paymentMethod: string;
  kind: 'completed' | 'refunded';
  statusLabelEn: string;
  timestampIso: string;
  timestampMs: number;
}

export interface AIConsumptionRow {
  id: string;
  accountId: string;
  accountName: string;
  accountKind: 'agency' | 'workspace';
  toolKey: string;
  toolLabelEn: string;
  toolLabelAr: string;
  taskLabelEn: string;
  taskLabelAr: string;
  sourceKind: 'plan' | 'extra';
  credits: number;
  tokens: number;
  model: string;
  balanceAfter: number | null;
  referenceId: string;
  timestampIso: string;
  timestampMs: number;
}

export interface AIToolOption {
  key: string;
  labelEn: string;
  labelAr: string;
}

const DAY_MS = 86400000;

export function resolvePeriodWindow(
  period: AnalyticsPeriodState,
  nowMs = Date.now(),
): {
  startMs: number;
  endMs: number;
  prevStartMs: number;
  prevEndMs: number;
  isAllTime: boolean;
  isSingleDay: boolean;
  startDateKey: string;
  endDateKey: string;
} {
  const now = new Date(nowMs);
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();

  if (period.preset === 'custom' && period.custom?.start && period.custom?.end) {
    const sDate = parseLocalDateKey(period.custom.start);
    const eDate = parseLocalDateKey(period.custom.end);
    if (sDate && eDate) {
      const first = sDate.getTime() <= eDate.getTime() ? sDate : eDate;
      const second = sDate.getTime() <= eDate.getTime() ? eDate : sDate;
      const startMs = new Date(first.getFullYear(), first.getMonth(), first.getDate(), 0, 0, 0, 0).getTime();
      const endMs = new Date(second.getFullYear(), second.getMonth(), second.getDate(), 23, 59, 59, 999).getTime();
      const span = Math.max(DAY_MS, endMs - startMs + 1);
      return {
        startMs,
        endMs,
        prevStartMs: startMs - span,
        prevEndMs: startMs - 1,
        isAllTime: false,
        isSingleDay: toLocalDateKey(first) === toLocalDateKey(second),
        startDateKey: toLocalDateKey(first),
        endDateKey: toLocalDateKey(second),
      };
    }
  }

  if (period.preset === 'all') {
    const start90 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 89, 0, 0, 0, 0).getTime();
    return {
      startMs: 0,
      endMs: endOfToday,
      prevStartMs: 0,
      prevEndMs: 0,
      isAllTime: true,
      isSingleDay: false,
      startDateKey: toLocalDateKey(new Date(start90)),
      endDateKey: toLocalDateKey(now),
    };
  }

  if (period.preset === 'this_month') {
    const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const startMs = firstOfMonth.getTime();
    const endMs = endOfToday;
    const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0).getTime();
    const prevMonthEnd = startMs - 1;
    return {
      startMs,
      endMs,
      prevStartMs: prevMonthStart,
      prevEndMs: prevMonthEnd,
      isAllTime: false,
      isSingleDay: toLocalDateKey(firstOfMonth) === toLocalDateKey(now),
      startDateKey: toLocalDateKey(firstOfMonth),
      endDateKey: toLocalDateKey(now),
    };
  }

  const days = period.preset === '7d' ? 7 : period.preset === '90d' ? 90 : 30;
  const startDt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1), 0, 0, 0, 0);
  const startMs = startDt.getTime();
  const span = days * DAY_MS;
  return {
    startMs,
    endMs: endOfToday,
    prevStartMs: startMs - span,
    prevEndMs: startMs - 1,
    isAllTime: false,
    isSingleDay: false,
    startDateKey: toLocalDateKey(startDt),
    endDateKey: toLocalDateKey(now),
  };
}

export function formatAnalyticsPeriodDisplay(
  period: AnalyticsPeriodState,
  uiLang: string,
): string {
  const win = resolvePeriodWindow(period);
  if (period.preset === 'all') {
    return uiLang.startsWith('ar') ? 'كل الأوقات' : 'All recorded time';
  }
  const locale = resolveAdminDateLocale(uiLang);
  const s = parseLocalDateKey(win.startDateKey);
  const e = parseLocalDateKey(win.endDateKey);
  if (!s || !e) return '';
  const fmt = (dt: Date) =>
    dt.toLocaleDateString(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  if (win.startDateKey === win.endDateKey) return fmt(s);
  return `${fmt(s)} – ${fmt(e)}`;
}

function computeDeltaOneDecimal(current: number, previous: number, isAllTime: boolean): number | null {
  if (isAllTime) return null;
  if (previous <= 0) {
    return current > 0 ? 100 : 0;
  }
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function classifyFeatureToTool(rawFeature: string, action?: string): {
  toolKey: string;
  toolLabelEn: string;
  toolLabelAr: string;
  taskLabelEn: string;
  taskLabelAr: string;
} {
  if (action && Object.hasOwn(CREDIT_ACTIONS, action)) {
    const tuple = (CREDIT_ACTIONS as Record<string, readonly [string, string, string, string, number]>)[action];
    const groupEn = tuple[0];
    const groupAr = groupEn === 'AI Copilot' ? 'مساعد الذكاء الاصطناعي (Copilot)' : tuple[1];
    const toolKey = groupEn.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    return {
      toolKey,
      toolLabelEn: groupEn,
      toolLabelAr: groupAr,
      taskLabelEn: tuple[2],
      taskLabelAr: tuple[3],
    };
  }

  const clean = (rawFeature || '').trim();
  const lower = clean.toLowerCase();
  if (/voice|audio|transcri|whisper/i.test(lower)) {
    return {
      toolKey: 'copilot_voice',
      toolLabelEn: 'Copilot Voice',
      toolLabelAr: 'المساعد الصوتي',
      taskLabelEn: clean || 'Voice processing',
      taskLabelAr: 'معالجة وتلخيص ملف صوتي',
    };
  }
  if (/website|landing|page_builder/i.test(lower)) {
    return {
      toolKey: 'ai_copilot',
      toolLabelEn: 'AI Copilot',
      toolLabelAr: 'مساعد الذكاء الاصطناعي (Copilot)',
      taskLabelEn: clean || 'Website and landing page generator',
      taskLabelAr: 'إنشاء المواقع وصفحات الهبوط',
    };
  }
  if (/funnel/i.test(lower)) {
    return {
      toolKey: 'ai_copilot',
      toolLabelEn: 'AI Copilot',
      toolLabelAr: 'مساعد الذكاء الاصطناعي (Copilot)',
      taskLabelEn: clean || 'Funnel generator',
      taskLabelAr: 'إنشاء مسارات التسويق',
    };
  }
  if (/form/i.test(lower)) {
    return {
      toolKey: 'ai_copilot',
      toolLabelEn: 'AI Copilot',
      toolLabelAr: 'مساعد الذكاء الاصطناعي (Copilot)',
      taskLabelEn: clean || 'Form builder and dynamic fields',
      taskLabelAr: 'إنشاء النماذج والحقول الديناميكية',
    };
  }
  if (/knowledge|playground|faq|crawl/i.test(lower)) {
    return {
      toolKey: 'knowledge_base_playground',
      toolLabelEn: 'Knowledge Base & Playground',
      toolLabelAr: 'قاعدة المعرفة والاختبار',
      taskLabelEn: clean || 'Knowledge base indexing & test',
      taskLabelAr: 'فهرسة واختبار قاعدة المعرفة',
    };
  }
  if (/follow|inbox|reply|auto_reply/i.test(lower)) {
    return {
      toolKey: 'follow_up_inbox',
      toolLabelEn: 'Follow-Up & Inbox',
      toolLabelAr: 'المتابعة وصندوق الوارد',
      taskLabelEn: clean || 'Smart reply & follow-up generation',
      taskLabelAr: 'إنشاء رد ذكي ورسالة متابعة',
    };
  }
  if (/image|vision|photo/i.test(lower)) {
    return {
      toolKey: 'ai_copilot',
      toolLabelEn: 'AI Copilot',
      toolLabelAr: 'مساعد الذكاء الاصطناعي (Copilot)',
      taskLabelEn: clean || 'AI image analysis & generation',
      taskLabelAr: 'تحليل وإنشاء الصور بالذكاء الاصطناعي',
    };
  }
  return {
    toolKey: 'ai_copilot',
    toolLabelEn: 'AI Copilot',
    toolLabelAr: 'مساعد الذكاء الاصطناعي (Copilot)',
    taskLabelEn: clean || 'AI assistant operation',
    taskLabelAr: clean && /[\u0600-\u06FF]/.test(clean) ? clean : 'عملية مساعد الذكاء الاصطناعي',
  };
}

export interface UseAdminAnalyticsOptions {
  reload?: number;
  uiLang: string;
  ar: boolean;
  overviewScope: string; // 'all' | 'self' | workspaceId
  overviewPeriod: AnalyticsPeriodState;
  revenueWorkspace: string; // 'all' | 'self' | workspaceId
  revenueCurrency: string; // 'SAR' | 'USD' | 'EGP' | 'AED' | 'EUR' ...
  revenuePeriod: AnalyticsPeriodState;
  aiPeriod: AnalyticsPeriodState;
  aiClient: string; // 'all' | accountId / workspaceId
  aiTool: string; // 'all' | toolKey
  convertAmount: (amount: number, source?: string, target?: string) => number;
}

export function useAdminAnalyticsData(opts: UseAdminAnalyticsOptions) {
  const {
    reload = 0,
    uiLang,
    ar,
    overviewScope,
    overviewPeriod,
    revenueWorkspace,
    revenueCurrency,
    revenuePeriod,
    aiPeriod,
    aiClient,
    aiTool,
    convertAmount,
  } = opts;

  const { user, role, tenant } = useSelector((s: RootState) => s.auth);
  const uid = user?.id || '';
  const superAdmin = isPlatformTeamRole(role);
  const selfWorkspaceId = tenant?.id || (uid ? `workspace-${uid}` : '');

  const management = useAdminManagement(ADMIN_ANALYTICS_RESOURCES, false, false, reload, true, true);

  const [adminCreatedMs, setAdminCreatedMs] = useState<number | null>(() => {
    const authCreation = safeDate(primaryAuth.currentUser?.metadata?.creationTime)?.getTime() ?? null;
    return authCreation && authCreation <= Date.now() + 60_000 ? authCreation : null;
  });

  useEffect(() => {
    if (!uid || superAdmin) {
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
  }, [uid, superAdmin]);

  const [readyScope, setReadyScope] = useState<string>('');
  const [subscriptions, setSubscriptions] = useState<BillingSubscription[]>([]);
  const [billingInvoices, setBillingInvoices] = useState<BillingInvoice[]>([]);
  const [billingRequests, setBillingRequests] = useState<BillingRequest[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [wallets, setWallets] = useState<Record<string, BillingWallet>>({});

  const currentScope = uid ? `${uid}:${superAdmin}:${reload}` : '';

  useEffect(() => {
    if (!uid || !primaryAuth.currentUser) {
      return;
    }

    const activeScope = `${uid}:${superAdmin}:${reload}`;
    const subsMap = new Map<string, BillingSubscription>();
    const ledgerMap = new Map<string, LedgerEntry>();
    const walletMap = new Map<string, BillingWallet>();
    let subsReady = false;
    let selfSubReady = superAdmin;
    let invReady = false;
    let ledgerProviderReady = false;
    let ledgerSelfReady = superAdmin;

    const markReady = () => {
      if (subsReady && selfSubReady && invReady && ledgerProviderReady && ledgerSelfReady) {
        setReadyScope(activeScope);
      }
    };

    const stops: (() => void)[] = [];
    const settleTimer = window.setTimeout(() => {
      setReadyScope(activeScope);
    }, 4500);
    stops.push(() => window.clearTimeout(settleTimer));

    // 1. Subscriptions
    const subQuery = superAdmin
      ? collection(primaryDb, 'billingSubscriptions')
      : query(collection(primaryDb, 'billingSubscriptions'), where('providerId', '==', uid));
    stops.push(
      onSnapshot(
        subQuery,
        snap => {
          for (const k of [...subsMap.keys()]) {
            if (superAdmin || k !== uid) subsMap.delete(k);
          }
          snap.docs.forEach(d => {
            subsMap.set(d.id, { ...(d.data() as BillingSubscription), id: d.id });
          });
          setSubscriptions([...subsMap.values()]);
          subsReady = true;
          markReady();
        },
        () => {
          subsReady = true;
          markReady();
        },
      ),
    );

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
            setSubscriptions([...subsMap.values()]);
            selfSubReady = true;
            markReady();
          },
          () => {
            selfSubReady = true;
            markReady();
          },
        ),
      );
    }

    // 2. Billing Invoices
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
          invReady = true;
          markReady();
        },
        () => {
          setBillingInvoices([]);
          invReady = true;
          markReady();
        },
      ),
    );

    // 3. Billing Requests (for legacy approved requests without invoice or rejected/refund context)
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

    // 4. Billing Wallets (to enrich plan vs topup credit context)
    const walletQuery = superAdmin
      ? collection(primaryDb, 'billingWallets')
      : query(collection(primaryDb, 'billingWallets'), where('providerId', '==', uid));
    stops.push(
      onSnapshot(
        walletQuery,
        snap => {
          snap.docs.forEach(d => {
            walletMap.set(d.id, { ...(d.data() as BillingWallet), id: d.id });
          });
          setWallets(Object.fromEntries(walletMap));
        },
        () => {},
      ),
    );

    if (!superAdmin) {
      stops.push(
        onSnapshot(
          doc(primaryDb, 'billingWallets', uid),
          snap => {
            if (snap.exists()) {
              walletMap.set(snap.id, { ...(snap.data() as BillingWallet), id: snap.id });
              setWallets(Object.fromEntries(walletMap));
            }
          },
          () => {},
        ),
      );
    }

    // 5. Billing Ledger (real AI credit consumption & topups)
    const ledgerQuery = superAdmin
      ? collection(primaryDb, 'billingLedger')
      : query(collection(primaryDb, 'billingLedger'), where('providerId', '==', uid));
    stops.push(
      onSnapshot(
        ledgerQuery,
        snap => {
          for (const [k, v] of [...ledgerMap.entries()]) {
            if (superAdmin || v.walletId !== uid) ledgerMap.delete(k);
          }
          snap.docs.forEach(d => {
            ledgerMap.set(d.id, { ...(d.data() as LedgerEntry), id: d.id });
          });
          setLedgerEntries([...ledgerMap.values()]);
          ledgerProviderReady = true;
          markReady();
        },
        () => {
          ledgerProviderReady = true;
          markReady();
        },
      ),
    );

    if (!superAdmin) {
      stops.push(
        onSnapshot(
          query(collection(primaryDb, 'billingLedger'), where('walletId', '==', uid)),
          snap => {
            snap.docs.forEach(d => {
              ledgerMap.set(d.id, { ...(d.data() as LedgerEntry), id: d.id });
            });
            setLedgerEntries([...ledgerMap.values()]);
            ledgerSelfReady = true;
            markReady();
          },
          () => {
            ledgerSelfReady = true;
            markReady();
          },
        ),
      );
    }

    return () => stops.forEach(fn => fn());
  }, [uid, superAdmin, reload]);

  const billingLoading = Boolean(uid && primaryAuth.currentUser) && readyScope !== currentScope;

  // Directory helpers: map ownerUid <-> workspaceId & display names
  const directory = useMemo(() => {
    const workspaceByOwner = new Map<string, string>();
    const workspaceList: Array<{ id: string; name: string; ownerId: string; status: string; createdMs: number | null; accountType: string }> = [];

    for (const [wid, tData] of Object.entries(management.tenants)) {
      const ownerId = String(tData.ownerUid ?? tData.ownerId ?? '');
      if (ownerId) workspaceByOwner.set(ownerId, wid);
      const createdMs = safeDate(tData.createdAt ?? tData.created ?? tData.updatedAt)?.getTime() ?? null;
      workspaceList.push({
        id: wid,
        name: String(tData.name || wid),
        ownerId,
        status: String(tData.status ?? 'Active'),
        createdMs,
        accountType: String(tData.accountType ?? ''),
      });
    }

    workspaceList.sort((a, b) => a.name.localeCompare(b.name));

    const resolveAccountLabel = (accountOrWalletId: string, explicitWorkspaceId?: string | null): {
      id: string;
      name: string;
      kind: 'agency' | 'workspace';
    } => {
      if (explicitWorkspaceId && management.tenants[explicitWorkspaceId]) {
        const td = management.tenants[explicitWorkspaceId];
        return {
          id: explicitWorkspaceId,
          name: String(td.name || explicitWorkspaceId),
          kind: td.accountType === 'agency' ? 'agency' : 'workspace',
        };
      }
      if (management.tenants[accountOrWalletId]) {
        const td = management.tenants[accountOrWalletId];
        return {
          id: accountOrWalletId,
          name: String(td.name || accountOrWalletId),
          kind: td.accountType === 'agency' ? 'agency' : 'workspace',
        };
      }
      const mappedWs = workspaceByOwner.get(accountOrWalletId);
      if (mappedWs && management.tenants[mappedWs]) {
        const td = management.tenants[mappedWs];
        return {
          id: mappedWs,
          name: String(td.name || mappedWs),
          kind: td.accountType === 'agency' ? 'agency' : 'workspace',
        };
      }
      const u = management.users[accountOrWalletId];
      if (u) {
        return {
          id: accountOrWalletId,
          name: String(u.businessName || u.company || u.name || u.email || accountOrWalletId),
          kind: u.accountType === 'agency' ? 'agency' : 'workspace',
        };
      }
      const sub = subscriptions.find(s => s.subscriberId === accountOrWalletId);
      if (sub) {
        return {
          id: accountOrWalletId,
          name: String(sub.subscriberName || sub.subscriberEmail || accountOrWalletId),
          kind: sub.subscriberRole === 'ADMIN' ? 'agency' : 'workspace',
        };
      }
      if (accountOrWalletId === uid && user) {
        return {
          id: selfWorkspaceId || uid,
          name: String(tenant?.name || user.name || user.email || 'Main Workspace'),
          kind: 'agency',
        };
      }
      return {
        id: accountOrWalletId || 'platform',
        name: accountOrWalletId || (ar ? 'مساحة العمل الرئيسية' : 'Main Workspace'),
        kind: 'workspace',
      };
    };

    return {
      workspaceByOwner,
      workspaceList,
      resolveAccountLabel,
    };
  }, [management.tenants, management.users, subscriptions, uid, user, selfWorkspaceId, tenant?.name, ar]);

  // =========================================================================
  // 1. OVERVIEW TAB COMPUTATION (نظرة عامة)
  // =========================================================================
  const overviewData = useMemo(() => {
    const win = resolvePeriodWindow(overviewPeriod);
    const locale = resolveAdminDateLocale(uiLang);

    const matchesScope = (workspaceId: string, ownerOrUserId?: string): boolean => {
      if (overviewScope === 'all') return true;
      const targetWs = overviewScope === 'self' ? selfWorkspaceId : overviewScope;
      if (!targetWs) return true;
      if (workspaceId && workspaceId === targetWs) return true;
      if (overviewScope === 'self' && ownerOrUserId === uid) return true;
      if (ownerOrUserId && directory.workspaceByOwner.get(ownerOrUserId) === targetWs) return true;
      return false;
    };

    const accountCreatedMs = !superAdmin && adminCreatedMs ? adminCreatedMs : null;
    const accountCreationDayStartMs = accountCreatedMs !== null
      ? (() => {
          const dt = new Date(accountCreatedMs);
          return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 0, 0, 0, 0).getTime();
        })()
      : null;

    // Collect unified distinct accounts in scope (from users + client subscriptions + workspaces)
    const accountMap = new Map<
      string,
      {
        id: string;
        isActive: boolean;
        createdMs: number | null;
      }
    >();

    // Users (for Admin 'all' scope, exclude the Admin's own internal defaultAgencyFor workspace from inflating client accounts)
    for (const [uId, uData] of Object.entries(management.users)) {
      if (!superAdmin && overviewScope === 'all' && uData.defaultAgencyFor === uid) continue;
      const linkedWs = String(uData.tenantId ?? directory.workspaceByOwner.get(uId) ?? '');
      if (!matchesScope(linkedWs, uId)) continue;
      const rawStatus = String(uData.status ?? 'Active');
      const isActive = !/^(deactivated|inactive|suspended|deleted|expired|cancelled|blocked)$/i.test(rawStatus);
      const createdMs = safeDate(uData.createdAt ?? uData.created ?? uData.joined)?.getTime() ?? accountCreatedMs;
      accountMap.set(uId, { id: uId, isActive, createdMs });
    }

    // Subscriptions
    for (const sub of subscriptions) {
      if (!superAdmin && sub.subscriberId === uid && overviewScope !== 'self') {
        continue;
      }
      const linkedWs = directory.workspaceByOwner.get(sub.subscriberId) ?? '';
      if (!matchesScope(linkedWs, sub.subscriberId)) continue;
      const eff = effectiveStatus(sub);
      const subActive = eff === 'active' || eff === 'trialing';
      const subStartMs = safeDate(sub.startedAt ?? sub.currentPeriodStart ?? sub.updatedAt)?.getTime() ?? accountCreatedMs;
      const existing = accountMap.get(sub.subscriberId);
      if (existing) {
        existing.isActive = existing.isActive && subActive;
        if (subStartMs && (!existing.createdMs || subStartMs < existing.createdMs)) {
          existing.createdMs = subStartMs;
        }
      } else {
        accountMap.set(sub.subscriberId, {
          id: sub.subscriberId,
          isActive: subActive,
          createdMs: subStartMs,
        });
      }
    }

    // Workspaces in scope
    const scopedWorkspaces = directory.workspaceList.filter(ws => matchesScope(ws.id, ws.ownerId));

    // If no separate user/subscription docs exist for a tenant, ensure each tenant counts as an account (only for superAdmin or explicit workspace selection)
    if (superAdmin || overviewScope !== 'all') {
      for (const ws of scopedWorkspaces) {
        const key = ws.ownerId || ws.id;
        if (!accountMap.has(key)) {
          const wsActive = !/^(deactivated|inactive|suspended|deleted|expired|cancelled|archived)$/i.test(ws.status);
          accountMap.set(key, {
            id: key,
            isActive: wsActive,
            createdMs: ws.createdMs ?? accountCreatedMs,
          });
        }
      }
    }

    const allScopedAccounts = [...accountMap.values()];

    // Filter accounts & workspaces existing up to end of selected period
    const accountsInPeriod = win.isAllTime
      ? allScopedAccounts
      : allScopedAccounts.filter(a => a.createdMs === null || a.createdMs <= win.endMs);

    const workspacesInPeriod = win.isAllTime
      ? scopedWorkspaces
      : scopedWorkspaces.filter(w => w.createdMs === null || w.createdMs <= win.endMs);

    const subscribedCount = accountsInPeriod.length;
    const activeCount = accountsInPeriod.filter(a => a.isActive).length;
    const inactiveCount = Math.max(0, subscribedCount - activeCount);
    const workspacesCount = workspacesInPeriod.length;

    // Period-over-period comparisons (comparing cumulative state at end of current window vs end of previous window,
    // or new additions when timestamps exist)
    const hasAccountTimestamps = allScopedAccounts.some(a => a.createdMs !== null);
    const hasWorkspaceTimestamps = scopedWorkspaces.some(w => w.createdMs !== null);

    const subscribedPrevCount = hasAccountTimestamps
      ? allScopedAccounts.filter(a => a.createdMs === null || a.createdMs <= win.prevEndMs).length
      : subscribedCount;
    const activePrevCount = hasAccountTimestamps
      ? allScopedAccounts.filter(a => a.isActive && (a.createdMs === null || a.createdMs <= win.prevEndMs)).length
      : activeCount;
    const workspacesPrevCount = hasWorkspaceTimestamps
      ? scopedWorkspaces.filter(w => w.createdMs === null || w.createdMs <= win.prevEndMs).length
      : workspacesCount;

    const subscribedDeltaPct = computeDeltaOneDecimal(subscribedCount, subscribedPrevCount, win.isAllTime);
    const activeDeltaPct = computeDeltaOneDecimal(activeCount, activePrevCount, win.isAllTime);
    const workspacesDeltaPct = computeDeltaOneDecimal(workspacesCount, workspacesPrevCount, win.isAllTime);

    // Account Status Donut Slices (نشطة vs غير نشطة)
    const activePct = subscribedCount > 0 ? Math.round((activeCount / subscribedCount) * 1000) / 10 : 0;
    const inactivePct = subscribedCount > 0 ? Math.max(0, Math.round((100 - activePct) * 10) / 10) : 0;

    const statusSlices: AccountStatusSlice[] = [
      {
        key: 'active',
        count: activeCount,
        percent: activePct,
        color: 'var(--ws-accent, #7C3AED)',
      },
      {
        key: 'inactive',
        count: inactiveCount,
        percent: inactivePct,
        color: 'rgba(124, 58, 237, 0.22)',
      },
    ];

    // Time-series: Active Accounts Over Period (الحسابات النشطة عبر الفترة)
    const activeAccountList = allScopedAccounts.filter(a => a.isActive);
    let activeAccountsSeries: ChartPoint[] = [];

    const rawEffectiveStart = (() => {
      const earliestCreated = activeAccountList.reduce<number>((min, item) => {
        if (item.createdMs !== null && item.createdMs < min) return item.createdMs;
        return min;
      }, win.endMs - 30 * DAY_MS);
      const base = win.isAllTime ? Math.min(earliestCreated, win.endMs - 30 * DAY_MS) : win.startMs;
      if (overviewPeriod.preset !== 'custom' && accountCreationDayStartMs !== null) {
        return Math.max(base, accountCreationDayStartMs);
      }
      return base;
    })();

    const isSameCalendarDay = toLocalDateKey(new Date(rawEffectiveStart)) === toLocalDateKey(new Date(win.endMs));

    if (win.isSingleDay || (overviewPeriod.preset !== 'custom' && isSameCalendarDay)) {
      const hours = [0, 4, 8, 12, 16, 20, 24];
      const hourMs = 3600000;
      const dayBase = new Date(win.endMs);
      const dayStartMs = win.isSingleDay
        ? win.startMs
        : new Date(dayBase.getFullYear(), dayBase.getMonth(), dayBase.getDate(), 0, 0, 0, 0).getTime();
      const dayKey = toLocalDateKey(new Date(dayStartMs));
      const dayFormatted = new Date(dayStartMs).toLocaleDateString(locale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      activeAccountsSeries = Array.from({ length: hours.length - 1 }, (_, idx) => {
        const sliceEnd = idx === hours.length - 2 ? win.endMs : dayStartMs + hours[idx + 1] * hourMs - 1;
        const endLabel = hours[idx + 1] === 24 ? '23:59' : `${String(hours[idx + 1]).padStart(2, '0')}:00`;
        const startLabel = `${String(hours[idx]).padStart(2, '0')}:00`;
        const countAtSlice = activeAccountList.filter(a => (a.createdMs ?? accountCreatedMs ?? 0) <= sliceEnd).length;
        return {
          dateKey: `${dayKey}-h${idx}`,
          label: endLabel,
          fullLabel: `${dayFormatted} · ${startLabel}–${endLabel}`,
          value: countAtSlice,
        };
      });
    } else {
      const effectiveStart = rawEffectiveStart;
      const startMid = (() => {
        const d = new Date(effectiveStart);
        return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
      })();
      const endMid = (() => {
        const d = new Date(win.endMs);
        return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
      })();
      const distinctDays = Math.round((endMid - startMid) / DAY_MS) + 1;
      if (distinctDays >= 2 && distinctDays <= 9) {
        activeAccountsSeries = Array.from({ length: distinctDays }, (_, i) => {
          const dayDt = new Date(startMid + i * DAY_MS);
          const dayEnd = new Date(dayDt.getFullYear(), dayDt.getMonth(), dayDt.getDate(), 23, 59, 59, 999).getTime();
          const countAtPoint = activeAccountList.filter(a => (a.createdMs ?? accountCreatedMs ?? 0) <= dayEnd).length;
          return {
            dateKey: `${toLocalDateKey(dayDt)}-${i}`,
            label: dayDt.toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
            fullLabel: dayDt.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }),
            value: countAtPoint,
          };
        });
      } else {
        const bucketCount = 9;
        const span = Math.max(1, (win.endMs - effectiveStart) / (bucketCount - 1));
        activeAccountsSeries = Array.from({ length: bucketCount }, (_, i) => {
          const pointMs = i === bucketCount - 1 ? win.endMs : Math.round(effectiveStart + i * span);
          const d = new Date(pointMs);
          const countAtPoint = activeAccountList.filter(a => (a.createdMs ?? accountCreatedMs ?? 0) <= pointMs).length;
          return {
            dateKey: `${toLocalDateKey(d)}-${i}`,
            label: d.toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
            fullLabel: d.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }),
            value: countAtPoint,
          };
        });
      }
    }

    return {
      subscribedCount,
      activeCount,
      inactiveCount,
      workspacesCount,
      subscribedDeltaPct,
      activeDeltaPct,
      workspacesDeltaPct,
      statusSlices,
      activeAccountsSeries,
      accounts: accountsInPeriod.map(account => ({ ...account, name: directory.resolveAccountLabel(account.id).name })),
      workspaces: workspacesInPeriod,
    };
  }, [
    overviewPeriod,
    overviewScope,
    uiLang,
    selfWorkspaceId,
    uid,
    superAdmin,
    adminCreatedMs,
    management.users,
    subscriptions,
    directory,
  ]);

  // =========================================================================
  // 2. REVENUE TAB COMPUTATION (الإيرادات)
  // =========================================================================
  const revenueData = useMemo(() => {
    const win = resolvePeriodWindow(revenuePeriod);
    const locale = resolveAdminDateLocale(uiLang);

    const matchesWorkspace = (wsId: string, subscriberOrOwnerId?: string): boolean => {
      if (revenueWorkspace === 'all') return true;
      const targetWs = revenueWorkspace === 'self' ? selfWorkspaceId : revenueWorkspace;
      if (!targetWs) return true;
      if (wsId && wsId === targetWs) return true;
      if (revenueWorkspace === 'self' && subscriberOrOwnerId === uid) return true;
      if (subscriberOrOwnerId && directory.workspaceByOwner.get(subscriberOrOwnerId) === targetWs) return true;
      return false;
    };

    const items: RevenueTransactionItem[] = [];
    const seenRequestIds = new Set<string>();
    const seenTxnRefs = new Set<string>();

    const toTargetCurrency = (amount: number, sourceCurrency: string): number => {
      if (!Number.isFinite(amount) || amount <= 0) return 0;
      const src = (sourceCurrency || 'USD').trim().toUpperCase();
      const dst = (revenueCurrency || 'USD').trim().toUpperCase();
      if (src === dst) return amount;
      const converted = convertAmount(amount, src, dst);
      return Number.isFinite(converted) ? converted : amount;
    };

    // 1. Paid Billing Invoices
    for (const inv of billingInvoices) {
      if (inv.requestId) seenRequestIds.add(inv.requestId);
      if (inv.status !== 'paid') continue;
      const amt = numberValue(inv.total);
      if (amt <= 0) continue;
      const tsDate = safeDate(inv.paidAt ?? inv.issuedAt ?? inv.updatedAt);
      const tsMs = tsDate?.getTime() ?? 0;
      if (!win.isAllTime && (tsMs < win.startMs || tsMs > win.endMs)) continue;

      const linkedWs = directory.workspaceByOwner.get(inv.subscriberId) ?? '';
      if (!matchesWorkspace(linkedWs, inv.subscriberId)) continue;

      const acct = directory.resolveAccountLabel(inv.subscriberId, linkedWs || null);
      const nativeCurr = String(inv.currency || 'USD').toUpperCase();
      if (inv.transactionId) seenTxnRefs.add(inv.transactionId);

      items.push({
        id: `inv-${inv.id}`,
        reference: inv.invoiceNumber || inv.id,
        invoiceNumber: inv.invoiceNumber,
        workspaceId: acct.id,
        workspaceName: acct.name,
        customerName: inv.customer?.name || acct.name,
        amountNative: amt,
        currencyNative: nativeCurr,
        amountSelected: toTargetCurrency(amt, nativeCurr),
        paymentMethod: String(inv.paymentMethod || inv.paymentType || 'Card'),
        kind: 'completed',
        statusLabelEn: 'Completed',
        timestampIso: dateValue(inv.paidAt ?? inv.issuedAt ?? inv.updatedAt),
        timestampMs: tsMs,
      });
    }

    // 2. Approved Billing Requests without a duplicate invoice
    for (const req of billingRequests) {
      if (seenRequestIds.has(req.id)) continue;
      if (req.status !== 'approved') continue;
      const amt = numberValue(req.totalAmount ?? req.total ?? req.plan?.price);
      if (amt <= 0) continue;
      const tsDate = safeDate(req.decidedAt ?? req.createdAt);
      const tsMs = tsDate?.getTime() ?? 0;
      if (!win.isAllTime && (tsMs < win.startMs || tsMs > win.endMs)) continue;

      const linkedWs = directory.workspaceByOwner.get(req.requesterId) ?? '';
      if (!matchesWorkspace(linkedWs, req.requesterId)) continue;

      const acct = directory.resolveAccountLabel(req.requesterId, linkedWs || null);
      const nativeCurr = String(req.currency || req.plan?.currency || 'USD').toUpperCase();
      const planTitle =
        typeof req.plan?.name === 'object'
          ? (ar ? req.plan.name.ar || req.plan.name.en : req.plan.name.en)
          : String(req.plan?.name || req.id);

      items.push({
        id: `req-${req.id}`,
        reference: req.invoiceNumber || planTitle,
        invoiceNumber: req.invoiceNumber,
        workspaceId: acct.id,
        workspaceName: acct.name,
        customerName: req.requesterName || req.requesterEmail || acct.name,
        amountNative: amt,
        currencyNative: nativeCurr,
        amountSelected: toTargetCurrency(amt, nativeCurr),
        paymentMethod: String(req.paymentMethod || req.paymentType || 'Manual'),
        kind: 'completed',
        statusLabelEn: 'Completed',
        timestampIso: dateValue(req.decidedAt ?? req.createdAt),
        timestampMs: tsMs,
      });
    }

    // 3. Workspace Transactions & Orders (both Completed and Refunded)
    const txnRecords: LiveRecord[] = [];
    const orderRecords: LiveRecord[] = [];
    for (const rec of management.records) {
      const res = resourceOf(rec);
      if (res === 'transactions') txnRecords.push(rec);
      else if (res === 'orders') orderRecords.push(rec);
    }

    const processWorkspaceRecord = (rec: LiveRecord, isOrder: boolean) => {
      if (!matchesWorkspace(rec.workspaceId)) return;
      const d = rec.data;
      const rawStatus = String(d.status ?? '').trim();
      const isCompleted = /^(completed|paid|succeeded|confirmed|approved)$/i.test(rawStatus);
      const isRefunded = /^(refunded|reversed|chargeback|returned)$/i.test(rawStatus);
      if (!isCompleted && !isRefunded) return;

      const externalTxnId = String(d.transactionId ?? d.paymentIntentId ?? '').trim();
      if (isOrder && externalTxnId && seenTxnRefs.has(externalTxnId)) return;
      if (!isOrder) {
        seenTxnRefs.add(rec.id);
        if (externalTxnId) seenTxnRefs.add(externalTxnId);
      }

      const amt = numberValue(
        d.refundedAmount && isRefunded
          ? d.refundedAmount
          : d.amount ?? d.total ?? d.price ?? (d.config as Record<string, unknown> | undefined)?.amount,
      );
      if (amt <= 0) return;

      const tsDate = safeDate(d.createdAt ?? d.paidAt ?? d.date ?? d.at ?? d.updatedAt);
      const tsMs = tsDate?.getTime() ?? 0;
      if (!win.isAllTime && (tsMs < win.startMs || tsMs > win.endMs)) return;

      const nativeCurr = String(
        d.currency ?? (d.config as Record<string, unknown> | undefined)?.currency ?? 'USD',
      ).toUpperCase();
      const wsName = String(management.tenants[rec.workspaceId]?.name ?? rec.workspaceId);
      const refLabel = String(
        d.reference ?? d.invoiceNumber ?? d.orderNumber ?? d.productName ?? d.name ?? rec.id,
      );

      items.push({
        id: rec.path,
        reference: refLabel,
        workspaceId: rec.workspaceId,
        workspaceName: wsName,
        customerName: String(d.customerName ?? d.buyerName ?? d.customerEmail ?? wsName),
        amountNative: amt,
        currencyNative: nativeCurr,
        amountSelected: toTargetCurrency(amt, nativeCurr),
        paymentMethod: String(d.paymentMethod ?? d.method ?? d.gateway ?? (isOrder ? 'Checkout' : 'Payment')),
        kind: isRefunded ? 'refunded' : 'completed',
        statusLabelEn: isRefunded ? 'Refunded' : 'Completed',
        timestampIso: dateValue(d.createdAt ?? d.paidAt ?? d.date ?? d.at ?? d.updatedAt),
        timestampMs: tsMs,
      });
    };

    txnRecords.forEach(r => processWorkspaceRecord(r, false));
    orderRecords.forEach(r => processWorkspaceRecord(r, true));

    items.sort((a, b) => b.timestampMs - a.timestampMs);

    let totalRevenue = 0;
    let completedPaymentsCount = 0;
    let refundedAmount = 0;
    let refundedCount = 0;

    for (const item of items) {
      if (item.kind === 'completed') {
        totalRevenue += item.amountSelected;
        completedPaymentsCount += 1;
      } else {
        refundedAmount += item.amountSelected;
        refundedCount += 1;
      }
    }

    // Build revenue curve across selected period when transactions exist
    const completedItems = items.filter(i => i.kind === 'completed');
    const accountCreationDayStartMs = !superAdmin && adminCreatedMs
      ? (() => {
          const dt = new Date(adminCreatedMs);
          return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 0, 0, 0, 0).getTime();
        })()
      : null;
    const rawEffectiveStart = win.isAllTime
      ? Math.min(
          completedItems[completedItems.length - 1]?.timestampMs ?? win.endMs - 30 * DAY_MS,
          win.endMs - 30 * DAY_MS,
        )
      : win.startMs;
    const effectiveStart =
      revenuePeriod.preset !== 'custom' && accountCreationDayStartMs !== null
        ? Math.max(rawEffectiveStart, accountCreationDayStartMs)
        : rawEffectiveStart;

    let revenueSeries: ChartPoint[] = [];
    if (toLocalDateKey(new Date(effectiveStart)) === toLocalDateKey(new Date(win.endMs))) {
      const hours = [0, 4, 8, 12, 16, 20, 24];
      const hourMs = 3600000;
      const dayBase = new Date(win.endMs);
      const dayStartMs = new Date(dayBase.getFullYear(), dayBase.getMonth(), dayBase.getDate(), 0, 0, 0, 0).getTime();
      const dayKey = toLocalDateKey(dayBase);
      const dayFormatted = dayBase.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
      revenueSeries = Array.from({ length: hours.length - 1 }, (_, idx) => {
        const bStart = dayStartMs + hours[idx] * hourMs;
        const bEnd = idx === hours.length - 2 ? win.endMs + 1000 : dayStartMs + hours[idx + 1] * hourMs;
        const sum = completedItems
          .filter(it => it.timestampMs >= bStart && it.timestampMs < bEnd)
          .reduce((acc, it) => acc + it.amountSelected, 0);
        const endLabel = hours[idx + 1] === 24 ? '23:59' : `${String(hours[idx + 1]).padStart(2, '0')}:00`;
        const startLabel = `${String(hours[idx]).padStart(2, '0')}:00`;
        return {
          dateKey: `rev-${dayKey}-h${idx}`,
          label: endLabel,
          fullLabel: `${dayFormatted} · ${startLabel}–${endLabel}`,
          value: Math.round(sum * 100) / 100,
        };
      });
    } else {
      const bucketCount = 8;
      const bucketSpan = Math.max(1, (win.endMs - effectiveStart) / bucketCount);
      revenueSeries = Array.from({ length: bucketCount }, (_, idx) => {
        const bStart = effectiveStart + idx * bucketSpan;
        const bEnd = idx === bucketCount - 1 ? win.endMs + 1000 : effectiveStart + (idx + 1) * bucketSpan;
        const sum = completedItems
          .filter(it => it.timestampMs >= bStart && it.timestampMs < bEnd)
          .reduce((acc, it) => acc + it.amountSelected, 0);
        const dt = new Date(Math.min(win.endMs, bEnd));
        return {
          dateKey: `rev-${toLocalDateKey(dt)}-${idx}`,
          label: dt.toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
          fullLabel: dt.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }),
          value: Math.round(sum * 100) / 100,
        };
      });
    }

    return {
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      completedPaymentsCount,
      refundedAmount: Math.round(refundedAmount * 100) / 100,
      refundedCount,
      transactions: items,
      revenueSeries,
    };
  }, [
    revenuePeriod,
    revenueWorkspace,
    revenueCurrency,
    uiLang,
    ar,
    selfWorkspaceId,
    uid,
    superAdmin,
    adminCreatedMs,
    billingInvoices,
    billingRequests,
    management.records,
    management.tenants,
    directory,
    convertAmount,
  ]);

  // =========================================================================
  // 3. AI CONSUMPTION TAB COMPUTATION (استهلاك الذكاء الاصطناعي)
  // =========================================================================
  const aiData = useMemo(() => {
    const win = resolvePeriodWindow(aiPeriod);

    // Determine which wallets have top-up / extra-balance credits vs plan credits
    const topupMsByWallet = new Map<string, number[]>();
    const grantMsByWallet = new Map<string, number[]>();
    for (const entry of ledgerEntries) {
      const ts = safeDate(entry.createdAt)?.getTime();
      if (!ts) continue;
      if (entry.type === 'topup') {
        const list = topupMsByWallet.get(entry.walletId) ?? [];
        list.push(ts);
        topupMsByWallet.set(entry.walletId, list);
      } else if (entry.type === 'grant') {
        const list = grantMsByWallet.get(entry.walletId) ?? [];
        list.push(ts);
        grantMsByWallet.set(entry.walletId, list);
      }
    }

    const subBySubscriber = new Map<string, BillingSubscription>();
    for (const sub of subscriptions) {
      subBySubscriber.set(sub.subscriberId, sub);
    }

    const inferCreditSource = (entry: LedgerEntry, tsMs: number): 'plan' | 'extra' => {
      const walletTopups = topupMsByWallet.get(entry.walletId);
      const sub = subBySubscriber.get(entry.walletId);
      const hasAddons = Boolean(sub?.addons && sub.addons.some(a => (a.credits ?? 0) > 0));
      if (walletTopups && walletTopups.some(t => t <= tsMs + 1000)) {
        const grants = grantMsByWallet.get(entry.walletId);
        const latestTopup = Math.max(...walletTopups.filter(t => t <= tsMs + 1000));
        const latestGrant = grants?.length ? Math.max(...grants.filter(t => t <= tsMs + 1000), 0) : 0;
        if (latestTopup >= latestGrant) return 'extra';
      }
      if (hasAddons && (!sub?.plan?.credits || (entry.balanceAfter ?? 0) > (sub.plan.credits ?? 0))) {
        return 'extra';
      }
      return 'plan';
    };

    const allRows: AIConsumptionRow[] = [];
    const seenRefIds = new Set<string>();

    // Source A: Authoritative billingLedger usage entries (bucket === 'ai' or unspecified non-email)
    for (const entry of ledgerEntries) {
      if (entry.type !== 'usage') continue;
      if (entry.bucket === 'email' || (entry.action && String(entry.action).startsWith('email_send_'))) {
        continue;
      }
      const credits = Math.abs(numberValue(entry.amount));
      if (credits <= 0) continue;

      const tsDate = safeDate(entry.createdAt);
      const tsMs = tsDate?.getTime() ?? 0;
      if (!win.isAllTime && (tsMs < win.startMs || tsMs > win.endMs)) continue;

      const rawExtra = entry as LedgerEntry & { workspaceId?: string | null; subscriberId?: string };
      const acct = directory.resolveAccountLabel(
        rawExtra.subscriberId || entry.walletId,
        rawExtra.workspaceId ?? null,
      );
      const classified = classifyFeatureToTool(entry.description, entry.action);

      // Prefer custom description if non-generic, otherwise localized action task
      const hasSpecificDesc =
        entry.description &&
        entry.action &&
        Object.hasOwn(CREDIT_ACTIONS, entry.action) &&
        entry.description !==
          (CREDIT_ACTIONS as Record<string, readonly [string, string, string, string, number]>)[entry.action][2];

      if (entry.refId) seenRefIds.add(entry.refId);

      allRows.push({
        id: `ledger-${entry.id}`,
        accountId: acct.id,
        accountName: acct.name,
        accountKind: acct.kind,
        toolKey: classified.toolKey,
        toolLabelEn: classified.toolLabelEn,
        toolLabelAr: classified.toolLabelAr,
        taskLabelEn: hasSpecificDesc ? entry.description : classified.taskLabelEn,
        taskLabelAr: hasSpecificDesc && /[\u0600-\u06FF]/.test(entry.description) ? entry.description : classified.taskLabelAr,
        sourceKind: inferCreditSource(entry, tsMs),
        credits,
        tokens: 0,
        model: 'AI Engine',
        balanceAfter: typeof entry.balanceAfter === 'number' ? entry.balanceAfter : null,
        referenceId: entry.refId || entry.id,
        timestampIso: dateValue(entry.createdAt),
        timestampMs: tsMs,
      });
    }

    // Source B: Per-workspace tenants/{tid}/aiUsage records not already represented by a ledger refId
    for (const rec of management.records) {
      if (resourceOf(rec) !== 'aiUsage') continue;
      if (seenRefIds.has(rec.id)) continue;

      const d = rec.data;
      const tsDate = safeDate(d.createdAt ?? d.at ?? d.updatedAt);
      const tsMs = tsDate?.getTime() ?? 0;
      if (!win.isAllTime && (tsMs < win.startMs || tsMs > win.endMs)) continue;

      const tokens = tokenCount(d);
      const explicitCredits = numberValue(d.credits ?? d.creditCost ?? d.creditsUsed);
      const featureStr = String(d.feature ?? d.task ?? d.action ?? 'AI Copilot');
      const classified = classifyFeatureToTool(featureStr, typeof d.action === 'string' ? d.action : undefined);
      const acct = directory.resolveAccountLabel(rec.workspaceId, rec.workspaceId);
      const ownerUid = String(management.tenants[rec.workspaceId]?.ownerUid ?? management.tenants[rec.workspaceId]?.ownerId ?? '');
      const ownerWallet = ownerUid ? wallets[ownerUid] : undefined;

      allRows.push({
        id: `aiu-${rec.path}`,
        accountId: acct.id,
        accountName: acct.name,
        accountKind: acct.kind,
        toolKey: classified.toolKey,
        toolLabelEn: classified.toolLabelEn,
        toolLabelAr: classified.toolLabelAr,
        taskLabelEn: classified.taskLabelEn,
        taskLabelAr: classified.taskLabelAr,
        sourceKind: 'plan',
        credits: explicitCredits,
        tokens,
        model: String(d.model ?? 'gpt-4o'),
        balanceAfter: ownerWallet ? numberValue(ownerWallet.balance) : null,
        referenceId: rec.id,
        timestampIso: dateValue(d.createdAt ?? d.at ?? d.updatedAt),
        timestampMs: tsMs,
      });
    }

    allRows.sort((a, b) => b.timestampMs - a.timestampMs);

    // Build distinct Client & Tool filter lists from real directory + recorded operations
    const clientOptionsMap = new Map<string, string>();
    for (const ws of directory.workspaceList) {
      clientOptionsMap.set(ws.id, ws.name);
    }
    for (const row of allRows) {
      if (!clientOptionsMap.has(row.accountId)) {
        clientOptionsMap.set(row.accountId, row.accountName);
      }
    }

    const baseTools: AIToolOption[] = [
      { key: 'ai_copilot', labelEn: 'AI Copilot', labelAr: 'مساعد الذكاء الاصطناعي (Copilot)' },
      { key: 'copilot_voice', labelEn: 'Copilot Voice', labelAr: 'المساعد الصوتي' },
      { key: 'knowledge_base_playground', labelEn: 'Knowledge Base & Playground', labelAr: 'قاعدة المعرفة والاختبار' },
      { key: 'follow_up_inbox', labelEn: 'Follow-Up & Inbox', labelAr: 'المتابعة وصندوق الوارد' },
    ];
    const toolMap = new Map<string, AIToolOption>(baseTools.map(t => [t.key, t]));
    for (const row of allRows) {
      if (!toolMap.has(row.toolKey)) {
        toolMap.set(row.toolKey, {
          key: row.toolKey,
          labelEn: row.toolLabelEn,
          labelAr: row.toolLabelAr,
        });
      }
    }

    const filteredRows = allRows.filter(row => {
      if (aiClient !== 'all' && row.accountId !== aiClient) return false;
      if (aiTool !== 'all' && row.toolKey !== aiTool) return false;
      return true;
    });

    const totalCreditsConsumed = filteredRows.reduce((sum, r) => sum + r.credits, 0);
    const aiOperationsCount = filteredRows.length;
    const aiActiveAccountsCount = new Set(filteredRows.map(r => r.accountId)).size;

    return {
      rows: filteredRows,
      totalCreditsConsumed,
      aiOperationsCount,
      aiActiveAccountsCount,
      clientOptions: [...clientOptionsMap.entries()]
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      toolOptions: [...toolMap.values()],
    };
  }, [
    aiPeriod,
    aiClient,
    aiTool,
    ledgerEntries,
    subscriptions,
    management.records,
    management.tenants,
    wallets,
    directory,
  ]);

  return {
    loading: !management.error && (management.loading || billingLoading),
    syncing: management.loading || billingLoading,
    error: management.error,
    superAdmin,
    selfWorkspaceId,
    workspaces: directory.workspaceList,
    overview: overviewData,
    revenue: revenueData,
    ai: aiData,
  };
}
