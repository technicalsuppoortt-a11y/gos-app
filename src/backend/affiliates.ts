import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import { callBackend, primaryAuth, primaryDb } from './firebase';
import { browserStorage, sessionStorageFallback } from '../utils/browserStorage';

export type AffiliateStatus = 'pending' | 'active' | 'rejected' | 'suspended';
export type AffiliateCommissionType = 'recurring' | 'first_payment';
export type AffiliateCommissionOverrideType = 'inherit' | AffiliateCommissionType;
export type AffiliateCommissionStatus = 'maturing' | 'pending' | 'approved' | 'paid' | 'reversed';
export type AffiliateReferralStatus = 'trial' | 'active_paid' | 'churned' | 'pending';

export type AffiliateManualPayoutMethod =
  | 'vodafone_cash'
  | 'instapay'
  | 'etisalat_cash'
  | 'orange_cash'
  | 'bank_transfer'
  | 'stc_pay';

export type LegacyAffiliatePayoutMethod = 'paymob' | 'paypal' | 'wise' | 'stripe';

export type AffiliatePayoutMethod =
  | AffiliateManualPayoutMethod
  | LegacyAffiliatePayoutMethod;

export interface AffiliatePayoutMethodConfig {
  enabled: boolean;
  details: string;
  instructions?: string;
  bankName?: string;
  accountHolder?: string;
  iban?: string;
  updatedAt?: string;
}

export type AffiliatePayoutMethodsConfigMap = Partial<Record<AffiliatePayoutMethod, AffiliatePayoutMethodConfig>>;

export type AffiliateNiche =
  | 'marketing_agency'
  | 'saas_creator'
  | 'media_buyer'
  | 'consultant'
  | 'educator'
  | 'other';

