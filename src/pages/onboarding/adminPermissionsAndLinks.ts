import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import * as firebaseBackend from '../../backend/firebase';
import { isOfficialAffiliateAdminUser } from '../../backend/affiliates';
import { useSubscription } from '../../backend/billing';
import { login } from '../../backend/session';
import type { RootState } from '../../store';
import type { StoredAuth } from '../../types/auth';
import {
  ALL_AGENCY_TAB_IDS,
  normalizeAgencyPermissions,
} from './agencyAccountTemplates';

export interface LocalizedCopy {
  en: string;
  ar: string;
  nl: string;
  de: string;
}

export function t4(lang: string, copy: LocalizedCopy): string {
  const clean = (lang || 'en').toLowerCase();
  if (clean.startsWith('ar')) return copy.ar;
  if (clean.startsWith('nl')) return copy.nl;
  if (clean.startsWith('de')) return copy.de;
  return copy.en;
}

function getFirestoreInstance(): Firestore | null {
  const mod = firebaseBackend as unknown as {
    primaryDb?: Firestore;
    db?: Firestore;
  };
  return mod.primaryDb ?? mod.db ?? null;
}

function formatError(err: unknown): string {
  const mod = firebaseBackend as unknown as {
    backendError?: (e: unknown) => string;
  };
  if (typeof mod.backendError === 'function') return mod.backendError(err);
  return err instanceof Error ? err.message : String(err || 'Operation failed');
}

/* ==========================================================================
   Admin Dashboard Permissions Matrix (Main Tabs + Settings Sub-Tabs)
   ========================================================================== */

export interface AdminPermissionItem {
  id: string;
  category: 'main' | 'settings';
  defaultPath: string;
  label: LocalizedCopy;
}

export const ADMIN_MAIN_TABS: AdminPermissionItem[] = [
  {
    id: 'dashboard',
    category: 'main',
    defaultPath: '/admin/dashboard',
    label: {
      en: 'Dashboard',
      ar: 'لوحة التحكم',
      nl: 'Dashboard',
      de: 'Dashboard',
    },
  },
  {
    id: 'tools',
    category: 'main',
    defaultPath: '/admin/tools',
    label: {
      en: 'All Tools',
      ar: 'كل الأدوات',
      nl: 'Alle tools',
      de: 'Alle Tools',
    },
  },
  {
    id: 'users',
    category: 'main',
    defaultPath: '/admin/users',
    label: {
      en: 'Sub Accounts',
      ar: 'الحسابات الفرعية',
      nl: 'Subaccounts',
      de: 'Unterkonten',
    },
  },
  {
    id: 'admin-center',
    category: 'main',
    defaultPath: '/admin/funnels',
    label: {
      en: 'Admin Center',
      ar: 'مركز الإدارة',
      nl: 'Beheercentrum',
      de: 'Admin-Center',
    },
  },
  {
    id: 'business-assets',
    category: 'main',
    defaultPath: '/admin/business-assets',
    label: {
      en: 'Business Assets',
      ar: 'أصول الأعمال',
      nl: 'Bedrijfsmiddelen',
      de: 'Unternehmens-Assets',
    },
  },
  {
    id: 'plans',
    category: 'main',
    defaultPath: '/admin/plans',
    label: {
      en: 'Plans & Subscriptions',
      ar: 'الخطط والاشتراكات',
      nl: 'Pakketten & abonnementen',
      de: 'Pläne & Abonnements',
    },
  },
  {
    id: 'conversations',
    category: 'main',
    defaultPath: '/admin/conversations',
    label: {
      en: 'Conversations',
      ar: 'المحادثات',
      nl: 'Gesprekken',
      de: 'Unterhaltungen',
    },
  },
  {
    id: 'analytics',
    category: 'main',
    defaultPath: '/admin/analytics',
    label: {
      en: 'Analytics',
      ar: 'التحليلات',
      nl: 'Analyses',
      de: 'Analysen',
    },
  },
  {
    id: 'support',
    category: 'main',
    defaultPath: '/admin/support',
    label: {
      en: 'Support',
      ar: 'الدعم',
      nl: 'Ondersteuning',
      de: 'Support',
    },
  },
  {
    id: 'settings',
    category: 'main',
    defaultPath: '/admin/settings',
    label: {
      en: 'Settings',
      ar: 'الإعدادات',
      nl: 'Instellingen',
      de: 'Einstellungen',
    },
  },
];

