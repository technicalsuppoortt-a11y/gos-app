import type { CSSProperties } from 'react';
import { translateText, useUILanguage } from '../../i18n/display';
import { useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';
import type { RootState } from '../../store';
import { usePhoenixBrand } from '../../backend/phoenixBrand';
import { useSessionReady } from '../../backend/sessionState';
import {
  clampLogoSize,
  clampThemeBrightness,
  DEFAULT_BRAND_NAME,
  isDefaultBrandLogo,
  useWorkspacePreferences,
} from '../../backend/workspacePreferences';
import { resolveThemePaletteWithBrightness } from '../../branding/workspaceTheme';
import { extractBrandMark, isPreviewLoaderPath, isWorkspaceLoaderPath, readPreloaderBrand } from '../../branding/preloaderBrand';
import { isPlatformTeamRole } from '../../router/platformAccess';
import { isAssetCreatorRoute } from '../../backend/workspaceResources';
import './workspace-loading.css';

type Variant = 'inbox' | 'dashboard' | 'creator' | 'spinner';
const Line = ({ short = false }: { short?: boolean }) => <span className={`ws-skeleton ws-line${short ? ' ws-line-short' : ''}`}/>;
const Avatar = () => <span className="ws-skeleton ws-avatar"/>;

/** Static placeholders are hidden from assistive technology; one status announces the load. */
export function WorkspaceSkeleton({ variant = 'dashboard', fullScreen = false }: { variant?: Variant; fullScreen?: boolean }) {
  const { theme, language } = useSelector((state: RootState) => state.ui);
  const { role, impersonation, tenant, user } = useSelector((state: RootState) => state.auth);
  const sessionReady = useSessionReady();
  const phoenixConfig = usePhoenixBrand();
  const { effective: workspaceBrand, hasWorkspaceTheme, loading: prefsLoading } = useWorkspacePreferences();
  const ar = language === 'ar';
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
  const onWorkspacePath = isWorkspaceLoaderPath(pathname);
  const onPreviewPath = isPreviewLoaderPath(pathname);
  const isSuperAdminOwnConsole = isPlatformTeamRole(role ?? undefined) && !impersonation;

  const loaderBrand = (() => {
    if (variant !== 'spinner' || !onWorkspacePath || isSuperAdminOwnConsole) return null;
    if (onPreviewPath) {
      return readPreloaderBrand(pathname);
    }
    const cachedSnapshot = readPreloaderBrand(pathname, user?.id);
    const tenantBrandName =
      tenant?.name && !/^(your workspace|platform management)$/i.test(tenant.name.trim())
        ? tenant.name.trim()
        : '';
    const customWorkspaceLogo = !isDefaultBrandLogo(workspaceBrand.logoUrl) ? workspaceBrand.logoUrl : '';
    const rawLiveLogo = customWorkspaceLogo || phoenixConfig?.logo || '';
    const markLogo = rawLiveLogo ? (extractBrandMark(rawLiveLogo) || rawLiveLogo) : '';
    // Prefer the stored inline copy of a remote logo so the mark paints immediately.
    const liveLogo = markLogo && cachedSnapshot?.logoSource === markLogo ? cachedSnapshot.logo : markLogo;
    const liveName =
      (workspaceBrand.name && workspaceBrand.name !== DEFAULT_BRAND_NAME
        ? workspaceBrand.name.trim()
        : (liveLogo && tenantBrandName ? tenantBrandName : phoenixConfig?.brand.name?.trim() || '')) ||
      DEFAULT_BRAND_NAME;

    const usePhoenixPalette =
      !hasWorkspaceTheme &&
      Boolean(phoenixConfig?.brand.theme) &&
      phoenixConfig?.brand.theme?.paletteId !== 'dashboard-default';
    const liveBrightness = clampThemeBrightness(workspaceBrand.themeBrightness);
    const liveLogoSize = clampLogoSize(workspaceBrand.logoSize);
    const pal = resolveThemePaletteWithBrightness(workspaceBrand.theme, liveBrightness);
    const phoenixPrimary = phoenixConfig?.brand.theme?.light?.primary || '';
    const livePrimary = usePhoenixPalette && phoenixPrimary ? phoenixPrimary : pal.primary;
    const liveAccent = usePhoenixPalette && phoenixPrimary
      ? `color-mix(in srgb, ${phoenixPrimary} 52%, #ffffff)`
      : pal.accent;
    const liveSoft = usePhoenixPalette && phoenixPrimary
      ? `color-mix(in srgb, ${phoenixPrimary} 12%, #ffffff)`
      : pal.soft;
    const liveTagline = !hasWorkspaceTheme ? (phoenixConfig?.brand.tagline?.trim() || '') : '';
    const hasLiveCustom =
      Boolean(liveLogo) ||
      liveLogoSize !== 100 ||
      liveBrightness !== 0 ||
      workspaceBrand.theme !== 'violet' ||
      liveName.toLowerCase() !== DEFAULT_BRAND_NAME.toLowerCase() ||
      livePrimary.toLowerCase() !== '#7c3aed';

    if (hasLiveCustom) {
      return {
        name: liveName !== DEFAULT_BRAND_NAME ? liveName : (cachedSnapshot?.name || liveName),
        logo: liveLogo || cachedSnapshot?.logo || '',
        logoSize: liveLogoSize !== 100 ? liveLogoSize : (cachedSnapshot?.logoSize ?? 100),
        customLogo: Boolean(liveLogo || cachedSnapshot?.logo),
        tagline: liveTagline || cachedSnapshot?.tagline || '',
        primary: livePrimary,
        accent: liveAccent,
        soft: liveSoft,
        isCustom: true,
      };
    }

    if (!sessionReady || !user?.id || prefsLoading) {
      return cachedSnapshot;
    }

    return null;
  })();

  const loaderStyle: CSSProperties | undefined = loaderBrand?.isCustom
    ? ({
        '--ws-loader-primary': loaderBrand.primary,
        '--ws-loader-accent': loaderBrand.accent,
        '--ws-loader-soft': loaderBrand.soft,
        '--ws-logo-scale': String(clampLogoSize(loaderBrand.logoSize) / 100),
      } as CSSProperties)
    : undefined;
  const displayName = loaderBrand?.isCustom ? loaderBrand.name : DEFAULT_BRAND_NAME;
  const displayLogo = loaderBrand?.customLogo && loaderBrand.logo ? loaderBrand.logo : '/upclick-mark.svg';
  const showCustomInitial = Boolean(
    loaderBrand?.isCustom &&
    !loaderBrand.customLogo &&
    displayName.toLowerCase() !== DEFAULT_BRAND_NAME.toLowerCase(),
  );
  const neutralPreviewBoot = variant === 'spinner' && isPreviewLoaderPath(pathname) && !loaderBrand?.isCustom;
  const standaloneOfficialLanding = variant === 'spinner' && /^\/upklick-official(?:\/|$)/i.test(pathname);
  const displayTagline = loaderBrand?.isCustom
    ? loaderBrand.tagline
    : (ar ? 'من الأفكار إلى الأثر' : translateText('Ideas to impact'));

  const label = variant === 'inbox'
    ? (ar ? 'جارٍ تحميل صندوق الوارد' : translateText('Loading inbox'))
    : variant === 'creator'
    ? (ar ? 'جارٍ تجهيز منشئ المسار' : translateText('Loading creator'))
    : variant === 'spinner'
    ? (standaloneOfficialLanding
        ? (ar ? 'جارٍ التحميل...' : translateText('Loading...'))
        : (ar ? 'جاري تجهيز مساحة عملك' : translateText('Preparing your workspace...')))
    : (ar ? 'جارٍ تحميل المحتوى' : translateText('Loading content'));
  return <div className={`workspace-loading workspace-loading--${variant}${theme === 'dark' ? ' is-dark' : ''}${fullScreen ? ' workspace-loading--fullscreen' : ''}`}
    style={loaderStyle}
    role="status" aria-live="polite" aria-busy="true" aria-label={label} dir={ar ? 'rtl' : 'ltr'} lang={ar ? 'ar' : 'en'}>
    <span className="ws-sr-only">{label}</span>
    {variant === 'spinner' ? <div className="ws-splash" aria-hidden="true">
      <div className="ws-brand-loader"><span className="ws-brand-glow"/><span className="ws-brand-ring"/>{!neutralPreviewBoot ? <span className={`ws-brand-mark${loaderBrand?.customLogo ? ' is-custom-logo' : ''}`}>{showCustomInitial ? <span className="ws-brand-mark-initial">{displayName.trim().slice(0, 1).toUpperCase()}</span> : <img src={displayLogo} width="56" height="60" alt=""/>}</span> : null}</div>
      {!neutralPreviewBoot ? <div className="ws-splash-brand"><b dir="auto">{displayName}</b>{displayTagline ? <span dir="auto">{displayTagline}</span> : null}</div> : null}
      <div className="ws-splash-progress"><span/></div>
      {!neutralPreviewBoot && !standaloneOfficialLanding ? <p className="ws-splash-caption">{ar ? 'جاري تجهيز مساحة عملك' : translateText('Preparing your workspace...')}</p> : null}
    </div> :
      <div className="ws-skeleton-content" aria-hidden="true">
        <div className="ws-toolbar ws-panel"><div className="ws-toolbar-tabs">{[0, 1, 2, 3].map(i => <span className={`ws-skeleton ws-tab${i === 0 ? ' ws-accent' : ''}`} key={i}/>)}</div><span className="ws-skeleton ws-toolbar-action"/></div>
        {variant === 'inbox' ? <div className="ws-inbox-grid">
          <div className="ws-panel ws-conversation-list">
            <div className="ws-list-heading"><Line short/><span className="ws-skeleton ws-search"/></div>
            {Array.from({ length: 6 }, (_, i) => <div className={`ws-conversation${i === 0 ? ' is-selected' : ''}`} key={i}><Avatar/><div className="ws-contact-lines"><Line short/><Line/><Line/></div><span className="ws-skeleton ws-unread"/></div>)}
          </div>
          <div className="ws-panel ws-chat">
            <div className="ws-chat-heading"><Avatar/><div className="ws-contact-lines"><Line short/><Line/></div><span className="ws-skeleton ws-dot"/><span className="ws-skeleton ws-dot"/></div>
            <div className="ws-messages"><span className="ws-skeleton ws-date"/>{[0, 1, 2, 3].map(i => <div className={`ws-bubble${i % 2 ? ' ws-bubble-outgoing' : ''}`} key={i}><Line/><Line/><Line short/></div>)}</div>
            <div className="ws-composer"><div className="ws-skeleton ws-input"/><span className="ws-skeleton ws-send ws-accent"/></div>
          </div>
          <div className="ws-panel ws-contact-card"><Avatar/><Line short/><Line/><div className="ws-contact-divider"/>{[0, 1, 2, 3].map(i => <div className="ws-detail-row" key={i}><Line short/><Line/></div>)}</div>
        </div> : variant === 'creator' ? <div className="ws-creator">
          <div className="ws-panel ws-creator-head"><span className="ws-skeleton ws-stat-icon ws-accent"/><div className="ws-contact-lines"><Line short/><Line/></div></div>
          <div className="ws-creator-grid">
            <div className="ws-panel ws-creator-options">{[0, 1, 2].map(i => <div className={`ws-creator-opt${i === 0 ? ' is-accent' : ''}`} key={i}><span className="ws-skeleton ws-stat-icon ws-accent"/><Line short/><Line/></div>)}</div>
            <div className="ws-panel ws-creator-side"><Line short/><Line/><Line/><span className="ws-skeleton ws-creator-cta ws-accent"/></div>
          </div>
          <div className="ws-panel ws-creator-fields">{[0, 1, 2].map(i => <div className="ws-creator-field" key={i}><Line short/><span className="ws-skeleton ws-creator-input"/></div>)}</div>
        </div> : <div className="ws-dashboard">
          <div className="ws-page-heading"><Line short/><Line/></div>
          <div className="ws-stats">{[0, 1, 2, 3].map(i => <div className="ws-panel ws-stat" key={i}><span className="ws-skeleton ws-stat-icon ws-accent"/><Line/><span className="ws-skeleton ws-stat-value"/><Line short/></div>)}</div>
          <div className="ws-dashboard-grid"><div className="ws-panel ws-chart"><Line short/><div className="ws-chart-bars">{[42, 65, 52, 80, 62, 92, 74, 88].map((height, i) => <span className="ws-skeleton" style={{ height: `${height}%` }} key={i}/>)}</div></div>
            <div className="ws-panel ws-activity"><Line short/>{[0, 1, 2, 3].map(i => <div className="ws-conversation" key={i}><Avatar/><div className="ws-contact-lines"><Line/><Line short/></div></div>)}</div></div>
        </div>}
      </div>}
  </div>;
}

export function WorkspaceLoading() {
  const { pathname } = useLocation();
  const variant: Variant = /(?:^|\/)inbox(?:\/|$)/.test(pathname)
    ? 'inbox'
    : isAssetCreatorRoute(pathname)
      ? 'creator'
      : 'dashboard';
  return <WorkspaceSkeleton variant={variant}/>;
}

export function WorkspaceAccessError({ message, onRetry, retryLabel = 'Try again' }: { message: string; onRetry: () => void; retryLabel?: string }) {
  useUILanguage();
  return <div data-platform-entry-error className="grid h-full min-h-0 place-items-center p-6" role="alert"><div><p>{translateText(message)}</p><button type="button" className="mt-3 rounded-lg border px-4 py-2" onClick={onRetry}>{translateText(retryLabel)}</button></div></div>;
}
