import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coins,
  Copy,
  ExternalLink,
  Eye,
  FilePlus2,
  ImagePlus,
  Layers,
  LayoutGrid,
  LoaderCircle,
  Mail,
  MoreHorizontal,
  Pencil,
  Plus,
  PlusCircle,
  Power,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { translateText, useUILanguage } from '../../i18n/display';
import { Combobox } from '../../components/ui/Combobox';
import {
  useLedger,
  useSubscription,
  useUserRequests,
  useWallet,
} from '../../backend/billing';
import { backendError } from '../../backend/firebase';
import { safeDate } from '../../utils/safeDate';
import { showToast } from '../../utils/toast';
import type { Invite } from './onboarding-store';
import {
  AGENCY_MAIN_TABS,
  AGENCY_SETTINGS_TABS,
  ALL_AGENCY_TAB_IDS,
  generateAgencyTemplateWithAI,
  getAccountAvatarStyle,
  getAccountInitials,
  isFullAgencyAccess,
  normalizeAgencyPermissions,
  resolveAgencyPermissionsForUser,
  uploadAgencyTemplateImage,
  useAiTemplateCreditInfo,
  type AgencyAccountTemplate,
  type AgencyUserPermissionRecord,
  type BuiltInIllustrationKind,
  type TemplateCreationMode,
} from './agencyAccountTemplates';

function resolveDateLocale(lang: string): string {
  if (lang.startsWith('ar')) return 'ar-EG-u-nu-latn';
  if (lang.startsWith('nl')) return 'nl-NL';
  if (lang.startsWith('de')) return 'de-DE';
  return 'en-GB';
}