export const ADMIN_SETTINGS_TABS: AdminPermissionItem[] = [
  {
    id: 'admin-settings:workspace',
    category: 'settings',
    defaultPath: '/admin/settings?view=workspace',
    label: {
      en: 'Workspace',
      ar: 'مساحة العمل',
      nl: 'Werkruimte',
      de: 'Arbeitsbereich',
    },
  },
  {
    id: 'admin-settings:security',
    category: 'settings',
    defaultPath: '/admin/settings?view=security',
    label: {
      en: 'Security',
      ar: 'الأمان',
      nl: 'Beveiliging',
      de: 'Sicherheit',
    },
  },
  {
    id: 'admin-settings:integrations',
    category: 'settings',
    defaultPath: '/admin/settings?view=integrations',
    label: {
      en: 'Email & Integrations',
      ar: 'البريد والتكاملات',
      nl: 'E-mail & integraties',
      de: 'E-Mail & Integrationen',
    },
  },
  {
    id: 'admin-settings:domains',
    category: 'settings',
    defaultPath: '/admin/settings?view=domains',
    label: {
      en: 'Domains',
      ar: 'النطاقات',
      nl: 'Domeinen',
      de: 'Domains',
    },
  },
  {
    id: 'admin-settings:transactions',
    category: 'settings',
    defaultPath: '/admin/settings?view=transactions',
    label: {
      en: 'Transactions',
      ar: 'المعاملات',
      nl: 'Transacties',
      de: 'Transaktionen',
    },
  },
  {
    id: 'admin-settings:events',
    category: 'settings',
    defaultPath: '/admin/settings?view=events',
    label: {
      en: 'Event Logs',
      ar: 'سجل الأحداث',
      nl: 'Gebeurtenislogboeken',
      de: 'Ereignisprotokolle',
    },
  },
];

export const ALL_ADMIN_TABS: AdminPermissionItem[] = [
  ...ADMIN_MAIN_TABS,
  ...ADMIN_SETTINGS_TABS,
];

export const ALL_ADMIN_TAB_IDS: string[] = ALL_ADMIN_TABS.map((item) => item.id);
export const ALL_ADMIN_SETTINGS_IDS: string[] = ADMIN_SETTINGS_TABS.map((item) => item.id);

/** Platform-owner-only Admin tabs excluded from tenant/reseller ADMIN plans & links. */
export const PLATFORM_ONLY_ADMIN_TAB_IDS: readonly string[] = ['admin-center'];
export const RESELLER_ADMIN_MAIN_TABS: AdminPermissionItem[] = ADMIN_MAIN_TABS.filter(
  (item) => !PLATFORM_ONLY_ADMIN_TAB_IDS.includes(item.id),
);
export const RESELLER_ADMIN_TAB_IDS: string[] = [
  ...RESELLER_ADMIN_MAIN_TABS.map((item) => item.id),
  ...ALL_ADMIN_SETTINGS_IDS,
];
const validResellerAdminPermSet = new Set(RESELLER_ADMIN_TAB_IDS);

export function normalizeResellerAdminPermissions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...RESELLER_ADMIN_TAB_IDS];
  if (raw.includes('*')) return [...RESELLER_ADMIN_TAB_IDS];
  const filtered = new Set(
    raw.filter((id): id is string => typeof id === 'string' && validResellerAdminPermSet.has(id)),
  );
  const hasGranularSettings = ALL_ADMIN_SETTINGS_IDS.some((id) => filtered.has(id));
  if (hasGranularSettings) {
    filtered.add('settings');
  } else if (filtered.has('settings')) {
    for (const sid of ALL_ADMIN_SETTINGS_IDS) filtered.add(sid);
  }
  if (filtered.size === 0) {
    filtered.add('dashboard');
  }
  return RESELLER_ADMIN_TAB_IDS.filter((id) => filtered.has(id));
}

const validAdminPermSet = new Set(ALL_ADMIN_TAB_IDS);

export function normalizeAdminPermissions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...ALL_ADMIN_TAB_IDS];
  if (raw.includes('*')) return [...ALL_ADMIN_TAB_IDS];
  const filtered = new Set(
    raw.filter((id): id is string => typeof id === 'string' && validAdminPermSet.has(id)),
  );
  const hasGranularSettings = ALL_ADMIN_SETTINGS_IDS.some((id) => filtered.has(id));
  if (hasGranularSettings) {
    filtered.add('settings');
  } else if (filtered.has('settings')) {
    for (const sid of ALL_ADMIN_SETTINGS_IDS) filtered.add(sid);
  }
  if (filtered.size === 0) {
    filtered.add('dashboard');
  }
  return ALL_ADMIN_TAB_IDS.filter((id) => filtered.has(id));
}

export function isFullAdminAccess(permissions: string[]): boolean {
  const set = new Set(permissions);
  return ALL_ADMIN_TAB_IDS.every((id) => set.has(id));
}

export interface AdminUserPermissionRecord {
  userId: string;
  tenantId: string;
  name: string;
  email: string;
  permissions: string[];
  isFullAccess: boolean;
  ownerId?: string;
  updatedAt: string;
  updatedBy?: string;
}

export function resolveAdminPermissionsForUser(
  userId: string,
  map: Record<string, AdminUserPermissionRecord>,
  inlinePermissions?: string[] | null,
): string[] {
  const existing = map[userId];
  if (existing) return normalizeAdminPermissions(existing.permissions);
  if (Array.isArray(inlinePermissions) && inlinePermissions.length > 0) {
    return normalizeAdminPermissions(inlinePermissions);
  }
  return [...ALL_ADMIN_TAB_IDS];
}

