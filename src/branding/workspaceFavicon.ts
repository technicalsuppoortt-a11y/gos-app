const ICON_SIZE = 64;
export const DEFAULT_FAVICON_HREF = '/favicon.svg';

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
  const image = new Image();
  image.crossOrigin = 'anonymous';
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
  return canvas.toDataURL('image/png');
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
  let active = true;
  let applied = false;
  void squareFavicon(source).then(href => {
    // An earlier workspace must never replace the current workspace's icon.
    if (!active) return;
    icon.href = href;
    icon.type = 'image/png';
    icon.setAttribute('sizes', `${ICON_SIZE}x${ICON_SIZE}`);
    applied = true;
  }).catch(() => {
    // Keep the working default if decoding or cross-origin access fails.
  });
  return () => {
    active = false;
    if (!applied) return;
    for (const [name, value] of Object.entries(previous)) {
      if (value === null) icon.removeAttribute(name);
      else icon.setAttribute(name, value);
    }
  };
}
