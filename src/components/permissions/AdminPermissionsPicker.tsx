import React, { useMemo } from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  Check,
  CreditCard,
  Globe,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  LifeBuoy,
  Lock,
  MessageSquare,
  Plug,
  Receipt,
  Settings,
  Shield,
  ShieldCheck,
  Users,
  Wrench,
} from 'lucide-react';
import { useUILanguage } from '../../i18n/display';
import { showToast } from '../../utils/toast';
import {
  ADMIN_MAIN_TABS,
  ADMIN_SETTINGS_TABS,
  ALL_ADMIN_SETTINGS_IDS,
  ALL_ADMIN_TAB_IDS,
  RESELLER_ADMIN_MAIN_TABS,
  RESELLER_ADMIN_TAB_IDS,
  isFullAdminAccess,
  normalizeResellerAdminPermissions,
  t4,
} from '../../pages/onboarding/adminPermissionsAndLinks';

const TAB_ICONS: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  dashboard: LayoutDashboard,
  tools: Wrench,
  users: Users,
  'admin-center': Shield,
  'business-assets': Layers,
  plans: CreditCard,
  conversations: MessageSquare,
  analytics: BarChart3,
  support: LifeBuoy,
  settings: Settings,
  'admin-settings:workspace': Building2,
  'admin-settings:security': Shield,
  'admin-settings:integrations': Plug,
  'admin-settings:domains': Globe,
  'admin-settings:transactions': Receipt,
  'admin-settings:events': Activity,
};

export interface AdminPermissionsPickerProps {
  permissions: string[];
  onChange: (next: string[]) => void;
  excludePlatformOnly?: boolean;
}

