import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowDownToLine,
  Ban,
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  DollarSign,
  ExternalLink,
  Eye,
  Handshake,
  LoaderCircle,
  Percent,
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
import { usePlatformAccounts } from '../../backend/superAdmin';
import { showToast } from '../../utils/toast';
import { exportCsv } from './adminData';
import {
  AFFILIATE_NICHES,
  ALL_PAYOUT_METHODS,
  approveAffiliateApplication,
  buildReferralLink,
  decideAffiliateCommission,
  effectiveAffiliateCommissionType,
  effectiveAffiliateRate,
  rejectAffiliateApplication,
  saveAffiliateProgramSettings,
  setAffiliateAccountStatus,
  updateAffiliateCommissionConfig,
  useSuperAdminAffiliatesData,
  type AffiliateCommissionOverrideType,
  type AffiliateCommissionRecord,
  type AffiliatePayoutMethod,
  type AffiliateRecord,
  type AffiliateStatus,
} from '../../backend/affiliates';
import {
  AffiliateConversionFunnel,
  AffiliateLeaderboardChart,
  AffiliateTimeSeriesChart,
  formatUsd,
} from '../affiliate/AffiliateCharts';
import '../affiliate/affiliate.css';

type SuperAdminAffiliateTab = 'overview' | 'directory' | 'ledger' | 'settings';

