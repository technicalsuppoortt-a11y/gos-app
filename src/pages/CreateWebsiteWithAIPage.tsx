import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { useSelector } from 'react-redux';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Coins,
  FileText,
  Globe,
  Globe2,
  Layers,
  LayoutGrid,
  LoaderCircle,
  Sparkles,
  WandSparkles,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { useWorkspaceMotion } from './WorkspaceMotion';
import { AssetSelect } from './AssetControls';
import {
  generateAIWebsiteAsset,
  type AIWebsiteGoal,
  type AIWebsiteStructure,
} from '../backend/aiWebsiteArchitect';
import type { AIFunnelGenerationPhase, AIFunnelTone } from '../backend/aiFunnelArchitect';
import { BUILDER_CREDIT_COSTS } from '../backend/aiBuilders';
import { useCredits } from '../backend/credits';
import { backendError, db } from '../backend/firebase';
import { SITE_DOMAINS, mapFirestoreDomainToModel, normalizeHost } from '../backend/siteDomains';
import { useCurrency } from '../context/CurrencyContext';
import { isCurrencyCode, type CurrencyCode } from '../utils/currency';
import { useUILanguage, translateText } from '../i18n/display';
import type { Asset, Domain } from './asset-model';
import { readWorkspace } from './asset-model';
import type { RootState } from '../store';
import './funnel-creator-pages.css';

const WEBSITE_PALETTES = [
  { id: 'violet', nameEn: 'Upklick Violet', nameAr: 'بنفسجي احترافي', accent: '#7C3AED', surface: '#faf8ff' },
  { id: 'indigo', nameEn: 'Executive Indigo', nameAr: 'نيلي تنفيذي', accent: '#4F46E5', surface: '#f8fafc' },
  { id: 'ocean', nameEn: 'Ocean Blue', nameAr: 'أزرق محيطي', accent: '#0284C7', surface: '#f0f9ff' },
  { id: 'forest', nameEn: 'Modern Emerald', nameAr: 'زمردي عصري', accent: '#059669', surface: '#f0fdf4' },
  { id: 'rose', nameEn: 'Studio Rose', nameAr: 'وردي إبداعي', accent: '#BE185D', surface: '#fdf2f8' },
];

const WEBSITE_NICHES: { en: string; ar: string }[] = [
  { en: 'Consulting & Professional Agency', ar: 'استشارات ووكالة خدمات احترافية' },
  { en: 'Medical Clinic & Healthcare', ar: 'عيادة طبية ورعاية صحية' },
  { en: 'SaaS & Technology Company', ar: 'شركة تقنية وبرمجيات SaaS' },
  { en: 'Architecture & Interior Studio', ar: 'مكتب هندسي وتصميم داخلي' },
  { en: 'Education & Training Academy', ar: 'أكاديمية تعليم وتدريب' },
  { en: 'Fitness, Wellness & Coaching', ar: 'لياقة بدنية وتدريب شخصي' },
];