export function AdminPermissionsPicker({
  permissions,
  onChange,
  excludePlatformOnly = false,
}: AdminPermissionsPickerProps) {
  const lang = useUILanguage();
  const ar = lang.startsWith('ar');
  const dir = ar ? 'rtl' : 'ltr';

  const mainTabs = excludePlatformOnly ? RESELLER_ADMIN_MAIN_TABS : ADMIN_MAIN_TABS;
  const allTabIds = excludePlatformOnly ? RESELLER_ADMIN_TAB_IDS : ALL_ADMIN_TAB_IDS;

  const effectivePermissions = useMemo(
    () => (excludePlatformOnly ? normalizeResellerAdminPermissions(permissions) : permissions),
    [excludePlatformOnly, permissions],
  );
  const selectedSet = useMemo(() => new Set(effectivePermissions), [effectivePermissions]);

  const togglePermission = (id: string) => {
    const next = new Set(selectedSet);

    if (id === 'settings') {
      if (next.has('settings')) {
        next.delete('settings');
        for (const sid of ALL_ADMIN_SETTINGS_IDS) next.delete(sid);
      } else {
        next.add('settings');
        for (const sid of ALL_ADMIN_SETTINGS_IDS) next.add(sid);
      }
    } else if (id.startsWith('admin-settings:')) {
      if (next.has(id)) {
        next.delete(id);
        const anyRemainingSetting = ALL_ADMIN_SETTINGS_IDS.some((sid) => next.has(sid));
        if (!anyRemainingSetting) next.delete('settings');
      } else {
        next.add(id);
        next.add('settings');
      }
    } else if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }

    if (next.size === 0) {
      showToast.info(
        t4(lang, {
          en: 'At least one Admin dashboard tab must remain enabled.',
          ar: 'يجب الإبقاء على تبويب واحد مفعل على الأقل في لوحة تحكم الأدمن.',
          nl: 'Er moet ten minste één beheerdersdashboardtabblad ingeschakeld blijven.',
          de: 'Mindestens ein Admin-Dashboard-Tab muss aktiviert bleiben.',
        }),
      );
      return;
    }

    onChange(allTabIds.filter((item) => next.has(item)));
  };

  const toggleMainCategory = () => {
    const allMainSelected = mainTabs.every((m) => selectedSet.has(m.id));
    if (allMainSelected) {
      onChange(['dashboard']);
    } else {
      onChange([...allTabIds]);
    }
  };

  const toggleSettingsCategory = () => {
    const allSettingsSelected = ADMIN_SETTINGS_TABS.every((s) => selectedSet.has(s.id));
    const next = new Set(selectedSet);
    if (allSettingsSelected) {
      next.delete('settings');
      for (const sid of ALL_ADMIN_SETTINGS_IDS) next.delete(sid);
      if (next.size === 0) next.add('dashboard');
    } else {
      next.add('settings');
      for (const sid of ALL_ADMIN_SETTINGS_IDS) next.add(sid);
    }
    onChange(allTabIds.filter((item) => next.has(item)));
  };

  const mainEnabledCount = mainTabs.filter((m) => selectedSet.has(m.id)).length;
  const settingsEnabledCount = ADMIN_SETTINGS_TABS.filter((s) => selectedSet.has(s.id)).length;

  const operationsPreset = [
    'dashboard',
    'tools',
    'users',
    ...(excludePlatformOnly ? [] : ['admin-center']),
    'business-assets',
    'conversations',
    'support',
    'settings',
    'admin-settings:workspace',
    'admin-settings:integrations',
    'admin-settings:domains',
  ];

  const billingPreset = [
    'dashboard',
    'plans',
    'analytics',
    'support',
    'settings',
    'admin-settings:transactions',
    'admin-settings:events',
  ];

  const minimalPreset = [
    'dashboard',
    'support',
    'settings',
    'admin-settings:security',
  ];

  const isAllSelected = excludePlatformOnly
    ? allTabIds.every((id) => selectedSet.has(id))
    : isFullAdminAccess(effectivePermissions);

  const matchesExact = (preset: string[]) =>
    preset.length === effectivePermissions.length &&
    preset.every((id) => selectedSet.has(id));

  const presets = [
    {
      key: 'all',
      active: isAllSelected,
      onClick: () => onChange([...allTabIds]),
      label: t4(lang, {
        en: 'Select All',
        ar: 'تحديد الكل',
        nl: 'Alles selecteren',
        de: 'Alle auswählen',
      }),
    },
    {
      key: 'ops',
      active: matchesExact(operationsPreset),
      onClick: () => onChange(operationsPreset),
      label: t4(lang, {
        en: 'Operations & Sub-Accounts',
        ar: 'الإدارة والحسابات الفرعية',
        nl: 'Beheer & subaccounts',
        de: 'Verwaltung & Unterkonten',
      }),
    },
    {
      key: 'billing',
      active: matchesExact(billingPreset),
      onClick: () => onChange(billingPreset),
      label: t4(lang, {
        en: 'Plans & Analytics',
        ar: 'الخطط والتحليلات',
        nl: 'Pakketten & analyses',
        de: 'Pläne & Analysen',
      }),
    },
    {
      key: 'minimal',
      active: matchesExact(minimalPreset),
      onClick: () => onChange(minimalPreset),
      label: t4(lang, {
        en: 'Minimal',
        ar: 'الحد الأدنى',
        nl: 'Minimaal',
        de: 'Minimal',
      }),
    },
  ];

  return (
    <div
      dir={dir}
      className="rounded-2xl border border-slate-200/90 bg-slate-50/75 p-4 shadow-sm dark:border-slate-700/80 dark:bg-slate-900/60"
    >
      {/* Header Bar */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 pb-3.5 dark:border-slate-700/70">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
            <ShieldCheck size={17} />
          </span>
          <div className="min-w-0">
            <h4 className="m-0 text-sm font-bold text-slate-900 dark:text-white">
              {t4(lang, {
                en: 'Admin Dashboard Permissions',
                ar: 'صلاحيات لوحة تحكم الأدمن',
                nl: 'Rechten voor beheerdersdashboard',
                de: 'Admin-Dashboard-Berechtigungen',
              })}
            </h4>
            {excludePlatformOnly && (
              <div className="mt-1 inline-flex flex-wrap items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                <Lock size={11} className="shrink-0 text-violet-600 dark:text-violet-400" />
                <span>
                  {t4(lang, {
                    en: 'Admin Center & Affiliate Management stay locked to Platform Owner',
                    ar: 'مركز الإدارة وإدارة المسوقين بالعمولة محصورة بمالك المنصة فقط',
                    nl: 'Beheercentrum & Affiliatebeheer blijven vergrendeld voor de platformeigenaar',
                    de: 'Admin-Center & Affiliate-Management bleiben für den Plattforminhaber gesperrt',
                  })}
                </span>
              </div>
            )}
          </div>
        </div>

        <span
          className="inline-flex shrink-0 items-center rounded-full bg-violet-100 px-3 py-1 text-xs font-bold tabular-nums text-violet-700 dark:bg-violet-500/20 dark:text-violet-200"
          dir="ltr"
        >
          {effectivePermissions.length} / {allTabIds.length}{' '}
          {t4(lang, { en: 'enabled', ar: 'مفعل', nl: 'actief', de: 'aktiv' })}
        </span>
      </div>

      {/* Quick Presets Toolbar */}
      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        {presets.map((preset) => (
          <button
            key={preset.key}
            type="button"
            onClick={preset.onClick}
            className={`inline-flex cursor-pointer items-center rounded-full border px-3 py-1.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 ${
              preset.active
                ? 'border-violet-600 bg-violet-600 text-white shadow-sm dark:border-violet-500 dark:bg-violet-500'
                : 'border-slate-200 bg-white text-slate-700 hover:border-violet-300 hover:bg-violet-50/70 hover:text-violet-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-violet-500/50 dark:hover:text-violet-200'
            }`}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Group 1: Main Dashboard Tabs */}
      <div className="mt-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
            <LayoutGrid size={14} className="text-violet-600 dark:text-violet-400" />
            <span>
              {t4(lang, {
                en: 'Main Dashboard Tabs',
                ar: 'تبويبات لوحة التحكم الرئيسية',
                nl: 'Hoofddashboardtabbladen',
                de: 'Haupt-Dashboard-Tabs',
              })}
            </span>
            <span className="rounded-md bg-slate-200/80 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-300" dir="ltr">
              {mainEnabledCount}/{mainTabs.length}
            </span>
          </div>

          <button
            type="button"
            onClick={toggleMainCategory}
            className="inline-flex cursor-pointer items-center rounded-lg border border-violet-200 bg-violet-50/80 px-2.5 py-1 text-[11.5px] font-semibold text-violet-700 transition hover:border-violet-300 hover:bg-violet-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-200 dark:hover:bg-violet-500/25"
          >
            {mainEnabledCount === mainTabs.length
              ? t4(lang, {
                  en: 'Keep Essential',
                  ar: 'الإبقاء على الأساسي',
                  nl: 'Alleen basis behouden',
                  de: 'Nur Basis behalten',
                })
              : t4(lang, {
                  en: 'Enable All',
                  ar: 'تفعيل الكل',
                  nl: 'Alles inschakelen',
                  de: 'Alle aktivieren',
                })}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {mainTabs.map((item) => {
            const checked = selectedSet.has(item.id);
            const Icon = TAB_ICONS[item.id] || LayoutGrid;
            return (
              <button
                key={item.id}
                type="button"
                role="checkbox"
                aria-checked={checked}
                onClick={() => togglePermission(item.id)}
                className={`group flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-start transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 ${
                  checked
                    ? 'border-violet-300 bg-violet-50/80 text-slate-900 shadow-2xs dark:border-violet-500/50 dark:bg-violet-500/15 dark:text-white'
                    : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-800 dark:border-slate-700/80 dark:bg-slate-900/70 dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-slate-200'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg transition-colors ${
                      checked
                        ? 'bg-violet-100 text-violet-700 dark:bg-violet-500/25 dark:text-violet-200'
                        : 'bg-slate-100 text-slate-400 group-hover:text-slate-600 dark:bg-slate-800 dark:text-slate-500'
                    }`}
                  >
                    <Icon size={14} />
                  </span>
                  <span className="text-[12.5px] font-semibold leading-snug">
                    {t4(lang, item.label)}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border transition-colors ${
                    checked
                      ? 'border-violet-600 bg-violet-600 text-white dark:border-violet-500 dark:bg-violet-500'
                      : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800'
                  }`}
                >
                  {checked && <Check size={12} strokeWidth={3} />}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Group 2: Settings Sub-Tabs */}
      <div className="mt-4 space-y-2.5 border-t border-slate-200/80 pt-3.5 dark:border-slate-700/70">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
            <Settings size={14} className="text-violet-600 dark:text-violet-400" />
            <span>
              {t4(lang, {
                en: 'Settings Tabs',
                ar: 'تبويبات الإعدادات',
                nl: 'Instellingentabbladen',
                de: 'Einstellungs-Tabs',
              })}
            </span>
            <span className="rounded-md bg-slate-200/80 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-300" dir="ltr">
              {settingsEnabledCount}/{ADMIN_SETTINGS_TABS.length}
            </span>
          </div>

          <button
            type="button"
            onClick={toggleSettingsCategory}
            className="inline-flex cursor-pointer items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-slate-700 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-violet-500/40 dark:hover:text-violet-200"
          >
            {settingsEnabledCount === ADMIN_SETTINGS_TABS.length
              ? t4(lang, {
                  en: 'Disable All Settings',
                  ar: 'تعطيل كل الإعدادات',
                  nl: 'Alle instellingen uitschakelen',
                  de: 'Alle Einstellungen deaktivieren',
                })
              : t4(lang, {
                  en: 'Enable All Settings',
                  ar: 'تفعيل كل الإعدادات',
                  nl: 'Alle instellingen inschakelen',
                  de: 'Alle Einstellungen aktivieren',
                })}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {ADMIN_SETTINGS_TABS.map((item) => {
            const checked = selectedSet.has(item.id);
            const Icon = TAB_ICONS[item.id] || Settings;
            return (
              <button
                key={item.id}
                type="button"
                role="checkbox"
                aria-checked={checked}
                onClick={() => togglePermission(item.id)}
                className={`group flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-start transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 ${
                  checked
                    ? 'border-violet-300 bg-violet-50/80 text-slate-900 shadow-2xs dark:border-violet-500/50 dark:bg-violet-500/15 dark:text-white'
                    : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-800 dark:border-slate-700/80 dark:bg-slate-900/70 dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-slate-200'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg transition-colors ${
                      checked
                        ? 'bg-violet-100 text-violet-700 dark:bg-violet-500/25 dark:text-violet-200'
                        : 'bg-slate-100 text-slate-400 group-hover:text-slate-600 dark:bg-slate-800 dark:text-slate-500'
                    }`}
                  >
                    <Icon size={14} />
                  </span>
                  <span className="text-[12.5px] font-semibold leading-snug">
                    {t4(lang, item.label)}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border transition-colors ${
                    checked
                      ? 'border-violet-600 bg-violet-600 text-white dark:border-violet-500 dark:bg-violet-500'
                      : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800'
                  }`}
                >
                  {checked && <Check size={12} strokeWidth={3} />}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
