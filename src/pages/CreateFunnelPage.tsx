import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { useSelector } from 'react-redux';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  Filter,
  Globe,
  Layers3,
  LayoutTemplate,
  LoaderCircle,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { AssetSelect } from './AssetControls';
import { backendError, db } from '../backend/firebase';
import { SITE_DOMAINS, mapFirestoreDomainToModel, normalizeHost } from '../backend/siteDomains';
import { usePageTemplateCatalogState } from '../backend/pageTemplateCatalog';
import { useCurrency } from '../context/CurrencyContext';
import { SUPPORTED_CURRENCIES, isCurrencyCode, type CurrencyCode } from '../utils/currency';
import { useUILanguage, translateText } from '../i18n/display';
import { matchesLocalizedSearch } from '../utils/arabicSearch';
import { createSystemeFunnelAsset } from './funnel-systeme-model';
import { createPageAsset, type PageTemplate } from './page-templates';
import type { Asset, Domain } from './asset-model';
import { readWorkspace } from './asset-model';
import type { RootState } from '../store';
import './funnel-creator-pages.css';

export type FunnelCreationOption = 'audience' | 'sell' | 'template' | 'custom' | 'ai';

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

export function CreateFunnelPage({
  domains: propDomains,
  onBack,
  onOpenAiPage,
  onCreate,
}: {
  domains?: Domain[];
  onBack: () => void;
  onOpenAiPage: (prefill: { name: string; domain: string; currency: CurrencyCode }) => void;
  onCreate: (asset: Asset, openWorkspace?: boolean) => void | Promise<unknown>;
}) {
  const lang = useUILanguage();
  const ar = lang.startsWith('ar');
  const tenant = useSelector((s: RootState) => s.auth.tenant);
  const { currency: contextCurrency } = useCurrency();

  const [option, setOption] = useState<FunnelCreationOption>('audience');
  const [name, setName] = useState('');
  const [selectedDomain, setSelectedDomain] = useState('__default__');
  const [currency, setCurrency] = useState<CurrencyCode>(
    isCurrencyCode(contextCurrency) ? contextCurrency : 'USD',
  );
  const [templateQuery, setTemplateQuery] = useState('');
  const [templateIndustry, setTemplateIndustry] = useState('All industries');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [liveDomains, setLiveDomains] = useState<Domain[]>([]);

  const { templates: catalogTemplates, loading: loadingTemplates } = usePageTemplateCatalogState();

  const funnelTemplates = useMemo(
    () => catalogTemplates.filter(tpl => tpl.mode === 'funnel'),
    [catalogTemplates],
  );

  const industries = useMemo(
    () => ['All industries', ...new Set(funnelTemplates.map(tpl => tpl.industry).filter(Boolean))],
    [funnelTemplates],
  );

  const filteredTemplates = useMemo(
    () =>
      funnelTemplates.filter(tpl => {
        const matchIndustry =
          templateIndustry === 'All industries' || tpl.industry === templateIndustry;
        const matchSearch = matchesLocalizedSearch(templateQuery.trim(), [
          tpl.name,
          tpl.title,
          tpl.industry,
          tpl.goal,
          translateText(tpl.goal),
          tpl.description || '',
          ...(tpl.tags || []),
        ]);
        return matchIndustry && matchSearch;
      }),
    [funnelTemplates, templateIndustry, templateQuery],
  );

  const selectedTemplate: PageTemplate | undefined = useMemo(
    () =>
      funnelTemplates.find(tpl => tpl.id === selectedTemplateId) ?? filteredTemplates[0],
    [funnelTemplates, filteredTemplates, selectedTemplateId],
  );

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

  const creationCards: {
    id: FunnelCreationOption;
    title: string;
    desc: string;
    stepsHint: string;
    tag?: string;
    icon: typeof Users;
    featured?: boolean;
  }[] = [
    {
      id: 'audience',
      title: ar ? 'بناء جمهور' : translateText('Build an Audience'),
      desc: ar
        ? 'اجمع عناوين البريد الإلكتروني وبيانات العملاء المحتملين لتنمية قائمتك البريدية.'
        : translateText('Collect email addresses and capture qualified leads to grow your list.'),
      stepsHint: ar ? 'صفحة الاشتراك + صفحة الشكر' : translateText('Opt-in Page + Thank You Page'),
      icon: Users,
    },
    {
      id: 'sell',
      title: ar ? 'بيع منتج أو خدمة' : translateText('Sell'),
      desc: ar
        ? 'اعرض منتجك أو خدمتك واستقبل الطلبات والمدفوعات بخطوات تحويل واضحة.'
        : translateText('Showcase an offer, accept orders, and convert visitors into paying buyers.'),
      stepsHint: ar ? 'نموذج الطلب + صفحة الشكر' : translateText('Order Form + Thank You Page'),
      icon: ShoppingCart,
    },
    {
      id: 'template',
      title: ar ? 'قالب جاهز' : translateText('Template'),
      desc: ar
        ? 'اختر من مكتبة قوالب المسارات الاحترافية الجاهزة للتعديل الفوري.'
        : translateText('Start with a proven, conversion-ready multi-step funnel template.'),
      stepsHint: ar
        ? `${funnelTemplates.length || 12}+ قالب مسار متكامل`
        : `${funnelTemplates.length || 12}+ ${translateText('ready-made templates')}`,
      icon: LayoutTemplate,
    },
    {
      id: 'custom',
      title: ar ? 'مسار مخصص' : translateText('Custom'),
      desc: ar
        ? 'ابدأ بمساحة عمل نظيفة وأضف خطوات وصفحات المسار يدوياً حسب رؤيتك.'
        : translateText('Start from a clean funnel workspace and add custom steps at your own pace.'),
      stepsHint: ar
        ? 'مساحة عمل فارغة · إضافة الخطوات يدوياً'
        : translateText('Blank funnel · add steps manually'),
      icon: Wand2,
    },
    {
      id: 'ai',
      title: ar ? 'الإنشاء بالذكاء الاصطناعي' : translateText('Create With AI'),
      desc: ar
        ? 'صف نشاطك التجاري وعرضك وسيقوم مهندس المسارات الذكي ببناء الصفحات والمحتوى الكامل.'
        : translateText('Describe your offer and audience — AI architects all funnel steps, copy, and sections for you.'),
      stepsHint: ar
        ? 'توليد ذكي متكامل للخطوات والمحتوى والتصميم'
        : translateText('Full multi-step funnel + tailored copy'),
      tag: ar ? 'مُوصى به ✨' : translateText('AI Architect ✨'),
      icon: Sparkles,
      featured: true,
    },
  ];

  const blueprintSteps = useMemo(() => {
    if (option === 'audience') {
      return [
        {
          title: ar ? 'صفحة الاشتراك (Opt-in)' : translateText('Opt-in Page'),
          sub: ar ? 'عرض القيمة + نموذج التقاط بيانات العميل' : translateText('Lead magnet headline & capture form'),
        },
        {
          title: ar ? 'صفحة الشكر (Thank You)' : translateText('Thank You Page'),
          sub: ar ? 'تأكيد التسجيل والخطوة التالية' : translateText('Instant confirmation & next action CTA'),
        },
      ];
    }
    if (option === 'sell') {
      return [
        {
          title: ar ? 'صفحة الطلب والدفع (Order Form)' : translateText('Order Form'),
          sub: ar ? 'ملخص العرض وبوابة إتمام الشراء' : translateText('Offer breakdown & checkout form'),
        },
        {
          title: ar ? 'صفحة تأكيد الشراء (Thank You)' : translateText('Thank You Page'),
          sub: ar ? 'إيصال الطلب وتعليمات الوصول' : translateText('Order confirmation & onboarding steps'),
        },
      ];
    }
    if (option === 'template' && selectedTemplate) {
      const steps = selectedTemplate.builderDocument?.steps;
      if (steps?.length) {
        return steps.slice(0, 4).map(st => ({
          title: st.label,
          sub: st.type,
        }));
      }
      return [
        {
          title: selectedTemplate.name,
          sub: `${selectedTemplate.industry} · ${selectedTemplate.goal}`,
        },
      ];
    }
    if (option === 'custom') {
      return [
        {
          title: ar ? 'مساحة خطوات مرنة' : translateText('Custom Step Pipeline'),
          sub: ar
            ? 'اختر قوالب الخطوات أو أنشئ صفحات مخصصة بحرية'
            : translateText('Add Opt-in, Sales, Order, or Thank You steps anytime'),
        },
      ];
    }
    return [
      {
        title: ar ? 'صفحة الهبوط والعرض الرئيسي' : translateText('Tailored Landing / Sales Step'),
        sub: ar ? 'عناوين مقنعة، مزايا، إثبات اجتماعي، وأسئلة شائعة' : translateText('Hero, benefits, social proof & FAQ'),
      },
      {
        title: ar ? 'خطوة التحويل أو الطلب' : translateText('Conversion / Checkout Step'),
        sub: ar ? 'نموذج مخصص مرتبط بـ CRM أو إتمام الطلب' : translateText('CRM-ready lead capture or checkout'),
      },
      {
        title: ar ? 'صفحة التأكيد والخطوة التالية' : translateText('Confirmation & Next Steps'),
        sub: ar ? 'رسالة ترحيب مخصصة وتوجيه العميل' : translateText('Personalized thank-you & onboarding'),
      },
    ];
  }, [option, selectedTemplate, ar]);

  const activeDomainDisplay =
    selectedDomain === '__default__' ? defaultSubdomain : selectedDomain;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const domainVal = selectedDomain === '__default__' ? '' : selectedDomain;

    if (option === 'ai') {
      onOpenAiPage({
        name: name.trim(),
        domain: domainVal,
        currency,
      });
      return;
    }

    if (option === 'template') {
      if (!selectedTemplate) {
        setError(
          ar
            ? 'يرجى اختيار قالب مسار من القائمة للمتابعة.'
            : translateText('Please select a funnel template to continue.'),
        );
        return;
      }
      setError('');
      setSaving(true);
      try {
        const finalName = name.trim() || selectedTemplate.name;
        const baseAsset = createPageAsset('funnel', finalName, selectedTemplate);
        const enriched: Asset = {
          ...baseAsset,
          name: finalName,
          domain: domainVal,
          currency,
          document: {
            ...baseAsset.document,
            funnel: {
              ...baseAsset.document.funnel,
              name: finalName,
              currency,
              funnelActive: true,
            },
          },
        };
        await onCreate(enriched, false);
      } catch (err) {
        setError(backendError(err));
      } finally {
        setSaving(false);
      }
      return;
    }

    const cleanName = name.trim();
    if (!cleanName) {
      setError(
        ar
          ? 'يرجى إدخال اسم المسار للمتابعة.'
          : translateText('Enter a funnel name to continue.'),
      );
      return;
    }

    setError('');
    setSaving(true);
    try {
      const created = createSystemeFunnelAsset({
        name: cleanName,
        domain: domainVal,
        currency,
        goalType: option,
        arabic: ar,
      });
      await onCreate(created, true);
    } catch (err) {
      setError(backendError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="cfp-page" dir={ar ? 'rtl' : 'ltr'}>
      <div className="cfp-top-nav">
        <nav className="cfp-breadcrumb" aria-label={translateText('Breadcrumb')}>
          <button type="button" className="cfp-back-btn" onClick={onBack}>
            <ArrowLeft size={15} />
            <span>{ar ? 'العودة إلى المسارات' : translateText('Back to Funnels')}</span>
          </button>
          <i className="cfp-crumb-sep" aria-hidden="true">/</i>
          <button type="button" className="cfp-crumb-link" onClick={onBack}>
            {ar ? 'المسارات والمواقع' : translateText('Funnel & Website')}
          </button>
          <i className="cfp-crumb-sep" aria-hidden="true">/</i>
          <span className="cfp-crumb-current">
            {ar ? 'إنشاء مسار جديد' : translateText('Create Funnel')}
          </span>
        </nav>
      </div>

      <header className="cfp-header-banner">
        <div className="cfp-header-main">
          <div className="cfp-header-icon" aria-hidden="true">
            <Filter size={21} />
          </div>
          <div className="cfp-header-copy">
            <span className="cfp-eyebrow">
              <Layers3 size={12} />
              {ar ? 'استوديو بناء المسارات' : translateText('Funnel Studio')}
            </span>
            <h1>{ar ? 'إنشاء مسار تحويل جديد' : translateText('Create a New Funnel')}</h1>
            <p>
              {ar
                ? 'حدد هدف مسارك، واختر الدومين والعملة لإنشاء تجربة تحويل عالية الأداء جاهزة للنشر.'
                : translateText(
                    'Choose how you want to start, configure your domain and currency, and launch a high-converting funnel in seconds.',
                  )}
            </p>
          </div>
        </div>
        <div className="cfp-header-badges">
          <span className="cfp-meta-pill">
            <ShieldCheck size={14} />
            {ar ? 'شهادة SSL تلقائية' : translateText('Auto SSL Ready')}
          </span>
          <span className="cfp-meta-pill accent">
            <Globe size={14} />
            {activeDomainDisplay}
          </span>
        </div>
      </header>

      <form className="cfp-layout" onSubmit={handleSubmit}>
        <div className="cfp-main-col">
          {/* Step 1: 5 Creation Options */}
          <section className="cfp-card" aria-labelledby="cfp-step-goal">
            <div className="cfp-section-head">
              <h2 id="cfp-step-goal">
                <span className="cfp-step-num">1</span>
                {ar ? 'اختر طريقة الإنشاء وهدف المسار' : translateText('Choose Your Funnel Starting Point')}
              </h2>
              <span className="cfp-section-sub">
                {ar ? '5 خيارات مرنة' : translateText('5 creation modes')}
              </span>
            </div>

            <div
              className="cfp-options-grid"
              role="radiogroup"
              aria-label={ar ? 'طريقة إنشاء المسار' : translateText('Funnel creation mode')}
            >
              {creationCards.map(card => {
                const Icon = card.icon;
                const selected = option === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-goal-option={card.id}
                    className={`cfp-option-card${selected ? ' is-selected' : ''}${card.featured ? ' is-ai-featured' : ''}`}
                    onClick={() => {
                      setOption(card.id);
                      if (error) setError('');
                    }}
                  >
                    <span className="cfp-option-icon" aria-hidden="true">
                      <Icon size={19} />
                    </span>
                    <span className="cfp-option-body">
                      <span className="cfp-option-title-row">
                        <strong>{card.title}</strong>
                        {card.tag && <span className="cfp-option-tag">{card.tag}</span>}
                      </span>
                      <p>{card.desc}</p>
                      <span className="cfp-option-steps">{card.stepsHint}</span>
                    </span>
                    <span className="cfp-option-radio" aria-hidden="true">
                      {selected && <Check size={11} strokeWidth={3} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 2: Funnel Name, Domain & Currency */}
          <section className="cfp-card" aria-labelledby="cfp-step-config">
            <div className="cfp-section-head">
              <h2 id="cfp-step-config">
                <span className="cfp-step-num">2</span>
                {ar ? 'إعدادات المسار الأساسية' : translateText('Funnel Configuration')}
              </h2>
              <span className="cfp-section-sub">
                {ar ? 'يمكنك تعديلها لاحقاً في أي وقت' : translateText('Editable anytime in Funnel Settings')}
              </span>
            </div>

            <div className="cfp-fields-grid three">
              <label className="cfp-field">
                <span className="cfp-field-label">
                  <span>
                    {ar ? 'اسم المسار' : translateText('Funnel name')}
                    {option !== 'template' && option !== 'ai' && <em className="cfp-req">*</em>}
                  </span>
                </span>
                <input
                  className="cfp-input"
                  type="text"
                  maxLength={100}
                  value={name}
                  onChange={e => {
                    setName(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={
                    option === 'template' && selectedTemplate
                      ? selectedTemplate.name
                      : ar
                        ? 'مثال: مسار إطلاق المنتج الرقمي'
                        : translateText('e.g. Executive Coaching Funnel')
                  }
                />
              </label>

              <div className="cfp-field">
                <span className="cfp-field-label">
                  <span>{ar ? 'دومين المسار' : translateText('Funnel domain')}</span>
                </span>
                <AssetSelect
                  label="Funnel domain"
                  value={selectedDomain}
                  options={domainOptions}
                  onChange={setSelectedDomain}
                />
              </div>

              <div className="cfp-field">
                <span className="cfp-field-label">
                  <span>{ar ? 'العملة' : translateText('Currency')}</span>
                </span>
                <AssetSelect
                  label="Currency"
                  value={currency}
                  options={currencySelectOptions}
                  onChange={val => {
                    if (isCurrencyCode(val)) setCurrency(val);
                  }}
                />
              </div>
            </div>
          </section>

          {/* Optional Step 3 when 'template' is active: Inline Template Picker */}
          {option === 'template' && (
            <section className="cfp-card" aria-labelledby="cfp-step-templates">
              <div className="cfp-section-head">
                <h2 id="cfp-step-templates">
                  <span className="cfp-step-num">3</span>
                  {ar ? 'اختر قالب المسار' : translateText('Select a Funnel Template')}
                </h2>
                <span className="cfp-section-sub">
                  {ar
                    ? `${filteredTemplates.length} قالب متاح`
                    : `${filteredTemplates.length} ${translateText('templates available')}`}
                </span>
              </div>

              <div className="cfp-template-toolbar">
                <div className="cfp-search">
                  <Search size={15} aria-hidden="true" />
                  <input
                    type="text"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-form-type="other"
                    aria-label={translateText('Search templates')}
                    value={templateQuery}
                    onChange={e => setTemplateQuery(e.target.value)}
                    placeholder={
                      ar
                        ? 'ابحث عن قالب بالاسم أو المجال أو الهدف...'
                        : translateText('Search funnel templates by name, industry, or goal...')
                    }
                  />
                  {templateQuery && (
                    <button
                      type="button"
                      className="cfp-search-clear"
                      onClick={() => setTemplateQuery('')}
                      aria-label={translateText('Clear search')}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                <AssetSelect
                  label="Template industry"
                  value={templateIndustry}
                  options={industries}
                  onChange={setTemplateIndustry}
                />
              </div>

              {loadingTemplates ? (
                <p className="cfp-section-sub" role="status">
                  {translateText('Loading templates…')}
                </p>
              ) : filteredTemplates.length === 0 ? (
                <p className="cfp-section-sub">
                  {ar
                    ? 'لا توجد قوالب مطابقة لبحثك الحالي.'
                    : translateText('No templates match these filters.')}
                </p>
              ) : (
                <div className="cfp-template-grid">
                  {filteredTemplates.slice(0, 12).map(tpl => {
                    const isPicked = selectedTemplate?.id === tpl.id;
                    const cover = tpl.thumbnail || tpl.image || '';
                    const previewHref = `/template-preview/${encodeURIComponent(tpl.id)}?${new URLSearchParams({
                      source: tpl.previewSource || 'catalog',
                      lang: ar ? 'ar' : 'en',
                    })}`;
                    return (
                      <div
                        key={`${tpl.previewSource || 'catalog'}:${tpl.id}`}
                        role="button"
                        tabIndex={0}
                        aria-pressed={isPicked}
                        className={`cfp-tpl-card${isPicked ? ' is-selected' : ''}`}
                        onClick={() => {
                          setSelectedTemplateId(tpl.id);
                          if (error) setError('');
                        }}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedTemplateId(tpl.id);
                          }
                        }}
                      >
                        <div className="cfp-tpl-thumb">
                          {cover ? (
                            <img src={cover} alt="" loading="lazy" decoding="async" />
                          ) : (
                            <div className="cfp-tpl-thumb-fallback">
                              <small>{tpl.industry}</small>
                              <strong>{tpl.title || tpl.name}</strong>
                            </div>
                          )}
                          <a
                            className="cfp-tpl-preview-link"
                            href={previewHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={e => e.stopPropagation()}
                          >
                            <Eye size={11} />
                            {translateText('Preview')}
                          </a>
                        </div>
                        <div className="cfp-tpl-body">
                          <b>{tpl.name}</b>
                          <small>
                            {translateText(tpl.industry)} · {translateText(tpl.goal)}
                          </small>
                          <div className="cfp-tpl-select-row">
                            <span>
                              {isPicked
                                ? ar
                                  ? 'تم الاختيار'
                                  : translateText('Selected')
                                : ar
                                  ? 'اختيار القالب'
                                  : translateText('Select template')}
                            </span>
                            {isPicked && <Check size={14} />}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Sticky Right-Hand Blueprint Summary */}
        <aside className="cfp-side-col" aria-label={translateText('Funnel summary')}>
          <div className="cfp-summary-card">
            <div className="cfp-summary-head">
              <h3>{ar ? 'مخطط المسار' : translateText('Funnel Blueprint')}</h3>
              <span className="cfp-summary-badge">
                {creationCards.find(c => c.id === option)?.title}
              </span>
            </div>

            <div className="cfp-flow-list">
              {blueprintSteps.map((step, idx) => (
                <div key={`${step.title}-${idx}`} className="cfp-flow-step">
                  <span className="cfp-flow-index">{idx + 1}</span>
                  <div className="cfp-flow-copy">
                    <b>{step.title}</b>
                    <small>{step.sub}</small>
                  </div>
                </div>
              ))}
            </div>

            <div className="cfp-kv-list">
              <div className="cfp-kv-row">
                <span>{ar ? 'الاسم' : translateText('Name')}</span>
                <strong>
                  {name.trim() ||
                    (option === 'template' && selectedTemplate
                      ? selectedTemplate.name
                      : ar
                        ? 'لم يُحدد بعد'
                        : translateText('Untitled funnel'))}
                </strong>
              </div>
              <div className="cfp-kv-row">
                <span>{ar ? 'الدومين' : translateText('Domain')}</span>
                <strong dir="ltr">{activeDomainDisplay}</strong>
              </div>
              <div className="cfp-kv-row">
                <span>{ar ? 'العملة' : translateText('Currency')}</span>
                <strong>{currency}</strong>
              </div>
            </div>

            {error && (
              <div className="cfp-error" role="alert">
                <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              className="cfp-primary-btn"
              disabled={saving}
              aria-busy={saving}
            >
              {saving ? (
                <>
                  <LoaderCircle size={16} className="animate-spin" />
                  <span>{ar ? 'جارٍ الإنشاء...' : translateText('Creating...')}</span>
                </>
              ) : option === 'ai' ? (
                <>
                  <Sparkles size={16} />
                  <span>
                    {ar
                      ? 'المتابعة إلى الإنشاء بالذكاء الاصطناعي'
                      : translateText('Continue to Create with AI')}
                  </span>
                  <ArrowRight size={15} className="cfp-cta-arrow" />
                </>
              ) : option === 'template' ? (
                <>
                  <LayoutTemplate size={16} />
                  <span>
                    {ar ? 'إنشاء المسار من القالب' : translateText('Create from Template')}
                  </span>
                  <ArrowRight size={15} className="cfp-cta-arrow" />
                </>
              ) : (
                <>
                  <span>{ar ? 'إنشاء المسار الآن' : translateText('Create Funnel')}</span>
                  <ArrowRight size={15} className="cfp-cta-arrow" />
                </>
              )}
            </button>

            <button
              type="button"
              className="cfp-secondary-btn"
              disabled={saving}
              onClick={onBack}
            >
              {ar ? 'إلغاء والعودة' : translateText('Cancel')}
            </button>
          </div>
        </aside>
      </form>
    </div>
  );
}
