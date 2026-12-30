import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  LayoutDashboard,
  LoaderCircle,
  LockKeyhole,
  Mail,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  User as UserIcon,
  XCircle,
} from 'lucide-react';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher';
import { backendError } from '../../backend/firebase';
import { logoutFirebase } from '../../backend/session';
import { isDefaultBrandLogo } from '../../backend/workspacePreferences';
import i18n from '../../i18n/i18n';
import { useUILanguage } from '../../i18n/display';
import { localeDirection } from '../../i18n/initialLocale';
import type { RootState } from '../../store';
import { loginSuccess } from '../../store/slices/authSlice';
import {
  setLanguage,
  toggleTheme,
  type Language,
} from '../../store/slices/uiSlice';
import { showToast } from '../../utils/toast';
import { LegalLinks } from '../legal/LegalLinks';
import { readPersistedReferralCode } from '../../backend/affiliates';
import {
  ensureOfficialPublicLink,
  isOfficialPlanSlug,
  type OfficialPlanKey,
} from '../../backend/officialCatalog';
import {
  registerAccountViaLink,
  t4,
  usePublicRegistrationLink,
  type RegisterFromLinkResult,
} from '../onboarding/adminPermissionsAndLinks';
import { OfficialPlanRegistrationView } from './OfficialPlanRegistrationView';
import './login-page.css';

