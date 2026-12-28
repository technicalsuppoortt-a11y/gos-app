import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Coins,
  Download,
  Globe,
  LogOut,
  Moon,
  Settings,
  Sparkles,
  Sun,
  User,
} from 'lucide-react';
import { logoutFirebase } from '../../backend/session';
import { isLive, useSubscription } from '../../backend/billing';
import { useWorkspacePreferences } from '../../backend/workspacePreferences';
import { localizeNode, translateText, uiDirection, useUILanguage } from '../../i18n/display';
import { LOCALE_OPTIONS, normalizeLocale } from '../../i18n/initialLocale';
import type { RootState } from '../../store';
import { setCurrency, setLanguage, setTheme, type Language } from '../../store/slices/uiSlice';
import { storageSet } from '../../utils/browserStorage';
import { SUPPORTED_CURRENCIES, type CurrencyCode } from '../../utils/currency';
import { showToast } from '../../utils/toast';
import { SidebarSurfaceControls } from '../common/SidebarSurfaceControls';
import { CreditBadge } from './CreditBadge';
import { WalletBadge } from './WalletBadge';
import { InstallAppModal, useInstallAppController } from './GetAppButton';

/* -------------------------------------------------------------------------- */
/* Single-open-instance store so only ONE profile dropdown is open at a time  */
/* -------------------------------------------------------------------------- */
let activeProfileMenuId: string | null = null;
const profileMenuListeners = new Set<() => void>();

function setActiveProfileMenuId(next: string | null) {
  if (activeProfileMenuId === next) return;
  activeProfileMenuId = next;
  profileMenuListeners.forEach(fn => fn());
}

function subscribeActiveProfileMenu(listener: () => void) {
  profileMenuListeners.add(listener);
  return () => {
    profileMenuListeners.delete(listener);
  };
}

function getActiveProfileMenuId() {
  return activeProfileMenuId;
}

export function isAnyProfileMenuOpen(): boolean {
  return activeProfileMenuId !== null;
}

export function useProfileMenuController(instanceId: string) {
  const activeId = useSyncExternalStore(
    subscribeActiveProfileMenu,
    getActiveProfileMenuId,
    () => null,
  );
  const isOpen = activeId === instanceId;
  const open = useCallback(() => setActiveProfileMenuId(instanceId), [instanceId]);
  const close = useCallback(() => {
    if (activeProfileMenuId === instanceId) setActiveProfileMenuId(null);
  }, [instanceId]);
  const toggle = useCallback(() => {
    setActiveProfileMenuId(activeProfileMenuId === instanceId ? null : instanceId);
  }, [instanceId]);
  return { isOpen, open, close, toggle };
}

/* -------------------------------------------------------------------------- */
/* Smart Portal & Collision-Aware Positioning                                 */
/* -------------------------------------------------------------------------- */
export type ProfileMenuPlacement =
  | 'header'
  | 'sidebar-expanded'
  | 'sidebar-collapsed'
  | 'sidebar-mobile';

interface ComputedMenuRect {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  transformOrigin: string;
  enterY: number;
}

