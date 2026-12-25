import { SidebarBrandLogo } from './SidebarBrandLogo';
import { AskUpklickDrawer } from './AskUpklickDrawer';
import { DEFAULT_BRAND_NAME, isDefaultBrandLogo, useWorkspacePreferences } from '../../backend/workspacePreferences';
import { usePhoenixBrand } from '../../backend/phoenixBrand';
import { logoutFirebase } from '../../backend/session';
import { showToast as authToast } from '../../utils/toast';
import { localizePair, translateText, useUILanguage } from '../../i18n/display';
import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { X, ShieldCheck, LogOut, Grid2X2, MessagesSquare, Lock } from 'lucide-react';
import { isOfficialAffiliateAdminUser, usePendingAffiliatesCount } from '../../backend/affiliates';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { Header } from './Header';
import { SubAccountSwitcher } from './SubAccountSwitcher';
import { PlatformAccountSwitcher } from './PlatformAccountSwitcher';
import { useSubscription, useBillingRefresh, isLive } from '../../backend/billing';
import { usePlatformTools } from '../../backend/platformTools';
import { preloadAdminRoute, warmAdminRoutes } from '../../router/adminPreload';

import { modules } from '../../pages/admin/catalog';
import '../../pages/admin/admin-workspace.css';
import { AdminGroupNav, dashboardModules } from '../../pages/admin/AdminGroups';
import { useCurrentAdminAccess } from '../../pages/onboarding/adminPermissionsAndLinks';

