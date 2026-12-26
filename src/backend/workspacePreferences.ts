import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, primaryDb, storage, backendError } from './firebase';
import { store, type RootState } from '../store';
import { updateUserProfile } from '../store/slices/authSlice';
import { isPlatformTeamRole } from '../router/platformAccess';
import { getPhoenixBrand } from './phoenixBrand';
import {
  isPreviewLoaderPath,
  primePreloaderLogoThumbnail,
  readActiveBootAuthScope,
  sanitizeBrandCachesForScope,
  writePreloaderBrand,
} from '../branding/preloaderBrand';
import {
  DEFAULT_SIDEBAR_SURFACE_DARK,
  DEFAULT_SIDEBAR_SURFACE_LIGHT,
  resolveThemePaletteWithBrightness,
  sanitizeSidebarSurfaceDark,
  sanitizeSidebarSurfaceLight,
  type SidebarSurfaceDark,
  type SidebarSurfaceLight,
} from '../branding/workspaceTheme';
import { isCurrencyCode } from '../utils/currency';
import { isSupportedLocale, normalizeLocale, type SupportedLocale } from '../i18n/initialLocale';
import { readCompactImageDataUrl } from '../utils/compactImage';

export const DEFAULT_BRAND_NAME = 'Upklick';
export const DEFAULT_BRAND_LOGO_URL = '/upclick-logo.svg';
export const DEFAULT_SUPPORT_EMAIL = 'support@upclick.app';

export const workspaceThemes = {
  violet: 'Violet Indigo',
} as const;

export type WorkspacePreferences = {
  name: string;
  logoUrl: string;
  logoSize?: number;
  theme: keyof typeof workspaceThemes;
  themeBrightness?: number;
  sidebarSurfaceLight: SidebarSurfaceLight;
  sidebarSurfaceDark: SidebarSurfaceDark;
  language: SupportedLocale;
  currency: string;
  mode: 'light' | 'dark' | 'system';
  timezone: string;
  supportEmail: string;
  dateFormat?: string;
  themeSource?: 'workspace' | 'phoenix';
};

export const DEFAULT_LOGO_SIZE = 100;
export const MIN_LOGO_SIZE = 60;
export const MAX_LOGO_SIZE = 160;
export const MIN_THEME_BRIGHTNESS = -40;
export const MAX_THEME_BRIGHTNESS = 40;

export function clampLogoSize(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : DEFAULT_LOGO_SIZE;
  if (!Number.isFinite(num)) return DEFAULT_LOGO_SIZE;
  return Math.min(MAX_LOGO_SIZE, Math.max(MIN_LOGO_SIZE, Math.round(num)));
}

export function clampThemeBrightness(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : 0;
  if (!Number.isFinite(num)) return 0;
  return Math.min(MAX_THEME_BRIGHTNESS, Math.max(MIN_THEME_BRIGHTNESS, Math.round(num)));
}

export const preferenceDefaults: WorkspacePreferences = {
  name: DEFAULT_BRAND_NAME,
  logoUrl: DEFAULT_BRAND_LOGO_URL,
  logoSize: DEFAULT_LOGO_SIZE,
  theme: 'violet',
  themeBrightness: 0,
  sidebarSurfaceLight: DEFAULT_SIDEBAR_SURFACE_LIGHT,
  sidebarSurfaceDark: DEFAULT_SIDEBAR_SURFACE_DARK,
  language: 'ar',
  currency: 'USD',
  mode: 'light',
  timezone: 'UTC',
  supportEmail: DEFAULT_SUPPORT_EMAIL,
};

function stripLogoUrlHash(url: string): string {
  const trimmed = url.trim();
  if (/^data:/i.test(trimmed)) return trimmed;
  return trimmed.split('#')[0].trim();
}

