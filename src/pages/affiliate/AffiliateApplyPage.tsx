import React, { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  DollarSign,
  Eye,
  EyeOff,
  Globe,
  Handshake,
  LayoutDashboard,
  LoaderCircle,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  User as UserIcon,
} from 'lucide-react';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher';
import { ThemeToggle } from '../../components/ui/ThemeToggle';
import { translateText as t, useUILanguage } from '../../i18n/display';
import type { RootState } from '../../store';
import { loginSuccess } from '../../store/slices/authSlice';
import { login } from '../../backend/session';
import { backendError } from '../../backend/firebase';
import { showToast } from '../../utils/toast';
import {
  AFFILIATE_NICHES,
  ALL_PAYOUT_METHODS,
  submitAffiliateApplication,
  useAffiliateProgramSettings,
  type AffiliatePayoutMethod,
} from '../../backend/affiliates';
import { LegalLinks } from '../legal/LegalLinks';
import { AffiliateSelect } from './AffiliateSelect';
import './affiliate.css';

const HEARD_FROM_OPTIONS = [
  { id: 'social_media', label: 'Social Media (Instagram / LinkedIn / Facebook / X)' },
  { id: 'youtube', label: 'YouTube / Video Review' },
  { id: 'friend_partner', label: 'Friend or Existing UpKlick Partner' },
  { id: 'search_google', label: 'Google Search' },
  { id: 'community_event', label: 'Agency Community or Event' },
  { id: 'current_user', label: 'I Already Use UpKlick' },
  { id: 'other', label: 'Other' },
] as const;

function computePasswordStrength(pw: string): { score: 0 | 1 | 2 | 3 | 4; label: string } {
  if (!pw) return { score: 0, label: '' };
  if (pw.length < 8) return { score: 1, label: 'Weak (min. 8 characters)' };
  let score = 2;
  if (/[A-Za-z]/.test(pw) && /\d/.test(pw)) score++;
  if (pw.length >= 11 && /[^A-Za-z0-9]/.test(pw)) score++;
  const clamped = Math.min(4, score) as 0 | 1 | 2 | 3 | 4;
  const labels: Record<number, string> = {
    1: 'Weak (min. 8 characters)',
    2: 'Fair password',
    3: 'Good password',
    4: 'Strong password',
  };
  return { score: clamped, label: labels[clamped] || '' };
}

