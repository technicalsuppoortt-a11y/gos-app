import { SidebarBrandLogo } from './SidebarBrandLogo';
import { useUILanguage, localizeNode, translateText, uiDirection } from '../../i18n/display';
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crown,
  Lock,
  LogOut,
  X,
} from 'lucide-react';
import './sidebar-settings.css';
import { usePhoenixBrand } from '../../backend/phoenixBrand';
import { effectiveStatus, useSubscription } from '../../backend/billing';
import { DEFAULT_BRAND_NAME, isDefaultBrandLogo, useWorkspacePreferences } from '../../backend/workspacePreferences';
import { isLaunchBrandPreview } from '../../branding/launchBrandPreview';
import { settingsAliases } from '../../pages/settings/navigation';
import { useDispatch, useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { setSidebarOpen, toggleSidebarCollapse } from '../../store/slices/uiSlice';
import { logoutFirebase } from '../../backend/session';
import { showToast } from '../../utils/toast';
import { SubAccountSwitcher } from './SubAccountSwitcher';
import { PlatformAccountSwitcher } from './PlatformAccountSwitcher';
import { preloadUserRoute } from '../../router/userPreload';
import {
  isAnyProfileMenuOpen,
  ProfileDropdownMenu,
  useProfileMenuController,
} from './ProfileDropdownMenu';

export interface SidebarItem {
  name: string;
  href: string;
  absolute?: boolean;
  icon: React.ElementType;
  badge?: string;
  dividerBefore?: boolean;
  featured?: boolean;
  section?: string;
  end?: boolean;
  activePaths?: string[];
  children?: SidebarItem[];
  locked?: boolean;
  onSelectOverride?: () => void;
}

function SidebarRouteLink({ basePath, item, isActive, isPending, ...props }: React.ComponentProps<typeof Link> & {
  basePath: string;
  item: SidebarItem;
  isActive: boolean;
  isPending: boolean;
}) {
  const className = `layout-nav-item${item.featured ? ' is-featured-cta' : ''}`;
  if (basePath === '/dashboard') {
    // Use the same match for the highlight and accessibility, including aliases.
    return <Link {...props} className={`${className}${isActive ? ' is-active' : ''}`}
      aria-current={isActive ? 'page' : undefined} aria-busy={isPending || undefined} />;
  }
  return <NavLink {...props} end={item.end ?? true} className={link => {
    const active = isActive || link.isActive;
    return `${className}${active ? ' is-active' : ''}${(isPending || link.isPending) && !active ? ' is-pending' : ''}`;
  }} />;
}

const SidebarEntry = React.memo(function SidebarEntry({
  item,
  basePath,
  close,
  isCollapsed,
  isActive,
  isPending,
  isCurrentRoute,
  canonicalPath,
  pathname,
  onNavigatePending,
  onTransitionNavigate,
}: {
  item: SidebarItem;
  basePath: string;
  close: () => void;
  isCollapsed?: boolean;
  isActive: boolean;
  isPending: boolean;
  isCurrentRoute: boolean;
  canonicalPath: string;
  pathname: string;
  onNavigatePending?: (target: string) => void;
  onTransitionNavigate: (target: string) => void;
}) {
  useUILanguage();
  const menuId = useId();
  const targetPath = item.absolute ? item.href : `${basePath}${item.href}`;
  const normalizedTarget = targetPath.replace(/\/$/, '') || '/dashboard';
  const [expanded, setExpanded] = useState(isActive);
  useEffect(() => {
    if (item.children && isActive) setExpanded(true);
  }, [item.children, isActive]);
  const hoverTimer = useRef<number | undefined>(undefined);
  const cancelHover = useCallback(() => {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = undefined;
  }, []);
  useEffect(() => cancelHover, [cancelHover, targetPath]);
  const triggerPreload = () => {
    cancelHover();
    if (basePath === '/dashboard' && !isCurrentRoute && !item.onSelectOverride) {
      void preloadUserRoute(targetPath).catch(() => {});
    }
  };

  return (
    <div className={`layout-nav-group${isCollapsed ? ' is-collapsed' : ''}`}>
      <div className="layout-nav-parent">
        {item.locked ? (
          <button
            type="button"
            onClick={e => {
              e.preventDefault();
              e.stopPropagation();
              close();
              item.onSelectOverride?.();
            }}
            className="layout-nav-item is-locked-tab"
            title={`${translateText(item.name)} — ${translateText('Subscription required')}`}
            aria-label={`${translateText(item.name)} (${translateText('Subscription required')})`}
          >
            <item.icon size={17} strokeWidth={1.8} className="layout-nav-icon flex-none" />
            <span className="layout-nav-text">{localizeNode(item.name)}</span>
            <Lock size={13} strokeWidth={1.85} className="layout-nav-lock-icon" aria-hidden="true" />
          </button>
        ) : (
          <SidebarRouteLink
            to={targetPath}
            basePath={basePath}
            item={item}
            isActive={isActive}
            isPending={isPending}
            onPointerEnter={event => {
              if (basePath !== '/dashboard' || event.pointerType === 'touch' || isCurrentRoute) return;
              cancelHover();
              hoverTimer.current = window.setTimeout(triggerPreload, 80);
            }}
            onPointerLeave={cancelHover}
            onPointerDown={triggerPreload}
            onFocus={event => {
              if (event.currentTarget.matches(':focus-visible')) triggerPreload();
            }}
            onClick={e => {
              if (item.onSelectOverride) {
                e.preventDefault();
                close();
                item.onSelectOverride();
                return;
              }
              const isPlainLeftClick =
                e.button === 0 && !e.metaKey && !e.altKey && !e.ctrlKey && !e.shiftKey;
              if (isPlainLeftClick && !isCurrentRoute) {
                triggerPreload();
                onNavigatePending?.(normalizedTarget);
                // Dashboard links let the data router schedule its own navigation.
                if (basePath !== '/dashboard') {
                  e.preventDefault();
                  onTransitionNavigate(targetPath);
                }
              }
              if (item.children) setExpanded(true);
              else close();
            }}
            title={isCollapsed ? translateText(item.name) : undefined}
          >
            <item.icon size={17} strokeWidth={1.8} className="layout-nav-icon flex-none" />
            <span className="layout-nav-text">{localizeNode(item.name)}</span>
            {localizeNode(item.badge && (
              <span className="layout-nav-badge" title={isCollapsed ? `${localizeNode(item.badge)} ${translateText("notifications")}` : undefined}>
                {localizeNode(item.badge)}
              </span>
            ))}
          </SidebarRouteLink>
        )}
        {localizeNode(!isCollapsed && item.children && !item.locked && (
          <button
            className="layout-submenu-toggle"
            aria-label={translateText(`${expanded ? 'Collapse' : 'Expand'} ${item.name}`)}
            aria-expanded={expanded}
            aria-controls={menuId}
            onClick={() => setExpanded(value => !value)}
          >
            <ChevronDown size={15} style={{ transform: expanded ? 'rotate(180deg)' : undefined }}/>
          </button>
        ))}
      </div>
      {localizeNode(!isCollapsed && item.children && expanded && !item.locked && (
        <nav id={menuId} className="layout-settings-submenu" aria-label={translateText("Settings navigation")}>
          {localizeNode(item.children.map(child => (
            child.locked ? (
              <button
                key={child.href}
                type="button"
                onClick={e => {
                  e.preventDefault();
                  e.stopPropagation();
                  close();
                  child.onSelectOverride?.();
                }}
                className="layout-settings-link is-locked-tab"
                title={`${translateText(child.name)} — ${translateText('Subscription required')}`}
              >
                <child.icon size={14} />
                <span>{localizeNode(child.name)}</span>
                <Lock size={12.5} strokeWidth={1.85} className="layout-nav-lock-icon" aria-hidden="true" />
              </button>
            ) : (
              <Link
                key={child.href}
                to={basePath + child.href}
                onClick={close}
                aria-current={canonicalPath === basePath + child.href || (child.href.endsWith('/profile') && pathname === basePath + item.href) ? 'page' : undefined}
                className={`layout-settings-link${canonicalPath === basePath + child.href || (child.href.endsWith('/profile') && pathname === basePath + item.href) ? ' is-active' : ''}`}
              >
                <child.icon size={14}/>
                <span>{localizeNode(child.name)}</span>
              </Link>
            )
          )))}
        </nav>
      ))}
    </div>
  );
});

interface SidebarProps {
  navigationLabel?: string;
  items: SidebarItem[];
  basePath: string;
  pendingPath?: string | null;
  onNavigatePending?: (target: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = React.memo(function Sidebar({ items, basePath, navigationLabel = 'Main navigation', pendingPath, onNavigatePending }) {
  useUILanguage();
  const dispatch = useDispatch();
  const platformTenant = useSelector((state: RootState) => state.auth.tenant);
  const phoenixBrand = platformTenant?.id.startsWith('phoenix_') ? platformTenant : null;
  const phoenixConfig = usePhoenixBrand();
  const { effective: workspaceBrand, hasWorkspaceTheme } = useWorkspacePreferences();
  const savedBrand = hasWorkspaceTheme ? null : phoenixConfig;
  const previewBrandName = isLaunchBrandPreview() ? phoenixConfig?.brand.name.trim() : undefined;
  const brandName = previewBrandName || (hasWorkspaceTheme ? workspaceBrand.name : (phoenixConfig?.brand.name.trim() || phoenixBrand?.name || (workspaceBrand.name !== 'Upklick' ? workspaceBrand.name : undefined))) || 'Upklick';
  // Name shown beside a custom workspace logo; falls back to the tenant's business name.
  const logoBrandName = (workspaceBrand.name && workspaceBrand.name !== DEFAULT_BRAND_NAME ? workspaceBrand.name : platformTenant?.name || '').trim();
  const [wideLogoSrc, setWideLogoSrc] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const pathname = location.pathname.replace(/\/$/, '') || '/';
  const selectedPath = basePath === '/dashboard' && pendingPath ? pendingPath : pathname;
  const segment = pathname.split('/').at(-1) ?? '';
  const canonicalPath = pathname === '/dashboard/integrations'
    ? '/dashboard/settings/integrations'
    : settingsAliases[segment]
    ? pathname.slice(0, -segment.length) + settingsAliases[segment]
    : pathname;
  const onTransitionNavigate = useCallback(
    (target: string) => {
      React.startTransition(() => {
        navigate(target);
      });
    },
    [navigate],
  );
  const isOpen = useSelector((state: RootState) => state.ui.sidebarOpen);
  const isCollapsed = useSelector((state: RootState) => state.ui.sidebarCollapsed);
  const currentUser = useSelector((state: RootState) => state.auth.user);
  const impersonation = useSelector((state: RootState) => state.auth.impersonation);
  const subOwnerId = basePath === '/dashboard' && currentUser?.accountType !== 'agency'
    ? (currentUser?.ownerId || currentUser?.id || null)
    : null;
  const { data: workspaceSub } = useSubscription(subOwnerId);
  const planBadgeLabel = React.useMemo(() => {
    if (basePath !== '/dashboard') return 'Pro';
    if (!workspaceSub) return 'Free';
    const status = effectiveStatus(workspaceSub);
    if (status === 'expired' || status === 'cancelled') return 'Expired';
    const rawName = workspaceSub.plan?.name;
    const picked = (uiDirection() === 'rtl' ? rawName?.ar : rawName?.en) || rawName?.en || rawName?.ar;
    return picked?.trim() || 'Free';
  }, [basePath, workspaceSub]);
  const isRtl = uiDirection() === 'rtl';
  const reducedMotion = useReducedMotion();
  const drawerRef = useRef<HTMLElement>(null);
  const desktopProfileTriggerRef = useRef<HTMLButtonElement>(null);
  const mobileProfileTriggerRef = useRef<HTMLButtonElement>(null);
  const desktopProfileMenu = useProfileMenuController('sidebar-desktop-profile');
  const mobileProfileMenu = useProfileMenuController('sidebar-mobile-profile');

  useEffect(() => {
    if (!isOpen && mobileProfileMenu.isOpen) {
      mobileProfileMenu.close();
    }
  }, [isOpen, mobileProfileMenu]);

  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const controls = () => Array.from(drawerRef.current?.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),[tabindex="0"]') ?? []).filter(node => node.getClientRects().length);
    const frame = requestAnimationFrame(() => controls()[0]?.focus());
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (isAnyProfileMenuOpen()) return;
        dispatch(setSidebarOpen(false));
      }
      if (event.key !== 'Tab') return;
      const nodes = controls(), first = nodes[0], last = nodes.at(-1);
      if (!nodes.length) return;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    const viewport = () => { if (window.innerWidth >= 768) dispatch(setSidebarOpen(false)); };
    document.addEventListener('keydown', keydown);
    window.addEventListener('resize', viewport);
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', keydown);
      window.removeEventListener('resize', viewport);
      previous?.focus();
    };
  }, [isOpen, dispatch]);

  const close = useCallback(() => dispatch(setSidebarOpen(false)), [dispatch]);
  const signOut = () => {
    showToast.success('You have been logged out successfully.');
    void logoutFirebase().catch(error => showToast.error(error.message));
    close();
    navigate('/auth/login', { replace: true });
  };

  const renderContent = (collapsed: boolean, isMobileDrawer: boolean) => {
    const profileCtrl = isMobileDrawer ? mobileProfileMenu : desktopProfileMenu;
    const profileTriggerRef = isMobileDrawer ? mobileProfileTriggerRef : desktopProfileTriggerRef;
    const profileMenuId = isMobileDrawer ? 'sidebar-mobile-profile-menu' : 'sidebar-desktop-profile-menu';
    return (
    <div className={`layout-sidebar-content${collapsed ? ' is-collapsed' : ''}`}>
      {/* Top brand header with collapse toggle */}
      <div className="layout-brand-row">
        <NavLink
          to={basePath}
          className={`layout-brand${previewBrandName ? ' is-launch-brand-preview' : ''}`}
          onClick={close}
          title={previewBrandName || (collapsed ? (brandName === "Upklick" ? translateText("Upklick") : brandName) : undefined)}
        >
          {hasWorkspaceTheme && !isDefaultBrandLogo(workspaceBrand.logoUrl) ? <SidebarBrandLogo src={workspaceBrand.logoUrl} name={logoBrandName || workspaceBrand.name} className="workspace-logo" collapsed={collapsed} onShape={(wide, src) => setWideLogoSrc(wide ? src : '')}/> : savedBrand?.logo ? <SidebarBrandLogo src={savedBrand.logo} name={savedBrand.brand.name} collapsed={collapsed} wordmark={savedBrand.logoHasWordmark} className={`phoenix-logo ${savedBrand.logoHasWordmark ? 'phoenix-logo-wordmark' : 'phoenix-logo-mark'}`}/> : <span className="layout-brand-icon">
            {phoenixBrand?.logo ? <SidebarBrandLogo src={phoenixBrand.logo} name={brandName} className="h-8 w-8 object-contain" collapsed={collapsed}/> : <img src="/upclick-mark.svg" alt="" width="32" height="32" />}
          </span>}
          {/* Business name beside a custom (non-wordmark) workspace logo. */}
          {!collapsed && hasWorkspaceTheme && !isDefaultBrandLogo(workspaceBrand.logoUrl) && logoBrandName && wideLogoSrc !== workspaceBrand.logoUrl && <div className="layout-brand-copy layout-brand-copy--with-logo">
            <span className="layout-brand-wordmark"><b dir="auto" title={logoBrandName}>{logoBrandName}</b></span>
          </div>}
          {(!hasWorkspaceTheme || isDefaultBrandLogo(workspaceBrand.logoUrl)) && !(savedBrand?.logo && savedBrand.logoHasWordmark) && <div className="layout-brand-copy">
            <span className="layout-brand-wordmark"><b dir={previewBrandName ? 'auto' : undefined}>{brandName}</b></span>
            <small>{translateText("Ideas to impact")}</small>
          </div>}
        </NavLink>

        {!collapsed && (
          <button
            type="button"
            className="layout-collapse-btn"
            onClick={() => dispatch(toggleSidebarCollapse())}
            aria-label={translateText("Collapse sidebar")}
            title={translateText("Collapse sidebar")}
          >
            {isRtl ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>
        )}
      </div>

      {collapsed && (
        <div className="layout-collapsed-toggle-wrap">
          <button
            type="button"
            className="layout-collapse-btn is-floating"
            onClick={() => dispatch(toggleSidebarCollapse())}
            aria-label={translateText("Expand sidebar")}
            title={translateText("Expand sidebar")}
          >
            {isRtl ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
          </button>
        </div>
      )}

      {/* Internally scrollable navigation tabs container */}
      <div className="layout-nav-scroll-area">
        <nav className="layout-nav" aria-label={translateText(navigationLabel)}>
          {impersonation && (
            <div style={{ padding: '0 4px 10px' }}>
              {impersonation.role === 'SUPER_ADMIN' ? <PlatformAccountSwitcher isCollapsed={collapsed}/> : <SubAccountSwitcher isCollapsed={collapsed}/>}
            </div>
          )}
          {localizeNode(items.map(item => {
            const targetPath = item.absolute ? item.href : `${basePath}${item.href}`;
            const normalizedTarget = targetPath.replace(/\/$/, '') || '/dashboard';
            const end = item.end ?? true;
            const pathMatch = end
              ? selectedPath === normalizedTarget
              : selectedPath === normalizedTarget || selectedPath.startsWith(normalizedTarget + '/');
            const isActive = Boolean(
              pathMatch ||
              item.activePaths?.some(path => selectedPath === path || selectedPath.startsWith(path + '/')),
            );
            const isPending = Boolean(pendingPath && pendingPath === normalizedTarget && pathname !== normalizedTarget);
            return (
              <React.Fragment key={item.name}>
                {localizeNode(item.dividerBefore && <div className="layout-nav-divider" role="separator" />)}
                <SidebarEntry
                  item={item}
                  basePath={basePath}
                  close={close}
                  isCollapsed={collapsed}
                  isActive={isActive}
                  isPending={isPending}
                  isCurrentRoute={selectedPath === normalizedTarget}
                  canonicalPath={item.children ? canonicalPath : ''}
                  pathname={item.children ? pathname : ''}
                  onNavigatePending={onNavigatePending}
                  onTransitionNavigate={onTransitionNavigate}
                />
              </React.Fragment>
            );
          }))}
        </nav>
      </div>

      {/* Bottom section */}
      <div className="layout-sidebar-bottom">
        <button
          type="button"
          ref={profileTriggerRef}
          onClick={profileCtrl.toggle}
          aria-haspopup="menu"
          aria-expanded={profileCtrl.isOpen}
          aria-controls={profileCtrl.isOpen ? profileMenuId : undefined}
          aria-label={translateText("Profile menu")}
          className={`layout-profile layout-profile-trigger${profileCtrl.isOpen ? ' is-open' : ''}`}
          title={collapsed ? (currentUser?.name || translateText("Mohamed Joe")) : undefined}
        >
          {currentUser?.avatar ? (
            <img src={currentUser.avatar} alt={currentUser.name || ''} className="layout-profile-avatar object-cover" />
          ) : (
            <span className="layout-profile-avatar">{(currentUser?.name || 'MJ').slice(0, 2).toUpperCase()}</span>
          )}
          <span className="layout-profile-copy">
            <b>{currentUser?.name || translateText("Mohamed Joe")}</b>
            <small
              title={
                currentUser?.isTeamMember && currentUser?.ownerName
                  ? `${translateText(currentUser.teamRole || 'Team Member')} · ${translateText('Owner')}: ${currentUser.ownerName}${currentUser.ownerEmail ? ` (${currentUser.ownerEmail})` : ''}`
                  : undefined
              }
            >
              {currentUser?.isTeamMember
                ? `${translateText(currentUser.teamRole || 'Team Member')}${currentUser.ownerName ? ` · ${translateText('Owner')}: ${currentUser.ownerName}` : ''}`
                : translateText("Business Owner")}
            </small>
          </span>
          {!collapsed && (
            <span className="layout-profile-meta">
              <span className="layout-plan"><Crown size={11} aria-hidden="true" /><span>{translateText(` ${planBadgeLabel}`)}</span></span>
              <ChevronDown
                size={13}
                aria-hidden="true"
                className={`layout-profile-chevron${profileCtrl.isOpen ? ' is-open' : ''}`}
              />
            </span>
          )}
        </button>

        <button
          type="button"
          className="layout-logout"
          onClick={signOut}
          title={collapsed ? translateText("Log out") : undefined}
        >
          <LogOut size={15}/>
          <span className="layout-logout-text">{translateText("Log out")}</span>
        </button>
      </div>
    </div>
    );
  };

  return (
    <>
      <aside
        className={`layout-sidebar shrink-0${isCollapsed ? ' is-collapsed' : ''}${basePath === '/dashboard' ? ' reference-user-sidebar' : ''}`}
        aria-label={translateText("Workspace sidebar")}
      >
        {localizeNode(renderContent(isCollapsed, false))}
      </aside>

      <ProfileDropdownMenu
        id="sidebar-desktop-profile-menu"
        open={desktopProfileMenu.isOpen}
        onClose={desktopProfileMenu.close}
        triggerRef={desktopProfileTriggerRef}
        placement={isCollapsed ? 'sidebar-collapsed' : 'sidebar-expanded'}
      />

      <AnimatePresence>
        {localizeNode(isOpen && (
          <>
            <motion.button
              aria-label={translateText("Close navigation")}
              className="layout-mobile-scrim"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={close}
            />
            <motion.aside
              ref={drawerRef}
              role="dialog"
              aria-modal="true"
              aria-label={translateText("Workspace navigation")}
              className={`layout-mobile-sidebar shrink-0${basePath === '/dashboard' ? ' reference-user-sidebar' : ''}`}
              initial={reducedMotion ? { opacity: 0 } : { x: isRtl ? 280 : -280 }}
              animate={reducedMotion ? { opacity: 1 } : { x: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { x: isRtl ? 280 : -280 }}
              transition={reducedMotion ? { duration: 0.08 } : { duration: 0.2, ease: "easeOut" }}
            >
              {localizeNode(renderContent(false, true))}
              <button className="layout-mobile-close" onClick={close} aria-label={translateText("Close menu")}>
                <X size={18}/>
              </button>
            </motion.aside>
          </>
        ))}
      </AnimatePresence>

      <ProfileDropdownMenu
        id="sidebar-mobile-profile-menu"
        open={mobileProfileMenu.isOpen}
        onClose={mobileProfileMenu.close}
        triggerRef={mobileProfileTriggerRef}
        placement="sidebar-mobile"
        onAfterAction={close}
      />
    </>
  );
});