export interface AffiliateProgramSettings {
  defaultCommissionRate: number;
  commissionType: AffiliateCommissionType;
  attributionWindowDays: number;
  qualificationDays: number;
  minPayoutThreshold: number;
  autoApproveCommissions: boolean;
  maturityNotificationsEnabled: boolean;
  payoutMethods: AffiliatePayoutMethod[];
  payoutRailsCatalogVersion?: number;
  programActive: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export const ALL_PAYOUT_METHODS: readonly {
  id: AffiliateManualPayoutMethod;
  label: string;
  providerKey: 'vodafone' | 'instapay' | 'etisalat' | 'orange' | 'bank' | 'stc';
}[] = [
  { id: 'vodafone_cash', label: 'Vodafone Cash', providerKey: 'vodafone' },
  { id: 'instapay', label: 'InstaPay', providerKey: 'instapay' },
  { id: 'etisalat_cash', label: 'Etisalat Cash', providerKey: 'etisalat' },
  { id: 'orange_cash', label: 'Orange Cash', providerKey: 'orange' },
  { id: 'bank_transfer', label: 'Bank Transfer', providerKey: 'bank' },
  { id: 'stc_pay', label: 'STC Pay', providerKey: 'stc' },
] as const;

export const LEGACY_PAYOUT_METHODS: readonly {
  id: LegacyAffiliatePayoutMethod;
  label: string;
}[] = [
  { id: 'paymob', label: 'Paymob' },
  { id: 'paypal', label: 'PayPal' },
  { id: 'wise', label: 'Wise' },
  { id: 'stripe', label: 'Stripe' },
] as const;

const PAYOUT_METHOD_ALIASES: Record<string, AffiliatePayoutMethod> = {
  vodafone: 'vodafone_cash',
  vodafone_cash: 'vodafone_cash',
  instapay: 'instapay',
  etisalat: 'etisalat_cash',
  etisalat_cash: 'etisalat_cash',
  orange: 'orange_cash',
  orange_cash: 'orange_cash',
  bank: 'bank_transfer',
  bank_transfer: 'bank_transfer',
  stc: 'stc_pay',
  stc_pay: 'stc_pay',
  paymob: 'paymob',
  paypal: 'paypal',
  wise: 'wise',
  stripe: 'stripe',
};

export function normalizeAffiliatePayoutMethodId(raw: unknown): AffiliatePayoutMethod | null {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase();
  return PAYOUT_METHOD_ALIASES[key] ?? null;
}

export function getAffiliatePayoutMethodLabel(id: string): string {
  const normalized = normalizeAffiliatePayoutMethodId(id);
  if (normalized) {
    const manual = ALL_PAYOUT_METHODS.find(m => m.id === normalized);
    if (manual) return manual.label;
    const legacy = LEGACY_PAYOUT_METHODS.find(m => m.id === normalized);
    if (legacy) return legacy.label;
  }
  return id;
}

export const AFFILIATE_NICHES: readonly {
  id: AffiliateNiche;
  label: string;
}[] = [
  { id: 'marketing_agency', label: 'Marketing Agency' },
  { id: 'saas_creator', label: 'SaaS & Content Creator' },
  { id: 'media_buyer', label: 'Media Buyer & Performance Marketer' },
  { id: 'consultant', label: 'Business Consultant & Coach' },
  { id: 'educator', label: 'Educator & Academy Owner' },
  { id: 'other', label: 'Other Digital Business' },
] as const;

export const DEFAULT_AFFILIATE_SETTINGS: AffiliateProgramSettings = {
  defaultCommissionRate: 10,
  commissionType: 'recurring',
  attributionWindowDays: 30,
  qualificationDays: 30,
  minPayoutThreshold: 50,
  autoApproveCommissions: false,
  maturityNotificationsEnabled: true,
  payoutMethods: [
    'vodafone_cash',
    'instapay',
    'etisalat_cash',
    'orange_cash',
    'bank_transfer',
    'stc_pay',
  ],
  payoutRailsCatalogVersion: 2,
  programActive: true,
};

export interface AffiliateRecord {
  id: string;
  uid: string;
  name: string;
  email: string;
  phone: string;
  niche: string;
  experience: string;
  socialUrl: string;
  heardFrom: string;
  promotionPlan: string;
  bio?: string;
  payoutMethod: AffiliatePayoutMethod;
  payoutDetails: string;
  payoutMethodsConfig?: AffiliatePayoutMethodsConfigMap;
  agreedToTerms: boolean;
  agreedAt: string;
  status: AffiliateStatus;
  rejectionReason?: string;
  suspensionReason?: string;
  refCode: string;
  commissionRate: number | null;
  commissionType: AffiliateCommissionOverrideType;
  qualificationDays: number | null;
  notificationsEnabled: boolean;
  totalClicks: number;
  totalSignups: number;
  activePaidAdmins: number;
  paidConversionsCount: number;
  grossRevenueUsd: number;
  totalCommissionUsd: number;
  pendingCommissionUsd: number;
  paidCommissionUsd: number;
  netPlatformRevenueUsd: number;
  language: string;
  createdAt: string;
  approvedAt?: string;
  approvedBy?: string;
  updatedAt: string;
}

export interface AffiliateCodeRecord {
  code: string;
  affiliateId: string;
  affiliateName: string;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AffiliateReferralRecord {
  id: string;
  adminId: string;
  affiliateId: string;
  refCode: string;
  maskedName: string;
  maskedEmail: string;
  workspaceName?: string;
  status: AffiliateReferralStatus;
  currentPlanId?: string;
  currentPlanName: string;
  totalGrossUsd: number;
  totalCommissionUsd: number;
  paymentsCount: number;
  qualificationDays?: number;
  activatedAt?: string;
  maturesAt?: string;
  signupDate: string;
  lastPaymentAt?: string;
  updatedAt: string;
}

export interface AffiliateCommissionRecord {
  id: string;
  paymentId: string;
  invoiceId: string;
  affiliateId: string;
  affiliateName: string;
  affiliateEmail: string;
  refCode: string;
  adminId: string;
  adminMaskedName: string;
  adminMaskedEmail: string;
  planId: string;
  planName: string;
  paymentType: string;
  currency: string;
  originalGrossAmount: number;
  grossAmount: number;
  commissionRate: number;
  commissionType: AffiliateCommissionType;
  pendingTransferId?: string;
  commissionAmount: number;
  platformNetAmount: number;
  qualificationDays?: number;
  activatedAt?: string;
  maturesAt?: string;
  maturedAt?: string;
  status: AffiliateCommissionStatus;
  payoutId?: string;
  payoutReference?: string;
  payoutMethod?: string;
  payoutReceiptUrl?: string;
  payoutNote?: string;
  reversalReason?: string;
  approvedAt?: string;
  approvedBy?: string;
  paidAt?: string;
  paidBy?: string;
  reversedAt?: string;
  reversedBy?: string;
  day: string;
  createdAt: string;
  updatedAt: string;
}

export interface AffiliatePayoutRecord {
  id: string;
  affiliateId: string;
  affiliateName: string;
  affiliateEmail: string;
  refCode: string;
  commissionIds: string[];
  amountUsd: number;
  currency: string;
  payoutMethod: AffiliatePayoutMethod;
  payoutDestination: string;
  referenceNumber: string;
  note?: string;
  receiptUrl?: string;
  receiptName?: string;
  status: 'completed';
  paidBy: string;
  paidAt: string;
  createdAt: string;
}

export interface AffiliateClickRecord {
  id: string;
  affiliateId: string;
  refCode: string;
  landingPath: string;
  referrer?: string;
  day: string;
  createdAt: string;
}

const REF_STORAGE_KEY = 'upklick.affiliate.attribution.v1';
const VISITOR_TOKEN_KEY = 'upklick.affiliate.visitor.v1';
const CLICK_DEDUPE_PREFIX = 'upklick.affiliate.clicked.v1:';

export const OFFICIAL_AFFILIATE_ADMIN_EMAIL = 'upklickofficial@gmail.com';

export function isOfficialAffiliateAdminEmail(email?: string | null): boolean {
  return typeof email === 'string' && email.trim().toLowerCase() === OFFICIAL_AFFILIATE_ADMIN_EMAIL;
}

export function isOfficialAffiliateAdminUser(
  role?: string | null,
  email?: string | null,
  impersonation?: unknown,
): boolean {
  if (impersonation) return false;
  return String(role || '').toUpperCase() === 'ADMIN' && isOfficialAffiliateAdminEmail(email);
}

export interface AffiliatePublicPlan {
  id: string;
  kind: 'plan' | 'trial';
  name: { en: string; ar: string; [key: string]: string };
  description: { en: string; ar: string; [key: string]: string };
  badge: { en: string; ar: string; [key: string]: string };
  price: number;
  currency: string;
  billingType: string;
  durationDays: number;
  credits: number;
  aiCredits: number;
  emailCredits: number;
  features: { en?: string[]; ar?: string[]; [key: string]: string[] | undefined };
  toolsCount: number;
}

export interface AffiliateProgramPlansResponse {
  plans: AffiliatePublicPlan[];
  trial: AffiliatePublicPlan | null;
  programActive: boolean;
  partner: { code: string; affiliateName: string; active: boolean } | null;
}

export function normalizeReferralCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

export function effectiveAffiliateRate(
  affiliate: Pick<AffiliateRecord, 'commissionRate'> | null | undefined,
  settings: Pick<AffiliateProgramSettings, 'defaultCommissionRate'> = DEFAULT_AFFILIATE_SETTINGS,
): number {
  const custom = affiliate?.commissionRate;
  if (typeof custom === 'number' && Number.isFinite(custom) && custom >= 0 && custom <= 100) {
    return Math.round(custom * 100) / 100;
  }
  return settings.defaultCommissionRate;
}

export function effectiveAffiliateCommissionType(
  affiliate: Pick<AffiliateRecord, 'commissionType'> | null | undefined,
  settings: Pick<AffiliateProgramSettings, 'commissionType'> = DEFAULT_AFFILIATE_SETTINGS,
): AffiliateCommissionType {
  if (affiliate?.commissionType === 'recurring' || affiliate?.commissionType === 'first_payment') {
    return affiliate.commissionType;
  }
  return settings.commissionType;
}

export function buildReferralLink(
  refCode: string,
  variant: 'short' | 'signup' = 'short',
  planId?: string,
): string {
  const clean = normalizeReferralCode(refCode);
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://app.upklick.net';
  if (!clean) return origin;
  const cleanPlan = typeof planId === 'string' ? planId.trim() : '';
  if (variant === 'signup') {
    const planSuffix = cleanPlan ? `&plan=${encodeURIComponent(cleanPlan)}` : '';
    return `${origin}/signup?ref=${encodeURIComponent(clean)}${planSuffix}`;
  }
  const planSuffix = cleanPlan ? `?plan=${encodeURIComponent(cleanPlan)}` : '';
  return `${origin}/ref/${encodeURIComponent(clean)}${planSuffix}`;
}

export function persistReferralAttribution(rawCode: string, windowDays = 30): string {
  const code = normalizeReferralCode(rawCode);
  if (!code) return '';
  const safeDays = Math.max(1, Math.min(365, Math.round(Number(windowDays) || 30)));
  const now = Date.now();
  const payload = JSON.stringify({
    code,
    capturedAt: now,
    expiresAt: now + safeDays * 86_400_000,
  });
  try {
    sessionStorageFallback.setItem(REF_STORAGE_KEY, payload);
  } catch {
    /* ignore restricted session storage */
  }
  try {
    browserStorage.setItem(REF_STORAGE_KEY, payload);
  } catch {
    /* ignore restricted local storage */
  }
  return code;
}

export function readPersistedReferralCode(): string {
  if (typeof window !== 'undefined') {
    try {
      const urlRef = normalizeReferralCode(new URLSearchParams(window.location.search).get('ref'));
      if (urlRef) {
        persistReferralAttribution(urlRef);
        return urlRef;
      }
      const pathMatch = window.location.pathname.match(/^\/(?:ref|r)\/([A-Za-z0-9_-]{2,32})(?:\/|$)/);
      if (pathMatch?.[1]) {
        const pathCode = normalizeReferralCode(pathMatch[1]);
        if (pathCode) {
          persistReferralAttribution(pathCode);
          return pathCode;
        }
      }
    } catch {
      /* ignore URL read issues */
    }
  }

  const now = Date.now();
  for (const store of [sessionStorageFallback, browserStorage]) {
    try {
      const raw = store.getItem(REF_STORAGE_KEY);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as { code?: unknown; expiresAt?: unknown } | null;
      const code = normalizeReferralCode(parsed?.code);
      const expiresAt = Number(parsed?.expiresAt || 0);
      if (code && (!expiresAt || expiresAt > now)) {
        return code;
      }
      if (expiresAt && expiresAt <= now) {
        store.removeItem(REF_STORAGE_KEY);
      }
    } catch {
      /* ignore malformed entry */
    }
  }
  return '';
}

export function clearPersistedReferralCode(): void {
  try {
    sessionStorageFallback.removeItem(REF_STORAGE_KEY);
  } catch {
    /* noop */
  }
  try {
    browserStorage.removeItem(REF_STORAGE_KEY);
  } catch {
    /* noop */
  }
}

function getOrCreateVisitorToken(): string {
  try {
    const existing = browserStorage.getItem(VISITOR_TOKEN_KEY) || sessionStorageFallback.getItem(VISITOR_TOKEN_KEY);
    if (existing && /^[a-zA-Z0-9_-]{12,64}$/.test(existing)) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
    browserStorage.setItem(VISITOR_TOKEN_KEY, generated);
    sessionStorageFallback.setItem(VISITOR_TOKEN_KEY, generated);
    return generated;
  } catch {
    return `anon_${Date.now().toString(36)}`;
  }
}

async function callPublicAffiliateEndpoint<T>(payload: Record<string, unknown>): Promise<T> {
  const isLocal =
    typeof window !== 'undefined' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname.toLowerCase());
  const usingEmulators =
    import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true' ||
    Boolean(import.meta.env.VITE_FUNCTIONS_EMULATOR_PORT);

