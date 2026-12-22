import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  DollarSign,
  ExternalLink,
  Handshake,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Megaphone,
  Menu,
  MousePointerClick,
  Percent,
  Search,
  Settings,
  Share2,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher';
import { ThemeToggle } from '../../components/ui/ThemeToggle';
import { translateText as t, useUILanguage } from '../../i18n/display';
import type { RootState } from '../../store';
import { logoutFirebase } from '../../backend/session';
import { backendError } from '../../backend/firebase';
import { showToast } from '../../utils/toast';
import {
  AFFILIATE_NICHES,
  ALL_PAYOUT_METHODS,
  buildReferralLink,
  computeMaturityInfo,
  effectiveAffiliateCommissionType,
  effectiveAffiliateQualificationDays,
  effectiveAffiliateRate,
  updateOwnAffiliatePaymentMethods,
  updateOwnAffiliateProfile,
  useAffiliateProgramSettings,
  useOwnAffiliateData,
  type AffiliatePayoutMethod,
  type AffiliatePayoutMethodsConfigMap,
  type AffiliateReferralStatus,
} from '../../backend/affiliates';
import {
  AffiliateConversionFunnel,
  AffiliateTimeSeriesChart,
  formatUsd,
} from './AffiliateCharts';
import { AffiliateQrCode } from './AffiliateQrCode';
import { AffiliateSelect } from './AffiliateSelect';
import './affiliate.css';

type PartnerSection = 'overview' | 'referrals' | 'commissions' | 'payment_methods' | 'kit' | 'settings';

function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function referralStatusLabel(status: AffiliateReferralStatus): string {
  switch (status) {
    case 'active_paid':
      return 'Active Paid';
    case 'trial':
      return 'Trial';
    case 'churned':
      return 'Churned';
    case 'pending':
      return 'Pending';
    default:
      return status;
  }
}

function commissionStatusLabel(status: string): string {
  switch (status) {
    case 'maturing':
      return 'Maturing';
    case 'pending':
      return 'Pending';
    case 'approved':
      return 'Eligible';
    case 'paid':
      return 'Paid';
    case 'reversed':
      return 'Reversed';
    default:
      return status;
  }
}

