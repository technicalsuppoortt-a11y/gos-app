/** Keep modal/sheet UI inside the workspace's CSS/theme boundary.
 * The header also contains a .brand-engine-module portal, so selecting the
 * first module would attach dialogs to the compact toolbar instead.
 */
export function brandEnginePortalContainer(): HTMLElement | undefined {
  if (typeof document === 'undefined') return undefined;
  return document.querySelector<HTMLElement>('.launch-brand-content > .brand-engine-module')
    ?? document.querySelector<HTMLElement>('.brand-engine-module:not(.launch-brand-toolbar):not([data-lb-floating-portal])')
    ?? undefined;
}

/**
 * Unzoomed, unclipped floating portal root on document.body for Popper-positioned
 * primitives (Tooltip, Popover, Select). Because .launch-brand-page uses CSS zoom
 * and .brand-engine-module uses transform/overflow:hidden, portaling Popper wrappers
 * inside them shifts getBoundingClientRect() coordinates and clips header tooltips.
 */
export function brandEngineFloatingPortalContainer(): HTMLElement | undefined {
  if (typeof document === 'undefined') return undefined;
  let host = document.querySelector<HTMLElement>('[data-lb-floating-portal]');
  if (!host) {
    host = document.createElement('div');
    host.setAttribute('data-lb-floating-portal', 'true');
    host.className = 'brand-engine-module';
    document.body.appendChild(host);
  }
  const source = brandEnginePortalContainer() ?? document.documentElement;
  const isDark = source.classList.contains('dark') || document.documentElement.classList.contains('dark');
  host.classList.toggle('dark', isDark);
  const dir = source.getAttribute('dir') || document.documentElement.getAttribute('dir') || 'ltr';
  if (host.getAttribute('dir') !== dir) host.setAttribute('dir', dir);
  return host;
}

export function syncBrandEngineFloatingPortal(theme: 'light' | 'dark', language: string): void {
  if (typeof document === 'undefined') return;
  const host = document.querySelector<HTMLElement>('[data-lb-floating-portal]');
  if (!host) return;
  host.classList.toggle('dark', theme === 'dark');
  host.setAttribute('dir', language === 'ar' ? 'rtl' : 'ltr');
}
