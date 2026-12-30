import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowDownToLine,
  ArrowUpDown,
  Ban,
  BarChart3,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  CreditCard,
  DollarSign,
  ExternalLink,
  Eye,
  Handshake,
  LoaderCircle,
  Percent,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { translateText as t } from '../../i18n/display';
import { backendError } from '../../backend/firebase';
import { useAdminUsers } from '../../backend/adminUsers';
import type { RootState } from '../../store';
import { showToast } from '../../utils/toast';
import { exportCsv } from './adminData';
import {
  AFFILIATE_NICHES,
  ALL_PAYOUT_METHODS,
  approveAffiliateApplication,
  buildReferralLink,
  computeMaturityInfo,
  decideAffiliateCommission,
  effectiveAffiliateCommissionType,
  effectiveAffiliateQualificationDays,
  effectiveAffiliateRate,
  getAffiliatePayoutMethodLabel,
  isOfficialAffiliateAdminUser,
  rejectAffiliateApplication,
  saveAffiliateProgramSettings,
  setAffiliateAccountStatus,
  setAffiliateNotifications,
  syncMaturedAffiliateCommissions,
  updateAffiliateCommissionConfig,
  useSuperAdminAffiliatesData,
  type AffiliateCommissionOverrideType,
  type AffiliateCommissionRecord,
  type AffiliatePayoutMethod,
  type AffiliateRecord,
  type AffiliateStatus,
} from '../../backend/affiliates';
import {
  AffiliateActionMenu,
  type AffiliateActionMenuItem,
} from '../affiliate/AffiliateActionMenu';
import {
  AffiliateConversionFunnel,
  AffiliateLeaderboardChart,
  AffiliateTimeSeriesChart,
  formatUsd,
} from '../affiliate/AffiliateCharts';
import { AffiliatePayoutCheckoutModal } from '../affiliate/AffiliatePayoutCheckoutModal';
import { AffiliateSelect } from '../affiliate/AffiliateSelect';
import '../affiliate/affiliate.css';
import './affiliate-management.css';

type SuperAdminAffiliateTab = 'overview' | 'directory' | 'ledger' | 'settings';
type DirectorySortKey = 'newest' | 'revenue' | 'conversions' | 'signups';

