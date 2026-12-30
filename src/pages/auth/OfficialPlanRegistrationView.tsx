import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, MotionConfig, useReducedMotion, useSpring } from 'framer-motion';
import {
  ArrowRight,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Coins,
  Crown,
  Eye,
  EyeOff,
  Globe,
  Layers,
  LoaderCircle,
  LockKeyhole,
  Mail,
  Moon,
  Phone,
  Rocket,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Sun,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher';
import { AGENCY_SUBACCOUNT_TIERS, type OfficialPlanKey } from '../../backend/officialCatalog';
import type { Language } from '../../store/slices/uiSlice';
import { LegalLinks } from '../legal/LegalLinks';
import {
  t4,
  type AdminRegistrationLink,
  type RegisterFromLinkResult,
} from '../onboarding/adminPermissionsAndLinks';
import './login-page.css';
import './official-plan-registration.css';

interface OfficialPlanRegistrationViewProps {
  planKey: OfficialPlanKey;
  link: AdminRegistrationLink;
  initialAccountsParam: string | null;
  lang: string;
  currentLang: Language;
  currentTheme: 'light' | 'dark';
  busy: boolean;
  submitError: string;
  onClearError: () => void;
  onToggleTheme: () => void;
  onLanguageChange: (newLang: Language) => void;
  onSubmitRegistration: (payload: {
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
  }) => Promise<RegisterFromLinkResult | null>;
  onNavigateAfterSuccess: (result: RegisterFromLinkResult) => void;
}

const PLAN_ICONS: Record<OfficialPlanKey, React.FC<{ size?: number; className?: string }>> = {
  'direct-sales': ShoppingCart,
  'saas-agency': Layers,
  'business-setup': Rocket,
  'affiliate-partner': Users,
};

const tiltSpring = { stiffness: 175, damping: 24 };

const PlanPhoto = React.memo(function PlanPhoto({ planKey }: { planKey: OfficialPlanKey }) {
  const frame = useRef<HTMLDivElement>(null);
  const rotateX = useSpring(0, tiltSpring);
  const rotateY = useSpring(0, tiltSpring);
  const [failed, setFailed] = useState(false);
  const Icon = PLAN_ICONS[planKey];

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const desktop = window.matchMedia(
      '(min-width: 64rem) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)',
    );
    const tilt = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const rect = element.getBoundingClientRect();
      rotateX.set((0.5 - (event.clientY - rect.top) / rect.height) * 4);
      rotateY.set(((event.clientX - rect.left) / rect.width - 0.5) * 5);
    };
    const reset = () => {
      rotateX.set(0);
      rotateY.set(0);
    };
    const detach = () => {
      element.removeEventListener('pointermove', tilt);
      element.removeEventListener('pointerleave', reset);
      rotateX.jump(0);
      rotateY.jump(0);
    };
    const sync = () => {
      if (!desktop.matches) return detach();
      element.addEventListener('pointermove', tilt, { passive: true });
      element.addEventListener('pointerleave', reset);
    };
    sync();
    desktop.addEventListener('change', sync);
    return () => {
      desktop.removeEventListener('change', sync);
      detach();
    };
  }, [rotateX, rotateY]);

  return (
    <div ref={frame} className="plan-photo" aria-hidden="true">
      <motion.div className="plan-photo-stack" style={{ rotateX, rotateY }}>
        {failed ? (
          <div className="plan-photo-surface grid place-items-center">
            <Icon size={54} />
          </div>
        ) : (
          <img
            src={`/registration/${planKey}.webp`}
            alt=""
            width={1200}
            height={800}
            loading="lazy"
            decoding="async"
            draggable={false}
            className="plan-photo-surface object-cover object-top"
            onError={() => setFailed(true)}
          />
        )}
      </motion.div>
    </div>
  );
});

