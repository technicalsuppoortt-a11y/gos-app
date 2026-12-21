import { useCurrency } from '../../context/CurrencyContext';
import { formatCurrencyAmount } from '../../utils/currency';
import { manualBrandLogos, resolvePaymentProviderKey, useCheckoutMethods, usePaymentMethods } from '../../backend/paymentMethods';
import { expandPaymobCheckoutOptions, readPaymobPublicConfig, type PaymobPublicConfig } from '../../backend/paymobService';
import { callBackend } from '../../backend/firebase';
import { GatewayBrandIcon, hasGatewayBrand } from '../../components/payments/GatewayBrandIcon';
import { CustomFieldsEditor, PageSelector } from './DynamicCheckoutControls';
import { ProductAdvancedAction } from './ProductAdvancedAction';
import { useUILanguage, translateText, localizeNode } from '../../i18n/display';
import React from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import type { RootState } from '../../store';
import { CommerceSelect } from '../../components/ui/CommerceSelect';
import { CheckCircle2, CreditCard, FileText, GripVertical, Landmark, Loader2, LockKeyhole, Package, Plus, Repeat2, Trash2 } from 'lucide-react';
import type { Billing, ProductExperience } from './model';
import { productKind } from './model';
import type { FormProps } from './TypeForms';
import { Card, Field, Select, Toggle } from './primitives';
import { Combobox } from '../../components/ui/Combobox';
import { currencyOptions } from '../onboarding/localization-data';
function currencySymbol(currency: string) { return new Intl.NumberFormat('en-IE', { style: 'currency', currency }).formatToParts(0).find(part => part.type === 'currency')?.value ?? currency; }
function intervalUnit(interval: string) { return interval === 'Yearly' ? 'year' : interval === 'Quarterly' ? 'quarter' : 'month'; }
export function CardSwitch({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (value: boolean) => void; disabled: boolean }) {
  useUILanguage(); return <div className="pricing-card-switch"><Toggle {...{ label, checked, onChange, disabled }}/></div>; }
function Currency({ config: c, configure, editing, label }: FormProps & { label?: string }) {
  const language = useUILanguage(); const ar = language.startsWith('ar');
  const options = React.useMemo(() => currencyOptions(ar ? 'ar' : 'en'), [ar]);
  return <Combobox label={label || (ar ? 'العملة' : translateText('Currency'))} disabled={!editing} value={c.currency} options={options} dir={ar ? 'rtl' : 'ltr'} searchable searchLabel={ar ? 'ابحث عن عملة…' : translateText('Search currencies…')} emptyLabel={ar ? 'لم يتم العثور على عملات' : translateText('No currencies found')} onChange={currency => configure({ currency })}/>; }
