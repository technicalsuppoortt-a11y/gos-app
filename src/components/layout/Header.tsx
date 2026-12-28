import { logoutFirebase } from '../../backend/session';
import { useUILanguage, translateText, translateTextForLanguage, localizeNode, uiDirection } from '../../i18n/display';
import { ensureDisplayLocale } from '../../i18n/translate';
import { LOCALE_OPTIONS, normalizeLocale } from '../../i18n/initialLocale';
import { storageSet } from '../../utils/browserStorage';
import { SUPPORTED_CURRENCIES, type CurrencyCode } from '../../utils/currency';
import { useWorkspacePreferences } from '../../backend/workspacePreferences';
import React, { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, ChevronDown, ChevronRight, Coins, Download, Globe, Menu, Moon, Search, Sparkles, Sun, User, Settings, LogOut, X } from 'lucide-react';
import { matchesLocalizedSearch } from '../../utils/arabicSearch';
import { useDispatch, useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { setCurrency, setLanguage, setTheme, toggleSidebar, toggleSidebarCollapse, type Language } from '../../store/slices/uiSlice';
import { showToast } from '../../utils/toast';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useProducts } from '../../pages/commerce/repository';
import { NotificationCenter } from './NotificationCenter';
import { AfterFirstPaint } from '../common/AfterFirstPaint';
import { SidebarSurfaceControls } from '../common/SidebarSurfaceControls';
import './product-header.css';
import { InstallAppModal, useInstallAppController } from './GetAppButton';
import { CreditBadge } from './CreditBadge';
import { WalletBadge } from './WalletBadge';
import { DemoAccountControl } from './DemoAccountControl';
import { AdminTrialCountdownBadge } from './AdminTrialCountdownBadge';
import { isLive, useSubscription } from '../../backend/billing';
import { canReturnToLaunchBrandWorkspace, returnToLaunchBrandWorkspace } from '../../branding/launchBrandPreview';
import { useModuleAccess, useWorkspaceAccess, moduleForPath } from '../../pages/settings/useModuleAccess';
import { parentWorkspaceLocation } from './headerNavigation';
import { AIStatusBadge } from './AIStatusBadge';

const pageCopy: Record<string, { title: string; description: string }> = {
  '/dashboard/marketing-tracking': { title: 'Marketing Tracking', description: 'Pixels, events and conversion insights.' },
  '/admin/tools': { title: 'All Tools Management', description: 'Platform-wide feature controls and native tools configuration.' },
  '/admin/ai-sales-agent': { title: 'AI Sales Agent', description: 'Live video calls with your sales team, for each of your accounts.' },
  '/admin/users': { title: 'Sub Accounts', description: 'Invite and manage your workspace sub-accounts.' },
  '/admin': { title: 'Dashboard', description: 'Workspace administration.' },
  '/dashboard/settings/billing': { title: 'Plans & Billing', description: 'Your subscription, credits and available plans.' },
  '/dashboard': { title: 'Dashboard', description: 'A clear view of what’s happening across your workspace.' },
  '/dashboard/booking': { title: 'Booking & Calendar', description: 'Create booking links, manage your availability and let clients book appointments with you.' },
  '/dashboard/funnels': { title: 'Funnel & Website', description: 'Build and manage the paths that turn visitors into customers.' },
  '/dashboard/funnels/new': { title: 'Create Funnel', description: 'Configure your funnel goal, domain and currency.' },
  '/dashboard/funnels/ai': { title: 'Create Funnel with AI', description: 'Generate a personalized multi-step funnel from your business brief.' },
  '/dashboard/websites': { title: 'Websites', description: 'Build and manage your websites.' },
  '/dashboard/websites/ai': { title: 'Create Website with AI', description: 'Generate a personalized multi-section website from your business brief.' },
  '/dashboard/forms': { title: 'Forms', description: 'Build forms and manage submissions.' },
  '/dashboard/copilot': { title: 'Ask Upklick', description: 'Work with your business assistant.' },
  '/dashboard/integrations': { title: 'Integrations', description: 'Connect the tools that keep your business in sync.' },
  '/dashboard/inbox': { title: 'Inbox', description: 'Manage all your customer conversations in one place.' },
  '/dashboard/crm': { title: 'CRM & Leads', description: 'Build relationships and keep your pipeline moving.' },
  '/dashboard/contacts': { title: 'Contacts', description: 'View and manage all your customer contacts and leads.' },
  '/dashboard/automation': { title: 'Automation', description: 'Automations, campaigns, follow-ups and templates in one place.' },
  '/dashboard/ai-sales-agent': { title: 'AI Sales Agent', description: 'Live video calls with your sales team' },
  '/dashboard/follow-up': { title: 'AI Follow-Up', description: 'Thoughtful follow-ups that help every lead move forward.' },
  '/dashboard/products': { title: 'Products & Payments', description: 'Manage your offers, products and connected payments.' },
  '/dashboard/products-payments': { title: 'Products & Payments', description: 'Manage your offers, products and connected payments.' },
  '/dashboard/media-storage': { title: 'Media Storage', description: 'Upload, organize, and reuse images, videos, audio, and files across your workspace.' },
  '/dashboard/finance': { title: 'Finance', description: 'Manage invoices, expenses, payroll and cash flow.' },
  '/dashboard/marketing': { title: 'Marketing', description: 'Run all your marketing from one place: content, ads and performance.' },
  '/dashboard/ads': { title: 'Meta Ads Manager', description: 'Your Facebook and Instagram ads, their numbers, and an AI manager that advises before it changes anything.' },
  '/dashboard/analytics': { title: 'Analytics', description: 'Understand performance across your business.' },
  '/dashboard/knowledge': { title: 'Business Knowledge', description: 'Manage the sources that your assistant uses.' },
  '/dashboard/activity': { title: 'Activity Log', description: 'View changes and events in your workspace.' },
  '/dashboard/content': { title: 'Content management and scheduling', description: 'Create your content, schedule it and talk to your audience from one place.' },
  '/dashboard/academy': { title: 'Upklick Academy', description: 'Explore learning resources.' },
  '/dashboard/settings/privacy': { title: 'Privacy Policy', description: 'Review how we protect your personal and business data.' },
};