export function useAdminPermissionsMap() {
  const hasDb = Boolean(getFirestoreInstance());
  const [state, setState] = useState<{
    records: Record<string, AdminUserPermissionRecord>;
    ready: boolean;
  }>({ records: {}, ready: !hasDb });

  useEffect(() => {
    const firestore = getFirestoreInstance();
    if (!firestore) return;
    const unsub = onSnapshot(
      collection(firestore, 'settings', 'adminUserPermissions', 'users'),
      (snap) => {
        const next: Record<string, AdminUserPermissionRecord> = {};
        for (const docSnap of snap.docs) {
          const data = docSnap.data();
          if (!data || data.deleted) continue;
          const perms = normalizeAdminPermissions(data.permissions);
          next[docSnap.id] = {
            userId: docSnap.id,
            tenantId: String(data.tenantId || `workspace-${docSnap.id}`),
            name: String(data.name || ''),
            email: String(data.email || ''),
            permissions: perms,
            isFullAccess: isFullAdminAccess(perms),
            ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
            updatedAt: String(data.updatedAt || ''),
            updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
          };
        }
        setState({ records: next, ready: true });
      },
      () => {
        setState((prev) => ({ ...prev, ready: true }));
      },
    );
    return () => unsub();
  }, []);

  return { records: state.records, loading: !state.ready };
}

export async function saveAdminUserPermissions(params: {
  userId: string;
  tenantId?: string;
  name: string;
  email: string;
  permissions: string[];
  ownerId?: string | null;
  actorId?: string | null;
}): Promise<void> {
  const firestore = getFirestoreInstance();
  if (!firestore) return;
  const cleanPerms = normalizeAdminPermissions(params.permissions);
  const fullAccess = isFullAdminAccess(cleanPerms);
  const resolvedTenantId = params.tenantId?.trim() || `workspace-${params.userId}`;
  const now = new Date().toISOString();

  await setDoc(
    doc(firestore, 'settings', 'adminUserPermissions', 'users', params.userId),
    {
      userId: params.userId,
      tenantId: resolvedTenantId,
      name: params.name,
      email: params.email.trim().toLowerCase(),
      permissions: cleanPerms,
      isFullAccess: fullAccess,
      ownerId: params.ownerId || params.actorId || '',
      updatedAt: now,
      updatedBy: params.actorId || '',
      deleted: false,
    },
    { merge: true },
  );
}

/**
 * Live hook for AdminLayout / AdminSettings / AdminGroupNav to enforce custom Admin permissions
 * on sub-Admin accounts while keeping regular full Admins and Super Admins 100% unrestricted.
 */