export const PublicRegistrationLinkPage: React.FC = () => {
  const { linkId = '' } = useParams<{ linkId: string }>();
  const [searchParams] = useSearchParams();
  const uiLang = useUILanguage();
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const authState = useSelector((s: RootState) => s.auth);
  const currentLang = useSelector((s: RootState) => s.ui.language);
  const currentTheme = useSelector((s: RootState) => s.ui.theme);
  const lang = uiLang || currentLang || 'en';
  const ar = lang.startsWith('ar');
  const dir: 'rtl' | 'ltr' = ar ? 'rtl' : 'ltr';

  const { link, loading, notFound, error: linkLoadError } =
    usePublicRegistrationLink(linkId);
  const [autoSeedingOfficial, setAutoSeedingOfficial] = useState(false);
  const triedSeedRef = useRef<string>('');
  const officialSlugMatch = isOfficialPlanSlug(linkId)
    ? (linkId.trim().toLowerCase() as OfficialPlanKey)
    : null;

  useEffect(() => {
    if (!notFound || !officialSlugMatch || triedSeedRef.current === officialSlugMatch) return;
    triedSeedRef.current = officialSlugMatch;
    setAutoSeedingOfficial(true);
    void ensureOfficialPublicLink(officialSlugMatch)
      .catch(() => null)
      .finally(() => {
        setAutoSeedingOfficial(false);
      });
  }, [notFound, officialSlugMatch]);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [requestId, setRequestId] = useState(() =>
    crypto.randomUUID().replace(/-/g, ''),
  );

  const handleLanguageChange = (newLang: Language) => {
    try {
      localStorage.setItem('user_selected_lang', newLang);
      localStorage.setItem('i18nextLng', newLang);
    } catch {
      /* Keep selection in Redux */
    }
    void i18n.changeLanguage(newLang);
    dispatch(setLanguage(newLang));
    const nextDir = localeDirection(newLang);
    document.documentElement.dir = nextDir;
    document.documentElement.lang = newLang;
    if (document.body) document.body.dir = nextDir;
  };

  const brandName = link?.brandName?.trim() || 'Upklick';
  const hasCustomLogo = Boolean(
    link?.brandLogoUrl && !isDefaultBrandLogo(link.brandLogoUrl),
  );

  const isLimitReached = Boolean(
    link && link.maxAccounts > 0 && link.usedCount >= link.maxAccounts,
  );
  const isInactive = Boolean(link && !link.active);

  const passwordValid = password.length >= 8 && password.length <= 128;
  const passwordsMatch =
    confirmPassword.length > 0 && password === confirmPassword;

  const unavailableReason = useMemo(() => {
    if (notFound) {
      return {
        title: t4(lang, {
          en: 'Registration Link Not Found',
          ar: 'رابط التسجيل غير متاح',
          nl: 'Registratielink niet gevonden',
          de: 'Registrierungslink nicht gefunden',
        }),
        description: t4(lang, {
          en: 'This registration link does not exist or has been removed by the workspace administrator.',
          ar: 'رابط التسجيل هذا غير موجود أو تم حذفه من قِبل مسؤول المنصة.',
          nl: 'Deze registratielink bestaat niet of is verwijderd door de beheerder.',
          de: 'Dieser Registrierungslink existiert nicht oder wurde vom Administrator entfernt.',
        }),
      };
    }
    if (isInactive) {
      return {
        title: t4(lang, {
          en: 'Registration Temporarily Paused',
          ar: 'التسجيل متوقف حالياً على هذا الرابط',
          nl: 'Registratie tijdelijk gepauzeerd',
          de: 'Registrierung vorübergehend pausiert',
        }),
        description: t4(lang, {
          en: 'The administrator has deactivated signups through this registration link. Please contact your administrator for an active link.',
          ar: 'قام مسؤول مساحة العمل بإيقاف استقبال التسجيلات عبر هذا الرابط حالياً. يرجى التواصل مع المسؤول للحصول على رابط نشط.',
          nl: 'De beheerder heeft registraties via deze link uitgeschakeld.',
          de: 'Der Administrator hat Registrierungen über diesen Link deaktiviert.',
        }),
      };
    }
    if (isLimitReached) {
      return {
        title: t4(lang, {
          en: 'Registration Currently Closed',
          ar: 'التسجيل مكتمل حالياً',
          nl: 'Registratie momenteel gesloten',
          de: 'Registrierung derzeit geschlossen',
        }),
        description: t4(lang, {
          en: 'New account registrations through this link are currently closed. Please contact the workspace team for assistance.',
          ar: 'اكتمل التسجيل عبر هذا الرابط حالياً. يرجى التواصل مع فريق مساحة العمل للمساعدة.',
          nl: 'Nieuwe registraties via deze link zijn momenteel gesloten. Neem contact op met het team.',
          de: 'Neue Registrierungen über diesen Link sind derzeit geschlossen. Bitte wenden Sie sich an das Team.',
        }),
      };
    }
    if (linkLoadError) {
      return {
        title: t4(lang, {
          en: 'Unable to Load Registration Page',
          ar: 'تعذّر تحميل صفحة التسجيل',
          nl: 'Kan registratiepagina niet laden',
          de: 'Registrierungsseite konnte nicht geladen werden',
        }),
        description: linkLoadError,
      };
    }
    return null;
  }, [notFound, isInactive, isLimitReached, linkLoadError, lang]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy || !link || unavailableReason) return;

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setSubmitError(
        t4(lang, {
          en: 'Please enter your full name (at least 2 characters).',
          ar: 'يرجى إدخال الاسم الكامل (حرفان على الأقل).',
          nl: 'Vul uw volledige naam in (minimaal 2 tekens).',
          de: 'Bitte geben Sie Ihren vollständigen Namen ein (mindestens 2 Zeichen).',
        }),
      );
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setSubmitError(
        t4(lang, {
          en: 'Please enter a valid email address.',
          ar: 'يرجى إدخال بريد إلكتروني صحيح.',
          nl: 'Vul een geldig e-mailadres in.',
          de: 'Bitte geben Sie eine gültige E-Mail-Adresse ein.',
        }),
      );
      return;
    }

    if (!passwordValid) {
      setSubmitError(
        t4(lang, {
          en: 'Password must be between 8 and 128 characters.',
          ar: 'يجب أن تتكون كلمة المرور من 8 إلى 128 حرفاً.',
          nl: 'Wachtwoord moet tussen 8 en 128 tekens lang zijn.',
          de: 'Das Passwort muss zwischen 8 und 128 Zeichen lang sein.',
        }),
      );
      return;
    }

    if (password !== confirmPassword) {
      setSubmitError(
        t4(lang, {
          en: 'Passwords do not match.',
          ar: 'كلمتا المرور غير متطابقتين.',
          nl: 'Wachtwoorden komen niet overeen.',
          de: 'Die Passwörter stimmen nicht überein.',
        }),
      );
      return;
    }

    setBusy(true);
    setSubmitError('');

    try {
      if (authState.isAuthenticated) {
        await logoutFirebase().catch(() => {});
      }

      const refCode = readPersistedReferralCode();
      const result = await registerAccountViaLink({
        linkId: link.id,
        name: trimmedName,
        email: trimmedEmail,
        password,
        language: lang,
        requestId,
        ...(refCode ? { refCode } : {}),
      });

      dispatch(loginSuccess(result.session));
      showToast.success(
        t4(lang, {
          en: `Welcome, ${result.session.user.name}! Your account is ready.`,
          ar: `مرحباً ${result.session.user.name}! تم إنشاء حسابك بنجاح.`,
          nl: `Welkom, ${result.session.user.name}! Uw account is klaar.`,
          de: `Willkommen, ${result.session.user.name}! Ihr Konto ist bereit.`,
        }),
      );

      if (result.role === 'ADMIN') {
        const adminDest =
          result.targetRoute?.startsWith('/admin')
            ? result.targetRoute
            : link.targetRoute?.startsWith('/admin')
              ? link.targetRoute
              : '/admin/dashboard';
        navigate(adminDest, { replace: true });
      } else if (
        result.requiresCheckout ||
        (link.accountType === 'USER' &&
          link.planBillingMode === 'payment_required') ||
        (link.accountType === 'USER' &&
          !link.applyFreeTrial &&
          result.planAssigned === false)
      ) {
        const planParam = result.checkoutPlanId || link.assignedPlanId;
        const billingUrl = planParam
          ? `/dashboard/settings/billing?tab=plans&checkoutPlan=${encodeURIComponent(planParam)}`
          : '/dashboard/settings/billing?tab=plans';
        navigate(billingUrl, { replace: true });
      } else {
        const userDest =
          result.targetRoute?.startsWith('/dashboard')
            ? result.targetRoute
            : link.targetRoute?.startsWith('/dashboard')
              ? link.targetRoute
              : '/dashboard';
        navigate(userDest, { replace: true });
      }
    } catch (err) {
      setRequestId(crypto.randomUUID().replace(/-/g, ''));
      const message = backendError(err);
      setSubmitError(message);
      showToast.error(message);
    } finally {
      setBusy(false);
    }
  };

  const navigateAfterRegistration = (result: RegisterFromLinkResult) => {
    if (!link) return;
    if (result.role === 'AFFILIATE') {
      navigate('/affiliate', { replace: true });
    } else if (result.role === 'ADMIN') {
      const adminDest =
        result.targetRoute?.startsWith('/admin')
          ? result.targetRoute
          : link.targetRoute?.startsWith('/admin')
            ? link.targetRoute
            : '/admin/dashboard';
      navigate(adminDest, { replace: true });
    } else if (
      result.requiresCheckout ||
      (link.accountType === 'USER' &&
        link.planBillingMode === 'payment_required') ||
      (link.accountType === 'USER' &&
        !link.applyFreeTrial &&
        result.planAssigned === false)
    ) {
      const planParam = result.checkoutPlanId || link.assignedPlanId;
      const billingUrl = planParam
        ? `/dashboard/settings/billing?tab=plans&checkoutPlan=${encodeURIComponent(planParam)}`
        : '/dashboard/settings/billing?tab=plans';
      navigate(billingUrl, { replace: true });
    } else {
      const userDest =
        result.targetRoute?.startsWith('/dashboard')
          ? result.targetRoute
          : link.targetRoute?.startsWith('/dashboard')
            ? link.targetRoute
            : '/dashboard';
      navigate(userDest, { replace: true });
    }
  };

  const submitOfficialRegistration = async (payload: {
    name: string;
    email: string;
    password: string;
    businessName?: string;
    phone?: string;
    selectedSubAccountsTier?: number;
    businessNiche?: string;
    setupCallNotes?: string;
    promotionChannel?: string;
    promotionPlan?: string;
  }): Promise<RegisterFromLinkResult | null> => {
    if (busy || !link || unavailableReason) return null;
    setBusy(true);
    setSubmitError('');
    try {
      if (authState.isAuthenticated) {
        await logoutFirebase().catch(() => {});
      }
      const refCode = readPersistedReferralCode();
      const result = await registerAccountViaLink({
        linkId: link.id,
        ...payload,
        language: lang,
        requestId,
        ...(refCode ? { refCode } : {}),
      });
      dispatch(loginSuccess(result.session));
      showToast.success(
        t4(lang, {
          en: `Welcome, ${result.session.user.name}! Your account is ready.`,
          ar: `مرحباً ${result.session.user.name}! تم إنشاء حسابك بنجاح.`,
          nl: `Welkom, ${result.session.user.name}! Uw account is klaar.`,
          de: `Willkommen, ${result.session.user.name}! Ihr Konto ist bereit.`,
        }),
      );
      return result;
    } catch (err) {
      setRequestId(crypto.randomUUID().replace(/-/g, ''));
      const message = backendError(err);
      setSubmitError(message);
      showToast.error(message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const resolvedOfficialKey: OfficialPlanKey | null =
    link && !unavailableReason
      ? isOfficialPlanSlug(link.officialPlanKey)
        ? link.officialPlanKey
        : isOfficialPlanSlug(link.id)
          ? link.id
          : null
      : null;

  if (!loading && !autoSeedingOfficial && link && resolvedOfficialKey) {
    return (
      <OfficialPlanRegistrationView
        planKey={resolvedOfficialKey}
        link={link}
        initialAccountsParam={searchParams.get('accounts')}
        lang={lang}
        currentLang={currentLang}
        currentTheme={currentTheme === 'dark' ? 'dark' : 'light'}
        busy={busy}
        submitError={submitError}
        onClearError={() => setSubmitError('')}
        onToggleTheme={() => dispatch(toggleTheme())}
        onLanguageChange={handleLanguageChange}
        onSubmitRegistration={submitOfficialRegistration}
        onNavigateAfterSuccess={navigateAfterRegistration}
      />
    );
  }

  return (
    <main
      lang={lang}
      dir={dir}
      className="login-page grid min-h-[100dvh] bg-[#f7f8fc] text-slate-900 dark:bg-[#10111b] dark:text-white lg:grid-cols-2"
    >
      {/* Form Column */}
      <section className="login-form-side flex min-h-[100dvh] flex-col justify-between bg-white px-5 py-4 dark:bg-[#141520] sm:px-9 lg:px-12 xl:px-16">
        {/* Top Header */}
        <header className="login-top-bar flex items-center justify-between w-full gap-3">
          <div className="login-brand flex items-center gap-2.5 min-w-0">
            {hasCustomLogo ? (
              <img
                src={link!.brandLogoUrl}
                alt={brandName}
                className="h-9 max-w-[140px] rounded-lg object-contain"
              />
            ) : (
              <img
                src="/upclick-mark.svg"
                alt=""
                width={34}
                height={34}
                className="h-8 w-8 shrink-0 object-contain sm:h-9 sm:w-9"
              />
            )}
            <span className="flex min-w-0 flex-col leading-none">
              <span className="login-brand-word truncate text-[19px] font-extrabold tracking-tight text-slate-900 dark:text-white">
                {brandName}
              </span>
              {!hasCustomLogo && (
                <span className="mt-0.5 truncate text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                  {t4(lang, {
                    en: 'Ideas to Impact',
                    ar: 'أفكار تصنع أثراً',
                    nl: 'Van idee tot impact',
                    de: 'Von der Idee zur Wirkung',
                  })}
                </span>
              )}
            </span>
          </div>

          <div className="login-controls flex items-center gap-2 shrink-0">
            <LanguageSwitcher onLanguageChange={handleLanguageChange} />
            <button
              type="button"
              onClick={() => dispatch(toggleTheme())}
              aria-label={t4(lang, {
                en:
                  currentTheme === 'dark'
                    ? 'Switch to light mode'
                    : 'Switch to dark mode',
                ar:
                  currentTheme === 'dark'
                    ? 'التبديل إلى الوضع النهاري'
                    : 'التبديل إلى الوضع الليلي',
                nl:
                  currentTheme === 'dark'
                    ? 'Schakel naar lichte modus'
                    : 'Schakel naar donkere modus',
                de:
                  currentTheme === 'dark'
                    ? 'In den hellen Modus wechseln'
                    : 'In den dunklen Modus wechseln',
              })}
              className="login-theme-btn grid h-8 w-8 place-items-center rounded-xl border border-slate-200 bg-slate-50/90 text-slate-600 hover:bg-slate-100 dark:border-slate-700/80 dark:bg-[#191a27] dark:text-amber-400 dark:hover:bg-slate-800 shadow-sm transition-all active:scale-95 cursor-pointer"
            >
              {currentTheme === 'dark' ? (
                <Sun size={16} className="text-amber-400" />
              ) : (
                <Moon size={16} className="text-slate-600" />
              )}
            </button>
          </div>
        </header>

        {/* Body Content */}
        <div className="login-form-content mx-auto my-auto w-full max-w-md py-6">
          {loading || autoSeedingOfficial ? (
            <div
              role="status"
              className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-6 py-12 text-center dark:border-slate-800 dark:bg-[#191a27]"
            >
              <LoaderCircle
                size={28}
                className="animate-spin text-[#7C3AED] dark:text-[#A78BFA]"
              />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                {t4(lang, {
                  en: 'Verifying registration link…',
                  ar: 'جارٍ التحقق من رابط التسجيل…',
                  nl: 'Registratielink controleren…',
                  de: 'Registrierungslink wird überprüft…',
                })}
              </p>
            </div>
          ) : unavailableReason ? (
            <div
              role="alert"
              className="flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50/80 p-7 text-center shadow-sm dark:border-slate-800 dark:bg-[#191a27]"
            >
              <span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
                <XCircle size={24} />
              </span>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                {unavailableReason.title}
              </h1>
              <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
                {unavailableReason.description}
              </p>
              <Link
                to="/auth/login"
                className="login-submit mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition"
              >
                <span>
                  {t4(lang, {
                    en: 'Go to Sign In',
                    ar: 'الانتقال إلى تسجيل الدخول',
                    nl: 'Naar aanmelden',
                    de: 'Zur Anmeldung',
                  })}
                </span>
                <ArrowRight
                  size={16}
                  className={ar ? 'rotate-180' : undefined}
                />
              </Link>
            </div>
          ) : link ? (
            <>
              <div className="login-heading mb-6">
                <div className="mb-3">
                  <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-purple-200/80 bg-purple-50/90 px-3 py-1.5 text-[11px] font-semibold tracking-wide text-purple-700 dark:border-purple-500/25 dark:bg-purple-500/15 dark:text-purple-300">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                    <span className="truncate">
                      {t4(lang, {
                        en: `${brandName} Workspace`,
                        ar: `مساحة عمل ${brandName}`,
                        nl: `${brandName} Werkruimte`,
                        de: `${brandName} Arbeitsbereich`,
                      })}
                    </span>
                  </div>
                </div>

                <h1 className="text-2xl sm:text-3xl font-bold leading-tight tracking-tight text-slate-900 dark:text-white">
                  {t4(lang, {
                    en: 'Create Your Account',
                    ar: 'إنشاء حساب جديد',
                    nl: 'Maak uw account aan',
                    de: 'Erstellen Sie Ihr Konto',
                  })}
                </h1>
                <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-300">
                  {t4(lang, {
                    en: `Complete the form below to join ${brandName} and access your workspace immediately.`,
                    ar: `أكمل البيانات التالية لإنشاء حسابك في ${brandName} والدخول مباشرةً إلى مساحة العمل.`,
                    nl: `Vul het onderstaande formulier in om deel te nemen aan ${brandName} en direct toegang te krijgen tot uw werkruimte.`,
                    de: `Füllen Sie das Formular aus, um Ihr Konto bei ${brandName} zu erstellen und sofort auf Ihren Arbeitsbereich zuzugreifen.`,
                  })}
                </p>
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs leading-5 text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300 shadow-sm"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                  <span>{submitError}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="login-fields space-y-3.5">
                {/* 1. Full Name */}
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {t4(lang, {
                    en: 'Full Name',
                    ar: 'الاسم الكامل',
                    nl: 'Volledige naam',
                    de: 'Vollständiger Name',
                  })}
                  <span className="login-input-wrap mt-1.5 flex h-11 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 transition-colors transition-shadow focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 dark:border-slate-700 dark:bg-[#191a27] dark:focus-within:border-violet-400 dark:focus-within:ring-violet-400/25">
                    <UserIcon size={17} className="shrink-0 text-slate-400" />
                    <input
                      className="w-full border-0 bg-transparent text-sm font-normal text-slate-900 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none placeholder:text-slate-400 dark:text-white"
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      autoComplete="name"
                      placeholder={t4(lang, {
                        en: 'Enter your full name',
                        ar: 'أدخل الاسم الكامل',
                        nl: 'Vul uw volledige naam in',
                        de: 'Vollständigen Namen eingeben',
                      })}
                      value={fullName}
                      onChange={(ev) => {
                        setFullName(ev.target.value);
                        if (submitError) setSubmitError('');
                      }}
                    />
                  </span>
                </label>

                {/* 2. Email */}
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {t4(lang, {
                    en: 'Email',
                    ar: 'البريد الإلكتروني',
                    nl: 'E-mailadres',
                    de: 'E-Mail-Adresse',
                  })}
                  <span className="login-input-wrap mt-1.5 flex h-11 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 transition-colors transition-shadow focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 dark:border-slate-700 dark:bg-[#191a27] dark:focus-within:border-violet-400 dark:focus-within:ring-violet-400/25">
                    <Mail size={17} className="shrink-0 text-slate-400" />
                    <input
                      className="w-full border-0 bg-transparent text-sm font-normal text-slate-900 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none placeholder:text-slate-400 dark:text-white"
                      type="email"
                      dir="ltr"
                      required
                      maxLength={160}
                      autoComplete="email"
                      placeholder="name@company.com"
                      value={email}
                      onChange={(ev) => {
                        setEmail(ev.target.value);
                        if (submitError) setSubmitError('');
                      }}
                    />
                  </span>
                </label>

                {/* 3. Password */}
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {t4(lang, {
                    en: 'Password',
                    ar: 'كلمة المرور',
                    nl: 'Wachtwoord',
                    de: 'Passwort',
                  })}
                  <span className="login-input-wrap mt-1.5 flex h-11 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 transition-colors transition-shadow focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 dark:border-slate-700 dark:bg-[#191a27] dark:focus-within:border-violet-400 dark:focus-within:ring-violet-400/25">
                    <LockKeyhole size={17} className="shrink-0 text-slate-400" />
                    <input
                      className="w-full border-0 bg-transparent text-sm font-normal text-slate-900 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none placeholder:text-slate-400 dark:text-white"
                      type={showPassword ? 'text' : 'password'}
                      dir="ltr"
                      required
                      minLength={8}
                      maxLength={128}
                      autoComplete="new-password"
                      placeholder={t4(lang, {
                        en: 'At least 8 characters',
                        ar: '8 أحرف على الأقل',
                        nl: 'Minimaal 8 tekens',
                        de: 'Mindestens 8 Zeichen',
                      })}
                      value={password}
                      onChange={(ev) => {
                        setPassword(ev.target.value);
                        if (submitError) setSubmitError('');
                      }}
                    />
                    <button
                      type="button"
                      aria-label={t4(lang, {
                        en: showPassword ? 'Hide password' : 'Show password',
                        ar: showPassword
                          ? 'إخفاء كلمة المرور'
                          : 'إظهار كلمة المرور',
                        nl: showPassword
                          ? 'Wachtwoord verbergen'
                          : 'Wachtwoord tonen',
                        de: showPassword
                          ? 'Passwort verbergen'
                          : 'Passwort anzeigen',
                      })}
                      onClick={() => setShowPassword((v) => !v)}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700"
                    >
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </span>
                </label>

                {/* 4. Confirm Password */}
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {t4(lang, {
                    en: 'Confirm Password',
                    ar: 'تأكيد كلمة المرور',
                    nl: 'Wachtwoord bevestigen',
                    de: 'Passwort bestätigen',
                  })}
                  <span className="login-input-wrap mt-1.5 flex h-11 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 transition-colors transition-shadow focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 dark:border-slate-700 dark:bg-[#191a27] dark:focus-within:border-violet-400 dark:focus-within:ring-violet-400/25">
                    <LockKeyhole size={17} className="shrink-0 text-slate-400" />
                    <input
                      className="w-full border-0 bg-transparent text-sm font-normal text-slate-900 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none placeholder:text-slate-400 dark:text-white"
                      type={showConfirmPassword ? 'text' : 'password'}
                      dir="ltr"
                      required
                      minLength={8}
                      maxLength={128}
                      autoComplete="new-password"
                      placeholder={t4(lang, {
                        en: 'Re-enter your password',
                        ar: 'أعد كتابة كلمة المرور',
                        nl: 'Voer wachtwoord opnieuw in',
                        de: 'Passwort erneut eingeben',
                      })}
                      value={confirmPassword}
                      onChange={(ev) => {
                        setConfirmPassword(ev.target.value);
                        if (submitError) setSubmitError('');
                      }}
                    />
                    <button
                      type="button"
                      aria-label={t4(lang, {
                        en: showConfirmPassword
                          ? 'Hide password'
                          : 'Show password',
                        ar: showConfirmPassword
                          ? 'إخفاء كلمة المرور'
                          : 'إظهار كلمة المرور',
                        nl: showConfirmPassword
                          ? 'Wachtwoord verbergen'
                          : 'Wachtwoord tonen',
                        de: showConfirmPassword
                          ? 'Passwort verbergen'
                          : 'Passwort anzeigen',
                      })}
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700"
                    >
                      {showConfirmPassword ? (
                        <EyeOff size={17} />
                      ) : (
                        <Eye size={17} />
                      )}
                    </button>
                  </span>
                </label>

                {/* Live Password Checks */}
                <div className="flex flex-wrap items-center gap-4 pt-0.5 text-[11px]">
                  <span
                    className={`inline-flex items-center gap-1.5 ${
                      passwordValid
                        ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    <Check size={13} />
                    {t4(lang, {
                      en: '8+ characters',
                      ar: '8 أحرف على الأقل',
                      nl: '8+ tekens',
                      de: 'Mind. 8 Zeichen',
                    })}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 ${
                      passwordsMatch
                        ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                        : confirmPassword.length > 0
                          ? 'text-rose-500 font-medium'
                          : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    <Check size={13} />
                    {t4(lang, {
                      en: 'Passwords match',
                      ar: 'تطابق كلمتي المرور',
                      nl: 'Wachtwoorden komen overeen',
                      de: 'Passwörter stimmen überein',
                    })}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="login-submit mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition active:scale-[0.99] disabled:cursor-wait disabled:opacity-80"
                >
                  {busy ? (
                    <>
                      <LoaderCircle size={17} className="animate-spin" />
                      <span>
                        {t4(lang, {
                          en: 'Creating your account…',
                          ar: 'جارٍ إنشاء حسابك…',
                          nl: 'Account aanmaken…',
                          de: 'Konto wird erstellt…',
                        })}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>
                        {t4(lang, {
                          en: 'Create Account',
                          ar: 'إنشاء الحساب',
                          nl: 'Account aanmaken',
                          de: 'Konto erstellen',
                        })}
                      </span>
                      <ArrowRight
                        size={16}
                        className={ar ? 'rotate-180' : undefined}
                      />
                    </>
                  )}
                </button>
              </form>

              <p className="mt-5 text-center text-xs text-slate-500 dark:text-slate-300">
                {t4(lang, {
                  en: 'Already have an account?',
                  ar: 'لديك حساب بالفعل؟',
                  nl: 'Heeft u al een account?',
                  de: 'Haben Sie bereits ein Konto?',
                })}{' '}
                <Link
                  to="/auth/login"
                  className="font-semibold text-[#7C3AED] hover:underline dark:text-[#A78BFA]"
                >
                  {t4(lang, {
                    en: 'Sign in',
                    ar: 'تسجيل الدخول',
                    nl: 'Aanmelden',
                    de: 'Anmelden',
                  })}
                </Link>
              </p>

              <div className="login-trust mt-5 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <BadgeCheck size={15} className="text-emerald-500" />
                <span>
                  {t4(lang, {
                    en: 'Instant encrypted workspace provisioning',
                    ar: 'تجهيز فوري وآمن لمساحة العمل الخاصة بك',
                    nl: 'Directe beveiligde werkruimte-inrichting',
                    de: 'Sofortige verschlüsselte Arbeitsbereichs-Bereitstellung',
                  })}
                </span>
              </div>
            </>
          ) : null}
        </div>

        {/* Footer */}
        <footer className="login-footer flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[11px] text-slate-400 dark:text-slate-400 mt-4">
          <span>© 2026 {brandName}</span>
          <LegalLinks language={currentLang} />
          <Link to="/data-deletion">
            {t4(lang, {
              en: 'Data Deletion',
              ar: 'حذف البيانات',
              nl: 'Gegevens verwijderen',
              de: 'Datenlöschung',
            })}
          </Link>
        </footer>
      </section>

      {/* Right Brand Showcase Panel (Desktop) */}
      <aside className="login-showcase relative hidden min-h-[100dvh] overflow-hidden bg-[#201d3b] text-white lg:flex lg:flex-col lg:justify-between lg:px-10 lg:py-8 xl:px-14">
        <div className="login-showcase-backdrop pointer-events-none absolute inset-0" />
        <div className="pointer-events-none absolute -right-40 -top-48 h-[560px] w-[560px] rounded-full border border-white/[.06] shadow-[0_0_0_50px_rgba(255,255,255,.025),0_0_0_110px_rgba(255,255,255,.018)]" />

        <div className="login-showcase-header relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/10 font-bold text-white ring-1 ring-white/15">
              <img src="/upclick-mark.svg" width="28" height="28" alt="" />
            </span>
            <span className="text-lg font-bold tracking-tight">{brandName}</span>
          </div>
          <span className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[.06] px-3 py-1.5 text-[10px] font-medium tracking-wide text-slate-100">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            {t4(lang, {
              en: 'OFFICIAL REGISTRATION PORTAL',
              ar: 'بوابة التسجيل المعتمدة',
              nl: 'OFFICIEEL REGISTRATIEPORTAAL',
              de: 'OFFIZIELLES REGISTRIERUNGSPORTAL',
            })}
          </span>
        </div>

        <div className="relative z-10 mx-auto my-auto w-full max-w-xl py-8">
          <div className="login-showcase-eyebrow mb-4 flex items-center gap-2 text-[10px] font-semibold tracking-[.18em]">
            <Sparkles size={14} />
            {t4(lang, {
              en: 'DEDICATED WORKSPACE ONBOARDING',
              ar: 'انضمام مباشر إلى مساحة العمل',
              nl: 'DIRECTE WERKRUIMTE-TOEGANG',
              de: 'DIREKTER ARBEITSBEREICH-ZUGANG',
            })}
          </div>
          <h2 className="text-4xl font-semibold leading-[1.12] tracking-tight xl:text-[44px]">
            {t4(lang, {
              en: 'Launch faster.',
              ar: 'انطلق بسرعة.',
              nl: 'Start sneller.',
              de: 'Schneller starten.',
            })}
            <br />
            <span className="login-showcase-highlight">
              {t4(lang, {
                en: 'Everything ready on day one.',
                ar: 'مساحة عملك جاهزة منذ اللحظة الأولى.',
                nl: 'Alles klaar vanaf dag één.',
                de: 'Alles bereit ab dem ersten Tag.',
              })}
            </span>
          </h2>
          <p className="mt-4 max-w-md text-sm leading-6 text-indigo-100/90">
            {t4(lang, {
              en: 'Your account is automatically configured with the right workspace permissions, tools, and settings so you can get straight to work.',
              ar: 'يتم تهيئة حسابك تلقائياً بالصلاحيات والأدوات والإعدادات المخصصة لك لتبدأ العمل فوراً بدون خطوات معقدة.',
              nl: 'Uw account wordt automatisch geconfigureerd met de juiste rechten en tools.',
              de: 'Ihr Konto wird automatisch mit den passenden Berechtigungen und Tools eingerichtet.',
            })}
          </p>

          {link && !unavailableReason && (
            <div className="mt-8 rounded-2xl border border-white/15 bg-white/[.08] p-5 shadow-[0_24px_80px_rgba(5,4,20,.32)] backdrop-blur-md space-y-3.5">
              <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/15 text-white">
                    <LayoutDashboard size={20} />
                  </span>
                  <div className="min-w-0">
                    <b className="block truncate text-sm font-semibold text-white">
                      {t4(lang, {
                        en: `${brandName} Workspace`,
                        ar: `مساحة عمل ${brandName}`,
                        nl: `${brandName} Werkruimte`,
                        de: `${brandName} Arbeitsbereich`,
                      })}
                    </b>
                    <small className="block truncate text-xs text-indigo-100/70">
                      {t4(lang, {
                        en: 'Dedicated Business Environment',
                        ar: 'بيئة عمل متكاملة وجاهزة للانطلاق',
                        nl: 'Geïntegreerde bedrijfsomgeving',
                        de: 'Integrierte Geschäftsumgebung',
                      })}
                    </small>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-400/15 px-3 py-1 text-xs font-semibold text-emerald-300 border border-emerald-400/25">
                  <CheckCircle2 size={13} />
                  {t4(lang, {
                    en: 'Ready',
                    ar: 'جاهز',
                    nl: 'Gereed',
                    de: 'Bereit',
                  })}
                </span>
              </div>

              <div className="space-y-2.5 text-xs text-indigo-100/85">
                <div className="flex items-center gap-2.5">
                  <Check size={14} className="text-emerald-300 shrink-0" />
                  <span>
                    {t4(lang, {
                      en: 'Tailored workspace tools and dashboard ready from your first sign-in',
                      ar: 'أدوات ولوحة تحكم مهيأة للعمل مباشرةً منذ تسجيل الدخول الأول',
                      nl: 'Werkruimtetools en dashboard direct klaar vanaf uw eerste aanmelding',
                      de: 'Arbeitsbereich-Tools und Dashboard sofort ab der ersten Anmeldung bereit',
                    })}
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Check size={14} className="text-emerald-300 shrink-0" />
                  <span>
                    {t4(lang, {
                      en: 'Immediate access right after registration — no waiting',
                      ar: 'تفعيل ودخول فوري للوحة التحكم بمجرد إتمام التسجيل',
                      nl: 'Direct inloggen na registratie — zonder wachttijd',
                      de: 'Sofortiger Zugang direkt nach der Registrierung',
                    })}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-4 text-[11px] text-indigo-100/50">
          <span>
            {t4(lang, {
              en: 'Protected multi-tenant workspace architecture',
              ar: 'بنية مساحات عمل متعددة ومعزولة بأعلى معايير الأمان',
              nl: 'Beveiligde multi-tenant werkruimte-architectuur',
              de: 'Geschützte Multi-Tenant-Arbeitsbereichsarchitektur',
            })}
          </span>
          <span className="flex items-center gap-1.5">
            <ShieldCheck size={13} />
            {brandName}
          </span>
        </div>
      </aside>
    </main>
  );
};

export default PublicRegistrationLinkPage;
