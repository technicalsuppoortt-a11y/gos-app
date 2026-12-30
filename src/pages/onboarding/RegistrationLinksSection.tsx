import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  Copy,
  CreditCard,
  Gem,
  Gift,
  Infinity as InfinityIcon,
  LayoutGrid,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useUILanguage } from '../../i18n/display';
import { Combobox } from '../../components/ui/Combobox';
import { safeDate } from '../../utils/safeDate';
import { showToast } from '../../utils/toast';
import type { BillingPlan } from '../../backend/billing';
import type { Invite } from './onboarding-store';
import {
  ALL_AGENCY_TAB_IDS,
  normalizeAgencyPermissions,
  type AgencyAccountTemplate,
  type AgencyUserPermissionRecord,
} from './agencyAccountTemplates';
import { AgencyPermissionsSelector } from './AdminUsersSections';
import {
  ADMIN_MAIN_TABS,
  ADMIN_SETTINGS_TABS,
  ALL_ADMIN_SETTINGS_IDS,
  ALL_ADMIN_TAB_IDS,
  buildRegistrationPageUrl,
  generateRegistrationLinkSlug,
  isFullAdminAccess,
  normalizeAdminPermissions,
  resolveAdminPermissionsForUser,
  sanitizeRegistrationLinkSlug,
  t4,
  type AdminRegistrationLink,
  type AdminUserPermissionRecord,
  type RegistrationAccountType,
  type RegistrationPlanBillingMode,
  type RegistrationRoutePrefix,
} from './adminPermissionsAndLinks';

function buildPageRange(
  activePage: number,
  totalPages: number,
): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  if (activePage > 3) pages.push('ellipsis');
  const start = Math.max(2, activePage - 1);
  const end = Math.min(totalPages - 1, activePage + 1);
  for (let p = start; p <= end; p++) pages.push(p);
  if (activePage < totalPages - 2) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}

function resolveDateLocale(lang: string): string {
  if (lang.startsWith('ar')) return 'ar-EG-u-nu-latn';
  if (lang.startsWith('nl')) return 'nl-NL';
  if (lang.startsWith('de')) return 'de-DE';
  return 'en-GB';
}

/* ==========================================================================
   Portal Modal Shell (Consistent Opaque Light/Dark Surface)
   ========================================================================== */