export function useCurrentAdminAccess() {
  const user = useSelector((s: RootState) => s.auth.user);
  const role = useSelector((s: RootState) => s.auth.role);
  const impersonation = useSelector((s: RootState) => s.auth.impersonation);
  const [customPerms, setCustomPerms] = useState<string[] | null>(null);

  useEffect(() => {
    if (!user?.id || role !== 'ADMIN' || impersonation) {
      setCustomPerms(null);
      return;
    }
    const firestore = getFirestoreInstance();
    if (!firestore) return;

    const unsub = onSnapshot(
      doc(firestore, 'settings', 'adminUserPermissions', 'users', user.id),
      (snap) => {
        if (snap.exists() && !snap.data()?.deleted && Array.isArray(snap.data()?.permissions)) {
          setCustomPerms(normalizeAdminPermissions(snap.data()!.permissions));
        } else if (Array.isArray(user.adminPermissions) && user.adminPermissions.length > 0) {
          setCustomPerms(normalizeAdminPermissions(user.adminPermissions));
        } else {
          setCustomPerms(null);
        }
      },
      () => {
        if (Array.isArray(user.adminPermissions) && user.adminPermissions.length > 0) {
          setCustomPerms(normalizeAdminPermissions(user.adminPermissions));
        } else {
          setCustomPerms(null);
        }
      },
    );
    return () => unsub();
  }, [user?.id, user?.adminPermissions, role, impersonation]);

  const isOfficialAffiliateOwner = isOfficialAffiliateAdminUser(role, user?.email, impersonation);
  const isResellerSubAdmin =
    role === 'ADMIN' &&
    !impersonation &&
    !isOfficialAffiliateOwner &&
    Boolean(user?.parentAdminId);
  const { data: ownSub } = useSubscription(isResellerSubAdmin ? user?.id ?? null : null);
  const planAdminTabs = ownSub?.plan?.allowedAdminTabs;

  const effectivePerms = useMemo(() => {
    if (role !== 'ADMIN' || impersonation) return null;
    if (isResellerSubAdmin) {
      if (customPerms) return normalizeResellerAdminPermissions(customPerms);
      if (Array.isArray(user?.adminPermissions) && user.adminPermissions.length > 0) {
        return normalizeResellerAdminPermissions(user.adminPermissions);
      }
      if (Array.isArray(planAdminTabs) && planAdminTabs.length > 0) {
        return normalizeResellerAdminPermissions(planAdminTabs);
      }
      return [...RESELLER_ADMIN_TAB_IDS];
    }
    if (customPerms) return customPerms;
    if (Array.isArray(user?.adminPermissions) && user.adminPermissions.length > 0) {
      return normalizeAdminPermissions(user.adminPermissions);
    }
    return null;
  }, [role, impersonation, isResellerSubAdmin, customPerms, user?.adminPermissions, planAdminTabs]);

  const canAccessAdmin = useCallback(
    (permId: string): boolean => {
      if (permId === 'affiliates') return isOfficialAffiliateOwner;
      if (isResellerSubAdmin && PLATFORM_ONLY_ADMIN_TAB_IDS.includes(permId)) return false;
      if (!effectivePerms) return true;
      const set = new Set(effectivePerms);
      if (permId === 'settings') {
        return set.has('settings') || ALL_ADMIN_SETTINGS_IDS.some((id) => set.has(id));
      }
      return set.has(permId);
    },
    [effectivePerms, isOfficialAffiliateOwner, isResellerSubAdmin],
  );

  const isPathAllowed = useCallback(
    (pathname: string, search = ''): boolean => {
      const clean = pathname.replace(/\/+$/, '') || '/admin/dashboard';
      if (clean === '/admin/affiliates' || clean.startsWith('/admin/affiliates/')) {
        return isOfficialAffiliateOwner;
      }
      if (!effectivePerms) return true;
      if (clean === '/admin' || clean === '/admin/dashboard') return canAccessAdmin('dashboard');
      if (clean === '/admin/tools' || clean === '/admin/ai-sales-agent') return canAccessAdmin('tools');
      if (clean === '/admin/users') return canAccessAdmin('users');
      if (clean.startsWith('/admin/business-assets')) return canAccessAdmin('business-assets');
      if (
        clean === '/admin/plans' ||
        clean === '/admin/payments-gateways' ||
        clean === '/admin/user-billing-settings'
      ) {
        return canAccessAdmin('plans');
      }
      if (clean === '/admin/conversations') return canAccessAdmin('conversations');
      if (clean === '/admin/analytics') return canAccessAdmin('analytics');
      if (clean === '/admin/support') return canAccessAdmin('support');
      if (
        clean === '/admin/funnels' ||
        clean === '/admin/funnels-websites' ||
        clean === '/admin/crm' ||
        clean === '/admin/leads' ||
        clean === '/admin/booking' ||
        clean === '/admin/products' ||
        clean === '/admin/templates' ||
        clean.startsWith('/admin/templates/') ||
        clean.startsWith('/admin/automation-templates')
      ) {
        return canAccessAdmin('admin-center');
      }
      if (clean === '/admin/domains') {
        return canAccessAdmin('admin-settings:domains') || canAccessAdmin('settings');
      }
      if (clean === '/admin/integrations' || clean === '/admin/email') {
        return canAccessAdmin('admin-settings:integrations') || canAccessAdmin('settings');
      }
      if (clean === '/admin/transactions' || clean === '/admin/billing') {
        return canAccessAdmin('admin-settings:transactions') || canAccessAdmin('settings');
      }
      if (clean === '/admin/ai-usage') {
        return canAccessAdmin('admin-settings:events') || canAccessAdmin('settings');
      }
      if (clean === '/admin/settings') {
        if (!canAccessAdmin('settings')) return false;
        const view = new URLSearchParams(search).get('view') || 'workspace';
        return canAccessAdmin(`admin-settings:${view}`);
      }
      return true;
    },
    [effectivePerms, canAccessAdmin, isOfficialAffiliateOwner],
  );

  const firstAllowedPath = useMemo((): string => {
    if (!effectivePerms) return '/admin/dashboard';
    for (const main of ADMIN_MAIN_TABS) {
      if (main.id === 'settings') {
        const firstSetting = ADMIN_SETTINGS_TABS.find((s) => effectivePerms.includes(s.id));
        if (firstSetting) return firstSetting.defaultPath;
      } else if (effectivePerms.includes(main.id)) {
        return main.defaultPath;
      }
    }
    return '/admin/support';
  }, [effectivePerms]);

  return {
    hasCustomRestrictions: Boolean(effectivePerms && !isFullAdminAccess(effectivePerms)),
    permissions: effectivePerms ?? ALL_ADMIN_TAB_IDS,
    canAccessAdmin,
    isPathAllowed,
    firstAllowedPath,
  };
}

/* ==========================================================================
   Admin-Scoped Registration Page Links (روابط صفحات التسجيل)
   ========================================================================== */

export type RegistrationAccountType = 'USER' | 'AGENCY' | 'ADMIN' | 'AFFILIATE';
export type RegistrationRoutePrefix = 'register' | 'signup';
export type RegistrationPlanBillingMode =
  | 'trial_grant_only'
  | 'payment_required'
  | 'complimentary';

export interface AdminRegistrationLink {
  id: string;
  ownerId: string;
  ownerName: string;
  brandName: string;
  brandLogoUrl: string;
  title: string;
  accountType: RegistrationAccountType;
  routePrefix: RegistrationRoutePrefix;
  targetRoute: string;
  maxAccounts: number;
  usedCount: number;
  active: boolean;
  applyFreeTrial: boolean;
  trialDays: number | null;
  initialCredits: number | null;
  assignedPlanId: string | null;
  assignedPlanName: string;
  officialPlanKey?: string | null;
  planBillingMode: RegistrationPlanBillingMode;
  userPermissions: string[];
  userTemplateId?: string | null;
  adminPermissions: string[];
  createdAt: string;
  updatedAt: string;
}