export function sanitizeWorkspacePreferences(
  raw: unknown,
  fallbackEmail?: string
): WorkspacePreferences {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawName = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : DEFAULT_BRAND_NAME;
  const rawEmail =
    typeof obj.supportEmail === 'string' && obj.supportEmail.trim()
      ? obj.supportEmail.trim()
      : fallbackEmail?.trim() || DEFAULT_SUPPORT_EMAIL;
  const rawLogo = typeof obj.logoUrl === 'string' ? stripLogoUrlHash(obj.logoUrl) : DEFAULT_BRAND_LOGO_URL;
  const validLogo =
    rawLogo && (/^https?:\/\//i.test(rawLogo) || /^\/(?!\/)/.test(rawLogo) || /^data:image\//i.test(rawLogo))
      ? rawLogo
      : DEFAULT_BRAND_LOGO_URL;
  // Lock workspace theme family to Violet Indigo while safely migrating legacy persisted values.
  const rawTheme: WorkspacePreferences['theme'] = 'violet';
  const rawBrightness = clampThemeBrightness(obj.themeBrightness);
  const rawSidebarLight = sanitizeSidebarSurfaceLight(obj.sidebarSurfaceLight);
  const rawSidebarDark = sanitizeSidebarSurfaceDark(obj.sidebarSurfaceDark);
  const rawLogoSize = clampLogoSize(obj.logoSize);
  const rawLang: SupportedLocale = isSupportedLocale(obj.language) ? obj.language : 'ar';
  const rawMode: 'light' | 'dark' | 'system' =
    obj.mode === 'light' || obj.mode === 'dark' || obj.mode === 'system' ? obj.mode : 'light';
  const rawCurr = isCurrencyCode(obj.currency) ? obj.currency : preferenceDefaults.currency;
  const rawTz = validTimezone(obj.timezone) ? obj.timezone : preferenceDefaults.timezone;

  return {
    name: /^upclick$/i.test(rawName) ? DEFAULT_BRAND_NAME : rawName,
    logoUrl: validLogo,
    logoSize: rawLogoSize,
    theme: rawTheme,
    themeBrightness: rawBrightness,
    sidebarSurfaceLight: rawSidebarLight,
    sidebarSurfaceDark: rawSidebarDark,
    language: rawLang,
    currency: rawCurr,
    mode: rawMode,
    timezone: rawTz,
    supportEmail: rawEmail,
    ...(typeof obj.dateFormat === 'string' && { dateFormat: obj.dateFormat }),
    ...((obj.themeSource === 'workspace' || obj.themeSource === 'phoenix') && { themeSource: obj.themeSource }),
  };
}

const WORKSPACE_APPEARANCE_ACTIVE_KEY = 'gos.ws.appearance.active.v1';
const WORKSPACE_APPEARANCE_SCOPE_PREFIX = 'gos.ws.appearance.v1:';
const WORKSPACE_BOOT_PATH_RE = /^\/(dashboard|admin|crm|contacts|funnels|websites|forms|domains|media-storage|onboarding|settings|auth\/phoenix|portal)(\/|$)/i;
const MAX_CACHED_LOGO_CHARS = 240_000;
const healedPoisonedDocs = new Set<string>();

function isLeakedTstyBrandName(name?: string | null): boolean {
  return /^(tsty|testy)$/i.test((name || '').trim());
}

function stripLeakedBrandIdentity(prefs: WorkspacePreferences): WorkspacePreferences {
  return {
    ...prefs,
    name: DEFAULT_BRAND_NAME,
    logoUrl: DEFAULT_BRAND_LOGO_URL,
  };
}

function identityOwnsTsty(context: {
  ownerUid?: string;
  brandVerifiedOwnerUid?: unknown;
  userName?: string;
  userEmail?: string;
  profileTenantName?: string;
  phoenixBrandName?: string;
}): boolean {
  const ownerUid = (context.ownerUid || '').trim();
  if (ownerUid && typeof context.brandVerifiedOwnerUid === 'string' && context.brandVerifiedOwnerUid === ownerUid) {
    return true;
  }
  if (isLeakedTstyBrandName(context.phoenixBrandName)) {
    return true;
  }
  const combined = [context.userName, context.userEmail, context.profileTenantName]
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .join(' ');
  return /\b(tsty|testy)\b/i.test(combined);
}

function workspaceAppearanceScopeKey(uid: string, tenantId: string): string {
  return `${WORKSPACE_APPEARANCE_SCOPE_PREFIX}${uid}:${tenantId}`;
}

export function writeCachedWorkspacePreferences(
  uid: string,
  tenantId: string,
  values: WorkspacePreferences | null,
  personal?: PersonalPreferences,
  brandVerifiedOwnerUid?: string,
): void {
  if (typeof window === 'undefined' || !uid) return;
  if (isPreviewLoaderPath() || /^\/super-admin(\/|$)/i.test(window.location.pathname)) return;
  try {
    const scopeKey = workspaceAppearanceScopeKey(uid, tenantId);
    if (!values) {
      window.localStorage.removeItem(scopeKey);
      const rawActive = window.localStorage.getItem(WORKSPACE_APPEARANCE_ACTIVE_KEY);
      if (rawActive) {
        const parsed = JSON.parse(rawActive) as { uid?: string; tenantId?: string } | null;
        if (parsed?.uid === uid && (!tenantId || parsed.tenantId === tenantId)) {
          window.localStorage.removeItem(WORKSPACE_APPEARANCE_ACTIVE_KEY);
        }
      }
      return;
    }
    let effectivePersonal = personal;
    if (effectivePersonal === undefined) {
      try {
        const existingRaw = window.localStorage.getItem(scopeKey);
        const existingParsed = existingRaw ? (JSON.parse(existingRaw) as { personal?: Record<string, unknown> } | null) : null;
        if (existingParsed?.personal && typeof existingParsed.personal === 'object') {
          effectivePersonal = readPersonal(existingParsed.personal);
        }
      } catch {
        /* ignore */
      }
    }
    const safeValues: WorkspacePreferences =
      values.logoUrl && values.logoUrl.length > MAX_CACHED_LOGO_CHARS
        ? { ...values, logoUrl: DEFAULT_BRAND_LOGO_URL }
        : values;
    const payload = JSON.stringify({
      uid,
      tenantId,
      values: safeValues,
      ...(brandVerifiedOwnerUid ? { brandVerifiedOwnerUid } : {}),
      ...(effectivePersonal && Object.keys(effectivePersonal).length ? { personal: effectivePersonal } : {}),
      updatedAt: Date.now(),
    });
    window.localStorage.setItem(scopeKey, payload);
    window.localStorage.setItem(WORKSPACE_APPEARANCE_ACTIVE_KEY, payload);
  } catch {
    /* ignore restricted storage or quota errors */
  }
}

export function clearCachedWorkspacePreferences(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(WORKSPACE_APPEARANCE_ACTIVE_KEY);
  } catch {
    /* ignore restricted storage */
  }
}

