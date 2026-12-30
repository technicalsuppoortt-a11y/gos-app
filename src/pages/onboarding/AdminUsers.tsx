import { translateText, useUILanguage } from '../../i18n/display';
import React from 'react';
import { createPortal } from 'react-dom';
import { useSelector } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  ArrowUpRight,
  Bookmark,
  BookmarkPlus,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Coins,
  Copy,
  Download,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  Mail,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import type { RootState } from '../../store';
import { useWorkspacePreferences } from '../../backend/workspacePreferences';
import { usePhoenixBrand } from '../../backend/phoenixBrand';
import { Combobox } from '../../components/ui/Combobox';
import type { Invite } from './onboarding-store';
import {
  useAdminUsers,
  manageAccount,
  activationUrl,
  getActivationLink,
  deliverActivationEmail,
  type ActivationEmailDelivery,
} from '../../backend/adminUsers';
import { backendError } from '../../backend/firebase';
import { showToast } from '../../utils/toast';
import { safeDate } from '../../utils/safeDate';
import { switchToUser } from '../../backend/impersonation';
import { isOfficialAffiliateAdminUser } from '../../backend/affiliates';
import { useEnsureOfficialCatalog } from '../../backend/officialCatalog';
import {
  PLATFORM,
  effectiveStatus,
  useBillingIdentity,
  useOwnedClientBilling,
  usePlans,
  useProviderWallets,
  useSubscribers,
  useTrial,
  useWallet,
  type BillingSubscription,
} from '../../backend/billing';
import {
  ALL_AGENCY_TAB_IDS,
  deleteCustomAgencyTemplate,
  getAccountAvatarStyle,
  getAccountInitials,
  normalizeAgencyPermissions,
  resolveAgencyPermissionsForUser,
  saveAgencyUserPermissions,
  saveCustomAgencyTemplate,
  toggleAgencyTemplateStatus,
  useAgencyPermissionsMap,
  useAgencyTemplates,
  useSavedAccountViews,
  type AgencyAccountTemplate,
} from './agencyAccountTemplates';
import {
  AccountDetailsView,
  AccountTemplatesView,
  AgencyPermissionsSelector,
  CopyAgencySettingsModal,
  CreateAgencyTemplateModal,
  EditAgencyPermissionsModal,
} from './AdminUsersSections';
import {
  ALL_ADMIN_TAB_IDS,
  deleteAdminRegistrationLink,
  exportSubAccountsToCsv,
  normalizeAdminPermissions,
  resolveAdminPermissionsForUser,
  saveAdminRegistrationLink,
  saveAdminUserPermissions,
  t4,
  toggleAdminRegistrationLinkStatus,
  useAdminPermissionsMap,
  useAdminRegistrationLinks,
  type AdminRegistrationLink,
} from './adminPermissionsAndLinks';
import {
  AdminPermissionsSelector,
  EditAdminPermissionsModal,
  RegistrationLinkModal,
  RegistrationLinksView,
} from './RegistrationLinksSection';
import './onboarding.css';
import './admin-users-redesign.css';

