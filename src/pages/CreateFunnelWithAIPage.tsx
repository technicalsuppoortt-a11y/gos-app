import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { useSelector } from 'react-redux';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BrainCircuit,
  CalendarDays,
  Check,
  Coins,
  Globe,
  Globe2,
  LoaderCircle,
  ShoppingCart,
  Sparkles,
  Users,
  WandSparkles,
} from 'lucide-react';
import { AssetSelect } from './AssetControls';
import {
  generateAIFunnelAsset,
  type AIFunnelBrief,
  type AIFunnelGenerationPhase,
  type AIFunnelGoal,
  type AIFunnelTone,
} from '../backend/aiFunnelArchitect';
import { BUILDER_CREDIT_COSTS } from '../backend/aiBuilders';
import { useCredits } from '../backend/credits';
import { backendError, db } from '../backend/firebase';
import { SITE_DOMAINS, mapFirestoreDomainToModel, normalizeHost } from '../backend/siteDomains';
import { useCurrency } from '../context/CurrencyContext';
import {
  SUPPORTED_CURRENCIES,
  formatCurrencyAmount,
  isCurrencyCode,
  toWesternDigits,
  type CurrencyCode,
} from '../utils/currency';
import { useUILanguage, translateText } from '../i18n/display';
import type { Asset, Domain } from './asset-model';
import { readWorkspace } from './asset-model';
import type { RootState } from '../store';
import './funnel-creator-pages.css';

const ACCENT_SWATCHES = [
  { id: 'indigo', color: '#4F46E5', labelEn: 'SaaS Indigo', labelAr: 'نيلي احترافي' },
  { id: 'violet', color: '#7C3AED', labelEn: 'Upklick Violet', labelAr: 'بنفسجي حديث' },
  { id: 'emerald', color: '#059669', labelEn: 'Growth Emerald', labelAr: 'زمردي للنمو' },
  { id: 'ocean', color: '#0284C7', labelEn: 'Executive Blue', labelAr: 'أزرق تنفيذي' },
  { id: 'rose', color: '#E11D48', labelEn: 'Bold Crimson', labelAr: 'قرمزي جريء' },
];

const CURRENCY_AR_NAMES: Record<string, string> = {
  USD: 'الدولار الأمريكي (USD)',
  EUR: 'اليورو (EUR)',
  EGP: 'الجنيه المصري (EGP)',
  GBP: 'الجنيه الإسترليني (GBP)',
  AED: 'الدرهم الإماراتي (AED)',
  SAR: 'الريال السعودي (SAR)',
  KWD: 'الدينار الكويتي (KWD)',
  QAR: 'الريال القطري (QAR)',
  BHD: 'الدينار البحريني (BHD)',
  OMR: 'الريال العماني (OMR)',
  JOD: 'الدينار الأردني (JOD)',
  LBP: 'الليرة اللبنانية (LBP)',
  MAD: 'الدرهم المغربي (MAD)',
  TND: 'الدينار التونسي (TND)',
  DZD: 'الدينار الجزائري (DZD)',
  IQD: 'الدينار العراقي (IQD)',
};

const QUICK_NICHES: { en: string; ar: string }[] = [
  { en: 'SaaS & B2B Software', ar: 'البرمجيات وخدمات SaaS' },
  { en: 'Online Course & Coaching', ar: 'الدورات التدريبية والاستشارات' },
  { en: 'Marketing & Growth Agency', ar: 'وكالة تسويق ونمو رقمي' },
  { en: 'Clinic & Healthcare', ar: 'العيادات والرعاية الصحية' },
  { en: 'Real Estate & Property', ar: 'العقارات والاستثمار العقاري' },
  { en: 'E-Commerce & Digital Products', ar: 'التجارة الإلكترونية والمنتجات الرقمية' },
];

