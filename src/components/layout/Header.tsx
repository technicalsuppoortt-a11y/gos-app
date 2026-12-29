import { useUILanguage, translateText, translateTextForLanguage, localizeNode } from '../../i18n/display';
import { ensureDisplayLocale } from '../../i18n/translate';
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, ChevronDown, Globe, Menu, Search, Sparkles, X } from 'lucide-react';
import { matchesLocalizedSearch } from '../../utils/arabicSearch';
import { useDispatch, useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { toggleSidebar, toggleSidebarCollapse } from '../../store/slices/uiSlice';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useProducts } from '../../pages/commerce/repository';
import { NotificationCenter } from './NotificationCenter';
import { AfterFirstPaint } from '../common/AfterFirstPaint';
import './product-header.css';
import { DemoAccountControl } from './DemoAccountControl';
import { AdminTrialCountdownBadge } from './AdminTrialCountdownBadge';
import { canReturnToLaunchBrandWorkspace, returnToLaunchBrandWorkspace } from '../../branding/launchBrandPreview';
import { useModuleAccess, useWorkspaceAccess, moduleForPath } from '../../pages/settings/useModuleAccess';
import { parentWorkspaceLocation } from './headerNavigation';
import { AIStatusBadge } from './AIStatusBadge';
import { ProfileDropdownMenu, useProfileMenuController } from './ProfileDropdownMenu';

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
  const prefersReducedMotion = Boolean(useReducedMotion());
  const workspaceBackLabel = ar ? 'الرجوع إلى مساحة العمل' : translateText('Back to Workspace');
  const dispatch = useDispatch();
  const currentUser = useSelector((state: RootState) => state.auth.user);
  const role = useSelector((state: RootState) => state.auth.role);
  const impersonation = useSelector((state: RootState) => state.auth.impersonation);
  const canAccess = useModuleAccess();
  const isOfficialUpklickAccount =
    !impersonation &&
    !currentUser?.isTeamMember &&
    currentUser?.email?.trim().toLowerCase() === 'upklickofficial@gmail.com';

  const agency = String(currentUser?.accountType ?? '').toLowerCase() === 'agency';
  const initials = (currentUser?.name || 'MJ').slice(0, 2).toUpperCase();
  const isTeamMember = Boolean(currentUser?.isTeamMember);
  const ownerDisplayName = currentUser?.ownerName || '';
  const ownerDisplayEmail = currentUser?.ownerEmail || '';
  const memberRoleLabel = currentUser?.teamRole || 'Team Member';
  const navigate = useNavigate();
  const location = useLocation();
  const { isOpen: profileOpen, close: closeProfile, toggle: toggleProfile } = useProfileMenuController('header-profile');
  const profileRef = useRef<HTMLDivElement>(null);
  const profileTriggerRef = useRef<HTMLButtonElement>(null);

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
      {isOfficialUpklickAccount && (
        <Link
          id="header-official-landing-shortcut"
          to="/upklick-official"
          target="_blank"
          rel="noopener noreferrer"
          className="layout-official-landing-btn"
          aria-label={translateText('Open Official UpKlick Landing Page')}
          title={translateText('Open Official UpKlick Landing Page')}
        >
          <Globe size={13.5} className="layout-official-landing-btn__icon" aria-hidden="true" />
          <span className="layout-official-landing-btn__label">{translateText('Official Page')}</span>
          <ArrowUpRight size={12} className="layout-official-landing-btn__ext" aria-hidden="true" />
        </Link>
      )}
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
          onClick={toggleProfile}
          aria-haspopup="menu"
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

        <ProfileDropdownMenu
          id="workspace-profile-menu"
          open={profileOpen}
          onClose={closeProfile}
          triggerRef={profileTriggerRef}
          placement="header"
        />
      </div>
    </div>
  </header>;
});
