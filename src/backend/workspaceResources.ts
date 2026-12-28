/** List views do not need builder documents, media, messages or commerce history.
 * Detail panels retain all cross-module dependencies. Membership is authoritative.
 */
export function workspaceResources(pathname: string, allowed: readonly string[]): string[] {
  if (
    isAnalyticsRoute(pathname) ||
    /^\/(?:dashboard\/)?(?:media-storage|support)(?:\/.*)?$/.test(pathname)
  ) {
    return allowed.filter(resource => resource === 'workspaceState' || resource === 'members');
  }
  // 1. Dashboard home & general overview routes
  if (/^\/(?:dashboard\/?|\?.*)?$/.test(pathname) || pathname === '/') {
    const needed = new Set([
      'workspaceState',
      'members',
      'assets',
      'leads',
      'pipelines',
      'bookings',
      'calendars',
      'products',
      'orders',
      'conversations',
      'events',
      'transactions',
    ]);
    return allowed.filter(resource => needed.has(resource));
  }

  // 2. CRM & Contacts routes
  if (/^\/(?:dashboard\/)?(crm|contacts)(?:\/(?:pipeline|contacts|activities|tasks|overview|templates))?\/?$/.test(pathname)) {
    const needed = new Set(['workspaceState', 'members', 'leads', 'pipelines', 'contacts', 'userTemplates', 'products', 'orders', 'transactions', 'calendars', 'bookings']);
    return allowed.filter(resource => needed.has(resource));
  }

  // 3. Booking & Calendar routes
  if (/^\/(?:dashboard\/)?booking(?:\/.*)?$/.test(pathname)) {
    const needed = new Set(['workspaceState', 'members', 'calendars', 'bookings', 'contacts', 'leads']);
    return allowed.filter(resource => needed.has(resource));
  }

  // 4. Settings, Domains & Integrations routes
  if (/^\/(?:dashboard\/)?(?:settings\/(?:domains|domain|custom-domains)|domains)(?:\/.*)?$/.test(pathname)) {
    const needed = new Set(['workspaceState', 'members', 'assets', 'domains']);
    return allowed.filter(resource => needed.has(resource));
  }
  if (/^\/(?:dashboard\/)?(?:settings|integrations)(?:\/.*)?$/.test(pathname)) {
    const needed = new Set(['workspaceState', 'members']);
    return allowed.filter(resource => needed.has(resource));
  }

  // 5. Funnels, Websites & Forms routes
  // List hubs (/dashboard/funnels, /dashboard/websites) only need lightweight workspace/asset/domain
  // metadata so opening the Funnels list never subscribes to 6 unrelated commerce/CRM collections.
  if (isAssetHubListRoute(pathname) || isAssetCreatorRoute(pathname)) {
    const needed = new Set(['workspaceState', 'members', 'assets', 'domains']);
    return allowed.filter(resource => needed.has(resource));
  }
  if (/^\/(?:dashboard\/)?(?:funnels|websites|forms)(?:\/.*)?$/.test(pathname)) {
    const needed = new Set(['workspaceState', 'members', 'assets', 'domains', 'pipelines', 'products', 'calendars', 'leads', 'events', 'orders']);
    return allowed.filter(resource => needed.has(resource));
  }

  // 6. Automation & AI Follow-up routes (exclude heavy builder assets collection)
  if (isAutomationOrFollowUpRoute(pathname)) {
    const needed = new Set(['workspaceState', 'members', 'workflows', 'templates', 'pipelines', 'leads', 'bookings', 'orders', 'conversations', 'events']);
    return allowed.filter(resource => needed.has(resource));
  }

  // 6b. Ads & Marketing routes
  if (/^\/(?:dashboard\/)?(?:ads|marketing|marketing-tracking)(?:\/.*)?$/.test(pathname)) {
    const needed = new Set(['workspaceState', 'members', 'workflows', 'campaigns', 'emailTemplates', 'waTemplates', 'pipelines', 'leads', 'conversations', 'handoffLogs', 'events', 'assets']);
    return allowed.filter(resource => needed.has(resource));
  }

  // The call desk uses calendars and products in its settings and sales folder. Calls have their own listeners.
  if (/^\/(?:dashboard\/)?ai-sales-agent\/?$/.test(pathname)) {
    const needed = new Set(['workspaceState', 'members', 'calendars', 'products']);
    return allowed.filter(resource => needed.has(resource));
  }

  // 7. Inbox & Activity routes
  if (/^\/(?:dashboard\/)?inbox(?:\/.*)?$/.test(pathname)) {
    const needed = new Set(['workspaceState', 'members', 'conversations', 'messages', 'templates', 'leads', 'pipelines', 'handoffLogs']);
    return allowed.filter(resource => needed.has(resource));
  }
  if (/^\/(?:dashboard\/)?activity(?:\/.*)?$/.test(pathname)) {
    const needed = new Set(['workspaceState', 'members', 'events']);
    return allowed.filter(resource => needed.has(resource));
  }

  // 8. Products & Payments routes (avoid subscribing to all 20+ collections)
  if (/^\/(?:dashboard\/)?products(?:-payments)?(?:\/.*)?$/.test(pathname)) {
    const needed = new Set(['workspaceState', 'members', 'products', 'orders', 'transactions', 'discounts', 'contacts', 'calendars', 'leads']);
    return allowed.filter(resource => needed.has(resource));
  }

  // 9. Ask Upklick (Copilot), Knowledge & Content Hub routes
  if (/^\/(?:dashboard\/)?copilot(?:\/.*)?$/.test(pathname)) {
    const needed = new Set(['workspaceState', 'members', 'copilotConversations', 'leads', 'pipelines', 'bookings', 'orders', 'calendars', 'products', 'assets']);
    return allowed.filter(resource => needed.has(resource));
  }
  if (/^\/(?:dashboard\/)?knowledge(?:\/.*)?$/.test(pathname)) {
    const needed = new Set(['workspaceState', 'members', 'knowledge']);
    return allowed.filter(resource => needed.has(resource));
  }
  if (/^\/(?:dashboard\/)?content(?:\/.*)?$/.test(pathname)) {
    const needed = new Set(['workspaceState', 'members', 'assets']);
    return allowed.filter(resource => needed.has(resource));
  }

  return [...allowed];
}

