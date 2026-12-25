import {
  resolveThemePaletteWithBrightness,
  sanitizeSidebarSurfaceDark,
  sanitizeSidebarSurfaceLight,
  type SidebarSurfaceDark,
  type SidebarSurfaceLight,
} from './workspaceTheme';

const DEFAULT_BRAND_NAME = 'Upklick';

function isDefaultBrandLogo(url?: string | null): boolean {
  if (!url) return true;
  const clean = url.split('#')[0]!.split('?')[0]!.trim().toLowerCase();
  return (
    !clean ||
    clean === '/upclick-logo.svg' ||
    clean === '/upclick-mark.svg' ||
    clean.endsWith('/upclick-logo.svg') ||
    clean.endsWith('/upclick-mark.svg')
  );
}

export const PRELOADER_BRAND_STORAGE_KEY = 'gos.preloader.brand';
export const BRAND_ISOLATION_VERSION_KEY = 'gos.brand.isolation.v2';
export const BOOT_AUTH_SCOPE_STORAGE_KEY = 'gos.auth.boot_scope.v1';

export interface PreloaderBrandSnapshot {
  uid?: string;
  tenantId?: string;
  name: string;
  logo: string;
  /** Remote logo URL that `logo` is an inline copy of. */
  logoSource?: string;
  logoSize?: number;
  tagline: string;
  primary: string;
  hover?: string;
  accent: string;
  soft: string;
  darkBg?: string;
  theme?: string;
  themeBrightness?: number;
  sidebarSurfaceLight?: SidebarSurfaceLight;
  sidebarSurfaceDark?: SidebarSurfaceDark;
  mode?: 'light' | 'dark' | 'system';
  customLogo: boolean;
  isCustom: boolean;
}

const WORKSPACE_LOADER_PATH_RE = /^\/(dashboard|admin|crm|contacts|funnels|websites|forms|domains|media-storage|onboarding|settings|auth\/phoenix|template-preview|asset-preview|book|product-preview|admin-preview|portal|s|p|site)(\/|$)/i;
const PREVIEW_LOADER_PATH_RE = /^\/(book|template-preview|asset-preview|product-preview|admin-preview|s|p|site)(\/|$)/i;
const SUPER_ADMIN_PATH_RE = /^\/super-admin(\/|$)/i;
const PLATFORM_NON_TENANT_ROLE_RE = /^(SUPER_ADMIN|PLATFORM_SUPPORT|PLATFORM_FINANCE|CUSTOMER|AFFILIATE)$/i;
const WORKSPACE_THEME_NAMES = new Set(['violet']);
const SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|rgba?\([^();]{1,64}\)|hsla?\([^();]{1,64}\))$/;
const MAX_INLINE_LOGO_CHARS = 240_000;

export interface ActiveBootAuthScope {
  principalUid: string;
  activeUid: string;
  activeTenantId: string;
  inheritedOwnerUid: string;
}

/**
 * Persists the principal Firebase Auth scope in localStorage so synchronous pre-paint
 * hydration (`index.html` and React's first pre-auth frame) resolves the active tenant
 * brand even when Firebase Auth v12 persists credentials in IndexedDB instead of localStorage.
 */
export function writeBootAuthScope(
  scope: { uid: string; role?: string | null; tenantId?: string | null } | null,
): void {
  if (typeof window === 'undefined') return;
  try {
    if (!scope || !scope.uid || !scope.uid.trim()) {
      window.localStorage.setItem(
        BOOT_AUTH_SCOPE_STORAGE_KEY,
        JSON.stringify({ uid: '', signedOut: true, updatedAt: Date.now() }),
      );
      return;
    }
    window.localStorage.setItem(
      BOOT_AUTH_SCOPE_STORAGE_KEY,
      JSON.stringify({
        uid: scope.uid.trim(),
        role: typeof scope.role === 'string' ? scope.role.trim().toUpperCase() : '',
        tenantId: typeof scope.tenantId === 'string' ? scope.tenantId.trim() : '',
        signedOut: false,
        updatedAt: Date.now(),
      }),
    );
  } catch {
    /* ignore restricted storage errors */
  }
}