export function readCachedWorkspacePreferences(
  uid: string,
  tenantId: string,
  role?: string | null,
  impersonating = false,
): { workspace: WorkspacePreferences | null; personal: PersonalPreferences } | null {
  if (typeof window === 'undefined') return null;
  if (isPreviewLoaderPath() || /^\/super-admin(\/|$)/i.test(window.location.pathname)) return null;
  if (isPlatformTeamRole(role ?? undefined) && !impersonating) return null;
  const bootScope = readActiveBootAuthScope();
  const effectiveUid = (uid || bootScope.activeUid).trim();
  sanitizeBrandCachesForScope(effectiveUid, bootScope.inheritedOwnerUid);
  if (!effectiveUid) return null;
  const authUser = store.getState().auth.user;
  const scopedPhoenix = getPhoenixBrand();
  const sanitizeCached = (rawValues: unknown, verifiedOwnerUid?: unknown) => {
    const parsedValues = sanitizeWorkspacePreferences(rawValues);
    if (
      isLeakedTstyBrandName(parsedValues.name) &&
      !identityOwnsTsty({
        ownerUid: effectiveUid,
        brandVerifiedOwnerUid: verifiedOwnerUid,
        userName: authUser?.id === effectiveUid ? authUser.name : '',
        userEmail: authUser?.id === effectiveUid ? authUser.email : '',
        phoenixBrandName: scopedPhoenix?.uid === effectiveUid ? scopedPhoenix.brand.name : '',
      })
    ) {
      return stripLeakedBrandIdentity(parsedValues);
    }
    return parsedValues;
  };
  try {
    if (uid) {
      const scopedRaw = window.localStorage.getItem(workspaceAppearanceScopeKey(uid, tenantId));
      if (scopedRaw) {
        const parsed = JSON.parse(scopedRaw) as {
          values?: unknown;
          personal?: Record<string, unknown>;
          brandVerifiedOwnerUid?: unknown;
        } | null;
        if (parsed?.values && typeof parsed.values === 'object') {
          return {
            workspace: sanitizeCached(parsed.values, parsed.brandVerifiedOwnerUid),
            personal: readPersonal(parsed.personal),
          };
        }
      }
      const activeRaw = window.localStorage.getItem(WORKSPACE_APPEARANCE_ACTIVE_KEY);
      if (activeRaw) {
        const parsed = JSON.parse(activeRaw) as {
          uid?: string;
          tenantId?: string;
          values?: unknown;
          personal?: Record<string, unknown>;
          brandVerifiedOwnerUid?: unknown;
        } | null;
        if (parsed?.uid === uid && (!tenantId || !parsed.tenantId || parsed.tenantId === tenantId) && parsed.values) {
          return {
            workspace: sanitizeCached(parsed.values, parsed.brandVerifiedOwnerUid),
            personal: readPersonal(parsed.personal),
          };
        }
      }
      return null;
    }

    if (!WORKSPACE_BOOT_PATH_RE.test(window.location.pathname)) return null;
    const activeRaw = window.localStorage.getItem(WORKSPACE_APPEARANCE_ACTIVE_KEY);
    if (!activeRaw) return null;
    const parsed = JSON.parse(activeRaw) as {
      uid?: string;
      values?: unknown;
      personal?: Record<string, unknown>;
      brandVerifiedOwnerUid?: unknown;
    } | null;
    if (!parsed || parsed.uid !== effectiveUid || !parsed.values || typeof parsed.values !== 'object') return null;
    return {
      workspace: sanitizeCached(parsed.values, parsed.brandVerifiedOwnerUid),
      personal: readPersonal(parsed.personal),
    };
  } catch {
    return null;
  }
}

export function isDefaultBrandLogo(url?: string | null): boolean {
  if (!url) return true;
  const trimmed = stripLogoUrlHash(url).split('?')[0]!.trim().toLowerCase();
  return !trimmed || trimmed === '/upclick-logo.svg' || trimmed === '/upclick-mark.svg' || trimmed.endsWith('/upclick-logo.svg') || trimmed.endsWith('/upclick-mark.svg');
}

export type PersonalPreferences = {
  [K in 'language' | 'currency' | 'timezone' | 'mode' | 'dateFormat' | 'sidebarSurfaceLight' | 'sidebarSurfaceDark']?: NonNullable<WorkspacePreferences[K]> | null;
};

export const inheritWorkspacePreferences = {
  language: null,
  currency: null,
  timezone: null,
  mode: null,
  dateFormat: null,
  sidebarSurfaceLight: null,
  sidebarSurfaceDark: null,
} satisfies PersonalPreferences;

