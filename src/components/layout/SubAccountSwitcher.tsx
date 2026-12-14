import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { AnimatePresence, motion } from 'framer-motion';
import { 
  Building2, 
  ChevronsUpDown, 
  Search, 
  Check, 
  ArrowRightLeft, 
  ShieldCheck, 
  Users, 
  X, 
  Loader2, 
  Layers, 
  ExternalLink,
  Pin 
} from 'lucide-react';
import type { RootState } from '../../store';
import { useAdminUsers } from '../../backend/adminUsers';
import { switchToUser, returnToAdmin, preloadAccountSwitchRoutes } from '../../backend/impersonation';
import { showToast } from '../../utils/toast';
import { translateText, useUILanguage } from '../../i18n/display';
import type { Invite } from '../../pages/onboarding/onboarding-store';

const PIN_KEY_PREFIX = 'gos_pinned_sub_accounts';
const ACTIVE_SUB_KEY_PREFIX = 'activeSubAccountId';

function readScopedPins(scopeId: string): string[] {
  try {
    const raw = localStorage.getItem(`${PIN_KEY_PREFIX}:${scopeId}`);
    if (raw) return JSON.parse(raw) as string[];
  } catch {}
  return [];
}

const AVATAR_COLORS = [
  'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
  'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  'bg-pink-100 text-pink-700 dark:bg-pink-900/40 dark:text-pink-300',
  'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300',
];