/** Synchronously inspects Firebase Auth, persisted boot scope, and impersonation keys in localStorage before Redux hydrates. */
export function readActiveBootAuthScope(): ActiveBootAuthScope {
  const empty: ActiveBootAuthScope = {
    principalUid: '',
    activeUid: '',
    activeTenantId: '',
    inheritedOwnerUid: '',
  };
  if (typeof window === 'undefined') return empty;
  try {
    let principalUid = '';
    let principalRole = '';
    let principalTenantId = '';

    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith('firebase:authUser:')) continue;
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as { uid?: unknown } | null;
      if (parsed && typeof parsed.uid === 'string' && parsed.uid.trim()) {
        principalUid = parsed.uid.trim();
        break;
      }
    }

    const rawBootScope = window.localStorage.getItem(BOOT_AUTH_SCOPE_STORAGE_KEY);
    if (rawBootScope) {
      try {
        const parsedScope = JSON.parse(rawBootScope) as {
          uid?: unknown;
          role?: unknown;
          tenantId?: unknown;
          signedOut?: unknown;
        } | null;
        if (!principalUid && parsedScope?.signedOut === true) {
          return empty;
        }
        const scopeUid = typeof parsedScope?.uid === 'string' ? parsedScope.uid.trim() : '';
        if (!principalUid && scopeUid) {
          principalUid = scopeUid;
        }
        if (scopeUid && scopeUid === principalUid) {
          principalRole = typeof parsedScope?.role === 'string' ? parsedScope.role.trim().toUpperCase() : '';
          principalTenantId = typeof parsedScope?.tenantId === 'string' ? parsedScope.tenantId.trim() : '';
        }
      } catch {
        /* ignore malformed boot scope JSON */
      }
    } else if (!principalUid) {
      // First-reload migration fallback before `gos.auth.boot_scope.v1` has been written once.
      const rawPre = window.localStorage.getItem(PRELOADER_BRAND_STORAGE_KEY);
      if (rawPre) {
        try {
          const parsedPre = JSON.parse(rawPre) as { uid?: unknown; tenantId?: unknown } | null;
          if (typeof parsedPre?.uid === 'string' && parsedPre.uid.trim()) {
            principalUid = parsedPre.uid.trim();
            principalTenantId = typeof parsedPre.tenantId === 'string' ? parsedPre.tenantId.trim() : '';
          }
        } catch {
          /* ignore */
        }
      }
      if (!principalUid) {
        const rawWs = window.localStorage.getItem('gos.ws.appearance.active.v1');
        if (rawWs) {
          try {
            const parsedWs = JSON.parse(rawWs) as { uid?: unknown; tenantId?: unknown } | null;
            if (typeof parsedWs?.uid === 'string' && parsedWs.uid.trim()) {
              principalUid = parsedWs.uid.trim();
              principalTenantId = typeof parsedWs.tenantId === 'string' ? parsedWs.tenantId.trim() : '';
            }
          } catch {
            /* ignore */
          }
        }
      }
    }

    if (!principalUid) return empty;

    const rawImp = window.localStorage.getItem(`gos.impersonation.v1:${principalUid}`);
    if (rawImp) {
      const imp = JSON.parse(rawImp) as {
        targetId?: unknown;
        targetTenantId?: unknown;
        principalRole?: unknown;
      } | null;
      if (imp && typeof imp.targetId === 'string' && imp.targetId.trim() && imp.targetId.trim() !== principalUid) {
        const effectivePrincipalRole =
          typeof imp.principalRole === 'string' && imp.principalRole.trim()
            ? imp.principalRole.trim().toUpperCase()
            : principalRole;
        return {
          principalUid,
          activeUid: imp.targetId.trim(),
          activeTenantId: typeof imp.targetTenantId === 'string' ? imp.targetTenantId.trim() : '',
          inheritedOwnerUid: effectivePrincipalRole === 'ADMIN' ? principalUid : '',
        };
      }
    }

    if (principalRole && PLATFORM_NON_TENANT_ROLE_RE.test(principalRole)) {
      return {
        principalUid,
        activeUid: '',
        activeTenantId: '',
        inheritedOwnerUid: '',
      };
    }

    return {
      principalUid,
      activeUid: principalUid,
      activeTenantId: principalTenantId,
      inheritedOwnerUid: '',
    };
  } catch {
    return empty;
  }
}

let isolationMigrationChecked = false;