function validTimezone(value: unknown): value is string {
  if (typeof value !== 'string' || !value) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function readPersonal(data?: Record<string, unknown>): PersonalPreferences {
  if (!data) return {};
  const { language, currency, mode, timezone, dateFormat, sidebarSurfaceLight, sidebarSurfaceDark } = data;
  return {
    ...(isSupportedLocale(language) || language === null ? { language } : {}),
    ...((typeof currency === 'string' && /^[A-Z]{3}$/.test(currency)) || currency === null ? { currency } : {}),
    ...(mode === 'system' || mode === 'dark' || mode === 'light' || mode === null ? { mode } : {}),
    ...(validTimezone(timezone) || timezone === null ? { timezone } : {}),
    ...(typeof dateFormat === 'string' || dateFormat === null ? { dateFormat } : {}),
    ...(sidebarSurfaceLight === 'white' || sidebarSurfaceLight === 'blue' || sidebarSurfaceLight === 'slate' || sidebarSurfaceLight === null
      ? { sidebarSurfaceLight }
      : {}),
    ...(sidebarSurfaceDark === 'navy' || sidebarSurfaceDark === 'black' || sidebarSurfaceDark === 'charcoal' || sidebarSurfaceDark === 'white' || sidebarSurfaceDark === null
      ? { sidebarSurfaceDark }
      : {}),
  };
}

export function personalPreferencesRef(uid: string) {
  return doc(db, 'users', uid, 'preferences', 'dashboard');
}

export function profileSettingsRef(tenantId: string, uid: string, workspaceDb = db) {
  return doc(workspaceDb, 'tenants', tenantId, 'workspaceState', encodeURIComponent(['gos-settings-v1', tenantId, uid].join(':')));
}

export async function savePersonalPreferences(uid: string, patch: PersonalPreferences) {
  if (!auth.currentUser) throw new Error('Sign in to change your preferences.');
  if (auth.currentUser.uid !== uid) {
    if (!store.getState().auth.impersonation) throw new Error('Sign in to change your preferences.');
    await setDoc(doc(db, 'settings', `personalPreferences_${uid}`), { ...patch, updatedAt: new Date().toISOString(), updatedBy: auth.currentUser.uid }, { merge: true });
    return;
  }
  try {
    await setDoc(personalPreferencesRef(uid), patch, { merge: true });
  } catch {
    await setDoc(doc(db, 'settings', `personalPreferences_${uid}`), { ...patch, updatedAt: new Date().toISOString(), updatedBy: auth.currentUser.uid }, { merge: true });
  }
}

export async function saveWorkspacePreferences(tenantId: string, values: WorkspacePreferences, publishPlatform: boolean, personalPatch: PersonalPreferences, _publishPublicSite = publishPlatform) {
  const uid = auth.currentUser?.uid;
  if (!uid || !tenantId) throw new Error('Sign in to change workspace settings.');
  const activeRole = store.getState().auth.role;
  const shouldPublishAgencyBrand = Boolean(publishPlatform && activeRole === 'ADMIN');
  const safeValues: WorkspacePreferences = {
    ...values,
    theme: 'violet',
    themeBrightness: clampThemeBrightness(values.themeBrightness),
  };
  const batch = writeBatch(db);
  const record = { values: safeValues, brandVerifiedOwnerUid: uid, updatedAt: serverTimestamp(), updatedBy: uid };
  batch.set(doc(db, 'tenants', tenantId, 'preferences', 'general'), record);
  if (shouldPublishAgencyBrand) {
    // Preserve the agency projection strictly for linked client sub-account workspaces.
    batch.set(doc(db, 'dashboardBrands', uid), record);
  }
  await batch.commit();
  let mergedPersonal: PersonalPreferences | undefined;
  if (Object.keys(personalPatch).length && typeof window !== 'undefined') {
    try {
      const existingRaw = window.localStorage.getItem(workspaceAppearanceScopeKey(uid, tenantId));
      const existingParsed = existingRaw ? (JSON.parse(existingRaw) as { personal?: Record<string, unknown> } | null) : null;
      const base = existingParsed?.personal ? readPersonal(existingParsed.personal) : {};
      mergedPersonal = readPersonal({ ...base, ...personalPatch });
    } catch {
      mergedPersonal = readPersonal(personalPatch as Record<string, unknown>);
    }
  }
  writeCachedWorkspacePreferences(uid, tenantId, safeValues, mergedPersonal, uid);
  if (!isPlatformTeamRole(activeRole ?? undefined) || store.getState().auth.impersonation) {
    const scopedPhoenix = getPhoenixBrand();
    const brightness = clampThemeBrightness(safeValues.themeBrightness);
    const logoSize = clampLogoSize(safeValues.logoSize);
    const pal = resolveThemePaletteWithBrightness('violet', brightness);
    const customLogo = !isDefaultBrandLogo(safeValues.logoUrl) ? safeValues.logoUrl : (scopedPhoenix?.logo || '');
    const resolvedName =
      safeValues.name && safeValues.name !== DEFAULT_BRAND_NAME
        ? safeValues.name
        : (scopedPhoenix?.brand.name?.trim() || DEFAULT_BRAND_NAME);
    writePreloaderBrand({
      uid,
      tenantId,
      name: resolvedName,
      logo: customLogo,
      logoSize,
      primary: pal.primary,
      hover: pal.hover,
      accent: pal.accent,
      soft: pal.soft,
      darkBg: pal.darkBg,
      theme: 'violet',
      themeBrightness: brightness,
      sidebarSurfaceLight: safeValues.sidebarSurfaceLight,
      sidebarSurfaceDark: safeValues.sidebarSurfaceDark,
      mode: safeValues.mode,
    });
  }
  if (Object.keys(personalPatch).length) {
    await setDoc(personalPreferencesRef(uid), personalPatch, { merge: true }).catch(() => {});
  }
}

export function useWorkspacePreferenceState() {
  const { tenant, user, impersonation, role } = useSelector((s: RootState) => s.auth);
  const tenantId = tenant?.id ?? '';
  const uid = user?.id ?? '';
  const adminUid = impersonation?.user.id ?? '';
  const isPlatformView = isPlatformTeamRole(role ?? undefined) && !impersonation;
  const scope = JSON.stringify([tenantId, uid, adminUid, role]);
  const [publicState, setPublicState] = useState<{ values: WorkspacePreferences | null; sync: string }>({
    values: null,
    sync: '',
  });
  const [account, setAccount] = useState(() => {
    const cached = readCachedWorkspacePreferences(uid, tenantId, role, Boolean(impersonation));
    return {
      scope: uid ? scope : '',
      workspace: cached?.workspace ?? null,
      personal: cached?.personal ?? ({} as PersonalPreferences),
      loading: true,
      error: '',
    };
  });

  useEffect(() => onSnapshot(doc(primaryDb, 'settings', 'publicAppearance'), snapshot => {
    const data = snapshot.data();
    const raw = data?.values;
    let values = raw ? sanitizeWorkspacePreferences(raw) : null;
    if (values && isLeakedTstyBrandName(values.name) && !data?.brandVerifiedOwnerUid) {
      values = stripLeakedBrandIdentity(values);
    }
    const rev = raw && typeof raw === 'object' && typeof (raw as Record<string, unknown>).logoUrl === 'string'
      ? ((raw as Record<string, unknown>).logoUrl as string).split('#')[1] ?? ''
      : '';
    const sync = values ? `${rev}:${JSON.stringify(values)}` : '';
    setPublicState({ values, sync });
  }, error => console.warn('Public appearance could not be loaded', backendError(error))), []);

  useEffect(() => {
    if (!uid) return;
    if (isPlatformView) {
      sanitizeBrandCachesForScope(uid);
      clearCachedWorkspacePreferences();
      let active = true;
      // Self-heal any poisoned `dashboardBrands/{superAdminUid}` created by earlier auto-save leak.
      if (auth.currentUser?.uid === uid && !healedPoisonedDocs.has(`sa-brand:${uid}`)) {
        void getDoc(doc(primaryDb, 'dashboardBrands', uid))
          .then(snap => {
            if (!snap.exists()) return;
            const rawVals = snap.data()?.values;
            const parsed = rawVals ? sanitizeWorkspacePreferences(rawVals) : null;
            if (parsed && isLeakedTstyBrandName(parsed.name) && snap.data()?.brandVerifiedOwnerUid !== uid) {
              healedPoisonedDocs.add(`sa-brand:${uid}`);
              void setDoc(doc(primaryDb, 'dashboardBrands', uid), {
                values: stripLeakedBrandIdentity(parsed),
                brandVerifiedOwnerUid: uid,
                updatedAt: serverTimestamp(),
                updatedBy: uid,
              });
            }
          })
          .catch(() => {});
      }
      const stopPersonal = onSnapshot(
        personalPreferencesRef(uid),
        snapshot => {
          if (!active) return;
          setAccount({ scope, workspace: null, personal: readPersonal(snapshot.data()), loading: false, error: '' });
        },
        () => {
          if (!active) return;
          setAccount({ scope, workspace: null, personal: {}, loading: false, error: '' });
        },
      );
      return () => {
        active = false;
        stopPersonal();
      };
    }

    const initialCached = readCachedWorkspacePreferences(uid, tenantId, role, Boolean(impersonation));
    if (initialCached) {
      setAccount(prev =>
        prev.scope === scope && prev.workspace
          ? prev
          : {
              scope,
              workspace: initialCached.workspace,
              personal: initialCached.personal,
              loading: true,
              error: '',
            },
      );
    }
    if (!tenantId) {
      let active = true;
      const stopPersonal = onSnapshot(
        personalPreferencesRef(uid),
        snapshot => {
          if (!active) return;
          setAccount({ scope, workspace: null, personal: readPersonal(snapshot.data()), loading: false, error: '' });
        },
        () => {
          if (!active) return;
          setAccount({ scope, workspace: null, personal: {}, loading: false, error: '' });
        }
      );
      return () => {
        active = false;
        stopPersonal();
      };
    }
    const workspaceDb = db;
    let active = true;
    let rawTenantRecord: Record<string, unknown> | undefined;
    let rawOwnBrandRecord: Record<string, unknown> | undefined;
    let rawParentBrandRecord: Record<string, unknown> | undefined;
    let profileData: Record<string, unknown> | undefined;
    let parentOwnerMeta: { name?: string; email?: string; tenantName?: string; phoenixBrandName?: string; isSuperAdmin?: boolean } = {};
    const inheritsProvider = role === 'USER';
    let legacy: PersonalPreferences = {};
    let personal: PersonalPreferences = {};
    let error = '';
    const pending = new Set(['tenant', 'self', 'profile', 'personal']);
    let parentId: string | undefined;
    let legacyTenant: string | undefined;
    let stopParent = () => {};
    let stopLegacy = () => {};

    const resolveSanitizedBrand = (
      record: Record<string, unknown> | undefined,
      ownerUid: string,
      isParentSource = false,
    ): { values: WorkspacePreferences | null; wasPoisoned: boolean } => {
      const rawValues = record?.values;
      if (!rawValues || typeof rawValues !== 'object') return { values: null, wasPoisoned: false };
      if (isParentSource && parentOwnerMeta.isSuperAdmin) return { values: null, wasPoisoned: false };
      const parsed = sanitizeWorkspacePreferences(rawValues);
      if (!isLeakedTstyBrandName(parsed.name)) return { values: parsed, wasPoisoned: false };
      const scopedPhoenix = getPhoenixBrand();
      const ownsTsty = isParentSource
        ? identityOwnsTsty({
            ownerUid,
            brandVerifiedOwnerUid: record?.brandVerifiedOwnerUid,
            userName: parentOwnerMeta.name,
            userEmail: parentOwnerMeta.email,
            profileTenantName: parentOwnerMeta.tenantName,
            phoenixBrandName:
              parentOwnerMeta.phoenixBrandName ||
              (scopedPhoenix?.uid === ownerUid ? scopedPhoenix.brand.name : ''),
          })
        : identityOwnsTsty({
            ownerUid,
            brandVerifiedOwnerUid: record?.brandVerifiedOwnerUid,
            userName: (typeof profileData?.name === 'string' ? profileData.name : '') || user?.name || '',
            userEmail: (typeof profileData?.email === 'string' ? profileData.email : '') || user?.email || '',
            profileTenantName: typeof profileData?.tenantName === 'string' ? profileData.tenantName : '',
            phoenixBrandName: scopedPhoenix?.uid === ownerUid ? scopedPhoenix.brand.name : '',
          });
      if (ownsTsty) return { values: parsed, wasPoisoned: false };
      return { values: stripLeakedBrandIdentity(parsed), wasPoisoned: true };
    };

    const publish = (source: string) => {
      if (!active) return;
      pending.delete(source);
      const tenantResolved = resolveSanitizedBrand(rawTenantRecord, uid, false);
      const ownResolved = resolveSanitizedBrand(rawOwnBrandRecord, uid, false);
      const parentResolved =
        inheritsProvider && parentId
          ? resolveSanitizedBrand(rawParentBrandRecord, parentId, true)
          : { values: null, wasPoisoned: false };

      const tenantValues = tenantResolved.values;
      const ownBrand = ownResolved.values;
      const parentBrand = parentResolved.values;

      // Sub-accounts (`USER`) inherit their authorized agency provider's brand;
      // independent `ADMIN` accounts NEVER inherit a parent/creator brand.
      const orderedSources = (inheritsProvider
        ? [parentBrand, tenantValues, ownBrand]
        : [tenantValues, ownBrand]
      ).filter((item): item is WorkspacePreferences => Boolean(item));
      const baseWorkspace = orderedSources[0] ?? null;
      const customLogoSource = orderedSources.find(item => !isDefaultBrandLogo(item.logoUrl));
      const customNameSource = orderedSources.find(item => item.name && item.name !== DEFAULT_BRAND_NAME);
      const customEmailSource = orderedSources.find(item => item.supportEmail && item.supportEmail !== DEFAULT_SUPPORT_EMAIL);
      const liveWorkspace = baseWorkspace
        ? {
            ...baseWorkspace,
            name: customNameSource?.name ?? baseWorkspace.name,
            logoUrl: customLogoSource?.logoUrl ?? baseWorkspace.logoUrl,
            ...(customLogoSource?.logoSize ? { logoSize: customLogoSource.logoSize } : {}),
            supportEmail: customEmailSource?.supportEmail ?? baseWorkspace.supportEmail,
          }
        : null;
      const stillLoading = pending.size > 0;
      const workspace = liveWorkspace ?? (stillLoading ? initialCached?.workspace ?? null : null);
      const resolvedPersonal = inheritsProvider ? personal : { ...legacy, ...personal };
      // `liveWorkspace` has already passed `resolveSanitizedBrand` ownership verification for this `uid`.
      const verifiedOwner = liveWorkspace ? uid : undefined;

      if (!stillLoading && !isPlatformView) {
        writeCachedWorkspacePreferences(uid, tenantId, liveWorkspace, resolvedPersonal, verifiedOwner);
      }

      // One-time Firestore self-heal if an earlier cross-account leak wrote `TSTY` into this account's docs.
      if (
        !stillLoading &&
        !impersonation &&
        auth.currentUser?.uid === uid &&
        (tenantResolved.wasPoisoned || ownResolved.wasPoisoned)
      ) {
        const healKey = `${uid}:${tenantId}`;
        if (!healedPoisonedDocs.has(healKey)) {
          healedPoisonedDocs.add(healKey);
          const batch = writeBatch(workspaceDb);
          if (tenantResolved.wasPoisoned && tenantValues) {
            batch.set(doc(workspaceDb, 'tenants', tenantId, 'preferences', 'general'), {
              values: tenantValues,
              brandVerifiedOwnerUid: uid,
              updatedAt: serverTimestamp(),
              updatedBy: uid,
            });
          }
          if (ownResolved.wasPoisoned && ownBrand) {
            batch.set(doc(workspaceDb, 'dashboardBrands', uid), {
              values: ownBrand,
              brandVerifiedOwnerUid: uid,
              updatedAt: serverTimestamp(),
              updatedBy: uid,
            });
          }
          void batch.commit().catch(() => {});
        }
      }

      setAccount({
        scope,
        workspace,
        personal: Object.keys(resolvedPersonal).length ? resolvedPersonal : stillLoading ? (initialCached?.personal ?? {}) : resolvedPersonal,
        loading: stillLoading,
        error,
      });
    };
    const failed = (source: string, cause: unknown) => {
      if ((cause as { code?: string })?.code !== 'permission-denied' && (source === 'tenant' || (source === 'personal' && auth.currentUser?.uid === uid))) error = backendError(cause);
      publish(source);
    };

    const stopTenant = onSnapshot(doc(workspaceDb, 'tenants', tenantId, 'preferences', 'general'), snapshot => {
      rawTenantRecord = snapshot.data();
      publish('tenant');
    }, cause => failed('tenant', cause));
    const stopSelf = onSnapshot(doc(workspaceDb, 'dashboardBrands', uid), snapshot => {
      rawOwnBrandRecord = snapshot.data();
      publish('self');
    }, cause => failed('self', cause));
    let personalPrimary: PersonalPreferences = {};
    let personalMirror: PersonalPreferences = {};
    const syncPersonal = () => {
      personal = { ...personalMirror, ...personalPrimary };
      publish('personal');
    };
    const stopPersonal = onSnapshot(personalPreferencesRef(uid), snapshot => {
      personalPrimary = readPersonal(snapshot.data());
      syncPersonal();
    }, cause => failed('personal', cause));
    const stopPersonalMirror = onSnapshot(doc(workspaceDb, 'settings', `personalPreferences_${uid}`), snapshot => {
      personalMirror = readPersonal(snapshot.data());
      syncPersonal();
    }, () => {});

    const stopProfile = onSnapshot(doc(workspaceDb, 'users', uid), snapshot => {
      if (!active) return;
      const profile = snapshot.data();
      profileData = profile;
      const linkedAdmin = inheritsProvider
        ? (
            profile?.supportParentId ||
            profile?.parentAdminId ||
            profile?.billingOwnerId ||
            (String(profile?.accountType || '').toLowerCase() === 'agency' ? profile?.createdBy : '') ||
            (typeof profile?.ownerId === 'string' && profile.ownerId !== uid ? profile.ownerId : '') ||
            (impersonation?.role === 'ADMIN' ? adminUid : '')
          )
        : '';
      if (linkedAdmin !== parentId) {
        stopParent();
        parentId = linkedAdmin;
        rawParentBrandRecord = undefined;
        parentOwnerMeta = {};
        pending.delete('parent');
        if (inheritsProvider && typeof linkedAdmin === 'string' && linkedAdmin && linkedAdmin !== uid) {
          pending.add('parent');
          const brandDb = linkedAdmin === adminUid ? primaryDb : workspaceDb;
          void getDoc(doc(brandDb, 'users', linkedAdmin))
            .then(async parentProfileSnap => {
              if (!active || parentId !== linkedAdmin) return;
              const pData = parentProfileSnap.data();
              const pRole = String(pData?.role || '').toUpperCase();
              let phxName = '';
              if (pData?.phoenixUid) {
                const phxSnap = await getDoc(doc(brandDb, 'users', linkedAdmin, 'brandEngine', 'current')).catch(() => null);
                phxName = typeof phxSnap?.data()?.brand?.name === 'string' ? phxSnap.data()!.brand.name : '';
              }
              if (!active || parentId !== linkedAdmin) return;
              parentOwnerMeta = {
                name: typeof pData?.name === 'string' ? pData.name : '',
                email: typeof pData?.email === 'string' ? pData.email : '',
                tenantName: typeof pData?.tenantName === 'string' ? pData.tenantName : '',
                phoenixBrandName: phxName,
                isSuperAdmin: isPlatformTeamRole(pRole),
              };
              publish('parent-meta');
            })
            .catch(() => {});
          stopParent = onSnapshot(doc(brandDb, 'dashboardBrands', linkedAdmin), brandSnapshot => {
            if (!active || parentId !== linkedAdmin) return;
            rawParentBrandRecord = brandSnapshot.data();
            publish('parent');
          }, cause => { if (active && parentId === linkedAdmin) failed('parent', cause); });
        }
      }
      // Older versions persisted overrides alongside the profile.
      const profileTenant = typeof profile?.tenantId === 'string' && profile.tenantId
        ? profile.tenantId
        : profile?.status === 'Active' && role === 'USER' ? uid : tenantId;
      if (profileTenant !== legacyTenant) {
        stopLegacy();
        legacyTenant = profileTenant;
        legacy = {};
        pending.add('legacy');
        stopLegacy = onSnapshot(profileSettingsRef(profileTenant, uid, workspaceDb), settings => {
          const saved = settings.data()?.value?.profile;
          if (typeof saved?.photo === 'string') {
            const currentAvatar = store.getState().auth.user?.avatar;
            if (saved.photo && saved.photo !== currentAvatar) {
              store.dispatch(updateUserProfile({ avatar: saved.photo }));
            }
          }
          legacy = saved?.hasUserOverrides === true ? readPersonal({
            ...saved,
            language: typeof saved.language === 'string' ? normalizeLocale(saved.language) ?? undefined : undefined,
          }) : {};
          publish('legacy');
        }, cause => failed('legacy', cause));
      }
      publish('profile');
    }, cause => failed('profile', cause));

    return () => { active = false; stopTenant(); stopSelf(); stopPersonal(); stopPersonalMirror(); stopProfile(); stopParent(); stopLegacy(); };
  }, [uid, tenantId, adminUid, role, impersonation, isPlatformView, scope, user?.name, user?.email]);

  const bootFallback = !uid ? readCachedWorkspacePreferences('', '', null, false) : null;
  const scopedFallback = uid && scope !== account.scope
    ? readCachedWorkspacePreferences(uid, tenantId, role, Boolean(impersonation))
    : null;
  const current = uid
    ? (scope === account.scope
        ? account
        : scopedFallback
          ? { scope, workspace: scopedFallback.workspace, personal: scopedFallback.personal, loading: true, error: '' }
          : null)
    : bootFallback
      ? { scope: '', workspace: bootFallback.workspace, personal: bootFallback.personal, loading: true, error: '' }
      : null;
  const publicValues = publicState.values;
  const publicSync = publicState.sync;
  const onWorkspaceBootPath = typeof window !== 'undefined' && WORKSPACE_BOOT_PATH_RE.test(window.location.pathname);

  const canPublish = !impersonation && role === 'ADMIN';
  const hasSavedWorkspace = isPlatformView ? Boolean(publicValues) : Boolean(current?.workspace);
  const values = isPlatformView ? publicValues : current?.workspace ?? null;
  const personal = current?.personal ?? inheritWorkspacePreferences;
  const loading = Boolean((uid && !isPlatformView && (!current || current.loading)) || (!uid && onWorkspaceBootPath));
  const error = current?.error ?? '';

  return useMemo(() => ({
    scope, uid, tenantId,
    canPublish,
    hasSavedWorkspace,
    values,
    publicValues,
    publicSync,
    personal,
    loading,
    error,
  }), [scope, uid, tenantId, canPublish, hasSavedWorkspace, values, publicValues, publicSync, personal, loading, error]);
}

type WorkspaceContext = ReturnType<typeof useWorkspacePreferenceState> & {
  effective: WorkspacePreferences;
  hasWorkspaceTheme: boolean;
  topbarChange?: PersonalPreferences;
  themePreview?: Partial<WorkspacePreferences> | null;
  preview: (patch: Partial<WorkspacePreferences> | null) => void;
  setPreference?: (patch: PersonalPreferences) => void;
};

export const WorkspacePreferencesContext = createContext<WorkspaceContext>({
  scope: '', uid: '', tenantId: '', canPublish: false, hasSavedWorkspace: false, values: null, publicValues: null, publicSync: '',
  hasWorkspaceTheme: false, personal: inheritWorkspacePreferences, effective: preferenceDefaults, loading: false, error: '',
  preview: () => {},
});
export const useWorkspacePreferences = () => useContext(WorkspacePreferencesContext);

export async function uploadBrandFile(tenantId: string, file: File, logo = false) {
  const allowed = logo ? ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'] : ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'application/pdf', 'text/plain'];
  if (!allowed.includes(file.type) || file.size > 10 * 1024 * 1024 || !file.size) throw new Error('Choose a supported file up to 10 MB. Logos support PNG, JPEG, WebP and SVG; resources also support PDF and TXT.');
  const target = ref(storage, `tenants/${tenantId}/branding/${crypto.randomUUID()}`);
  try {
    await uploadBytes(target, file, { contentType: file.type });
    const url = await getDownloadURL(target);
    if (logo) {
      if (file.type === 'image/svg+xml' && file.size <= 180 * 1024) {
        void file.text()
          .then(svgText => {
            primePreloaderLogoThumbnail(url, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`);
          })
          .catch(() => {});
      } else {
        void readCompactImageDataUrl(file)
          .then(compactUrl => {
            primePreloaderLogoThumbnail(url, compactUrl);
          })
          .catch(() => {});
      }
    }
    return { url, path: target.fullPath };
  } catch (err) {
    if (!logo) throw err;
    if (file.type === 'image/svg+xml' && file.size <= 250 * 1024) {
      const svgText = await file.text();
      return {
        url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`,
        path: target.fullPath,
      };
    }
    const compactUrl = await readCompactImageDataUrl(file);
    return { url: compactUrl, path: target.fullPath };
  }
}

export async function uploadProfilePhoto(uid: string, file: File) {
  if (!auth.currentUser) throw new Error('Sign in to change your profile photo.');
  if (!['image/jpeg', 'image/png', 'image/gif'].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
    throw new Error('Choose a JPG, PNG or GIF image up to 5 MB.');
  }
  if (auth.currentUser.uid !== uid) {
    if (!store.getState().auth.impersonation) throw new Error('Sign in to change your profile photo.');
    return readCompactImageDataUrl(file);
  }
  try {
    const target = ref(storage, 'profilePhotos/' + uid + '/' + crypto.randomUUID());
    await uploadBytes(target, file, { contentType: file.type });
    return await getDownloadURL(target);
  } catch {
    return readCompactImageDataUrl(file);
  }
}