function UserActions({
  invite,
  copy,
  resend,
  onToggleStatus,
  onViewDetails,
  onEditPermissions,
  onCopySettings,
  onDelete,
  ar,
}: {
  invite: Invite;
  copy: () => void;
  resend: () => void;
  onToggleStatus: () => void;
  onViewDetails: () => void;
  onEditPermissions: () => void;
  onCopySettings: () => void;
  onDelete: () => void;
  ar: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [position, setPosition] = React.useState({ top: 0, left: 0 });
  const anchor = React.useRef<HTMLButtonElement>(null);
  const menu = React.useRef<HTMLDivElement>(null);
  const id = React.useId();
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));
  const isAgencyUser = invite.accountType === 'agency';
  const isSubAdmin = invite.role === 'ADMIN';

  React.useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() =>
      menu.current
        ?.querySelector<HTMLElement>('button:not([disabled]),a')
        ?.focus(),
    );
    const outside = (e: PointerEvent) => {
      if (
        !menu.current?.contains(e.target as Node) &&
        !anchor.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        anchor.current?.focus();
      }
    };
    const scroll = () => setOpen(false);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('scroll', scroll, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('scroll', scroll, true);
    };
  }, [open]);

  const openMenu = () => {
    const r = anchor.current!.getBoundingClientRect();
    const width = 224;
    const height = isAgencyUser ? 295 : 240;
    setPosition({
      top:
        r.bottom + height > window.innerHeight
          ? Math.max(12, r.top - height)
          : r.bottom + 5,
      left: Math.max(
        12,
        Math.min(ar ? r.left : r.right - width, window.innerWidth - width - 12),
      ),
    });
    setOpen(!open);
  };

  const isActive = invite.status === 'Active' || invite.status === 'Activated';
  const isPending = invite.status === 'Pending' || invite.status === 'Invited';

  return (
    <>
      <button
        ref={anchor}
        type="button"
        className="ob-icon ob-user-menu-trigger"
        aria-label={`${t('Actions for', 'إجراءات')} ${invite.name || invite.email}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={openMenu}
      >
        <MoreHorizontal size={18} />
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            id={id}
            className="ob-action-popover"
            role="menu"
            dir={ar ? 'rtl' : 'ltr'}
            style={position}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const items = Array.from(
                  menu.current!.querySelectorAll<HTMLElement>(
                    '[role=menuitem]:not([disabled])',
                  ),
                );
                const index = items.indexOf(
                  document.activeElement as HTMLElement,
                );
                items[
                  (index + (e.key === 'ArrowDown' ? 1 : -1) + items.length) %
                    items.length
                ]?.focus();
              }
            }}
          >
            <button
              role="menuitem"
              onClick={() => {
                onViewDetails();
                setOpen(false);
              }}
            >
              <Eye size={14} />
              {t('View Details', 'عرض التفاصيل')}
            </button>

            {(isAgencyUser || isSubAdmin) && (
              <>
                <button
                  role="menuitem"
                  onClick={() => {
                    onEditPermissions();
                    setOpen(false);
                  }}
                >
                  <Pencil size={14} />
                  {t('Edit permissions', 'تعديل الصلاحيات')}
                </button>
                {isAgencyUser && (
                  <button
                    role="menuitem"
                    onClick={() => {
                      onCopySettings();
                      setOpen(false);
                    }}
                  >
                    <Copy size={14} />
                    {t('Copy settings', 'نسخ الإعدادات')}
                  </button>
                )}
              </>
            )}

            {!(invite as { defaultAgencyFor?: string }).defaultAgencyFor && (
              <button
                role="menuitem"
                disabled={isPending}
                onClick={() => {
                  onToggleStatus();
                  setOpen(false);
                }}
              >
                {isActive ? <UserX size={14} /> : <UserCheck size={14} />}
                {isPending
                  ? t('Awaiting first sign-in', 'بانتظار تسجيل الدخول الأول')
                  : isActive
                    ? t('Deactivate account', 'تعطيل الحساب')
                    : t('Activate account', 'تفعيل الحساب')}
              </button>
            )}
            <button
              role="menuitem"
              onClick={() => {
                copy();
                setOpen(false);
              }}
            >
              <Copy size={14} />
              {t('Copy activation link', 'نسخ رابط التفعيل')}
            </button>
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false);
                void getActivationLink(invite.id, invite.email)
                  .then((url) => {
                    if (url) window.open(url, '_blank', 'noopener,noreferrer');
                  })
                  .catch((err) => showToast.error(backendError(err)));
              }}
            >
              <ArrowUpRight size={14} />
              {t('Open activation', 'فتح صفحة التفعيل')}
            </button>
            <button
              role="menuitem"
              onClick={() => {
                resend();
                setOpen(false);
              }}
            >
              <Mail size={14} />
              {t('View invitation', 'عرض تفاصيل الدعوة')}
            </button>
            {!(invite as { defaultAgencyFor?: string }).defaultAgencyFor && (
              <>
                <div className="ob-popover-divider" />
                <button
                  role="menuitem"
                  className="is-danger"
                  onClick={() => {
                    onDelete();
                    setOpen(false);
                  }}
                >
                  <Trash2 size={14} />
                  {t('Delete user', 'حذف المستخدم')}
                </button>
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

function InvitationLink({
  userId,
  ...props
}: React.ComponentProps<'a'> & { userId: string }) {
  const [link, setLink] = React.useState(() => activationUrl(userId));
  React.useEffect(() => {
    let active = true;
    getActivationLink(userId)
      .then((value) => {
        if (active) setLink(value);
      })
      .catch((error) => {
        if (active) showToast.error(backendError(error));
      });
    return () => {
      active = false;
    };
  }, [userId]);
  return (
    <a
      {...props}
      href={link || undefined}
      aria-disabled={!link}
      onClick={(event) => {
        if (!link) {
          event.preventDefault();
          return;
        }
        props.onClick?.(event);
      }}
    />
  );
}

function buildPageRange(activePage: number, totalPages: number): Array<number | 'ellipsis'> {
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

const ensuredDefaultAgencyUids = new Set<string>();

export function AdminUsers() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: 'accounts' | 'templates' | 'registration-links' =
    rawTab === 'templates'
      ? 'templates'
      : rawTab === 'registration-links'
        ? 'registration-links'
        : 'accounts';

  const setActiveTab = (
    next: 'accounts' | 'templates' | 'registration-links',
  ) => {
    setSelectedUserId(null);
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'templates' || next === 'registration-links') {
      nextParams.set('tab', next);
    } else {
      nextParams.delete('tab');
    }
    setSearchParams(nextParams, { replace: true });
  };

  const [switchingUser, setSwitchingUser] = React.useState<string | null>(null);
  const { invites, loading, error: loadError } = useAdminUsers();
  const [busy, setBusy] = React.useState(false);
  const [busyUserId, setBusyUserId] = React.useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = React.useState<string | null>(null);

  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));
  const dir = ar ? 'rtl' : 'ltr';

  // Workspace plans & wallets
  const identity = useBillingIdentity();

  // Idempotent once-per-session backfill for existing ADMIN accounts that do not yet have their default Agency User sub-account.
  React.useEffect(() => {
    const adminUid = identity.uid;
    if (identity.role !== 'ADMIN' || !adminUid || loading) return;
    const hasOwnDefaultAgency = invites.some(
      (item) => (item as { defaultAgencyFor?: string }).defaultAgencyFor === adminUid,
    );
    if (hasOwnDefaultAgency) {
      ensuredDefaultAgencyUids.add(adminUid);
      return;
    }
    if (ensuredDefaultAgencyUids.has(adminUid)) return;
    ensuredDefaultAgencyUids.add(adminUid);
    void manageAccount('ensureDefaultAgency', {}).catch(() => {
      // Non-fatal: server-side sentinel or network state handled silently
    });
  }, [identity.role, identity.uid, loading, invites]);
  const providerOwnerId =
    identity.role === 'SUPER_ADMIN' ? PLATFORM : identity.uid;
  const { data: trialDoc } = useTrial(providerOwnerId);
  const { data: plans } = usePlans(providerOwnerId, true);
  const { data: adminOwnWallet } = useWallet(identity.uid || null);
  const { data: providerWallets } = useProviderWallets(providerOwnerId);
  const { data: providerSubscribers } = useSubscribers(providerOwnerId);
  const ownedClientIds = React.useMemo(() => invites.map((i) => i.id), [invites]);
  const { subscriptions: directSubscriptions, wallets: directWallets } =
    useOwnedClientBilling(ownedClientIds);

  const walletsByUserId = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const w of providerWallets) {
      if (w?.id) map.set(w.id, w.balance ?? 0);
    }
    for (const [id, w] of Object.entries(directWallets)) {
      if (w) map.set(id, w.balance ?? 0);
    }
    return map;
  }, [providerWallets, directWallets]);

  const subscribersByUserId = React.useMemo(() => {
    const map = new Map<string, BillingSubscription>();
    for (const sub of providerSubscribers) {
      const subId = (sub as unknown as { subscriberId?: string }).subscriberId || sub.id;
      if (subId) map.set(subId, sub);
    }
    for (const [id, sub] of Object.entries(directSubscriptions)) {
      if (sub) map.set(id, sub);
    }
    return map;
  }, [providerSubscribers, directSubscriptions]);

  // Agency Templates & Permissions from real Firebase
  const templatesOwnerKey = identity.uid || providerOwnerId || 'admin';
  const {
    templates: agencyTemplates,
    loading: templatesLoading,
  } = useAgencyTemplates(templatesOwnerKey);
  const { records: agencyPermissionsMap } = useAgencyPermissionsMap();
  const { records: adminPermissionsMap } = useAdminPermissionsMap();
  const { views: savedViews, saveView, removeView } = useSavedAccountViews(templatesOwnerKey);

  // Admin workspace branding & Registration Page Links
  const currentUser = useSelector((s: RootState) => s.auth.user);
  const authImpersonation = useSelector((s: RootState) => s.auth.impersonation);
  const isOfficialAffiliateOwner = isOfficialAffiliateAdminUser(
    identity.role,
    currentUser?.email || identity.email,
    authImpersonation,
  );
  useEnsureOfficialCatalog(isOfficialAffiliateOwner, identity.uid || 'official');
  const phoenixBrand = usePhoenixBrand();
  const { effective: workspaceBrand, hasWorkspaceTheme } = useWorkspacePreferences();
  const adminBrandName =
    (hasWorkspaceTheme
      ? workspaceBrand?.name
      : phoenixBrand?.brand.name.trim() || workspaceBrand?.name) || 'Upklick';
  const adminBrandLogoUrl =
    workspaceBrand?.logoUrl || phoenixBrand?.logo || '/upclick-logo.svg';
  const registrationOwnerId = identity.uid || currentUser?.id || null;
  const {
    links: registrationLinks,
    loading: registrationLinksLoading,
    error: registrationLinksError,
  } = useAdminRegistrationLinks(registrationOwnerId);

  const customFreePlan = React.useMemo(() => {
    return (
      plans.find(
        (p) =>
          p.kind === 'plan' &&
          p.price === 0 &&
          p.status === 'active' &&
          p.visible !== false,
      ) || null
    );
  }, [plans]);

  const isTrialEnabled = React.useMemo(() => {
    if (trialDoc) {
      return trialDoc.enabled !== false && trialDoc.status === 'active';
    }
    return true;
  }, [trialDoc]);

  const isFreePlanEnabled = !!customFreePlan || isTrialEnabled;

  const freePlanName = React.useMemo(() => {
    if (customFreePlan) {
      if (
        typeof customFreePlan.name === 'object' &&
        customFreePlan.name !== null
      ) {
        return ar
          ? customFreePlan.name.ar || customFreePlan.name.en
          : customFreePlan.name.en || customFreePlan.name.ar;
      }
      return typeof customFreePlan.name === 'string' ? customFreePlan.name : '';
    }
    if (trialDoc && trialDoc.name) {
      if (typeof trialDoc.name === 'object') {
        return ar
          ? trialDoc.name.ar || trialDoc.name.en
          : trialDoc.name.en || trialDoc.name.ar;
      }
      return typeof trialDoc.name === 'string' ? trialDoc.name : '';
    }
    return ar ? 'تجربة مجانية' : translateText('Free trial');
  }, [customFreePlan, trialDoc, ar]);

  // Modals state
  const [open, setOpen] = React.useState(false);
  const [sent, setSent] = React.useState<Invite | null>(null);
  const [setupLinkState, setSetupLinkState] = React.useState<{
    id: string;
    link: string;
  }>({ id: '', link: '' });
  const [copiedLink, setCopiedLink] = React.useState(false);
  // Truthful per-invite activation email delivery state (never assumed sent).
  const [emailDelivery, setEmailDelivery] = React.useState<{
    id: string;
    status: 'idle' | 'sending' | 'sent' | 'failed';
    channel?: ActivationEmailDelivery['channel'];
    error?: string;
  }>({ id: '', status: 'idle' });
  const reportActivationEmail = (to: string, delivery: ActivationEmailDelivery) => {
    if (delivery.sent) {
      showToast.success(`${t('Activation email sent to', 'تم إرسال رسالة التفعيل إلى')} ${to}`);
    } else {
      showToast.error(
        `${t('Activation email was not sent:', 'لم يتم إرسال رسالة التفعيل:')} ${delivery.error} ${t('You can copy the activation link and share it manually.', 'يمكنك نسخ رابط التفعيل ومشاركته يدويًا.')}`,
      );
    }
  };
  const resendActivationEmail = async (invite: Invite) => {
    if (emailDelivery.id === invite.id && emailDelivery.status === 'sending') return;
    setEmailDelivery({ id: invite.id, status: 'sending' });
    const delivery = await deliverActivationEmail({ id: invite.id, email: invite.email, resend: true });
    setEmailDelivery({ id: invite.id, status: delivery.sent ? 'sent' : 'failed', channel: delivery.channel, error: delivery.error });
    reportActivationEmail(invite.email, delivery);
  };
  const [deletingUser, setDeletingUser] = React.useState<Invite | null>(null);

  // Agency & Admin permission modals + Registration link modal
  const [editingPermissionsUser, setEditingPermissionsUser] =
    React.useState<Invite | null>(null);
  const [editingAdminPermissionsUser, setEditingAdminPermissionsUser] =
    React.useState<Invite | null>(null);
  const [copySettingsOpen, setCopySettingsOpen] = React.useState(false);
  const [copySettingsSourceUser, setCopySettingsSourceUser] =
    React.useState<Invite | null>(null);
  const [templateModalOpen, setTemplateModalOpen] = React.useState(false);
  const [editingTemplate, setEditingTemplate] =
    React.useState<AgencyAccountTemplate | null>(null);
  const [regLinkModalOpen, setRegLinkModalOpen] = React.useState(false);
  const [editingRegLink, setEditingRegLink] =
    React.useState<AdminRegistrationLink | null>(null);

  // Saved Views dropdown state
  const [viewsMenuOpen, setViewsMenuOpen] = React.useState(false);
  const [activeSavedViewKey, setActiveSavedViewKey] = React.useState('all');
  const viewsMenuRef = React.useRef<HTMLDivElement>(null);

  // Filters & Create form state
  const [query, setQuery] = React.useState('');
  const [error, setError] = React.useState('');
  const [role, setRole] = React.useState('USER');
  const [applyFreePlan, setApplyFreePlan] = React.useState(true);
  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);
  const [filter, setFilter] = React.useState('All');
  const [roleFilter, setRoleFilter] = React.useState('All');
  const [sortBy, setSortBy] = React.useState<
    | 'newest'
    | 'oldest'
    | 'expiry-nearest'
    | 'expiry-farthest'
    | 'recent-activity'
  >('newest');

  // Agency creation permissions state
  const [agencyCreatePermissions, setAgencyCreatePermissions] =
    React.useState<string[]>(ALL_AGENCY_TAB_IDS);
  const [agencyCreateTemplateId, setAgencyCreateTemplateId] = React.useState<
    string | null
  >(null);
  const [agencyCopiedFromId, setAgencyCopiedFromId] = React.useState<
    string | null
  >(null);
  const [agencyCopiedFromName, setAgencyCopiedFromName] = React.useState<
    string | null
  >(null);
  const [saveAsTemplateOnCreate, setSaveAsTemplateOnCreate] =
    React.useState(false);
  const [newTemplateNameOnCreate, setNewTemplateNameOnCreate] =
    React.useState('');
  const [adminCreatePermissions, setAdminCreatePermissions] =
    React.useState<string[]>(ALL_ADMIN_TAB_IDS);

  // Pagination states
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(5);
  const [renderNowMs] = React.useState(() => Date.now());

  const dialog = React.useRef<HTMLDialogElement>(null);
  const deleteDialog = React.useRef<HTMLDialogElement>(null);

  const selectedUserDetails = React.useMemo(
    () => (selectedUserId ? invites.find((u) => u.id === selectedUserId) ?? null : null),
    [selectedUserId, invites],
  );

  React.useEffect(() => {
    if (!viewsMenuOpen) return;
    const onOutside = (e: PointerEvent) => {
      if (!viewsMenuRef.current?.contains(e.target as Node)) {
        setViewsMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onOutside);
    return () => document.removeEventListener('pointerdown', onOutside);
  }, [viewsMenuOpen]);

  React.useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  React.useEffect(() => {
    if (deletingUser) deleteDialog.current?.showModal();
    else deleteDialog.current?.close();
  }, [deletingUser]);

  const sentId = sent?.id ?? '';
  const setupLink = sentId
    ? setupLinkState.id === sentId && setupLinkState.link
      ? setupLinkState.link
      : activationUrl(sentId)
    : '';

  const sentEmail = sent?.email ?? '';
  React.useEffect(() => {
    if (!sentId) return;
    let active = true;
    getActivationLink(sentId, sentEmail)
      .then((link) => {
        if (active) setSetupLinkState({ id: sentId, link });
      })
      .catch((err) => {
        if (active) showToast.error(backendError(err));
      });
    return () => {
      active = false;
    };
  }, [sentId, sentEmail]);

  const copy = async (id: string, email?: string) => {
    try {
      const link = await getActivationLink(id, email);
      if (link) {
        await navigator.clipboard.writeText(link);
        showToast.success(t('Activation link copied', 'تم نسخ رابط التفعيل'));
      } else {
        throw new Error('Link unavailable');
      }
    } catch {
      showToast.error(
        t(
          'Copy the activation link from the invitation dialog.',
          'انسخ رابط التفعيل من نافذة الدعوة.',
        ),
      );
    }
  };

  const getStatus = (invite: Invite) => {
    if (invite.status === 'Deactivated' || invite.status === 'Inactive')
      return 'Inactive';
    if (invite.status === 'Pending' || invite.status === 'Invited')
      return 'Pending';
    if (invite.status === 'Active' || invite.status === 'Activated')
      return 'Active';
    return invite.status;
  };

  const sentStatus = sent
    ? getStatus(invites.find((invite) => invite.id === sent.id) || sent)
    : 'Pending';

  const statusName = (value: string) =>
    ({
      All: t('All statuses', 'كل الحالات'),
      Active: t('Active', 'نشط'),
      Pending: t('Pending', 'قيد الانتظار'),
      Inactive: t('Inactive', 'غير نشط'),
      Deactivated: t('Deactivated', 'معطل'),
    })[value] || value;

  const roles = [
    { value: 'ADMIN', label: t('Admin', 'مسؤول') },
    { value: 'USER', label: t('Team member', 'عضو الفريق') },
  ];
  const createRoles = [
    ...roles,
    { value: 'AGENCY', label: t('Agency user', 'مستخدم وكالة') },
  ];
  const isAgency = role === 'AGENCY';
  const isAdminRole = role === 'ADMIN';

  const handleToggleStatus = async (invite: Invite) => {
    if (busyUserId) return;
    const isCurrentlyActive =
      invite.status === 'Active' || invite.status === 'Activated';
    const nextStatus = isCurrentlyActive ? 'Inactive' : 'Active';
    setBusyUserId(invite.id);
    try {
      await manageAccount('status', { id: invite.id, status: nextStatus });
      if (nextStatus === 'Active') {
        showToast.success(
          t(
            `Activated account for ${invite.name || invite.email}`,
            `تم تفعيل حساب ${invite.name || invite.email}`,
          ),
        );
      } else {
        showToast.success(
          t(
            `Deactivated account for ${invite.name || invite.email}`,
            `تم تعطيل حساب ${invite.name || invite.email}`,
          ),
        );
      }
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deletingUser) return;
    const targetId = deletingUser.id;
    const targetName = deletingUser.name || deletingUser.email;
    try {
      await manageAccount('delete', { id: targetId });
    } catch (err) {
      showToast.error(backendError(err));
      return;
    }
    if (selectedUserId === targetId) {
      setSelectedUserId(null);
    }
    setDeletingUser(null);
    deleteDialog.current?.close();
    showToast.success(
      t(`Deleted user ${targetName}`, `تم حذف المستخدم ${targetName}`),
    );
  };

  const openCreateModal = (opts?: {
    initialRole?: string;
    permissions?: string[];
    adminPermissions?: string[];
    templateId?: string | null;
    copiedFromId?: string | null;
    copiedFromName?: string | null;
  }) => {
    setSent(null);
    setError('');
    setRole(opts?.initialRole || 'USER');
    setApplyFreePlan(isFreePlanEnabled);
    setAgencyCreatePermissions(
      opts?.permissions
        ? normalizeAgencyPermissions(opts.permissions)
        : [...ALL_AGENCY_TAB_IDS],
    );
    setAdminCreatePermissions(
      opts?.adminPermissions
        ? normalizeAdminPermissions(opts.adminPermissions)
        : [...ALL_ADMIN_TAB_IDS],
    );
    setAgencyCreateTemplateId(opts?.templateId ?? null);
    setAgencyCopiedFromId(opts?.copiedFromId ?? null);
    setAgencyCopiedFromName(opts?.copiedFromName ?? null);
    setSaveAsTemplateOnCreate(false);
    setNewTemplateNameOnCreate('');
    setOpen(true);
  };

  const handleSwitchUser = async (target: Invite) => {
    if (switchingUser) return;
    const normTargetRole = String(target.role || 'USER').trim().toUpperCase();
    const isTargetAgency = String(target.accountType ?? '').toLowerCase() === 'agency';
    if (
      normTargetRole !== 'USER' &&
      normTargetRole !== 'AGENCY' &&
      !isTargetAgency &&
      identity.role !== 'SUPER_ADMIN'
    ) {
      showToast.error(
        t(
          'Only sub-account workspaces can be switched into from here.',
          'يمكن التبديل إلى مساحات عمل الحسابات الفرعية فقط من هنا.',
        ),
      );
      return;
    }
    const status = getStatus(target);
    if (status === 'Pending') {
      showToast.error(
        t(
          'This sub-account has not completed activation yet.',
          'لم يكمل هذا الحساب الفرعي خطوة التفعيل بعد.',
        ),
      );
      return;
    }
    if (status === 'Inactive') {
      showToast.error(
        t(
          'Activate this sub-account first before switching into its workspace.',
          'قم بتفعيل هذا الحساب الفرعي أولاً قبل التبديل إلى مساحة عمله.',
        ),
      );
      return;
    }

    setSwitchingUser(target.id);
    try {
      const targetRole = await switchToUser(target.id, target.tenantId, target);
      if (identity.uid) {
        try {
          localStorage.setItem(`activeSubAccountId:${identity.uid}`, target.id);
        } catch {}
      }
      showToast.success(
        t(
          `Switched to ${target.name || target.email}`,
          `تم التبديل إلى ${target.name || target.email}`,
        ),
      );
      navigate(targetRole === 'ADMIN' ? '/admin/dashboard' : '/dashboard', {
        replace: true,
      });
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setSwitchingUser(null);
    }
  };

  // Filtered & sorted users
  const getAccountRoleType = (invite: Invite) => {
    if (invite.accountType === 'agency') return 'AGENCY';
    if (invite.role === 'SUPER_ADMIN' || invite.role === 'ADMIN')
      return 'ADMIN';
    return 'USER';
  };

  const resolveSubscriptionExpiry = React.useCallback(
    (invite: Invite) => {
      if (invite.accountType === 'agency') {
        return { date: null as Date | null, status: 'shared' as const };
      }
      const sub = subscribersByUserId.get(invite.id);
      if (!sub) {
        return { date: null as Date | null, status: 'none' as const };
      }
      const subRec = sub as unknown as Record<string, unknown>;
      const rawEnd =
        (typeof subRec.currentPeriodEnd === 'string' && subRec.currentPeriodEnd) ||
        (typeof subRec.expiresAt === 'string' && subRec.expiresAt) ||
        (typeof subRec.renewsAt === 'string' && subRec.renewsAt) ||
        '';
      const parsed = rawEnd ? safeDate(rawEnd) : null;
      const effStatus = effectiveStatus(sub);
      if (!parsed) {
        return {
          date: null as Date | null,
          status:
            sub.plan?.billingType === 'lifetime'
              ? ('lifetime' as const)
              : ('none' as const),
        };
      }
      return {
        date: parsed,
        status:
          effStatus === 'expired' || effStatus === 'cancelled'
            ? ('expired' as const)
            : ('live' as const),
      };
    },
    [subscribersByUserId],
  );

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = invites.filter((i) => {
      const matchesQuery =
        !q ||
        i.email.toLowerCase().includes(q) ||
        (i.name && i.name.toLowerCase().includes(q));
      const currentStatus = getStatus(i);
      const matchesFilter = filter === 'All' || currentStatus === filter;
      const matchesRole =
        roleFilter === 'All' || getAccountRoleType(i) === roleFilter;
      return matchesQuery && matchesFilter && matchesRole;
    });

    const createdMs = (inv: Invite) => safeDate(inv.created)?.getTime() ?? 0;
    const activityMs = (inv: Invite) =>
      Math.max(
        safeDate(inv.updatedAt)?.getTime() ?? 0,
        safeDate(inv.activatedAt)?.getTime() ?? 0,
        createdMs(inv),
      );

    return [...matched].sort((a, b) => {
      if (sortBy === 'oldest') {
        const diff = createdMs(a) - createdMs(b);
        return diff !== 0 ? diff : (a.name || a.email).localeCompare(b.name || b.email);
      }
      if (sortBy === 'recent-activity') {
        const diff = activityMs(b) - activityMs(a);
        return diff !== 0 ? diff : (a.name || a.email).localeCompare(b.name || b.email);
      }
      if (sortBy === 'expiry-nearest' || sortBy === 'expiry-farthest') {
        const expA = resolveSubscriptionExpiry(a);
        const expB = resolveSubscriptionExpiry(b);
        if (sortBy === 'expiry-nearest') {
          // Tier 0: active/trialing expiring soonest -> Tier 1: recently expired -> Tier 2: lifetime/shared/no expiry
          const tierA =
            expA.date && expA.status === 'live'
              ? 0
              : expA.date && expA.status === 'expired'
                ? 1
                : 2;
          const tierB =
            expB.date && expB.status === 'live'
              ? 0
              : expB.date && expB.status === 'expired'
                ? 1
                : 2;
          if (tierA !== tierB) return tierA - tierB;
          if (expA.date && expB.date) {
            const diff =
              tierA === 0
                ? expA.date.getTime() - expB.date.getTime()
                : expB.date.getTime() - expA.date.getTime();
            if (diff !== 0) return diff;
          }
          return createdMs(b) - createdMs(a);
        }
        // expiry-farthest: accounts with farthest expiration date first, then expiring sooner, then no expiry
        const hasA = expA.date ? 0 : 1;
        const hasB = expB.date ? 0 : 1;
        if (hasA !== hasB) return hasA - hasB;
        if (expA.date && expB.date) {
          const diff = expB.date.getTime() - expA.date.getTime();
          if (diff !== 0) return diff;
        }
        return createdMs(b) - createdMs(a);
      }
      // Default: 'newest' (most recently created first)
      const diff = createdMs(b) - createdMs(a);
      return diff !== 0 ? diff : (a.name || a.email).localeCompare(b.name || b.email);
    });
  }, [invites, query, filter, roleFilter, sortBy, resolveSubscriptionExpiry]);

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const activePage = Math.min(page, totalPages);
  const startIndex = (activePage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, filtered.length);
  const pagedUsers = filtered.slice(startIndex, endIndex);
  const pageItems = buildPageRange(activePage, totalPages);

  // Dynamic counts
  const activeCount = invites.filter((i) => getStatus(i) === 'Active').length;
  const pendingCount = invites.filter((i) => getStatus(i) === 'Pending').length;
  const inactiveCount = invites.filter(
    (i) => getStatus(i) === 'Inactive',
  ).length;
  const teamCount = invites.filter(
    (i) => getAccountRoleType(i) === 'USER',
  ).length;
  const agencyCount = invites.filter(
    (i) => getAccountRoleType(i) === 'AGENCY',
  ).length;
  const adminCount = invites.filter(
    (i) => getAccountRoleType(i) === 'ADMIN',
  ).length;
  const hasActiveFilters =
    query.trim() !== '' ||
    filter !== 'All' ||
    roleFilter !== 'All' ||
    sortBy !== 'newest';

  const dateLocale = uiLang.startsWith('ar')
    ? 'ar-EG-u-nu-latn'
    : uiLang.startsWith('nl')
      ? 'nl-NL'
      : uiLang.startsWith('de')
        ? 'de-DE'
        : 'en-GB';

  const handleExportSubAccounts = () => {
    if (!filtered.length) {
      showToast.info(
        t4(uiLang, {
          en: 'No sub-accounts match your current filters to export.',
          ar: 'لا توجد حسابات فرعية مطابقة للفلاتر الحالية لتصديرها.',
          nl: 'Geen subaccounts om te exporteren met de huidige filters.',
          de: 'Keine Unterkonten für den Export mit aktuellen Filtern vorhanden.',
        }),
      );
      return;
    }

    const rows = filtered.map((i) => {
      const currentStatus = getStatus(i);
      const isUserPending = currentStatus === 'Pending';
      const isRowAgency = i.accountType === 'agency';
      const isRowAdmin = i.role === 'ADMIN' || i.role === 'SUPER_ADMIN';
      const rowCredits = walletsByUserId.get(i.id) ?? i.credits ?? 0;
      const rowSub = subscribersByUserId.get(i.id);
      const rawPlanName = rowSub?.plan?.name
        ? typeof rowSub.plan.name === 'object'
          ? ar
            ? rowSub.plan.name.ar || rowSub.plan.name.en
            : translateText(rowSub.plan.name.en || rowSub.plan.name.ar)
          : translateText(String(rowSub.plan.name))
        : '';
      const isMemberFreeAuto = isFreePlanEnabled && i.applyFreePlan !== false;

      const planLabel = isRowAgency
        ? t('Shared Agency Plan', 'باقة الوكالة المشتركة')
        : rawPlanName
          ? rawPlanName
          : isRowAdmin
            ? t('Admin Plan', 'باقة المسؤول')
            : isUserPending
              ? isMemberFreeAuto
                ? freePlanName || t('Free Plan', 'الخطة المجانية')
                : t('Pending Plan', 'تُحدد عند التفعيل')
              : t('No Active Plan', 'بدون باقة');

      const roleLabel = isRowAgency
        ? t4(uiLang, {
            en: 'Agency User',
            ar: 'مستخدم وكالة',
            nl: 'Bureaugebruiker',
            de: 'Agentur-Benutzer',
          })
        : isRowAdmin
          ? t4(uiLang, {
              en: 'Admin',
              ar: 'مسؤول',
              nl: 'Beheerder',
              de: 'Administrator',
            })
          : t4(uiLang, {
              en: 'User',
              ar: 'عضو الفريق',
              nl: 'Gebruiker',
              de: 'Benutzer',
            });

      const permissionsLabel = isRowAgency
        ? `${resolveAgencyPermissionsForUser(i.id, agencyPermissionsMap).length}/${ALL_AGENCY_TAB_IDS.length}`
        : i.role === 'ADMIN'
          ? `${resolveAdminPermissionsForUser(i.id, adminPermissionsMap, i.adminPermissions).length}/${ALL_ADMIN_TAB_IDS.length}`
          : t4(uiLang, {
              en: 'Full User Access',
              ar: 'صلاحيات كاملة',
              nl: 'Volledige toegang',
              de: 'Vollzugriff',
            });

      const created = safeDate(i.created);
      const createdLabel = created
        ? new Intl.DateTimeFormat(dateLocale, {
            timeZone: 'Africa/Cairo',
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          }).format(created)
        : '—';

      const expInfo = resolveSubscriptionExpiry(i);
      const expiryLabel = expInfo.date
        ? new Intl.DateTimeFormat(dateLocale, {
            timeZone: 'Africa/Cairo',
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          }).format(expInfo.date)
        : expInfo.status === 'lifetime'
          ? t4(uiLang, {
              en: 'Unlimited / Lifetime',
              ar: 'غير محدود / مدى الحياة',
              nl: 'Onbeperkt',
              de: 'Unbegrenzt',
            })
          : expInfo.status === 'shared'
            ? t('Shared', 'مشترك')
            : '—';

      return {
        name: i.name || i.email.split('@')[0],
        email: i.email,
        roleLabel,
        planLabel,
        expiryLabel,
        statusLabel: statusName(
          i.status === 'Deactivated' ? 'Deactivated' : currentStatus,
        ),
        creditsLabel: isRowAgency
          ? t('Shared', 'مشترك')
          : rowCredits.toLocaleString('en-US'),
        permissionsLabel,
        createdLabel,
      };
    });

    exportSubAccountsToCsv(rows, uiLang);
    showToast.success(
      t4(uiLang, {
        en: `Exported ${rows.length} sub-account(s) to CSV.`,
        ar: `تم تصدير ${rows.length} حساب فرعي بنجاح.`,
        nl: `${rows.length} subaccount(s) geëxporteerd naar CSV.`,
        de: `${rows.length} Unterkonto/Unterkonten als CSV exportiert.`,
      }),
    );
  };

  return (
    <section className="ob-admin au-root" dir={dir}>
      <div className="sr-only" role="status" aria-live="polite">
        {loading ? t('Loading accounts…', 'جارٍ تحميل الحسابات…') : loadError}
      </div>

      {loadError && (
        <div className="au-error-banner">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="au-error-retry"
          >
            {t('Retry', 'إعادة المحاولة')}
          </button>
        </div>
      )}

      {/* Outer Header + Tabs Bar (matching accounts3.jpeg & accounts4.jpeg) */}
      <header className="au-top-header">
        <div className="au-title-line">
          <span className="au-title-icon" aria-hidden="true">
            <Users size={18} />
          </span>
          <h1>{t('Sub Accounts', 'الحسابات الفرعية')}</h1>
          <span className="au-count-pill">
            {invites.length}
          </span>
        </div>

        <div className="au-tabs-bar">
          <div
            className="au-tabs-list"
            role="tablist"
            aria-label={t('Sub accounts sections', 'أقسام الحسابات الفرعية')}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'accounts'}
              className={`au-tab-btn ${activeTab === 'accounts' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('accounts')}
            >
              {t('Accounts', 'الحسابات')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'templates'}
              className={`au-tab-btn ${activeTab === 'templates' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('templates')}
            >
              {t('Account Templates', 'قوالب الحسابات')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'registration-links'}
              className={`au-tab-btn ${activeTab === 'registration-links' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('registration-links')}
            >
              <span>
                {t4(uiLang, {
                  en: 'Registration Page Links',
                  ar: 'روابط صفحات التسجيل',
                  nl: 'Registratiepaginalinks',
                  de: 'Registrierungsseiten-Links',
                })}
              </span>
              {registrationLinks.length > 0 && (
                <span className="au-tab-count">{registrationLinks.length}</span>
              )}
            </button>
          </div>

          {activeTab === 'accounts' && !selectedUserDetails && (
            <button
              type="button"
              className="ob-primary au-create-cta"
              onClick={() => openCreateModal()}
            >
              <Plus size={16} />
              <span>{t('Invite Sub-Account', 'إنشاء حساب عميل')}</span>
            </button>
          )}

          {activeTab === 'registration-links' && (
            <button
              type="button"
              className="ob-primary au-create-cta"
              onClick={() => {
                setEditingRegLink(null);
                setRegLinkModalOpen(true);
              }}
            >
              <Plus size={16} />
              <span>
                {t4(uiLang, {
                  en: 'Create Registration Link',
                  ar: 'إنشاء رابط تسجيل',
                  nl: 'Registratielink maken',
                  de: 'Registrierungslink erstellen',
                })}
              </span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area: Registration Links OR Account Templates OR Account Details OR Accounts Table */}
      {activeTab === 'registration-links' ? (
        <RegistrationLinksView
          links={registrationLinks}
          loading={registrationLinksLoading}
          error={registrationLinksError}
          onOpenCreate={() => {
            setEditingRegLink(null);
            setRegLinkModalOpen(true);
          }}
          onOpenEdit={(link) => {
            setEditingRegLink(link);
            setRegLinkModalOpen(true);
          }}
          onToggleActive={async (link, nextActive) => {
            if (!registrationOwnerId) return;
            await toggleAdminRegistrationLinkStatus({
              linkId: link.id,
              ownerId: registrationOwnerId,
              active: nextActive,
            });
            showToast.success(
              nextActive
                ? t4(uiLang, {
                    en: 'Registration link activated',
                    ar: 'تم تفعيل رابط التسجيل',
                    nl: 'Registratielink geactiveerd',
                    de: 'Registrierungslink aktiviert',
                  })
                : t4(uiLang, {
                    en: 'Registration link deactivated',
                    ar: 'تم تعطيل رابط التسجيل',
                    nl: 'Registratielink gedeactiveerd',
                    de: 'Registrierungslink deaktiviert',
                  }),
            );
          }}
          onDeleteLink={async (link) => {
            if (!registrationOwnerId) return;
            await deleteAdminRegistrationLink(link.id, registrationOwnerId);
            showToast.success(
              t4(uiLang, {
                en: 'Registration link deleted',
                ar: 'تم حذف رابط التسجيل',
                nl: 'Registratielink verwijderd',
                de: 'Registrierungslink gelöscht',
              }),
            );
          }}
        />
      ) : activeTab === 'templates' ? (
        <AccountTemplatesView
          templates={agencyTemplates}
          loading={templatesLoading}
          agencyUsers={invites}
          ar={ar}
          onUseTemplateForNewAgency={(tpl) => {
            openCreateModal({
              initialRole: 'AGENCY',
              permissions: tpl.permissions,
              templateId: tpl.id,
            });
          }}
          onApplyTemplateToExistingAgency={async (tpl, targetUser) => {
            await saveAgencyUserPermissions({
              userId: targetUser.id,
              tenantId: targetUser.tenantId,
              name: targetUser.name || targetUser.email.split('@')[0],
              email: targetUser.email,
              permissions: tpl.permissions,
              templateId: tpl.id,
              actorId: identity.uid,
            });
            showToast.success(
              t(
                `Applied "${tpl.nameEn}" template to ${targetUser.name || targetUser.email}`,
                `تم تطبيق قالب "${tpl.nameAr}" على ${targetUser.name || targetUser.email}`,
              ),
            );
          }}
          onOpenCreateTemplate={(tpl) => {
            setEditingTemplate(tpl ?? null);
            setTemplateModalOpen(true);
          }}
          onOpenCopySettings={() => {
            setCopySettingsSourceUser(null);
            setCopySettingsOpen(true);
          }}
          onToggleTemplateStatus={async (tpl, nextActive) => {
            await toggleAgencyTemplateStatus({
              template: tpl,
              ownerId: templatesOwnerKey,
              active: nextActive,
            });
            showToast.success(
              nextActive
                ? t('Template activated', 'تم تفعيل القالب')
                : t('Template deactivated', 'تم تعطيل القالب'),
            );
          }}
          onDeleteTemplate={async (tpl) => {
            await deleteCustomAgencyTemplate(tpl, templatesOwnerKey);
            showToast.success(
              t('Account template deleted', 'تم حذف قالب الحساب'),
            );
          }}
        />
      ) : selectedUserDetails ? (
        <AccountDetailsView
          user={selectedUserDetails}
          onBack={() => setSelectedUserId(null)}
          onToggleStatus={handleToggleStatus}
          onCopyActivation={copy}
          onOpenInvitation={(u) => {
            setSent(u);
            setOpen(true);
          }}
          onSwitchUser={handleSwitchUser}
          onEditAgencyPermissions={(u) => setEditingPermissionsUser(u)}
          onOpenCopySettings={(u) => {
            setCopySettingsSourceUser(u);
            setCopySettingsOpen(true);
          }}
          onDeleteUser={(u) => setDeletingUser(u)}
          permissionsMap={agencyPermissionsMap}
          templates={agencyTemplates}
          ar={ar}
          isFreePlanEnabled={isFreePlanEnabled}
          freePlanName={freePlanName}
          busyUserId={busyUserId}
          switchingUser={switchingUser}
        />
      ) : (
        <div className="ob-table-card au-accounts-card">
          {/* Filter Toolbar (matching accounts3.jpeg) */}
          <div className="au-toolbar">
            <label className="ob-search au-search-box">
              <Search size={15} className="ob-search-icon" />
              <input
                aria-label={t(
                  'Search sub-accounts',
                  'البحث في الحسابات الفرعية',
                )}
                placeholder={t(
                  'Search in accounts (name, email…)',
                  'البحث في الحسابات (الإسم، البريد…)',
                )}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveSavedViewKey('custom');
                  setPage(1);
                }}
              />
              {query && (
                <button
                  type="button"
                  className="ob-search-clear"
                  onClick={() => {
                    setQuery('');
                    setPage(1);
                  }}
                  aria-label={t('Clear search', 'مسح البحث')}
                  title={t('Clear search', 'مسح البحث')}
                >
                  <X size={13} />
                </button>
              )}
            </label>

            <div className="au-toolbar-controls">
              <div className="ob-filter-combo">
                <Combobox
                  label={t(
                    'Filter sub-accounts by status',
                    'تصفية الحسابات حسب الحالة',
                  )}
                  value={filter}
                  dir={dir}
                  options={[
                    {
                      value: 'All',
                      label: t('Status: All', 'حالة الحساب: الكل'),
                      badge: String(invites.length),
                    },
                    {
                      value: 'Active',
                      label: statusName('Active'),
                      badge: String(activeCount),
                    },
                    {
                      value: 'Pending',
                      label: statusName('Pending'),
                      badge: String(pendingCount),
                    },
                    {
                      value: 'Inactive',
                      label: statusName('Inactive'),
                      badge: String(inactiveCount),
                    },
                  ]}
                  portal={true}
                  onChange={(val) => {
                    setFilter(val);
                    setActiveSavedViewKey('custom');
                    setPage(1);
                  }}
                />
              </div>

              <div className="ob-filter-combo">
                <Combobox
                  label={t(
                    'Filter sub-accounts by role',
                    'تصفية الحسابات حسب الدور',
                  )}
                  value={roleFilter}
                  dir={dir}
                  options={[
                    {
                      value: 'All',
                      label: t('All roles', 'كل الأدوار'),
                      badge: String(invites.length),
                    },
                    {
                      value: 'USER',
                      label: t('Team member', 'عضو الفريق'),
                      badge: String(teamCount),
                    },
                    {
                      value: 'AGENCY',
                      label: t('Agency user', 'مستخدم وكالة'),
                      badge: String(agencyCount),
                    },
                    {
                      value: 'ADMIN',
                      label: t('Admin', 'مسؤول'),
                      badge: String(adminCount),
                    },
                  ]}
                  portal={true}
                  onChange={(val) => {
                    setRoleFilter(val);
                    setActiveSavedViewKey('custom');
                    setPage(1);
                  }}
                />
              </div>

              <div className="ob-filter-combo au-sort-combo">
                <Combobox
                  label={t4(uiLang, {
                    en: 'Sort sub-accounts',
                    ar: 'ترتيب الحسابات الفرعية',
                    nl: 'Subaccounts sorteren',
                    de: 'Unterkonten sortieren',
                  })}
                  value={sortBy}
                  dir={dir}
                  minPanelWidth={228}
                  options={[
                    {
                      value: 'newest',
                      label: t4(uiLang, {
                        en: 'Sort: Newest Created',
                        ar: 'الترتيب: الأحدث إنشاءً',
                        nl: 'Sorteren: Nieuwste eerst',
                        de: 'Sortieren: Neueste zuerst',
                      }),
                    },
                    {
                      value: 'expiry-nearest',
                      label: t4(uiLang, {
                        en: 'Nearest Package Expiration',
                        ar: 'الأقرب لانتهاء الباقة',
                        nl: 'Dichtst bij pakketvervaldatum',
                        de: 'Nächster Paketablauf',
                      }),
                    },
                    {
                      value: 'expiry-farthest',
                      label: t4(uiLang, {
                        en: 'Farthest Package Expiration',
                        ar: 'الأبعد لانتهاء الباقة',
                        nl: 'Verst van pakketvervaldatum',
                        de: 'Spätester Paketablauf',
                      }),
                    },
                    {
                      value: 'recent-activity',
                      label: t4(uiLang, {
                        en: 'Recently Activated / Updated',
                        ar: 'الأحدث نشاطاً وتفعيلاً',
                        nl: 'Recent geactiveerd',
                        de: 'Zuletzt aktiviert',
                      }),
                    },
                    {
                      value: 'oldest',
                      label: t4(uiLang, {
                        en: 'Oldest Created',
                        ar: 'الأقدم إنشاءً',
                        nl: 'Oudste eerst',
                        de: 'Älteste zuerst',
                      }),
                    },
                  ]}
                  portal={true}
                  onChange={(val) => {
                    setSortBy(
                      val as
                        | 'newest'
                        | 'oldest'
                        | 'expiry-nearest'
                        | 'expiry-farthest'
                        | 'recent-activity',
                    );
                    setActiveSavedViewKey('custom');
                    setPage(1);
                  }}
                />
              </div>

              {/* Saved Views Dropdown (matching accounts3.jpeg العروض المحفوظة) */}
              <div className="au-saved-views-wrap" ref={viewsMenuRef}>
                <button
                  type="button"
                  className={`au-saved-views-btn ${viewsMenuOpen ? 'is-open' : ''}`}
                  aria-expanded={viewsMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setViewsMenuOpen((v) => !v)}
                >
                  <Bookmark size={14} />
                  <span>{t('Saved Views', 'العروض المحفوظة')}</span>
                  <ChevronDown size={14} />
                </button>

                {viewsMenuOpen && (
                  <div className="au-saved-views-menu" role="menu" dir={dir}>
                    {[
                      {
                        key: 'all',
                        label: t('All accounts', 'كل الحسابات'),
                        apply: () => {
                          setFilter('All');
                          setRoleFilter('All');
                          setSortBy('newest');
                          setQuery('');
                        },
                      },
                      {
                        key: 'expiring',
                        label: t4(uiLang, {
                          en: 'Nearest package expiration',
                          ar: 'الأقرب لانتهاء الباقة',
                          nl: 'Dichtst bij pakketvervaldatum',
                          de: 'Nächster Paketablauf',
                        }),
                        apply: () => {
                          setFilter('All');
                          setRoleFilter('All');
                          setSortBy('expiry-nearest');
                        },
                      },
                      {
                        key: 'active',
                        label: t('Active accounts', 'الحسابات النشطة'),
                        apply: () => {
                          setFilter('Active');
                          setRoleFilter('All');
                        },
                      },
                      {
                        key: 'pending',
                        label: t('Pending invitations', 'الدعوات المعلقة'),
                        apply: () => {
                          setFilter('Pending');
                          setRoleFilter('All');
                        },
                      },
                      {
                        key: 'agency',
                        label: t('Agency accounts', 'حسابات الوكالة'),
                        apply: () => {
                          setFilter('All');
                          setRoleFilter('AGENCY');
                        },
                      },
                      {
                        key: 'inactive',
                        label: t('Inactive accounts', 'حسابات غير نشطة'),
                        apply: () => {
                          setFilter('Inactive');
                          setRoleFilter('All');
                        },
                      },
                    ].map((preset) => (
                      <button
                        key={preset.key}
                        type="button"
                        role="menuitem"
                        className={`au-saved-view-item ${
                          activeSavedViewKey === preset.key ? 'is-selected' : ''
                        }`}
                        onClick={() => {
                          preset.apply();
                          setActiveSavedViewKey(preset.key);
                          setPage(1);
                          setViewsMenuOpen(false);
                        }}
                      >
                        <span className="au-saved-check">
                          {activeSavedViewKey === preset.key && <Check size={13} />}
                        </span>
                        <span>{preset.label}</span>
                      </button>
                    ))}

                    {savedViews.length > 0 && (
                      <>
                        <div className="ob-popover-divider" />
                        {savedViews.map((sv) => (
                          <div key={sv.id} className="au-saved-custom-row">
                            <button
                              type="button"
                              role="menuitem"
                              className={`au-saved-view-item ${
                                activeSavedViewKey === sv.id ? 'is-selected' : ''
                              }`}
                              onClick={() => {
                                setFilter(sv.statusFilter);
                                setRoleFilter(sv.roleFilter);
                                if (sv.sortBy) {
                                  setSortBy(
                                    sv.sortBy as
                                      | 'newest'
                                      | 'oldest'
                                      | 'expiry-nearest'
                                      | 'expiry-farthest'
                                      | 'recent-activity',
                                  );
                                }
                                setQuery(sv.query);
                                setActiveSavedViewKey(sv.id);
                                setPage(1);
                                setViewsMenuOpen(false);
                              }}
                            >
                              <span className="au-saved-check">
                                {activeSavedViewKey === sv.id && <Check size={13} />}
                              </span>
                              <span>{sv.name}</span>
                            </button>
                            <button
                              type="button"
                              className="au-saved-remove"
                              aria-label={t('Remove view', 'حذف العرض')}
                              onClick={() => void removeView(sv.id)}
                            >
                              <X size={12} />
                            </button>
                          </div>
                        ))}
                      </>
                    )}

                    <div className="ob-popover-divider" />
                    <button
                      type="button"
                      role="menuitem"
                      className="au-saved-view-save"
                      onClick={async () => {
                        const labelParts: string[] = [];
                        if (filter !== 'All') labelParts.push(statusName(filter));
                        if (roleFilter !== 'All') labelParts.push(roleFilter);
                        if (sortBy === 'expiry-nearest') {
                          labelParts.push(
                            t4(uiLang, {
                              en: 'Expiring soonest',
                              ar: 'الأقرب للانتهاء',
                              nl: 'Verloopt snelst',
                              de: 'Läuft bald ab',
                            }),
                          );
                        }
                        if (query.trim()) labelParts.push(`"${query.trim()}"`);
                        const viewName =
                          labelParts.join(' · ') ||
                          t('Saved view', 'عرض محفوظ');
                        const created = await saveView({
                          name: viewName,
                          statusFilter: filter,
                          roleFilter,
                          sortBy,
                          query: query.trim(),
                        });
                        setActiveSavedViewKey(created.id);
                        setViewsMenuOpen(false);
                        showToast.success(
                          t('Current filters saved', 'تم حفظ الفلاتر الحالية'),
                        );
                      }}
                    >
                      <BookmarkPlus size={14} />
                      <span>{t('Save current filters', 'حفظ الفلاتر الحالية')}</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="au-export-btn"
                disabled={loading && !invites.length}
                onClick={handleExportSubAccounts}
                aria-label={t4(uiLang, {
                  en: 'Export sub-accounts to CSV',
                  ar: 'تصدير الحسابات الفرعية',
                  nl: 'Subaccounts exporteren',
                  de: 'Unterkonten exportieren',
                })}
                title={t4(uiLang, {
                  en: 'Export visible sub-accounts (CSV)',
                  ar: 'تصدير الحسابات الفرعية المعروضة (CSV)',
                  nl: 'Zichtbare subaccounts exporteren (CSV)',
                  de: 'Sichtbare Unterkonten exportieren (CSV)',
                })}
              >
                <Download size={14} />
                <span>
                  {t4(uiLang, {
                    en: 'Export',
                    ar: 'تصدير',
                    nl: 'Exporteren',
                    de: 'Exportieren',
                  })}
                </span>
              </button>

              {hasActiveFilters && (
                <button
                  type="button"
                  className="ob-filter-reset"
                  onClick={() => {
                    setQuery('');
                    setFilter('All');
                    setRoleFilter('All');
                    setSortBy('newest');
                    setActiveSavedViewKey('all');
                    setPage(1);
                  }}
                  title={t('Reset filters', 'إعادة ضبط الفلاتر')}
                >
                  <X size={13} />
                  <span>{t('Reset', 'إعادة ضبط')}</span>
                </button>
              )}
            </div>
          </div>

          <div className="ob-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t('Account', 'العميل / الحساب')}</th>
                  <th>{t('Plan', 'الباقة')}</th>
                  <th>{t('Status', 'حالة الحساب')}</th>
                  <th>{t('Available credits', 'الأرصدة المتاحة')}</th>
                  <th>{t('Invited on', 'تاريخ الإنشاء')}</th>
                  <th className="ob-actions-column">
                    {t('Actions', 'الإجراءات')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading && !invites.length
                  ? [0, 1, 2, 3].map((sk) => (
                      <tr key={`sk-${sk}`} className="au-skeleton-row" aria-hidden="true">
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
                          <span className="au-sk-line au-sk-w100" />
                        </td>
                        <td>
                          <span className="au-sk-line au-sk-w80" />
                        </td>
                        <td>
                          <span className="au-sk-line au-sk-w80" />
                        </td>
                        <td>
                          <span className="au-sk-line au-sk-w90" />
                        </td>
                        <td>
                          <span className="au-sk-line au-sk-w70" />
                        </td>
                      </tr>
                    ))
                  : pagedUsers.map((i) => {
                      const currentStatus = getStatus(i);
                      const created = safeDate(i.created);
                      const isUserActive = currentStatus === 'Active';
                      const isUserPending = currentStatus === 'Pending';
                      const isRowAgency = i.accountType === 'agency';
                      const isRowSubAdmin = i.role === 'ADMIN';
                      const rowAgencyPerms = isRowAgency
                        ? resolveAgencyPermissionsForUser(
                            i.id,
                            agencyPermissionsMap,
                          )
                        : null;
                      const rowAdminPerms = isRowSubAdmin
                        ? resolveAdminPermissionsForUser(
                            i.id,
                            adminPermissionsMap,
                            i.adminPermissions,
                          )
                        : null;
                      const rowCredits = walletsByUserId.get(i.id) ?? i.credits ?? 0;
                      const rowSub = subscribersByUserId.get(i.id);
                      const rowExpiry = resolveSubscriptionExpiry(i);
                      const expiryDaysLeft =
                        rowExpiry.date && rowExpiry.status === 'live'
                          ? Math.max(
                              0,
                              Math.ceil(
                                (rowExpiry.date.getTime() - renderNowMs) / 86400000,
                              ),
                            )
                          : null;
                      const isExpiringSoon =
                        expiryDaysLeft !== null && expiryDaysLeft <= 7;
                      const rawPlanName = rowSub?.plan?.name
                        ? typeof rowSub.plan.name === 'object'
                          ? ar
                            ? rowSub.plan.name.ar || rowSub.plan.name.en
                            : translateText(
                                rowSub.plan.name.en || rowSub.plan.name.ar,
                              )
                          : translateText(String(rowSub.plan.name))
                        : '';
                      const isRowTrialOrFree =
                        rowSub?.plan?.kind === 'trial' ||
                        rowSub?.plan?.price === 0;
                      const isMemberFreeAuto =
                        isFreePlanEnabled && i.applyFreePlan !== false;

                      const planCellLabel = isRowAgency
                        ? t('Shared Agency Plan', 'باقة الوكالة المشتركة')
                        : rawPlanName
                          ? rawPlanName
                          : i.role === 'ADMIN' || i.role === 'SUPER_ADMIN'
                            ? t('Admin Plan', 'باقة المسؤول')
                            : isUserPending
                              ? isMemberFreeAuto
                                ? freePlanName || t('Free Plan', 'الخطة المجانية')
                                : t('Pending Plan', 'تُحدد عند التفعيل')
                              : t('No Active Plan', 'بدون باقة');

                      const planTone = isRowAgency
                        ? 'is-agency'
                        : rawPlanName
                          ? isRowTrialOrFree
                            ? 'is-trial'
                            : 'is-paid'
                          : i.role === 'ADMIN' || i.role === 'SUPER_ADMIN'
                            ? 'is-paid'
                            : isUserPending && isMemberFreeAuto
                              ? 'is-trial'
                              : 'is-muted';

                      return (
                        <tr key={i.id}>
                          <td>
                            <div className="ob-user-cell">
                              <span
                                className="ob-avatar au-row-avatar"
                                style={getAccountAvatarStyle(i.name || i.email)}
                              >
                                {getAccountInitials(i.name || i.email)}
                              </span>
                              <div className="ob-user-info">
                                <button
                                  type="button"
                                  className="au-user-name-btn"
                                  onClick={() => setSelectedUserId(i.id)}
                                >
                                  {i.name || i.email.split('@')[0]}
                                </button>
                                <span className="ob-user-email" dir="ltr">
                                  {i.email}
                                </span>
                              </div>
                            </div>
                          </td>

                          <td>
                            <div className="au-plan-cell-wrap">
                              <span className={`au-plan-cell-pill ${planTone}`}>
                                {isRowAgency ? (
                                  <Sparkles size={12} />
                                ) : (
                                  <Layers size={12} />
                                )}
                                <span>{planCellLabel}</span>
                              </span>
                              {rowExpiry.date && (
                                <span
                                  className={`au-plan-expiry-tag ${
                                    rowExpiry.status === 'expired'
                                      ? 'is-expired'
                                      : isExpiringSoon
                                        ? 'is-soon'
                                        : ''
                                  }`}
                                  title={new Intl.DateTimeFormat(dateLocale, {
                                    timeZone: 'Africa/Cairo',
                                    day: 'numeric',
                                    month: 'long',
                                    year: 'numeric',
                                  }).format(rowExpiry.date)}
                                >
                                  <CalendarClock size={11} />
                                  <span>
                                    {rowExpiry.status === 'expired'
                                      ? t4(uiLang, {
                                          en: 'Expired',
                                          ar: 'منتهية',
                                          nl: 'Verlopen',
                                          de: 'Abgelaufen',
                                        })
                                      : isExpiringSoon && expiryDaysLeft !== null
                                        ? expiryDaysLeft === 0
                                          ? t4(uiLang, {
                                              en: 'Expires today',
                                              ar: 'تنتهي اليوم',
                                              nl: 'Verloopt vandaag',
                                              de: 'Läuft heute ab',
                                            })
                                          : t4(uiLang, {
                                              en: `${expiryDaysLeft}d left`,
                                              ar: `متبقي ${expiryDaysLeft} يوم`,
                                              nl: `${expiryDaysLeft}d over`,
                                              de: `Noch ${expiryDaysLeft}T`,
                                            })
                                        : new Intl.DateTimeFormat(dateLocale, {
                                            timeZone: 'Africa/Cairo',
                                            day: 'numeric',
                                            month: 'short',
                                          }).format(rowExpiry.date)}
                                  </span>
                                </span>
                              )}
                              {isRowAgency && rowAgencyPerms && (
                                <button
                                  type="button"
                                  className="au-perm-mini-btn"
                                  onClick={() => setEditingPermissionsUser(i)}
                                  title={t(
                                    'Edit dashboard tab permissions',
                                    'تعديل صلاحيات تبويبات اللوحة',
                                  )}
                                >
                                  <ShieldCheck size={11} />
                                  <span>
                                    {rowAgencyPerms.length}/{ALL_AGENCY_TAB_IDS.length}
                                  </span>
                                </button>
                              )}
                              {isRowSubAdmin && rowAdminPerms && (
                                <button
                                  type="button"
                                  className="au-perm-mini-btn"
                                  onClick={() => setEditingAdminPermissionsUser(i)}
                                  title={t(
                                    'Edit Admin dashboard permissions',
                                    'تعديل صلاحيات لوحة تحكم الأدمن',
                                  )}
                                >
                                  <ShieldCheck size={11} />
                                  <span>
                                    {rowAdminPerms.length}/{ALL_ADMIN_TAB_IDS.length}
                                  </span>
                                </button>
                              )}
                            </div>
                          </td>

                          <td>
                            <div className="au-status-cell">
                              <button
                                type="button"
                                role="switch"
                                aria-checked={isUserActive}
                                disabled={isUserPending || busyUserId === i.id}
                                onClick={() => void handleToggleStatus(i)}
                                className={`ob-toggle ${isUserActive ? 'on' : ''}`}
                                style={{
                                  cursor:
                                    isUserPending || busyUserId === i.id
                                      ? 'not-allowed'
                                      : 'pointer',
                                  opacity: isUserPending ? 0.45 : 1,
                                }}
                                title={
                                  isUserPending
                                    ? t(
                                        'Awaiting first sign-in before activation',
                                        'بانتظار تسجيل الدخول الأول قبل التفعيل',
                                      )
                                    : isUserActive
                                      ? t(
                                          'Click to deactivate sub-account',
                                          'انقر لتعطيل الحساب الفرعي',
                                        )
                                      : t(
                                          'Click to activate sub-account',
                                          'انقر لتفعيل الحساب الفرعي',
                                        )
                                }
                              >
                                <span />
                              </button>
                              <span
                                className={`ob-badge ${
                                  isUserActive
                                    ? 'green'
                                    : isUserPending
                                      ? 'amber'
                                      : 'deactivated'
                                }`}
                              >
                                <span className="ob-status-dot" />
                                {statusName(
                                  i.status === 'Deactivated'
                                    ? 'Deactivated'
                                    : currentStatus,
                                )}
                              </span>
                            </div>
                          </td>

                          <td>
                            {isRowAgency ? (
                              <span className="au-credits-cell is-shared">
                                <Layers size={14} />
                                <span>{t('Shared', 'مشترك')}</span>
                              </span>
                            ) : (
                              <span className="au-credits-cell">
                                <Coins size={14} />
                                <b>{rowCredits.toLocaleString('en-US')}</b>
                              </span>
                            )}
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
                                : t('N/A', 'غير متاح')}
                            </time>
                          </td>

                          <td className="ob-actions-column au-actions-cell">
                            <button
                              type="button"
                              className="au-view-pill-btn"
                              onClick={() => setSelectedUserId(i.id)}
                            >
                              {t('View', 'عرض')}
                            </button>

                            <button
                              type="button"
                              className="ob-icon"
                              title={
                                isUserPending
                                  ? t(
                                      'Pending activation — complete invite first',
                                      'بانتظار التفعيل — أكمل الدعوة أولاً',
                                    )
                                  : !isUserActive
                                    ? t(
                                        'Account inactive — activate first to switch',
                                        'الحساب غير نشط — فعّله أولاً للتبديل',
                                      )
                                    : t(
                                        'Switch to user dashboard',
                                        'التبديل إلى لوحة المستخدم',
                                      )
                              }
                              aria-label={`${t('Switch to', 'التبديل إلى')} ${i.name || i.email}`}
                              aria-busy={switchingUser === i.id}
                              disabled={
                                !!switchingUser ||
                                (i.role !== 'USER' && identity.role !== 'SUPER_ADMIN')
                              }
                              style={
                                isUserPending || !isUserActive
                                  ? { opacity: 0.52 }
                                  : undefined
                              }
                              onMouseEnter={() => {
                                if (isUserActive) {
                                  void import('../../router/index')
                                    .then((m) =>
                                      m.preloadInitialRoute?.('/dashboard'),
                                    )
                                    .catch(() => {});
                                }
                              }}
                              onClick={() => void handleSwitchUser(i)}
                            >
                              {switchingUser === i.id ? (
                                <Loader2 size={16} className="au-spin" />
                              ) : (
                                <ArrowRightLeft size={17} />
                              )}
                            </button>

                            <UserActions
                              ar={ar}
                              invite={i}
                              copy={() => void copy(i.id, i.email)}
                              resend={() => {
                                setSent(i);
                                setOpen(true);
                              }}
                              onToggleStatus={() => void handleToggleStatus(i)}
                              onViewDetails={() => setSelectedUserId(i.id)}
                              onEditPermissions={() =>
                                i.role === 'ADMIN'
                                  ? setEditingAdminPermissionsUser(i)
                                  : setEditingPermissionsUser(i)
                              }
                              onCopySettings={() => {
                                setCopySettingsSourceUser(i);
                                setCopySettingsOpen(true);
                              }}
                              onDelete={() => setDeletingUser(i)}
                            />
                          </td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>

            {!loading && !invites.length && (
              <div className="ob-empty">
                <span className="ob-orb">
                  <Users />
                </span>
                <h3>
                  {t(
                    'Your workspace starts with sub-accounts',
                    'مساحة عملك تبدأ بالحسابات الفرعية',
                  )}
                </h3>
                <p>
                  {t(
                    'Invite team members or create Agency workspaces with tailored dashboard permissions.',
                    'ادعُ أفراد فريقك أو أنشئ حسابات وكالة بصلاحيات مخصصة لتبويبات لوحة التحكم.',
                  )}
                </p>
                <button
                  type="button"
                  className="ob-secondary"
                  onClick={() => openCreateModal()}
                >
                  <Plus size={16} />
                  {t('Invite your first sub-account', 'دعوة أول حساب فرعي')}
                </button>
              </div>
            )}

            {!loading && !!invites.length && !filtered.length && (
              <div className="ob-empty ob-empty-filtered">
                <p>
                  {t(
                    'No sub-accounts match your search or filter criteria.',
                    'لا توجد حسابات فرعية تطابق معايير البحث أو التصفية.',
                  )}
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    className="ob-secondary"
                    onClick={() => {
                      setQuery('');
                      setFilter('All');
                      setRoleFilter('All');
                      setSortBy('newest');
                      setActiveSavedViewKey('all');
                      setPage(1);
                    }}
                  >
                    <X size={14} />
                    {t('Clear filters', 'مسح الفلاتر')}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Footer Pagination Controls (image_54c98c.png + accounts3.jpeg) */}
          {filtered.length > 0 && (
            <div className="ob-pagination-bar">
              <div className="ob-pagination-info">
                <div className="ob-rows-per-page">
                  <span>{t('Rows per page:', 'الصفوف بالصفحة:')}</span>
                  <div className="ob-rows-combo">
                    <Combobox
                      label={t('Rows per page', 'الصفوف بالصفحة')}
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
                  {t('Showing', 'عرض')}{' '}
                  <bdi dir="ltr">
                    {startIndex + 1}–{endIndex}
                  </bdi>{' '}
                  {t('of', 'من')}{' '}
                  <bdi dir="ltr">{filtered.length}</bdi>{' '}
                  {t('sub-accounts', 'حساب فرعي')}
                </span>
              </div>

              <div className="ob-pagination-buttons">
                <button
                  type="button"
                  className="ob-page-btn"
                  disabled={activePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label={t('Previous page', 'الصفحة السابقة')}
                >
                  <ChevronLeft size={15} />
                  <span>{t('Previous', 'السابق')}</span>
                </button>

                <div className="ob-page-numbers">
                  {pageItems.map((item, idx) =>
                    item === 'ellipsis' ? (
                      <span key={`el-${idx}`} className="au-page-ellipsis">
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
                  aria-label={t('Next page', 'الصفحة التالية')}
                >
                  <span>{t('Next', 'التالي')}</span>
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Agency Modals: Edit Permissions, Copy Settings, Create Template */}
      <EditAgencyPermissionsModal
        user={editingPermissionsUser}
        onClose={() => setEditingPermissionsUser(null)}
        templates={agencyTemplates}
        agencyUsers={invites}
        permissionsMap={agencyPermissionsMap}
        ar={ar}
        onSave={async ({
          user,
          permissions,
          templateId,
          copiedFromUserId,
          copiedFromName,
        }) => {
          await saveAgencyUserPermissions({
            userId: user.id,
            tenantId: user.tenantId,
            name: user.name || user.email.split('@')[0],
            email: user.email,
            permissions,
            templateId,
            copiedFromUserId,
            copiedFromName,
            actorId: identity.uid,
          });
          showToast.success(
            t(
              `Permissions updated for ${user.name || user.email}`,
              `تم تحديث صلاحيات ${user.name || user.email}`,
            ),
          );
        }}
      />

      <CopyAgencySettingsModal
        open={copySettingsOpen}
        initialSourceUser={copySettingsSourceUser}
        agencyUsers={invites}
        permissionsMap={agencyPermissionsMap}
        ar={ar}
        onClose={() => {
          setCopySettingsOpen(false);
          setCopySettingsSourceUser(null);
        }}
        onApplyToTargets={async (source, targets, permissions) => {
          await Promise.all(
            targets.map((target) =>
              saveAgencyUserPermissions({
                userId: target.id,
                tenantId: target.tenantId,
                name: target.name || target.email.split('@')[0],
                email: target.email,
                permissions,
                copiedFromUserId: source.id,
                copiedFromName: source.name || source.email,
                actorId: identity.uid,
              }),
            ),
          );
          showToast.success(
            t(
              `Copied permission settings from ${source.name || source.email} to ${targets.length} Agency account(s).`,
              `تم نسخ إعدادات الصلاحيات من ${source.name || source.email} إلى ${targets.length} حساب وكالة.`,
            ),
          );
        }}
        onCreateNewWithCopiedPermissions={(source, permissions) => {
          openCreateModal({
            initialRole: 'AGENCY',
            permissions,
            copiedFromId: source.id,
            copiedFromName: source.name || source.email,
          });
        }}
      />

      <CreateAgencyTemplateModal
        open={templateModalOpen}
        editingTemplate={editingTemplate}
        templates={agencyTemplates}
        agencyUsers={invites}
        permissionsMap={agencyPermissionsMap}
        adminUid={identity.uid || ''}
        isSuperAdmin={identity.role === 'SUPER_ADMIN'}
        ar={ar}
        onClose={() => {
          setTemplateModalOpen(false);
          setEditingTemplate(null);
        }}
        onSaveTemplate={async ({
          id,
          builtIn,
          name,
          description,
          features,
          imageUrl,
          active,
          creationMode,
          illustration,
          permissions,
        }) => {
          await saveCustomAgencyTemplate({
            id,
            builtIn,
            ownerId: templatesOwnerKey,
            name,
            description,
            features,
            imageUrl,
            active,
            creationMode,
            illustration,
            permissions,
          });
          showToast.success(
            id
              ? t('Account template updated', 'تم تحديث قالب الحساب')
              : t('Account template saved', 'تم حفظ قالب الحساب بنجاح'),
          );
        }}
      />

      {/* Edit Sub-Admin Dashboard Permissions Modal */}
      <EditAdminPermissionsModal
        user={editingAdminPermissionsUser}
        permissionsMap={adminPermissionsMap}
        onClose={() => setEditingAdminPermissionsUser(null)}
        onSave={async ({ user, permissions }) => {
          await saveAdminUserPermissions({
            userId: user.id,
            tenantId: user.tenantId,
            name: user.name || user.email.split('@')[0],
            email: user.email,
            permissions,
            ownerId: identity.uid,
            actorId: identity.uid,
          });
          showToast.success(
            t(
              `Admin permissions updated for ${user.name || user.email}`,
              `تم تحديث صلاحيات الأدمن للحساب ${user.name || user.email}`,
            ),
          );
        }}
      />

      {/* Create / Edit Registration Page Link Modal */}
      <RegistrationLinkModal
        open={regLinkModalOpen}
        editingLink={editingRegLink}
        templates={agencyTemplates}
        agencyUsers={invites}
        agencyPermissionsMap={agencyPermissionsMap}
        isFreePlanEnabled={isFreePlanEnabled}
        freePlanName={freePlanName}
        availablePlans={plans.filter((p) => p.kind === 'plan' && p.status === 'active')}
        defaultTrialDays={trialDoc?.durationDays ?? 14}
        defaultTrialCredits={trialDoc?.aiCredits ?? trialDoc?.credits ?? 100}
        adminWalletCredits={adminOwnWallet?.balance ?? null}
        isPlatformOwner={identity.role === 'SUPER_ADMIN'}
        isOfficialAffiliateOwner={isOfficialAffiliateOwner}
        onClose={() => {
          setRegLinkModalOpen(false);
          setEditingRegLink(null);
        }}
        onSave={async (values) => {
          if (!registrationOwnerId) return;
          await saveAdminRegistrationLink({
            ...values,
            ownerId: registrationOwnerId,
            ownerName: currentUser?.name || 'Admin',
            brandName: adminBrandName,
            brandLogoUrl: adminBrandLogoUrl,
          });
          showToast.success(
            values.id
              ? t4(uiLang, {
                  en: 'Registration link updated successfully',
                  ar: 'تم تحديث رابط صفحة التسجيل بنجاح',
                  nl: 'Registratielink bijgewerkt',
                  de: 'Registrierungslink erfolgreich aktualisiert',
                })
              : t4(uiLang, {
                  en: 'Registration link created successfully',
                  ar: 'تم إنشاء رابط صفحة التسجيل بنجاح',
                  nl: 'Registratielink aangemaakt',
                  de: 'Registrierungslink erfolgreich erstellt',
                }),
          );
        }}
      />

      {/* Add / Invite Sub-Account Modal */}
      <dialog
        ref={dialog}
        className={`ob-dialog ${(isAgency || isAdminRole) && !sent ? 'au-dialog-agency' : ''}`}
        dir={dir}
        onCancel={() => {
          setOpen(false);
          setSent(null);
          setError('');
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            setOpen(false);
            setSent(null);
            setError('');
          }
        }}
      >
        <button
          type="button"
          className="ob-close ob-icon"
          aria-label={t('Close invitation', 'إغلاق الدعوة')}
          onClick={() => {
            setOpen(false);
            setSent(null);
            setError('');
          }}
        >
          <X size={19} />
        </button>

        {sent ? (
          <div>
            <div className="au-sent-head">
              <span className="ob-orb success au-sent-orb">
                <Check size={20} strokeWidth={2.5} />
              </span>
              <div>
                <h2>
                  {t(
                    'Sub-Account Provisioned & Ready',
                    'تم إنشاء الحساب الفرعي بنجاح',
                  )}
                </h2>
                <p>
                  {t(
                    'The user profile is ready for activation and password setup.',
                    'ملف المستخدم جاهز للتفعيل وتعيين كلمة المرور.',
                  )}
                </p>
              </div>
            </div>

            <div
              className={`au-scenario-banner ${
                isFreePlanEnabled && sent.applyFreePlan !== false
                  ? 'is-free'
                  : 'is-paid'
              }`}
            >
              {isFreePlanEnabled && sent.applyFreePlan !== false ? (
                <Sparkles size={15} />
              ) : (
                <AlertCircle size={15} />
              )}
              <span>
                {isFreePlanEnabled && sent.applyFreePlan !== false
                  ? t(
                      `Scenario A Active: Enrolled into Free Plan ("${freePlanName || 'Free Tier'}") automatically upon activation.`,
                      `السيناريو أ مفعّل: سيتم إدراجه تلقائياً في الخطة المجانية ("${freePlanName || 'الخطة المجانية'}") عند التفعيل.`,
                    )
                  : t(
                      'Scenario B Active: Mandatory subscription flow. User will select a paid plan on initial sign-in.',
                      'السيناريو ب مفعّل: مسار اشتراك إلزامي. سيُطلب من المستخدم اختيار خطة مدفوعة عند تسجيل الدخول.',
                    )}
              </span>
            </div>

            <div className="au-sent-user-card">
              <div className="au-sent-user-main">
                <span
                  className="ob-avatar"
                  style={{
                    ...getAccountAvatarStyle(sent.email),
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  {getAccountInitials(sent.name || sent.email)}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div dir="ltr" className="au-sent-email">
                    {sent.email}
                  </div>
                  <div className="au-sent-role">
                    {sent.role === 'ADMIN'
                      ? t('Platform Administrator', 'مسؤول المنصة')
                      : t('Sub-Account Member', 'عضو حساب فرعي')}
                  </div>
                </div>
              </div>

              <span
                className={`au-status-pill ${
                  sentStatus === 'Active'
                    ? 'is-active'
                    : sentStatus === 'Pending'
                      ? 'is-pending'
                      : 'is-inactive'
                }`}
              >
                <i />
                {t('Status:', 'الحالة:')} {statusName(sentStatus)}
              </span>
            </div>

            <div className="au-link-box-wrap">
              <label className="au-link-label">
                {t(
                  'Direct Activation / Password Setup Link',
                  'رابط التفعيل وإعداد كلمة المرور المباشر',
                )}
              </label>
              <div className="au-link-input-row">
                <input
                  dir="ltr"
                  readOnly
                  value={setupLink}
                  placeholder={t(
                    'Preparing secure activation link…',
                    'جارٍ إعداد رابط التفعيل الآمن…',
                  )}
                  onFocus={(e) => e.target.select()}
                />
                <button
                  type="button"
                  className={`au-copy-inline-btn ${copiedLink ? 'is-copied' : ''}`}
                  onClick={async () => {
                    await copy(sent.id, sent.email);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2200);
                  }}
                >
                  {copiedLink ? <Check size={14} /> : <Copy size={14} />}
                  <span>
                    {copiedLink ? t('Copied!', 'تم النسخ!') : t('Copy', 'نسخ')}
                  </span>
                </button>
              </div>
            </div>

            {(sentStatus === 'Pending' || (emailDelivery.id === sent.id && emailDelivery.status !== 'idle')) && (() => {
              const delivery = emailDelivery.id === sent.id ? emailDelivery : { id: sent.id, status: 'idle' as const };
              return (
                <div
                  className={`au-email-delivery is-${delivery.status}`}
                  role={delivery.status === 'failed' ? 'alert' : 'status'}
                  aria-live="polite"
                >
                  <span className="au-email-delivery-icon" aria-hidden="true">
                    {delivery.status === 'sending' ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : delivery.status === 'sent' ? (
                      <Check size={15} strokeWidth={2.5} />
                    ) : delivery.status === 'failed' ? (
                      <AlertTriangle size={15} />
                    ) : (
                      <Mail size={15} />
                    )}
                  </span>
                  <span className="au-email-delivery-copy">
                    <b>
                      {delivery.status === 'sending'
                        ? t('Sending activation email…', 'جارٍ إرسال رسالة التفعيل…')
                        : delivery.status === 'sent'
                          ? t('Activation email sent', 'تم إرسال رسالة التفعيل')
                          : delivery.status === 'failed'
                            ? t('Activation email was not sent', 'لم يتم إرسال رسالة التفعيل')
                            : t('Activation email', 'رسالة التفعيل')}
                    </b>
                    <small>
                      {delivery.status === 'sent' ? (
                        <>
                          <span dir="ltr">{sent.email}</span>
                          {delivery.channel === 'firebase' &&
                            ` · ${t('delivered as a secure password-setup email', 'أُرسلت كرسالة آمنة لتعيين كلمة المرور')}`}
                        </>
                      ) : delivery.status === 'failed' ? (
                        `${delivery.error || ''} ${t('Copy the link above to share it manually, or try again.', 'انسخ الرابط أعلاه لمشاركته يدويًا، أو أعد المحاولة.')}`
                      ) : delivery.status === 'sending' ? (
                        <span dir="ltr">{sent.email}</span>
                      ) : (
                        t('Send the activation link to the user by email.', 'أرسل رابط التفعيل إلى المستخدم عبر البريد الإلكتروني.')
                      )}
                    </small>
                  </span>
                  {delivery.status !== 'sending' && sentStatus === 'Pending' && (
                    <button
                      type="button"
                      className="au-email-delivery-action"
                      onClick={() => void resendActivationEmail(sent)}
                    >
                      <Mail size={13} />
                      {delivery.status === 'idle'
                        ? t('Send email', 'إرسال البريد')
                        : delivery.status === 'failed'
                          ? t('Try again', 'إعادة المحاولة')
                          : t('Resend', 'إعادة الإرسال')}
                    </button>
                  )}
                </div>
              );
            })()}

            <div className="au-sent-actions-grid">
              <InvitationLink
                className="ob-secondary au-sent-btn"
                userId={sent.id}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('Preview setup', 'معاينة التفعيل')}
                <ArrowUpRight size={15} />
              </InvitationLink>

              <button
                type="button"
                className="ob-primary au-sent-btn"
                onClick={() => {
                  setOpen(false);
                  setSent(null);
                  setError('');
                  setCopiedLink(false);
                }}
              >
                {t('Done', 'تم')}
              </button>
            </div>

            <p className="ob-demo-note">
              {t(
                'When the user sets their password and logs in, their status automatically transitions from Pending to Active.',
                'عندما يقوم المستخدم بإعداد كلمة المرور وتسجيل الدخول، ستتغير حالته تلقائياً من قيد الانتظار إلى نشط.',
              )}
            </p>
          </div>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              const form = e.currentTarget;
              const data = new FormData(form);
              const name = String(data.get('name') || '').trim();
              const email = String(data.get('email') || '')
                .trim()
                .toLowerCase();
              const currentAdminEmail = String(currentUser?.email || '')
                .trim()
                .toLowerCase();
              if (
                (currentAdminEmail && currentAdminEmail === email) ||
                invites.some(
                  (i) => String(i.email || '').trim().toLowerCase() === email,
                )
              ) {
                setError(
                  isAgency || (currentAdminEmail && currentAdminEmail === email)
                    ? t(
                        'This email already has an account.',
                        'هذا البريد مسجل بحساب بالفعل.',
                      )
                    : t(
                        'This email already has an invitation. Use its existing activation link.',
                        'توجد دعوة لهذا البريد. استخدم رابط التفعيل الحالي.',
                      ),
                );
                return;
              }
              const password = String(data.get('password') || '');
              if (isAgency) {
                if (password.length < 8 || password.length > 128) {
                  setError(
                    t(
                      'Use a password between 8 and 128 characters.',
                      'استخدم كلمة مرور من 8 إلى 128 حرفاً.',
                    ),
                  );
                  return;
                }
                if (password !== String(data.get('confirmPassword') || '')) {
                  setError(
                    t(
                      'The passwords do not match.',
                      'كلمتا المرور غير متطابقتين.',
                    ),
                  );
                  return;
                }
              }
              const shouldApplyFreePlan = isFreePlanEnabled && applyFreePlan;
              const invite: Invite = {
                id: crypto.randomUUID(),
                name: name || email.split('@')[0],
                email,
                role: role as Invite['role'],
                status: 'Pending',
                created: new Date().toISOString(),
                mfa: false,
                applyFreePlan: shouldApplyFreePlan,
              };
              setBusy(true);
              try {
                if (isAgency) {
                  const agencyRes = await manageAccount('create', {
                    email,
                    name: invite.name,
                    role: 'USER',
                    accountType: 'agency',
                    password,
                    language: ar ? 'ar' : 'en',
                  });
                  let savedTemplateId = agencyCreateTemplateId;
                  if (
                    saveAsTemplateOnCreate &&
                    newTemplateNameOnCreate.trim()
                  ) {
                    const tpl = await saveCustomAgencyTemplate({
                      ownerId: templatesOwnerKey,
                      name: newTemplateNameOnCreate.trim(),
                      permissions: agencyCreatePermissions,
                    });
                    savedTemplateId = tpl.id;
                  }
                  if (agencyRes?.id) {
                    await saveAgencyUserPermissions({
                      userId: agencyRes.id,
                      tenantId:
                        agencyRes.tenantId || `workspace-${agencyRes.id}`,
                      name: invite.name || email.split('@')[0],
                      email,
                      permissions: agencyCreatePermissions,
                      templateId: savedTemplateId,
                      copiedFromUserId: agencyCopiedFromId,
                      copiedFromName: agencyCopiedFromName,
                      actorId: identity.uid,
                    });
                  }
                  form.reset();
                  setRole('USER');
                  setError('');
                  setOpen(false);
                  showToast.success(
                    t(
                      'Agency user account created and active with selected dashboard permissions.',
                      'تم إنشاء حساب مستخدم الوكالة وتفعيله بالصلاحيات المحددة.',
                    ),
                  );
                  return;
                }
                const result = await manageAccount('create', {
                  email,
                  name: invite.name,
                  role,
                  applyFreePlan: isAdminRole ? false : shouldApplyFreePlan,
                  ...(isAdminRole
                    ? { adminPermissions: adminCreatePermissions }
                    : {}),
                });
                const createdId = result?.id || invite.id;
                if (isAdminRole && createdId) {
                  await saveAdminUserPermissions({
                    userId: createdId,
                    tenantId: result?.tenantId || `workspace-${createdId}`,
                    name: invite.name || email.split('@')[0],
                    email,
                    permissions: adminCreatePermissions,
                    ownerId: identity.uid,
                    actorId: identity.uid,
                  });
                }
                setSent({
                  ...invite,
                  id: createdId,
                  status: result?.status || 'Pending',
                  tenantId: result?.tenantId,
                  ...(isAdminRole
                    ? { adminPermissions: adminCreatePermissions }
                    : {}),
                });
                form.reset();
                if (result?.alreadyExists) {
                  showToast.info(
                    t(
                      'This email already has an account. It was set to Pending and a password reset email was sent — the user must finish activation from that email.',
                      'هذا البريد مسجل مسبقًا. تم تعيين حالته إلى قيد الانتظار وإرسال رسالة لإعادة تعيين كلمة المرور — يجب على المستخدم إكمال التفعيل من خلالها.',
                    ),
                  );
                } else {
                  // Report the real delivery outcome; never claim the email went out when it did not.
                  setEmailDelivery({ id: createdId, status: 'sending' });
                  const delivery = await deliverActivationEmail({
                    id: createdId,
                    email,
                    platformSent: result?.emailSent,
                    platformError: result?.emailError,
                  });
                  setEmailDelivery({
                    id: createdId,
                    status: delivery.sent ? 'sent' : 'failed',
                    channel: delivery.channel,
                    error: delivery.error,
                  });
                  reportActivationEmail(email, delivery);
                }
              } catch (err) {
                setError(backendError(err));
                showToast.error(backendError(err));
                return;
              } finally {
                setBusy(false);
              }
            }}
          >
            <span className="ob-orb">
              <Mail />
            </span>
            <h2>
              {isAgency
                ? t('Create Agency user', 'إنشاء مستخدم وكالة')
                : isAdminRole
                  ? t('Invite Admin Account', 'إنشاء حساب مسؤول')
                  : t('Invite Sub-Account', 'دعوة حساب فرعي')}
            </h2>
            <p>
              {isAgency
                ? t(
                    'Create a ready-to-use workspace with tailored dashboard tab permissions. Paid usage draws from your plan credits and communication wallet.',
                    'أنشئ مساحة عمل جاهزة مع تحديد صلاحيات تبويبات لوحة التحكم. يُخصم الاستخدام المدفوع من رصيد باقتك ومحفظة الاتصالات.',
                  )
                : isAdminRole
                  ? t(
                      'Configure the exact Admin Dashboard sections and settings granted to this administrator. They will receive a personal activation link.',
                      'حدد صلاحيات وأقسام لوحة تحكم الأدمن المسموح بها لهذا المسؤول، وسيحصل على رابط تفعيل شخصي لإعداد كلمة المرور.',
                    )
                  : t(
                      'They’ll get a personal activation link and a guided workspace setup.',
                      'سيحصل المستخدم على رابط تفعيل شخصي وخطوات لإعداد المساحة.',
                    )}
            </p>

            {!isAgency &&
              !isAdminRole &&
              (isFreePlanEnabled && applyFreePlan ? (
                <div className="au-scenario-banner is-free">
                  <Sparkles size={16} />
                  <div>
                    <b>
                      {t(
                        'Scenario A: Free Plan Auto-Assignment Enabled',
                        'السيناريو أ: التعيين التلقائي للخطة المجانية مفعّل',
                      )}
                    </b>
                    <span>
                      {t(
                        `Your workspace has an active Free Plan ("${freePlanName || 'Free Plan'}"). Upon activation, this sub-account will automatically be enrolled and granted immediate dashboard access.`,
                        `تحتوي مساحة عملك على خطة مجانية نشطة ("${freePlanName || 'الخطة المجانية'}"). عند التفعيل، سيتم إدراج هذا الحساب الفرعي تلقائياً ومنحه وصولاً فورياً للوحة التحكم.`,
                      )}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="au-scenario-banner is-paid">
                  <AlertCircle size={16} />
                  <div>
                    <b>
                      {t(
                        'Scenario B: Mandatory Plan Selection & Checkout',
                        'السيناريو ب: اختيار ودفع اشتراك إلزامي',
                      )}
                    </b>
                    <span>
                      {isFreePlanEnabled
                        ? t(
                            'Free Plan auto-assignment is turned off for this member. Upon login, they will be directed to select and subscribe to a paid plan before unlocking dashboard features.',
                            'تم إيقاف التعيين التلقائي للخطة المجانية لهذا العضو. عند تسجيل الدخول، سيُطلب منه اختيار خطة مدفوعة والاشتراك بها قبل فتح أدوات لوحة التحكم.',
                          )
                        : t(
                            'No Free Plan is enabled for your workspace. This invited sub-account will be directed into a mandatory plan subscription flow upon login.',
                            'لا توجد خطة مجانية مفعلة لمساحة عملك. سيتم توجيه الحساب الفرعي المدعو لمسار اشتراك إلزامي عند تسجيل الدخول.',
                          )}
                    </span>
                    {!isFreePlanEnabled && (
                      <div style={{ marginTop: 5 }}>
                        <Link to="/admin/plans" className="au-inline-link">
                          {t(
                            'Configure Free Plan in Plans Management →',
                            'إعداد خطة مجانية في إدارة الخطط ←',
                          )}
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              ))}

            <div className={isAgency || isAdminRole ? 'au-form-two-col' : undefined}>
              <label className="ob-field">
                {t('Full name', 'الاسم الكامل')}
                <input
                  name="name"
                  defaultValue=""
                  autoComplete="off"
                  placeholder={t('Enter full name', 'أدخل الاسم الكامل')}
                  maxLength={80}
                  required={isAgency || isAdminRole}
                />
              </label>
              <label className="ob-field">
                {t('Work email', 'بريد العمل')}
                <input
                  autoFocus
                  name="email"
                  defaultValue=""
                  autoComplete="off"
                  required
                  type="email"
                  dir="ltr"
                  placeholder={t('name@company.com', 'name@company.com')}
                />
              </label>
            </div>

            <label className="ob-field">
              {t('Initial role', 'الدور الأولي')}
              <Combobox
                name="role"
                label={t('Initial role', 'الدور الأولي')}
                value={role}
                options={createRoles}
                dir={dir}
                onChange={(value) => {
                  setRole(value);
                  setError('');
                }}
                portal={false}
              />
            </label>

            {!isAgency && !isAdminRole && (
              <div className="au-freeplan-switch-card">
                <div style={{ minWidth: 0 }}>
                  <b>
                    {t(
                      'Apply Free Plan to this member',
                      'تطبيق الخطة المجانية على هذا العضو',
                    )}
                  </b>
                  <span>
                    {applyFreePlan && isFreePlanEnabled
                      ? t(
                          `Auto-enroll in "${freePlanName || 'Free trial'}" upon activation`,
                          `إدراج تلقائي في "${freePlanName || 'الخطة المجانية'}" عند التفعيل`,
                        )
                      : t(
                          'Require member to choose a paid plan on sign-in',
                          'مطلوب من العضو اختيار خطة مدفوعة عند تسجيل الدخول',
                        )}
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={applyFreePlan && isFreePlanEnabled}
                  aria-label={t(
                    'Apply Free Plan to this member',
                    'تطبيق الخطة المجانية على هذا العضو',
                  )}
                  disabled={!isFreePlanEnabled}
                  onClick={() => setApplyFreePlan((v) => !v)}
                  className={`ob-toggle ${applyFreePlan && isFreePlanEnabled ? 'on' : ''}`}
                >
                  <span />
                </button>
              </div>
            )}

            {isAdminRole && (
              <AdminPermissionsSelector
                permissions={adminCreatePermissions}
                onChange={setAdminCreatePermissions}
              />
            )}

            {isAgency && (
              <>
                <div className="au-form-two-col">
                  <label className="ob-field">
                    {t('Password', 'كلمة المرور')}
                    <div className="ob-password" dir="ltr">
                      <input
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        maxLength={128}
                        autoComplete="new-password"
                        dir="ltr"
                        placeholder={t(
                          'At least 8 characters',
                          '8 أحرف على الأقل',
                        )}
                      />
                      <button
                        type="button"
                        className="ob-icon"
                        aria-label={t(
                          showPassword ? 'Hide password' : 'Show password',
                          showPassword
                            ? 'إخفاء كلمة المرور'
                            : 'إظهار كلمة المرور',
                        )}
                        onClick={() => setShowPassword((v) => !v)}
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </label>
                  <label className="ob-field">
                    {t('Confirm password', 'تأكيد كلمة المرور')}
                    <div className="ob-password" dir="ltr">
                      <input
                        name="confirmPassword"
                        type={showConfirmPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        maxLength={128}
                        autoComplete="new-password"
                        dir="ltr"
                      />
                      <button
                        type="button"
                        className="ob-icon"
                        aria-label={t(
                          showConfirmPassword
                            ? 'Hide password'
                            : 'Show password',
                          showConfirmPassword
                            ? 'إخفاء كلمة المرور'
                            : 'إظهار كلمة المرور',
                        )}
                        onClick={() => setShowConfirmPassword((v) => !v)}
                      >
                        {showConfirmPassword ? (
                          <EyeOff size={16} />
                        ) : (
                          <Eye size={16} />
                        )}
                      </button>
                    </div>
                  </label>
                </div>

                {/* Dashboard Tabs Permissions Selector for Agency Users */}
                <AgencyPermissionsSelector
                  permissions={agencyCreatePermissions}
                  onChange={setAgencyCreatePermissions}
                  templates={agencyTemplates}
                  agencyUsers={invites}
                  permissionsMap={agencyPermissionsMap}
                  selectedTemplateId={agencyCreateTemplateId}
                  onSelectTemplateId={setAgencyCreateTemplateId}
                  copiedFromUserId={agencyCopiedFromId}
                  onSelectCopiedUser={(uid, uname) => {
                    setAgencyCopiedFromId(uid);
                    setAgencyCopiedFromName(uname);
                  }}
                  portalDropdowns={false}
                  ar={ar}
                />

                {/* Optional: Save current selection as reusable Account Template */}
                <div className="au-save-tpl-inline">
                  <label className="au-save-tpl-toggle">
                    <input
                      type="checkbox"
                      checked={saveAsTemplateOnCreate}
                      onChange={(e) =>
                        setSaveAsTemplateOnCreate(e.target.checked)
                      }
                    />
                    <span>
                      {t(
                        'Also save these permissions as an Account Template',
                        'حفظ هذه الصلاحيات أيضاً كقالب في قوالب الحسابات',
                      )}
                    </span>
                  </label>
                  {saveAsTemplateOnCreate && (
                    <input
                      type="text"
                      className="au-save-tpl-input"
                      maxLength={80}
                      value={newTemplateNameOnCreate}
                      onChange={(e) =>
                        setNewTemplateNameOnCreate(e.target.value)
                      }
                      placeholder={t(
                        'Template name (e.g. Clinic Starter)…',
                        'اسم القالب (مثال: باقة العيادات)…',
                      )}
                    />
                  )}
                </div>
              </>
            )}

            <div className="ob-callout">
              <ShieldCheck size={18} />
              <span>
                {isAgency
                  ? t(
                      'The account is active immediately — no invitation or activation link. Only the selected dashboard tabs above will appear in its workspace.',
                      'يُفعَّل الحساب فوراً بدون دعوة أو رابط تفعيل، وستظهر له فقط تبويبات لوحة التحكم المحددة أعلاه.',
                    )
                  : t(
                      'Account activation includes email confirmation, password setup, and optional MFA.',
                      'يشمل التفعيل تأكيد البريد وإعداد كلمة المرور وخيار المصادقة متعددة العوامل.',
                    )}
              </span>
            </div>

            {error && (
              <p className="ob-error" role="alert">
                {error}
              </p>
            )}

            <button
              className="ob-primary ob-full"
              type="submit"
              disabled={busy}
            >
              {isAgency ? <UserCheck size={16} /> : <Mail size={16} />}
              {isAgency
                ? t('Create Agency user account', 'إنشاء حساب مستخدم الوكالة')
                : t(
                    'Send invite & activation link',
                    'إرسال دعوة ورابط التفعيل',
                  )}
            </button>
          </form>
        )}
      </dialog>

      {/* Delete User Confirmation Dialog */}
      <dialog
        ref={deleteDialog}
        className="ob-dialog ob-confirm-dialog"
        dir={dir}
        onCancel={() => setDeletingUser(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setDeletingUser(null);
        }}
      >
        <button
          type="button"
          className="ob-close ob-icon"
          aria-label={t('Close dialog', 'إغلاق النافذة')}
          onClick={() => setDeletingUser(null)}
        >
          <X size={18} />
        </button>
        <div className="ob-confirm-body">
          <span className="ob-orb danger">
            <AlertTriangle size={22} />
          </span>
          <h2>{t('Delete user account?', 'هل أنت متأكد من حذف الحساب؟')}</h2>
          <p>
            {t(
              `Are you sure you want to delete ${deletingUser?.name || deletingUser?.email}? This action will immediately revoke their workspace access and cannot be undone.`,
              `هل أنت متأكد من حذف حساب ${deletingUser?.name || deletingUser?.email}؟ سيؤدي هذا الإجراء إلى إلغاء صلاحيات الوصول فوراً ولا يمكن التراجع عنه.`,
            )}
          </p>
          <div className="ob-confirm-actions">
            <button
              type="button"
              className="ob-secondary"
              onClick={() => setDeletingUser(null)}
            >
              {t('Cancel', 'إلغاء')}
            </button>
            <button type="button" className="ob-danger" onClick={confirmDelete}>
              <Trash2 size={15} />
              {t('Delete user', 'حذف المستخدم')}
            </button>
          </div>
        </div>
      </dialog>
    </section>
  );
}