export const OfficialPlanRegistrationView: React.FC<OfficialPlanRegistrationViewProps> = ({
  planKey,
  link,
  initialAccountsParam,
  lang,
  currentLang,
  currentTheme,
  busy,
  submitError,
  onClearError,
  onToggleTheme,
  onLanguageChange,
  onSubmitRegistration,
  onNavigateAfterSuccess,
}) => {
  const ar = lang.startsWith('ar');
  const dir: 'rtl' | 'ltr' = ar ? 'rtl' : 'ltr';
  const reduceMotion = useReducedMotion();

  const initialTier = useMemo(() => {
    const parsed = Number(initialAccountsParam);
    return (
      AGENCY_SUBACCOUNT_TIERS.find(t => t.accounts === parsed)?.accounts ??
      AGENCY_SUBACCOUNT_TIERS[0].accounts
    );
  }, [initialAccountsParam]);

  const [selectedTierAccounts, setSelectedTierAccounts] = useState<number>(initialTier);
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [businessNiche, setBusinessNiche] = useState('');
  const [setupCallNotes, setSetupCallNotes] = useState('');
  const [promotionChannel, setPromotionChannel] = useState('');
  const [promotionPlan, setPromotionPlan] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [localError, setLocalError] = useState('');
  const [completedResult, setCompletedResult] = useState<RegisterFromLinkResult | null>(null);

  const activeTier =
    AGENCY_SUBACCOUNT_TIERS.find(t => t.accounts === selectedTierAccounts) ??
    AGENCY_SUBACCOUNT_TIERS[0];

  const trialDays =
    link.trialDays !== null && link.trialDays !== undefined
      ? link.trialDays
      : planKey === 'business-setup'
        ? 30
        : planKey === 'affiliate-partner'
          ? 0
          : 14;
  const bonusCredits = Math.max(0, Number(link.initialCredits) || 0);

  const noCardCopy = t4(lang, {
    en: 'No credit card required',
    ar: 'لا يحتاج لحفظ بيانات بطاقة ائتمان',
    nl: 'Geen creditcard vereist',
    de: 'Keine Kreditkarte erforderlich',
  });

  const passwordValid = password.length >= 8 && password.length <= 128;
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;
  const displayError = localError || submitError;
  const PlanIcon = PLAN_ICONS[planKey];
  const isAgencyHero = planKey === 'saas-agency';

  const planMeta = useMemo(() => {
    if (planKey === 'direct-sales') {
      return {
        badge: t4(lang, {
          en: 'Direct Sales',
          ar: 'المبيعات المباشرة',
          nl: 'Direct Sales',
          de: 'Direct Sales',
        }),
        caption: t4(lang, {
          en: 'From first call to close',
          ar: 'من أول مكالمة إلى إتمام البيع',
          nl: 'Van het eerste gesprek tot de verkoop',
          de: 'Vom Erstgespräch bis zum Abschluss',
        }),
        heading: t4(lang, {
          en: 'Launch your business workspace',
          ar: 'أطلق مساحة عمل مشروعك الآن',
          nl: 'Start uw bedrijfsomgeving',
          de: 'Starten Sie Ihren Arbeitsbereich',
        }),
        subheading: t4(lang, {
          en: 'Everything you need to capture leads, close sales with AI, book appointments, and get paid.',
          ar: 'كل ما تحتاجه لاستقطاب العملاء وإغلاق المبيعات بالذكاء الاصطناعي والحجوزات والمدفوعات.',
          nl: 'Alles om leads vast te leggen, te verkopen met AI, afspraken te boeken en betaald te worden.',
          de: 'Alles, um Leads zu gewinnen, mit KI zu verkaufen, Termine zu buchen und Zahlungen zu erhalten.',
        }),
        ctaLabel: t4(lang, {
          en: `Start ${trialDays || 14}-Day Free Trial`,
          ar: `ابدأ تجربة ${trialDays || 14} يومًا مجانًا`,
          nl: `Start ${trialDays || 14} dagen gratis`,
          de: `${trialDays || 14} Tage kostenlos starten`,
        }),
        highlights: [
          t4(lang, { en: '1 business account with full core tools', ar: 'حساب عمل واحد بكافة الأدوات الأساسية', nl: '1 bedrijfsaccount met alle kerntools', de: '1 Geschäftskonto mit allen Kerntools' }),
          t4(lang, { en: 'AI Marketing Agent & live AI sales calls', ar: 'وكيل التسويق الذكي ومكالمات المبيعات المباشرة', nl: 'AI-marketingagent & live AI-verkoopgesprekken', de: 'KI-Marketing-Agent & Live-KI-Verkaufsgespräche' }),
          t4(lang, { en: 'Funnels, websites, forms & drag-and-drop builder', ar: 'المسارات والمواقع والنماذج بالسحب والإفلات', nl: 'Funnels, websites & drag-and-drop builder', de: 'Funnels, Websites & Drag-and-Drop-Builder' }),
          t4(lang, { en: 'Ads, email, SMS, Mini Chat & automations', ar: 'الإعلانات والبريد والرسائل وMini Chat والأتمتة', nl: 'Advertenties, e-mail, sms & automatiseringen', de: 'Ads, E-Mail, SMS & Automatisierungen' }),
          t4(lang, { en: 'Calendar bookings, products & ROI reports', ar: 'التقويم والحجوزات والمنتجات وتقارير العائد ROI', nl: 'Agenda, boekingen, producten & ROI-rapporten', de: 'Kalender, Buchungen, Produkte & ROI-Berichte' }),
        ],
      };
    }
    if (planKey === 'saas-agency') {
      return {
        badge: t4(lang, {
          en: 'SaaS Mode / Agency · Most Popular',
          ar: 'وضع SaaS / الوكالات · الأكثر اختياراً',
          nl: 'SaaS-modus / Agency · Meest gekozen',
          de: 'SaaS-Modus / Agency · Am beliebtesten',
        }),
        caption: t4(lang, {
          en: 'Your agency, your brand',
          ar: 'وكالتك بعلامتك التجارية',
          nl: 'Uw bureau, uw eigen merk',
          de: 'Ihre Agentur, Ihre Marke',
        }),
        heading: t4(lang, {
          en: 'Run your own white-label SaaS & agency',
          ar: 'أطلق منصتك الخاصة بعلامتك التجارية',
          nl: 'Run uw eigen white-label SaaS & bureau',
          de: 'Starten Sie Ihre eigene White-Label-SaaS',
        }),
        subheading: t4(lang, {
          en: 'Create client sub-accounts under your brand, logo, and custom domain — with your own recurring billing.',
          ar: 'أنشئ حسابات عملائك تحت شعارك واسمك ونطاقك المخصص مع خطط اشتراك وفوترة متكررة خاصة بك.',
          nl: 'Maak klantaccounts aan onder uw eigen merk, logo en domein met terugkerende facturatie.',
          de: 'Erstellen Sie Kundenkonten unter Ihrer Marke, Ihrem Logo und Ihrer Domain mit eigener Abrechnung.',
        }),
        ctaLabel: t4(lang, {
          en: `Start ${trialDays || 14}-Day Free Trial`,
          ar: `ابدأ تجربة ${trialDays || 14} يومًا مجانًا`,
          nl: `Start ${trialDays || 14} dagen gratis`,
          de: `${trialDays || 14} Tage kostenlos starten`,
        }),
        highlights: [
          t4(lang, { en: 'White-label brand name, logo & custom domain', ar: 'علامة بيضاء كاملة: شعارك واسمك ونطاقك', nl: 'Volledig white-label merk, logo & domein', de: 'White-Label-Marke, Logo & eigene Domain' }),
          t4(lang, { en: `Up to ${activeTier.accounts.toLocaleString('en-US')} client sub-accounts`, ar: `حتى ${activeTier.accounts.toLocaleString('en-US')} حساب عميل فرعي`, nl: `Tot ${activeTier.accounts.toLocaleString('en-US')} klant-subaccounts`, de: `Bis zu ${activeTier.accounts.toLocaleString('en-US')} Kunden-Unterkonten` }),
          t4(lang, { en: 'Team members, custom roles & permissions', ar: 'أعضاء الفريق والأدوار والصلاحيات المخصصة', nl: 'Teamleden, rollen & rechten', de: 'Teammitglieder, Rollen & Berechtigungen' }),
          t4(lang, { en: 'Recurring billing, plans & resell toolbox', ar: 'فوترة متكررة وخطط اشتراك وصندوق القوالب', nl: 'Terugkerende facturatie & sjablonen', de: 'Wiederkehrende Abrechnung & Vorlagen' }),
          t4(lang, { en: 'Cross-account automation & priority support', ar: 'أتمتة عبر الحسابات ودعم فني ذو أولوية', nl: 'Cross-account automatisering & support', de: 'Kontoübergreifende Automatisierung & Support' }),
        ],
      };
    }
    if (planKey === 'business-setup') {
      return {
        badge: t4(lang, {
          en: 'Business Setup · Done-With-You',
          ar: 'تأسيس الأعمال · تنفيذ معك',
          nl: 'Business Setup · Samen gerealiseerd',
          de: 'Business Setup · Gemeinsam umgesetzt',
        }),
        caption: t4(lang, {
          en: 'A guided launch in 30 days',
          ar: 'نرافقك حتى الإطلاق خلال 30 يومًا',
          nl: 'Samen live in 30 dagen',
          de: 'Gemeinsam in 30 Tagen zum Start',
        }),
        heading: t4(lang, {
          en: 'Book your 30-day implementation & setup',
          ar: 'احجز برنامج التأسيس التنفيذي لمدة 30 يوماً',
          nl: 'Plan uw 30-daagse implementatie',
          de: 'Buchen Sie Ihre 30-Tage-Umsetzung',
        }),
        subheading: t4(lang, {
          en: 'Go from idea to launch with 4 private 1-on-1 coaching calls and hands-on platform setup.',
          ar: 'من الفكرة إلى الإطلاق الكامل مع 4 جلسات تدريب فردية وتنفيذ عملي لكل أدوات المنصة.',
          nl: 'Van idee tot lancering met 4 privé 1-op-1 coachingsessies en volledige inrichting.',
          de: 'Von der Idee bis zum Launch mit 4 privaten 1-zu-1-Coaching-Calls und vollem Setup.',
        }),
        ctaLabel: t4(lang, {
          en: 'Book Your Setup Call',
          ar: 'احجز مكالمة التأسيس',
          nl: 'Boek uw setup-gesprek',
          de: 'Setup-Gespräch buchen',
        }),
        highlights: [
          t4(lang, { en: '30-day guided implementation program', ar: 'برنامج تأسيس وتنفيذ لمدة 30 يوماً', nl: '30-daags begeleid implementatieprogramma', de: '30-tägiges begleitetes Umsetzungsprogramm' }),
          t4(lang, { en: '4 private 1-on-1 strategy & coaching calls', ar: '4 جلسات تدريب واستشارة فردية (1-on-1)', nl: '4 privé 1-op-1 coachingsessies', de: '4 private 1-zu-1-Coaching-Calls' }),
          t4(lang, { en: 'Done-for-you funnel, website & branding assets', ar: 'بناء المسار والموقع والشعار وأصول العلامة التجارية', nl: 'Funnel, website & branding volledig ingericht', de: 'Funnel, Website & Branding-Assets inklusive' }),
          t4(lang, { en: 'Ads, email, booking, payments & AI agents setup', ar: 'إعداد الإعلانات والبريد والحجز والمدفوعات ووكلاء AI', nl: 'Advertenties, e-mail, boekingen, betalingen & AI', de: 'Ads, E-Mail, Buchungen, Zahlungen & KI-Setup' }),
          t4(lang, { en: 'Team training, handover & 30 days hands-on support', ar: 'تدريب الفريق والتسليم مع دعم عملي لمدة 30 يوماً', nl: 'Teamtraining & 30 dagen directe ondersteuning', de: 'Teamschulung & 30 Tage Hands-on-Support' }),
        ],
      };
    }
    return {
      badge: t4(lang, {
        en: 'Affiliate Partner · Free to Join',
        ar: 'شريك التسويق بالعمولة · انضمام مجاني',
        nl: 'Affiliate Partner · Gratis aanmelden',
        de: 'Affiliate-Partner · Kostenlos beitreten',
      }),
      caption: t4(lang, {
        en: 'Grow with UpKlick',
        ar: 'وسّع شراكتك مع UpKlick',
        nl: 'Groei mee met UpKlick',
        de: 'Wachsen Sie mit UpKlick',
      }),
      heading: t4(lang, {
        en: 'Promote UpKlick & earn recurring income',
        ar: 'سوّق لمنصة UpKlick وحقق دخلاً متكرراً',
        nl: 'Promoot UpKlick & verdien terugkerend',
        de: 'UpKlick empfehlen & wiederkehrend verdienen',
      }),
      subheading: t4(lang, {
        en: 'No setup cost. Get your referral link, marketing assets, and real-time tracking — up to 25% recurring commission.',
        ar: 'بدون أي تكلفة تأسيس. احصل على رابط إحالة مخصص ومواد تسويقية وتتبع لحظي بعمولة متكررة تصل إلى 25%.',
        nl: 'Geen opstartkosten. Eigen verwijzingslink, materiaal en realtime tracking — tot 25% commissie.',
        de: 'Keine Einrichtungskosten. Eigener Link, Marketingmaterial & Tracking — bis zu 25% Provision.',
      }),
      ctaLabel: t4(lang, {
        en: 'Join as an Affiliate',
        ar: 'انضم كشريك مسوّق',
        nl: 'Word Affiliate Partner',
        de: 'Als Affiliate beitreten',
      }),
      highlights: [
        t4(lang, { en: 'Free registration', ar: 'انضمام مجاني بالكامل', nl: 'Gratis registratie', de: 'Kostenlose Anmeldung' }),
        t4(lang, { en: 'Earn up to 25% recurring commission*', ar: 'عمولة متكررة تصل إلى 25%*', nl: 'Tot 25% terugkerende commissie*', de: 'Bis zu 25% wiederkehrende Provision*' }),
        t4(lang, { en: 'Unique referral link & real-time dashboard', ar: 'رابط إحالة فريد ولوحة تتبع لحظية', nl: 'Unieke verwijzingslink & realtime dashboard', de: 'Eigener Empfehlungslink & Echtzeit-Dashboard' }),
        t4(lang, { en: 'Ready-to-use banners, emails & landing pages', ar: 'مواد تسويقية جاهزة وبنرات وصفحات هبوط', nl: 'Kant-en-klaar marketingmateriaal', de: 'Fertige Banner, E-Mails & Landingpages' }),
        t4(lang, { en: 'Partner training & dedicated UpKlick support', ar: 'تدريب وموارد ودعم مستمر من فريق UpKlick', nl: 'Training, bronnen & UpKlick-ondersteuning', de: 'Training, Ressourcen & UpKlick-Support' }),
      ],
    };
  }, [planKey, lang, trialDays, activeTier.accounts]);

  const handleSubmit = async (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (busy) return;
    setLocalError('');
    onClearError();

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      setLocalError(
        t4(lang, {
          en: 'Please enter your full name (at least 2 characters).',
          ar: 'يرجى إدخال الاسم الكامل (حرفان على الأقل).',
          nl: 'Vul uw volledige naam in (minimaal 2 tekens).',
          de: 'Bitte geben Sie Ihren vollständigen Namen ein (mind. 2 Zeichen).',
        }),
      );
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError(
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
      setLocalError(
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
      setLocalError(
        t4(lang, {
          en: 'Passwords do not match.',
          ar: 'كلمتا المرور غير متطابقتين.',
          nl: 'Wachtwoorden komen niet overeen.',
          de: 'Die Passwörter stimmen nicht überein.',
        }),
      );
      return;
    }
    if (planKey === 'affiliate-partner' && promotionChannel.trim().length < 3) {
      setLocalError(
        t4(lang, {
          en: 'Please enter your website, social profile, or promotion channel.',
          ar: 'يرجى إدخال رابط موقعك أو حسابك التسويقي.',
          nl: 'Vul uw website of promotiekanaal in.',
          de: 'Bitte geben Sie Ihre Website oder Ihren Werbekanal an.',
        }),
      );
      return;
    }

    const res = await onSubmitRegistration({
      name: cleanName,
      email: cleanEmail,
      password,
      ...(businessName.trim() ? { businessName: businessName.trim() } : {}),
      ...(phone.trim() ? { phone: phone.trim() } : {}),
      ...(planKey === 'saas-agency' ? { selectedSubAccountsTier: selectedTierAccounts } : {}),
      ...(businessNiche.trim() ? { businessNiche: businessNiche.trim() } : {}),
      ...(setupCallNotes.trim() ? { setupCallNotes: setupCallNotes.trim() } : {}),
      ...(promotionChannel.trim() ? { promotionChannel: promotionChannel.trim() } : {}),
      ...(promotionPlan.trim() ? { promotionPlan: promotionPlan.trim() } : {}),
    });

    if (!res) return;
    if (planKey === 'business-setup' || planKey === 'affiliate-partner') {
      setCompletedResult(res);
    } else {
      onNavigateAfterSuccess(res);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <main
        lang={lang}
        dir={dir}
        className="login-page official-registration grid min-h-[100dvh] grid-cols-1 bg-white text-slate-900 dark:bg-[#141522] dark:text-white lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:grid-rows-[1fr_auto]"
      >
        {/* Form Column */}
        <section className="flex min-w-0 flex-col px-5 pt-4 sm:px-9 lg:px-12 xl:px-16">
          <header className="flex w-full items-center justify-between gap-3">
            <Link to="/upklick-official" className="flex min-w-0 items-center gap-2.5 no-underline">
              <img
                src="/upclick-mark.svg"
                decoding="async"
                alt=""
                width={34}
                height={34}
                className="h-8 w-8 shrink-0 object-contain sm:h-9 sm:w-9"
              />
              <span className="flex min-w-0 flex-col leading-none">
                <span className="truncate text-[19px] font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Upklick
                </span>
                <span className="mt-0.5 truncate text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                  {t4(lang, {
                    en: 'Ideas to Impact',
                    ar: 'أفكار تصنع أثراً',
                    nl: 'Van idee tot impact',
                    de: 'Von der Idee zur Wirkung',
                  })}
                </span>
              </span>
            </Link>

            <div className="flex shrink-0 items-center gap-2">
              <LanguageSwitcher onLanguageChange={onLanguageChange} />
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={t4(lang, {
                  en: currentTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode',
                  ar: currentTheme === 'dark' ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي',
                  nl: currentTheme === 'dark' ? 'Schakel naar lichte modus' : 'Schakel naar donkere modus',
                  de: currentTheme === 'dark' ? 'In den hellen Modus wechseln' : 'In den dunklen Modus wechseln',
                })}
                className="grid h-8 w-8 cursor-pointer place-items-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 shadow-sm transition hover:bg-slate-100 dark:border-slate-700/80 dark:bg-[#1b1c2c] dark:text-amber-400 dark:hover:bg-slate-800"
              >
                {currentTheme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
              </button>
            </div>
          </header>

          <motion.div
            key={planKey}
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="mx-auto my-auto w-full max-w-lg py-5 sm:py-7"
          >
            {completedResult ? (
              <div className="rounded-2xl border border-purple-200/80 bg-purple-50/50 p-6 shadow-sm dark:border-purple-500/30 dark:bg-[#1a1830] sm:p-8">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 size={26} />
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  {planKey === 'business-setup'
                    ? t4(lang, {
                        en: 'Your setup call request is confirmed!',
                        ar: 'تم استلام طلب مكالمة التأسيس بنجاح!',
                        nl: 'Uw setup-aanvraag is bevestigd!',
                        de: 'Ihre Setup-Anfrage ist bestätigt!',
                      })
                    : t4(lang, {
                        en: 'Affiliate application submitted!',
                        ar: 'تم تقديم طلب الانضمام كشريك مسوّق!',
                        nl: 'Affiliate-aanvraag ingediend!',
                        de: 'Affiliate-Bewerbung eingereicht!',
                      })}
                </h1>
                <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
                  {planKey === 'business-setup'
                    ? t4(lang, {
                        en: `Your workspace is ready and our team has received your setup call request. ${noCardCopy}.`,
                        ar: `مساحة عملك جاهزة وتلقّى فريقنا طلب مكالمة التأسيس. ${noCardCopy}.`,
                        nl: `Uw werkruimte staat klaar en ons team heeft uw aanvraag ontvangen. ${noCardCopy}.`,
                        de: `Ihr Arbeitsbereich ist bereit und unser Team hat Ihre Anfrage erhalten. ${noCardCopy}.`,
                      })
                    : t4(lang, {
                        en:
                          completedResult.affiliateStatus === 'active' && completedResult.refCode
                            ? `You are approved! Your referral link is ready: ${window.location.origin}/ref/${completedResult.refCode}`
                            : 'Your account is active in Pending Review status. Once our team approves your profile in Affiliate Management, your unique referral link will appear in your Partner Dashboard.',
                        ar:
                          completedResult.affiliateStatus === 'active' && completedResult.refCode
                            ? `تمت الموافقة! رابط الإحالة الخاص بك جاهز: ${window.location.origin}/ref/${completedResult.refCode}`
                            : 'حسابك مسجّل الآن بحالة قيد المراجعة. فور اعتماد طلبك من إدارة المسوقين بالعمولة سيظهر رابط الإحالة الخاص بك مباشرة في لوحة الشركاء.',
                        nl: 'Uw account heeft de status In behandeling. Zodra uw profiel is goedgekeurd, verschijnt uw verwijzingslink in uw partnerdashboard.',
                        de: 'Ihr Konto hat den Status Ausstehend. Sobald unser Team Ihr Profil freigibt, erscheint Ihr Empfehlungslink im Partner-Dashboard.',
                      })}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateAfterSuccess(completedResult)}
                  className="login-submit mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition hover:opacity-95"
                >
                  <span>
                    {planKey === 'business-setup'
                      ? t4(lang, {
                          en: 'Open My Workspace',
                          ar: 'الدخول إلى مساحة العمل',
                          nl: 'Open mijn werkruimte',
                          de: 'Meinen Arbeitsbereich öffnen',
                        })
                      : t4(lang, {
                          en: 'Open Partner Dashboard',
                          ar: 'فتح لوحة الشركاء',
                          nl: 'Open partnerdashboard',
                          de: 'Partner-Dashboard öffnen',
                        })}
                  </span>
                  <ArrowRight size={16} className={ar ? 'rotate-180' : undefined} />
                </button>
              </div>
            ) : (
              <>
                <div className="mb-5">
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-purple-50 px-3 py-1 text-[11px] font-bold text-purple-700 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-200">
                      <PlanIcon size={13} />
                      <span>{planMeta.badge}</span>
                    </span>
                    {trialDays > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                        <CalendarDays size={12} />
                        <span>
                          {t4(lang, {
                            en: `${trialDays}-day trial`,
                            ar: `تجربة ${trialDays} يوم`,
                            nl: `${trialDays} dagen proef`,
                            de: `${trialDays} Tage Test`,
                          })}
                        </span>
                      </span>
                    )}
                    {bonusCredits > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                        <Coins size={12} />
                        <span>
                          +{bonusCredits.toLocaleString('en-US')}{' '}
                          {t4(lang, { en: 'bonus cr', ar: 'رصيد هدية', nl: 'bonus cr', de: 'Bonus-Cr' })}
                        </span>
                      </span>
                    )}
                  </div>

                  <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-[28px]">
                    {planMeta.heading}
                  </h1>
                  <p className="mt-1.5 text-sm leading-6 text-slate-600 dark:text-slate-300">
                    {planMeta.subheading}
                  </p>
                </div>

                {/* Inline tier selector on mobile/desktop for SaaS Agency */}
                {planKey === 'saas-agency' && (
                  <fieldset className="mb-4 min-w-0">
                    <legend className="mb-2 text-xs font-semibold text-slate-800 dark:text-purple-100">
                      {t4(lang, {
                        en: 'Client sub-accounts',
                        ar: 'عدد حسابات العملاء الفرعية',
                        nl: 'Aantal klantaccounts',
                        de: 'Anzahl der Kundenunterkonten',
                      })}
                    </legend>
                    <div className="grid grid-cols-5 gap-1.5">
                      {AGENCY_SUBACCOUNT_TIERS.map(tier => {
                        const active = tier.accounts === selectedTierAccounts;
                        return (
                          <button
                            key={tier.accounts}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setSelectedTierAccounts(tier.accounts)}
                            className={`h-11 rounded-xl border text-center text-sm font-bold tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 ${
                              active
                                ? 'border-[#7C3AED] bg-[#7C3AED] text-white shadow-sm'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-purple-300 dark:border-slate-700 dark:bg-[#1b1c2c] dark:text-slate-200'
                            }`}
                          >
                            <bdi dir="ltr">{tier.accounts === 1000 ? '1K' : tier.accounts}</bdi>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                )}

                {displayError && (
                  <div
                    role="alert"
                    className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs leading-5 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                  >
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                    <span>{displayError}</span>
                  </div>
                )}

                <form onSubmit={ev => void handleSubmit(ev)} className="space-y-3">
                  <div className={planKey === 'affiliate-partner' ? 'space-y-3' : 'grid gap-3 sm:grid-cols-2'}>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {t4(lang, { en: 'Full Name', ar: 'الاسم الكامل', nl: 'Volledige naam', de: 'Vollständiger Name' })}
                      <span className="login-input-wrap mt-1 flex h-11 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 transition-colors transition-shadow focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 dark:border-slate-700 dark:bg-[#191a27] dark:focus-within:border-violet-400 dark:focus-within:ring-violet-400/25">
                        <UserIcon size={16} className="shrink-0 text-slate-400" />
                        <input
                          className="w-full border-0 bg-transparent text-sm text-slate-900 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none placeholder:text-slate-400 dark:text-white"
                          type="text"
                          required
                          minLength={2}
                          maxLength={80}
                          autoComplete="name"
                          value={fullName}
                          onChange={e => { setFullName(e.target.value); if (localError) setLocalError(''); onClearError(); }}
                          placeholder={t4(lang, { en: 'Jane Smith', ar: 'أحمد محمد', nl: 'Jan Jansen', de: 'Max Mustermann' })}
                        />
                      </span>
                    </label>

                    {planKey !== 'affiliate-partner' && (
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {planKey === 'saas-agency'
                          ? t4(lang, { en: 'Agency / Brand Name', ar: 'اسم الوكالة / العلامة', nl: 'Bureau / merknaam', de: 'Agentur- / Markenname' })
                          : t4(lang, { en: 'Business Name', ar: 'اسم النشاط التجاري', nl: 'Bedrijfsnaam', de: 'Firmenname' })}
                        <span className="login-input-wrap mt-1 flex h-11 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 transition-colors transition-shadow focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 dark:border-slate-700 dark:bg-[#191a27] dark:focus-within:border-violet-400 dark:focus-within:ring-violet-400/25">
                          <Building2 size={16} className="shrink-0 text-slate-400" />
                          <input
                            className="w-full border-0 bg-transparent text-sm text-slate-900 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none placeholder:text-slate-400 dark:text-white"
                            type="text"
                            maxLength={100}
                            autoComplete="organization"
                            value={businessName}
                            onChange={e => setBusinessName(e.target.value)}
                            placeholder={planKey === 'saas-agency' ? 'Nova Agency' : 'Apex Studio'}
                          />
                        </span>
                      </label>
                    )}
                  </div>

                  <div className={planKey === 'affiliate-partner' ? 'space-y-3' : 'grid gap-3 sm:grid-cols-2'}>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {t4(lang, { en: 'Email', ar: 'البريد الإلكتروني', nl: 'E-mailadres', de: 'E-Mail-Adresse' })}
                      <span className="login-input-wrap mt-1 flex h-11 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 transition-colors transition-shadow focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 dark:border-slate-700 dark:bg-[#191a27] dark:focus-within:border-violet-400 dark:focus-within:ring-violet-400/25">
                        <Mail size={16} className="shrink-0 text-slate-400" />
                        <input
                          className="w-full border-0 bg-transparent text-sm text-slate-900 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none placeholder:text-slate-400 dark:text-white"
                          type="email"
                          dir="ltr"
                          required
                          maxLength={160}
                          autoComplete="email"
                          value={email}
                          onChange={e => { setEmail(e.target.value); if (localError) setLocalError(''); onClearError(); }}
                          placeholder="name@company.com"
                        />
                      </span>
                    </label>

                    {planKey !== 'affiliate-partner' && (
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {t4(lang, {
                          en: planKey === 'business-setup' ? 'WhatsApp / Phone' : 'Phone / WhatsApp (Optional)',
                          ar: planKey === 'business-setup' ? 'واتساب / رقم التواصل' : 'الهاتف / واتساب (اختياري)',
                          nl: planKey === 'business-setup' ? 'WhatsApp / Telefoon' : 'Telefoon / WhatsApp',
                          de: planKey === 'business-setup' ? 'WhatsApp / Telefon' : 'Telefon / WhatsApp',
                        })}
                        <span className="login-input-wrap mt-1 flex h-11 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 transition-colors transition-shadow focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 dark:border-slate-700 dark:bg-[#191a27] dark:focus-within:border-violet-400 dark:focus-within:ring-violet-400/25">
                          <Phone size={16} className="shrink-0 text-slate-400" />
                          <input
                            className="w-full border-0 bg-transparent text-sm text-slate-900 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none placeholder:text-slate-400 dark:text-white"
                            type="tel"
                            dir="ltr"
                            maxLength={40}
                            autoComplete="tel"
                            value={phone}
                            onChange={e => setPhone(e.target.value)}
                            placeholder="+20 100 000 0000"
                          />
                        </span>
                      </label>
                    )}
                  </div>

                  {planKey === 'business-setup' && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {t4(lang, { en: 'Niche / Goal', ar: 'المجال / الهدف', nl: 'Niche / doel', de: 'Nische / Ziel' })}
                        <span className="login-input-wrap mt-1 flex h-11 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 transition-colors transition-shadow focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 dark:border-slate-700 dark:bg-[#191a27] dark:focus-within:border-violet-400 dark:focus-within:ring-violet-400/25">
                          <Sparkles size={16} className="shrink-0 text-slate-400" />
                          <input
                            className="w-full border-0 bg-transparent text-sm text-slate-900 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none placeholder:text-slate-400 dark:text-white"
                            type="text"
                            maxLength={180}
                            autoComplete="off"
                            value={businessNiche}
                            onChange={e => setBusinessNiche(e.target.value)}
                            placeholder={t4(lang, { en: 'e.g. Coaching, E-commerce', ar: 'مثال: استشارات، متجر', nl: 'bijv. Coaching', de: 'z. B. Coaching' })}
                          />
                        </span>
                      </label>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {t4(lang, { en: 'Preferred Call Time (Optional)', ar: 'الوقت المفضل للمكالمة (اختياري)', nl: 'Voorkeurstijd (optioneel)', de: 'Wunschzeit (optional)' })}
                        <span className="login-input-wrap mt-1 flex h-11 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 transition-colors transition-shadow focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 dark:border-slate-700 dark:bg-[#191a27] dark:focus-within:border-violet-400 dark:focus-within:ring-violet-400/25">
                          <CalendarDays size={16} className="shrink-0 text-slate-400" />
                          <input
                            className="w-full border-0 bg-transparent text-sm text-slate-900 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none placeholder:text-slate-400 dark:text-white"
                            type="text"
                            maxLength={240}
                            autoComplete="off"
                            value={setupCallNotes}
                            onChange={e => setSetupCallNotes(e.target.value)}
                            placeholder={t4(lang, { en: 'e.g. Weekdays 2–5 PM', ar: 'مثال: مساءً بتوقيت القاهرة', nl: 'bijv. Werkdagen middag', de: 'z. B. Werktags nachmittags' })}
                          />
                        </span>
                      </label>
                    </div>
                  )}

                  {planKey === 'affiliate-partner' && (
                    <>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {t4(lang, {
                          en: 'Promotion Channel / Website or Social Handle',
                          ar: 'قناة الترويج / الموقع أو حساب التواصل',
                          nl: 'Promotiekanaal / Website of social profiel',
                          de: 'Werbekanal / Website oder Social-Profil',
                        })}
                        <span className="login-input-wrap mt-1 flex h-11 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 transition-colors transition-shadow focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 dark:border-slate-700 dark:bg-[#191a27] dark:focus-within:border-violet-400 dark:focus-within:ring-violet-400/25">
                          <Globe size={16} className="shrink-0 text-slate-400" />
                          <input
                            className="w-full border-0 bg-transparent text-sm text-slate-900 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none placeholder:text-slate-400 dark:text-white"
                            type="text"
                            required
                            maxLength={300}
                            autoComplete="off"
                            value={promotionChannel}
                            onChange={e => { setPromotionChannel(e.target.value); if (localError) setLocalError(''); }}
                            placeholder="https://youtube.com/@yourchannel"
                          />
                        </span>
                      </label>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {t4(lang, {
                          en: 'How will you promote UpKlick? (Optional)',
                          ar: 'كيف ستسوّق لمنصة UpKlick؟ (اختياري)',
                          nl: 'Hoe wilt u UpKlick promoten? (optioneel)',
                          de: 'Wie möchten Sie UpKlick bewerben? (optional)',
                        })}
                        <span className="login-input-wrap mt-1 flex h-11 items-center rounded-xl border border-slate-200 bg-white px-3 transition-colors transition-shadow focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 dark:border-slate-700 dark:bg-[#191a27] dark:focus-within:border-violet-400 dark:focus-within:ring-violet-400/25">
                          <input
                            className="w-full border-0 bg-transparent text-sm text-slate-900 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none placeholder:text-slate-400 dark:text-white"
                            type="text"
                            maxLength={500}
                            autoComplete="off"
                            value={promotionPlan}
                            onChange={e => setPromotionPlan(e.target.value)}
                            placeholder={t4(lang, { en: 'YouTube tutorials, agency clients, email list…', ar: 'فيديوهات تعليمية، عملاء الوكالة، قائمة بريدية…', nl: 'Video’s, klanten, e-maillijst…', de: 'Videos, Kunden, E-Mail-Liste…' })}
                          />
                        </span>
                      </label>
                    </>
                  )}

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {t4(lang, { en: 'Password', ar: 'كلمة المرور', nl: 'Wachtwoord', de: 'Passwort' })}
                      <span className="login-input-wrap mt-1 flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 transition-colors transition-shadow focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 dark:border-slate-700 dark:bg-[#191a27] dark:focus-within:border-violet-400 dark:focus-within:ring-violet-400/25">
                        <LockKeyhole size={16} className="shrink-0 text-slate-400" />
                        <input
                          className="w-full border-0 bg-transparent text-sm text-slate-900 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none placeholder:text-slate-400 dark:text-white"
                          type={showPassword ? 'text' : 'password'}
                          dir="ltr"
                          required
                          minLength={8}
                          maxLength={128}
                          autoComplete="new-password"
                          value={password}
                          onChange={e => { setPassword(e.target.value); if (localError) setLocalError(''); }}
                          placeholder="••••••••"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(v => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
                        >
                          {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </span>
                    </label>

                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {t4(lang, { en: 'Confirm Password', ar: 'تأكيد كلمة المرور', nl: 'Bevestig wachtwoord', de: 'Passwort bestätigen' })}
                      <span className="login-input-wrap mt-1 flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 transition-colors transition-shadow focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 dark:border-slate-700 dark:bg-[#191a27] dark:focus-within:border-violet-400 dark:focus-within:ring-violet-400/25">
                        <LockKeyhole size={16} className="shrink-0 text-slate-400" />
                        <input
                          className="w-full border-0 bg-transparent text-sm text-slate-900 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none placeholder:text-slate-400 dark:text-white"
                          type={showConfirmPassword ? 'text' : 'password'}
                          dir="ltr"
                          required
                          minLength={8}
                          maxLength={128}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={e => { setConfirmPassword(e.target.value); if (localError) setLocalError(''); }}
                          placeholder="••••••••"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(v => !v)}
                          aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                          className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
                        >
                          {showConfirmPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </span>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-[11px]">
                    <span className={`inline-flex items-center gap-1 ${passwordValid ? 'font-semibold text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                      <Check size={12} /> {t4(lang, { en: '8+ characters', ar: '8 أحرف على الأقل', nl: '8+ tekens', de: 'Mind. 8 Zeichen' })}
                    </span>
                    <span className={`inline-flex items-center gap-1 ${passwordsMatch ? 'font-semibold text-emerald-600 dark:text-emerald-400' : confirmPassword ? 'font-semibold text-rose-500' : 'text-slate-400'}`}>
                      <Check size={12} /> {t4(lang, { en: 'Passwords match', ar: 'تطابق كلمتي المرور', nl: 'Komen overeen', de: 'Stimmen überein' })}
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="login-submit mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-white transition active:scale-[0.99] disabled:cursor-wait disabled:opacity-80"
                  >
                    {busy ? (
                      <>
                        <LoaderCircle size={17} className="animate-spin" />
                        <span>{t4(lang, { en: 'Creating your account…', ar: 'جارٍ إنشاء الحساب…', nl: 'Account aanmaken…', de: 'Konto wird erstellt…' })}</span>
                      </>
                    ) : (
                      <>
                        <span>{planMeta.ctaLabel}</span>
                        {planKey === 'business-setup' ? <CalendarDays size={16} /> : <ArrowRight size={16} className={ar ? 'rotate-180' : undefined} />}
                      </>
                    )}
                  </button>

                  <p className="flex items-center justify-center gap-1.5 pt-1 text-center text-[11.5px] font-medium text-slate-600 dark:text-slate-300">
                    <ShieldCheck size={14} className="shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span>{noCardCopy}</span>
                  </p>
                </form>

                <p className="mt-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  {t4(lang, { en: 'Already have an account?', ar: 'لديك حساب بالفعل؟', nl: 'Heeft u al een account?', de: 'Haben Sie bereits ein Konto?' })}{' '}
                  <Link to="/auth/login" className="font-semibold text-[#7C3AED] hover:underline dark:text-[#A78BFA]">
                    {t4(lang, { en: 'Sign in', ar: 'تسجيل الدخول', nl: 'Aanmelden', de: 'Anmelden' })}
                  </Link>
                </p>
              </>
            )}
          </motion.div>
        </section>

        <motion.aside
          key={planKey}
          initial={reduceMotion ? false : { opacity: 0, x: ar ? -10 : 10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
          className="plan-showcase flex min-w-0 flex-col justify-between gap-7 overflow-hidden px-5 py-7 text-white sm:px-9 lg:col-start-2 lg:row-span-2 lg:row-start-1 xl:px-12"
        >
          <div className="mx-auto flex w-full max-w-xl flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-indigo-50">
              {isAgencyHero ? <Crown size={15} className="shrink-0 text-amber-300" /> : <PlanIcon size={15} className="shrink-0" />}
              {planMeta.badge}
            </span>
            <Link
              to="/upklick-official#pricing"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-100 hover:text-white hover:underline"
            >
              {t4(lang, { en: 'Compare plans', ar: 'مقارنة الباقات', nl: 'Pakketten vergelijken', de: 'Pläne vergleichen' })}
              <ArrowRight size={14} className={ar ? 'rotate-180' : undefined} />
            </Link>
          </div>

          <div className="mx-auto w-full max-w-xl">
            <PlanPhoto planKey={planKey} />
            <h2 className="mb-4 mt-8 text-xl font-bold leading-snug sm:text-2xl">
              {planMeta.caption}
            </h2>
            <ul className="space-y-2.5 text-sm text-indigo-50">
              {planMeta.highlights.map(item => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-400/20 text-emerald-300">
                    <Check size={12} strokeWidth={3} />
                  </span>
                  <span className="leading-5">{item}</span>
                </li>
              ))}
            </ul>

            {planKey === 'affiliate-partner' && (
              <p className="mt-3 text-[11px] leading-5 text-indigo-200">
                {t4(lang, {
                  en: '*Up to 25% is the maximum partner commission tier; active commission rates are configured inside Affiliate Management.',
                  ar: '*نسبة 25% تمثل الحد الأقصى لشريحة الشركاء؛ وتُضبط النسبة الفعلية من إعدادات إدارة المسوقين بالعمولة.',
                  nl: '*Tot 25% is het maximale commissietarief; actieve tarieven worden beheerd in Affiliate Management.',
                  de: '*Bis zu 25% ist die maximale Provisionsstufe; aktive Sätze werden im Affiliate-Management verwaltet.',
                })}
              </p>
            )}

            <div className="mt-5 flex flex-wrap gap-2 empty:hidden">
              {trialDays > 0 && (
                <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-400/10 px-3 py-1.5 text-xs font-semibold text-emerald-100">
                  <ShieldCheck size={14} className="shrink-0" />
                  <span>
                    {t4(lang, {
                      en: `${trialDays}-day free access · ${noCardCopy}`,
                      ar: `وصول مجاني لمدة ${trialDays} يوماً · ${noCardCopy}`,
                      nl: `${trialDays} dagen gratis · ${noCardCopy}`,
                      de: `${trialDays} Tage kostenlos · ${noCardCopy}`,
                    })}
                  </span>
                </div>
              )}
              {bonusCredits > 0 && (
                <div className="inline-flex items-center gap-1.5 rounded-lg bg-amber-300/20 px-3 py-1.5 text-xs font-semibold text-amber-100">
                  <Coins size={14} />
                  <span>+{bonusCredits.toLocaleString('en-US')} {t4(lang, { en: 'initial bonus credits', ar: 'رصيد إضافي عند التسجيل', nl: 'startcredits', de: 'Bonus-Credits' })}</span>
                </div>
              )}
            </div>
          </div>

          <div className="mx-auto flex w-full max-w-xl items-center gap-2 border-t border-white/15 pt-4 text-xs text-indigo-100">
            <ShieldCheck size={15} className="shrink-0 text-emerald-300" />
            <span>
              {t4(lang, {
                en: 'Encrypted workspace provisioning · Owned & operated by UpKlick',
                ar: 'تجهيز آمن ومشفّر لمساحة العمل · بإدارة UpKlick الرسمية',
                nl: 'Beveiligde werkruimte-inrichting door UpKlick',
                de: 'Verschlüsselte Arbeitsbereichs-Bereitstellung durch UpKlick',
              })}
            </span>
          </div>
        </motion.aside>

        <footer className="flex min-w-0 flex-wrap px-5 py-4 sm:px-9 lg:col-start-1 lg:row-start-2 lg:px-12 lg:pt-0 xl:px-16 items-center justify-between gap-x-4 gap-y-2 text-[11px] text-slate-400">
          <span>© 2026 Upklick</span>
          <LegalLinks language={currentLang} />
          <Link to="/data-deletion" className="hover:text-slate-600 dark:hover:text-slate-200">
            {t4(lang, { en: 'Data Deletion', ar: 'حذف البيانات', nl: 'Gegevens verwijderen', de: 'Datenlöschung' })}
          </Link>
        </footer>
      </main>
    </MotionConfig>
  );
};
