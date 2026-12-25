import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  LoaderCircle,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  Zap,
} from 'lucide-react';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher';
import { ThemeToggle } from '../../components/ui/ThemeToggle';
import { translateText as t, useUILanguage } from '../../i18n/display';
import { registerReferredClientAccount, getAffiliateProgramPlans, normalizeReferralCode, readPersistedReferralCode, trackReferralVisit, usePublicAffiliateCode, type AffiliatePublicPlan } from '../../backend/affiliates';
import { login } from '../../backend/session';
import { backendError } from '../../backend/firebase';
import { loginSuccess } from '../../store/slices/authSlice';
import { routeForRole } from '../../router/ProtectedRoute';
import { showToast } from '../../utils/toast';
import { LegalLinks } from '../legal/LegalLinks';
import './affiliate.css';

function makeSignupRequestId(): string {
  return `ref_trial_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function passwordStrengthLevel(pw: string): 0 | 1 | 2 | 3 | 4 {
  if (!pw) return 0;
  if (pw.length < 8) return 1;
  let score = 2;
  if (/[A-Za-z]/.test(pw) && /\d/.test(pw)) score++;
  if (pw.length >= 11 && /[^A-Za-z0-9]/.test(pw)) score++;
  return Math.min(4, score) as 0 | 1 | 2 | 3 | 4;
}

export const AffiliateReferralSignupPage: React.FC = () => {
  const { code: routeParamCode = '' } = useParams<{ code?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const lang = useUILanguage();
  const reducedMotion = useReducedMotion();

  const resolvedRefCode = useMemo(() => {
    const fromParam = normalizeReferralCode(routeParamCode);
    if (fromParam) return fromParam;
    const fromQuery = normalizeReferralCode(new URLSearchParams(location.search).get('ref'));
    if (fromQuery) return fromQuery;
    return readPersistedReferralCode();
  }, [routeParamCode, location.search]);

  const { record: partnerCodeRecord, loading: codeLoading } = usePublicAffiliateCode(resolvedRefCode);
  const requestedPlanId = useMemo(
    () => new URLSearchParams(location.search).get('plan')?.trim() || '',
    [location.search],
  );
  const [availablePlans, setAvailablePlans] = useState<AffiliatePublicPlan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>(requestedPlanId);

  useEffect(() => {
    setSelectedPlanId(requestedPlanId);
  }, [requestedPlanId]);

  useEffect(() => {
    let active = true;
    void getAffiliateProgramPlans(resolvedRefCode)
      .then(res => {
        if (!active || !Array.isArray(res?.plans)) return;
        setAvailablePlans(res.plans);
        if (requestedPlanId && !res.plans.some(p => p.id === requestedPlanId)) {
          setSelectedPlanId('');
        }
      })
      .catch(() => {
        if (active) setAvailablePlans([]);
      });
    return () => {
      active = false;
    };
  }, [resolvedRefCode, requestedPlanId]);

  useEffect(() => {
    if (resolvedRefCode) {
      void trackReferralVisit(resolvedRefCode, location.pathname);
    }
  }, [resolvedRefCode, location.pathname]);

  const requestIdRef = useRef<string>(makeSignupRequestId());
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const pwScore = useMemo(() => passwordStrengthLevel(password), [password]);
  const activePartnerName =
    partnerCodeRecord && partnerCodeRecord.active ? partnerCodeRecord.affiliateName : '';

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    setError('');

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const effectiveWorkspace =
      workspaceName.trim().length >= 2
        ? workspaceName.trim()
        : cleanName.length >= 2
          ? `${cleanName} Workspace`.slice(0, 80)
          : '';

    if (cleanName.length < 2) {
      setError(t('Please enter your full name (at least 2 characters).'));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError(t('Please enter a valid email address.'));
      return;
    }
    if (password.length < 8 || password.length > 128) {
      setError(t('Password must be between 8 and 128 characters.'));
      return;
    }

    setBusy(true);
    try {
      const regResult = await registerReferredClientAccount({
        name: cleanName,
        workspaceName: effectiveWorkspace,
        email: cleanEmail,
        password,
        language: lang || 'en',
        requestId: requestIdRef.current,
        ...(resolvedRefCode ? { refCode: resolvedRefCode } : {}),
        ...(selectedPlanId ? { planId: selectedPlanId } : {}),
      });

      const session = await login(cleanEmail, password);
      if (session) {
        dispatch(loginSuccess(session));
        showToast.success(t('Welcome to UpKlick! Your workspace is ready.'));
        if (regResult.checkoutPlanId || !regResult.planAssigned) {
          const planParam = regResult.checkoutPlanId || selectedPlanId;
          const billingUrl = planParam
            ? `/dashboard/settings/billing?tab=plans&checkoutPlan=${encodeURIComponent(planParam)}`
            : '/dashboard/settings/billing?tab=plans';
          navigate(billingUrl, { replace: true });
          return;
        }
        navigate(routeForRole(session.role, session.user.allowedTabs), { replace: true });
        return;
      }
      navigate(`/auth/login?email=${encodeURIComponent(cleanEmail)}`, { replace: true });
    } catch (err) {
      setBusy(false);
      requestIdRef.current = makeSignupRequestId();
      setError(backendError(err));
    }
  };

  return (
    <div className="aff-public-shell" dir={lang.startsWith('ar') ? 'rtl' : 'ltr'}>
      <header className="aff-public-topbar">
        <div className="aff-public-topbar-inner">
          <Link to="/" className="aff-brand-link">
            <img src="/upclick-mark.svg" alt="" width="32" height="32" />
            <span>UpKlick</span>
          </Link>
          <div className="aff-public-actions">
            <LanguageSwitcher />
            <ThemeToggle />
            <Link to="/auth/login" className="aff-ghost-link">
              <span>{t('Sign In')}</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="aff-public-main aff-public-main--narrow">
        {/* Left Feature Highlights */}
        <motion.section
          className="aff-hero-col"
          initial={reducedMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, ease: 'easeOut' }}
        >
          {!codeLoading && activePartnerName ? (
            <div className="aff-pill">
              <BadgeCheck size={15} />
              <span>
                {t('Invited by Official Partner')}: <b>{activePartnerName}</b>
              </span>
            </div>
          ) : (
            <div className="aff-pill">
              <Sparkles size={14} />
              <span>{t('Launch Your Admin & White-Label Workspace')}</span>
            </div>
          )}

          <h1 className="aff-hero-title">
            {t('Build, Automate & Scale Your Business with')}{' '}
            <span>UpKlick</span>
          </h1>

          <p className="aff-hero-sub">
            {t(
              'Create your Admin account in seconds and unlock AI agents, high-converting funnels, CRM pipelines, unified inbox, booking pages, and full white-label client management.',
            )}
          </p>

          <div className="aff-benefit-list">
            {[
              {
                title: 'All 12 AI & Business Growth Tools Included',
                desc: 'Funnels, websites, CRM, WhatsApp & email automation, booking, and digital products in one hub.',
              },
              {
                title: 'Full White-Label Agency Capabilities',
                desc: 'Customize branding, manage client sub-accounts, and launch tailored plans under your own brand.',
              },
              {
                title: 'Instant Provisioning & Starter AI Credits',
                desc: 'Your isolated Admin workspace and complimentary trial credits activate immediately after signup.',
              },
            ].map(item => (
              <div key={item.title} className="aff-benefit-item">
                <div className="aff-benefit-icon">
                  <CheckCircle2 size={18} />
                </div>
                <div>
                  <b>{t(item.title)}</b>
                  <small>{t(item.desc)}</small>
                </div>
              </div>
            ))}
          </div>
        </motion.section>

        {/* Right Streamlined Admin Signup Card */}
        <motion.section
          className="aff-form-card"
          initial={reducedMotion ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, delay: 0.05, ease: 'easeOut' }}
        >
          <div className="aff-form-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Zap size={20} style={{ color: '#7c3aed' }} />
              <h2>{t('Create Your UpKlick Account')}</h2>
            </div>
            <p>{t('Start instantly with your full name, work email, and password.')}</p>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }} noValidate>
            {error && (
              <div className="aff-error-alert" role="alert">
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            )}

            <label className="aff-field">
              <span className="aff-label">{t('Full Name')} *</span>
              <div className="aff-input-wrap">
                <span className="aff-input-icon">
                  <UserIcon size={15} />
                </span>
                <input
                  type="text"
                  required
                  maxLength={80}
                  className="aff-input aff-input--with-icon"
                  placeholder={t('Enter your full name')}
                  value={name}
                  onChange={e => setName(e.target.value)}
                  disabled={busy}
                />
              </div>
            </label>

            <label className="aff-field">
              <span className="aff-label">{t('Work Email')} *</span>
              <div className="aff-input-wrap">
                <span className="aff-input-icon">
                  <Mail size={15} />
                </span>
                <input
                  type="email"
                  required
                  maxLength={160}
                  className="aff-input aff-input--with-icon"
                  placeholder="you@company.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  disabled={busy}
                />
              </div>
            </label>

            <div className="aff-field">
              <label htmlFor="ref-signup-pw" className="aff-label">
                <span>{t('Password')} *</span>
              </label>
              <div className="aff-input-wrap">
                <span className="aff-input-icon">
                  <Lock size={15} />
                </span>
                <input
                  id="ref-signup-pw"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  className="aff-input aff-input--with-icon aff-input--with-trail"
                  placeholder={t('At least 8 characters')}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  disabled={busy}
                />
                <button
                  type="button"
                  className="aff-eye-btn"
                  aria-label={t(showPassword ? 'Hide password' : 'Show password')}
                  onClick={() => setShowPassword(v => !v)}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {password.length > 0 && (
                <div className="aff-pw-meter" aria-hidden="true">
                  <div className="aff-pw-bars">
                    {[1, 2, 3, 4].map(bar => (
                      <div
                        key={bar}
                        className={`aff-pw-bar${pwScore >= bar ? ` is-on level-${pwScore}` : ''}`}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            <label className="aff-field">
              <span className="aff-label">
                <span>{t('Company / Workspace Name')}</span>
                <small style={{ color: 'var(--aff-muted)', fontWeight: 500 }}>{t('Optional')}</small>
              </span>
              <div className="aff-input-wrap">
                <span className="aff-input-icon">
                  <Building2 size={15} />
                </span>
                <input
                  type="text"
                  maxLength={80}
                  className="aff-input aff-input--with-icon"
                  placeholder={t('e.g. Growth Media Agency')}
                  value={workspaceName}
                  onChange={e => setWorkspaceName(e.target.value)}
                  disabled={busy}
                />
              </div>
            </label>

            {availablePlans.length > 0 && (
              <div className="aff-field">
                <span className="aff-label">{t('Choose a Plan')}</span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 8 }}>
                  {availablePlans.map(plan => {
                    const isSelected = selectedPlanId === plan.id;
                    const planTitle = lang.startsWith('ar')
                      ? (plan.name?.ar || plan.name?.en)
                      : (plan.name?.en || plan.name?.ar);
                    const billingText =
                      plan.billingType === 'annual'
                        ? t('yr')
                        : plan.billingType === 'monthly'
                          ? t('mo')
                          : '';
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        disabled={busy}
                        onClick={() => setSelectedPlanId(prev => (prev === plan.id ? '' : plan.id))}
                        style={{
                          textAlign: 'start',
                          padding: '10px 12px',
                          borderRadius: 11,
                          cursor: 'pointer',
                          border: `1.5px solid ${isSelected ? '#7c3aed' : 'var(--aff-border)'}`,
                          background: isSelected ? 'var(--aff-accent-soft)' : 'var(--aff-surface-alt)',
                          color: 'var(--aff-text)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 3,
                        }}
                      >
                        <strong style={{ fontSize: 12.5 }}>{planTitle}</strong>
                        <small style={{ fontSize: 11.5, color: isSelected ? '#7c3aed' : 'var(--aff-muted)', fontWeight: 700 }}>
                          {plan.currency} {plan.price}{billingText ? ` / ${billingText}` : ''}
                        </small>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {resolvedRefCode && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 12px',
                  borderRadius: 10,
                  background: 'var(--aff-accent-soft)',
                  fontSize: 12,
                }}
              >
                <span style={{ color: 'var(--aff-text-secondary)' }}>{t('Partner Referral Code')}</span>
                <strong style={{ color: '#7c3aed', letterSpacing: '0.04em' }}>{resolvedRefCode}</strong>
              </div>
            )}

            <button type="submit" className="aff-primary-btn" style={{ width: '100%', marginTop: 4 }} disabled={busy}>
              {busy ? (
                <>
                  <LoaderCircle size={17} className="animate-spin" />
                  <span>{t('Creating Your Workspace…')}</span>
                </>
              ) : (
                <>
                  <span>{t('Create Admin Account')}</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>

            <p style={{ margin: '2px 0 0', fontSize: 11.5, color: 'var(--aff-muted)', textAlign: 'center', lineHeight: 1.5 }}>
              {t('By creating an account, you agree to our')}{' '}
              <Link to="/terms-of-service" style={{ color: '#7c3aed', fontWeight: 600 }}>
                {t('Terms of Service')}
              </Link>{' '}
              &{' '}
              <Link to="/privacy-policy" style={{ color: '#7c3aed', fontWeight: 600 }}>
                {t('Privacy Policy')}
              </Link>
              .
            </p>

            <div
              style={{
                paddingTop: 10,
                borderTop: '1px solid var(--aff-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 12,
                color: 'var(--aff-muted)',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <ShieldCheck size={14} style={{ color: '#10b981' }} />
                {t('Instant Admin Workspace')}
              </span>
              <Link to="/auth/login" style={{ color: '#7c3aed', fontWeight: 700, textDecoration: 'none' }}>
                {t('Already have an account? Sign in')}
              </Link>
            </div>
          </form>
        </motion.section>
      </main>

      <footer
        style={{
          borderTop: '1px solid var(--aff-border)',
          padding: '16px 22px',
          textAlign: 'center',
          fontSize: 12,
          color: 'var(--aff-muted)',
        }}
      >
        <LegalLinks language={lang} />
      </footer>
    </div>
  );
};