function RegistrationModalShell({
  dir,
  ariaLabel,
  eyebrow,
  eyebrowIcon,
  title,
  subtitle,
  closeLabel,
  onClose,
  size = 'wide',
  children,
  footer,
  asForm,
  onSubmit,
}: {
  dir: 'rtl' | 'ltr';
  ariaLabel: string;
  eyebrow?: string;
  eyebrowIcon?: React.ReactNode;
  title: string;
  subtitle?: string;
  closeLabel: string;
  onClose: () => void;
  size?: 'compact' | 'medium' | 'wide';
  children: React.ReactNode;
  footer?: React.ReactNode;
  asForm?: boolean;
  onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const inner = (
    <>
      <div className="au-portal-head">
        <div className="au-portal-head-copy">
          {eyebrow && (
            <span className="au-agency-only-pill">
              {eyebrowIcon}
              <span>{eyebrow}</span>
            </span>
          )}
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <button
          type="button"
          className="au-portal-close"
          aria-label={closeLabel}
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>

      <div className="au-portal-body">{children}</div>

      {footer && <div className="au-portal-foot">{footer}</div>}
    </>
  );

  return createPortal(
    <div
      className="au-portal-backdrop"
      dir={dir}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {asForm ? (
        <form
          className={`au-portal-modal is-${size}`}
          dir={dir}
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          onSubmit={onSubmit}
        >
          {inner}
        </form>
      ) : (
        <div
          className={`au-portal-modal is-${size}`}
          dir={dir}
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
        >
          {inner}
        </div>
      )}
    </div>,
    document.body,
  );
}

/* ==========================================================================
   Admin Dashboard Permissions Selector (صلاحيات لوحة تحكم الأدمن)
   ========================================================================== */
export function AdminPermissionsSelector({
  permissions,
  onChange,
}: {
  permissions: string[];
  onChange: (next: string[]) => void;
}) {
  const lang = useUILanguage();
  const ar = lang.startsWith('ar');
  const dir = ar ? 'rtl' : 'ltr';
  const selectedSet = useMemo(() => new Set(permissions), [permissions]);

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
        const anyRemainingSetting = ALL_ADMIN_SETTINGS_IDS.some((sid) =>
          next.has(sid),
        );
        if (!anyRemainingSetting) next.delete('settings');
      } else {
        next.add(id);
        next.add('settings');
      }
    } else {
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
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

    onChange(ALL_ADMIN_TAB_IDS.filter((item) => next.has(item)));
  };

  const toggleMainCategory = () => {
    const allMainSelected = ADMIN_MAIN_TABS.every((m) => selectedSet.has(m.id));
    if (allMainSelected) {
      onChange(['dashboard']);
    } else {
      onChange([...ALL_ADMIN_TAB_IDS]);
    }
  };

  const toggleSettingsCategory = () => {
    const allSettingsSelected = ADMIN_SETTINGS_TABS.every((s) =>
      selectedSet.has(s.id),
    );
    const next = new Set(selectedSet);
    if (allSettingsSelected) {
      next.delete('settings');
      for (const sid of ALL_ADMIN_SETTINGS_IDS) next.delete(sid);
      if (next.size === 0) next.add('dashboard');
    } else {
      next.add('settings');
      for (const sid of ALL_ADMIN_SETTINGS_IDS) next.add(sid);
    }
    onChange(ALL_ADMIN_TAB_IDS.filter((item) => next.has(item)));
  };

  const mainEnabledCount = ADMIN_MAIN_TABS.filter((m) =>
    selectedSet.has(m.id),
  ).length;
  const settingsEnabledCount = ADMIN_SETTINGS_TABS.filter((s) =>
    selectedSet.has(s.id),
  ).length;

  const operationsPreset = [
    'dashboard',
    'tools',
    'users',
    'admin-center',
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

  const matchesExact = (preset: string[]) =>
    preset.length === permissions.length &&
    preset.every((id) => selectedSet.has(id));

  return (
    <div className="au-perm-box" dir={dir}>
      <div className="au-perm-box-head">
        <div className="au-perm-box-title">
          <ShieldCheck size={15} />
          <span>
            {t4(lang, {
              en: 'Admin Dashboard Permissions',
              ar: 'صلاحيات لوحة تحكم الأدمن',
              nl: 'Rechten voor beheerdersdashboard',
              de: 'Admin-Dashboard-Berechtigungen',
            })}
          </span>
        </div>
        <span className="au-perm-count-pill">
          {permissions.length} / {ALL_ADMIN_TAB_IDS.length}{' '}
          {t4(lang, {
            en: 'tabs',
            ar: 'تبويب',
            nl: 'tabbladen',
            de: 'Tabs',
          })}
        </span>
      </div>

      {/* Quick Presets */}
      <div className="au-perm-presets">
        <button
          type="button"
          className={`au-perm-chip ${isFullAdminAccess(permissions) ? 'is-active' : ''}`}
          onClick={() => onChange([...ALL_ADMIN_TAB_IDS])}
        >
          {t4(lang, {
            en: 'Select All',
            ar: 'تحديد الكل',
            nl: 'Alles selecteren',
            de: 'Alle auswählen',
          })}
        </button>
        <button
          type="button"
          className={`au-perm-chip ${matchesExact(operationsPreset) ? 'is-active' : ''}`}
          onClick={() => onChange(operationsPreset)}
        >
          {t4(lang, {
            en: 'Operations & Sub-Accounts',
            ar: 'الإدارة والحسابات الفرعية',
            nl: 'Beheer & subaccounts',
            de: 'Verwaltung & Unterkonten',
          })}
        </button>
        <button
          type="button"
          className={`au-perm-chip ${matchesExact(billingPreset) ? 'is-active' : ''}`}
          onClick={() => onChange(billingPreset)}
        >
          {t4(lang, {
            en: 'Plans & Analytics',
            ar: 'الخطط والتحليلات',
            nl: 'Pakketten & analyses',
            de: 'Pläne & Analysen',
          })}
        </button>
        <button
          type="button"
          className={`au-perm-chip ${matchesExact(minimalPreset) ? 'is-active' : ''}`}
          onClick={() => onChange(minimalPreset)}
        >
          {t4(lang, {
            en: 'Minimal',
            ar: 'الحد الأدنى',
            nl: 'Minimaal',
            de: 'Minimal',
          })}
        </button>
      </div>

      {/* Group 1: Main Admin Dashboard Tabs */}
      <div className="au-perm-group">
        <div className="au-perm-group-head">
          <span>
            <LayoutGrid size={13} />
            {t4(lang, {
              en: 'Main Dashboard Tabs',
              ar: 'تبويبات لوحة التحكم الرئيسية',
              nl: 'Hoofddashboardtabbladen',
              de: 'Haupt-Dashboard-Tabs',
            })}
            <small>
              ({mainEnabledCount}/{ADMIN_MAIN_TABS.length})
            </small>
          </span>
          <button
            type="button"
            className="au-perm-toggle-all"
            onClick={toggleMainCategory}
          >
            {mainEnabledCount === ADMIN_MAIN_TABS.length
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
        <div className="au-perm-grid">
          {ADMIN_MAIN_TABS.map((item) => {
            const checked = selectedSet.has(item.id);
            return (
              <button
                key={item.id}
                type="button"
                role="checkbox"
                aria-checked={checked}
                className={`au-perm-item ${checked ? 'is-checked' : ''}`}
                onClick={() => togglePermission(item.id)}
              >
                <span className="au-perm-check">
                  {checked && <Check size={11} strokeWidth={3} />}
                </span>
                <span className="au-perm-item-text">{t4(lang, item.label)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Group 2: Admin Settings Sub-Tabs */}
      <div className="au-perm-group">
        <div className="au-perm-group-head">
          <span>
            <Settings size={13} />
            {t4(lang, {
              en: 'Settings Tabs',
              ar: 'تبويبات الإعدادات',
              nl: 'Instellingentabbladen',
              de: 'Einstellungs-Tabs',
            })}
            <small>
              ({settingsEnabledCount}/{ADMIN_SETTINGS_TABS.length})
            </small>
          </span>
          <button
            type="button"
            className="au-perm-toggle-all"
            onClick={toggleSettingsCategory}
          >
            {settingsEnabledCount === ADMIN_SETTINGS_TABS.length
              ? t4(lang, {
                  en: 'Disable All Settings',
                  ar: 'إيقاف كل الإعدادات',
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
        <div className="au-perm-grid">
          {ADMIN_SETTINGS_TABS.map((item) => {
            const checked = selectedSet.has(item.id);
            return (
              <button
                key={item.id}
                type="button"
                role="checkbox"
                aria-checked={checked}
                className={`au-perm-item ${checked ? 'is-checked' : ''}`}
                onClick={() => togglePermission(item.id)}
              >
                <span className="au-perm-check">
                  {checked && <Check size={11} strokeWidth={3} />}
                </span>
                <span className="au-perm-item-text">{t4(lang, item.label)}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   Edit Sub-Admin Permissions Modal
   ========================================================================== */
export function EditAdminPermissionsModal({
  user,
  permissionsMap,
  onClose,
  onSave,
}: {
  user: Invite | null;
  permissionsMap: Record<string, AdminUserPermissionRecord>;
  onClose: () => void;
  onSave: (params: { user: Invite; permissions: string[] }) => Promise<void>;
}) {
  const lang = useUILanguage();
  const dir: 'rtl' | 'ltr' = lang.startsWith('ar') ? 'rtl' : 'ltr';
  const [permissions, setPermissions] = useState<string[]>(ALL_ADMIN_TAB_IDS);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    setPermissions(
      resolveAdminPermissionsForUser(
        user.id,
        permissionsMap,
        user.adminPermissions,
      ),
    );
  }, [user, permissionsMap]);

  if (!user) return null;

  return (
    <RegistrationModalShell
      dir={dir}
      ariaLabel={t4(lang, {
        en: 'Edit Admin Dashboard Permissions',
        ar: 'تعديل صلاحيات لوحة تحكم الأدمن',
        nl: 'Rechten voor beheerdersdashboard bewerken',
        de: 'Admin-Dashboard-Berechtigungen bearbeiten',
      })}
      eyebrow={t4(lang, {
        en: 'Admin Account',
        ar: 'حساب مسؤول',
        nl: 'Beheerdersaccount',
        de: 'Admin-Konto',
      })}
      eyebrowIcon={<ShieldCheck size={13} />}
      title={t4(lang, {
        en: `Admin Permissions — ${user.name || user.email}`,
        ar: `صلاحيات الأدمن — ${user.name || user.email}`,
        nl: `Beheerdersrechten — ${user.name || user.email}`,
        de: `Admin-Berechtigungen — ${user.name || user.email}`,
      })}
      subtitle={t4(lang, {
        en: 'Control which Admin Dashboard modules and settings tabs appear for this administrator.',
        ar: 'حدد الأقسام وتبويبات الإعدادات المسموح لهذا المسؤول بالوصول إليها في لوحة تحكم الأدمن.',
        nl: 'Bepaal welke modules en instellingentabbladen zichtbaar zijn voor deze beheerder.',
        de: 'Legen Sie fest, welche Module und Einstellungs-Tabs für diesen Administrator sichtbar sind.',
      })}
      closeLabel={t4(lang, {
        en: 'Close',
        ar: 'إغلاق',
        nl: 'Sluiten',
        de: 'Schließen',
      })}
      onClose={onClose}
      size="wide"
      asForm
      onSubmit={async (e) => {
        e.preventDefault();
        if (saving) return;
        setSaving(true);
        try {
          await onSave({ user, permissions });
          onClose();
        } finally {
          setSaving(false);
        }
      }}
      footer={
        <div className="au-portal-foot-end">
          <button type="button" className="ob-secondary" onClick={onClose}>
            {t4(lang, {
              en: 'Cancel',
              ar: 'إلغاء',
              nl: 'Annuleren',
              de: 'Abbrechen',
            })}
          </button>
          <button type="submit" className="ob-primary" disabled={saving}>
            <Check size={15} />
            <span>
              {t4(lang, {
                en: 'Save Admin Permissions',
                ar: 'حفظ صلاحيات الأدمن',
                nl: 'Beheerdersrechten opslaan',
                de: 'Admin-Berechtigungen speichern',
              })}
            </span>
          </button>
        </div>
      }
    >
      <AdminPermissionsSelector
        permissions={permissions}
        onChange={setPermissions}
      />
    </RegistrationModalShell>
  );
}

/* ==========================================================================
   Create / Edit Registration Page Link Modal (روابط صفحات التسجيل)
   ========================================================================== */
export function RegistrationLinkModal({
  open,
  editingLink,
  templates,
  agencyUsers,
  agencyPermissionsMap,
  isFreePlanEnabled,
  freePlanName,
  availablePlans = [],
  defaultTrialDays = 14,
  defaultTrialCredits = 100,
  adminWalletCredits = null,
  isPlatformOwner = false,
  isOfficialAffiliateOwner = false,
  onClose,
  onSave,
}: {
  open: boolean;
  editingLink: AdminRegistrationLink | null;
  templates: AgencyAccountTemplate[];
  agencyUsers: Invite[];
  agencyPermissionsMap: Record<string, AgencyUserPermissionRecord>;
  isFreePlanEnabled: boolean;
  freePlanName: string;
  availablePlans?: BillingPlan[];
  defaultTrialDays?: number;
  defaultTrialCredits?: number;
  adminWalletCredits?: number | null;
  isPlatformOwner?: boolean;
  isOfficialAffiliateOwner?: boolean;
  onClose: () => void;
  onSave: (values: {
    id?: string;
    customSlug?: string;
    title: string;
    accountType: RegistrationAccountType;
    routePrefix: RegistrationRoutePrefix;
    targetRoute: string;
    maxAccounts: number;
    existingUsedCount?: number;
    active: boolean;
    applyFreeTrial: boolean;
    trialDays: number | null;
    initialCredits: number | null;
    assignedPlanId: string | null;
    assignedPlanName: string;
    planBillingMode: RegistrationPlanBillingMode;
    userPermissions: string[];
    userTemplateId?: string | null;
    adminPermissions: string[];
  }) => Promise<void>;
}) {
  const lang = useUILanguage();
  const ar = lang.startsWith('ar');
  const dir: 'rtl' | 'ltr' = ar ? 'rtl' : 'ltr';

  const [title, setTitle] = useState('');
  const [accountType, setAccountType] =
    useState<RegistrationAccountType>('USER');
  const [routePrefix, setRoutePrefix] =
    useState<RegistrationRoutePrefix>('register');
  const [customSlug, setCustomSlug] = useState('');
  const [targetRoute, setTargetRoute] = useState('/dashboard');
  const [previewCopied, setPreviewCopied] = useState(false);
  const [maxAccounts, setMaxAccounts] = useState<number>(25);
  const [active, setActive] = useState<boolean>(true);
  const [applyFreeTrial, setApplyFreeTrial] = useState<boolean>(true);
  const [trialDays, setTrialDays] = useState<number>(defaultTrialDays);
  const [initialCredits, setInitialCredits] =
    useState<number>(defaultTrialCredits);
  const [assignedPlanId, setAssignedPlanId] = useState<string>('');
  const [planBillingMode, setPlanBillingMode] =
    useState<RegistrationPlanBillingMode>('trial_grant_only');
  const [userPermissions, setUserPermissions] =
    useState<string[]>(ALL_AGENCY_TAB_IDS);
  const [userTemplateId, setUserTemplateId] = useState<string | null>(null);
  const [copiedUserId, setCopiedUserId] = useState<string | null>(null);
  const [adminPermissions, setAdminPermissions] =
    useState<string[]>(ALL_ADMIN_TAB_IDS);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) return;
    setFormError('');
    setPreviewCopied(false);
    if (editingLink) {
      setTitle(editingLink.title || '');
      setAccountType(editingLink.accountType);
      setRoutePrefix(editingLink.routePrefix || 'register');
      setCustomSlug(editingLink.id);
      setTargetRoute(
        editingLink.targetRoute ||
          (editingLink.accountType === 'ADMIN' ? '/admin/dashboard' : '/dashboard'),
      );
      setMaxAccounts(editingLink.maxAccounts);
      setActive(editingLink.active);
      setApplyFreeTrial(editingLink.applyFreeTrial);
      setTrialDays(
        editingLink.trialDays !== null && editingLink.trialDays !== undefined
          ? editingLink.trialDays
          : defaultTrialDays,
      );
      setInitialCredits(
        editingLink.initialCredits !== null &&
          editingLink.initialCredits !== undefined
          ? editingLink.initialCredits
          : editingLink.planBillingMode === 'complimentary'
            ? 0
            : defaultTrialCredits,
      );
      setAssignedPlanId(editingLink.assignedPlanId || '');
      setPlanBillingMode(editingLink.planBillingMode || 'trial_grant_only');
      setUserPermissions(
        normalizeAgencyPermissions(editingLink.userPermissions),
      );
      setUserTemplateId(editingLink.userTemplateId ?? null);
      setCopiedUserId(null);
      setAdminPermissions(
        normalizeAdminPermissions(editingLink.adminPermissions),
      );
    } else {
      setTitle('');
      setAccountType('USER');
      setRoutePrefix('register');
      setCustomSlug(generateRegistrationLinkSlug());
      setTargetRoute('/dashboard');
      setMaxAccounts(25);
      setActive(true);
      setApplyFreeTrial(true);
      setTrialDays(defaultTrialDays);
      setInitialCredits(defaultTrialCredits);
      setAssignedPlanId('');
      setPlanBillingMode('trial_grant_only');
      setUserPermissions([...ALL_AGENCY_TAB_IDS]);
      setUserTemplateId(null);
      setCopiedUserId(null);
      setAdminPermissions([...ALL_ADMIN_TAB_IDS]);
    }
  }, [open, editingLink, isFreePlanEnabled, defaultTrialDays, defaultTrialCredits]);

  if (!open) return null;

  const existingUsed = editingLink?.usedCount || 0;
  const isUnlimitedLimit = Number(maxAccounts) === 0;
  const effectiveSlug = editingLink
    ? editingLink.id
    : sanitizeRegistrationLinkSlug(customSlug) || 'new-link';
  const boundPreviewUrl = buildRegistrationPageUrl(effectiveSlug, routePrefix);

  const selectedPlan =
    availablePlans.find((p) => p.id === assignedPlanId) || null;
  const getPlanDisplayName = (p: BillingPlan): string => {
    if (typeof p.name === 'object' && p.name !== null) {
      return ar ? p.name.ar || p.name.en : p.name.en || p.name.ar;
    }
    return String(p.name || p.id);
  };
  const selectedPlanName = selectedPlan
    ? getPlanDisplayName(selectedPlan)
    : editingLink?.assignedPlanId === assignedPlanId
      ? editingLink?.assignedPlanName || ''
      : '';
  const selectedPlanCredits =
    selectedPlan?.aiCredits ?? selectedPlan?.credits ?? 0;
  const effectiveMode: RegistrationPlanBillingMode =
    planBillingMode === 'complimentary' && !assignedPlanId
      ? 'trial_grant_only'
      : planBillingMode;

  const supportsPlanBilling =
    accountType === 'USER' || accountType === 'ADMIN';
  const perSignupWalletCost =
    !supportsPlanBilling
      ? 0
      : effectiveMode === 'complimentary' && selectedPlan
        ? selectedPlanCredits + Math.max(0, Math.trunc(Number(initialCredits) || 0))
        : effectiveMode === 'payment_required' && !applyFreeTrial
          ? 0
          : applyFreeTrial
            ? Math.max(0, Math.trunc(Number(initialCredits) || 0))
            : 0;
  const hasWalletWarning =
    !isPlatformOwner &&
    adminWalletCredits !== null &&
    perSignupWalletCost > adminWalletCredits;

  const targetRouteOptions =
    accountType === 'AFFILIATE'
      ? [
          {
            value: '/affiliate',
            label: t4(lang, {
              en: 'Affiliate Partner Portal (/affiliate)',
              ar: 'بوابة الشركاء والمسوقين (/affiliate)',
              nl: 'Partnerportaal (/affiliate)',
              de: 'Partnerportal (/affiliate)',
            }),
          },
        ]
      : accountType === 'ADMIN'
      ? [
          {
            value: '/admin/dashboard',
            label: t4(lang, {
              en: 'Admin Dashboard (/admin/dashboard)',
              ar: 'لوحة تحكم الأدمن (/admin/dashboard)',
              nl: 'Admin-dashboard (/admin/dashboard)',
              de: 'Admin-Dashboard (/admin/dashboard)',
            }),
          },
          {
            value: '/admin/users',
            label: t4(lang, {
              en: 'Sub-Accounts (/admin/users)',
              ar: 'الحسابات الفرعية (/admin/users)',
              nl: 'Subaccounts (/admin/users)',
              de: 'Unterkonten (/admin/users)',
            }),
          },
          {
            value: '/admin/plans',
            label: t4(lang, {
              en: 'Plans & Subscriptions (/admin/plans)',
              ar: 'الباقات والاشتراكات (/admin/plans)',
              nl: 'Pakketten & abonnementen (/admin/plans)',
              de: 'Tarife & Abonnements (/admin/plans)',
            }),
          },
          {
            value: '/admin/funnels',
            label: t4(lang, {
              en: 'Funnels & Templates Hub (/admin/funnels)',
              ar: 'مركز المسارات والقوالب (/admin/funnels)',
              nl: 'Funnels & sjablonen (/admin/funnels)',
              de: 'Funnels & Vorlagen (/admin/funnels)',
            }),
          },
        ]
      : [
          {
            value: '/dashboard',
            label: t4(lang, {
              en: 'Workspace Home (/dashboard)',
              ar: 'الرئيسية لمساحة العمل (/dashboard)',
              nl: 'Werkruimte start (/dashboard)',
              de: 'Arbeitsbereich Start (/dashboard)',
            }),
          },
          {
            value: '/dashboard/funnels',
            label: t4(lang, {
              en: 'Funnels & Websites (/dashboard/funnels)',
              ar: 'المسارات والمواقع (/dashboard/funnels)',
              nl: 'Funnels & websites (/dashboard/funnels)',
              de: 'Funnels & Websites (/dashboard/funnels)',
            }),
          },
          {
            value: '/dashboard/booking',
            label: t4(lang, {
              en: 'Booking & Calendar (/dashboard/booking)',
              ar: 'الحجوزات والتقويم (/dashboard/booking)',
              nl: 'Boekingen & agenda (/dashboard/booking)',
              de: 'Buchungen & Kalender (/dashboard/booking)',
            }),
          },
          {
            value: '/dashboard/crm',
            label: t4(lang, {
              en: 'CRM & Pipeline (/dashboard/crm)',
              ar: 'إدارة العملاء CRM (/dashboard/crm)',
              nl: 'CRM & pipeline (/dashboard/crm)',
              de: 'CRM & Pipeline (/dashboard/crm)',
            }),
          },
          {
            value: '/dashboard/copilot',
            label: t4(lang, {
              en: 'AI Copilot (/dashboard/copilot)',
              ar: 'المساعد الذكي (/dashboard/copilot)',
              nl: 'AI Copilot (/dashboard/copilot)',
              de: 'KI-Copilot (/dashboard/copilot)',
            }),
          },
          {
            value: '/dashboard/products',
            label: t4(lang, {
              en: 'Products & Payments (/dashboard/products)',
              ar: 'المنتجات والمدفوعات (/dashboard/products)',
              nl: 'Producten & betalingen (/dashboard/products)',
              de: 'Produkte & Zahlungen (/dashboard/products)',
            }),
          },
          {
            value: '/dashboard/settings/billing?tab=plans',
            label: t4(lang, {
              en: 'Plans & Billing (/dashboard/settings/billing)',
              ar: 'الباقات والفوترة (/dashboard/settings/billing)',
              nl: 'Pakketten & facturatie (/dashboard/settings/billing)',
              de: 'Tarife & Abrechnung (/dashboard/settings/billing)',
            }),
          },
        ];

  const accountTypeCards: Array<{
    type: RegistrationAccountType;
    icon: React.ReactNode;
    title: string;
    hint: string;
  }> = [
    {
      type: 'USER',
      icon: <Users size={17} />,
      title: t4(lang, {
        en: 'User',
        ar: 'مستخدم',
        nl: 'Gebruiker',
        de: 'Benutzer',
      }),
      hint: t4(lang, {
        en: 'Standard client workspace',
        ar: 'مساحة عمل عميل قياسية',
        nl: 'Standaard klantwerkruimte',
        de: 'Standard-Kundenarbeitsbereich',
      }),
    },
    {
      type: 'AGENCY',
      icon: <Building2 size={17} />,
      title: t4(lang, {
        en: 'Agency User',
        ar: 'مستخدم وكالة',
        nl: 'Bureaugebruiker',
        de: 'Agentur-Benutzer',
      }),
      hint: t4(lang, {
        en: 'Custom User Dashboard tabs',
        ar: 'صلاحيات مخصصة للوحة المستخدم',
        nl: 'Aangepaste dashboardtabbladen',
        de: 'Angepasste Benutzer-Tabs',
      }),
    },
    {
      type: 'ADMIN',
      icon: <ShieldCheck size={17} />,
      title: t4(lang, {
        en: 'Admin',
        ar: 'مسؤول',
        nl: 'Beheerder',
        de: 'Administrator',
      }),
      hint: t4(lang, {
        en: 'Custom Admin Dashboard tabs',
        ar: 'صلاحيات مخصصة للوحة الأدمن',
        nl: 'Aangepaste beheerderstabbladen',
        de: 'Angepasste Admin-Tabs',
      }),
    },
    ...(isOfficialAffiliateOwner || editingLink?.accountType === 'AFFILIATE'
      ? [
          {
            type: 'AFFILIATE' as RegistrationAccountType,
            icon: <Sparkles size={17} />,
            title: t4(lang, {
              en: 'Affiliate Partner',
              ar: 'شريك بالعمولة',
              nl: 'Affiliate partner',
              de: 'Affiliate-Partner',
            }),
            hint: t4(lang, {
              en: 'Free affiliate enrollment',
              ar: 'تسجيل مجاني كمسوّق بالعمولة',
              nl: 'Gratis affiliate-registratie',
              de: 'Kostenlose Affiliate-Anmeldung',
            }),
          },
        ]
      : []),
  ];

  return (
    <RegistrationModalShell
      dir={dir}
      ariaLabel={
        editingLink
          ? t4(lang, {
              en: 'Edit Registration Page Link',
              ar: 'تعديل رابط صفحة التسجيل',
              nl: 'Registratielink bewerken',
              de: 'Registrierungslink bearbeiten',
            })
          : t4(lang, {
              en: 'Create Registration Page Link',
              ar: 'إنشاء رابط صفحة تسجيل',
              nl: 'Registratielink aanmaken',
              de: 'Registrierungslink erstellen',
            })
      }
      eyebrow={t4(lang, {
        en: 'Self-Registration Link',
        ar: 'رابط تسجيل مخصص للأدمن',
        nl: 'Zelfregistratielink',
        de: 'Selbstregistrierungslink',
      })}
      eyebrowIcon={<Link2 size={13} />}
      title={
        editingLink
          ? t4(lang, {
              en: 'Edit Registration Page Link',
              ar: 'تعديل رابط صفحة التسجيل',
              nl: 'Registratiepaginalink bewerken',
              de: 'Registrierungsseiten-Link bearbeiten',
            })
          : t4(lang, {
              en: 'Create Registration Page Link',
              ar: 'إنشاء رابط صفحة تسجيل جديد',
              nl: 'Nieuwe registratiepaginalink',
              de: 'Neuen Registrierungsseiten-Link erstellen',
            })
      }
      subtitle={t4(lang, {
        en: 'Accounts registered through this link are automatically created and scoped strictly under your Admin account.',
        ar: 'جميع الحسابات المسجلة عبر هذا الرابط تُنشأ وتُربط تلقائياً وبشكل حصري تحت حسابك كمسؤول.',
        nl: 'Accounts die via deze link worden geregistreerd, vallen strikt onder uw beheerdersaccount.',
        de: 'Über diesen Link registrierte Konten werden automatisch strikt Ihrem Admin-Konto zugeordnet.',
      })}
      closeLabel={t4(lang, {
        en: 'Close',
        ar: 'إغلاق',
        nl: 'Sluiten',
        de: 'Schließen',
      })}
      onClose={onClose}
      size="wide"
      asForm
      onSubmit={async (e) => {
        e.preventDefault();
        if (saving) return;
        const parsedLimit = Math.trunc(Number(maxAccounts));
        if (!Number.isFinite(parsedLimit) || parsedLimit < 0) {
          setFormError(
            t4(lang, {
              en: 'Max accounts limit must be 0 (Unlimited) or a positive number.',
              ar: 'يجب أن يكون الحد الأقصى لعدد الحسابات 0 (غير محدود) أو رقماً موجباً.',
              nl: 'Het maximum aantal accounts moet 0 (onbeperkt) of een positief getal zijn.',
              de: 'Das Kontolimit muss 0 (unbegrenzt) oder eine positive Zahl sein.',
            }),
          );
          return;
        }
        if (parsedLimit > 0 && existingUsed > 0 && parsedLimit < existingUsed) {
          setFormError(
            t4(lang, {
              en: `Max accounts limit must be 0 (Unlimited) or at least ${existingUsed}.`,
              ar: `يجب أن يكون الحد الأقصى 0 (غير محدود) أو ${existingUsed} على الأقل.`,
              nl: `Het maximum aantal accounts moet 0 (onbeperkt) of minimaal ${existingUsed} zijn.`,
              de: `Das Kontolimit muss 0 (unbegrenzt) oder mindestens ${existingUsed} betragen.`,
            }),
          );
          return;
        }
        if (!editingLink) {
          const cleaned = sanitizeRegistrationLinkSlug(customSlug);
          if (cleaned.length < 3) {
            setFormError(
              t4(lang, {
                en: 'Registration link slug must be at least 3 characters (letters, numbers, dashes, or underscores).',
                ar: 'يجب أن يتكون معرّف رابط التسجيل من 3 أحرف أو أرقام على الأقل.',
                nl: 'De registratielink-slug moet minimaal 3 tekens bevatten.',
                de: 'Der Registrierungslink-Slug muss mindestens 3 Zeichen lang sein.',
              }),
            );
            return;
          }
        }
        if (supportsPlanBilling && effectiveMode === 'complimentary' && !assignedPlanId) {
          setFormError(
            t4(lang, {
              en: 'Select a specific plan to enable Complimentary / Admin-Granted mode.',
              ar: 'يرجى اختيار باقة محددة لتفعيل وضع المنح المجاني من الأدمن.',
              nl: 'Selecteer een pakket om de gratis beheerdersmodus in te schakelen.',
              de: 'Wählen Sie einen Tarif aus, um den kostenlosen Admin-Modus zu aktivieren.',
            }),
          );
          return;
        }
        setFormError('');
        setSaving(true);
        try {
          const defaultLabel =
            accountType === 'AGENCY'
              ? t4(lang, {
                  en: 'Agency User Registration',
                  ar: 'رابط تسجيل مستخدمي الوكالة',
                  nl: 'Registratie bureaugebruiker',
                  de: 'Agentur-Benutzer-Registrierung',
                })
              : accountType === 'ADMIN'
                ? t4(lang, {
                    en: 'Admin Registration',
                    ar: 'رابط تسجيل المسؤولين',
                    nl: 'Beheerdersregistratie',
                    de: 'Admin-Registrierung',
                  })
                : t4(lang, {
                    en: 'Client Account Registration',
                    ar: 'رابط تسجيل العملاء',
                    nl: 'Klantregistratie',
                    de: 'Kundenregistrierung',
                  });

          const normalizedTarget =
            accountType === 'AFFILIATE'
              ? '/affiliate'
              : accountType === 'ADMIN'
                ? targetRoute.startsWith('/admin')
                  ? targetRoute
                  : '/admin/dashboard'
                : targetRoute.startsWith('/dashboard')
                  ? targetRoute
                  : '/dashboard';
          const parsedTrialDays = Math.max(
            0,
            Math.min(365, Math.trunc(Number(trialDays) || 0)),
          );
          const parsedInitialCredits = Math.max(
            0,
            Math.min(10000000, Math.trunc(Number(initialCredits) || 0)),
          );

          await onSave({
            id: editingLink?.id,
            customSlug: editingLink ? undefined : sanitizeRegistrationLinkSlug(customSlug),
            title: title.trim() || defaultLabel,
            accountType,
            routePrefix,
            targetRoute: normalizedTarget,
            maxAccounts: parsedLimit,
            existingUsedCount: editingLink?.usedCount,
            active,
            applyFreeTrial:
              supportsPlanBilling
                ? effectiveMode === 'complimentary'
                  ? false
                  : applyFreeTrial
                : false,
            trialDays:
              supportsPlanBilling
                ? effectiveMode === 'complimentary'
                  ? null
                  : applyFreeTrial
                    ? Math.max(1, parsedTrialDays || defaultTrialDays)
                    : 0
                : 0,
            initialCredits:
              supportsPlanBilling
                ? effectiveMode === 'complimentary'
                  ? parsedInitialCredits
                  : applyFreeTrial
                    ? parsedInitialCredits
                    : 0
                : 0,
            assignedPlanId:
              (supportsPlanBilling || accountType === 'AFFILIATE') && assignedPlanId ? assignedPlanId : null,
            assignedPlanName:
              (supportsPlanBilling || accountType === 'AFFILIATE') && assignedPlanId ? selectedPlanName : '',
            planBillingMode:
              supportsPlanBilling ? effectiveMode : 'trial_grant_only',
            userPermissions,
            userTemplateId,
            adminPermissions,
          });
          onClose();
        } catch (err) {
          setFormError(
            err instanceof Error ? err.message : String(err || 'Error'),
          );
        } finally {
          setSaving(false);
        }
      }}
      footer={
        <div className="au-portal-foot-between">
          <label className="au-tpl-active-switch-inline">
            <button
              type="button"
              role="switch"
              aria-checked={active}
              className={`ob-toggle ${active ? 'on' : ''}`}
              onClick={() => setActive((v) => !v)}
            >
              <span />
            </button>
            <span>
              {active
                ? t4(lang, {
                    en: 'Link Active (Accepting Signups)',
                    ar: 'الرابط نشط (يستقبل التسجيلات)',
                    nl: 'Link actief (open voor registratie)',
                    de: 'Link aktiv (Registrierungen offen)',
                  })
                : t4(lang, {
                    en: 'Link Inactive (Paused)',
                    ar: 'الرابط غير نشط (متوقف مؤقتاً)',
                    nl: 'Link inactief (gepauzeerd)',
                    de: 'Link inaktiv (pausiert)',
                  })}
            </span>
          </label>

          <div className="au-portal-foot-end">
            <button type="button" className="ob-secondary" onClick={onClose}>
              {t4(lang, {
                en: 'Cancel',
                ar: 'إلغاء',
                nl: 'Annuleren',
                de: 'Abbrechen',
              })}
            </button>
            <button type="submit" className="ob-primary" disabled={saving}>
              <Check size={15} />
              <span>
                {editingLink
                  ? t4(lang, {
                      en: 'Save Changes',
                      ar: 'حفظ التعديلات',
                      nl: 'Wijzigingen opslaan',
                      de: 'Änderungen speichern',
                    })
                  : t4(lang, {
                      en: 'Create Registration Link',
                      ar: 'إنشاء رابط التسجيل',
                      nl: 'Registratielink aanmaken',
                      de: 'Registrierungslink erstellen',
                    })}
              </span>
            </button>
          </div>
        </div>
      }
    >
      {/* 1. Account Type Selector */}
      <div className="au-modal-field">
        <span className="au-modal-field-label">
          {t4(lang, {
            en: 'Account Type',
            ar: 'نوع الحسابات',
            nl: 'Accounttype',
            de: 'Kontotyp',
          })}
        </span>
        <div className="au-create-modes">
          {accountTypeCards.map((card) => {
            const selected = accountType === card.type;
            return (
              <button
                key={card.type}
                type="button"
                className={`au-mode-card ${selected ? 'is-selected' : ''}`}
                onClick={() => {
                  setAccountType(card.type);
                  setTargetRoute((curr) => {
                    if (card.type === 'AFFILIATE') {
                      return '/affiliate';
                    }
                    if (card.type === 'ADMIN') {
                      return curr.startsWith('/admin') ? curr : '/admin/dashboard';
                    }
                    return curr.startsWith('/dashboard') ? curr : '/dashboard';
                  });
                }}
              >
                <span className="au-mode-icon">{card.icon}</span>
                <span className="au-mode-text">
                  <b>{card.title}</b>
                  <small>{card.hint}</small>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Link Title + Max Accounts Limit */}
      <div className="au-form-two-col">
        <label className="au-modal-field">
          <span>
            {t4(lang, {
              en: 'Link Title / Label',
              ar: 'اسم / عنوان الرابط',
              nl: 'Linktitel / label',
              de: 'Link-Titel / Bezeichnung',
            })}
          </span>
          <input
            type="text"
            className="au-modal-input"
            maxLength={100}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t4(lang, {
              en: 'e.g. Q4 Clients Registration Link',
              ar: 'مثال: رابط تسجيل عملاء الباقة الأساسية',
              nl: 'bijv. Klantregistratielink',
              de: 'z. B. Kunden-Registrierungslink',
            })}
          />
        </label>

        <label className="au-modal-field">
          <span className="au-reg-limit-label-row">
            <span>
              {t4(lang, {
                en: 'Max Accounts Limit',
                ar: 'الحد الأقصى لعدد الحسابات',
                nl: 'Maximaal aantal accounts',
                de: 'Maximale Kontenanzahl',
              })}
            </span>
            {isUnlimitedLimit && (
              <span className="au-reg-unlimited-pill">
                <InfinityIcon size={12} />
                <span>
                  {t4(lang, {
                    en: 'Unlimited',
                    ar: 'غير محدود',
                    nl: 'Onbeperkt',
                    de: 'Unbegrenzt',
                  })}
                </span>
              </span>
            )}
          </span>
          <input
            type="number"
            className="au-modal-input"
            min={0}
            max={100000}
            required
            dir="ltr"
            value={maxAccounts}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === '') {
                setMaxAccounts(0);
                return;
              }
              const parsed = Math.trunc(Number(raw));
              setMaxAccounts(
                Number.isFinite(parsed) && parsed >= 0
                  ? Math.min(100000, parsed)
                  : 0,
              );
            }}
          />
          <small className="au-reg-limit-hint">
            {isUnlimitedLimit
              ? t4(lang, {
                  en: '0 = Unlimited accounts (no registration cap).',
                  ar: 'القيمة 0 = عدد حسابات غير محدود عبر هذا الرابط.',
                  nl: '0 = Onbeperkt aantal accounts.',
                  de: '0 = Unbegrenzte Anzahl an Konten.',
                })
              : t4(lang, {
                  en: 'Enter 0 for unlimited accounts.',
                  ar: 'أدخل 0 لجعل عدد الحسابات غير محدود.',
                  nl: 'Voer 0 in voor onbeperkte accounts.',
                  de: '0 eingeben für unbegrenzte Konten.',
                })}
            {editingLink && editingLink.usedCount > 0
              ? ` · ${t4(lang, {
                  en: `Registered so far: ${editingLink.usedCount}`,
                  ar: `المسجلون حالياً: ${editingLink.usedCount}`,
                  nl: `Geregistreerd: ${editingLink.usedCount}`,
                  de: `Bereits registriert: ${editingLink.usedCount}`,
                })}`
              : ''}
          </small>
        </label>
      </div>

      {/* 2.5 Registration Link Route Binding & Post-Signup Target Route */}
      <div className="au-reg-binding-card">
        <div className="au-reg-binding-head">
          <span className="au-reg-binding-title">
            <Link2 size={14} />
            <span>
              {t4(lang, {
                en: 'Registration Link & Target Route Binding',
                ar: 'ربط رابط صفحة التسجيل ومسار التوجيه',
                nl: 'Registratielink & doelroute koppeling',
                de: 'Registrierungslink & Zielrouten-Bindung',
              })}
            </span>
          </span>
          <button
            type="button"
            className={`au-reg-copy-mini ${previewCopied ? 'is-copied' : ''}`}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(boundPreviewUrl);
                setPreviewCopied(true);
                window.setTimeout(() => setPreviewCopied(false), 1800);
              } catch {
                /* ignore clipboard denial */
              }
            }}
          >
            {previewCopied ? <Check size={12} /> : <Copy size={12} />}
            <span>
              {previewCopied
                ? t4(lang, {
                    en: 'Copied',
                    ar: 'تم النسخ',
                    nl: 'Gekopieerd',
                    de: 'Kopiert',
                  })
                : t4(lang, {
                    en: 'Copy Bound URL',
                    ar: 'نسخ الرابط المرتبط',
                    nl: 'URL kopiëren',
                    de: 'URL kopieren',
                  })}
            </span>
          </button>
        </div>

        <div className="au-form-two-col">
          <div className="au-modal-field">
            <span>
              {t4(lang, {
                en: 'Registration Link URL / Slug',
                ar: 'مسار ومعرّف رابط التسجيل',
                nl: 'Registratielink URL / slug',
                de: 'Registrierungslink-Pfad / Slug',
              })}
            </span>
            <div className="au-reg-slug-composer" dir="ltr">
              <select
                aria-label={t4(lang, {
                  en: 'Registration route prefix',
                  ar: 'بادئة مسار التسجيل',
                  nl: 'Registratieroute-prefix',
                  de: 'Registrierungsrouten-Präfix',
                })}
                className="au-reg-prefix-select"
                value={routePrefix}
                onChange={(e) =>
                  setRoutePrefix(
                    e.target.value === 'signup' ? 'signup' : 'register',
                  )
                }
              >
                <option value="register">/register/</option>
                <option value="signup">/signup/</option>
              </select>
              <input
                type="text"
                className="au-reg-slug-input"
                value={editingLink ? editingLink.id : customSlug}
                readOnly={Boolean(editingLink)}
                maxLength={64}
                placeholder="vip-clients"
                onChange={(e) => {
                  if (editingLink) return;
                  setCustomSlug(
                    e.target.value.toLowerCase().replace(/[^a-z0-9_-]+/g, '-'),
                  );
                }}
              />
              {!editingLink && (
                <button
                  type="button"
                  className="au-reg-slug-gen-btn"
                  onClick={() => setCustomSlug(generateRegistrationLinkSlug())}
                  title={t4(lang, {
                    en: 'Generate random link slug',
                    ar: 'توليد معرّف عشوائي للرابط',
                    nl: 'Genereer willekeurige slug',
                    de: 'Zufälligen Slug generieren',
                  })}
                >
                  <RefreshCw size={13} />
                </button>
              )}
            </div>
            <small className="au-reg-limit-hint" dir="ltr" title={boundPreviewUrl}>
              {boundPreviewUrl}
            </small>
          </div>

          <div className="au-modal-field">
            <span>
              {t4(lang, {
                en: 'Post-Signup Target Route',
                ar: 'الوجهة بعد التسجيل (المسار المستهدف)',
                nl: 'Doelroute na registratie',
                de: 'Zielroute nach Registrierung',
              })}
            </span>
            <Combobox
              label={t4(lang, {
                en: 'Post-Signup Target Route',
                ar: 'الوجهة بعد التسجيل',
                nl: 'Doelroute na registratie',
                de: 'Zielroute nach Registrierung',
              })}
              value={targetRoute}
              dir={dir}
              portal={true}
              options={targetRouteOptions}
              onChange={(val) => setTargetRoute(val)}
            />
            <small className="au-reg-limit-hint">
              {supportsPlanBilling && effectiveMode === 'payment_required'
                ? t4(lang, {
                    en: 'Note: "Requires Payment / Approval" opens Checkout first before entering workspace.',
                    ar: 'ملاحظة: وضع "يتطلب الدفع / الموافقة" يوجّه المسجل إلى الدفع أولاً قبل تفعيل الباقة.',
                    nl: 'Let op: "Betaling vereist" opent eerst de betaalpagina.',
                    de: 'Hinweis: "Zahlung erforderlich" öffnet zuerst den Checkout.',
                  })
                : t4(lang, {
                    en: 'Page users land on immediately after completing registration.',
                    ar: 'الصفحة التي ينتقل إليها المستخدم مباشرةً فور إتمام التسجيل.',
                    nl: 'Pagina waar gebruikers direct na registratie terechtkomen.',
                    de: 'Seite, auf die Benutzer direkt nach der Registrierung geleitet werden.',
                  })}
            </small>
          </div>
        </div>
      </div>

      {/* 3. Conditional Fields by Account Type */}
      {supportsPlanBilling && (
        <div className="au-reg-entitlements-card">
          {/* 3A. Plan Assignment */}
          <div className="au-modal-field">
            <span className="au-reg-limit-label-row">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Gem size={14} style={{ color: 'var(--au-accent)' }} />
                <span>
                  {t4(lang, {
                    en: 'Assigned Subscription Plan (Optional)',
                    ar: 'تعيين باقة اشتراك محددة (اختياري)',
                    nl: 'Toegewezen abonnementspakket (optioneel)',
                    de: 'Zugewiesener Abonnement-Tarif (optional)',
                  })}
                </span>
              </span>
              {!isPlatformOwner && adminWalletCredits !== null && (
                <span className="au-reg-wallet-pill">
                  <Wallet size={11} />
                  <span>
                    {t4(lang, {
                      en: `Your Wallet: ${adminWalletCredits.toLocaleString('en-US')} cr`,
                      ar: `رصيد محفظتك: ${adminWalletCredits.toLocaleString('en-US')} رصيد`,
                      nl: `Uw wallet: ${adminWalletCredits.toLocaleString('en-US')} cr`,
                      de: `Ihr Guthaben: ${adminWalletCredits.toLocaleString('en-US')} Cr`,
                    })}
                  </span>
                </span>
              )}
            </span>

            <Combobox
              label={t4(lang, {
                en: 'Select plan to bind to this link',
                ar: 'اختر الباقة المرتبطة بهذا الرابط',
                nl: 'Selecteer pakket voor deze link',
                de: 'Tarif für diesen Link auswählen',
              })}
              value={assignedPlanId}
              dir={dir}
              portal={true}
              options={[
                {
                  value: '',
                  label: t4(lang, {
                    en: 'None — Free Trial / Custom Credit Grant Only',
                    ar: 'بدون باقة محددة — تجربة مجانية / منح رصيد مبدئي فقط',
                    nl: 'Geen — Alleen gratis proefperiode / startcredits',
                    de: 'Keiner — Nur kostenlose Testversion / Startguthaben',
                  }),
                },
                ...availablePlans.map((p) => {
                  const pName = getPlanDisplayName(p);
                  const pCredits = p.aiCredits ?? p.credits ?? 0;
                  const cycleTag =
                    p.billingType === 'monthly'
                      ? t4(lang, { en: 'mo', ar: 'شهري', nl: 'mnd', de: 'Mon.' })
                      : p.billingType === 'annual'
                        ? t4(lang, { en: 'yr', ar: 'سنوي', nl: 'jr', de: 'Jahr' })
                        : p.billingType === 'lifetime'
                          ? t4(lang, { en: 'lifetime', ar: 'مدى الحياة', nl: 'levenslang', de: 'lebenslang' })
                          : `${p.durationDays || 30}d`;
                  return {
                    value: p.id,
                    label: `${pName} — ${p.currency} ${p.price}/${cycleTag}`,
                    badge: `${pCredits.toLocaleString('en-US')} cr`,
                  };
                }),
              ]}
              onChange={(nextPlanId) => {
                setAssignedPlanId(nextPlanId);
                if (!nextPlanId && planBillingMode === 'complimentary') {
                  setPlanBillingMode('trial_grant_only');
                  setInitialCredits(defaultTrialCredits);
                }
              }}
            />
          </div>

          {/* 3B. Explicit Auditable Billing Mode Selector */}
          <div className="au-modal-field">
            <span className="au-modal-field-label">
              {t4(lang, {
                en: 'Signup Billing & Entitlement Mode',
                ar: 'وضع الفوترة وتفعيل الاستحقاقات عند التسجيل',
                nl: 'Facturerings- & activatiemodus bij registratie',
                de: 'Abrechnungs- & Berechtigungsmodus bei Registrierung',
              })}
            </span>
            <div className="au-reg-billing-modes">
              <button
                type="button"
                className={`au-reg-bmode-card ${effectiveMode === 'trial_grant_only' ? 'is-selected' : ''}`}
                onClick={() => {
                  const wasComp = effectiveMode === 'complimentary';
                  setPlanBillingMode('trial_grant_only');
                  if (wasComp && initialCredits === 0) {
                    setInitialCredits(defaultTrialCredits);
                  }
                }}
              >
                <div className="au-reg-bmode-top">
                  <Gift size={15} />
                  <b>
                    {t4(lang, {
                      en: 'Trial / Grant only',
                      ar: 'تجربة / منح رصيد فقط',
                      nl: 'Alleen proef / starttegoed',
                      de: 'Nur Testversion / Startguthaben',
                    })}
                  </b>
                  <span className="au-reg-bmode-tag is-safe">
                    {t4(lang, {
                      en: 'Default',
                      ar: 'افتراضي آمن',
                      nl: 'Standaard',
                      de: 'Standard',
                    })}
                  </span>
                </div>
                <small>
                  {t4(lang, {
                    en: 'Activates trial days + bonus credits immediately without fabricating paid revenue.',
                    ar: 'يفعّل أيام التجربة والرصيد المجاني فوراً دون تسجيل إيرادات مدفوعة وهمية.',
                    nl: 'Activeert proefdagen + bonuscredits direct zonder betaalde omzet te vervalsen.',
                    de: 'Aktiviert Testtage + Bonus-Credits sofort ohne fiktiven Umsatz.',
                  })}
                </small>
              </button>

              <button
                type="button"
                className={`au-reg-bmode-card ${effectiveMode === 'payment_required' ? 'is-selected' : ''}`}
                onClick={() => {
                  setPlanBillingMode('payment_required');
                  setApplyFreeTrial(false);
                }}
              >
                <div className="au-reg-bmode-top">
                  <CreditCard size={15} />
                  <b>
                    {t4(lang, {
                      en: 'Requires Payment / Approval',
                      ar: 'يتطلب الدفع / موافقة الطلب',
                      nl: 'Betaling / goedkeuring vereist',
                      de: 'Zahlung / Freigabe erforderlich',
                    })}
                  </b>
                </div>
                <small>
                  {t4(lang, {
                    en: 'Routes through Checkout or Requests approval before activating paid plan entitlements.',
                    ar: 'يوجّه المشترك لإتمام الدفع أو اعتماد طلبه في الطلبات قبل تفعيل مزايا الباقة.',
                    nl: 'Leidt via afrekenen of goedkeuring voordat betaalde rechten actief worden.',
                    de: 'Leitet über Checkout oder Anfrage-Freigabe vor Aktivierung des Tarifs.',
                  })}
                </small>
              </button>

              <button
                type="button"
                disabled={!assignedPlanId}
                className={`au-reg-bmode-card ${effectiveMode === 'complimentary' ? 'is-selected' : ''} ${!assignedPlanId ? 'is-disabled' : ''}`}
                onClick={() => {
                  if (!assignedPlanId) return;
                  setPlanBillingMode('complimentary');
                  if (initialCredits === defaultTrialCredits) {
                    setInitialCredits(0);
                  }
                }}
                title={
                  !assignedPlanId
                    ? t4(lang, {
                        en: 'Select an Assigned Plan above first',
                        ar: 'اختر باقة اشتراك محددة أعلاه أولاً',
                        nl: 'Selecteer eerst hierboven een pakket',
                        de: 'Wählen Sie oben zuerst einen Tarif aus',
                      })
                    : undefined
                }
              >
                <div className="au-reg-bmode-top">
                  <ShieldCheck size={15} />
                  <b>
                    {t4(lang, {
                      en: 'Complimentary / Admin-Granted',
                      ar: 'مجاني ممنوح من الأدمن',
                      nl: 'Gratis / Door admin toegekend',
                      de: 'Kostenlos / Vom Admin gewährt',
                    })}
                  </b>
                  <span className="au-reg-bmode-tag is-audit">
                    $0 MRR
                  </span>
                </div>
                <small>
                  {t4(lang, {
                    en: 'Activates plan as an auditable $0 admin grant (never inflates MRR) using your credit wallet.',
                    ar: 'يفعّل الباقة كمنحة موثقة بقيمة 0 (لا تضخّم الإيرادات MRR) مع خصم الرصيد من محفظتك.',
                    nl: 'Activeert pakket als $0 beheerdersgift zonder MRR te verhogen, uit uw wallet.',
                    de: 'Aktiviert den Tarif als dokumentierte 0-$-Admin-Zuteilung ohne MRR-Aufblähung.',
                  })}
                </small>
              </button>
            </div>
          </div>

          {/* 3C. Trial Days & Free/Bonus Credits Configuration */}
          {effectiveMode !== 'complimentary' ? (
            <div className="au-reg-trial-config">
              <div className="au-freeplan-switch-card" style={{ marginBottom: 0 }}>
                <div style={{ minWidth: 0 }}>
                  <b>
                    {t4(lang, {
                      en: 'Apply Free Trial & Initial Credits on Signup',
                      ar: 'تفعيل فترة التجربة المجانية والرصيد المبدئي عند التسجيل',
                      nl: 'Gratis proefperiode & startcredits toepassen bij registratie',
                      de: 'Kostenlose Testphase & Startguthaben bei Registrierung aktivieren',
                    })}
                  </b>
                  <span>
                    {applyFreeTrial
                      ? t4(lang, {
                          en: `Grants ${Math.max(1, trialDays || defaultTrialDays)} trial day(s) and ${(initialCredits || 0).toLocaleString('en-US')} free credit(s) immediately on signup (${freePlanName || 'Free Trial'}).`,
                          ar: `يمنح ${Math.max(1, trialDays || defaultTrialDays)} يوم تجربة مجانية و ${(initialCredits || 0).toLocaleString('en-US')} رصيد مجاني فور التسجيل.`,
                          nl: `Geeft direct ${Math.max(1, trialDays || defaultTrialDays)} proefdagen en ${(initialCredits || 0).toLocaleString('en-US')} gratis credits.`,
                          de: `Gewährt sofort ${Math.max(1, trialDays || defaultTrialDays)} Testtage und ${(initialCredits || 0).toLocaleString('en-US')} Gratis-Credits.`,
                        })
                      : t4(lang, {
                          en: 'No free trial or bonus credits granted upfront; users proceed straight to plan checkout.',
                          ar: 'لن يتم منح أيام تجربة أو رصيد مجاني مسبقاً؛ ينتقل المستخدم لاختيار وسداد الباقة مباشرة.',
                          nl: 'Geen gratis proefperiode vooraf; gebruikers gaan direct naar afrekenen.',
                          de: 'Keine Testphase vorab; Benutzer wechseln direkt zum Tarif-Checkout.',
                        })}
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={applyFreeTrial}
                  aria-label={t4(lang, {
                    en: 'Apply Free Trial',
                    ar: 'تطبيق التجربة المجانية',
                    nl: 'Gratis proefperiode toepassen',
                    de: 'Kostenlose Testversion anwenden',
                  })}
                  onClick={() => setApplyFreeTrial((v) => !v)}
                  className={`ob-toggle ${applyFreeTrial ? 'on' : ''}`}
                >
                  <span />
                </button>
              </div>

              {applyFreeTrial && (
                <div className="au-form-two-col" style={{ marginTop: 10 }}>
                  <label className="au-modal-field">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <CalendarClock size={13} style={{ color: 'var(--au-accent)' }} />
                      <span>
                        {t4(lang, {
                          en: 'Free Trial Days',
                          ar: 'عدد أيام التجربة المجانية',
                          nl: 'Gratis proefdagen',
                          de: 'Kostenlose Testtage',
                        })}
                      </span>
                    </span>
                    <input
                      type="number"
                      className="au-modal-input"
                      min={1}
                      max={365}
                      dir="ltr"
                      value={trialDays}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setTrialDays(1);
                          return;
                        }
                        const parsed = Math.trunc(Number(raw));
                        setTrialDays(
                          Number.isFinite(parsed)
                            ? Math.max(1, Math.min(365, parsed))
                            : defaultTrialDays,
                        );
                      }}
                    />
                    <small className="au-reg-limit-hint">
                      {t4(lang, {
                        en: `1–365 days (Workspace default: ${defaultTrialDays} days).`,
                        ar: `من 1 إلى 365 يوماً (الافتراضي: ${defaultTrialDays} يوم).`,
                        nl: `1–365 dagen (Standaard: ${defaultTrialDays} dagen).`,
                        de: `1–365 Tage (Standard: ${defaultTrialDays} Tage).`,
                      })}
                    </small>
                  </label>

                  <label className="au-modal-field">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Coins size={13} style={{ color: 'var(--au-accent)' }} />
                      <span>
                        {t4(lang, {
                          en: 'Initial Free / Bonus Credits',
                          ar: 'الرصيد المجاني / الإضافي عند التسجيل',
                          nl: 'Initiële gratis / bonuscredits',
                          de: 'Start- / Bonus-Credits bei Registrierung',
                        })}
                      </span>
                    </span>
                    <input
                      type="number"
                      className="au-modal-input"
                      min={0}
                      max={1000000}
                      dir="ltr"
                      value={initialCredits}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setInitialCredits(0);
                          return;
                        }
                        const parsed = Math.trunc(Number(raw));
                        setInitialCredits(
                          Number.isFinite(parsed) && parsed >= 0
                            ? Math.min(1000000, parsed)
                            : 0,
                        );
                      }}
                    />
                    <small className="au-reg-limit-hint">
                      {t4(lang, {
                        en: `AI credits granted on signup (Default: ${defaultTrialCredits}).`,
                        ar: `رصيد ذكاء اصطناعي يُمنح فور التسجيل (الافتراضي: ${defaultTrialCredits}).`,
                        nl: `AI-credits bij aanmelding (Standaard: ${defaultTrialCredits}).`,
                        de: `KI-Credits bei Anmeldung (Standard: ${defaultTrialCredits}).`,
                      })}
                    </small>
                  </label>
                </div>
              )}
            </div>
          ) : (
            <div className="au-reg-complimentary-box">
              <div className="au-form-two-col">
                <label className="au-modal-field">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Coins size={13} style={{ color: 'var(--au-accent)' }} />
                    <span>
                      {t4(lang, {
                        en: 'Additional Bonus Credits on Signup',
                        ar: 'رصيد إضافي هدية فوق رصيد الباقة',
                        nl: 'Extra bonuscredits bovenop pakket',
                        de: 'Zusätzliche Bonus-Credits zum Tarif',
                      })}
                    </span>
                  </span>
                  <input
                    type="number"
                    className="au-modal-input"
                    min={0}
                    max={1000000}
                    dir="ltr"
                    value={initialCredits}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '') {
                        setInitialCredits(0);
                        return;
                      }
                      const parsed = Math.trunc(Number(raw));
                      setInitialCredits(
                        Number.isFinite(parsed) && parsed >= 0
                          ? Math.min(1000000, parsed)
                          : 0,
                      );
                    }}
                  />
                  <small className="au-reg-limit-hint">
                    {t4(lang, {
                      en: `Plan includes ${selectedPlanCredits.toLocaleString('en-US')} cr + ${(initialCredits || 0).toLocaleString('en-US')} bonus = ${perSignupWalletCost.toLocaleString('en-US')} cr/signup.`,
                      ar: `رصيد الباقة ${selectedPlanCredits.toLocaleString('en-US')} + إضافي ${(initialCredits || 0).toLocaleString('en-US')} = ${perSignupWalletCost.toLocaleString('en-US')} رصيد لكل حساب.`,
                      nl: `Pakket ${selectedPlanCredits.toLocaleString('en-US')} + ${(initialCredits || 0).toLocaleString('en-US')} bonus = ${perSignupWalletCost.toLocaleString('en-US')} cr/account.`,
                      de: `Tarif ${selectedPlanCredits.toLocaleString('en-US')} + ${(initialCredits || 0).toLocaleString('en-US')} Bonus = ${perSignupWalletCost.toLocaleString('en-US')} Cr/Konto.`,
                    })}
                  </small>
                </label>

                <div className="au-reg-audit-note">
                  <b>
                    {t4(lang, {
                      en: 'Auditable Complimentary Grant',
                      ar: 'منحة مجانية موثّقة بدون إيراد وهمي',
                      nl: 'Controleerbare gratis toekenning',
                      de: 'Prüfbare kostenlose Admin-Zuteilung',
                    })}
                  </b>
                  <span>
                    {t4(lang, {
                      en: 'Recorded with isComplimentary: true and paidAmount: 0. Never inflates MRR or paid invoices, and enforces your Admin wallet & client limits.',
                      ar: 'يُسجّل الاشتراك بعلامة منحة مجانية (paidAmount: 0) فلا يضخّم الإيراد الشهري MRR أو الفواتير المدفوعة، مع احترام سقف العملاء ورصيد محفظتك.',
                      nl: 'Vastgelegd met isComplimentary: true en paidAmount: 0. Verhoogt nooit MRR of betaalde facturen.',
                      de: 'Wird mit isComplimentary: true und paidAmount: 0 erfasst. Erhöht niemals MRR oder bezahlte Rechnungen.',
                    })}
                  </span>
                </div>
              </div>
            </div>
          )}

          {hasWalletWarning && (
            <div className="au-reg-wallet-warn" role="status">
              <AlertTriangle size={14} />
              <span>
                {t4(lang, {
                  en: `Each signup requires ${perSignupWalletCost.toLocaleString('en-US')} credits, which exceeds your current wallet balance (${(adminWalletCredits ?? 0).toLocaleString('en-US')} credits). Top up your Admin wallet before sharing this link.`,
                  ar: `يتطلب كل تسجيل ${perSignupWalletCost.toLocaleString('en-US')} رصيد، وهو أعلى من رصيد محفظتك الحالي (${(adminWalletCredits ?? 0).toLocaleString('en-US')} رصيد). يرجى شحن رصيدك قبل مشاركة الرابط.`,
                  nl: `Elke registratie vereist ${perSignupWalletCost.toLocaleString('en-US')} credits, meer dan uw huidige saldo (${(adminWalletCredits ?? 0).toLocaleString('en-US')}).`,
                  de: `Jede Registrierung benötigt ${perSignupWalletCost.toLocaleString('en-US')} Credits und übersteigt Ihr aktuelles Guthaben (${(adminWalletCredits ?? 0).toLocaleString('en-US')}).`,
                })}
              </span>
            </div>
          )}
        </div>
      )}

      {accountType === 'AGENCY' && (
        <AgencyPermissionsSelector
          permissions={userPermissions}
          onChange={setUserPermissions}
          templates={templates}
          agencyUsers={agencyUsers}
          permissionsMap={agencyPermissionsMap}
          selectedTemplateId={userTemplateId}
          onSelectTemplateId={setUserTemplateId}
          copiedFromUserId={copiedUserId}
          onSelectCopiedUser={(uid) => setCopiedUserId(uid)}
          portalDropdowns={true}
          ar={ar}
        />
      )}

      {accountType === 'ADMIN' && (
        <AdminPermissionsSelector
          permissions={adminPermissions}
          onChange={setAdminPermissions}
        />
      )}

      {formError && (
        <p className="ob-error" role="alert" style={{ margin: 0 }}>
          {formError}
        </p>
      )}
    </RegistrationModalShell>
  );
}

