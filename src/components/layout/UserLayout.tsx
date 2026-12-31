import { WorkspaceData } from '../../backend/workspace';

import { useUILanguage, translateText, localizeNode, uiDirection } from '../../i18n/display';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import {
  ArrowLeft,
  BarChart3,
  CalendarDays,
  Contact,
  CreditCard,
  Database,
  Filter,
  FolderOpen,
  Headphones,
  Home,
  LayoutGrid,
  ListChecks,
  Lock,
  Megaphone,
  MessageSquareMore,
  Send,
  Settings,
  Sparkles,
  Users,
  Video,
  Zap,
} from 'lucide-react';
import { Sidebar, type SidebarItem } from './Sidebar';
import { Header } from './Header';
import { UserKeepAliveOutlet } from './UserKeepAliveOutlet';
import { warmUserDashboardRoutes } from '../../router/userPreload';
import { isDashboardHomeRoute } from '../../backend/workspaceResources';
import { useModuleAccess, moduleForPath, isTabAllowed, firstAuthorizedPath } from '../../pages/settings/useModuleAccess';
import {
  isUserPathAllowedWithoutSubscription,
  settingsTabs,
  SUBSCRIPTION_EXEMPT_SETTINGS_SLUGS,
} from '../../pages/settings/navigation';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { useSubscription, isLive, billing } from '../../backend/billing';
import { useHiddenTools } from '../../backend/optInTools';
import { ownDesk } from '../../pages/ai-sales-agent/ownDesk';
import { isDemoAccount } from '../../backend/demoContext';
import { isDemoSessionActive } from '../../demo/mode';
import { showToast } from '../../utils/toast';
import { AgencyLandingSeed } from '../../backend/agencyLanding';
import { SupportRoutingWatcher } from './SupportRoutingWatcher';
import { AfterFirstPaint } from '../common/AfterFirstPaint';
import { WorkspaceLoading } from '../common/WorkspaceLoading';
import { preloadableLazy } from '../../router/preloadableLazy';
const HomeDashboard = preloadableLazy(() => import('../../pages/dashboard/HomeDashboard').then(module => ({ default: module.HomeDashboard })));
const SalesDeskHost = React.lazy(() => import('../../pages/ai-sales-agent/SalesDeskHost').then(module => ({ default: module.SalesDeskHost })));
// OnboardingProgress is temporarily disabled with the onboarding cycle.

const userItems: SidebarItem[] = [
  { name: 'Ask Upklick', href: '/copilot', icon: Sparkles, featured: true, section: 'featured' },
  { name: 'Dashboard', href: '', icon: Home, end: true, section: 'core' },
  { name: 'Inbox', href: '/inbox', icon: MessageSquareMore, section: 'core' },
  { name: 'CRM & Leads', href: '/crm', icon: Users, end: false, activePaths: ['/crm'], section: 'core' },
  { name: 'Contacts', href: '/contacts', icon: Contact, end: false, activePaths: ['/dashboard/contacts', '/contacts'], section: 'core' },
  { name: 'Automation', href: '/automation', icon: Zap, section: 'operations' },
  { name: 'AI Follow-Up', href: '/follow-up', icon: Send, activePaths: ['/dashboard/ai-followup'], section: 'operations' },
  { name: 'AI Sales Agent', href: '/ai-sales-agent', icon: Video, section: 'operations' },
  { name: 'Funnel & Website', href: '/funnels', icon: Filter, activePaths: ['/dashboard/funnels', '/dashboard/websites', '/dashboard/forms', '/funnels', '/websites', '/forms'], section: 'operations' },
  { name: 'Booking & Calendar', href: '/booking', icon: CalendarDays, section: 'operations' },
  { name: 'Products & Payments', href: '/products', icon: CreditCard, activePaths: ['/dashboard/products-payments'], section: 'operations' },
  { name: 'Marketing', href: '/marketing', icon: Megaphone, activePaths: ['/dashboard/marketing', '/dashboard/ads', '/dashboard/content'], section: 'growth' },
  { name: 'Analytics', href: '/analytics', icon: BarChart3, section: 'growth' },
  { name: 'Media Storage', href: '/media-storage', icon: FolderOpen, section: 'growth' },
  { name: 'Finance', href: '/finance', icon: Database, section: 'growth' },
  { name: 'Settings', href: '/settings', icon: Settings, end: false, activePaths: ['/dashboard/integrations', '/dashboard/domains', '/domains'], section: 'utility' },
  { name: 'Support', href: '/support', icon: Headphones, section: 'utility' },
];