/** Purges legacy unscoped or cross-account leaked brand caches (`TSTY`, unscoped preloader, foreign active brand). */
export function sanitizeBrandCachesForScope(expectedUid?: string | null, allowedInheritedOwnerUid?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!isolationMigrationChecked) {
      isolationMigrationChecked = true;
      if (window.localStorage.getItem(BRAND_ISOLATION_VERSION_KEY) !== '1') {
        const keysToRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const key = window.localStorage.key(i);
          if (!key) continue;
          if (key === PRELOADER_BRAND_STORAGE_KEY) {
            try {
              const parsed = JSON.parse(window.localStorage.getItem(key) || 'null') as { uid?: unknown; name?: unknown } | null;
              if (!parsed || typeof parsed.uid !== 'string' || !parsed.uid.trim() || /^(tsty|testy)$/i.test(String(parsed.name || '').trim())) {
                keysToRemove.push(key);
              }
            } catch {
              keysToRemove.push(key);
            }
          } else if (key.startsWith('gos.booking.brand.')) {
            try {
              const parsed = JSON.parse(window.localStorage.getItem(key) || 'null') as { fromSnapshot?: unknown } | null;
              if (!parsed || parsed.fromSnapshot !== true) {
                keysToRemove.push(key);
              }
            } catch {
              keysToRemove.push(key);
            }
          } else if (key === 'gos.ws.appearance.active.v1' || key.startsWith('gos.ws.appearance.v1:')) {
            try {
              const parsed = JSON.parse(window.localStorage.getItem(key) || 'null') as {
                brandVerifiedOwnerUid?: unknown;
                values?: { name?: unknown };
              } | null;
              const cachedName = String(parsed?.values?.name || '').trim();
              if (/^(tsty|testy)$/i.test(cachedName) && !parsed?.brandVerifiedOwnerUid) {
                keysToRemove.push(key);
              }
            } catch {
              keysToRemove.push(key);
            }
          }
        }
        for (const key of keysToRemove) {
          window.localStorage.removeItem(key);
        }
        window.localStorage.setItem(BRAND_ISOLATION_VERSION_KEY, '1');
      }
    }

    const activeUid = (expectedUid ?? '').trim();
    if (!activeUid) return;
    const inheritedUid = (allowedInheritedOwnerUid ?? '').trim();

    const rawPreloader = window.localStorage.getItem(PRELOADER_BRAND_STORAGE_KEY);
    if (rawPreloader) {
      try {
        const parsed = JSON.parse(rawPreloader) as { uid?: unknown } | null;
        if (!parsed || typeof parsed.uid !== 'string' || parsed.uid !== activeUid) {
          window.localStorage.removeItem(PRELOADER_BRAND_STORAGE_KEY);
        }
      } catch {
        window.localStorage.removeItem(PRELOADER_BRAND_STORAGE_KEY);
      }
    }

    const rawActiveWs = window.localStorage.getItem('gos.ws.appearance.active.v1');
    if (rawActiveWs) {
      try {
        const parsed = JSON.parse(rawActiveWs) as { uid?: unknown } | null;
        if (!parsed || typeof parsed.uid !== 'string' || parsed.uid !== activeUid) {
          window.localStorage.removeItem('gos.ws.appearance.active.v1');
        }
      } catch {
        window.localStorage.removeItem('gos.ws.appearance.active.v1');
      }
    }

    const rawPhoenix = window.localStorage.getItem('gos.phoenix.brand.active.v1');
    if (rawPhoenix) {
      try {
        const parsed = JSON.parse(rawPhoenix) as { uid?: unknown } | null;
        const pUid = typeof parsed?.uid === 'string' ? parsed.uid : '';
        if (!pUid || (pUid !== activeUid && (!inheritedUid || pUid !== inheritedUid))) {
          window.localStorage.removeItem('gos.phoenix.brand.active.v1');
        }
      } catch {
        window.localStorage.removeItem('gos.phoenix.brand.active.v1');
      }
    }
  } catch {
    /* ignore storage access errors */
  }
}

export function isWorkspaceLoaderPath(pathname?: string): boolean {
  const target = pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '');
  return WORKSPACE_LOADER_PATH_RE.test(target);
}

export function isPreviewLoaderPath(pathname?: string): boolean {
  const target = pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '');
  return PREVIEW_LOADER_PATH_RE.test(target);
}