function buildActivityPageNumbers(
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

/* ==========================================================================
   Reusable Opaque Portal Modal Shell (Fixes translucent/clipped popups)
   ========================================================================== */
function PortalModalShell({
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
   SVG Illustrations for Account Templates (matching accounts4.jpeg)
   ========================================================================== */
export function TemplateIllustration({ kind }: { kind: BuiltInIllustrationKind }) {
  if (kind === 'store') {
    return (
      <svg
        viewBox="0 0 240 132"
        className="au-tpl-svg"
        fill="none"
        aria-hidden="true"
      >
        <ellipse cx="120" cy="112" rx="86" ry="12" fill="currentColor" opacity="0.08" />
        <rect x="46" y="30" width="128" height="76" rx="10" fill="#DDD6FE" stroke="#8B5CF6" strokeWidth="1.8" />
        <rect x="53" y="42" width="114" height="58" rx="6" fill="#FFFFFF" />
        <path
          d="M44 26C44 22.6863 46.6863 20 50 20H170C173.314 20 176 22.6863 176 26V36H44V26Z"
          fill="#7C3AED"
        />
        <g fill="#EDE9FE">
          <path d="M44 36H66C66 41 61 45 55 45C49 45 44 41 44 36Z" />
          <path d="M88 36H110C110 41 105 45 99 45C93 45 88 41 88 36Z" />
          <path d="M132 36H154C154 41 149 45 143 45C137 45 132 41 132 36Z" />
        </g>
        <g fill="#6D28D9">
          <path d="M66 36H88C88 41 83 45 77 45C71 45 66 41 66 36Z" />
          <path d="M110 36H132C132 41 127 45 121 45C115 45 110 41 110 36Z" />
          <path d="M154 36H176C176 41 171 45 165 45C159 45 154 41 154 36Z" />
        </g>
        <path
          d="M84 60H91L96 79H116L120 65H93"
          stroke="#7C3AED"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="99" cy="85" r="3" fill="#7C3AED" />
        <circle cx="113" cy="85" r="3" fill="#7C3AED" />
        <rect x="34" y="104" width="152" height="7" rx="3.5" fill="#C4B5FD" />
        <rect x="156" y="68" width="28" height="40" rx="4" fill="#A78BFA" />
        <path d="M164 68V63C164 59.5 166.7 57 170 57C173.3 57 176 59.5 176 63V68" stroke="#6D28D9" strokeWidth="2" />
        <rect x="174" y="79" width="24" height="31" rx="4" fill="#7C3AED" />
        <path d="M181 79V75C181 72.2 183.2 70 186 70C188.8 70 191 72.2 191 75V79" stroke="#DDD6FE" strokeWidth="1.8" />
        <path d="M190 24L196 17M196 30L204 27M185 18L187 11" stroke="#6D28D9" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    );
  }

  if (kind === 'booking') {
    return (
      <svg
        viewBox="0 0 240 132"
        className="au-tpl-svg"
        fill="none"
        aria-hidden="true"
      >
        <ellipse cx="120" cy="113" rx="84" ry="11" fill="currentColor" opacity="0.08" />
        <rect x="52" y="24" width="124" height="86" rx="12" fill="#FFFFFF" stroke="#DDD6FE" strokeWidth="2" />
        <path d="M52 36C52 29.3726 57.3726 24 64 24H164C170.627 24 176 29.3726 176 36V48H52V36Z" fill="#7C3AED" />
        <rect x="78" y="16" width="8" height="16" rx="4" fill="#6D28D9" />
        <rect x="110" y="16" width="8" height="16" rx="4" fill="#6D28D9" />
        <rect x="142" y="16" width="8" height="16" rx="4" fill="#6D28D9" />
        {[0, 1, 2, 3].map((col) =>
          [0, 1, 2].map((row) => {
            const x = 66 + col * 26;
            const y = 56 + row * 17;
            const selected = col === 2 && row === 1;
            return (
              <g key={`${col}-${row}`}>
                <rect
                  x={x}
                  y={y}
                  width="18"
                  height="12"
                  rx="3.5"
                  fill={selected ? '#7C3AED' : '#EDE9FE'}
                />
                {selected && (
                  <path
                    d={`M${x + 5} ${y + 6}L${x + 8} ${y + 9}L${x + 13} ${y + 3.5}`}
                    stroke="#FFFFFF"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
              </g>
            );
          }),
        )}
        <circle cx="176" cy="68" r="22" fill="#F5F3FF" stroke="#DDD6FE" strokeWidth="2" />
        <path
          d="M176 56C171.6 56 168 59.6 168 64V70L165 73V74H187V73L184 70V64C184 59.6 180.4 56 176 56Z"
          fill="#8B5CF6"
        />
        <circle cx="176" cy="77" r="2.6" fill="#6D28D9" />
      </svg>
    );
  }

  if (kind === 'blank') {
    return (
      <svg
        viewBox="0 0 240 132"
        className="au-tpl-svg"
        fill="none"
        aria-hidden="true"
      >
        <ellipse cx="120" cy="112" rx="84" ry="11" fill="currentColor" opacity="0.08" />
        <path d="M46 84C40 73 41 62 47 57C51 64 52 74 49 84H46Z" fill="#C4B5FD" />
        <path d="M51 84C53 71 60 63 66 61C65 70 60 78 54 84H51Z" fill="#A78BFA" />
        <path d="M41 84H58L55 104H44L41 84Z" fill="#DDD6FE" />
        <rect x="64" y="28" width="118" height="74" rx="9" fill="#6D28D9" />
        <rect x="70" y="34" width="106" height="62" rx="5" fill="#F5F3FF" />
        <circle cx="123" cy="65" r="16" fill="#7C3AED" />
        <path
          d="M123 58V72M116 65H130"
          stroke="#FFFFFF"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <rect x="52" y="102" width="142" height="7" rx="3.5" fill="#C4B5FD" />
        <path d="M188 24L194 17M194 30L202 27" stroke="#6D28D9" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 240 132"
      className="au-tpl-svg"
      fill="none"
      aria-hidden="true"
    >
      <ellipse cx="120" cy="112" rx="84" ry="11" fill="currentColor" opacity="0.08" />
      <rect x="56" y="24" width="128" height="82" rx="12" fill="#FFFFFF" stroke="#DDD6FE" strokeWidth="2" />
      <rect x="70" y="38" width="66" height="10" rx="5" fill="#7C3AED" />
      <rect x="148" y="37" width="22" height="12" rx="6" fill="#7C3AED" />
      <circle cx="164" cy="43" r="4" fill="#FFFFFF" />
      <rect x="70" y="58" width="54" height="10" rx="5" fill="#C4B5FD" />
      <rect x="148" y="57" width="22" height="12" rx="6" fill="#7C3AED" />
      <circle cx="164" cy="63" r="4" fill="#FFFFFF" />
      <rect x="70" y="78" width="60" height="10" rx="5" fill="#EDE9FE" />
      <rect x="148" y="77" width="22" height="12" rx="6" fill="#DDD6FE" />
      <circle cx="154" cy="83" r="4" fill="#FFFFFF" />
    </svg>
  );
}

/* ==========================================================================
   Agency Dashboard Tabs Permissions Selector
   ========================================================================== */
export function AgencyPermissionsSelector({
  permissions,
  onChange,
  templates,
  agencyUsers,
  permissionsMap,
  excludeUserId,
  selectedTemplateId,
  onSelectTemplateId,
  copiedFromUserId,
  onSelectCopiedUser,
  showQuickFill = true,
  portalDropdowns = true,
  ar,
}: {
  permissions: string[];
  onChange: (next: string[]) => void;
  templates: AgencyAccountTemplate[];
  agencyUsers: Invite[];
  permissionsMap: Record<string, AgencyUserPermissionRecord>;
  excludeUserId?: string;
  selectedTemplateId?: string | null;
  onSelectTemplateId?: (id: string | null) => void;
  copiedFromUserId?: string | null;
  onSelectCopiedUser?: (userId: string | null, name: string | null) => void;
  showQuickFill?: boolean;
  portalDropdowns?: boolean;
  ar: boolean;
}) {
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));
  const dir = ar ? 'rtl' : 'ltr';
  const selectedSet = useMemo(() => new Set(permissions), [permissions]);

  const activeTemplates = useMemo(
    () => templates.filter((tpl) => tpl.active !== false),
    [templates],
  );

  const availableAgencySources = useMemo(
    () => agencyUsers.filter((u) => u.accountType === 'agency' && u.id !== excludeUserId),
    [agencyUsers, excludeUserId],
  );

  const togglePermission = (id: string) => {
    const next = new Set(selectedSet);
    if (next.has(id)) {
      if (next.size <= 1) {
        showToast.info(
          t(
            'At least one dashboard tab must remain enabled.',
            'يجب الإبقاء على تبويب واحد مفعل على الأقل.',
          ),
        );
        return;
      }
      next.delete(id);
    } else {
      next.add(id);
    }
    onSelectTemplateId?.(null);
    onSelectCopiedUser?.(null, null);
    onChange(Array.from(next));
  };

  const toggleCategoryAll = (items: { id: string }[], fallbackKeepId?: string) => {
    const allSelected = items.every((item) => selectedSet.has(item.id));
    const next = new Set(selectedSet);
    if (allSelected) {
      for (const item of items) next.delete(item.id);
      if (next.size === 0) next.add(fallbackKeepId || 'home');
    } else {
      for (const item of items) next.add(item.id);
    }
    onSelectTemplateId?.(null);
    onSelectCopiedUser?.(null, null);
    onChange(Array.from(next));
  };

  const mainEnabledCount = AGENCY_MAIN_TABS.filter((m) => selectedSet.has(m.id)).length;
  const settingsEnabledCount = AGENCY_SETTINGS_TABS.filter((s) => selectedSet.has(s.id)).length;

  return (
    <div className="au-perm-box" dir={dir}>
      <div className="au-perm-box-head">
        <div className="au-perm-box-title">
          <ShieldCheck size={15} />
          <span>{t('User Dashboard Tabs Permissions', 'صلاحيات تبويبات لوحة تحكم المستخدم')}</span>
        </div>
        <span className="au-perm-count-pill">
          {permissions.length} / {ALL_AGENCY_TAB_IDS.length} {t('tabs', 'تبويب')}
        </span>
      </div>

      {showQuickFill && (
        <div className="au-perm-quickfill">
          <div className="au-perm-quickfill-col">
            <span className="au-perm-mini-label">
              {t('Apply Account Template', 'تطبيق قالب حساب')}
            </span>
            <Combobox
              label={t('Apply Account Template', 'تطبيق قالب حساب')}
              value={selectedTemplateId || '__custom__'}
              dir={dir}
              portal={portalDropdowns}
              options={[
                {
                  value: '__custom__',
                  label: t('Custom selection', 'اختيار مخصص'),
                },
                ...activeTemplates.map((tpl) => ({
                  value: tpl.id,
                  label: ar ? tpl.nameAr : translateText(tpl.nameEn),
                  badge: `${tpl.permissions.length}`,
                })),
              ]}
              onChange={(val) => {
                if (val === '__custom__') {
                  onSelectTemplateId?.(null);
                  return;
                }
                const found = activeTemplates.find((item) => item.id === val);
                if (found) {
                  onSelectTemplateId?.(found.id);
                  onSelectCopiedUser?.(null, null);
                  onChange(normalizeAgencyPermissions(found.permissions));
                }
              }}
            />
          </div>

          <div className="au-perm-quickfill-col">
            <span className="au-perm-mini-label">
              {t('Copy from Agency User', 'نسخ من مستخدم وكالة')}
            </span>
            <Combobox
              label={t('Copy permissions from Agency user', 'نسخ الصلاحيات من مستخدم وكالة')}
              value={copiedFromUserId || '__none__'}
              dir={dir}
              portal={portalDropdowns}
              disabled={availableAgencySources.length === 0}
              options={[
                {
                  value: '__none__',
                  label:
                    availableAgencySources.length === 0
                      ? t('No other Agency users yet', 'لا يوجد مستخدمو وكالة آخرون')
                      : t('Select Agency user…', 'اختر مستخدم وكالة…'),
                },
                ...availableAgencySources.map((u) => {
                  const uPerms = resolveAgencyPermissionsForUser(u.id, permissionsMap);
                  return {
                    value: u.id,
                    label: u.name || u.email,
                    badge: `${uPerms.length}`,
                  };
                }),
              ]}
              onChange={(val) => {
                if (val === '__none__') {
                  onSelectCopiedUser?.(null, null);
                  return;
                }
                const source = availableAgencySources.find((u) => u.id === val);
                if (source) {
                  const copied = resolveAgencyPermissionsForUser(source.id, permissionsMap);
                  onSelectTemplateId?.(null);
                  onSelectCopiedUser?.(source.id, source.name || source.email);
                  onChange(copied);
                  showToast.success(
                    t(
                      `Copied ${copied.length} tab permissions from ${source.name || source.email}`,
                      `تم نسخ ${copied.length} صلاحية من ${source.name || source.email}`,
                    ),
                  );
                }
              }}
            />
          </div>
        </div>
      )}

      {/* Preset Quick Chips */}
      <div className="au-perm-presets">
        <button
          type="button"
          className={`au-perm-chip ${isFullAgencyAccess(permissions) ? 'is-active' : ''}`}
          onClick={() => {
            onSelectTemplateId?.(null);
            onSelectCopiedUser?.(null, null);
            onChange([...ALL_AGENCY_TAB_IDS]);
          }}
        >
          {t('Select All', 'تحديد الكل')}
        </button>
        <button
          type="button"
          className="au-perm-chip"
          onClick={() => {
            onSelectTemplateId?.(null);
            onSelectCopiedUser?.(null, null);
            onChange([
              'home',
              'funnels',
              'contacts',
              'products',
              'analytics',
              'settings:profile',
              'settings:domains',
              'settings:email',
              'settings:payment-methods',
              'settings:pixel',
            ]);
          }}
        >
          {t('Store & Sales', 'المتجر والمبيعات')}
        </button>
        <button
          type="button"
          className="au-perm-chip"
          onClick={() => {
            onSelectTemplateId?.(null);
            onSelectCopiedUser?.(null, null);
            onChange([
              'home',
              'inbox',
              'crm',
              'contacts',
              'follow-up',
              'booking',
              'settings:profile',
              'settings:business',
            ]);
          }}
        >
          {t('Booking & CRM', 'الحجوزات والعملاء')}
        </button>
        <button
          type="button"
          className="au-perm-chip"
          onClick={() => {
            onSelectTemplateId?.(null);
            onSelectCopiedUser?.(null, null);
            onChange(['home', 'settings:profile']);
          }}
        >
          {t('Minimal', 'الحد الأدنى')}
        </button>
      </div>

      {/* Main Dashboard Modules */}
      <div className="au-perm-group">
        <div className="au-perm-group-head">
          <span>
            <LayoutGrid size={13} />
            {t('Main Dashboard Tabs', 'تبويبات لوحة التحكم الرئيسية')}
            <small>
              ({mainEnabledCount}/{AGENCY_MAIN_TABS.length})
            </small>
          </span>
          <button
            type="button"
            className="au-perm-toggle-all"
            onClick={() => toggleCategoryAll(AGENCY_MAIN_TABS, 'home')}
          >
            {mainEnabledCount === AGENCY_MAIN_TABS.length
              ? t('Keep Essential', 'الإبقاء على الأساسي')
              : t('Enable All', 'تفعيل الكل')}
          </button>
        </div>
        <div className="au-perm-grid">
          {AGENCY_MAIN_TABS.map((item) => {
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
                <span className="au-perm-item-text">{translateText(item.label)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Settings Sub-Tabs */}
      <div className="au-perm-group">
        <div className="au-perm-group-head">
          <span>
            <Settings size={13} />
            {t('Settings Tabs', 'تبويبات الإعدادات')}
            <small>
              ({settingsEnabledCount}/{AGENCY_SETTINGS_TABS.length})
            </small>
          </span>
          <button
            type="button"
            className="au-perm-toggle-all"
            onClick={() => toggleCategoryAll(AGENCY_SETTINGS_TABS, 'home')}
          >
            {settingsEnabledCount === AGENCY_SETTINGS_TABS.length
              ? t('Disable All Settings', 'إيقاف كل الإعدادات')
              : t('Enable All Settings', 'تفعيل كل الإعدادات')}
          </button>
        </div>
        <div className="au-perm-grid">
          {AGENCY_SETTINGS_TABS.map((item) => {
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
                <span className="au-perm-item-text">{translateText(item.label)}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   Structured Account Details View (matching accounts2.jpeg, full smooth scroll)
   ========================================================================== */
export function AccountDetailsView({
  user,
  onBack,
  onToggleStatus,
  onCopyActivation,
  onOpenInvitation,
  onSwitchUser,
  onEditAgencyPermissions,
  onOpenCopySettings,
  onDeleteUser,
  permissionsMap,
  templates,
  ar,
  isFreePlanEnabled,
  freePlanName,
  busyUserId,
  switchingUser,
}: {
  user: Invite;
  onBack: () => void;
  onToggleStatus: (user: Invite) => Promise<void>;
  onCopyActivation: (id: string, email?: string) => Promise<void>;
  onOpenInvitation: (user: Invite) => void;
  onSwitchUser: (user: Invite) => Promise<void>;
  onEditAgencyPermissions: (user: Invite) => void;
  onOpenCopySettings: (user: Invite) => void;
  onDeleteUser: (user: Invite) => void;
  permissionsMap: Record<string, AgencyUserPermissionRecord>;
  templates: AgencyAccountTemplate[];
  ar: boolean;
  isFreePlanEnabled: boolean;
  freePlanName: string;
  busyUserId: string | null;
  switchingUser: string | null;
}) {
  const uiLang = useUILanguage();
  const dateLocale = resolveDateLocale(uiLang);
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));
  const dir = ar ? 'rtl' : 'ltr';

  const isAgency = user.accountType === 'agency';
  const sub = useSubscription(isAgency ? null : user.id);
  const wallet = useWallet(isAgency ? null : user.id);
  const ledger = useLedger(isAgency ? null : user.id);
  const requests = useUserRequests(isAgency ? null : user.id, isAgency ? null : user.email);

  const activitySectionRef = useRef<HTMLDivElement>(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreAnchorRef = useRef<HTMLButtonElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const [morePos, setMorePos] = useState({ top: 0, left: 0 });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (moreMenuOpen) setMoreMenuOpen(false);
        else onBack();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreMenuOpen, onBack]);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const outside = (e: PointerEvent) => {
      if (
        !moreMenuRef.current?.contains(e.target as Node) &&
        !moreAnchorRef.current?.contains(e.target as Node)
      ) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [moreMenuOpen]);

  const currentStatus =
    user.status === 'Deactivated' || user.status === 'Inactive'
      ? 'Inactive'
      : user.status === 'Pending' || user.status === 'Invited'
        ? 'Pending'
        : 'Active';
  const isActive = currentStatus === 'Active';
  const isPending = currentStatus === 'Pending';
  const isBusy = busyUserId === user.id;

  const createdDate = safeDate(user.created);
  const activatedDate = user.activatedAt ? safeDate(user.activatedAt) : null;
  const subRaw = sub.data as Record<string, unknown> | null;
  const renewalRaw =
    (subRaw?.expiresAt as string | undefined) ||
    (subRaw?.currentPeriodEnd as string | undefined) ||
    (subRaw?.renewsAt as string | undefined) ||
    '';
  const renewalDate = renewalRaw ? safeDate(renewalRaw) : null;

  const formatDay = (d: Date | null) =>
    d
      ? new Intl.DateTimeFormat(dateLocale, {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }).format(d)
      : '—';

  const formatShortDate = (d: Date | null) =>
    d
      ? new Intl.DateTimeFormat(dateLocale, {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }).format(d)
      : '—';

  const formatShortTime = (d: Date | null) =>
    d
      ? new Intl.DateTimeFormat(dateLocale, {
          hour: '2-digit',
          minute: '2-digit',
        }).format(d)
      : '';

  const statusLabel =
    currentStatus === 'Active'
      ? t('Active', 'نشط')
      : currentStatus === 'Pending'
        ? t('Pending', 'قيد الانتظار')
        : t('Inactive', 'غير نشط');

  const availableCredits = wallet.data?.balance ?? user.credits ?? 0;
  const subPlanName = sub.data?.plan?.name
    ? typeof sub.data.plan.name === 'object'
      ? ar
        ? sub.data.plan.name.ar || sub.data.plan.name.en
        : translateText(sub.data.plan.name.en || sub.data.plan.name.ar)
      : translateText(String(sub.data.plan.name))
    : '';

  const isMemberFreePlanEnabled = isFreePlanEnabled && user.applyFreePlan !== false;
  const planDisplayName = isAgency
    ? t('Shared Admin Plan', 'باقة المسؤول المشتركة')
    : subPlanName ||
      (isPending
        ? isMemberFreePlanEnabled
          ? freePlanName || t('Free Plan', 'الخطة المجانية')
          : t('Mandatory Checkout', 'اشتراك إلزامي')
        : t('No Active Plan', 'بدون باقة نشطة'));

  const billingCycleRaw = String(
    (subRaw?.billingType as string | undefined) ||
      (subRaw?.interval as string | undefined) ||
      (sub.data?.plan as Record<string, unknown> | undefined)?.billingType ||
      '',
  ).toLowerCase();
  const billingCycleLabel = isAgency
    ? t('Shared Workspace Wallet', 'محفظة المسؤول المشتركة')
    : billingCycleRaw.includes('year') || billingCycleRaw.includes('annual')
      ? t('Annual', 'سنوي')
      : billingCycleRaw.includes('month')
        ? t('Monthly', 'شهري')
        : billingCycleRaw.includes('one') || billingCycleRaw.includes('life')
          ? t('One-time', 'دفعة واحدة')
          : sub.data
            ? t('Monthly', 'شهري')
            : '—';

  const [monthWindow] = useState(() => {
    const now = new Date();
    const thisMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastMonthKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    return { thisMonthKey, lastMonthKey };
  });

  const usageStats = useMemo(() => {
    let thisMonthSpent = 0;
    let lastMonthSpent = 0;
    const monthBuckets = new Set<string>();
    let totalUsageEntries = 0;

    for (const entry of ledger.data) {
      const e = entry as unknown as Record<string, unknown>;
      const rawAmt = Number(entry.amount ?? e.credits ?? 0);
      const type = String(entry.type || '');
      const isDebit = type === 'usage' || type === 'debit' || rawAmt < 0;
      if (!isDebit) continue;
      const spent = Math.abs(rawAmt);
      if (!spent) continue;
      totalUsageEntries += spent;
      const dt = safeDate(entry.createdAt);
      if (dt) {
        const mk = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
        monthBuckets.add(mk);
        if (mk === monthWindow.thisMonthKey) thisMonthSpent += spent;
        else if (mk === monthWindow.lastMonthKey) lastMonthSpent += spent;
      }
    }

    const allocated = Math.max(
      wallet.data?.lifetimeAllocated ?? 0,
      (sub.data?.plan?.credits ?? 0) + availableCredits,
      availableCredits + (wallet.data?.lifetimeSpent ?? totalUsageEntries),
    );
    const consumed = wallet.data?.lifetimeSpent ?? totalUsageEntries;
    const cycleTotal = Math.max(allocated, consumed + availableCredits);
    const usedPct = cycleTotal > 0 ? Math.min(100, Math.round((consumed / cycleTotal) * 100)) : 0;
    const monthlyAvg =
      monthBuckets.size > 0
        ? Math.round(totalUsageEntries / monthBuckets.size)
        : consumed > 0
          ? consumed
          : 0;

    return {
      cycleTotal,
      consumed,
      usedPct,
      thisMonthSpent,
      lastMonthSpent,
      monthlyAvg,
    };
  }, [ledger.data, wallet.data, sub.data, availableCredits, monthWindow]);

  const agencyPermRecord = isAgency ? permissionsMap[user.id] : undefined;
  const agencyPermissions = useMemo(
    () => (isAgency ? resolveAgencyPermissionsForUser(user.id, permissionsMap) : []),
    [isAgency, user.id, permissionsMap],
  );
  const agencyPermSet = useMemo(() => new Set(agencyPermissions), [agencyPermissions]);
  const matchedTemplate = useMemo(
    () =>
      agencyPermRecord?.templateId
        ? templates.find((tpl) => tpl.id === agencyPermRecord.templateId) || null
        : null,
    [agencyPermRecord, templates],
  );

  // Pagination & category filter state for Recent Activity (defaults to 5 rows per page)
  const [activityTableState, setActivityTableState] = useState<{
    userId: string;
    page: number;
    pageSize: number;
    category: 'all' | 'credits' | 'subscriptions' | 'account';
  }>({
    userId: user.id,
    page: 1,
    pageSize: 5,
    category: 'all',
  });

  const activeCategory =
    activityTableState.userId === user.id ? activityTableState.category : 'all';
  const activityPageSize = activityTableState.pageSize;
  const rawActivityPage =
    activityTableState.userId === user.id ? activityTableState.page : 1;

  const activityRows = useMemo(() => {
    const loc = (en: string, arabic: string) => (ar ? arabic : translateText(en));
    const rows: Array<{
      id: string;
      iso: string;
      date: Date | null;
      kind: 'usage' | 'credit' | 'renewal' | 'permission' | 'activated' | 'created';
      group: 'credits' | 'subscriptions' | 'account';
      activity: string;
      details: string;
      badgeText?: string;
      badgeTone?: 'positive' | 'negative' | 'warning' | 'danger' | 'neutral';
    }> = [];

    for (const entry of ledger.data) {
      const e = entry as unknown as Record<string, unknown>;
      const amt = Number(entry.amount ?? 0);
      const absAmt = Math.abs(amt);
      const type = String(entry.type || '');
      const rawNote = String(e.description || e.reason || e.feature || e.note || '').trim();
      const localizedNote = rawNote ? translateText(rawNote) : '';
      const dt = safeDate(entry.createdAt);
      if (type === 'usage' || amt < 0) {
        rows.push({
          id: `led-${entry.id}`,
          iso: String(entry.createdAt || ''),
          date: dt,
          kind: 'usage',
          group: 'credits',
          activity: loc('Credit usage', 'استهلاك رصيد'),
          details:
            localizedNote ||
            loc(
              `Used ${absAmt.toLocaleString('en-US')} credits from account balance.`,
              `تم استخدام ${absAmt.toLocaleString('en-US')} كريديت من رصيد الحساب.`,
            ),
          badgeText: absAmt > 0 ? `−${absAmt.toLocaleString('en-US')}` : undefined,
          badgeTone: 'neutral',
        });
      } else {
        rows.push({
          id: `led-${entry.id}`,
          iso: String(entry.createdAt || ''),
          date: dt,
          kind: 'credit',
          group: 'credits',
          activity: loc('Credit allocation', 'إضافة رصيد'),
          details:
            localizedNote ||
            loc(
              `Added ${absAmt.toLocaleString('en-US')} credits to account balance.`,
              `تمت إضافة ${absAmt.toLocaleString('en-US')} كريديت إلى رصيد الحساب.`,
            ),
          badgeText: absAmt > 0 ? `+${absAmt.toLocaleString('en-US')}` : undefined,
          badgeTone: 'positive',
        });
      }
    }

    for (const req of requests.data) {
      const dt = safeDate(req.decidedAt || req.createdAt);
      const pName =
        typeof req.plan?.name === 'object'
          ? ar
            ? req.plan.name.ar || req.plan.name.en
            : translateText(req.plan.name.en || req.plan.name.ar)
          : req.plan?.name
            ? translateText(String(req.plan.name))
            : '';
      const statusNorm = String(req.status || '').toLowerCase();
      const statusText =
        statusNorm === 'approved'
          ? loc('Approved', 'معتمد')
          : statusNorm === 'rejected'
            ? loc('Rejected', 'مرفوض')
            : statusNorm === 'cancelled'
              ? loc('Cancelled', 'ملغى')
              : loc('Pending', 'قيد المراجعة');
      const statusTone: 'positive' | 'danger' | 'neutral' | 'warning' =
        statusNorm === 'approved'
          ? 'positive'
          : statusNorm === 'rejected'
            ? 'danger'
            : statusNorm === 'cancelled'
              ? 'neutral'
              : 'warning';

      rows.push({
        id: `req-${req.id}`,
        iso: String(req.decidedAt || req.createdAt || ''),
        date: dt,
        kind: 'renewal',
        group: 'subscriptions',
        activity:
          req.type === 'wallet_topup'
            ? loc('Wallet top-up', 'شحن المحفظة')
            : loc('Subscription update', 'تحديث الاشتراك'),
        details: pName || loc('Subscription plan request', 'طلب باقة اشتراك'),
        badgeText: statusText,
        badgeTone: statusTone,
      });
    }

    if (isAgency && agencyPermRecord?.updatedAt) {
      rows.push({
        id: `perm-${user.id}`,
        iso: agencyPermRecord.updatedAt,
        date: safeDate(agencyPermRecord.updatedAt),
        kind: 'permission',
        group: 'account',
        activity: loc('Permissions configured', 'تحديث الصلاحيات'),
        details: agencyPermRecord.copiedFromName
          ? loc(
              `Copied ${agencyPermissions.length} dashboard tab permissions from ${agencyPermRecord.copiedFromName}.`,
              `تم نسخ صلاحيات ${agencyPermissions.length} تبويب من ${agencyPermRecord.copiedFromName}.`,
            )
          : matchedTemplate
            ? loc(
                `Applied "${matchedTemplate.nameEn}" template (${agencyPermissions.length} tabs).`,
                `تم تطبيق قالب "${matchedTemplate.nameAr}" (${agencyPermissions.length} تبويب).`,
              )
            : loc(
                `${agencyPermissions.length} of ${ALL_AGENCY_TAB_IDS.length} dashboard tabs enabled.`,
                `تم تفعيل ${agencyPermissions.length} من أصل ${ALL_AGENCY_TAB_IDS.length} تبويب في لوحة التحكم.`,
              ),
        badgeText: `${agencyPermissions.length}/${ALL_AGENCY_TAB_IDS.length}`,
        badgeTone: 'neutral',
      });
    }

    if (activatedDate) {
      rows.push({
        id: `act-${user.id}`,
        iso: user.activatedAt || '',
        date: activatedDate,
        kind: 'activated',
        group: 'account',
        activity: loc('Account activated', 'تفعيل الحساب'),
        details: isAgency
          ? loc(
              'Agency workspace provisioned and activated directly.',
              'تم تجهيز وتفعيل مساحة عمل مستخدم الوكالة مباشرة.',
            )
          : loc(
              'User verified credentials and activated workspace access.',
              'قام المستخدم بتأكيد الحساب وتفعيل الوصول لمساحة العمل.',
            ),
        badgeText: loc('Verified', 'مفعل'),
        badgeTone: 'positive',
      });
    }

    if (createdDate) {
      rows.push({
        id: `crt-${user.id}`,
        iso: user.created || '',
        date: createdDate,
        kind: 'created',
        group: 'account',
        activity: isAgency
          ? loc('Agency account created', 'إنشاء حساب وكالة')
          : loc('Invitation sent', 'إرسال دعوة الحساب'),
        details: isAgency
          ? loc(
              `Provisioned ${user.email} under shared administrator billing.`,
              `تم إنشاء الحساب ${user.email} ضمن الفوترة المشتركة للمسؤول.`,
            )
          : loc(
              `Generated activation invite for ${user.email}.`,
              `تم إنشاء دعوة التفعيل للبريد ${user.email}.`,
            ),
      });
    }

    rows.sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0));
    return rows;
  }, [
    ledger.data,
    requests.data,
    isAgency,
    agencyPermRecord,
    agencyPermissions.length,
    matchedTemplate,
    activatedDate,
    createdDate,
    user.id,
    user.email,
    user.activatedAt,
    user.created,
    ar,
  ]);

  const filteredActivityRows = useMemo(() => {
    if (activeCategory === 'all') return activityRows;
    return activityRows.filter((row) => row.group === activeCategory);
  }, [activityRows, activeCategory]);

  const totalActivityPages = Math.max(
    1,
    Math.ceil(filteredActivityRows.length / activityPageSize),
  );
  const currentActivityPage = Math.min(rawActivityPage, totalActivityPages);
  const activityStartIndex = (currentActivityPage - 1) * activityPageSize;
  const activityEndIndex = Math.min(
    activityStartIndex + activityPageSize,
    filteredActivityRows.length,
  );
  const pagedActivityRows = filteredActivityRows.slice(
    activityStartIndex,
    activityEndIndex,
  );
  const activityPageItems = buildActivityPageNumbers(
    currentActivityPage,
    totalActivityPages,
  );

  const openMoreMenu = () => {
    const r = moreAnchorRef.current?.getBoundingClientRect();
    if (!r) return;
    const width = 220;
    const height = 240;
    setMorePos({
      top:
        r.bottom + height > window.innerHeight
          ? Math.max(12, r.top - height)
          : r.bottom + 6,
      left: Math.max(
        12,
        Math.min(ar ? r.left : r.right - width, window.innerWidth - width - 12),
      ),
    });
    setMoreMenuOpen((v) => !v);
  };

  return (
    <div className="au-details-view" dir={dir}>
      <div className="au-details-topbar">
        <div className="au-details-topbar-start">
          <button
            type="button"
            className="au-back-btn"
            onClick={onBack}
            aria-label={t('Back to accounts', 'العودة إلى الحسابات')}
          >
            {ar ? <ArrowRight size={16} /> : <ArrowLeft size={16} />}
          </button>
          <h1>{t('Account Details', 'تفاصيل حساب العميل')}</h1>
        </div>

        <div className="au-details-topbar-actions">
          <button
            type="button"
            className="ob-primary au-btn-open-account"
            disabled={!!switchingUser || user.role !== 'USER' || isPending}
            onClick={() => void onSwitchUser(user)}
          >
            <ExternalLink size={15} />
            <span>{t('Open Account', 'فتح الحساب')}</span>
          </button>

          {isAgency ? (
            <button
              type="button"
              className="ob-secondary au-btn-outline"
              onClick={() => onEditAgencyPermissions(user)}
            >
              <Pencil size={14} />
              <span>{t('Edit Account', 'تعديل الحساب')}</span>
            </button>
          ) : (
            <button
              type="button"
              className="ob-secondary au-btn-outline"
              onClick={() => onOpenInvitation(user)}
            >
              <Mail size={14} />
              <span>{t('View Invitation', 'عرض الدعوة')}</span>
            </button>
          )}

          <button
            ref={moreAnchorRef}
            type="button"
            className="ob-secondary au-btn-icon-square"
            aria-label={t('More account actions', 'المزيد من الإجراءات')}
            aria-haspopup="menu"
            aria-expanded={moreMenuOpen}
            onClick={openMoreMenu}
          >
            <MoreHorizontal size={17} />
          </button>

          {moreMenuOpen &&
            createPortal(
              <div
                ref={moreMenuRef}
                className="ob-action-popover"
                role="menu"
                dir={dir}
                style={morePos}
              >
                {isAgency && (
                  <button
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onOpenCopySettings(user);
                    }}
                  >
                    <Copy size={14} />
                    {t('Copy settings', 'نسخ الإعدادات')}
                  </button>
                )}
                <button
                  role="menuitem"
                  disabled={isPending || isBusy}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void onToggleStatus(user);
                  }}
                >
                  {isActive ? <UserX size={14} /> : <UserCheck size={14} />}
                  {isPending
                    ? t('Awaiting first sign-in', 'بانتظار تسجيل الدخول الأول')
                    : isActive
                      ? t('Deactivate account', 'تعطيل الحساب')
                      : t('Activate account', 'تفعيل الحساب')}
                </button>
                {!isAgency && (
                  <button
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      void onCopyActivation(user.id, user.email);
                    }}
                  >
                    <Copy size={14} />
                    {t('Copy activation link', 'نسخ رابط التفعيل')}
                  </button>
                )}
                <div className="ob-popover-divider" />
                <button
                  role="menuitem"
                  className="is-danger"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onDeleteUser(user);
                  }}
                >
                  <Trash2 size={14} />
                  {t('Delete user', 'حذف المستخدم')}
                </button>
              </div>,
              document.body,
            )}
        </div>
      </div>

      {/* Hero Summary Card */}
      <div className="au-hero-card">
        <div className="au-hero-identity">
          <span
            className="au-hero-avatar"
            style={getAccountAvatarStyle(user.name || user.email)}
          >
            {getAccountInitials(user.name || user.email)}
          </span>

          <div className="au-hero-main">
            <div className="au-hero-title-line">
              <h2>{user.name || user.email.split('@')[0]}</h2>
              <button
                type="button"
                role="switch"
                aria-checked={isActive}
                disabled={isPending || isBusy}
                onClick={() => void onToggleStatus(user)}
                className={`ob-toggle ${isActive ? 'on' : ''}`}
                title={
                  isPending
                    ? t('Awaiting first sign-in', 'بانتظار تسجيل الدخول الأول')
                    : isActive
                      ? t('Click to deactivate account', 'انقر لتعطيل الحساب')
                      : t('Click to activate account', 'انقر لتفعيل الحساب')
                }
              >
                <span />
              </button>
            </div>

            <div className="au-hero-badges-row">
              <span
                className={`au-status-pill ${
                  isActive ? 'is-active' : isPending ? 'is-pending' : 'is-inactive'
                }`}
              >
                <i />
                {isActive
                  ? t('Active account', 'اشتراك نشط')
                  : statusLabel}
              </span>
              <span className="au-plan-pill">{planDisplayName}</span>
              <span className="au-hero-sep" aria-hidden="true">
                |
              </span>
              <span className="au-hero-credits-inline">
                <Coins size={14} />
                {isAgency ? (
                  <span>{t('Shared Admin Credits', 'رصيد المسؤول المشترك')}</span>
                ) : (
                  <span>
                    <b>{availableCredits.toLocaleString('en-US')}</b>{' '}
                    {t('credits available', 'كريديت متاح')}
                  </span>
                )}
              </span>
            </div>

            <div className="au-hero-submeta">
              <span className="au-hero-meta-item">
                <Building2 size={13} />
                <span dir="ltr">{user.email}</span>
              </span>
              <span className="au-hero-meta-item">
                <code>{user.id}</code>
                <button
                  type="button"
                  className="ob-text-link"
                  onClick={() => {
                    void navigator.clipboard.writeText(user.id);
                    showToast.success(t('User ID copied', 'تم نسخ معرف المستخدم'));
                  }}
                  title={t('Copy UID', 'نسخ المعرف')}
                >
                  <Copy size={11} />
                </button>
              </span>
            </div>
          </div>
        </div>

        {/* 3-Card Summary Strip */}
        <div className="au-hero-strip">
          <div className="au-strip-box">
            <div className="au-strip-box-body">
              <span className="au-strip-label">
                {renewalDate
                  ? t('Subscription Renewal', 'تجديد الاشتراك')
                  : t('Account Created', 'تاريخ إنشاء الحساب')}
              </span>
              <strong className="au-strip-value">
                {formatDay(renewalDate || createdDate)}
              </strong>
              <small className="au-strip-hint">
                {isAgency
                  ? t(
                      'Active immediately under shared workspace billing',
                      'مفعّل مباشرة ضمن فوترة مسؤول المنصة',
                    )
                  : renewalDate
                    ? t(
                        'Auto-renews according to current plan',
                        'يتجدد تلقائياً حسب الباقة الحالية',
                      )
                    : isPending
                      ? t('Awaiting password activation', 'بانتظار تفعيل كلمة المرور')
                      : t('Managed workspace member', 'حساب مرتبط بمساحة العمل')}
              </small>
            </div>
            <span className="au-strip-icon">
              <CalendarDays size={18} />
            </span>
          </div>

          <div className="au-strip-box">
            <div className="au-strip-box-body">
              <span className="au-strip-label">
                {isAgency
                  ? t('Enabled Dashboard Tabs', 'التبويبات المفعلة')
                  : t('Available Balance', 'الرصيد المتاح')}
              </span>
              <strong className="au-strip-value">
                {isAgency
                  ? `${agencyPermissions.length} / ${ALL_AGENCY_TAB_IDS.length} ${t('Tabs', 'تبويب')}`
                  : `${availableCredits.toLocaleString('en-US')} ${t('Credits', 'كريديت')}`}
              </strong>
              <small className="au-strip-hint">
                {isAgency
                  ? isFullAgencyAccess(agencyPermissions)
                    ? t('Full dashboard access granted', 'صلاحية وصول كاملة للوحة التحكم')
                    : t('Custom tab permissions active', 'صلاحيات مخصصة لتبويبات اللوحة')
                  : `${(wallet.data?.lifetimeAllocated ?? 0).toLocaleString('en-US')} ${t('lifetime allocated', 'إجمالي الرصيد المخصص')}`}
              </small>
            </div>
            <span className="au-strip-icon">
              {isAgency ? <ShieldCheck size={18} /> : <Coins size={18} />}
            </span>
          </div>

          <div className="au-strip-box au-strip-box-cta">
            <button
              type="button"
              className="au-usage-log-btn"
              onClick={() =>
                activitySectionRef.current?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'start',
                })
              }
            >
              <BarChart3 size={16} />
              <span>{t('View Usage Log', 'عرض سجل الاستهلاك')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2-Column Breakdown Grid */}
      <div className="au-details-two-col">
        <div className="au-detail-card">
          <div className="au-detail-card-head">
            <Layers size={16} />
            <h3>{t('Subscription Details', 'تفاصيل الاشتراك')}</h3>
          </div>
          <div className="au-kv-list">
            <div className="au-kv-row">
              <span>{t('Plan', 'الباقة')}</span>
              <b>{planDisplayName}</b>
            </div>
            <div className="au-kv-row">
              <span>{t('Subscription Status', 'حالة الاشتراك')}</span>
              <span
                className={`au-status-pill ${
                  isActive ? 'is-active' : isPending ? 'is-pending' : 'is-inactive'
                }`}
              >
                <i />
                {statusLabel}
              </span>
            </div>
            <div className="au-kv-row">
              <span>{t('Billing Cycle', 'مدة الفوترة')}</span>
              <b>{billingCycleLabel}</b>
            </div>
            <div className="au-kv-row">
              <span>
                {renewalDate
                  ? t('Next Renewal Date', 'تاريخ التجديد القادم')
                  : t('Activation Date', 'تاريخ التفعيل')}
              </span>
              <b>{formatDay(renewalDate || activatedDate)}</b>
            </div>
            <div className="au-kv-row">
              <span>{t('Starting Cycle Balance', 'الرصيد في بداية الدورة')}</span>
              <b>
                {isAgency
                  ? t('Shared Admin Balance', 'مشترك مع المسؤول')
                  : `${usageStats.cycleTotal.toLocaleString('en-US')} ${t('Credits', 'كريديت')}`}
              </b>
            </div>
          </div>
        </div>

        <div className="au-detail-card">
          <div className="au-detail-card-head">
            <Coins size={16} />
            <h3>
              {isAgency
                ? t('Workspace Access & Shared Usage', 'نطاق الصلاحيات والاستهلاك المشترك')
                : t('Credit Usage in Current Cycle', 'استهلاك الرصيد في الدورة الحالية')}
            </h3>
          </div>

          {isAgency ? (
            <div className="au-usage-body">
              <div className="au-usage-headline">
                <strong>
                  {Math.round(
                    (agencyPermissions.length / ALL_AGENCY_TAB_IDS.length) * 100,
                  )}
                  % {t('enabled', 'مفعل')}
                </strong>
                <span>
                  {agencyPermissions.length} {t('of', 'من')} {ALL_AGENCY_TAB_IDS.length}{' '}
                  {t('dashboard tabs', 'تبويب لوحة تحكم')}
                </span>
              </div>
              <div className="au-progress-track">
                <span
                  style={{
                    width: `${Math.round(
                      (agencyPermissions.length / ALL_AGENCY_TAB_IDS.length) * 100,
                    )}%`,
                  }}
                />
              </div>
              <div className="au-usage-mini-cols">
                <div>
                  <small>{t('Main Modules', 'التبويبات الرئيسية')}</small>
                  <b>
                    {AGENCY_MAIN_TABS.filter((m) => agencyPermSet.has(m.id)).length} /{' '}
                    {AGENCY_MAIN_TABS.length}
                  </b>
                </div>
                <div>
                  <small>{t('Settings Tabs', 'تبويبات الإعدادات')}</small>
                  <b>
                    {AGENCY_SETTINGS_TABS.filter((s) => agencyPermSet.has(s.id)).length} /{' '}
                    {AGENCY_SETTINGS_TABS.length}
                  </b>
                </div>
                <div>
                  <small>{t('Billing Mode', 'نظام الرصيد')}</small>
                  <b>{t('Shared', 'مشترك')}</b>
                </div>
              </div>
            </div>
          ) : (
            <div className="au-usage-body">
              <div className="au-usage-headline">
                <strong>
                  {usageStats.usedPct}% {t('used', 'مستخدم')}
                </strong>
                <span>
                  {usageStats.consumed.toLocaleString('en-US')} {t('of', 'من')}{' '}
                  {usageStats.cycleTotal.toLocaleString('en-US')}{' '}
                  {t('credits', 'كريديت')}
                </span>
              </div>
              <div className="au-progress-track">
                <span style={{ width: `${usageStats.usedPct}%` }} />
              </div>
              <div className="au-usage-mini-cols">
                <div>
                  <small>
                    <CalendarDays size={12} />
                    {t('This Month', 'هذا الشهر')}
                  </small>
                  <b>
                    {usageStats.thisMonthSpent.toLocaleString('en-US')}{' '}
                    {t('Credits', 'كريديت')}
                  </b>
                </div>
                <div>
                  <small>
                    <CalendarDays size={12} />
                    {t('Last Month', 'الشهر الماضي')}
                  </small>
                  <b>
                    {usageStats.lastMonthSpent.toLocaleString('en-US')}{' '}
                    {t('Credits', 'كريديت')}
                  </b>
                </div>
                <div>
                  <small>
                    <ArrowUpRight size={12} />
                    {t('Monthly Average', 'متوسط شهري')}
                  </small>
                  <b>
                    {usageStats.monthlyAvg.toLocaleString('en-US')}{' '}
                    {t('Credits', 'كريديت')}
                  </b>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Agency Dashboard Tabs Permissions Overview Card */}
      {isAgency && (
        <div className="au-detail-card">
          <div className="au-detail-card-head au-detail-card-head-between">
            <div className="au-detail-card-head-title">
              <ShieldCheck size={16} />
              <h3>
                {t(
                  'Assigned User Dashboard Tabs Permissions',
                  'صلاحيات تبويبات لوحة التحكم المخصصة',
                )}
              </h3>
              {matchedTemplate && (
                <span className="au-plan-pill">
                  {ar ? matchedTemplate.nameAr : translateText(matchedTemplate.nameEn)}
                </span>
              )}
            </div>
            <div className="au-inline-actions">
              <button
                type="button"
                className="ob-secondary au-btn-sm"
                onClick={() => onOpenCopySettings(user)}
              >
                <Copy size={13} />
                <span>{t('Copy settings', 'نسخ الإعدادات')}</span>
              </button>
              <button
                type="button"
                className="ob-primary au-btn-sm"
                onClick={() => onEditAgencyPermissions(user)}
              >
                <Pencil size={13} />
                <span>{t('Edit Permissions', 'تعديل الصلاحيات')}</span>
              </button>
            </div>
          </div>

          <div className="au-assigned-perms-wrap">
            {[...AGENCY_MAIN_TABS, ...AGENCY_SETTINGS_TABS].map((tab) => {
              const allowed = agencyPermSet.has(tab.id);
              return (
                <span
                  key={tab.id}
                  className={`au-assigned-pill ${allowed ? 'is-on' : 'is-off'}`}
                >
                  {allowed ? <CheckCircle2 size={12} /> : <X size={11} />}
                  <span>
                    {tab.category === 'settings'
                      ? `${t('Settings', 'الإعدادات')}: ${translateText(tab.label)}`
                      : translateText(tab.label)}
                  </span>
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Recent Activity Card with 5-Row Default Pagination & Executive UI */}
      <div ref={activitySectionRef} className="au-detail-card au-activity-card">
        <div className="au-activity-header">
          <div className="au-activity-title-group">
            <span className="au-activity-head-icon" aria-hidden="true">
              <Clock size={16} />
            </span>
            <div>
              <div className="au-activity-title-row">
                <h3>{t('Recent Activity', 'النشاط الأخير')}</h3>
                <span className="au-count-pill au-count-pill-sm">
                  {filteredActivityRows.length}
                </span>
              </div>
              <p className="au-activity-subtitle">
                {t(
                  'Real-time log of credit usage, plan updates, and workspace events.',
                  'سجل فوري لحركة الأرصدة وتحديثات الاشتراك وأحداث الحساب.',
                )}
              </p>
            </div>
          </div>

          {activityRows.length > 0 && (
            <div
              className="au-activity-filters"
              role="group"
              aria-label={t('Filter activity', 'تصفية النشاط')}
            >
              {(
                [
                  ['all', t('All', 'الكل')],
                  ['credits', t('Credits', 'الرصيد')],
                  ['subscriptions', t('Subscriptions', 'الاشتراكات')],
                  ['account', t('Account', 'الحساب')],
                ] as const
              ).map(([catKey, catLabel]) => (
                <button
                  key={catKey}
                  type="button"
                  className={`au-perm-chip ${activeCategory === catKey ? 'is-active' : ''}`}
                  onClick={() =>
                    setActivityTableState((prev) => ({
                      userId: user.id,
                      page: 1,
                      pageSize: prev.pageSize,
                      category: catKey,
                    }))
                  }
                >
                  {catLabel}
                </button>
              ))}
            </div>
          )}
        </div>

        {filteredActivityRows.length === 0 ? (
          <div className="au-activity-empty">
            <span className="au-activity-empty-icon">
              <Clock size={18} />
            </span>
            <p>
              {t(
                'No recorded activity matches this filter.',
                'لا يوجد نشاط مسجل يطابق هذا العرض حالياً.',
              )}
            </p>
          </div>
        ) : (
          <div className="au-activity-frame">
            <div className="au-activity-table-wrap">
              <table className="au-activity-table">
                <thead>
                  <tr>
                    <th>{t('Date & Time', 'التاريخ والوقت')}</th>
                    <th>{t('Activity', 'النشاط')}</th>
                    <th>{t('Details', 'التفاصيل')}</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedActivityRows.map((row) => {
                    const timeStr = formatShortTime(row.date);
                    return (
                      <tr key={row.id}>
                        <td className="au-activity-date-cell">
                          <div className="au-activity-datetime">
                            <b>{formatShortDate(row.date)}</b>
                            {timeStr && <small>{timeStr}</small>}
                          </div>
                        </td>
                        <td>
                          <div className="au-activity-kind">
                            <span
                              className={`au-activity-kind-orb is-${row.kind}`}
                              aria-hidden="true"
                            >
                              {row.kind === 'usage' ? (
                                <Coins size={14} />
                              ) : row.kind === 'credit' ? (
                                <PlusCircle size={14} />
                              ) : row.kind === 'renewal' ? (
                                <RefreshCw size={14} />
                              ) : row.kind === 'permission' ? (
                                <ShieldCheck size={14} />
                              ) : (
                                <CheckCircle2 size={14} />
                              )}
                            </span>
                            <b>{row.activity}</b>
                          </div>
                        </td>
                        <td className="au-activity-details">
                          <div className="au-activity-details-row">
                            <span>{row.details}</span>
                            {row.badgeText && (
                              <span
                                className={`au-activity-delta-pill is-${
                                  row.badgeTone || 'neutral'
                                }`}
                              >
                                {row.badgeText}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Professional Pagination & Row-Count Selector (5 rows default) */}
            <div className="ob-pagination-bar au-activity-pagination">
              <div className="ob-pagination-info">
                <div className="ob-rows-per-page">
                  <span>{t('Rows per page:', 'الصفوف بالصفحة:')}</span>
                  <div className="ob-rows-combo">
                    <Combobox
                      label={t('Rows per page', 'الصفوف بالصفحة')}
                      value={String(activityPageSize)}
                      dir={dir}
                      portal={true}
                      minPanelWidth={90}
                      options={[
                        { value: '5', label: '5' },
                        { value: '10', label: '10' },
                        { value: '20', label: '20' },
                        { value: '50', label: '50' },
                      ]}
                      onChange={(val) => {
                        setActivityTableState((prev) => ({
                          userId: user.id,
                          page: 1,
                          pageSize: Number(val),
                          category:
                            prev.userId === user.id ? prev.category : 'all',
                        }));
                      }}
                    />
                  </div>
                </div>
                <span className="ob-pagination-counter">
                  {t(
                    `Showing ${activityStartIndex + 1}–${activityEndIndex} of ${filteredActivityRows.length} activities`,
                    `عرض ${activityStartIndex + 1}–${activityEndIndex} من ${filteredActivityRows.length} نشاط`,
                  )}
                </span>
              </div>

              <div className="ob-pagination-buttons">
                <button
                  type="button"
                  className="ob-page-btn"
                  disabled={currentActivityPage <= 1}
                  onClick={() =>
                    setActivityTableState((prev) => ({
                      userId: user.id,
                      page: Math.max(1, currentActivityPage - 1),
                      pageSize: prev.pageSize,
                      category: prev.userId === user.id ? prev.category : 'all',
                    }))
                  }
                  aria-label={t('Previous page', 'الصفحة السابقة')}
                >
                  {ar ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
                  <span>{t('Previous', 'السابق')}</span>
                </button>

                <div className="ob-page-numbers">
                  {activityPageItems.map((item, idx) =>
                    item === 'ellipsis' ? (
                      <span key={`act-el-${idx}`} className="au-page-ellipsis">
                        …
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        className={`ob-page-btn ${
                          item === currentActivityPage ? 'is-active' : ''
                        }`}
                        aria-current={
                          item === currentActivityPage ? 'page' : undefined
                        }
                        onClick={() =>
                          setActivityTableState((prev) => ({
                            userId: user.id,
                            page: item,
                            pageSize: prev.pageSize,
                            category:
                              prev.userId === user.id ? prev.category : 'all',
                          }))
                        }
                      >
                        {item}
                      </button>
                    ),
                  )}
                </div>

                <button
                  type="button"
                  className="ob-page-btn"
                  disabled={currentActivityPage >= totalActivityPages}
                  onClick={() =>
                    setActivityTableState((prev) => ({
                      userId: user.id,
                      page: Math.min(
                        totalActivityPages,
                        currentActivityPage + 1,
                      ),
                      pageSize: prev.pageSize,
                      category: prev.userId === user.id ? prev.category : 'all',
                    }))
                  }
                  aria-label={t('Next page', 'الصفحة التالية')}
                >
                  <span>{t('Next', 'التالي')}</span>
                  {ar ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ==========================================================================
   Template Row/Card Action Menu (View Details, Edit, Activate/Deactivate, Delete)
   ========================================================================== */
function TemplateCardMenu({
  template,
  onViewDetails,
  onEdit,
  onToggleActive,
  onRequestDelete,
  ar,
}: {
  template: AgencyAccountTemplate;
  onViewDetails: () => void;
  onEdit: () => void;
  onToggleActive: () => void;
  onRequestDelete: () => void;
  ar: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const anchorRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));
  const dir = ar ? 'rtl' : 'ltr';

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (
        !menuRef.current?.contains(e.target as Node) &&
        !anchorRef.current?.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onScroll = () => setOpen(false);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', onEsc);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', onEsc);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  const toggleMenu = () => {
    const r = anchorRef.current?.getBoundingClientRect();
    if (!r) return;
    const width = 205;
    const height = 195;
    setPos({
      top:
        r.bottom + height > window.innerHeight
          ? Math.max(12, r.top - height)
          : r.bottom + 5,
      left: Math.max(
        12,
        Math.min(ar ? r.left : r.right - width, window.innerWidth - width - 12),
      ),
    });
    setOpen((v) => !v);
  };

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        className="au-tpl-menu-trigger"
        aria-label={t('Template actions', 'إجراءات القالب')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggleMenu}
      >
        <MoreHorizontal size={16} />
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            className="ob-action-popover"
            role="menu"
            dir={dir}
            style={pos}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onViewDetails();
              }}
            >
              <Eye size={14} />
              {t('View Details', 'عرض التفاصيل')}
            </button>
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onEdit();
              }}
            >
              <Pencil size={14} />
              {t('Edit Template', 'تعديل القالب')}
            </button>
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onToggleActive();
              }}
            >
              <Power size={14} />
              {template.active
                ? t('Deactivate Template', 'تعطيل القالب')
                : t('Activate Template', 'تفعيل القالب')}
            </button>
            <div className="ob-popover-divider" />
            <button
              role="menuitem"
              className="is-danger"
              onClick={() => {
                setOpen(false);
                onRequestDelete();
              }}
            >
              <Trash2 size={14} />
              {t('Delete Template', 'حذف القالب')}
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}

/* ==========================================================================
   Account Templates View (accounts4.jpeg + Full CRUD, Status, Details & Confirm Delete)
   ========================================================================== */
export function AccountTemplatesView({
  templates,
  loading,
  agencyUsers,
  onUseTemplateForNewAgency,
  onApplyTemplateToExistingAgency,
  onOpenCreateTemplate,
  onOpenCopySettings,
  onToggleTemplateStatus,
  onDeleteTemplate,
  ar,
}: {
  templates: AgencyAccountTemplate[];
  loading: boolean;
  agencyUsers: Invite[];
  onUseTemplateForNewAgency: (tpl: AgencyAccountTemplate) => void;
  onApplyTemplateToExistingAgency: (
    tpl: AgencyAccountTemplate,
    targetUser: Invite,
  ) => Promise<void>;
  onOpenCreateTemplate: (editing?: AgencyAccountTemplate | null) => void;
  onOpenCopySettings: () => void;
  onToggleTemplateStatus: (tpl: AgencyAccountTemplate, nextActive: boolean) => Promise<void>;
  onDeleteTemplate: (tpl: AgencyAccountTemplate) => Promise<void>;
  ar: boolean;
}) {
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));
  const dir = ar ? 'rtl' : 'ltr';
  const [detailsTplId, setDetailsTplId] = useState<string | null>(null);
  const [confirmDeleteTpl, setConfirmDeleteTpl] = useState<AgencyAccountTemplate | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [targetUserId, setTargetUserId] = useState<string>('');
  const [applying, setApplying] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const existingAgencyUsers = useMemo(
    () => agencyUsers.filter((u) => u.accountType === 'agency'),
    [agencyUsers],
  );

  const detailsTpl = useMemo(
    () => (detailsTplId ? templates.find((item) => item.id === detailsTplId) || null : null),
    [detailsTplId, templates],
  );

  const filteredTemplates = useMemo(() => {
    if (statusFilter === 'active') return templates.filter((item) => item.active !== false);
    if (statusFilter === 'inactive') return templates.filter((item) => item.active === false);
    return templates;
  }, [templates, statusFilter]);

  const activeTemplatesCount = templates.filter((item) => item.active !== false).length;
  const inactiveTemplatesCount = templates.length - activeTemplatesCount;

  const handleToggle = async (tpl: AgencyAccountTemplate) => {
    if (togglingId) return;
    setTogglingId(tpl.id);
    try {
      await onToggleTemplateStatus(tpl, !tpl.active);
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="au-templates-section" dir={dir}>
      <div className="au-templates-head">
        <div>
          <div className="au-templates-title-row">
            <h2>{t('Account Provisioning Templates', 'قوالب تجهيز الحسابات')}</h2>
            <span className="au-agency-only-pill">
              <ShieldCheck size={12} />
              {t('Agency users only', 'لمستخدمي الوكالة فقط')}
            </span>
          </div>
          <p>
            {t(
              'Ready-made permission templates to set up an Agency sub-account quickly, with core dashboard tools and settings tailored to each business type.',
              'قوالب جاهزة لتجهيز حساب فرعي بسرعة، مع الأدوات والإعدادات الأساسية لكل نوع من الأعمال.',
            )}
          </p>
        </div>

        <div className="au-templates-head-actions">
          <div className="au-tpl-filter-pills" role="group" aria-label={t('Filter templates', 'تصفية القوالب')}>
            <button
              type="button"
              className={`au-perm-chip ${statusFilter === 'all' ? 'is-active' : ''}`}
              onClick={() => setStatusFilter('all')}
            >
              {t('All', 'الكل')} ({templates.length})
            </button>
            <button
              type="button"
              className={`au-perm-chip ${statusFilter === 'active' ? 'is-active' : ''}`}
              onClick={() => setStatusFilter('active')}
            >
              {t('Active', 'نشط')} ({activeTemplatesCount})
            </button>
            {inactiveTemplatesCount > 0 && (
              <button
                type="button"
                className={`au-perm-chip ${statusFilter === 'inactive' ? 'is-active' : ''}`}
                onClick={() => setStatusFilter('inactive')}
              >
                {t('Inactive', 'غير نشط')} ({inactiveTemplatesCount})
              </button>
            )}
          </div>

          {existingAgencyUsers.length > 0 && (
            <button
              type="button"
              className="ob-secondary au-btn-outline"
              onClick={onOpenCopySettings}
            >
              <Copy size={14} />
              <span>{t('Copy Agency Permissions', 'نسخ صلاحيات مستخدم وكالة')}</span>
            </button>
          )}
          <button
            type="button"
            className="ob-primary"
            onClick={() => onOpenCreateTemplate(null)}
          >
            <Plus size={15} />
            <span>{t('Create Template', 'إنشاء قالب جديد')}</span>
          </button>
        </div>
      </div>

      {loading && templates.length === 0 ? (
        <div className="au-templates-grid">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="au-tpl-card au-tpl-skeleton" aria-hidden="true">
              <div className="au-tpl-art-skeleton" />
              <div className="au-tpl-line-lg" />
              <div className="au-tpl-line-sm" />
              <div className="au-tpl-line-sm" />
            </div>
          ))}
        </div>
      ) : filteredTemplates.length === 0 ? (
        <div className="au-tpl-empty-card">
          <span className="ob-orb">
            <Layers size={20} />
          </span>
          <h3>{t('No templates in this view', 'لا توجد قوالب في هذا العرض')}</h3>
          <p>
            {t(
              'Create a new Agency Account Template from scratch, from an existing preset, or using AI.',
              'أنشئ قالب حساب وكالة جديد من الصفر، أو من قالب جاهز، أو بالذكاء الاصطناعي.',
            )}
          </p>
          <button
            type="button"
            className="ob-primary"
            onClick={() => onOpenCreateTemplate(null)}
          >
            <Plus size={15} />
            <span>{t('Create Template', 'إنشاء قالب جديد')}</span>
          </button>
        </div>
      ) : (
        <div className="au-templates-grid">
          {filteredTemplates.map((tpl) => {
            const isActive = tpl.active !== false;
            const title = ar ? tpl.nameAr : translateText(tpl.nameEn);
            const desc = ar ? tpl.descriptionAr : translateText(tpl.descriptionEn);
            const bullets = ar ? tpl.featuresAr : tpl.featuresEn.map((f) => translateText(f));

            return (
              <article
                key={tpl.id}
                className={`au-tpl-card ${!isActive ? 'is-deactivated' : ''}`}
              >
                {/* Card Top Control Bar: Status Badge + Toggle + Actions Menu */}
                <div className="au-tpl-card-topbar">
                  <div className="au-tpl-status-wrap">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isActive}
                      disabled={togglingId === tpl.id}
                      className={`ob-toggle ${isActive ? 'on' : ''}`}
                      title={
                        isActive
                          ? t('Click to deactivate template', 'انقر لتعطيل القالب')
                          : t('Click to activate template', 'انقر لتفعيل القالب')
                      }
                      onClick={() => void handleToggle(tpl)}
                    >
                      <span />
                    </button>
                    <span
                      className={`au-status-pill au-tpl-status-pill ${
                        isActive ? 'is-active' : 'is-inactive'
                      }`}
                    >
                      <i />
                      {isActive ? t('Active', 'نشط') : t('Inactive', 'معطل')}
                    </span>
                    {tpl.creationMode === 'ai' && (
                      <span className="au-ai-tag">
                        <Sparkles size={10} />
                        AI
                      </span>
                    )}
                  </div>

                  <TemplateCardMenu
                    template={tpl}
                    ar={ar}
                    onViewDetails={() => {
                      setTargetUserId(existingAgencyUsers[0]?.id || '');
                      setDetailsTplId(tpl.id);
                    }}
                    onEdit={() => onOpenCreateTemplate(tpl)}
                    onToggleActive={() => void handleToggle(tpl)}
                    onRequestDelete={() => setConfirmDeleteTpl(tpl)}
                  />
                </div>

                {/* Cover Image OR Illustration */}
                <div
                  className="au-tpl-art"
                  onClick={() => {
                    setTargetUserId(existingAgencyUsers[0]?.id || '');
                    setDetailsTplId(tpl.id);
                  }}
                >
                  {tpl.imageUrl ? (
                    <img
                      src={tpl.imageUrl}
                      alt={title}
                      className="au-tpl-cover-img"
                      loading="lazy"
                    />
                  ) : (
                    <TemplateIllustration kind={tpl.illustration} />
                  )}
                </div>

                <div className="au-tpl-body">
                  <div className="au-tpl-name-row">
                    <h3>{title}</h3>
                    <span className="au-tpl-perm-badge">
                      {tpl.permissions.length} {t('tabs', 'تبويب')}
                    </span>
                  </div>
                  <p className="au-tpl-desc">{desc}</p>

                  <ul className="au-tpl-features">
                    {bullets.slice(0, 3).map((feat, i) => (
                      <li key={i}>
                        <Check size={14} strokeWidth={2.6} />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="au-tpl-actions">
                  <button
                    type="button"
                    className="ob-primary au-tpl-use-btn"
                    disabled={!isActive}
                    title={
                      !isActive
                        ? t(
                            'Activate this template first to use it',
                            'قم بتفعيل القالب أولاً لاستخدامه',
                          )
                        : undefined
                    }
                    onClick={() => onUseTemplateForNewAgency(tpl)}
                  >
                    <span>{t('Use Template', 'استخدام القالب')}</span>
                    {ar ? <ArrowLeft size={14} /> : <ArrowRight size={14} />}
                  </button>
                  <button
                    type="button"
                    className="ob-secondary au-tpl-preview-btn"
                    onClick={() => {
                      setTargetUserId(existingAgencyUsers[0]?.id || '');
                      setDetailsTplId(tpl.id);
                    }}
                  >
                    <Eye size={14} />
                    <span>{t('View Details', 'عرض التفاصيل')}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Structured Template Details Modal */}
      {detailsTpl && (
        <PortalModalShell
          dir={dir}
          size="wide"
          ariaLabel={ar ? detailsTpl.nameAr : translateText(detailsTpl.nameEn)}
          eyebrow={t('Template Details', 'تفاصيل قالب الحساب')}
          eyebrowIcon={<Layers size={12} />}
          title={ar ? detailsTpl.nameAr : translateText(detailsTpl.nameEn)}
          subtitle={
            ar ? detailsTpl.descriptionAr : translateText(detailsTpl.descriptionEn)
          }
          closeLabel={t('Close details', 'إغلاق التفاصيل')}
          onClose={() => setDetailsTplId(null)}
          footer={
            <div className="au-portal-foot-between">
              <div className="au-inline-actions">
                <button
                  type="button"
                  className="au-btn-danger-ghost"
                  onClick={() => {
                    const target = detailsTpl;
                    setDetailsTplId(null);
                    setConfirmDeleteTpl(target);
                  }}
                >
                  <Trash2 size={14} />
                  <span>{t('Delete', 'حذف')}</span>
                </button>
                <button
                  type="button"
                  className="ob-secondary"
                  onClick={() => {
                    const target = detailsTpl;
                    setDetailsTplId(null);
                    onOpenCreateTemplate(target);
                  }}
                >
                  <Pencil size={14} />
                  <span>{t('Edit Template', 'تعديل القالب')}</span>
                </button>
              </div>
              <div className="au-inline-actions">
                <button
                  type="button"
                  className="ob-secondary"
                  onClick={() => setDetailsTplId(null)}
                >
                  {t('Close', 'إغلاق')}
                </button>
                <button
                  type="button"
                  className="ob-primary"
                  disabled={!detailsTpl.active}
                  onClick={() => {
                    const chosen = detailsTpl;
                    setDetailsTplId(null);
                    onUseTemplateForNewAgency(chosen);
                  }}
                >
                  <UserPlus size={15} />
                  <span>{t('Use Template', 'استخدام القالب')}</span>
                </button>
              </div>
            </div>
          }
        >
          {/* Details Hero Banner */}
          <div className="au-tpl-details-hero">
            <div className="au-tpl-details-media">
              {detailsTpl.imageUrl ? (
                <img
                  src={detailsTpl.imageUrl}
                  alt={ar ? detailsTpl.nameAr : detailsTpl.nameEn}
                  className="au-tpl-cover-img"
                />
              ) : (
                <TemplateIllustration kind={detailsTpl.illustration} />
              )}
            </div>

            <div className="au-tpl-details-meta">
              <div className="au-tpl-details-status-row">
                <div className="au-tpl-status-wrap">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={detailsTpl.active !== false}
                    disabled={togglingId === detailsTpl.id}
                    className={`ob-toggle ${detailsTpl.active !== false ? 'on' : ''}`}
                    onClick={() => void handleToggle(detailsTpl)}
                  >
                    <span />
                  </button>
                  <span
                    className={`au-status-pill ${
                      detailsTpl.active !== false ? 'is-active' : 'is-inactive'
                    }`}
                  >
                    <i />
                    {detailsTpl.active !== false
                      ? t('Active & Ready', 'نشط وجاهز للاستخدام')
                      : t('Deactivated', 'معطل مؤقتاً')}
                  </span>
                </div>

                <span className="au-plan-pill">
                  {detailsTpl.permissions.length} / {ALL_AGENCY_TAB_IDS.length}{' '}
                  {t('tabs enabled', 'تبويب مفعل')}
                </span>
              </div>

              <ul className="au-tpl-features au-tpl-features-compact">
                {(ar
                  ? detailsTpl.featuresAr
                  : detailsTpl.featuresEn.map((f) => translateText(f))
                ).map((feat, idx) => (
                  <li key={idx}>
                    <Check size={14} strokeWidth={2.6} />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Categorized Permissions Breakdown */}
          <div className="au-preview-perms-section">
            <div className="au-perm-group-head">
              <span>
                <LayoutGrid size={14} />
                {t('Main Dashboard Tabs', 'تبويبات لوحة التحكم الرئيسية')} (
                {
                  AGENCY_MAIN_TABS.filter((m) =>
                    detailsTpl.permissions.includes(m.id),
                  ).length
                }
                /{AGENCY_MAIN_TABS.length})
              </span>
            </div>
            <div className="au-assigned-perms-wrap">
              {AGENCY_MAIN_TABS.map((tab) => {
                const enabled = detailsTpl.permissions.includes(tab.id);
                return (
                  <span
                    key={tab.id}
                    className={`au-assigned-pill ${enabled ? 'is-on' : 'is-off'}`}
                  >
                    {enabled ? <CheckCircle2 size={12} /> : <X size={11} />}
                    <span>{translateText(tab.label)}</span>
                  </span>
                );
              })}
            </div>
          </div>

          <div className="au-preview-perms-section">
            <div className="au-perm-group-head">
              <span>
                <Settings size={14} />
                {t('Settings Tabs', 'تبويبات الإعدادات')} (
                {
                  AGENCY_SETTINGS_TABS.filter((s) =>
                    detailsTpl.permissions.includes(s.id),
                  ).length
                }
                /{AGENCY_SETTINGS_TABS.length})
              </span>
            </div>
            <div className="au-assigned-perms-wrap">
              {AGENCY_SETTINGS_TABS.map((tab) => {
                const enabled = detailsTpl.permissions.includes(tab.id);
                return (
                  <span
                    key={tab.id}
                    className={`au-assigned-pill ${enabled ? 'is-on' : 'is-off'}`}
                  >
                    {enabled ? <CheckCircle2 size={12} /> : <X size={11} />}
                    <span>{translateText(tab.label)}</span>
                  </span>
                );
              })}
            </div>
          </div>

          {detailsTpl.active !== false && existingAgencyUsers.length > 0 && (
            <div className="au-apply-existing-box">
              <span className="au-perm-mini-label">
                {t(
                  'Apply this template to an existing Agency user',
                  'تطبيق هذا القالب على مستخدم وكالة حالي',
                )}
              </span>
              <div className="au-apply-existing-row">
                <div className="au-apply-combo-col">
                  <Combobox
                    label={t('Select Agency user', 'اختر مستخدم وكالة')}
                    value={targetUserId}
                    dir={dir}
                    portal={true}
                    options={existingAgencyUsers.map((u) => ({
                      value: u.id,
                      label: `${u.name || u.email.split('@')[0]} (${u.email})`,
                    }))}
                    onChange={setTargetUserId}
                  />
                </div>
                <button
                  type="button"
                  className="ob-secondary"
                  disabled={!targetUserId || applying}
                  onClick={async () => {
                    const target = existingAgencyUsers.find(
                      (u) => u.id === targetUserId,
                    );
                    if (!target) return;
                    setApplying(true);
                    try {
                      await onApplyTemplateToExistingAgency(detailsTpl, target);
                      setDetailsTplId(null);
                    } finally {
                      setApplying(false);
                    }
                  }}
                >
                  <Check size={14} />
                  <span>{t('Apply to User', 'تطبيق على المستخدم')}</span>
                </button>
              </div>
            </div>
          )}
        </PortalModalShell>
      )}

      {/* Confirm Delete Template Dialog */}
      {confirmDeleteTpl && (
        <PortalModalShell
          dir={dir}
          size="compact"
          ariaLabel={t('Delete Template', 'حذف القالب')}
          title={t('Delete account template?', 'هل أنت متأكد من حذف القالب؟')}
          closeLabel={t('Close', 'إغلاق')}
          onClose={() => {
            if (!deletingBusy) setConfirmDeleteTpl(null);
          }}
          footer={
            <div className="au-portal-foot-end">
              <button
                type="button"
                className="ob-secondary"
                disabled={deletingBusy}
                onClick={() => setConfirmDeleteTpl(null)}
              >
                {t('Cancel', 'إلغاء')}
              </button>
              <button
                type="button"
                className="ob-danger"
                disabled={deletingBusy}
                onClick={async () => {
                  setDeletingBusy(true);
                  try {
                    await onDeleteTemplate(confirmDeleteTpl);
                    setConfirmDeleteTpl(null);
                  } catch (err) {
                    showToast.error(backendError(err));
                  } finally {
                    setDeletingBusy(false);
                  }
                }}
              >
                <Trash2 size={14} />
                <span>
                  {deletingBusy
                    ? t('Deleting…', 'جارٍ الحذف…')
                    : t('Confirm Delete', 'تأكيد الحذف')}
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
              {t(
                `Are you sure you want to delete "${confirmDeleteTpl.nameEn}"? Existing Agency accounts already created with it will keep their current permissions.`,
                `هل أنت متأكد من حذف القالب "${confirmDeleteTpl.nameAr}"؟ الحسابات الحالية التي تم إنشاؤها مسبقاً ستحتفظ بصلاحياتها الحالية.`,
              )}
            </p>
          </div>
        </PortalModalShell>
      )}
    </div>
  );
}

/* ==========================================================================
   Edit Agency User Permissions Modal
   ========================================================================== */
export function EditAgencyPermissionsModal(props: {
  user: Invite | null;
  onClose: () => void;
  onSave: (params: {
    user: Invite;
    permissions: string[];
    templateId?: string | null;
    copiedFromUserId?: string | null;
    copiedFromName?: string | null;
  }) => Promise<void>;
  templates: AgencyAccountTemplate[];
  agencyUsers: Invite[];
  permissionsMap: Record<string, AgencyUserPermissionRecord>;
  ar: boolean;
}) {
  if (!props.user) return null;
  return (
    <EditAgencyPermissionsModalContent
      key={props.user.id}
      {...props}
      user={props.user}
    />
  );
}

function EditAgencyPermissionsModalContent({
  user,
  onClose,
  onSave,
  templates,
  agencyUsers,
  permissionsMap,
  ar,
}: {
  user: Invite;
  onClose: () => void;
  onSave: (params: {
    user: Invite;
    permissions: string[];
    templateId?: string | null;
    copiedFromUserId?: string | null;
    copiedFromName?: string | null;
  }) => Promise<void>;
  templates: AgencyAccountTemplate[];
  agencyUsers: Invite[];
  permissionsMap: Record<string, AgencyUserPermissionRecord>;
  ar: boolean;
}) {
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));
  const dir = ar ? 'rtl' : 'ltr';
  const initialRecord = permissionsMap[user.id];
  const [permissions, setPermissions] = useState<string[]>(() =>
    resolveAgencyPermissionsForUser(user.id, permissionsMap),
  );
  const [templateId, setTemplateId] = useState<string | null>(
    () => initialRecord?.templateId ?? null,
  );
  const [copiedUserId, setCopiedUserId] = useState<string | null>(
    () => initialRecord?.copiedFromUserId ?? null,
  );
  const [copiedUserName, setCopiedUserName] = useState<string | null>(
    () => initialRecord?.copiedFromName ?? null,
  );
  const [saving, setSaving] = useState(false);

  return (
    <PortalModalShell
      dir={dir}
      size="wide"
      ariaLabel={t('Edit Agency Permissions', 'تعديل صلاحيات مستخدم الوكالة')}
      eyebrow={t('Agency User Permissions', 'صلاحيات مستخدم الوكالة')}
      eyebrowIcon={<ShieldCheck size={12} />}
      title={user.name || user.email.split('@')[0]}
      subtitle={t(
        'Choose which user dashboard tabs and settings sections this Agency account can access.',
        'حدد تبويبات لوحة التحكم وأقسام الإعدادات المتاحة لحساب مستخدم الوكالة.',
      )}
      closeLabel={t('Close', 'إغلاق')}
      onClose={onClose}
      footer={
        <div className="au-portal-foot-end">
          <button type="button" className="ob-secondary" onClick={onClose}>
            {t('Cancel', 'إلغاء')}
          </button>
          <button
            type="button"
            className="ob-primary"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await onSave({
                  user,
                  permissions,
                  templateId,
                  copiedFromUserId: copiedUserId,
                  copiedFromName: copiedUserName,
                });
                onClose();
              } catch (err) {
                showToast.error(backendError(err));
              } finally {
                setSaving(false);
              }
            }}
          >
            <Check size={15} />
            <span>{t('Save Permissions', 'حفظ الصلاحيات')}</span>
          </button>
        </div>
      }
    >
      <AgencyPermissionsSelector
        permissions={permissions}
        onChange={setPermissions}
        templates={templates}
        agencyUsers={agencyUsers}
        permissionsMap={permissionsMap}
        excludeUserId={user.id}
        selectedTemplateId={templateId}
        onSelectTemplateId={setTemplateId}
        copiedFromUserId={copiedUserId}
        onSelectCopiedUser={(uid, uname) => {
          setCopiedUserId(uid);
          setCopiedUserName(uname);
        }}
        portalDropdowns={true}
        ar={ar}
      />
    </PortalModalShell>
  );
}

/* ==========================================================================
   Copy Agency Settings / Permissions Modal (Fixes 4th image layout & overflow)
   ========================================================================== */
export function CopyAgencySettingsModal(props: {
  open: boolean;
  initialSourceUser: Invite | null;
  agencyUsers: Invite[];
  permissionsMap: Record<string, AgencyUserPermissionRecord>;
  onClose: () => void;
  onApplyToTargets: (sourceUser: Invite, targets: Invite[], permissions: string[]) => Promise<void>;
  onCreateNewWithCopiedPermissions: (sourceUser: Invite, permissions: string[]) => void;
  ar: boolean;
}) {
  if (!props.open) return null;
  return (
    <CopyAgencySettingsModalContent
      key={props.initialSourceUser?.id || '__copy_agency__'}
      {...props}
    />
  );
}

function CopyAgencySettingsModalContent({
  initialSourceUser,
  agencyUsers,
  permissionsMap,
  onClose,
  onApplyToTargets,
  onCreateNewWithCopiedPermissions,
  ar,
}: {
  open: boolean;
  initialSourceUser: Invite | null;
  agencyUsers: Invite[];
  permissionsMap: Record<string, AgencyUserPermissionRecord>;
  onClose: () => void;
  onApplyToTargets: (sourceUser: Invite, targets: Invite[], permissions: string[]) => Promise<void>;
  onCreateNewWithCopiedPermissions: (sourceUser: Invite, permissions: string[]) => void;
  ar: boolean;
}) {
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));
  const dir = ar ? 'rtl' : 'ltr';
  const list = useMemo(
    () => agencyUsers.filter((u) => u.accountType === 'agency'),
    [agencyUsers],
  );

  const [sourceId, setSourceId] = useState<string>(
    () => initialSourceUser?.id || list[0]?.id || '',
  );
  const [selectedTargetIds, setSelectedTargetIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const sourceUser = list.find((u) => u.id === sourceId) || null;
  const sourcePermissions = sourceUser
    ? resolveAgencyPermissionsForUser(sourceUser.id, permissionsMap)
    : ALL_AGENCY_TAB_IDS;
  const targetCandidates = list.filter((u) => u.id !== sourceId);

  const toggleTarget = (id: string) => {
    setSelectedTargetIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  return (
    <PortalModalShell
      dir={dir}
      size="medium"
      ariaLabel={t('Copy Agency Settings', 'نسخ إعدادات وصلاحيات الوكالة')}
      eyebrow={t('Copy Agency Settings', 'نسخ إعدادات وصلاحيات الوكالة')}
      eyebrowIcon={<Copy size={12} />}
      title={t('Copy Permissions Between Agency Users', 'نسخ الصلاحيات بين مستخدمي الوكالة')}
      subtitle={t(
        'Pass dashboard tab permissions from an existing Agency user to other Agency accounts, or use them to create a new Agency user.',
        'انقل صلاحيات تبويبات لوحة التحكم من مستخدم وكالة حالي إلى حسابات وكالة أخرى، أو استخدمها لإنشاء مستخدم وكالة جديد.',
      )}
      closeLabel={t('Close', 'إغلاق')}
      onClose={onClose}
      footer={
        <div className="au-portal-foot-between">
          {sourceUser ? (
            <button
              type="button"
              className="ob-secondary"
              onClick={() => {
                onClose();
                onCreateNewWithCopiedPermissions(sourceUser, sourcePermissions);
              }}
            >
              <UserPlus size={14} />
              <span>
                {t(
                  'New Agency User with These Settings',
                  'مستخدم وكالة جديد بهذه الإعدادات',
                )}
              </span>
            </button>
          ) : (
            <span />
          )}
          <div className="au-inline-actions">
            <button type="button" className="ob-secondary" onClick={onClose}>
              {t('Cancel', 'إلغاء')}
            </button>
            {targetCandidates.length > 0 && (
              <button
                type="button"
                className="ob-primary"
                disabled={!sourceUser || selectedTargetIds.length === 0 || saving}
                onClick={async () => {
                  if (!sourceUser) return;
                  const targets = targetCandidates.filter((u) =>
                    selectedTargetIds.includes(u.id),
                  );
                  setSaving(true);
                  try {
                    await onApplyToTargets(sourceUser, targets, sourcePermissions);
                    onClose();
                  } catch (err) {
                    showToast.error(backendError(err));
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                <Check size={15} />
                <span>
                  {t('Apply Settings', 'تطبيق الإعدادات')} ({selectedTargetIds.length})
                </span>
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="au-copy-field">
        <span className="au-perm-mini-label">
          {t('Source Agency User (copy from)', 'مستخدم الوكالة المصدر (النسخ منه)')}
        </span>
        <div className="au-bounded-combo">
          <Combobox
            label={t('Source Agency user', 'مستخدم الوكالة المصدر')}
            value={sourceId}
            dir={dir}
            portal={true}
            options={list.map((u) => {
              const p = resolveAgencyPermissionsForUser(u.id, permissionsMap);
              return {
                value: u.id,
                label: `${u.name || u.email.split('@')[0]} (${u.email})`,
                badge: `${p.length}`,
              };
            })}
            onChange={(val) => {
              setSourceId(val);
              setSelectedTargetIds((prev) => prev.filter((id) => id !== val));
            }}
          />
        </div>
      </div>

      {sourceUser && (
        <div className="au-copy-preview-strip">
          <span>
            <ShieldCheck size={14} />
            <b>
              {sourcePermissions.length} / {ALL_AGENCY_TAB_IDS.length}
            </b>{' '}
            {t('dashboard tabs enabled on source account', 'تبويب مفعل في الحساب المصدر')}
          </span>
        </div>
      )}

      <div className="au-copy-targets-section">
        <div className="au-perm-group-head">
          <span>
            <Users size={13} />
            {t('Target Agency Users (apply to)', 'حسابات الوكالة المستهدفة (التطبيق عليها)')}
          </span>
          {targetCandidates.length > 0 && (
            <button
              type="button"
              className="au-perm-toggle-all"
              onClick={() =>
                setSelectedTargetIds(
                  selectedTargetIds.length === targetCandidates.length
                    ? []
                    : targetCandidates.map((u) => u.id),
                )
              }
            >
              {selectedTargetIds.length === targetCandidates.length
                ? t('Clear Selection', 'إلغاء التحديد')
                : t('Select All', 'تحديد الكل')}
            </button>
          )}
        </div>

        {targetCandidates.length === 0 ? (
          <div className="au-copy-empty-targets">
            {t(
              'No other existing Agency users yet. You can create a new Agency user pre-filled with these permissions below.',
              'لا يوجد مستخدمو وكالة آخرون حالياً. يمكنك إنشاء مستخدم وكالة جديد بهذه الصلاحيات أدناه.',
            )}
          </div>
        ) : (
          <div className="au-copy-target-list">
            {targetCandidates.map((target) => {
              const checked = selectedTargetIds.includes(target.id);
              const targetPerms = resolveAgencyPermissionsForUser(
                target.id,
                permissionsMap,
              );
              return (
                <button
                  key={target.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  className={`au-copy-target-row ${checked ? 'is-checked' : ''}`}
                  onClick={() => toggleTarget(target.id)}
                >
                  <span className="au-perm-check">
                    {checked && <Check size={11} strokeWidth={3} />}
                  </span>
                  <span
                    className="ob-avatar"
                    style={{
                      ...getAccountAvatarStyle(target.name || target.email),
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      fontSize: 10,
                    }}
                  >
                    {getAccountInitials(target.name || target.email)}
                  </span>
                  <span className="au-copy-target-info">
                    <b>{target.name || target.email.split('@')[0]}</b>
                    <small dir="ltr">{target.email}</small>
                  </span>
                  <span className="au-tpl-perm-badge">
                    {targetPerms.length} {t('tabs', 'تبويب')}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </PortalModalShell>
  );
}

/* ==========================================================================
   Create / Edit Account Template Modal
   - 3 Creation Modes: From Scratch | Use Template | AI (with real credit deduction)
   - Template Cover Image Upload (PNG/JPG/WEBP <= 5 MB, preview, replace, remove)
   - Active Status toggle & Dashboard Tabs Permissions selector
   ========================================================================== */
export function CreateAgencyTemplateModal(props: {
  open: boolean;
  editingTemplate: AgencyAccountTemplate | null;
  templates: AgencyAccountTemplate[];
  agencyUsers: Invite[];
  permissionsMap: Record<string, AgencyUserPermissionRecord>;
  adminUid: string;
  isSuperAdmin: boolean;
  onClose: () => void;
  onSaveTemplate: (params: {
    id?: string;
    builtIn?: boolean;
    name: string;
    description: string;
    features?: string[];
    imageUrl?: string;
    active?: boolean;
    creationMode?: TemplateCreationMode;
    illustration?: BuiltInIllustrationKind;
    permissions: string[];
  }) => Promise<void>;
  ar: boolean;
}) {
  if (!props.open) return null;
  return (
    <CreateAgencyTemplateModalContent
      key={props.editingTemplate?.id || '__new_template__'}
      {...props}
    />
  );
}

function CreateAgencyTemplateModalContent({
  editingTemplate,
  templates,
  agencyUsers,
  permissionsMap,
  adminUid,
  isSuperAdmin,
  onClose,
  onSaveTemplate,
  ar,
}: {
  open: boolean;
  editingTemplate: AgencyAccountTemplate | null;
  templates: AgencyAccountTemplate[];
  agencyUsers: Invite[];
  permissionsMap: Record<string, AgencyUserPermissionRecord>;
  adminUid: string;
  isSuperAdmin: boolean;
  onClose: () => void;
  onSaveTemplate: (params: {
    id?: string;
    builtIn?: boolean;
    name: string;
    description: string;
    features?: string[];
    imageUrl?: string;
    active?: boolean;
    creationMode?: TemplateCreationMode;
    illustration?: BuiltInIllustrationKind;
    permissions: string[];
  }) => Promise<void>;
  ar: boolean;
}) {
  const uiLang = useUILanguage();
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));
  const dir = ar ? 'rtl' : 'ltr';
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [creationMode, setCreationMode] = useState<'scratch' | 'template' | 'ai'>('scratch');
  const [baseTemplateId, setBaseTemplateId] = useState<string>('');

  const [name, setName] = useState(() =>
    editingTemplate
      ? ar
        ? editingTemplate.nameAr
        : editingTemplate.nameEn
      : '',
  );
  const [description, setDescription] = useState(() =>
    editingTemplate
      ? ar
        ? editingTemplate.descriptionAr
        : editingTemplate.descriptionEn
      : '',
  );
  const [features, setFeatures] = useState<string[]>(() =>
    editingTemplate
      ? ar
        ? editingTemplate.featuresAr
        : editingTemplate.featuresEn
      : [],
  );
  const [imageUrl, setImageUrl] = useState<string>(
    () => editingTemplate?.imageUrl || '',
  );
  const [illustration, setIllustration] = useState<BuiltInIllustrationKind>(
    () => editingTemplate?.illustration || 'custom',
  );
  const [isActive, setIsActive] = useState<boolean>(
    () => editingTemplate?.active !== false,
  );
  const [permissions, setPermissions] = useState<string[]>(() =>
    editingTemplate
      ? normalizeAgencyPermissions(editingTemplate.permissions)
      : [...ALL_AGENCY_TAB_IDS],
  );

  // Image upload states
  const [uploadingImage, setUploadingImage] = useState(false);

  // AI generation states & live credit info
  const { creditsBalance, creditCost } = useAiTemplateCreditInfo(isSuperAdmin);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiReceipt, setAiReceipt] = useState<{
    deducted: number;
    remaining: number | null;
  } | null>(null);

  const [saving, setSaving] = useState(false);

  const activeTemplates = useMemo(
    () => templates.filter((item) => item.active !== false),
    [templates],
  );

  const handleApplyBaseTemplate = (tplId: string) => {
    setBaseTemplateId(tplId);
    const chosen = templates.find((item) => item.id === tplId);
    if (!chosen) return;
    const baseTitle = ar ? chosen.nameAr : translateText(chosen.nameEn);
    setName(`${baseTitle} — ${t('Custom', 'نسخة مخصصة')}`);
    setDescription(
      ar ? chosen.descriptionAr : translateText(chosen.descriptionEn),
    );
    setFeatures(ar ? [...chosen.featuresAr] : [...chosen.featuresEn]);
    if (chosen.imageUrl) setImageUrl(chosen.imageUrl);
    setIllustration(chosen.illustration);
    setPermissions(normalizeAgencyPermissions(chosen.permissions));
  };

  const handleImageSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImage(true);
    try {
      const uploadedUrl = await uploadAgencyTemplateImage({
        file,
        adminUid: adminUid || 'admin',
        templateId: editingTemplate?.id,
      });
      setImageUrl(uploadedUrl);
      showToast.success(
        t('Template image uploaded', 'تم رفع صورة القالب بنجاح'),
      );
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setUploadingImage(false);
    }
  };

  const handleGenerateWithAi = async () => {
    if (aiGenerating) return;
    if (!aiPrompt.trim()) {
      showToast.info(
        t(
          'Describe the client business or template goal first.',
          'يرجى كتابة وصف مختصر لنوع نشاط العميل أولاً.',
        ),
      );
      return;
    }
    setAiGenerating(true);
    try {
      const generated = await generateAgencyTemplateWithAI({
        prompt: aiPrompt,
        uiLanguage: uiLang,
        isSuperAdmin,
        expectedCost: creditCost,
        currentBalance: creditsBalance,
      });
      setName(generated.name);
      setDescription(generated.description);
      setFeatures(generated.features);
      setIllustration(generated.illustration);
      setPermissions(generated.permissions);
      setAiReceipt({
        deducted: generated.creditsDeducted,
        remaining: generated.remainingCredits,
      });
      showToast.success(
        isSuperAdmin
          ? t(
              'Template generated with AI!',
              'تم توليد القالب بالذكاء الاصطناعي بنجاح!',
            )
          : t(
              `Template generated! Deducted ${generated.creditsDeducted} AI credits.`,
              `تم توليد القالب بنجاح! تم خصم ${generated.creditsDeducted} كريديت ذكاء اصطناعي.`,
            ),
      );
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setAiGenerating(false);
    }
  };

  const insufficientAiCredits =
    !isSuperAdmin && creditsBalance !== null && creditsBalance < creditCost;

  return (
    <PortalModalShell
      dir={dir}
      size="wide"
      asForm={true}
      ariaLabel={
        editingTemplate
          ? t('Edit Account Template', 'تعديل قالب الحساب')
          : t('Create Account Template', 'إنشاء قالب حساب جديد')
      }
      eyebrow={t('Agency Permission Template', 'قالب صلاحيات لمستخدمي الوكالة')}
      eyebrowIcon={<Sparkles size={12} />}
      title={
        editingTemplate
          ? t('Edit Account Template', 'تعديل قالب الحساب')
          : t('Create Account Template', 'إنشاء قالب حساب جديد')
      }
      subtitle={t(
        'Save a reusable set of dashboard tab permissions that can be applied whenever creating or updating an Agency user.',
        'احفظ مجموعة صلاحيات تبويبات قابلة لإعادة الاستخدام لتطبيقها عند إنشاء أو تعديل أي مستخدم وكالة.',
      )}
      closeLabel={t('Close', 'إغلاق')}
      onClose={onClose}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim() || saving || uploadingImage) return;
        setSaving(true);
        try {
          await onSaveTemplate({
            id: editingTemplate?.id,
            builtIn: editingTemplate?.builtIn,
            name: name.trim(),
            description: description.trim(),
            features,
            imageUrl,
            active: isActive,
            creationMode: editingTemplate
              ? editingTemplate.creationMode
              : creationMode,
            illustration,
            permissions,
          });
          onClose();
        } catch (err) {
          showToast.error(backendError(err));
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
              aria-checked={isActive}
              className={`ob-toggle ${isActive ? 'on' : ''}`}
              onClick={() => setIsActive((v) => !v)}
            >
              <span />
            </button>
            <span>
              {isActive
                ? t('Template Active', 'القالب نشط')
                : t('Template Deactivated', 'القالب معطل')}
            </span>
          </label>

          <div className="au-inline-actions">
            <button type="button" className="ob-secondary" onClick={onClose}>
              {t('Cancel', 'إلغاء')}
            </button>
            <button
              type="submit"
              className="ob-primary"
              disabled={!name.trim() || saving || uploadingImage}
            >
              <Check size={15} />
              <span>
                {editingTemplate
                  ? t('Update Template', 'تحديث القالب')
                  : t('Save Template', 'حفظ القالب')}
              </span>
            </button>
          </div>
        </div>
      }
    >
      {/* 3 Creation Modes Selector (shown when creating a new template) */}
      {!editingTemplate && (
        <div className="au-create-modes" role="radiogroup" aria-label={t('Creation mode', 'طريقة الإنشاء')}>
          <button
            type="button"
            role="radio"
            aria-checked={creationMode === 'scratch'}
            className={`au-mode-card ${creationMode === 'scratch' ? 'is-selected' : ''}`}
            onClick={() => setCreationMode('scratch')}
          >
            <span className="au-mode-icon">
              <FilePlus2 size={16} />
            </span>
            <span className="au-mode-text">
              <b>{t('From scratch', 'من الصفر')}</b>
              <small>{t('Configure manually', 'إعداد يدوي مخصص')}</small>
            </span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={creationMode === 'template'}
            className={`au-mode-card ${creationMode === 'template' ? 'is-selected' : ''}`}
            onClick={() => {
              setCreationMode('template');
              if (!baseTemplateId && activeTemplates[0]) {
                handleApplyBaseTemplate(activeTemplates[0].id);
              }
            }}
          >
            <span className="au-mode-icon">
              <Layers size={16} />
            </span>
            <span className="au-mode-text">
              <b>{t('Use template', 'استخدام قالب')}</b>
              <small>{t('Start from preset', 'البدء من قالب حالي')}</small>
            </span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={creationMode === 'ai'}
            className={`au-mode-card ${creationMode === 'ai' ? 'is-selected' : ''}`}
            onClick={() => setCreationMode('ai')}
          >
            <span className="au-mode-icon is-ai">
              <Sparkles size={16} />
            </span>
            <span className="au-mode-text">
              <b>{t('AI Generator', 'بالذكاء الاصطناعي')}</b>
              <small>
                {isSuperAdmin
                  ? t('Instant AI setup', 'توليد ذكي فوري')
                  : `${creditCost} ${t('AI credits', 'كريديت ذكاء')}`}
              </small>
            </span>
          </button>
        </div>
      )}

      {/* Mode 2 Panel: Start from Existing Template */}
      {!editingTemplate && creationMode === 'template' && (
        <div className="au-mode-subpanel">
          <span className="au-perm-mini-label">
            {t('Choose base template to customize', 'اختر القالب الأساسي للتخصيص')}
          </span>
          <div className="au-bounded-combo">
            <Combobox
              label={t('Base template', 'القالب الأساسي')}
              value={baseTemplateId || activeTemplates[0]?.id || ''}
              dir={dir}
              portal={true}
              options={activeTemplates.map((tpl) => ({
                value: tpl.id,
                label: ar ? tpl.nameAr : translateText(tpl.nameEn),
                badge: `${tpl.permissions.length}`,
              }))}
              onChange={handleApplyBaseTemplate}
            />
          </div>
        </div>
      )}

      {/* Mode 3 Panel: AI Template Generator with Real AI Credit Deduction */}
      {!editingTemplate && creationMode === 'ai' && (
        <div className="au-ai-builder-card">
          <div className="au-ai-builder-head">
            <div className="au-ai-builder-title">
              <Sparkles size={15} />
              <span>{t('Generate Template with AI', 'توليد القالب بالذكاء الاصطناعي')}</span>
            </div>
            <div className="au-ai-credit-pills">
              {!isSuperAdmin && (
                <span className="au-ai-cost-pill">
                  <Coins size={12} />
                  {t('Cost:', 'التكلفة:')} <b>{creditCost}</b> {t('credits', 'كريديت')}
                </span>
              )}
              {creditsBalance !== null && !isSuperAdmin && (
                <span className="au-ai-balance-pill">
                  {t('Available:', 'المتاح:')}{' '}
                  <b>{creditsBalance.toLocaleString('en-US')}</b>
                </span>
              )}
            </div>
          </div>

          <div className="au-ai-suggestions">
            {[
              t('Medical clinic with bookings & WhatsApp', 'عيادة طبية لحجز المواعيد والواتساب'),
              t('Online store for digital & physical products', 'متجر إلكتروني لبيع المنتجات والدورات'),
              t('Real estate agency CRM & lead funnels', 'شركة تسويق عقاري وإدارة عملاء وصفقات'),
            ].map((chip, idx) => (
              <button
                key={idx}
                type="button"
                className="au-perm-chip"
                onClick={() => setAiPrompt(chip)}
              >
                {chip}
              </button>
            ))}
          </div>

          <div className="au-ai-prompt-row">
            <input
              type="text"
              className="au-modal-input"
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder={t(
                'Describe the client business (e.g. Beauty salon needing appointments, inbox & CRM)…',
                'صف نشاط العميل (مثال: مركز تجميل يحتاج حجز مواعيد وصندوق محادثات وإدارة عملاء)…',
              )}
            />
            <button
              type="button"
              className="ob-primary au-ai-gen-btn"
              disabled={aiGenerating || insufficientAiCredits}
              onClick={() => void handleGenerateWithAi()}
            >
              {aiGenerating ? (
                <LoaderCircle size={15} className="au-spin" />
              ) : (
                <Sparkles size={15} />
              )}
              <span>
                {aiGenerating
                  ? t('Generating…', 'جارٍ التوليد…')
                  : isSuperAdmin
                    ? t('Generate', 'توليد ذكي')
                    : `${t('Generate', 'توليد')} (${creditCost})`}
              </span>
            </button>
          </div>

          {insufficientAiCredits && (
            <div className="au-ai-insufficient">
              <span>
                {t(
                  'Insufficient AI credits to generate this template.',
                  'رصيد الذكاء الاصطناعي غير كافٍ لتوليد القالب.',
                )}
              </span>
              <Link to="/admin/plans?area=mine" onClick={onClose}>
                {t('Top up credits →', 'شحن الرصيد ←')}
              </Link>
            </div>
          )}

          {aiReceipt && (
            <div className="au-ai-receipt">
              <CheckCircle2 size={14} />
              <span>
                {isSuperAdmin
                  ? t(
                      'AI configured template fields and permissions below. Review and save!',
                      'تم تجهيز بيانات القالب والصلاحيات بالذكاء الاصطناعي أدناه. راجعها ثم اضغط حفظ!',
                    )
                  : t(
                      `Deducted ${aiReceipt.deducted} AI credits${
                        aiReceipt.remaining !== null
                          ? ` · Remaining balance: ${aiReceipt.remaining.toLocaleString('en-US')} credits`
                          : ''
                      }`,
                      `تم خصم ${aiReceipt.deducted} كريديت ذكاء اصطناعي${
                        aiReceipt.remaining !== null
                          ? ` · الرصيد المتبقي: ${aiReceipt.remaining.toLocaleString('en-US')} كريديت`
                          : ''
                      }`,
                    )}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Template Name, Description & Cover Image Upload */}
      <div className="au-tpl-form-top-grid">
        <div className="au-tpl-fields-col">
          <label className="au-modal-field">
            <span>{t('Template Name', 'اسم القالب')}</span>
            <input
              required
              maxLength={80}
              className="au-modal-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('e.g. Real Estate Leads Workspace', 'مثال: قالب تسويق عقاري')}
            />
          </label>

          <label className="au-modal-field">
            <span>{t('Description', 'الوصف')}</span>
            <textarea
              rows={2}
              maxLength={220}
              className="au-modal-textarea"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t(
                'Short summary of what this Agency template includes…',
                'وصف مختصر للأدوات والصلاحيات المشمولة في هذا القالب…',
              )}
            />
          </label>
        </div>

        {/* Cover Image Upload Box */}
        <div className="au-tpl-upload-col">
          <span className="au-modal-field-label">
            {t('Template Image', 'صورة القالب')}
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(e) => void handleImageSelected(e)}
          />

          {imageUrl ? (
            <div className="au-tpl-image-preview-box">
              <img src={imageUrl} alt={name || 'Template'} />
              <div className="au-tpl-image-overlay-actions">
                <button
                  type="button"
                  className="au-img-mini-btn"
                  disabled={uploadingImage}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={12} />
                  <span>{t('Replace', 'تغيير')}</span>
                </button>
                <button
                  type="button"
                  className="au-img-mini-btn is-remove"
                  disabled={uploadingImage}
                  onClick={() => setImageUrl('')}
                >
                  <Trash2 size={12} />
                  <span>{t('Remove', 'حذف')}</span>
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="au-tpl-upload-dropzone"
              disabled={uploadingImage}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploadingImage ? (
                <LoaderCircle size={20} className="au-spin" />
              ) : (
                <ImagePlus size={20} />
              )}
              <b>
                {uploadingImage
                  ? t('Uploading…', 'جارٍ الرفع…')
                  : t('Upload Image', 'رفع صورة القالب')}
              </b>
              <small>PNG, JPG, WEBP (≤ 5 MB)</small>
            </button>
          )}
        </div>
      </div>

      <AgencyPermissionsSelector
        permissions={permissions}
        onChange={setPermissions}
        templates={templates}
        agencyUsers={agencyUsers}
        permissionsMap={permissionsMap}
        portalDropdowns={true}
        ar={ar}
      />
    </PortalModalShell>
  );
}