export function PricingForm(props: FormProps) {
  useUILanguage();
  const { config: c, experience: e, configure, customize, editing, product } = props;
  function billing(value: Billing) { configure({ billing: value, amount: value === 'One-time' ? e.oneTimeAmount : value === 'Payment plan' ? e.installmentAmount : e.recurringAmount }); customize({ planEnabled: value === 'Payment plan', recurringEnabled: value === 'Subscription' }); }
  const subscription = productKind(product.type) === 'subscription';
  return <div className="tw-pricing-form">
    <Card title={translateText("Pricing Type")} subtitle="Choose how you want to sell this product."><div className="tw-pricing-types">{localizeNode(([['One-time', 'One-time payment', 'Single payment, lifetime access', CreditCard], ['Payment plan', 'Payment plan', 'Split into multiple payments', FileText], ['Subscription', 'Subscription', 'Recurring payments (monthly/yearly)', Repeat2]] as const).map(([value, title, hint, Icon]) => <button key={value} disabled={!editing || subscription && value !== 'Subscription'} aria-pressed={c.billing === value} className={c.billing === value ? 'selected' : ''} onClick={() => billing(value)}><Icon size={18}/><span><b>{localizeNode(title)}</b><small>{localizeNode(hint)}</small></span>{localizeNode(c.billing === value && <span className="pricing-active"><CheckCircle2 size={12}/><span>{translateText("Active")}</span></span>)}</button>))}</div></Card>
    <Card title={translateText("Pricing Details")} subtitle="Set your price and currency."><div className="pricing-amounts with-compare"><Field label={translateText("Price *")}><input type="number" min="0" step="0.01" disabled={!editing} value={!product.id && (subscription ? e.recurringAmount : e.oneTimeAmount) === 0 ? '' : subscription ? e.recurringAmount : e.oneTimeAmount} onChange={event => { const amount = Number(event.target.value); customize(subscription ? { recurringAmount: amount } : { oneTimeAmount: amount }); if (subscription || c.billing === 'One-time') configure({ amount }); }}/></Field><Field label={translateText("Currency")}><Currency {...props}/></Field>{localizeNode(<><Field label={translateText("Compare Price (Optional)")}><input type="number" min="0" step="0.01" disabled={!editing} value={e.comparePrice} onChange={event => customize({ comparePrice: Number(event.target.value) })}/></Field><Field label={translateText("Currency")}><Currency {...props} label="Compare currency"/></Field></>)}</div><Toggle disabled={!editing} label="Show compare price (show as discounted)" checked={e.showComparePrice} onChange={showComparePrice => customize({ showComparePrice })}/></Card>
    {localizeNode(c.billing === 'Payment plan' && <Card title={translateText("Payment Plan (Optional)")} subtitle="Let customers pay in multiple installments." action={<CardSwitch disabled={!editing || c.billing === 'Payment plan'} label="Enable payment plan offer" checked={e.planEnabled || c.billing === 'Payment plan'} onChange={planEnabled => customize({ planEnabled })}/>}><div className="tw-three-fields"><Field label={translateText("Number of Payments")}><input type="number" min="2" step="1" disabled={!editing || !e.planEnabled && c.billing !== 'Payment plan'} value={c.installments} onChange={event => configure({ installments: Number(event.target.value) })}/></Field><Field label={translateText("Payment Interval")}><Select disabled={!editing || !e.planEnabled && c.billing !== 'Payment plan'} value={e.paymentInterval} options={['Monthly', 'Quarterly', 'Yearly']} onChange={paymentInterval => customize({ paymentInterval: paymentInterval as ProductExperience['paymentInterval'] })}/></Field><Field label={translateText("Payment Amount")}><span className="pricing-suffix pricing-money-field"><i aria-hidden="true">{localizeNode(currencySymbol(c.currency))}</i><input type="number" min="0.01" step="0.01" disabled={!editing || !e.planEnabled && c.billing !== 'Payment plan'} value={e.installmentAmount} onChange={event => { const amount = Number(event.target.value); customize({ installmentAmount: amount }); if (c.billing === 'Payment plan') configure({ amount }); }}/><small>/ {localizeNode(intervalUnit(e.paymentInterval))}</small></span></Field></div></Card>)}
    {localizeNode(c.billing === 'Subscription' && <Card title={translateText("Subscription (Optional)")} subtitle="Charge customers automatically on a recurring basis." action={<CardSwitch disabled={!editing || c.billing === 'Subscription'} label="Enable recurring subscription offer" checked={e.recurringEnabled || c.billing === 'Subscription'} onChange={recurringEnabled => customize({ recurringEnabled })}/>}><div className="tw-three-fields"><Field label={translateText("Subscription Price")}><span className="pricing-money-field"><i aria-hidden="true">{localizeNode(currencySymbol(c.currency))}</i><input type="number" min="0.01" step="0.01" disabled={!editing || !e.recurringEnabled && c.billing !== 'Subscription'} value={e.recurringAmount} onChange={event => { const amount = Number(event.target.value); customize({ recurringAmount: amount }); if (c.billing === 'Subscription') configure({ amount }); }}/></span></Field><Field label={translateText("Billing Interval")}><Select disabled={!editing || !e.recurringEnabled && c.billing !== 'Subscription'} value={c.frequency} options={['Monthly', 'Quarterly', 'Yearly']} onChange={frequency => configure({ frequency: frequency as typeof c.frequency })}/></Field><Field label={translateText("Trial Period (Optional)")}><span className="pricing-suffix"><input type="number" min="0" step="1" disabled={!editing || !e.recurringEnabled && c.billing !== 'Subscription'} value={c.trialDays} onChange={event => configure({ trialDays: Number(event.target.value) })}/><small>{translateText("days")}</small></span></Field></div><details className="pricing-extra"><summary>{translateText("Cancellation settings")}</summary><Field label={translateText("Cancellation Trigger")}><Select disabled={!editing} value={c.cancellation} options={['End of billing period', 'Immediately']} onChange={cancellation => configure({ cancellation: cancellation as typeof c.cancellation })}/></Field></details></Card>)}
  </div>;
}
export function CheckoutPreview({ product: p, config: c, experience: e, onCheckout, showOptionalOffers = false }: FormProps & { onCheckout: (billing: Billing) => void; showOptionalOffers?: boolean }) {
  const language = useUILanguage();
  const { currency: activeCurrency } = useCurrency();
  const priceLocale = language.toLowerCase().startsWith('nl') ? 'nl-NL' : language.toLowerCase().startsWith('de') ? 'de-DE' : 'en-US';
  const money = (amt: number, curr?: string) => formatCurrencyAmount(Number.isFinite(amt) ? amt : 0, curr || c.currency || activeCurrency || 'EUR', priceLocale);
  const effectiveInstallment = e.installmentAmount > 0
    ? e.installmentAmount
    : (Number.isFinite(e.oneTimeAmount) && e.oneTimeAmount > 0 ? Math.round((e.oneTimeAmount / Math.max(2, c.installments || 3)) * 100) / 100 : 0);
  const [choice, setChoice] = React.useState<Billing | null>(null);
  const group = React.useId();
  const kind = productKind(p.type);
  const options: Array<{ billing: Billing; name: string; description: string; price: string }> = kind === 'subscription' ? [] : [{ billing: 'One-time', name: 'One-time payment', description: `${c.access} · One payment`, price: money(e.oneTimeAmount, c.currency) }];
  if (kind !== 'subscription' && (showOptionalOffers || e.planEnabled || c.billing === 'Payment plan')) options.push({ billing: 'Payment plan', name: `${c.installments} ${e.paymentInterval.toLowerCase()} payments`, description: `${c.installments} payments · Total ${money(effectiveInstallment * c.installments, c.currency)}`, price: `${money(effectiveInstallment, c.currency)} / ${translateText(intervalUnit(e.paymentInterval))}` });
  if (showOptionalOffers || e.recurringEnabled || c.billing === 'Subscription') options.push({ billing: 'Subscription', name: `${c.frequency} subscription`, description: c.trialDays ? `${c.trialDays}-day trial · Cancel anytime` : 'Cancel anytime', price: `${money(e.recurringAmount, c.currency)} / ${translateText(intervalUnit(c.frequency))}` });
  const selected = choice && options.some(option => option.billing === choice) && (choice === 'One-time' || choice === c.billing || (choice === 'Payment plan' ? e.planEnabled : e.recurringEnabled)) ? choice : c.billing;
  const paymentLabels = useCheckoutMethods(e.paymentMethods, undefined, e);
  return <Card title={translateText("Pricing Options Preview")} subtitle="This is how your pricing will appear on the checkout page." className="tw-checkout-preview"><div className="tw-checkout-product">{localizeNode(p.image ? <img src={p.image} alt={translateText(p.name)}/> : <Package size={30}/>)}<div><b>{localizeNode(p.name || 'Your product name')}</b><small>{localizeNode(e.shortDescription || p.type)}</small></div></div>{localizeNode(options.map(option => <label className={`tw-checkout-option${selected === option.billing ? ' selected' : ''}`} key={option.billing}><input type="radio" name={group} disabled={option.billing !== 'One-time' && option.billing !== c.billing && !(option.billing === 'Payment plan' ? e.planEnabled : e.recurringEnabled)} title={translateText(option.billing !== 'One-time' && option.billing !== c.billing && !(option.billing === 'Payment plan' ? e.planEnabled : e.recurringEnabled) ? 'Enable this pricing option to select it' : undefined)} checked={selected === option.billing} onChange={() => setChoice(option.billing)}/><span><b>{localizeNode(option.name)}</b>{localizeNode(option.billing === c.billing && <em className="pricing-popular">{translateText("Best Value")}</em>)}<small>{localizeNode(option.description)}</small></span><strong>{localizeNode(option.price)}{localizeNode(option.billing === 'One-time' && e.showComparePrice && <del>{localizeNode(money(e.comparePrice, c.currency))}</del>)}</strong></label>))}<button className="cw-button primary cw-wide" onClick={() => onCheckout(selected)}>{localizeNode(kind === 'course' ? 'Enroll Now' : kind === 'service' ? 'Book Now' : kind === 'subscription' ? 'Join Membership' : 'Get Access')}</button><div className="tw-secure pricing-payment-badges">{localizeNode(e.checkout.secure && <small><LockKeyhole size={12}/>{translateText(" Secure checkout")}</small>)}{localizeNode(paymentLabels.map(method => <span key={method} className={`payment-${method.toLowerCase().replace(' ', '-')}`}>{localizeNode(method === 'Mastercard' ? <><i/><i/><span className="pricing-sr">{translateText("Mastercard")}</span></> : method)}</span>))}</div></Card>;
}
function PaymentChoiceIcon({ provider, id, name, isManual }: { provider: string; id: string; name: string; isManual: boolean }) {
  const key = resolvePaymentProviderKey(provider, id, name);
  if (hasGatewayBrand(key)) return <span className="pricing-pm-icon"><GatewayBrandIcon provider={key} /></span>;
  const logo = manualBrandLogos[key];
  if (logo) return <span className="pricing-pm-icon"><img src={logo} alt="" aria-hidden="true" /></span>;
  return <span className="pricing-pm-icon fallback">{isManual || key === 'bank' ? <Landmark size={13} /> : <CreditCard size={13} />}</span>;
}

