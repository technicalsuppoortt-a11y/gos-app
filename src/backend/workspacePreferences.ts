import { createContext, useContext, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { doc, onSnapshot, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, primaryDb, storage, backendError } from './firebase';
import { store, type RootState } from '../store';
import { updateUserProfile } from '../store/slices/authSlice';
import { isCurrencyCode } from '../utils/currency';
import { isSupportedLocale, normalizeLocale, type SupportedLocale } from '../i18n/initialLocale';
import { readCompactImageDataUrl } from '../utils/compactImage';

export const DEFAULT_BRAND_NAME = 'Upklick';
export const DEFAULT_BRAND_LOGO_URL = '/upclick-logo.svg';
export const DEFAULT_SUPPORT_EMAIL = 'support@upclick.app';

export const workspaceThemes = {
  violet: 'Violet Indigo',
  slate: 'Slate Clean',
  midnight: 'Midnight Neon',
  emerald: 'Emerald Enterprise',
  amber: 'Sunset Amber',
  ocean: 'Ocean Cyan',
  royal: 'Royal Purple',
  crimson: 'Crimson Executive',
  cyber: 'Cyber Matrix',
  minimalist: 'Minimalist Monotone',
} as const;

export type WorkspacePreferences = {
  name: string;
  logoUrl: string;
  theme: keyof typeof workspaceThemes;
  language: SupportedLocale;
  currency: string;
  mode: 'light' | 'dark' | 'system';
  timezone: string;
  supportEmail: string;
  dateFormat?: string;
  themeSource?: 'workspace' | 'phoenix';
};

export const preferenceDefaults: WorkspacePreferences = {
  name: DEFAULT_BRAND_NAME,
  logoUrl: DEFAULT_BRAND_LOGO_URL,
  theme: 'violet',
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
  const rawTheme = typeof obj.theme === 'string' && Object.hasOwn(workspaceThemes, obj.theme)
    ? (obj.theme as WorkspacePreferences['theme'])
    : 'violet';
  const rawLang: SupportedLocale = isSupportedLocale(obj.language) ? obj.language : 'ar';
  const rawMode: 'light' | 'dark' | 'system' =
    obj.mode === 'light' || obj.mode === 'dark' || obj.mode === 'system' ? obj.mode : 'light';
  const rawCurr = isCurrencyCode(obj.currency) ? obj.currency : preferenceDefaults.currency;
  const rawTz = validTimezone(obj.timezone) ? obj.timezone : preferenceDefaults.timezone;

  return {
    name: /^upclick$/i.test(rawName) ? DEFAULT_BRAND_NAME : rawName,
    logoUrl: validLogo,
    theme: rawTheme,
    language: rawLang,
    currency: rawCurr,
    mode: rawMode,
    timezone: rawTz,
    supportEmail: rawEmail,
    ...(typeof obj.dateFormat === 'string' && { dateFormat: obj.dateFormat }),
    ...((obj.themeSource === 'workspace' || obj.themeSource === 'phoenix') && { themeSource: obj.themeSource }),
  };
}

export function isDefaultBrandLogo(url?: string | null): boolean {
  if (!url) return true;
  const trimmed = stripLogoUrlHash(url);
  return !trimmed || trimmed === '/upclick-logo.svg' || trimmed === '/upclick-mark.svg' || trimmed.endsWith('/upclick-logo.svg') || trimmed.endsWith('/upclick-mark.svg');
}

export type PersonalPreferences = {
  [K in 'language' | 'currency' | 'timezone' | 'mode' | 'dateFormat']?: NonNullable<WorkspacePreferences[K]> | null;
};

export const inheritWorkspacePreferences = {
  language: null, currency: null, timezone: null, mode: null, dateFormat: null,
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
  const { language, currency, mode, timezone, dateFormat } = data;
  return {
    ...(isSupportedLocale(language) || language === null ? { language } : {}),
    ...((typeof currency === 'string' && /^[A-Z]{3}$/.test(currency)) || currency === null ? { currency } : {}),
    ...(mode === 'system' || mode === 'dark' || mode === 'light' || mode === null ? { mode } : {}),
    ...(validTimezone(timezone) || timezone === null ? { timezone } : {}),
    ...(typeof dateFormat === 'string' || dateFormat === null ? { dateFormat } : {}),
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
  const batch = writeBatch(db);
  const record = { values, updatedAt: serverTimestamp(), updatedBy: uid };
  batch.set(doc(db, 'tenants', tenantId, 'preferences', 'general'), record);
  if (publishPlatform) {
    // Preserve the existing projection for linked client workspaces.
    batch.set(doc(db, 'dashboardBrands', uid), record);
  }
  await batch.commit();
  if (Object.keys(personalPatch).length) {
    await setDoc(personalPreferencesRef(uid), personalPatch, { merge: true }).catch(() => {});
  }
}

export function useWorkspacePreferenceState() {
  const { tenant, user, impersonation, role } = useSelector((s: RootState) => s.auth);
  const tenantId = tenant?.id ?? '';
  const uid = user?.id ?? '';
  const adminUid = impersonation?.user.id ?? '';
  const scope = JSON.stringify([tenantId, uid, adminUid, role]);
  const [publicState, setPublicState] = useState<{ values: WorkspacePreferences | null; sync: string }>({
    values: null,
    sync: '',
  });
  const [account, setAccount] = useState({
    scope: '', workspace: null as WorkspacePreferences | null, personal: {} as PersonalPreferences,
    loading: true, error: '',
  });

  useEffect(() => onSnapshot(doc(primaryDb, 'settings', 'publicAppearance'), snapshot => {
    const raw = snapshot.data()?.values;
    const values = raw ? sanitizeWorkspacePreferences(raw) : null;
    const rev = raw && typeof raw === 'object' && typeof (raw as Record<string, unknown>).logoUrl === 'string'
      ? ((raw as Record<string, unknown>).logoUrl as string).split('#')[1] ?? ''
      : '';
    const sync = values ? `${rev}:${JSON.stringify(values)}` : '';
    setPublicState({ values, sync });
  }, error => console.warn('Public appearance could not be loaded', backendError(error))), []);

  useEffect(() => {
    if (!uid) return;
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
    let tenantValues: WorkspacePreferences | null = null;
    let ownBrand: WorkspacePreferences | null = null;
    let parentBrand: WorkspacePreferences | null = null;
    const inheritsProvider = role === 'USER';
    let legacy: PersonalPreferences = {};
    let personal: PersonalPreferences = {};
    let error = '';
    const pending = new Set(['tenant', 'self', 'profile', 'personal']);
    let parentId: string | undefined;
    let legacyTenant: string | undefined;
    let stopParent = () => {};
    let stopLegacy = () => {};

    const publish = (source: string) => {
      if (!active) return;
      pending.delete(source);
      // Client workspaces follow their linked provider's publication, even when
      // an older client document still contains a copy of the previous theme.
      const orderedSources = (inheritsProvider
        ? [parentBrand, tenantValues, ownBrand]
        : [tenantValues, ownBrand, parentBrand]
      ).filter((item): item is WorkspacePreferences => Boolean(item));
      const baseWorkspace = orderedSources[0] ?? null;
      const customLogoSource = orderedSources.find(item => !isDefaultBrandLogo(item.logoUrl));
      const customNameSource = orderedSources.find(item => item.name && item.name !== DEFAULT_BRAND_NAME);
      const customEmailSource = orderedSources.find(item => item.supportEmail && item.supportEmail !== DEFAULT_SUPPORT_EMAIL);
      const workspace = baseWorkspace
        ? {
            ...baseWorkspace,
            name: customNameSource?.name ?? baseWorkspace.name,
            logoUrl: customLogoSource?.logoUrl ?? baseWorkspace.logoUrl,
            supportEmail: customEmailSource?.supportEmail ?? baseWorkspace.supportEmail,
          }
        : null;
      setAccount({ scope, workspace,
        personal: inheritsProvider ? personal : { ...legacy, ...personal }, loading: pending.size > 0, error });
    };
    const failed = (source: string, cause: unknown) => {
      if ((cause as { code?: string })?.code !== 'permission-denied' && (source === 'tenant' || (source === 'personal' && auth.currentUser?.uid === uid))) error = backendError(cause);
      publish(source);
    };
    const brand = (value: unknown) => value && typeof value === 'object' ? sanitizeWorkspacePreferences(value) : null;

    const stopTenant = onSnapshot(doc(workspaceDb, 'tenants', tenantId, 'preferences', 'general'), snapshot => {
      tenantValues = brand(snapshot.data()?.values);
      publish('tenant');
    }, cause => failed('tenant', cause));
    const stopSelf = onSnapshot(doc(workspaceDb, 'dashboardBrands', uid), snapshot => {
      ownBrand = brand(snapshot.data()?.values);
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
      const linkedAdmin = profile?.supportParentId ||
        (profile?.accountType === 'agency' ? profile.billingOwnerId || profile.createdBy : '') ||
        adminUid;
      if (linkedAdmin !== parentId) {
        stopParent();
        parentId = linkedAdmin;
        parentBrand = null;
        pending.delete('parent');
        if (typeof linkedAdmin === 'string' && linkedAdmin && linkedAdmin !== uid) {
          pending.add('parent');
          const brandDb = linkedAdmin === adminUid ? primaryDb : workspaceDb;
          stopParent = onSnapshot(doc(brandDb, 'dashboardBrands', linkedAdmin), brandSnapshot => {
            if (!active || parentId !== linkedAdmin) return;
            parentBrand = brand(brandSnapshot.data()?.values);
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
  }, [uid, tenantId, adminUid, role, scope]);

  const current = uid && scope === account.scope ? account : null;
  const publicValues = publicState.values;
  const publicSync = publicState.sync;

  return {
    scope, uid, tenantId,
    canPublish: !impersonation && (role === 'ADMIN' || role === 'SUPER_ADMIN'),
    hasSavedWorkspace: Boolean(current?.workspace),
    values: role === 'SUPER_ADMIN' && !impersonation ? publicValues : current?.workspace ?? publicValues,
    publicValues,
    publicSync,
    personal: current?.personal ?? inheritWorkspacePreferences,
    loading: Boolean(uid && (!current || current.loading)),
    error: current?.error ?? '',
  };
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
    return { url: await getDownloadURL(target), path: target.fullPath };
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
