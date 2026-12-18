import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  clampLogoSize,
  clampThemeBrightness,
  DEFAULT_BRAND_NAME,
  inheritWorkspacePreferences,
  isDefaultBrandLogo,
  preferenceDefaults,
  sanitizeWorkspacePreferences,
  savePersonalPreferences,
  saveWorkspacePreferences,
  useWorkspacePreferenceState,
  WorkspacePreferencesContext,
  type PersonalPreferences,
  type WorkspacePreferences,
} from '../backend/workspacePreferences';
import { backendError } from '../backend/firebase';
import { getPhoenixBrand, usePhoenixWorkspaceIdentity } from '../backend/phoenixBrand';
import { setCurrency, setLanguage, setTheme } from '../store/slices/uiSlice';
import type { RootState } from '../store';
import { storageGet, storageRemove, storageSet } from '../utils/browserStorage';
import { isSupportedLocale, normalizeLocale, readPersistedLocale, type SupportedLocale } from '../i18n/initialLocale';
import { useSessionReady } from '../backend/sessionState';
import i18n from '../i18n/i18n';
import { showToast } from '../utils/toast';
import './workspace-customization.css';
import { isLandingBrandContext, isLaunchBrandPreview } from '../branding/launchBrandPreview';
import { applyWorkspaceFavicon } from '../branding/workspaceFavicon';
import { clearPreloaderBrand, writePreloaderBrand } from '../branding/preloaderBrand';
import { resolveThemePaletteWithBrightness } from '../branding/workspaceTheme';
import { useCurrencyPreference } from '../backend/currencyPreference';
import { isCurrencyCode } from '../utils/currency';
import { localeDefaultCurrency } from '../backend/defaultCurrency';
import { CurrencyProvider } from './CurrencyContext';

const { currency: _currency, ...inheritAppearance } = inheritWorkspacePreferences;

