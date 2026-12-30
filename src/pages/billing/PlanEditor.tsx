import { BookingSelect as DashboardSelect } from '../booking/BookingSelect';
import { useId, useRef, useState } from 'react';
import { ChannelPicker } from './ChannelPicker';
import {
  CalendarClock,
  ChevronDown,
  Coins,
  Gem,
  Globe,
  Infinity as InfinityIcon,
  Languages,
  ListChecks,
  Package,
  Percent,
  Plus,
  Save,
  Sparkles,
  Tag,
  Trash2,
  Users,
  Wrench,
} from 'lucide-react';
import { billing, CURRENCIES, TOOL_IDS, type BillingPlan } from '../../backend/billing';
import { useAffiliateProgramSettings } from '../../backend/affiliates';
import { useHiddenTools } from '../../backend/optInTools';
import { useUILanguage } from '../../i18n/display';
import { normalizeResellerAdminPermissions, RESELLER_ADMIN_TAB_IDS, t4 } from '../onboarding/adminPermissionsAndLinks';
import { AdminPermissionsPicker } from '../../components/permissions/AdminPermissionsPicker';
import { Modal, Spinner, Toggle, ToolPicker, toolName, useAction, useCopy } from './ui';

type Draft = {
  id?: string; kind: 'plan' | 'addon'; visible: boolean;
  name: { en: string; ar: string }; description: { en: string; ar: string };
  badge: { en: string; ar: string }; cta: { en: string; ar: string };
  features: { en: string[]; ar: string[] };
  price: string; currency: string; billingType: 'monthly' | 'annual' | 'fixed' | 'lifetime'; durationDays: string;
  credits: string; emailCredits: string; tools: string[]; allowedAdminTabs: string[]; channels: string[]; seats: string; clients: string;
  addonType: 'credits' | 'seats' | 'tool'; addonSeats: string; addonTool: string; sortOrder: string;
  defaultCommissionMode: 'inherit' | 'custom';
  defaultCommissionRate: string;
  defaultCommissionType: 'recurring' | 'first_payment';
  marketingCeilingRate: string;
};

function toDraft(kind: 'plan' | 'addon', plan?: BillingPlan | null): Draft {
  const hasCustomRate =
    plan?.defaultCommissionMode === 'custom' ||
    (typeof plan?.defaultCommissionRate === 'number' && Number.isFinite(plan.defaultCommissionRate));
  return {
    id: plan?.id, kind, visible: plan?.visible ?? true,
    name: plan?.name ?? { en: '', ar: '' }, description: plan?.description ?? { en: '', ar: '' },
    badge: plan?.badge ?? { en: '', ar: '' }, cta: plan?.cta ?? { en: '', ar: '' },
    features: plan?.features ?? { en: [], ar: [] },
    price: String(plan?.price ?? ''), currency: plan?.currency ?? 'USD',
    billingType: plan && plan.billingType !== 'once' ? plan.billingType : 'monthly',
    durationDays: String(plan?.durationDays ?? 90), credits: String(plan?.aiCredits ?? plan?.credits ?? (kind === 'addon' ? 1000 : 500)),
    emailCredits: String(plan?.emailCredits ?? 0),
    channels: plan?.channels ?? [], tools: plan?.tools ?? [],
    allowedAdminTabs: Array.isArray(plan?.allowedAdminTabs) && plan.allowedAdminTabs.length
      ? normalizeResellerAdminPermissions(plan.allowedAdminTabs)
      : [...RESELLER_ADMIN_TAB_IDS],
    seats: String(plan?.limits?.seats ?? 1), clients: String(plan?.limits?.clients ?? 10),
    addonType: plan?.addonType ?? 'credits', addonSeats: String(plan?.addonSeats ?? 1), addonTool: plan?.addonTool ?? '',
    sortOrder: String(plan?.sortOrder ?? 0),
    defaultCommissionMode: hasCustomRate ? 'custom' : 'inherit',
    defaultCommissionRate:
      typeof plan?.defaultCommissionRate === 'number' && Number.isFinite(plan.defaultCommissionRate)
        ? String(plan.defaultCommissionRate)
        : '10',
    defaultCommissionType: plan?.defaultCommissionType === 'first_payment' ? 'first_payment' : 'recurring',
    marketingCeilingRate: String(plan?.affiliateCommissionCopy?.maxRatePercent ?? 25),
  };
}