export function CheckoutSettings(props: FormProps) {
  const { config: c, experience: e, configure, customize, editing } = props;
  const language = useUILanguage();
  const ar = language.startsWith('ar');
  const userId = useSelector((state: RootState) => state.auth.user?.id);
  const payments = usePaymentMethods({ scope: 'user' });
  const [paymobPublic, setPaymobPublic] = React.useState<PaymobPublicConfig | null>(null);
  const [connectActive, setConnectActive] = React.useState<{ active: boolean; mode?: string } | null>(null);

  const hasPaymob = payments.methods.some(m => m.enabled && resolvePaymentProviderKey(m.provider, m.id, m.name) === 'paymob');

  React.useEffect(() => {
    if (!hasPaymob || !payments.tenantId) {
      setPaymobPublic(null);
      return;
    }
    let active = true;
    void readPaymobPublicConfig('user', payments.tenantId)
      .then(cfg => { if (active) setPaymobPublic(cfg); })
      .catch(() => { if (active) setPaymobPublic(null); });
    return () => { active = false; };
  }, [hasPaymob, payments.tenantId]);

  React.useEffect(() => {
    if (!userId || (typeof window !== 'undefined' && typeof (window as { __publicPayments?: unknown }).__publicPayments === 'function')) {
      setConnectActive(null);
      return;
    }
    let active = true;
    void callBackend<{
      enabled?: boolean;
      mode?: string;
      link?: { active?: boolean; charges?: boolean; disconnecting?: boolean };
    }>('stripeConnect', { scope: 'user', ownerId: userId, action: 'status' })
      .then(res => {
        if (!active) return;
        const ok = Boolean(res?.enabled && res.link?.active && res.link.charges && !res.link.disconnecting);
        setConnectActive({ active: ok, mode: res?.mode });
      })
      .catch(() => { if (active) setConnectActive(null); });
    return () => { active = false; };
  }, [userId]);

  const availableMethods = React.useMemo(() => {
    const list: Array<{ id: string; provider: string; type: 'manual' | 'gateway'; name: string; hint: string }> = [];
    const seen = new Set<string>();
    const pushUnique = (item: { id: string; provider: string; type: 'manual' | 'gateway'; name: string; hint: string }) => {
      const key = item.id.toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      list.push(item);
    };
    for (const item of payments.methods) {
      if (!item.enabled) continue;
      const providerKey = resolvePaymentProviderKey(item.provider, item.id, item.name);
      if (item.type === 'manual') {
        if (!item.account) continue;
        pushUnique({
          id: item.id || providerKey,
          provider: providerKey,
          type: 'manual',
          name: item.name,
          hint: item.account,
        });
        continue;
      }
      if (item.status && item.status !== 'Connected' && item.status !== 'Configured') continue;
      if (providerKey === 'paymob') {
        for (const option of expandPaymobCheckoutOptions(item.name, paymobPublic)) {
          pushUnique({
            id: option.id,
            provider: 'paymob',
            type: 'gateway',
            name: option.name,
            hint: ar ? 'بوابة دفع إلكترونية' : 'Online gateway',
          });
        }
        continue;
      }
      pushUnique({
        id: item.id || providerKey,
        provider: providerKey,
        type: 'gateway',
        name: item.name,
        hint: item.status === 'Connected' ? (ar ? 'متصل' : 'Connected') : (ar ? 'بوابة دفع إلكترونية' : 'Online gateway'),
      });
    }
    if (connectActive?.active && !list.some(item => item.provider === 'stripe')) {
      pushUnique({
        id: 'stripe',
        provider: 'stripe',
        type: 'gateway',
        name: connectActive.mode === 'live' ? 'Stripe' : 'Stripe (Test)',
        hint: 'Stripe Connect',
      });
    }
    return list;
  }, [payments.methods, paymobPublic, connectActive, ar]);

  const paymentMode: 'all' | 'selected' = e.paymentMethodsMode === 'selected' ? 'selected' : 'all';
  const selectedIds = React.useMemo(
    () => Array.from(new Set((Array.isArray(e.allowedPaymentMethods) ? e.allowedPaymentMethods : []).map(id => String(id || '').trim().toLowerCase()).filter(Boolean))),
    [e.allowedPaymentMethods]
  );
  const unavailableSelectedIds = React.useMemo(
    () => selectedIds.filter(id => !availableMethods.some(m => m.id.toLowerCase() === id)),
    [selectedIds, availableMethods]
  );

  function setPaymentMode(nextMode: 'all' | 'selected') {
    if (nextMode === 'all') {
      customize({ paymentMethodsMode: 'all' });
      return;
    }
    const nextAllowed = selectedIds.length > 0 ? selectedIds : availableMethods.map(m => m.id.toLowerCase());
    customize({ paymentMethodsMode: 'selected', allowedPaymentMethods: nextAllowed });
  }

  function toggleProductMethod(id: string) {
    const key = id.toLowerCase();
    const next = selectedIds.includes(key)
      ? selectedIds.filter(item => item !== key)
      : [...selectedIds, key];
    customize({ paymentMethodsMode: 'selected', allowedPaymentMethods: next });
  }

  function checkout(key: keyof ProductExperience['checkout'], value: boolean) { customize({ checkout: { ...e.checkout, [key]: value } }); }
  return <Card title={translateText("Checkout Settings")} action={<ProductAdvancedAction {...props} section="checkout"/>}>
    {localizeNode(([['secure', 'Enable secure checkout page'], ['collectInfo', 'Collect customer information'], ['requirePhone', 'Require phone number'], ['guest', 'Enable guest checkout'], ['testimonials', 'Show testimonials on checkout']] as const).map(([key, label]) => <Toggle key={key} disabled={!editing} label={label} checked={e.checkout[key]} onChange={value => checkout(key, value)}/>))}
    <div className="pricing-pm-box">
      <div className="pricing-pm-head">
        <b>{ar ? 'طرق الدفع المتاحة للمنتج' : translateText('Accepted Payment Methods')}</b>
        <small>
          {paymentMode === 'all'
            ? (ar ? `كل الطرق المفعّلة (${availableMethods.length})` : `${availableMethods.length} active`)
            : (ar ? `${selectedIds.length} محددة` : `${selectedIds.length} selected`)}
        </small>
      </div>
      <div className="pricing-pm-modes" role="radiogroup" aria-label={ar ? 'اختيار طرق الدفع للمنتج' : translateText('Product payment methods mode')}>
        <button type="button" role="radio" aria-checked={paymentMode === 'all'} disabled={!editing} className={paymentMode === 'all' ? 'selected' : ''} onClick={() => setPaymentMode('all')}>
          {ar ? 'كل الطرق المفعّلة' : translateText('All enabled methods')}
        </button>
        <button type="button" role="radio" aria-checked={paymentMode === 'selected'} disabled={!editing} className={paymentMode === 'selected' ? 'selected' : ''} onClick={() => setPaymentMode('selected')}>
          {ar ? 'طرق محددة لهذا المنتج' : translateText('Specific methods')}
        </button>
      </div>
      {payments.loading && (
        <div className="pricing-pm-empty">
          <Loader2 size={12} className="animate-spin" />
          <span>{ar ? 'جارٍ تحميل طرق الدفع المفعّلة…' : translateText('Loading enabled payment methods…')}</span>
        </div>
      )}
      {!payments.loading && paymentMode === 'selected' && (
        availableMethods.length > 0 || unavailableSelectedIds.length > 0 ? (
          <div className="pricing-pm-grid">
            {availableMethods.map(method => {
              const checked = selectedIds.includes(method.id.toLowerCase());
              return (
                <label key={method.id} className={`pricing-pm-item${checked ? ' checked' : ''}`}>
                  <input type="checkbox" disabled={!editing} checked={checked} onChange={() => toggleProductMethod(method.id)} />
                  <PaymentChoiceIcon provider={method.provider} id={method.id} name={method.name} isManual={method.type === 'manual'} />
                  <span className="pricing-pm-copy">
                    <b>{translateText(method.name)}</b>
                    <small>{method.hint}</small>
                  </span>
                </label>
              );
            })}
            {unavailableSelectedIds.map(id => (
              <label key={`missing-${id}`} className="pricing-pm-item missing checked">
                <input type="checkbox" disabled={!editing} checked onChange={() => toggleProductMethod(id)} />
                <span className="pricing-pm-copy">
                  <b>{id}</b>
                  <small>{ar ? 'غير مفعّلة في الإعدادات' : translateText('Disabled in Settings')}</small>
                </span>
              </label>
            ))}
          </div>
        ) : (
          <div className="pricing-pm-empty">
            <span>{ar ? 'لا توجد طرق دفع مفعّلة في حسابك بعد.' : translateText('No payment methods are enabled in your account yet.')}</span>
            <Link to="/dashboard/settings/payment-methods">{ar ? 'إعداد طرق الدفع' : translateText('Configure Payment Methods')}</Link>
          </div>
        )
      )}
      {!payments.loading && paymentMode === 'all' && availableMethods.length === 0 && (
        <div className="pricing-pm-empty">
          <span>{ar ? 'فعّل طرق الدفع من الإعدادات لتظهر تلقائياً في صفحة الشراء.' : translateText('Enable payment methods in Settings to show them at checkout.')}</span>
          <Link to="/dashboard/settings/payment-methods">{ar ? 'إعداد طرق الدفع' : translateText('Configure Payment Methods')}</Link>
        </div>
      )}
      {!payments.loading && paymentMode === 'selected' && selectedIds.length === 0 && availableMethods.length > 0 && (
        <small className="pricing-pm-warn" role="alert">
          {ar ? 'اختر طريقة دفع واحدة على الأقل أو حوّل إلى "كل الطرق المفعّلة".' : translateText('Select at least one payment method or switch to "All enabled methods".')}
        </small>
      )}
    </div>
    <details className="pricing-extra"><summary>{translateText("Card badges & custom fields")}</summary><div className="pricing-methods">{localizeNode((['Visa', 'Mastercard', 'PayPal', 'Apple Pay', 'Google Pay'] as const).map(method => <label key={method}><input type="checkbox" disabled={!editing} checked={e.paymentMethods.includes(method)} onChange={event => customize({ paymentMethods: event.target.checked ? [...e.paymentMethods, method] : e.paymentMethods.filter(item => item !== method) })}/>{localizeNode(method)}</label>))}</div><CustomFieldsEditor config={c} configure={configure} disabled={!editing}/><PageSelector product={props.product} config={c} configure={configure} editing={editing} kind="thankYou"/></details>
  </Card>;
}
export function OfferSettings({ product: p, products, experience: e, customize, editing }: FormProps) {
  useUILanguage();
  const options = products.filter(item => item.id !== p.id && item.status === 'Active');
  const selected = options.find(item => item.id === e.upsellId);
  return <Card title={translateText("Upsell Offer")} subtitle="Offer an additional product after purchase." action={<CardSwitch disabled={!editing} label="Enable additional offers" checked={e.offersEnabled} onChange={offersEnabled => customize({ offersEnabled })}/>}>
    <Field label={translateText("Select upsell product")}><CommerceSelect label="Upsell product" disabled={!editing || !e.offersEnabled} value={e.upsellId} options={[{value:'',label:'No offer'}, ...options.map(item => ({value:item.id,label:item.name + ' · ' + item.price,preserveLabel:true}))]} onChange={upsellId => { const product = options.find(item => item.id === upsellId); customize({ upsellId, upsellDiscountEnabled: false, upsellAmount: product?.config?.amount ?? 0 }); }}/></Field>
    {e.upsellId && !selected && <p className="cw-help">{translateText('This offer is no longer active. Choose an active product.')}</p>}
    {selected && <><Toggle label="Discounted Upsell Price" disabled={!editing || !e.offersEnabled} checked={!!e.upsellDiscountEnabled} onChange={upsellDiscountEnabled => customize({upsellDiscountEnabled})}/>{e.upsellDiscountEnabled && <Field label={translateText("Upsell price")}><input type="number" min="0" max={selected.config?.amount} step="0.01" disabled={!editing} value={e.upsellAmount ?? selected.config?.amount ?? 0} onChange={event => customize({upsellAmount:Number(event.target.value)})}/></Field>}<Toggle label="Add as One-Click Post-Purchase Offer" disabled={!editing || !e.offersEnabled} checked={!!e.upsellOneClick} onChange={upsellOneClick => customize({upsellOneClick})}/><p className="cw-help">{translateText('Offer preferences are saved with this product. One-click charging requires a payment provider and customer consent.')}</p></>}
  </Card>;
}
export function CurrencySettings(props: FormProps) {
  useUILanguage(); const { config: c, experience: e, configure, customize, editing } = props; return <Card title={translateText("Currency & Region")}><div className="pricing-region"><Field label={translateText("Currency")}><Currency {...props}/></Field><Field label={translateText("Tax Handling")}><Select disabled={!editing} value={e.taxHandling} options={['Include tax in price', 'Calculate at checkout']} onChange={taxHandling => customize({ taxHandling: taxHandling as ProductExperience['taxHandling'] })}/></Field></div><p className="cw-help">{localizeNode(e.taxHandling === 'Include tax in price' ? 'Displayed prices include the configured tax.' : 'Tax is added to the price at checkout.')}</p><details className="pricing-extra"><summary>{translateText("Tax rate settings")}</summary><Field label={translateText("Tax rate (%)")}><input type="number" min="0" max="100" step="0.01" disabled={!editing} value={c.taxRate} onChange={event => configure({ taxRate: Number(event.target.value) })}/></Field></details></Card>; }
