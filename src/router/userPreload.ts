import { preloadableLazy as lazy } from './preloadableLazy';
import { registerScopedCacheClearer } from '../backend/bootCache';

export const LazyUserLayout = lazy(() =>
  import('../components/layout/UserLayout').then(m => ({ default: m.UserLayout }))
);
export const LazyDashboardPage = lazy(() =>
  import('../pages/DashboardPage').then(m => ({ default: m.DashboardPage }))
);
export const LazyUserSupportPage = lazy(() =>
  import('../pages/support/UserSupportEntry').then(m => ({ default: m.UserSupportPage }))
);
export const LazyAICopilot = lazy(() =>
  import('../pages/AICopilot').then(m => ({ default: m.AICopilot }))
);
export const LazyFunnelBuilder = lazy(() =>
  import('../pages/FunnelBuilder').then(m => ({ default: m.FunnelBuilder }))
);
export const LazyFinance = lazy(() => import('../pages/finance'));
export const LazyMarketingHub = lazy(() =>
  import('../pages/ads/MarketingHub').then(m => ({ default: m.MarketingHub }))
);
export const LazyAdsManager = lazy(() =>
  import('../pages/ads/AdsManager').then(m => ({ default: m.AdsManager }))
);
export const LazyAISalesAgent = lazy(() =>
  import('../pages/ai-sales-agent/AISalesAgentPage').then(m => ({ default: m.AISalesAgentPage }))
);
export const LazySettingsWorkspace = lazy(() =>
  import('../pages/settings/SettingsWorkspace').then(m => ({ default: m.SettingsWorkspace }))
);
export const LazyActivityPage = lazy(() =>
  import('../pages/ActivityPage').then(m => ({ default: m.ActivityPage }))
);
export const LazyCRMRecord = lazy(() =>
  import('../pages/crm/CRMRecord').then(m => ({ default: m.CRMRecord }))
);
export const LazyProductWorkspace = lazy(() =>
  import('../pages/commerce/ProductWorkspace').then(m => ({ default: m.ProductWorkspace }))
);
export const LazyBookingEditorPage = lazy(() => import('../pages/booking/BookingEditorPage'));
export const LazyAppointmentEditorPage = lazy(
  () => import('../pages/booking/AppointmentEditorPage')
);

type DashboardSubpageKey =
  | 'home'
  | 'copilot'
  | 'funnels'
  | 'crm'
  | 'contacts'
  | 'inbox'
  | 'follow-up'
  | 'automation'
  | 'booking'
  | 'products'
  | 'media-storage'
  | 'analytics'
  | 'knowledge';

function preloadSubpage(page: DashboardSubpageKey) {
  return Promise.all([
    LazyDashboardPage.preload(),
    import('../pages/DashboardPage').then(async mod => {
      await mod.preloadDashboardSubpage(page);
    }),
  ]);
}

const PREFETCH_DEDUPE_TTL_MS = 5000;
const recentPrefetches = new Map<string, number>();
registerScopedCacheClearer(() => {
  recentPrefetches.clear();
});

function prefetchRouteData(pathname: string) {
  const clean = pathname.split('?')[0].replace(/\/$/, '') || '/dashboard';
  const now = Date.now();
  const last = recentPrefetches.get(clean);
  if (last && now - last < PREFETCH_DEDUPE_TTL_MS) return;
  recentPrefetches.set(clean, now);

  if (clean === '/dashboard/inbox') {
    void import('../backend/useGosInbox').then(m => m.prefetchGosInbox()).catch(() => {});
    void import('../backend/useGosAI').then(m => m.prefetchGosAI()).catch(() => {});
    return;
  }
  if (/^\/(?:dashboard\/)?(?:crm|contacts)(?:\/|$)/.test(clean)) {
    void import('../backend/gosCRM').then(m => m.prefetchGosCRM()).catch(() => {});
    return;
  }
  if (clean === '/dashboard/automation') {
    void import('../pages/flow-builder/api').then(m => m.prefetchFlows()).catch(() => {});
    return;
  }
  if (clean === '/dashboard/follow-up' || clean === '/dashboard/ai-followup') {
    void import('../backend/useGosAI').then(m => m.prefetchGosAI()).catch(() => {});
    void import('../pages/flow-builder/api').then(m => m.prefetchChannels()).catch(() => {});
    void import('../pages/AIFollowUp').then(m => m.prefetchFollowUpOverview(7)).catch(() => {});
    return;
  }
  if (clean === '/dashboard/marketing') {
    void import('../pages/ads/MarketingHub').then(m => m.prefetchMarketingSummary('last_7d')).catch(() => {});
    return;
  }
  if (clean === '/dashboard/support') {
    void import('../store').then(({ store }) => {
      const { user, role, tenant } = store.getState().auth;
      if (user?.id && role) {
        void import('../pages/support/supportPrefetch').then(m => m.prefetchSupportContacts(user.id, role, tenant?.id)).catch(() => {});
      }
    }).catch(() => {});
  }
}