const ADMIN_SEARCH_ITEMS = [
  { title: 'Dashboard', path: '/admin', category: 'Admin' },
  { title: 'Sub Accounts', path: '/admin/users', category: 'Admin' },
  { title: 'Plans & Billing', path: '/admin/plans', category: 'Billing' },
  { title: 'Funnels & Websites', path: '/admin/funnels', category: 'Management' },
  { title: 'CRM & Leads Management', path: '/admin/crm', category: 'Management' },
  { title: 'Booking & Calendar', path: '/admin/booking', category: 'Management' },
  { title: 'Products & Payments', path: '/admin/products', category: 'Management' },
  { title: 'Templates', path: '/admin/templates', category: 'Management' },
  { title: 'All Tools Management', path: '/admin/tools', category: 'Admin' },
  { title: 'Domains', path: '/admin/domains', category: 'Admin' },
  { title: 'Email', path: '/admin/email', category: 'Admin' },
  { title: 'Marketing Tracking', path: '/admin/marketing-tracking', category: 'Admin' },
  { title: 'Business Assets', path: '/admin/business-assets', category: 'Admin' },
  { title: 'Settings', path: '/admin/settings', category: 'Settings' },
  { title: 'Integrations & Webhooks', path: '/admin/integrations', category: 'Settings' },
  { title: 'AI Models & Usage', path: '/admin/ai-usage', category: 'Settings' },
  { title: 'Transactions', path: '/admin/transactions', category: 'Settings' },
  { title: 'Support', path: '/admin/support', category: 'Support' },
];

const USER_SEARCH_ITEMS = [
  { title: 'Dashboard', path: '/dashboard', category: 'Navigation' },
  { title: 'Ask Upklick', path: '/dashboard/copilot', category: 'Navigation' },
  { title: 'Funnel & Website', path: '/dashboard/funnels', category: 'Navigation' },
  { title: 'Inbox', path: '/dashboard/inbox', category: 'Navigation' },
  { title: 'CRM & Leads', path: '/dashboard/crm', category: 'Navigation' },
  { title: 'Contacts', path: '/dashboard/contacts', category: 'Navigation' },
  { title: 'Automation', path: '/dashboard/automation', category: 'Navigation' },
  { title: 'AI Follow-Up', path: '/dashboard/follow-up', category: 'Navigation' },
  { title: 'Booking & Calendar', path: '/dashboard/booking', category: 'Navigation' },
  { title: 'Products & Payments', path: '/dashboard/products-payments', category: 'Navigation' },
  { title: 'Finance', path: '/dashboard/finance', category: 'Navigation' },
  { title: 'Media Storage', path: '/dashboard/media-storage', category: 'Navigation' },
  { title: 'Meta Ads', path: '/dashboard/ads', category: 'Navigation' },
  { title: 'My Purchases', path: '/dashboard/products?tab=products&sub=purchases', category: 'Products' },
  { title: 'Customer Portal', path: '/portal', category: 'Products' },
  { title: 'Marketplace', path: '/dashboard/settings/integrations', category: 'Settings' },
  { title: 'Checkout Requests', path: '/dashboard/products?tab=requests', category: 'Products' },
  { title: 'Orders', path: '/dashboard/products?tab=orders', category: 'Products' },
  { title: 'Transactions', path: '/dashboard/products?tab=transactions', category: 'Products' },
  { title: 'Customers', path: '/dashboard/products?tab=customers', category: 'Products' },
  { title: 'Discounts', path: '/dashboard/products?tab=discounts', category: 'Products' },
  { title: 'Analytics', path: '/dashboard/analytics', category: 'Navigation' },
  { title: 'Plans & Billing', path: '/dashboard/settings/billing', category: 'Settings' },
  { title: 'Profile Settings', path: '/dashboard/settings/profile', category: 'Settings' },
  { title: 'Business Settings', path: '/dashboard/settings/business', category: 'Settings' },
  { title: 'Team & roles', path: '/dashboard/settings/team', category: 'Settings' },
  { title: 'Domains', path: '/dashboard/settings/domains', category: 'Settings' },
  { title: 'Email', path: '/dashboard/settings/email', category: 'Settings' },
  { title: 'Settings', path: '/dashboard/settings', category: 'Navigation' },
  { title: 'Support', path: '/dashboard/support', category: 'Navigation' },
  { title: 'Integrations', path: '/dashboard/integrations', category: 'Settings' },
];

