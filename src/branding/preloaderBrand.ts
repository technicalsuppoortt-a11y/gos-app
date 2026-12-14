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
  tagline: string;
  primary: string;
  accent: string;
  soft: string;
  customLogo: boolean;
  isCustom: boolean;
}

const WORKSPACE_LOADER_PATH_RE = /^\/(dashboard|admin|crm|funnels|websites|domains|onboarding|auth\/phoenix)(\/|$)/i;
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
    const customLogo = Boolean(logo);
    const isCustom = customLogo || name.toLowerCase() !== DEFAULT_BRAND_NAME.toLowerCase() || primary.toLowerCase() !== '#7c3aed';
    if (!isCustom) return null;
    return { name, logo, tagline, primary, accent, soft, customLogo, isCustom };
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
  tagline?: string | null;
  primary?: string | null;
  accent?: string | null;
  soft?: string | null;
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
  const tagline = (input.tagline || '').trim().slice(0, 160);
  const primary = sanitizeColor(input.primary, '#7C3AED');
  const defaultAccent = primary.toLowerCase() === '#7c3aed' ? '#A78BFA' : mixHexWithWhite(primary, 0.52, '#A78BFA');
  const defaultSoft = primary.toLowerCase() === '#7c3aed' ? '#EDE9FE' : mixHexWithWhite(primary, 0.12, '#EDE9FE');
  const accent = input.accent ? sanitizeColor(input.accent, defaultAccent) : defaultAccent;
  const soft = input.soft ? sanitizeColor(input.soft, defaultSoft) : defaultSoft;
  const customLogo = Boolean(preferredLogo);
  const isCustom = customLogo || name.toLowerCase() !== DEFAULT_BRAND_NAME.toLowerCase() || primary.toLowerCase() !== '#7c3aed';

  if (!isCustom) {
    clearPreloaderBrand();
    return;
  }

  const liveSnapshot: PreloaderBrandSnapshot = {
    name,
    logo: preferredLogo,
    tagline,
    primary,
    accent,
    soft,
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
          tagline,
          primary,
          accent,
          soft,
        }),
      );
    } catch {
      /* ignore storage quota errors */
    }
  };

  if (preferredLogo.length <= MAX_INLINE_LOGO_CHARS) {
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