function preloadRouteCode(clean: string): Promise<unknown> {
  if (clean === '/dashboard') return preloadSubpage('home');
  if (clean === '/dashboard/copilot') return LazyAICopilot.preload();
  if (
    /^\/(?:dashboard\/)?(?:funnels|websites|forms)(?:\/|$)/.test(clean) ||
    clean === '/dashboard/templates'
  ) {
    return LazyFunnelBuilder.preload();
  }
  if (clean === '/dashboard/inbox') return preloadSubpage('inbox');
  if (/^\/(?:dashboard\/)?crm(?:\/|$)/.test(clean)) return preloadSubpage('crm');
  if (/^\/(?:dashboard\/)?contacts(?:\/|$)/.test(clean)) return preloadSubpage('contacts');
  if (clean === '/dashboard/automation') return preloadSubpage('automation');
  if (clean === '/dashboard/follow-up' || clean === '/dashboard/ai-followup') {
    return preloadSubpage('follow-up');
  }
  if (clean.startsWith('/dashboard/booking')) return preloadSubpage('booking');
  if (
    clean === '/dashboard/products' ||
    clean === '/dashboard/products-payments'
  ) {
    return preloadSubpage('products');
  }
  if (clean.startsWith('/dashboard/products-payments/')) {
    return LazyProductWorkspace.preload();
  }
  if (clean.startsWith('/dashboard/media-storage') || clean === '/media-storage') {
    return preloadSubpage('media-storage');
  }
  if (clean === '/dashboard/finance') return LazyFinance.preload();
  if (clean === '/dashboard/marketing') return LazyMarketingHub.preload();
  if (clean === '/dashboard/ads') return LazyAdsManager.preload();
  if (clean === '/dashboard/ai-sales-agent') return LazyAISalesAgent.preload();
  if (clean === '/dashboard/analytics') return preloadSubpage('analytics');
  if (clean === '/dashboard/knowledge') return preloadSubpage('knowledge');
  if (
    clean === '/dashboard/settings' ||
    clean.startsWith('/dashboard/settings/') ||
    clean === '/dashboard/integrations' ||
    clean.startsWith('/dashboard/domains')
  ) {
    const slug =
      clean === '/dashboard/integrations'
        ? 'integrations'
        : clean.startsWith('/dashboard/domains')
          ? 'domains'
          : clean.startsWith('/dashboard/settings/')
            ? clean.slice('/dashboard/settings/'.length).split('/')[0]
            : 'profile';
    return Promise.all([
      LazySettingsWorkspace.preload(),
      import('../pages/settings/SettingsWorkspace').then(m => m.preloadSettingsSubpage(slug)),
    ]);
  }
  if (clean === '/dashboard/support') return LazyUserSupportPage.preload();
  if (clean === '/dashboard/activity') return LazyActivityPage.preload();

  return LazyDashboardPage.preload();
}

let userWarmStarted = false;
let lastRouteIntent = 0;
const foregroundLoads = new Map<string, Promise<unknown>>();

/** Start the selected route immediately, even if background warmup is in progress. */
export function preloadUserRoute(pathname: string): Promise<unknown> {
  const clean = pathname.split('?')[0].replace(/\/$/, '') || '/dashboard';
  lastRouteIntent = Date.now();
  const pending = foregroundLoads.get(clean);
  if (pending) return pending;
  prefetchRouteData(clean);
  const load = preloadRouteCode(clean).finally(() => foregroundLoads.delete(clean));
  foregroundLoads.set(clean, load);
  return load;
}

/** Warm one module at a time. Data prefetches stay tied to explicit route intent. */
export function warmUserDashboardRoutes() {
  if (userWarmStarted || typeof window === 'undefined') return;
  if (import.meta.env.DEV) return;
  userWarmStarted = true;

  // Contacts and CRM share the same module, so only warm it once.
  const routes = [
    'follow-up', 'automation', 'marketing', 'inbox', 'contacts', 'products', 'booking', '',
    'funnels', 'analytics', 'media-storage', 'copilot', 'finance', 'settings', 'support',
  ];
  const scheduleNext = () => {
    if (!routes.length) return;
    window.setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(warmNext);
      } else {
        warmNext();
      }
    }, 300);
  };
  const warmNext = () => {
    if (document.hidden) {
      document.addEventListener('visibilitychange', scheduleNext, { once: true });
      return;
    }
    if (foregroundLoads.size || Date.now() - lastRouteIntent < 750) {
      scheduleNext();
      return;
    }
    const route = routes.shift();
    const path = route ? `/dashboard/${route}` : '/dashboard';
    if (window.location.pathname === path) {
      scheduleNext();
      return;
    }
    void preloadRouteCode(path).then(scheduleNext, scheduleNext);
  };
  scheduleNext();
}