function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function statusLabel(status: string): string {
  switch (status) {
    case 'active':
      return 'Active';
    case 'pending':
      return 'Pending';
    case 'rejected':
      return 'Rejected';
    case 'suspended':
      return 'Suspended';
    case 'approved':
      return 'Approved';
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
  return ALL_PAYOUT_METHODS.find(m => m.id === id)?.label || id;
}

function nicheLabel(id: string): string {
  return AFFILIATE_NICHES.find(n => n.id === id)?.label || id;
}

export const SuperAdminAffiliatesPage: React.FC = () => {
  const reducedMotion = useReducedMotion();
  const { affiliates, referrals, commissions, clicks, settings, loading, error } =
    useSuperAdminAffiliatesData(true);
  const platformAccounts = usePlatformAccounts();

  const [activeTab, setActiveTab] = useState<SuperAdminAffiliateTab>('overview');

  // Directory filters
  const [dirStatus, setDirStatus] = useState<'all' | AffiliateStatus>('all');
  const [dirSearch, setDirSearch] = useState('');
  const [dirSort, setDirSort] = useState<'newest' | 'revenue' | 'conversions' | 'signups'>('newest');

  // Ledger filters
  const [ledgerStatus, setLedgerStatus] = useState<'all' | 'pending' | 'approved' | 'paid' | 'reversed'>('all');
  const [ledgerSearch, setLedgerSearch] = useState('');

  // Active modals / slide-over drawer
  const [selectedAffiliateId, setSelectedAffiliateId] = useState<string | null>(null);
  const [editCommissionAff, setEditCommissionAff] = useState<AffiliateRecord | null>(null);
  const [commRateInput, setCommRateInput] = useState<string>('');
  const [commInheritRate, setCommInheritRate] = useState<boolean>(true);
  const [commTypeInput, setCommTypeInput] = useState<AffiliateCommissionOverrideType>('inherit');

  const [rejectModalAff, setRejectModalAff] = useState<AffiliateRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [payModalComm, setPayModalComm] = useState<AffiliateCommissionRecord | null>(null);
  const [payoutRefNote, setPayoutRefNote] = useState('');

  const [reverseModalComm, setReverseModalComm] = useState<AffiliateCommissionRecord | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const [busyActionId, setBusyActionId] = useState<string>('');

  // Program settings form draft
  const [draftRate, setDraftRate] = useState<number>(settings.defaultCommissionRate);
  const [draftType, setDraftType] = useState<'recurring' | 'first_payment'>(settings.commissionType);
  const [draftWindow, setDraftWindow] = useState<number>(settings.attributionWindowDays);
  const [draftMinPayout, setDraftMinPayout] = useState<number>(settings.minPayoutThreshold);
  const [draftAutoApprove, setDraftAutoApprove] = useState<boolean>(settings.autoApproveCommissions);
  const [draftMethods, setDraftMethods] = useState<AffiliatePayoutMethod[]>(settings.payoutMethods);
  const [draftProgramActive, setDraftProgramActive] = useState<boolean>(settings.programActive);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setDraftRate(settings.defaultCommissionRate);
    setDraftType(settings.commissionType);
    setDraftWindow(settings.attributionWindowDays);
    setDraftMinPayout(settings.minPayoutThreshold);
    setDraftAutoApprove(settings.autoApproveCommissions);
    setDraftMethods(settings.payoutMethods);
    setDraftProgramActive(settings.programActive);
  }, [settings]);

  // Admin lookup map so Super Admin sees unmasked Admin Name & Email
  const adminAccountMap = useMemo(() => {
    const map = new Map<string, { name: string; email: string }>();
    for (const acc of platformAccounts.data) {
      map.set(acc.id, { name: acc.name, email: acc.email });
    }
    return map;
  }, [platformAccounts.data]);

  const resolveAdminDisplay = (adminId: string, fallbackName: string, fallbackEmail: string) => {
    const real = adminAccountMap.get(adminId);
    return {
      name: real?.name || fallbackName,
      email: real?.email || fallbackEmail,
    };
  };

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
  }, [commissions, ledgerStatus, ledgerSearch, adminAccountMap]);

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
  };

  const handleSaveCommissionOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCommissionAff || busyActionId) return;
    const parsedRate = commInheritRate ? null : Number(commRateInput);
    if (!commInheritRate && (!Number.isFinite(parsedRate) || parsedRate! < 0 || parsedRate! > 100)) {
      showToast.error(t('Enter a valid commission percentage between 0 and 100.'));
      return;
    }
    setBusyActionId(editCommissionAff.id);
    try {
      await updateAffiliateCommissionConfig({
        affiliateId: editCommissionAff.id,
        commissionRate: parsedRate,
        commissionType: commTypeInput,
      });
      showToast.success(t('Commission configuration updated.'));
      setEditCommissionAff(null);
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setBusyActionId('');
    }
  };

  const handleApproveCommission = async (comm: AffiliateCommissionRecord) => {
    if (busyActionId) return;
    setBusyActionId(comm.id);
    try {
      await decideAffiliateCommission({ commissionId: comm.id, decision: 'approved' });
      showToast.success(t('Commission marked as approved for payout.'));
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setBusyActionId('');
    }
  };

  const handleConfirmMarkPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalComm || busyActionId) return;
    setBusyActionId(payModalComm.id);
    try {
      await decideAffiliateCommission({
        commissionId: payModalComm.id,
        decision: 'paid',
        payoutReference: payoutRefNote.trim(),
      });
      showToast.success(t('Commission payout recorded as Paid.'));
      setPayModalComm(null);
      setPayoutRefNote('');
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
        minPayoutThreshold: Math.max(0, draftMinPayout),
        autoApproveCommissions: draftAutoApprove,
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

  return (
    <div className="sa-aff-wrap" style={{ width: '100%', maxWidth: 1460, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 16,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 11, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#a78bfa' }}>
            <Handshake size={14} />
            <span>{t('PARTNER & REVENUE ATTRIBUTION')}</span>
          </div>
          <h1 style={{ margin: '4px 0 4px', fontSize: 26, fontWeight: 800, letterSpacing: '-0.03em', color: 'var(--aff-text)' }}>
            {t('Affiliate Management')}
          </h1>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--aff-muted)' }}>
            {t('Manage partner applications, custom commission tiers, referred Admin attribution, and auditable payouts.')}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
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

      {/* Animated Sub-Tabs */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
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
                    layoutId="sa-affiliate-active-tab"
                    className="aff-tab-indicator"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  />
                )}
                <Icon size={14} />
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
        <div className="aff-error-alert" role="alert">
          <span>{t(error)}</span>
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
                    sub: kpis.pendingCount > 0 ? t('Awaiting Super Admin review') : t('Approval queue is clear'),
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
              style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
            >
              <div
                className="aff-card"
                style={{
                  padding: '14px 16px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                {/* Status Filter Pills */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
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
                      className={dirStatus === pill.id ? 'aff-primary-btn' : 'aff-secondary-btn'}
                      style={{ minHeight: 34, padding: '5px 12px', fontSize: 12 }}
                      onClick={() => setDirStatus(pill.id)}
                    >
                      <span>{t(pill.label)}</span>
                      <span style={{ opacity: 0.82, fontSize: 11 }}>({pill.count})</span>
                    </button>
                  ))}
                </div>

                {/* Search & Sort */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', flex: '1 1 320px', justifyContent: 'flex-end' }}>
                  <div className="aff-input-wrap" style={{ minWidth: 220, flex: '1 1 220px', maxWidth: 320 }}>
                    <span className="aff-input-icon">
                      <Search size={14} />
                    </span>
                    <input
                      type="search"
                      className="aff-input aff-input--with-icon"
                      style={{ paddingBlock: 7, fontSize: 12.5 }}
                      placeholder={t('Search name, email, or referral code…')}
                      value={dirSearch}
                      onChange={e => setDirSearch(e.target.value)}
                    />
                  </div>
                  <select
                    className="aff-select"
                    style={{ width: 'auto', paddingBlock: 7, fontSize: 12.5 }}
                    value={dirSort}
                    onChange={e => setDirSort(e.target.value as typeof dirSort)}
                    aria-label={t('Sort affiliates')}
                  >
                    <option value="newest">{t('Sort: Newest First')}</option>
                    <option value="revenue">{t('Sort: Highest Revenue')}</option>
                    <option value="conversions">{t('Sort: Most Conversions')}</option>
                    <option value="signups">{t('Sort: Most Referred Admins')}</option>
                  </select>
                </div>
              </div>

              {/* Affiliates Table */}
              <div className="aff-table-wrap">
                <table className="aff-table">
                  <thead>
                    <tr>
                      <th>{t('Affiliate Partner')}</th>
                      <th>{t('Referral Code')}</th>
                      <th>{t('Status')}</th>
                      <th>{t('Commission %')}</th>
                      <th>{t('Clicks / Admins')}</th>
                      <th>{t('Gross Revenue')}</th>
                      <th>{t('Earned / Pending')}</th>
                      <th>{t('Joined')}</th>
                      <th>{t('Actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAffiliates.map(aff => {
                      const effRate = effectiveAffiliateRate(aff, settings);
                      const effType = effectiveAffiliateCommissionType(aff, settings);
                      const isBusy = busyActionId === aff.id;
                      return (
                        <tr key={aff.id}>
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                              <strong style={{ fontSize: 13.5 }}>{aff.name}</strong>
                              <span style={{ fontSize: 11.5, color: 'var(--aff-muted)' }}>{aff.email}</span>
                              <span style={{ fontSize: 11, color: '#a78bfa' }}>{t(nicheLabel(aff.niche))}</span>
                            </div>
                          </td>
                          <td>
                            {aff.refCode ? (
                              <button
                                type="button"
                                className="aff-secondary-btn"
                                style={{ minHeight: 28, padding: '3px 9px', fontSize: 11.5 }}
                                onClick={() => copyToClipboard(buildReferralLink(aff.refCode), 'Referral link')}
                                title={t('Copy referral link')}
                              >
                                <strong>{aff.refCode}</strong>
                                <Copy size={12} />
                              </button>
                            ) : (
                              <span style={{ color: 'var(--aff-muted)', fontSize: 12 }}>
                                {t('Generated on approval')}
                              </span>
                            )}
                          </td>
                          <td>
                            <span className={`aff-status-badge aff-status--${aff.status}`}>
                              {t(statusLabel(aff.status))}
                            </span>
                          </td>
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                              <strong>
                                {effRate}%{' '}
                                {aff.commissionRate !== null && (
                                  <small style={{ color: '#a78bfa', fontWeight: 600 }}>({t('Custom')})</small>
                                )}
                              </strong>
                              <small style={{ fontSize: 11, color: 'var(--aff-muted)' }}>
                                {effType === 'recurring' ? t('Recurring') : t('First payment')}
                              </small>
                            </div>
                          </td>
                          <td>
                            <div style={{ fontSize: 12.5 }}>
                              <b>{aff.totalClicks}</b> {t('clicks')} · <b>{aff.totalSignups}</b> {t('admins')}
                              <div style={{ fontSize: 11, color: '#10b981' }}>
                                {aff.activePaidAdmins} {t('paid')}
                              </div>
                            </div>
                          </td>
                          <td>
                            <strong>{formatUsd(aff.grossRevenueUsd)}</strong>
                          </td>
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                              <strong style={{ color: '#10b981' }}>{formatUsd(aff.totalCommissionUsd)}</strong>
                              <small style={{ fontSize: 11, color: 'var(--aff-muted)' }}>
                                {t('Pending')}: {formatUsd(aff.pendingCommissionUsd)}
                              </small>
                            </div>
                          </td>
                          <td style={{ whiteSpace: 'nowrap', fontSize: 12, color: 'var(--aff-muted)' }}>
                            {formatShortDate(aff.createdAt)}
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              {aff.status === 'pending' && (
                                <>
                                  <button
                                    type="button"
                                    className="aff-primary-btn"
                                    style={{ minHeight: 30, padding: '4px 10px', fontSize: 11.5 }}
                                    disabled={isBusy}
                                    onClick={() => void handleApproveAffiliate(aff)}
                                  >
                                    {isBusy ? <LoaderCircle size={12} className="animate-spin" /> : <Check size={13} />}
                                    <span>{t('Approve')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="aff-secondary-btn"
                                    style={{ minHeight: 30, padding: '4px 10px', fontSize: 11.5 }}
                                    disabled={isBusy}
                                    onClick={() => {
                                      setRejectModalAff(aff);
                                      setRejectReason('');
                                    }}
                                  >
                                    <XCircle size={13} />
                                    <span>{t('Reject')}</span>
                                  </button>
                                </>
                              )}
                              {(aff.status === 'active' || aff.status === 'suspended' || aff.status === 'rejected') && (
                                <button
                                  type="button"
                                  className="aff-secondary-btn"
                                  style={{ minHeight: 30, padding: '4px 10px', fontSize: 11.5 }}
                                  disabled={isBusy}
                                  onClick={() => void handleToggleSuspend(aff)}
                                >
                                  {aff.status === 'active' ? <Ban size={12} /> : <CheckCircle2 size={12} />}
                                  <span>{t(aff.status === 'active' ? 'Suspend' : 'Activate')}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                className="aff-secondary-btn"
                                style={{ minHeight: 30, padding: '4px 10px', fontSize: 11.5 }}
                                onClick={() => openEditCommissionModal(aff)}
                                title={t('Edit Commission %')}
                              >
                                <Percent size={12} />
                                <span>{t('Edit %')}</span>
                              </button>
                              <button
                                type="button"
                                className="aff-secondary-btn"
                                style={{ minHeight: 30, padding: '4px 10px', fontSize: 11.5 }}
                                onClick={() => setSelectedAffiliateId(aff.id)}
                              >
                                <Eye size={13} />
                                <span>{t('Details')}</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredAffiliates.length === 0 && (
                      <tr>
                        <td colSpan={9}>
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
              style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
            >
              <div
                className="aff-card"
                style={{
                  padding: '14px 16px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'pending', label: 'Pending' },
                      { id: 'approved', label: 'Approved' },
                      { id: 'paid', label: 'Paid' },
                      { id: 'reversed', label: 'Reversed' },
                    ] as const
                  ).map(pill => (
                    <button
                      key={pill.id}
                      type="button"
                      className={ledgerStatus === pill.id ? 'aff-primary-btn' : 'aff-secondary-btn'}
                      style={{ minHeight: 34, padding: '5px 12px', fontSize: 12 }}
                      onClick={() => setLedgerStatus(pill.id)}
                    >
                      <span>{t(pill.label)}</span>
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <div className="aff-input-wrap" style={{ minWidth: 230 }}>
                    <span className="aff-input-icon">
                      <Search size={14} />
                    </span>
                    <input
                      type="search"
                      className="aff-input aff-input--with-icon"
                      style={{ paddingBlock: 7, fontSize: 12.5 }}
                      placeholder={t('Search affiliate, admin, plan, or reference…')}
                      value={ledgerSearch}
                      onChange={e => setLedgerSearch(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className="aff-secondary-btn"
                    onClick={handleExportLedgerCsv}
                    disabled={filteredCommissions.length === 0}
                  >
                    <ArrowDownToLine size={14} />
                    <span>{t('Export CSV')}</span>
                  </button>
                </div>
              </div>

              <div className="aff-table-wrap">
                <table className="aff-table">
                  <thead>
                    <tr>
                      <th>{t('Affiliate')}</th>
                      <th>{t('Referred Admin')}</th>
                      <th>{t('Plan')}</th>
                      <th>{t('Gross Amount')}</th>
                      <th>{t('Commission %')}</th>
                      <th>{t('Affiliate Share')}</th>
                      <th>{t('UpKlick Net Share')}</th>
                      <th>{t('Status')}</th>
                      <th>{t('Date')}</th>
                      <th>{t('Actions')}</th>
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
                      return (
                        <tr key={comm.id}>
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                              <strong>{comm.affiliateName || 'Partner'}</strong>
                              <small style={{ fontSize: 11, color: 'var(--aff-muted)' }}>{comm.refCode}</small>
                            </div>
                          </td>
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                              <strong>{adminInfo.name}</strong>
                              <small style={{ fontSize: 11, color: 'var(--aff-muted)' }}>{adminInfo.email}</small>
                            </div>
                          </td>
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                              <span>{comm.planName}</span>
                              <small style={{ fontSize: 11, color: 'var(--aff-muted)' }}>
                                {comm.paymentType === 'renewal' ? t('Renewal') : t('Subscription')}
                              </small>
                            </div>
                          </td>
                          <td>
                            <strong>{formatUsd(comm.grossAmount)}</strong>
                            {comm.currency !== 'USD' && (
                              <small style={{ display: 'block', fontSize: 11, color: 'var(--aff-muted)' }}>
                                ({comm.originalGrossAmount} {comm.currency})
                              </small>
                            )}
                          </td>
                          <td>
                            <strong>{comm.commissionRate}%</strong>
                          </td>
                          <td>
                            <strong style={{ color: '#10b981' }}>{formatUsd(comm.commissionAmount)}</strong>
                          </td>
                          <td>
                            <strong>{formatUsd(comm.platformNetAmount)}</strong>
                          </td>
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-start' }}>
                              <span className={`aff-status-badge aff-status--${comm.status}`}>
                                {t(statusLabel(comm.status))}
                              </span>
                              {comm.payoutReference && (
                                <small style={{ fontSize: 10.5, color: 'var(--aff-muted)' }}>
                                  {t('Ref')}: {comm.payoutReference}
                                </small>
                              )}
                            </div>
                          </td>
                          <td style={{ whiteSpace: 'nowrap', fontSize: 12, color: 'var(--aff-muted)' }}>
                            {formatShortDate(comm.createdAt)}
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              {comm.status === 'pending' && (
                                <button
                                  type="button"
                                  className="aff-secondary-btn"
                                  style={{ minHeight: 29, padding: '3px 9px', fontSize: 11.5 }}
                                  disabled={isBusy}
                                  onClick={() => void handleApproveCommission(comm)}
                                >
                                  <Check size={12} />
                                  <span>{t('Approve')}</span>
                                </button>
                              )}
                              {(comm.status === 'pending' || comm.status === 'approved') && (
                                <button
                                  type="button"
                                  className="aff-primary-btn"
                                  style={{ minHeight: 29, padding: '3px 10px', fontSize: 11.5 }}
                                  disabled={isBusy}
                                  onClick={() => {
                                    setPayModalComm(comm);
                                    setPayoutRefNote('');
                                  }}
                                >
                                  <DollarSign size={12} />
                                  <span>{t('Mark Paid')}</span>
                                </button>
                              )}
                              {comm.status !== 'reversed' && (
                                <button
                                  type="button"
                                  className="aff-secondary-btn"
                                  style={{ minHeight: 29, padding: '3px 8px', fontSize: 11.5 }}
                                  disabled={isBusy}
                                  title={t('Reverse commission')}
                                  onClick={() => {
                                    setReverseModalComm(comm);
                                    setReverseReason('');
                                  }}
                                >
                                  <RotateCcw size={12} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredCommissions.length === 0 && (
                      <tr>
                        <td colSpan={10}>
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
            </motion.div>
          )}

          {/* ==============================================================
              SUB-TAB 4: PROGRAM SETTINGS
             ============================================================== */}
          {activeTab === 'settings' && (
            <motion.div
              key="settings"
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
            >
              <form onSubmit={handleSaveProgramSettings} className="aff-card" style={{ maxWidth: 820, display: 'flex', flexDirection: 'column', gap: 20 }}>
                <div>
                  <h3 className="aff-card-title">{t('Global Affiliate Program Settings')}</h3>
                  <p className="aff-card-sub">
                    {t('Configure default commission rates, attribution window, payout thresholds, and accepted payout methods.')}
                  </p>
                </div>

                <div className="aff-form-grid">
                  <label className="aff-field">
                    <span className="aff-label">{t('Default Commission Rate (%)')}</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      className="aff-input"
                      value={draftRate}
                      onChange={e => setDraftRate(Number(e.target.value))}
                      required
                    />
                    <small style={{ fontSize: 11.5, color: 'var(--aff-muted)' }}>
                      {t('Example: 10% on a $99.00 plan credits $9.90 to the affiliate and $89.10 net to UpKlick.')}
                    </small>
                  </label>

                  <label className="aff-field">
                    <span className="aff-label">{t('Default Commission Type')}</span>
                    <select
                      className="aff-select"
                      value={draftType}
                      onChange={e => setDraftType(e.target.value as 'recurring' | 'first_payment')}
                    >
                      <option value="recurring">{t('Recurring (Every Paid Subscription Renewal)')}</option>
                      <option value="first_payment">{t('First Paid Subscription Only')}</option>
                    </select>
                  </label>

                  <label className="aff-field">
                    <span className="aff-label">{t('Attribution Cookie / Storage Window (Days)')}</span>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      step={1}
                      className="aff-input"
                      value={draftWindow}
                      onChange={e => setDraftWindow(Number(e.target.value))}
                      required
                    />
                  </label>

                  <label className="aff-field">
                    <span className="aff-label">{t('Minimum Payout Threshold (USD)')}</span>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      step={1}
                      className="aff-input"
                      value={draftMinPayout}
                      onChange={e => setDraftMinPayout(Number(e.target.value))}
                      required
                    />
                  </label>
                </div>

                {/* Payout Methods */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <span className="aff-label">{t('Enabled Partner Payout Methods')}</span>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 10 }}>
                    {ALL_PAYOUT_METHODS.map(method => {
                      const checked = draftMethods.includes(method.id);
                      return (
                        <label
                          key={method.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 9,
                            padding: '10px 12px',
                            borderRadius: 11,
                            border: `1px solid ${checked ? '#7c3aed' : 'var(--aff-border)'}`,
                            background: checked ? 'var(--aff-accent-soft)' : 'var(--aff-surface-alt)',
                            cursor: 'pointer',
                            fontSize: 12.5,
                            fontWeight: 600,
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleTogglePayoutMethod(method.id)}
                            style={{ accentColor: '#7c3aed' }}
                          />
                          <span>{t(method.label)}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Toggles */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 6, borderTop: '1px solid var(--aff-border)' }}>
                  <label className="aff-checkbox-row">
                    <input
                      type="checkbox"
                      checked={draftAutoApprove}
                      onChange={e => setDraftAutoApprove(e.target.checked)}
                    />
                    <div>
                      <strong style={{ display: 'block', color: 'var(--aff-text)' }}>
                        {t('Auto-approve generated commissions')}
                      </strong>
                      <small style={{ color: 'var(--aff-muted)' }}>
                        {t('When enabled, new commissions start as Approved instead of Pending verification.')}
                      </small>
                    </div>
                  </label>

                  <label className="aff-checkbox-row">
                    <input
                      type="checkbox"
                      checked={draftProgramActive}
                      onChange={e => setDraftProgramActive(e.target.checked)}
                    />
                    <div>
                      <strong style={{ display: 'block', color: 'var(--aff-text)' }}>
                        {t('Accept new public affiliate applications')}
                      </strong>
                      <small style={{ color: 'var(--aff-muted)' }}>
                        {t('Allow prospective partners to submit applications at /affiliate/apply.')}
                      </small>
                    </div>
                  </label>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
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
                    <strong style={{ display: 'block', fontSize: 19, marginTop: 4 }}>
                      {selectedAffiliate.totalClicks} → {selectedAffiliate.totalSignups}
                    </strong>
                    <small className="aff-kpi-sub">
                      {selectedAffiliate.activePaidAdmins} {t('Active Paid Admins')}
                    </small>
                  </div>
                  <div className="aff-card" style={{ padding: 14 }}>
                    <span className="aff-kpi-label">{t('Gross Revenue / Commission')}</span>
                    <strong style={{ display: 'block', fontSize: 19, marginTop: 4, color: '#10b981' }}>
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
                          return (
                            <div
                              key={ref.id}
                              style={{
                                padding: '10px 12px',
                                borderRadius: 10,
                                background: 'var(--aff-surface-alt)',
                                border: '1px solid var(--aff-border)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 10,
                                fontSize: 12.5,
                              }}
                            >
                              <div>
                                <strong>{adm.name}</strong>
                                <div style={{ fontSize: 11.5, color: 'var(--aff-muted)' }}>
                                  {adm.email} · {ref.currentPlanName}
                                </div>
                              </div>
                              <div style={{ textAlign: 'end' }}>
                                <span className={`aff-status-badge aff-status--${ref.status}`}>
                                  {t(statusLabel(ref.status))}
                                </span>
                                <div style={{ fontSize: 11.5, marginTop: 3 }}>
                                  {formatUsd(ref.totalGrossUsd)} ({t('Comm')}: {formatUsd(ref.totalCommissionUsd)})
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
          MODAL: EDIT AFFILIATE COMMISSION % & TYPE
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
              initial={reducedMotion ? false : { scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={reducedMotion ? undefined : { scale: 0.95, opacity: 0 }}
              style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                  {t('Edit Commission Rate')} — {editCommissionAff.name}
                </h3>
                <button
                  type="button"
                  className="aff-secondary-btn"
                  style={{ width: 32, height: 32, padding: 0 }}
                  onClick={() => setEditCommissionAff(null)}
                >
                  <X size={15} />
                </button>
              </div>

              <label className="aff-checkbox-row">
                <input
                  type="checkbox"
                  checked={commInheritRate}
                  onChange={e => setCommInheritRate(e.target.checked)}
                />
                <span>
                  {t('Inherit platform default rate')} ({settings.defaultCommissionRate}%)
                </span>
              </label>

              {!commInheritRate && (
                <div className="aff-field">
                  <span className="aff-label">{t('Custom Commission Percentage (%)')}</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    className="aff-input"
                    value={commRateInput}
                    onChange={e => setCommRateInput(e.target.value)}
                    required
                  />
                  <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                    {[10, 15, 20, 25, 30].map(preset => (
                      <button
                        key={preset}
                        type="button"
                        className="aff-secondary-btn"
                        style={{ minHeight: 28, padding: '2px 9px', fontSize: 11.5 }}
                        onClick={() => setCommRateInput(String(preset))}
                      >
                        {preset}%
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <label className="aff-field">
                <span className="aff-label">{t('Commission Recurrence Rule')}</span>
                <select
                  className="aff-select"
                  value={commTypeInput}
                  onChange={e => setCommTypeInput(e.target.value as AffiliateCommissionOverrideType)}
                >
                  <option value="inherit">
                    {t('Inherit Platform Default')} ({settings.commissionType === 'recurring' ? t('Recurring') : t('First payment')})
                  </option>
                  <option value="recurring">{t('Recurring (Every Paid Plan Renewal)')}</option>
                  <option value="first_payment">{t('First Paid Plan Only')}</option>
                </select>
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                <button type="button" className="aff-secondary-btn" onClick={() => setEditCommissionAff(null)}>
                  {t('Cancel')}
                </button>
                <button
                  type="submit"
                  className="aff-primary-btn"
                  style={{ minHeight: 38 }}
                  disabled={busyActionId === editCommissionAff.id}
                >
                  {t('Save Commission Rule')}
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
          MODAL: MARK COMMISSION PAID
         ==================================================================== */}
      <AnimatePresence>
        {payModalComm && (
          <motion.div
            className="aff-overlay aff-overlay--center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={e => {
              if (e.target === e.currentTarget) setPayModalComm(null);
            }}
          >
            <motion.form
              onSubmit={handleConfirmMarkPaid}
              className="aff-modal-card"
              initial={reducedMotion ? false : { scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={reducedMotion ? undefined : { scale: 0.95, opacity: 0 }}
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                {t('Record Commission Payout')}
              </h3>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--aff-text-secondary)' }}>
                {t('Mark')} <b>{formatUsd(payModalComm.commissionAmount)}</b> {t('for')}{' '}
                <b>{payModalComm.affiliateName}</b> {t('as Paid.')}
              </p>
              <label className="aff-field">
                <span className="aff-label">{t('Payout Reference / Transaction Note (Optional)')}</span>
                <input
                  type="text"
                  maxLength={200}
                  className="aff-input"
                  placeholder={t('e.g. InstaPay #TX-98412 or Wise Transfer ID')}
                  value={payoutRefNote}
                  onChange={e => setPayoutRefNote(e.target.value)}
                />
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="aff-secondary-btn" onClick={() => setPayModalComm(null)}>
                  {t('Cancel')}
                </button>
                <button
                  type="submit"
                  className="aff-primary-btn"
                  style={{ minHeight: 38 }}
                  disabled={busyActionId === payModalComm.id}
                >
                  {t('Confirm Paid')}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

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