export const AffiliatePartnerDashboard: React.FC = () => {
  const lang = useUILanguage();
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useSelector((s: RootState) => s.auth.user);

  const uid = user?.id || '';
  const { profile, referrals, commissions, clicks, loading, error } = useOwnAffiliateData(uid);
  const { settings: programSettings } = useAffiliateProgramSettings();

  const rawTab = searchParams.get('tab') as PartnerSection | null;
  const activeSection: PartnerSection =
    rawTab && ['overview', 'referrals', 'commissions', 'payment_methods', 'kit', 'settings'].includes(rawTab)
      ? rawTab
      : 'overview';

  const setSection = (sec: PartnerSection) => {
    setSearchParams(sec === 'overview' ? {} : { tab: sec }, { replace: true });
    setMobileMenuOpen(false);
  };

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Referrals filters
  const [refFilter, setRefFilter] = useState<'all' | AffiliateReferralStatus>('all');
  const [refSearch, setRefSearch] = useState('');

  // Commissions filter
  const [commFilter, setCommFilter] = useState<'all' | 'maturing' | 'pending' | 'approved' | 'paid' | 'reversed'>('all');

  // Settings form state
  const [profName, setProfName] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profNiche, setProfNiche] = useState('marketing_agency');
  const [profSocial, setProfSocial] = useState('');
  const [profBio, setProfBio] = useState('');
  const [profPayoutMethod, setProfPayoutMethod] = useState<AffiliatePayoutMethod>('bank_transfer');
  const [profPayoutDetails, setProfPayoutDetails] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Payment methods config state
  const [methodsDraft, setMethodsDraft] = useState<AffiliatePayoutMethodsConfigMap>({});
  const [primaryMethodDraft, setPrimaryMethodDraft] = useState<AffiliatePayoutMethod>('bank_transfer');
  const [savingMethods, setSavingMethods] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setProfName(profile.name);
    setProfPhone(profile.phone);
    setProfNiche(profile.niche || 'marketing_agency');
    setProfSocial(profile.socialUrl);
    setProfBio(profile.bio || '');
    setProfPayoutMethod(profile.payoutMethod);
    setProfPayoutDetails(profile.payoutDetails);
    setPrimaryMethodDraft(profile.payoutMethod);
    const initialMap: AffiliatePayoutMethodsConfigMap = {};
    for (const m of ALL_PAYOUT_METHODS) {
      const existing = profile.payoutMethodsConfig?.[m.id];
      initialMap[m.id] = {
        enabled: existing ? Boolean(existing.enabled) : m.id === profile.payoutMethod,
        details: existing?.details ?? (m.id === profile.payoutMethod ? profile.payoutDetails : ''),
      };
    }
    setMethodsDraft(initialMap);
  }, [profile]);

  const handleSignOut = async () => {
    await logoutFirebase().catch(() => null);
    showToast.success(t('You have been logged out successfully.'));
    navigate('/auth/login', { replace: true });
  };

  const copyValue = (val: string, label: string) => {
    void navigator.clipboard.writeText(val);
    showToast.success(`${t(label)} ${t('copied!')}`);
  };

  const effRate = useMemo(
    () => effectiveAffiliateRate(profile, programSettings),
    [profile, programSettings],
  );
  const effType = useMemo(
    () => effectiveAffiliateCommissionType(profile, programSettings),
    [profile, programSettings],
  );

  const shortRefUrl = useMemo(
    () => (profile?.refCode ? buildReferralLink(profile.refCode, 'short') : ''),
    [profile?.refCode],
  );
  const dedicatedSignupUrl = useMemo(
    () => (profile?.refCode ? buildReferralLink(profile.refCode, 'signup') : ''),
    [profile?.refCode],
  );

  // Personal KPI computation from real Firestore collections
  const personalStats = useMemo(() => {
    const linkClicks = Math.max(profile?.totalClicks ?? 0, clicks.length);
    const totalSignups = Math.max(profile?.totalSignups ?? 0, referrals.length);
    const activePaid = referrals.filter(r => r.paymentsCount > 0 || r.status === 'active_paid').length;
    const convRate =
      linkClicks > 0
        ? Math.min(100, Math.round((activePaid / linkClicks) * 1000) / 10)
        : totalSignups > 0
          ? Math.min(100, Math.round((activePaid / totalSignups) * 1000) / 10)
          : 0;

    let earned = 0;
    let pendingVerification = 0;
    let approvedReady = 0;
    let paidOut = 0;

    for (const c of commissions) {
      if (c.status === 'reversed') continue;
      earned += c.commissionAmount;
      if (c.status === 'paid') paidOut += c.commissionAmount;
      else if (c.status === 'approved') approvedReady += c.commissionAmount;
      else pendingVerification += c.commissionAmount;
    }

    const round = (n: number) => Math.round(n * 100) / 100;
    const unpaidBalance = round(pendingVerification + approvedReady);

    return {
      linkClicks,
      totalSignups,
      activePaid,
      convRate,
      totalEarned: round(earned || profile?.totalCommissionUsd || 0),
      unpaidBalance: round(unpaidBalance || profile?.pendingCommissionUsd || 0),
      pendingVerification: round(pendingVerification),
      approvedReady: round(approvedReady),
      paidOut: round(paidOut || profile?.paidCommissionUsd || 0),
    };
  }, [profile, clicks.length, referrals, commissions]);

  const filteredReferrals = useMemo(() => {
    const q = refSearch.trim().toLowerCase();
    return referrals.filter(r => {
      if (refFilter !== 'all' && r.status !== refFilter) return false;
      if (!q) return true;
      return (
        r.maskedName.toLowerCase().includes(q) ||
        r.maskedEmail.toLowerCase().includes(q) ||
        r.currentPlanName.toLowerCase().includes(q)
      );
    });
  }, [referrals, refFilter, refSearch]);

  const filteredCommissions = useMemo(() => {
    if (commFilter === 'all') return commissions;
    return commissions.filter(c => c.status === commFilter);
  }, [commissions, commFilter]);

  const availablePayoutMethods = useMemo(() => {
    const enabled = new Set(programSettings.payoutMethods);
    const list = ALL_PAYOUT_METHODS.filter(m => enabled.has(m.id) || m.id === profPayoutMethod);
    return list.length > 0 ? list : ALL_PAYOUT_METHODS;
  }, [programSettings.payoutMethods, profPayoutMethod]);

  const handleSavePaymentMethods = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !profile || savingMethods) return;
    const allowedSet = new Set(programSettings.payoutMethods);
    const filteredConfig: AffiliatePayoutMethodsConfigMap = {};
    const enabledList: AffiliatePayoutMethod[] = [];
    for (const m of ALL_PAYOUT_METHODS) {
      if (!allowedSet.has(m.id)) continue;
      const entry = methodsDraft[m.id];
      const enabled = Boolean(entry?.enabled);
      const details = (entry?.details || '').trim();
      filteredConfig[m.id] = { enabled, details };
      if (enabled) enabledList.push(m.id);
    }
    if (enabledList.length === 0) {
      showToast.error(t('Activate at least one payout method.'));
      return;
    }
    const primary = enabledList.includes(primaryMethodDraft) ? primaryMethodDraft : enabledList[0]!;
    const primaryDetails = filteredConfig[primary]?.details || '';
    if (!primaryDetails) {
      showToast.error(t('Enter your account details for the default payout method.'));
      return;
    }
    setSavingMethods(true);
    try {
      await updateOwnAffiliatePaymentMethods(uid, {
        payoutMethod: primary,
        payoutDetails: primaryDetails,
        payoutMethodsConfig: filteredConfig,
      });
      showToast.success(t('Payment methods saved successfully.'));
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setSavingMethods(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !profile || savingProfile) return;
    if (profName.trim().length < 2) {
      showToast.error(t('Please enter your full name (at least 2 characters).'));
      return;
    }
    setSavingProfile(true);
    try {
      await updateOwnAffiliateProfile(uid, {
        name: profName.trim(),
        phone: profPhone.trim(),
        niche: profNiche,
        socialUrl: profSocial.trim(),
        bio: profBio.trim(),
        payoutMethod: profPayoutMethod,
        payoutDetails: profPayoutDetails.trim(),
        language: lang || 'en',
      });
      showToast.success(t('Partner profile and payout settings saved.'));
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setSavingProfile(false);
    }
  };

  /* ------------------------------------------------------------------ */
  /* Non-Active Gate: Pending / Rejected / Suspended                    */
  /* Never grants access to commission tools or links until approved!   */
  /* ------------------------------------------------------------------ */
  if (!loading && (!profile || profile.status !== 'active')) {
    const st = profile?.status || user?.affiliateStatus || 'pending';
    return (
      <div className="aff-public-shell" dir={lang.startsWith('ar') ? 'rtl' : 'ltr'}>
        <header className="aff-public-topbar">
          <div className="aff-public-topbar-inner">
            <div className="aff-brand-link">
              <img src="/upclick-mark.svg" alt="" width="32" height="32" />
              <span>UpKlick</span>
              <span className="aff-brand-badge">{t('Partner Portal')}</span>
            </div>
            <div className="aff-public-actions">
              <LanguageSwitcher />
              <ThemeToggle />
              <button type="button" className="aff-secondary-btn" onClick={() => void handleSignOut()}>
                <LogOut size={14} />
                <span>{t('Sign Out')}</span>
              </button>
            </div>
          </div>
        </header>

        <main
          style={{
            flex: 1,
            display: 'grid',
            placeItems: 'center',
            padding: '32px 18px',
          }}
        >
          <motion.section
            className="aff-form-card"
            style={{ maxWidth: 580, width: '100%', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}
            initial={reducedMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
          >
            {st === 'pending' ? (
              <>
                <div
                  style={{
                    width: 60,
                    height: 60,
                    borderRadius: 18,
                    background: 'var(--aff-amber-soft)',
                    color: '#f59e0b',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <Clock size={30} />
                </div>
                <span className="aff-status-badge aff-status--pending">
                  {t('Application Under Review')}
                </span>
                <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>
                  {t('Thank you for applying to UpKlick Partners!')}
                </h1>
                <p style={{ margin: 0, fontSize: 14, color: 'var(--aff-text-secondary)', lineHeight: 1.65 }}>
                  {t(
                    'Your partner application has been received and is currently under review by the UpKlick Super Admin team. As soon as your account is approved, this screen will automatically unlock your unique referral link, branded client signup page, and commission dashboard.',
                  )}
                </p>

                {/* Progress Stepper */}
                <div
                  style={{
                    width: '100%',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                    gap: 10,
                    marginTop: 6,
                    textAlign: 'start',
                  }}
                >
                  <div style={{ padding: 12, borderRadius: 12, background: 'var(--aff-emerald-soft)', border: '1px solid rgba(16, 185, 129, 0.28)' }}>
                    <CheckCircle2 size={16} style={{ color: '#10b981', marginBottom: 4 }} />
                    <strong style={{ display: 'block', fontSize: 12 }}>{t('1. Submitted')}</strong>
                    <small style={{ fontSize: 11, color: 'var(--aff-muted)' }}>
                      {formatShortDate(profile?.createdAt)}
                    </small>
                  </div>
                  <div style={{ padding: 12, borderRadius: 12, background: 'var(--aff-amber-soft)', border: '1px solid rgba(245, 158, 11, 0.3)' }}>
                    <Clock size={16} style={{ color: '#f59e0b', marginBottom: 4 }} />
                    <strong style={{ display: 'block', fontSize: 12 }}>{t('2. Admin Review')}</strong>
                    <small style={{ fontSize: 11, color: 'var(--aff-muted)' }}>{t('In progress')}</small>
                  </div>
                  <div style={{ padding: 12, borderRadius: 12, background: 'var(--aff-surface-alt)', border: '1px solid var(--aff-border)' }}>
                    <Sparkles size={16} style={{ color: 'var(--aff-muted)', marginBottom: 4 }} />
                    <strong style={{ display: 'block', fontSize: 12 }}>{t('3. Link Unlocked')}</strong>
                    <small style={{ fontSize: 11, color: 'var(--aff-muted)' }}>{t('Upon approval')}</small>
                  </div>
                </div>
              </>
            ) : st === 'rejected' ? (
              <>
                <div
                  style={{
                    width: 60,
                    height: 60,
                    borderRadius: 18,
                    background: 'var(--aff-rose-soft)',
                    color: '#ef4444',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <XCircle size={30} />
                </div>
                <span className="aff-status-badge aff-status--rejected">{t('Not Approved')}</span>
                <h1 style={{ margin: 0, fontSize: 23, fontWeight: 800 }}>
                  {t('Partner Application Update')}
                </h1>
                <p style={{ margin: 0, fontSize: 14, color: 'var(--aff-text-secondary)', lineHeight: 1.6 }}>
                  {t(
                    'Unfortunately, we could not approve your affiliate partner application at this time.',
                  )}
                </p>
                {profile?.rejectionReason && (
                  <div
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: 12,
                      background: 'var(--aff-surface-alt)',
                      border: '1px solid var(--aff-border)',
                      fontSize: 13,
                      textAlign: 'start',
                    }}
                  >
                    <strong>{t('Reviewer Note')}: </strong>
                    <span>{profile.rejectionReason}</span>
                  </div>
                )}
              </>
            ) : (
              <>
                <div
                  style={{
                    width: 60,
                    height: 60,
                    borderRadius: 18,
                    background: 'var(--aff-rose-soft)',
                    color: '#ef4444',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <ShieldAlert size={30} />
                </div>
                <span className="aff-status-badge aff-status--suspended">{t('Account Suspended')}</span>
                <h1 style={{ margin: 0, fontSize: 23, fontWeight: 800 }}>
                  {t('Your Partner Account is Currently Paused')}
                </h1>
                <p style={{ margin: 0, fontSize: 14, color: 'var(--aff-text-secondary)', lineHeight: 1.6 }}>
                  {t(
                    'Referral tracking and partner dashboard access are paused on this account. Please reach out to UpKlick partner support if you have questions.',
                  )}
                </p>
              </>
            )}

            <div
              style={{
                width: '100%',
                paddingTop: 12,
                borderTop: '1px solid var(--aff-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 12.5,
                color: 'var(--aff-muted)',
              }}
            >
              <span>{profile?.email || user?.email}</span>
              <button type="button" className="aff-secondary-btn" onClick={() => void handleSignOut()}>
                <LogOut size={14} />
                <span>{t('Sign Out')}</span>
              </button>
            </div>
          </motion.section>
        </main>
      </div>
    );
  }

  const navItems: readonly { id: PartnerSection; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'referrals', label: 'My Referrals', icon: Users },
    { id: 'commissions', label: 'Commissions & Payouts', icon: Wallet },
    { id: 'payment_methods', label: 'Payment Methods', icon: CreditCard },
    { id: 'kit', label: 'Marketing Kit & Signup Page', icon: Megaphone },
    { id: 'settings', label: 'Settings & Payout Info', icon: Settings },
  ];

  const minThreshold = programSettings.minPayoutThreshold || 50;
  const payoutProgressPct =
    minThreshold > 0
      ? Math.min(100, Math.round((personalStats.unpaidBalance / minThreshold) * 100))
      : 100;

  const promoCopyEn = `Scale your agency or digital business on UpKlick — all 12 AI, CRM, funnel, WhatsApp & white-label tools in one unified workspace. Start your Admin account here: ${shortRefUrl}`;
  const promoCopyAr = `أطلق وطوّر أعمالك أو وكالتك عبر منصة UpKlick المتكاملة — جميع أدوات الذكاء الاصطناعي، مسارات المبيعات، CRM، والأتمتة في مكان واحد. أنشئ حسابك الآن: ${shortRefUrl}`;

  return (
    <div className="aff-portal-shell" dir={lang.startsWith('ar') ? 'rtl' : 'ltr'}>
      {mobileMenuOpen && (
        <button
          type="button"
          className="aff-mobile-scrim"
          aria-label={t('Close navigation')}
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside className={`aff-portal-sidebar${mobileMenuOpen ? ' is-open' : ''}`}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 8px 12px' }}>
          <div className="aff-brand-link" style={{ cursor: 'pointer' }} onClick={() => setSection('overview')}>
            <img src="/upclick-mark.svg" alt="" width="30" height="30" />
            <span>UpKlick</span>
            <span className="aff-brand-badge">{t('Partner')}</span>
          </div>
          {mobileMenuOpen && (
            <button
              type="button"
              className="aff-secondary-btn"
              style={{ width: 32, height: 32, padding: 0 }}
              onClick={() => setMobileMenuOpen(false)}
            >
              <X size={15} />
            </button>
          )}
        </div>

        {/* Partner Commission Badge Card */}
        {profile && (
          <div
            style={{
              padding: '12px 13px',
              borderRadius: 13,
              background: 'var(--aff-accent-soft)',
              border: '1px solid rgba(124, 58, 237, 0.24)',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--aff-muted)' }}>
                {t('PARTNER CODE')}
              </span>
              <span style={{ fontSize: 11, fontWeight: 800, color: '#10b981' }}>{effRate}%</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <strong style={{ fontSize: 14, letterSpacing: '0.04em' }}>{profile.refCode}</strong>
              <button
                type="button"
                onClick={() => copyValue(shortRefUrl, 'Referral link')}
                style={{
                  border: 0,
                  background: 'transparent',
                  color: '#7c3aed',
                  cursor: 'pointer',
                  padding: 4,
                  display: 'inline-flex',
                }}
                title={t('Copy referral link')}
              >
                <Copy size={14} />
              </button>
            </div>
          </div>
        )}

        <div className="aff-portal-nav-heading">{t('PARTNER WORKSPACE')}</div>
        <nav className="aff-portal-nav" aria-label={t('Partner navigation')}>
          {navItems.map(item => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                className={`aff-portal-nav-btn${active ? ' is-active' : ''}`}
                onClick={() => setSection(item.id)}
              >
                {active && !reducedMotion && (
                  <motion.span
                    layoutId="aff-partner-sidebar-pill"
                    className="aff-portal-nav-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  />
                )}
                <span className="aff-portal-nav-icon">
                  <Icon size={16} />
                </span>
                <span className="aff-portal-nav-label">{t(item.label)}</span>
              </button>
            );
          })}
        </nav>

        <div style={{ marginTop: 'auto', paddingTop: 14, borderTop: '1px solid var(--aff-border)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ padding: '0 6px', fontSize: 12 }}>
            <strong style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {profile?.name || user?.name}
            </strong>
            <small style={{ color: 'var(--aff-muted)', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {profile?.email || user?.email}
            </small>
          </div>
          <button
            type="button"
            className="aff-secondary-btn"
            style={{ width: '100%', justifyContent: 'flex-start' }}
            onClick={() => void handleSignOut()}
          >
            <LogOut size={15} />
            <span>{t('Log Out')}</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="aff-portal-main">
        <header className="aff-portal-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button
              type="button"
              className="aff-mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={t('Open menu')}
            >
              <Menu size={18} />
            </button>
            <div>
              <strong style={{ fontSize: 15 }}>
                {t(navItems.find(n => n.id === activeSection)?.label || 'Overview')}
              </strong>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        </header>

        <main className="aff-portal-content">
          {error && (
            <div className="aff-error-alert" role="alert">
              <AlertTriangle size={16} />
              <span>{t(error)}</span>
            </div>
          )}

          {loading || !profile ? (
            <div className="aff-kpi-grid">
              {[0, 1, 2, 3].map(i => (
                <div key={i} className="aff-kpi-card" style={{ minHeight: 108, opacity: 0.6 }} />
              ))}
            </div>
          ) : (
            <AnimatePresence mode="wait">
              {/* ============================================================
                  1. OVERVIEW
                 ============================================================ */}
              {activeSection === 'overview' && (
                <motion.div
                  key="overview"
                  initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                  style={{ display: 'flex', flexDirection: 'column', gap: 20 }}
                >
                  {/* Hero Referral Card */}
                  <section className="aff-hero-ref-card">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className="aff-pill">
                          <BadgeCheck size={14} />
                          <span>
                            {t('Active UpKlick Partner')} · {effRate}%{' '}
                            {effType === 'recurring' ? t('Recurring Commission') : t('Commission')}
                          </span>
                        </span>
                      </div>

                      <div>
                        <h1 style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 800 }}>
                          {t('Share Your Partner Link & Earn')} {effRate}%
                        </h1>
                        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--aff-text-secondary)' }}>
                          {t(
                            'Every Admin who signs up through your referral link or dedicated signup page is permanently attributed to your account.',
                          )}
                        </p>
                      </div>

                      <div className="aff-copy-box">
                        <span className="aff-copy-url">{shortRefUrl}</span>
                        <button
                          type="button"
                          className="aff-primary-btn"
                          style={{ minHeight: 34, padding: '6px 14px', fontSize: 12.5 }}
                          onClick={() => copyValue(shortRefUrl, 'Referral link')}
                        >
                          <Copy size={14} />
                          <span>{t('Copy Link')}</span>
                        </button>
                      </div>

                      {/* Quick Share & Preview Actions */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(lang.startsWith('ar') ? promoCopyAr : promoCopyEn)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="aff-secondary-btn"
                          style={{ minHeight: 34, fontSize: 12 }}
                        >
                          <Share2 size={13} />
                          <span>WhatsApp</span>
                        </a>
                        <a
                          href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(promoCopyEn)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="aff-secondary-btn"
                          style={{ minHeight: 34, fontSize: 12 }}
                        >
                          <span>X / Twitter</span>
                        </a>
                        <a
                          href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shortRefUrl)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="aff-secondary-btn"
                          style={{ minHeight: 34, fontSize: 12 }}
                        >
                          <span>LinkedIn</span>
                        </a>
                        <button
                          type="button"
                          className="aff-secondary-btn"
                          style={{ minHeight: 34, fontSize: 12 }}
                          onClick={() => setSection('kit')}
                        >
                          <ExternalLink size={13} />
                          <span>{t('Preview Branded Signup Page')}</span>
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'center' }}>
                      <AffiliateQrCode
                        value={shortRefUrl}
                        size={126}
                        fileName={`upklick-${profile.refCode.toLowerCase()}-qr.svg`}
                      />
                    </div>
                  </section>

                  {/* Personal KPI Cards */}
                  <div className="aff-kpi-grid">
                    {[
                      {
                        label: 'Link Clicks',
                        value: personalStats.linkClicks.toLocaleString(),
                        sub: `${programSettings.attributionWindowDays}d ${t('attribution window')}`,
                        icon: MousePointerClick,
                        tone: 'violet',
                      },
                      {
                        label: 'Total Signups (Admins)',
                        value: personalStats.totalSignups.toLocaleString(),
                        sub: t('Attributed Admin workspaces'),
                        icon: Users,
                        tone: 'violet',
                      },
                      {
                        label: 'Active Paid Admins',
                        value: personalStats.activePaid.toLocaleString(),
                        sub: `${t('Conversion rate')}: ${personalStats.convRate}%`,
                        icon: UserCheck,
                        tone: 'emerald',
                      },
                      {
                        label: 'Total Earned Commission',
                        value: formatUsd(personalStats.totalEarned),
                        sub: `${effRate}% ${t('partner share')}`,
                        icon: TrendingUp,
                        tone: 'emerald',
                      },
                      {
                        label: 'Pending Balance',
                        value: formatUsd(personalStats.unpaidBalance),
                        sub: `${t('Min payout')}: ${formatUsd(minThreshold)} (${payoutProgressPct}%)`,
                        icon: Clock,
                        tone: 'amber',
                      },
                      {
                        label: 'Paid Out',
                        value: formatUsd(personalStats.paidOut),
                        sub: t('Completed payouts'),
                        icon: CreditCard,
                        tone: 'emerald',
                      },
                      {
                        label: 'Conversion Rate',
                        value: `${personalStats.convRate}%`,
                        sub: t('Paid Admins vs. traffic'),
                        icon: Percent,
                        tone: 'violet',
                      },
                      {
                        label: 'Ready for Payout',
                        value: formatUsd(personalStats.approvedReady),
                        sub: t('Approved commissions'),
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
                          transition={{ duration: 0.24, delay: idx * 0.03 }}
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

                  {/* Interactive Earnings Chart & Conversion Funnel */}
                  <div className="aff-charts-two-col">
                    <AffiliateTimeSeriesChart
                      title="Your Earnings & Referral Activity"
                      subtitle="Track daily and monthly commissions, clicks, and referred Admin signups"
                      commissions={commissions}
                      clicks={clicks}
                      referrals={referrals}
                      showGrossRevenue={false}
                    />
                    <AffiliateConversionFunnel
                      clicks={personalStats.linkClicks}
                      signups={personalStats.totalSignups}
                      paidAdmins={personalStats.activePaid}
                    />
                  </div>
                </motion.div>
              )}

              {/* ============================================================
                  2. MY REFERRALS (REFERRED ADMINS)
                 ============================================================ */}
              {activeSection === 'referrals' && (
                <motion.div
                  key="referrals"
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
                          { id: 'active_paid', label: 'Active Paid' },
                          { id: 'trial', label: 'Trial' },
                          { id: 'churned', label: 'Churned' },
                          { id: 'pending', label: 'Pending' },
                        ] as const
                      ).map(pill => (
                        <button
                          key={pill.id}
                          type="button"
                          className={refFilter === pill.id ? 'aff-primary-btn' : 'aff-secondary-btn'}
                          style={{ minHeight: 33, padding: '5px 12px', fontSize: 12 }}
                          onClick={() => setRefFilter(pill.id)}
                        >
                          <span>{t(pill.label)}</span>
                        </button>
                      ))}
                    </div>

                    <div className="aff-input-wrap" style={{ minWidth: 230 }}>
                      <span className="aff-input-icon">
                        <Search size={14} />
                      </span>
                      <input
                        type="search"
                        className="aff-input aff-input--with-icon"
                        style={{ paddingBlock: 7, fontSize: 12.5 }}
                        placeholder={t('Search referred client or plan…')}
                        value={refSearch}
                        onChange={e => setRefSearch(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="aff-table-wrap">
                    <table className="aff-table">
                      <thead>
                        <tr>
                          <th>{t('Referred Admin')}</th>
                          <th>{t('Signup Date')}</th>
                          <th>{t('Status')}</th>
                          <th>{t('Maturity')}</th>
                          <th>{t('Current Plan')}</th>
                          <th>{t('Total Revenue Generated')}</th>
                          <th>{t('Your Commission Earned')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredReferrals.map(ref => {
                          const maturity = computeMaturityInfo({
                            activatedAt: ref.activatedAt || ref.lastPaymentAt || ref.signupDate,
                            maturesAt: ref.maturesAt,
                            qualificationDays: ref.qualificationDays,
                            fallbackDays: effectiveAffiliateQualificationDays(profile, programSettings),
                          });
                          const isPaidRef = ref.paymentsCount > 0 || ref.status === 'active_paid';
                          return (
                          <tr key={ref.id}>
                            <td>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                <strong>{ref.maskedName}</strong>
                                <small style={{ fontSize: 11.5, color: 'var(--aff-muted)' }}>
                                  {ref.maskedEmail}
                                </small>
                              </div>
                            </td>
                            <td className="aff-tabular" style={{ whiteSpace: 'nowrap', fontSize: 12.5, color: 'var(--aff-muted)' }}>
                              {formatShortDate(ref.signupDate)}
                            </td>
                            <td>
                              <span className={`aff-status-badge aff-status--${ref.status}`}>
                                {t(referralStatusLabel(ref.status))}
                              </span>
                            </td>
                            <td>
                              {isPaidRef ? (
                                <span
                                  className={`aff-status-badge ${maturity.matured ? 'aff-status--approved' : 'aff-status--pending'}`}
                                  style={{ fontSize: 10.5 }}
                                >
                                  {maturity.matured
                                    ? t('Matured / Eligible')
                                    : `${maturity.remainingDays} ${t('days left')}`}
                                </span>
                              ) : (
                                <span style={{ fontSize: 11.5, color: 'var(--aff-muted)' }}>—</span>
                              )}
                            </td>
                            <td>
                              <strong>{ref.currentPlanName}</strong>
                            </td>
                            <td className="aff-tabular">
                              <strong>{formatUsd(ref.totalGrossUsd)}</strong>
                            </td>
                            <td className="aff-tabular">
                              <strong style={{ color: '#10b981' }}>{formatUsd(ref.totalCommissionUsd)}</strong>
                            </td>
                          </tr>
                          );
                        })}
                        {filteredReferrals.length === 0 && (
                          <tr>
                            <td colSpan={7}>
                              <div className="aff-empty-state">
                                <Users size={26} style={{ color: '#a78bfa' }} />
                                <strong style={{ color: 'var(--aff-text)' }}>
                                  {t('No referred Admin accounts yet')}
                                </strong>
                                <span style={{ fontSize: 12 }}>
                                  {t(
                                    'Share your referral link or dedicated signup page to start attributing new Admin accounts.',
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

              {/* ============================================================
                  3. COMMISSIONS & PAYOUTS
                 ============================================================ */}
              {activeSection === 'commissions' && (
                <motion.div
                  key="commissions"
                  initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                  style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
                >
                  {/* Payout Progress Banner */}
                  <div className="aff-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                      <div>
                        <h3 className="aff-card-title">{t('Payout Balance & Threshold')}</h3>
                        <p className="aff-card-sub">
                          {t('Preferred Payout Method')}:{' '}
                          <b>
                            {t(
                              ALL_PAYOUT_METHODS.find(m => m.id === profile.payoutMethod)?.label ||
                                profile.payoutMethod,
                            )}
                          </b>
                          {profile.payoutDetails ? ` (${profile.payoutDetails})` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="aff-secondary-btn"
                        onClick={() => setSection('settings')}
                      >
                        <Settings size={14} />
                        <span>{t('Update Payout Info')}</span>
                      </button>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                        <span>
                          {t('Unpaid Balance')}: <b>{formatUsd(personalStats.unpaidBalance)}</b>
                        </span>
                        <span style={{ color: 'var(--aff-muted)' }}>
                          {t('Minimum Payout Threshold')}: <b>{formatUsd(minThreshold)}</b>
                        </span>
                      </div>
                      <div style={{ height: 9, borderRadius: 999, background: 'var(--aff-border)', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${payoutProgressPct}%`,
                            height: '100%',
                            borderRadius: 999,
                            background: 'linear-gradient(90deg, #7c3aed, #10b981)',
                            transition: 'width 0.35s ease',
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Filter pills */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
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
                        className={commFilter === pill.id ? 'aff-primary-btn' : 'aff-secondary-btn'}
                        style={{ minHeight: 33, padding: '5px 12px', fontSize: 12 }}
                        onClick={() => setCommFilter(pill.id)}
                      >
                        <span>{t(pill.label)}</span>
                      </button>
                    ))}
                  </div>

                  {/* Commissions Table */}
                  <div className="aff-table-wrap">
                    <table className="aff-table">
                      <thead>
                        <tr>
                          <th>{t('Date')}</th>
                          <th>{t('Referred Client')}</th>
                          <th>{t('Plan')}</th>
                          <th>{t('Plan Price')}</th>
                          <th>{t('Your %')}</th>
                          <th>{t('Your Payout')}</th>
                          <th>{t('Status')}</th>
                          <th>{t('Payout Reference')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredCommissions.map(c => {
                          const maturity = computeMaturityInfo({
                            activatedAt: c.activatedAt || c.createdAt,
                            maturesAt: c.maturesAt,
                            qualificationDays: c.qualificationDays,
                            fallbackDays: effectiveAffiliateQualificationDays(profile, programSettings),
                            status: c.status,
                          });
                          return (
                          <tr key={c.id}>
                            <td className="aff-tabular" style={{ whiteSpace: 'nowrap', fontSize: 12.5, color: 'var(--aff-muted)' }}>
                              {formatShortDate(c.createdAt)}
                            </td>
                            <td>
                              <strong>{c.adminMaskedName}</strong>
                              <div style={{ fontSize: 11.5, color: 'var(--aff-muted)' }}>{c.adminMaskedEmail}</div>
                            </td>
                            <td>{c.planName}</td>
                            <td className="aff-tabular">{formatUsd(c.grossAmount)}</td>
                            <td className="aff-tabular">
                              <strong>{c.commissionRate}%</strong>
                            </td>
                            <td className="aff-tabular">
                              <strong style={{ color: '#10b981' }}>{formatUsd(c.commissionAmount)}</strong>
                            </td>
                            <td>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-start' }}>
                                <span className={`aff-status-badge aff-status--${c.status === 'maturing' ? 'pending' : c.status}`}>
                                  {t(commissionStatusLabel(c.status))}
                                </span>
                                {(c.status === 'maturing' || c.status === 'pending') && (
                                  <small style={{ fontSize: 10.5, color: maturity.matured ? '#10b981' : '#f59e0b', fontWeight: 700 }}>
                                    {maturity.matured
                                      ? t('Matured / Eligible')
                                      : `${maturity.remainingDays} ${t('days left')}`}
                                  </small>
                                )}
                              </div>
                            </td>
                            <td style={{ fontSize: 12, color: 'var(--aff-muted)' }}>
                              {c.payoutReference || '—'}
                            </td>
                          </tr>
                          );
                        })}
                        {filteredCommissions.length === 0 && (
                          <tr>
                            <td colSpan={8}>
                              <div className="aff-empty-state">
                                <Wallet size={26} style={{ color: '#a78bfa' }} />
                                <strong style={{ color: 'var(--aff-text)' }}>
                                  {t('No commission events recorded yet')}
                                </strong>
                                <span style={{ fontSize: 12 }}>
                                  {t(
                                    'When your referred Admins upgrade to a paid plan, your exact percentage commission appears here.',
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

              {/* ============================================================
                  4. PAYMENT METHODS (ACTIVATION & ACCOUNT DETAILS)
                 ============================================================ */}
              {activeSection === 'payment_methods' && (
                <motion.div
                  key="payment_methods"
                  initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                >
                  <form onSubmit={handleSavePaymentMethods} className="aff-settings-layout">
                    <section className="aff-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                        <div>
                          <h3 className="aff-card-title">{t('Payment Methods')}</h3>
                          <p className="aff-card-sub">
                            {t('Activate your preferred payout methods and save your account details so Super Admin can settle matured commissions quickly.')}
                          </p>
                        </div>
                        <span className="aff-brand-badge">
                          {ALL_PAYOUT_METHODS.filter(m => programSettings.payoutMethods.includes(m.id) && methodsDraft[m.id]?.enabled).length}{' '}
                          / {programSettings.payoutMethods.length} {t('Enabled')}
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14 }}>
                        {ALL_PAYOUT_METHODS.filter(m => programSettings.payoutMethods.includes(m.id)).map(method => {
                          const entry = methodsDraft[method.id] || { enabled: false, details: '' };
                          const isPrimary = primaryMethodDraft === method.id && entry.enabled;
                          const placeholder =
                            method.id === 'bank_transfer'
                              ? t('Bank name, account holder & IBAN')
                              : method.id === 'vodafone_cash'
                                ? t('Vodafone Cash mobile number (e.g. 010...)')
                                : method.id === 'instapay'
                                  ? t('InstaPay @handle or mobile number')
                                  : method.id === 'paypal'
                                    ? t('PayPal email address')
                                    : method.id === 'wise'
                                      ? t('Wise email or account tag')
                                      : t('Stripe Express email / account ID');

                          return (
                            <div
                              key={method.id}
                              style={{
                                padding: 16,
                                borderRadius: 14,
                                background: entry.enabled ? 'var(--aff-surface)' : 'var(--aff-surface-alt)',
                                border: isPrimary
                                  ? '1.5px solid #7c3aed'
                                  : entry.enabled
                                    ? '1px solid rgba(124, 58, 237, 0.3)'
                                    : '1px solid var(--aff-border)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 12,
                                transition: 'all 0.16s ease',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                  <span
                                    style={{
                                      width: 36,
                                      height: 36,
                                      borderRadius: 10,
                                      background: entry.enabled ? 'var(--aff-accent-soft)' : 'var(--aff-surface-sunken)',
                                      color: entry.enabled ? '#7c3aed' : 'var(--aff-muted)',
                                      display: 'grid',
                                      placeItems: 'center',
                                    }}
                                  >
                                    <CreditCard size={17} />
                                  </span>
                                  <div>
                                    <strong style={{ display: 'block', fontSize: 13.5 }}>{t(method.label)}</strong>
                                    <small style={{ fontSize: 11, color: entry.enabled ? '#10b981' : 'var(--aff-muted)', fontWeight: 600 }}>
                                      {entry.enabled ? (isPrimary ? t('Active · Default') : t('Active')) : t('Disabled')}
                                    </small>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={entry.enabled}
                                  aria-label={t(method.label)}
                                  className={`aff-pill-switch${entry.enabled ? ' is-on' : ''}`}
                                  onClick={() => {
                                    const nextEnabled = !entry.enabled;
                                    setMethodsDraft(prev => ({
                                      ...prev,
                                      [method.id]: { ...entry, enabled: nextEnabled },
                                    }));
                                    if (nextEnabled && !methodsDraft[primaryMethodDraft]?.enabled) {
                                      setPrimaryMethodDraft(method.id);
                                    }
                                  }}
                                >
                                  <span className="aff-pill-switch-thumb" />
                                </button>
                              </div>

                              <label className="aff-field">
                                <span className="aff-label" style={{ fontSize: 11.5 }}>
                                  {t('Account Details')}
                                </span>
                                <input
                                  type="text"
                                  maxLength={500}
                                  className="aff-input"
                                  style={{ minHeight: 38, fontSize: 12.5 }}
                                  placeholder={placeholder}
                                  value={entry.details}
                                  disabled={!entry.enabled || savingMethods}
                                  onChange={e =>
                                    setMethodsDraft(prev => ({
                                      ...prev,
                                      [method.id]: { ...entry, details: e.target.value },
                                    }))
                                  }
                                />
                              </label>

                              {entry.enabled && !isPrimary && (
                                <button
                                  type="button"
                                  className="aff-secondary-btn"
                                  style={{ minHeight: 30, fontSize: 11.5, width: 'fit-content' }}
                                  onClick={() => setPrimaryMethodDraft(method.id)}
                                >
                                  <span>{t('Set as Default')}</span>
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </section>

                    <div className="aff-settings-footer-bar">
                      <span style={{ fontSize: 12.5, color: 'var(--aff-muted)' }}>
                        {t('Only payout methods enabled by UpKlick Super Admin are available here.')}
                      </span>
                      <button type="submit" className="aff-primary-btn" disabled={savingMethods}>
                        {savingMethods ? <LoaderCircle size={16} className="animate-spin" /> : <CreditCard size={16} />}
                        <span>{t(savingMethods ? 'Saving…' : 'Save Payment Methods')}</span>
                      </button>
                    </div>
                  </form>
                </motion.div>
              )}

              {/* ============================================================
                  5. MARKETING KIT & BRANDED SIGNUP PAGE
                 ============================================================ */}
              {activeSection === 'kit' && (
                <motion.div
                  key="kit"
                  initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                  style={{ display: 'flex', flexDirection: 'column', gap: 18 }}
                >
                  <div className="aff-charts-two-col">
                    {/* Dedicated Signup Page URLs & QR */}
                    <div className="aff-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      <div>
                        <h3 className="aff-card-title">{t('Your Dedicated Client Signup Links')}</h3>
                        <p className="aff-card-sub">
                          {t(
                            'Prospective clients enter their Full Name, Work Email, and Password to launch a real Admin workspace attributed permanently to you.',
                          )}
                        </p>
                      </div>

                      <div className="aff-field">
                        <span className="aff-label">{t('Short Partner Referral Link')}</span>
                        <div className="aff-copy-box">
                          <span className="aff-copy-url">{shortRefUrl}</span>
                          <button
                            type="button"
                            className="aff-primary-btn"
                            style={{ minHeight: 32, padding: '4px 12px', fontSize: 12 }}
                            onClick={() => copyValue(shortRefUrl, 'Short referral link')}
                          >
                            <Copy size={13} />
                            <span>{t('Copy')}</span>
                          </button>
                        </div>
                      </div>

                      <div className="aff-field">
                        <span className="aff-label">{t('Direct Client Signup Form URL')}</span>
                        <div className="aff-copy-box">
                          <span className="aff-copy-url">{dedicatedSignupUrl}</span>
                          <button
                            type="button"
                            className="aff-secondary-btn"
                            style={{ minHeight: 32, padding: '4px 12px', fontSize: 12 }}
                            onClick={() => copyValue(dedicatedSignupUrl, 'Signup page URL')}
                          >
                            <Copy size={13} />
                            <span>{t('Copy')}</span>
                          </button>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', paddingTop: 6 }}>
                        <AffiliateQrCode
                          value={shortRefUrl}
                          size={112}
                          fileName={`upklick-signup-${profile.refCode.toLowerCase()}.svg`}
                        />
                        <div style={{ flex: 1, minWidth: 200, display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <strong style={{ fontSize: 13.5 }}>{t('Test or Share Live Page')}</strong>
                          <small style={{ fontSize: 12, color: 'var(--aff-muted)', lineHeight: 1.5 }}>
                            {t(
                              'Use the QR code on slides, workshops, or social media cards so clients scan straight into your attributed signup page.',
                            )}
                          </small>
                          <a
                            href={shortRefUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="aff-secondary-btn"
                            style={{ width: 'fit-content' }}
                          >
                            <ExternalLink size={14} />
                            <span>{t('Open Live Signup Page')}</span>
                          </a>
                        </div>
                      </div>
                    </div>

                    {/* Visual Live Preview Mockup of the Branded Client Signup Page */}
                    <div className="aff-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <h3 className="aff-card-title">{t('Client Signup Page Preview')}</h3>
                        <span className="aff-status-badge aff-status--active">{t('Live')}</span>
                      </div>

                      <div
                        style={{
                          padding: 18,
                          borderRadius: 14,
                          background: 'var(--aff-surface-alt)',
                          border: '1px solid var(--aff-border)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 12,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 800, fontSize: 14 }}>
                            <img src="/upclick-mark.svg" alt="" width="22" height="22" />
                            <span>UpKlick</span>
                          </div>
                          <span className="aff-pill" style={{ fontSize: 10.5, padding: '3px 9px' }}>
                            <BadgeCheck size={12} />
                            <span>
                              {t('Invited by Official Partner')}: {profile.name}
                            </span>
                          </span>
                        </div>

                        <div>
                          <strong style={{ fontSize: 15, display: 'block' }}>
                            {t('Create Your UpKlick Admin Account')}
                          </strong>
                          <small style={{ color: 'var(--aff-muted)', fontSize: 11.5 }}>
                            {t('Attributed automatically to code')}: <b>{profile.refCode}</b>
                          </small>
                        </div>

                        <div style={{ display: 'grid', gap: 8 }}>
                          {['Full Name', 'Work Email', 'Password (8+ characters)'].map(placeholder => (
                            <div
                              key={placeholder}
                              style={{
                                padding: '8px 11px',
                                borderRadius: 9,
                                background: 'var(--aff-surface)',
                                border: '1px solid var(--aff-border)',
                                fontSize: 12,
                                color: 'var(--aff-muted)',
                              }}
                            >
                              {t(placeholder)}
                            </div>
                          ))}
                          <div
                            style={{
                              padding: '9px 12px',
                              borderRadius: 9,
                              background: 'linear-gradient(135deg, #7c3aed, #6d28d9)',
                              color: '#ffffff',
                              fontSize: 12,
                              fontWeight: 700,
                              textAlign: 'center',
                            }}
                          >
                            {t('Create Admin Account')} →
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Ready-to-Use Promotional Copy Assets */}
                  <div className="aff-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div>
                      <h3 className="aff-card-title">{t('Ready-to-Use Promotional Copy')}</h3>
                      <p className="aff-card-sub">
                        {t('One-click swipe copy with your unique referral URL already embedded.')}
                      </p>
                    </div>

                    <div className="aff-form-grid">
                      <div
                        style={{
                          padding: 14,
                          borderRadius: 12,
                          background: 'var(--aff-surface-alt)',
                          border: '1px solid var(--aff-border)',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          gap: 12,
                        }}
                      >
                        <div>
                          <span className="aff-brand-badge">{t('English Pitch')}</span>
                          <p style={{ margin: '10px 0 0', fontSize: 12.5, lineHeight: 1.6, color: 'var(--aff-text-secondary)' }}>
                            {promoCopyEn}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="aff-secondary-btn"
                          style={{ width: 'fit-content' }}
                          onClick={() => copyValue(promoCopyEn, 'Promotional copy')}
                        >
                          <Copy size={13} />
                          <span>{t('Copy English Copy')}</span>
                        </button>
                      </div>

                      <div
                        dir="rtl"
                        style={{
                          padding: 14,
                          borderRadius: 12,
                          background: 'var(--aff-surface-alt)',
                          border: '1px solid var(--aff-border)',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          gap: 12,
                        }}
                      >
                        <div>
                          <span className="aff-brand-badge">{t('Arabic Pitch')}</span>
                          <p style={{ margin: '10px 0 0', fontSize: 12.5, lineHeight: 1.7, color: 'var(--aff-text-secondary)' }}>
                            {promoCopyAr}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="aff-secondary-btn"
                          style={{ width: 'fit-content' }}
                          onClick={() => copyValue(promoCopyAr, 'Promotional copy')}
                        >
                          <Copy size={13} />
                          <span>{t('Copy Arabic Copy')}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* ============================================================
                  5. SETTINGS & PAYOUT PROFILE
                 ============================================================ */}
              {activeSection === 'settings' && (
                <motion.div
                  key="settings"
                  initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                >
                  <form onSubmit={handleSaveProfile} className="aff-settings-layout">
                    <div className="aff-settings-top-grid">
                      {/* Left Column: Partner Identity & Contact */}
                      <section className="aff-card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                        <div>
                          <h3 className="aff-card-title">{t('Partner Profile & Payout Settings')}</h3>
                          <p className="aff-card-sub">
                            {t('Keep your contact details and preferred payout destination up to date.')}
                          </p>
                        </div>

                        <div className="aff-form-grid">
                          <label className="aff-field">
                            <span className="aff-label">{t('Full Name')} *</span>
                            <input
                              type="text"
                              required
                              maxLength={100}
                              className="aff-input"
                              value={profName}
                              onChange={e => setProfName(e.target.value)}
                              disabled={savingProfile}
                            />
                          </label>

                          <label className="aff-field">
                            <span className="aff-label">{t('Account Email')}</span>
                            <input
                              type="email"
                              className="aff-input"
                              value={profile.email}
                              disabled
                              style={{ opacity: 0.7 }}
                            />
                          </label>

                          <label className="aff-field">
                            <span className="aff-label">{t('Phone / WhatsApp')}</span>
                            <input
                              type="tel"
                              maxLength={40}
                              className="aff-input"
                              value={profPhone}
                              onChange={e => setProfPhone(e.target.value)}
                              disabled={savingProfile}
                            />
                          </label>

                          <div className="aff-field">
                            <label htmlFor="aff-partner-niche" className="aff-label">
                              {t('Niche / Industry')}
                            </label>
                            <AffiliateSelect
                              id="aff-partner-niche"
                              value={profNiche}
                              onValueChange={setProfNiche}
                              disabled={savingProfile}
                              ariaLabel={t('Niche / Industry')}
                              options={AFFILIATE_NICHES.map(item => ({
                                value: item.id,
                                label: item.label,
                              }))}
                            />
                          </div>

                          <label className="aff-field aff-field--full">
                            <span className="aff-label">{t('Website, Social Profile, or Portfolio URL')}</span>
                            <input
                              type="url"
                              maxLength={300}
                              className="aff-input"
                              value={profSocial}
                              onChange={e => setProfSocial(e.target.value)}
                              disabled={savingProfile}
                            />
                          </label>

                          <label className="aff-field aff-field--full">
                            <span className="aff-label">{t('Partner Bio / Notes')}</span>
                            <textarea
                              maxLength={600}
                              className="aff-textarea"
                              value={profBio}
                              onChange={e => setProfBio(e.target.value)}
                              disabled={savingProfile}
                            />
                          </label>
                        </div>
                      </section>

                      {/* Right Column: Payout Destination & Contract Tier Summary */}
                      <section className="aff-card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                          <div>
                            <h3 className="aff-card-title">{t('Payout Balance & Threshold')}</h3>
                            <p className="aff-card-sub">
                              {t('Minimum Payout Threshold')}: <b className="aff-tabular">{formatUsd(minThreshold)}</b>
                            </p>
                          </div>
                          <span className="aff-status-badge aff-status--active">{t('Active')}</span>
                        </div>

                        {/* Read-only Contract Terms Summary */}
                        <div className="aff-split-preview">
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--aff-text)' }}>
                              {t('Active Commission Tier')}
                            </span>
                            <span className="aff-code-chip">
                              <span>{profile.refCode}</span>
                            </span>
                          </div>
                          <div className="aff-split-row">
                            <div className="aff-split-metric">
                              <small>{t('Commission Rate (%)')}</small>
                              <strong className="aff-tabular" style={{ color: '#7c3aed' }}>
                                {effRate}%
                              </strong>
                            </div>
                            <div className="aff-split-metric">
                              <small>{t('Commission Recurrence Rule')}</small>
                              <strong style={{ fontSize: 13.5 }}>
                                {effType === 'recurring' ? t('Recurring') : t('First payment')}
                              </strong>
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                          <div className="aff-field">
                            <label htmlFor="aff-partner-payout-method" className="aff-label">
                              {t('Preferred Payout Method')}
                            </label>
                            <AffiliateSelect
                              id="aff-partner-payout-method"
                              value={profPayoutMethod}
                              onValueChange={val => setProfPayoutMethod(val as AffiliatePayoutMethod)}
                              disabled={savingProfile}
                              ariaLabel={t('Preferred Payout Method')}
                              options={availablePayoutMethods.map(m => ({
                                value: m.id,
                                label: m.label,
                              }))}
                            />
                          </div>

                          <label className="aff-field">
                            <span className="aff-label">{t('Payout Account Details')}</span>
                            <input
                              type="text"
                              maxLength={500}
                              className="aff-input"
                              placeholder={t('IBAN, InstaPay @handle, wallet phone, or PayPal email')}
                              value={profPayoutDetails}
                              onChange={e => setProfPayoutDetails(e.target.value)}
                              disabled={savingProfile}
                            />
                          </label>
                        </div>
                      </section>
                    </div>

                    <div className="aff-settings-footer-bar">
                      <span style={{ fontSize: 12.5, color: 'var(--aff-muted)' }}>
                        {t('Keep your contact details and preferred payout destination up to date.')}
                      </span>
                      <button type="submit" className="aff-primary-btn" disabled={savingProfile}>
                        {savingProfile ? (
                          <LoaderCircle size={16} className="animate-spin" />
                        ) : (
                          <Handshake size={16} />
                        )}
                        <span>{t(savingProfile ? 'Saving…' : 'Save Partner Settings')}</span>
                      </button>
                    </div>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </main>
      </div>
    </div>
  );
};