  if (import.meta.env.DEV && isLocal && !usingEmulators && typeof fetch === 'function') {
    try {
      const response = await fetch('/api-functions/affiliatePublic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: payload }),
      });
      if (response.headers.get('content-type')?.includes('application/json')) {
        const body = (await response.json().catch(() => null)) as {
          result?: T;
          data?: T;
          error?: { status?: string; message?: string };
        } | null;
        if (response.ok && (body?.result || body?.data)) {
          return (body.result || body.data) as T;
        }
        if (body?.error) {
          const status = String(body.error.status || 'INTERNAL')
            .toLowerCase()
            .replace(/_/g, '-');
          if (!['not-found', 'unavailable', 'unimplemented'].includes(status)) {
            const err = new Error(body.error.message || 'Affiliate service error') as Error & {
              code?: string;
            };
            err.code = `functions/${status}`;
            throw err;
          }
        }
      }
    } catch (err) {
      const code = String((err as { code?: string })?.code || '');
      if (code.startsWith('functions/')) throw err;
    }
  }
  return callBackend<T>('affiliatePublic', payload, 45000);
}

export async function trackReferralVisit(rawCode: string, landingPath?: string): Promise<void> {
  const code = normalizeReferralCode(rawCode);
  if (!code) return;

  let windowDays = DEFAULT_AFFILIATE_SETTINGS.attributionWindowDays;
  try {
    const settingsSnap = await getDoc(doc(primaryDb, 'settings', 'affiliateProgram'));
    if (settingsSnap.exists()) {
      const days = Number(settingsSnap.data()?.attributionWindowDays);
      if (Number.isFinite(days) && days >= 1 && days <= 365) {
        windowDays = days;
      }
    }
  } catch {
    /* keep default attribution window */
  }

  persistReferralAttribution(code, windowDays);

  const day = new Date().toISOString().slice(0, 10);
  const dedupeKey = `${CLICK_DEDUPE_PREFIX}${code}:${day}`;
  try {
    if (sessionStorageFallback.getItem(dedupeKey) === '1') return;
    sessionStorageFallback.setItem(dedupeKey, '1');
  } catch {
    /* proceed cleanly */
  }

  try {
    const referrerHost = (() => {
      if (typeof document === 'undefined' || !document.referrer) return '';
      try {
        const refUrl = new URL(document.referrer);
        if (typeof window !== 'undefined' && refUrl.host === window.location.host) return '';
        return refUrl.host.slice(0, 120);
      } catch {
        return '';
      }
    })();
    await callPublicAffiliateEndpoint({
      operation: 'trackClick',
      refCode: code,
      visitorToken: getOrCreateVisitorToken(),
      landingPath: (landingPath || (typeof window !== 'undefined' ? window.location.pathname : '/ref')).slice(0, 160),
      referrer: referrerHost,
    });
  } catch {
    /* non-blocking analytics call */
  }
}

/* ------------------------------------------------------------------ */
/* Normalization Helpers                                               */
/* ------------------------------------------------------------------ */

export function effectiveAffiliateQualificationDays(
  affiliate: Pick<AffiliateRecord, 'qualificationDays'> | null | undefined,
  settings: Pick<AffiliateProgramSettings, 'qualificationDays'> = DEFAULT_AFFILIATE_SETTINGS,
): number {
  const custom = affiliate?.qualificationDays;
  if (typeof custom === 'number' && Number.isFinite(custom) && custom >= 0 && custom <= 365) {
    return Math.round(custom);
  }
  const fallback = settings.qualificationDays;
  return Number.isFinite(fallback) && fallback >= 0 && fallback <= 365
    ? Math.round(fallback)
    : DEFAULT_AFFILIATE_SETTINGS.qualificationDays;
}

export interface MaturityInfo {
  matured: boolean;
  remainingDays: number;
  totalDays: number;
  elapsedDays: number;
  maturesAt: string;
  progressPct: number;
}

export function computeMaturityInfo(input: {
  activatedAt?: string;
  maturesAt?: string;
  qualificationDays?: number;
  fallbackDays?: number;
  status?: string;
  nowMs?: number;
}): MaturityInfo {
  const nowMs = input.nowMs ?? Date.now();
  const totalDays = Math.max(
    0,
    Math.round(
      Number.isFinite(Number(input.qualificationDays))
        ? Number(input.qualificationDays)
        : Number(input.fallbackDays ?? DEFAULT_AFFILIATE_SETTINGS.qualificationDays),
    ),
  );
  if (input.status === 'paid' || input.status === 'approved') {
    return {
      matured: true,
      remainingDays: 0,
      totalDays,
      elapsedDays: totalDays,
      maturesAt: input.maturesAt || '',
      progressPct: 100,
    };
  }
  let maturesMs = input.maturesAt ? Date.parse(input.maturesAt) : NaN;
  const startMs = input.activatedAt ? Date.parse(input.activatedAt) : NaN;
  if (Number.isNaN(maturesMs) && !Number.isNaN(startMs)) {
    maturesMs = startMs + totalDays * 86_400_000;
  }
  if (Number.isNaN(maturesMs)) {
    return {
      matured: false,
      remainingDays: totalDays,
      totalDays,
      elapsedDays: 0,
      maturesAt: '',
      progressPct: 0,
    };
  }
  const remainingMs = Math.max(0, maturesMs - nowMs);
  const remainingDays = remainingMs <= 0 ? 0 : Math.ceil(remainingMs / 86_400_000);
  const elapsedDays = Math.max(0, totalDays - remainingDays);
  const progressPct = totalDays <= 0 ? 100 : Math.min(100, Math.round((elapsedDays / totalDays) * 100));
  return {
    matured: remainingMs <= 0,
    remainingDays,
    totalDays,
    elapsedDays,
    maturesAt: new Date(maturesMs).toISOString(),
    progressPct,
  };
}