export function PlanEditor({ kind, plan, isPlatform, allowedTools, onClose }: { kind: 'plan' | 'addon'; plan?: BillingPlan | null; isPlatform: boolean; allowedTools?: string[] | null; onClose: () => void }) {
  const c = useCopy();
  const uiLang = useUILanguage();
  const { busy, run } = useAction();
  const [draft, setDraft] = useState<Draft>(() => toDraft(kind, plan));
  const [toolsExpanded, setToolsExpanded] = useState(false);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft(current => ({ ...current, [key]: value }));
  const editing = !!plan;
  const addon = kind === 'addon';
  const hiddenTools = useHiddenTools();
  const toolOptions = TOOL_IDS.filter(id => !hiddenTools.includes(id) && (!allowedTools || allowedTools.includes(id)));
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [submitted, setSubmitted] = useState(false);

  const selectedTools = TOOL_IDS.filter(id => draft.tools.includes(id) && (!allowedTools || allowedTools.includes(id)));
  const isResellerAdminPlan = !addon && !isPlatform && (plan?.targetAccountType === 'ADMIN' || plan?.audience === 'admin');
  const isFreeJoinAffiliate = Boolean(plan?.isFreeJoin || plan?.targetAccountType === 'AFFILIATE');
  const selectedAdminTabs = normalizeResellerAdminPermissions(draft.allowedAdminTabs);

  const { settings: affiliateProgram } = useAffiliateProgramSettings();
  const parsedCustomRate = Number(draft.defaultCommissionRate);
  const invalidAffiliateRate =
    isFreeJoinAffiliate &&
    draft.defaultCommissionMode === 'custom' &&
    (!draft.defaultCommissionRate.trim() || !Number.isFinite(parsedCustomRate) || parsedCustomRate < 0 || parsedCustomRate > 100);

  const errors = {
    ar: !addon && !draft.name.ar.trim() ? c.t('Plan name (Arabic) is required.', 'اسم الباقة بالعربية مطلوب.') : '',
    en: !draft.name.en.trim() ? c.t('Plan name (English) is required.', 'اسم الباقة بالإنجليزية مطلوب.') : '',
    price: !addon && !isFreeJoinAffiliate && (!draft.price.trim() || !Number.isFinite(Number(draft.price)) || Number(draft.price) < 0.01 || Number(draft.price) > 10000000)
      ? c.t('Enter a price between 0.01 and 10,000,000.', 'أدخل سعرًا بين 0.01 و10,000,000.') : '',
    commissionRate: invalidAffiliateRate
      ? t4(uiLang, {
          en: 'Enter a commission percentage between 0 and 100.',
          ar: 'أدخل نسبة عمولة بين 0 و100.',
          nl: 'Voer een commissiepercentage tussen 0 en 100 in.',
          de: 'Geben Sie einen Provisionssatz zwischen 0 und 100 ein.',
        })
      : '',
    featuresEn: !addon && !draft.features.en.some(item => item.trim()) ? c.t('Add at least one English feature.', 'أضف ميزة واحدة على الأقل بالإنجليزية.') : '',
    featuresAr: !addon && !draft.features.ar.some(item => item.trim()) ? c.t('Add at least one Arabic feature.', 'أضف ميزة واحدة على الأقل بالعربية.') : '',
    tools: !addon && !isPlatform && !isFreeJoinAffiliate && !isResellerAdminPlan && !selectedTools.length
      ? c.t('Total assets: 0. Select at least one tool before saving. This plan currently grants no tool access.', 'إجمالي الأدوات: 0. اختر أداة واحدة على الأقل قبل الحفظ. هذه الباقة لا تمنح صلاحية الوصول لأي أداة حاليًا.')
      : '',
  };
  const requiredLabel = <small>{c.t('(Required)', '(مطلوب)')}</small>;
  const fieldError = (key: keyof typeof errors) => submitted && errors[key] ? <small className="bl-field-error" id={`${formId}-${key}-error`} role="alert">{errors[key]}</small> : null;

  const modalSubtitle = isPlatform
    ? t4(uiLang, {
        en: 'Offered to admins (partners) on the platform.',
        ar: 'تُعرض للأدمن (الشركاء) على المنصة.',
        nl: 'Aangeboden aan beheerders (partners) op het platform.',
        de: 'Angeboten für Admins (Partner) auf der Plattform.',
      })
    : isResellerAdminPlan
      ? t4(uiLang, {
          en: 'Offered to agency / reseller admins under your account.',
          ar: 'تُعرض لمسؤولي الوكالات / الموزعين التابعين لحسابك.',
          nl: 'Aangeboden aan bureau- / resellerbeheerders onder uw account.',
          de: 'Angeboten für Agentur- / Reseller-Admins unter Ihrem Konto.',
        })
      : isFreeJoinAffiliate
        ? t4(uiLang, {
            en: 'Offered to affiliate partners joining your referral program.',
            ar: 'تُعرض لشركاء التسويق بالعمولة المنضمين لبرنامج الإحالة الخاص بك.',
            nl: 'Aangeboden aan affiliatepartners voor uw verwijzingsprogramma.',
            de: 'Angeboten für Affiliate-Partner in Ihrem Empfehlungsprogramm.',
          })
        : t4(uiLang, {
            en: 'Offered to your own clients (users).',
            ar: 'تُعرض لعملائك (المستخدمين).',
            nl: 'Aangeboden aan uw eigen klanten (gebruikers).',
            de: 'Angeboten für Ihre eigenen Kunden (Benutzer).',
          });

  const save = () => {
    if (busy) return;
    setSubmitted(true);
    if (Object.values(errors).some(Boolean)) {
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    if (!formRef.current?.reportValidity()) return;
    const parsedCeiling = Number(draft.marketingCeilingRate);
    const cleanCeiling = Number.isFinite(parsedCeiling) && parsedCeiling >= 0 && parsedCeiling <= 100
      ? Math.round(parsedCeiling * 100) / 100
      : (plan?.affiliateCommissionCopy?.maxRatePercent ?? 25);

    return run('save', () => billing('savePlan', {
      plan: {
        id: draft.id, kind, visible: draft.visible, name: draft.name, description: draft.description, badge: draft.badge, cta: draft.cta,
        features: { en: draft.features.en.map(item => item.trim()).filter(Boolean), ar: draft.features.ar.map(item => item.trim()).filter(Boolean) },
        price: Number(draft.price || 0), currency: draft.currency, billingType: draft.billingType, durationDays: Number(draft.durationDays),
        aiCredits: addon && draft.addonType !== 'credits' ? 0 : Number(draft.credits || 0),
        emailCredits: addon && draft.addonType !== 'credits' ? 0 : Number(draft.emailCredits || 0),
        tools: selectedTools, channels: draft.channels, limits: { seats: Number(draft.seats || 0), clients: Number(draft.clients || 0) },
        addonType: draft.addonType, addonSeats: Number(draft.addonSeats || 0), addonTool: draft.addonTool, sortOrder: Number(draft.sortOrder || 0),
        ...(isResellerAdminPlan ? { allowedAdminTabs: selectedAdminTabs } : {}),
        ...(isFreeJoinAffiliate
          ? {
              defaultCommissionMode: draft.defaultCommissionMode,
              defaultCommissionRate: draft.defaultCommissionMode === 'custom' ? Math.round(Number(draft.defaultCommissionRate) * 100) / 100 : null,
              defaultCommissionType: draft.defaultCommissionType,
              affiliateCommissionCopy: {
                maxRatePercent: cleanCeiling,
                type: draft.defaultCommissionType,
              },
            }
          : plan?.affiliateCommissionCopy
            ? { affiliateCommissionCopy: plan.affiliateCommissionCopy }
            : {}),
        ...(plan?.officialPlanKey ? { officialPlanKey: plan.officialPlanKey } : {}),
        ...(plan?.targetAccountType ? { targetAccountType: plan.targetAccountType } : {}),
        ...(plan?.isFreeJoin ? { isFreeJoin: true } : {}),
        ...(plan?.compareAtPrice !== undefined ? { compareAtPrice: plan.compareAtPrice } : {}),
        ...(plan?.trialDays !== undefined ? { trialDays: plan.trialDays } : {}),
        ...(plan?.businessSetupPackage ? { businessSetupPackage: true } : {}),
        ...(plan?.subAccountTiers ? { subAccountTiers: plan.subAccountTiers } : {}),
      },
    }), editing ? c.t('Plan updated.', 'تم تحديث الباقة.') : c.t('Plan created.', 'تم إنشاء الباقة.')).then(ok => { if (ok) onClose(); });
  };

  const billingTypes = [
    { id: 'monthly', icon: <CalendarClock size={15} />, en: 'Monthly', ar: 'شهري', hintEn: 'Renews every month', hintAr: 'يتجدد كل شهر' },
    { id: 'annual', icon: <CalendarClock size={15} />, en: 'Annual', ar: 'سنوي', hintEn: '12 months', hintAr: '12 شهر' },
    { id: 'fixed', icon: <CalendarClock size={15} />, en: 'Fixed period', ar: 'مدة محددة', hintEn: 'N days', hintAr: 'عدد أيام' },
    { id: 'lifetime', icon: <InfinityIcon size={15} />, en: 'Lifetime', ar: 'مدى الحياة', hintEn: 'Pay once', hintAr: 'دفعة واحدة' },
  ] as const;

  const featureList = (lang: 'en' | 'ar') => (
    <div className="bl-field" role="group" tabIndex={-1} aria-label={lang === 'en' ? c.t('English features', 'المزايا بالإنجليزية') : c.t('Arabic features', 'المزايا بالعربية')} aria-invalid={submitted && !!errors[lang === 'en' ? 'featuresEn' : 'featuresAr']} aria-describedby={submitted && errors[lang === 'en' ? 'featuresEn' : 'featuresAr'] ? `${formId}-${lang === 'en' ? 'featuresEn' : 'featuresAr'}-error` : undefined}>
      <span><ListChecks size={13} />{lang === 'en' ? c.t('English features', 'المزايا بالإنجليزية') : c.t('Arabic features', 'المزايا بالعربية')}{!addon && requiredLabel}</span>
      {fieldError(lang === 'en' ? 'featuresEn' : 'featuresAr')}
      {draft.features[lang].map((feature, index) => (
        <div key={index} className="bl-list-row" style={{ alignItems: 'flex-start' }}>
          <textarea
            className="bl-input"
            rows={2}
            style={{ minHeight: 54, height: 'auto', lineHeight: 1.4, paddingBlock: 8, resize: 'vertical' }}
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
            value={feature}
            maxLength={160}
            placeholder={lang === 'en' ? 'e.g. Access to all tools' : 'مثال: الوصول لكل الأدوات'}
            onChange={event => set('features', { ...draft.features, [lang]: draft.features[lang].map((item, i) => i === index ? event.target.value : item) })}
          />
          <button type="button" className="bl-btn icon danger" aria-label={c.t('Remove feature', 'حذف الميزة')} onClick={() => set('features', { ...draft.features, [lang]: draft.features[lang].filter((_, i) => i !== index) })}><Trash2 size={14} /></button>
        </div>
      ))}
      <button type="button" className="bl-btn sm success" style={{ justifySelf: 'start' }} disabled={draft.features[lang].length >= 20} onClick={() => set('features', { ...draft.features, [lang]: [...draft.features[lang], ''] })}><Plus size={13} />{c.t('Add feature', 'إضافة ميزة')}</button>
    </div>
  );

  const showClientLimit = isPlatform || isResellerAdminPlan;
  const showFixedDuration = !addon && draft.billingType === 'fixed';

  return (
    <Modal
      wide
      icon={addon ? <Package size={18} /> : <Gem size={18} />}
      title={editing ? (addon ? c.t('Edit add-on', 'تعديل الإضافة') : c.t('Edit subscription plan', 'تعديل باقة الاشتراك')) : addon ? c.t('New add-on', 'إضافة جديدة') : c.t('Add new subscription plan', 'إضافة باقة اشتراك جديدة')}
      subtitle={modalSubtitle}
      onClose={onClose}
      footer={<>
        <button type="button" className="bl-btn" onClick={onClose}>{c.t('Cancel', 'إلغاء')}</button>
        <button type="submit" form={formId} className="bl-btn primary" disabled={!!busy}>{busy ? <Spinner /> : <Save size={15} />}{editing ? c.t('Save changes', 'حفظ التغييرات') : addon ? c.t('Add add-on', 'إضافة') : c.t('Add plan', 'إضافة الباقة')}</button>
      </>}
    >
      <form id={formId} ref={formRef} noValidate className="bl-form" onSubmit={event => { event.preventDefault(); void save(); }}>
        <div className="bl-toggle-row">
          <div><b><Globe size={14} style={{ verticalAlign: '-2px', marginInlineEnd: 6 }} />{c.t('Show on website / pricing page', 'إظهار الباقة على الموقع')}</b><small>{c.t('Hidden plans can still be assigned manually.', 'الباقات المخفية يمكن تعيينها يدويًا.')}</small></div>
          <Toggle checked={draft.visible} label={c.t('Visible', 'ظاهرة')} onChange={value => set('visible', value)} />
        </div>

        <div className="bl-grid-2">
          <label className="bl-field"><span><Languages size={13} />{c.t('Name (Arabic)', 'الاسم (عربي)')}{!addon && requiredLabel}</span><input className="bl-input" dir="rtl" required={!addon} aria-invalid={submitted && !!errors.ar} aria-describedby={submitted && errors.ar ? `${formId}-ar-error` : undefined} maxLength={80} value={draft.name.ar} placeholder="مثال: الباقة الذهبية" onChange={event => set('name', { ...draft.name, ar: event.target.value })} />{fieldError('ar')}</label>
          <label className="bl-field"><span><Languages size={13} />{c.t('Name (English)', 'الاسم (إنجليزي)')}{requiredLabel}</span><input className="bl-input" dir="ltr" required aria-invalid={submitted && !!errors.en} aria-describedby={submitted && errors.en ? `${formId}-en-error` : undefined} maxLength={80} value={draft.name.en} placeholder="e.g. Golden Plan" onChange={event => set('name', { ...draft.name, en: event.target.value })} />{fieldError('en')}</label>
        </div>

        {addon ? (
          <div className="bl-field">
            <span><Package size={13} />{c.t('Add-on type', 'نوع الإضافة')}</span>
            <div className="bl-segment">
              {([['credits', <Coins key="c" size={15} />, 'Credit pack', 'باقة رصيد'], ['seats', <Users key="s" size={15} />, 'Team seats', 'مقاعد فريق'], ['tool', <Wrench key="t" size={15} />, 'Tool unlock', 'فتح أداة']] as const).filter(([id]) => !isPlatform || id !== 'tool').map(([id, icon, en, ar]) => (
                <button key={id} type="button" aria-pressed={draft.addonType === id} onClick={() => set('addonType', id)}>{icon}{c.t(en, ar)}</button>
              ))}
            </div>
          </div>
        ) : (
          <div className="bl-field">
            <span><CalendarClock size={13} />{c.t('Subscription type', 'نوع الاشتراك')}</span>
            <div className="bl-segment">
              {billingTypes.map(type => (
                <button key={type.id} type="button" aria-pressed={draft.billingType === type.id} onClick={() => set('billingType', type.id)}>{type.icon}{c.t(type.en, type.ar)}<small>{c.t(type.hintEn, type.hintAr)}</small></button>
              ))}
            </div>
          </div>
        )}

        {/* Row 1: Balanced Pricing & Ordering Row (Zero double borders, aligned top-to-bottom) */}
        {addon ? (
          <div className="bl-grid-3">
            <label className="bl-field"><span>$ {c.t('Price', 'السعر')}</span><input className="bl-input" type="number" dir="ltr" min={0} max={10000000} step="0.01" inputMode="decimal" value={draft.price} placeholder="100" onChange={event => set('price', event.target.value)} /></label>
            <label className="bl-field"><span>{c.t('Currency', 'العملة')}</span><DashboardSelect className="bl-input" value={draft.currency} onChange={event => set('currency', event.target.value)}>{CURRENCIES.map(currency => <option key={currency} value={currency}>{currency}</option>)}</DashboardSelect></label>
            {draft.addonType === 'credits' && <label className="bl-field"><span><Coins size={13} />{c.t('AI credits', 'رصيد الذكاء الاصطناعي')}</span><input className="bl-input" type="number" dir="ltr" min={0} max={10000000} step={1} value={draft.credits} onChange={event => set('credits', event.target.value)} /></label>}
            {draft.addonType === 'credits' && <label className="bl-field"><span><Coins size={13} />{c.t('Email credits', 'رصيد البريد الإلكتروني')}</span><input className="bl-input" type="number" dir="ltr" min={0} max={10000000} step={1} value={draft.emailCredits} onChange={event => set('emailCredits', event.target.value)} /></label>}
            {draft.addonType === 'seats' && <label className="bl-field"><span><Users size={13} />{c.t('Extra seats', 'مقاعد إضافية')}</span><input className="bl-input" type="number" dir="ltr" min={1} max={1000} value={draft.addonSeats} onChange={event => set('addonSeats', event.target.value)} /></label>}
            {!isPlatform && draft.addonType === 'tool' && <label className="bl-field"><span><Wrench size={13} />{c.t('Tool', 'الأداة')}</span><DashboardSelect className="bl-input" value={draft.addonTool} onChange={event => set('addonTool', event.target.value)}><option value="">{c.t('Choose a tool…', 'اختر أداة…')}</option>{toolOptions.map(id => <option key={id} value={id}>{toolName(id, c.ar)}</option>)}</DashboardSelect></label>}
          </div>
        ) : (
          <>
            <div className={showFixedDuration ? 'bl-grid-4' : 'bl-grid-3'}>
              <label className="bl-field">
                <span>$ {c.t('Price', 'السعر')}{!isFreeJoinAffiliate && requiredLabel}</span>
                <input
                  className="bl-input"
                  type="number"
                  dir="ltr"
                  required={!isFreeJoinAffiliate}
                  min={isFreeJoinAffiliate ? 0 : 0.01}
                  max={10000000}
                  aria-invalid={submitted && !!errors.price}
                  aria-describedby={submitted && errors.price ? `${formId}-price-error` : undefined}
                  step="0.01"
                  inputMode="decimal"
                  value={draft.price}
                  placeholder={isFreeJoinAffiliate ? '0' : '100'}
                  onChange={event => set('price', event.target.value)}
                />
                {isFreeJoinAffiliate && (
                  <small>{t4(uiLang, { en: 'Free to join ($0)', ar: 'انضمام مجاني ($0)', nl: 'Gratis deelname ($0)', de: 'Kostenloser Beitritt ($0)' })}</small>
                )}
                {fieldError('price')}
              </label>

              <label className="bl-field">
                <span>{c.t('Currency', 'العملة')}</span>
                <DashboardSelect className="bl-input" value={draft.currency} onChange={event => set('currency', event.target.value)}>
                  {CURRENCIES.map(currency => <option key={currency} value={currency}>{currency}</option>)}
                </DashboardSelect>
              </label>

              {showFixedDuration && (
                <label className="bl-field">
                  <span>{c.t('Duration (days)', 'المدة (أيام)')}</span>
                  <input className="bl-input" type="number" dir="ltr" min={1} max={3650} value={draft.durationDays} onChange={event => set('durationDays', event.target.value)} />
                </label>
              )}

              <label className="bl-field">
                <span>{c.t('Sort order', 'الترتيب')}</span>
                <input className="bl-input" type="number" dir="ltr" min={0} value={draft.sortOrder} onChange={event => set('sortOrder', event.target.value)} />
              </label>
            </div>

            {/* Row 2: Balanced Quotas Row for USER & ADMIN plans (Hidden for AFFILIATE plans) */}
            {!isFreeJoinAffiliate && (
              <div className={showClientLimit ? 'bl-grid-4' : 'bl-grid-3'}>
                <label className="bl-field">
                  <span><Coins size={13} />{c.t('AI credits / month', 'رصيد الذكاء الاصطناعي شهريًا')}</span>
                  <input className="bl-input" type="number" dir="ltr" min={0} max={10000000} step={1} value={draft.credits} onChange={event => set('credits', event.target.value)} />
                </label>
                <label className="bl-field">
                  <span><Coins size={13} />{c.t('Email credits / month', 'رصيد البريد الإلكتروني شهريًا')}</span>
                  <input className="bl-input" type="number" dir="ltr" min={0} max={10000000} step={1} value={draft.emailCredits} onChange={event => set('emailCredits', event.target.value)} />
                </label>
                <label className="bl-field">
                  <span><Users size={13} />{c.t('Team seats', 'مقاعد الفريق')}</span>
                  <input className="bl-input" type="number" dir="ltr" min={0} value={draft.seats} onChange={event => set('seats', event.target.value)} />
                  <small>{c.t('0 = unlimited', '0 = بلا حد')}</small>
                </label>
                {showClientLimit && (
                  <label className="bl-field">
                    <span><Users size={13} />{c.t('Client limit', 'حد العملاء')}</span>
                    <input className="bl-input" type="number" dir="ltr" min={0} value={draft.clients} onChange={event => set('clients', event.target.value)} />
                    <small>{c.t('Active client subscriptions · 0 = unlimited', 'اشتراكات العملاء النشطة · 0 = بلا حد')}</small>
                  </label>
                )}
              </div>
            )}

            {/* Dedicated Affiliate Commission Settings Card (AFFILIATE plans only) */}
            {isFreeJoinAffiliate && (
              <div className="rounded-2xl border border-violet-200/90 bg-violet-50/55 p-4 dark:border-violet-500/35 dark:bg-violet-500/10">
                <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-violet-200/70 pb-3 dark:border-violet-500/25">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-violet-600 text-white shadow-xs">
                      <Percent size={16} />
                    </span>
                    <div>
                      <h4 className="m-0 text-sm font-bold text-slate-900 dark:text-white">
                        {t4(uiLang, {
                          en: 'Affiliate Commission Settings',
                          ar: 'إعدادات عمولة المسوق بالعمولة',
                          nl: 'Affiliatecommissie-instellingen',
                          de: 'Affiliate-Provisionseinstellungen',
                        })}
                      </h4>
                      <p className="m-0 text-[11.5px] text-slate-600 dark:text-slate-300">
                        {t4(uiLang, {
                          en: `Applies only to newly enrolled affiliates on this plan. Program default is currently ${affiliateProgram.defaultCommissionRate}% (${affiliateProgram.commissionType === 'first_payment' ? 'one-time' : 'recurring'}).`,
                          ar: `يُطبّق على المسوقين الجدد فقط. الافتراضي العام للبرنامج حالياً ${affiliateProgram.defaultCommissionRate}% (${affiliateProgram.commissionType === 'first_payment' ? 'دفعة أولى' : 'متكررة'}).`,
                          nl: `Geldt alleen voor nieuwe affiliates. Programma-standaard is momenteel ${affiliateProgram.defaultCommissionRate}%.`,
                          de: `Gilt nur für neu registrierte Affiliates. Programmstandard ist derzeit ${affiliateProgram.defaultCommissionRate}%.`,
                        })}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  {/* Commission Mode */}
                  <div className="bl-field">
                    <span>
                      {t4(uiLang, {
                        en: 'Commission Rate Source',
                        ar: 'مصدر نسبة العمولة',
                        nl: 'Bron van commissietarief',
                        de: 'Provisionsquelle',
                      })}
                    </span>
                    <div className="bl-segment">
                      <button
                        type="button"
                        aria-pressed={draft.defaultCommissionMode === 'inherit'}
                        onClick={() => set('defaultCommissionMode', 'inherit')}
                      >
                        {t4(uiLang, { en: 'Inherit Default', ar: 'الافتراضي العام', nl: 'Standaard erven', de: 'Standard übernehmen' })}
                        <small>{affiliateProgram.defaultCommissionRate}%</small>
                      </button>
                      <button
                        type="button"
                        aria-pressed={draft.defaultCommissionMode === 'custom'}
                        onClick={() => set('defaultCommissionMode', 'custom')}
                      >
                        {t4(uiLang, { en: 'Custom Plan Rate', ar: 'نسبة مخصصة للباقة', nl: 'Aangepast tarief', de: 'Eigener Plansatz' })}
                        <small>{t4(uiLang, { en: 'Override %', ar: 'تحديد %', nl: 'Eigen %', de: 'Eigene %' })}</small>
                      </button>
                    </div>
                  </div>

                  {/* Commission Type */}
                  <div className="bl-field">
                    <span>
                      {t4(uiLang, {
                        en: 'Commission Type',
                        ar: 'نوع العمولة',
                        nl: 'Type commissie',
                        de: 'Provisionstyp',
                      })}
                    </span>
                    <div className="bl-segment">
                      <button
                        type="button"
                        aria-pressed={draft.defaultCommissionType === 'recurring'}
                        onClick={() => set('defaultCommissionType', 'recurring')}
                      >
                        {t4(uiLang, { en: 'Recurring', ar: 'متكررة', nl: 'Terugkerend', de: 'Wiederkehrend' })}
                        <small>{t4(uiLang, { en: 'Every renewal', ar: 'مع كل تجديد', nl: 'Elke verlenging', de: 'Jede Verlängerung' })}</small>
                      </button>
                      <button
                        type="button"
                        aria-pressed={draft.defaultCommissionType === 'first_payment'}
                        onClick={() => set('defaultCommissionType', 'first_payment')}
                      >
                        {t4(uiLang, { en: 'One-time', ar: 'مرة واحدة', nl: 'Eenmalig', de: 'Einmalig' })}
                        <small>{t4(uiLang, { en: 'First payment', ar: 'أول دفعة فقط', nl: 'Eerste betaling', de: 'Erste Zahlung' })}</small>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="mt-3.5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  {/* Default Commission Percentage (%) */}
                  <label className="bl-field">
                    <span>
                      <Percent size={13} />
                      {t4(uiLang, {
                        en: 'Default Commission Percentage (%)',
                        ar: 'نسبة العمولة الافتراضية (%)',
                        nl: 'Standaard commissiepercentage (%)',
                        de: 'Standard-Provisionssatz (%)',
                      })}
                    </span>
                    <span className="login-input-wrap flex h-10 items-center justify-between gap-2 rounded-[10px] border border-slate-300/90 bg-white px-3 transition-colors transition-shadow focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 dark:border-slate-700 dark:bg-slate-900">
                      <input
                        className="w-full border-0 bg-transparent text-sm font-semibold tabular-nums text-slate-900 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none disabled:opacity-60 dark:text-white"
                        type="number"
                        dir="ltr"
                        min={0}
                        max={100}
                        step="0.5"
                        disabled={draft.defaultCommissionMode !== 'custom'}
                        aria-invalid={submitted && !!errors.commissionRate}
                        value={
                          draft.defaultCommissionMode === 'custom'
                            ? draft.defaultCommissionRate
                            : String(affiliateProgram.defaultCommissionRate)
                        }
                        onChange={event => set('defaultCommissionRate', event.target.value)}
                      />
                      <span className="shrink-0 text-xs font-bold text-slate-400">%</span>
                    </span>
                    <small>
                      {draft.defaultCommissionMode === 'custom'
                        ? t4(uiLang, {
                            en: 'Assigned to new affiliates registering through this plan (0–100%).',
                            ar: 'تُمنح للمسوقين الجدد عند التسجيل عبر هذه الباقة (0–100%).',
                            nl: 'Toegewezen aan nieuwe affiliates op dit pakket (0–100%).',
                            de: 'Wird neuen Affiliates dieses Plans zugewiesen (0–100%).',
                          })
                        : t4(uiLang, {
                            en: `Inheriting live program default (${affiliateProgram.defaultCommissionRate}%) without overriding it.`,
                            ar: `يرث الافتراضي العام الحالي (${affiliateProgram.defaultCommissionRate}%) دون تعديله.`,
                            nl: `Erft de actieve programmastandaard (${affiliateProgram.defaultCommissionRate}%).`,
                            de: `Übernimmt den aktiven Programmstandard (${affiliateProgram.defaultCommissionRate}%).`,
                          })}
                    </small>
                    {fieldError('commissionRate')}
                  </label>

                  {/* Marketing Display Ceiling (Up to %) */}
                  <label className="bl-field">
                    <span>
                      <Sparkles size={13} />
                      {t4(uiLang, {
                        en: 'Display Ceiling Copy ("Up to %")',
                        ar: 'الحد الأقصى التسويقي للعرض ("حتى %")',
                        nl: 'Weergaveplafond ("Tot %")',
                        de: 'Anzeige-Obergrenze ("Bis zu %")',
                      })}
                    </span>
                    <span className="login-input-wrap flex h-10 items-center justify-between gap-2 rounded-[10px] border border-slate-300/90 bg-white px-3 transition-colors transition-shadow focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 dark:border-slate-700 dark:bg-slate-900">
                      <input
                        className="w-full border-0 bg-transparent text-sm font-semibold tabular-nums text-slate-900 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none dark:text-white"
                        type="number"
                        dir="ltr"
                        min={0}
                        max={100}
                        step="1"
                        value={draft.marketingCeilingRate}
                        onChange={event => set('marketingCeilingRate', event.target.value)}
                      />
                      <span className="shrink-0 text-xs font-bold text-slate-400">%</span>
                    </span>
                    <small>
                      {t4(uiLang, {
                        en: 'Marketing max-tier copy only — separate from the actual assigned payout rate.',
                        ar: 'نص تسويقي للحد الأقصى للشرائح فقط — منفصل تماماً عن نسبة الصرف الفعلية.',
                        nl: 'Alleen marketingtekst — los van het werkelijke uitbetalingspercentage.',
                        de: 'Nur Marketing-Maximalangabe — getrennt vom aktiven Auszahlungssatz.',
                      })}
                    </small>
                  </label>
                </div>
              </div>
            )}
          </>
        )}

        <div className="bl-grid-2">
          <label className="bl-field"><span><Tag size={13} />{c.t('Badge (Arabic)', 'الشارة (عربي)')}</span><input className="bl-input" dir="rtl" maxLength={30} value={draft.badge.ar} placeholder="مثال: الأكثر طلبًا" onChange={event => set('badge', { ...draft.badge, ar: event.target.value })} /></label>
          <label className="bl-field"><span><Tag size={13} />{c.t('Badge (English)', 'الشارة (إنجليزي)')}</span><input className="bl-input" dir="ltr" maxLength={30} value={draft.badge.en} placeholder="e.g. Popular" onChange={event => set('badge', { ...draft.badge, en: event.target.value })} /></label>
          <label className="bl-field"><span>{c.t('Button text (Arabic)', 'نص الزر (عربي)')}</span><input className="bl-input" dir="rtl" maxLength={40} value={draft.cta.ar} placeholder="مثال: اشترك الآن" onChange={event => set('cta', { ...draft.cta, ar: event.target.value })} /></label>
          <label className="bl-field"><span>{c.t('Button text (English)', 'نص الزر (إنجليزي)')}</span><input className="bl-input" dir="ltr" maxLength={40} value={draft.cta.en} placeholder="e.g. Subscribe now" onChange={event => set('cta', { ...draft.cta, en: event.target.value })} /></label>
        </div>

        <div className="bl-grid-2">{featureList('ar')}{featureList('en')}</div>

        {!addon && !isPlatform && isResellerAdminPlan && (
          <div className="space-y-3">
            <AdminPermissionsPicker
              permissions={selectedAdminTabs}
              onChange={tabs => set('allowedAdminTabs', tabs)}
              excludePlatformOnly
            />

            {/* Polished Collapsible Accordion for Optional Client / Self-Workspace Tools Baseline */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white dark:border-slate-700/80 dark:bg-slate-900/50">
              <button
                type="button"
                aria-expanded={toolsExpanded}
                onClick={() => setToolsExpanded(v => !v)}
                className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-start transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 dark:hover:bg-slate-800/60"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <Wrench size={14} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                      {t4(uiLang, {
                        en: 'Included Client / Self-Workspace Tools',
                        ar: 'أدوات مساحة العمل الافتراضية والعملاء',
                        nl: 'Inbegrepen klant- / eigen werkruimtetools',
                        de: 'Enthaltene Kunden- / Arbeitsbereichs-Tools',
                      })}
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      {t4(uiLang, {
                        en: 'Optional baseline tools inherited by client sub-accounts',
                        ar: 'أدوات أساسية اختيارية تُورّث لحسابات العملاء الفرعية',
                        nl: 'Optionele basistools voor klant-subaccounts',
                        de: 'Optionale Basis-Tools für Kunden-Unterkonten',
                      })}
                    </span>
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200" dir="ltr">
                    {selectedTools.length} / {toolOptions.length}
                  </span>
                  <ChevronDown
                    size={16}
                    className={`text-slate-400 transition-transform duration-200 ${toolsExpanded ? 'rotate-180' : ''}`}
                  />
                </span>
              </button>
              {toolsExpanded && (
                <div className="border-t border-slate-200/80 p-4 dark:border-slate-700/70">
                  <ToolPicker c={c} value={draft.tools} allowed={allowedTools} onChange={tools => set('tools', tools)} />
                </div>
              )}
            </div>
          </div>
        )}

        {!addon && !isPlatform && !isResellerAdminPlan && !isFreeJoinAffiliate && <div tabIndex={-1} aria-invalid={submitted && !!errors.tools} aria-describedby={errors.tools ? `${formId}-tools-warning` : undefined}>
          <p className={`bl-banner ${errors.tools ? 'warn' : ''}`} id={`${formId}-tools-warning`} role="status">{errors.tools || `${c.t('Total assets', 'إجمالي الأدوات')}: ${c.num(selectedTools.length)}`}</p>
          <ToolPicker c={c} value={draft.tools} allowed={allowedTools} onChange={tools => set('tools', tools)} />
        </div>}
        {!addon && isPlatform && <ChannelPicker value={draft.channels} onChange={channels => set('channels', channels)} />}
      </form>
    </Modal>
  );
}