const AUDIENCE_TEMPLATES: { labelEn: string; labelAr: string; valueEn: string; valueAr: string }[] = [
  {
    labelEn: 'Founders & Agency Owners',
    labelAr: 'أصحاب الشركات والوكالات',
    valueEn:
      'Founders and agency owners struggling with inconsistent lead flow, manual follow-up, and low landing page conversion rates.',
    valueAr:
      'أصحاب المشاريع والوكالات الذين يعانون من تذبذب العملاء المحتملين وضعف التحويل في صفحات الهبوط.',
  },
  {
    labelEn: 'Professionals Upskilling',
    labelAr: 'المحترفون والباحثون عن تطوير مهاراتهم',
    valueEn:
      'Busy professionals looking for a structured, practical step-by-step system without months of trial and error.',
    valueAr:
      'المحترفون الراغبون في نظام عملي واضح خطوة بخطوة دون إضاعة أشهر في التجربة والخطأ.',
  },
  {
    labelEn: 'Local Service Clients',
    labelAr: 'عملاء الخدمات والعيادات',
    valueEn:
      'High-intent clients seeking trusted specialists, transparent pricing, and fast online appointment booking.',
    valueAr:
      'العملاء الباحثون عن خدمة موثوقة، أسعار واضحة، وحجز سريع ومباشر عبر الإنترنت.',
  },
];