export function normalizeProgramSettings(raw?: Record<string, unknown> | null): AffiliateProgramSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_AFFILIATE_SETTINGS };
  const manualIds = new Set<string>(ALL_PAYOUT_METHODS.map(m => m.id));
  const legacyIds = new Set<string>(LEGACY_PAYOUT_METHODS.map(m => m.id));
  const rawArr = Array.isArray(raw.payoutMethods) ? raw.payoutMethods : [];
  const hasLegacyIds = rawArr.some(m => typeof m === 'string' && legacyIds.has(m.trim().toLowerCase()));
  const catalogVersion = Number(raw.payoutRailsCatalogVersion) || 0;

  let normalizedMethods: AffiliatePayoutMethod[] = [];
  if (catalogVersion < 2 && hasLegacyIds) {
    normalizedMethods = [...DEFAULT_AFFILIATE_SETTINGS.payoutMethods];
  } else {
    const seen = new Set<AffiliatePayoutMethod>();
    for (const item of rawArr) {
      const norm = normalizeAffiliatePayoutMethodId(item);
      if (norm && manualIds.has(norm) && !seen.has(norm)) {
        seen.add(norm);
        normalizedMethods.push(norm);
      }
    }
  }

  const rate = Number(raw.defaultCommissionRate);
  const days = Number(raw.attributionWindowDays);
  const qualDays = Number(raw.qualificationDays);
  const threshold = Number(raw.minPayoutThreshold);
  return {
    defaultCommissionRate:
      Number.isFinite(rate) && rate >= 0 && rate <= 100
        ? Math.round(rate * 100) / 100
        : DEFAULT_AFFILIATE_SETTINGS.defaultCommissionRate,
    commissionType:
      raw.commissionType === 'first_payment' ? 'first_payment' : 'recurring',
    attributionWindowDays:
      Number.isFinite(days) && days >= 1 && days <= 365
        ? Math.round(days)
        : DEFAULT_AFFILIATE_SETTINGS.attributionWindowDays,
    qualificationDays:
      Number.isFinite(qualDays) && qualDays >= 0 && qualDays <= 365
        ? Math.round(qualDays)
        : DEFAULT_AFFILIATE_SETTINGS.qualificationDays,
    minPayoutThreshold:
      Number.isFinite(threshold) && threshold >= 0 && threshold <= 100000
        ? Math.round(threshold * 100) / 100
        : DEFAULT_AFFILIATE_SETTINGS.minPayoutThreshold,
    autoApproveCommissions: Boolean(raw.autoApproveCommissions),
    maturityNotificationsEnabled: raw.maturityNotificationsEnabled !== false,
    payoutMethods:
      normalizedMethods.length > 0 ? normalizedMethods : [...DEFAULT_AFFILIATE_SETTINGS.payoutMethods],
    payoutRailsCatalogVersion: 2,
    programActive: raw.programActive !== false,
    ...(typeof raw.updatedAt === 'string' ? { updatedAt: raw.updatedAt } : {}),
    ...(typeof raw.updatedBy === 'string' ? { updatedBy: raw.updatedBy } : {}),
  };
}

function normalizeAffiliateDoc(id: string, raw: Record<string, unknown>): AffiliateRecord {
  const num = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  };
  const int = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
  };
  const statusRaw = String(raw.status || 'pending').toLowerCase();
  const status: AffiliateStatus = ['pending', 'active', 'rejected', 'suspended'].includes(statusRaw)
    ? (statusRaw as AffiliateStatus)
    : 'pending';
  const payoutMethod: AffiliatePayoutMethod =
    normalizeAffiliatePayoutMethodId(raw.payoutMethod) ?? 'bank_transfer';
  const customRate =
    raw.commissionRate === null || raw.commissionRate === undefined || raw.commissionRate === ''
      ? null
      : Number.isFinite(Number(raw.commissionRate))
        ? Math.round(Number(raw.commissionRate) * 100) / 100
        : null;
  const cTypeRaw = String(raw.commissionType || 'inherit');
  const commissionType: AffiliateCommissionOverrideType =
    cTypeRaw === 'recurring' || cTypeRaw === 'first_payment' ? cTypeRaw : 'inherit';

  const customQualDays =
    raw.qualificationDays === null || raw.qualificationDays === undefined || raw.qualificationDays === ''
      ? null
      : Number.isFinite(Number(raw.qualificationDays))
        ? Math.max(0, Math.min(365, Math.round(Number(raw.qualificationDays))))
        : null;
  const payoutMethodsConfig: AffiliatePayoutMethodsConfigMap = {};
  if (raw.payoutMethodsConfig && typeof raw.payoutMethodsConfig === 'object') {
    const rawMap = raw.payoutMethodsConfig as Record<string, unknown>;
    for (const [rawKey, entry] of Object.entries(rawMap)) {
      const normalizedKey = normalizeAffiliatePayoutMethodId(rawKey);
      if (!normalizedKey || !entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      payoutMethodsConfig[normalizedKey] = {
        enabled: Boolean(e.enabled),
        details: typeof e.details === 'string' ? e.details : '',
        ...(typeof e.instructions === 'string' && e.instructions ? { instructions: e.instructions } : {}),
        ...(typeof e.bankName === 'string' && e.bankName ? { bankName: e.bankName } : {}),
        ...(typeof e.accountHolder === 'string' && e.accountHolder ? { accountHolder: e.accountHolder } : {}),
        ...(typeof e.iban === 'string' && e.iban ? { iban: e.iban } : {}),
        ...(typeof e.updatedAt === 'string' ? { updatedAt: e.updatedAt } : {}),
      };
    }
  }

  return {
    id,
    uid: String(raw.uid || id),
    name: String(raw.name || ''),
    email: String(raw.email || ''),
    phone: String(raw.phone || ''),
    niche: String(raw.niche || 'other'),
    experience: String(raw.experience || ''),
    socialUrl: String(raw.socialUrl || ''),
    heardFrom: String(raw.heardFrom || ''),
    promotionPlan: String(raw.promotionPlan || ''),
    bio: typeof raw.bio === 'string' ? raw.bio : '',
    payoutMethod,
    payoutDetails: String(raw.payoutDetails || ''),
    payoutMethodsConfig,
    agreedToTerms: raw.agreedToTerms !== false,
    agreedAt: String(raw.agreedAt || raw.createdAt || ''),
    status,
    ...(typeof raw.rejectionReason === 'string' && raw.rejectionReason
      ? { rejectionReason: raw.rejectionReason }
      : {}),
    ...(typeof raw.suspensionReason === 'string' && raw.suspensionReason
      ? { suspensionReason: raw.suspensionReason }
      : {}),
    refCode: normalizeReferralCode(raw.refCode),
    commissionRate: customRate,
    commissionType,
    qualificationDays: customQualDays,
    notificationsEnabled: raw.notificationsEnabled !== false,
    totalClicks: int(raw.totalClicks),
    totalSignups: int(raw.totalSignups),
    activePaidAdmins: int(raw.activePaidAdmins),
    paidConversionsCount: int(raw.paidConversionsCount),
    grossRevenueUsd: num(raw.grossRevenueUsd),
    totalCommissionUsd: num(raw.totalCommissionUsd),
    pendingCommissionUsd: num(raw.pendingCommissionUsd),
    paidCommissionUsd: num(raw.paidCommissionUsd),
    netPlatformRevenueUsd: num(raw.netPlatformRevenueUsd),
    language: String(raw.language || 'en'),
    createdAt: String(raw.createdAt || ''),
    ...(typeof raw.approvedAt === 'string' && raw.approvedAt ? { approvedAt: raw.approvedAt } : {}),
    ...(typeof raw.approvedBy === 'string' && raw.approvedBy ? { approvedBy: raw.approvedBy } : {}),
    updatedAt: String(raw.updatedAt || raw.createdAt || ''),
  };
}

