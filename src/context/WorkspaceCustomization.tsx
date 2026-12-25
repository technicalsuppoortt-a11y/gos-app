import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  clampLogoSize,
  clampThemeBrightness,
  DEFAULT_BRAND_NAME,
  isDefaultBrandLogo,
  preferenceDefaults,
  savePersonalPreferences,
  useWorkspacePreferenceState,
  WorkspacePreferencesContext,
  type PersonalPreferences,
  type WorkspacePreferences,
} from '../backend/workspacePreferences';
import { backendError } from '../backend/firebase';
import { getPhoenixBrand, usePhoenixWorkspaceIdentity } from '../backend/phoenixBrand';
import { isPlatformTeamRole } from '../router/platformAccess';
import { setCurrency, setLanguage, setTheme } from '../store/slices/uiSlice';
import type { RootState } from '../store';
import { storageGet, storageRemove, storageSet } from '../utils/browserStorage';
import { isSupportedLocale, normalizeLocale, readPersistedLocale, type SupportedLocale } from '../i18n/initialLocale';
import { useSessionReady } from '../backend/sessionState';
import i18n from '../i18n/i18n';
import { showToast } from '../utils/toast';
import './workspace-customization.css';
import { isLandingBrandContext, isLaunchBrandPreview } from '../branding/launchBrandPreview';
import { applyWorkspaceFavicon, resetWorkspaceFavicon } from '../branding/workspaceFavicon';
import {
  clearPreloaderBrand,
  isPreviewLoaderPath,
  readActiveBootAuthScope,
  writePreloaderBrand,
} from '../branding/preloaderBrand';
import {
  resolveThemePaletteWithBrightness,
  sanitizeSidebarSurfaceDark,
  sanitizeSidebarSurfaceLight,
} from '../branding/workspaceTheme';
import { useCurrencyPreference } from '../backend/currencyPreference';
import { isCurrencyCode } from '../utils/currency';
import { localeDefaultCurrency } from '../backend/defaultCurrency';
import { CurrencyProvider } from './CurrencyContext';

const EMPTY_PERSONAL: PersonalPreferences = {};