function makeRequestId(): string {
  return `aff_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export const AffiliateApplyPage: React.FC = () => {
  const lang = useUILanguage();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();
  const authState = useSelector((s: RootState) => s.auth);
  const { settings } = useAffiliateProgramSettings();

  const requestIdRef = useRef<string>(makeRequestId());

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phone, setPhone] = useState('');
  const [niche, setNiche] = useState<string>('marketing_agency');
  const [experience, setExperience] = useState('');
  const [socialUrl, setSocialUrl] = useState('');
  const [heardFrom, setHeardFrom] = useState<string>('social_media');
  const [promotionPlan, setPromotionPlan] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<AffiliatePayoutMethod>('bank_transfer');
  const [payoutDetails, setPayoutDetails] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  const [estimatedClients, setEstimatedClients] = useState(20);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const availablePayoutMethods = useMemo(() => {
    const enabled = new Set<string>(settings.payoutMethods);
    const filtered = ALL_PAYOUT_METHODS.filter(m => enabled.has(m.id));
    return filtered.length > 0 ? filtered : ALL_PAYOUT_METHODS;
  }, [settings.payoutMethods]);

  const pwStrength = useMemo(() => computePasswordStrength(password), [password]);

  const avgPlanPrice = 99;
  const rate = settings.defaultCommissionRate || 10;
  const monthlyEstimate = useMemo(
    () => Math.round(estimatedClients * avgPlanPrice * (rate / 100) * 100) / 100,
    [estimatedClients, rate],
  );
  const annualEstimate = useMemo(() => Math.round(monthlyEstimate * 12), [monthlyEstimate]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    setError('');

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();
    const cleanExperience = experience.trim();
    const cleanSocial = socialUrl.trim();
    const cleanPitch = promotionPlan.trim();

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
    if (!cleanExperience) {
      setError(t('Please share your experience and audience size.'));
      return;
    }
    if (!cleanPitch) {
      setError(t('Please describe how you plan to promote UpKlick.'));
      return;
    }
    if (!agreedToTerms) {
      setError(t('Please agree to the Affiliate Partner Terms to submit your application.'));
      return;
    }

    setBusy(true);
    try {
      await submitAffiliateApplication({
        name: cleanName,
        email: cleanEmail,
        password,
        phone: cleanPhone,
        niche,
        experience: cleanExperience,
        socialUrl: cleanSocial,
        heardFrom,
        promotionPlan: cleanPitch,
        payoutMethod,
        payoutDetails: payoutDetails.trim(),
        agreedToTerms: true,
        language: lang || 'en',
        requestId: requestIdRef.current,
      });

      const session = await login(cleanEmail, password);
      if (session) {
        dispatch(loginSuccess(session));
      }
      showToast.success(t('Your partner application has been submitted for review!'));
      navigate('/affiliate', { replace: true });
    } catch (err) {
      setBusy(false);
      requestIdRef.current = makeRequestId();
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
            <span className="aff-brand-badge">{t('Partners')}</span>
          </Link>
          <div className="aff-public-actions">
            <LanguageSwitcher />
            <ThemeToggle />
            {authState.isAuthenticated && authState.role === 'AFFILIATE' ? (
              <Link to="/affiliate" className="aff-primary-btn" style={{ minHeight: 36, padding: '6px 14px', fontSize: 12.5 }}>
                <LayoutDashboard size={14} />
                <span>{t('Partner Portal')}</span>
              </Link>
            ) : (
              <Link to="/auth/login" className="aff-ghost-link">
                <span>{t('Partner Sign In')}</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="aff-public-main">
        {/* Hero & Interactive Commission Estimator */}
        <motion.section
          className="aff-hero-col"
          initial={reducedMotion ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: 'easeOut' }}
        >
          <div className="aff-pill">
            <Sparkles size={14} />
            <span>
              {t('Official UpKlick Affiliate Program')} · {rate}% {t('Commission')}
            </span>
          </div>

          <h1 className="aff-hero-title">
            {t('Refer Agencies & Creators to UpKlick.')}{' '}
            <span>{t('Earn Recurring SaaS Revenue.')}</span>
          </h1>

          <p className="aff-hero-sub">
            {t(
              'Partner with UpKlick to share an all-in-one AI, white-label CRM, funnel, and automation platform. Get your own branded referral signup page and earn transparent commissions on every paid subscription.',
            )}
          </p>

          {/* Interactive Earnings Estimator */}
          <div className="aff-estimator-card">
            <div className="aff-estimator-top">
              <div>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--aff-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {t('Estimated Partner Earnings')}
                </span>
                <div style={{ fontSize: 13, color: 'var(--aff-text-secondary)', marginTop: 3 }}>
                  <b>{estimatedClients}</b> {t('referred paid agencies')} × $99/{t('mo')} ({rate}%)
                </div>
              </div>
              <div style={{ textAlign: 'end' }}>
                <div className="aff-estimator-amount">
                  ${monthlyEstimate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  <small style={{ fontSize: 12, fontWeight: 600, color: 'var(--aff-muted)' }}>/{t('mo')}</small>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--aff-muted)' }}>
                  ≈ ${annualEstimate.toLocaleString('en-US')}/{t('year')}
                </div>
              </div>
            </div>
            <input
              type="range"
              min={1}
              max={100}
              value={estimatedClients}
              onChange={e => setEstimatedClients(Number(e.target.value))}
              className="aff-range-slider"
              aria-label={t('Referred paid agencies')}
            />
          </div>

          <div className="aff-benefit-list">
            <div className="aff-benefit-item">
              <div className="aff-benefit-icon">
                <DollarSign size={18} />
              </div>
              <div>
                <b>{t('Transparent Commission Ledger')}</b>
                <small>
                  {t('Track every click, trial Admin signup, and paid subscription commission in real time.')}
                </small>
              </div>
            </div>
            <div className="aff-benefit-item">
              <div className="aff-benefit-icon">
                <Globe size={18} />
              </div>
              <div>
                <b>{t('Dedicated Partner Signup Page & QR Kit')}</b>
                <small>
                  {t('Share a clean client registration page attributed strictly to your partner code.')}
                </small>
              </div>
            </div>
            <div className="aff-benefit-item">
              <div className="aff-benefit-icon">
                <TrendingUp size={18} />
              </div>
              <div>
                <b>{t('Flexible Local & Global Payouts')}</b>
                <small>
                  {t('Receive payouts via Vodafone Cash, InstaPay, Etisalat Cash, Orange Cash, Bank Transfer, or STC Pay.')}
                </small>
              </div>
            </div>
          </div>
        </motion.section>

        {/* Application Form */}
        <motion.section
          className="aff-form-card"
          initial={reducedMotion ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.06, ease: 'easeOut' }}
        >
          <div className="aff-form-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 6 }}>
              <Handshake size={22} style={{ color: '#7c3aed' }} />
              <h2>{t('Apply to Become an UpKlick Partner')}</h2>
            </div>
            <p>
              {t(
                'Complete your partner profile below. Our team reviews applications promptly and unlocks your referral dashboard upon approval.',
              )}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="aff-form-grid" noValidate>
            {error && (
              <div className="aff-field--full aff-error-alert" role="alert">
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            )}

            {/* Full Name */}
            <label className="aff-field">
              <span className="aff-label">{t('Full Name')} *</span>
              <div className="aff-input-wrap">
                <span className="aff-input-icon">
                  <UserIcon size={15} />
                </span>
                <input
                  type="text"
                  required
                  maxLength={100}
                  className="aff-input aff-input--with-icon"
                  placeholder={t('Enter your full name')}
                  value={name}
                  onChange={e => setName(e.target.value)}
                  disabled={busy}
                />
              </div>
            </label>

            {/* Email */}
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
                  placeholder="partner@company.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  disabled={busy}
                />
              </div>
            </label>

            {/* Password */}
            <div className="aff-field">
              <label htmlFor="aff-apply-pw" className="aff-label">
                <span>{t('Password')} *</span>
                {pwStrength.label && (
                  <small style={{ fontWeight: 600, color: 'var(--aff-muted)' }}>{t(pwStrength.label)}</small>
                )}
              </label>
              <div className="aff-input-wrap">
                <span className="aff-input-icon">
                  <Lock size={15} />
                </span>
                <input
                  id="aff-apply-pw"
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
                        className={`aff-pw-bar${pwStrength.score >= bar ? ` is-on level-${pwStrength.score}` : ''}`}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Phone / WhatsApp */}
            <label className="aff-field">
              <span className="aff-label">{t('Phone / WhatsApp')}</span>
              <div className="aff-input-wrap">
                <span className="aff-input-icon">
                  <Phone size={15} />
                </span>
                <input
                  type="tel"
                  maxLength={40}
                  className="aff-input aff-input--with-icon"
                  placeholder="+20 100 000 0000"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  disabled={busy}
                />
              </div>
            </label>

            {/* Niche / Industry */}
            <div className="aff-field">
              <label htmlFor="aff-apply-niche" className="aff-label">
                {t('What is your niche / industry?')} *
              </label>
              <AffiliateSelect
                id="aff-apply-niche"
                value={niche}
                onValueChange={setNiche}
                disabled={busy}
                ariaLabel={t('What is your niche / industry?')}
                options={AFFILIATE_NICHES.map(item => ({
                  value: item.id,
                  label: item.label,
                }))}
              />
            </div>

            {/* How did you hear about UpKlick? */}
            <div className="aff-field">
              <label htmlFor="aff-apply-heard" className="aff-label">
                {t('How did you hear about UpKlick?')}
              </label>
              <AffiliateSelect
                id="aff-apply-heard"
                value={heardFrom}
                onValueChange={setHeardFrom}
                disabled={busy}
                ariaLabel={t('How did you hear about UpKlick?')}
                options={HEARD_FROM_OPTIONS.map(item => ({
                  value: item.id,
                  label: item.label,
                }))}
              />
            </div>

            {/* Experience & Audience Size */}
            <label className="aff-field aff-field--full">
              <span className="aff-label">{t('Experience & Audience Reach')} *</span>
              <input
                type="text"
                required
                maxLength={500}
                className="aff-input"
                placeholder={t('e.g. 4 years in agency consulting, 25K YouTube subscribers & active B2B newsletter')}
                value={experience}
                onChange={e => setExperience(e.target.value)}
                disabled={busy}
              />
            </label>

            {/* Social / Website / Portfolio URL */}
            <label className="aff-field aff-field--full">
              <span className="aff-label">{t('Website, Social Profile, or Portfolio URL')}</span>
              <div className="aff-input-wrap">
                <span className="aff-input-icon">
                  <Globe size={15} />
                </span>
                <input
                  type="url"
                  maxLength={300}
                  className="aff-input aff-input--with-icon"
                  placeholder="https://linkedin.com/in/yourprofile"
                  value={socialUrl}
                  onChange={e => setSocialUrl(e.target.value)}
                  disabled={busy}
                />
              </div>
            </label>

            {/* Short Pitch / Promotion Plan */}
            <label className="aff-field aff-field--full">
              <span className="aff-label">{t('Promotion Plan (How do you plan to promote UpKlick?)')} *</span>
              <textarea
                required
                maxLength={1200}
                className="aff-textarea"
                placeholder={t(
                  'Share your channels, tutorials, agency onboarding workshops, or content strategy for referring clients to UpKlick…',
                )}
                value={promotionPlan}
                onChange={e => setPromotionPlan(e.target.value)}
                disabled={busy}
              />
            </label>

            {/* Payout Method Preference */}
            <div className="aff-field">
              <label htmlFor="aff-apply-payout" className="aff-label">
                {t('Preferred Payout Method')} *
              </label>
              <AffiliateSelect
                id="aff-apply-payout"
                value={payoutMethod}
                onValueChange={val => setPayoutMethod(val as AffiliatePayoutMethod)}
                disabled={busy}
                ariaLabel={t('Preferred Payout Method')}
                options={availablePayoutMethods.map(method => ({
                  value: method.id,
                  label: method.label,
                }))}
              />
            </div>

            {/* Payout Account / Handle (Optional at application, editable later) */}
            <label className="aff-field">
              <span className="aff-label">{t('Payout Account / Handle (Optional)')}</span>
              <input
                type="text"
                maxLength={500}
                className="aff-input"
                placeholder={t('IBAN, InstaPay @handle, wallet phone, or PayPal email')}
                value={payoutDetails}
                onChange={e => setPayoutDetails(e.target.value)}
                disabled={busy}
              />
            </label>

            {/* Terms Agreement */}
            <label className="aff-field--full aff-checkbox-row" style={{ marginTop: 4 }}>
              <input
                type="checkbox"
                checked={agreedToTerms}
                onChange={e => setAgreedToTerms(e.target.checked)}
                disabled={busy}
              />
              <span>
                {t('I agree to the UpKlick Affiliate Partner Terms and ethical promotion guidelines.')}{' '}
                <Link to="/terms-of-service" target="_blank" rel="noreferrer" style={{ color: '#7c3aed', fontWeight: 600 }}>
                  {t('Terms of Service')}
                </Link>
              </span>
            </label>

            {/* Submit */}
            <div className="aff-field--full" style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <button type="submit" className="aff-primary-btn" style={{ width: '100%' }} disabled={busy}>
                {busy ? (
                  <>
                    <LoaderCircle size={17} className="animate-spin" />
                    <span>{t('Submitting Application…')}</span>
                  </>
                ) : (
                  <>
                    <span>{t('Submit Partner Application')}</span>
                    <ArrowRight size={16} />
                  </>
                )}
              </button>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                  fontSize: 12,
                  color: 'var(--aff-muted)',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <ShieldCheck size={14} style={{ color: '#10b981' }} />
                  {t('Encrypted partner credentials & real-time attribution')}
                </span>
                <span>
                  {t('Already applied?')}{' '}
                  <Link to="/auth/login" style={{ color: '#7c3aed', fontWeight: 700, textDecoration: 'none' }}>
                    {t('Sign in here')}
                  </Link>
                </span>
              </div>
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