export function extractBrandMark(src: string): string {
  const prefix = 'data:image/svg+xml;charset=utf-8,';
  if (!src || !src.startsWith(prefix) || typeof DOMParser === 'undefined') return '';
  try {
    const svg = new DOMParser().parseFromString(decodeURIComponent(src.slice(prefix.length)), 'image/svg+xml');
    const mark = svg.querySelector('[data-brand-mark="true"]');
    if (!mark?.children.length) return '';
    const defs = svg.querySelector('defs')?.outerHTML ?? '';
    return prefix + encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="-120 -120 240 240">${defs}${mark.innerHTML}</svg>`,
    );
  } catch {
    return '';
  }
}

function sanitizeColor(value: unknown, fallback: string): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return SAFE_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

function mixHexWithWhite(hexColor: string, weight: number, fallback: string): string {
  const m = hexColor.trim().match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
  if (!m) return fallback;
  const raw = m[1]!.length === 3 ? [...m[1]!].map(c => c + c).join('') : m[1]!;
  const channels = [0, 2, 4].map(i => {
    const c = parseInt(raw.slice(i, i + 2), 16);
    return Math.round(c * weight + 255 * (1 - weight))
      .toString(16)
      .padStart(2, '0');
  });
  return `#${channels.join('')}`;
}

function sanitizeLogoUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || isDefaultBrandLogo(trimmed)) return '';
  if (/^(https?:\/\/|\/[^/]|data:image\/(png|jpeg|jpg|webp|gif|svg\+xml)[;,])/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

function readBookingSlugBrand(pathname?: string): PreloaderBrandSnapshot | null {
  const target = pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '');
  const match = target.match(/^\/book\/([^/?#]+)/i);
  if (!match?.[1] || typeof window === 'undefined') return null;
  try {
    const slug = decodeURIComponent(match[1]).trim().toLowerCase();
    let snap: { name?: unknown; logoUrl?: unknown; color?: unknown } | undefined;
    const directRaw = window.localStorage.getItem('gos.booking.brand.' + slug);
    if (directRaw) {
      const parsedDirect = JSON.parse(directRaw) as { name?: unknown; logoUrl?: unknown; color?: unknown; fromSnapshot?: unknown } | null;
      if (parsedDirect && typeof parsedDirect === 'object' && parsedDirect.fromSnapshot === true) {
        snap = parsedDirect;
      }
    }
    if (!snap) {
      const raw = window.localStorage.getItem('gos.booking-links.v1');
      const pages = raw ? (JSON.parse(raw) as Array<{ slug?: unknown; brandSnapshot?: { name?: unknown; logoUrl?: unknown; color?: unknown } }>) : null;
      if (Array.isArray(pages)) {
        const hit = pages.find(p => typeof p?.slug === 'string' && p.slug.trim().toLowerCase() === slug && p.brandSnapshot);
        snap = hit?.brandSnapshot;
      }
    }
    if (!snap || typeof snap !== 'object') return null;
    const name = typeof snap.name === 'string' && snap.name.trim() ? snap.name.trim().slice(0, 120) : DEFAULT_BRAND_NAME;
    const logo = sanitizeLogoUrl(snap.logoUrl);
    const primary = sanitizeColor(snap.color, '#7C3AED');
    const accent = primary.toLowerCase() === '#7c3aed' ? '#A78BFA' : mixHexWithWhite(primary, 0.52, '#A78BFA');
    const soft = primary.toLowerCase() === '#7c3aed' ? '#EDE9FE' : mixHexWithWhite(primary, 0.12, '#EDE9FE');
    const customLogo = Boolean(logo);
    const isCustom = customLogo || name.toLowerCase() !== DEFAULT_BRAND_NAME.toLowerCase() || primary.toLowerCase() !== '#7c3aed';
    if (!isCustom) return null;
    return { name, logo, logoSize: 100, tagline: '', primary, hover: primary, accent, soft, customLogo, isCustom: true };
  } catch {
    return null;
  }
}

function readFallbackPreloaderFromCachedAppearance(
  scopeUid: string,
  activeTenantId: string,
  inheritedOwnerUid: string,
): PreloaderBrandSnapshot | null {
  try {
    let wsVals: Record<string, unknown> | null = null;
    let resolvedTenantId = activeTenantId;
    if (activeTenantId) {
      const scopedWsRaw = window.localStorage.getItem(`gos.ws.appearance.v1:${scopeUid}:${activeTenantId}`);
      if (scopedWsRaw) {
        const parsedScoped = JSON.parse(scopedWsRaw) as {
          values?: Record<string, unknown>;
          brandVerifiedOwnerUid?: unknown;
        } | null;
        if (parsedScoped?.values && typeof parsedScoped.values === 'object') {
          const candName = String(parsedScoped.values.name || '').trim();
          if (!/^(tsty|testy)$/i.test(candName) || parsedScoped.brandVerifiedOwnerUid === scopeUid) {
            wsVals = parsedScoped.values;
          }
        }
      }
    }
    if (!wsVals) {
      const activeWsRaw = window.localStorage.getItem('gos.ws.appearance.active.v1');
      if (activeWsRaw) {
        const parsedActive = JSON.parse(activeWsRaw) as {
          uid?: unknown;
          tenantId?: unknown;
          values?: Record<string, unknown>;
          brandVerifiedOwnerUid?: unknown;
        } | null;
        if (
          parsedActive &&
          parsedActive.uid === scopeUid &&
          parsedActive.values &&
          typeof parsedActive.values === 'object'
        ) {
          const candName = String(parsedActive.values.name || '').trim();
          if (!/^(tsty|testy)$/i.test(candName) || parsedActive.brandVerifiedOwnerUid === scopeUid) {
            wsVals = parsedActive.values;
            if (!resolvedTenantId && typeof parsedActive.tenantId === 'string') {
              resolvedTenantId = parsedActive.tenantId;
            }
          }
        }
      }
    }

    let phxBrand: {
      name?: unknown;
      tagline?: unknown;
      theme?: { paletteId?: unknown; light?: { primary?: unknown; buttonBackground?: unknown } };
    } | null = null;
    let phxLogo = '';
    const rawPhoenix = window.localStorage.getItem('gos.phoenix.brand.active.v1');
    if (rawPhoenix) {
      const parsedPhx = JSON.parse(rawPhoenix) as {
        uid?: unknown;
        logo?: unknown;
        brand?: {
          name?: unknown;
          tagline?: unknown;
          theme?: { paletteId?: unknown; light?: { primary?: unknown; buttonBackground?: unknown } };
        };
      } | null;
      const phxUid = typeof parsedPhx?.uid === 'string' ? parsedPhx.uid : '';
      if (
        phxUid &&
        (phxUid === scopeUid || (inheritedOwnerUid && phxUid === inheritedOwnerUid)) &&
        parsedPhx?.brand &&
        typeof parsedPhx.brand === 'object'
      ) {
        phxBrand = parsedPhx.brand;
        phxLogo = typeof parsedPhx.logo === 'string' ? parsedPhx.logo : '';
      }
    }

    if (!wsVals && !phxBrand) return null;

    const wsName = typeof wsVals?.name === 'string' && wsVals.name.trim() ? wsVals.name.trim() : '';
    const phxName = typeof phxBrand?.name === 'string' && phxBrand.name.trim() ? phxBrand.name.trim() : '';
    const name = (
      (wsName && wsName.toLowerCase() !== DEFAULT_BRAND_NAME.toLowerCase() ? wsName : phxName || wsName) ||
      DEFAULT_BRAND_NAME
    ).slice(0, 120);

    const wsLogo = sanitizeLogoUrl(wsVals?.logoUrl);
    const cleanPhxLogo = sanitizeLogoUrl(phxLogo);
    const rawLogo = wsLogo || cleanPhxLogo;
    const extracted = rawLogo ? extractBrandMark(rawLogo) : '';
    const preferredLogo = extracted || rawLogo;
    const inlined = preferredLogo && !preferredLogo.startsWith('data:') ? readInlinedLogo(preferredLogo) : '';
    const logo = inlined || preferredLogo;

    const rawTheme = typeof wsVals?.theme === 'string' && WORKSPACE_THEME_NAMES.has(wsVals.theme)
      ? (wsVals.theme as Parameters<typeof resolveThemePaletteWithBrightness>[0])
      : 'violet';
    const sidebarSurfaceLight = sanitizeSidebarSurfaceLight(wsVals?.sidebarSurfaceLight);
    const sidebarSurfaceDark = sanitizeSidebarSurfaceDark(wsVals?.sidebarSurfaceDark);
    const themeBrightness = typeof wsVals?.themeBrightness === 'number' && Number.isFinite(wsVals.themeBrightness)
      ? Math.max(-40, Math.min(40, Math.round(wsVals.themeBrightness)))
      : 0;
    const logoSize = typeof wsVals?.logoSize === 'number' && Number.isFinite(wsVals.logoSize)
      ? Math.max(60, Math.min(160, Math.round(wsVals.logoSize)))
      : 100;
    const mode = wsVals?.mode === 'light' || wsVals?.mode === 'dark' || wsVals?.mode === 'system'
      ? wsVals.mode
      : undefined;

    const hasExplicitWsTheme = Boolean(
      wsVals &&
        (rawTheme !== 'violet' ||
          themeBrightness !== 0 ||
          Boolean(wsLogo) ||
          wsVals.themeSource === 'workspace' ||
          !phxBrand?.theme),
    );
    const phxPrimary =
      !hasExplicitWsTheme && phxBrand?.theme?.paletteId !== 'dashboard-default'
        ? sanitizeColor(phxBrand?.theme?.light?.primary || phxBrand?.theme?.light?.buttonBackground, '')
        : '';

    const pal = resolveThemePaletteWithBrightness(rawTheme, themeBrightness);
    const primary = phxPrimary || pal.primary;
    const hover = phxPrimary || pal.hover;
    const accent = phxPrimary ? mixHexWithWhite(phxPrimary, 0.52, pal.accent) : pal.accent;
    const soft = phxPrimary ? mixHexWithWhite(phxPrimary, 0.12, pal.soft) : pal.soft;
    const tagline = !hasExplicitWsTheme && typeof phxBrand?.tagline === 'string'
      ? phxBrand.tagline.trim().slice(0, 160)
      : '';
    const customLogo = Boolean(logo);
    const isCustom =
      customLogo ||
      logoSize !== 100 ||
      themeBrightness !== 0 ||
      rawTheme !== 'violet' ||
      name.toLowerCase() !== DEFAULT_BRAND_NAME.toLowerCase() ||
      primary.toLowerCase() !== '#7c3aed';
    if (!isCustom) return null;

    return {
      uid: scopeUid,
      ...(resolvedTenantId ? { tenantId: resolvedTenantId } : {}),
      name,
      logo,
      ...(inlined && preferredLogo ? { logoSource: preferredLogo } : {}),
      logoSize,
      tagline,
      primary,
      hover,
      accent,
      soft,
      darkBg: pal.darkBg,
      theme: rawTheme,
      themeBrightness,
      sidebarSurfaceLight,
      sidebarSurfaceDark,
      ...(mode ? { mode } : {}),
      customLogo,
      isCustom: true,
    };
  } catch {
    return null;
  }
}

export function readPreloaderBrand(pathname?: string, expectedUid?: string | null): PreloaderBrandSnapshot | null {
  if (typeof window === 'undefined' || !isWorkspaceLoaderPath(pathname)) return null;
  const target = pathname ?? window.location.pathname;
  // Isolated public/preview routes must NEVER inherit global workspace preloader caches.
  if (isPreviewLoaderPath(target)) {
    return readBookingSlugBrand(target);
  }
  if (SUPER_ADMIN_PATH_RE.test(target)) return null;
  const bootScope = readActiveBootAuthScope();
  const scopeUid = (expectedUid ?? bootScope.activeUid).trim();
  sanitizeBrandCachesForScope(scopeUid, bootScope.inheritedOwnerUid);
  if (!scopeUid) return null;
  try {
    const raw = window.localStorage.getItem(PRELOADER_BRAND_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PreloaderBrandSnapshot> | null;
      if (parsed && typeof parsed === 'object' && typeof parsed.uid === 'string' && parsed.uid.trim() === scopeUid) {
        const name = typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim().slice(0, 120) : DEFAULT_BRAND_NAME;
        const logo = sanitizeLogoUrl(parsed.logo);
        const tagline = typeof parsed.tagline === 'string' ? parsed.tagline.trim().slice(0, 160) : '';
        const rawStoredTheme = typeof parsed.theme === 'string' ? parsed.theme.trim() : '';
        const migratedLegacyTheme = Boolean(rawStoredTheme && rawStoredTheme !== 'violet');
        const theme = 'violet';
        const sidebarSurfaceLight = sanitizeSidebarSurfaceLight(parsed.sidebarSurfaceLight);
        const sidebarSurfaceDark = sanitizeSidebarSurfaceDark(parsed.sidebarSurfaceDark);
        const primary = migratedLegacyTheme ? '#7C3AED' : sanitizeColor(parsed.primary, '#7C3AED');
        const defaultAccent = primary.toLowerCase() === '#7c3aed' ? '#A78BFA' : mixHexWithWhite(primary, 0.52, '#A78BFA');
        const defaultSoft = primary.toLowerCase() === '#7c3aed' ? '#EDE9FE' : mixHexWithWhite(primary, 0.12, '#EDE9FE');
        const accent = migratedLegacyTheme ? '#A78BFA' : (parsed.accent ? sanitizeColor(parsed.accent, defaultAccent) : defaultAccent);
        const soft = migratedLegacyTheme ? '#EDE9FE' : (parsed.soft ? sanitizeColor(parsed.soft, defaultSoft) : defaultSoft);
        const hover = migratedLegacyTheme ? '#6D28D9' : (parsed.hover ? sanitizeColor(parsed.hover, primary) : primary);
        const darkBg = migratedLegacyTheme ? '#0A0C1B' : (parsed.darkBg ? sanitizeColor(parsed.darkBg, '#0F172A') : undefined);
        const themeBrightness = typeof parsed.themeBrightness === 'number' && Number.isFinite(parsed.themeBrightness)
          ? Math.max(-40, Math.min(40, Math.round(parsed.themeBrightness)))
          : 0;
        const logoSize = typeof parsed.logoSize === 'number' && Number.isFinite(parsed.logoSize)
          ? Math.max(60, Math.min(160, Math.round(parsed.logoSize)))
          : 100;
        const mode = parsed.mode === 'light' || parsed.mode === 'dark' || parsed.mode === 'system' ? parsed.mode : undefined;
        const customLogo = Boolean(logo);
        const isCustom =
          customLogo ||
          logoSize !== 100 ||
          themeBrightness !== 0 ||
          name.toLowerCase() !== DEFAULT_BRAND_NAME.toLowerCase() ||
          primary.toLowerCase() !== '#7c3aed';
        if (isCustom) {
          return {
            uid: scopeUid,
            ...(typeof parsed.tenantId === 'string' && parsed.tenantId ? { tenantId: parsed.tenantId } : {}),
            name,
            logo,
            ...(logo.startsWith('data:') && typeof parsed.logoSource === 'string' ? { logoSource: parsed.logoSource } : {}),
            logoSize,
            tagline,
            primary,
            hover,
            accent,
            soft,
            ...(darkBg ? { darkBg } : {}),
            theme,
            themeBrightness,
            sidebarSurfaceLight,
            sidebarSurfaceDark,
            ...(mode ? { mode } : {}),
            customLogo,
            isCustom,
          };
        }
      }
    }
  } catch {
    /* fall through to cached workspace appearance */
  }
  return readFallbackPreloaderFromCachedAppearance(scopeUid, bootScope.activeTenantId, bootScope.inheritedOwnerUid);
}

export function applyPreloaderBrandToDom(snapshot: PreloaderBrandSnapshot | null): void {
  if (typeof document === 'undefined') return;
  const preloader = document.getElementById('app-preloader');
  if (!preloader) return;

  const markWrap = preloader.querySelector<HTMLElement>('.pre-mark');
  const img = preloader.querySelector<HTMLImageElement>('.pre-mark img');
  let initialEl = preloader.querySelector<HTMLElement>('.pre-mark-initial');
  const title = preloader.querySelector<HTMLElement>('.pre-title');
  const defaultSubs = preloader.querySelectorAll<HTMLElement>('.pre-sub:not(.pre-custom-sub)');
  let customSub = preloader.querySelector<HTMLElement>('.pre-custom-sub');

  if (!snapshot || !snapshot.isCustom || !isWorkspaceLoaderPath()) {
    preloader.style.removeProperty('--pre-primary');
    preloader.style.removeProperty('--pre-accent');
    preloader.style.removeProperty('--pre-soft');
    markWrap?.classList.remove('is-custom-logo');
    if (initialEl) initialEl.remove();
    if (img) {
      img.style.removeProperty('display');
      if (img.getAttribute('src') !== '/upclick-mark.svg') img.setAttribute('src', '/upclick-mark.svg');
    }
    if (title) {
      title.textContent = DEFAULT_BRAND_NAME;
      title.removeAttribute('dir');
    }
    defaultSubs.forEach(el => el.style.removeProperty('display'));
    if (customSub) customSub.style.display = 'none';
    return;
  }

  preloader.style.setProperty('--pre-primary', snapshot.primary);
  preloader.style.setProperty('--pre-accent', snapshot.accent);
  preloader.style.setProperty('--pre-soft', snapshot.soft);

  if (snapshot.customLogo && snapshot.logo) {
    if (initialEl) initialEl.remove();
    markWrap?.classList.add('is-custom-logo');
    if (img) {
      img.style.removeProperty('display');
      if (img.getAttribute('src') !== snapshot.logo) img.setAttribute('src', snapshot.logo);
    }
  } else if (snapshot.name && snapshot.name.toLowerCase() !== DEFAULT_BRAND_NAME.toLowerCase() && markWrap) {
    markWrap.classList.remove('is-custom-logo');
    if (img) img.style.display = 'none';
    if (!initialEl) {
      initialEl = document.createElement('span');
      initialEl.className = 'pre-mark-initial';
      markWrap.appendChild(initialEl);
    }
    initialEl.textContent = snapshot.name.trim().slice(0, 1).toUpperCase();
  } else {
    if (initialEl) initialEl.remove();
    markWrap?.classList.remove('is-custom-logo');
    if (img) {
      img.style.removeProperty('display');
      if (img.getAttribute('src') !== '/upclick-mark.svg') img.setAttribute('src', '/upclick-mark.svg');
    }
  }

  if (title) {
    title.textContent = snapshot.name || DEFAULT_BRAND_NAME;
    title.setAttribute('dir', 'auto');
  }

  defaultSubs.forEach(el => {
    el.style.display = 'none';
  });

  if (snapshot.tagline) {
    if (!customSub && title) {
      customSub = document.createElement('span');
      customSub.className = 'pre-sub pre-custom-sub';
      customSub.setAttribute('dir', 'auto');
      title.insertAdjacentElement('afterend', customSub);
    }
    if (customSub) {
      customSub.textContent = snapshot.tagline;
      customSub.style.display = 'block';
    }
  } else if (customSub) {
    customSub.style.display = 'none';
  }
}

let lastThumbnailSource = '';
let lastThumbnailDataUrl = '';

/** Seeds an in-memory compact inline copy of a freshly uploaded logo URL so preloader & favicon caching skip network/CORS roundtrips. */
export function primePreloaderLogoThumbnail(sourceUrl: string, compactDataUrl: string): void {
  const cleanSource = sourceUrl.trim();
  const cleanData = compactDataUrl.trim();
  if (!cleanSource || !cleanData.startsWith('data:image/') || cleanData.length > MAX_INLINE_LOGO_CHARS) return;
  lastThumbnailSource = cleanSource;
  lastThumbnailDataUrl = cleanData;
}

async function compactLogoDataUrl(source: string): Promise<string> {
  if (source === lastThumbnailSource && lastThumbnailDataUrl) return lastThumbnailDataUrl;
  if (typeof Image === 'undefined' || typeof document === 'undefined') return '';
  const image = new Image();
  image.crossOrigin = 'anonymous';
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('Logo decode failed'));
    image.src = source;
  });
  if (!image.naturalWidth || !image.naturalHeight) return '';
  const maxDim = 128;
  const scale = Math.min(1, maxDim / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(image, 0, 0, width, height);
  const compact = canvas.toDataURL('image/png');
  lastThumbnailSource = source;
  lastThumbnailDataUrl = compact;
  return compact;
}

/** The stored inline copy of `source`, when one was already captured. */
function readInlinedLogo(source: string): string {
  if (source === lastThumbnailSource && lastThumbnailDataUrl) return lastThumbnailDataUrl;
  if (typeof window === 'undefined') return '';
  try {
    const raw = window.localStorage.getItem(PRELOADER_BRAND_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) as { logo?: unknown; logoSource?: unknown } | null : null;
    return parsed && parsed.logoSource === source && typeof parsed.logo === 'string' && parsed.logo.startsWith('data:image/')
      ? parsed.logo
      : '';
  } catch {
    return '';
  }
}

/** Returns an already-inlined `data:image/*` copy for `source` if available, allowing 0ms logo/favicon paint on reload. */
export function resolveCachedInlineLogo(source?: string | null): string {
  const clean = sanitizeLogoUrl(source);
  if (!clean) return '';
  if (clean.startsWith('data:image/')) return clean;
  return readInlinedLogo(clean);
}

export function clearPreloaderBrand(): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(PRELOADER_BRAND_STORAGE_KEY);
    } catch {
      /* ignore restricted storage */
    }
  }
  applyPreloaderBrandToDom(null);
}