export function WorkspaceCustomization({
  children,
  publicPage,
  routePathname,
  isolatedPreview,
}: {
  children: ReactNode;
  publicPage?: boolean;
  routePathname?: string;
  isolatedPreview?: boolean;
}) {
  const state = useWorkspacePreferenceState();
  const { uid, tenantId, hasSavedWorkspace, publicSync } = state;
  const activePath = routePathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/');
  const isIsolatedPreviewRoute = isolatedPreview ?? isPreviewLoaderPath(activePath);
  const scope = publicPage ? 'public' : isIsolatedPreviewRoute ? `preview:${activePath}` : state.scope;
  const values = publicPage ? state.publicValues : isIsolatedPreviewRoute ? null : state.values;
  const personal = publicPage || isIsolatedPreviewRoute ? EMPTY_PERSONAL : state.personal;
  const currencyPreference = useCurrencyPreference(publicPage || isIsolatedPreviewRoute ? '' : uid);
  const [lastTopbarChange, setLastTopbarChange] = useState<{ scope: string; patch: PersonalPreferences }>();
  const phoenix = usePhoenixWorkspaceIdentity();
  const dispatch = useDispatch();
  const sessionReady = useSessionReady();
  const { role, impersonation, tenant } = useSelector((s: RootState) => s.auth);
  const isPlatformView = isPlatformTeamRole(role ?? undefined) && !impersonation;
  const currentUiLang = useSelector((s: RootState) => s.ui.language);
  const currentUiTheme = useSelector((s: RootState) => s.ui.theme);
  const [initialPersistedLang] = useState<SupportedLocale | null>(() => readPersistedLocale());
  const [initialPersistedTheme] = useState<'light' | 'dark' | null>(() => {
    const raw = storageGet('theme');
    return raw === 'light' || raw === 'dark' ? raw : null;
  });
  const [hadRemoteValues, setHadRemoteValues] = useState(() => Boolean(values));
  if (values && !hadRemoteValues) setHadRemoteValues(true);
  const [draft, setDraft] = useState<{ scope: string; patch: Partial<WorkspacePreferences> } | null>(null);
  const [previewPersonal, setPreviewPersonal] = useState<PersonalPreferences>({});
  const [localPersonal, setLocalPersonal] = useState<{ scope: string; patch: PersonalPreferences }>({ scope: '', patch: {} });
  const prevPhoenixAppearanceRef = useRef<{ mode?: string; language?: string; paletteId?: string }>({
    mode: phoenix?.brand.mode,
    language: phoenix?.brand.language,
    paletteId: phoenix?.brand.theme?.paletteId,
  });

  useLayoutEffect(() => {
    const prev = prevPhoenixAppearanceRef.current;
    const nextMode = phoenix?.brand.mode;
    const nextLanguage = phoenix?.brand.language;
    const nextPaletteId = phoenix?.brand.theme?.paletteId;
    if (prev.mode !== nextMode || prev.language !== nextLanguage || prev.paletteId !== nextPaletteId) {
      prevPhoenixAppearanceRef.current = { mode: nextMode, language: nextLanguage, paletteId: nextPaletteId };
      setPreviewPersonal(current => ({
        ...current,
        ...(prev.mode !== nextMode || prev.paletteId !== nextPaletteId ? { mode: undefined } : {}),
        ...(prev.language !== nextLanguage ? { language: undefined } : {}),
      }));
    }
  }, [phoenix?.brand.mode, phoenix?.brand.language, phoenix?.brand.theme?.paletteId]);

  const preview = useCallback((patch: Partial<WorkspacePreferences> | null) => {
    setDraft(current => patch ? { scope, patch } : current?.scope === scope ? null : current);
  }, [scope]);
  const previewValues = draft?.scope === scope ? draft.patch : null;
  // Launch Brand's live preview always shows the brand being designed, while allowing interactive dark/light and language toggles inside Demo Account.
  const launchBrandPreview = isLaunchBrandPreview() && !!phoenix;
  const landingBrandActive = publicPage ? (isLandingBrandContext() && !!phoenix) : launchBrandPreview;
  const bootScopeUid = !uid && !publicPage && !isIsolatedPreviewRoute ? readActiveBootAuthScope().activeUid : '';
  const effectiveScopeUid = uid || bootScopeUid;
  const allowTenantPhoenix = !publicPage && !isIsolatedPreviewRoute && !isPlatformView && role !== 'CUSTOMER' && role !== 'AFFILIATE' && Boolean(effectiveScopeUid);
  const usePhoenixDefaults = landingBrandActive || (allowTenantPhoenix && !hasSavedWorkspace && Boolean(phoenix));
  // Deployed Launch Brand owners (both Admin and linked Agency User) get their
  // deployed brand merged into default appearance slots without touching the global site.
  const phoenixFill = allowTenantPhoenix && !launchBrandPreview && phoenix ? phoenix : null;
  const workspace = useMemo(() => {
    if (usePhoenixDefaults && phoenix) {
      return {
        ...preferenceDefaults,
        name: phoenix.brand.name,
        logoUrl: phoenix.logo || preferenceDefaults.logoUrl,
        language: phoenix.brand.language,
        mode: phoenix.brand.mode,
      };
    }
    if (phoenixFill && values) {
      // A deployed Launch Brand fills in whatever the workspace settings still
      // leave at Upklick's defaults, so an untouched settings document can never
      // hide the brand name or logo the owner deployed.
      return {
        ...values,
        name: values.name === DEFAULT_BRAND_NAME && phoenixFill.brand.name.trim() ? phoenixFill.brand.name.trim() : values.name,
        logoUrl: isDefaultBrandLogo(values.logoUrl) && phoenixFill.logo ? phoenixFill.logo : values.logoUrl,
      };
    }
    return values ?? preferenceDefaults;
  }, [usePhoenixDefaults, phoenix, phoenixFill, values]);
  const personalKey = uid || scope;
  const activePersonal = useMemo(
    () => (localPersonal.scope === personalKey ? { ...personal, ...localPersonal.patch } : personal),
    [localPersonal.scope, localPersonal.patch, personalKey, personal],
  );
  const explicitSelectedLang = normalizeLocale(storageGet('user_selected_lang'));
  const storedCustomerLang = role === 'CUSTOMER' ? normalizeLocale(storageGet('i18nextLng')) : null;
  const storedCustomerMode = role === 'CUSTOMER' ? storageGet('theme') : null;
  const legacyCurrency = isCurrencyCode(activePersonal.currency) ? activePersonal.currency : undefined;
  const displayCurrency = currencyPreference.value === undefined ? legacyCurrency : currencyPreference.value;
  const isResolvingRemotePreferences = !launchBrandPreview && (!sessionReady || state.loading);
  const hasExplicitRemoteSource = Boolean(values || usePhoenixDefaults || hadRemoteValues);
  const hasUserPersistedLang = Boolean(initialPersistedLang || readPersistedLocale());
  const resolvedLanguage = landingBrandActive
    ? (previewPersonal.language ?? workspace.language)
    : isResolvingRemotePreferences
    ? (explicitSelectedLang ?? currentUiLang)
    : uid
    ? (localPersonal.scope === personalKey && isSupportedLocale(localPersonal.patch.language)
        ? localPersonal.patch.language
        : explicitSelectedLang ?? activePersonal.language ?? (storedCustomerLang ? storedCustomerLang : (hasExplicitRemoteSource ? workspace.language : currentUiLang)))
    : !hasExplicitRemoteSource
    ? (explicitSelectedLang ?? currentUiLang)
    : hasUserPersistedLang
    ? (explicitSelectedLang ?? currentUiLang)
    : workspace.language;
  const resolvedMode = landingBrandActive
    ? (previewPersonal.mode ?? workspace.mode)
    : isResolvingRemotePreferences
    ? currentUiTheme
    : uid
    ? (activePersonal.mode ?? (storedCustomerMode === 'dark' || storedCustomerMode === 'light' ? storedCustomerMode : (hasExplicitRemoteSource ? workspace.mode : currentUiTheme)))
    : !hasExplicitRemoteSource
    ? currentUiTheme
    : initialPersistedTheme
    ? currentUiTheme
    : workspace.mode;
  const effective = useMemo<WorkspacePreferences>(() => ({
    ...workspace,
    theme: 'violet',
    language: resolvedLanguage,
    currency: displayCurrency ?? workspace.currency,
    mode: resolvedMode,
    timezone: activePersonal.timezone ?? workspace.timezone,
    dateFormat: activePersonal.dateFormat ?? workspace.dateFormat,
    sidebarSurfaceLight: sanitizeSidebarSurfaceLight(
      previewValues?.sidebarSurfaceLight ?? activePersonal.sidebarSurfaceLight ?? workspace.sidebarSurfaceLight,
    ),
    sidebarSurfaceDark: sanitizeSidebarSurfaceDark(
      previewValues?.sidebarSurfaceDark ?? activePersonal.sidebarSurfaceDark ?? workspace.sidebarSurfaceDark,
    ),
    ...previewValues,
    // Always re-enforce single Violet Indigo theme family even if a draft patch carries a legacy value.
    ...(previewValues ? { theme: 'violet' as const } : {}),
  }), [
    workspace,
    resolvedLanguage,
    displayCurrency,
    resolvedMode,
    activePersonal.timezone,
    activePersonal.dateFormat,
    activePersonal.sidebarSurfaceLight,
    activePersonal.sidebarSurfaceDark,
    previewValues,
  ]);

  const { language, currency, mode, theme, sidebarSurfaceLight, sidebarSurfaceDark } = effective;
  const themeBrightness = clampThemeBrightness(effective.themeBrightness);
  const logoSize = clampLogoSize(effective.logoSize);

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (theme === 'violet' && themeBrightness === 0) delete root.dataset.workspaceTheme;
    else root.dataset.workspaceTheme = theme;
    root.dataset.sidebarLight = sidebarSurfaceLight;
    root.dataset.sidebarDark = sidebarSurfaceDark;
    root.style.setProperty('--ws-logo-scale', String(logoSize / 100));
  }, [theme, themeBrightness, logoSize, sidebarSurfaceLight, sidebarSurfaceDark, publicSync]);
  useLayoutEffect(() => {
    if (isResolvingRemotePreferences) return;
    if (i18n.language !== language) {
      void i18n.changeLanguage(language);
    }
    if (currentUiLang !== language) {
      dispatch(setLanguage(language));
    }
  }, [scope, language, publicSync, isResolvingRemotePreferences, currentUiLang, dispatch]);
  useLayoutEffect(() => {
    dispatch(setCurrency(currency));
  }, [scope, currency, publicSync, dispatch]);
  useLayoutEffect(() => {
    if (isResolvingRemotePreferences) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => dispatch(setTheme(mode === 'system' ? (media.matches ? 'dark' : 'light') : mode));
    apply();
    if (mode !== 'system') return;
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [scope, mode, publicSync, isResolvingRemotePreferences, dispatch]);

  // Browser tab titles & favicons strictly follow the active scoped brand and reset cleanly to Upklick defaults.
  const scopedPhoenixTitle = allowTenantPhoenix ? phoenix?.brand.name.trim() : '';
  const titleName = launchBrandPreview
    ? phoenix?.brand.name.trim()
    : workspace.name && workspace.name !== DEFAULT_BRAND_NAME
    ? workspace.name.trim()
    : scopedPhoenixTitle;
  useEffect(() => {
    if (publicPage || isIsolatedPreviewRoute) return;
    const resolving = !launchBrandPreview && (!sessionReady || state.loading);
    if (resolving && (!effectiveScopeUid || !titleName)) return;
    const resolvedTitle = effectiveScopeUid ? (titleName || DEFAULT_BRAND_NAME) : DEFAULT_BRAND_NAME;
    const applyTitle = () => {
      if (document.title !== resolvedTitle) {
        document.title = resolvedTitle;
      }
    };
    applyTitle();
    const onVisibility = () => {
      if (!document.hidden) applyTitle();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [publicPage, isIsolatedPreviewRoute, launchBrandPreview, sessionReady, state.loading, effectiveScopeUid, titleName]);

  const scopedPhoenixLogo = allowTenantPhoenix ? phoenix?.logo : '';
  const tabLogo = isDefaultBrandLogo(workspace.logoUrl) ? scopedPhoenixLogo : workspace.logoUrl;
  useEffect(() => {
    if (publicPage || isIsolatedPreviewRoute) return;
    const hasCustomTabLogo = Boolean(effectiveScopeUid && tabLogo && !isDefaultBrandLogo(tabLogo));
    const resolving = !launchBrandPreview && (!sessionReady || state.loading);
    if (resolving && !hasCustomTabLogo) return;
    if (!hasCustomTabLogo || !tabLogo) {
      resetWorkspaceFavicon();
      const onVisibility = () => {
        if (!document.hidden) resetWorkspaceFavicon();
      };
      document.addEventListener('visibilitychange', onVisibility);
      return () => {
        document.removeEventListener('visibilitychange', onVisibility);
      };
    }
    return applyWorkspaceFavicon(tabLogo);
  }, [publicPage, isIsolatedPreviewRoute, launchBrandPreview, sessionReady, state.loading, effectiveScopeUid, tabLogo]);

  const canSetPreference = landingBrandActive || (uid && !publicPage && !isIsolatedPreviewRoute);
  const setCurrencyPreference = currencyPreference.setCurrencyPreference;
  const setPreferenceImpl = useCallback((patch: PersonalPreferences) => {
    setLastTopbarChange({ scope, patch });
    setLocalPersonal(prev => ({ scope: personalKey, patch: { ...(prev.scope === personalKey ? prev.patch : {}), ...patch } }));
    if (patch.mode === 'light' || patch.mode === 'dark') dispatch(setTheme(patch.mode));
    if (patch.sidebarSurfaceLight === 'white' || patch.sidebarSurfaceLight === 'blue' || patch.sidebarSurfaceLight === 'slate') {
      document.documentElement.dataset.sidebarLight = patch.sidebarSurfaceLight;
      storageSet('gos.sidebar.light', patch.sidebarSurfaceLight);
    } else if (patch.sidebarSurfaceLight === null) {
      storageRemove('gos.sidebar.light');
    }
    if (patch.sidebarSurfaceDark === 'navy' || patch.sidebarSurfaceDark === 'black' || patch.sidebarSurfaceDark === 'charcoal' || patch.sidebarSurfaceDark === 'white') {
      document.documentElement.dataset.sidebarDark = patch.sidebarSurfaceDark;
      storageSet('gos.sidebar.dark', patch.sidebarSurfaceDark);
    } else if (patch.sidebarSurfaceDark === null) {
      storageRemove('gos.sidebar.dark');
    }
    if (patch.language === null) {
      storageRemove('user_selected_lang');
    } else if (isSupportedLocale(patch.language)) {
      storageSet('user_selected_lang', patch.language);
      storageSet('i18nextLng', patch.language);
      void i18n.changeLanguage(patch.language);
      dispatch(setLanguage(patch.language));
    }
    if (landingBrandActive) {
      setPreviewPersonal(current => ({ ...current, ...patch }));
      if (patch.mode === 'light' || patch.mode === 'dark') dispatch(setTheme(patch.mode));
      if (isSupportedLocale(patch.language)) dispatch(setLanguage(patch.language));
      if (!uid || publicPage) return;
    }
    const { currency: patchCurrency, ...appearance } = patch;
    if (patchCurrency === null || isCurrencyCode(patchCurrency)) setCurrencyPreference(patchCurrency);
    if (!Object.keys(appearance).length || !uid) return;
    // Topbar language/mode/sidebar switches are strictly personal preferences; workspace brand publication
    // happens ONLY when explicitly saved in WorkspaceBrandSettings.
    void savePersonalPreferences(uid, appearance).catch(error => {
      if (role === 'CUSTOMER' || (error as { code?: string })?.code === 'permission-denied') return;
      showToast.error(backendError(error));
    });
  }, [scope, personalKey, dispatch, landingBrandActive, uid, publicPage, setCurrencyPreference, role]);
  const setPreference = canSetPreference ? setPreferenceImpl : undefined;

  const explicitWorkspaceTheme = Boolean(
    previewValues?.theme ||
    previewValues?.themeBrightness !== undefined ||
    previewValues?.logoUrl !== undefined ||
    previewValues?.logoSize !== undefined ||
    previewValues?.themeSource === 'workspace' ||
    (!usePhoenixDefaults &&
      hasSavedWorkspace &&
      values &&
      (values.theme !== 'violet' ||
        clampThemeBrightness(values.themeBrightness) !== 0 ||
        !isDefaultBrandLogo(values.logoUrl) ||
        values.themeSource === 'workspace' ||
        !phoenixFill?.brand.theme))
  );

  useEffect(() => {
    if (publicPage || isIsolatedPreviewRoute || launchBrandPreview || !sessionReady || state.loading) return;
    if (!uid || role === 'CUSTOMER' || isPlatformView) {
      if (!uid || isPlatformView) clearPreloaderBrand();
      return;
    }
    const fullPhoenix = getPhoenixBrand();
    const tenantBrandName =
      tenant?.name && !/^(your workspace|platform management)$/i.test(tenant.name.trim())
        ? tenant.name.trim()
        : '';
    const customWorkspaceLogo = !isDefaultBrandLogo(effective.logoUrl) ? effective.logoUrl : '';
    const rawLogo = customWorkspaceLogo || phoenix?.logo || '';
    const resolvedName =
      (effective.name && effective.name !== DEFAULT_BRAND_NAME
        ? effective.name.trim()
        : (rawLogo && tenantBrandName ? tenantBrandName : phoenix?.brand.name?.trim() || '')) ||
      DEFAULT_BRAND_NAME;
    const usePhoenixPalette =
      !explicitWorkspaceTheme &&
      Boolean(fullPhoenix?.brand.theme) &&
      fullPhoenix?.brand.theme?.paletteId !== 'dashboard-default';
    const pal = resolveThemePaletteWithBrightness(effective.theme, themeBrightness);
    const phoenixPrimary = fullPhoenix?.brand.theme?.light?.primary || '';
    const tagline = !explicitWorkspaceTheme ? (fullPhoenix?.brand.tagline?.trim() || '') : '';

    if (usePhoenixPalette && phoenixPrimary) {
      writePreloaderBrand({
        uid,
        tenantId,
        name: resolvedName,
        logo: rawLogo,
        logoSize,
        tagline,
        primary: phoenixPrimary,
        sidebarSurfaceLight,
        sidebarSurfaceDark,
        mode: effective.mode,
      });
    } else {
      writePreloaderBrand({
        uid,
        tenantId,
        name: resolvedName,
        logo: rawLogo,
        logoSize,
        tagline,
        primary: pal.primary,
        hover: pal.hover,
        accent: pal.accent,
        soft: pal.soft,
        darkBg: pal.darkBg,
        theme: effective.theme,
        themeBrightness,
        sidebarSurfaceLight,
        sidebarSurfaceDark,
        mode: effective.mode,
      });
    }
  }, [
    publicPage,
    isIsolatedPreviewRoute,
    launchBrandPreview,
    sessionReady,
    state.loading,
    uid,
    tenantId,
    role,
    isPlatformView,
    tenant?.name,
    effective.name,
    effective.logoUrl,
    effective.theme,
    effective.mode,
    sidebarSurfaceLight,
    sidebarSurfaceDark,
    themeBrightness,
    logoSize,
    explicitWorkspaceTheme,
    phoenix?.logo,
    phoenix?.brand.name,
    phoenix?.brand.theme?.paletteId,
  ]);

  const contextValue = useMemo(() => ({
    ...state,
    values: usePhoenixDefaults ? workspace : values,
    effective,
    preview,
    setPreference,
    topbarChange: lastTopbarChange?.scope === scope ? lastTopbarChange.patch : undefined,
    themePreview: (previewValues?.theme || previewValues?.themeBrightness !== undefined) ? previewValues : null,
    // Selecting a shade or resetting to default in Admin Settings sets themeSource='workspace'
    // so Violet Indigo cleanly overrides an earlier Launch Brand deployment.
    hasWorkspaceTheme: explicitWorkspaceTheme,
  }), [
    state,
    usePhoenixDefaults,
    workspace,
    values,
    effective,
    preview,
    setPreference,
    lastTopbarChange,
    scope,
    previewValues,
    explicitWorkspaceTheme,
  ]);

  const resolvedCurrency = isCurrencyCode(currency) ? currency : localeDefaultCurrency(language);

  return (
    <WorkspacePreferencesContext.Provider value={contextValue}>
      <CurrencyProvider currency={resolvedCurrency} language={language} enabled={!!uid && !publicPage}>
        {children}
      </CurrencyProvider>
    </WorkspacePreferencesContext.Provider>
  );
}