export function CreateWebsiteWithAIPage({
  initialName = '',
  domains: propDomains,
  onBack,
  onCreate,
}: {
  initialName?: string;
  domains?: Domain[];
  onBack: () => void;
  onCreate: (asset: Asset) => void | Promise<unknown>;
}) {
  const uiLang = useUILanguage();
  const { reveal, card } = useWorkspaceMotion();
  const ar = uiLang.startsWith('ar');
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));
  const tenant = useSelector((s: RootState) => s.auth.tenant);
  const { currency: contextCurrency } = useCurrency();

  const credits = useCredits();
  const requiredCredits = BUILDER_CREDIT_COSTS.website;
  const lowCredits = credits !== null && credits < requiredCredits;

  const [businessName, setBusinessName] = useState(initialName);
  const [niche, setNiche] = useState('');
  const [audience, setAudience] = useState('');
  const [servicesOrOffer, setServicesOrOffer] = useState('');
  const [structure, setStructure] = useState<AIWebsiteStructure>('multipage');
  const [goal, setGoal] = useState<AIWebsiteGoal>('Generate leads');
  const [selectedDomain, setSelectedDomain] = useState('__default__');
  const [outputLanguage, setOutputLanguage] = useState<'en' | 'ar' | 'nl' | 'de'>(
    ar ? 'ar' : uiLang.startsWith('nl') ? 'nl' : uiLang.startsWith('de') ? 'de' : 'en',
  );
  const [tone, setTone] = useState<AIFunnelTone>('executive');
  const [paletteId, setPaletteId] = useState(WEBSITE_PALETTES[0].id);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<AIFunnelGenerationPhase>('analyzing');
  const [liveDomains, setLiveDomains] = useState<Domain[]>([]);
  const lock = useRef(false);

  const activePalette =
    WEBSITE_PALETTES.find(p => p.id === paletteId) ?? WEBSITE_PALETTES[0];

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

  const activeDomainDisplay =
    selectedDomain === '__default__' ? defaultSubdomain : selectedDomain;

  const previewPages = useMemo(() => {
    const pick = (en: string, arabic: string) => (ar ? arabic : translateText(en));
    if (structure === 'landing') {
      return [
        {
          title: pick('Home (Complete Conversion Website)', 'الرئيسية (موقع تحويلي متكامل)'),
          sub: pick(
            'Hero · Proof Metrics · 3 Service Pillars · Client Reviews · FAQ · Contact Form',
            'الواجهة · الإحصائيات · الخدمات · آراء العملاء · الأسئلة · نموذج التواصل',
          ),
        },
      ];
    }
    return [
      {
        title: pick('Home', 'الرئيسية'),
        sub: pick(
          'Hero · Trust Stats · Service Pillars · Testimonials · FAQ · Inquiry Form',
          'الواجهة · الثقة · الخدمات · آراء العملاء · الأسئلة · التواصل',
        ),
      },
      {
        title: pick('Services', 'الخدمات'),
        sub: pick('Dedicated service breakdown & value proposition', 'تفصيل الخدمات والحلول المقدمة'),
      },
      {
        title: pick('About', 'من نحن'),
        sub: pick('Brand story, principles & client social proof', 'قصتنا وقيم العمل وتجارب العملاء'),
      },
      {
        title: pick('Contact', 'تواصل معنا'),
        sub: pick(
          'Direct lead-capture & consultation request form',
          'نموذج تواصل وطلب استشارة مرتبط بالـ CRM',
        ),
      },
    ];
  }, [structure, ar]);

  const phaseLabel =
    phase === 'analyzing'
      ? t(
          'Analyzing your brand positioning, audience & site structure…',
          'جارٍ تحليل هوية العلامة والجمهور المستهدف وهيكلة الموقع…',
        )
      : phase === 'generating'
        ? t(
            'Crafting tailored headlines, service sections, client testimonials & FAQs…',
            'جارٍ صياغة العناوين وأقسام الخدمات وآراء العملاء والأسئلة الشائعة…',
          )
        : t(
            'Assembling responsive website pages & opening visual editor…',
            'جارٍ تجميع صفحات الموقع المتجاوبة وفتح المحرر المرئي…',
          );

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lock.current || busy) return;

    const cleanName = businessName.trim();
    const cleanNiche = niche.trim();
    const cleanAudience = audience.trim();

    if (!cleanName || !cleanNiche || !cleanAudience) {
      setError(
        t(
          'Please enter your Business Name, Industry / Business Type, and Target Audience.',
          'يرجى إدخال اسم النشاط ونوع النشاط والجمهور المستهدف للمتابعة.',
        ),
      );
      return;
    }

    setError('');
    lock.current = true;
    setBusy(true);

    try {
      const currency: CurrencyCode = isCurrencyCode(contextCurrency) ? contextCurrency : 'USD';
      const created = await generateAIWebsiteAsset(
        {
          websiteName: cleanName,
          businessName: cleanName,
          niche: cleanNiche,
          audience: cleanAudience,
          servicesOrOffer: servicesOrOffer.trim() || `${cleanName} — ${cleanNiche}`,
          goal,
          structure,
          language: outputLanguage,
          tone,
          accentColor: activePalette.accent,
          surfaceTint: activePalette.surface,
          domain: selectedDomain === '__default__' ? '' : selectedDomain,
          currency,
        },
        nextPhase => setPhase(nextPhase),
      );
      await onCreate(created);
    } catch (err) {
      setError(backendError(err));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="cfp-page" data-testid="ai-website-generator-page" dir={ar ? 'rtl' : 'ltr'}>
      <div className="cfp-top-nav">
        <nav className="cfp-breadcrumb" aria-label={translateText('Breadcrumb')}>
          <button type="button" className="cfp-back-btn" disabled={busy} onClick={onBack}>
            <ArrowLeft size={15} />
            <span>{t('Back to Websites', 'العودة إلى المواقع')}</span>
          </button>
          <i className="cfp-crumb-sep" aria-hidden="true">/</i>
          <button type="button" className="cfp-crumb-link" disabled={busy} onClick={onBack}>
            {t('Websites', 'المواقع الإلكترونية')}
          </button>
          <i className="cfp-crumb-sep" aria-hidden="true">/</i>
          <span className="cfp-crumb-current">
            {t('Create Website with AI', 'إنشاء موقع بالذكاء الاصطناعي')}
          </span>
        </nav>
      </div>

      <motion.header {...reveal} className="cfp-header-banner">
        <div className="cfp-header-main">
          <div className="cfp-header-icon" aria-hidden="true">
            <WandSparkles size={21} />
          </div>
          <div className="cfp-header-copy">
            <span className="cfp-eyebrow">
              <Sparkles size={12} />
              {t('AI Website Studio', 'استوديو بناء المواقع بالذكاء الاصطناعي')}
            </span>
            <h1>{t('Create Website with AI', 'إنشاء موقع إلكتروني احترافي بالذكاء الاصطناعي')}</h1>
            <p>
              {t(
                'Describe your business and audience — AI designs a complete, responsive website with tailored copy, service pillars, testimonials, FAQs, and lead capture.',
                'صف نشاطك التجاري وجمهورك المستهدف ليقوم الذكاء الاصطناعي بتصميم موقع متكامل ومتجاوب بنصوص مخصصة وأقسام خدمات وشهادات ونموذج تواصل.',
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
      </motion.header>

      <form className="cfp-layout" onSubmit={handleGenerate}>
        <div className="cfp-main-col">
          {/* 1. Business Overview & Audience */}
          <section className="cfp-card" aria-labelledby="ai-web-step-1">
            <div className="cfp-section-head">
              <h2 id="ai-web-step-1">
                <span className="cfp-step-num">1</span>
                {t('Business Overview & Audience', 'معلومات النشاط والجمهور المستهدف')}
              </h2>
            </div>

            <div className="cfp-fields-grid">
              <label className="cfp-field">
                <span className="cfp-field-label">
                  <span>
                    {translateText('Business Name')}
                    <em className="cfp-req">*</em>
                  </span>
                </span>
                <input
                  className="cfp-input"
                  type="text"
                  maxLength={100}
                  disabled={busy}
                  value={businessName}
                  onChange={e => {
                    setBusinessName(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={t('e.g. Studio North', 'مثال: استوديو نورث للتصميم')}
                />
              </label>

              <label className="cfp-field">
                <span className="cfp-field-label">
                  <span>
                    {translateText('Business Type')}
                    <em className="cfp-req">*</em>
                  </span>
                </span>
                <input
                  className="cfp-input"
                  type="text"
                  maxLength={140}
                  disabled={busy}
                  value={niche}
                  onChange={e => {
                    setNiche(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={t(
                    'e.g. Modern interior architecture studio',
                    'مثال: مكتب تصميم معماري وديكور حديث',
                  )}
                />
              </label>

              <div className="cfp-field full">
                <div className="cfp-chip-row">
                  {WEBSITE_NICHES.map(item => {
                    const label = ar ? item.ar : translateText(item.en);
                    return (
                      <button
                        key={item.en}
                        type="button"
                        disabled={busy}
                        className={`cfp-chip${niche === label ? ' is-active' : ''}`}
                        onClick={() => {
                          setNiche(label);
                          if (error) setError('');
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="cfp-field">
                <span className="cfp-field-label">
                  <span>
                    {translateText('Target Audience')}
                    <em className="cfp-req">*</em>
                  </span>
                </span>
                <input
                  className="cfp-input"
                  type="text"
                  maxLength={220}
                  disabled={busy}
                  value={audience}
                  onChange={e => {
                    setAudience(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={t(
                    'e.g. Homeowners and commercial property founders',
                    'مثال: أصحاب المنازل والشركات الباحثون عن تصميم عصري',
                  )}
                />
              </label>

              <label className="cfp-field">
                <span className="cfp-field-label">
                  <span>{t('Key Services or Signature Offer', 'أهم الخدمات أو الميزة التنافسية')}</span>
                  <span className="cfp-field-hint">{t('Optional', 'اختياري')}</span>
                </span>
                <input
                  className="cfp-input"
                  type="text"
                  maxLength={240}
                  disabled={busy}
                  value={servicesOrOffer}
                  onChange={e => setServicesOrOffer(e.target.value)}
                  placeholder={t(
                    'e.g. Turnkey design, 3D visualization & project supervision',
                    'مثال: تصميم متكامل، مخططات ثلاثية الأبعاد، وإشراف تنفيذي',
                  )}
                />
              </label>
            </div>
          </section>

          {/* 2. Website Structure & Conversion Objective */}
          <section className="cfp-card" aria-labelledby="ai-web-step-2">
            <div className="cfp-section-head">
              <h2 id="ai-web-step-2">
                <span className="cfp-step-num">2</span>
                {t('Website Structure & Conversion Goal', 'هيكلة الصفحات والهدف التحويلي')}
              </h2>
            </div>

            <div
              className="cfp-options-grid"
              role="radiogroup"
              aria-label={t('Website Structure', 'هيكلة الموقع')}
              style={{ marginBottom: 14 }}
            >
              <motion.button {...card}
                type="button"
                role="radio"
                aria-checked={structure === 'multipage'}
                disabled={busy}
                className={`cfp-option-card${structure === 'multipage' ? ' is-selected' : ''}`}
                onClick={() => setStructure('multipage')}
              >
                <span className="cfp-option-icon" aria-hidden="true">
                  <Layers size={18} />
                </span>
                <span className="cfp-option-body">
                  <span className="cfp-option-title-row">
                    <strong>{t('Multi-Page Business Website', 'موقع متكامل متعدد الصفحات')}</strong>
                    <span className="cfp-option-tag">{t('4 Pages', '4 صفحات')}</span>
                  </span>
                  <p>
                    {t(
                      'Complete navigation across Home, Services, About, and Contact.',
                      'تنقل متكامل يشمل الرئيسية، الخدمات، من نحن، وتواصل معنا.',
                    )}
                  </p>
                  <span className="cfp-option-steps">
                    {t('Home · Services · About · Contact', 'الرئيسية · الخدمات · من نحن · تواصل معنا')}
                  </span>
                </span>
                <span className="cfp-option-radio" aria-hidden="true">
                  {structure === 'multipage' && <Check size={11} strokeWidth={3} />}
                </span>
              </motion.button>

              <motion.button {...card}
                type="button"
                role="radio"
                aria-checked={structure === 'landing'}
                disabled={busy}
                className={`cfp-option-card${structure === 'landing' ? ' is-selected' : ''}`}
                onClick={() => setStructure('landing')}
              >
                <span className="cfp-option-icon" aria-hidden="true">
                  <FileText size={18} />
                </span>
                <span className="cfp-option-body">
                  <span className="cfp-option-title-row">
                    <strong>{t('Single-Page Landing Website', 'موقع صفحة واحدة مركّزة')}</strong>
                  </span>
                  <p>
                    {t(
                      'Streamlined one-page brand showcase with smooth scroll-to-contact.',
                      'صفحة واحدة شاملة وعالية التركيز مع انتقال سلس لنموذج التواصل.',
                    )}
                  </p>
                  <span className="cfp-option-steps">
                    {t('6 conversion sections on 1 page', '6 أقسام متكاملة في صفحة واحدة')}
                  </span>
                </span>
                <span className="cfp-option-radio" aria-hidden="true">
                  {structure === 'landing' && <Check size={11} strokeWidth={3} />}
                </span>
              </motion.button>
            </div>

            <div className="cfp-fields-grid">
              <div className="cfp-field">
                <span className="cfp-field-label">
                  <span>{translateText('Primary Goal')}</span>
                </span>
                <AssetSelect
                  label="Primary Goal"
                  disabled={busy}
                  value={goal}
                  onChange={val => setGoal(val as AIWebsiteGoal)}
                  options={[
                    'Generate leads',
                    'Sell products',
                    'Book appointments',
                    'Build brand awareness',
                  ]}
                />
              </div>

              <div className="cfp-field">
                <span className="cfp-field-label">
                  <span>{t('Website Domain', 'دومين الموقع')}</span>
                </span>
                <AssetSelect
                  label="Website domain"
                  disabled={busy}
                  value={selectedDomain}
                  options={domainOptions}
                  onChange={setSelectedDomain}
                />
              </div>
            </div>
          </section>

          {/* 3. Language, Tone & Brand Palette */}
          <section className="cfp-card" aria-labelledby="ai-web-step-3">
            <div className="cfp-section-head">
              <h2 id="ai-web-step-3">
                <span className="cfp-step-num">3</span>
                {t('Language, Tone & Visual Identity', 'اللغة ونبرة الخطاب والهوية اللونية')}
              </h2>
            </div>

            <div className="cfp-fields-grid">
              <div className="cfp-field">
                <span className="cfp-field-label">
                  <span>
                    <Globe2 size={13} style={{ verticalAlign: '-2px', marginInlineEnd: 5 }} />
                    {t('Website Copy Language', 'لغة نصوص الموقع')}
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
                  <span>{t('Brand Voice', 'نبرة العلامة التجارية')}</span>
                </span>
                <div className="cfp-segmented">
                  {(
                    [
                      { id: 'executive', label: t('Executive', 'احترافي') },
                      { id: 'persuasive', label: t('Persuasive', 'إقناعي') },
                      { id: 'friendly', label: t('Warm', 'ودود') },
                    ] as const
                  ).map(opt => (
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
                  <span>{translateText('Brand Color Palette')}</span>
                </span>
                <div className="cfp-swatches">
                  {WEBSITE_PALETTES.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      disabled={busy}
                      className={`cfp-swatch${paletteId === p.id ? ' is-active' : ''}`}
                      onClick={() => setPaletteId(p.id)}
                    >
                      <i style={{ background: p.accent }} />
                      <span>{ar ? p.nameAr : p.nameEn}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Sticky Right-Side Website Blueprint Summary */}
        <aside className="cfp-side-col" aria-label={t('Website Blueprint', 'مخطط الموقع')}>
          <div className="cfp-summary-card">
            <div className="cfp-summary-head">
              <h3>{t('Website Blueprint', 'مخطط الموقع الذكي')}</h3>
              <span className="cfp-summary-badge">
                <LayoutGrid size={11} style={{ verticalAlign: '-1px', marginInlineEnd: 4 }} />
                {previewPages.length} {previewPages.length === 1 ? t('Page', 'صفحة') : t('Pages', 'صفحات')}
              </span>
            </div>

            <div className="cfp-flow-list">
              {previewPages.map((pg, idx) => (
                <div key={pg.title} className="cfp-flow-step">
                  <span
                    className="cfp-flow-index"
                    style={{ background: activePalette.accent }}
                  >
                    {idx + 1}
                  </span>
                  <div className="cfp-flow-copy">
                    <b>{pg.title}</b>
                    <small>{pg.sub}</small>
                  </div>
                </div>
              ))}
            </div>

            <div className="cfp-kv-list">
              <div className="cfp-kv-row">
                <span>{translateText('Business Name')}</span>
                <strong>{businessName.trim() || t('Untitled Website', 'موقع بدون اسم بعد')}</strong>
              </div>
              <div className="cfp-kv-row">
                <span>{translateText('Primary Goal')}</span>
                <strong>{translateText(goal)}</strong>
              </div>
              <div className="cfp-kv-row">
                <span>{t('Palette', 'الألوان')}</span>
                <strong>{ar ? activePalette.nameAr : activePalette.nameEn}</strong>
              </div>
              <div className="cfp-kv-row">
                <span>{t('Domain', 'الدومين')}</span>
                <strong dir="ltr">{activeDomainDisplay}</strong>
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
              className="cfp-primary-btn"
              disabled={busy}
              aria-busy={busy}
            >
              {busy ? (
                <>
                  <LoaderCircle size={16} className="animate-spin" />
                  <span>{translateText('Generating...')}</span>
                </>
              ) : (
                <>
                  <Sparkles size={16} />
                  <span>{t('Generate Website with AI', 'إنشاء الموقع بالذكاء الاصطناعي')}</span>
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
              {translateText('Cancel')}
            </button>
          </div>
        </aside>
      </form>
    </div>
  );
}
