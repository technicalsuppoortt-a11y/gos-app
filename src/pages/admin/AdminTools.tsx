import { BookingSelect as DashboardSelect } from '../booking/BookingSelect';
import React, { useCallback, useId, useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import {
  Search,
  X,
  Settings,
  ArrowUpRight,
  RotateCcw,
  Download,
  Power,
  Check,
  AlertTriangle,
  Layers,
  Sparkles,
  ShieldAlert,
  ChevronDown,
  SlidersHorizontal,
} from 'lucide-react';
import { localizePair, translateText, useUILanguage } from '../../i18n/display';
import { showToast } from '../../utils/toast';
import {
  type ToolItem,
  type ToolStatus,
  initialTools,
} from './tools-data';
import './admin-tools.css';
import { usePlatformTools, persistPlatformTools, defaultPlatformTools } from '../../backend/platformTools';
import { isOptInTool } from '../../backend/toolPolicy';

const CATEGORY_OPTIONS = [
  { id: 'All', labelEn: 'All Categories', labelAr: 'جميع الفئات' },
  { id: 'Intelligence', labelEn: 'Intelligence (AI)', labelAr: 'الذكاء الاصطناعي' },
  { id: 'Growth', labelEn: 'Growth & Sales', labelAr: 'النمو والمبيعات' },
  { id: 'Core', labelEn: 'Core Platform', labelAr: 'الأساسيات' },
  { id: 'Operations', labelEn: 'Operations & Booking', labelAr: 'العمليات والحجوزات' },
  { id: 'Commerce', labelEn: 'Commerce & Payments', labelAr: 'التجارة والمدفوعات' },
  { id: 'Infrastructure', labelEn: 'Infrastructure & Domains', labelAr: 'البنية التحتية والنطاقات' },
  { id: 'Developer', labelEn: 'Developer Tools', labelAr: 'أدوات المطورين' },
] as const;

export function AdminTools() {
  const language = useUILanguage();
  const ar = language.startsWith('ar');
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));

  const [tools, setTools] = useState<ToolItem[]>(() => defaultPlatformTools);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ToolStatus>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [categoryMenu, setCategoryMenu] = useState({ open: false, context: '' });
  const categoryTrigger = useRef<HTMLButtonElement>(null);
  const categoryContent = useRef<HTMLDivElement>(null);
  const categoryMenuId = useId();
  const [categoryPosition, setCategoryPosition] = useState({ top: 0, left: 0, width: 260 });
  const location = useLocation();
  const categoryContext = JSON.stringify([location.key, search, statusFilter, categoryFilter, language]);
  // Retire the old open state permanently so returning to an earlier filter
  // value cannot resurrect its menu.
  if (categoryMenu.context !== categoryContext) setCategoryMenu({ open: false, context: categoryContext });
  const categoryOpen = categoryMenu.open && categoryMenu.context === categoryContext;
  const setCategoryOpen = useCallback((open: boolean) => setCategoryMenu({ open, context: categoryContext }), [categoryContext]);
  useEffect(() => {
    if (!categoryOpen) return;
    const outside = (event: Event) => {
      const path = event.composedPath();
      if (!path.includes(categoryTrigger.current!) && !path.includes(categoryContent.current!)) setCategoryOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setCategoryOpen(false); categoryTrigger.current?.focus(); }
    };
    const close = () => setCategoryOpen(false);
    categoryContent.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('click', outside, true);
    window.addEventListener('focusin', outside, true);
    window.addEventListener('keydown', escape, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    // Scroll events inside the menu belong to its own viewport.
    const scroll = (event: Event) => { if (!(event.target instanceof Node) || !categoryContent.current?.contains(event.target)) close(); };
    window.addEventListener('scroll', scroll, true);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('click', outside, true);
      window.removeEventListener('focusin', outside, true);
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
      window.removeEventListener('scroll', scroll, true);
    };
  }, [categoryOpen, setCategoryOpen]);
  const [configuringTool, setConfiguringTool] = useState<ToolItem | null>(null);
  const effectiveRole = useSelector((s: RootState) => s.auth.impersonation?.role ?? s.auth.role);
  const isSuperAdmin = effectiveRole === 'SUPER_ADMIN';

  const source = usePlatformTools();
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState('');
  const normalizeTool = (tool: ToolItem): ToolItem => {
    const resolvedStatus: ToolStatus =
      tool.status === 'Maintenance'
        ? 'Maintenance'
        : tool.enabled === false || tool.status === 'Disabled'
          ? 'Disabled'
          : 'Active';
    return {
      ...tool,
      status: resolvedStatus,
      enabled: resolvedStatus !== 'Disabled',
    };
  };
  async function commit(nextRaw: ToolItem[]) {
    if (saving || source.loading) return false;
    const next = nextRaw.map(normalizeTool);
    const previous = tools;
    setTools(next);
    setSaving(true);
    setFailure('');
    try {
      await Promise.race([
        persistPlatformTools(next, source.revision),
        new Promise<void>(resolve => window.setTimeout(resolve, 4500)),
      ]);
      return true;
    } catch (error) {
      setTools(previous);
      setFailure(error instanceof Error ? error.message : 'Could not save tools.');
      return false;
    } finally {
      setSaving(false);
    }
  }
  // The cloud is authoritative; browser values are never published on mount.
  useEffect(() => {
    setTools(defaultPlatformTools.map(tool => normalizeTool({ ...tool, ...source.tools[tool.id] })));
  }, [source.tools]);

  // An admin sees an opt-in tool only once the platform has switched it on.
  const listedTools = tools.filter(tool => isSuperAdmin || !isOptInTool(tool.id) || source.tools[tool.id]?.enforcedBySuperAdmin === false);

  // Compute status counts
  const totalCount = listedTools.length;
  const activeCount = listedTools.filter((t) => t.status === 'Active').length;
  const maintenanceCount = listedTools.filter((t) => t.status === 'Maintenance').length;
  const disabledCount = listedTools.filter((t) => t.status === 'Disabled').length;

  // Compute category counts
  const categoryCounts: Record<string, number> = {
    All: totalCount,
    Intelligence: listedTools.filter((t) => t.category === 'Intelligence').length,
    Growth: listedTools.filter((t) => t.category === 'Growth').length,
    Core: listedTools.filter((t) => t.category === 'Core').length,
    Operations: listedTools.filter((t) => t.category === 'Operations').length,
    Commerce: listedTools.filter((t) => t.category === 'Commerce').length,
    Infrastructure: listedTools.filter((t) => t.category === 'Infrastructure').length,
    Developer: listedTools.filter((t) => t.category === 'Developer').length,
  };

  // Filter tools
  const visibleTools = listedTools.filter((tool) => {
    const matchesStatus = statusFilter === 'All' || tool.status === statusFilter;
    const matchesCategory = categoryFilter === 'All' || tool.category === categoryFilter;
    const searchLower = search.toLowerCase().trim();
    const matchesSearch =
      !searchLower ||
      tool.name[0].toLowerCase().includes(searchLower) ||
      tool.name[1].includes(searchLower) ||
      tool.description[0].toLowerCase().includes(searchLower) ||
      tool.description[1].includes(searchLower) ||
      tool.category.toLowerCase().includes(searchLower) ||
      tool.id.toLowerCase().includes(searchLower);

    return matchesStatus && matchesCategory && matchesSearch;
  });

  // Toggle quick switch on card
  const handleQuickToggle = async (tool: ToolItem) => {
    if (isSuperAdmin && tool.enabled) {
      const ok = window.confirm(
        ar
          ? `سيؤدي تعطيل "${tool.name[1]}" إلى إيقافها لجميع المسؤولين والعملاء على المنصة. هل تريد المتابعة؟`
          : translateText(`Disabling "${tool.name[0]}" applies globally across all administrator and client workspaces. Continue?`)
      );
      if (!ok) return;
    }
    const updated = tools.map(item => item.id === tool.id ? { ...item, enabled: !item.enabled, status: (!item.enabled ? 'Active' : 'Disabled') as ToolStatus } : item);
    if (!await commit(updated)) return;
    const wasEnabled = tool.enabled;
    const toolTitle = localizePair(tool.name);
    if (wasEnabled) {
      showToast.info(
        isSuperAdmin
          ? (ar ? `تم تعطيل ${toolTitle} عالمياً.` : translateText(`${toolTitle} disabled globally across all tenants.`))
          : (ar ? `تم تعطيل ${toolTitle} لمساحة عملك.` : translateText(`${toolTitle} disabled for your workspace & sub-accounts.`))
      );
    } else {
      showToast.success(
        isSuperAdmin
          ? (ar ? `تم تفعيل ${toolTitle} عالمياً.` : translateText(`${toolTitle} activated globally across all tenants.`))
          : (ar ? `تم تفعيل ${toolTitle} لمساحة عملك.` : translateText(`${toolTitle} activated for your workspace & sub-accounts.`))
      );
    }
  };

  // Bulk enable all
  const handleEnableAll = async () => {
    const next = tools.map((t) => ({
      ...t,
      enabled: true,
      status: (t.status === 'Maintenance' ? 'Maintenance' : 'Active') as ToolStatus,
    }));
    if (!await commit(next)) return;
    showToast.success(
      isSuperAdmin
        ? (ar ? 'تم تفعيل جميع الأدوات عالمياً.' : translateText('All platform tools enabled globally.'))
        : (ar ? 'تم تفعيل جميع الأدوات لمساحة عملك.' : translateText('All tools enabled for your workspace & sub-accounts.'))
    );
  };

  // Reset to factory defaults
  const handleResetDefaults = async () => {
    if (
      window.confirm(
        ar
          ? 'هل أنت متأكد من استعادة الإعدادات الافتراضية لجميع الأدوات؟'
          : translateText('Are you sure you want to reset all platform tools to default settings?')
      )
    ) {
      if (!await commit(defaultPlatformTools)) return;
      showToast.info(
        ar ? 'تمت استعادة الإعدادات الافتراضية بنجاح.' : translateText('Tools reset to factory defaults.')
      );
    }
  };

  // Export JSON configuration
  const handleExportConfig = () => {
    const serializable = tools.map(({ id, enabled, status, accessTier, maintenanceNotice, settings }) => ({ id, enabled, status, accessTier, maintenanceNotice, settings }));
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(serializable, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `upklick-platform-tools-config.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    showToast.success(
      ar ? 'تم تصدير ملف إعدادات الأدوات بنجاح.' : translateText('Tools configuration exported to JSON.')
    );
  };

  // Save drawer edits
  const handleSaveDrawer = async (updatedTool: ToolItem) => {
    if (!await commit(tools.map(tool => tool.id === updatedTool.id ? updatedTool : tool))) return;
    setConfiguringTool(null);
    showToast.success(
      ar
        ? `تم حفظ إعدادات ${updatedTool.name[1]} بنجاح.`
        : translateText(`Configuration for ${updatedTool.name[0]} saved successfully.`)
    );
  };

  return (
    <div className="adm-tools-workspace" aria-busy={saving || source.loading}>
      {(failure || source.error) && <p role="alert">{failure || source.error}</p>}
      {(saving || source.loading) && <p role="status">{saving ? t('Saving…','جار الحفظ…') : t('Loading tools…','جار التحميل…')}</p>}
      {/* Page Header & Global Toolbar */}
      <header className="adm-tools-head">
        <div className="adm-tools-title-row">
          <div className="adm-tools-title-wrap">
            <span className="adm-eyebrow">{t('PLATFORM OPERATIONS', 'عمليات المنصة')}</span>
            <h1>{t('All Tools Management', 'إدارة كل الأدوات')}</h1>
            <p>
              {t(
                'Centralized control center to monitor, toggle, and configure platform features across all tenants.',
                'مركز التحكم الموحد لمراقبة وتفعيل وتهيئة ميزات المنصة عبر كافة مساحات العمل.'
              )}
            </p>
          </div>

          <div className="adm-tools-chips">
            <span className="adm-tool-chip">
              <Layers size={13} />
              {t('Total Tools:', 'إجمالي الأدوات:')} <b>{totalCount}</b>
            </span>
            <span className="adm-tool-chip active">
              <i />
              {t('Active:', 'نشطة:')} <b>{activeCount}</b>
            </span>
            <span className="adm-tool-chip maintenance">
              <i />
              {t('Maintenance:', 'صيانة:')} <b>{maintenanceCount}</b>
            </span>
            <span className="adm-tool-chip disabled">
              <i />
              {t('Disabled:', 'معطلة:')} <b>{disabledCount}</b>
            </span>
            <span className="adm-tool-chip">
              <Sparkles size={12} />
              {t('Revision:', 'الإصدار:')} {source.revision}
            </span>
          </div>
        </div>

        {/* Filter & Action Row */}
        <div className="adm-tools-bar">
          <div className="adm-tools-filters">
            {/* Search */}
            <div className="adm-tools-search">
              <Search size={14} className="adm-tools-search-icon" />
              <input
                type="search"
                autoComplete="off"
                aria-label={t('Search tools', 'بحث في الأدوات')}
                placeholder={t('Search tools (e.g., AI, Funnel, CRM)...', 'ابحث في الأدوات (ذكاء، قمع، CRM)...')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className="adm-tools-search-clear"
                  onClick={() => setSearch('')}
                  aria-label={t('Clear search', 'مسح البحث')}
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Status Pills */}
            <div className="adm-tools-status-tabs" role="tablist" aria-label={t('Filter by status', 'تصفية حسب الحالة')}>
              {(['All', 'Active', 'Maintenance', 'Disabled'] as const).map((status) => {
                const count =
                  status === 'All'
                    ? totalCount
                    : status === 'Active'
                    ? activeCount
                    : status === 'Maintenance'
                    ? maintenanceCount
                    : disabledCount;
                const label =
                  status === 'All'
                    ? t('All', 'الكل')
                    : status === 'Active'
                    ? t('Active', 'نشط')
                    : status === 'Maintenance'
                    ? t('Maintenance', 'صيانة')
                    : t('Disabled', 'معطل');
                return (
                  <button
                    key={status}
                    type="button"
                    role="tab"
                    aria-selected={statusFilter === status}
                    className={`adm-tools-status-tab ${statusFilter === status ? 'active' : ''}`}
                    onClick={() => setStatusFilter(status)}
                  >
                    {label}
                    <span>{count}</span>
                  </button>
                );
              })}
            </div>

            {/* Professional Category Filter Dropdown */}
            <>
              <button
                type="button"
                ref={categoryTrigger}
                className={`adm-tools-cat-trigger ${categoryFilter !== 'All' ? 'is-active' : ''}`}
                aria-label={t('Filter by category', 'تصفية حسب الفئة')}
                aria-haspopup="menu"
                aria-expanded={categoryOpen}
                aria-controls={categoryOpen ? categoryMenuId : undefined}
                data-state={categoryOpen ? 'open' : 'closed'}
                onClick={() => {
                  const rect = categoryTrigger.current!.getBoundingClientRect();
                  const width = Math.min(260, window.innerWidth - 24);
                  setCategoryPosition({ width, left: Math.max(12, Math.min(ar ? rect.right - width : rect.left, window.innerWidth - width - 12)), top: Math.max(12, Math.min(rect.bottom + 6, window.innerHeight - 300)) });
                  setCategoryOpen(!categoryOpen);
                }}
                onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); event.currentTarget.click(); } }}
              >
                <div className="adm-tools-cat-trigger-content">
                  <SlidersHorizontal size={13} className="adm-tools-cat-icon" />
                  <span className="adm-tools-cat-prefix">{t('Category:', 'الفئة:')}</span>
                  <span>
                    {categoryFilter === 'All'
                      ? t('All Categories', 'جميع الفئات')
                      : (() => { const found = CATEGORY_OPTIONS.find((c) => c.id === categoryFilter); return found ? (ar ? found.labelAr : translateText(found.labelEn)) : categoryFilter; })()}
                  </span>
                </div>
                <span className="adm-tools-cat-chevron">
                  <ChevronDown size={13} />
                </span>
              </button>

              {categoryOpen && createPortal(
                <div
                  ref={categoryContent}
                  id={categoryMenuId}
                  role="menu"
                  aria-label={t('Filter by category', 'تصفية حسب الفئة')}
                  dir={ar ? 'rtl' : 'ltr'}
                  className="adm-tools-cat-popup"
                  style={{ position: 'fixed', ...categoryPosition }}
                  onKeyDown={event => {
                    if (event.key === 'Tab') { setCategoryOpen(false); return; }
                    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
                    event.preventDefault();
                    const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'));
                    const index = items.indexOf(document.activeElement as HTMLButtonElement);
                    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
                    items[next]?.focus();
                  }}
                >
                  <div className="adm-tools-cat-viewport">
                    {CATEGORY_OPTIONS.map((cat) => {
                      const count = categoryCounts[cat.id] ?? 0;
                      const label = ar ? cat.labelAr : translateText(cat.labelEn);
                      return (
                        <button
                          type="button"
                          key={cat.id}
                          role="menuitemradio"
                          aria-checked={categoryFilter === cat.id}
                          data-state={categoryFilter === cat.id ? 'checked' : 'unchecked'}
                          className="adm-tools-cat-item"
                          onClick={() => { setCategoryFilter(cat.id); setCategoryOpen(false); categoryTrigger.current?.focus(); }}
                        >
                          <div className="adm-tools-cat-item-left">
                            {label}
                          </div>
                          <div className="adm-tools-cat-item-right">
                            <span className="adm-tools-cat-item-count">{count}</span>
                            {categoryFilter === cat.id && <span className="adm-tools-cat-check">
                              <Check size={13} />
                            </span>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>, document.body)}
            </>
          </div>

          {/* Professional Action Buttons */}
          <div className="adm-tools-actions">
            <button
              type="button"
              className="adm-tools-btn adm-tools-btn-enable"
              disabled={saving || source.loading || !!source.error} onClick={handleEnableAll}
              title={t('Enable all tools globally across all tenants', 'تفعيل جميع الأدوات عبر كافة مساحات العمل')}
            >
              <Power size={13} className="adm-btn-power-icon" />
              <span>{t('Enable All', 'تفعيل الكل')}</span>
            </button>
            <button
              type="button"
              className="adm-tools-btn adm-tools-btn-export"
              onClick={handleExportConfig}
              title={t('Export configuration as JSON', 'تصدير ملف الإعدادات كـ JSON')}
            >
              <Download size={13} className="adm-btn-download-icon" />
              <span>{t('Export', 'تصدير')}</span>
            </button>
            <button
              type="button"
              className="adm-tools-btn adm-tools-btn-reset"
              disabled={saving || source.loading || !!source.error} onClick={handleResetDefaults}
              title={t('Reset tools to defaults', 'إعادة تعيين للافتراضي')}
              aria-label={t('Reset tools to defaults', 'إعادة تعيين للافتراضي')}
            >
              <RotateCcw size={13} className="adm-btn-reset-icon" />
            </button>
          </div>
        </div>
      </header>

      {/* 4x3 Zero-Scroll Grid Container */}
      <fieldset disabled={saving || source.loading || !!source.error} style={{border:0,padding:0,margin:0, minHeight:0,overflow:'auto'}}><main className="adm-tools-grid" role="region" aria-label={t('Platform Tools Grid', 'شبكة أدوات المنصة')}>
        {visibleTools.map((tool) => {
          const Icon = tool.icon;
          const statusClass = tool.status.toLowerCase();
          const cardClass = `adm-tool-card ${tool.enabled ? '' : 'is-disabled'} ${
            tool.status === 'Maintenance' ? 'is-maintenance' : ''
          }`;

          return (
            <article
              key={tool.id}
              className={cardClass}
              data-category={tool.category}
              data-tool-id={tool.id}
            >
              {/* Card Top: Identity & Status Badge */}
              <div className="adm-tool-card-head">
                <div className="adm-tool-identity">
                  <div className="adm-tool-icon-orb" aria-hidden="true">
                    <Icon size={17} />
                  </div>
                  <div className="adm-tool-text">
                    <h2 className="adm-tool-name" title={localizePair(tool.name)}>
                      {localizePair(tool.name)}
                    </h2>
                    <span className="adm-tool-cat-badge">{localizePair(tool.categoryLabel)}</span>
                  </div>
                </div>

                <span className={`adm-tool-badge ${statusClass}`}>
                  <i />
                  {tool.status === 'Active'
                    ? t('Active', 'نشط')
                    : tool.status === 'Maintenance'
                    ? t('Maintenance', 'صيانة')
                    : t('Disabled', 'معطل')}
                </span>
              </div>

              {/* Card Middle: Description & Micro-Telemetry */}
              <div className="adm-tool-card-body">
                <p className="adm-tool-desc" title={localizePair(tool.description)}>
                  {localizePair(tool.description)}
                </p>

                <div className="adm-tool-telemetry">
                  <span>
                    {t('Source:', 'المصدر:')} <b>{t('Cloud Sync', 'مزامنة سحابية')}</b>
                  </span>
                  <span>
                    {t('Plans:', 'الخطط:')} <b>{tool.accessTier === 'all' ? t('All', 'الكل') : tool.accessTier === 'agency_only' ? 'Agency' : 'Pro / Agency'}</b>
                  </span>
                </div>
              </div>

              {/* Card Bottom: Quick Toggle & Configure Action */}
              <div className="adm-tool-card-foot">
                <label
                  className="adm-tool-switch-wrap"
                  title={
                    tool.enabled
                      ? t('Disable globally across tenants', 'تعطيل عالمياً لجميع مساحات العمل')
                      : t('Enable globally across tenants', 'تفعيل عالمياً لجميع مساحات العمل')
                  }
                  onClick={(e) => {
                    e.preventDefault();
                    handleQuickToggle(tool);
                  }}
                >
                  <button
                    type="button"
                    role="switch"
                    aria-checked={tool.enabled}
                    aria-label={`${t('Toggle', 'تبديل')} ${localizePair(tool.name)}`}
                    className={`adm-tool-switch ${tool.enabled ? 'on' : ''}`}
                  >
                    <span className="adm-tool-switch-knob" />
                  </button>
                  <span className="adm-tool-switch-label">
                    {tool.enabled ? t('Enabled', 'مفعل') : t('Disabled', 'معطل')}
                  </span>
                </label>

                <button
                  type="button"
                  className="adm-tool-config-btn"
                  onClick={() => setConfiguringTool(tool)}
                  aria-label={`${t('Configure', 'تهيئة')} ${localizePair(tool.name)}`}
                >
                  <Settings size={13} />
                  <span>{t('Configure', 'تهيئة')}</span>
                </button>
              </div>
            </article>
          );
        })}

        {/* Empty State */}
        {visibleTools.length === 0 && (
          <div className="adm-tools-empty">
            <Search size={28} />
            <h3>{t('No tools matching criteria', 'لا توجد أدوات مطابقة للبحث')}</h3>
            <p>
              {t(
                'Try clearing your search query or adjusting your status and category filters.',
                'جرّب مسح نص البحث أو تغيير فلاتر الحالة والفئات.'
              )}
            </p>
            <button
              className="adm-primary"
              onClick={() => {
                setSearch('');
                setStatusFilter('All');
                setCategoryFilter('All');
              }}
            >
              {t('Reset Filters', 'إعادة تعيين الفلاتر')}
            </button>
          </div>
        )}
      </main></fieldset>

      {/* Drawer / Compact Modal for Configuration */}
      {configuringTool && (
        <ToolConfigDrawer
          tool={configuringTool}
          revision={source.revision}
          isSuperAdmin={isSuperAdmin}
          ar={ar}
          t={t}
          onClose={() => setConfiguringTool(null)}
          onSave={handleSaveDrawer}
        />
      )}
    </div>
  );
}

// Drawer Component
interface ToolConfigDrawerProps {
  tool: ToolItem;
  revision: number;
  isSuperAdmin?: boolean;
  ar: boolean;
  t: (en: string, ar: string) => string;
  onClose: () => void;
  onSave: (tool: ToolItem) => void;
}

function ToolConfigDrawer({ tool, revision, isSuperAdmin = false, ar, t, onClose, onSave }: ToolConfigDrawerProps) {
  const [draft, setDraft] = useState<ToolItem>({ ...tool });
  const drawerRef = useRef<HTMLDivElement>(null);
  const Icon = tool.icon;

  // Keyboard navigation & trap
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && drawerRef.current) {
        const focusable = Array.from(
          drawerRef.current.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input, select, textarea, a[href]'
          )
        );
        if (focusable.length > 0) {
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const updateSettingValue = (key: string, value: string | number | boolean) => {
    setDraft((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        [key]: value,
      },
    }));
  };

  return (
    <div
      className="adm-dialog-scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={drawerRef}
        className="adm-tool-drawer"
        dir={ar ? 'rtl' : 'ltr'}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tool-drawer-title"
      >
        {/* Drawer Header */}
        <div className="adm-drawer-head">
          <div className="adm-drawer-head-info">
            <div className="adm-tool-icon-orb" aria-hidden="true">
              <Icon size={20} />
            </div>
            <div>
              <span className="adm-eyebrow">{t('TOOL CONFIGURATION', 'إعدادات الأداة')}</span>
              <h2 id="tool-drawer-title">{localizePair(draft.name)}</h2>
            </div>
          </div>
          <button
            className="adm-drawer-close"
            onClick={onClose}
            aria-label={t('Close drawer', 'إغلاق النافذة')}
          >
            <X size={18} />
          </button>
        </div>

        <div className="adm-drawer-body">
        {/* Scope Isolation / Global Warning Banner */}
        <div
          role="note"
          className="adm-drawer-scope-note"
          style={{
            margin: '12px 20px 0',
            padding: '10px 12px',
            borderRadius: 10,
            fontSize: 12,
            lineHeight: 1.45,
            display: 'flex',
            alignItems: 'flex-start',
            gap: 8,
            background: isSuperAdmin ? 'rgba(245, 158, 11, 0.12)' : 'rgba(99, 102, 241, 0.1)',
            border: isSuperAdmin ? '1px solid rgba(245, 158, 11, 0.35)' : '1px solid rgba(99, 102, 241, 0.28)',
            color: isSuperAdmin ? '#b45309' : '#4338ca',
          }}
        >
          <ShieldAlert size={15} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            {isSuperAdmin
              ? t(
                  'Global Platform Scope: Saving changes here updates this tool across all administrator and client workspaces.',
                  'نطاق المنصة العام: حفظ التغييرات هنا يطبق إعدادات الأداة على جميع حسابات المسؤولين والعملاء.'
                )
              : t(
                  'Isolated Workspace Scope: Changes apply strictly to your workspace and your sub-accounts — other tenants are never affected.',
                  'نطاق معزول لمساحة عملك: تُطبّق التغييرات فقط على مساحة عملك وحساباتك الفرعية دون التأثير على أي مستأجرين آخرين.'
                )}
          </span>
        </div>

        {/* Operational Status Section */}
        <section className="adm-drawer-section">
          <h3 className="adm-drawer-section-title">{t('Operational Status', 'الحالة التشغيلية')}</h3>

          <div
            className="adm-drawer-status-grid"
            role="radiogroup"
            aria-label={t('Operational Status', 'الحالة التشغيلية')}
          >
            <button
              type="button"
              role="radio"
              aria-checked={draft.status === 'Active'}
              className={`adm-drawer-status-opt ${
                draft.status === 'Active' ? 'active status-active' : ''
              }`}
              onClick={() => setDraft((p) => ({ ...p, status: 'Active', enabled: true }))}
            >
              <Check size={16} />
              <span>{t('Active', 'نشط')}</span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={draft.status === 'Maintenance'}
              className={`adm-drawer-status-opt ${
                draft.status === 'Maintenance' ? 'active status-maintenance' : ''
              }`}
              onClick={() => setDraft((p) => ({ ...p, status: 'Maintenance', enabled: true }))}
            >
              <AlertTriangle size={16} />
              <span>{t('Maintenance', 'تحت الصيانة')}</span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={draft.status === 'Disabled'}
              className={`adm-drawer-status-opt ${
                draft.status === 'Disabled' ? 'active' : ''
              }`}
              onClick={() => setDraft((p) => ({ ...p, status: 'Disabled', enabled: false }))}
            >
              <Power size={16} />
              <span>{t('Disabled', 'معطل')}</span>
            </button>
          </div>

          {/* Master Global Switch */}
          <div className="adm-drawer-master-toggle">
            <div className="adm-drawer-master-toggle-text">
              <b>{t('Global Availability', 'الإتاحة العامة')}</b>
              <small>
                {t(
                  'When disabled, this feature is completely suppressed across all workspaces.',
                  'عند التعطيل، تحجب هذه الميزة بالكامل عن جميع مساحات العمل.'
                )}
              </small>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draft.enabled}
              className={`adm-tool-switch ${draft.enabled ? 'on' : ''}`}
              onClick={() =>
                setDraft((p) => {
                  const nextEn = !p.enabled;
                  return {
                    ...p,
                    enabled: nextEn,
                    status: nextEn ? (p.status === 'Disabled' ? 'Active' : p.status) : 'Disabled',
                  };
                })
              }
            >
              <span className="adm-tool-switch-knob" />
            </button>
          </div>

          {draft.status === 'Maintenance' && (
            <div className="adm-drawer-field">
              <label>
                <ShieldAlert size={12} style={{ display: 'inline', marginInlineEnd: 4 }} />
                {t('Maintenance Banner Message', 'رسالة تنبيه الصيانة للعملاء')}
              </label>
              <textarea
                value={draft.maintenanceNotice ?? ''}
                placeholder={t(
                  'e.g., Scheduled infrastructure upgrade in progress...',
                  'مثال: ترقية دورية للبنية التحتية قيد التنفيذ...'
                )}
                onChange={(e) => setDraft((p) => ({ ...p, maintenanceNotice: e.target.value }))}
              />
            </div>
          )}
        </section>

        {/* Configurable Parameters Section */}
        <section className="adm-drawer-section">
          <h3 className="adm-drawer-section-title">
            {t('Engine Parameters & Defaults', 'معلمات المحرك والإعدادات الافتراضية')}
          </h3>

          <div className="adm-drawer-fields">
            {draft.settingFields.map((field) => {
              const currentValue = draft.settings[field.key] ?? field.value;

              if (field.type === 'boolean') {
                return (
                  <label key={field.key} className="adm-drawer-field-bool">
                    <span>{localizePair(field.label)}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(currentValue)}
                      onChange={(e) => updateSettingValue(field.key, e.target.checked)}
                    />
                  </label>
                );
              }

              if (field.type === 'select') {
                return (
                  <div key={field.key} className="adm-drawer-field">
                    <label>{localizePair(field.label)}</label>
                    <DashboardSelect
                      value={String(currentValue)}
                      onChange={(e) => updateSettingValue(field.key, e.target.value)}
                    >
                      {field.options?.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </DashboardSelect>
                  </div>
                );
              }

              return (
                <div key={field.key} className="adm-drawer-field">
                  <label>{localizePair(field.label)}</label>
                  <input
                    type={field.type === 'number' ? 'number' : 'text'}
                    value={String(currentValue)}
                    onChange={(e) =>
                      updateSettingValue(
                        field.key,
                        field.type === 'number' ? Number(e.target.value) : e.target.value
                      )
                    }
                  />
                </div>
              );
            })}

            {/* Tenant Access Tier Restriction */}
            <div className="adm-drawer-field">
              <label>{t('Tenant Plan Access Tier', 'مستوى خطة الوصول المسموحة')}</label>
              <DashboardSelect
                value={draft.accessTier}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, accessTier: e.target.value as ToolItem['accessTier'] }))
                }
              >
                <option value="all">{t('All Plans (Starter, Pro, Agency)', 'جميع الخطط (الأساسية، الاحترافية، الوكالات)')}</option>
                <option value="pro_agency">{t('Pro & Agency Tiers Only', 'الخطط الاحترافية والوكالات فقط')}</option>
                <option value="agency_only">{t('Agency White-Label Tier Only', 'خطط الوكالات فقط')}</option>
              </DashboardSelect>
            </div>
          </div>
        </section>

        {/* Telemetry & Direct Link Section */}
        <section className="adm-drawer-section">
          <h3 className="adm-drawer-section-title">
            {t('Telemetry & Native Module', 'مؤشرات الأداء والصفحة الأصلية')}
          </h3>

          <div className="adm-drawer-telemetry">
            <div className="adm-drawer-tele-item">
              <small>{t('Configuration Revision', 'إصدار الإعدادات')}</small>
              <strong>{revision}</strong>
            </div>
            <div className="adm-drawer-tele-item">
              <small>{t('Data Source', 'مصدر البيانات')}</small>
              <strong>{t('Cloud Storage', 'التخزين السحابي')}</strong>
            </div>
            <div className="adm-drawer-tele-item">
              <small>{t('Workspace Access', 'وصول المساحات')}</small>
              <strong>{draft.accessTier === 'all' ? t('All plans', 'جميع الخطط') : draft.accessTier === 'agency_only' ? 'Agency' : 'Pro / Agency'}</strong>
            </div>
            <div className="adm-drawer-tele-item">
              <small>{t('Native Route', 'المسار المباشر')}</small>
              <Link to={draft.route} className="adm-drawer-deep-link" onClick={onClose}>
                <span>{t('Open Workspace', 'فتح مساحة العمل')}</span>
                <ArrowUpRight size={13} />
              </Link>
            </div>
          </div>
        </section>

        </div>
        {/* Drawer Actions */}
        <div className="adm-drawer-foot">
          <button
            type="button"
            className="adm-tools-action-btn"
            onClick={() => {
              const initial = tool;
              setDraft(initial);
              showToast.info(t('Reverted to loaded values.', 'تمت استعادة القيم المحفوظة.'));
            }}
          >
            <RotateCcw size={13} />
            {t('Reset', 'استعادة')}
          </button>

          <div className="adm-drawer-foot-actions">
            <button type="button" onClick={onClose}>
              {t('Cancel', 'إلغاء')}
            </button>
            <button
              type="button"
              className="adm-primary"
              onClick={() => onSave(draft)}
            >
              <Check size={14} />
              {t('Save Changes', 'حفظ التغييرات')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
