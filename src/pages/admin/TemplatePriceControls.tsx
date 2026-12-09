import { AdminSelect } from './AdminSelect';
import { AssetSelect } from '../AssetControls';
import { TEMPLATE_CURRENCIES, templatePrice, type TemplateFilter, type TemplatePricing } from '../../backend/templatePricing';
import { hubCopy, useHubCopy } from './hub-copy';
import { useUILanguage } from '../../i18n/display';
import './template-hub.css';
import type { TemplateOrder } from '../../backend/templateOrders';

export function TemplatePriceBadge({ value, language: requestedLanguage, order }: { value?: TemplatePricing; language?: string; order?: TemplateOrder }) {
  const uiLanguage = useUILanguage(), language = requestedLanguage || uiLanguage, price = templatePrice(value);
  return <><span className={`hub-price ${price ? 'paid' : ''}`}>{price ? <>{hubCopy(language, 'paid')} · <bdi>{new Intl.NumberFormat(language, { style: 'currency', currency: TEMPLATE_CURRENCIES.includes(value?.currency as typeof TEMPLATE_CURRENCIES[number]) ? value!.currency : 'USD' }).format(price)}</bdi></> : hubCopy(language, 'free')}</span>{order?.status === 'pending' && <span className="hub-price pending" role="status">{hubCopy(language, order.paymentType === 'gateway' ? 'awaitingPayment' : 'underReview')}</span>}</>;
}
export function TemplatePriceControls({ value, onChange, admin = false }: { value: TemplateFilter; onChange: (value: TemplateFilter) => void; admin?: boolean }) {
  const c = useHubCopy();
  const Select = admin ? AdminSelect : AssetSelect;
  return <div className="hub-price-controls">
    <Select label={c('price')} value={value.price} onChange={price => onChange({ ...value, price })} options={[{ value: '', label: c('allPrices') }, ...(['free', 'paid'] as const).map(value => ({ value, label: c(value) }))]}/>
    <Select label={c('mostUsed')} value={value.sort} onChange={sort => onChange({ ...value, sort })} options={[{ value: '', label: c('defaultSort') }, { value: 'used', label: c('mostUsed') }, { value: 'priceAsc', label: c('priceAsc') }, { value: 'priceDesc', label: c('priceDesc') }]}/>
    <Select label={c('currency')} value={value.currency} onChange={currency => onChange({ ...value, currency })} options={TEMPLATE_CURRENCIES.map(value => ({ value, label: value }))}/>
    <input type="number" min="0" step="0.01" aria-label={c('minimum')} placeholder={c('minimum')} value={value.min} onChange={e => onChange({ ...value, min: e.target.value })}/>
    <input type="number" min="0" step="0.01" aria-label={c('maximum')} placeholder={c('maximum')} value={value.max} onChange={e => onChange({ ...value, max: e.target.value })}/>
    <small>{c('currencyNote')}</small>
  </div>;
}