export function generateRegistrationLinkSlug(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += alphabet[bytes[i]! % alphabet.length];
  }
  return out;
}

export function sanitizeRegistrationLinkSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function buildRegistrationPageUrl(
  linkId: string,
  routePrefix: RegistrationRoutePrefix = 'register',
): string {
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://app.upklick.net';
  const cleanPrefix: RegistrationRoutePrefix =
    routePrefix === 'signup' ? 'signup' : 'register';
  return `${origin}/${cleanPrefix}/${encodeURIComponent(linkId)}`;
}

function normalizeRegistrationMaxAccounts(raw: unknown, fallback = 10): number {
  if (raw === 0 || raw === '0') return 0;
  if (raw === undefined || raw === null || raw === '') return fallback;
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  const truncated = Math.trunc(num);
  if (truncated <= 0) return 0;
  return Math.min(100000, truncated);
}

function parseRegistrationLinkDoc(
  id: string,
  data: Record<string, unknown>,
): AdminRegistrationLink {
  const rawType = String(data.accountType || 'USER').toUpperCase();
  const accountType: RegistrationAccountType =
    rawType === 'AGENCY'
      ? 'AGENCY'
      : rawType === 'ADMIN'
        ? 'ADMIN'
        : rawType === 'AFFILIATE'
          ? 'AFFILIATE'
          : 'USER';
  const maxAccounts = normalizeRegistrationMaxAccounts(data.maxAccounts, 10);
  const usedCount = Math.max(0, Math.trunc(Number(data.usedCount) || 0));
  const routePrefix: RegistrationRoutePrefix =
    data.routePrefix === 'signup' ? 'signup' : 'register';
  const rawTargetRoute = typeof data.targetRoute === 'string' ? data.targetRoute.trim() : '';
  const defaultTarget =
    accountType === 'ADMIN'
      ? '/admin/dashboard'
      : accountType === 'AFFILIATE'
        ? '/affiliate'
        : '/dashboard';
  const targetRoute =
    rawTargetRoute.startsWith('/') && !rawTargetRoute.startsWith('//')
      ? rawTargetRoute
      : defaultTarget;
  const rawTrialDays =
    data.trialDays === null || data.trialDays === undefined || data.trialDays === ''
      ? null
      : Number(data.trialDays);
  const trialDays =
    rawTrialDays !== null && Number.isFinite(rawTrialDays)
      ? Math.max(0, Math.min(365, Math.trunc(rawTrialDays)))
      : null;
  const rawInitialCredits =
    data.initialCredits === null || data.initialCredits === undefined || data.initialCredits === ''
      ? null
      : Number(data.initialCredits);
  const initialCredits =
    rawInitialCredits !== null && Number.isFinite(rawInitialCredits)
      ? Math.max(0, Math.min(10000000, Math.trunc(rawInitialCredits)))
      : null;
  const assignedPlanId =
    typeof data.assignedPlanId === 'string' && data.assignedPlanId.trim()
      ? data.assignedPlanId.trim()
      : null;
  const assignedPlanName =
    typeof data.assignedPlanName === 'string' ? data.assignedPlanName.trim() : '';
  const rawMode = String(data.planBillingMode || 'trial_grant_only').trim();
  const planBillingMode: RegistrationPlanBillingMode =
    rawMode === 'payment_required'
      ? 'payment_required'
      : rawMode === 'complimentary'
        ? 'complimentary'
        : 'trial_grant_only';

  return {
    id,
    ownerId: String(data.ownerId || ''),
    ownerName: String(data.ownerName || ''),
    brandName: String(data.brandName || 'Upklick'),
    brandLogoUrl: String(data.brandLogoUrl || '/upclick-logo.svg'),
    title: String(data.title || ''),
    accountType,
    routePrefix,
    targetRoute,
    maxAccounts,
    usedCount,
    active: data.active !== false,
    applyFreeTrial: data.applyFreeTrial !== false,
    trialDays,
    initialCredits,
    assignedPlanId,
    assignedPlanName,
    officialPlanKey:
      typeof data.officialPlanKey === 'string' && data.officialPlanKey.trim()
        ? data.officialPlanKey.trim()
        : null,
    planBillingMode,
    userPermissions: normalizeAgencyPermissions(data.userPermissions),
    userTemplateId: typeof data.userTemplateId === 'string' ? data.userTemplateId : null,
    adminPermissions: normalizeAdminPermissions(data.adminPermissions),
    createdAt: String(data.createdAt || ''),
    updatedAt: String(data.updatedAt || ''),
  };
}