const bookingTabs = [
  { label: 'Dashboard', value: 'dashboard', icon: LayoutGrid },
  { label: 'Bookings', value: 'bookings', icon: ListChecks },
  { label: 'Calendar', value: 'calendar', icon: CalendarDays },
  { label: 'Contacts', value: 'contacts', icon: Users },
  { label: 'Workspace', value: 'workspace', icon: Users },
  { label: 'Templates', value: 'templates', icon: LayoutGrid },
];

function BookingTabs() {
  useUILanguage();
  const reducedMotion = useReducedMotion();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const active = params.get('tab') === 'links' ? 'dashboard' : params.get('tab') ?? 'dashboard';
  return <nav className="layout-booking-tabs" aria-label={translateText("Booking navigation")}>
    {localizeNode(bookingTabs.map(tab => <button key={tab.value} className={`layout-booking-tab relative${active === tab.value ? ' is-active' : ''}`} onClick={() => navigate('/dashboard/booking?tab='+tab.value)} aria-current={active === tab.value ? 'page' : undefined}>
      {localizeNode(active === tab.value && (
        <motion.div
          layoutId={reducedMotion ? undefined : "activeBookingTab"}
          className="absolute inset-0 bg-[#efedff] dark:bg-[#0F172A] rounded-[9px]"
          transition={reducedMotion ? { duration: 0 } : { type: "spring", bounce: 0.2, duration: 0.38 }}
        />
      ))}
      <div className="relative z-10 flex items-center gap-[7px]">
        <tab.icon size={15}/><span>{localizeNode(tab.label)}</span>
      </div>
    </button>))}
  </nav>;
}

// Keep immediate click feedback local. The workspace children only change on a router commit.
function DashboardNavigation({ items, navigationLabel, isFullPage, children }: {
  items: SidebarItem[];
  navigationLabel: string;
  isFullPage: boolean;
  children: React.ReactNode;
}) {
  const { key } = useLocation();
  const [pending, setPending] = useState<{ from: string; target: string; showBar: boolean } | null>(null);
  const handlePending = useCallback((target: string) => {
    setPending({ from: key, target, showBar: false });
  }, [key]);

  // Any committed location, including a redirect or history traversal, wins immediately.
  if (pending && pending.from !== key) setPending(null);
  const pendingPath = pending?.target;
  useEffect(() => {
    if (!pendingPath) return;
    const showTimer = window.setTimeout(() => {
      setPending(current => current && { ...current, showBar: true });
    }, 90);
    const clearTimer = window.setTimeout(() => setPending(null), 8000);
    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(clearTimer);
    };
  }, [pendingPath]);

  return <>
    <Sidebar
      navigationLabel={navigationLabel}
      items={items}
      basePath="/dashboard"
      pendingPath={pendingPath}
      onNavigatePending={handlePending}
    />
    <div className={`layout-workspace flex-1 flex flex-col min-w-0 relative${isFullPage ? ' layout-workspace-inbox' : ''}`}>
      {pending?.showBar && (
        <div
          className="gos-route-transition-bar"
          role="progressbar"
          aria-label={translateText('Loading section')}
          aria-busy="true"
        />
      )}
      {children}
    </div>
  </>;
}

