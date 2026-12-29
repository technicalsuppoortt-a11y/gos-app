/** Resolve an in-app parent, including direct links with no browser history. */
export function parentWorkspaceLocation(pathname: string, search = ''): string | null {
  const parts = pathname.split('/').filter(Boolean);
  if (!['dashboard', 'admin', 'super-admin'].includes(parts[0])) return null;
  const base = '/' + parts.slice(0, 2).join('/');
  const params = new URLSearchParams(search);
  if (base === '/dashboard/finance' && (params.has('entry') || params.has('member'))) {
    params.delete(params.has('entry') ? 'entry' : 'member');
    return base + (params.size ? '?' + params.toString() : '');
  }
  if (parts[0] === 'dashboard' && ['automation', 'follow-up', 'ai-followup'].includes(parts[1])) {
    if (params.has('flow') || params.has('draft')) {
      params.delete('flow'); params.delete('draft');
      return base + (params.size ? '?' + params.toString() : '');
    }
  }
  if (parts[0] === 'dashboard' && parts[1] === 'products-payments' && parts[2] === 'discounts') {
    return '/dashboard/products-payments?tab=discounts';
  }
  // Pages opened from a hub go back to it, although their path is not nested under it.
  if (base === '/dashboard/ads' || base === '/dashboard/content') return parts.length > 2 ? base : '/dashboard/marketing';
  // Settings' first subpath is its base tab; /settings redirects to /settings/profile.
  if (parts[0] === 'dashboard' && parts[1] === 'settings') {
    return parts.length > 3 ? '/' + parts.slice(0, 3).join('/') : null;
  }
  if (parts.length > 2) return base;
  if (parts[0] === 'super-admin') {
    if (parts[1] === 'settings' && ['landing-page', 'launch-brand'].includes(params.get('section') ?? '')) return base;
    if (parts[1] === 'dashboard-management' && ['landing', 'funnel_global'].includes(params.get('library') ?? '')) return base;
  }
  return null;
}