export function writePreloaderBrand(input: {
  uid?: string | null;
  tenantId?: string | null;
  name?: string | null;
  logo?: string | null;
  logoSize?: number | null;
  tagline?: string | null;
  primary?: string | null;
  hover?: string | null;
  accent?: string | null;
  soft?: string | null;
  darkBg?: string | null;
  theme?: string | null;
  themeBrightness?: number | null;
  sidebarSurfaceLight?: SidebarSurfaceLight | null;
  sidebarSurfaceDark?: SidebarSurfaceDark | null;
  mode?: 'light' | 'dark' | 'system' | null;
} | null): void {
  if (typeof window === 'undefined') return;
  if (isPreviewLoaderPath() || SUPER_ADMIN_PATH_RE.test(window.location.pathname)) return;
  if (!input) {
    clearPreloaderBrand();
    return;
  }
  const ownerUid = (input.uid || readActiveBootAuthScope().activeUid || '').trim();
  if (!ownerUid) return;
  const ownerTenantId = (input.tenantId || '').trim();

  const name = (input.name || '').trim() || DEFAULT_BRAND_NAME;
  const rawLogo = sanitizeLogoUrl(input.logo);
  const extractedMark = rawLogo ? extractBrandMark(rawLogo) : '';
  const preferredLogo = extractedMark || rawLogo;
  const logoSize = typeof input.logoSize === 'number' && Number.isFinite(input.logoSize)
    ? Math.max(60, Math.min(160, Math.round(input.logoSize)))
    : 100;
  const tagline = (input.tagline || '').trim().slice(0, 160);
  const primary = sanitizeColor(input.primary, '#7C3AED');
  const hover = input.hover ? sanitizeColor(input.hover, primary) : primary;
  const defaultAccent = primary.toLowerCase() === '#7c3aed' ? '#A78BFA' : mixHexWithWhite(primary, 0.52, '#A78BFA');
  const defaultSoft = primary.toLowerCase() === '#7c3aed' ? '#EDE9FE' : mixHexWithWhite(primary, 0.12, '#EDE9FE');
  const accent = input.accent ? sanitizeColor(input.accent, defaultAccent) : defaultAccent;
  const soft = input.soft ? sanitizeColor(input.soft, defaultSoft) : defaultSoft;
  const darkBg = input.darkBg ? sanitizeColor(input.darkBg, '#0F172A') : undefined;
  const theme = 'violet';
  const sidebarSurfaceLight = sanitizeSidebarSurfaceLight(input.sidebarSurfaceLight);
  const sidebarSurfaceDark = sanitizeSidebarSurfaceDark(input.sidebarSurfaceDark);
  const themeBrightness = typeof input.themeBrightness === 'number' && Number.isFinite(input.themeBrightness)
    ? Math.max(-40, Math.min(40, Math.round(input.themeBrightness)))
    : 0;
  const mode = input.mode === 'light' || input.mode === 'dark' || input.mode === 'system' ? input.mode : undefined;
  const customLogo = Boolean(preferredLogo);
  const isCustom =
    customLogo ||
    logoSize !== 100 ||
    themeBrightness !== 0 ||
    name.toLowerCase() !== DEFAULT_BRAND_NAME.toLowerCase() ||
    primary.toLowerCase() !== '#7c3aed';

  if (!isCustom) {
    clearPreloaderBrand();
    return;
  }

  // Remote logos are inlined as a compact data URL (like the tab favicon) so
  // the next boot paints the mark immediately instead of waiting on the network.
  const remoteLogo = Boolean(preferredLogo) && !preferredLogo.startsWith('data:');
  const inlinedLogo = remoteLogo ? readInlinedLogo(preferredLogo) : '';

  const liveSnapshot: PreloaderBrandSnapshot = {
    uid: ownerUid,
    ...(ownerTenantId ? { tenantId: ownerTenantId } : {}),
    name,
    logo: inlinedLogo || preferredLogo,
    logoSize,
    tagline,
    primary,
    hover,
    accent,
    soft,
    ...(darkBg ? { darkBg } : {}),
    theme,
    themeBrightness,
    sidebarSurfaceLight,
    sidebarSurfaceDark,
    ...(mode ? { mode } : {}),
    customLogo,
    isCustom: true,
  };
  applyPreloaderBrandToDom(liveSnapshot);

  const persist = (logoToStore: string) => {
    try {
      window.localStorage.setItem(
        PRELOADER_BRAND_STORAGE_KEY,
        JSON.stringify({
          uid: ownerUid,
          ...(ownerTenantId ? { tenantId: ownerTenantId } : {}),
          name,
          logo: logoToStore,
          ...(remoteLogo && logoToStore.startsWith('data:') ? { logoSource: preferredLogo } : {}),
          logoSize,
          tagline,
          primary,
          hover,
          accent,
          soft,
          ...(darkBg ? { darkBg } : {}),
          theme,
          themeBrightness,
          sidebarSurfaceLight,
          sidebarSurfaceDark,
          ...(mode ? { mode } : {}),
        }),
      );
    } catch {
      /* ignore storage quota errors */
    }
  };

  if (remoteLogo) {
    if (inlinedLogo) {
      persist(inlinedLogo);
    } else {
      persist(preferredLogo.length <= MAX_INLINE_LOGO_CHARS ? preferredLogo : '');
      void compactLogoDataUrl(preferredLogo)
        .then(compact => {
          if (compact && compact.length <= MAX_INLINE_LOGO_CHARS) persist(compact);
        })
        .catch(() => {});
    }
  } else if (preferredLogo.length <= MAX_INLINE_LOGO_CHARS) {
    persist(preferredLogo);
  } else if (preferredLogo.startsWith('data:image/')) {
    if (preferredLogo === lastThumbnailSource && lastThumbnailDataUrl) {
      persist(lastThumbnailDataUrl);
    } else {
      persist('');
      void compactLogoDataUrl(preferredLogo)
        .then(compact => {
          if (compact && compact.length <= MAX_INLINE_LOGO_CHARS) persist(compact);
        })
        .catch(() => {});
    }
  } else {
    persist('');
  }
}