export function useAdminRegistrationLinks(ownerId: string | null) {
  const hasDb = Boolean(getFirestoreInstance());
  const scopeKey = hasDb && ownerId ? ownerId : null;
  const [state, setState] = useState<{
    scope: string | null;
    links: AdminRegistrationLink[];
    error: string;
  }>({ scope: null, links: [], error: '' });

  useEffect(() => {
    const firestore = getFirestoreInstance();
    if (!firestore || !ownerId) return;

    const linksCol = collection(firestore, 'settings', 'adminRegistrationLinks', 'links');
    const q = query(linksCol, where('ownerId', '==', ownerId));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: AdminRegistrationLink[] = [];
        for (const docSnap of snap.docs) {
          const data = docSnap.data();
          if (!data || data.deleted) continue;
          if (data.ownerId !== ownerId) continue;
          list.push(parseRegistrationLinkDoc(docSnap.id, data));
        }
        list.sort((a, b) =>
          (b.createdAt || b.updatedAt || '').localeCompare(
            a.createdAt || a.updatedAt || '',
          ),
        );
        setState({ scope: ownerId, links: list, error: '' });
      },
      (err) => {
        setState((prev) => ({
          scope: ownerId,
          links: prev.scope === ownerId ? prev.links : [],
          error: formatError(err),
        }));
      },
    );

    return () => unsub();
  }, [ownerId]);

  const links = useMemo(
    () => (scopeKey && state.scope === scopeKey ? state.links : []),
    [scopeKey, state.scope, state.links],
  );
  const loading = Boolean(scopeKey && state.scope !== scopeKey);
  const error = scopeKey && state.scope === scopeKey ? state.error : '';

  return { links, loading, error };
}

export async function saveAdminRegistrationLink(params: {
  id?: string;
  customSlug?: string;
  ownerId: string;
  ownerName: string;
  brandName: string;
  brandLogoUrl?: string;
  title: string;
  accountType: RegistrationAccountType;
  routePrefix?: RegistrationRoutePrefix;
  targetRoute?: string;
  maxAccounts: number;
  existingUsedCount?: number;
  active: boolean;
  applyFreeTrial: boolean;
  trialDays?: number | null;
  initialCredits?: number | null;
  assignedPlanId?: string | null;
  assignedPlanName?: string;
  planBillingMode?: RegistrationPlanBillingMode;
  userPermissions: string[];
  userTemplateId?: string | null;
  adminPermissions: string[];
}): Promise<AdminRegistrationLink> {
  const firestore = getFirestoreInstance();
  if (!firestore) throw new Error('Database connection is unavailable.');
  if (!params.ownerId) throw new Error('Administrator identity is required.');

  const isUpdate = Boolean(params.id);
  const cleanedCustomSlug = !isUpdate && params.customSlug
    ? sanitizeRegistrationLinkSlug(params.customSlug)
    : '';
  if (!isUpdate && params.customSlug?.trim() && cleanedCustomSlug.length < 3) {
    throw new Error('Link slug must be at least 3 characters (letters, numbers, dashes, or underscores).');
  }
  const linkId = (params.id || cleanedCustomSlug || generateRegistrationLinkSlug()).trim();
  if (!/^[a-zA-Z0-9_-]{3,80}$/.test(linkId)) {
    throw new Error('Link slug must be between 3 and 64 characters using letters, numbers, dashes, or underscores.');
  }

  const linkDocRef = doc(firestore, 'settings', 'adminRegistrationLinks', 'links', linkId);
  if (!isUpdate) {
    const existingSnap = await getDoc(linkDocRef);
    if (existingSnap.exists() && !existingSnap.data()?.deleted) {
      throw new Error(`The registration link slug "${linkId}" is already in use. Please choose another slug.`);
    }
  }

  const now = new Date().toISOString();
  const maxAccounts = normalizeRegistrationMaxAccounts(params.maxAccounts, 0);
  const cleanUserPerms =
    params.accountType === 'AGENCY'
      ? normalizeAgencyPermissions(params.userPermissions)
      : [...ALL_AGENCY_TAB_IDS];
  const cleanAdminPerms =
    params.accountType === 'ADMIN'
      ? normalizeAdminPermissions(params.adminPermissions)
      : [...ALL_ADMIN_TAB_IDS];
  const routePrefix: RegistrationRoutePrefix =
    params.routePrefix === 'signup' ? 'signup' : 'register';
  const defaultTarget =
    params.accountType === 'ADMIN'
      ? '/admin/dashboard'
      : params.accountType === 'AFFILIATE'
        ? '/affiliate'
        : '/dashboard';
  const rawTarget = (params.targetRoute || '').trim();
  const targetRoute =
    rawTarget.startsWith('/') && !rawTarget.startsWith('//') ? rawTarget : defaultTarget;

  const supportsPlanBilling =
    params.accountType === 'USER' || params.accountType === 'ADMIN';
  const isAffiliateType = params.accountType === 'AFFILIATE';
  const assignedPlanId =
    (supportsPlanBilling || isAffiliateType) && params.assignedPlanId && params.assignedPlanId.trim()
      ? params.assignedPlanId.trim()
      : null;
  const assignedPlanName =
    (supportsPlanBilling || isAffiliateType) && assignedPlanId && params.assignedPlanName
      ? params.assignedPlanName.trim()
      : '';
  const planBillingMode: RegistrationPlanBillingMode = !supportsPlanBilling
    ? 'trial_grant_only'
    : params.planBillingMode === 'complimentary' && assignedPlanId
      ? 'complimentary'
      : params.planBillingMode === 'payment_required'
        ? 'payment_required'
        : 'trial_grant_only';
  const trialDays =
    supportsPlanBilling && params.trialDays !== null && params.trialDays !== undefined && Number.isFinite(Number(params.trialDays))
      ? Math.max(0, Math.min(365, Math.trunc(Number(params.trialDays))))
      : isAffiliateType
        ? 0
        : null;
  const initialCredits =
    supportsPlanBilling && params.initialCredits !== null && params.initialCredits !== undefined && Number.isFinite(Number(params.initialCredits))
      ? Math.max(0, Math.min(10000000, Math.trunc(Number(params.initialCredits))))
      : isAffiliateType
        ? 0
        : null;

  const payload: Record<string, unknown> = {
    id: linkId,
    ownerId: params.ownerId,
    ownerName: params.ownerName.trim() || 'Admin',
    brandName: params.brandName.trim() || 'Upklick',
    brandLogoUrl: params.brandLogoUrl?.trim() || '/upclick-logo.svg',
    title: params.title.trim(),
    accountType: params.accountType,
    routePrefix,
    targetRoute,
    maxAccounts,
    active: Boolean(params.active),
    applyFreeTrial: supportsPlanBilling ? Boolean(params.applyFreeTrial) : false,
    trialDays,
    initialCredits,
    assignedPlanId,
    assignedPlanName,
    planBillingMode,
    userPermissions: cleanUserPerms,
    userTemplateId: params.accountType === 'AGENCY' ? (params.userTemplateId ?? null) : null,
    adminPermissions: cleanAdminPerms,
    updatedAt: now,
    deleted: false,
  };

  if (!isUpdate) {
    payload.usedCount = 0;
    payload.createdAt = now;
  }

  await setDoc(linkDocRef, payload, { merge: true });

  return parseRegistrationLinkDoc(linkId, {
    ...payload,
    usedCount: isUpdate ? (params.existingUsedCount ?? 0) : 0,
    createdAt: (payload.createdAt as string) || now,
  });
}

