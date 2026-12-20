import { resolveCachedInlineLogo } from './preloaderBrand';

const ICON_SIZE = 64;
export const DEFAULT_FAVICON_HREF = '/favicon.svg';
const renderedFaviconCache = new Map<string, string>();

/** Reset browser tab icon back to the platform default mark. */
export function resetWorkspaceFavicon(): void {
  if (typeof document === 'undefined') return;
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!icon) return;
  icon.setAttribute('href', DEFAULT_FAVICON_HREF);
  icon.setAttribute('type', 'image/svg+xml');
  icon.removeAttribute('sizes');
}

/** Fit the full logo inside a square so browsers cannot stretch wide/tall brands. */
async function squareFavicon(source: string): Promise<string> {
  const cached = renderedFaviconCache.get(source);
  if (cached) return cached;

  const image = new Image();
  if (!source.startsWith('data:')) {
    image.crossOrigin = 'anonymous';
  }
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('Could not load workspace icon'));
    image.src = source;
  });
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('Empty workspace icon');

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ICON_SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas unavailable');
  const scale = ICON_SIZE / Math.max(image.naturalWidth, image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  context.drawImage(image, (ICON_SIZE - width) / 2, (ICON_SIZE - height) / 2, width, height);
  const dataUrl = canvas.toDataURL('image/png');
  renderedFaviconCache.set(source, dataUrl);
  if (renderedFaviconCache.size > 24) {
    const oldest = renderedFaviconCache.keys().next().value;
    if (oldest) renderedFaviconCache.delete(oldest);
  }
  return dataUrl;
}

/** Return cleanup immediately, including while the logo is still loading. */
export function applyWorkspaceFavicon(source: string): () => void {
  if (typeof document === 'undefined') return () => {};
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!icon) return () => {};
  const previous = {
    href: icon.getAttribute('href') || DEFAULT_FAVICON_HREF,
    type: icon.getAttribute('type') || 'image/svg+xml',
    sizes: icon.getAttribute('sizes'),
  };

  const inlineSource = resolveCachedInlineLogo(source);
  const decodeTarget = inlineSource || source;
  const cachedSquare = renderedFaviconCache.get(decodeTarget) || renderedFaviconCache.get(source);

  let active = true;
  let applied = false;

  if (cachedSquare) {
    icon.href = cachedSquare;
    icon.type = 'image/png';
    icon.setAttribute('sizes', `${ICON_SIZE}x${ICON_SIZE}`);
    applied = true;
  } else if (inlineSource) {
    icon.href = inlineSource;
    if (inlineSource.startsWith('data:image/png')) icon.type = 'image/png';
    else if (inlineSource.startsWith('data:image/svg+xml')) icon.type = 'image/svg+xml';
    else icon.removeAttribute('type');
    applied = true;
  }

  if (!cachedSquare) {
    void squareFavicon(decodeTarget)
      .then(href => {
        // An earlier workspace must never replace the current workspace's icon.
        if (!active) return;
        renderedFaviconCache.set(source, href);
        icon.href = href;
        icon.type = 'image/png';
        icon.setAttribute('sizes', `${ICON_SIZE}x${ICON_SIZE}`);
        applied = true;
      })
      .catch(() => {
        if (!active || applied) return;
        if (/^(https?:\/\/|\/[^/]|data:image\/)/i.test(source)) {
          icon.href = source;
          icon.removeAttribute('type');
          icon.removeAttribute('sizes');
          applied = true;
        }
      });
  }

  return () => {
    active = false;
    if (!applied) return;
    for (const [name, value] of Object.entries(previous)) {
      if (value === null) icon.removeAttribute(name);
      else icon.setAttribute(name, value);
    }
  };
}