function normalizeReferralDoc(id: string, raw: Record<string, unknown>): AffiliateReferralRecord {
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Math.round(Number(v) * 100) / 100 : 0);
  const statusRaw = String(raw.status || 'trial').toLowerCase();
  const status: AffiliateReferralStatus = ['trial', 'active_paid', 'churned', 'pending'].includes(statusRaw)
    ? (statusRaw as AffiliateReferralStatus)
    : 'trial';
  return {
    id,
    adminId: String(raw.adminId || id),
    affiliateId: String(raw.affiliateId || ''),
    refCode: normalizeReferralCode(raw.refCode),
    maskedName: String(raw.maskedName || 'Partner Client'),
    maskedEmail: String(raw.maskedEmail || '***@***.com'),
    ...(typeof raw.workspaceName === 'string' && raw.workspaceName ? { workspaceName: raw.workspaceName } : {}),
    status,
    ...(typeof raw.currentPlanId === 'string' ? { currentPlanId: raw.currentPlanId } : {}),
    currentPlanName: String(raw.currentPlanName || 'Free Trial'),
    totalGrossUsd: num(raw.totalGrossUsd),
    totalCommissionUsd: num(raw.totalCommissionUsd),
    paymentsCount: Math.max(0, Math.trunc(Number(raw.paymentsCount) || 0)),
    ...(Number.isFinite(Number(raw.qualificationDays)) ? { qualificationDays: Math.round(Number(raw.qualificationDays)) } : {}),
    ...(typeof raw.activatedAt === 'string' && raw.activatedAt ? { activatedAt: raw.activatedAt } : {}),
    ...(typeof raw.maturesAt === 'string' && raw.maturesAt ? { maturesAt: raw.maturesAt } : {}),
    signupDate: String(raw.signupDate || raw.createdAt || ''),
    ...(typeof raw.lastPaymentAt === 'string' && raw.lastPaymentAt ? { lastPaymentAt: raw.lastPaymentAt } : {}),
    updatedAt: String(raw.updatedAt || raw.signupDate || ''),
  };
}

function normalizeCommissionDoc(id: string, raw: Record<string, unknown>): AffiliateCommissionRecord {
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Math.round(Number(v) * 100) / 100 : 0);
  const statusRaw = String(raw.status || 'pending').toLowerCase();
  const status: AffiliateCommissionStatus = ['maturing', 'pending', 'approved', 'paid', 'reversed'].includes(statusRaw)
    ? (statusRaw as AffiliateCommissionStatus)
    : 'pending';
  const createdAt = String(raw.createdAt || '');
  return {
    id,
    paymentId: String(raw.paymentId || id),
    invoiceId: String(raw.invoiceId || ''),
    affiliateId: String(raw.affiliateId || ''),
    affiliateName: String(raw.affiliateName || ''),
    affiliateEmail: String(raw.affiliateEmail || ''),
    refCode: normalizeReferralCode(raw.refCode),
    adminId: String(raw.adminId || ''),
    adminMaskedName: String(raw.adminMaskedName || 'Referred Admin'),
    adminMaskedEmail: String(raw.adminMaskedEmail || '***@***.com'),
    planId: String(raw.planId || ''),
    planName: String(raw.planName || 'Subscription Plan'),
    paymentType: String(raw.paymentType || 'plan'),
    currency: String(raw.currency || 'USD'),
    originalGrossAmount: num(raw.originalGrossAmount ?? raw.grossAmount),
    grossAmount: num(raw.grossAmount),
    commissionRate: num(raw.commissionRate),
    commissionType: raw.commissionType === 'first_payment' ? 'first_payment' : 'recurring',
    pendingTransferId: String(raw.pendingTransferId || ''),
    commissionAmount: num(raw.commissionAmount),
    platformNetAmount: num(raw.platformNetAmount),
    ...(Number.isFinite(Number(raw.qualificationDays)) ? { qualificationDays: Math.round(Number(raw.qualificationDays)) } : {}),
    ...(typeof raw.activatedAt === 'string' && raw.activatedAt ? { activatedAt: raw.activatedAt } : {}),
    ...(typeof raw.maturesAt === 'string' && raw.maturesAt ? { maturesAt: raw.maturesAt } : {}),
    ...(typeof raw.maturedAt === 'string' && raw.maturedAt ? { maturedAt: raw.maturedAt } : {}),
    status,
    ...(typeof raw.payoutId === 'string' && raw.payoutId ? { payoutId: raw.payoutId } : {}),
    ...(typeof raw.payoutReference === 'string' && raw.payoutReference ? { payoutReference: raw.payoutReference } : {}),
    ...(typeof raw.payoutMethod === 'string' && raw.payoutMethod ? { payoutMethod: raw.payoutMethod } : {}),
    ...(typeof raw.payoutReceiptUrl === 'string' && raw.payoutReceiptUrl ? { payoutReceiptUrl: raw.payoutReceiptUrl } : {}),
    ...(typeof raw.payoutNote === 'string' && raw.payoutNote ? { payoutNote: raw.payoutNote } : {}),
    ...(typeof raw.reversalReason === 'string' && raw.reversalReason ? { reversalReason: raw.reversalReason } : {}),
    ...(typeof raw.approvedAt === 'string' ? { approvedAt: raw.approvedAt } : {}),
    ...(typeof raw.approvedBy === 'string' ? { approvedBy: raw.approvedBy } : {}),
    ...(typeof raw.paidAt === 'string' ? { paidAt: raw.paidAt } : {}),
    ...(typeof raw.paidBy === 'string' ? { paidBy: raw.paidBy } : {}),
    ...(typeof raw.reversedAt === 'string' ? { reversedAt: raw.reversedAt } : {}),
    ...(typeof raw.reversedBy === 'string' ? { reversedBy: raw.reversedBy } : {}),
    day: String(raw.day || createdAt.slice(0, 10)),
    createdAt,
    updatedAt: String(raw.updatedAt || createdAt),
  };
}

