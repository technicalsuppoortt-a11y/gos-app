import type { StaticPageContent } from '../static-pages';
export const productTypes = ['Service', 'Digital Product', 'Course'] as const;
export type ProductType = typeof productTypes[number] | 'Course / Membership' | 'Subscription' | 'Bundle' | 'Physical Product' | ProductKind;
export type StatKind = 'sales' | 'revenue' | 'bookings' | 'members';
export type Billing = 'One-time' | 'Payment plan' | 'Subscription';
export interface CheckoutField { id: string; label: string; required: boolean }
export type ThankYouTemplate = 'confirmation' | 'onboarding' | 'community' | 'external';
export type SalesTemplate = 'hero' | 'vsl' | 'minimal' | 'external';
export type ProductKind = 'course' | 'digital' | 'service' | 'subscription' | 'bundle' | 'physical';
export interface Lesson { id: string; title: string; kind: 'Video' | 'PDF' | 'Text' | 'File'; duration: string; url: string; storageId?: string; fileName?: string; size?: number; mime?: string; durationSeconds?: number; videoSource?: 'YouTube' | 'Google Drive' | 'Local Upload' | 'External URL' }
export interface PricingDiscount { id: string; enabled: boolean; type: 'Percentage' | 'Fixed Amount'; value: number; appliesTo: 'All pricing options' | 'One-time payment' | 'Payment plan' | 'Subscription' }
export const accessRules = ['Immediately after payment', 'After manual approval', 'After specific date', 'Drip content (scheduled release)'] as const;
export interface ProductExperience {
  shortDescription: string; gallery: string[]; tags: string[]; category: string; language: string; visibility: 'Published' | 'Private' | 'Unlisted';
  instructor: { name: string; bio: string; image: string }; studentLimit: number; requireLogin: boolean;
  fileType?: string; downloadLimitEnabled?: boolean;
  directDownload: boolean; watermark: boolean; included: Array<{ id: string; title: string; enabled: boolean }>;
  serviceMode: 'Online' | 'At Location' | 'Both'; provider: string; location: string;
  rating?: number; reviewCount?: number;
  activeStudents?: number; courseLevel?: string; estimatedDuration?: string;
  instructorSocials?: Record<string, string>; directCheckoutUrl?: string;
  oneTimeAmount: number; comparePrice: number; showComparePrice: boolean; planEnabled: boolean; recurringEnabled: boolean;
  recurringAmount: number; installmentAmount: number; paymentInterval: 'Monthly' | 'Quarterly' | 'Yearly';
  checkout: { secure: boolean; collectInfo: boolean; requirePhone: boolean; guest: boolean; testimonials: boolean; requireTerms?: boolean; termsUrl?: string; privacyUrl?: string; termsMode?: 'default' | 'custom'; privacyMode?: 'default' | 'custom'; bumpEnabled?: boolean; bumpProductId?: string };
  upsellId: string; offersEnabled: boolean; funnelUrl: string;
  upsellDiscountEnabled?: boolean; upsellAmount?: number; upsellOneClick?: boolean;
  version: number; parentId: string; updatedAt: string;
  taxHandling: 'Include tax in price' | 'Calculate at checkout';
  paymentMethods: Array<'Visa' | 'Mastercard' | 'PayPal' | 'Apple Pay' | 'Google Pay'>;
  paymentMethodsMode?: 'all' | 'selected';
  allowedPaymentMethods?: string[];
  coupon: { enabled: boolean; code: string; type: PricingDiscount['type']; value: number; limitUsage: boolean; usageLimit: number; oncePerCustomer: boolean; geofenceOffer: boolean };
  discounts: PricingDiscount[];
  accessRule: typeof accessRules[number]; accessDate: string; dripDays: number;
}
export interface Student { id: string; name: string; email: string; status: 'Active' | 'Pending' | 'Completed' | 'Suspended'; progress: number; enrolledAt: string; avatar?: string; sample?: boolean }
export interface CommerceOrder { id: string; customer: string; email: string; at: string; amount: number; currency: CommerceConfig['currency']; status: 'Paid' | 'Pending' | 'Refunded' | 'Rejected'; productName?: string; sample?: boolean }
export interface CommerceActivity { id: string; title: string; at: string }
export interface CommerceConfig {
  staticPages?: StaticPageContent[];
  crmRouting?: { pipelineId?: string; stageId?: string };
  salesVideoUrl?: string; thankYouVideoUrl?: string; customCheckoutFields?: CheckoutField[]; thankYouTemplate?: ThankYouTemplate; salesTemplate?: SalesTemplate;
  students?: Student[]; orders?: CommerceOrder[]; activities?: CommerceActivity[];
  funnelId?: string; funnelPageId?: string; customDomain?: string; webhookUrl?: string; webhookEvents?: string[];
  amount: number; currency: string; billing: Billing;
  installments: number; frequency: 'Monthly' | 'Quarterly' | 'Yearly'; trialDays: number;
  cancellation: 'End of billing period' | 'Immediately'; taxRate: number;
  access: 'Lifetime access' | '30 days' | '12 months' | 'Custom' | 'While subscribed'; accessDays?: number; delivery: 'Instant' | 'After approval';
  bookingUrl: string; duration: number; fulfillment: string; bookingSlots?: string[];
  assets: Array<{ id?: string; name: string; url: string; uploadError?: string; resourceType?: 'Drive' | 'YouTube' | 'Notion' | 'Dropbox' | 'External Site'; storageId?: string; size?: number; mime?: string }>; downloadLimit: number;
  modules: Array<{ id?: string; title: string; lessons: Array<string | Lesson> }>; communityUrl: string; enrollment: 'Automatic' | 'After approval';
  certificateEnabled?: boolean; certificateIssuer?: string; downloadExpiryHours?: number;
  calendarId?: string; bufferBefore?: number; bufferAfter?: number; cancellationHours?: number; cancellationPolicy?: string;
  lessonViews?: Record<string, number>;
  components: string[]; sku: string; inventory: number; shippingRequired: boolean;
  automations: { grantAccess: boolean; confirmation: boolean; crmTag: string; followUp: boolean; fileDelivery?: boolean; calendarInvite?: boolean };
  checkoutFields: string; thankYouUrl: string; salesUrl: string;
  experience?: ProductExperience;
}
export interface ProductReview { id: string; rating: number; comment: string; author: string; createdAt: string }
export type ReviewSummary = { reviews: ProductReview[]; ratingAverage: number; reviewsCount: number; ratingTotal: number };
export function summarizeReviews(reviews: ProductReview[] = []) {
  const valid = (Array.isArray(reviews) ? reviews : []).filter(review => review && Number.isInteger(review.rating) && review.rating >= 1 && review.rating <= 5);
  const ratingTotal = valid.reduce((sum, review) => sum + review.rating, 0);
  return { reviews: valid, reviewsCount: valid.length, ratingTotal, ratingAverage: valid.length ? ratingTotal / valid.length : 0 };
}
export function reviewMetrics(source: Pick<Product, 'reviews' | 'ratingTotal' | 'reviewsCount'>): ReviewSummary {
  const summary = summarizeReviews(source.reviews), { reviewsCount, ratingTotal } = source;
  if (Number.isInteger(reviewsCount) && reviewsCount! >= summary.reviewsCount && Number.isInteger(ratingTotal) && ratingTotal! >= reviewsCount! && ratingTotal! <= reviewsCount! * 5) return { ...summary, reviewsCount: reviewsCount!, ratingTotal: ratingTotal!, ratingAverage: reviewsCount ? ratingTotal! / reviewsCount : 0 };
  return summary;
}
export function withReviews(product: Product, source: Pick<Product, 'reviews' | 'ratingTotal' | 'reviewsCount'>): Product {
  return { ...product, ...reviewMetrics(source) };
}
export interface Product {
  reviews?: ProductReview[]; ratingAverage?: number; reviewsCount?: number; ratingTotal?: number;
  slug?: string;
  id: string; name: string; type: ProductType; price: string; stats: Array<[StatKind, string]>;
  status: 'Active' | 'Draft'; sales: string; revenue: string; art: string; image?: string;
  tag: string; description: string; config?: CommerceConfig; createdAt?: string;
}
export function defaultConfig(type: ProductType, price = ''): CommerceConfig {
  const safePrice = typeof price === 'string' ? price : String(price ?? '');
  const amount = Number((safePrice.match(/[\d,.]+/)?.[0] ?? '0').replaceAll(',', '')) || 0;
  const recurring = String(type || '').toLowerCase() === 'subscription';
  return { amount, currency: 'EUR', billing: recurring ? 'Subscription' : 'One-time',
    installments: 3, frequency: 'Monthly', trialDays: 0, cancellation: 'End of billing period', taxRate: 0,
    access: recurring ? 'While subscribed' : 'Lifetime access', delivery: 'Instant',
    bookingUrl: '', duration: 60, fulfillment: '', assets: [], downloadLimit: 5, modules: [], communityUrl: '', enrollment: 'Automatic',
    components: [], sku: '', inventory: 0, shippingRequired: true,
    automations: { grantAccess: true, confirmation: true, crmTag: '', followUp: false }, checkoutFields: '', thankYouUrl: '', salesUrl: '', experience: { ...defaultExperience(), downloadLimitEnabled: productKind(type) === 'digital' ? false : undefined, oneTimeAmount: amount, recurringAmount: recurring ? amount : 29, recurringEnabled: recurring, installmentAmount: Math.round(amount / 3 * 100) / 100 } };
}
export function defaultExperience(): ProductExperience {
  return { shortDescription: '', gallery: [], tags: [], category: '', language: 'English', visibility: 'Published', instructor: { name: '', bio: '', image: '' },
    studentLimit: 0, requireLogin: true, directDownload: true, watermark: false, included: [], serviceMode: 'Online', provider: '', location: '',
    oneTimeAmount: 0, comparePrice: 0, showComparePrice: false, planEnabled: false, recurringEnabled: false, recurringAmount: 29, installmentAmount: 99, paymentInterval: 'Monthly',
    checkout: { secure: true, collectInfo: true, requirePhone: false, guest: true, testimonials: false }, upsellId: '', offersEnabled: false, funnelUrl: '',
    version: 1, parentId: '', updatedAt: '', taxHandling: 'Calculate at checkout', paymentMethods: ['Visa', 'Mastercard', 'PayPal', 'Apple Pay', 'Google Pay'], paymentMethodsMode: 'all', allowedPaymentMethods: [],
    coupon: { enabled: false, code: '', type: 'Percentage', value: 20, limitUsage: false, usageLimit: 100, oncePerCustomer: true, geofenceOffer: false },
    discounts: [{ id: 'automatic-default', enabled: false, type: 'Fixed Amount', value: 10, appliesTo: 'All pricing options' }],
    accessRule: 'Immediately after payment', accessDate: '', dripDays: 7 };
}
export function productKind(type: string): ProductKind {
  const value = String(type || '').toLowerCase();
  if (['course', 'membership', 'course / membership', 'online course'].includes(value)) return 'course';
  if (['digital', 'digital product'].includes(value)) return 'digital';
  if (value === 'service') return 'service';
  if (value === 'subscription') return 'course';
  return 'digital';
}
export const kindLabels: Record<ProductKind, ProductType> = { course: 'Course', digital: 'Digital Product', service: 'Service', subscription: 'Course', bundle: 'Digital Product', physical: 'Digital Product' };
export function lessonData(lesson: string | Lesson, index = 0): Lesson {
  return typeof lesson === 'string' ? { id: `legacy-${index}`, title: lesson, kind: 'Video', duration: '', url: '' } : lesson;
}
// Keep independent live updates (for example learner progress) when an editor saves other fields.
export function mergeProductChanges(base: any, draft: any, latest: any): any {
  if (JSON.stringify(base) === JSON.stringify(draft)) return latest === undefined ? draft : latest;
  if (Array.isArray(base) && Array.isArray(draft) && Array.isArray(latest) && [...base, ...draft, ...latest].every(row => row && typeof row.id === 'string')) {
    const before = new Map(base.map(row => [row.id, row])), edited = new Map(draft.map(row => [row.id, row])), remote = new Map(latest.map(row => [row.id, row]));
    const result = draft.map(row => mergeProductChanges(before.get(row.id), row, remote.get(row.id)));
    for (const row of latest) if (!before.has(row.id) && !edited.has(row.id)) result.push(row);
    return result;
  }
  if (base && draft && latest && typeof draft === 'object' && !Array.isArray(draft)) {
    const result = { ...latest };
    for (const key of new Set([...Object.keys(base), ...Object.keys(draft)])) result[key] = mergeProductChanges(base[key], draft[key], latest[key]);
    return result;
  }
  return draft;
}
export function checkoutFieldList(config: CommerceConfig): CheckoutField[] {
  return config.customCheckoutFields ?? (config.checkoutFields || '').split(',').map(label => label.trim()).filter(Boolean).map((label, index) => ({ id: 'legacy-field-' + index, label, required: false }));
}
export function hydrateProduct(product: Product): Product {
  const rawType = typeof product.type === 'string' && product.type.trim() ? product.type : 'Digital Product';
  const rawPrice = typeof product.price === 'string' ? product.price : String(product.price ?? '');
  const type = kindLabels[productKind(rawType)];
  const defaults = defaultConfig(rawType as ProductType, rawPrice);
  const config = { ...defaults, ...product.config, automations: { ...defaults.automations, ...product.config?.automations } };
  config.assets = (Array.isArray(config.assets) ? config.assets : []).map((asset, index) => ({ ...asset, id: asset.id || asset.storageId || `legacy-asset-${index}` }));
  config.customCheckoutFields = checkoutFieldList(config);
  config.thankYouTemplate ??= config.thankYouUrl ? 'external' : 'confirmation';
  config.salesTemplate ??= config.salesUrl ? 'external' : 'hero';
  config.modules = (Array.isArray(config.modules) ? config.modules : []).map((module, index) => ({ ...module, id: module.id || `legacy-module-${index}`, lessons: (Array.isArray(module.lessons) ? module.lessons : []).map((lesson, lessonIndex) => lessonData(lesson, index * 1000 + lessonIndex)) }));
  const experience = { ...defaultExperience(), oneTimeAmount: config.billing === 'Payment plan' ? config.amount * config.installments : config.amount, installmentAmount: config.billing === 'Payment plan' ? config.amount : Math.round(config.amount / config.installments * 100) / 100, recurringAmount: config.billing === 'Subscription' ? config.amount : 29, planEnabled: config.billing === 'Payment plan', recurringEnabled: config.billing === 'Subscription', ...product.config?.experience, instructor: { ...defaultExperience().instructor, ...config.experience?.instructor }, checkout: { ...defaultExperience().checkout, ...config.experience?.checkout } };
  delete (experience as ProductExperience & { downsellId?: string }).downsellId;
  experience.coupon = { ...defaultExperience().coupon, ...product.config?.experience?.coupon };
  if (!product.config?.experience?.accessRule) experience.accessRule = config.delivery === 'After approval' ? 'After manual approval' : 'Immediately after payment';
  const normalizedStats: Array<[StatKind, string]> = Array.isArray(product.stats)
    ? product.stats.filter((entry): entry is [StatKind, string] => Array.isArray(entry) && entry.length >= 2)
    : [['sales', `${product.sales || '0'} sales`]];
  const normalizedStatus: 'Active' | 'Draft' = String(product.status || '').toLowerCase() === 'draft' ? 'Draft' : 'Active';
  const normalizedArt = typeof product.art === 'string' && product.art.trim()
    ? product.art
    : type === 'Course' ? 'course' : type === 'Service' ? 'service' : 'templates';
  return {
    ...product,
    ...reviewMetrics(product),
    type,
    tag: typeof product.tag === 'string' && product.tag.trim() ? product.tag : type,
    price: rawPrice,
    status: normalizedStatus,
    stats: normalizedStats,
    sales: typeof product.sales === 'string' ? product.sales : String(product.sales ?? '0'),
    revenue: typeof product.revenue === 'string' ? product.revenue : String(product.revenue ?? '0'),
    art: normalizedArt,
    description: typeof product.description === 'string' ? product.description : '',
    config: { ...config, experience },
  };
}
export function newProduct(): Product {
  return { id: '', name: '', type: 'Digital Product', price: '', stats: [['sales', '0 sales']], status: 'Draft', sales: '0', revenue: '€0', art: 'templates', tag: 'Digital Product', description: '', config: defaultConfig('Digital Product') };
}
export function formatPrice(config: CommerceConfig, format?: (amount: number, currency: string) => string) {
  // QA P12: some pricing screens only update experience.*Amount, which left the catalog showing 0.00.
  // Fall back to the price the selected billing option actually charges.
  const e = config.experience;
  const billed = config.billing === 'Subscription' ? e?.recurringAmount : config.billing === 'Payment plan' ? e?.installmentAmount : e?.oneTimeAmount;
  const rawVal = config.amount > 0 ? config.amount : Number(billed) > 0 ? Number(billed) : config.amount;
  const value = Number.isFinite(Number(rawVal)) ? Number(rawVal) : 0;
  const safeCurrency = /^[A-Z]{3}$/i.test(String(config.currency || '').trim()) ? String(config.currency).trim().toUpperCase() : 'USD';
  let amount: string;
  try {
    amount = format ? format(value, safeCurrency) : new Intl.NumberFormat('en-IE', { style: 'currency', currency: safeCurrency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value);
  } catch {
    amount = `${safeCurrency} ${value}`;
  }
  const freq = String(config.frequency || 'Monthly').toLowerCase().replace('monthly', 'month').replace('quarterly', 'quarter').replace('yearly', 'year');
  return `${amount}${config.billing === 'Subscription' ? ` / ${freq}` : config.billing === 'Payment plan' ? ` × ${config.installments || 3}` : ''}`;
}
export function validateProduct(product: Product, publish = false): string[] {
  const c = product.config ?? defaultConfig(product.type, product.price);
  const errors: string[] = [];
  const enabledPages = (c.staticPages || []).filter(page => page.enabled);
  if (enabledPages.some(page => !page.title.trim() || !page.body.trim() || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(page.slug))) errors.push('Static pages need a title, content and a valid URL slug.');
  if (new Set(enabledPages.map(page => page.slug)).size !== enabledPages.length) errors.push('Static page URL slugs must be unique.');
  if (!productTypes.includes(product.type as typeof productTypes[number])) errors.push('Choose Service, Digital Product or Course as the product type.');
  if (!product.name.trim()) errors.push('Enter a product name.');
  if (!Number.isFinite(c.amount) || c.amount < 0) errors.push('Price must be zero or greater.');
  if (c.billing === 'Payment plan' && (!Number.isInteger(c.installments) || c.installments < 2)) errors.push('Payment plans need at least two installments.');
  if (!Number.isInteger(c.trialDays) || c.trialDays < 0) errors.push('Trial days must be a whole number of zero or greater.');
  if (!Number.isFinite(c.taxRate) || c.taxRate < 0 || c.taxRate > 100) errors.push('Tax rate must be between 0 and 100.');
  for (const [label, value] of [['Download expiration', c.downloadExpiryHours], ['Buffer before', c.bufferBefore], ['Buffer after', c.bufferAfter], ['Cancellation notice', c.cancellationHours]] as const) if (value !== undefined && (!Number.isFinite(value) || value < 0)) errors.push(`${label} must be zero or greater.`);
  if (c.downloadExpiryHours !== undefined && (c.downloadExpiryHours < 1 || c.downloadExpiryHours > 720)) errors.push('Download expiration must be between 1 and 720 hours.');
  const kind = productKind(product.type);
  if (kind === 'subscription' && c.billing !== 'Subscription') errors.push('Subscription products require recurring billing.');
  if (kind === 'digital' && c.experience?.downloadLimitEnabled !== false && (!Number.isInteger(c.downloadLimit) || c.downloadLimit < 1)) errors.push('Download limit must be a positive whole number.');
  if (kind === 'digital' && c.access === 'Custom' && (!Number.isInteger(c.accessDays) || c.accessDays! < 1)) errors.push('Custom access duration must be a positive whole number of days.');
  const fields = checkoutFieldList(c);
  if (fields.some(field => !field.id || !field.label.trim()) || new Set(fields.map(field => field.id)).size !== fields.length) errors.push('Custom checkout fields need unique IDs and non-empty labels.');
  if (c.thankYouTemplate === 'external' && !c.thankYouUrl.trim()) errors.push('Enter a custom thank-you URL.');
  if (c.salesTemplate === 'external' && !c.salesUrl.trim()) errors.push('Enter a custom sales page URL.');
  const experience = c.experience;
  if (experience) {
    if (experience.upsellId === product.id && product.id) errors.push('Choose another product for the upsell.');
    if (experience.upsellDiscountEnabled && (!Number.isFinite(experience.upsellAmount) || experience.upsellAmount! < 0)) errors.push('Enter a valid upsell price.');
    if (experience.checkout.termsMode === 'custom' && !experience.checkout.termsUrl) errors.push('Enter a custom terms URL.');
    if (experience.checkout.privacyMode === 'custom' && !experience.checkout.privacyUrl) errors.push('Enter a custom privacy URL.');
    for (const [label, value] of [['Terms URL', experience.checkout.termsUrl], ['Privacy policy URL', experience.checkout.privacyUrl]]) if (value) { try { if (!['http:', 'https:'].includes(new URL(value).protocol)) throw new Error(); } catch { errors.push(`${label} must be a valid HTTP or HTTPS URL.`); } }
    if (experience.checkout.bumpEnabled && (!experience.checkout.bumpProductId || experience.checkout.bumpProductId === product.id)) errors.push('Choose another product for the order bump.');
    if (!Number.isFinite(experience.oneTimeAmount) || experience.oneTimeAmount < 0) errors.push('One-time price must be zero or greater.');
    if (!Number.isInteger(experience.studentLimit) || experience.studentLimit < 0) errors.push('Student limit must be a whole number of zero or greater.');
    if (experience.planEnabled && (!Number.isFinite(experience.installmentAmount) || experience.installmentAmount <= 0 || !Number.isInteger(c.installments) || c.installments < 2)) errors.push('Enabled payment plans require a positive amount and at least two installments.');
    if (experience.recurringEnabled && (!Number.isFinite(experience.recurringAmount) || experience.recurringAmount <= 0)) errors.push('Recurring offers require a positive subscription price.');
    if (experience.showComparePrice && (!Number.isFinite(experience.comparePrice) || experience.comparePrice <= (kind === 'subscription' ? experience.recurringAmount : experience.oneTimeAmount))) errors.push('Compare price must be higher than the selling price.');
    const coupon = experience.coupon;
    if (coupon?.enabled && !coupon.code.trim()) errors.push('Enter a discount code.');
    if (coupon?.enabled && coupon.limitUsage && (!Number.isInteger(coupon.usageLimit) || coupon.usageLimit < 1)) errors.push('Coupon usage limit must be a positive whole number.');
    for (const discount of [coupon, ...(experience.discounts ?? [])]) {
      if (discount?.enabled && (!Number.isFinite(discount.value) || discount.value <= 0 || discount.type === 'Percentage' && discount.value > 100)) errors.push('Enabled discounts require a positive value; percentages cannot exceed 100.');
    }
    if (experience.accessRule === 'After specific date' && (!experience.accessDate || !Number.isFinite(Date.parse(experience.accessDate)))) errors.push('Choose a valid product access date.');
    if (experience.accessRule === 'Drip content (scheduled release)' && (!Number.isInteger(experience.dripDays) || experience.dripDays < 1)) errors.push('Drip release interval must be a positive whole number of days.');
    if (experience.paymentMethodsMode === 'selected') {
      const hasPositivePrice =
        (Number.isFinite(c.amount) && c.amount > 0) ||
        (Number.isFinite(experience.oneTimeAmount) && experience.oneTimeAmount > 0) ||
        (experience.planEnabled && Number.isFinite(experience.installmentAmount) && experience.installmentAmount > 0) ||
        (experience.recurringEnabled && Number.isFinite(experience.recurringAmount) && experience.recurringAmount > 0);
      const hasAllowedMethod = Array.isArray(experience.allowedPaymentMethods) && experience.allowedPaymentMethods.some(id => String(id || '').trim().length > 0);
      if (hasPositivePrice && !hasAllowedMethod) {
        errors.push('Select at least one payment method for this product, or enable all workspace payment methods.');
      }
    }
  }
  for (const [label, url] of [['Booking link', c.bookingUrl], ['Community URL', c.communityUrl], ['Thank-you URL', c.thankYouUrl], ['Sales page URL', c.salesUrl], ['Sales video URL', c.salesVideoUrl], ['Welcome video URL', c.thankYouVideoUrl], ['Webhook URL', c.webhookUrl], ['Custom domain', c.customDomain ? `https://${c.customDomain}` : ''], ['Funnel URL', experience?.funnelUrl], ['Direct checkout URL', experience?.directCheckoutUrl], ...Object.entries(experience?.instructorSocials ?? {}).map(([network, url]) => [`${network} URL`, url]), ...c.assets.map(asset => ['Asset URL', asset.url]), ...c.modules.flatMap(module => module.lessons.map(lesson => ['Lesson resource URL', lessonData(lesson).url]))]) {
    if (url) {
      try { const parsed = new URL(url); if (!['https:', 'http:'].includes(parsed.protocol)) throw new Error(); }
      catch { errors.push(`${label} must be a valid https:// or http:// URL.`); }
    }
  }
  if (c.customDomain && !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(c.customDomain)) errors.push('Enter a domain name without a protocol or path.');
  for (const student of c.students ?? []) { if (!student.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(student.email) || !Number.isFinite(student.progress) || student.progress < 0 || student.progress > 100) errors.push('Students need a name, valid email and progress between 0 and 100.'); }
  if (publish) {
    if (kind === 'digital' && c.assets.some(asset => asset.uploadError)) errors.push('Resolve failed digital file uploads before publishing.');
    if (c.assets.some(asset => asset.storageId?.startsWith('local-')) || c.modules.some(module => module.lessons.some(lesson => lessonData(lesson).storageId?.startsWith('local-')))) errors.push('Upload local attachments to cloud storage or replace them with delivery URLs before publishing.');
    // Full description is optional (QA P15/P23): the short description and title are enough to publish.
    if (kind === 'service' && !c.bookingUrl.trim() && !c.fulfillment.trim()) errors.push('Add a booking link or service fulfillment instructions.');
    if (kind === 'service' && (!Number.isFinite(c.duration) || c.duration <= 0)) errors.push('Service duration must be greater than zero.');
    if (kind === 'digital' && (!c.assets.length || c.assets.some(a => !a.name.trim() || (!a.url.trim() && !a.storageId)))) errors.push('Add at least one named digital asset with a delivery URL or uploaded file.');
    if (kind === 'digital' && c.assets.some(a => /^(blob:|data:)/i.test(a.url))) errors.push('Replace temporary asset links with a cloud upload or secure delivery URL.');
    if (kind === 'course' && !c.communityUrl && (!c.modules.length || c.modules.some(m => !m.title.trim() || !m.lessons.length || m.lessons.some(l => !lessonData(l).title.trim())))) errors.push('Add a community URL or modules with named lessons.');
    if (kind === 'course') c.modules.forEach((module, i) => module.lessons.forEach((value, j) => {
      const lesson = lessonData(value, i * 1000 + j), prefix = `Lesson ${i + 1}.${j + 1}: `;
      if (!lesson.title.trim()) errors.push(prefix + 'Enter a lesson title.');
      if (lesson.storageId?.startsWith('local-')) errors.push(prefix + 'Replace the browser attachment with a cloud upload or resource URL.');
      else if (!lesson.url.trim() && !lesson.storageId) errors.push(prefix + 'Add a resource URL or upload a file.');
    }));
    if (kind === 'bundle' && c.components.length < 2) errors.push('Choose at least two products for your bundle.');
  }
  return errors;
}