export async function toggleAdminRegistrationLinkStatus(params: {
  linkId: string;
  ownerId: string;
  active: boolean;
}): Promise<void> {
  const firestore = getFirestoreInstance();
  if (!firestore) return;
  await setDoc(
    doc(firestore, 'settings', 'adminRegistrationLinks', 'links', params.linkId),
    {
      ownerId: params.ownerId,
      active: params.active,
      updatedAt: new Date().toISOString(),
    },
    { merge: true },
  );
}

export async function deleteAdminRegistrationLink(
  linkId: string,
  ownerId: string,
): Promise<void> {
  const firestore = getFirestoreInstance();
  if (!firestore) return;
  const ref = doc(firestore, 'settings', 'adminRegistrationLinks', 'links', linkId);
  await deleteDoc(ref).catch(() =>
    setDoc(
      ref,
      {
        ownerId,
        active: false,
        deleted: true,
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    ),
  );
}

export function usePublicRegistrationLink(linkId: string | undefined) {
  const cleanId = (linkId || '').trim();
  const [state, setState] = useState<{
    id: string;
    link: AdminRegistrationLink | null;
    notFound: boolean;
    loading: boolean;
    error: string;
  }>({
    id: cleanId,
    link: null,
    notFound: !cleanId,
    loading: Boolean(cleanId),
    error: '',
  });

  useEffect(() => {
    if (!cleanId || cleanId.includes('/')) {
      setState({
        id: cleanId,
        link: null,
        notFound: true,
        loading: false,
        error: '',
      });
      return;
    }
    const firestore = getFirestoreInstance();
    if (!firestore) {
      setState({
        id: cleanId,
        link: null,
        notFound: false,
        loading: false,
        error: 'Service unavailable.',
      });
      return;
    }

    setState((prev) => ({
      id: cleanId,
      link: prev.id === cleanId ? prev.link : null,
      notFound: false,
      loading: prev.id !== cleanId || !prev.link,
      error: '',
    }));

    const unsub = onSnapshot(
      doc(firestore, 'settings', 'adminRegistrationLinks', 'links', cleanId),
      (snap) => {
        if (!snap.exists() || snap.data()?.deleted) {
          setState({
            id: cleanId,
            link: null,
            notFound: true,
            loading: false,
            error: '',
          });
          return;
        }
        setState({
          id: cleanId,
          link: parseRegistrationLinkDoc(snap.id, snap.data()!),
          notFound: false,
          loading: false,
          error: '',
        });
      },
      (err) => {
        setState({
          id: cleanId,
          link: null,
          notFound: false,
          loading: false,
          error: formatError(err),
        });
      },
    );

    return () => unsub();
  }, [cleanId]);

  return state;
}

export interface RegisterFromLinkResult {
  id: string;
  role: 'USER' | 'ADMIN' | 'AFFILIATE';
  accountType?: 'agency';
  affiliateStatus?: 'pending' | 'active';
  refCode?: string;
  requiresApproval?: boolean;
  setupRequestCreated?: boolean;
  selectedSubAccountsTier?: number;
  businessSetupPackage?: boolean;
  tenantId?: string;
  planAssigned?: boolean;
  planBillingMode?: RegistrationPlanBillingMode;
  requiresCheckout?: boolean;
  checkoutPlanId?: string | null;
  targetRoute?: string;
  session: StoredAuth;
}

export async function registerAccountViaLink(params: {
  linkId: string;
  name: string;
  email: string;
  password: string;
  language: string;
  requestId: string;
  refCode?: string;
  businessName?: string;
  phone?: string;
  selectedSubAccountsTier?: number;
  businessNiche?: string;
  setupCallNotes?: string;
  promotionChannel?: string;
  promotionPlan?: string;
}): Promise<RegisterFromLinkResult> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanName = params.name.trim();
  const res = await firebaseBackend.callBackend<{
    id: string;
    role: 'USER' | 'ADMIN' | 'AFFILIATE';
    accountType?: 'agency';
    affiliateStatus?: 'pending' | 'active';
    refCode?: string;
    requiresApproval?: boolean;
    setupRequestCreated?: boolean;
    selectedSubAccountsTier?: number;
    businessSetupPackage?: boolean;
    tenantId?: string;
    planAssigned?: boolean;
    planBillingMode?: RegistrationPlanBillingMode;
    requiresCheckout?: boolean;
    checkoutPlanId?: string | null;
    targetRoute?: string;
  }>('registerFromAdminLink', {
    linkId: params.linkId.trim(),
    name: cleanName,
    email: cleanEmail,
    password: params.password,
    language: params.language,
    requestId: params.requestId,
    ...(params.refCode ? { refCode: params.refCode } : {}),
    ...(params.businessName ? { businessName: params.businessName.trim() } : {}),
    ...(params.phone ? { phone: params.phone.trim() } : {}),
    ...(params.selectedSubAccountsTier ? { selectedSubAccountsTier: params.selectedSubAccountsTier } : {}),
    ...(params.businessNiche ? { businessNiche: params.businessNiche.trim() } : {}),
    ...(params.setupCallNotes ? { setupCallNotes: params.setupCallNotes.trim() } : {}),
    ...(params.promotionChannel ? { promotionChannel: params.promotionChannel.trim() } : {}),
    ...(params.promotionPlan ? { promotionPlan: params.promotionPlan.trim() } : {}),
  });

  const session = await login(cleanEmail, params.password);
  return {
    ...res,
    session,
  };
}