function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'UP';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] || ''}${parts[parts.length - 1]![0] || ''}`.toUpperCase();
}

function computeActualActiveDays(input: {
  activatedAt?: string;
  maturesAt?: string;
  qualificationDays?: number;
  fallbackDays: number;
}) {
  // Intentionally omit `status` so we always reflect true calendar elapsed days vs qualification window.
  const info = computeMaturityInfo({
    activatedAt: input.activatedAt,
    maturesAt: input.maturesAt,
    qualificationDays: input.qualificationDays,
    fallbackDays: input.fallbackDays,
  });
  const startMs = input.activatedAt ? Date.parse(input.activatedAt) : NaN;
  const activeDays = Number.isNaN(startMs)
    ? info.elapsedDays
    : Math.max(0, Math.floor((Date.now() - startMs) / 86_400_000));
  return { ...info, activeDays };
}

function statusLabel(status: string): string {
  switch (status) {
    case 'active':
      return 'Active';
    case 'maturing':
      return 'Maturing';
    case 'pending':
      return 'Pending';
    case 'rejected':
      return 'Rejected';
    case 'suspended':
      return 'Suspended';
    case 'approved':
      return 'Eligible';
    case 'paid':
      return 'Paid';
    case 'reversed':
      return 'Reversed';
    case 'active_paid':
      return 'Active Paid';
    case 'trial':
      return 'Trial';
    case 'churned':
      return 'Churned';
    default:
      return status;
  }
}

function payoutMethodLabel(id: string): string {
  return getAffiliatePayoutMethodLabel(id);
}

function nicheLabel(id: string): string {
  return AFFILIATE_NICHES.find(n => n.id === id)?.label || id;
}

const DIRECTORY_SORT_OPTIONS = [
  { value: 'newest', label: 'Sort: Newest First' },
  { value: 'revenue', label: 'Sort: Highest Revenue' },
  { value: 'conversions', label: 'Sort: Most Conversions' },
  { value: 'signups', label: 'Sort: Most Referred Admins' },
] as const;

const COMMISSION_TYPE_OPTIONS = [
  { value: 'recurring', label: 'Recurring (Every Paid Subscription Renewal)' },
  { value: 'first_payment', label: 'First Paid Subscription Only' },
] as const;

export const SuperAdminAffiliatesPage: React.FC = () => {
  const reducedMotion = useReducedMotion();
  const role = useSelector((s: RootState) => s.auth.role);
  const user = useSelector((s: RootState) => s.auth.user);
  const impersonation = useSelector((s: RootState) => s.auth.impersonation);
  const isOfficialAffiliateOwner = isOfficialAffiliateAdminUser(role, user?.email, impersonation);
  const deniedToastSentRef = useRef(false);
  useEffect(() => {
    if (!isOfficialAffiliateOwner && !deniedToastSentRef.current) {
      deniedToastSentRef.current = true;
      showToast.error(t('Access restricted: You do not have permission to view that section.'));
    }
  }, [isOfficialAffiliateOwner]);
  const { affiliates, referrals, commissions, payouts, clicks, settings, loading, error, retry } =
    useSuperAdminAffiliatesData(isOfficialAffiliateOwner);
  const { invites: ownedUsers } = useAdminUsers();

  const [activeTab, setActiveTab] = useState<SuperAdminAffiliateTab>('overview');

  // Directory filters
  const [dirStatus, setDirStatus] = useState<'all' | AffiliateStatus>('all');
  const [dirSearch, setDirSearch] = useState('');
  const [dirSort, setDirSort] = useState<DirectorySortKey>('newest');
  const [expandedAffIds, setExpandedAffIds] = useState<Record<string, boolean>>({});

  // Ledger filters
  const [ledgerStatus, setLedgerStatus] = useState<'all' | 'maturing' | 'pending' | 'approved' | 'paid' | 'reversed'>('all');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [syncingMatured, setSyncingMatured] = useState(false);

  // Active modals / slide-over drawer
  const [selectedAffiliateId, setSelectedAffiliateId] = useState<string | null>(null);
  const [editCommissionAff, setEditCommissionAff] = useState<AffiliateRecord | null>(null);
  const [commRateInput, setCommRateInput] = useState<string>('');
  const [commInheritRate, setCommInheritRate] = useState<boolean>(true);
  const [commTypeInput, setCommTypeInput] = useState<AffiliateCommissionOverrideType>('inherit');
  const [commQualDaysInput, setCommQualDaysInput] = useState<string>('');
  const [commInheritQualDays, setCommInheritQualDays] = useState<boolean>(true);

  const [rejectModalAff, setRejectModalAff] = useState<AffiliateRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [checkoutPayoutState, setCheckoutPayoutState] = useState<{
    affiliate: AffiliateRecord;
    commissions: AffiliateCommissionRecord[];
  } | null>(null);

  const [reverseModalComm, setReverseModalComm] = useState<AffiliateCommissionRecord | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const [busyActionId, setBusyActionId] = useState<string>('');

  // Program settings form draft
  const [draftRate, setDraftRate] = useState<number>(settings.defaultCommissionRate);
  const [draftType, setDraftType] = useState<'recurring' | 'first_payment'>(settings.commissionType);
  const [draftWindow, setDraftWindow] = useState<number>(settings.attributionWindowDays);
  const [draftQualDays, setDraftQualDays] = useState<number>(settings.qualificationDays);
  const [draftMinPayout, setDraftMinPayout] = useState<number>(settings.minPayoutThreshold);
  const [draftAutoApprove, setDraftAutoApprove] = useState<boolean>(settings.autoApproveCommissions);
  const [draftMaturityNotifications, setDraftMaturityNotifications] = useState<boolean>(settings.maturityNotificationsEnabled);
  const [draftMethods, setDraftMethods] = useState<AffiliatePayoutMethod[]>(settings.payoutMethods);
  const [draftProgramActive, setDraftProgramActive] = useState<boolean>(settings.programActive);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setDraftRate(settings.defaultCommissionRate);
    setDraftType(settings.commissionType);
    setDraftWindow(settings.attributionWindowDays);
    setDraftQualDays(settings.qualificationDays);
    setDraftMinPayout(settings.minPayoutThreshold);
    setDraftAutoApprove(settings.autoApproveCommissions);
    setDraftMaturityNotifications(settings.maturityNotificationsEnabled);
    setDraftMethods(settings.payoutMethods);
    setDraftProgramActive(settings.programActive);
  }, [settings]);

  // Owned account lookup map so the official Admin resolves unmasked referred client names & emails
  const adminAccountMap = useMemo(() => {
    const map = new Map<string, { name: string; email: string }>();
    if (!isOfficialAffiliateOwner) return map;
    for (const acc of ownedUsers) {
      map.set(acc.id, { name: acc.name || acc.email || '', email: acc.email || '' });
    }
    return map;
  }, [isOfficialAffiliateOwner, ownedUsers]);

  const resolveAdminDisplay = useCallback(
    (adminId: string, fallbackName: string, fallbackEmail: string) => {
      const real = adminAccountMap.get(adminId);
      return {
        name: real?.name || fallbackName,
        email: real?.email || fallbackEmail,
      };
    },
    [adminAccountMap],
  );

  // Real KPI Aggregates
  const kpis = useMemo(() => {
    const totalAffiliates = affiliates.length;
    const activeCount = affiliates.filter(a => a.status === 'active').length;
    const pendingCount = affiliates.filter(a => a.status === 'pending').length;
    const totalClicks = affiliates.reduce((s, a) => s + a.totalClicks, 0);
    const totalReferredAdmins = referrals.length;
    const activePaidAdmins = referrals.filter(r => r.paymentsCount > 0 || r.status === 'active_paid').length;

    let grossRevenue = 0;
    let totalCommissions = 0;
    let pendingPayout = 0;
    let paidOut = 0;

    for (const c of commissions) {
      if (c.status === 'reversed') continue;
      grossRevenue += c.grossAmount;
      totalCommissions += c.commissionAmount;
      if (c.status === 'paid') {
        paidOut += c.commissionAmount;
      } else {
        pendingPayout += c.commissionAmount;
      }
    }

    const round = (n: number) => Math.round(n * 100) / 100;
    const g = round(grossRevenue);
    const tc = round(totalCommissions);
    return {
      totalAffiliates,
      activeCount,
      pendingCount,
      totalClicks,
      totalReferredAdmins,
      activePaidAdmins,
      grossRevenue: g,
      totalCommissions: tc,
      pendingPayout: round(pendingPayout),
      paidOut: round(paidOut),
      netPlatformRevenue: round(g - tc),
    };
  }, [affiliates, referrals, commissions]);

  const selectedAffiliate = useMemo(
    () => (selectedAffiliateId ? affiliates.find(a => a.id === selectedAffiliateId) || null : null),
    [affiliates, selectedAffiliateId],
  );

  // Filtered & Sorted Affiliates Directory
  const filteredAffiliates = useMemo(() => {
    const q = dirSearch.trim().toLowerCase();
    const list = affiliates.filter(aff => {
      if (dirStatus !== 'all' && aff.status !== dirStatus) return false;
      if (!q) return true;
      return (
        aff.name.toLowerCase().includes(q) ||
        aff.email.toLowerCase().includes(q) ||
        aff.refCode.toLowerCase().includes(q) ||
        aff.niche.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (dirSort === 'revenue') return b.grossRevenueUsd - a.grossRevenueUsd;
      if (dirSort === 'conversions') return b.paidConversionsCount - a.paidConversionsCount;
      if (dirSort === 'signups') return b.totalSignups - a.totalSignups;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [affiliates, dirStatus, dirSearch, dirSort]);

  // Filtered Commissions Ledger
  const filteredCommissions = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return commissions.filter(c => {
      if (ledgerStatus !== 'all' && c.status !== ledgerStatus) return false;
      if (!q) return true;
      const adminInfo = resolveAdminDisplay(c.adminId, c.adminMaskedName, c.adminMaskedEmail);
      return (
        c.affiliateName.toLowerCase().includes(q) ||
        c.affiliateEmail.toLowerCase().includes(q) ||
        c.refCode.toLowerCase().includes(q) ||
        adminInfo.name.toLowerCase().includes(q) ||
        adminInfo.email.toLowerCase().includes(q) ||
        c.planName.toLowerCase().includes(q) ||
        (c.payoutReference || '').toLowerCase().includes(q)
      );
    });
  }, [commissions, ledgerStatus, ledgerSearch, resolveAdminDisplay]);

  // Actions
  const handleApproveAffiliate = async (aff: AffiliateRecord) => {
    if (busyActionId) return;
    setBusyActionId(aff.id);
    try {
      const res = await approveAffiliateApplication({ affiliateId: aff.id });
      showToast.success(`${t('Partner approved! Referral code')}: ${res.refCode}`);
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setBusyActionId('');
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectModalAff || busyActionId) return;
    setBusyActionId(rejectModalAff.id);
    try {
      await rejectAffiliateApplication({
        affiliateId: rejectModalAff.id,
        reason: rejectReason.trim(),
      });
      showToast.success(t('Affiliate application marked as rejected.'));
      setRejectModalAff(null);
      setRejectReason('');
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setBusyActionId('');
    }
  };

  const handleToggleSuspend = async (aff: AffiliateRecord) => {
    if (busyActionId) return;
    const nextStatus = aff.status === 'active' ? 'suspended' : 'active';
    setBusyActionId(aff.id);
    try {
      await setAffiliateAccountStatus({ affiliateId: aff.id, status: nextStatus });
      showToast.success(
        nextStatus === 'active'
          ? t('Partner account activated.')
          : t('Partner account suspended.'),
      );
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setBusyActionId('');
    }
  };

  const openEditCommissionModal = (aff: AffiliateRecord) => {
    setEditCommissionAff(aff);
    setCommInheritRate(aff.commissionRate === null);
    setCommRateInput(
      aff.commissionRate !== null
        ? String(aff.commissionRate)
        : String(settings.defaultCommissionRate),
    );
    setCommTypeInput(aff.commissionType || 'inherit');
    setCommInheritQualDays(aff.qualificationDays === null);
    setCommQualDaysInput(
      aff.qualificationDays !== null
        ? String(aff.qualificationDays)
        : String(settings.qualificationDays),
    );
  };

  const handleSaveCommissionOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCommissionAff || busyActionId) return;
    const parsedRate = commInheritRate ? null : Number(commRateInput);
    if (!commInheritRate && (!Number.isFinite(parsedRate) || parsedRate! < 0 || parsedRate! > 100)) {
      showToast.error(t('Enter a valid commission percentage between 0 and 100.'));
      return;
    }
    const parsedQualDays = commInheritQualDays ? null : Number(commQualDaysInput);
    if (!commInheritQualDays && (!Number.isFinite(parsedQualDays) || parsedQualDays! < 0 || parsedQualDays! > 365)) {
      showToast.error(t('Enter a valid maturity window between 0 and 365 days.'));
      return;
    }
    setBusyActionId(editCommissionAff.id);
    try {
      await updateAffiliateCommissionConfig({
        affiliateId: editCommissionAff.id,
        commissionRate: parsedRate,
        commissionType: commTypeInput,
        qualificationDays: parsedQualDays === null ? null : Math.round(parsedQualDays),
      });
      showToast.success(t('Commission configuration updated.'));
      setEditCommissionAff(null);
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setBusyActionId('');
    }
  };

  const handleToggleNotifications = async (aff: AffiliateRecord) => {
    if (busyActionId) return;
    const next = !aff.notificationsEnabled;
    setBusyActionId(aff.id);
    try {
      await setAffiliateNotifications({ affiliateId: aff.id, notificationsEnabled: next });
      showToast.success(
        next ? t('Maturity & payout notifications enabled.') : t('Notifications muted for this partner.'),
      );
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setBusyActionId('');
    }
  };

  const handleSyncMatured = async () => {
    if (syncingMatured) return;
    setSyncingMatured(true);
    try {
      const res = await syncMaturedAffiliateCommissions();
      showToast.success(
        res.transitionedCount > 0
          ? `${res.transitionedCount} ${t('matured commission(s) marked Eligible for payout.')}`
          : t('Maturity check complete. No new commissions ready yet.'),
      );
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setSyncingMatured(false);
    }
  };

  const getEligibleCommissionsForAffiliate = useCallback(
    (affId: string) => {
      const aff = affiliates.find(a => a.id === affId);
      const fallbackDays = effectiveAffiliateQualificationDays(aff, settings);
      return commissions.filter(c => {
        if (c.affiliateId !== affId) return false;
        if (c.status === 'paid' || c.status === 'reversed') return false;
        if (c.status === 'approved') return true;
        return computeMaturityInfo({
          activatedAt: c.activatedAt || c.createdAt,
          maturesAt: c.maturesAt,
          qualificationDays: c.qualificationDays,
          fallbackDays,
          status: c.status,
        }).matured;
      });
    },
    [affiliates, commissions, settings],
  );

  const openPayoutCheckoutForAffiliate = (aff: AffiliateRecord) => {
    const eligible = getEligibleCommissionsForAffiliate(aff.id);
    if (eligible.length === 0) {
      showToast.error(t('No matured commissions eligible for payout yet.'));
      return;
    }
    setCheckoutPayoutState({ affiliate: aff, commissions: eligible });
  };

  const openPayoutCheckoutForCommission = (comm: AffiliateCommissionRecord) => {
    const aff = affiliates.find(a => a.id === comm.affiliateId);
    if (!aff) {
      showToast.error(t('Affiliate partner record not found.'));
      return;
    }
    const maturity = computeMaturityInfo({
      activatedAt: comm.activatedAt || comm.createdAt,
      maturesAt: comm.maturesAt,
      qualificationDays: comm.qualificationDays,
      fallbackDays: effectiveAffiliateQualificationDays(aff, settings),
      status: comm.status,
    });
    if (comm.status !== 'approved' && !maturity.matured) {
      showToast.error(`${t('Still maturing')} (${maturity.remainingDays} ${t('days left')}).`);
      return;
    }
    setCheckoutPayoutState({ affiliate: aff, commissions: [comm] });
  };

  const handleApproveCommission = async (comm: AffiliateCommissionRecord) => {
    if (busyActionId) return;
    setBusyActionId(comm.id);
    try {
      await decideAffiliateCommission({ commissionId: comm.id, decision: 'approved' });
      showToast.success(t('Commission marked as eligible for payout.'));
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setBusyActionId('');
    }
  };

  const handleConfirmReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseModalComm || busyActionId) return;
    setBusyActionId(reverseModalComm.id);
    try {
      await decideAffiliateCommission({
        commissionId: reverseModalComm.id,
        decision: 'reversed',
        reason: reverseReason.trim(),
      });
      showToast.success(t('Commission reversed and balances updated.'));
      setReverseModalComm(null);
      setReverseReason('');
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setBusyActionId('');
    }
  };

  const handleExportLedgerCsv = () => {
    exportCsv(
      'upklick-affiliate-commissions.csv',
      [
        'Date',
        'Affiliate',
        'Affiliate Email',
        'Code',
        'Referred Admin',
        'Admin Email',
        'Plan',
        'Gross USD',
        'Rate %',
        'Affiliate Share USD',
        'UpKlick Net USD',
        'Status',
        'Payout Reference',
      ],
      filteredCommissions.map(c => {
        const adm = resolveAdminDisplay(c.adminId, c.adminMaskedName, c.adminMaskedEmail);
        return [
          c.createdAt.slice(0, 10),
          c.affiliateName,
          c.affiliateEmail,
          c.refCode,
          adm.name,
          adm.email,
          c.planName,
          c.grossAmount.toFixed(2),
          String(c.commissionRate),
          c.commissionAmount.toFixed(2),
          c.platformNetAmount.toFixed(2),
          c.status,
          c.payoutReference || '',
        ];
      }),
    );
  };

  const handleTogglePayoutMethod = (method: AffiliatePayoutMethod) => {
    setDraftMethods(prev => {
      if (prev.includes(method)) {
        return prev.length > 1 ? prev.filter(m => m !== method) : prev;
      }
      return [...prev, method];
    });
  };

  const handleSaveProgramSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingSettings) return;
    if (!Number.isFinite(draftRate) || draftRate < 0 || draftRate > 100) {
      showToast.error(t('Default commission rate must be between 0% and 100%.'));
      return;
    }
    setSavingSettings(true);
    try {
      await saveAffiliateProgramSettings({
        defaultCommissionRate: draftRate,
        commissionType: draftType,
        attributionWindowDays: Math.max(1, Math.min(365, Math.round(draftWindow))),
        qualificationDays: Math.max(0, Math.min(365, Math.round(draftQualDays))),
        minPayoutThreshold: Math.max(0, draftMinPayout),
        autoApproveCommissions: draftAutoApprove,
        maturityNotificationsEnabled: draftMaturityNotifications,
        payoutMethods: draftMethods,
        programActive: draftProgramActive,
      });
      showToast.success(t('Affiliate program settings saved.'));
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setSavingSettings(false);
    }
  };

  const copyToClipboard = (value: string, label: string) => {
    void navigator.clipboard.writeText(value);
    showToast.success(`${t(label)} ${t('copied!')}`);
  };

  const tabs: readonly {
    id: SuperAdminAffiliateTab;
    label: string;
    icon: typeof BarChart3;
    count?: number;
  }[] = [
    { id: 'overview', label: 'Overview & Analytics', icon: BarChart3 },
    {
      id: 'directory',
      label: 'Affiliates & Approvals',
      icon: Users,
      ...(kpis.pendingCount > 0 ? { count: kpis.pendingCount } : {}),
    },
    {
      id: 'ledger',
      label: 'Commissions & Payouts',
      icon: Wallet,
    },
    { id: 'settings', label: 'Program Settings', icon: Settings },
  ];

  const partnerColumns = [
    t('Affiliate Partner'), t('Referral Code'), t('Status'),
    t('Commission %'), t('Clicks / Admins'), t('Earned / Pending'), t('Actions'),
  ];
  const ledgerColumns = [
    t('Affiliate'), t('Referred Admin'), t('Plan'),
    t('Gross Amount'), t('Affiliate Share'), t('Status'), t('Actions'),
  ];
  const payoutColumns = [t('Date'), t('Affiliate'), t('Method'), t('Reference'), t('Amount Paid')];

  // Live $99.00/mo revenue split math for Program Settings & Edit % Modal
  const samplePlanUsd = 99;
  const clampedDraftRate = Math.max(0, Math.min(100, Number.isFinite(draftRate) ? draftRate : 0));
  const draftPartnerShare = Math.round(samplePlanUsd * clampedDraftRate) / 100;
  const draftNetShare = Math.round((samplePlanUsd - draftPartnerShare) * 100) / 100;

  const modalPreviewRate = useMemo(() => {
    if (commInheritRate) return settings.defaultCommissionRate;
    const parsed = Number(commRateInput);
    return Number.isFinite(parsed) ? Math.max(0, Math.min(100, parsed)) : 0;
  }, [commInheritRate, commRateInput, settings.defaultCommissionRate]);

  const modalPartnerShare = Math.round(samplePlanUsd * modalPreviewRate) / 100;
  const modalNetShare = Math.round((samplePlanUsd - modalPartnerShare) * 100) / 100;

  const modalRecurrenceOptions = useMemo(
    () => [
      {
        value: 'inherit',
        label: `${t('Inherit Platform Default')} (${settings.commissionType === 'recurring' ? t('Recurring') : t('First payment')})`,
        rawLabel: true,
      },
      { value: 'recurring', label: 'Recurring (Every Paid Plan Renewal)' },
      { value: 'first_payment', label: 'First Paid Plan Only' },
    ],
    [settings.commissionType],
  );

  if (!isOfficialAffiliateOwner) {
    return <Navigate to="/admin/dashboard" replace />;
  }

  return (
    <div className="sa-aff-wrap aff-management">
      <div className="aff-management-head">
        <div>
          <div className="aff-management-kicker">
            <Handshake size={16} aria-hidden />
            <span>{t('PARTNER & REVENUE ATTRIBUTION')}</span>
          </div>
          <h1>
            {t('Affiliate Management')}
          </h1>
          <p>
            {t('Manage partner applications, custom commission tiers, referred Admin attribution, and auditable payouts.')}
          </p>
        </div>

        <div className="aff-management-links">
          <button
            type="button"
            className="aff-secondary-btn"
            onClick={() =>
              copyToClipboard(
                `${window.location.origin}/affiliate/apply`,
                'Public Partner Application URL',
              )
            }
          >
            <Copy size={14} />
            <span>{t('Copy Partner Apply Link')}</span>
          </button>
          <a
            href="/affiliate/apply"
            target="_blank"
            rel="noreferrer"
            className="aff-primary-btn"
            style={{ minHeight: 38, padding: '8px 14px', fontSize: 12.5 }}
          >
            <ExternalLink size={14} />
            <span>{t('Open Apply Page')}</span>
          </a>
        </div>
      </div>

      <div className="aff-tabs-shell">
        <div className="aff-tabs-bar" role="tablist" aria-label={t('Affiliate management sections')}>
          {tabs.map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`aff-tab-btn${isActive ? ' is-active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {isActive && (
                  <motion.span
                    layoutId={reducedMotion ? undefined : 'sa-affiliate-active-tab'}
                    className="aff-tab-indicator"
                    transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                  />
                )}
                <Icon size={15} />
                <span>{t(tab.label)}</span>
                {tab.count !== undefined && tab.count > 0 && (
                  <span className="aff-tab-count">{tab.count}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="aff-error-alert" role="alert" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <span>{t(error)}</span>
          <button type="button" className="aff-secondary-btn" onClick={retry} style={{ minHeight: 30, padding: '4px 10px', fontSize: 12 }}>
            <RefreshCw size={13} />
            <span>{t('Retry')}</span>
          </button>
        </div>
      )}

      {loading ? (
        <div className="aff-kpi-grid">
          {[0, 1, 2, 3].map(idx => (
            <div key={idx} className="aff-kpi-card" style={{ minHeight: 112, opacity: 0.65 }}>
              <div style={{ width: '55%', height: 12, borderRadius: 6, background: 'var(--aff-border)' }} />
              <div style={{ width: '40%', height: 26, borderRadius: 8, background: 'var(--aff-border)', marginTop: 8 }} />
            </div>
          ))}
        </div>
      ) : (
        <AnimatePresence mode="wait">
          {/* ==============================================================
              SUB-TAB 1: OVERVIEW & COMPARISON ANALYTICS
             ============================================================== */}
          {activeTab === 'overview' && (
            <motion.div
              key="overview"
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              style={{ display: 'flex', flexDirection: 'column', gap: 18 }}
            >
              {/* 8 Real KPI Cards */}
              <div className="aff-kpi-grid">
                {[
                  {
                    label: 'Total Affiliates',
                    value: kpis.totalAffiliates.toLocaleString(),
                    sub: `${kpis.activeCount} ${t('active')} · ${kpis.pendingCount} ${t('pending')}`,
                    icon: Users,
                    tone: 'violet',
                  },
                  {
                    label: 'Active Affiliates',
                    value: kpis.activeCount.toLocaleString(),
                    sub: `${t('Default rate')}: ${settings.defaultCommissionRate}%`,
                    icon: UserCheck,
                    tone: 'emerald',
                  },
                  {
                    label: 'Pending Applications',
                    value: kpis.pendingCount.toLocaleString(),
                    sub: kpis.pendingCount > 0 ? t('Awaiting Admin review') : t('Approval queue is clear'),
                    icon: Clock,
                    tone: 'amber',
                  },
                  {
                    label: 'Total Referred Admins',
                    value: kpis.totalReferredAdmins.toLocaleString(),
                    sub: `${kpis.activePaidAdmins} ${t('paid')} · ${kpis.totalClicks} ${t('clicks')}`,
                    icon: Sparkles,
                    tone: 'violet',
                  },
                  {
                    label: 'Gross Referred Revenue',
                    value: formatUsd(kpis.grossRevenue),
                    sub: t('From referred Admin subscriptions'),
                    icon: TrendingUp,
                    tone: 'violet',
                  },
                  {
                    label: 'Total Commissions Earned',
                    value: formatUsd(kpis.totalCommissions),
                    sub: `${t('Pending payout')}: ${formatUsd(kpis.pendingPayout)}`,
                    icon: Percent,
                    tone: 'amber',
                  },
                  {
                    label: 'Commissions Paid Out',
                    value: formatUsd(kpis.paidOut),
                    sub: t('Completed partner payouts'),
                    icon: CreditCard,
                    tone: 'emerald',
                  },
                  {
                    label: 'Net UpKlick Revenue',
                    value: formatUsd(kpis.netPlatformRevenue),
                    sub: t('Gross Referred − Affiliate Share'),
                    icon: DollarSign,
                    tone: 'emerald',
                  },
                ].map((card, idx) => {
                  const Icon = card.icon;
                  return (
                    <motion.article
                      key={card.label}
                      className="aff-kpi-card"
                      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.25, delay: idx * 0.03 }}
                    >
                      <div className="aff-kpi-top">
                        <span className="aff-kpi-label">{t(card.label)}</span>
                        <span
                          className={`aff-kpi-icon${
                            card.tone === 'emerald'
                              ? ' aff-kpi-icon--emerald'
                              : card.tone === 'amber'
                                ? ' aff-kpi-icon--amber'
                                : ''
                          }`}
                        >
                          <Icon size={17} />
                        </span>
                      </div>
                      <strong className="aff-kpi-value">{card.value}</strong>
                      <small className="aff-kpi-sub">{card.sub}</small>
                    </motion.article>
                  );
                })}
              </div>

              {/* Revenue & Commission Time Series + Conversion Funnel */}
              <div className="aff-charts-two-col">
                <AffiliateTimeSeriesChart
                  title="Revenue & Commissions Over Time"
                  subtitle="Real gross referred subscription revenue vs. partner commission share (USD)"
                  commissions={commissions}
                  clicks={clicks}
                  referrals={referrals}
                  showGrossRevenue
                />
                <AffiliateConversionFunnel
                  clicks={kpis.totalClicks}
                  signups={kpis.totalReferredAdmins}
                  paidAdmins={kpis.activePaidAdmins}
                />
              </div>

              {/* Affiliate Leaderboard / Comparison Bar Chart */}
              <AffiliateLeaderboardChart
                affiliates={affiliates}
                settings={settings}
                onSelectAffiliate={aff => setSelectedAffiliateId(aff.id)}
              />
            </motion.div>
          )}

          {/* ==============================================================
              SUB-TAB 2: AFFILIATES DIRECTORY & APPROVAL QUEUE
             ============================================================== */}
          {activeTab === 'directory' && (
            <motion.div
              key="directory"
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              className="aff-management-list"
            >
              <div className="aff-dir-toolbar">
                {/* Status Filter Pills */}
                <div className="aff-dir-pills">
                  {(
                    [
                      { id: 'all', label: 'All', count: affiliates.length },
                      { id: 'pending', label: 'Pending', count: affiliates.filter(a => a.status === 'pending').length },
                      { id: 'active', label: 'Active', count: affiliates.filter(a => a.status === 'active').length },
                      { id: 'suspended', label: 'Suspended', count: affiliates.filter(a => a.status === 'suspended').length },
                      { id: 'rejected', label: 'Rejected', count: affiliates.filter(a => a.status === 'rejected').length },
                    ] as const
                  ).map(pill => (
                    <button
                      key={pill.id}
                      type="button"
                      className="aff-filter"
                      aria-pressed={dirStatus === pill.id}
                      onClick={() => setDirStatus(pill.id)}
                    >
                      <span>{t(pill.label)}</span>
                      <span className="aff-filter-count">{pill.count}</span>
                    </button>
                  ))}
                </div>

                {/* Search & Custom Sort Select */}
                <div className="aff-dir-controls">
                  <div className="aff-input-wrap">
                    <span className="aff-input-icon">
                      <Search size={14} />
                    </span>
                    <input
                      type="search"
                      className="aff-input aff-input--with-icon"
                      style={{ minHeight: 36, paddingBlock: 6, fontSize: 12.5, background: 'var(--aff-surface)' }}
                      placeholder={t('Search name, email, or referral code…')}
                      aria-label={t('Search name, email, or referral code…')}
                      value={dirSearch}
                      onChange={e => setDirSearch(e.target.value)}
                    />
                  </div>
                  <div className="aff-management-sort">
                    <AffiliateSelect
                      size="sm"
                      value={dirSort}
                      onValueChange={val => setDirSort(val as DirectorySortKey)}
                      options={DIRECTORY_SORT_OPTIONS}
                      ariaLabel="Sort affiliates"
                      leadingIcon={<ArrowUpDown size={13} />}
                    />
                  </div>
                </div>
              </div>

              <div className="aff-table-wrap--exec">
                <table className="aff-table--exec aff-directory">
                  <colgroup>
                    <col className="col-dir-partner" />
                    <col className="col-dir-code" />
                    <col className="col-dir-status" />
                    <col className="col-dir-comm" />
                    <col className="col-dir-traffic" />
                    <col className="col-dir-revenue" />
                    <col className="col-dir-actions" />
                  </colgroup>
                  <thead>
                    <tr>
                      {partnerColumns.map(label => <th key={label} scope="col">{label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAffiliates.map(aff => {
                      const effRate = effectiveAffiliateRate(aff, settings);
                      const effType = effectiveAffiliateCommissionType(aff, settings);
                      const effQualDays = effectiveAffiliateQualificationDays(aff, settings);
                      const affReferrals = referrals.filter(r => r.affiliateId === aff.id);
                      const eligibleComms = getEligibleCommissionsForAffiliate(aff.id);
                      const eligibleTotal = Math.round(eligibleComms.reduce((s, c) => s + c.commissionAmount, 0) * 100) / 100;
                      const isExpanded = Boolean(expandedAffIds[aff.id]);
                      const isBusy = busyActionId === aff.id;
                      const rowMenuItems: AffiliateActionMenuItem[] = [];

                      if (aff.status === 'pending') {
                        rowMenuItems.push({
                          id: 'approve',
                          label: 'Approve Partner',
                          icon: <Check size={14} strokeWidth={2.5} />,
                          tone: 'approve',
                          onSelect: () => void handleApproveAffiliate(aff),
                        });
                      }

                      if (eligibleComms.length > 0) {
                        rowMenuItems.push({
                          id: 'payout-checkout',
                          label: `${t('Pay Out')} (${formatUsd(eligibleTotal)})`,
                          icon: <Wallet size={14} />,
                          tone: 'primary',
                          onSelect: () => openPayoutCheckoutForAffiliate(aff),
                        });
                      }

                      rowMenuItems.push(
                        {
                          id: 'details',
                          label: 'View Partner Details',
                          icon: <Eye size={14} />,
                          onSelect: () => setSelectedAffiliateId(aff.id),
                        },
                        {
                          id: 'edit-rate',
                          label: 'Edit Commission & Maturity',
                          icon: <Percent size={14} />,
                          onSelect: () => openEditCommissionModal(aff),
                        },
                        {
                          id: 'toggle-notif',
                          label: aff.notificationsEnabled ? 'Mute Notifications' : 'Enable Notifications',
                          icon: aff.notificationsEnabled ? <BellOff size={14} /> : <Bell size={14} />,
                          onSelect: () => void handleToggleNotifications(aff),
                        },
                      );

                      if (aff.refCode) {
                        rowMenuItems.push({
                          id: 'copy-link',
                          label: 'Copy Referral Link',
                          icon: <Copy size={14} />,
                          onSelect: () =>
                            copyToClipboard(buildReferralLink(aff.refCode), 'Referral link'),
                        });
                      }

                      if (aff.status === 'suspended' || aff.status === 'rejected') {
                        rowMenuItems.push({
                          id: 'activate',
                          label: 'Activate Partner',
                          icon: <CheckCircle2 size={14} />,
                          tone: 'approve',
                          dividerBefore: true,
                          onSelect: () => void handleToggleSuspend(aff),
                        });
                      } else if (aff.status === 'pending') {
                        rowMenuItems.push({
                          id: 'reject',
                          label: 'Reject',
                          icon: <XCircle size={14} />,
                          tone: 'danger',
                          dividerBefore: true,
                          onSelect: () => {
                            setRejectModalAff(aff);
                            setRejectReason('');
                          },
                        });
                      } else if (aff.status === 'active') {
                        rowMenuItems.push({
                          id: 'suspend',
                          label: 'Suspend Partner',
                          icon: <Ban size={14} />,
                          tone: 'danger',
                          dividerBefore: true,
                          onSelect: () => void handleToggleSuspend(aff),
                        });
                      }

                      return (
                        <React.Fragment key={aff.id}>
                          <tr className={`aff-row-main${isExpanded ? ' is-expanded' : ''}`}>
                            <td data-label={partnerColumns[0]}>
                              <div className="aff-partner-exec">
                                <button
                                  type="button"
                                  className={`aff-expand-btn${isExpanded ? ' is-open' : ''}`}
                                  aria-expanded={isExpanded}
                                  aria-label={t('Toggle referred Admins')}
                                  onClick={() => setExpandedAffIds(prev => ({ ...prev, [aff.id]: !prev[aff.id] }))}
                                >
                                  {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                </button>
                                <div
                                  className="aff-partner-click"
                                  onClick={() => setSelectedAffiliateId(aff.id)}
                                  title={`${aff.name} · ${aff.email}`}
                                >
                                  <span className="aff-avatar-wrap" aria-hidden="true">
                                    <span className="aff-avatar-badge">
                                      {initialsOf(aff.name)}
                                    </span>
                                    <i className={`aff-avatar-dot is-${aff.status}`} />
                                  </span>
                                  <div className="aff-partner-copy">
                                    <strong className="aff-partner-name" dir="auto">
                                      {aff.name}
                                    </strong>
                                    <span className="aff-partner-email" dir="ltr">
                                      {aff.email}
                                    </span>
                                    <span className="aff-niche-pill">
                                      {t(nicheLabel(aff.niche))}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td data-label={partnerColumns[1]}>
                              {aff.refCode ? (
                                <button
                                  type="button"
                                  className="aff-code-chip aff-code-chip--compact"
                                  onClick={() => copyToClipboard(buildReferralLink(aff.refCode), 'Referral link')}
                                  title={t('Copy referral link')}
                                >
                                  <span>{aff.refCode}</span>
                                  <Copy size={11} style={{ flexShrink: 0 }} />
                                </button>
                              ) : (
                                <span className="aff-code-pending" title={t('Generated on approval')}>
                                  <Clock size={11} style={{ flexShrink: 0 }} aria-hidden="true" />
                                  <span>{t('Pending')}</span>
                                </span>
                              )}
                            </td>
                            <td data-label={partnerColumns[2]}>
                              <div className="aff-cell-stack">
                                <span className={`aff-status-badge aff-status--${aff.status}`}>
                                  {t(statusLabel(aff.status))}
                                </span>
                                <span className="aff-cell-sub" title={t('Joined')}>
                                  {formatShortDate(aff.createdAt)}
                                </span>
                              </div>
                            </td>
                            <td data-label={partnerColumns[3]}>
                              <div className="aff-cell-stack">
                                <strong style={{ fontSize: 13.5 }}>
                                  {effRate}%
                                  {aff.commissionRate !== null && (
                                    <span className="aff-custom-tag">{t('Custom')}</span>
                                  )}
                                </strong>
                                <span className="aff-cell-sub">
                                  {effType === 'recurring' ? t('Recurring') : t('First payment')}
                                </span>
                              </div>
                            </td>
                            <td data-label={partnerColumns[4]}>
                              <div className="aff-cell-stack">
                                <span style={{ fontSize: 12 }}>
                                  <b>{aff.totalClicks}</b> <span style={{ color: 'var(--aff-muted)' }}>{t('clicks')}</span>
                                  {' · '}
                                  <b>{aff.totalSignups}</b>{' '}
                                  <span style={{ color: 'var(--aff-muted)' }}>
                                    {aff.totalSignups === 1 ? t('Admin') : t('admins')}
                                  </span>
                                </span>
                                <span className={`aff-paid-pill${aff.activePaidAdmins === 0 ? ' is-zero' : ''}`}>
                                  {aff.activePaidAdmins} {t('paid')}
                                </span>
                              </div>
                            </td>
                            <td data-label={partnerColumns[5]}>
                              <div className="aff-cell-stack">
                                <strong className={`aff-money-primary${aff.totalCommissionUsd <= 0 ? ' is-zero' : ''}`}>
                                  {formatUsd(aff.totalCommissionUsd)}
                                </strong>
                                <span className="aff-money-gross">
                                  {formatUsd(aff.grossRevenueUsd)} <span>{t('gross')}</span>
                                </span>
                                {aff.pendingCommissionUsd > 0 && (
                                  <span className="aff-cell-sub aff-pending-value">
                                    {t('Pending')}: {formatUsd(aff.pendingCommissionUsd)}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td data-label={partnerColumns[6]}>
                              <div className="aff-exec-actions">
                                {aff.status === 'pending' ? (
                                  <button
                                    type="button"
                                    className="aff-quick-icon-btn is-approve"
                                    title={t('Approve Partner')}
                                    aria-label={t('Approve Partner')}
                                    disabled={isBusy}
                                    onClick={() => void handleApproveAffiliate(aff)}
                                  >
                                    {isBusy ? (
                                      <LoaderCircle size={14} className="animate-spin" />
                                    ) : (
                                      <Check size={14} strokeWidth={2.6} />
                                    )}
                                  </button>
                                ) : eligibleComms.length > 0 ? (
                                  <button
                                    type="button"
                                    className="aff-quick-icon-btn is-payout"
                                    title={`${t('Pay Out')} (${formatUsd(eligibleTotal)})`}
                                    aria-label={`${t('Pay Out')} (${formatUsd(eligibleTotal)})`}
                                    disabled={isBusy}
                                    onClick={() => openPayoutCheckoutForAffiliate(aff)}
                                  >
                                    <Wallet size={14} />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="aff-quick-icon-btn"
                                    title={t('View Partner Details')}
                                    aria-label={t('View Partner Details')}
                                    onClick={() => setSelectedAffiliateId(aff.id)}
                                  >
                                    <Eye size={14} />
                                  </button>
                                )}
                                <AffiliateActionMenu
                                  items={rowMenuItems}
                                  headerTitle={aff.name}
                                  headerSubtitle={aff.refCode || aff.email}
                                  busy={isBusy}
                                  ariaLabel="Actions"
                                />
                              </div>
                            </td>
                          </tr>
                          {isExpanded && (
                            <tr className="aff-row-detail">
                              <td colSpan={7}>
                                <div className="aff-subpanel">
                                  <div className="aff-subpanel-head">
                                    <div className="aff-subpanel-meta">
                                      <strong style={{ fontSize: 13 }}>
                                        {t('Referred Admins')} ({affReferrals.length})
                                      </strong>
                                      <span className="aff-brand-badge">
                                        {effQualDays}d {t('maturity window')}
                                      </span>
                                      <button
                                        type="button"
                                        className="aff-secondary-btn"
                                        style={{ minHeight: 30, padding: '3px 10px', fontSize: 11.5 }}
                                        onClick={() => void handleToggleNotifications(aff)}
                                      >
                                        {aff.notificationsEnabled ? <Bell size={12} /> : <BellOff size={12} />}
                                        <span>
                                          {aff.notificationsEnabled ? t('Notifications On') : t('Notifications Muted')}
                                        </span>
                                      </button>
                                    </div>
                                    {eligibleComms.length > 0 && (
                                      <button
                                        type="button"
                                        className="aff-primary-btn"
                                        style={{ minHeight: 32, padding: '5px 14px', fontSize: 12 }}
                                        onClick={() => openPayoutCheckoutForAffiliate(aff)}
                                      >
                                        <Wallet size={13} />
                                        <span>
                                          {t('Pay Out Eligible Balance')} ({formatUsd(eligibleTotal)})
                                        </span>
                                      </button>
                                    )}
                                  </div>

                                  {affReferrals.length === 0 ? (
                                    <small style={{ color: 'var(--aff-muted)' }}>
                                      {t('No referred Admins yet for this partner.')}
                                    </small>
                                  ) : (
                                    <div className="aff-ref-grid">
                                      {affReferrals.map(ref => {
                                        const adm = resolveAdminDisplay(ref.adminId, ref.maskedName, ref.maskedEmail);
                                        const startDateIso = ref.activatedAt || ref.lastPaymentAt || ref.signupDate;
                                        const maturity = computeActualActiveDays({
                                          activatedAt: startDateIso,
                                          maturesAt: ref.maturesAt,
                                          qualificationDays: ref.qualificationDays,
                                          fallbackDays: effQualDays,
                                        });
                                        const isPaidRef = ref.paymentsCount > 0 || ref.status === 'active_paid';
                                        const pct = Math.max(0, Math.min(100, maturity.progressPct));
                                        return (
                                          <div key={ref.id} className="aff-ref-card">
                                            <div className="aff-ref-card-top">
                                              <div className="aff-ref-card-identity">
                                                <span className="aff-ref-avatar" aria-hidden="true">
                                                  {initialsOf(adm.name || adm.email)}
                                                </span>
                                                <div className="aff-partner-copy">
                                                  <strong className="aff-partner-name" dir="auto" style={{ fontSize: 12.5 }}>
                                                    {adm.name}
                                                  </strong>
                                                  <span className="aff-partner-email" dir="ltr" style={{ fontSize: 11 }}>
                                                    {adm.email}
                                                  </span>
                                                </div>
                                              </div>
                                              <span className={`aff-status-badge aff-status--${ref.status}`}>
                                                {t(statusLabel(ref.status))}
                                              </span>
                                            </div>
                                            <div className="aff-ref-card-plan">
                                              <span className="aff-ref-plan-pill">{ref.currentPlanName}</span>
                                              <span className="aff-cell-sub">
                                                {formatShortDate(startDateIso)}
                                                {isPaidRef && maturity.maturesAt && !maturity.matured
                                                  ? ` → ${formatShortDate(maturity.maturesAt)}`
                                                  : ''}
                                              </span>
                                            </div>
                                            <div className="aff-ref-maturity">
                                              {isPaidRef && (
                                                <>
                                                  <div className="aff-maturity-meta">
                                                    <span>
                                                      <strong className="aff-tabular">
                                                        {maturity.activeDays}d
                                                      </strong>{' '}
                                                      {t('of')}{' '}
                                                      <strong className="aff-tabular">{maturity.totalDays}d</strong>{' '}
                                                      {t('active')}
                                                    </span>
                                                    <span className="aff-tabular" style={{ fontWeight: 700, color: maturity.matured ? '#059669' : '#d97706' }}>
                                                      {maturity.matured ? '100%' : `${pct}%`}
                                                    </span>
                                                  </div>
                                                  <div className="aff-maturity-track" aria-hidden="true">
                                                    <div
                                                      className={`aff-maturity-fill${maturity.matured ? ' is-matured' : ''}`}
                                                      style={{ width: `${maturity.matured ? 100 : pct}%` }}
                                                    />
                                                  </div>
                                                </>
                                              )}
                                              <div className="aff-ref-maturity-row">
                                                {isPaidRef ? (
                                                  maturity.matured ? (
                                                    <span className="aff-status-badge aff-status--approved" style={{ fontSize: 10.5 }}>
                                                      {t('Matured / Eligible')}
                                                    </span>
                                                  ) : (
                                                    <span className="aff-status-badge aff-status--pending" style={{ fontSize: 10.5 }}>
                                                      {maturity.remainingDays} {t('days left')}
                                                    </span>
                                                  )
                                                ) : (
                                                  <span style={{ fontSize: 11, color: 'var(--aff-muted)' }}>
                                                    {t('Awaiting first payment')} · {maturity.activeDays}d
                                                  </span>
                                                )}
                                                <strong className="aff-money-primary aff-tabular">
                                                  {formatUsd(ref.totalCommissionUsd)}
                                                </strong>
                                              </div>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                    {filteredAffiliates.length === 0 && (
                      <tr>
                        <td colSpan={7}>
                          <div className="aff-empty-state">
                            <Users size={26} style={{ color: '#a78bfa' }} />
                            <strong style={{ color: 'var(--aff-text)' }}>
                              {t('No affiliate partners match the current filter')}
                            </strong>
                            <span style={{ fontSize: 12 }}>
                              {t('Share /affiliate/apply to recruit partners and manage applications here.')}
                            </span>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}

          {/* ==============================================================
              SUB-TAB 3: COMMISSIONS & PAYOUTS LEDGER
             ============================================================== */}
          {activeTab === 'ledger' && (
            <motion.div
              key="ledger"
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              className="aff-management-list"
            >
              <div className="aff-dir-toolbar">
                <div className="aff-dir-pills">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'maturing', label: 'Maturing' },
                      { id: 'pending', label: 'Pending' },
                      { id: 'approved', label: 'Eligible' },
                      { id: 'paid', label: 'Paid' },
                      { id: 'reversed', label: 'Reversed' },
                    ] as const
                  ).map(pill => (
                    <button
                      key={pill.id}
                      type="button"
                      className="aff-filter"
                      aria-pressed={ledgerStatus === pill.id}
                      onClick={() => setLedgerStatus(pill.id)}
                    >
                      <span>{t(pill.label)}</span>
                    </button>
                  ))}
                </div>

                <div className="aff-dir-controls">
                  <div className="aff-input-wrap">
                    <span className="aff-input-icon">
                      <Search size={14} />
                    </span>
                    <input
                      type="search"
                      className="aff-input aff-input--with-icon"
                      style={{ minHeight: 36, paddingBlock: 6, fontSize: 12.5, background: 'var(--aff-surface)' }}
                      placeholder={t('Search affiliate, admin, plan, or reference…')}
                      aria-label={t('Search affiliate, admin, plan, or reference…')}
                      value={ledgerSearch}
                      onChange={e => setLedgerSearch(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className="aff-secondary-btn"
                    style={{ minHeight: 36 }}
                    onClick={() => void handleSyncMatured()}
                    disabled={syncingMatured}
                  >
                    <RefreshCw size={14} className={syncingMatured ? 'animate-spin' : undefined} />
                    <span>{t('Sync Matured')}</span>
                  </button>
                  <button
                    type="button"
                    className="aff-secondary-btn"
                    style={{ minHeight: 36 }}
                    onClick={handleExportLedgerCsv}
                    disabled={filteredCommissions.length === 0}
                  >
                    <ArrowDownToLine size={14} />
                    <span>{t('Export CSV')}</span>
                  </button>
                </div>
              </div>

              <div className="aff-table-wrap--exec">
                <table className="aff-table--exec aff-ledger">
                  <colgroup>
                    <col className="col-led-partner" />
                    <col className="col-led-admin" />
                    <col className="col-led-plan" />
                    <col className="col-led-gross" />
                    <col className="col-led-share" />
                    <col className="col-led-status" />
                    <col className="col-led-actions" />
                  </colgroup>
                  <thead>
                    <tr>
                      {ledgerColumns.map(label => <th key={label} scope="col">{label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCommissions.map(comm => {
                      const adminInfo = resolveAdminDisplay(
                        comm.adminId,
                        comm.adminMaskedName,
                        comm.adminMaskedEmail,
                      );
                      const isBusy = busyActionId === comm.id;
                      const commAff = affiliates.find(a => a.id === comm.affiliateId);
                      const matchedRef = referrals.find(
                        r => r.affiliateId === comm.affiliateId && r.adminId === comm.adminId,
                      );
                      const startIso = matchedRef?.activatedAt || comm.activatedAt || comm.createdAt;
                      const maturity = computeMaturityInfo({
                        activatedAt: startIso,
                        maturesAt: comm.maturesAt || matchedRef?.maturesAt,
                        qualificationDays: comm.qualificationDays ?? matchedRef?.qualificationDays,
                        fallbackDays: effectiveAffiliateQualificationDays(commAff, settings),
                        status: comm.status,
                      });
                      const realAge = computeActualActiveDays({
                        activatedAt: startIso,
                        maturesAt: comm.maturesAt || matchedRef?.maturesAt,
                        qualificationDays: comm.qualificationDays ?? matchedRef?.qualificationDays,
                        fallbackDays: effectiveAffiliateQualificationDays(commAff, settings),
                      });
                      const commMenuItems: AffiliateActionMenuItem[] = [];

                      if ((comm.status === 'pending' || comm.status === 'maturing') && maturity.matured) {
                        commMenuItems.push({
                          id: 'approve-comm',
                          label: 'Mark Eligible',
                          icon: <Check size={14} strokeWidth={2.5} />,
                          tone: 'approve',
                          onSelect: () => void handleApproveCommission(comm),
                        });
                      }

                      if (comm.status === 'approved' || ((comm.status === 'pending' || comm.status === 'maturing') && maturity.matured)) {
                        commMenuItems.push({
                          id: 'mark-paid',
                          label: 'Pay Out (Checkout)',
                          icon: <DollarSign size={14} />,
                          tone: 'primary',
                          onSelect: () => openPayoutCheckoutForCommission(comm),
                        });
                      }

                      if (comm.status !== 'reversed') {
                        commMenuItems.push({
                          id: 'reverse',
                          label: 'Reverse commission',
                          icon: <RotateCcw size={14} />,
                          tone: 'danger',
                          dividerBefore: commMenuItems.length > 0,
                          onSelect: () => {
                            setReverseModalComm(comm);
                            setReverseReason('');
                          },
                        });
                      }

                      return (
                        <tr key={comm.id} className="aff-row-main">
                          <td data-label={ledgerColumns[0]}>
                            <div className="aff-partner-copy">
                              <strong className="aff-partner-name" dir="auto">
                                {comm.affiliateName || 'Partner'}
                              </strong>
                              <span className="aff-cell-sub" style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace' }}>
                                {comm.refCode}
                              </span>
                            </div>
                          </td>
                          <td data-label={ledgerColumns[1]}>
                            <div className="aff-partner-copy" title={`${adminInfo.name} · ${adminInfo.email}`}>
                              <strong className="aff-partner-name" dir="auto">
                                {adminInfo.name}
                              </strong>
                              <span className="aff-partner-email" dir="ltr">
                                {adminInfo.email}
                              </span>
                            </div>
                          </td>
                          <td data-label={ledgerColumns[2]}>
                            <div className="aff-cell-stack">
                              <span className="aff-ref-plan-pill" style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {comm.planName}
                              </span>
                              <span className="aff-cell-sub">
                                {comm.paymentType === 'renewal' ? t('Renewal') : t('Subscription')}
                              </span>
                            </div>
                          </td>
                          <td data-label={ledgerColumns[3]}>
                            <div className="aff-cell-stack">
                              <strong style={{ whiteSpace: 'nowrap' }}>{formatUsd(comm.grossAmount)}</strong>
                              <span className="aff-custom-tag" style={{ marginInlineStart: 0 }}>
                                {comm.commissionRate}%
                              </span>
                              {comm.currency !== 'USD' && (
                                <span className="aff-cell-sub">
                                  ({comm.originalGrossAmount} {comm.currency})
                                </span>
                              )}
                            </div>
                          </td>
                          <td data-label={ledgerColumns[4]}>
                            <div className="aff-cell-stack">
                              <strong className="aff-money-primary">
                                {formatUsd(comm.commissionAmount)}
                              </strong>
                              <span className="aff-cell-sub" title={t('UpKlick Net Share')}>
                                UpKlick: {formatUsd(comm.platformNetAmount)}
                              </span>
                            </div>
                          </td>
                          <td data-label={ledgerColumns[5]}>
                            <div className="aff-cell-stack">
                              <span className={`aff-status-badge aff-status--${comm.status === 'maturing' ? 'pending' : comm.status}`}>
                                {t(statusLabel(comm.status))}
                              </span>
                              {comm.status !== 'paid' && comm.status !== 'reversed' && (
                                <div className="aff-ledger-maturity">
                                  <div className="aff-maturity-track" aria-hidden="true">
                                    <div
                                      className={`aff-maturity-fill${realAge.matured ? ' is-matured' : ''}`}
                                      style={{ width: `${realAge.matured ? 100 : realAge.progressPct}%` }}
                                    />
                                  </div>
                                  <div className="aff-ledger-maturity-text">
                                    <span className="aff-tabular" style={{ color: 'var(--aff-text-secondary)' }}>
                                      {realAge.activeDays}/{realAge.totalDays}d
                                    </span>
                                    {realAge.matured ? (
                                      <span className="is-done">{t('Ready')}</span>
                                    ) : (
                                      <span className="is-wait">{realAge.remainingDays} {t('days left')}</span>
                                    )}
                                  </div>
                                </div>
                              )}
                              <span className="aff-cell-sub" style={{ whiteSpace: 'normal', lineHeight: 1.3 }}>
                                {formatShortDate(startIso)}
                                {comm.status !== 'paid' && comm.status !== 'reversed' && !realAge.matured && realAge.maturesAt
                                  ? ` → ${formatShortDate(realAge.maturesAt)}`
                                  : ''}
                              </span>
                              {comm.payoutReference && (
                                <span className="aff-cell-sub" title={`${t('Ref')}: ${comm.payoutReference}`}>
                                  {t('Ref')}: {comm.payoutReference}
                                </span>
                              )}
                            </div>
                          </td>
                          <td data-label={ledgerColumns[6]}>
                            <div className="aff-exec-actions">
                              <AffiliateActionMenu
                                items={commMenuItems}
                                headerTitle={comm.affiliateName || 'Partner'}
                                headerSubtitle={`${formatUsd(comm.commissionAmount)} · ${t(statusLabel(comm.status))}`}
                                busy={isBusy}
                                ariaLabel="Actions"
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredCommissions.length === 0 && (
                      <tr>
                        <td colSpan={7}>
                          <div className="aff-empty-state">
                            <Wallet size={26} style={{ color: '#a78bfa' }} />
                            <strong style={{ color: 'var(--aff-text)' }}>
                              {t('No commission ledger entries yet')}
                            </strong>
                            <span style={{ fontSize: 12 }}>
                              {t(
                                'Whenever a referred Admin pays for a subscription plan, an auditable commission entry is recorded automatically.',
                              )}
                            </span>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Recorded Manual Payouts History */}
              {payouts.length > 0 && (
                <div className="aff-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <h3 className="aff-card-title">{t('Manual Payout History')}</h3>
                    <span className="aff-brand-badge">{payouts.length}</span>
                  </div>
                  <div className="aff-table-wrap">
                    <table className="aff-table aff-payout-history">
                      <thead>
                        <tr>
                          {payoutColumns.map(label => <th key={label} scope="col">{label}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {payouts.map(p => (
                          <tr key={p.id}>
                            <td data-label={payoutColumns[0]} style={{ fontSize: 12, color: 'var(--aff-muted)' }}>
                              {formatShortDate(p.paidAt)}
                            </td>
                            <td data-label={payoutColumns[1]}>
                              <strong>{p.affiliateName || 'Partner'}</strong>
                              <small style={{ display: 'block', fontSize: 11, color: 'var(--aff-muted)' }}>{p.refCode}</small>
                            </td>
                            <td data-label={payoutColumns[2]}>{t(payoutMethodLabel(p.payoutMethod))}</td>
                            <td data-label={payoutColumns[3]} style={{ fontSize: 12, color: 'var(--aff-muted)' }}>
                              {p.referenceNumber || '—'}
                              {p.receiptUrl && (
                                <a
                                  href={p.receiptUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  style={{ marginInlineStart: 8, color: '#7c3aed', fontWeight: 600 }}
                                >
                                  {t('Receipt')}
                                </a>
                              )}
                            </td>
                            <td data-label={payoutColumns[4]}>
                              <strong className="aff-tabular" style={{ color: '#10b981' }}>
                                {formatUsd(p.amountUsd)}
                              </strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* ==============================================================
              SUB-TAB 4: FULL-WIDTH EXECUTIVE PROGRAM SETTINGS (Fix #2)
             ============================================================== */}
          {activeTab === 'settings' && (
            <motion.div
              key="settings"
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              style={{ width: '100%' }}
            >
              <form onSubmit={handleSaveProgramSettings} className="aff-settings-layout">
                {/* Top 2-Column Grid: Core Rules + Live Revenue Split Simulator */}
                <div className="aff-settings-top-grid">
                  <div className="aff-card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                    <div>
                      <h3 className="aff-card-title">{t('Global Affiliate Program Settings')}</h3>
                      <p className="aff-card-sub">
                        {t('Configure default commission rates, attribution window, payout thresholds, and accepted payout methods.')}
                      </p>
                    </div>

                    <div className="aff-form-grid">
                      <div className="aff-field">
                        <label htmlFor="sa-default-comm-rate" className="aff-label">
                          <span>{t('Default Commission Rate (%)')}</span>
                        </label>
                        <div className="aff-input-wrap">
                          <input
                            id="sa-default-comm-rate"
                            type="number"
                            min={0}
                            max={100}
                            step={0.5}
                            className="aff-input aff-input--with-trail aff-tabular"
                            value={draftRate}
                            onChange={e => setDraftRate(Number(e.target.value))}
                            required
                          />
                          <span className="aff-input-suffix">%</span>
                        </div>
                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 2 }}>
                          {[5, 10, 15, 20, 25].map(preset => (
                            <button
                              key={preset}
                              type="button"
                              className={`aff-preset-chip${draftRate === preset ? ' is-active' : ''}`}
                              onClick={() => setDraftRate(preset)}
                            >
                              {preset}%
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="aff-field">
                        <label htmlFor="sa-default-comm-type" className="aff-label">
                          <span>{t('Default Commission Type')}</span>
                        </label>
                        <AffiliateSelect
                          id="sa-default-comm-type"
                          value={draftType}
                          onValueChange={val => setDraftType(val as 'recurring' | 'first_payment')}
                          options={COMMISSION_TYPE_OPTIONS}
                        />
                      </div>

                      <div className="aff-field">
                        <label htmlFor="sa-attr-window" className="aff-label">
                          <span>{t('Attribution Cookie / Storage Window (Days)')}</span>
                        </label>
                        <input
                          id="sa-attr-window"
                          type="number"
                          min={1}
                          max={365}
                          step={1}
                          className="aff-input aff-tabular"
                          value={draftWindow}
                          onChange={e => setDraftWindow(Number(e.target.value))}
                          required
                        />
                      </div>

                      <div className="aff-field">
                        <label htmlFor="sa-min-payout" className="aff-label">
                          <span>{t('Minimum Payout Threshold (USD)')}</span>
                        </label>
                        <div className="aff-input-wrap">
                          <span className="aff-input-icon" style={{ fontWeight: 700, fontSize: 13 }}>$</span>
                          <input
                            id="sa-min-payout"
                            type="number"
                            min={0}
                            max={100000}
                            step={1}
                            className="aff-input aff-input--with-icon aff-tabular"
                            value={draftMinPayout}
                            onChange={e => setDraftMinPayout(Number(e.target.value))}
                            required
                          />
                        </div>
                      </div>

                      <div className="aff-field aff-field--full">
                        <label htmlFor="sa-qual-days" className="aff-label">
                          <span>{t('Commission Maturity / Qualification Countdown (Days)')}</span>
                          <small style={{ color: 'var(--aff-muted)' }}>
                            {t('100% of plan payments go to UpKlick first')}
                          </small>
                        </label>
                        <input
                          id="sa-qual-days"
                          type="number"
                          min={0}
                          max={365}
                          step={1}
                          className="aff-input aff-tabular"
                          value={draftQualDays}
                          onChange={e => setDraftQualDays(Number(e.target.value))}
                          required
                        />
                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 2 }}>
                          {[0, 7, 14, 30, 60, 90].map(preset => (
                            <button
                              key={preset}
                              type="button"
                              className={`aff-preset-chip${draftQualDays === preset ? ' is-active' : ''}`}
                              onClick={() => setDraftQualDays(preset)}
                            >
                              {preset}d
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Live Revenue Split Simulator Panel */}
                  <div
                    className="aff-card"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: 16,
                      background:
                        'radial-gradient(85% 95% at 100% 0%, rgba(16, 185, 129, 0.1), transparent 65%), linear-gradient(135deg, rgba(124, 58, 237, 0.08), transparent), var(--aff-surface)',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                        <span className="aff-pill">
                          <Sparkles size={13} />
                          <span>{t('Live Revenue Split Preview')}</span>
                        </span>
                        <span className="aff-tabular" style={{ fontSize: 12, fontWeight: 700, color: 'var(--aff-muted)' }}>
                          $99.00 / {t('mo')}
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 16 }}>
                        <div style={{ padding: '14px 15px', borderRadius: 13, background: 'var(--aff-surface)', border: '1px solid var(--aff-border)' }}>
                          <span style={{ fontSize: 11.5, color: 'var(--aff-muted)', fontWeight: 600 }}>
                            {t('Affiliate Share')} ({clampedDraftRate}%)
                          </span>
                          <strong className="aff-tabular" style={{ display: 'block', fontSize: 22, fontWeight: 800, color: '#10b981', marginTop: 4 }}>
                            {formatUsd(draftPartnerShare)}
                          </strong>
                        </div>
                        <div style={{ padding: '14px 15px', borderRadius: 13, background: 'var(--aff-surface)', border: '1px solid var(--aff-border)' }}>
                          <span style={{ fontSize: 11.5, color: 'var(--aff-muted)', fontWeight: 600 }}>
                            {t('UpKlick Net Share')} ({Math.round((100 - clampedDraftRate) * 100) / 100}%)
                          </span>
                          <strong className="aff-tabular" style={{ display: 'block', fontSize: 22, fontWeight: 800, color: '#7c3aed', marginTop: 4 }}>
                            {formatUsd(draftNetShare)}
                          </strong>
                        </div>
                      </div>

                      {/* Proportional Visual Bar */}
                      <div style={{ marginTop: 14 }}>
                        <div style={{ height: 10, borderRadius: 999, background: '#7c3aed', overflow: 'hidden', display: 'flex' }}>
                          <div
                            style={{
                              width: `${clampedDraftRate}%`,
                              background: '#10b981',
                              transition: 'width 0.2s ease',
                            }}
                          />
                        </div>
                        <small style={{ display: 'block', marginTop: 8, fontSize: 11.5, color: 'var(--aff-muted)', lineHeight: 1.45 }}>
                          {t('Example: 10% on a $99.00 plan credits $9.90 to the affiliate and $89.10 net to UpKlick.')}
                        </small>
                      </div>
                    </div>

                    <div
                      style={{
                        paddingTop: 12,
                        borderTop: '1px solid var(--aff-border)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 8,
                        fontSize: 12,
                        color: 'var(--aff-text-secondary)',
                      }}
                    >
                      <span>
                        {t('Attribution')}: <b>{draftWindow}d</b>
                      </span>
                      <span>
                        {t('Min payout')}: <b>{formatUsd(draftMinPayout)}</b>
                      </span>
                      <span>
                        {t('Payout rails')}: <b>{draftMethods.length}</b>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Middle Full-Width Panel: Enabled Partner Payout Methods */}
                <div className="aff-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <div>
                      <h3 className="aff-card-title">{t('Enabled Partner Payout Methods')}</h3>
                      <p className="aff-card-sub">
                        {t('Select which local and international payout rails partners can choose during onboarding and in settings.')}
                      </p>
                    </div>
                    <span className="aff-brand-badge">
                      {draftMethods.length} / {ALL_PAYOUT_METHODS.length} {t('Enabled')}
                    </span>
                  </div>

                  <div className="aff-payout-grid">
                    {ALL_PAYOUT_METHODS.map(method => {
                      const checked = draftMethods.includes(method.id);
                      return (
                        <button
                          key={method.id}
                          type="button"
                          aria-pressed={checked}
                          className={`aff-payout-tile${checked ? ' is-checked' : ''}`}
                          onClick={() => handleTogglePayoutMethod(method.id)}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                            <CreditCard size={16} style={{ color: checked ? '#7c3aed' : 'var(--aff-muted)', flexShrink: 0 }} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {t(method.label)}
                            </span>
                          </span>
                          <span className="aff-payout-check" aria-hidden="true">
                            <Check size={13} strokeWidth={2.8} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Bottom Full-Width Governance Switches */}
                <div className="aff-governance-grid">
                  <div
                    className={`aff-switch-card${draftAutoApprove ? ' is-on' : ''}`}
                    onClick={() => setDraftAutoApprove(v => !v)}
                  >
                    <div>
                      <strong style={{ display: 'block', fontSize: 13.5, color: 'var(--aff-text)' }}>
                        {t('Auto-approve generated commissions')}
                      </strong>
                      <small style={{ color: 'var(--aff-muted)', fontSize: 12, lineHeight: 1.45 }}>
                        {t('When enabled, new commissions start as Approved instead of Pending verification.')}
                      </small>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draftAutoApprove}
                      aria-label={t('Auto-approve generated commissions')}
                      className={`aff-pill-switch${draftAutoApprove ? ' is-on' : ''}`}
                      onClick={e => {
                        e.stopPropagation();
                        setDraftAutoApprove(v => !v);
                      }}
                    >
                      <span className="aff-pill-switch-thumb" />
                    </button>
                  </div>

                  <div
                    className={`aff-switch-card${draftMaturityNotifications ? ' is-on' : ''}`}
                    onClick={() => setDraftMaturityNotifications(v => !v)}
                  >
                    <div>
                      <strong style={{ display: 'block', fontSize: 13.5, color: 'var(--aff-text)' }}>
                        {t('Maturity & payout notifications')}
                      </strong>
                      <small style={{ color: 'var(--aff-muted)', fontSize: 12, lineHeight: 1.45 }}>
                        {t('Log and send alerts when commissions finish their countdown and become eligible for payout.')}
                      </small>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draftMaturityNotifications}
                      aria-label={t('Maturity & payout notifications')}
                      className={`aff-pill-switch${draftMaturityNotifications ? ' is-on' : ''}`}
                      onClick={e => {
                        e.stopPropagation();
                        setDraftMaturityNotifications(v => !v);
                      }}
                    >
                      <span className="aff-pill-switch-thumb" />
                    </button>
                  </div>

                  <div
                    className={`aff-switch-card${draftProgramActive ? ' is-on' : ''}`}
                    onClick={() => setDraftProgramActive(v => !v)}
                  >
                    <div>
                      <strong style={{ display: 'block', fontSize: 13.5, color: 'var(--aff-text)' }}>
                        {t('Accept new public affiliate applications')}
                      </strong>
                      <small style={{ color: 'var(--aff-muted)', fontSize: 12, lineHeight: 1.45 }}>
                        {t('Allow prospective partners to submit applications at /affiliate/apply.')}
                      </small>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draftProgramActive}
                      aria-label={t('Accept new public affiliate applications')}
                      className={`aff-pill-switch${draftProgramActive ? ' is-on' : ''}`}
                      onClick={e => {
                        e.stopPropagation();
                        setDraftProgramActive(v => !v);
                      }}
                    >
                      <span className="aff-pill-switch-thumb" />
                    </button>
                  </div>
                </div>

                {/* Full-Width Save Bar */}
                <div className="aff-settings-footer-bar">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className={`aff-status-badge ${draftProgramActive ? 'aff-status--active' : 'aff-status--suspended'}`}>
                      {t(draftProgramActive ? 'Program Active' : 'Applications Paused')}
                    </span>
                    <small style={{ fontSize: 12, color: 'var(--aff-muted)' }}>
                      {t('Changes apply immediately to new signups and future commission events.')}
                    </small>
                  </div>
                  <button type="submit" className="aff-primary-btn" disabled={savingSettings}>
                    {savingSettings && <LoaderCircle size={16} className="animate-spin" />}
                    <span>{t(savingSettings ? 'Saving Settings…' : 'Save Program Settings')}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          )}
        </AnimatePresence>
      )}

      {/* ====================================================================
          SLIDE-OVER DRAWER: AFFILIATE PARTNER DETAILS
         ==================================================================== */}
      <AnimatePresence>
        {selectedAffiliate && (
          <motion.div
            className="aff-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={e => {
              if (e.target === e.currentTarget) setSelectedAffiliateId(null);
            }}
          >
            <motion.aside
              className="aff-drawer"
              initial={reducedMotion ? false : { x: '100%' }}
              animate={{ x: 0 }}
              exit={reducedMotion ? undefined : { x: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              role="dialog"
              aria-modal="true"
              aria-label={selectedAffiliate.name}
            >
              <div className="aff-drawer-head">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>{selectedAffiliate.name}</h2>
                    <span className={`aff-status-badge aff-status--${selectedAffiliate.status}`}>
                      {t(statusLabel(selectedAffiliate.status))}
                    </span>
                  </div>
                  <small style={{ color: 'var(--aff-muted)', fontSize: 12 }}>
                    {selectedAffiliate.email} {selectedAffiliate.phone ? `· ${selectedAffiliate.phone}` : ''}
                  </small>
                </div>
                <button
                  type="button"
                  className="aff-secondary-btn"
                  style={{ width: 34, height: 34, padding: 0 }}
                  onClick={() => setSelectedAffiliateId(null)}
                  aria-label={t('Close details')}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="aff-drawer-body">
                {/* Quick Actions in Drawer */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {selectedAffiliate.status === 'pending' && (
                    <>
                      <button
                        type="button"
                        className="aff-primary-btn"
                        style={{ minHeight: 36, fontSize: 12.5 }}
                        disabled={busyActionId === selectedAffiliate.id}
                        onClick={() => void handleApproveAffiliate(selectedAffiliate)}
                      >
                        <Check size={14} />
                        <span>{t('Approve Partner')}</span>
                      </button>
                      <button
                        type="button"
                        className="aff-secondary-btn"
                        onClick={() => {
                          setRejectModalAff(selectedAffiliate);
                          setRejectReason('');
                        }}
                      >
                        <XCircle size={14} />
                        <span>{t('Reject')}</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="aff-secondary-btn"
                    onClick={() => openEditCommissionModal(selectedAffiliate)}
                  >
                    <Percent size={14} />
                    <span>
                      {t('Edit Commission')} ({effectiveAffiliateRate(selectedAffiliate, settings)}%)
                    </span>
                  </button>
                  <button
                    type="button"
                    className="aff-secondary-btn"
                    disabled={busyActionId === selectedAffiliate.id}
                    onClick={() => void handleToggleNotifications(selectedAffiliate)}
                  >
                    {selectedAffiliate.notificationsEnabled ? <Bell size={14} /> : <BellOff size={14} />}
                    <span>
                      {selectedAffiliate.notificationsEnabled ? t('Notifications On') : t('Notifications Muted')}
                    </span>
                  </button>
                  {getEligibleCommissionsForAffiliate(selectedAffiliate.id).length > 0 && (
                    <button
                      type="button"
                      className="aff-primary-btn"
                      style={{ minHeight: 36, fontSize: 12.5 }}
                      onClick={() => openPayoutCheckoutForAffiliate(selectedAffiliate)}
                    >
                      <Wallet size={14} />
                      <span>{t('Pay Out Eligible')}</span>
                    </button>
                  )}
                  {selectedAffiliate.status !== 'pending' && (
                    <button
                      type="button"
                      className="aff-secondary-btn"
                      disabled={busyActionId === selectedAffiliate.id}
                      onClick={() => void handleToggleSuspend(selectedAffiliate)}
                    >
                      <span>{t(selectedAffiliate.status === 'active' ? 'Suspend Partner' : 'Activate Partner')}</span>
                    </button>
                  )}
                </div>

                {/* Unique Referral Link */}
                {selectedAffiliate.refCode && (
                  <div className="aff-copy-box">
                    <span className="aff-copy-url">{buildReferralLink(selectedAffiliate.refCode)}</span>
                    <button
                      type="button"
                      className="aff-primary-btn"
                      style={{ minHeight: 32, padding: '5px 12px', fontSize: 12 }}
                      onClick={() =>
                        copyToClipboard(buildReferralLink(selectedAffiliate.refCode), 'Referral link')
                      }
                    >
                      <Copy size={13} />
                      <span>{t('Copy')}</span>
                    </button>
                  </div>
                )}

                {/* Individual KPI Summary */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
                  <div className="aff-card" style={{ padding: 14 }}>
                    <span className="aff-kpi-label">{t('Clicks → Referred Admins')}</span>
                    <strong className="aff-tabular" style={{ display: 'block', fontSize: 19, marginTop: 4 }}>
                      {selectedAffiliate.totalClicks} → {selectedAffiliate.totalSignups}
                    </strong>
                    <small className="aff-kpi-sub">
                      {selectedAffiliate.activePaidAdmins} {t('Active Paid Admins')}
                    </small>
                  </div>
                  <div className="aff-card" style={{ padding: 14 }}>
                    <span className="aff-kpi-label">{t('Gross Revenue / Commission')}</span>
                    <strong className="aff-tabular" style={{ display: 'block', fontSize: 19, marginTop: 4, color: '#10b981' }}>
                      {formatUsd(selectedAffiliate.totalCommissionUsd)}
                    </strong>
                    <small className="aff-kpi-sub">
                      {t('From')} {formatUsd(selectedAffiliate.grossRevenueUsd)} {t('gross')}
                    </small>
                  </div>
                </div>

                {/* Individual Performance Chart */}
                <AffiliateTimeSeriesChart
                  title="Partner Performance Over Time"
                  subtitle="Individual referred revenue and commission history"
                  commissions={commissions.filter(c => c.affiliateId === selectedAffiliate.id)}
                  clicks={clicks.filter(c => c.affiliateId === selectedAffiliate.id)}
                  referrals={referrals.filter(r => r.affiliateId === selectedAffiliate.id)}
                  showGrossRevenue
                />

                {/* Application Answers & Payout Details */}
                <div className="aff-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <h4 style={{ margin: 0, fontSize: 14, fontWeight: 750 }}>{t('Application & Payout Profile')}</h4>
                  <div style={{ display: 'grid', gap: 8, fontSize: 12.5 }}>
                    <div>
                      <span style={{ color: 'var(--aff-muted)' }}>{t('Niche / Industry')}: </span>
                      <strong>{t(nicheLabel(selectedAffiliate.niche))}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--aff-muted)' }}>{t('Experience & Reach')}: </span>
                      <span>{selectedAffiliate.experience || '—'}</span>
                    </div>
                    {selectedAffiliate.socialUrl && (
                      <div>
                        <span style={{ color: 'var(--aff-muted)' }}>{t('Website / Social')}: </span>
                        <a
                          href={selectedAffiliate.socialUrl}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: '#7c3aed', wordBreak: 'break-all' }}
                        >
                          {selectedAffiliate.socialUrl}
                        </a>
                      </div>
                    )}
                    <div>
                      <span style={{ color: 'var(--aff-muted)' }}>{t('Heard About UpKlick')}: </span>
                      <span>{selectedAffiliate.heardFrom || '—'}</span>
                    </div>
                    <div>
                      <span style={{ color: 'var(--aff-muted)' }}>{t('Promotion Plan')}: </span>
                      <p style={{ margin: '4px 0 0', color: 'var(--aff-text-secondary)', lineHeight: 1.5 }}>
                        {selectedAffiliate.promotionPlan || '—'}
                      </p>
                    </div>
                    <div style={{ paddingTop: 8, borderTop: '1px solid var(--aff-border)' }}>
                      <span style={{ color: 'var(--aff-muted)' }}>{t('Payout Preference')}: </span>
                      <strong>{t(payoutMethodLabel(selectedAffiliate.payoutMethod))}</strong>
                      {selectedAffiliate.payoutDetails && (
                        <div style={{ marginTop: 3, fontSize: 12, color: 'var(--aff-text-secondary)' }}>
                          {selectedAffiliate.payoutDetails}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Referred Admins List */}
                <div className="aff-card" style={{ padding: 16 }}>
                  <h4 style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 750 }}>
                    {t('Referred Admins')} ({referrals.filter(r => r.affiliateId === selectedAffiliate.id).length})
                  </h4>
                  {referrals.filter(r => r.affiliateId === selectedAffiliate.id).length === 0 ? (
                    <small style={{ color: 'var(--aff-muted)' }}>{t('No referred Admins yet.')}</small>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {referrals
                        .filter(r => r.affiliateId === selectedAffiliate.id)
                        .map(ref => {
                          const adm = resolveAdminDisplay(ref.adminId, ref.maskedName, ref.maskedEmail);
                          const startDateIso = ref.activatedAt || ref.lastPaymentAt || ref.signupDate;
                          const maturity = computeActualActiveDays({
                            activatedAt: startDateIso,
                            maturesAt: ref.maturesAt,
                            qualificationDays: ref.qualificationDays,
                            fallbackDays: effectiveAffiliateQualificationDays(selectedAffiliate, settings),
                          });
                          const isPaidRef = ref.paymentsCount > 0 || ref.status === 'active_paid';
                          const pct = Math.max(0, Math.min(100, maturity.progressPct));
                          return (
                            <div key={ref.id} className="aff-ref-card">
                              <div className="aff-ref-card-top">
                                <div className="aff-ref-card-identity">
                                  <span className="aff-ref-avatar" aria-hidden="true">
                                    {initialsOf(adm.name || adm.email)}
                                  </span>
                                  <div className="aff-partner-copy">
                                    <strong className="aff-partner-name" dir="auto" style={{ fontSize: 12.5 }}>
                                      {adm.name}
                                    </strong>
                                    <span className="aff-partner-email" dir="ltr" style={{ fontSize: 11 }}>
                                      {adm.email}
                                    </span>
                                  </div>
                                </div>
                                <span className={`aff-status-badge aff-status--${ref.status}`}>
                                  {t(statusLabel(ref.status))}
                                </span>
                              </div>
                              <div className="aff-ref-card-plan">
                                <span className="aff-ref-plan-pill">{ref.currentPlanName}</span>
                                <span className="aff-cell-sub">
                                  {formatShortDate(startDateIso)}
                                  {isPaidRef && maturity.maturesAt && !maturity.matured
                                    ? ` → ${formatShortDate(maturity.maturesAt)}`
                                    : ''}
                                </span>
                              </div>
                              <div className="aff-ref-maturity">
                                {isPaidRef && (
                                  <>
                                    <div className="aff-maturity-meta">
                                      <span>
                                        <strong className="aff-tabular">{maturity.activeDays}d</strong> {t('of')}{' '}
                                        <strong className="aff-tabular">{maturity.totalDays}d</strong> {t('active')}
                                      </span>
                                      <span className="aff-tabular" style={{ fontWeight: 700, color: maturity.matured ? '#059669' : '#d97706' }}>
                                        {maturity.matured ? '100%' : `${pct}%`}
                                      </span>
                                    </div>
                                    <div className="aff-maturity-track" aria-hidden="true">
                                      <div
                                        className={`aff-maturity-fill${maturity.matured ? ' is-matured' : ''}`}
                                        style={{ width: `${maturity.matured ? 100 : pct}%` }}
                                      />
                                    </div>
                                  </>
                                )}
                                <div className="aff-ref-maturity-row">
                                  {isPaidRef ? (
                                    maturity.matured ? (
                                      <span className="aff-status-badge aff-status--approved" style={{ fontSize: 10.5 }}>
                                        {t('Matured / Eligible')}
                                      </span>
                                    ) : (
                                      <span className="aff-status-badge aff-status--pending" style={{ fontSize: 10.5 }}>
                                        {maturity.remainingDays} {t('days left')}
                                      </span>
                                    )
                                  ) : (
                                    <span style={{ fontSize: 11, color: 'var(--aff-muted)' }}>
                                      {t('Awaiting first payment')} · {maturity.activeDays}d
                                    </span>
                                  )}
                                  <span className="aff-tabular" style={{ fontSize: 11.5 }}>
                                    {formatUsd(ref.totalGrossUsd)} ({t('Comm')}: <strong style={{ color: '#059669' }}>{formatUsd(ref.totalCommissionUsd)}</strong>)
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ====================================================================
          FIX #3: ALWAYS-EDITABLE COMMISSION % MODAL WITH LIVE PREVIEW
         ==================================================================== */}
      <AnimatePresence>
        {editCommissionAff && (
          <motion.div
            className="aff-overlay aff-overlay--center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={e => {
              if (e.target === e.currentTarget) setEditCommissionAff(null);
            }}
          >
            <motion.form
              onSubmit={handleSaveCommissionOverride}
              className="aff-modal-card"
              initial={reducedMotion ? false : { scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={reducedMotion ? undefined : { scale: 0.96, opacity: 0 }}
              style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 17.5, fontWeight: 800 }}>
                    {t('Edit Commission Rate')}
                  </h3>
                  <small style={{ color: 'var(--aff-muted)', fontSize: 12.5 }}>
                    {editCommissionAff.name} · {editCommissionAff.email}
                  </small>
                </div>
                <button
                  type="button"
                  className="aff-secondary-btn"
                  style={{ width: 32, height: 32, minHeight: 32, padding: 0 }}
                  onClick={() => setEditCommissionAff(null)}
                  aria-label={t('Close dialog')}
                >
                  <X size={15} />
                </button>
              </div>

              {/* Segmented Mode Switcher: Platform Default vs Custom Rate */}
              <div className="aff-segmented-toggle" role="group" aria-label={t('Commission rate mode')}>
                <button
                  type="button"
                  className={`aff-segmented-opt${commInheritRate ? ' is-active' : ''}`}
                  onClick={() => {
                    setCommInheritRate(true);
                    setCommRateInput(String(settings.defaultCommissionRate));
                  }}
                >
                  {t('Platform Default')} ({settings.defaultCommissionRate}%)
                </button>
                <button
                  type="button"
                  className={`aff-segmented-opt${!commInheritRate ? ' is-active' : ''}`}
                  onClick={() => setCommInheritRate(false)}
                >
                  {t('Custom Partner Rate')}
                </button>
              </div>

              {/* Always-Visible Numeric Commission Rate (%) Input + Quick % Chips */}
              <div className="aff-field">
                <label htmlFor="aff-edit-comm-pct" className="aff-label">
                  <span>{t('Commission Rate (%)')}</span>
                  <small style={{ color: commInheritRate ? 'var(--aff-muted)' : '#7c3aed', fontWeight: 700 }}>
                    {commInheritRate ? t('Using platform default') : t('Custom override active')}
                  </small>
                </label>
                <div className="aff-input-wrap">
                  <input
                    id="aff-edit-comm-pct"
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    className="aff-input aff-input--with-trail aff-tabular"
                    style={{ fontSize: 16, fontWeight: 750 }}
                    value={commInheritRate ? String(settings.defaultCommissionRate) : commRateInput}
                    onFocus={() => {
                      if (commInheritRate) {
                        setCommInheritRate(false);
                        setCommRateInput(String(settings.defaultCommissionRate));
                      }
                    }}
                    onChange={e => {
                      if (commInheritRate) setCommInheritRate(false);
                      setCommRateInput(e.target.value);
                    }}
                    required={!commInheritRate}
                  />
                  <span className="aff-input-suffix">%</span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                  {[5, 10, 15, 20, 25, 30].map(preset => {
                    const isSelectedPreset = !commInheritRate && Number(commRateInput) === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        className={`aff-preset-chip${isSelectedPreset ? ' is-active' : ''}`}
                        onClick={() => {
                          setCommInheritRate(false);
                          setCommRateInput(String(preset));
                        }}
                      >
                        {preset}%
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Select: Recurrence Rule */}
              <div className="aff-field">
                <label htmlFor="aff-edit-recurrence" className="aff-label">
                  <span>{t('Commission Recurrence Rule')}</span>
                </label>
                <AffiliateSelect
                  id="aff-edit-recurrence"
                  value={commTypeInput}
                  onValueChange={val => setCommTypeInput(val as AffiliateCommissionOverrideType)}
                  options={modalRecurrenceOptions}
                />
              </div>

              {/* Optional Per-Affiliate Maturity Countdown Override */}
              <div className="aff-field">
                <label htmlFor="aff-edit-qual-days" className="aff-label">
                  <span>{t('Maturity Countdown (Days)')}</span>
                  <button
                    type="button"
                    style={{ border: 0, background: 'transparent', color: '#7c3aed', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                    onClick={() => {
                      const next = !commInheritQualDays;
                      setCommInheritQualDays(next);
                      setCommQualDaysInput(String(settings.qualificationDays));
                    }}
                  >
                    {commInheritQualDays ? t('Set Custom Days') : `${t('Use Global')} (${settings.qualificationDays}d)`}
                  </button>
                </label>
                <input
                  id="aff-edit-qual-days"
                  type="number"
                  min={0}
                  max={365}
                  step={1}
                  className="aff-input aff-tabular"
                  value={commInheritQualDays ? String(settings.qualificationDays) : commQualDaysInput}
                  disabled={commInheritQualDays}
                  onChange={e => setCommQualDaysInput(e.target.value)}
                />
              </div>

              {/* Live Calculation Preview on a $99.00/mo Plan */}
              <div className="aff-split-preview">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
                  <span style={{ fontWeight: 700, color: 'var(--aff-text-secondary)' }}>
                    {t('Live Split Preview ($99.00/mo plan)')}
                  </span>
                  <strong className="aff-tabular" style={{ color: '#7c3aed' }}>
                    {modalPreviewRate}%
                  </strong>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div style={{ padding: '9px 12px', borderRadius: 10, background: 'var(--aff-surface)', border: '1px solid var(--aff-border)' }}>
                    <small style={{ display: 'block', fontSize: 11, color: 'var(--aff-muted)' }}>
                      {t('Partner Earns')}
                    </small>
                    <strong className="aff-tabular" style={{ fontSize: 16, color: '#10b981' }}>
                      {formatUsd(modalPartnerShare)}
                    </strong>
                  </div>
                  <div style={{ padding: '9px 12px', borderRadius: 10, background: 'var(--aff-surface)', border: '1px solid var(--aff-border)' }}>
                    <small style={{ display: 'block', fontSize: 11, color: 'var(--aff-muted)' }}>
                      {t('UpKlick Net Share')}
                    </small>
                    <strong className="aff-tabular" style={{ fontSize: 16, color: 'var(--aff-text)' }}>
                      {formatUsd(modalNetShare)}
                    </strong>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 2 }}>
                <button type="button" className="aff-secondary-btn" onClick={() => setEditCommissionAff(null)}>
                  {t('Cancel')}
                </button>
                <button
                  type="submit"
                  className="aff-primary-btn"
                  style={{ minHeight: 40 }}
                  disabled={busyActionId === editCommissionAff.id}
                >
                  {busyActionId === editCommissionAff.id && <LoaderCircle size={15} className="animate-spin" />}
                  <span>{t('Save Commission Rule')}</span>
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ====================================================================
          MODAL: REJECT AFFILIATE APPLICATION
         ==================================================================== */}
      <AnimatePresence>
        {rejectModalAff && (
          <motion.div
            className="aff-overlay aff-overlay--center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={e => {
              if (e.target === e.currentTarget) setRejectModalAff(null);
            }}
          >
            <motion.form
              onSubmit={handleConfirmReject}
              className="aff-modal-card"
              initial={reducedMotion ? false : { scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={reducedMotion ? undefined : { scale: 0.95, opacity: 0 }}
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                {t('Reject Affiliate Application')} — {rejectModalAff.name}
              </h3>
              <label className="aff-field">
                <span className="aff-label">{t('Reason Note (Optional)')}</span>
                <textarea
                  className="aff-textarea"
                  maxLength={400}
                  placeholder={t('Optional feedback shown to the applicant…')}
                  value={rejectReason}
                  onChange={e => setRejectReason(e.target.value)}
                />
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="aff-secondary-btn" onClick={() => setRejectModalAff(null)}>
                  {t('Cancel')}
                </button>
                <button
                  type="submit"
                  className="aff-primary-btn"
                  style={{ minHeight: 38, background: '#dc2626' }}
                  disabled={busyActionId === rejectModalAff.id}
                >
                  {t('Confirm Reject')}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ====================================================================
          MODAL: PAYOUT CHECKOUT MODAL (MATCHES WORKSPACE CHECKOUT UX)
         ==================================================================== */}
      {checkoutPayoutState && (
        <AffiliatePayoutCheckoutModal
          affiliate={checkoutPayoutState.affiliate}
          commissions={checkoutPayoutState.commissions}
          onClose={() => setCheckoutPayoutState(null)}
          onSuccess={() => {
            // Live Firestore listener updates balances, commissions & payout history automatically
          }}
        />
      )}

      {/* ====================================================================
          MODAL: REVERSE COMMISSION
         ==================================================================== */}
      <AnimatePresence>
        {reverseModalComm && (
          <motion.div
            className="aff-overlay aff-overlay--center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={e => {
              if (e.target === e.currentTarget) setReverseModalComm(null);
            }}
          >
            <motion.form
              onSubmit={handleConfirmReverse}
              className="aff-modal-card"
              initial={reducedMotion ? false : { scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={reducedMotion ? undefined : { scale: 0.95, opacity: 0 }}
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                {t('Reverse Commission Entry')}
              </h3>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--aff-text-secondary)' }}>
                {t('Reversing')} <b>{formatUsd(reverseModalComm.commissionAmount)}</b>{' '}
                {t('will deduct this amount from the affiliate balance.')}
              </p>
              <label className="aff-field">
                <span className="aff-label">{t('Reversal Reason (Optional)')}</span>
                <input
                  type="text"
                  maxLength={300}
                  className="aff-input"
                  placeholder={t('e.g. Subscription refunded or chargeback')}
                  value={reverseReason}
                  onChange={e => setReverseReason(e.target.value)}
                />
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="aff-secondary-btn" onClick={() => setReverseModalComm(null)}>
                  {t('Cancel')}
                </button>
                <button
                  type="submit"
                  className="aff-primary-btn"
                  style={{ minHeight: 38, background: '#dc2626' }}
                  disabled={busyActionId === reverseModalComm.id}
                >
                  {t('Confirm Reversal')}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