interface HeaderProps {
  title?: string;
  description?: string;
  actionLabel?: string;
  onMenu?: () => void;
  onToggleAskUpklick?: () => void;
  isAskUpklickOpen?: boolean;
}

type SearchEntry = { title: string; path: string; category: string };

const ProductBreadcrumbTitle: React.FC<{ productId: string | null }> = ({ productId }) => {
  const products = useProducts();
  const product = products.find(p => p.id === productId);
  const productName = product ? product.name : (productId === 'new' ? translateText('Create Product') : '');
  return (
    <h1 className="min-w-0 truncate max-w-[200px] sm:max-w-[300px] md:max-w-[400px] inline-block align-bottom" dir="auto" title={productName} aria-current="page">
      {productName}
    </h1>
  );
};

const HeaderSearchDropdown: React.FC<{
  searchQuery: string;
  isAdminSurface: boolean;
  canAccess: ReturnType<typeof useModuleAccess>;
  activeSearchIdx: number;
  setActiveSearchIdx: React.Dispatch<React.SetStateAction<number>>;
  onSelect: (path: string) => void;
  itemsRef: React.MutableRefObject<SearchEntry[]>;
  uiLang: string;
  prefersReducedMotion: boolean;
}> = React.memo(function HeaderSearchDropdown({
  searchQuery,
  isAdminSurface,
  canAccess,
  activeSearchIdx,
  setActiveSearchIdx,
  onSelect,
  itemsRef,
  uiLang,
  prefersReducedMotion,
}) {
  const products = useProducts();
  const { isViewer, canWrite } = useWorkspaceAccess();
  const searchableNav = useMemo(() => {
    if (isAdminSurface) return ADMIN_SEARCH_ITEMS;
    const baseUserItems = USER_SEARCH_ITEMS.filter(item => {
      if (item.path === '/portal' || item.path === '/dashboard/support') return true;
      const cleanPath = item.path.split('?')[0];
      if (cleanPath === '/dashboard/settings') return canAccess('settings');
      if (cleanPath.startsWith('/dashboard/settings/')) {
        const slug = cleanPath.replace('/dashboard/settings/', '');
        return canAccess(`settings:${slug}`);
      }
      return canAccess(moduleForPath(cleanPath));
    });
    const productItems = canAccess('products') && !isViewer && canWrite('products')
      ? products.slice(0, 20).map(p => ({
          title: p.name,
          path: `/dashboard/products-payments/products/${p.id}/edit`,
          category: p.type,
        }))
      : [];
    return [...baseUserItems, ...productItems];
  }, [isAdminSurface, canAccess, canWrite, isViewer, products]);

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return searchableNav.filter(item =>
      matchesLocalizedSearch(searchQuery, [
        item.title,
        translateText(item.title),
        translateTextForLanguage(item.title, 'ar'),
        translateTextForLanguage(item.title, 'nl'),
        translateTextForLanguage(item.title, 'de'),
        item.category,
        translateText(item.category),
      ]),
    );
  }, [searchQuery, searchableNav, uiLang]);

  const suggestedSearchItems = useMemo(() => searchableNav.slice(0, 8), [searchableNav]);
  const hasSearchQuery = Boolean(searchQuery.trim());
  const displayedSearchItems = hasSearchQuery ? searchResults : suggestedSearchItems;

  useEffect(() => {
    itemsRef.current = displayedSearchItems;
  }, [displayedSearchItems, itemsRef]);

  return (
    <motion.div
      id="header-search-listbox"
      role="listbox"
      aria-label={translateText("Search results")}
      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
      animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
      transition={{ duration: prefersReducedMotion ? 0 : 0.14 }}
      className="layout-search-results absolute start-0 top-[calc(100%+6px)] min-w-full w-96 max-w-[min(540px,calc(100vw-24px))] max-h-80 overflow-y-auto rounded-xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-slate-800 shadow-xl z-50 p-1.5"
    >
      <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-slate-400 dark:text-slate-500 px-2 py-1 uppercase tracking-wider">
        <span>{translateText(hasSearchQuery ? "Search Results" : "Quick Navigation")}</span>
        <span dir="ltr" className="font-mono text-[9.5px] opacity-80">↑↓ · ↵</span>
      </div>
      {displayedSearchItems.length > 0 ? (
        displayedSearchItems.map((result, idx) => {
          const isHighlighted = idx === activeSearchIdx;
          return (
            <button
              key={result.path}
              type="button"
              role="option"
              aria-selected={isHighlighted}
              onMouseEnter={() => setActiveSearchIdx(idx)}
              onClick={() => onSelect(result.path)}
              className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors text-start ${
                isHighlighted
                  ? 'bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-purple-50 dark:hover:bg-purple-950/40 hover:text-purple-600 dark:hover:text-purple-400'
              }`}
            >
              <span className="min-w-0 flex flex-col">
                <span className="truncate">{translateText(result.title)}</span>
                {result.category && (
                  <small className="text-[10px] font-normal text-slate-400 dark:text-slate-500 truncate">
                    {translateText(result.category)}
                  </small>
                )}
              </span>
              <span className="shrink-0 text-[10px] text-slate-400 dark:text-slate-500 font-normal">{translateText("Jump to")} ↵</span>
            </button>
          );
        })
      ) : (
        <div className="px-2.5 py-3 text-xs text-slate-500 dark:text-slate-400 text-center">
          {translateText("No matching results")}
        </div>
      )}
    </motion.div>
  );
});

export const Header: React.FC<HeaderProps> = React.memo(function Header({ title, onMenu, onToggleAskUpklick, isAskUpklickOpen }) {
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const { i18n } = useTranslation();
  const prefersReducedMotion = Boolean(useReducedMotion());
  const workspaceBackLabel = ar ? 'الرجوع إلى مساحة العمل' : translateText('Back to Workspace');
  const dispatch = useDispatch();
  const { effective: workspacePrefs, setPreference } = useWorkspacePreferences();
  const currentUser = useSelector((state: RootState) => state.auth.user);
  const role = useSelector((state: RootState) => state.auth.role);
  const theme = useSelector((state: RootState) => state.ui.theme);
  const reduxLang = useSelector((state: RootState) => state.ui.language);
  const currency = useSelector((state: RootState) => state.ui.currency);
  const canAccess = useModuleAccess();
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
  const navigate = useNavigate();
  const location = useLocation();
  const [profileOpen, setProfileOpen] = useState(false);
  const [activePrefPanel, setActivePrefPanel] = useState<'language' | 'currency' | null>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const profileTriggerRef = useRef<HTMLButtonElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const [profileMenuPos, setProfileMenuPos] = useState({ top: 66, left: 12, width: 304, maxHeight: 560 });

  useEffect(() => {
    if (!profileOpen) setActivePrefPanel(null);
  }, [profileOpen]);

  useLayoutEffect(() => {
    if (!profileOpen || typeof window === 'undefined') return;
    const place = () => {
      const triggerEl = profileTriggerRef.current;
      if (!triggerEl) return;
      const r = triggerEl.getBoundingClientRect();
      const vp = window.visualViewport;
      const leftEdge = (vp?.offsetLeft ?? 0) + 12;
      const topEdge = (vp?.offsetTop ?? 0) + 12;
      const rightEdge = leftEdge + (vp?.width ?? window.innerWidth) - 24;
      const bottomEdge = topEdge + (vp?.height ?? window.innerHeight) - 24;
      const width = Math.min(304, Math.max(240, rightEdge - leftEdge));
      const rawLeft = ar ? r.left : r.right - width;
      const left = Math.max(leftEdge, Math.min(rawLeft, rightEdge - width));
      const top = Math.max(topEdge, r.bottom + 8);
      const maxHeight = Math.max(220, bottomEdge - top);
      setProfileMenuPos(prev =>
        prev.top === top && prev.left === left && prev.width === width && prev.maxHeight === maxHeight
          ? prev
          : { top, left, width, maxHeight },
      );
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
    };
  }, [profileOpen, ar, activePrefPanel]);

  useEffect(() => {
    if (!profileOpen) return;
    const handleProfileEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      if (activePrefPanel) {
        setActivePrefPanel(null);
        return;
      }
      setProfileOpen(false);
      profileTriggerRef.current?.focus();
    };
    window.addEventListener('keydown', handleProfileEscape);
    return () => window.removeEventListener('keydown', handleProfileEscape);
  }, [profileOpen, activePrefPanel]);

  const handleSelectLanguage = (newLang: Language) => {
    storageSet('user_selected_lang', newLang);
    storageSet('i18nextLng', newLang);
    void i18n.changeLanguage(newLang);
    dispatch(setLanguage(newLang));
    if (setPreference) setPreference({ language: newLang });
    setActivePrefPanel(null);
    setProfileOpen(false);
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

  const isAdminSurface = location.pathname.startsWith('/admin');
  const dashboardSection = location.pathname.match(/^\/dashboard\/[^/]+/)?.[0];
  const copy = pageCopy[location.pathname] ?? (dashboardSection ? pageCopy[dashboardSection] : undefined) ?? { title: 'Workspace settings', description: 'Manage your workspace and business preferences.' };
  const pageTitle = title ?? copy.title;
  const isAutomationPage = location.pathname === '/dashboard/automation';
  const isAdsPage = ['/dashboard/ads', '/dashboard/content'].includes(location.pathname);
  const [automationSection, setAutomationSection] = useState<string | null>(null);
  useEffect(() => {
    const onSection = (e: Event) => setAutomationSection((e as CustomEvent<string | null>).detail ?? null);
    window.addEventListener('automation-section', onSection);
    return () => window.removeEventListener('automation-section', onSection);
  }, []);
  const isDiscountEditor = /^\/dashboard\/products-payments\/discounts\/(?:new|[^/]+\/edit)\/?$/.test(location.pathname);
  const isDiscountEdit = isDiscountEditor && /\/edit\/?$/.test(location.pathname);
  const isDiscountDashboard = ['/dashboard/products', '/dashboard/products-payments'].includes(location.pathname) && new URLSearchParams(location.search).get('tab') === 'discounts';
  const discountTitle = isDiscountEdit ? 'Edit Discount' : 'Create New Discount';
  const backToDiscounts = () => navigate('/dashboard/products-payments?tab=discounts');
  const parentLocation = parentWorkspaceLocation(location.pathname, location.search);
  const automationBack = isAutomationPage && !!automationSection;
  const showBack = !!parentLocation || automationBack || isDiscountDashboard;
  const goBack = () => {
    if (parentLocation) navigate(parentLocation);
    else if (automationBack) window.dispatchEvent(new Event('automation-home'));
    else if (isDiscountDashboard) navigate(location.pathname);
  };

  const productMatch = location.pathname.match(/^\/dashboard\/products-payments\/(?:products|course)\/([^/]+)/);
  const isProductWorkspace = !!productMatch;
  const productId = productMatch ? productMatch[1] : null;

  const assetCreatorMatch = location.pathname.match(/^(\/dashboard)?\/(funnels|websites)\/(new|ai)\/?$/);
  const isAssetCreatorPage = !!assetCreatorMatch;
  const assetCreatorParentPath = assetCreatorMatch
    ? `${assetCreatorMatch[1] || ''}/${assetCreatorMatch[2]}`
    : '/dashboard/funnels';
  const assetCreatorTitle = assetCreatorMatch
    ? assetCreatorMatch[2] === 'websites'
      ? 'Create Website with AI'
      : assetCreatorMatch[3] === 'ai'
        ? 'Create Funnel with AI'
        : 'Create Funnel'
    : '';

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeSearchIdx, setActiveSearchIdx] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchItemsRef = useRef<SearchEntry[]>([]);

  useEffect(() => {
    setActiveSearchIdx(0);
  }, [searchQuery]);

  useEffect(() => {
    if (!searchOpen && !searchQuery.trim()) return;
    void Promise.all([ensureDisplayLocale('ar'), ensureDisplayLocale('nl'), ensureDisplayLocale('de')]);
  }, [searchOpen, searchQuery]);

  const handleSearchSubmit = (targetPath?: string) => {
    const items = searchItemsRef.current;
    const chosen = targetPath || items[activeSearchIdx]?.path || items[0]?.path;
    if (chosen) {
      navigate(chosen);
      setSearchQuery('');
      setSearchOpen(false);
      setActiveSearchIdx(0);
      searchInputRef.current?.blur();
    }
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && (event.key.toLowerCase() === 'k' || event.code === 'KeyK')) {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        setSearchOpen(true);
      } else if (event.key === 'Escape' && searchOpen) {
        setSearchOpen(false);
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [searchOpen]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        profileRef.current &&
        !profileRef.current.contains(target) &&
        !profileMenuRef.current?.contains(target)
      ) {
        setProfileOpen(false);
      }
      if (searchContainerRef.current && !searchContainerRef.current.contains(target)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const hasSearchQuery = searchQuery.trim().length > 0;

  return <header className={`layout-header${isDiscountEditor ? ' discount-flow-header' : ''}${isProductWorkspace ? ' product-workspace-header' : ''}`}>
    <div className="layout-header-title">
      <button 
        className="layout-menu-button" 
        type="button"
        onClick={showBack ? goBack : onMenu ?? (() => {
          if (typeof window !== 'undefined' && window.innerWidth >= 768) {
            dispatch(toggleSidebarCollapse());
          } else {
            dispatch(toggleSidebar());
          }
        })} 
        aria-label={translateText(showBack ? 'Back' : 'Toggle navigation')}
        title={translateText(showBack ? 'Back' : 'Toggle navigation')}
      >
        {showBack ? <ArrowLeft size={19}/> : <Menu size={19}/>}
      </button>
      {localizeNode(isProductWorkspace ? (
        <nav className="layout-header-breadcrumb discount-header-breadcrumb" aria-label={translateText("Breadcrumb")}>
          <span>{translateText("Workspace")}</span><i aria-hidden="true">/</i>
          <button type="button" onClick={() => navigate('/dashboard/products-payments')}>{translateText("Products & Payments")}</button>
          <i aria-hidden="true">/</i><ProductBreadcrumbTitle productId={productId} />
        </nav>
      ) : isAssetCreatorPage ? (
        <nav className="layout-header-breadcrumb discount-header-breadcrumb min-w-0 flex-1" aria-label={translateText("Breadcrumb")}>
          <span>{translateText("Workspace")}</span><i aria-hidden="true">/</i>
          <button type="button" onClick={() => navigate(assetCreatorParentPath)}>{translateText("Funnel & Website")}</button>
          <i aria-hidden="true">/</i><h1 className="min-w-0 truncate" aria-current="page">{translateText(assetCreatorTitle)}</h1>
        </nav>
      ) : isDiscountEditor || isDiscountDashboard ? <nav className="layout-header-breadcrumb discount-header-breadcrumb" aria-label={translateText("Breadcrumb")}><button type="button" onClick={() => navigate('/dashboard/products-payments')}>{translateText("Products & Payments")}</button><i aria-hidden="true">/</i>{localizeNode(isDiscountEditor ? <><button type="button" onClick={backToDiscounts}>{translateText("Discounts")}</button><i aria-hidden="true">/</i><h1 aria-current="page">{localizeNode(discountTitle)}</h1></> : <h1 aria-current="page">{translateText("Discounts")}</h1>)}</nav> : isAutomationPage && automationSection ? <nav className="layout-header-breadcrumb discount-header-breadcrumb min-w-0 flex-1" aria-label={translateText("Breadcrumb")}><span>{translateText("Workspace")}</span><i aria-hidden="true">/</i><button type="button" onClick={() => window.dispatchEvent(new Event('automation-home'))}>{translateText("Automation")}</button><i aria-hidden="true">/</i><h1 className="min-w-0 truncate" aria-current="page">{translateText(automationSection)}</h1></nav> : isAdsPage ? <nav className="layout-header-breadcrumb discount-header-breadcrumb min-w-0 flex-1" aria-label={translateText("Breadcrumb")}><span>{translateText("Workspace")}</span><i aria-hidden="true">/</i><button type="button" onClick={() => navigate('/dashboard/marketing')}>{translateText("Marketing")}</button><i aria-hidden="true">/</i><h1 className="min-w-0 truncate" title={translateText(pageTitle)} aria-current="page">{translateText(pageTitle)}</h1></nav> : <div className="layout-header-breadcrumb min-w-0 flex-1"><span>{translateText("Workspace")}</span><i>/</i><h1 className="min-w-0 truncate" title={translateText(pageTitle)}>{localizeNode(pageTitle)}</h1></div>)}
    </div>
    <div className="layout-header-actions">
      {(role === 'USER' || role === 'ADMIN') && canAccess('follow-up') && <AfterFirstPaint defer={location.pathname.startsWith('/dashboard')}><AIStatusBadge/></AfterFirstPaint>}
      {canReturnToLaunchBrandWorkspace() && (
        <button
          type="button"
          className="layout-preview-back"
          onClick={returnToLaunchBrandWorkspace}
          aria-label={workspaceBackLabel}
          title={workspaceBackLabel}
        >
          <ArrowLeft size={13} aria-hidden="true" />
          <span>{workspaceBackLabel}</span>
        </button>
      )}
      {localizeNode(isDiscountEditor ? <div className="discount-header-buttons"><button type="button" className="discount-header-cancel" onClick={backToDiscounts}>{translateText("Cancel")}</button><button type="submit" form="discount-editor-form" className="discount-header-save"><Sparkles size={16}/>{localizeNode(isDiscountEdit ? 'Save Changes' : 'Create Discount')}</button></div> : (
        <div className="relative layout-search-wrap" ref={searchContainerRef}>
          <label
            className="layout-search"
            onClick={() => {
              searchInputRef.current?.focus();
            }}
          >
            <Search size={15} className="shrink-0" />
            <input 
              ref={searchInputRef}
              type="search"
              name="gos_topbar_lookup_q"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              data-lpignore="true"
              data-1p-ignore="true"
              data-bwignore="true"
              data-form-type="other"
              role="combobox"
              aria-expanded={searchOpen}
              aria-controls="header-search-listbox"
              aria-autocomplete="list"
              aria-label={translateText("Search")} 
              placeholder={translateText("Search...")}
              value={searchQuery}
              onChange={e => { setSearchQuery(e.target.value); setSearchOpen(true); }}
              onFocus={() => { setSearchOpen(true); }}
              onKeyDown={e => {
                if (e.key === 'ArrowDown') {
                  const len = searchItemsRef.current.length;
                  if (len > 0) {
                    e.preventDefault();
                    setSearchOpen(true);
                    setActiveSearchIdx(prev => (prev + 1) % len);
                  }
                } else if (e.key === 'ArrowUp') {
                  const len = searchItemsRef.current.length;
                  if (len > 0) {
                    e.preventDefault();
                    setSearchOpen(true);
                    setActiveSearchIdx(prev => (prev - 1 + len) % len);
                  }
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSearchSubmit();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setSearchOpen(false);
                  searchInputRef.current?.blur();
                }
              }}
            />
            {hasSearchQuery ? (
              <button
                type="button"
                className="layout-search-clear"
                aria-label={translateText("Clear search")}
                onClick={e => {
                  e.preventDefault();
                  e.stopPropagation();
                  setSearchQuery('');
                  setActiveSearchIdx(0);
                  searchInputRef.current?.focus();
                }}
              >
                <X size={13} />
              </button>
            ) : (
              <kbd dir="ltr">⌘K</kbd>
            )}
          </label>
          <AnimatePresence>
            {localizeNode(searchOpen && (
              <HeaderSearchDropdown
                searchQuery={searchQuery}
                isAdminSurface={isAdminSurface}
                canAccess={canAccess}
                activeSearchIdx={activeSearchIdx}
                setActiveSearchIdx={setActiveSearchIdx}
                onSelect={handleSearchSubmit}
                itemsRef={searchItemsRef}
                uiLang={uiLang}
                prefersReducedMotion={prefersReducedMotion}
              />
            ))}
          </AnimatePresence>
        </div>
      ))}

      {isAdminSurface && <AdminTrialCountdownBadge/>}
      <DemoAccountControl/>
      {localizeNode(
        isTeamMember && ownerDisplayName && (
          <div
            className="layout-team-owner-pill"
            title={
              ownerDisplayEmail
                ? `${translateText('Workspace Owner')}: ${ownerDisplayName} (${ownerDisplayEmail})`
                : `${translateText('Workspace Owner')}: ${ownerDisplayName}`
            }
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
              borderRadius: 999,
              background: '#f5f3ff',
              border: '1px solid #ddd6fe',
              color: '#5b21b6',
              fontSize: 11.5,
              fontWeight: 600,
              whiteSpace: 'nowrap',
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: '#7c3aed',
                flexShrink: 0,
              }}
            />
            <span>
              {translateText('Owner')}: <b style={{ fontWeight: 700 }}>{ownerDisplayName}</b>
            </span>
          </div>
        ),
      )}
      <AfterFirstPaint defer={location.pathname.startsWith('/dashboard')}><NotificationCenter isUserWorkspace={!isAdminSurface && location.pathname.startsWith('/dashboard')} /></AfterFirstPaint>
      {isAdminSurface && onToggleAskUpklick && (
        <button
          type="button"
          className={`adm-ask-upklick-btn${isAskUpklickOpen ? ' is-active' : ''}`}
          onClick={onToggleAskUpklick}
          aria-expanded={Boolean(isAskUpklickOpen)}
          aria-label={translateText('Ask Upklick')}
          title={translateText('Ask Upklick')}
        >
          <Sparkles size={14} aria-hidden="true" />
          <span className="adm-ask-upklick-label">{translateText('Ask Upklick')}</span>
        </button>
      )}
      
      <div className="relative" ref={profileRef}>
        <button 
          ref={profileTriggerRef}
          className="layout-header-user" 
          onClick={() => setProfileOpen(prev => !prev)}
          aria-label={translateText("Profile menu")}
          aria-controls={profileOpen ? 'workspace-profile-menu' : undefined}
          aria-expanded={profileOpen}
        >
          {currentUser?.avatar ? (
            <img src={currentUser.avatar} alt={currentUser.name || ''} className="layout-profile-avatar object-cover" />
          ) : (
            <span className="layout-profile-avatar">{initials}</span>
          )}
          <span>
            <b>{currentUser?.name || translateText("Mohamed Joe")}</b>
            <small>
              {isTeamMember
                ? `${translateText(memberRoleLabel)}${ownerDisplayName ? ` · ${translateText('Owner')}: ${ownerDisplayName}` : ''}`
                : agency
                ? ar
                  ? 'مستخدم وكالة'
                  : translateText('Agency user')
                : translateText("Business Owner")}
            </small>
          </span>
          <ChevronDown size={14} className={`transition-transform duration-200 ${profileOpen ? 'rotate-180' : ''}`}/>
        </button>

        {typeof document !== 'undefined' ? createPortal(
          <AnimatePresence>
            {localizeNode(profileOpen && (
              <motion.div 
                ref={profileMenuRef}
                dir={uiDirection()}
                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 5, scale: 0.98 }}
                animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 5, scale: 0.98 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.14, ease: "easeOut" }}
                id="workspace-profile-menu"
                style={{
                  top: profileMenuPos.top,
                  left: profileMenuPos.left,
                  width: profileMenuPos.width,
                  maxHeight: profileMenuPos.maxHeight,
                  zIndex: 10050,
                }}
                className="layout-profile-popup fixed rounded-2xl bg-white shadow-[0_14px_40px_-8px_rgba(15,23,42,0.14),0_0_0_1px_rgba(15,23,42,0.06)] overflow-x-hidden overflow-y-auto dark:bg-gray-900 dark:shadow-[0_18px_44px_-10px_rgba(0,0,0,0.65),0_0_0_1px_rgba(255,255,255,0.1)]"
              >
              <div className="p-3.5 border-b border-gray-100 dark:border-gray-800">
                <div className="flex items-center gap-3">
                  {currentUser?.avatar ? (
                    <img src={currentUser.avatar} alt={currentUser.name || ''} className="h-10 w-10 shrink-0 rounded-full object-cover" />
                  ) : (
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 font-bold dark:bg-indigo-500/20 dark:text-indigo-400">{initials}</span>
                  )}
                  <div className="flex flex-col min-w-0">
                    <span className="font-semibold text-sm text-gray-900 dark:text-gray-100 truncate">{currentUser?.name || translateText("Mohamed Joe")}</span>
                    <span className="text-xs text-gray-500 dark:text-gray-400 truncate">{currentUser?.email}</span>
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
              <div className="p-2 border-b border-gray-100 bg-slate-50/60 space-y-1 dark:border-gray-800 dark:bg-slate-800/30">
                <button
                  type="button"
                  onClick={() => {
                    navigate(role === 'ADMIN' ? '/admin/plans?area=mine' : (agency || isLive(subscription) ? '/dashboard/settings/billing' : '/dashboard/settings/billing?tab=plans'));
                    setProfileOpen(false);
                  }}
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
                  <ChevronRight size={14} className="shrink-0 text-white/85 transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" />
                </button>
                <CreditBadge variant="menu" onSelect={() => setProfileOpen(false)} />
                <WalletBadge variant="menu" onSelect={() => setProfileOpen(false)} />
              </div>

              {/* Workspace Preferences: Theme, Language, Currency & Install App */}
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

                {/* Independent Light/Dark Sidebar Surface Controls */}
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
                        <span className="font-normal opacity-80" dir={activeLocaleItem.dir}>· {activeLocaleItem.nativeLabel}</span>
                      </span>
                      <ChevronDown size={13} className={`text-gray-400 transition-transform duration-150 ${activePrefPanel === 'language' ? 'rotate-180' : ''}`} />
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
                              <span className="global-language-badge" dir="ltr">{item.shortLabel}</span>
                              <span className="truncate" dir={item.dir}>{item.nativeLabel}</span>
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
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200" dir="ltr">
                        <img
                          className="global-currency-flag"
                          alt=""
                          src={new URL(`../../assets/currency-flags/${activeCurrencyItem.flag}.svg`, import.meta.url).href}
                        />
                        <span>{activeCurrencyItem.code}</span>
                      </span>
                      <ChevronDown size={13} className={`text-gray-400 transition-transform duration-150 ${activePrefPanel === 'currency' ? 'rotate-180' : ''}`} />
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
                                <span className="text-[10.5px] opacity-75 font-normal truncate" dir="auto">· {translateText(item.name)}</span>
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
                    onClick={() => {
                      setProfileOpen(false);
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

              <div className="p-1.5">
                <button onClick={() => { navigate('/dashboard/settings/profile'); setProfileOpen(false); }} className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 rounded-lg transition-colors dark:text-gray-300 dark:hover:bg-gray-800/50">
                  <User size={15} className="text-gray-400" />{translateText(" View Profile")}</button>
                <button onClick={() => { navigate('/dashboard/settings'); setProfileOpen(false); }} className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 rounded-lg transition-colors dark:text-gray-300 dark:hover:bg-gray-800/50">
                  <Settings size={15} className="text-gray-400" />{translateText(" Account Settings")}</button>
              </div>
              <div className="p-1.5 border-t border-gray-100 dark:border-gray-800">
                <button onClick={() => { showToast.success(translateText('You have been logged out successfully.')); void logoutFirebase().catch(error => showToast.error(error.message)); navigate('/auth/login', { replace: true }); }} className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-red-600 hover:bg-red-50 hover:text-red-700 rounded-lg transition-colors dark:text-red-400 dark:hover:bg-red-500/10">
                  <LogOut size={15} />{translateText(" Log Out")}</button>
              </div>
              </motion.div>
            ))}
          </AnimatePresence>,
          document.body,
        ) : null}
        <InstallAppModal controller={installController} />
      </div>
    </div>
  </header>;
});