/* ------------------------------------------------------------------ */
/* Real-time Firestore Hooks                                           */
/* ------------------------------------------------------------------ */

export function useAffiliateProgramSettings() {
  const [settings, setSettings] = useState<AffiliateProgramSettings>(DEFAULT_AFFILIATE_SETTINGS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(primaryDb, 'settings', 'affiliateProgram'),
      snap => {
        setSettings(normalizeProgramSettings(snap.exists() ? (snap.data() as Record<string, unknown>) : null));
        setLoading(false);
      },
      () => {
        setLoading(false);
      },
    );
    return () => unsub();
  }, []);

  return { settings, loading };
}

export function usePublicAffiliateCode(rawCode: string) {
  const code = normalizeReferralCode(rawCode);
  const [record, setRecord] = useState<AffiliateCodeRecord | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(code));
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!code) {
      setRecord(null);
      setLoading(false);
      setNotFound(false);
      return;
    }
    setLoading(true);
    const unsub = onSnapshot(
      doc(primaryDb, 'affiliateCodes', code),
      snap => {
        if (!snap.exists()) {
          setRecord(null);
          setNotFound(true);
          setLoading(false);
          return;
        }
        const data = snap.data() as Record<string, unknown>;
        setRecord({
          code,
          affiliateId: String(data.affiliateId || ''),
          affiliateName: String(data.affiliateName || 'UpKlick Partner'),
          active: data.active !== false,
          ...(typeof data.createdAt === 'string' ? { createdAt: data.createdAt } : {}),
          ...(typeof data.updatedAt === 'string' ? { updatedAt: data.updatedAt } : {}),
        });
        setNotFound(false);
        setLoading(false);
      },
      () => {
        setNotFound(true);
        setLoading(false);
      },
    );
    return () => unsub();
  }, [code]);

  return { record, loading, notFound, code };
}

export function usePendingAffiliatesCount(enabled: boolean): number {
  const [count, setCount] = useState(0);
  const [authUid, setAuthUid] = useState<string>(() => primaryAuth.currentUser?.uid || '');

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(primaryAuth, u => {
      setAuthUid(u?.uid || '');
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!enabled || !authUid) {
      setCount(0);
      return;
    }
    const q = query(collection(primaryDb, 'affiliates'), where('status', '==', 'pending'));
    const unsub = onSnapshot(
      q,
      snap => {
        setCount(snap.size);
      },
      () => {
        setCount(0);
      },
    );
    return () => unsub();
  }, [enabled, authUid]);
  return count;
}

function normalizePayoutDoc(id: string, raw: Record<string, unknown>): AffiliatePayoutRecord {
  const payoutMethod: AffiliatePayoutMethod =
    normalizeAffiliatePayoutMethodId(raw.payoutMethod) ?? 'bank_transfer';
  const amount = Number(raw.amountUsd);
  return {
    id,
    affiliateId: String(raw.affiliateId || ''),
    affiliateName: String(raw.affiliateName || ''),
    affiliateEmail: String(raw.affiliateEmail || ''),
    refCode: normalizeReferralCode(raw.refCode),
    commissionIds: Array.isArray(raw.commissionIds) ? raw.commissionIds.map(String) : [],
    amountUsd: Number.isFinite(amount) ? Math.round(amount * 100) / 100 : 0,
    currency: String(raw.currency || 'USD'),
    payoutMethod,
    payoutDestination: String(raw.payoutDestination || ''),
    referenceNumber: String(raw.referenceNumber || ''),
    ...(typeof raw.note === 'string' && raw.note ? { note: raw.note } : {}),
    ...(typeof raw.receiptUrl === 'string' && raw.receiptUrl ? { receiptUrl: raw.receiptUrl } : {}),
    ...(typeof raw.receiptName === 'string' && raw.receiptName ? { receiptName: raw.receiptName } : {}),
    status: 'completed',
    paidBy: String(raw.paidBy || ''),
    paidAt: String(raw.paidAt || raw.createdAt || ''),
    createdAt: String(raw.createdAt || ''),
  };
}