/* ==========================================================================
   3rd Tab View: Registration Page Links (روابط صفحات التسجيل)
   ========================================================================== */
export function RegistrationLinksView({
  links,
  loading,
  error,
  onOpenCreate,
  onOpenEdit,
  onToggleActive,
  onDeleteLink,
}: {
  links: AdminRegistrationLink[];
  loading: boolean;
  error: string;
  onOpenCreate: () => void;
  onOpenEdit: (link: AdminRegistrationLink) => void;
  onToggleActive: (link: AdminRegistrationLink, nextActive: boolean) => Promise<void>;
  onDeleteLink: (link: AdminRegistrationLink) => Promise<void>;
}) {
  const lang = useUILanguage();
  const ar = lang.startsWith('ar');
  const dir: 'rtl' | 'ltr' = ar ? 'rtl' : 'ltr';
  const dateLocale = resolveDateLocale(lang);

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingTarget, setDeletingTarget] =
    useState<AdminRegistrationLink | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const getEffectiveStatus = (link: AdminRegistrationLink) => {
    if (!link.active) return 'INACTIVE';
    if (link.maxAccounts > 0 && link.usedCount >= link.maxAccounts) return 'FULL';
    return 'ACTIVE';
  };

  const filteredLinks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return links.filter((link) => {
      const url = buildRegistrationPageUrl(link.id, link.routePrefix).toLowerCase();
      const matchesQuery =
        !q ||
        link.title.toLowerCase().includes(q) ||
        link.id.toLowerCase().includes(q) ||
        url.includes(q);
      const matchesType =
        typeFilter === 'ALL' || link.accountType === typeFilter;
      const effStatus = getEffectiveStatus(link);
      const matchesStatus =
        statusFilter === 'ALL' || effStatus === statusFilter;
      return matchesQuery && matchesType && matchesStatus;
    });
  }, [links, searchQuery, typeFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredLinks.length / pageSize));
  const activePage = Math.min(page, totalPages);
  const startIndex = (activePage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, filteredLinks.length);
  const pagedLinks = filteredLinks.slice(startIndex, endIndex);
  const pageItems = buildPageRange(activePage, totalPages);

  const userTypeCount = links.filter((l) => l.accountType === 'USER').length;
  const agencyTypeCount = links.filter((l) => l.accountType === 'AGENCY').length;
  const adminTypeCount = links.filter((l) => l.accountType === 'ADMIN').length;
  const affiliateTypeCount = links.filter((l) => l.accountType === 'AFFILIATE').length;
  const activeCount = links.filter((l) => getEffectiveStatus(l) === 'ACTIVE').length;
  const inactiveCount = links.filter((l) => getEffectiveStatus(l) === 'INACTIVE').length;
  const fullCount = links.filter((l) => getEffectiveStatus(l) === 'FULL').length;

  const hasFilters =
    searchQuery.trim() !== '' ||
    typeFilter !== 'ALL' ||
    statusFilter !== 'ALL';

  const copyRegistrationUrl = async (link: AdminRegistrationLink) => {
    const url = buildRegistrationPageUrl(link.id, link.routePrefix);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(link.id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === link.id ? null : curr));
      }, 2200);
      showToast.success(
        t4(lang, {
          en: 'Registration page link copied to clipboard',
          ar: 'تم نسخ رابط صفحة التسجيل بنجاح',
          nl: 'Registratiepaginalink gekopieerd',
          de: 'Registrierungslink in die Zwischenablage kopiert',
        }),
      );
    } catch {
      showToast.error(
        t4(lang, {
          en: 'Could not copy link automatically.',
          ar: 'تعذّر نسخ الرابط تلقائياً.',
          nl: 'Kon link niet automatisch kopiëren.',
          de: 'Link konnte nicht automatisch kopiert werden.',
        }),
      );
    }
  };

  const roleBadgeLabel = (type: RegistrationAccountType) => {
    if (type === 'AFFILIATE') {
      return t4(lang, {
        en: 'Affiliate Partner',
        ar: 'شريك بالعمولة',
        nl: 'Affiliate partner',
        de: 'Affiliate-Partner',
      });
    }
    if (type === 'AGENCY') {
      return t4(lang, {
        en: 'Agency User',
        ar: 'مستخدم وكالة',
        nl: 'Bureaugebruiker',
        de: 'Agentur-Benutzer',
      });
    }
    if (type === 'ADMIN') {
      return t4(lang, {
        en: 'Admin',
        ar: 'مسؤول',
        nl: 'Beheerder',
        de: 'Administrator',
      });
    }
    return t4(lang, {
      en: 'User',
      ar: 'مستخدم',
      nl: 'Gebruiker',
      de: 'Benutzer',
    });
  };

  return (
    <>
      {error && (
        <div className="au-error-banner">
          <span>{error}</span>
        </div>
      )}

      <div className="ob-table-card au-accounts-card" dir={dir}>
        {/* Toolbar: Search + Account Type Filter + Status Filter + Clear */}
        <div className="au-toolbar">
          <label className="ob-search au-search-box">
            <Search size={15} className="ob-search-icon" />
            <input
              aria-label={t4(lang, {
                en: 'Search registration links',
                ar: 'البحث في روابط صفحات التسجيل',
                nl: 'Zoek registratielinks',
                de: 'Registrierungslinks durchsuchen',
              })}
              placeholder={t4(lang, {
                en: 'Search links by title or slug…',
                ar: 'البحث في الروابط (العنوان، المعرف…)',
                nl: 'Zoek op titel of link…',
                de: 'Nach Titel oder Link suchen…',
              })}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
            />
            {searchQuery && (
              <button
                type="button"
                className="ob-search-clear"
                onClick={() => {
                  setSearchQuery('');
                  setPage(1);
                }}
                aria-label={t4(lang, {
                  en: 'Clear search',
                  ar: 'مسح البحث',
                  nl: 'Zoekopdracht wissen',
                  de: 'Suche löschen',
                })}
              >
                <X size={13} />
              </button>
            )}
          </label>

          <div className="au-toolbar-controls">
            <div className="ob-filter-combo">
              <Combobox
                label={t4(lang, {
                  en: 'Filter by account type',
                  ar: 'تصفية حسب نوع الحسابات',
                  nl: 'Filter op accounttype',
                  de: 'Nach Kontotyp filtern',
                })}
                value={typeFilter}
                dir={dir}
                portal={true}
                options={[
                  {
                    value: 'ALL',
                    label: t4(lang, {
                      en: 'Type: All',
                      ar: 'نوع الحسابات: الكل',
                      nl: 'Type: Alle',
                      de: 'Typ: Alle',
                    }),
                    badge: String(links.length),
                  },
                  {
                    value: 'USER',
                    label: roleBadgeLabel('USER'),
                    badge: String(userTypeCount),
                  },
                  {
                    value: 'AGENCY',
                    label: roleBadgeLabel('AGENCY'),
                    badge: String(agencyTypeCount),
                  },
                  {
                    value: 'ADMIN',
                    label: roleBadgeLabel('ADMIN'),
                    badge: String(adminTypeCount),
                  },
                  ...(affiliateTypeCount > 0
                    ? [
                        {
                          value: 'AFFILIATE',
                          label: roleBadgeLabel('AFFILIATE'),
                          badge: String(affiliateTypeCount),
                        },
                      ]
                    : []),
                ]}
                onChange={(val) => {
                  setTypeFilter(val);
                  setPage(1);
                }}
              />
            </div>

            <div className="ob-filter-combo">
              <Combobox
                label={t4(lang, {
                  en: 'Filter by link status',
                  ar: 'تصفية حسب الحالة',
                  nl: 'Filter op status',
                  de: 'Nach Status filtern',
                })}
                value={statusFilter}
                dir={dir}
                portal={true}
                options={[
                  {
                    value: 'ALL',
                    label: t4(lang, {
                      en: 'Status: All',
                      ar: 'الحالة: الكل',
                      nl: 'Status: Alle',
                      de: 'Status: Alle',
                    }),
                    badge: String(links.length),
                  },
                  {
                    value: 'ACTIVE',
                    label: t4(lang, {
                      en: 'Active',
                      ar: 'نشط',
                      nl: 'Actief',
                      de: 'Aktiv',
                    }),
                    badge: String(activeCount),
                  },
                  {
                    value: 'INACTIVE',
                    label: t4(lang, {
                      en: 'Inactive',
                      ar: 'غير نشط',
                      nl: 'Inactief',
                      de: 'Inaktiv',
                    }),
                    badge: String(inactiveCount),
                  },
                  {
                    value: 'FULL',
                    label: t4(lang, {
                      en: 'Limit Reached',
                      ar: 'مكتمل الحد',
                      nl: 'Limiet bereikt',
                      de: 'Limit erreicht',
                    }),
                    badge: String(fullCount),
                  },
                ]}
                onChange={(val) => {
                  setStatusFilter(val);
                  setPage(1);
                }}
              />
            </div>

            {hasFilters && (
              <button
                type="button"
                className="ob-filter-reset"
                onClick={() => {
                  setSearchQuery('');
                  setTypeFilter('ALL');
                  setStatusFilter('ALL');
                  setPage(1);
                }}
              >
                <X size={13} />
                <span>
                  {t4(lang, {
                    en: 'Clear',
                    ar: 'مسح الفلاتر',
                    nl: 'Wissen',
                    de: 'Zurücksetzen',
                  })}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="ob-table-scroll">
          <table>
            <thead>
              <tr>
                <th>
                  {t4(lang, {
                    en: 'Registration Link',
                    ar: 'رابط صفحة التسجيل',
                    nl: 'Registratielink',
                    de: 'Registrierungslink',
                  })}
                </th>
                <th>
                  {t4(lang, {
                    en: 'Account Type & Setup',
                    ar: 'نوع الحسابات والإعداد',
                    nl: 'Accounttype & instellingen',
                    de: 'Kontotyp & Konfiguration',
                  })}
                </th>
                <th>
                  {t4(lang, {
                    en: 'Usage / Max Limit',
                    ar: 'المسجلون / الحد الأقصى',
                    nl: 'Gebruik / Limiet',
                    de: 'Nutzung / Limit',
                  })}
                </th>
                <th>
                  {t4(lang, {
                    en: 'Status',
                    ar: 'الحالة',
                    nl: 'Status',
                    de: 'Status',
                  })}
                </th>
                <th>
                  {t4(lang, {
                    en: 'Created On',
                    ar: 'تاريخ الإنشاء',
                    nl: 'Aangemaakt op',
                    de: 'Erstellt am',
                  })}
                </th>
                <th className="ob-actions-column">
                  {t4(lang, {
                    en: 'Actions',
                    ar: 'الإجراءات',
                    nl: 'Acties',
                    de: 'Aktionen',
                  })}
                </th>
              </tr>
            </thead>
            <tbody>
              {loading && !links.length
                ? [0, 1, 2].map((sk) => (
                    <tr key={`reg-sk-${sk}`} className="au-skeleton-row" aria-hidden="true">
                      <td>
                        <div className="au-sk-user">
                          <span className="au-sk-avatar" />
                          <div>
                            <span className="au-sk-line au-sk-w120" />
                            <span className="au-sk-line au-sk-w160" />
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="au-sk-line au-sk-w120" />
                      </td>
                      <td>
                        <span className="au-sk-line au-sk-w90" />
                      </td>
                      <td>
                        <span className="au-sk-line au-sk-w80" />
                      </td>
                      <td>
                        <span className="au-sk-line au-sk-w90" />
                      </td>
                      <td>
                        <span className="au-sk-line au-sk-w80" />
                      </td>
                    </tr>
                  ))
                : pagedLinks.map((link) => {
                    const fullUrl = buildRegistrationPageUrl(link.id, link.routePrefix);
                    const effStatus = getEffectiveStatus(link);
                    const isFull = effStatus === 'FULL';
                    const isUnlimited = link.maxAccounts === 0;
                    const pct = isUnlimited
                      ? 0
                      : Math.min(
                          100,
                          Math.round(
                            (link.usedCount / Math.max(1, link.maxAccounts)) * 100,
                          ),
                        );
                    const created = safeDate(link.createdAt);
                    const isCopied = copiedId === link.id;

                    const roleTone =
                      link.accountType === 'ADMIN'
                        ? 'is-paid'
                        : link.accountType === 'AGENCY'
                          ? 'is-agency'
                          : 'is-trial';

                    return (
                      <tr key={link.id}>
                        <td>
                          <div className="ob-user-cell">
                            <span className="au-reg-link-orb" aria-hidden="true">
                              <Link2 size={16} />
                            </span>
                            <div className="ob-user-info">
                              <button
                                type="button"
                                className="au-user-name-btn"
                                onClick={() => onOpenEdit(link)}
                              >
                                {link.title || roleBadgeLabel(link.accountType)}
                              </button>
                              <span
                                className="ob-user-email au-reg-url-preview"
                                dir="ltr"
                                title={fullUrl}
                              >
                                /{link.routePrefix || 'register'}/{link.id}
                              </span>
                            </div>
                          </div>
                        </td>

                        <td>
                          <div className="au-plan-cell-wrap">
                            <span className={`au-plan-cell-pill ${roleTone}`}>
                              {link.accountType === 'ADMIN' ? (
                                <ShieldCheck size={12} />
                              ) : link.accountType === 'AGENCY' ? (
                                <Building2 size={12} />
                              ) : (
                                <UserCheck size={12} />
                              )}
                              <span>{roleBadgeLabel(link.accountType)}</span>
                            </span>

                            {(link.accountType === 'USER' || link.accountType === 'ADMIN') && (
                              <>
                                {link.planBillingMode === 'complimentary' && link.assignedPlanId ? (
                                  <span className="au-perm-mini-tag">
                                    <Gem size={11} />
                                    <span>
                                      {t4(lang, {
                                        en: `Complimentary · ${link.assignedPlanName || 'Plan'}`,
                                        ar: `منحة مجانية · ${link.assignedPlanName || 'باقة'}`,
                                        nl: `Gratis · ${link.assignedPlanName || 'Pakket'}`,
                                        de: `Gratis · ${link.assignedPlanName || 'Tarif'}`,
                                      })}
                                      {link.initialCredits && link.initialCredits > 0
                                        ? ` (+${link.initialCredits})`
                                        : ''}
                                    </span>
                                  </span>
                                ) : link.planBillingMode === 'payment_required' ? (
                                  <span className="au-perm-mini-tag">
                                    <CreditCard size={11} />
                                    <span>
                                      {link.assignedPlanName
                                        ? t4(lang, {
                                            en: `Payment Req · ${link.assignedPlanName}`,
                                            ar: `يتطلب الدفع · ${link.assignedPlanName}`,
                                            nl: `Betaling · ${link.assignedPlanName}`,
                                            de: `Zahlung · ${link.assignedPlanName}`,
                                          })
                                        : t4(lang, {
                                            en: 'Requires Payment',
                                            ar: 'يتطلب الدفع',
                                            nl: 'Betaling vereist',
                                            de: 'Zahlung erforderlich',
                                          })}
                                    </span>
                                  </span>
                                ) : (
                                  <span className="au-perm-mini-tag">
                                    <Sparkles size={11} />
                                    <span>
                                      {link.applyFreeTrial
                                        ? [
                                            link.assignedPlanName
                                              ? `${link.assignedPlanName} (${t4(lang, { en: 'Trial', ar: 'تجربة', nl: 'Proef', de: 'Test' })})`
                                              : t4(lang, {
                                                  en: 'Free Trial',
                                                  ar: 'تجربة مجانية',
                                                  nl: 'Gratis proef',
                                                  de: 'Testversion',
                                                }),
                                            link.trialDays !== null && link.trialDays > 0
                                              ? `${link.trialDays}d`
                                              : null,
                                            link.initialCredits !== null && link.initialCredits >= 0
                                              ? `${link.initialCredits} cr`
                                              : null,
                                          ]
                                            .filter(Boolean)
                                            .join(' · ')
                                        : t4(lang, {
                                            en: 'Paid Plan Flow',
                                            ar: 'اشتراك مدفوع',
                                            nl: 'Betaald pakket',
                                            de: 'Kostenpflichtig',
                                          })}
                                    </span>
                                  </span>
                                )}
                              </>
                            )}

                            {link.accountType === 'AGENCY' && (
                              <button
                                type="button"
                                className="au-perm-mini-btn"
                                onClick={() => onOpenEdit(link)}
                                title={t4(lang, {
                                  en: 'Edit User Dashboard permissions',
                                  ar: 'تعديل صلاحيات لوحة تحكم المستخدم',
                                  nl: 'Gebruikersrechten bewerken',
                                  de: 'Benutzer-Berechtigungen bearbeiten',
                                })}
                              >
                                <ShieldCheck size={11} />
                                <span>
                                  {link.userPermissions.length}/
                                  {ALL_AGENCY_TAB_IDS.length}
                                </span>
                              </button>
                            )}

                            {link.accountType === 'AFFILIATE' && (
                              <span className="au-perm-mini-tag">
                                <Sparkles size={11} />
                                <span>
                                  {t4(lang, {
                                    en: 'Free Affiliate Enrollment · $0 MRR',
                                    ar: 'تسجيل مجاني كمسوّق بالعمولة · $0 MRR',
                                    nl: 'Gratis affiliate-registratie · $0 MRR',
                                    de: 'Kostenlose Affiliate-Anmeldung · $0 MRR',
                                  })}
                                </span>
                              </span>
                            )}

                            {link.accountType === 'ADMIN' && (
                              <button
                                type="button"
                                className="au-perm-mini-btn"
                                onClick={() => onOpenEdit(link)}
                                title={t4(lang, {
                                  en: 'Edit Admin Dashboard permissions',
                                  ar: 'تعديل صلاحيات لوحة تحكم الأدمن',
                                  nl: 'Beheerdersrechten bewerken',
                                  de: 'Admin-Berechtigungen bearbeiten',
                                })}
                              >
                                <ShieldCheck size={11} />
                                <span>
                                  {link.adminPermissions.length}/
                                  {ALL_ADMIN_TAB_IDS.length}
                                </span>
                              </button>
                            )}
                          </div>
                        </td>

                        <td>
                          {isUnlimited ? (
                            <div className="au-reg-usage-cell is-unlimited">
                              <div className="au-reg-usage-top">
                                <bdi dir="ltr" className="au-reg-usage-nums">
                                  <b>{link.usedCount}</b>
                                </bdi>
                                <span className="au-reg-unlimited-pill">
                                  <InfinityIcon size={12} />
                                  <span>
                                    {t4(lang, {
                                      en: 'Unlimited',
                                      ar: 'غير محدود',
                                      nl: 'Onbeperkt',
                                      de: 'Unbegrenzt',
                                    })}
                                  </span>
                                </span>
                              </div>
                              <div
                                className="au-reg-usage-bar is-unlimited"
                                aria-hidden="true"
                              >
                                <span style={{ width: '100%' }} />
                              </div>
                            </div>
                          ) : (
                            <div className="au-reg-usage-cell">
                              <div className="au-reg-usage-top">
                                <bdi dir="ltr" className="au-reg-usage-nums">
                                  <b>{link.usedCount}</b> / {link.maxAccounts}
                                </bdi>
                                <span className="au-reg-usage-pct" dir="ltr">
                                  {pct}%
                                </span>
                              </div>
                              <div className="au-reg-usage-bar" aria-hidden="true">
                                <span
                                  className={isFull ? 'is-full' : ''}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </td>

                        <td>
                          <div className="au-status-cell">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={link.active}
                              disabled={togglingId === link.id}
                              onClick={async () => {
                                setTogglingId(link.id);
                                try {
                                  await onToggleActive(link, !link.active);
                                } finally {
                                  setTogglingId(null);
                                }
                              }}
                              className={`ob-toggle ${link.active ? 'on' : ''}`}
                              title={
                                link.active
                                  ? t4(lang, {
                                      en: 'Click to deactivate link',
                                      ar: 'انقر لتعطيل الرابط',
                                      nl: 'Klik om te deactiveren',
                                      de: 'Klicken zum Deaktivieren',
                                    })
                                  : t4(lang, {
                                      en: 'Click to activate link',
                                      ar: 'انقر لتفعيل الرابط',
                                      nl: 'Klik om te activeren',
                                      de: 'Klicken zum Aktivieren',
                                    })
                              }
                            >
                              <span />
                            </button>
                            <span
                              className={`ob-badge ${
                                effStatus === 'ACTIVE'
                                  ? 'green'
                                  : effStatus === 'FULL'
                                    ? 'amber'
                                    : 'deactivated'
                              }`}
                            >
                              <span className="ob-status-dot" />
                              {effStatus === 'ACTIVE'
                                ? t4(lang, {
                                    en: 'Active',
                                    ar: 'نشط',
                                    nl: 'Actief',
                                    de: 'Aktiv',
                                  })
                                : effStatus === 'FULL'
                                  ? t4(lang, {
                                      en: 'Limit Reached',
                                      ar: 'مكتمل الحد',
                                      nl: 'Vol',
                                      de: 'Limit erreicht',
                                    })
                                  : t4(lang, {
                                      en: 'Inactive',
                                      ar: 'غير نشط',
                                      nl: 'Inactief',
                                      de: 'Inaktiv',
                                    })}
                            </span>
                          </div>
                        </td>

                        <td>
                          <time dateTime={created?.toISOString()}>
                            {created
                              ? new Intl.DateTimeFormat(dateLocale, {
                                  timeZone: 'Africa/Cairo',
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                }).format(created)
                              : '—'}
                          </time>
                        </td>

                        <td className="ob-actions-column au-actions-cell">
                          <button
                            type="button"
                            className={`au-view-pill-btn ${isCopied ? 'is-copied-pill' : ''}`}
                            onClick={() => void copyRegistrationUrl(link)}
                            title={t4(lang, {
                              en: 'Copy registration link',
                              ar: 'نسخ رابط صفحة التسجيل',
                              nl: 'Registratielink kopiëren',
                              de: 'Registrierungslink kopieren',
                            })}
                          >
                            {isCopied ? <Check size={13} /> : <Copy size={13} />}
                            <span>
                              {isCopied
                                ? t4(lang, {
                                    en: 'Copied',
                                    ar: 'تم النسخ',
                                    nl: 'Gekopieerd',
                                    de: 'Kopiert',
                                  })
                                : t4(lang, {
                                    en: 'Copy Link',
                                    ar: 'نسخ الرابط',
                                    nl: 'Kopieer link',
                                    de: 'Link kopieren',
                                  })}
                            </span>
                          </button>

                          <a
                            href={fullUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ob-icon"
                            title={t4(lang, {
                              en: 'Open registration page',
                              ar: 'فتح صفحة التسجيل',
                              nl: 'Registratiepagina openen',
                              de: 'Registrierungsseite öffnen',
                            })}
                            aria-label={t4(lang, {
                              en: 'Open registration page',
                              ar: 'فتح صفحة التسجيل',
                              nl: 'Registratiepagina openen',
                              de: 'Registrierungsseite öffnen',
                            })}
                          >
                            <ArrowUpRight size={16} />
                          </a>

                          <button
                            type="button"
                            className="ob-icon"
                            onClick={() => onOpenEdit(link)}
                            title={t4(lang, {
                              en: 'Edit link settings',
                              ar: 'تعديل إعدادات الرابط',
                              nl: 'Link bewerken',
                              de: 'Link bearbeiten',
                            })}
                            aria-label={t4(lang, {
                              en: 'Edit link settings',
                              ar: 'تعديل إعدادات الرابط',
                              nl: 'Link bewerken',
                              de: 'Link bearbeiten',
                            })}
                          >
                            <Pencil size={15} />
                          </button>

                          <button
                            type="button"
                            className="ob-icon au-icon-danger"
                            onClick={() => setDeletingTarget(link)}
                            title={t4(lang, {
                              en: 'Delete registration link',
                              ar: 'حذف رابط التسجيل',
                              nl: 'Link verwijderen',
                              de: 'Link löschen',
                            })}
                            aria-label={t4(lang, {
                              en: 'Delete registration link',
                              ar: 'حذف رابط التسجيل',
                              nl: 'Link verwijderen',
                              de: 'Link löschen',
                            })}
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>

          {!loading && !links.length && (
            <div className="ob-empty">
              <span className="ob-orb">
                <Link2 />
              </span>
              <h3>
                {t4(lang, {
                  en: 'No registration page links yet',
                  ar: 'لا توجد روابط صفحات تسجيل حتى الآن',
                  nl: 'Nog geen registratiepaginalinks',
                  de: 'Noch keine Registrierungsseiten-Links',
                })}
              </h3>
              <p>
                {t4(lang, {
                  en: 'Create dedicated self-registration links with account limits, role assignment, and custom dashboard permissions.',
                  ar: 'أنشئ روابط تسجيل مخصصة مع تحديد نوع الحسابات والحد الأقصى للتسجيل والصلاحيات الممنوحة تلقائياً تحت حسابك.',
                  nl: 'Maak speciale registratielinks met accountlimieten en aangepaste dashboardrechten.',
                  de: 'Erstellen Sie dedizierte Registrierungslinks mit Kontolimits und individuellen Berechtigungen.',
                })}
              </p>
              <button
                type="button"
                className="ob-primary"
                onClick={onOpenCreate}
              >
                <Plus size={16} />
                <span>
                  {t4(lang, {
                    en: 'Create Registration Link',
                    ar: 'إنشاء أول رابط تسجيل',
                    nl: 'Eerste registratielink maken',
                    de: 'Ersten Registrierungslink erstellen',
                  })}
                </span>
              </button>
            </div>
          )}

          {!loading && !!links.length && !filteredLinks.length && (
            <div className="ob-empty ob-empty-filtered">
              <p>
                {t4(lang, {
                  en: 'No registration links match your current search or filters.',
                  ar: 'لا توجد روابط تسجيل تطابق معايير البحث أو التصفية الحالية.',
                  nl: 'Geen registratielinks gevonden voor deze filters.',
                  de: 'Keine Registrierungslinks entsprechen Ihren Filtern.',
                })}
              </p>
              {hasFilters && (
                <button
                  type="button"
                  className="ob-secondary"
                  onClick={() => {
                    setSearchQuery('');
                    setTypeFilter('ALL');
                    setStatusFilter('ALL');
                    setPage(1);
                  }}
                >
                  <X size={14} />
                  <span>
                    {t4(lang, {
                      en: 'Clear filters',
                      ar: 'مسح الفلاتر',
                      nl: 'Filters wissen',
                      de: 'Filter zurücksetzen',
                    })}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* RTL-Aware Pagination Bar (Canonical Chevrons mirrored once by rtl.css) */}
        {filteredLinks.length > 0 && (
          <div className="ob-pagination-bar">
            <div className="ob-pagination-info">
              <div className="ob-rows-per-page">
                <span>
                  {t4(lang, {
                    en: 'Rows per page:',
                    ar: 'الصفوف بالصفحة:',
                    nl: 'Rijen per pagina:',
                    de: 'Zeilen pro Seite:',
                  })}
                </span>
                <div className="ob-rows-combo">
                  <Combobox
                    label={t4(lang, {
                      en: 'Rows per page',
                      ar: 'الصفوف بالصفحة',
                      nl: 'Rijen per pagina',
                      de: 'Zeilen pro Seite',
                    })}
                    value={String(pageSize)}
                    dir={dir}
                    portal={true}
                    minPanelWidth={92}
                    options={[
                      { value: '5', label: '5' },
                      { value: '10', label: '10' },
                      { value: '25', label: '25' },
                      { value: '50', label: '50' },
                    ]}
                    onChange={(val) => {
                      setPageSize(Number(val));
                      setPage(1);
                    }}
                  />
                </div>
              </div>
              <span className="ob-pagination-counter">
                {t4(lang, {
                  en: 'Showing',
                  ar: 'عرض',
                  nl: 'Toont',
                  de: 'Zeige',
                })}{' '}
                <bdi dir="ltr">
                  {startIndex + 1}–{endIndex}
                </bdi>{' '}
                {t4(lang, {
                  en: 'of',
                  ar: 'من',
                  nl: 'van',
                  de: 'von',
                })}{' '}
                <bdi dir="ltr">{filteredLinks.length}</bdi>{' '}
                {t4(lang, {
                  en: 'registration links',
                  ar: 'رابط تسجيل',
                  nl: 'registratielinks',
                  de: 'Registrierungslinks',
                })}
              </span>
            </div>

            <div className="ob-pagination-buttons">
              <button
                type="button"
                className="ob-page-btn"
                disabled={activePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label={t4(lang, {
                  en: 'Previous page',
                  ar: 'الصفحة السابقة',
                  nl: 'Vorige pagina',
                  de: 'Vorherige Seite',
                })}
              >
                <ChevronLeft size={15} />
                <span>
                  {t4(lang, {
                    en: 'Previous',
                    ar: 'السابق',
                    nl: 'Vorige',
                    de: 'Zurück',
                  })}
                </span>
              </button>

              <div className="ob-page-numbers">
                {pageItems.map((item, idx) =>
                  item === 'ellipsis' ? (
                    <span key={`reg-el-${idx}`} className="au-page-ellipsis">
                      …
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      className={`ob-page-btn ${item === activePage ? 'is-active' : ''}`}
                      aria-current={item === activePage ? 'page' : undefined}
                      onClick={() => setPage(item)}
                    >
                      {item}
                    </button>
                  ),
                )}
              </div>

              <button
                type="button"
                className="ob-page-btn"
                disabled={activePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label={t4(lang, {
                  en: 'Next page',
                  ar: 'الصفحة التالية',
                  nl: 'Volgende pagina',
                  de: 'Nächste Seite',
                })}
              >
                <span>
                  {t4(lang, {
                    en: 'Next',
                    ar: 'التالي',
                    nl: 'Volgende',
                    de: 'Weiter',
                  })}
                </span>
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {deletingTarget && (
        <RegistrationModalShell
          dir={dir}
          ariaLabel={t4(lang, {
            en: 'Delete registration link',
            ar: 'حذف رابط صفحة التسجيل',
            nl: 'Registratielink verwijderen',
            de: 'Registrierungslink löschen',
          })}
          title={t4(lang, {
            en: 'Delete Registration Link?',
            ar: 'هل أنت متأكد من حذف رابط التسجيل؟',
            nl: 'Registratielink verwijderen?',
            de: 'Registrierungslink löschen?',
          })}
          closeLabel={t4(lang, {
            en: 'Close',
            ar: 'إغلاق',
            nl: 'Sluiten',
            de: 'Schließen',
          })}
          onClose={() => {
            if (!deletingBusy) setDeletingTarget(null);
          }}
          size="compact"
          footer={
            <div className="au-portal-foot-end">
              <button
                type="button"
                className="ob-secondary"
                disabled={deletingBusy}
                onClick={() => setDeletingTarget(null)}
              >
                {t4(lang, {
                  en: 'Cancel',
                  ar: 'إلغاء',
                  nl: 'Annuleren',
                  de: 'Abbrechen',
                })}
              </button>
              <button
                type="button"
                className="ob-danger"
                disabled={deletingBusy}
                onClick={async () => {
                  setDeletingBusy(true);
                  try {
                    await onDeleteLink(deletingTarget);
                    setDeletingTarget(null);
                  } finally {
                    setDeletingBusy(false);
                  }
                }}
              >
                <Trash2 size={15} />
                <span>
                  {t4(lang, {
                    en: 'Delete Link',
                    ar: 'حذف الرابط',
                    nl: 'Verwijderen',
                    de: 'Link löschen',
                  })}
                </span>
              </button>
            </div>
          }
        >
          <div className="au-confirm-template-delete">
            <span className="au-danger-orb">
              <AlertTriangle size={22} />
            </span>
            <p>
              {t4(lang, {
                en: `Deleting "${deletingTarget.title || deletingTarget.id}" will immediately stop any new signups from this URL. Existing accounts already registered (${deletingTarget.usedCount}) will remain intact.`,
                ar: `سيؤدي حذف الرابط "${deletingTarget.title || deletingTarget.id}" إلى إيقاف التسجيل عبره فوراً، مع بقاء الحسابات المسجلة مسبقاً (${deletingTarget.usedCount}) دون أي تأثر.`,
                nl: `Het verwijderen van "${deletingTarget.title || deletingTarget.id}" stopt nieuwe registraties direct. Bestaande accounts (${deletingTarget.usedCount}) blijven behouden.`,
                de: `Das Löschen von "${deletingTarget.title || deletingTarget.id}" stoppt neue Registrierungen sofort. Bestehende Konten (${deletingTarget.usedCount}) bleiben erhalten.`,
              })}
            </p>
          </div>
        </RegistrationModalShell>
      )}
    </>
  );
}