function getAvatarColor(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

interface SubAccountSwitcherProps {
  isCollapsed?: boolean;
  className?: string;
}

export type SwitchableAccount = Pick<Invite, 'id' | 'name' | 'email' | 'tenantId' | 'accountType' | 'status' | 'avatar'> & { role?: Invite['role'] };

export function SubAccountSwitcher(props: SubAccountSwitcherProps) {
  const { invites } = useAdminUsers(true);
  return <WorkspaceSwitcher {...props} liveInvites={invites}/>;
}

export function WorkspaceSwitcher({ isCollapsed = false, className = '', liveInvites, platform = false, sourceMessage, onOpenChange }: SubAccountSwitcherProps & {
  liveInvites: SwitchableAccount[];
  platform?: boolean;
  sourceMessage?: string;
  onOpenChange?: (open: boolean) => void;
}) {
  const agencyLabel = useUILanguage().startsWith('ar') ? 'مستخدم وكالة' : translateText('Agency user');
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => { onOpenChange?.(isOpen); if (isOpen) preloadAccountSwitchRoutes(); }, [isOpen, onOpenChange]);
  const [searchQuery, setSearchQuery] = useState('');
  const switchLock = useRef(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number; width?: number }>({ top: 0, left: 0, width: 356 });

  const currentUser = useSelector((state: RootState) => state.auth.user);
  const role = useSelector((state: RootState) => state.auth.role);
  const impersonation = useSelector((state: RootState) => state.auth.impersonation);

  const isImpersonating = !!impersonation;
  const isAdminOrImpersonating = role === 'ADMIN' || role === 'SUPER_ADMIN' || isImpersonating;
  const adminScopeId = impersonation?.user.id || currentUser?.id || 'default';

  // Pinned sub-accounts persistent state (strictly scoped per Admin UID)
  const [pinnedIds, setPinnedIds] = useState<string[]>(() => readScopedPins(adminScopeId));

  useEffect(() => {
    setPinnedIds(readScopedPins(adminScopeId));
  }, [adminScopeId]);

  const togglePin = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setPinnedIds(prev => {
      const next = prev.includes(id) ? prev.filter(x => x !== id) : [id, ...prev];
      try {
        localStorage.setItem(`${PIN_KEY_PREFIX}:${adminScopeId}`, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // Update floating popover position relative to trigger button
  const updatePosition = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const popoverWidth = Math.min(356, window.innerWidth - 20);
    const isRtl = document.documentElement.dir === 'rtl' || document.documentElement.lang === 'ar';

    let left = isRtl ? (rect.right - popoverWidth) : rect.left;
    if (left < 10) left = 10;
    if (left + popoverWidth > window.innerWidth - 10) {
      left = Math.max(10, window.innerWidth - popoverWidth - 10);
    }

    let top = rect.bottom + 6;
    const estimatedHeight = 410;
    if (top + estimatedHeight > window.innerHeight - 10) {
      if (rect.top - estimatedHeight - 6 > 10) {
        top = rect.top - estimatedHeight - 6;
      } else {
        top = Math.max(10, window.innerHeight - estimatedHeight - 10);
      }
    }

    setPosition({ top, left, width: popoverWidth });
  };

  useEffect(() => {
    if (isOpen) {
      updatePosition();
      void import('../../router/index')
        .then(m => m.preloadInitialRoute?.(isImpersonating ? '/admin/dashboard' : '/dashboard'))
        .catch(() => {});
      const onResizeOrScroll = () => updatePosition();
      window.addEventListener('resize', onResizeOrScroll);
      window.addEventListener('scroll', onResizeOrScroll, true);
      return () => {
        window.removeEventListener('resize', onResizeOrScroll);
        window.removeEventListener('scroll', onResizeOrScroll, true);
      };
    }
  }, [isOpen, isImpersonating]);

  // Click outside listener
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current && !triggerRef.current.contains(target) &&
        popoverRef.current && !popoverRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  // Keyboard accessibility: Escape closes dropdown
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      setTimeout(() => searchInputRef.current?.focus(), 60);
    }
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // In Super Admin (`platform`) mode, restrict switchable workspaces strictly to Admin accounts only
  const eligibleInvites = useMemo(
    () =>
      platform
        ? liveInvites.filter(acc => acc.role === 'ADMIN' && acc.accountType !== 'agency')
        : liveInvites,
    [liveInvites, platform],
  );

  // Filter accounts by search query and sort pinned accounts to the top
  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? eligibleInvites.filter(acc =>
          (acc.name && acc.name.toLowerCase().includes(q)) ||
          (acc.email && acc.email.toLowerCase().includes(q)) ||
          (acc.tenantId && acc.tenantId.toLowerCase().includes(q))
        )
      : eligibleInvites;

    return [...list].sort((a, b) => {
      const aPinned = pinnedIds.includes(a.id);
      const bPinned = pinnedIds.includes(b.id);
      if (aPinned && !bPinned) return -1;
      if (!aPinned && bPinned) return 1;
      return 0;
    });
  }, [eligibleInvites, searchQuery, pinnedIds]);

  const pinnedCount = useMemo(() => filteredAccounts.filter(acc => pinnedIds.includes(acc.id)).length, [filteredAccounts, pinnedIds]);

  // Admin Account Details
  const adminAccount = useMemo(() => {
    if (impersonation) {
      return {
        id: impersonation.user.id,
        name: impersonation.user.name || translateText('Main Admin Account'),
        email: impersonation.user.email || '',
        role: impersonation.role,
      };
    }
    return {
      id: currentUser?.id || 'admin',
      name: currentUser?.name || translateText('Main Admin Account'),
      email: currentUser?.email || '',
      role: role || 'ADMIN',
    };
  }, [impersonation, currentUser, role]);

  // Currently active account name
  const activeLabel = isImpersonating 
    ? (currentUser?.name || translateText('Sub-Account')) 
    : (platform ? translateText('Platform view') : adminAccount.name || translateText('Main Workspace'));

  // Switch to a Sub-Account (or Admin Workspace in Super Admin platform mode)
  const handleSwitchTo = async (account: SwitchableAccount) => {
    if (switchLock.current || switchingId) return;
    if (platform && (account.role !== 'ADMIN' || account.accountType === 'agency')) {
      showToast.error(translateText('Super Admin workspace switching is restricted to Admin accounts only.'));
      return;
    }
    if (isImpersonating && currentUser?.id === account.id) {
      setIsOpen(false);
      return;
    }
    if (account.status && /^(pending|invited)$/i.test(account.status)) {
      showToast.error(translateText('This sub-account has not completed activation yet.'));
      return;
    }
    if (account.status && /^(deactivated|inactive|suspended|deleted)$/i.test(account.status)) {
      showToast.error(translateText('Activate this sub-account before switching into its workspace.'));
      return;
    }

    switchLock.current = true;
    setSwitchingId(account.id);
    try {
      const targetRole = await switchToUser(account.id, account.tenantId, account);
      if (!platform) {
        try {
          localStorage.setItem(`${ACTIVE_SUB_KEY_PREFIX}:${adminScopeId}`, account.id);
        } catch {}
      }
      showToast.success(translateText(`Switched to ${account.name || account.email}`));
      setIsOpen(false);
      navigate(targetRole === 'ADMIN' ? '/admin/dashboard' : '/dashboard', { replace: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not switch to sub-account';
      showToast.error(translateText(msg));
    } finally {
      switchLock.current = false;
      setSwitchingId(null);
    }
  };

  // Switch back to Main Admin Account
  const handleSwitchToAdmin = async () => {
    if (switchLock.current || switchingId) return;
    if (!isImpersonating) {
      setIsOpen(false);
      return;
    }

    switchLock.current = true;
    setSwitchingId('main');
    try {
      const targetPath = await returnToAdmin();
      if (!platform) {
        try {
          localStorage.removeItem(`${ACTIVE_SUB_KEY_PREFIX}:${adminScopeId}`);
          localStorage.removeItem(ACTIVE_SUB_KEY_PREFIX);
        } catch {}
      }
      showToast.success(translateText(platform ? 'Returned to platform view' : 'Switched back to Main Admin Account'));
      setIsOpen(false);
      navigate(targetPath, { replace: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not return to admin';
      showToast.error(translateText(msg));
    } finally {
      switchLock.current = false;
      setSwitchingId(null);
    }
  };

  // Do not render switcher for regular users
  if (!isAdminOrImpersonating) {
    return null;
  }

  return (
    <div className={`relative w-full ${className}`}>
      {/* Full-width Sidebar Trigger Button */}
      <button
        id="workspace-switcher-trigger"
        ref={triggerRef}
        type="button"
        onClick={() => {
          updatePosition();
          setIsOpen(!isOpen);
        }}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        title={isCollapsed ? activeLabel : undefined}
        aria-label={translateText('Switch Sub-Account / Workspace')}
        className={`ws-switcher-trigger group w-full flex items-center ${
          isCollapsed ? 'justify-center p-2' : 'justify-between px-3 py-2'
        } rounded-xl text-xs font-semibold transition-all duration-200 border ${
          isOpen
            ? 'bg-slate-100 dark:bg-slate-800 border-[var(--primary,var(--ws-accent,#7C3AED))] shadow-sm'
            : 'bg-slate-100/80 dark:bg-slate-800/70 border-slate-200/90 dark:border-slate-700/80 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-[var(--primary,var(--ws-accent,#7C3AED))] dark:hover:border-[var(--primary,var(--ws-accent,#A78BFA))] shadow-xs'
        }`}
        style={{
          minHeight: '46px',
          display: 'flex',
          width: '100%',
          justifyContent: isCollapsed ? 'center' : 'space-between',
        }}
      >
        {/* Left Side: Avatar Badge + Account Copy (strictly transparent background) */}
        <div
          className="ws-switcher-left flex items-center gap-2.5 min-w-0 flex-1 bg-transparent"
          style={{ background: 'transparent' }}
        >
          <div
            className="ws-switcher-avatar w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs flex-shrink-0 text-white shadow-xs transition-transform duration-200 group-hover:scale-105"
            style={{
              background: 'linear-gradient(135deg, var(--ws-accent, #7C3AED), var(--ws-hover, #6D28D9))',
              boxShadow: '0 2px 8px var(--ws-glow, rgba(124, 58, 237, 0.22))',
            }}
          >
            {isImpersonating ? (
              <Users size={14} strokeWidth={2.4} />
            ) : (
              <Building2 size={14} strokeWidth={2.4} />
            )}
          </div>

          {!isCollapsed && (
            <div
              className="ws-switcher-copy flex flex-col min-w-0 flex-1 text-start leading-tight bg-transparent"
              style={{ background: 'transparent' }}
            >
              <span className="ws-switcher-title truncate font-bold text-xs text-slate-900 dark:text-white">
                {activeLabel}
              </span>
              <span className="ws-switcher-subtitle text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate block mt-0.5">
                {isImpersonating
                  ? translateText('SUB-ACCOUNT')
                  : translateText('Main Workspace')}
              </span>
            </div>
          )}
        </div>

        {/* Right Side: Chevron Selector Icon */}
        {!isCollapsed && (
          <ChevronsUpDown 
            size={14} 
            className={`transition-colors flex-shrink-0 ms-1.5 ${
              isOpen
                ? 'text-[var(--primary,var(--ws-accent,#7C3AED))]'
                : 'text-slate-400 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200'
            }`} 
          />
        )}
      </button>

      {/* Floating Popover Portal (Renders to body to prevent clipping from sidebar overflow) */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {isOpen && (
            <motion.div
              id="workspace-switcher-popover"
              ref={popoverRef}
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.97 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              style={{
                position: 'fixed',
                top: position.top,
                left: position.left,
                width: position.width,
                zIndex: 99999,
              }}
              className="ws-switcher-popover rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-[0_20px_50px_rgba(0,0,0,0.18)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.5),0_0_0_1px_rgba(255,255,255,0.05)] overflow-hidden"
              role="dialog"
              aria-label={translateText('Account Switcher Menu')}
            >
              {/* Top Search Bar */}
              <div className="p-3 border-b border-gray-100 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/60">
                <div className="relative flex items-center">
                  <Search size={15} className="absolute start-3 text-gray-400 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    name="gos_switcher_lookup_q"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-bwignore="true"
                    data-form-type="other"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    aria-label={translateText(platform ? 'Search workspaces' : 'Search sub-accounts')}
                    placeholder={translateText(platform ? 'Search workspaces…' : 'Search sub-accounts...')}
                    className="w-full ps-9 pe-8 py-2 text-xs bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl placeholder:text-gray-400 text-gray-900 dark:text-gray-100 focus:outline-none focus:border-[var(--ws-accent,#7C3AED)] transition-all"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute end-2.5 p-1 rounded-md text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
                      aria-label={translateText('Clear search')}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>

              {/* Impersonation Banner: Quick Return to Admin Button */}
              {isImpersonating && (
                <div className="p-3 border-b border-amber-200/60 dark:border-amber-900/40 bg-amber-500/10 dark:bg-amber-950/20">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
                        {currentUser?.accountType === 'agency' ? agencyLabel : translateText('Currently Viewing Sub-Account')}
                      </p>
                      <p className="text-[11px] text-amber-600/90 dark:text-amber-400/90 truncate">
                        {currentUser?.name || currentUser?.email}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleSwitchToAdmin}
                      disabled={switchingId === 'main'}
                      className="flex-shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold text-white bg-[var(--ws-accent,#7C3AED)] hover:bg-[var(--ws-hover,#6D28D9)] shadow-sm transition-all disabled:opacity-50"
                    >
                      {switchingId === 'main' ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <ArrowRightLeft size={12} />
                      )}
                      <span>{translateText(platform ? 'Platform view' : 'Switch to Admin')}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Scrollable Accounts List */}
              <div className="max-h-[300px] overflow-y-auto p-1.5 space-y-1">
                {/* Main Admin Account Entry */}
                <div
                  onClick={() => {
                    if (isImpersonating) handleSwitchToAdmin();
                    else setIsOpen(false);
                  }}
                  className={`group flex items-center justify-between p-2.5 rounded-xl cursor-pointer transition-colors ${
                    !isImpersonating
                      ? 'bg-[var(--ws-soft,#EDE9FE)] border border-[var(--ws-border-subtle,#ddd6fe)]'
                      : 'hover:bg-gray-50 dark:hover:bg-gray-800/60 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center text-white flex-shrink-0 shadow-sm"
                      style={{
                        background: 'linear-gradient(135deg, var(--ws-accent, #7C3AED), var(--ws-hover, #6D28D9))',
                      }}
                    >
                      <ShieldCheck size={16} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-gray-900 dark:text-gray-100 truncate">
                          {platform ? translateText('Platform view') : adminAccount.name}
                        </span>
                        <span className="ws-switcher-role-pill px-1.5 py-0.5 rounded text-[10px] font-bold">
                          {translateText(platform ? 'Platform' : 'Admin')}
                        </span>
                      </div>
                      <span className="text-[11px] text-gray-500 dark:text-gray-400 truncate block">
                        {adminAccount.email || translateText('Primary Workspace Admin')}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0 ms-2">
                    {!isImpersonating ? (
                      <span className="ws-switcher-active-pill w-5 h-5 rounded-full flex items-center justify-center shadow-xs">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    ) : switchingId === 'main' ? (
                      <span className="ws-switcher-busy-pill inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold">
                        <Loader2 size={11} className="animate-spin" />
                        <span>{translateText('Switching…')}</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSwitchToAdmin();
                        }}
                        className="ws-switcher-action-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold shadow-xs hover:shadow transition-all duration-150 cursor-pointer"
                      >
                        <ArrowRightLeft size={11} strokeWidth={2.2} />
                        <span>{translateText('Switch')}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Sub-Accounts Header */}
                <div className="px-3 pt-2.5 pb-1 flex items-center justify-between text-[10px] font-bold tracking-wider text-gray-400 dark:text-gray-500 uppercase">
                  <div className="flex items-center gap-1.5">
                    <span>{translateText(platform ? 'Managed workspaces' : 'Sub-Accounts')}</span>
                    {pinnedCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--ws-accent,#7C3AED)] bg-[var(--ws-soft,#EDE9FE)] px-1.5 py-0.5 rounded-md">
                        <Pin size={9} className="fill-current -rotate-45" />
                        <span>{pinnedCount}</span>
                      </span>
                    )}
                  </div>
                  <span className="px-1.5 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400">
                    {filteredAccounts.length}
                  </span>
                </div>

                {/* Sub-Accounts List */}
                {filteredAccounts.length === 0 ? (
                  <div className="p-5 text-center text-xs text-gray-400">
                    {sourceMessage ? translateText(sourceMessage) : searchQuery ? translateText('No sub-accounts found matching your search.') : translateText('No sub-accounts registered yet.')}
                  </div>
                ) : (
                  filteredAccounts.map(account => {
                    const isActive = isImpersonating && currentUser?.id === account.id;
                    const isBusy = switchingId === account.id;
                    const isPinned = pinnedIds.includes(account.id);
                    const initial = (account.name || account.email || 'U').charAt(0).toUpperCase();
                    const avatarClass = getAvatarColor(account.name || account.email);

                    return (
                      <div
                        key={account.id}
                        onClick={() => handleSwitchTo(account)}
                        className={`group relative flex items-center justify-between p-2.5 rounded-xl cursor-pointer transition-all duration-150 ${
                          isActive
                            ? 'bg-[var(--ws-soft,#EDE9FE)] border border-[var(--ws-border-subtle,#ddd6fe)] shadow-xs'
                            : isPinned
                            ? 'bg-[var(--ws-soft,#EDE9FE)]/40 border border-[var(--ws-border-subtle,#ddd6fe)]/60 hover:bg-[var(--ws-soft,#EDE9FE)]/70'
                            : 'hover:bg-gray-50/90 dark:hover:bg-gray-800/60 border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1 me-2">
                          {/* Avatar badge */}
                          <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs flex-shrink-0 shadow-xs ${avatarClass}`}>
                            {initial}
                          </div>

                          {/* Account Name and Email */}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-xs text-gray-900 dark:text-gray-100 truncate">
                                {account.name || translateText('Unnamed Account')}
                              </span>
                              {account.accountType === 'agency' && (
                                <span className="shrink-0 text-[10px] text-[var(--ws-accent,#7C3AED)]">{agencyLabel}</span>
                              )}
                              {platform && account.role === 'ADMIN' && <span className="shrink-0 text-[10px] text-[var(--ws-accent,#7C3AED)]">{translateText('Admin')}</span>}
                              {account.status && (
                                <span 
                                  title={account.status === 'Active' ? translateText('Active') : account.status}
                                  className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                                    account.status === 'Active' ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-gray-600'
                                  }`} 
                                />
                              )}
                              {isPinned && (
                                <span className="inline-flex items-center text-[9px] font-semibold text-[var(--ws-accent,#7C3AED)] bg-[var(--ws-soft,#EDE9FE)] p-0.5 rounded" title={translateText('Pinned')}>
                                  <Pin size={8} className="fill-current -rotate-45" />
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-gray-500 dark:text-gray-400 truncate block">
                              {account.email}
                            </span>
                          </div>
                        </div>

                        {/* Right Actions: Pin Option & Switch Button */}
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          {/* Pin Toggle Button */}
                          <button
                            type="button"
                            onClick={(e) => togglePin(account.id, e)}
                            title={isPinned ? translateText('Unpin sub-account') : translateText('Pin to top')}
                            aria-label={isPinned ? translateText('Unpin sub-account') : translateText('Pin to top')}
                            className={`ws-switcher-pin-btn p-1.5 rounded-lg text-xs transition-all duration-150 cursor-pointer ${
                              isPinned
                                ? 'is-pinned hover:opacity-90'
                                : 'text-gray-400 dark:text-gray-500 opacity-70 group-hover:opacity-100'
                            }`}
                          >
                            <Pin size={12} className={isPinned ? 'fill-current -rotate-45' : '-rotate-45'} />
                          </button>

                          {/* Switch Action / Active Status */}
                          {isActive ? (
                            <span className="ws-switcher-active-pill inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-xs">
                              <Check size={11} strokeWidth={3} />
                              <span>{translateText('Active')}</span>
                            </span>
                          ) : isBusy ? (
                            <span className="ws-switcher-busy-pill inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold">
                              <Loader2 size={11} className="animate-spin" />
                              <span>{translateText('Switching…')}</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSwitchTo(account);
                              }}
                              className="ws-switcher-action-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold shadow-xs hover:shadow transition-all duration-150 cursor-pointer"
                            >
                              <ArrowRightLeft size={11} strokeWidth={2.2} />
                              <span>{translateText('Switch')}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Bottom Footer: Quick Link to Sub-Accounts Management */}
              <div className="p-2.5 border-t border-gray-100 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/60 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    navigate('/admin/users');
                  }}
                  className="ws-switcher-manage-btn w-full flex items-center justify-center gap-2 py-1.5 px-3 rounded-xl text-xs font-semibold text-gray-600 dark:text-gray-300 transition-colors"
                >
                  <Layers size={14} />
                  <span>{translateText('Manage All Sub Accounts')}</span>
                  <ExternalLink size={12} className="opacity-60" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
}