export function CreateFunnelWithAIPage({
  initialName = '',
  initialDomain = '',
  initialCurrency,
  domains: propDomains,
  onBack,
  onCreate,
}: {
  initialName?: string;
  initialDomain?: string;
  initialCurrency?: CurrencyCode;
  domains?: Domain[];
  onBack: () => void;
  onCreate: (asset: Asset, openWorkspace?: boolean) => void | Promise<unknown>;
}) {
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));
  const tenant = useSelector((s: RootState) => s.auth.tenant);
  const { currency: contextCurrency } = useCurrency();

  const credits = useCredits();
  const requiredCredits = BUILDER_CREDIT_COSTS.funnel_architect;
  const lowCredits = credits !== null && credits < requiredCredits;

  const [funnelName, setFunnelName] = useState(initialName);
  const [businessName, setBusinessName] = useState(initialName);
  const [niche, setNiche] = useState('');
  const [goal, setGoal] = useState<AIFunnelGoal>('sale');
  const [audienceAndPainPoints, setAudienceAndPainPoints] = useState('');
  const [offer, setOffer] = useState('');
  const [price, setPrice] = useState('');
  const [selectedDomain, setSelectedDomain] = useState(initialDomain || '__default__');
  const [currency, setCurrency] = useState<CurrencyCode>(
    initialCurrency && isCurrencyCode(initialCurrency)
      ? initialCurrency
      : isCurrencyCode(contextCurrency)
        ? contextCurrency
        : 'USD',
  );
  const currencyManuallySetRef = useRef(Boolean(initialCurrency && isCurrencyCode(initialCurrency)));

  useEffect(() => {
    if (initialCurrency && isCurrencyCode(initialCurrency)) {
      currencyManuallySetRef.current = true;
      setCurrency(initialCurrency);
      return;
    }
    if (!currencyManuallySetRef.current && isCurrencyCode(contextCurrency)) {
      setCurrency(contextCurrency);
    }
  }, [contextCurrency, initialCurrency]);
  const [outputLanguage, setOutputLanguage] = useState<'en' | 'ar' | 'nl' | 'de'>(
    ar ? 'ar' : uiLang.startsWith('nl') ? 'nl' : uiLang.startsWith('de') ? 'de' : 'en',
  );
  const [tone, setTone] = useState<AIFunnelTone>('persuasive');
  const [accentColor, setAccentColor] = useState('#4F46E5');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<AIFunnelGenerationPhase>('analyzing');
  const [liveDomains, setLiveDomains] = useState<Domain[]>([]);
  const lock = useRef(false);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, SITE_DOMAINS),
      snap => {
        const list: Domain[] = [];
        snap.forEach(d => list.push(mapFirestoreDomainToModel(d.id, d.data())));
        setLiveDomains(list);
      },
      () => {},
    );
    return () => unsub();
  }, []);

  const defaultSubdomain = useMemo(() => {
    const raw = (tenant?.name || tenant?.id || 'workspace')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 24);
    return `${raw || 'workspace'}.upklick.app`;
  }, [tenant?.id, tenant?.name]);

  const domainOptions = useMemo(() => {
    const base = propDomains ?? readWorkspace().domains ?? [];
    const merged = new Map<string, Domain>();
    for (const d of base) {
      if (d?.name) merged.set(normalizeHost(d.name), d);
    }
    for (const ld of liveDomains) {
      if (ld?.name) {
        const host = normalizeHost(ld.name);
        merged.set(host, { ...merged.get(host), ...ld });
      }
    }
    const connected = Array.from(merged.values()).filter(d => d.status === 'Connected');
    return [
      { value: '__default__', label: defaultSubdomain, preserveLabel: true },
      ...connected.map(d => ({ value: d.name, label: d.name, preserveLabel: true })),
    ];
  }, [propDomains, liveDomains, defaultSubdomain]);

  const currencySelectOptions = useMemo(
    () =>
      SUPPORTED_CURRENCIES.map(item => ({
        value: item.code,
        label: ar
          ? CURRENCY_AR_NAMES[item.code] || `${item.code} (${item.name})`
          : item.symbol === item.code
            ? `${item.code} (${item.name})`
            : `${item.symbol} · ${item.code} (${item.name})`,
        preserveLabel: true,
      })),
    [ar],
  );

  const activeCurrencyMeta = useMemo(
    () => SUPPORTED_CURRENCIES.find(item => item.code === currency) ?? SUPPORTED_CURRENCIES[0],
    [currency],
  );

  const formattedOfferPricePreview = useMemo(() => {
    const clean = toWesternDigits(price.trim()).replace(/,/g, '');
    if (!clean) return '';
    const numeric = Number(clean);
    if (!Number.isFinite(numeric) || numeric < 0) return '';
    return formatCurrencyAmount(numeric, currency);
  }, [currency, price]);

  const goalOptions: {
    id: AIFunnelGoal;
    title: string;
    desc: string;
    steps: { title: string; sub: string }[];
    icon: typeof Users;
  }[] = [
    {
      id: 'audience',
      title: t('Build an Audience', 'بناء الجمهور وجذب العملاء'),
      desc: t(
        'Capture emails & WhatsApp leads with a high-value lead magnet.',
        'اجمع بيانات العملاء المهتمين عبر عرض مجاني عالي القيمة.',
      ),
      steps: [
        {
          title: t('Opt-in & Lead Magnet Page', 'صفحة الاشتراك وبناء الجمهور'),
          sub: t('Hero · Proof Stats · 3 Value Pillars · Capture Form · FAQ', 'العرض · إحصائيات الثقة · 3 مزايا · نموذج الاشتراك · الأسئلة'),
        },
        {
          title: t('Thank You & Delivery Page', 'صفحة الشكر والتسليم الفوري'),
          sub: t('Instant confirmation & 3-step onboarding checklist', 'تأكيد التسجيل وخطوات البدء الفوري'),
        },
      ],
      icon: Users,
    },
    {
      id: 'sale',
      title: t('Sell Product / Course', 'بيع مباشر لمنتج أو كورس'),
      desc: t(
        'Convert visitors into buyers with a full sales page & checkout.',
        'حوّل الزوار إلى مشترين عبر صفحة مبيعات متكاملة ونموذج طلب آمن.',
      ),
      steps: [
        {
          title: t('Offer & Sales Page', 'صفحة المبيعات والعرض الرئيسي'),
          sub: t('Hero · Urgency Stats · Benefits · Offer Stack · Reviews · FAQ', 'العرض · مؤقت · المزايا · التسعير · آراء العملاء · الأسئلة'),
        },
        {
          title: t('Order Form & Checkout', 'نموذج الطلب والدفع الآمن'),
          sub: t('Customer details + SSL checkout block', 'بيانات العميل وبوابة إتمام الدفع'),
        },
        {
          title: t('Order Confirmation & Thank You', 'صفحة تأكيد الطلب والشكر'),
          sub: t('Verified receipt + next-steps onboarding', 'تأكيد الطلب وخطوات الوصول للمحتوى'),
        },
      ],
      icon: ShoppingCart,
    },
    {
      id: 'booking',
      title: t('Consultation / Booking', 'حجز استشارة أو مكالمة'),
      desc: t(
        'Pre-qualify prospects and schedule 1-on-1 strategy calls.',
        'أهّل العملاء المحتملين واحجز مواعيد استشارية مباشرة.',
      ),
      steps: [
        {
          title: t('Strategy & Consultation Offer', 'صفحة العرض وحجز الاستشارة'),
          sub: t('Authority Hero · Session Agenda · Testimonials · FAQ', 'عرض الاستشارة · محاور الجلسة · الشهادات · الأسئلة'),
        },
        {
          title: t('Qualification & Booking Step', 'التأهيل وحجز الموعد'),
          sub: t('Calendar time-slot selector + intake questions', 'اختيار الموعد وأسئلة التأهيل المسبق'),
        },
        {
          title: t('Booking Confirmation Page', 'صفحة تأكيد الموعد'),
          sub: t('Confirmed session details + prep checklist', 'تفاصيل الاجتماع وخطوات التحضير'),
        },
      ],
      icon: CalendarDays,
    },
  ];

  const toneOptions: { id: AIFunnelTone; label: string }[] = [
    { id: 'persuasive', label: t('Persuasive & High-Converting', 'إقناعي وعالي التحويل') },
    { id: 'executive', label: t('Executive & Authoritative', 'احترافي وتنفيذي') },
    { id: 'friendly', label: t('Warm & Consultative', 'ودود واستشاري') },
    { id: 'urgent', label: t('Urgent & Launch-Focused', 'حماسي ومحدود الوقت') },
  ];

  const phaseLabel =
    phase === 'analyzing'
      ? t(
          'Analyzing your audience, offer & multi-step funnel structure…',
          'جارٍ تحليل الجمهور المستهدف والعرض وهيكلة خطوات المسار…',
        )
      : phase === 'generating'
        ? t(
            'Writing conversion headlines, value pillars, testimonials, FAQs & form fields…',
            'جارٍ كتابة العناوين والمزايا والشهادات والأسئلة وحقول النماذج…',
          )
        : t(
            'Linking funnel steps & saving to your workspace…',
            'جارٍ ربط خطوات المسار وحفظه في مساحة عملك…',
          );

  const activeGoalObj = goalOptions.find(g => g.id === goal) ?? goalOptions[1];
  const activeDomainDisplay =
    selectedDomain === '__default__' ? defaultSubdomain : selectedDomain;

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lock.current || busy) return;

    const cleanBiz = businessName.trim();
    const cleanNiche = niche.trim();
    const cleanAudience = audienceAndPainPoints.trim();
    const cleanOffer = offer.trim();

    if (!cleanBiz || !cleanNiche) {
      setError(
        t(
          'Please enter your Business / Product Name and Industry / Niche.',
          'يرجى إدخال اسم النشاط أو المنتج والمجال (التخصص).',
        ),
      );
      return;
    }
    if (!cleanAudience) {
      setError(
        t(
          'Please describe your Target Audience and their main Pain Points.',
          'يرجى وصف الجمهور المستهدف وأهم التحديات أو نقاط الألم.',
        ),
      );
      return;
    }
    if (!cleanOffer) {
      setError(
        t(
          'Please enter your Key Offer or Value Proposition.',
          'يرجى كتابة العرض الرئيسي أو القيمة المقترحة.',
        ),
      );
      return;
    }

    setError('');
    lock.current = true;
    setBusy(true);

    try {
      const domainVal = selectedDomain === '__default__' ? '' : selectedDomain;
      const brief: AIFunnelBrief = {
        funnelName: funnelName.trim() || cleanBiz,
        businessName: cleanBiz,
        niche: cleanNiche,
        goal,
        audienceAndPainPoints: cleanAudience,
        offer: cleanOffer,
        price: toWesternDigits(price.trim()),
        currency,
        language: outputLanguage,
        tone,
        accentColor,
        domain: domainVal,
      };

      const generatedAsset = await generateAIFunnelAsset(brief, nextPhase => setPhase(nextPhase));
      await onCreate(generatedAsset, true);
    } catch (err) {
      setError(backendError(err));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="cfp-page" data-testid="ai-funnel-architect-page" dir={ar ? 'rtl' : 'ltr'}>
      <div className="cfp-top-nav">
        <nav className="cfp-breadcrumb" aria-label={translateText('Breadcrumb')}>
          <button type="button" className="cfp-back-btn" disabled={busy} onClick={onBack}>
            <ArrowLeft size={15} />
            <span>{t('Back', 'رجوع')}</span>
          </button>
          <i className="cfp-crumb-sep" aria-hidden="true">/</i>
          <button type="button" className="cfp-crumb-link" disabled={busy} onClick={onBack}>
            {t('Funnel & Website', 'المسارات والمواقع')}
          </button>
          <i className="cfp-crumb-sep" aria-hidden="true">/</i>
          <span className="cfp-crumb-current">
            {t('Create Funnel with AI', 'إنشاء مسار بالذكاء الاصطناعي')}
          </span>
        </nav>
      </div>

      <header className="cfp-header-banner">
        <div className="cfp-header-main">
          <div className="cfp-header-icon" aria-hidden="true">
            <WandSparkles size={21} />
          </div>
          <div className="cfp-header-copy">
            <span className="cfp-eyebrow">
              <BrainCircuit size={12} />
              {t('Upklick AI Funnel Architect', 'مهندس المسارات بالذكاء الاصطناعي')}
            </span>
            <h1>{t('Create Funnel with AI', 'إنشاء مسار تحويل متكامل بالذكاء الاصطناعي')}</h1>
            <p>
              {t(
                'Share your business brief once — AI builds pre-linked funnel steps, persuasive headlines, value pillars, testimonials, FAQs, and CRM-ready forms.',
                'أدخل موجز مشروعك وعرضك ليقوم الذكاء الاصطناعي ببناء مسار متعدد الخطوات بعناوين مقنعة ومزايا وشهادات ونماذج جاهزة للنشر.',
              )}
            </p>
          </div>
        </div>

        <div className="cfp-header-badges">
          <span className="cfp-meta-pill">
            <Globe size={14} />
            <span dir="ltr">{activeDomainDisplay}</span>
          </span>
          <span className={`cfp-meta-pill${lowCredits ? '' : ' accent'}`} dir="ltr">
            <Coins size={14} />
            <span>
              {credits !== null
                ? `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(credits)} / ${requiredCredits} cr`
                : `${requiredCredits} ${translateText('Credits')}`}
            </span>
          </span>
        </div>
      </header>

      <form className="cfp-layout" onSubmit={handleGenerate}>
        <div className="cfp-main-col">
          {/* 1. Funnel Goal & Step Architecture */}
          <section className="cfp-card" aria-labelledby="ai-fn-step-1">
            <div className="cfp-section-head">
              <h2 id="ai-fn-step-1">
                <span className="cfp-step-num">1</span>
                {t('Funnel Goal & Step Architecture', 'هدف المسار وهيكلة الخطوات')}
              </h2>
            </div>

            <div
              className="cfp-options-grid"
              role="radiogroup"
              aria-label={t('Funnel Goal', 'هدف المسار')}
            >
              {goalOptions.map(item => {
                const Icon = item.icon;
                const selected = goal === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={busy}
                    className={`cfp-option-card${selected ? ' is-selected' : ''}`}
                    onClick={() => setGoal(item.id)}
                  >
                    <span className="cfp-option-icon" aria-hidden="true">
                      <Icon size={18} />
                    </span>
                    <span className="cfp-option-body">
                      <span className="cfp-option-title-row">
                        <strong>{item.title}</strong>
                      </span>
                      <p>{item.desc}</p>
                      <span className="cfp-option-steps">
                        {item.steps.length} {t('pre-linked steps', 'خطوات مترابطة')}
                      </span>
                    </span>
                    <span className="cfp-option-radio" aria-hidden="true">
                      {selected && <Check size={11} strokeWidth={3} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Business Identity & Niche */}
          <section className="cfp-card" aria-labelledby="ai-fn-step-2">
            <div className="cfp-section-head">
              <h2 id="ai-fn-step-2">
                <span className="cfp-step-num">2</span>
                {t('Business / Product Identity', 'هوية النشاط أو المنتج والمجال')}
              </h2>
            </div>

            <div className="cfp-fields-grid">
              <label className="cfp-field">
                <span className="cfp-field-label">
                  <span>
                    {t('Business or Product Name', 'اسم النشاط أو المنتج')}
                    <em className="cfp-req">*</em>
                  </span>
                </span>
                <input
                  className="cfp-input"
                  type="text"
                  data-testid="ai-brief-business-name"
                  maxLength={100}
                  disabled={busy}
                  value={businessName}
                  onChange={e => {
                    const nextVal = e.target.value;
                    setBusinessName(nextVal);
                    if (!funnelName || funnelName === businessName) {
                      setFunnelName(nextVal);
                    }
                    if (error) setError('');
                  }}
                  placeholder={t('e.g. ScaleFlow Academy', 'مثال: أكاديمية نمو الأعمال')}
                />
              </label>

              <label className="cfp-field">
                <span className="cfp-field-label">
                  <span>
                    {t('Industry / Niche', 'المجال أو التخصص')}
                    <em className="cfp-req">*</em>
                  </span>
                </span>
                <input
                  className="cfp-input"
                  type="text"
                  data-testid="ai-brief-niche"
                  maxLength={120}
                  disabled={busy}
                  value={niche}
                  onChange={e => {
                    setNiche(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={t(
                    'e.g. B2B SaaS, Executive Coaching, Dental Clinic',
                    'مثال: البرمجيات، التدريب والاستشارات، العيادات',
                  )}
                />
              </label>
            </div>

            <div className="cfp-chip-row" style={{ marginTop: 10 }}>
              {QUICK_NICHES.map(item => {
                const label = ar ? item.ar : translateText(item.en);
                return (
                  <button
                    key={item.en}
                    type="button"
                    disabled={busy}
                    className={`cfp-chip${niche === label ? ' is-active' : ''}`}
                    onClick={() => setNiche(label)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Target Audience & Core Offer */}
          <section className="cfp-card" aria-labelledby="ai-fn-step-3">
            <div className="cfp-section-head">
              <h2 id="ai-fn-step-3">
                <span className="cfp-step-num">3</span>
                {t('Audience, Pain Points & Core Offer', 'الجمهور المستهدف والعرض الرئيسي')}
              </h2>
            </div>

            <div className="cfp-fields-grid">
              <label className="cfp-field full">
                <span className="cfp-field-label">
                  <span>
                    {t('Target Audience & Core Pain Points', 'الجمهور المستهدف وأهم نقاط الألم')}
                    <em className="cfp-req">*</em>
                  </span>
                  <span className="cfp-field-hint">
                    {t('Quick templates below', 'قوالب سريعة بالأسفل')}
                  </span>
                </span>
                <textarea
                  className="cfp-textarea"
                  rows={3}
                  data-testid="ai-brief-audience"
                  maxLength={500}
                  disabled={busy}
                  value={audienceAndPainPoints}
                  onChange={e => {
                    setAudienceAndPainPoints(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={t(
                    'Who is this funnel for, what problem keeps them stuck, and what transformation do they want?',
                    'لمن هذا المسار؟ ما المشكلة الأساسية التي يواجهونها وما النتيجة التي يطمحون إليها؟',
                  )}
                />
                <div className="cfp-chip-row">
                  {AUDIENCE_TEMPLATES.map(tpl => (
                    <button
                      key={tpl.labelEn}
                      type="button"
                      disabled={busy}
                      className="cfp-chip"
                      onClick={() => {
                        setAudienceAndPainPoints(ar ? tpl.valueAr : tpl.valueEn);
                        if (error) setError('');
                      }}
                    >
                      + {ar ? tpl.labelAr : translateText(tpl.labelEn)}
                    </button>
                  ))}
                </div>
              </label>

              <label className="cfp-field">
                <span className="cfp-field-label">
                  <span>
                    {t('Key Offer / Value Proposition', 'العرض الرئيسي / القيمة المقترحة')}
                    <em className="cfp-req">*</em>
                  </span>
                </span>
                <input
                  className="cfp-input"
                  type="text"
                  data-testid="ai-brief-offer"
                  maxLength={240}
                  disabled={busy}
                  value={offer}
                  onChange={e => {
                    setOffer(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={
                    goal === 'audience'
                      ? t('e.g. Free 7-Step Growth Playbook', 'مثال: دليل مجاني من 7 خطوات عملية')
                      : goal === 'booking'
                        ? t('e.g. Free 30-Min Growth Audit Call', 'مثال: جلسة تشخيصية مجانية لمدة 30 دقيقة')
                        : t('e.g. Complete Accelerator Program + Templates', 'مثال: البرنامج المتكامل + القوالب الجاهزة')
                  }
                />
              </label>

              <label className="cfp-field">
                <span className="cfp-field-label">
                  <span>
                    {t('Offer Price', 'سعر العرض')}{' '}
                    <span dir="ltr">
                      ({activeCurrencyMeta.symbol !== currency ? `${activeCurrencyMeta.symbol} · ${currency}` : currency})
                    </span>
                  </span>
                  <span className="cfp-field-hint" dir={formattedOfferPricePreview ? 'ltr' : undefined}>
                    {formattedOfferPricePreview || t('Optional', 'اختياري')}
                  </span>
                </span>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }} dir="ltr">
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: 11,
                      fontSize: 12,
                      fontWeight: 700,
                      color: 'var(--brand-accent-text, var(--ws-accent, #7c3aed))',
                      pointerEvents: 'none',
                    }}
                  >
                    {activeCurrencyMeta.symbol}
                  </span>
                  <input
                    className="cfp-input"
                    type="text"
                    dir="ltr"
                    style={{ paddingLeft: activeCurrencyMeta.symbol.length > 2 ? 46 : 30 }}
                    inputMode="decimal"
                    maxLength={30}
                    disabled={busy}
                    value={price}
                    onChange={e => setPrice(toWesternDigits(e.target.value))}
                    placeholder={goal === 'audience' ? '0 (Free)' : formatCurrencyAmount(97, currency)}
                  />
                </div>
              </label>
            </div>
          </section>

          {/* 4. Language, Tone, Brand Color & Workspace Routing */}
          <section className="cfp-card" aria-labelledby="ai-fn-step-4">
            <div className="cfp-section-head">
              <h2 id="ai-fn-step-4">
                <span className="cfp-step-num">4</span>
                {t('Language, Brand Style & Domain', 'لغة المحتوى والهوية البصرية والدومين')}
              </h2>
            </div>

            <div className="cfp-fields-grid">
              <div className="cfp-field">
                <span className="cfp-field-label">
                  <span>
                    <Globe2 size={13} style={{ verticalAlign: '-2px', marginInlineEnd: 5 }} />
                    {t('Generated Copy Language', 'لغة المحتوى المُولّد')}
                  </span>
                </span>
                <div className="cfp-segmented">
                  <button
                    type="button"
                    disabled={busy}
                    className={`cfp-seg-btn${outputLanguage === 'en' ? ' is-active' : ''}`}
                    onClick={() => setOutputLanguage('en')}
                  >
                    English (LTR)
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className={`cfp-seg-btn${outputLanguage === 'ar' ? ' is-active' : ''}`}
                    onClick={() => setOutputLanguage('ar')}
                  >
                    العربية (RTL)
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className={`cfp-seg-btn${outputLanguage === 'nl' ? ' is-active' : ''}`}
                    onClick={() => setOutputLanguage('nl')}
                  >
                    Nederlands
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className={`cfp-seg-btn${outputLanguage === 'de' ? ' is-active' : ''}`}
                    onClick={() => setOutputLanguage('de')}
                  >
                    Deutsch
                  </button>
                </div>
              </div>

              <div className="cfp-field">
                <span className="cfp-field-label">
                  <span>{t('Funnel Domain', 'دومين المسار')}</span>
                </span>
                <AssetSelect
                  label="Funnel domain"
                  disabled={busy}
                  value={selectedDomain}
                  options={domainOptions}
                  onChange={setSelectedDomain}
                />
              </div>

              <div className="cfp-field">
                <span className="cfp-field-label">
                  <span>{t('Currency', 'العملة')}</span>
                </span>
                <AssetSelect
                  label="Currency"
                  disabled={busy}
                  value={currency}
                  options={currencySelectOptions}
                  onChange={val => {
                    if (isCurrencyCode(val)) {
                      currencyManuallySetRef.current = true;
                      setCurrency(val);
                    }
                  }}
                />
              </div>

              <label className="cfp-field">
                <span className="cfp-field-label">
                  <span>{t('Workspace Funnel Name', 'اسم المسار في مساحة العمل')}</span>
                </span>
                <input
                  className="cfp-input"
                  type="text"
                  maxLength={100}
                  disabled={busy}
                  value={funnelName}
                  onChange={e => setFunnelName(e.target.value)}
                  placeholder={businessName || t('My AI Funnel', 'مساري الذكي')}
                />
              </label>

              <div className="cfp-field full">
                <span className="cfp-field-label">
                  <span>{t('Copywriting Tone', 'نبرة الصياغة التسويقية')}</span>
                </span>
                <div className="cfp-segmented">
                  {toneOptions.map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={busy}
                      className={`cfp-seg-btn${tone === opt.id ? ' is-active' : ''}`}
                      onClick={() => setTone(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="cfp-field full">
                <span className="cfp-field-label">
                  <span>{t('Brand Accent Palette', 'لون العلامة التجارية')}</span>
                </span>
                <div className="cfp-swatches">
                  {ACCENT_SWATCHES.map(sw => (
                    <button
                      key={sw.id}
                      type="button"
                      disabled={busy}
                      className={`cfp-swatch${accentColor === sw.color ? ' is-active' : ''}`}
                      onClick={() => setAccentColor(sw.color)}
                    >
                      <i style={{ background: sw.color }} />
                      <span>{ar ? sw.labelAr : sw.labelEn}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Sticky Right-Side AI Funnel Architecture Preview */}
        <aside className="cfp-side-col" aria-label={t('AI Funnel Blueprint', 'مخطط المسار الذكي')}>
          <div className="cfp-summary-card">
            <div className="cfp-summary-head">
              <h3>{t('AI Funnel Architecture', 'هيكلة المسار الذكي')}</h3>
              <span className="cfp-summary-badge">
                {outputLanguage === 'ar' ? 'AR · RTL' : `${outputLanguage.toUpperCase()} · LTR`}
              </span>
            </div>

            <div className="cfp-flow-list">
              {activeGoalObj.steps.map((st, idx) => (
                <div key={st.title} className="cfp-flow-step">
                  <span className="cfp-flow-index" style={{ background: accentColor }}>
                    {idx + 1}
                  </span>
                  <div className="cfp-flow-copy">
                    <b>{st.title}</b>
                    <small>{st.sub}</small>
                  </div>
                </div>
              ))}
            </div>

            <div className="cfp-kv-list">
              <div className="cfp-kv-row">
                <span>{t('Goal', 'الهدف')}</span>
                <strong>{activeGoalObj.title}</strong>
              </div>
              <div className="cfp-kv-row">
                <span>{t('Business', 'النشاط')}</span>
                <strong>{businessName.trim() || t('Not set yet', 'لم يُحدد بعد')}</strong>
              </div>
              <div className="cfp-kv-row">
                <span>{t('Domain', 'الدومين')}</span>
                <strong dir="ltr">{activeDomainDisplay}</strong>
              </div>
              <div className="cfp-kv-row">
                <span>{t('Currency', 'العملة')}</span>
                <strong dir="ltr">
                  {activeCurrencyMeta.symbol !== currency ? `${activeCurrencyMeta.symbol} · ${currency}` : currency}
                  {formattedOfferPricePreview ? ` (${formattedOfferPricePreview})` : ''}
                </strong>
              </div>
            </div>

            {error && (
              <div className="cfp-error" role="alert">
                <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{error}</span>
              </div>
            )}

            {busy && (
              <div className="cfp-progress-box" role="status" aria-live="polite">
                <LoaderCircle size={17} className="animate-spin" style={{ flexShrink: 0 }} />
                <span>{phaseLabel}</span>
              </div>
            )}

            <button
              type="submit"
              data-testid="ai-brief-generate-btn"
              className="cfp-primary-btn"
              disabled={busy}
              aria-busy={busy}
            >
              {busy ? (
                <>
                  <LoaderCircle size={16} className="animate-spin" />
                  <span>{t('Generating Funnel…', 'جارٍ إنشاء المسار…')}</span>
                </>
              ) : (
                <>
                  <Sparkles size={16} />
                  <span>{t('Generate Complete Funnel', 'إنشاء المسار المتكامل الآن')}</span>
                  <ArrowRight size={15} className="cfp-cta-arrow" />
                </>
              )}
            </button>

            <button
              type="button"
              className="cfp-secondary-btn"
              disabled={busy}
              onClick={onBack}
            >
              {t('Back to Funnel Options', 'العودة لخيارات المسار')}
            </button>
          </div>
        </aside>
      </form>
    </div>
  );
}