export const UserLayout: React.FC = () => {
  useUILanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const user = useSelector((s: RootState) => s.auth.user);
  const tenant = useSelector((s: RootState) => s.auth.tenant);
  const role = useSelector((s: RootState) => s.auth.role);
  const agency = String(user?.accountType ?? '').toLowerCase() === 'agency';
  const subOwnerId =
    user?.ownerId ||
    user?.id ||
    (tenant?.id?.startsWith('workspace-') ? tenant.id.slice('workspace-'.length) : null);
  const { data: sub, loading: subLoading, error: subError } = useSubscription(agency ? null : subOwnerId);
  const live = isLive(sub);
  const impersonation = useSelector((s: RootState) => s.auth.impersonation);
  const ownSalesDesk = useSelector((s: RootState) => ownDesk(s.auth));
  const canAutoInitFreePlan =
    role === 'USER' &&
    !agency &&
    !impersonation &&
    !user?.isTeamMember &&
    !(isDemoAccount || isDemoSessionActive()) &&
    Boolean(user?.id) &&
    user?.applyFreePlan !== false;
  const [freePlanSettledForUid, setFreePlanSettledForUid] = useState<string>('');
  useEffect(() => {
    if (!canAutoInitFreePlan || subLoading || subError || sub !== null || !user?.id) return;
    if (freePlanSettledForUid === user.id) return;
    let active = true;
    const uid = user.id;
    const cap = window.setTimeout(() => {
      if (active) setFreePlanSettledForUid(uid);
    }, 6500);
    void billing('initializeAccountPlan')
      .catch(() => {})
      .finally(() => {
        window.clearTimeout(cap);
        if (active) setFreePlanSettledForUid(uid);
      });
    return () => {
      active = false;
      window.clearTimeout(cap);
    };
  }, [canAutoInitFreePlan, subLoading, subError, sub, user?.id, freePlanSettledForUid]);
  const awaitingFreePlan =
    canAutoInitFreePlan && !subLoading && !subError && sub === null && freePlanSettledForUid !== (user?.id || '');
  const isLocked =
    !agency &&
    !impersonation &&
    !user?.isTeamMember &&
    !(isDemoAccount || isDemoSessionActive()) &&
    role === 'USER' &&
    !subLoading &&
    !subError &&
    !awaitingFreePlan &&
    !live;
  const [lockedMainNavPath, setLockedMainNavPath] = useState<string | null>(null);

  useEffect(() => {
    if (isLocked && !isUserPathAllowedWithoutSubscription(location.pathname)) {
      navigate('/dashboard/settings/billing?tab=plans', { replace: true });
    }
  }, [isLocked, location.pathname, navigate]);

  const canAccess = useModuleAccess();
  const hiddenTools = useHiddenTools();
  // Rings on every page, so it follows the same switches and permission as the page itself.
  const takesCalls = Boolean(tenant?.id && user?.id) && !isLocked && ownSalesDesk && !hiddenTools.includes('ai-sales-agent') && canAccess('ai-sales-agent');
  const [salesCallOpen, setSalesCallOpen] = useState(false);
  const permitted = isLocked
    ? isUserPathAllowedWithoutSubscription(location.pathname)
    : isTabAllowed(canAccess, location.pathname);

  const deniedRedirectPathRef = useRef<string>('');
  useEffect(() => {
    if (!isLocked && !permitted) {
      const fallback = firstAuthorizedPath(canAccess);
      if (deniedRedirectPathRef.current !== location.pathname) {
        deniedRedirectPathRef.current = location.pathname;
        showToast.info(
          translateText(
            user?.isTeamMember && /^viewer$/i.test(String(user.teamRole || ''))
              ? 'Viewers have read-only access and cannot open this tool.'
              : 'You do not have permission to access this section.',
          ),
        );
      }
      if (fallback && fallback !== location.pathname) {
        navigate(fallback, { replace: true });
      }
    } else {
      deniedRedirectPathRef.current = '';
    }
  }, [isLocked, permitted, canAccess, location.pathname, navigate, user?.isTeamMember, user?.teamRole]);

  const pathnameRef = useRef(location.pathname);
  pathnameRef.current = location.pathname;

  const handleLockedUserTabClick = useCallback(() => {
    setLockedMainNavPath(null);
    showToast.info(translateText('Subscription required to access this feature.'));
    if (!pathnameRef.current.startsWith('/dashboard/settings/billing')) {
      navigate('/dashboard/settings/billing?tab=plans');
    }
  }, [navigate]);

  const handleLockedBackToMain = useCallback(() => {
    setLockedMainNavPath(pathnameRef.current);
  }, []);

  const isBooking = location.pathname.startsWith('/dashboard/booking');
  const isSettings = location.pathname.startsWith('/dashboard/settings') || location.pathname === '/dashboard/integrations';
  const showLockedMainNav = isLocked && isSettings && lockedMainNavPath === location.pathname;

  const visibleItems: SidebarItem[] = useMemo(() => {
    const filteredItems = userItems.filter(item => {
      if (hiddenTools.includes(item.href.slice(1))) return false;
      if (item.href === '/support') return true;
      if (item.href === '/settings') return isLocked || canAccess('settings');
      return canAccess(moduleForPath('/dashboard' + item.href));
    });

    let prevNonFeaturedSection = '';
    return filteredItems.map(item => {
      const itemLocked = isLocked && item.href !== '/settings' && item.href !== '/support';
      const sectionKey = item.section || '';
      const needsDivider = Boolean(
        !item.featured &&
        sectionKey &&
        prevNonFeaturedSection &&
        sectionKey !== prevNonFeaturedSection,
      );
      if (!item.featured && sectionKey) {
        prevNonFeaturedSection = sectionKey;
      }
      return {
        ...item,
        dividerBefore: needsDivider,
        locked: itemLocked,
        onSelectOverride: itemLocked
          ? handleLockedUserTabClick
          : isLocked && item.href === '/settings' && showLockedMainNav
            ? () => setLockedMainNavPath(null)
            : undefined,
      };
    });
  }, [hiddenTools, isLocked, canAccess, handleLockedUserTabClick, showLockedMainNav]);

  const settingsSidebarItems: SidebarItem[] = useMemo(() => {
    const visibleSettingsTabs = settingsTabs.filter(tab =>
      isLocked
        ? SUBSCRIPTION_EXEMPT_SETTINGS_SLUGS.has(tab.slug) || canAccess(`settings:${tab.slug}`)
        : canAccess(`settings:${tab.slug}`),
    );
    const backMainHref = canAccess('home') ? '' : firstAuthorizedPath(canAccess).replace(/^\/dashboard/, '');

    return [
      {
        name: 'Back to Main Sidebar',
        href: backMainHref,
        icon: ArrowLeft,
        end: true,
        onSelectOverride: isLocked ? handleLockedBackToMain : undefined,
      },
      ...visibleSettingsTabs.map(tab => {
        const tabLocked = isLocked && !SUBSCRIPTION_EXEMPT_SETTINGS_SLUGS.has(tab.slug);
        return {
          name: tab.name,
          href: '/settings/' + tab.slug,
          icon: tab.icon,
          locked: tabLocked,
          onSelectOverride: tabLocked ? handleLockedUserTabClick : undefined,
        };
      }),
    ];
  }, [isLocked, canAccess, handleLockedBackToMain, handleLockedUserTabClick]);

  const homeElement = useMemo(
    () => <React.Suspense fallback={<WorkspaceLoading />}><HomeDashboard /></React.Suspense>,
    [],
  );
  const isInbox = location.pathname === '/dashboard/inbox';
  const isContacts = /^\/(dashboard\/)?contacts(?:\/|$)/.test(location.pathname);
  const isCRM = /^\/(dashboard\/)?crm(?:\/|$)/.test(location.pathname);
  const isProductWorkspace = /^\/dashboard\/products-payments\/(?:products|course)\/[^/]+(?:\/(?:edit|pricing|orders|students))?$/.test(location.pathname);
  const isBuilder = /^\/(?:dashboard\/)?(funnels|websites|forms)\/[^/]+\/edit(?:\/|$)/.test(location.pathname);

  // Prefetch support contacts when entering support route.
  useEffect(() => {
    if (location.pathname === '/dashboard/support' && user?.id && role) {
      void import('../../pages/support/supportPrefetch').then(m => m.prefetchSupportContacts(user.id, role, tenant?.id));
    }
  }, [location.pathname, user?.id, role, tenant?.id]);

  // Warm adjacent high-traffic tab chunks & data once per session without resetting on every click.
  useEffect(() => {
    const delayMs = isDashboardHomeRoute(location.pathname) ? 1800 : 350;
    const timer = window.setTimeout(() => warmUserDashboardRoutes(), delayMs);
    return () => window.clearTimeout(timer);
    // Intentionally scoped to workspace mount/user so navigating doesn't keep cancelling warmup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant?.id, user?.id]);

  useEffect(() => {
    document.documentElement.classList.add('layout-locked');
    document.body.classList.add('layout-locked');
    return () => {
      document.documentElement.classList.remove('layout-locked');
      document.body.classList.remove('layout-locked');
    };
  }, []);

  const isNativeTemplates = new URLSearchParams(location.search).get('tab') === 'templates';
  const isDashboard = location.pathname === '/dashboard';
  const isMediaStorage = location.pathname.startsWith('/dashboard/media-storage');
  const isFullPage = isInbox || isCRM || isContacts || isBooking || isNativeTemplates || isBuilder || isMediaStorage;
  return <div className={`layout-dashboard-shell user-dashboard-shell h-screen max-h-screen overflow-hidden${isDashboard ? ' is-dashboard-route' : ''}${isNativeTemplates ? ' is-module-templates-route' : ''}${isBooking ? ' is-booking-route' : ''}${isSettings ? ' is-settings-route' : ''}${isProductWorkspace ? ' is-product-workspace' : ''}${isFullPage ? ' is-inbox-route' : ''}${isCRM || isContacts ? ' is-crm-route' : ''}${isBuilder ? ' is-builder-route' : ''}`} dir={uiDirection()}>
    <DashboardNavigation
      navigationLabel={isSettings && !showLockedMainNav ? "Settings navigation" : "Main navigation"}
      items={isSettings && !showLockedMainNav ? settingsSidebarItems : visibleItems}
      isFullPage={isFullPage}
    >
      <Header title={translateText(location.pathname === '/dashboard/support' ? 'Support' : isMediaStorage ? 'Media Storage' : isBooking ? 'Booking & Calendar' : isContacts ? 'Contacts' : isCRM ? 'CRM & Leads' : isProductWorkspace ? 'Products & Payments' : isSettings ? 'Settings' : undefined)}/>
      {localizeNode(
        user?.isTeamMember && user?.ownerName && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              padding: '7px 20px',
              background: 'linear-gradient(90deg, #f5f3ff 0%, #faf5ff 100%)',
              borderBottom: '1px solid #e9d5ff',
              fontSize: 12,
              color: '#4c1d95',
            }}
          >
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '2px 8px',
                  borderRadius: 999,
                  background: '#7c3aed',
                  color: '#ffffff',
                  fontSize: 10.5,
                  fontWeight: 700,
                }}
              >
                <Users size={11} />
                {translateText(user.teamRole || 'Team Member')}
              </span>
              <span>
                {translateText('Logged in to workspace of')}{' '}
                <b style={{ fontWeight: 700, color: '#2e1065' }}>{user.ownerName}</b>
                {user.ownerEmail ? (
                  <span style={{ color: '#6d28d9', marginInlineStart: 4 }}>({user.ownerEmail})</span>
                ) : null}
              </span>
            </div>
            <span style={{ fontSize: 11, color: '#6d28d9', fontWeight: 600 }}>
              {translateText('Owner')}: {user.ownerName}
            </span>
          </div>
        ),
      )}
      {localizeNode(isBooking && <BookingTabs/>)}
      <main className={`layout-main${isFullPage ? ' layout-main-inbox' : ''}`}>
        {/* Onboarding progress is temporarily disabled. */}

        <WorkspaceData>
          <AfterFirstPaint>
            <AgencyLandingSeed />
            <SupportRoutingWatcher />
            {(takesCalls || salesCallOpen && tenant?.id && user?.id && ownSalesDesk) && <React.Suspense fallback={null}><SalesDeskHost deskId={tenant!.id} uid={user!.id} onDeskPage={location.pathname === '/dashboard/ai-sales-agent'} onRoom={setSalesCallOpen} /></React.Suspense>}
          </AfterFirstPaint>
          {permitted ? (
            <UserKeepAliveOutlet
              key={`${tenant?.id ?? ''}:${user?.id ?? ''}`}
              scopeKey={`${tenant?.id ?? ''}:${user?.id ?? ''}`}
              isFullPage={isFullPage}
              homeElement={homeElement}
            />
          ) : (
            <div
              className={`layout-route-content workspace-content-enter${
                isFullPage ? ' layout-route-content-inbox' : ''
              }`}
            >
              {localizeNode(
                <section className="module-access-message">
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 14,
                      background: 'rgba(124, 58, 237, 0.1)',
                      color: '#7C3AED',
                      display: 'grid',
                      placeItems: 'center',
                      margin: '0 auto 16px',
                    }}
                  >
                    <Lock size={26} />
                  </div>
                  <h1>
                    {isLocked
                      ? translateText('Subscription Required')
                      : translateText('Module access restricted')}
                  </h1>
                  <p>
                    {isLocked
                      ? translateText(
                          'Your account does not have an active subscription. Please select a plan to unlock all platform tools.'
                        )
                      : translateText(
                          'Your team permissions do not include this module. Contact your workspace owner to request access.'
                        )}
                  </p>
                  {isLocked && (
                    <button
                      type="button"
                      className="bl-btn primary"
                      onClick={() => navigate('/dashboard/settings/billing?tab=plans')}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '10px 20px',
                        borderRadius: 10,
                        background: '#7C3AED',
                        color: '#fff',
                        border: 'none',
                        fontWeight: 600,
                        cursor: 'pointer',
                        margin: '16px auto 0',
                      }}
                    >
                      {translateText('View Plans & Pricing')}
                    </button>
                  )}
                </section>
              )}
            </div>
          )}
        </WorkspaceData>
      </main>

    </DashboardNavigation>
  </div>;
};