/* ==========================================================================
   Professional Sub-Accounts CSV Export (UTF-8 BOM + Injection-Safe)
   ========================================================================== */

export interface ExportSubAccountRow {
  name: string;
  email: string;
  roleLabel: string;
  planLabel: string;
  expiryLabel: string;
  statusLabel: string;
  creditsLabel: string;
  permissionsLabel: string;
  createdLabel: string;
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  const safe = /^[=+@\-\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportSubAccountsToCsv(
  rows: ExportSubAccountRow[],
  lang: string,
): void {
  const headers = [
    t4(lang, {
      en: 'Full Name',
      ar: 'الاسم الكامل',
      nl: 'Volledige naam',
      de: 'Vollständiger Name',
    }),
    t4(lang, {
      en: 'Email',
      ar: 'البريد الإلكتروني',
      nl: 'E-mailadres',
      de: 'E-Mail-Adresse',
    }),
    t4(lang, {
      en: 'Account Role',
      ar: 'نوع الحساب / الدور',
      nl: 'Accountrol',
      de: 'Kontorolle',
    }),
    t4(lang, {
      en: 'Plan',
      ar: 'الباقة',
      nl: 'Pakket',
      de: 'Tarif',
    }),
    t4(lang, {
      en: 'Package Expiration',
      ar: 'انتهاء الباقة',
      nl: 'Pakketvervaldatum',
      de: 'Paketablauf',
    }),
    t4(lang, {
      en: 'Status',
      ar: 'حالة الحساب',
      nl: 'Status',
      de: 'Status',
    }),
    t4(lang, {
      en: 'Available Credits',
      ar: 'الأرصدة المتاحة',
      nl: 'Beschikbare credits',
      de: 'Verfügbare Credits',
    }),
    t4(lang, {
      en: 'Permissions',
      ar: 'الصلاحيات',
      nl: 'Rechten',
      de: 'Berechtigungen',
    }),
    t4(lang, {
      en: 'Created Date',
      ar: 'تاريخ الإنشاء',
      nl: 'Aanmaakdatum',
      de: 'Erstellungsdatum',
    }),
  ];

  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) =>
      [
        r.name,
        r.email,
        r.roleLabel,
        r.planLabel,
        r.expiryLabel,
        r.statusLabel,
        r.creditsLabel,
        r.permissionsLabel,
        r.createdLabel,
      ]
        .map(escapeCsvCell)
        .join(','),
    ),
  ];

  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `sub-accounts-${dateStamp}.csv`;
  const blob = new Blob(['\uFEFF', lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}