export function useOwnAffiliateData(uid: string) {
  const [profile, setProfile] = useState<AffiliateRecord | null>(null);
  const [referrals, setReferrals] = useState<AffiliateReferralRecord[]>([]);
  const [commissions, setCommissions] = useState<AffiliateCommissionRecord[]>([]);
  const [payouts, setPayouts] = useState<AffiliatePayoutRecord[]>([]);
  const [clicks, setClicks] = useState<AffiliateClickRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(uid));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!uid) {
      setProfile(null);
      setReferrals([]);
      setCommissions([]);
      setPayouts([]);
      setClicks([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    const unsub = onSnapshot(
      doc(primaryDb, 'affiliates', uid),
      snap => {
        if (snap.exists()) {
          setProfile(normalizeAffiliateDoc(snap.id, snap.data() as Record<string, unknown>));
        } else {
          setProfile(null);
        }
        setLoading(false);
      },
      err => {
        setError(err?.message || 'Unable to load partner profile.');
        setLoading(false);
      },
    );
    return () => unsub();
  }, [uid]);

  const isActive = profile?.status === 'active';

  useEffect(() => {
    if (!uid || !isActive) {
      setReferrals([]);
      setCommissions([]);
      setClicks([]);
      return;
    }
    const unsubReferrals = onSnapshot(
      query(collection(primaryDb, 'affiliateReferrals'), where('affiliateId', '==', uid)),
      snap => {
        const items = snap.docs
          .map(d => normalizeReferralDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.signupDate.localeCompare(a.signupDate));
        setReferrals(items);
      },
      () => {},
    );
    const unsubCommissions = onSnapshot(
      query(collection(primaryDb, 'affiliateCommissions'), where('affiliateId', '==', uid)),
      snap => {
        const items = snap.docs
          .map(d => normalizeCommissionDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setCommissions(items);
      },
      () => {},
    );
    const unsubClicks = onSnapshot(
      query(collection(primaryDb, 'affiliateClicks'), where('affiliateId', '==', uid)),
      snap => {
        const items = snap.docs
          .map(d => {
            const raw = d.data() as Record<string, unknown>;
            const createdAt = String(raw.createdAt || '');
            return {
              id: d.id,
              affiliateId: String(raw.affiliateId || uid),
              refCode: normalizeReferralCode(raw.refCode),
              landingPath: String(raw.landingPath || ''),
              ...(typeof raw.referrer === 'string' ? { referrer: raw.referrer } : {}),
              day: String(raw.day || createdAt.slice(0, 10)),
              createdAt,
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setClicks(items);
      },
      () => {},
    );
    const unsubPayouts = onSnapshot(
      query(collection(primaryDb, 'affiliatePayouts'), where('affiliateId', '==', uid)),
      snap => {
        const items = snap.docs
          .map(d => normalizePayoutDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setPayouts(items);
      },
      () => {},
    );
    return () => {
      unsubReferrals();
      unsubCommissions();
      unsubClicks();
      unsubPayouts();
    };
  }, [uid, isActive]);

  return { profile, referrals, commissions, payouts, clicks, loading, error };
}

function normalizeClickDoc(id: string, raw: Record<string, unknown>): AffiliateClickRecord {
  const createdAt = String(raw.createdAt || '');
  return {
    id,
    affiliateId: String(raw.affiliateId || ''),
    refCode: normalizeReferralCode(raw.refCode),
    landingPath: String(raw.landingPath || ''),
    ...(typeof raw.referrer === 'string' ? { referrer: raw.referrer } : {}),
    day: String(raw.day || createdAt.slice(0, 10)),
    createdAt,
  };
}

interface AdminDashboardCallableResponse {
  affiliates?: Array<Record<string, unknown> & { id?: string }>;
  referrals?: Array<Record<string, unknown> & { id?: string }>;
  commissions?: Array<Record<string, unknown> & { id?: string }>;
  payouts?: Array<Record<string, unknown> & { id?: string }>;
  clicks?: Array<Record<string, unknown> & { id?: string }>;
  settings?: Record<string, unknown> | null;
}

export function useSuperAdminAffiliatesData(enabled = true) {
  const [affiliates, setAffiliates] = useState<AffiliateRecord[]>([]);
  const [referrals, setReferrals] = useState<AffiliateReferralRecord[]>([]);
  const [commissions, setCommissions] = useState<AffiliateCommissionRecord[]>([]);
  const [payouts, setPayouts] = useState<AffiliatePayoutRecord[]>([]);
  const [clicks, setClicks] = useState<AffiliateClickRecord[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState('');
  const [authUid, setAuthUid] = useState<string>(() => primaryAuth.currentUser?.uid || '');
  const [retryNonce, setRetryNonce] = useState(0);
  const { settings, loading: settingsLoading } = useAffiliateProgramSettings();

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(primaryAuth, u => {
      setAuthUid(u?.uid || '');
    });
    return () => unsubAuth();
  }, []);

  const retry = useCallback(() => {
    setError('');
    setRetryNonce(n => n + 1);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setError('');
      setLoading(false);
      return;
    }
    if (!authUid) {
      setLoading(true);
      return;
    }

    let cancelled = false;
    let tokenRefreshedOnce = false;
    let fallbackRunning = false;
    let loadedAffiliates = false;
    let loadedCommissions = false;
    setError('');
    setLoading(true);

    const markReady = () => {
      if (!cancelled && loadedAffiliates && loadedCommissions) setLoading(false);
    };

    const loadViaVerifiedCallable = async (origErr: { code?: string; message?: string }) => {
      if (fallbackRunning || cancelled) return;
      fallbackRunning = true;
      try {
        const res = await callBackend<AdminDashboardCallableResponse>('affiliateService', {
          operation: 'getAdminDashboardData',
        });
        if (cancelled) return;
        const affList = (res.affiliates || [])
          .map(raw => normalizeAffiliateDoc(String(raw.id || raw.uid || ''), raw))
          .filter(item => item.id)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const refList = (res.referrals || [])
          .map(raw => normalizeReferralDoc(String(raw.id || raw.adminId || ''), raw))
          .filter(item => item.id)
          .sort((a, b) => b.signupDate.localeCompare(a.signupDate));
        const commList = (res.commissions || [])
          .map(raw => normalizeCommissionDoc(String(raw.id || ''), raw))
          .filter(item => item.id)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const payoutList = (res.payouts || [])
          .map(raw => normalizePayoutDoc(String(raw.id || ''), raw))
          .filter(item => item.id)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const clickList = (res.clicks || [])
          .map(raw => normalizeClickDoc(String(raw.id || ''), raw))
          .filter(item => item.id)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setAffiliates(affList);
        setReferrals(refList);
        setCommissions(commList);
        setPayouts(payoutList);
        setClicks(clickList);
        setError('');
        setLoading(false);
      } catch (callableErr) {
        if (cancelled) return;
        const msg =
          (callableErr as { message?: string })?.message ||
          origErr?.message ||
          'Unable to load affiliates.';
        setError(msg);
        setLoading(false);
      }
    };

    const unsubAff = onSnapshot(
      collection(primaryDb, 'affiliates'),
      snap => {
        if (cancelled) return;
        const list = snap.docs
          .map(d => normalizeAffiliateDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setAffiliates(list);
        setError('');
        loadedAffiliates = true;
        markReady();
      },
      err => {
        if (cancelled) return;
        const isPermDenied =
          err?.code === 'permission-denied' ||
          /missing or insufficient permissions/i.test(String(err?.message || ''));
        if (isPermDenied && !tokenRefreshedOnce && primaryAuth.currentUser) {
          tokenRefreshedOnce = true;
          void primaryAuth.currentUser
            .getIdToken(true)
            .then(() => {
              if (!cancelled) void loadViaVerifiedCallable(err);
            })
            .catch(() => {
              if (!cancelled) void loadViaVerifiedCallable(err);
            });
          return;
        }
        setError(err?.message || 'Unable to load affiliates.');
        setLoading(false);
      },
    );

    const unsubRef = onSnapshot(
      collection(primaryDb, 'affiliateReferrals'),
      snap => {
        if (cancelled) return;
        const list = snap.docs
          .map(d => normalizeReferralDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.signupDate.localeCompare(a.signupDate));
        setReferrals(list);
      },
      () => {},
    );

    const unsubComm = onSnapshot(
      collection(primaryDb, 'affiliateCommissions'),
      snap => {
        if (cancelled) return;
        const list = snap.docs
          .map(d => normalizeCommissionDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setCommissions(list);
        loadedCommissions = true;
        markReady();
      },
      () => {
        loadedCommissions = true;
        markReady();
      },
    );

    const unsubClicks = onSnapshot(
      collection(primaryDb, 'affiliateClicks'),
      snap => {
        if (cancelled) return;
        const list = snap.docs
          .map(d => normalizeClickDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setClicks(list);
      },
      () => {},
    );

    const unsubPayouts = onSnapshot(
      collection(primaryDb, 'affiliatePayouts'),
      snap => {
        if (cancelled) return;
        const list = snap.docs
          .map(d => normalizePayoutDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setPayouts(list);
      },
      () => {},
    );

    return () => {
      cancelled = true;
      unsubAff();
      unsubRef();
      unsubComm();
      unsubClicks();
      unsubPayouts();
    };
  }, [enabled, authUid, retryNonce]);

  return {
    affiliates,
    referrals,
    commissions,
    payouts,
    clicks,
    settings,
    loading: loading || settingsLoading,
    error,
    retry,
  };
}

export const useAdminAffiliatesData = useSuperAdminAffiliatesData;

export async function getAffiliateProgramPlans(refCode?: string): Promise<AffiliateProgramPlansResponse> {
  const cleanRef = normalizeReferralCode(refCode);
  return callPublicAffiliateEndpoint<AffiliateProgramPlansResponse>({
    operation: 'getProgramPlans',
    ...(cleanRef ? { refCode: cleanRef } : {}),
  });
}

export interface RegisterReferredClientInput {
  name: string;
  workspaceName?: string;
  email: string;
  password: string;
  language: string;
  requestId: string;
  refCode?: string;
  planId?: string;
}

export interface RegisterReferredClientResult {
  id: string;
  tenantId: string;
  role: 'USER';
  planAssigned: boolean;
  checkoutPlanId: string | null;
  referredByCode?: string;
}

export async function registerReferredClientAccount(
  rawInput: RegisterReferredClientInput,
): Promise<RegisterReferredClientResult> {
  const resolvedRef = normalizeReferralCode(rawInput.refCode || readPersistedReferralCode());
  const payload = {
    operation: 'registerReferredClient',
    ...rawInput,
    ...(resolvedRef ? { refCode: resolvedRef } : {}),
  };
  const result = await callPublicAffiliateEndpoint<RegisterReferredClientResult>(payload);
  if (resolvedRef) clearPersistedReferralCode();
  return result;
}

/* ------------------------------------------------------------------ */
/* Mutations & Callables                                               */
/* ------------------------------------------------------------------ */

export interface AffiliateApplicationInput {
  name: string;
  email: string;
  password: string;
  phone: string;
  niche: string;
  experience: string;
  socialUrl: string;
  heardFrom: string;
  promotionPlan: string;
  payoutMethod: AffiliatePayoutMethod;
  payoutDetails?: string;
  agreedToTerms: boolean;
  language: string;
  requestId: string;
}

export async function submitAffiliateApplication(
  input: AffiliateApplicationInput,
): Promise<{ id: string; status: AffiliateStatus }> {
  return callPublicAffiliateEndpoint<{ id: string; status: AffiliateStatus }>({
    operation: 'apply',
    ...input,
  });
}

export async function approveAffiliateApplication(input: {
  affiliateId: string;
  customCode?: string;
  commissionRate?: number | null;
  commissionType?: AffiliateCommissionOverrideType;
}): Promise<{ affiliateId: string; refCode: string; emailSent?: boolean }> {
  return callBackend('affiliateService', { operation: 'approveAffiliate', ...input }, 45000);
}

export async function rejectAffiliateApplication(input: {
  affiliateId: string;
  reason?: string;
}): Promise<{ affiliateId: string; status: 'rejected' }> {
  return callBackend('affiliateService', { operation: 'rejectAffiliate', ...input }, 30000);
}

export async function setAffiliateAccountStatus(input: {
  affiliateId: string;
  status: 'active' | 'suspended';
  reason?: string;
}): Promise<{ affiliateId: string; status: AffiliateStatus; refCode?: string }> {
  return callBackend('affiliateService', { operation: 'setAffiliateStatus', ...input }, 30000);
}

export async function updateAffiliateCommissionConfig(input: {
  affiliateId: string;
  commissionRate: number | null;
  commissionType: AffiliateCommissionOverrideType;
  qualificationDays?: number | null;
  notificationsEnabled?: boolean;
}): Promise<{
  affiliateId: string;
  commissionRate: number | null;
  commissionType: AffiliateCommissionOverrideType;
  qualificationDays?: number | null;
  notificationsEnabled?: boolean;
}> {
  return callBackend('affiliateService', { operation: 'updateCommissionConfig', ...input }, 30000);
}

export async function setAffiliateNotifications(input: {
  affiliateId: string;
  notificationsEnabled: boolean;
}): Promise<{ affiliateId: string; notificationsEnabled: boolean }> {
  return callBackend('affiliateService', { operation: 'setAffiliateNotifications', ...input }, 30000);
}

export async function syncMaturedAffiliateCommissions(): Promise<{
  transitionedCount: number;
  skippedChurnedCount: number;
  skippedLockedCount: number;
  checkedCount: number;
}> {
  return callBackend('affiliateService', { operation: 'syncMaturedCommissions' }, 45000);
}

export async function submitAffiliateTransfer(input: {
  attemptId: string;
  operation: 'checkAffiliatePayout';
} | {
  operation: 'payAffiliateWallet';
  attemptId: string;
  affiliateId: string;
  commissionIds: string[];
  payoutMethod: AffiliatePayoutMethod;
  payoutDestination: string;
  amountUsd: number;
  amountEgp: number;
  currency: string;
  debit: number;
  note: string;
}): Promise<{ status: 'success' | 'pending' | 'failed'; amountUsd: number; payoutMethod: AffiliatePayoutMethod }> {
  return callBackend('affiliateService', input, 45000);
}

export async function recordManualAffiliatePayout(input: {
  affiliateId: string;
  commissionIds: string[];
  payoutMethod: AffiliatePayoutMethod;
  payoutDestination?: string;
  referenceNumber?: string;
  note?: string;
  receiptUrl?: string;
  receiptName?: string;
  idempotencyKey?: string;
}): Promise<{ duplicate: boolean; payout: AffiliatePayoutRecord }> {
  return callBackend('affiliateService', { operation: 'recordManualPayout', ...input }, 45000);
}

export async function updateOwnAffiliatePaymentMethods(
  uid: string,
  input: {
    payoutMethod: AffiliatePayoutMethod;
    payoutDetails: string;
    payoutMethodsConfig: AffiliatePayoutMethodsConfigMap;
  },
): Promise<void> {
  try {
    await callBackend('affiliateService', { operation: 'updateOwnPaymentMethods', ...input }, 30000);
  } catch {
    await updateDoc(doc(primaryDb, 'affiliates', uid), {
      payoutMethod: input.payoutMethod,
      payoutDetails: input.payoutDetails.trim(),
      payoutMethodsConfig: input.payoutMethodsConfig,
      updatedAt: new Date().toISOString(),
    });
  }
}

export async function decideAffiliateCommission(input: {
  commissionId: string;
  decision: 'approved' | 'paid' | 'reversed';
  payoutReference?: string;
  reason?: string;
}): Promise<{ commissionId: string; status: AffiliateCommissionStatus }> {
  return callBackend('affiliateService', { operation: 'decideCommission', ...input }, 30000);
}

export async function saveAffiliateProgramSettings(
  settings: Omit<AffiliateProgramSettings, 'updatedAt' | 'updatedBy'>,
): Promise<{ settings: AffiliateProgramSettings }> {
  return callBackend('affiliateService', { operation: 'saveProgramSettings', settings }, 30000);
}

export async function updateOwnAffiliateProfile(
  uid: string,
  patch: {
    name: string;
    phone: string;
    niche: string;
    socialUrl: string;
    bio: string;
    payoutMethod: AffiliatePayoutMethod;
    payoutDetails: string;
    language: string;
  },
): Promise<void> {
  try {
    await callBackend('affiliateService', { operation: 'updateOwnProfile', ...patch }, 30000);
  } catch {
    await updateDoc(doc(primaryDb, 'affiliates', uid), {
      name: patch.name.trim(),
      phone: patch.phone.trim(),
      niche: patch.niche.trim(),
      socialUrl: patch.socialUrl.trim(),
      bio: patch.bio.trim(),
      payoutMethod: patch.payoutMethod,
      payoutDetails: patch.payoutDetails.trim(),
      language: ['en', 'ar', 'nl', 'de'].includes(patch.language) ? patch.language : 'en',
      updatedAt: new Date().toISOString(),
    });
  }
}
