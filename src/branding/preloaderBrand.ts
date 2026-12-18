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

export interface PreloaderBrandSnapshot {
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
  mode?: 'light' | 'dark' | 'system';
  customLogo: boolean;
  isCustom: boolean;
}

const WORKSPACE_LOADER_PATH_RE = /^\/(dashboard|admin|crm|contacts|funnels|websites|forms|domains|media-storage|onboarding|auth\/phoenix|template-preview|asset-preview)(\/|$)/i;
const SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|rgba?\([^();]{1,64}\)|hsla?\([^();]{1,64}\))$/;
const MAX_INLINE_LOGO_CHARS = 240_000;

export function isWorkspaceLoaderPath(pathname?: string): boolean {
  const target = pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '');
  return WORKSPACE_LOADER_PATH_RE.test(target);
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

export function readPreloaderBrand(pathname?: string): PreloaderBrandSnapshot | null {
  if (typeof window === 'undefined' || !isWorkspaceLoaderPath(pathname)) return null;
  try {
    const raw = window.localStorage.getItem(PRELOADER_BRAND_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PreloaderBrandSnapshot> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const name = typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim().slice(0, 120) : DEFAULT_BRAND_NAME;
    const logo = sanitizeLogoUrl(parsed.logo);
    const tagline = typeof parsed.tagline === 'string' ? parsed.tagline.trim().slice(0, 160) : '';
    const primary = sanitizeColor(parsed.primary, '#7C3AED');
    const defaultAccent = primary.toLowerCase() === '#7c3aed' ? '#A78BFA' : mixHexWithWhite(primary, 0.52, '#A78BFA');
    const defaultSoft = primary.toLowerCase() === '#7c3aed' ? '#EDE9FE' : mixHexWithWhite(primary, 0.12, '#EDE9FE');
    const accent = parsed.accent ? sanitizeColor(parsed.accent, defaultAccent) : defaultAccent;
    const soft = parsed.soft ? sanitizeColor(parsed.soft, defaultSoft) : defaultSoft;
    const hover = parsed.hover ? sanitizeColor(parsed.hover, primary) : primary;
    const darkBg = parsed.darkBg ? sanitizeColor(parsed.darkBg, '#0F172A') : undefined;
    const theme = typeof parsed.theme === 'string' && /^[a-z]{3,20}$/.test(parsed.theme) ? parsed.theme : undefined;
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
      (Boolean(theme) && theme !== 'violet') ||
      name.toLowerCase() !== DEFAULT_BRAND_NAME.toLowerCase() ||
      primary.toLowerCase() !== '#7c3aed';
    if (!isCustom) return null;
    return {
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
      ...(theme ? { theme } : {}),
      themeBrightness,
      ...(mode ? { mode } : {}),
      customLogo,
      isCustom,
    };
  } catch {
    return null;
  }
}

export function applyPreloaderBrandToDom(snapshot: PreloaderBrandSnapshot | null): void {
  if (typeof document === 'undefined') return;
  const preloader = document.getElementById('app-preloader');
  if (!preloader) return;

  const markWrap = preloader.querySelector<HTMLElement>('.pre-mark');
  const img = preloader.querySelector<HTMLImageElement>('.pre-mark img');
  const title = preloader.querySelector<HTMLElement>('.pre-title');
  const defaultSubs = preloader.querySelectorAll<HTMLElement>('.pre-sub:not(.pre-custom-sub)');
  let customSub = preloader.querySelector<HTMLElement>('.pre-custom-sub');

  if (!snapshot || !snapshot.isCustom || !isWorkspaceLoaderPath()) {
    preloader.style.removeProperty('--pre-primary');
    preloader.style.removeProperty('--pre-accent');
    preloader.style.removeProperty('--pre-soft');
    markWrap?.classList.remove('is-custom-logo');
    if (img && img.getAttribute('src') !== '/upclick-mark.svg') img.setAttribute('src', '/upclick-mark.svg');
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

  if (img) {
    if (snapshot.customLogo && snapshot.logo) {
      markWrap?.classList.add('is-custom-logo');
      if (img.getAttribute('src') !== snapshot.logo) img.setAttribute('src', snapshot.logo);
    } else {
      markWrap?.classList.remove('is-custom-logo');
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
  mode?: 'light' | 'dark' | 'system' | null;
} | null): void {
  if (typeof window === 'undefined') return;
  if (!input) {
    clearPreloaderBrand();
    return;
  }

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
  const theme = typeof input.theme === 'string' && /^[a-z]{3,20}$/.test(input.theme) ? input.theme : undefined;
  const themeBrightness = typeof input.themeBrightness === 'number' && Number.isFinite(input.themeBrightness)
    ? Math.max(-40, Math.min(40, Math.round(input.themeBrightness)))
    : 0;
  const mode = input.mode === 'light' || input.mode === 'dark' || input.mode === 'system' ? input.mode : undefined;
  const customLogo = Boolean(preferredLogo);
  const isCustom =
    customLogo ||
    logoSize !== 100 ||
    themeBrightness !== 0 ||
    (Boolean(theme) && theme !== 'violet') ||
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
    name,
    logo: inlinedLogo || preferredLogo,
    logoSize,
    tagline,
    primary,
    hover,
    accent,
    soft,
    ...(darkBg ? { darkBg } : {}),
    ...(theme ? { theme } : {}),
    themeBrightness,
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
          ...(theme ? { theme } : {}),
          themeBrightness,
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