export function isDashboardHomeRoute(pathname: string) {
  return /^\/(?:dashboard\/?|\?.*)?$/.test(pathname) || pathname === '/';
}

/** Screens that never show automatic "Changes saved" records, so they do not download them. */
export function isWithoutSavesRoute(pathname: string) {
  return (
    isDashboardHomeRoute(pathname) ||
    isAutomationOrFollowUpRoute(pathname) ||
    /^\/(?:dashboard\/)?activity(?:\/.*)?$/.test(pathname)
  );
}

/** Resources that must be loaded before the route renders at all. Most User Dashboard
 * tabs render their shell immediately once `workspaceState` is ready and stream their
 * reactive collections in place without blocking behind a full-screen skeleton. */
export function workspaceBlockingResources(pathname: string, allowed: readonly string[]): string[] {
  if (isDashboardHomeRoute(pathname) || isNonDomainsSettingsRoute(pathname) || isAssetCreatorRoute(pathname) || isMediaStorageRoute(pathname)) {
    return [];
  }
  if (/^\/(?:dashboard\/)?(?:settings|integrations|domains|support|analytics|ai-sales-agent)(?:\/.*)?$/.test(pathname)) {
    return allowed.filter(resource => resource === 'workspaceState');
  }
  if (isAssetHubListRoute(pathname)) {
    return allowed.filter(resource => resource === 'workspaceState');
  }
  if (/^\/(?:dashboard\/)?(?:funnels|websites|forms)(?:\/.*)?$/.test(pathname)) {
    const core = new Set(['workspaceState', 'assets']);
    return allowed.filter(resource => core.has(resource));
  }
  if (
    /^\/(?:dashboard\/)?(?:automation|follow-up|ai-followup|ads|marketing|marketing-tracking|inbox|activity|crm|contacts|booking|products(?:-payments)?|copilot|knowledge|content)(?:\/.*)?$/.test(
      pathname,
    )
  ) {
    return allowed.filter(resource => resource === 'workspaceState');
  }
  return workspaceResources(pathname, allowed);
}

export function isSupportRoute(pathname: string) {
  return /^\/(?:dashboard\/)?support(?:\/.*)?$/.test(pathname);
}

export function isMediaStorageRoute(pathname: string) {
  return /^\/(?:dashboard\/)?media-storage(?:\/.*)?$/.test(pathname);
}

export function isAutomationOrFollowUpRoute(pathname: string) {
  return /^\/(?:dashboard\/)?(?:automation|follow-up|ai-followup)(?:\/.*)?$/.test(pathname);
}

export function isAssetHubListRoute(pathname: string) {
  return /^\/(?:dashboard\/)?(?:funnels|websites)\/?$/.test(pathname);
}

export function isAssetCreatorRoute(pathname: string) {
  return /^\/(?:dashboard\/)?(?:(?:funnels|websites|forms)\/new|(?:funnels|websites)\/ai)\/?$/.test(pathname);
}

export function isAnalyticsRoute(pathname: string) {
  return /^\/(?:dashboard\/)?analytics\/?$/.test(pathname);
}

/** Settings routes that manage their own data/listeners and do not block on `workspaceState` or `assets`. */
export function isNonDomainsSettingsRoute(pathname: string) {
  if (/^\/(?:dashboard\/)?(?:settings\/(?:domains|domain|custom-domains)|domains)(?:\/.*)?$/.test(pathname)) {
    return false;
  }
  return /^\/(?:dashboard\/)?(?:settings|integrations)(?:\/.*)?$/.test(pathname);
}

