import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Infinity as InfinityIcon,
  LayoutGrid,
  Link2,
  Pencil,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useUILanguage } from '../../i18n/display';
import { Combobox } from '../../components/ui/Combobox';
import { safeDate } from '../../utils/safeDate';
import { showToast } from '../../utils/toast';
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
  isFullAdminAccess,
  normalizeAdminPermissions,
  resolveAdminPermissionsForUser,
  t4,
  type AdminRegistrationLink,
  type AdminUserPermissionRecord,
  type RegistrationAccountType,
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
  onClose: () => void;
  onSave: (values: {
    id?: string;
    title: string;
    accountType: RegistrationAccountType;
    maxAccounts: number;
    existingUsedCount?: number;
    active: boolean;
    applyFreeTrial: boolean;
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
  const [maxAccounts, setMaxAccounts] = useState<number>(25);
  const [active, setActive] = useState<boolean>(true);
  const [applyFreeTrial, setApplyFreeTrial] = useState<boolean>(true);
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
    if (editingLink) {
      setTitle(editingLink.title || '');
      setAccountType(editingLink.accountType);
      setMaxAccounts(editingLink.maxAccounts);
      setActive(editingLink.active);
      setApplyFreeTrial(editingLink.applyFreeTrial);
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
      setMaxAccounts(25);
      setActive(true);
      setApplyFreeTrial(isFreePlanEnabled);
      setUserPermissions([...ALL_AGENCY_TAB_IDS]);
      setUserTemplateId(null);
      setCopiedUserId(null);
      setAdminPermissions([...ALL_ADMIN_TAB_IDS]);
    }
  }, [open, editingLink, isFreePlanEnabled]);

  if (!open) return null;

  const existingUsed = editingLink?.usedCount || 0;
  const isUnlimitedLimit = Number(maxAccounts) === 0;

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

          await onSave({
            id: editingLink?.id,
            title: title.trim() || defaultLabel,
            accountType,
            maxAccounts: parsedLimit,
            existingUsedCount: editingLink?.usedCount,
            active,
            applyFreeTrial: accountType === 'USER' ? applyFreeTrial : false,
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
                onClick={() => setAccountType(card.type)}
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

      {/* 3. Conditional Fields by Account Type */}
      {accountType === 'USER' && (
        <div className="au-freeplan-switch-card" style={{ marginBottom: 0 }}>
          <div style={{ minWidth: 0 }}>
            <b>
              {t4(lang, {
                en: 'Apply Free Trial to registered users',
                ar: 'تطبيق التجربة المجانية على الحسابات المسجلة',
                nl: 'Gratis proefperiode toepassen op nieuwe gebruikers',
                de: 'Kostenlose Testversion auf registrierte Benutzer anwenden',
              })}
            </b>
            <span>
              {applyFreeTrial && isFreePlanEnabled
                ? t4(lang, {
                    en: `Users registering via this link are automatically enrolled in "${freePlanName || 'Free Trial'}" immediately.`,
                    ar: `سيتم تفعيل "${freePlanName || 'التجربة المجانية'}" تلقائياً وفورياً لكل مستخدم يسجل عبر هذا الرابط.`,
                    nl: `Nieuwe gebruikers krijgen direct toegang tot "${freePlanName || 'Gratis proefperiode'}".`,
                    de: `Registrierte Benutzer erhalten sofort "${freePlanName || 'Kostenlose Testversion'}".`,
                  })
                : t4(lang, {
                    en: 'Users registering via this link will be prompted to select a paid subscription plan upon sign-in.',
                    ar: 'سيُطلب من المستخدمين المسجلين عبر هذا الرابط اختيار باقة اشتراك مدفوعة عند الدخول للوحة التحكم.',
                    nl: 'Gebruikers kiezen bij aanmelding een betaald abonnement.',
                    de: 'Benutzer wählen nach der Anmeldung einen kostenpflichtigen Tarif.',
                  })}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={applyFreeTrial && isFreePlanEnabled}
            aria-label={t4(lang, {
              en: 'Apply Free Trial',
              ar: 'تطبيق التجربة المجانية',
              nl: 'Gratis proefperiode toepassen',
              de: 'Kostenlose Testversion anwenden',
            })}
            disabled={!isFreePlanEnabled}
            onClick={() => setApplyFreeTrial((v) => !v)}
            className={`ob-toggle ${applyFreeTrial && isFreePlanEnabled ? 'on' : ''}`}
          >
            <span />
          </button>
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
      const url = buildRegistrationPageUrl(link.id).toLowerCase();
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
  const activeCount = links.filter((l) => getEffectiveStatus(l) === 'ACTIVE').length;
  const inactiveCount = links.filter((l) => getEffectiveStatus(l) === 'INACTIVE').length;
  const fullCount = links.filter((l) => getEffectiveStatus(l) === 'FULL').length;

  const hasFilters =
    searchQuery.trim() !== '' ||
    typeFilter !== 'ALL' ||
    statusFilter !== 'ALL';

  const copyRegistrationUrl = async (link: AdminRegistrationLink) => {
    const url = buildRegistrationPageUrl(link.id);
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
                    const fullUrl = buildRegistrationPageUrl(link.id);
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
                                /register/{link.id}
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

                            {link.accountType === 'USER' && (
                              <span className="au-perm-mini-tag">
                                <Sparkles size={11} />
                                <span>
                                  {link.applyFreeTrial
                                    ? t4(lang, {
                                        en: 'Free Trial On',
                                        ar: 'تجربة مجانية',
                                        nl: 'Gratis proef aan',
                                        de: 'Testversion aktiv',
                                      })
                                    : t4(lang, {
                                        en: 'Paid Plan Flow',
                                        ar: 'اشتراك مدفوع',
                                        nl: 'Betaald pakket',
                                        de: 'Kostenpflichtig',
                                      })}
                                </span>
                              </span>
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
