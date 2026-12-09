export const TEMPLATE_CURRENCIES = ['USD', 'EUR', 'GBP', 'EGP', 'SAR', 'AED'] as const;
export type TemplatePricing = { pricingType?: 'free' | 'paid'; price?: number; currency?: string; pricingProviderId?: string };
export type PurchasableTemplate = TemplatePricing & { id: string; name: string; previewSource?: string };
export type TemplateFilter = { price: string; sort: string; currency: string; min: string; max: string };
export const DEFAULT_TEMPLATE_FILTER: TemplateFilter = { price: '', sort: '', currency: 'USD', min: '', max: '' };
export function templatePrice(value?: TemplatePricing) { return value?.pricingType === 'paid' ? Math.max(0, Number(value.price) || 0) : 0; }
export function matchesTemplatePrice(value: TemplatePricing | undefined, filter: TemplateFilter) {
  const price = templatePrice(value);
  return (!filter.price || (filter.price === 'free' ? !price : price > 0)) &&
    (!(filter.min || filter.max || filter.sort.startsWith('price')) || !price || value?.currency === filter.currency) &&
    (!filter.min || price >= Number(filter.min)) && (!filter.max || price <= Number(filter.max));
}
export function compareTemplatePrice(a: TemplatePricing & { popularity?: number }, b: TemplatePricing & { popularity?: number }, filter: TemplateFilter) {
  return filter.sort === 'used' ? (b.popularity || 0) - (a.popularity || 0) : filter.sort === 'priceAsc' ? templatePrice(a) - templatePrice(b) : filter.sort === 'priceDesc' ? templatePrice(b) - templatePrice(a) : 0;
}
