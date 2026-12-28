import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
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
  ShieldCheck,
  Sparkles,
  Users,
  Wand2,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { useWorkspaceMotion } from './WorkspaceMotion';
import { AssetSelect } from './AssetControls';
import { preloadableLazy } from '../router/preloadableLazy';
import { backendError, db } from '../backend/firebase';

const TemplateSelectionModal = preloadableLazy(() =>
  import('./TemplateSelectionModal').then(m => ({ default: m.TemplateSelectionModal })),
);
import { SITE_DOMAINS, mapFirestoreDomainToModel, normalizeHost } from '../backend/siteDomains';
import { usePageTemplateCatalogState } from '../backend/pageTemplateCatalog';
import { useCurrency } from '../context/CurrencyContext';
import { SUPPORTED_CURRENCIES, isCurrencyCode, type CurrencyCode } from '../utils/currency';
import { useUILanguage, translateText } from '../i18n/display';
import { createSystemeFunnelAsset } from './funnel-systeme-model';
import { createPageAsset, type PageTemplate } from './page-templates';
import type { Asset, Domain } from './asset-model';
import { readWorkspace } from './asset-model';
import type { RootState } from '../store';
import './funnel-creator-pages.css';
import { useTemplatePurchase } from './admin/TemplateCheckout';
import { TemplatePriceBadge } from './admin/TemplatePriceControls';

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
  onOpenAiPage: (prefill: { name: string; domain: string; currency?: CurrencyCode }) => void;
  onCreate: (asset: Asset, openWorkspace?: boolean) => void | Promise<unknown>;
}) {
  const lang = useUILanguage();
  const { reveal, card: cardMotion } = useWorkspaceMotion();
  const purchase = useTemplatePurchase();
  const ar = lang.startsWith('ar');
  const tenant = useSelector((s: RootState) => s.auth.tenant);
  const { currency: contextCurrency } = useCurrency();

  const [option, setOption] = useState<FunnelCreationOption>('custom');
  const [name, setName] = useState('');
  const [selectedDomain, setSelectedDomain] = useState('__default__');
  const [manualCurrency, setManualCurrency] = useState<CurrencyCode | null>(null);
  const currency: CurrencyCode =
    manualCurrency ?? (isCurrencyCode(contextCurrency) ? contextCurrency : 'USD');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [slowSaving, setSlowSaving] = useState(false);
  const submittingRef = useRef(false);
  const [liveDomains, setLiveDomains] = useState<Domain[]>([]);

  useEffect(() => {
    if (!saving) return;
    const timer = window.setTimeout(() => setSlowSaving(true), 10_000);
    return () => window.clearTimeout(timer);
  }, [saving]);

  const { templates: catalogTemplates, loading: catalogLoading } = usePageTemplateCatalogState();

  const funnelTemplates = useMemo(
    () => catalogTemplates.filter(tpl => tpl.mode === 'funnel'),
    [catalogTemplates],
  );

  const selectedTemplate: PageTemplate | undefined = useMemo(
    () => funnelTemplates.find(tpl => tpl.id === selectedTemplateId) ?? funnelTemplates[0],
    [funnelTemplates, selectedTemplateId],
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
      id: 'custom',
      title: ar ? 'فارغ' : translateText('Blank'),
      desc: ar
        ? 'ابدأ بمساحة عمل نظيفة وأضف خطوات وصفحات المسار يدوياً حسب رؤيتك.'
        : translateText('Start from a clean funnel workspace and add custom steps at your own pace.'),
      stepsHint: ar
        ? 'مسار فارغ · إضافة الخطوات يدوياً'
        : translateText('Blank funnel · add steps manually'),
      icon: Wand2,
    },
    {
      id: 'template',
      title: ar ? 'استخدام قالب' : translateText('Use Template'),
      desc: ar
        ? 'اختر من مكتبة قوالب المسارات الاحترافية الجاهزة للتعديل الفوري.'
        : translateText('Start with a proven, conversion-ready multi-step funnel template.'),
      stepsHint:
        catalogLoading && funnelTemplates.length === 0
          ? ar
            ? 'قوالب مسارات جاهزة ومتكاملة'
            : translateText('Ready-made funnel templates')
          : funnelTemplates.length > 0
            ? ar
              ? `${funnelTemplates.length} قالب مسار متكامل`
              : `${funnelTemplates.length} ${translateText('ready-made templates')}`
            : ar
              ? 'لا توجد قوالب متاحة حالياً'
              : translateText('No templates available yet'),
      icon: LayoutTemplate,
    },
    {
      id: 'ai',
      title: ar ? 'البناء بالذكاء الاصطناعي' : translateText('Build with AI'),
      desc: ar
        ? 'صف نشاطك التجاري وعرضك وسيقوم مهندس المسارات الذكي ببناء الصفحات والمحتوى الكامل.'
        : translateText('Describe your offer and audience — AI architects all funnel steps, copy, and sections for you.'),
      stepsHint: ar
        ? 'توليد ذكي متكامل للخطوات والمحتوى والتصميم'
        : translateText('Full multi-step funnel + tailored copy'),
      tag: ar ? 'مُوصى به ✨' : translateText('AI Architect ✨'),
      icon: Sparkles,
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
    if (saving || submittingRef.current) return;

    const domainVal = selectedDomain === '__default__' ? '' : selectedDomain;

    if (option === 'ai') {
      onOpenAiPage({
        name: name.trim(),
        domain: domainVal,
        currency: manualCurrency ?? undefined,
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
      submittingRef.current = true;
      setError('');
      setSaving(true);
      try {
        await purchase.choose(selectedTemplate, async () => {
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
            return false;
          }
        });
      } catch (err) {
        setError(backendError(err));
      } finally {
        submittingRef.current = false;
        setSaving(false);
        setSlowSaving(false);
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
    submittingRef.current = true;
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
      submittingRef.current = false;
      setSaving(false);
      setSlowSaving(false);
    }
  };

  return (
    <div className="cfp-page" dir={ar ? 'rtl' : 'ltr'}>
      {purchase.checkout}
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

      <motion.header {...reveal} className="cfp-header-banner">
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
      </motion.header>

      <form className="cfp-layout" onSubmit={handleSubmit}>
        <div className="cfp-main-col">
          {/* Step 1: 3 Creation Options */}
          <section className="cfp-card" aria-labelledby="cfp-step-goal">
            <div className="cfp-section-head">
              <h2 id="cfp-step-goal">
                <span className="cfp-step-num">1</span>
                {ar ? 'اختر طريقة إنشاء المسار' : translateText('Choose Your Funnel Starting Point')}
              </h2>
              <span className="cfp-section-sub">
                {ar ? '3 خيارات إنشاء' : translateText('3 creation modes')}
              </span>
            </div>

            <div
              className="cfp-options-grid is-three"
              role="radiogroup"
              aria-label={ar ? 'طريقة إنشاء المسار' : translateText('Funnel creation mode')}
            >
              {creationCards.map(card => {
                const Icon = card.icon;
                const selected = option === card.id;
                return (
                  <motion.button {...cardMotion}
                    key={card.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-goal-option={card.id}
                    className={`cfp-option-card${selected ? ' is-selected' : ''}${card.featured ? ' is-ai-featured' : ''}`}
                    onPointerEnter={() => {
                      if (card.id === 'template') void TemplateSelectionModal.preload();
                    }}
                    onFocus={() => {
                      if (card.id === 'template') void TemplateSelectionModal.preload();
                    }}
                    onClick={() => {
                      setOption(card.id);
                      if (error) setError('');
                      if (card.id === 'template') {
                        setTemplateModalOpen(true);
                      }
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
                  </motion.button>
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
                    if (isCurrencyCode(val)) {
                      setManualCurrency(val);
                    }
                  }}
                />
              </div>
            </div>

            {option === 'template' && (
              <div className="cfp-selected-tpl-banner">
                <div className="cfp-selected-tpl-info">
                  <span className="cfp-selected-tpl-thumb" aria-hidden="true">
                    {selectedTemplate?.thumbnail || selectedTemplate?.image ? (
                      <img src={selectedTemplate.thumbnail || selectedTemplate.image} alt="" />
                    ) : (
                      <LayoutTemplate size={18} />
                    )}
                  </span>
                  <div className="cfp-selected-tpl-copy">
                    <small>
                      {ar ? 'القالب المحدد' : translateText('Selected Funnel Template')}
                    </small>
                    <b>
                      {selectedTemplate
                        ? selectedTemplate.name
                        : ar
                          ? 'لم يتم اختيار قالب بعد'
                          : translateText('No template selected yet')}
                    </b>
                    {selectedTemplate && <TemplatePriceBadge value={selectedTemplate} order={purchase.orderFor(selectedTemplate)}/>}
                  </div>
                </div>
                <div className="cfp-selected-tpl-actions">
                  {selectedTemplate && (
                    <a
                      className="cfp-secondary-btn"
                      style={{ height: 34, padding: '0 12px', width: 'auto', textDecoration: 'none' }}
                      href={`/template-preview/${encodeURIComponent(selectedTemplate.id)}?${new URLSearchParams({
                        source: selectedTemplate.previewSource || 'catalog',
                        lang: ar ? 'ar' : 'en',
                      }).toString()}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Eye size={13} />
                      <span>{translateText('Preview')}</span>
                    </a>
                  )}
                  <button
                    type="button"
                    className="cfp-tpl-browse-btn"
                    onPointerEnter={() => void TemplateSelectionModal.preload()}
                    onFocus={() => void TemplateSelectionModal.preload()}
                    onClick={() => setTemplateModalOpen(true)}
                  >
                    <LayoutTemplate size={14} />
                    <span>
                      {selectedTemplate
                        ? ar
                          ? 'تغيير القالب'
                          : translateText('Change Template')
                        : ar
                          ? 'تصفح القوالب'
                          : translateText('Browse Templates')}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Sticky Right-Hand Blueprint Summary */}
        <aside className="cfp-side-col" aria-label={translateText('Funnel summary')}>
          <motion.div {...reveal} className="cfp-summary-card">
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

            {slowSaving && (
              <div className="sys-ai-progress-status" role="status" style={{ marginBottom: 10 }}>
                <LoaderCircle size={15} className="animate-spin" style={{ flexShrink: 0 }} />
                <div>
                  <strong>{ar ? 'يستغرق هذا وقتاً أطول من المعتاد...' : translateText('This is taking longer than expected...')}</strong>
                  <span>{ar ? 'جارٍ مزامنة المسار مع مساحة العمل، يرجى الانتظار لحظة.' : translateText('Syncing your funnel with the workspace, please wait a moment.')}</span>
                </div>
              </div>
            )}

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
          </motion.div>
        </aside>
      </form>

      {templateModalOpen && (
        <Suspense fallback={null}>
          <TemplateSelectionModal
            open
            category="Funnels"
            selectedId={selectedTemplate?.id}
            prefetchedTemplates={funnelTemplates}
            prefetchedLoading={catalogLoading}
            onClose={() => setTemplateModalOpen(false)}
            onSelect={tpl => {
              setSelectedTemplateId(tpl.id);
              if (error) setError('');
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