export function WorkspaceCustomization({ children, publicPage }: { children: ReactNode; publicPage?: boolean }) {
  const state = useWorkspacePreferenceState();
  const { uid, tenantId, canPublish, hasSavedWorkspace, publicSync } = state;
  const scope = publicPage ? 'public' : state.scope;
  const values = publicPage ? state.publicValues : state.values;
  const personal = publicPage ? {} : state.personal;
  const currencyPreference = useCurrencyPreference(publicPage ? '' : uid);
  const [lastTopbarChange, setLastTopbarChange] = useState<{ scope: string; patch: PersonalPreferences }>();
  const phoenix = usePhoenixWorkspaceIdentity();
  const dispatch = useDispatch();
  const sessionReady = useSessionReady();
  const { role, impersonation, tenant } = useSelector((s: RootState) => s.auth);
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
  const usePhoenixDefaults = landingBrandActive || (!publicPage && Boolean(uid) && !hasSavedWorkspace && Boolean(phoenix));
  // Deployed Launch Brand owners (both Admin and linked Agency User) get their
  // deployed brand merged into default appearance slots without touching the global site.
  const phoenixFill = !publicPage && !launchBrandPreview && uid && phoenix ? phoenix : null;
  const workspace = usePhoenixDefaults && phoenix ? {
    ...preferenceDefaults,
    name: phoenix.brand.name,
    logoUrl: phoenix.logo || preferenceDefaults.logoUrl,
    language: phoenix.brand.language,
    mode: phoenix.brand.mode,
  } : phoenixFill && values ? {
    // A deployed Launch Brand fills in whatever the workspace settings still
    // leave at Upklick's defaults, so an untouched settings document can never
    // hide the brand name or logo the owner deployed.
    ...values,
    name: values.name === DEFAULT_BRAND_NAME && phoenixFill.brand.name.trim() ? phoenixFill.brand.name.trim() : values.name,
    logoUrl: isDefaultBrandLogo(values.logoUrl) && phoenixFill.logo ? phoenixFill.logo : values.logoUrl,
  } : values ?? preferenceDefaults;
  const personalKey = uid || scope;
  const activePersonal = localPersonal.scope === personalKey ? { ...personal, ...localPersonal.patch } : personal;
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
  const effective = {
    ...workspace,
    language: resolvedLanguage,
    currency: displayCurrency ?? workspace.currency,
    mode: landingBrandActive
      ? (previewPersonal.mode ?? workspace.mode)
      : isResolvingRemotePreferences
      ? currentUiTheme
      : uid
      ? (activePersonal.mode ?? (storedCustomerMode === 'dark' || storedCustomerMode === 'light' ? storedCustomerMode : (hasExplicitRemoteSource ? workspace.mode : currentUiTheme)))
      : !hasExplicitRemoteSource
      ? currentUiTheme
      : initialPersistedTheme
      ? currentUiTheme
      : workspace.mode,
    timezone: activePersonal.timezone ?? workspace.timezone,
    dateFormat: activePersonal.dateFormat ?? workspace.dateFormat,
    ...previewValues,
  };

  const { language, currency, mode, theme } = effective;
  const themeBrightness = clampThemeBrightness(effective.themeBrightness);
  const logoSize = clampLogoSize(effective.logoSize);

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (theme === 'violet' && themeBrightness === 0) delete root.dataset.workspaceTheme;
    else root.dataset.workspaceTheme = theme;
    root.style.setProperty('--ws-logo-scale', String(logoSize / 100));
  }, [theme, themeBrightness, logoSize, publicSync]);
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

  // Browser tab titles follow the workspace brand (the deployed Launch Brand name included).
  const titleName = launchBrandPreview ? phoenix?.brand.name.trim() : workspace.name !== DEFAULT_BRAND_NAME ? workspace.name : phoenix?.brand.name.trim();
  useEffect(() => {
    if (publicPage || !uid || !titleName) return;
    const previous = document.title;
    document.title = titleName;
    return () => { document.title = previous; };
  }, [publicPage, uid, titleName]);

  const tabLogo = isDefaultBrandLogo(workspace.logoUrl) ? phoenix?.logo : workspace.logoUrl;
  useEffect(() => {
    if (publicPage || !uid || !tabLogo) return;
    return applyWorkspaceFavicon(tabLogo);
  }, [publicPage, uid, tabLogo]);

  const adminSyncedRef = useRef('');
  useEffect(() => {
    if (publicPage || !canPublish || phoenix || !tenantId || state.loading || previewValues) return;
    const desired = sanitizeWorkspacePreferences({ ...effective, currency: workspace.currency });
    const currentPublic = state.publicValues ? sanitizeWorkspacePreferences(state.publicValues) : null;
    const desiredKey = JSON.stringify({
      name: desired.name,
      logoUrl: desired.logoUrl,
      logoSize: desired.logoSize,
      theme: desired.theme,
      themeBrightness: desired.themeBrightness,
      language: desired.language,
      currency: desired.currency,
      mode: desired.mode,
      timezone: desired.timezone,
    });
    const publicKey = currentPublic
      ? JSON.stringify({
          name: currentPublic.name,
          logoUrl: currentPublic.logoUrl,
          logoSize: currentPublic.logoSize,
          theme: currentPublic.theme,
          themeBrightness: currentPublic.themeBrightness,
          language: currentPublic.language,
          currency: currentPublic.currency,
          mode: currentPublic.mode,
          timezone: currentPublic.timezone,
        })
      : '';
    if (desiredKey !== publicKey && adminSyncedRef.current !== desiredKey) {
      adminSyncedRef.current = desiredKey;
      void saveWorkspacePreferences(tenantId, desired, true, inheritAppearance, true).catch(() => {});
    }
  }, [publicPage, canPublish, phoenix, tenantId, state.loading, state.publicValues, effective, workspace.currency, previewValues]);

  const setPreference = (landingBrandActive || (uid && !publicPage)) ? (patch: PersonalPreferences) => {
    setLastTopbarChange({ scope, patch });
    setLocalPersonal(prev => ({ scope: personalKey, patch: { ...(prev.scope === personalKey ? prev.patch : {}), ...patch } }));
    if (patch.mode === 'light' || patch.mode === 'dark') dispatch(setTheme(patch.mode));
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
    const { currency, ...appearance } = patch;
    if (currency === null || isCurrencyCode(currency)) currencyPreference.setCurrencyPreference(currency);
    if (!Object.keys(appearance).length || !uid) return;
    if (canPublish && tenantId && !launchBrandPreview) {
      const nextWorkspace = sanitizeWorkspacePreferences({
        ...effective,
        currency: workspace.currency,
        ...(patch.language ? { language: patch.language } : {}),
        ...(patch.mode ? { mode: patch.mode } : {}),
        ...(patch.timezone ? { timezone: patch.timezone } : {}),
      });
      adminSyncedRef.current = JSON.stringify({
        name: nextWorkspace.name,
        logoUrl: nextWorkspace.logoUrl,
        logoSize: nextWorkspace.logoSize,
        theme: nextWorkspace.theme,
        themeBrightness: nextWorkspace.themeBrightness,
        language: nextWorkspace.language,
        currency: nextWorkspace.currency,
        mode: nextWorkspace.mode,
        timezone: nextWorkspace.timezone,
      });
      void saveWorkspacePreferences(tenantId, nextWorkspace, true, inheritAppearance, !phoenix).catch(error =>
        showToast.error(backendError(error))
      );
      void savePersonalPreferences(uid, appearance).catch(() => {});
      return;
    }
    void savePersonalPreferences(uid, appearance).catch(error => {
      if (role === 'CUSTOMER' || (error as { code?: string })?.code === 'permission-denied') return;
      showToast.error(backendError(error));
    });
  } : undefined;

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
    if (publicPage || launchBrandPreview || !sessionReady || state.loading) return;
    if (!uid || role === 'CUSTOMER' || (role === 'SUPER_ADMIN' && !impersonation)) {
      if (!uid || (role === 'SUPER_ADMIN' && !impersonation)) clearPreloaderBrand();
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
        name: resolvedName,
        logo: rawLogo,
        logoSize,
        tagline,
        primary: phoenixPrimary,
        mode: effective.mode,
      });
    } else {
      writePreloaderBrand({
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
        mode: effective.mode,
      });
    }
  }, [
    publicPage,
    launchBrandPreview,
    sessionReady,
    state.loading,
    uid,
    role,
    impersonation,
    tenant?.name,
    effective.name,
    effective.logoUrl,
    effective.theme,
    effective.mode,
    themeBrightness,
    logoSize,
    explicitWorkspaceTheme,
    phoenix?.logo,
    phoenix?.brand.name,
    phoenix?.brand.theme?.paletteId,
  ]);

  return (
    <WorkspacePreferencesContext.Provider value={{
      ...state, values: usePhoenixDefaults ? workspace : values, effective, preview, setPreference,
      topbarChange: lastTopbarChange?.scope === scope ? lastTopbarChange.patch : undefined,
      themePreview: (previewValues?.theme || previewValues?.themeBrightness !== undefined) ? previewValues : null,
      // Selecting a theme or resetting to default in Admin Settings sets themeSource='workspace'
      // so Violet Indigo cleanly overrides an earlier Launch Brand deployment.
      hasWorkspaceTheme: explicitWorkspaceTheme,
    }}>
      <CurrencyProvider currency={isCurrencyCode(currency) ? currency : localeDefaultCurrency(language)} language={language} enabled={!!uid && !publicPage}>
        {children}
      </CurrencyProvider>
    </WorkspacePreferencesContext.Provider>
  );
}