export function AdminLayout() {
  const phoenixConfig = usePhoenixBrand();
  const { effective: workspaceBrand, hasWorkspaceTheme } = useWorkspacePreferences();
  const savedBrand = hasWorkspaceTheme ? null : phoenixConfig;
  const brandName = (hasWorkspaceTheme ? workspaceBrand?.name : (phoenixConfig?.brand.name.trim() || workspaceBrand?.name)) || 'Upklick';
  const hasCustomWorkspaceLogo = Boolean(hasWorkspaceTheme && workspaceBrand?.logoUrl && !isDefaultBrandLogo(workspaceBrand.logoUrl));
  const hasFallbackWorkspaceLogo = Boolean(workspaceBrand?.logoUrl && !isDefaultBrandLogo(workspaceBrand.logoUrl));
  const workspaceTenantName = useSelector((state: RootState) => state.auth.tenant?.name || '');
  // Name shown beside a custom workspace logo; falls back to the tenant's business name.
  const logoBrandName = (workspaceBrand?.name && workspaceBrand.name !== DEFAULT_BRAND_NAME ? workspaceBrand.name : workspaceTenantName).trim();
  const [wideLogoSrc, setWideLogoSrc] = useState('');
  const language = useUILanguage();
  const ar = language.startsWith('ar');
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const user = useSelector((s: RootState) => s.auth.user);
  const role = useSelector((s: RootState) => s.auth.role);
  const impersonation = useSelector((s: RootState) => s.auth.impersonation);
  const isOfficialAffiliateOwner = isOfficialAffiliateAdminUser(role, user?.email, impersonation);
  const pendingAffiliatesCount = usePendingAffiliatesCount(isOfficialAffiliateOwner);
  const { canAccessAdmin, isPathAllowed, firstAllowedPath } = useCurrentAdminAccess();
  // Shown once the platform offers it to this admin, even while they keep it off for their own accounts.
  const salesTool = usePlatformTools().tools['ai-sales-agent'], salesOffered = Boolean(salesTool) && salesTool.enforcedBySuperAdmin === false;
  const billingSubscriptionOwnerId = user?.parentAdminId || user?.id || null;
  useBillingRefresh(role === 'ADMIN' && !!billingSubscriptionOwnerId);
  const { data: sub, loading: subLoading, error: subError } = useSubscription(billingSubscriptionOwnerId);
  const live = isLive(sub);
  const isLocked = role === 'ADMIN' && !subLoading && !subError && !live;

  useEffect(() => {
    if (isLocked) {
      const isAllowed = location.pathname === '/admin/plans' || location.pathname.startsWith('/admin/plans/') || location.pathname === '/admin/support';
      if (!isAllowed) {
        navigate('/admin/plans?area=mine', { replace: true });
      }
      return;
    }
    if (!isPathAllowed(location.pathname, location.search)) {
      const target = firstAllowedPath;
      if (target && target !== `${location.pathname}${location.search}`) {
        navigate(target, { replace: true });
      }
    }
  }, [isLocked, isPathAllowed, firstAllowedPath, location.pathname, location.search, navigate]);

  useEffect(() => {
    const idle = typeof window !== 'undefined' && 'requestIdleCallback' in window
      ? (window as Window & { requestIdleCallback: (cb: () => void) => number }).requestIdleCallback(() => warmAdminRoutes())
      : null;
    const fallbackTimer = idle === null ? window.setTimeout(() => warmAdminRoutes(), 250) : null;
    return () => {
      if (idle !== null && 'cancelIdleCallback' in window) {
        (window as Window & { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(idle);
      }
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
    };
  }, []);

  const active = modules.find(m =>
    (m.id === 'templates' && (location.pathname.startsWith('/admin/templates/') || location.pathname.startsWith('/admin/automation-templates'))) ||
    (m.id === 'business-assets' && location.pathname.startsWith('/admin/business-assets/')) ||
    location.pathname.replace(/\/$/, '') === `/admin/${m.id === 'funnels-websites' ? 'funnels' : m.id}` ||
    location.pathname.replace(/\/$/, '') === `/admin/${m.id}`
  ) ?? modules[0];
  const [collapsed, setCollapsed] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);

  useEffect(() => {
    document.documentElement.classList.add('layout-locked');
    document.body.classList.add('layout-locked');
    return () => {
      document.documentElement.classList.remove('layout-locked');
      document.body.classList.remove('layout-locked');
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const nodes = () => Array.from(sidebarRef.current?.querySelectorAll<HTMLElement>('a[href],button') ?? []).filter(n => n.getClientRects().length);
    nodes()[0]?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
      if (e.key === 'Tab') {
        const controls = nodes(), first = controls[0], last = controls.at(-1);
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
    };
    const resize = () => { if (window.innerWidth > 768) setOpen(false); };
    document.addEventListener('keydown', key);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('keydown', key);
      window.removeEventListener('resize', resize);
      previous?.focus();
    };
  }, [open]);

  const headerTitle =
    location.pathname === '/admin/affiliates'
      ? (ar ? 'إدارة المسوقين بالعمولة' : translateText('Affiliate Management'))
      : location.pathname === '/admin/support'
        ? (ar ? 'الدعم' : translateText('Support'))
      : location.pathname === '/admin/marketing-tracking'
        ? (ar ? 'تتبع التسويق' : translateText('Marketing Tracking'))
        : location.pathname.startsWith('/admin/business-assets')
          ? (ar ? 'أصول الأعمال' : translateText('Business Assets'))
          : localizePair(active.title);

  return (
    <div className={`adm-shell adm-unified-shell${askOpen ? ' has-ask-drawer' : ''}`} dir={ar ? 'rtl' : 'ltr'} lang={language}>
      {open && <button className="adm-scrim" aria-label={ar ? 'إغلاق القائمة' : translateText('Close navigation')} onClick={() => setOpen(false)} />}
      <aside
        ref={sidebarRef}
        role={open ? 'dialog' : undefined}
        aria-modal={open ? true : undefined}
        aria-label={ar ? 'إدارة المنصة' : translateText('Admin navigation')}
        className={`adm-sidebar ${open ? 'is-open' : ''} ${collapsed ? 'is-collapsed' : ''}`}
      >
        <div className="layout-brand-row adm-brand-row" style={{ padding: collapsed ? '0 0 16px' : '0 4px 16px', display: 'flex', alignItems: 'center', justifyContent: collapsed ? 'center' : 'space-between' }}>
          <NavLink
            to="/admin"
            className="layout-brand"
            onMouseEnter={() => { void preloadAdminRoute('/admin/dashboard'); }}
            onClick={() => setOpen(false)}
            title={collapsed ? brandName : undefined}
            style={{ display: 'flex', alignItems: 'center', justifyContent: collapsed ? 'center' : undefined, flex: collapsed ? '0 0 auto' : undefined, width: collapsed ? '100%' : undefined, gap: collapsed ? 0 : 8, textDecoration: 'none', color: 'inherit' }}
          >
            {hasCustomWorkspaceLogo ? (
              <SidebarBrandLogo src={workspaceBrand.logoUrl} name={logoBrandName || brandName} className="workspace-logo" collapsed={collapsed} onShape={(wide, src) => setWideLogoSrc(wide ? src : '')} />
            ) : savedBrand?.logo ? (
              <SidebarBrandLogo src={savedBrand.logo} name={savedBrand.brand.name} collapsed={collapsed} wordmark={savedBrand.logoHasWordmark} className={`phoenix-logo ${savedBrand.logoHasWordmark ? 'phoenix-logo-wordmark' : 'phoenix-logo-mark'}`} />
            ) : hasFallbackWorkspaceLogo ? (
              <SidebarBrandLogo src={workspaceBrand.logoUrl} name={logoBrandName || brandName} className="workspace-logo" collapsed={collapsed} onShape={(wide, src) => setWideLogoSrc(wide ? src : '')} />
            ) : (
              <span className="layout-brand-icon"><img src="/upclick-mark.svg" alt="" width="32" height="32" /></span>
            )}
            {/* Business name beside a custom (non-wordmark) workspace logo. */}
            {!collapsed && (hasCustomWorkspaceLogo || (!savedBrand?.logo && hasFallbackWorkspaceLogo)) && logoBrandName && wideLogoSrc !== workspaceBrand.logoUrl && (
              <div className="layout-brand-copy layout-brand-copy--with-logo">
                <span className="layout-brand-wordmark"><b dir="auto" title={logoBrandName}>{logoBrandName}</b></span>
              </div>
            )}
            {!collapsed && !hasCustomWorkspaceLogo && !(savedBrand?.logo && savedBrand.logoHasWordmark) && !hasFallbackWorkspaceLogo && (
              <div className="layout-brand-copy">
                <span className="layout-brand-wordmark"><b>{brandName}</b></span>
                <small>{translateText('Ideas to impact')}</small>
              </div>
            )}
          </NavLink>
          <button className="adm-mobile" onClick={() => setOpen(false)} aria-label={ar ? 'إغلاق' : translateText('Close')}><X size={18} /></button>
        </div>
        <div className="adm-admin-label"><ShieldCheck size={14} />{ar ? 'إدارة المنصة' : translateText('PLATFORM ADMIN')}</div>
        <div className="adm-switcher-wrap" style={{ padding: collapsed ? '0 0 12px' : '0 4px 12px' }}>
          <AdminSidebarSwitcher collapsed={collapsed} />
        </div>
        <nav aria-label={ar ? 'إدارة المنصة' : translateText('Admin navigation')}>
          {['dashboard', 'tools', 'ai-sales-agent', 'users', ...(isOfficialAffiliateOwner ? ['affiliates'] : []), 'admin-center', 'business-assets', 'plans', 'conversations', 'analytics', 'support', 'settings']
            .filter(id => id === 'ai-sales-agent' ? canAccessAdmin('tools') && salesOffered : id === 'affiliates' ? isOfficialAffiliateOwner : canAccessAdmin(id))
            .map(id => id === 'admin-center' ? { id, title: ['Admin Center', 'مركز الإدارة'], icon: Grid2X2 } : id === 'support' ? { id, title: ['Support', 'الدعم'], icon: MessagesSquare } : modules.find(module => module.id === id)!)
            .map(m => {
              const itemDisabled = isLocked && m.id !== 'plans' && m.id !== 'support';
              const targetPath = itemDisabled ? '/admin/plans?area=mine' : `/admin/${m.id === 'admin-center' ? 'funnels' : m.id}`;
              if (itemDisabled) {
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-label={`${localizePair(m.title)} (${ar ? 'يلزم الاشتراك' : translateText('Subscription required')})`}
                    title={ar ? 'يلزم الاشتراك' : translateText('Subscription required')}
                    className="adm-nav-locked"
                    onMouseEnter={() => { void preloadAdminRoute(targetPath); }}
                    onFocus={() => { void preloadAdminRoute(targetPath); }}
                    onClick={e => {
                      e.preventDefault();
                      e.stopPropagation();
                      authToast.info(ar ? 'يلزم الاشتراك في باقة للوصول إلى هذه الميزة.' : translateText('Subscription required to access this feature.'));
                      setOpen(false);
                      if (location.pathname !== '/admin/plans') {
                        navigate('/admin/plans?area=mine');
                      }
                    }}
                  >
                    <m.icon size={17} />
                    <span>{localizePair(m.title)}</span>
                    <Lock size={13} strokeWidth={1.85} className="adm-nav-lock-icon" aria-hidden="true" />
                  </button>
                );
              }
              return (
                <NavLink
                  key={m.id}
                  aria-label={localizePair(m.title)}
                  title={localizePair(m.title)}
                  to={targetPath}
                  onMouseEnter={() => { void preloadAdminRoute(targetPath); }}
                  onFocus={() => { void preloadAdminRoute(targetPath); }}
                  onClick={() => {
                    setOpen(false);
                  }}
                  className={({ isActive }) => `${(m.id === 'admin-center' ? dashboardModules.includes(active.id) : m.id === 'plans' ? isActive || location.pathname === '/admin/payments-gateways' : isActive) ? 'active' : ''}`}
                >
                  <m.icon size={17} />
                  <span>{localizePair(m.title)}</span>
                  {m.id === 'affiliates' && pendingAffiliatesCount > 0 && (
                    <b className="sa-nav-badge" title={translateText('Pending affiliate applications')}>
                      {pendingAffiliatesCount}
                    </b>
                  )}
                </NavLink>
              );
            })}
        </nav>
        <footer>
          {user?.avatar ? (
            <img src={user.avatar} alt={user.name || ''} className="adm-avatar object-cover" />
          ) : (
            <span className="adm-avatar">{user?.name?.slice(0, 2) ?? 'AD'}</span>
          )}
          <div>
            <b>{user?.name ?? (ar ? 'المسؤول' : translateText('Administrator'))}</b>
            <small>{ar ? 'مسؤول المنصة' : translateText('Platform administrator')}</small>
          </div>
          <button
            title={ar ? 'تسجيل الخروج' : translateText('Sign out')}
            onClick={() => {
              void logoutFirebase().catch(error => authToast.error(error.message));
              navigate('/auth/login');
            }}
          >
            <LogOut size={16} />
          </button>
        </footer>
      </aside>
      <div className={`adm-body ${collapsed ? 'is-collapsed' : ''}`}>
        <div className="adm-shared-header">
          <Header
            title={headerTitle}
            onMenu={() => {
              if (window.innerWidth <= 768) setOpen(true);
              else setCollapsed(value => !value);
            }}
            onToggleAskUpklick={() => setAskOpen(prev => !prev)}
            isAskUpklickOpen={askOpen}
          />
        </div>
        <main className="adm-main">
          {isLocked && location.pathname !== '/admin/plans' && !location.pathname.startsWith('/admin/plans/') && location.pathname !== '/admin/support' ? (
            <div style={{ padding: '40px 24px', maxWidth: 600, margin: '40px auto', textAlign: 'center', background: 'var(--bl-card-bg, #fff)', border: '1px solid var(--bl-card-border, #e2e8f0)', borderRadius: 16 }}>
              <div style={{ width: 56, height: 56, borderRadius: 16, background: 'var(--gp-soft, rgba(124, 58, 237, 0.1))', color: 'var(--gp-accent-text, #7C3AED)', display: 'grid', placeItems: 'center', margin: '0 auto 16px' }}>
                <Lock size={28} />
              </div>
              <h2 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 8px' }}>{ar ? 'يلزم الاشتراك لتفعيل لوحة التحكم' : translateText('Subscription Required')}</h2>
              <p style={{ color: 'var(--gp-muted-text, #64748b)', margin: '0 0 24px', fontSize: 14, lineHeight: 1.5 }}>{ar ? 'لم يتم تفعيل باقة مجانية لحسابك. يرجى الاشتراك في إحدى باقات المنصة لفتح جميع الأدوات والمزايا.' : translateText('No active free plan is available for your account. Please subscribe to a platform plan to unlock all tools and features.')}</p>
              <button type="button" onClick={() => navigate('/admin/plans?area=mine')} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 20px', borderRadius: 10, background: 'var(--gp-action-bg, #7C3AED)', color: 'var(--gp-on-action, #fff)', border: 'none', fontWeight: 600, cursor: 'pointer' }}>{ar ? 'الانتقال إلى الباقات والاشتراك' : translateText('Go to Plans & Checkout')}</button>
            </div>
          ) : (
            <div key={location.pathname} className="adm-route-stage">
              {dashboardModules.includes(active.id) && <AdminGroupNav group="management" />}
              {['settings', 'integrations', 'ai-usage', 'transactions'].includes(active.id) && <AdminGroupNav group="settings" />}
              <Outlet />
            </div>
          )}
        </main>
      </div>
      <AskUpklickDrawer open={askOpen} onClose={() => setAskOpen(false)} />
    </div>
  );
}

function AdminSidebarSwitcher({ collapsed }: { collapsed: boolean }) {
  const platform = useSelector((state: RootState) => (state.auth.impersonation?.role ?? state.auth.role) === 'SUPER_ADMIN');
  return platform ? <PlatformAccountSwitcher isCollapsed={collapsed} /> : <SubAccountSwitcher isCollapsed={collapsed} />;
}
