import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Layers,
  LoaderCircle,
  Rocket,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  AGENCY_SUBACCOUNT_TIERS,
  OFFICIAL_PLAN_IDS,
  enrollOfficialAffiliate,
  fetchOfficialUpgradeStatus,
  requestOfficialPlanUpgrade,
  type OfficialUpgradeStatus,
} from '../../backend/officialCatalog';
import { backendError } from '../../backend/firebase';
import { useUILanguage } from '../../i18n/display';
import { showToast } from '../../utils/toast';
import type { RootState } from '../../store';
import { t4 } from '../onboarding/adminPermissionsAndLinks';

export const OfficialUpgradeSection: React.FC = () => {
  const uiLang = useUILanguage();
  const lang = uiLang || 'en';
  const ar = lang.startsWith('ar');
  const auth = useSelector((s: RootState) => s.auth);
  const role = String(auth.role || '').toUpperCase();
  const isTeamOrViewer = Boolean(auth.user?.isTeamMember);
  const isManagedAgency = String(auth.user?.accountType || '').toLowerCase() === 'agency';
  const shouldCheck =
    Boolean(auth.isAuthenticated && auth.user?.id) &&
    !auth.impersonation &&
    !isTeamOrViewer &&
    !isManagedAgency &&
    ['USER', 'ADMIN'].includes(role);

  const [status, setStatus] = useState<OfficialUpgradeStatus | null>(null);
  const [selectedTier, setSelectedTier] = useState<number>(AGENCY_SUBACCOUNT_TIERS[0].accounts);
  const [setupPhone, setSetupPhone] = useState('');
  const [setupNiche, setSetupNiche] = useState('');
  const [promoChannel, setPromoChannel] = useState('');
  const [busyKey, setBusyKey] = useState<string>('');
  const [error, setError] = useState('');
  const [copiedRef, setCopiedRef] = useState(false);

  const refreshStatus = async () => {
    try {
      const next = await fetchOfficialUpgradeStatus();
      setStatus(next);
    } catch {
      setStatus({ eligible: false });
    }
  };

  useEffect(() => {
    if (!shouldCheck) return;
    let active = true;
    void fetchOfficialUpgradeStatus()
      .then(next => {
        if (active) setStatus(next);
      })
      .catch(() => {
        if (active) setStatus({ eligible: false });
      });
    return () => {
      active = false;
    };
  }, [shouldCheck, auth.user?.id]);

  if (!shouldCheck || !status?.eligible) return null;

  const isAdminReseller = status.currentRole === 'ADMIN';
  const pendingSet = new Set(status.pendingUpgradePlanIds || []);
  const agencyPending = pendingSet.has(OFFICIAL_PLAN_IDS['saas-agency']);
  const setupPending = pendingSet.has(OFFICIAL_PLAN_IDS['business-setup']);
  const activeTier =
    AGENCY_SUBACCOUNT_TIERS.find(t => t.accounts === selectedTier) ??
    AGENCY_SUBACCOUNT_TIERS[0];

  const handleRequestUpgrade = async (targetPlanKey: 'saas-agency' | 'business-setup') => {
    if (busyKey) return;
    setError('');
    setBusyKey(targetPlanKey);
    try {
      await requestOfficialPlanUpgrade({
        targetPlanKey,
        ...(targetPlanKey === 'saas-agency' ? { selectedSubAccountsTier: selectedTier } : {}),
        ...(targetPlanKey === 'business-setup'
          ? { phone: setupPhone.trim(), businessNiche: setupNiche.trim() }
          : {}),
      });
      await refreshStatus();
      showToast.success(
        t4(lang, {
          en: 'Upgrade request submitted! Our team will review and activate it shortly.',
          ar: 'تم إرسال طلب الترقية بنجاح! سيقوم فريقنا بمراجعته وتفعيله قريباً.',
          nl: 'Upgrade-aanvraag verzonden! Ons team bekijkt deze binnenkort.',
          de: 'Upgrade-Anfrage gesendet! Unser Team prüft sie in Kürze.',
        }),
      );
    } catch (err) {
      const msg = backendError(err);
      setError(msg);
      showToast.error(msg);
    } finally {
      setBusyKey('');
    }
  };

  const handleEnrollAffiliate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyKey) return;
    const cleanChannel = promoChannel.trim();
    if (cleanChannel.length < 3) {
      setError(
        t4(lang, {
          en: 'Please enter your website, social profile, or promotion channel.',
          ar: 'يرجى إدخال رابط موقعك أو حسابك التسويقي.',
          nl: 'Vul uw website of promotiekanaal in.',
          de: 'Bitte geben Sie Ihre Website oder Ihren Werbekanal ein.',
        }),
      );
      return;
    }
    setError('');
    setBusyKey('affiliate');
    try {
      await enrollOfficialAffiliate({ promotionChannel: cleanChannel });
      await refreshStatus();
      showToast.success(
        t4(lang, {
          en: 'Affiliate partner application submitted without changing your workspace.',
          ar: 'تم تقديم طلب الانضمام كشريك مسوّق دون أي تغيير على مساحة عملك الحالية.',
          nl: 'Affiliate-aanvraag ingediend zonder uw werkruimte te wijzigen.',
          de: 'Affiliate-Antrag eingereicht, ohne Ihren Arbeitsbereich zu ändern.',
        }),
      );
    } catch (err) {
      const msg = backendError(err);
      setError(msg);
      showToast.error(msg);
    } finally {
      setBusyKey('');
    }
  };

  const referralUrl =
    status.affiliate?.status === 'active' && status.affiliate.refCode
      ? `${typeof window !== 'undefined' ? window.location.origin : 'https://app.upklick.net'}/ref/${status.affiliate.refCode}`
      : '';

  return (
    <section
      className="bl-card mt-5 overflow-hidden border border-purple-200/80 dark:border-purple-500/25"
      dir={ar ? 'rtl' : 'ltr'}
      aria-labelledby="official-upgrade-heading"
    >
      <div className="bl-card-head">
        <div>
          <h3 id="official-upgrade-heading" className="flex items-center gap-2">
            <Sparkles size={16} className="text-[#7C3AED] dark:text-[#A78BFA]" />
            <span>
              {t4(lang, {
                en: 'Upgrade Plan / Become a Partner',
                ar: 'ترقية الباقة / الانضمام كشريك',
                nl: 'Pakket upgraden / Word partner',
                de: 'Tarif upgraden / Partner werden',
              })}
            </span>
          </h3>
          <p>
            {t4(lang, {
              en: 'Submit a server-verified upgrade request or join the UpKlick affiliate program — your existing workspace stays completely intact.',
              ar: 'أرسل طلب ترقية معتمد أو انضم لبرنامج الشركاء بالعمولة مع الحفاظ الكامل على مساحة عملك وبياناتك الحالية.',
              nl: 'Vraag een upgrade aan of word affiliate partner — uw huidige werkruimte blijft volledig behouden.',
              de: 'Senden Sie eine Upgrade-Anfrage oder werden Sie Affiliate-Partner — Ihr bestehender Arbeitsbereich bleibt vollständig erhalten.',
            })}
          </p>
        </div>
      </div>

      <div className="bl-card-body space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
          >
            {error}
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-3">
          {/* Card 1: SaaS Mode / Agency */}
          <article className="flex flex-col rounded-2xl border border-purple-200/90 bg-gradient-to-br from-purple-50/80 via-white to-indigo-50/50 p-4 dark:border-purple-500/30 dark:from-[#231942] dark:via-[#171628] dark:to-[#121629]">
            <div className="mb-2 flex items-start justify-between gap-2">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#7C3AED]/15 text-[#7C3AED] dark:text-[#C4B5FD]">
                <Layers size={18} />
              </span>
              {isAdminReseller ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  <CheckCircle2 size={12} />
                  {t4(lang, { en: 'Active', ar: 'نشط', nl: 'Actief', de: 'Aktiv' })}
                </span>
              ) : agencyPending ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                  <Clock size={12} />
                  {t4(lang, { en: 'Pending Approval', ar: 'بانتظار الموافقة', nl: 'In afwachting', de: 'Ausstehend' })}
                </span>
              ) : (
                <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-bold text-purple-700 dark:bg-purple-500/20 dark:text-purple-200">
                  {t4(lang, { en: 'Agency Tier', ar: 'فئة الوكالات', nl: 'Agency', de: 'Agency' })}
                </span>
              )}
            </div>

            <h4 className="text-base font-bold text-slate-900 dark:text-white">
              SaaS Mode / Agency
            </h4>
            <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-300">
              {t4(lang, {
                en: 'White-label domain, client sub-accounts, team roles & recurring billing.',
                ar: 'علامة بيضاء، حسابات عملاء فرعية، فريق وصلاحيات وفوترة متكررة.',
                nl: 'White-label domein, subaccounts, teamrollen & facturatie.',
                de: 'White-Label-Domain, Unterkonten, Teamrollen & Abrechnung.',
              })}
            </p>

            {!isAdminReseller && !agencyPending && (
              <div className="mt-3">
                <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  {t4(lang, { en: 'Sub-Accounts Tier', ar: 'عدد الحسابات الفرعية', nl: 'Aantal subaccounts', de: 'Unterkonten-Stufe' })}
                </label>
                <select
                  className="bl-input w-full text-xs"
                  value={selectedTier}
                  onChange={e => setSelectedTier(Number(e.target.value))}
                >
                  {AGENCY_SUBACCOUNT_TIERS.map(t => (
                    <option key={t.accounts} value={t.accounts}>
                      {t.accounts.toLocaleString('en-US')} accounts — ${t.priceMonthly}/mo
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="mt-auto pt-4">
              {isAdminReseller ? (
                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2 text-center text-xs font-semibold text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300">
                  {t4(lang, {
                    en: `Active (${status.selectedSubAccountsTier || 50} sub-accounts)`,
                    ar: `نشط (${status.selectedSubAccountsTier || 50} حساب فرعي)`,
                    nl: `Actief (${status.selectedSubAccountsTier || 50} subaccounts)`,
                    de: `Aktiv (${status.selectedSubAccountsTier || 50} Unterkonten)`,
                  })}
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={agencyPending || busyKey === 'saas-agency'}
                    onClick={() => void handleRequestUpgrade('saas-agency')}
                    className="bl-btn primary w-full justify-center"
                  >
                    {busyKey === 'saas-agency' ? (
                      <LoaderCircle size={15} className="animate-spin" />
                    ) : agencyPending ? (
                      <Clock size={14} />
                    ) : (
                      <ArrowRight size={14} className={ar ? 'rotate-180' : undefined} />
                    )}
                    <span>
                      {agencyPending
                        ? t4(lang, { en: 'Pending Approval', ar: 'بانتظار الموافقة', nl: 'In afwachting', de: 'Ausstehend' })
                        : t4(lang, {
                            en: `Request Upgrade ($${activeTier.priceMonthly}/mo)`,
                            ar: `طلب الترقية ($${activeTier.priceMonthly}/شهر)`,
                            nl: `Upgrade aanvragen ($${activeTier.priceMonthly}/mnd)`,
                            de: `Upgrade anfragen ($${activeTier.priceMonthly}/Mon.)`,
                          })}
                    </span>
                  </button>
                  <p className="mt-1.5 flex items-center justify-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <ShieldCheck size={12} className="text-emerald-600 dark:text-emerald-400" />
                    <span>
                      {t4(lang, {
                        en: 'No credit card required to request',
                        ar: 'لا يحتاج لحفظ بيانات بطاقة ائتمان لإرسال الطلب',
                        nl: 'Geen creditcard vereist voor aanvraag',
                        de: 'Keine Kreditkarte für Anfrage erforderlich',
                      })}
                    </span>
                  </p>
                </>
              )}
            </div>
          </article>

          {/* Card 2: Business Setup */}
          <article className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#161726]">
            <div className="mb-2 flex items-start justify-between gap-2">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-300">
                <Rocket size={18} />
              </span>
              {status.hasBusinessSetup ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  <CheckCircle2 size={12} />
                  {t4(lang, { en: 'Active', ar: 'نشط', nl: 'Actief', de: 'Aktiv' })}
                </span>
              ) : setupPending ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                  <Clock size={12} />
                  {t4(lang, { en: 'Pending Approval', ar: 'بانتظار الموافقة', nl: 'In afwachting', de: 'Ausstehend' })}
                </span>
              ) : (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200" dir="ltr">
                  <s>$2,000</s> $500
                </span>
              )}
            </div>

            <h4 className="text-base font-bold text-slate-900 dark:text-white">
              Business Setup
            </h4>
            <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-300">
              {t4(lang, {
                en: '30-day done-with-you implementation + 4 private 1-on-1 coaching calls.',
                ar: 'برنامج تأسيس تنفيذي لمدة 30 يوماً مع 4 جلسات تدريب فردية.',
                nl: '30-daagse implementatie + 4 privé 1-op-1 sessies.',
                de: '30-Tage-Umsetzung + 4 private 1-zu-1-Coaching-Calls.',
              })}
            </p>

            {!status.hasBusinessSetup && !setupPending && (
              <div className="mt-3 space-y-2">
                <input
                  type="tel"
                  dir="ltr"
                  className="bl-input w-full text-xs"
                  value={setupPhone}
                  onChange={e => setSetupPhone(e.target.value)}
                  placeholder={t4(lang, { en: 'WhatsApp / Phone (optional)', ar: 'واتساب / الهاتف (اختياري)', nl: 'WhatsApp / Telefoon', de: 'WhatsApp / Telefon' })}
                />
                <input
                  type="text"
                  className="bl-input w-full text-xs"
                  value={setupNiche}
                  onChange={e => setSetupNiche(e.target.value)}
                  placeholder={t4(lang, { en: 'Business niche / goal (optional)', ar: 'مجال العمل / الهدف (اختياري)', nl: 'Niche / doel', de: 'Nische / Ziel' })}
                />
              </div>
            )}

            <div className="mt-auto pt-4">
              {status.hasBusinessSetup ? (
                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2 text-center text-xs font-semibold text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300">
                  {t4(lang, { en: 'Business Setup Enabled', ar: 'باقة التأسيس مفعلة', nl: 'Actief', de: 'Aktiviert' })}
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={setupPending || busyKey === 'business-setup'}
                    onClick={() => void handleRequestUpgrade('business-setup')}
                    className="bl-btn w-full justify-center"
                  >
                    {busyKey === 'business-setup' ? (
                      <LoaderCircle size={15} className="animate-spin" />
                    ) : setupPending ? (
                      <Clock size={14} />
                    ) : (
                      <ArrowRight size={14} className={ar ? 'rotate-180' : undefined} />
                    )}
                    <span>
                      {setupPending
                        ? t4(lang, { en: 'Pending Approval', ar: 'بانتظار الموافقة', nl: 'In afwachting', de: 'Ausstehend' })
                        : t4(lang, { en: 'Request Setup ($500 one-time)', ar: 'طلب التأسيس ($500 دفعة واحدة)', nl: 'Setup aanvragen ($500)', de: 'Setup anfragen ($500)' })}
                    </span>
                  </button>
                  <p className="mt-1.5 flex items-center justify-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <ShieldCheck size={12} className="text-emerald-600 dark:text-emerald-400" />
                    <span>
                      {t4(lang, {
                        en: 'No credit card required to request',
                        ar: 'لا يحتاج لحفظ بيانات بطاقة ائتمان لإرسال الطلب',
                        nl: 'Geen creditcard vereist voor aanvraag',
                        de: 'Keine Kreditkarte für Anfrage erforderlich',
                      })}
                    </span>
                  </p>
                </>
              )}
            </div>
          </article>

          {/* Card 3: Affiliate Partner */}
          <article className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#161726]">
            <div className="mb-2 flex items-start justify-between gap-2">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Users size={18} />
              </span>
              {status.affiliate?.status === 'active' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  <CheckCircle2 size={12} />
                  {t4(lang, { en: 'Active', ar: 'نشط', nl: 'Actief', de: 'Aktiv' })}
                </span>
              ) : status.affiliate?.status === 'pending' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                  <Clock size={12} />
                  {t4(lang, { en: 'Pending Approval', ar: 'بانتظار الموافقة', nl: 'In afwachting', de: 'Ausstehend' })}
                </span>
              ) : (
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  {t4(lang, { en: 'Free to Join', ar: 'انضمام مجاني', nl: 'Gratis', de: 'Kostenlos' })}
                </span>
              )}
            </div>

            <h4 className="text-base font-bold text-slate-900 dark:text-white">
              Affiliate Partner
            </h4>
            <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-300">
              {t4(lang, {
                en: 'Earn up to 25% recurring commission without changing or losing your workspace.',
                ar: 'اربح عمولة متكررة تصل إلى 25% دون المساس بمساحة عملك الحالية.',
                nl: 'Verdien tot 25% commissie zonder uw werkruimte te verliezen.',
                de: 'Bis zu 25% Provision ohne Ihren Arbeitsbereich zu beeinträchtigen.',
              })}
            </p>

            {status.affiliate?.status === 'active' && referralUrl ? (
              <div className="mt-auto space-y-2 pt-4">
                <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 dark:border-slate-700 dark:bg-[#1f2033]">
                  <code className="flex-1 truncate text-[11px] text-slate-700 dark:text-slate-200" dir="ltr">
                    {referralUrl}
                  </code>
                  <button
                    type="button"
                    className="bl-btn sm icon"
                    aria-label="Copy referral URL"
                    onClick={() => {
                      void navigator.clipboard.writeText(referralUrl);
                      setCopiedRef(true);
                      window.setTimeout(() => setCopiedRef(false), 1800);
                    }}
                  >
                    {copiedRef ? <Check size={13} /> : <Copy size={13} />}
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-center">
                  <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 px-2 py-1.5 dark:border-slate-700/80 dark:bg-[#1f2033]">
                    <div className="text-xs font-extrabold text-slate-900 dark:text-white" dir="ltr">
                      {status.affiliate.totalClicks.toLocaleString('en-US')}
                    </div>
                    <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      {t4(lang, { en: 'Clicks', ar: 'النقرات', nl: 'Klikken', de: 'Klicks' })}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 px-2 py-1.5 dark:border-slate-700/80 dark:bg-[#1f2033]">
                    <div className="text-xs font-extrabold text-slate-900 dark:text-white" dir="ltr">
                      {status.affiliate.totalSignups.toLocaleString('en-US')}
                    </div>
                    <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      {t4(lang, { en: 'Signups', ar: 'التسجيلات', nl: 'Aanmeldingen', de: 'Anmeldungen' })}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 px-2 py-1.5 dark:border-slate-700/80 dark:bg-[#1f2033]">
                    <div className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300" dir="ltr">
                      ${status.affiliate.totalCommissionUsd.toFixed(2)}
                    </div>
                    <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      {t4(lang, { en: 'Earned', ar: 'الأرباح', nl: 'Verdiend', de: 'Verdient' })}
                    </div>
                  </div>
                </div>
              </div>
            ) : status.affiliate?.status === 'pending' ? (
              <div className="mt-auto pt-4">
                <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-center text-xs font-semibold text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300">
                  {t4(lang, {
                    en: 'Application under review in Affiliates',
                    ar: 'طلبك قيد المراجعة في إدارة المسوقين',
                    nl: 'Aanvraag in behandeling',
                    de: 'Bewerbung wird geprüft',
                  })}
                </div>
              </div>
            ) : (
              <form onSubmit={e => void handleEnrollAffiliate(e)} className="mt-3 flex flex-1 flex-col">
                <input
                  type="text"
                  required
                  maxLength={300}
                  className="bl-input w-full text-xs"
                  value={promoChannel}
                  onChange={e => setPromoChannel(e.target.value)}
                  placeholder={t4(lang, {
                    en: 'Website or social channel URL',
                    ar: 'رابط موقعك أو حسابك التسويقي',
                    nl: 'Website of social kanaal',
                    de: 'Website oder Social-Kanal',
                  })}
                />
                <div className="mt-auto pt-4">
                  <button
                    type="submit"
                    disabled={busyKey === 'affiliate'}
                    className="bl-btn success w-full justify-center"
                  >
                    {busyKey === 'affiliate' ? (
                      <LoaderCircle size={15} className="animate-spin" />
                    ) : (
                      <ArrowRight size={14} className={ar ? 'rotate-180' : undefined} />
                    )}
                    <span>
                      {t4(lang, {
                        en: 'Join Free as Affiliate',
                        ar: 'انضم مجاناً كشريك مسوّق',
                        nl: 'Gratis aanmelden',
                        de: 'Kostenlos beitreten',
                      })}
                    </span>
                  </button>
                  <p className="mt-1.5 flex items-center justify-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <ShieldCheck size={12} className="text-emerald-600 dark:text-emerald-400" />
                    <span>
                      {t4(lang, {
                        en: 'No credit card required',
                        ar: 'لا يحتاج لحفظ بيانات بطاقة ائتمان',
                        nl: 'Geen creditcard vereist',
                        de: 'Keine Kreditkarte erforderlich',
                      })}
                    </span>
                  </p>
                </div>
              </form>
            )}
          </article>
        </div>
      </div>
    </section>
  );
};