function computeMenuPosition(
  triggerEl: HTMLElement,
  placement: ProfileMenuPlacement,
  isRtl: boolean,
): ComputedMenuRect {
  const r = triggerEl.getBoundingClientRect();
  const vp = window.visualViewport;
  const vpLeft = vp?.offsetLeft ?? 0;
  const vpTop = vp?.offsetTop ?? 0;
  const vpWidth = vp?.width ?? window.innerWidth;
  const vpHeight = vp?.height ?? window.innerHeight;
  const margin = 12;
  const leftEdge = vpLeft + margin;
  const rightEdge = vpLeft + vpWidth - margin;
  const topEdge = vpTop + margin;
  const bottomEdge = vpTop + vpHeight - margin;
  const maxWidth = Math.max(240, rightEdge - leftEdge);
  const width = Math.min(304, maxWidth);
  const maxAllowedH = Math.max(220, vpHeight - 32);

  if (placement === 'header') {
    const rawLeft = isRtl ? r.left : r.right - width;
    const left = Math.max(leftEdge, Math.min(rawLeft, rightEdge - width));
    const top = Math.max(topEdge, r.bottom + 8);
    const maxHeight = Math.min(maxAllowedH, Math.max(220, bottomEdge - top));
    return {
      top,
      left,
      width,
      maxHeight,
      transformOrigin: isRtl ? 'top left' : 'top right',
      enterY: -6,
    };
  }

  if (placement === 'sidebar-collapsed') {
    // Pop out toward the workspace side (left in RTL, right in LTR), anchored near bottom of rail
    const gap = 10;
    const preferredLeft = isRtl ? r.left - width - gap : r.right + gap;
    const left = Math.max(leftEdge, Math.min(preferredLeft, rightEdge - width));
    const bottomOffset = Math.max(margin, window.innerHeight - Math.min(r.bottom, bottomEdge));
    const availableAbove = Math.max(220, window.innerHeight - bottomOffset - topEdge);
    return {
      bottom: bottomOffset,
      left,
      width,
      maxHeight: Math.min(maxAllowedH, availableAbove),
      transformOrigin: isRtl ? 'bottom right' : 'bottom left',
      enterY: 6,
    };
  }

  // 'sidebar-expanded' or 'sidebar-mobile': open upward cleanly above the footer account card
  const gap = placement === 'sidebar-mobile' ? 8 : 10;
  const alignedLeft = isRtl ? r.right - width : r.left;
  const left = Math.max(leftEdge, Math.min(alignedLeft, rightEdge - width));
  const bottomOffset = Math.max(margin, window.innerHeight - r.top + gap);
  const availableAbove = Math.max(220, r.top - gap - topEdge);

  return {
    bottom: bottomOffset,
    left,
    width,
    maxHeight: Math.min(maxAllowedH, availableAbove),
    transformOrigin: isRtl ? 'bottom right' : 'bottom left',
    enterY: 6,
  };
}

/* -------------------------------------------------------------------------- */
/* Reusable ProfileDropdownMenu Component                                     */
/* -------------------------------------------------------------------------- */
export interface ProfileDropdownMenuProps {
  id?: string;
  open: boolean;
  onClose: () => void;
  triggerRef: React.RefObject<HTMLElement | null>;
  placement: ProfileMenuPlacement;
  /** Optional callback after navigation/sign-out (e.g., close mobile drawer). */
  onAfterAction?: () => void;
}

export const ProfileDropdownMenu: React.FC<ProfileDropdownMenuProps> = React.memo(function ProfileDropdownMenu({
  id = 'workspace-profile-menu',
  open,
  onClose,
  triggerRef,
  placement,
  onAfterAction,
}) {
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const isRtl = uiDirection() === 'rtl';
  const { i18n } = useTranslation();
  const prefersReducedMotion = Boolean(useReducedMotion());
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { effective: workspacePrefs, setPreference } = useWorkspacePreferences();
  const currentUser = useSelector((state: RootState) => state.auth.user);
  const role = useSelector((state: RootState) => state.auth.role);
  const theme = useSelector((state: RootState) => state.ui.theme);
  const reduxLang = useSelector((state: RootState) => state.ui.language);
  const currency = useSelector((state: RootState) => state.ui.currency);
  const installController = useInstallAppController();

  const activeLocaleCode: Language = normalizeLocale(reduxLang) ?? normalizeLocale(uiLang) ?? 'en';
  const activeLocaleItem = LOCALE_OPTIONS.find(item => item.code === activeLocaleCode) ?? LOCALE_OPTIONS[1];
  const activeCurrencyItem = SUPPORTED_CURRENCIES.find(c => c.code === currency) || SUPPORTED_CURRENCIES[0];

  const agency = String(currentUser?.accountType ?? '').toLowerCase() === 'agency';
  const subOwnerId = currentUser?.ownerId || currentUser?.id || null;
  const { data: subscription } = useSubscription(agency ? null : subOwnerId);
  const planLabel = agency
    ? ar
      ? 'الفوترة المشتركة'
      : translateText('Shared billing')
    : translateText(isLive(subscription) || currentUser?.isTeamMember ? 'My Plan' : 'Upgrade Plan');
  const initials = (currentUser?.name || 'MJ').slice(0, 2).toUpperCase();
  const isTeamMember = Boolean(currentUser?.isTeamMember);
  const ownerDisplayName = currentUser?.ownerName || '';
  const ownerDisplayEmail = currentUser?.ownerEmail || '';
  const memberRoleLabel = currentUser?.teamRole || 'Team Member';

  const menuRef = useRef<HTMLDivElement>(null);
  const [activePrefPanel, setActivePrefPanel] = useState<'language' | 'currency' | null>(null);
  const [pos, setPos] = useState<ComputedMenuRect>({
    top: 66,
    left: 12,
    width: 304,
    maxHeight: 560,
    transformOrigin: isRtl ? 'top left' : 'top right',
    enterY: -6,
  });

  // Reset inner expandable panels on close
  useEffect(() => {
    if (!open) setActivePrefPanel(null);
  }, [open]);

  // Close on route change
  const routeKeyRef = useRef(`${location.pathname}${location.search}`);
  useEffect(() => {
    const nextKey = `${location.pathname}${location.search}`;
    if (routeKeyRef.current !== nextKey) {
      routeKeyRef.current = nextKey;
      if (open) onClose();
    }
  }, [location.pathname, location.search, open, onClose]);

  // Collision-aware positioning with rAF throttling
  useLayoutEffect(() => {
    if (!open || typeof window === 'undefined') return;
    let raf = 0;
    const placeNow = () => {
      raf = 0;
      const triggerEl = triggerRef.current;
      if (!triggerEl || !triggerEl.isConnected) return;
      const next = computeMenuPosition(triggerEl, placement, isRtl);
      setPos(prev =>
        prev.top === next.top &&
        prev.bottom === next.bottom &&
        prev.left === next.left &&
        prev.width === next.width &&
        prev.maxHeight === next.maxHeight &&
        prev.transformOrigin === next.transformOrigin
          ? prev
          : next,
      );
    };
    const schedule = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(placeNow);
    };
    placeNow();
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    window.visualViewport?.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('scroll', schedule);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      window.visualViewport?.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('scroll', schedule);
    };
  }, [open, placement, isRtl, activePrefPanel, triggerRef]);

  // Outside click / pointerdown
  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      onClose();
    };
    document.addEventListener('pointerdown', handleOutside, true);
    return () => document.removeEventListener('pointerdown', handleOutside, true);
  }, [open, onClose, triggerRef]);

  // Escape key handling (close sub-panel first, then menu + return focus to trigger)
  useEffect(() => {
    if (!open) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (activePrefPanel) {
        setActivePrefPanel(null);
        return;
      }
      onClose();
      triggerRef.current?.focus();
    };
    window.addEventListener('keydown', handleEscape, true);
    return () => window.removeEventListener('keydown', handleEscape, true);
  }, [open, activePrefPanel, onClose, triggerRef]);

  const handleSelectLanguage = (newLang: Language) => {
    storageSet('user_selected_lang', newLang);
    storageSet('i18nextLng', newLang);
    void i18n.changeLanguage(newLang);
    dispatch(setLanguage(newLang));
    if (setPreference) setPreference({ language: newLang });
    setActivePrefPanel(null);
    onClose();
  };

  const handleSelectCurrency = (code: CurrencyCode) => {
    if (setPreference) setPreference({ currency: code });
    else dispatch(setCurrency(code));
    setActivePrefPanel(null);
  };

  const handleSetThemeMode = (nextMode: 'light' | 'dark') => {
    if (theme === nextMode) return;
    dispatch(setTheme(nextMode));
    if (setPreference) setPreference({ mode: nextMode });
  };

  const finishNavigate = (to: string, opts?: { replace?: boolean }) => {
    onClose();
    onAfterAction?.();
    navigate(to, opts);
  };

  return (
    <>
      {typeof document !== 'undefined'
        ? createPortal(
            <AnimatePresence>
              {localizeNode(open && (
                <motion.div
                  ref={menuRef}
                  role="menu"
                  aria-label={translateText('Profile menu')}
                  dir={uiDirection()}
                  initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: pos.enterY, scale: 0.97 }}
                  animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: pos.enterY, scale: 0.97 }}
                  transition={{ duration: prefersReducedMotion ? 0 : 0.15, ease: [0.22, 1, 0.36, 1] }}
                  id={id}
                  style={{
                    top: pos.top,
                    bottom: pos.bottom,
                    left: pos.left,
                    width: pos.width,
                    maxHeight: pos.maxHeight,
                    transformOrigin: pos.transformOrigin,
                    zIndex: 10050,
                  }}
                  className="layout-profile-popup fixed rounded-2xl bg-white shadow-[0_14px_40px_-8px_rgba(15,23,42,0.16),0_0_0_1px_rgba(15,23,42,0.06)] overflow-x-hidden overflow-y-auto overscroll-contain dark:bg-gray-900 dark:shadow-[0_18px_44px_-10px_rgba(0,0,0,0.68),0_0_0_1px_rgba(255,255,255,0.1)]"
                >
                  {/* User Identity Header */}
                  <div className="p-3.5 border-b border-gray-100 dark:border-gray-800">
                    <div className="flex items-center gap-3">
                      {currentUser?.avatar ? (
                        <img
                          src={currentUser.avatar}
                          alt={currentUser.name || ''}
                          className="h-10 w-10 shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 font-bold dark:bg-indigo-500/20 dark:text-indigo-400">
                          {initials}
                        </span>
                      )}
                      <div className="flex flex-col min-w-0 text-start">
                        <span className="font-semibold text-sm text-gray-900 dark:text-gray-100 truncate">
                          {currentUser?.name || translateText('Mohamed Joe')}
                        </span>
                        <span className="text-xs text-gray-500 dark:text-gray-400 truncate" dir="ltr">
                          {currentUser?.email}
                        </span>
                      </div>
                    </div>
                    {isTeamMember && (
                      <div
                        style={{
                          marginTop: 10,
                          padding: '8px 10px',
                          borderRadius: 9,
                          background: '#f5f3ff',
                          border: '1px solid #ddd6fe',
                          fontSize: 11.5,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                          <span style={{ color: '#64748b', fontWeight: 500 }}>{translateText('Your Role')}:</span>
                          <strong style={{ color: '#6d28d9' }}>{translateText(memberRoleLabel)}</strong>
                        </div>
                        {ownerDisplayName && (
                          <div style={{ marginTop: 4, paddingTop: 4, borderTop: '1px dashed #ddd6fe' }}>
                            <span style={{ display: 'block', fontSize: 10.5, color: '#64748b' }}>
                              {translateText('Workspace Owner')}:
                            </span>
                            <strong style={{ display: 'block', color: '#1e293b', fontSize: 12 }}>
                              {ownerDisplayName}
                            </strong>
                            {ownerDisplayEmail && (
                              <span style={{ display: 'block', fontSize: 10.5, color: '#64748b' }}>
                                {ownerDisplayEmail}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Plan, Credits & Wallet */}
                  <div className="p-2 border-b border-gray-100 bg-slate-50/60 space-y-1 dark:border-gray-800 dark:bg-slate-800/30">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() =>
                        finishNavigate(
                          role === 'ADMIN'
                            ? '/admin/plans?area=mine'
                            : agency || isLive(subscription)
                              ? '/dashboard/settings/billing'
                              : '/dashboard/settings/billing?tab=plans',
                        )
                      }
                      aria-label={planLabel}
                      className="group flex w-full items-center justify-between gap-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#9333EA] px-3 py-2 text-start text-white shadow-xs transition-all hover:brightness-105"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white/15 text-white ring-1 ring-inset ring-white/25">
                          <Sparkles size={14} />
                        </span>
                        <span className="truncate text-xs font-semibold text-white">
                          {planLabel}
                        </span>
                      </span>
                      <ChevronRight
                        size={14}
                        className="shrink-0 text-white/85 transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
                      />
                    </button>
                    <CreditBadge
                      variant="menu"
                      onSelect={() => {
                        onClose();
                        onAfterAction?.();
                      }}
                    />
                    <WalletBadge
                      variant="menu"
                      onSelect={() => {
                        onClose();
                        onAfterAction?.();
                      }}
                    />
                  </div>

                  {/* Workspace Preferences: Theme, Sidebar Surface Controls, Language, Currency & Install App */}
                  <div className="p-2 border-b border-gray-100 space-y-1 dark:border-gray-800">
                    {/* Theme Mode Control */}
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl">
                      <span className="flex items-center gap-2.5 text-xs font-medium text-gray-700 dark:text-gray-300">
                        {theme === 'light' ? (
                          <Sun size={15} className="text-amber-500 shrink-0" />
                        ) : (
                          <Moon size={15} className="text-indigo-400 shrink-0" />
                        )}
                        <span>{ar ? 'المظهر' : translateText('Theme')}</span>
                      </span>
                      <div
                        role="radiogroup"
                        aria-label={ar ? 'وضع المظهر' : translateText('Theme mode')}
                        className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800"
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={theme === 'light'}
                          onClick={() => handleSetThemeMode('light')}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-all ${
                            theme === 'light'
                              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                          }`}
                        >
                          <Sun size={12} />
                          <span>{ar ? 'فاتح' : translateText('Light')}</span>
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={theme === 'dark'}
                          onClick={() => handleSetThemeMode('dark')}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-all ${
                            theme === 'dark'
                              ? 'bg-slate-900 text-white shadow-xs dark:bg-indigo-600 dark:text-white'
                              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                          }`}
                        >
                          <Moon size={12} />
                          <span>{ar ? 'داكن' : translateText('Dark')}</span>
                        </button>
                      </div>
                    </div>

                    {/* Independent Light/Dark Sidebar Surface Controls (including White in Dark Mode) */}
                    <SidebarSurfaceControls
                      variant="popover"
                      lightValue={workspacePrefs.sidebarSurfaceLight}
                      darkValue={workspacePrefs.sidebarSurfaceDark}
                      onChangeLight={value => {
                        if (setPreference) setPreference({ sidebarSurfaceLight: value });
                        else document.documentElement.dataset.sidebarLight = value;
                      }}
                      onChangeDark={value => {
                        if (setPreference) setPreference({ sidebarSurfaceDark: value });
                        else document.documentElement.dataset.sidebarDark = value;
                      }}
                    />

                    {/* Language Control */}
                    <div className="rounded-xl">
                      <button
                        type="button"
                        aria-haspopup="listbox"
                        aria-expanded={activePrefPanel === 'language'}
                        aria-label={`${ar ? 'اللغة' : translateText('Language')} (${activeLocaleItem.nativeLabel})`}
                        onClick={() => setActivePrefPanel(prev => (prev === 'language' ? null : 'language'))}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 rounded-xl transition-colors dark:text-gray-300 dark:hover:bg-gray-800/60"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Globe size={15} className="text-gray-400 shrink-0" />
                          <span>{ar ? 'اللغة' : translateText('Language')}</span>
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            <span dir="ltr">{activeLocaleItem.shortLabel}</span>
                            <span className="font-normal opacity-80" dir={activeLocaleItem.dir}>
                              · {activeLocaleItem.nativeLabel}
                            </span>
                          </span>
                          <ChevronDown
                            size={13}
                            className={`text-gray-400 transition-transform duration-150 ${activePrefPanel === 'language' ? 'rotate-180' : ''}`}
                          />
                        </span>
                      </button>
                      {activePrefPanel === 'language' && (
                        <div
                          role="listbox"
                          aria-label={ar ? 'اختر اللغة' : translateText('Select Language')}
                          className="mt-1 mx-1 rounded-xl border border-slate-200/80 bg-slate-50/80 p-1 space-y-0.5 dark:border-slate-700/80 dark:bg-slate-800/50"
                        >
                          {LOCALE_OPTIONS.map(item => {
                            const isSelected = item.code === activeLocaleCode;
                            return (
                              <button
                                key={item.code}
                                type="button"
                                role="option"
                                lang={item.code}
                                data-lang={item.code}
                                aria-selected={isSelected}
                                onClick={() => handleSelectLanguage(item.code)}
                                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors text-start ${
                                  isSelected
                                    ? 'bg-purple-50 text-[var(--ws-accent,#7C3AED)] font-bold dark:bg-purple-950/50 dark:text-purple-300'
                                    : 'text-slate-700 hover:bg-white dark:text-slate-200 dark:hover:bg-slate-800'
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <span className="global-language-badge" dir="ltr">
                                    {item.shortLabel}
                                  </span>
                                  <span className="truncate" dir={item.dir}>
                                    {item.nativeLabel}
                                  </span>
                                </span>
                                {isSelected && <Check size={13} className="text-[var(--ws-accent,#7C3AED)] shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Currency Control */}
                    <div className="rounded-xl">
                      <button
                        type="button"
                        aria-haspopup="listbox"
                        aria-expanded={activePrefPanel === 'currency'}
                        aria-label={`${translateText('Select Currency')} (${activeCurrencyItem.code})`}
                        onClick={() => setActivePrefPanel(prev => (prev === 'currency' ? null : 'currency'))}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 rounded-xl transition-colors dark:text-gray-300 dark:hover:bg-gray-800/60"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Coins size={15} className="text-gray-400 shrink-0" />
                          <span>{ar ? 'العملة' : translateText('Currency')}</span>
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          <span
                            className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            dir="ltr"
                          >
                            <img
                              className="global-currency-flag"
                              alt=""
                              src={new URL(`../../assets/currency-flags/${activeCurrencyItem.flag}.svg`, import.meta.url).href}
                            />
                            <span>{activeCurrencyItem.code}</span>
                          </span>
                          <ChevronDown
                            size={13}
                            className={`text-gray-400 transition-transform duration-150 ${activePrefPanel === 'currency' ? 'rotate-180' : ''}`}
                          />
                        </span>
                      </button>
                      {activePrefPanel === 'currency' && (
                        <div className="mt-1 mx-1 rounded-xl border border-slate-200/80 bg-slate-50/80 p-1 dark:border-slate-700/80 dark:bg-slate-800/50">
                          <div
                            role="listbox"
                            aria-label={translateText('Select Currency')}
                            className="max-h-44 overflow-y-auto overscroll-contain space-y-0.5 pe-0.5"
                          >
                            {SUPPORTED_CURRENCIES.map(item => {
                              const isSelected = item.code === activeCurrencyItem.code;
                              return (
                                <button
                                  key={item.code}
                                  type="button"
                                  role="option"
                                  aria-selected={isSelected}
                                  onClick={() => handleSelectCurrency(item.code)}
                                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors text-start ${
                                    isSelected
                                      ? 'bg-purple-50 text-[var(--ws-accent,#7C3AED)] font-bold dark:bg-purple-950/50 dark:text-purple-300'
                                      : 'text-slate-700 hover:bg-white dark:text-slate-200 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  <span className="flex items-center gap-2 min-w-0" dir="ltr">
                                    <img
                                      className="global-currency-flag shrink-0"
                                      alt=""
                                      src={new URL(`../../assets/currency-flags/${item.flag}.svg`, import.meta.url).href}
                                    />
                                    <span className="font-semibold">{item.code}</span>
                                    <span className="text-[10.5px] opacity-75 font-normal truncate" dir="auto">
                                      · {translateText(item.name)}
                                    </span>
                                  </span>
                                  {isSelected && <Check size={13} className="text-[var(--ws-accent,#7C3AED)] shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                          <a
                            className="global-currency-attribution block pt-1 mt-1 border-t border-slate-200/70 dark:border-slate-700/70"
                            href="https://www.exchangerate-api.com"
                            target="_blank"
                            rel="noreferrer"
                          >
                            {ar ? 'أسعار الصرف من Exchange Rate API' : translateText('Rates By Exchange Rate API')}
                          </a>
                        </div>
                      )}
                    </div>

                    {/* Install App Control */}
                    {installController.canInstall && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onClose();
                          installController.openModal();
                        }}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 rounded-xl transition-colors dark:text-gray-300 dark:hover:bg-gray-800/60"
                      >
                        <span className="flex items-center gap-2.5">
                          <Download size={15} className="text-[var(--ws-accent,#7C3AED)] shrink-0" />
                          <span>{ar ? 'تثبيت التطبيق' : translateText('Get App')}</span>
                        </span>
                        <ChevronRight size={13} className="text-gray-400 rtl:rotate-180 shrink-0" />
                      </button>
                    )}
                  </div>

                  {/* Account Navigation */}
                  <div className="p-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => finishNavigate('/dashboard/settings/profile')}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 rounded-lg transition-colors dark:text-gray-300 dark:hover:bg-gray-800/50"
                    >
                      <User size={15} className="text-gray-400" />
                      {translateText(' View Profile')}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => finishNavigate('/dashboard/settings')}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 rounded-lg transition-colors dark:text-gray-300 dark:hover:bg-gray-800/50"
                    >
                      <Settings size={15} className="text-gray-400" />
                      {translateText(' Account Settings')}
                    </button>
                  </div>

                  {/* Log Out */}
                  <div className="p-1.5 border-t border-gray-100 dark:border-gray-800">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        showToast.success(translateText('You have been logged out successfully.'));
                        void logoutFirebase().catch(error => showToast.error(error.message));
                        finishNavigate('/auth/login', { replace: true });
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-red-600 hover:bg-red-50 hover:text-red-700 rounded-lg transition-colors dark:text-red-400 dark:hover:bg-red-500/10"
                    >
                      <LogOut size={15} />
                      {translateText(' Log Out')}
                    </button>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>,
            document.body,
          )
        : null}
      <InstallAppModal controller={installController} />
    </>
  );
});
