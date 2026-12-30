// GOS billing engine — plans, subscriptions, wallets and an append-only credit ledger.
//
// Hierarchy:  SUPER ADMIN ("platform")  ──sells plans/add-ons──►  ADMIN  ──sells plans/add-ons──►  USER
//
// Rules implemented here (single source of truth for the Cloud Function and the demo adapter):
// • The Super Admin owns the AI / communication providers. Credits represent that usage.
// • The platform has an unlimited credit supply. Admin credits come from Super Admin plans/add-ons.
// • Credits an Admin gives to a User (plan, trial, add-on or manual transfer) are DEDUCTED from the
//   Admin wallet. Insufficient Admin balance blocks the grant.
// • Credits are granted per monthly credit cycle and DO NOT roll over: leftovers expire at cycle end.
// • Billing types: monthly, annual, fixed duration (N days) and lifetime.
// • Every balance change writes an immutable ledger entry. The frontend never computes balances.
//
// The engine is storage-agnostic. A `base` store must implement:
//   get(path) → Promise<object|undefined>
//   query(collection, field, value) → Promise<object[]>
//   id() → string
//   commit(writes: [path, data][]) → void | Promise<void>
// Writes are buffered and committed only if the whole operation succeeds (transaction semantics).

import { agencyBillingOwnerId, isAgencyBillingOwner } from './agency-billing.js';
import { CREDIT_ACTIONS, MAX_CREDIT_WEIGHT, creditActions, creditBucket, creditRule, creditSettingsPath } from './credit-actions.js';

export const PLATFORM = 'platform';
// Plan capabilities (entitlements a plan can unlock). 'ai' is a capability only — never a billable channel.
export const CHANNEL_IDS = ['ai', 'whatsapp', 'messenger', 'instagram', 'email', 'sms'];
export const AI_CAPABILITIES = ['ai'];
// External carrier channels whose provider costs are charged to the Communication Wallet.
export const COMMUNICATION_CHANNELS = ['whatsapp', 'messenger', 'instagram', 'email', 'sms', 'webchat'];
export const WALLET_CURRENCY = 'EUR';
export const DEFAULT_AUTO_RECHARGE_MAX_PER_DAY = 5;
export const DEFAULT_AUTO_RECHARGE_MAX_MONTHLY_AMOUNT = 100;
export const MAX_AUTO_RECHARGE_DAILY_COUNT = 50;
export const MAX_AUTO_RECHARGE_MONTHLY_CAP = 10000;
export const round4 = value => Math.round(Number(value) * 10000) / 10000;
export const EXCHANGE_RATES = {
  USD: 1, EUR: 0.897, EGP: 54.03, GBP: 0.748, AED: 3.6725, SAR: 3.75,
  KWD: 0.31, QAR: 3.64, BHD: 0.376, OMR: 0.3845, JOD: 0.709, MAD: 9.76, TND: 2.988,
};
export function convertMoney(value, fromCurrency = 'USD', toCurrency = WALLET_CURRENCY) {
  const num = Number(value) || 0;
  if (num <= 0 || fromCurrency === toCurrency) return Math.round(num * 100) / 100;
  const fromRate = EXCHANGE_RATES[fromCurrency] || 1;
  const toRate = EXCHANGE_RATES[toCurrency] || 1;
  return Math.round(((num / fromRate) * toRate) * 100) / 100;
}
/**
 * Communication Wallet (pay-as-you-go) — independent from plan credits in `billingWallets`.
 * `balance` is money in `currency`; `held` is reserved for sends awaiting carrier confirmation.
 */
export function newCommunicationWallet(uid, role, providerId, now, currency = WALLET_CURRENCY) {
  return {
    id: uid, ownerId: uid, role, providerId, currency, balance: 0, held: 0, lifetimeTopup: 0, lifetimeSpent: 0,
    lowBalanceThreshold: 0, lowBalance: false, autoRenew: false,
    autoRecharge: { enabled: false, below: '', amount: '', method: '' },
    creditAutoRecharge: { enabled: false, belowCredits: 100, addCredits: 500 },
    createdAt: now, updatedAt: now,
  };
}
export const BILLING_TYPES = ['monthly', 'annual', 'fixed', 'lifetime'];
export const PLAN_KINDS = ['plan', 'trial', 'addon'];
export const ADDON_TYPES = ['credits', 'seats', 'tool'];
export const CURRENCIES = ['USD', 'EGP', 'SAR', 'AED', 'EUR'];
export const TOOL_IDS = ['ai-copilot', 'funnel-builder', 'crm-pipeline', 'unified-inbox', 'booking-engine', 'products-payments', 'custom-domains', 'webhooks-api', 'ai-followup', 'email-sms', 'analytics-bi', 'client-portal', 'ai-sales-agent'];
// Added after subscriptions were sold, so an admin's saved plan may not list them yet.
// Admins may still offer them to clients; the switches in Tools decide who can use them.
export const LATE_TOOL_IDS = ['ai-sales-agent'];
export const DEFAULT_TRIAL = { admin: { days: 90, credits: 1000 }, user: { days: 14, credits: 100 } };
export const PHOENIX_PACKAGE_CREDITS = { low_ticket: 500, gold: 1000, diamond: 1500, vip: 2000 };
function resolvePhoenixPackage(ticketType, rawPackage) {
  if (ticketType === 'low_ticket') return { packageTier: 'low_ticket', highTicketPackage: null };
  const clean = typeof rawPackage === 'string' ? rawPackage.trim().toLowerCase() : '';
  const highTicketPackage = ['gold', 'diamond', 'vip'].includes(clean) ? clean : 'gold';
  return { packageTier: highTicketPackage, highTicketPackage };
}
function resolvePhoenixPackageCredits(ticketType, rawPackage, configuredTrial = null) {
  const { packageTier } = resolvePhoenixPackage(ticketType, rawPackage);
  const override = configuredTrial?.phoenixPackageCredits?.[packageTier];
  if (Number.isInteger(override) && override >= 0) return override;
  return PHOENIX_PACKAGE_CREDITS[packageTier] ?? PHOENIX_PACKAGE_CREDITS.gold;
}
export const DEFAULT_BILLING_SETTINGS = {
  providerId: '',
  addonMode: 'both',
  unitRate: {
    creditsPerUnit: 100,
    pricePerUnit: 5,
    currency: 'USD',
    minUnits: 1,
    maxUnits: 100,
  },
};

export class BillingError extends Error {
  constructor(code, message, details) { super(message); this.name = 'BillingError'; this.code = code; this.details = details; }
}
const fail = (code, message, details) => { throw new BillingError(code, message, details); };

// ───────────────────────── dates ─────────────────────────
export function addDays(start, days) { return new Date(new Date(start).getTime() + days * 86400000).toISOString(); }
export function addMonths(start, months) {
  const d = new Date(start), day = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString();
}
export function periodEndFor(plan, start) {
  if (plan.kind === 'trial') return addDays(start, plan.durationDays);
  if (plan.billingType === 'monthly') return addMonths(start, 1);
  if (plan.billingType === 'annual') return addMonths(start, 12);
  if (plan.billingType === 'fixed') return addDays(start, plan.durationDays);
  return null; // lifetime
}
export function cycleEndFrom(start, periodEnd) { const end = addMonths(start, 1); return periodEnd && end > periodEnd ? periodEnd : end; }

// ───────────────────────── status helpers ─────────────────────────
export function effectiveStatus(sub, now = new Date().toISOString()) {
  if (!sub) return 'none';
  if (sub.status === 'cancelled' || sub.status === 'expired') return sub.status;
  if (sub.currentPeriodEnd && sub.currentPeriodEnd <= now) return 'expired';
  return sub.status;
}
export const isLive = (sub, now) => ['active', 'trialing'].includes(effectiveStatus(sub, now));
export function entitledTools(sub, now) {
  if (!isLive(sub, now)) return [];
  const list = [...new Set([...(sub.plan?.tools ?? []), ...(sub.extraTools ?? [])])];
  if (list.includes('unified-inbox') && !list.includes('inbox')) list.push('inbox');
  if (list.includes('inbox') && !list.includes('unified-inbox')) list.push('unified-inbox');
  return list;
}
/** The tools an admin with this subscription may include in the plans they sell. */
export function offerableTools(sub, now) {
  const tools = entitledTools(sub, now);
  return tools.length ? [...new Set([...tools, ...LATE_TOOL_IDS])] : tools;
}
export function planSnapshot(plan) {
  const aiCredits = plan.aiCredits ?? plan.credits ?? 0;
  return {
    id: plan.id,
    kind: plan.kind,
    name: plan.name,
    billingType: plan.billingType,
    durationDays: plan.durationDays ?? null,
    price: plan.price,
    currency: plan.currency,
    credits: aiCredits,
    aiCredits,
    emailCredits: plan.emailCredits ?? 0,
    tools: plan.tools ?? [],
    channels: plan.channels ?? [],
    limits: plan.limits ?? {},
    ...(Array.isArray(plan.allowedAdminTabs) ? { allowedAdminTabs: plan.allowedAdminTabs } : {}),
    ...(plan.targetAccountType ? { targetAccountType: plan.targetAccountType } : {}),
    ...(plan.businessSetupPackage ? { businessSetupPackage: true } : {}),
    ...(plan.officialPlanKey ? { officialPlanKey: plan.officialPlanKey } : {}),
  };
}

// Canonical reseller Admin dashboard tabs (excludes platform-owner-only `admin-center` and `affiliates`).
export const RESELLER_ADMIN_SETTINGS_TAB_IDS = [
  'admin-settings:workspace',
  'admin-settings:security',
  'admin-settings:integrations',
  'admin-settings:domains',
  'admin-settings:transactions',
  'admin-settings:events',
];

export const RESELLER_ADMIN_TAB_IDS = [
  'dashboard',
  'tools',
  'users',
  'business-assets',
  'plans',
  'conversations',
  'analytics',
  'support',
  'settings',
  ...RESELLER_ADMIN_SETTINGS_TAB_IDS,
];

const RESELLER_ADMIN_TAB_SET = new Set(RESELLER_ADMIN_TAB_IDS);

export function sanitizeResellerAdminTabs(raw) {
  if (!Array.isArray(raw)) return [...RESELLER_ADMIN_TAB_IDS];
  if (raw.includes('*')) return [...RESELLER_ADMIN_TAB_IDS];
  const set = new Set(
    raw.filter(id => typeof id === 'string' && RESELLER_ADMIN_TAB_SET.has(id)),
  );
  const hasGranularSettings = RESELLER_ADMIN_SETTINGS_TAB_IDS.some(id => set.has(id));
  if (hasGranularSettings) {
    set.add('settings');
  } else if (set.has('settings')) {
    for (const sid of RESELLER_ADMIN_SETTINGS_TAB_IDS) set.add(sid);
  }
  if (set.size === 0) set.add('dashboard');
  return RESELLER_ADMIN_TAB_IDS.filter(id => set.has(id));
}

// ───────────────────────── validation ─────────────────────────
function text(value, max, label, required = false) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') fail('invalid-argument', `Invalid ${label}.`);
  const clean = value.trim();
  if (clean.length > max) fail('invalid-argument', `${label} must be ${max} characters or fewer.`);
  if (required && !clean) fail('invalid-argument', `${label} is required.`);
  return clean;
}
function int(value, label, min = 0, max = 100000000) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) fail('invalid-argument', `${label} must be a whole number between ${min} and ${max}.`);
  return n;
}
function amount(value, label) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 10000000) fail('invalid-argument', `${label} must be a valid non-negative amount.`);
  return Math.round(n * 100) / 100;
}
const pair = (value, max, label, required = false) => {
  const en = text(value?.en, max, `${label} (English)`, required);
  return { en, ar: text(value?.ar, max, `${label} (Arabic)`) || en };
};
const lines = (value, label) => (Array.isArray(value) ? value : []).slice(0, 20).map(item => text(item, 160, label)).filter(Boolean);

export function normalizePlan(input, { ownerId, allowedTools = null, existing = null, id, now }) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('invalid-argument', 'Provide plan details.');
  const kind = PLAN_KINDS.includes(input.kind) ? input.kind : fail('invalid-argument', 'Invalid plan type.');
  const audience = ownerId === PLATFORM ? 'admin' : 'user';
  const name = pair(input.name, 80, 'Plan name', true);
  const features = { en: lines(input.features?.en, 'Feature'), ar: lines(input.features?.ar, 'Feature') };
  const price = kind === 'trial' ? 0 : amount(input.price, 'Price');
  const rawTargetType = input.targetAccountType ?? existing?.targetAccountType ?? null;
  const targetAccountType = ['USER', 'ADMIN', 'AFFILIATE'].includes(rawTargetType) ? rawTargetType : null;
  const isFreeJoin = Boolean(input.isFreeJoin ?? existing?.isFreeJoin ?? (targetAccountType === 'AFFILIATE'));
  const allowFreePlanPrice = isFreeJoin || targetAccountType === 'AFFILIATE';
  if (kind === 'plan') {
    name.ar = text(input.name?.ar, 80, 'Plan name (Arabic)', true);
    if (price <= 0 && !allowFreePlanPrice) fail('invalid-argument', 'Price is required and must be greater than zero.');
    if (!features.en.length) fail('invalid-argument', 'Add at least one English feature.');
    if (!features.ar.length) fail('invalid-argument', 'Add at least one Arabic feature.');
  }
  // Platform plans govern quotas and channels. Keep the legacy tool entitlement
  // field populated so admins can continue offering client tool permissions.
  const mapTool = tool => (tool === 'inbox' ? 'unified-inbox' : tool);
  const tools = ownerId === PLATFORM
    ? (Array.isArray(input.tools) && input.tools.length ? [...new Set(input.tools.map(mapTool).filter(tool => TOOL_IDS.includes(tool)))] : [...TOOL_IDS])
    : [...new Set((Array.isArray(input.tools) ? input.tools : []).map(mapTool).filter(tool => TOOL_IDS.includes(tool)))];
  const billingType = kind === 'plan' ? (BILLING_TYPES.includes(input.billingType) ? input.billingType : fail('invalid-argument', 'Choose a billing type.')) : kind === 'trial' ? 'fixed' : 'once';
  const isResellerAdminPlan = targetAccountType === 'ADMIN';
  const allowedAdminTabs =
    kind === 'plan' && isResellerAdminPlan
      ? sanitizeResellerAdminTabs(input.allowedAdminTabs ?? existing?.allowedAdminTabs)
      : undefined;
  if (kind === 'plan' && !tools.length && targetAccountType !== 'AFFILIATE' && !isResellerAdminPlan) fail('invalid-argument', 'Total assets: 0. Select at least one tool before saving.');
  if (kind === 'plan' && isResellerAdminPlan && (!allowedAdminTabs || !allowedAdminTabs.length)) {
    fail('invalid-argument', 'Select at least one Admin dashboard tab before saving.');
  }
  const durationDays = kind === 'trial' ? int(input.durationDays, 'Trial duration (days)', 1, 365) : billingType === 'fixed' ? int(input.durationDays, 'Duration (days)', 1, 3650) : null;
  const addonType = kind === 'addon' ? (ADDON_TYPES.includes(input.addonType) ? input.addonType : fail('invalid-argument', 'Choose an add-on type.')) : null;
  const credits = int(input.aiCredits ?? input.credits ?? existing?.aiCredits ?? existing?.credits ?? 0, 'AI credits', 0, 10000000);
  const emailCredits = int(input.emailCredits ?? existing?.emailCredits ?? 0, 'Email credits', 0, 10000000);
  if (addonType === 'credits' && credits + emailCredits < 1) fail('invalid-argument', 'A credit pack must include at least 1 credit.');
  const addonSeats = addonType === 'seats' ? int(input.addonSeats, 'Extra seats', 1, 1000) : null;
  const addonTool = addonType === 'tool' ? (TOOL_IDS.includes(input.addonTool) ? input.addonTool : fail('invalid-argument', 'Choose the tool this add-on unlocks.')) : null;
  const requested = addonTool ? [...tools, addonTool] : tools;
  if (allowedTools) {
    const blocked = requested.filter(tool => !allowedTools.includes(tool));
    if (blocked.length) fail('failed-precondition', 'Some selected tools are not included in your platform subscription. Upgrade your plan to offer them.');
  }
  const officialPlanKey = input.officialPlanKey ?? existing?.officialPlanKey ?? null;
  const compareAtPriceRaw = input.compareAtPrice !== undefined ? input.compareAtPrice : existing?.compareAtPrice;
  const compareAtPrice = compareAtPriceRaw === null || compareAtPriceRaw === undefined || compareAtPriceRaw === '' ? null : amount(compareAtPriceRaw, 'Compare at price');
  const trialDaysRaw = input.trialDays !== undefined ? input.trialDays : existing?.trialDays;
  const trialDays = trialDaysRaw === null || trialDaysRaw === undefined || trialDaysRaw === '' ? null : int(trialDaysRaw, 'Trial days', 0, 365);
  const businessSetupPackage = Boolean(input.businessSetupPackage ?? existing?.businessSetupPackage ?? false);
  const subAccountTiers = Array.isArray(input.subAccountTiers)
    ? input.subAccountTiers
    : Array.isArray(existing?.subAccountTiers)
      ? existing.subAccountTiers
      : undefined;
  const rawCommissionCopy = input.affiliateCommissionCopy !== undefined ? input.affiliateCommissionCopy : existing?.affiliateCommissionCopy;
  let affiliateCommissionCopy;
  if (rawCommissionCopy && typeof rawCommissionCopy === 'object') {
    const rawMax = Number(rawCommissionCopy.maxRatePercent);
    const maxRatePercent = Number.isFinite(rawMax) && rawMax >= 0 && rawMax <= 100
      ? Math.round(rawMax * 100) / 100
      : 25;
    affiliateCommissionCopy = {
      maxRatePercent,
      type: rawCommissionCopy.type === 'first_payment' ? 'first_payment' : 'recurring',
    };
  }
  const rawCommissionMode = input.defaultCommissionMode ?? existing?.defaultCommissionMode;
  const defaultCommissionMode =
    targetAccountType === 'AFFILIATE'
      ? rawCommissionMode === 'custom'
        ? 'custom'
        : 'inherit'
      : undefined;
  const rawDefaultRate =
    input.defaultCommissionRate !== undefined
      ? input.defaultCommissionRate
      : existing?.defaultCommissionRate;
  let defaultCommissionRate;
  if (targetAccountType === 'AFFILIATE') {
    if (defaultCommissionMode === 'custom') {
      const parsedRate = Number(rawDefaultRate);
      if (!Number.isFinite(parsedRate) || parsedRate < 0 || parsedRate > 100) {
        fail('invalid-argument', 'Default commission percentage must be between 0 and 100.');
      }
      defaultCommissionRate = Math.round(parsedRate * 100) / 100;
    } else {
      defaultCommissionRate = null;
    }
  }
  const rawDefaultType = input.defaultCommissionType ?? existing?.defaultCommissionType;
  const defaultCommissionType =
    targetAccountType === 'AFFILIATE'
      ? rawDefaultType === 'first_payment'
        ? 'first_payment'
        : 'recurring'
      : undefined;
  return {
    id, ownerId, audience: targetAccountType === 'ADMIN' ? 'admin' : audience, kind,
    name,
    description: pair(input.description, 300, 'Description'),
    badge: pair(input.badge, 30, 'Badge'),
    cta: pair(input.cta, 40, 'Button text'),
    features,
    price,
    currency: CURRENCIES.includes(input.currency) ? input.currency : 'USD',
    billingType, durationDays, credits, aiCredits: credits, emailCredits,
    tools: kind === 'addon' ? [] : tools,
    channels: ownerId === PLATFORM ? [...new Set((Array.isArray(input.channels) ? input.channels : existing?.channels ?? []).filter(channel => CHANNEL_IDS.includes(channel)))] : [],
    limits: kind === 'addon' ? {} : { clients: (audience === 'admin' || targetAccountType === 'ADMIN') ? int(input.limits?.clients ?? 0, 'Client limit', 0, 100000) : 0, seats: int(input.limits?.seats ?? 1, 'Team seats', 0, 10000) },
    addonType, addonSeats, addonTool,
    visible: input.visible !== false,
    enabled: kind === 'trial' ? input.enabled !== false : true,
    sortOrder: int(input.sortOrder ?? 0, 'Sort order', 0, 10000),
    status: 'active',
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    revision: (existing?.revision ?? 0) + 1,
    ...(officialPlanKey ? { officialPlanKey } : {}),
    ...(compareAtPrice !== null ? { compareAtPrice } : {}),
    ...(trialDays !== null ? { trialDays } : {}),
    ...(targetAccountType ? { targetAccountType } : {}),
    ...(allowedAdminTabs ? { allowedAdminTabs } : {}),
    ...(isFreeJoin ? { isFreeJoin: true } : {}),
    ...(businessSetupPackage ? { businessSetupPackage: true } : {}),
    ...(subAccountTiers ? { subAccountTiers } : {}),
    ...(affiliateCommissionCopy ? { affiliateCommissionCopy } : {}),
    ...(defaultCommissionMode !== undefined ? { defaultCommissionMode } : {}),
    ...(defaultCommissionRate !== undefined ? { defaultCommissionRate } : {}),
    ...(defaultCommissionType !== undefined ? { defaultCommissionType } : {}),
  };
}

// ───────────────────────── coupons ─────────────────────────
// A coupon belongs to a provider (the platform or an Admin) and can only be redeemed by that
// provider's own customers. Discounts reduce what the customer pays; a credit bonus adds value on top
// (wallet top-ups: extra wallet money; plans/add-ons: extra plan credits).
export const COUPON_TYPES = ['percent', 'fixed', 'credit_bonus'];
export const COUPON_SCOPES = ['wallet_topup', 'plan', 'addon'];
export const normalizeCouponCode = value => (typeof value === 'string' ? value.trim().toUpperCase() : '');
const COUPON_CODE = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;
export const couponDocId = (ownerId, code) => `${ownerId}__${code}`;
const round2 = value => Math.round(Number(value) * 100) / 100;
function isoOrNull(value, label) {
  if (value === undefined || value === null || value === '') return null;
  const date = new Date(value);
  if (typeof value !== 'string' || Number.isNaN(date.getTime())) fail('invalid-argument', `Provide a valid ${label}.`);
  return date.toISOString();
}

export function normalizeCoupon(input, { ownerId, existing = null, now }) {
  const code = existing?.code ?? normalizeCouponCode(input?.code);
  if (!COUPON_CODE.test(code)) fail('invalid-argument', 'Coupon codes use 3–32 letters, numbers, dashes or underscores.');
  const type = COUPON_TYPES.includes(input?.type) ? input.type : fail('invalid-argument', 'Choose a coupon type.');
  const value = round2(input?.value);
  if (!Number.isFinite(value) || value <= 0) fail('invalid-argument', 'Coupon value must be greater than zero.');
  if (type === 'percent' && value > 100) fail('invalid-argument', 'A percentage discount cannot exceed 100%.');
  if (value > 10000000) fail('invalid-argument', 'Coupon value is too large.');
  const appliesTo = [...new Set((Array.isArray(input?.appliesTo) ? input.appliesTo : []).filter(scope => COUPON_SCOPES.includes(scope)))];
  if (!appliesTo.length) fail('invalid-argument', 'Choose where the coupon can be redeemed.');
  const currency = type === 'percent' ? null : CURRENCIES.includes(input?.currency) ? input.currency : type === 'credit_bonus' ? WALLET_CURRENCY : fail('invalid-argument', 'Choose the coupon currency.');
  const startsAt = isoOrNull(input?.startsAt, 'start date');
  const expiresAt = isoOrNull(input?.expiresAt, 'expiry date');
  if (startsAt && expiresAt && expiresAt <= startsAt) fail('invalid-argument', 'The expiry date must be after the start date.');
  return {
    id: couponDocId(ownerId, code), ownerId, code, type, value, currency, appliesTo,
    description: text(input?.description, 200, 'Description'),
    minAmount: amount(input?.minAmount ?? 0, 'Minimum amount'),
    startsAt, expiresAt,
    maxRedemptions: int(input?.maxRedemptions ?? 0, 'Total redemptions limit', 0, 1000000),
    perUserLimit: int(input?.perUserLimit ?? 1, 'Per-customer limit', 0, 1000),
    redemptions: existing?.redemptions ?? 0,
    active: input?.active !== false,
    status: 'active',
    createdBy: existing?.createdBy ?? null,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}

/**
 * Price effect of a coupon on an order. `subtotal` is the list price in `currency`.
 * Returns what the customer pays and the bonus granted; the coupon must already be eligible.
 * Bonuses are wallet money for `wallet_topup` and whole plan credits for plans/add-ons.
 */
export function couponEffect(coupon, subtotal, currency, context = 'wallet_topup') {
  const base = round2(subtotal);
  const needsCurrency = coupon.type === 'fixed' || (coupon.type === 'credit_bonus' && context === 'wallet_topup');
  if (needsCurrency && coupon.currency && coupon.currency !== currency) fail('failed-precondition', `This coupon is valid for ${coupon.currency} orders only.`);
  const discount = coupon.type === 'percent' ? Math.min(base, round2(base * coupon.value / 100)) : coupon.type === 'fixed' ? Math.min(base, coupon.value) : 0;
  const bonus = coupon.type !== 'credit_bonus' ? 0 : context === 'wallet_topup' ? coupon.value : Math.round(coupon.value);
  return { subtotal: base, discount: round2(discount), bonus, payable: round2(base - discount) };
}

// ───────────────────────── wallet analytics ─────────────────────────
export function buildWalletAnalytics(rows = [], wallets = [], { now = new Date().toISOString(), days = 30 } = {}) {
  const cutoff = new Date(new Date(now).getTime() - days * 86400000).toISOString();
  const validRows = rows.filter(r => r && r.status !== 'failed');
  const recentRows = validRows.filter(r => (r.created_at || '') >= cutoff);

  let total_customer_charge = 0;
  let total_provider_cost = 0;
  let total_margin = 0;
  let total_topups = 0;
  let total_messages = 0;

  const channelMap = new Map();
  COMMUNICATION_CHANNELS.forEach(ch => {
    channelMap.set(ch, { channel: ch, count: 0, customer_charge: 0, provider_cost: 0, margin: 0 });
  });

  const accountMap = new Map();
  wallets.forEach(w => {
    if (w && w.id) {
      accountMap.set(w.id, {
        id: w.id,
        role: w.role || 'USER',
        currency: w.currency || WALLET_CURRENCY,
        balance: round4(w.balance || 0),
        held: round4(w.held || 0),
        lifetimeTopup: round4(w.lifetimeTopup || 0),
        lifetimeSpent: round4(w.lifetimeSpent || 0),
        total_spend: 0,
        provider_cost: 0,
        margin: 0,
        messages_count: 0,
        last_active: w.updatedAt || w.createdAt || null,
      });
    }
  });

  const dailyMap = new Map();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(new Date(now).getTime() - i * 86400000).toISOString().slice(0, 10);
    dailyMap.set(d, { date: d, customer_charge: 0, provider_cost: 0, margin: 0, count: 0, topups: 0 });
  }

  for (const row of recentRows) {
    const day = (row.created_at || '').slice(0, 10);
    const isTopup = row.usage_type === 'wallet_topup' && (row.amount > 0);
    if (isTopup) {
      total_topups = round4(total_topups + (row.amount || 0));
      if (dailyMap.has(day)) {
        dailyMap.get(day).topups = round4(dailyMap.get(day).topups + (row.amount || 0));
      }
    }

    const isUsage = row.channel || (row.customer_charge > 0 || row.provider_cost > 0);
    if (isUsage) {
      const charge = round4(row.customer_charge || 0);
      const cost = round4(row.provider_cost || 0);
      const margin = round4(row.margin !== undefined ? row.margin : (charge - cost));
      const qty = Number(row.quantity) || 1;

      total_customer_charge = round4(total_customer_charge + charge);
      total_provider_cost = round4(total_provider_cost + cost);
      total_margin = round4(total_margin + margin);
      total_messages += qty;

      if (row.channel) {
        if (!channelMap.has(row.channel)) {
          channelMap.set(row.channel, { channel: row.channel, count: 0, customer_charge: 0, provider_cost: 0, margin: 0 });
        }
        const chStats = channelMap.get(row.channel);
        chStats.count += qty;
        chStats.customer_charge = round4(chStats.customer_charge + charge);
        chStats.provider_cost = round4(chStats.provider_cost + cost);
        chStats.margin = round4(chStats.margin + margin);
      }

      if (dailyMap.has(day)) {
        const dEntry = dailyMap.get(day);
        dEntry.customer_charge = round4(dEntry.customer_charge + charge);
        dEntry.provider_cost = round4(dEntry.provider_cost + cost);
        dEntry.margin = round4(dEntry.margin + margin);
        dEntry.count += qty;
      }
    }

    const subId = row.subscriber_id || row.wallet_id;
    if (subId) {
      if (!accountMap.has(subId)) {
        accountMap.set(subId, {
          id: subId,
          role: 'USER',
          currency: row.currency || WALLET_CURRENCY,
          balance: round4(row.balance_after || 0),
          held: 0,
          total_spend: 0,
          provider_cost: 0,
          margin: 0,
          messages_count: 0,
          last_active: row.created_at,
        });
      }
      const acc = accountMap.get(subId);
      if (isUsage) {
        acc.total_spend = round4(acc.total_spend + (row.customer_charge || 0));
        acc.provider_cost = round4(acc.provider_cost + (row.provider_cost || 0));
        acc.margin = round4(acc.margin + (row.margin !== undefined ? row.margin : ((row.customer_charge || 0) - (row.provider_cost || 0))));
        acc.messages_count += Number(row.quantity) || 1;
      }
      if (!acc.last_active || acc.last_active < row.created_at) {
        acc.last_active = row.created_at;
      }
    }
  }

  const by_channel = [...channelMap.values()]
    .map(ch => ({
      ...ch,
      percentage: total_customer_charge > 0 ? Math.round((ch.customer_charge / total_customer_charge) * 100) : 0,
      margin_percentage: ch.customer_charge > 0 ? Math.round((ch.margin / ch.customer_charge) * 100) : 0,
    }))
    .sort((a, b) => b.customer_charge - a.customer_charge);

  const accounts = [...accountMap.values()]
    .sort((a, b) => (b.total_spend - a.total_spend) || (b.balance - a.balance));

  const total_wallet_balance = round4(wallets.reduce((s, w) => s + (w.balance || 0), 0));
  const total_wallet_held = round4(wallets.reduce((s, w) => s + (w.held || 0), 0));

  const summary = {
    period_days: days,
    total_customer_charge,
    total_provider_cost,
    total_margin,
    margin_percentage: total_customer_charge > 0 ? Math.round((total_margin / total_customer_charge) * 1000) / 10 : 0,
    total_topups,
    total_messages,
    total_wallet_balance,
    total_wallet_held,
    active_accounts_count: accounts.filter(a => a.total_spend > 0 || a.balance > 0).length,
    total_accounts_count: accounts.length,
  };

  const entries = validRows
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, 150)
    .map(r => ({
      id: r.id,
      created_at: r.created_at,
      subscriber_id: r.subscriber_id || r.wallet_id,
      tenant_id: r.tenant_id,
      channel: r.channel || null,
      usage_type: r.usage_type,
      description: r.description || '',
      status: r.status,
      amount: r.amount || 0,
      quantity: r.quantity || 0,
      customer_charge: r.customer_charge || 0,
      provider_cost: r.provider_cost || 0,
      margin: r.margin || 0,
      currency: r.currency || WALLET_CURRENCY,
      balance_after: r.balance_after ?? null,
    }));

  return {
    summary,
    by_channel,
    daily_trend: [...dailyMap.values()],
    accounts,
    entries,
  };
}

// ───────────────────────── buffered store ─────────────────────────
function buffered(base) {
  const cache = new Map(), writes = new Map();
  return {
    async get(path) {
      if (writes.has(path)) return structuredClone(writes.get(path));
      if (!cache.has(path)) cache.set(path, (await base.get(path)) ?? null);
      const value = cache.get(path);
      return value ? structuredClone(value) : undefined;
    },
    async query(collection, field, value) {
      const rows = new Map((await base.query(collection, field, value)).map(row => [row.id, row]));
      for (const [path, data] of writes) {
        const [col, id] = path.split('/');
        if (col !== collection || path.split('/').length !== 2) continue;
        if (data[field] === value) rows.set(id, { ...data, id }); else rows.delete(id);
      }
      return [...rows.values()].map(row => structuredClone(row));
    },
    /** Whole-collection read (newest first when `orderBy` is given). Optional on the base store. */
    async list(collection, options = {}) {
      const rows = new Map(((typeof base.list === 'function' ? await base.list(collection, options) : null) ?? []).map(row => [row.id, row]));
      for (const [path, data] of writes) {
        const [col, id] = path.split('/');
        if (col === collection && path.split('/').length === 2) rows.set(id, { ...data, id });
      }
      return [...rows.values()].map(row => structuredClone(row));
    },
    set(path, data) { writes.set(path, structuredClone(data)); },
    id: () => base.id(),
    flush: () => base.commit([...writes.entries()]),
  };
}

// ───────────────────────── engine ─────────────────────────
const MANAGERS = ['ADMIN', 'SUPER_ADMIN'];

export async function executeBilling(operation, data, actor, base, now = new Date().toISOString()) {
  if (!actor?.uid) fail('unauthenticated', 'Sign in to continue.');
  data = data && typeof data === 'object' ? data : {};
  const store = buffered(base);
  const role = actor.role;
  let internalGatewayFulfillment = false;
  const isUnfulfilledGatewayRow = row => {
    if (!row || row.status !== 'pending') return false;
    const hasReceipt = Boolean(
      (row.receiptUrl && String(row.receiptUrl).trim()) ||
      (row.imageUrl && String(row.imageUrl).trim()) ||
      (row.fileUrl && String(row.fileUrl).trim())
    );
    if (hasReceipt) return false;
    if (row.paymentType === 'gateway') return true;
    return /\b(paymob|stripe|paddle|fawry|kashier|gateway)\b/i.test(String(row.paymentMethod || '').trim());
  };
  const sharedBillingMessage = 'Billing for this Agency user is managed by the Platform Admin.';
  const requireIndependentBilling = account => {
    if (account?.accountType === 'agency') fail('failed-precondition', sharedBillingMessage);
  };
  if (actor.accountType === 'agency' && actor.status !== 'Active') fail('permission-denied', 'An active Agency user account is required.');
  if (actor.accountType === 'agency' && !['sharedBilling', 'walletLedger', 'cancelRequest'].includes(operation)) {
    fail('failed-precondition', sharedBillingMessage);
  }
  async function agencyPayer(account) {
    let uid = agencyBillingOwnerId(account);
    if (!uid && account?.tenantId) {
      const tenantDoc = await store.get(`tenants/${account.tenantId}`);
      const candidate = tenantDoc?.billingOwnerId || tenantDoc?.createdBy;
      if (typeof candidate === 'string' && /^[\w-]{1,128}$/.test(candidate)) uid = candidate;
    }
    const owner = uid && await store.get(`users/${uid}`);
    if (!isAgencyBillingOwner(owner)) fail('failed-precondition', 'The Agency user billing owner is unavailable.');
    return { uid, role: owner.role };
  }

  const providerOf = account => account.role === 'ADMIN' ? (account.resellerParentId || PLATFORM) : account.role === 'USER' ? (account.supportParentId || PLATFORM) : PLATFORM;
  const ownerOf = () => role === 'SUPER_ADMIN' ? PLATFORM : role === 'ADMIN' ? actor.uid : fail('permission-denied', 'Only administrators can manage plans.');
  const canDecide = providerId => providerId === PLATFORM ? role === 'SUPER_ADMIN' : actor.uid === providerId || role === 'SUPER_ADMIN';
  const identifier = (value, label, max = 200) => (typeof value === 'string' && value && !value.includes('/') && value.length <= max) ? value : fail('invalid-argument', `Provide a valid ${label}.`);

  const creditField = bucket => bucket === 'email' ? 'emailCredits' : 'balance';
  const creditBalance = (wallet, bucket) => wallet?.[creditField(bucket)] ?? 0;
  const lockedCreditField = bucket => bucket === 'email' ? 'lockedEmailCredits' : 'lockedBalance';
  const lockedCreditBalance = (wallet, bucket) => wallet?.[lockedCreditField(bucket)] ?? 0;
  const isRolloverAdmin = (sub, roleFallback = null) => {
    const subRole = String(sub?.subscriberRole || roleFallback || '').toUpperCase();
    return subRole === 'ADMIN' && (sub?.plan?.kind === 'plan' || sub?.specialCaseFlow === 'super_admin_trial');
  };
  function entry(wallet, type, delta, description, extra = {}) {
    const id = extra.entryId ?? store.id();
    delete extra.entryId;
    store.set(`billingLedger/${id}`, { id, walletId: wallet.id, providerId: wallet.providerId, type, amount: delta, balanceAfter: creditBalance(wallet, extra.bucket), description, actorId: actor.uid, createdAt: now, ...extra });
  }
  const newWallet = (uid, accountRole, providerId) => ({ id: uid, ownerId: uid, role: accountRole, providerId, balance: 0, aiCredits: 0, emailCredits: 0, createdAt: now, updatedAt: now });
  const saveWallet = wallet => {
    wallet.aiCredits = wallet.balance;
    wallet.emailCredits = wallet.emailCredits ?? 0;
    const hasLockState = wallet.lockedBalance !== undefined || wallet.lockedEmailCredits !== undefined || wallet.creditsLocked !== undefined;
    if (hasLockState) {
      wallet.lockedBalance = wallet.lockedBalance ?? 0;
      wallet.lockedEmailCredits = wallet.lockedEmailCredits ?? 0;
      wallet.creditsLocked = Boolean(wallet.lockedBalance > 0 || wallet.lockedEmailCredits > 0);
    }
    store.set(`billingWallets/${wallet.id}`, { ...wallet, updatedAt: now });
  };
  const saveSub = sub => store.set(`billingSubscriptions/${sub.id}`, { ...sub, updatedAt: now });

  // ── Communication Wallet (separate bucket for external carrier costs) ──
  const commWallet = async (uid, accountRole, providerId) => (await store.get(`communicationWallets/${uid}`)) ?? newCommunicationWallet(uid, accountRole, providerId, now);
  const saveCommWallet = wallet => store.set(`communicationWallets/${wallet.id}`, { ...wallet, updatedAt: now });
  function commEntry(wallet, fields) {
    const id = store.id();
    store.set(`communicationLedger/${id}`, {
      id, wallet_id: wallet.id, subscriber_id: wallet.id, tenant_id: wallet.providerId, business_id: null,
      channel: null, provider: null, provider_account_id: null, provider_event_id: null, message_id: null,
      category: null, quantity: 0, unit_cost: 0, provider_cost: 0, customer_charge: 0, margin: 0,
      currency: wallet.currency, recipient_country: null, status: 'confirmed',
      balance_after: wallet.balance, actor_id: actor.uid, created_at: now, updated_at: now, ...fields,
    });
  }
  /**
   * Credit a Communication Wallet.
   * Top-ups are funded with real money (bank transfer, e-wallets, or gateway payments)
   * verified by the Admin. Once approved, the client wallet is credited directly without
   * inspecting, requiring, or debiting the approving Admin's communication wallet balance.
   */
  async function creditCommunicationWallet(account, providerId, value, currency, description, extra = {}) {
    const wallet = await commWallet(account.uid, account.role, providerId);
    if (wallet.currency !== currency) fail('failed-precondition', `This wallet uses ${wallet.currency}; the top-up was requested in ${currency}.`);
    wallet.balance = round4(wallet.balance + value);
    wallet.lifetimeTopup = round4((wallet.lifetimeTopup ?? 0) + value);
    wallet.lowBalance = round4(wallet.balance - (wallet.held ?? 0)) < (wallet.lowBalanceThreshold ?? 0);
    commEntry(wallet, { usage_type: 'wallet_topup', amount: value, balance_after: wallet.balance, description, counterparty_id: providerId, ...extra });
    saveCommWallet(wallet);
    return wallet;
  }

  async function debitCommunicationWallet(account, providerId, walletCharge, usageType, description, extra = {}) {
    const wallet = await commWallet(account.uid, account.role, providerId);
    const available = round4(wallet.balance - (wallet.held ?? 0));
    const charge = round4(Math.max(0, Number(walletCharge) || 0));
    if (charge > 0 && available < charge) {
      fail('failed-precondition', `Insufficient wallet balance: ${charge.toFixed(2)} ${wallet.currency} required, ${Math.max(0, available).toFixed(2)} ${wallet.currency} available.`);
    }
    if (charge > 0) {
      wallet.balance = round4(wallet.balance - charge);
      wallet.lifetimeSpent = round4((wallet.lifetimeSpent ?? 0) + charge);
      wallet.lowBalance = round4(wallet.balance - (wallet.held ?? 0)) < (wallet.lowBalanceThreshold ?? 0);
      commEntry(wallet, { usage_type: usageType, direction: 'debit', amount: -charge, balance_after: wallet.balance, description, counterparty_id: providerId, ...extra });
      saveCommWallet(wallet);
    }
    return wallet;
  }

  function formatInvoiceNumber(seedId, timestamp = now) {
    const day = String(timestamp || now).slice(0, 10).replace(/-/g, '') || '20260101';
    const suffix = String(seedId || '').replace(/[^a-zA-Z0-9]/g, '').slice(-5).toUpperCase().padStart(5, '0');
    return `INV-${day}-${suffix}`;
  }

  async function resolveIssuerBrand(providerId, subscriberId) {
    if (providerId && providerId !== PLATFORM) {
      const brandDoc = await store.get(`dashboardBrands/${providerId}`);
      const adminPref = (await store.get(`tenants/admin-${providerId}/preferences/general`)) || (await store.get(`tenants/workspace-${providerId}/preferences/general`));
      const adminUser = await store.get(`users/${providerId}`);
      const values = brandDoc?.values || adminPref?.values || {};
      const brandName = values.name || adminUser?.businessName || adminUser?.name || 'Upklick';
      const logoUrl = values.logoUrl || adminUser?.logoUrl || '/upclick-logo.svg';
      const email = values.supportEmail || adminUser?.email || 'support@upclick.app';
      return { id: providerId, role: 'ADMIN', name: adminUser?.name || brandName, brandName, logoUrl, email };
    }
    const opsDoc = await store.get('settings/platformOperations');
    const subProfile = subscriberId ? await store.get(`users/${subscriberId}`) : null;
    const parentId = subProfile?.supportParentId || '';
    const parentUser = parentId ? await store.get(`users/${parentId}`) : null;
    const saBrand = parentUser?.role === 'SUPER_ADMIN' ? await store.get(`dashboardBrands/${parentId}`) : null;
    const brandName = saBrand?.values?.name || opsDoc?.settings?.name || 'Upklick';
    const logoUrl = saBrand?.values?.logoUrl || '/upclick-logo.svg';
    const email = saBrand?.values?.supportEmail || opsDoc?.settings?.email || 'ops@upclick.app';
    return { id: PLATFORM, role: 'SUPER_ADMIN', name: brandName, brandName, logoUrl, email };
  }

  async function writeInvoiceForRequest(request, statusOverride = null) {
    const invoiceId = request.invoiceId || `inv_${request.id}`;
    const invoiceNumber = request.invoiceNumber || formatInvoiceNumber(request.id, request.createdAt || now);
    const existing = await store.get(`billingInvoices/${invoiceId}`);
    const issuer = existing?.issuer || await resolveIssuerBrand(request.providerId, request.requesterId);
    const status = statusOverride || (request.status === 'approved' ? 'paid' : request.status === 'rejected' ? 'rejected' : request.status === 'cancelled' ? 'cancelled' : 'pending');
    const currency = request.currency || request.plan?.currency || 'USD';
    const items = [];
    if (request.type === 'wallet_topup') {
      items.push({
        description: request.plan?.name || { en: 'Wallet Top-Up', ar: 'شحن المحفظة' },
        quantity: 1,
        unitPrice: request.subtotal ?? request.total ?? 0,
        total: request.subtotal ?? request.total ?? 0,
        credits: 0,
      });
    } else {
      if (request.type !== 'addon' || !(request.addons && request.addons.length)) {
        const qty = request.quantity ?? 1;
        const baseTotal = request.type === 'addon' ? (request.plan?.price ?? 0) * qty : (request.mainPlanPrice ?? (request.plan?.price ?? 0) * qty);
        items.push({
          description: request.plan?.name || { en: 'Subscription Plan', ar: 'باقة اشتراك' },
          quantity: qty,
          unitPrice: request.plan?.price ?? baseTotal,
          total: round2(baseTotal),
          credits: (request.plan?.credits ?? 0) * qty,
          emailCredits: (request.plan?.emailCredits ?? 0) * qty,
        });
      }
      for (const addon of request.addons || []) {
        const lineName = typeof addon.name === 'string' ? { en: addon.name, ar: addon.name } : (addon.name || { en: 'Add-on', ar: 'إضافة' });
        const lineTotal = addon.type === 'unit' ? addon.price : round2((addon.price ?? 0) * (addon.qty ?? 1));
        items.push({
          description: lineName,
          quantity: addon.type === 'unit' ? 1 : (addon.qty ?? 1),
          unitPrice: addon.price ?? 0,
          total: lineTotal,
          credits: addon.credits ?? 0,
          emailCredits: addon.emailCredits ?? 0,
        });
      }
    }
    const subtotal = round2(request.subtotal ?? items.reduce((s, item) => s + (item.total || 0), 0));
    const discount = round2(request.discount ?? request.coupon?.discount ?? 0);
    const total = round2(request.totalAmount ?? request.total ?? Math.max(0, subtotal - discount));
    const invoice = {
      id: invoiceId,
      invoiceNumber,
      requestId: request.id,
      subscriberId: request.requesterId,
      subscriberRole: request.requesterRole || 'USER',
      providerId: request.providerId,
      type: request.type,
      status,
      currency,
      subtotal,
      discount,
      total,
      ...(request.walletCharged !== undefined ? { walletCharged: request.walletCharged, walletCurrency: request.walletCurrency || WALLET_CURRENCY } : {}),
      paymentType: request.paymentType || 'manual',
      paymentMethod: request.paymentMethod || (request.paymentType === 'wallet' ? 'From Wallet' : request.paymentType === 'gateway' ? 'Gateway' : 'Manual Transfer'),
      transactionId: request.transactionId || '',
      couponCode: request.coupon?.code || null,
      issuer,
      customer: {
        id: request.requesterId,
        role: request.requesterRole || 'USER',
        name: request.requesterName || '',
        email: request.requesterEmail || '',
      },
      items,
      issuedAt: existing?.issuedAt || request.createdAt || now,
      paidAt: status === 'paid' ? (existing?.paidAt || request.decidedAt || now) : null,
      updatedAt: now,
      note: request.note || '',
    };
    store.set(`billingInvoices/${invoiceId}`, invoice);
    return invoice;
  }

  function expireBalance(wallet, reason) {
    for (const bucket of ['ai', 'email']) {
      const leftover = creditBalance(wallet, bucket);
      if (leftover <= 0) continue;
      wallet[creditField(bucket)] = 0;
      entry(wallet, 'expire', -leftover, reason, { bucket });
    }
  }

  function lockBalance(wallet, reason) {
    let lockedAny = false;
    for (const bucket of ['ai', 'email']) {
      const leftover = creditBalance(wallet, bucket);
      if (leftover <= 0) continue;
      const lockedField = lockedCreditField(bucket);
      const nextLocked = lockedCreditBalance(wallet, bucket) + leftover;
      wallet[lockedField] = nextLocked;
      wallet[creditField(bucket)] = 0;
      lockedAny = true;
      entry(wallet, 'lock', -leftover, reason, { bucket, lockedBalanceAfter: nextLocked });
    }
    wallet.creditsLocked = Boolean(lockedAny || lockedCreditBalance(wallet, 'ai') > 0 || lockedCreditBalance(wallet, 'email') > 0);
  }

  function unlockBalance(wallet, reason) {
    for (const bucket of ['ai', 'email']) {
      const locked = lockedCreditBalance(wallet, bucket);
      if (locked <= 0) continue;
      wallet[lockedCreditField(bucket)] = 0;
      wallet[creditField(bucket)] = creditBalance(wallet, bucket) + locked;
      entry(wallet, 'unlock', locked, reason, { bucket, lockedBalanceAfter: 0 });
    }
    wallet.creditsLocked = false;
  }

  /** Move credits from the provider to the subscriber. The platform supply is unlimited. */
  async function transfer(wallet, providerId, credits, type, description, extra = {}, emailCredits = 0) {
    const amounts = [['ai', credits], ['email', emailCredits]].filter(([, value]) => value > 0);
    if (!amounts.length) return;
    let pw;
    if (providerId !== PLATFORM) {
      const provider = await freshen(providerId);
      if (!isLive(provider.sub, now)) fail('failed-precondition', 'The provider subscription is not active, so credits cannot be issued. The provider must renew first.');
      pw = provider.wallet ?? newWallet(providerId, 'ADMIN', PLATFORM);
      for (const [bucket, value] of amounts) {
        const available = creditBalance(pw, bucket);
        if (available < value) fail('failed-precondition', `Insufficient provider credits: ${value} ${bucket === 'ai' ? 'AI' : 'email'} credits required, ${available} available. The provider must request a credit add-on from the platform.`);
      }
    }
    for (const [bucket, value] of amounts) {
      const field = creditField(bucket);
      if (pw) {
        pw[field] = creditBalance(pw, bucket) - value;
        entry(pw, 'transfer_out', -value, description, { counterpartyId: wallet.id, bucket, ...extra });
      }
      wallet[field] = creditBalance(wallet, bucket) + value;
      entry(wallet, type, value, description, { counterpartyId: providerId, bucket, ...extra });
    }
    if (pw) saveWallet(pw);
  }

  /** Automatically recharge AI credits from the Cash Wallet when low and sufficient funds exist. */
  async function tryAutoRechargeCredits(uid, sub, existingWallet, minRequiredCredits = null) {
    if (!sub || !isLive(sub, now)) return { wallet: existingWallet, recharged: false };
    const cw = await store.get(`communicationWallets/${uid}`);
    const creditAuto = cw?.creditAutoRecharge;
    const cashAuto = cw?.autoRecharge;
    const enabled = Boolean(creditAuto?.enabled || (cashAuto?.enabled && (!cashAuto.method || cashAuto.method === 'wallet')));
    if (!cw || !enabled) return { wallet: existingWallet, recharged: false };

    const settings = await store.get(`billingSettings/${sub.providerId}`);
    const unitRate = settings?.unitRate || DEFAULT_BILLING_SETTINGS.unitRate;
    const creditsPerUnit = Math.max(1, Number(unitRate.creditsPerUnit) || 100);
    const unitPriceWallet = Math.max(0.01, convertMoney(unitRate.pricePerUnit ?? 5, unitRate.currency || 'USD', cw.currency || WALLET_CURRENCY));

    const belowCredits = creditAuto?.enabled && Number(creditAuto.belowCredits) > 0
      ? Number(creditAuto.belowCredits)
      : Math.max(20, Math.round(((Number(cashAuto?.below) || 5) / unitPriceWallet) * creditsPerUnit));

    const currentCredits = creditBalance(existingWallet, 'ai');
    const needsRecharge = minRequiredCredits !== null ? currentCredits < minRequiredCredits : currentCredits <= belowCredits;
    if (!needsRecharge) return { wallet: existingWallet, recharged: false };

    let targetUnits = 1;
    if (creditAuto?.enabled && Number(creditAuto.addCredits) > 0) {
      targetUnits = Math.max(1, Math.ceil(Number(creditAuto.addCredits) / creditsPerUnit));
    } else if (Number(cashAuto?.amount) > 0) {
      targetUnits = Math.max(1, Math.round(Number(cashAuto.amount) / unitPriceWallet));
    }
    if (minRequiredCredits !== null && currentCredits + targetUnits * creditsPerUnit < minRequiredCredits) {
      targetUnits = Math.max(targetUnits, Math.ceil((minRequiredCredits - currentCredits) / creditsPerUnit));
    }

    const addCredits = targetUnits * creditsPerUnit;
    const walletCharge = round2(targetUnits * unitPriceWallet);
    const availableFunds = round4((cw.balance ?? 0) - (cw.held ?? 0));
    if (availableFunds < walletCharge) return { wallet: existingWallet, recharged: false };

    const dayKey = String(now).slice(0, 10);
    const monthKey = String(now).slice(0, 7);
    const guard = cw.autoRechargeGuard && typeof cw.autoRechargeGuard === 'object' ? cw.autoRechargeGuard : {};
    const dayCount = guard.dayKey === dayKey ? Math.max(0, Number(guard.dayCount) || 0) : 0;
    const dayAmount = guard.dayKey === dayKey ? Math.max(0, Number(guard.dayAmount) || 0) : 0;
    const monthCount = guard.monthKey === monthKey ? Math.max(0, Number(guard.monthCount) || 0) : 0;
    const monthAmount = guard.monthKey === monthKey ? Math.max(0, Number(guard.monthAmount) || 0) : 0;
    const rawMaxPerDay = Number(creditAuto?.maxPerDay ?? cashAuto?.maxPerDay);
    const maxPerDay = Number.isFinite(rawMaxPerDay) && rawMaxPerDay >= 1
      ? Math.min(MAX_AUTO_RECHARGE_DAILY_COUNT, Math.trunc(rawMaxPerDay))
      : DEFAULT_AUTO_RECHARGE_MAX_PER_DAY;
    const rawMaxMonthly = Number(creditAuto?.maxMonthlyAmount ?? cashAuto?.maxMonthlyAmount);
    const maxMonthlyAmount = Number.isFinite(rawMaxMonthly) && rawMaxMonthly >= 1
      ? Math.min(MAX_AUTO_RECHARGE_MONTHLY_CAP, round2(rawMaxMonthly))
      : DEFAULT_AUTO_RECHARGE_MAX_MONTHLY_AMOUNT;
    if (dayCount >= maxPerDay || round4(monthAmount + walletCharge) > maxMonthlyAmount) {
      return { wallet: existingWallet, recharged: false, capped: true };
    }

    const wallet = existingWallet ?? newWallet(uid, sub.subscriberRole, sub.providerId);
    const reqId = `autorecharge_${uid}_${store.id()}`;
    try {
      await transfer(wallet, sub.providerId, addCredits, 'topup', `Auto-recharge from Wallet · ${addCredits.toLocaleString()} credits`, { refType: 'auto_recharge', refId: reqId });
    } catch (error) {
      if (error instanceof BillingError) return { wallet: existingWallet, recharged: false };
      throw error;
    }

    cw.balance = round4(cw.balance - walletCharge);
    cw.lifetimeSpent = round4((cw.lifetimeSpent ?? 0) + walletCharge);
    cw.lowBalance = round4(cw.balance - (cw.held ?? 0)) < (cw.lowBalanceThreshold ?? 0);
    cw.autoRechargeGuard = {
      dayKey,
      dayCount: dayCount + 1,
      dayAmount: round4(dayAmount + walletCharge),
      monthKey,
      monthCount: monthCount + 1,
      monthAmount: round4(monthAmount + walletCharge),
      lastAt: now,
    };
    commEntry(cw, { usage_type: 'auto_recharge', direction: 'debit', amount: -walletCharge, balance_after: cw.balance, description: `Auto-recharge · ${addCredits.toLocaleString()} AI credits`, counterparty_id: sub.providerId, ref_type: 'auto_recharge', ref_id: reqId });
    saveCommWallet(cw);
    saveWallet(wallet);

    const invoiceNumber = formatInvoiceNumber(reqId, now);
    const invoiceId = `inv_${reqId}`;
    const autoReq = {
      id: reqId, invoiceId, invoiceNumber, requesterId: uid, requesterRole: sub.subscriberRole || 'USER',
      requesterName: sub.subscriberName || '', requesterEmail: sub.subscriberEmail || '',
      providerId: sub.providerId, type: 'addon', planId: 'dynamic_units', quantity: targetUnits,
      plan: { name: { en: `Wallet Auto-Recharge · ${addCredits.toLocaleString()} Credits`, ar: `شحن تلقائي من المحفظة · ${addCredits.toLocaleString()} رصيد` }, kind: 'addon', price: round2((unitRate.pricePerUnit ?? 5) * targetUnits), currency: unitRate.currency || 'USD', credits: addCredits, billingType: 'once', addonType: 'credits' },
      mainPlanPrice: 0, addons: [], subtotal: round2((unitRate.pricePerUnit ?? 5) * targetUnits), discount: 0,
      totalAmount: round2((unitRate.pricePerUnit ?? 5) * targetUnits), total: round2((unitRate.pricePerUnit ?? 5) * targetUnits),
      currency: unitRate.currency || 'USD', walletCharged: walletCharge, walletCurrency: cw.currency || WALLET_CURRENCY,
      note: 'Automatic low-balance recharge from Wallet', status: 'approved', createdAt: now, decidedAt: now, decidedBy: 'wallet-auto-recharge',
      paymentMethod: 'Wallet Auto-Recharge', paymentType: 'wallet', receiptUrl: '', receiptName: '', transactionId: reqId,
    };
    writeRequest(reqId, autoReq);
    await writeInvoiceForRequest(autoReq, 'paid');
    return { wallet, recharged: true };
  }

  /** Apply lazy lifecycle transitions: period expiry, wallet auto-renewal, monthly credit cycles, and low-balance auto-recharge. */
  async function freshen(uid) {
    let sub = await store.get(`billingSubscriptions/${uid}`);
    let wallet = await store.get(`billingWallets/${uid}`);
    if (wallet) wallet.balance = wallet.balance ?? wallet.aiCredits ?? 0;
    if (!sub) {
      const account = await store.get(`users/${uid}`);
      if (account?.role === 'ADMIN' && account.phoenixUid && account.accountType !== 'agency' && !account.deletedAt) {
        const configuredTrial = await store.get(`billingPlans/${PLATFORM}__trial`);
        const ent = account.launchEntitlement;
        const ticketType = (account.ticketType ?? ent?.ticketType) === 'low_ticket' ? 'low_ticket' : 'high_ticket';
        const rawPkg = account.highTicketPackage ?? account.coachingPackage ?? account.packageTier ?? ent?.highTicketPackage ?? ent?.packageTier ?? null;
        const { packageTier, highTicketPackage } = resolvePhoenixPackage(ticketType, rawPkg);
        const rawDays = account.serviceDays ?? ent?.serviceDays;
        const durationDays = Number.isInteger(rawDays) && rawDays >= 1 && rawDays <= 3650
          ? rawDays
          : DEFAULT_TRIAL.admin.days;
        const aiCredits = resolvePhoenixPackageCredits(ticketType, highTicketPackage, configuredTrial);
        const emailCredits = Math.max(0, Math.trunc(Number(configuredTrial?.emailCredits ?? 0)));
        const rawChannels = Array.isArray(configuredTrial?.channels) ? configuredTrial.channels.filter(ch => CHANNEL_IDS.includes(ch)) : [];
        const channels = rawChannels.length > 0 && aiCredits > 0 && !rawChannels.includes('ai') ? ['ai', ...rawChannels] : rawChannels;
        const plan = {
          id: configuredTrial?.id || `${PLATFORM}__trial`,
          kind: 'trial',
          name: configuredTrial?.name?.en ? configuredTrial.name : { en: 'Free trial', ar: 'تجربة مجانية' },
          billingType: 'fixed',
          durationDays,
          price: 0,
          currency: configuredTrial?.currency || 'USD',
          credits: aiCredits,
          aiCredits,
          emailCredits,
          tools: Array.isArray(configuredTrial?.tools) && configuredTrial.tools.length ? configuredTrial.tools : [...TOOL_IDS],
          channels,
          limits: configuredTrial?.limits || { seats: 1, clients: 3 },
        };
        const rawAnchor = account.serviceStartedAt || account.trialStartedAt || account.activatedAt;
        const anchorStart = typeof rawAnchor === 'string' && !Number.isNaN(Date.parse(rawAnchor)) ? new Date(rawAnchor).toISOString() : now;
        const end = addDays(anchorStart, durationDays);
        wallet = wallet ?? newWallet(uid, 'ADMIN', PLATFORM);
        wallet.providerId = PLATFORM;
        await transfer(wallet, PLATFORM, aiCredits, 'grant', `Phoenix ${packageTier} package credits · ${plan.name.en}`, { refType: 'phoenix_service', refId: uid }, emailCredits);
        sub = {
          id: uid,
          subscriberId: uid,
          subscriberRole: 'ADMIN',
          subscriberName: account.name ?? '',
          subscriberEmail: account.email ?? '',
          providerId: PLATFORM,
          planId: plan.id,
          plan: planSnapshot(plan),
          status: 'trialing',
          startedAt: anchorStart,
          trialStartedAt: anchorStart,
          serviceStartedAt: anchorStart,
          currentPeriodStart: anchorStart,
          currentPeriodEnd: end,
          expiresAt: end,
          creditCycleStart: anchorStart,
          creditCycleEnd: cycleEndFrom(anchorStart, end),
          trialUsedAt: anchorStart,
          specialCaseFlow: 'phoenix_service_period',
          phoenixTicketType: ticketType,
          phoenixPackage: packageTier,
          phoenixHighTicketPackage: highTicketPackage,
          phoenixServiceDays: durationDays,
          autoRenew: false,
          extraSeats: 0,
          extraTools: [],
          renewals: 0,
          creditBlocked: false,
          createdAt: anchorStart,
        };
        saveWallet(wallet);
        saveSub(sub);
      }
      if (!sub) return { sub, wallet };
    }
    if (['active', 'trialing'].includes(sub.status) && sub.currentPeriodEnd && sub.currentPeriodEnd <= now) {
      const cw = await store.get(`communicationWallets/${uid}`);
      const wantsAutoRenew = Boolean(sub.autoRenew ?? cw?.autoRenew);
      if (wantsAutoRenew && sub.plan?.kind === 'plan') {
        const storedPlan = await store.get(`billingPlans/${sub.planId}`);
        const renewPlan = storedPlan && storedPlan.status === 'active' ? storedPlan : sub.plan;
        const walletCurrency = cw?.currency || WALLET_CURRENCY;
        const walletCharge = convertMoney(renewPlan.price ?? 0, renewPlan.currency || 'USD', walletCurrency);
        const availableFunds = cw ? round4((cw.balance ?? 0) - (cw.held ?? 0)) : 0;
        if (availableFunds >= walletCharge || walletCharge === 0) {
          const nextWallet = wallet ?? newWallet(uid, sub.subscriberRole, sub.providerId);
          if (isRolloverAdmin(sub, nextWallet.role)) {
            unlockBalance(nextWallet, 'Auto-renewing via Wallet · locked credits unlocked');
          } else {
            expireBalance(nextWallet, 'Subscription period ended · auto-renewing via Wallet');
          }
          const reqId = `autorenew_${uid}_${store.id()}`;
          let granted = false;
          try {
            await transfer(nextWallet, sub.providerId, renewPlan.aiCredits ?? renewPlan.credits ?? 0, 'grant', `Auto-renewal credits · ${renewPlan.name?.en ?? 'Plan'}`, { refType: 'auto_renewal', refId: reqId }, renewPlan.emailCredits ?? 0);
            granted = true;
          } catch (error) {
            if (!(error instanceof BillingError)) throw error;
            sub.autoRenewError = 'provider_credits_unavailable';
          }
          if (granted) {
            if (walletCharge > 0 && cw) {
              cw.balance = round4(cw.balance - walletCharge);
              cw.lifetimeSpent = round4((cw.lifetimeSpent ?? 0) + walletCharge);
              cw.lowBalance = round4(cw.balance - (cw.held ?? 0)) < (cw.lowBalanceThreshold ?? 0);
              commEntry(cw, { usage_type: 'auto_renewal', direction: 'debit', amount: -walletCharge, balance_after: cw.balance, description: `Auto-renewal · ${renewPlan.name?.en ?? 'Plan'}`, counterparty_id: sub.providerId, ref_type: 'auto_renewal', ref_id: reqId });
              saveCommWallet(cw);
            }
            let baseStart = sub.currentPeriodEnd;
            let nextEnd = periodEndFor(renewPlan, baseStart);
            while (nextEnd && nextEnd <= now) {
              baseStart = nextEnd;
              nextEnd = periodEndFor(renewPlan, baseStart);
            }
            sub.plan = planSnapshot(renewPlan);
            sub.status = 'active';
            sub.currentPeriodStart = baseStart;
            sub.currentPeriodEnd = nextEnd;
            sub.creditCycleStart = baseStart;
            sub.creditCycleEnd = cycleEndFrom(baseStart, nextEnd);
            sub.renewals = (sub.renewals ?? 0) + 1;
            sub.creditBlocked = false;
            sub.lastAutoRenewedAt = now;
            sub.autoRenewError = null;
            wallet = nextWallet;
            saveWallet(wallet);
            saveSub(sub);

            const invoiceNumber = formatInvoiceNumber(reqId, now);
            const invoiceId = `inv_${reqId}`;
            const renewReq = {
              id: reqId, invoiceId, invoiceNumber, requesterId: uid, requesterRole: sub.subscriberRole || 'USER',
              requesterName: sub.subscriberName || '', requesterEmail: sub.subscriberEmail || '',
              providerId: sub.providerId, type: 'renewal', planId: sub.planId, quantity: 1,
              plan: { name: renewPlan.name, kind: 'plan', price: renewPlan.price ?? 0, currency: renewPlan.currency || 'USD', credits: renewPlan.credits ?? 0, emailCredits: renewPlan.emailCredits ?? 0, billingType: renewPlan.billingType, addonType: null },
              mainPlanPrice: renewPlan.price ?? 0, addons: [], subtotal: renewPlan.price ?? 0, discount: 0,
              totalAmount: renewPlan.price ?? 0, total: renewPlan.price ?? 0, currency: renewPlan.currency || 'USD',
              walletCharged: walletCharge, walletCurrency,
              note: 'Automatic subscription renewal paid from Wallet', status: 'approved', createdAt: now, decidedAt: now, decidedBy: 'wallet-auto-renew',
              paymentMethod: 'Wallet Auto-Renewal', paymentType: 'wallet', receiptUrl: '', receiptName: '', transactionId: reqId,
            };
            writeRequest(reqId, renewReq);
            await writeInvoiceForRequest(renewReq, 'paid');
            return { sub, wallet };
          }
        } else {
          sub.autoRenewError = 'insufficient_wallet_funds';
        }
      }
      sub.status = 'expired';
      if (wallet) {
        if (isRolloverAdmin(sub, wallet.role)) {
          lockBalance(wallet, 'Subscription period ended · unused credits locked until renewal');
        } else {
          expireBalance(wallet, 'Subscription period ended');
        }
        saveWallet(wallet);
      }
      saveSub(sub);
      return { sub, wallet };
    }
    if (isLive(sub, now) && sub.creditCycleEnd && sub.creditCycleEnd <= now) {
      wallet = wallet ?? newWallet(uid, sub.subscriberRole, sub.providerId);
      if (sub.subscriberRole === 'ADMIN' && sub.plan?.kind === 'plan') {
        unlockBalance(wallet, 'Monthly cycle renewed · locked credits unlocked');
      } else {
        expireBalance(wallet, 'Monthly credits expired (no rollover)');
      }
      let start = sub.creditCycleEnd;
      while (cycleEndFrom(start, sub.currentPeriodEnd) <= now) start = cycleEndFrom(start, sub.currentPeriodEnd);
      sub.creditCycleStart = start;
      sub.creditCycleEnd = cycleEndFrom(start, sub.currentPeriodEnd);
      let cycleAiCredits = sub.plan?.aiCredits ?? sub.plan?.credits ?? 0;
      let cycleEmailCredits = sub.plan?.emailCredits ?? 0;
      if (sub.specialCaseFlow === 'phoenix_service_period') {
        const configuredTrial = await store.get(`billingPlans/${PLATFORM}__trial`);
        cycleAiCredits = resolvePhoenixPackageCredits(
          sub.phoenixTicketType,
          sub.phoenixHighTicketPackage ?? sub.phoenixPackage,
          configuredTrial && configuredTrial.status === 'active' ? configuredTrial : null,
        );
        if (configuredTrial && configuredTrial.status === 'active') {
          cycleEmailCredits = Math.max(0, Math.trunc(Number(configuredTrial.emailCredits ?? cycleEmailCredits)));
          const rawCh = Array.isArray(configuredTrial.channels) ? configuredTrial.channels.filter(ch => CHANNEL_IDS.includes(ch)) : (sub.plan?.channels ?? []);
          const nextChannels = rawCh.length > 0 && cycleAiCredits > 0 && !rawCh.includes('ai') ? ['ai', ...rawCh] : rawCh;
          sub.plan = { ...sub.plan, credits: cycleAiCredits, aiCredits: cycleAiCredits, emailCredits: cycleEmailCredits, channels: nextChannels };
        } else {
          sub.plan = { ...sub.plan, credits: cycleAiCredits, aiCredits: cycleAiCredits };
        }
      }
      try {
        await transfer(wallet, sub.providerId, cycleAiCredits, 'grant', `Monthly credits · ${sub.plan?.name?.en ?? 'Plan'}`, { refType: 'cycle', refId: sub.creditCycleStart }, cycleEmailCredits);
        sub.creditBlocked = false;
      } catch (error) {
        if (!(error instanceof BillingError)) throw error;
        sub.creditBlocked = true;
      }
      saveWallet(wallet); saveSub(sub);
    }
    if (isLive(sub, now)) {
      const recharged = await tryAutoRechargeCredits(uid, sub, wallet, null);
      if (recharged.recharged) wallet = recharged.wallet;
    }
    return { sub, wallet };
  }

  async function enforceClientLimit(providerId, subscriberId) {
    if (providerId === PLATFORM) return;
    const provider = await freshen(providerId);
    const limit = provider.sub?.plan?.limits?.clients ?? 0;
    if (!limit) return;
    const live = (await store.query('billingSubscriptions', 'providerId', providerId)).filter(sub => sub.id !== subscriberId && isLive(sub, now)).length;
    if (live >= limit) fail('failed-precondition', `The provider reached the client limit of the current platform plan (${limit}). The provider must upgrade first.`);
  }

  /** Start (or renew) a subscription period for `account`. */
  async function startPeriod(account, providerId, plan, kind, ref) {
    const { sub: previous, wallet: existingWallet } = await freshen(account.uid);
    const sameLive = previous && isLive(previous, now) && previous.planId === plan.id && kind === 'plan' && previous.plan?.kind === 'plan';
    if (sameLive) {
      if (!previous.currentPeriodEnd) fail('failed-precondition', 'Lifetime plans never expire and do not need renewal.');
      previous.currentPeriodEnd = periodEndFor(plan, previous.currentPeriodEnd);
      previous.plan = planSnapshot(plan);
      previous.renewals = (previous.renewals ?? 0) + 1;
      previous.status = 'active';
      previous.autoRenewError = null;
      saveSub(previous);
      return previous;
    }
    await enforceClientLimit(providerId, account.uid);
    const wallet = existingWallet ?? newWallet(account.uid, account.role, providerId);
    wallet.providerId = providerId;
    const preserveAdminRollover = String(account.role || '').toUpperCase() === 'ADMIN' && kind === 'plan';
    if (preserveAdminRollover) {
      unlockBalance(wallet, 'Subscription renewed · locked credits unlocked');
      if (previous && !isRolloverAdmin(previous, account.role)) {
        expireBalance(wallet, 'Trial ended · starting paid plan');
      }
    } else {
      expireBalance(wallet, 'Plan changed · previous credits expired');
    }
    const end = periodEndFor(plan, now);
    const cw = await store.get(`communicationWallets/${account.uid}`);
    const isExpiredSamePlanRenewal = Boolean(previous && !isLive(previous, now) && previous.planId === plan.id && kind === 'plan' && previous.plan?.kind === 'plan');
    const sub = {
      id: account.uid, subscriberId: account.uid, subscriberRole: account.role,
      subscriberName: account.name ?? '', subscriberEmail: account.email ?? '',
      providerId, planId: plan.id, plan: planSnapshot(plan),
      status: kind === 'trial' ? 'trialing' : 'active',
      startedAt: previous?.startedAt ?? now, currentPeriodStart: now, currentPeriodEnd: end,
      creditCycleStart: now, creditCycleEnd: cycleEndFrom(now, end),
      trialUsedAt: kind === 'trial' ? now : previous?.trialUsedAt ?? null,
      autoRenew: Boolean(previous?.autoRenew ?? cw?.autoRenew ?? false),
      extraSeats: 0, extraTools: [], renewals: isExpiredSamePlanRenewal ? (previous.renewals ?? 0) + 1 : 0, creditBlocked: false, createdAt: previous?.createdAt ?? now,
    };
    await transfer(wallet, providerId, plan.aiCredits ?? plan.credits ?? 0, 'grant', `${kind === 'trial' ? 'Free trial' : 'Plan'} credits · ${plan.name.en}`, ref, plan.emailCredits ?? 0);
    saveWallet(wallet); saveSub(sub);
    return sub;
  }

  async function applyAddon(account, providerId, plan, quantity, ref) {
    const { sub, wallet: existing } = await freshen(account.uid);
    if (!isLive(sub, now)) fail('failed-precondition', 'An active subscription is required before adding add-ons.');
    if (plan.addonType === 'credits') {
      const wallet = existing ?? newWallet(account.uid, account.role, providerId);
      await transfer(wallet, providerId, (plan.aiCredits ?? plan.credits ?? 0) * quantity, 'topup', `Add-on · ${plan.name.en} ×${quantity} (expires at cycle end)`, ref, (plan.emailCredits ?? 0) * quantity);
      saveWallet(wallet);
    } else if (plan.addonType === 'seats') {
      sub.extraSeats = (sub.extraSeats ?? 0) + plan.addonSeats * quantity;
      saveSub(sub);
    } else if (plan.addonType === 'tool') {
      if (providerId !== PLATFORM) {
        const provider = await freshen(providerId);
        if (!offerableTools(provider.sub, now).includes(plan.addonTool)) fail('failed-precondition', 'The provider subscription no longer includes this tool.');
      }
      sub.extraTools = [...new Set([...(sub.extraTools ?? []), plan.addonTool])];
      saveSub(sub);
    }
    return sub;
  }

  async function applyAddonItem(account, providerId, addon, ref) {
    const { sub, wallet: existing } = await freshen(account.uid);
    if (!sub || !isLive(sub, now)) fail('failed-precondition', 'An active subscription is required before adding add-ons.');
    if (addon.addonType === 'seats') {
      sub.extraSeats = (sub.extraSeats ?? 0) + (addon.credits || addon.qty);
      saveSub(sub);
    } else if (addon.addonType === 'tool' && addon.addonTool) {
      if (providerId !== PLATFORM) {
        const provider = await freshen(providerId);
        if (!offerableTools(provider.sub, now).includes(addon.addonTool)) fail('failed-precondition', 'The provider subscription no longer includes this tool.');
      }
      sub.extraTools = [...new Set([...(sub.extraTools ?? []), addon.addonTool])];
      saveSub(sub);
    } else if (addon.credits > 0 || addon.emailCredits > 0) {
      const wallet = existing ?? newWallet(account.uid, account.role, providerId);
      const totalCredits = addon.type === 'unit' ? addon.credits : (addon.credits * addon.qty);
      const addonLabel = typeof addon.name === 'string' ? addon.name : (addon.name?.en || 'Add-on credits');
      await transfer(wallet, providerId, totalCredits, 'topup', `${addonLabel} (expires at cycle end)`, ref, (addon.emailCredits ?? 0) * addon.qty);
      saveWallet(wallet);
    }
    sub.addons = [...(sub.addons || []), addon];
    saveSub(sub);
    return sub;
  }

  async function providerPlan(planId, providerId, kinds) {
    const plan = await store.get(`billingPlans/${identifier(planId, 'plan')}`);
    if (!plan || plan.ownerId !== providerId || !kinds.includes(plan.kind) || plan.status !== 'active') fail('not-found', 'This plan is not available.');
    return plan;
  }
  async function managedAccount(subscriberId) {
    const target = await store.get(`users/${identifier(subscriberId, 'account')}`);
    if (!target) fail('not-found', 'Account not found.');
    requireIndependentBilling(target);
    const account = { uid: subscriberId, role: target.role, name: target.name, email: target.email, supportParentId: target.supportParentId, resellerParentId: target.resellerParentId };
    const providerId = providerOf(account);
    if (!canDecide(providerId)) fail('permission-denied', 'You can only manage your own clients.');
    return { account, providerId };
  }
  async function findActiveFreePlan(providerId) {
    // 1. Direct trial plan for this provider
    const trial = await store.get(`billingPlans/${providerId}__trial`);
    if (trial) {
      if (trial.status === 'active' && trial.enabled !== false && trial.visible !== false) {
        return trial;
      }
      // If trial exists and enabled === false, provider explicitly turned off free trial
    } else if (providerId !== PLATFORM) {
      // For workspace admin providers, free trial is enabled by default unless explicitly disabled
      const defaults = DEFAULT_TRIAL.user;
      return {
        id: `${providerId}__trial`,
        ownerId: providerId,
        audience: 'user',
        kind: 'trial',
        name: { en: 'Free trial', ar: 'تجربة مجانية' },
        description: { en: 'Complimentary trial period', ar: 'فترة تجريبية مجانية' },
        badge: { en: 'Trial', ar: 'تجربة' },
        cta: { en: 'Start free trial', ar: 'بدء التجربة المجانية' },
        features: { en: ['Access all workspace features during trial'], ar: ['الوصول لكافة ميزات مساحة العمل أثناء التجربة'] },
        price: 0,
        currency: 'USD',
        billingType: 'fixed',
        durationDays: defaults.days,
        credits: defaults.credits,
        tools: [...TOOL_IDS],
        channels: [],
        limits: { seats: 1, clients: 0 },
        addonType: null,
        addonSeats: null,
        addonTool: null,
        visible: true,
        enabled: true,
        sortOrder: 0,
        status: 'active',
      };
    }

    // 2. Query published plans for ownerId === providerId where price === 0
    const plans = await store.query('billingPlans', 'ownerId', providerId);
    const freePlan = plans.find(p => p.status === 'active' && p.visible !== false && !p.isFreeJoin && p.targetAccountType !== 'AFFILIATE' && (p.kind === 'trial' ? p.enabled !== false : p.price === 0));
    if (freePlan) return freePlan;

    // If provider explicitly turned off trial, do not fall back to platform trial
    if (trial && trial.enabled === false) {
      return null;
    }

    // 3. Fallback to platform master trial/plan if provider is not platform
    if (providerId !== PLATFORM) {
      const platformTrial = await store.get(`billingPlans/${PLATFORM}__trial`);
      if (platformTrial && platformTrial.status === 'active' && platformTrial.enabled !== false && platformTrial.visible !== false) {
        return platformTrial;
      }
      const platformPlans = await store.query('billingPlans', 'ownerId', PLATFORM);
      const platformFree = platformPlans.find(p => p.status === 'active' && p.visible !== false && (p.kind === 'trial' ? p.enabled !== false : p.price === 0));
      if (platformFree) return platformFree;
    }
    return null;
  }

  // ── Coupons ──
  /** Resolve an eligible coupon of `providerId` for `context` and price the order. Read-only. */
  async function resolveCoupon(providerId, rawCode, context, subtotal, currency) {
    const code = normalizeCouponCode(rawCode);
    if (!code) return null;
    if (!COUPON_CODE.test(code)) fail('not-found', 'This coupon code is not valid.');
    let coupon = await store.get(`billingCoupons/${couponDocId(providerId, code)}`);
    if (!coupon && providerId !== PLATFORM) {
      coupon = await store.get(`billingCoupons/${couponDocId(PLATFORM, code)}`);
    }
    if (!coupon && actor?.uid) {
      coupon = await store.get(`billingCoupons/${couponDocId(actor.uid, code)}`);
    }
    if (!coupon) {
      const candidates = await store.query('billingCoupons', 'code', code);
      coupon = candidates.find(c => c && c.status === 'active' && (c.ownerId === providerId || c.ownerId === PLATFORM || c.ownerId === actor?.uid || c.createdBy === actor?.uid));
      if (!coupon && candidates.length > 0) {
        coupon = candidates.find(c => c && c.status === 'active');
      }
    }
    if (!coupon || coupon.status !== 'active') fail('not-found', 'This coupon code is not valid.');
    if (coupon.active === false) fail('failed-precondition', 'This coupon is currently paused.');
    if (coupon.startsAt && coupon.startsAt > now) fail('failed-precondition', 'This coupon is not active yet.');
    if (coupon.expiresAt && coupon.expiresAt <= now) fail('failed-precondition', 'This coupon has expired.');
    if (!coupon.appliesTo?.includes(context)) fail('failed-precondition', context === 'wallet_topup' ? 'This coupon cannot be used for wallet top-ups.' : 'This coupon cannot be used for this purchase.');
    if (coupon.maxRedemptions && (coupon.redemptions ?? 0) >= coupon.maxRedemptions) fail('resource-exhausted', 'This coupon has reached its redemption limit.');
    const usage = await store.get(`couponRedemptions/${coupon.id}__${actor.uid}`);
    if (coupon.perUserLimit && (usage?.count ?? 0) >= coupon.perUserLimit) fail('resource-exhausted', 'You have already used this coupon.');
    if (subtotal < (coupon.minAmount ?? 0)) fail('failed-precondition', `This coupon requires a minimum order of ${coupon.minAmount} ${coupon.currency ?? currency}.`);
    return { coupon, usage, ...couponEffect(coupon, subtotal, currency, context) };
  }
  /** Count a redemption when the request is created; released again if the request is rejected or cancelled. */
  function redeemCoupon(resolved, requestId) {
    const { coupon, usage } = resolved;
    const usageId = `${coupon.id}__${actor.uid}`;
    store.set(`billingCoupons/${coupon.id}`, { ...coupon, redemptions: (coupon.redemptions ?? 0) + 1, lastRedeemedAt: now, updatedAt: now });
    store.set(`couponRedemptions/${usageId}`, { id: usageId, couponId: coupon.id, ownerId: coupon.ownerId, code: coupon.code, userId: actor.uid, count: (usage?.count ?? 0) + 1, requestIds: [...(usage?.requestIds ?? []), requestId].slice(-50), createdAt: usage?.createdAt ?? now, updatedAt: now });
    return { id: coupon.id, code: coupon.code, type: coupon.type, value: coupon.value, discount: resolved.discount, bonus: resolved.bonus };
  }
  async function releaseCoupon(request) {
    if (!request.coupon?.id) return;
    const usageId = `${request.coupon.id}__${request.requesterId}`;
    const coupon = await store.get(`billingCoupons/${request.coupon.id}`);
    const usage = await store.get(`couponRedemptions/${usageId}`);
    if (coupon) store.set(`billingCoupons/${coupon.id}`, { ...coupon, redemptions: Math.max(0, (coupon.redemptions ?? 0) - 1), updatedAt: now });
    if (usage) store.set(`couponRedemptions/${usageId}`, { ...usage, count: Math.max(0, (usage.count ?? 0) - 1), requestIds: (usage.requestIds ?? []).filter(id => id !== request.id), updatedAt: now });
  }
  /** Plan/add-on coupons with a credit bonus grant extra plan credits (funded by the provider like any grant). */
  async function grantCouponBonus(account, providerId, request, ref) {
    const bonus = request.coupon?.bonus ?? 0;
    if (!bonus || request.type === 'wallet_topup') return;
    const { wallet: existing } = await freshen(account.uid);
    const wallet = existing ?? newWallet(account.uid, account.role, providerId);
    await transfer(wallet, providerId, bonus, 'topup', `Coupon bonus · ${request.coupon.code} (expires at cycle end)`, ref);
    saveWallet(wallet);
  }

  const handlers = {
    async refresh() {
      const uid = role === 'SYSTEM' ? identifier(data.subscriberId, 'account') : actor.uid;
      if (role === 'SYSTEM' && (await store.get(`users/${uid}`))?.accountType === 'agency') return { subscription: null, wallet: null };
      const { sub, wallet } = await freshen(uid);
      return { subscription: sub ?? null, wallet: wallet ?? null };
    },

    async getCreditWeights() {
      const settings = await store.get(creditSettingsPath(ownerOf()));
      return { revision: settings?.revision ?? 0, rules: settings?.rules ?? {} };
    },

    async saveCreditWeights() {
      const providerId = ownerOf();
      const path = creditSettingsPath(providerId);
      const current = await store.get(path);
      if (data.revision !== (current?.revision ?? 0)) fail('aborted', 'Credit settings changed. Reload the latest settings before saving.');
      if (!data.rules || typeof data.rules !== 'object' || Array.isArray(data.rules)) fail('invalid-argument', 'Provide credit rules.');
      const rules = { ...current?.rules };
      for (const [action, value] of Object.entries(data.rules)) {
        if (!creditActions.includes(action) || typeof value?.enabled !== 'boolean' || !Number.isInteger(value.weight)) {
          fail('invalid-argument', 'Choose a valid feature, availability and whole-number credit weight.');
        }
        const weight = int(value.weight, 'Credit weight', 0, MAX_CREDIT_WEIGHT);
        if (value.enabled && weight === CREDIT_ACTIONS[action][4]) delete rules[action];
        else rules[action] = { enabled: value.enabled, weight };
      }
      const revision = (current?.revision ?? 0) + 1;
      store.set(path, { providerId, rules, revision, updatedAt: now, updatedBy: actor.uid });
      return { revision, rules };
    },

    async savePlan() {
      const ownerId = ownerOf();
      let allowedTools = null;
      if (ownerId !== PLATFORM) {
        const { sub } = await freshen(actor.uid);
        if (!isLive(sub, now)) fail('failed-precondition', 'Activate your platform subscription before creating plans for your clients.');
        allowedTools = offerableTools(sub, now);
      }
      const input = data.plan ?? {};
      const id = input.kind === 'trial' ? `${ownerId}__trial` : input.id ? identifier(input.id, 'plan') : store.id();
      const existing = await store.get(`billingPlans/${id}`);
      if (existing && existing.ownerId !== ownerId) fail('permission-denied', 'You cannot edit this plan.');
      const plan = normalizePlan(input, { ownerId, allowedTools, existing, id, now });
      store.set(`billingPlans/${id}`, plan);
      return { plan };
    },

    async archivePlan() {
      const ownerId = ownerOf();
      const plan = await store.get(`billingPlans/${identifier(data.planId, 'plan')}`);
      if (!plan || plan.ownerId !== ownerId) fail('not-found', 'Plan not found.');
      store.set(`billingPlans/${plan.id}`, { ...plan, status: 'archived', visible: false, updatedAt: now });
      return { success: true };
    },

    async saveBillingSettings() {
      const targetProvider = role === 'SUPER_ADMIN' ? (data.providerId || PLATFORM) : actor.uid;
      if (role !== 'SUPER_ADMIN' && role !== 'ADMIN') fail('permission-denied', 'Only administrators can configure billing settings.');
      const mode = ['fixed', 'dynamic', 'both'].includes(data.addonMode) ? data.addonMode : 'both';
      const unitRate = {
        creditsPerUnit: int(data.unitRate?.creditsPerUnit ?? 100, 'Credits per unit', 1, 1000000),
        pricePerUnit: Math.max(0, Math.round(Number(data.unitRate?.pricePerUnit ?? 5) * 100) / 100),
        currency: CURRENCIES.includes(data.unitRate?.currency) ? data.unitRate.currency : 'USD',
        minUnits: int(data.unitRate?.minUnits ?? 1, 'Min units', 1, 1000),
        maxUnits: int(data.unitRate?.maxUnits ?? 100, 'Max units', 1, 100000),
      };
      const settings = { providerId: targetProvider, addonMode: mode, unitRate, updatedAt: now };
      store.set(`billingSettings/${targetProvider}`, settings);
      return { settings };
    },

    async getBillingSettings() {
      const targetId = data.providerId || (role === 'SUPER_ADMIN' ? PLATFORM : actor.uid);
      const existing = await store.get(`billingSettings/${targetId}`);
      return { settings: existing || { ...DEFAULT_BILLING_SETTINGS, providerId: targetId } };
    },

    async startTrial() {
      const providerId = providerOf(actor);
      const trial = await findActiveFreePlan(providerId);
      if (!trial) fail('failed-precondition', 'No free trial is available right now.');
      const { sub } = await freshen(actor.uid);
      if (sub?.trialUsedAt) fail('already-exists', 'You have already used your free trial.');
      if (isLive(sub, now)) fail('failed-precondition', 'You already have an active subscription.');
      const subscription = await startPeriod(actor, providerId, trial, trial.kind === 'trial' ? 'trial' : 'plan', { refType: 'trial', refId: trial.id });
      return { subscription };
    },

    async initializeAccountPlan() {
      const targetUid = data.subscriberId ? identifier(data.subscriberId, 'subscriber') : actor.uid;
      let account;
      let providerId;
      const targetProfile = await store.get(`users/${targetUid}`);
      if (targetUid === actor.uid && actor.role !== 'SYSTEM') {
        if (targetProfile?.applyFreePlan === false) {
          return { assigned: false, reason: 'free_plan_opted_out' };
        }
        account = actor;
        providerId = providerOf(account);
      } else {
        const target = targetProfile;
        if (!target) fail('not-found', 'Account not found.');
        if (target.applyFreePlan === false) {
          return { assigned: false, reason: 'free_plan_opted_out' };
        }
        requireIndependentBilling(target);
        account = { uid: targetUid, role: target.role, name: target.name, email: target.email, supportParentId: target.supportParentId };
        providerId = providerOf(account);
      }

      // Check if already subscribed
      const { sub: existingSub } = await freshen(account.uid);
      if (existingSub && isLive(existingSub, now)) {
        return { assigned: false, reason: 'already_live', subscription: existingSub };
      }
      if (existingSub?.trialUsedAt) {
        return { assigned: false, reason: 'trial_already_used', subscription: existingSub };
      }

      // Check if Free Plan is active/published
      const freePlan = await findActiveFreePlan(providerId);
      if (!freePlan) {
        return { assigned: false, reason: 'free_plan_disabled' };
      }

      // Automatically assign Free Plan
      const isTrial = freePlan.kind === 'trial';
      const ref = { refType: 'registration', refId: freePlan.id };
      try {
        const subscription = await startPeriod(account, providerId, freePlan, isTrial ? 'trial' : 'plan', ref);
        return { assigned: true, status: 'assigned', subscription };
      } catch (err) {
        if (err instanceof BillingError && err.code === 'failed-precondition') {
          return { assigned: false, reason: 'provider_quota_exceeded', error: err.message };
        }
        throw err;
      }
    },

    async provisionRegistrationLinkBilling() {
      const targetUid = data.subscriberId ? identifier(data.subscriberId, 'subscriber') : actor.uid;
      const target = await store.get(`users/${targetUid}`);
      if (!target) fail('not-found', 'Account not found.');
      requireIndependentBilling(target);
      const account = {
        uid: targetUid,
        role: target.role || 'USER',
        name: target.name || '',
        email: target.email || '',
        supportParentId: target.supportParentId,
        resellerParentId: target.resellerParentId,
      };
      const overrideProviderId =
        role === 'SYSTEM' && typeof data.providerIdOverride === 'string' && data.providerIdOverride.trim() && !data.providerIdOverride.includes('/')
          ? data.providerIdOverride.trim()
          : '';
      const providerId = overrideProviderId || providerOf(account);
      if (role !== 'SYSTEM' && actor.uid !== targetUid && !canDecide(providerId)) {
        fail('permission-denied', 'Not authorized to provision billing for this account.');
      }

      const { sub: existingSub } = await freshen(account.uid);
      if (existingSub && isLive(existingSub, now)) {
        return { assigned: false, reason: 'already_live', subscription: existingSub, requiresCheckout: false };
      }

      const rawMode = typeof data.planBillingMode === 'string' ? data.planBillingMode.trim() : 'trial_grant_only';
      const mode = ['trial_grant_only', 'payment_required', 'complimentary'].includes(rawMode)
        ? rawMode
        : 'trial_grant_only';
      const linkId = typeof data.registrationLinkId === 'string' ? data.registrationLinkId.trim().slice(0, 120) : '';
      const rawPlanId = typeof data.assignedPlanId === 'string' && data.assignedPlanId.trim() && !data.assignedPlanId.includes('/')
        ? data.assignedPlanId.trim()
        : '';
      const hasCustomDays = Number.isInteger(data.trialDays) && data.trialDays >= 0 && data.trialDays <= 365;
      const hasCustomCredits = Number.isInteger(data.initialCredits) && data.initialCredits >= 0 && data.initialCredits <= 10000000;
      const applyFreeTrial = data.applyFreeTrial === true;
      const requestedTierClients = [50, 100, 250, 500, 1000].includes(Number(data.selectedSubAccountsTier))
        ? Number(data.selectedSubAccountsTier)
        : null;
      const hasBusinessSetup = Boolean(data.businessSetupPackage);

      let candidatePlan = null;
      if (rawPlanId) {
        const loadedPlan = await store.get(`billingPlans/${rawPlanId}`);
        if (loadedPlan && loadedPlan.ownerId === providerId && loadedPlan.kind === 'plan' && loadedPlan.status === 'active') {
          candidatePlan = loadedPlan;
        }
      }
      const isBusinessSetup = Boolean(hasBusinessSetup || candidatePlan?.businessSetupPackage);

      // 1. Explicit Complimentary / Admin-Granted Plan Activation ($0 revenue, respects Admin wallet & client limits)
      if (mode === 'complimentary') {
        if (!candidatePlan) {
          fail('failed-precondition', 'The assigned plan for this registration link is no longer active.');
        }
        const bonusCredits = hasCustomCredits ? data.initialCredits : 0;
        const planAiCredits = candidatePlan.aiCredits ?? candidatePlan.credits ?? 0;
        const planEmailCredits = candidatePlan.emailCredits ?? 0;
        const totalInitialAiCredits = planAiCredits + bonusCredits;

        await enforceClientLimit(providerId, account.uid);
        const { wallet: existingWallet } = await freshen(account.uid);
        const wallet = existingWallet ?? newWallet(account.uid, account.role, providerId);
        wallet.providerId = providerId;

        if (totalInitialAiCredits > 0 || planEmailCredits > 0) {
          await transfer(
            wallet,
            providerId,
            totalInitialAiCredits,
            'grant',
            `Complimentary plan grant · ${candidatePlan.name?.en ?? 'Plan'}${bonusCredits > 0 ? ` (+${bonusCredits} signup bonus)` : ''}`,
            { refType: 'complimentary_link_grant', refId: linkId || candidatePlan.id, isComplimentary: true },
            planEmailCredits,
          );
        }

        const end = periodEndFor(candidatePlan, now);
        const snapshot = {
          ...planSnapshot(candidatePlan),
          ...(requestedTierClients ? { limits: { ...(candidatePlan.limits || {}), clients: requestedTierClients } } : {}),
          ...(isBusinessSetup ? { businessSetupPackage: true } : {}),
          originalPrice: candidatePlan.price,
          isComplimentary: true,
        };
        const sub = {
          id: account.uid,
          subscriberId: account.uid,
          subscriberRole: account.role,
          subscriberName: account.name,
          subscriberEmail: account.email,
          providerId,
          planId: candidatePlan.id,
          plan: snapshot,
          status: 'active',
          isComplimentary: true,
          paidAmount: 0,
          grantSource: 'admin_registration_link',
          grantedBy: providerId,
          ...(linkId ? { registrationLinkId: linkId } : {}),
          ...(bonusCredits > 0 ? { signupBonusCredits: bonusCredits } : {}),
          startedAt: now,
          currentPeriodStart: now,
          currentPeriodEnd: end,
          creditCycleStart: now,
          creditCycleEnd: cycleEndFrom(now, end),
          trialUsedAt: existingSub?.trialUsedAt ?? null,
          autoRenew: false,
          extraSeats: 0,
          extraTools: [],
          renewals: 0,
          creditBlocked: false,
          createdAt: existingSub?.createdAt ?? now,
        };
        saveWallet(wallet);
        saveSub(sub);
        return {
          assigned: true,
          mode: 'complimentary',
          isComplimentary: true,
          paidAmount: 0,
          subscription: sub,
          requiresCheckout: false,
        };
      }

      // 2. Requires Payment / Approval: never activate paid plan entitlements on signup
      if (mode === 'payment_required') {
        const shouldGrantIntroTrial = applyFreeTrial && ((hasCustomDays && data.trialDays > 0) || (hasCustomCredits && data.initialCredits > 0));
        if (!shouldGrantIntroTrial) {
          return {
            assigned: false,
            mode: 'payment_required',
            requiresCheckout: true,
            checkoutPlanId: candidatePlan?.id ?? null,
          };
        }
      }

      // 3. Trial / Grant only (or optional intro trial while payment_required awaits checkout)
      const explicitTrialDays = hasCustomDays ? data.trialDays : null;
      const explicitCredits = hasCustomCredits ? data.initialCredits : null;
      const wantsTrialOrGrant =
        applyFreeTrial ||
        (explicitTrialDays !== null && explicitTrialDays > 0) ||
        (explicitCredits !== null && explicitCredits > 0);

      if (!wantsTrialOrGrant) {
        return {
          assigned: false,
          mode: 'none',
          requiresCheckout: true,
          checkoutPlanId: candidatePlan?.id ?? null,
        };
      }

      const baseFree = await findActiveFreePlan(providerId);
      const durationDays =
        explicitTrialDays !== null && explicitTrialDays > 0
          ? explicitTrialDays
          : (baseFree?.durationDays ?? DEFAULT_TRIAL.user.days);
      const grantCredits =
        explicitCredits !== null
          ? explicitCredits
          : (baseFree?.aiCredits ?? baseFree?.credits ?? DEFAULT_TRIAL.user.credits);
      const grantEmailCredits = baseFree?.emailCredits ?? 0;

      // Determine tools unlocked during trial: if a plan was bound in trial_grant_only mode, preview its tools during trial
      let trialTools =
        mode === 'trial_grant_only' && candidatePlan?.tools?.length
          ? [...candidatePlan.tools]
          : baseFree?.tools?.length
            ? [...baseFree.tools]
            : [...TOOL_IDS];
      if (providerId !== PLATFORM) {
        const providerState = await freshen(providerId);
        if (isLive(providerState.sub, now)) {
          const providerAllowed = offerableTools(providerState.sub, now);
          if (providerAllowed.length) {
            const filtered = trialTools.filter(t => providerAllowed.includes(t));
            if (filtered.length) trialTools = filtered;
          }
        }
      }

      const syntheticTrialPlan = {
        id: baseFree?.id || `${providerId}__trial`,
        ownerId: providerId,
        audience: account.role === 'ADMIN' ? 'admin' : 'user',
        kind: 'trial',
        name:
          mode === 'trial_grant_only' && candidatePlan
            ? {
                en: `${candidatePlan.name?.en || 'Plan'} (Free Trial)`,
                ar: `${candidatePlan.name?.ar || candidatePlan.name?.en || 'باقة'} (تجربة مجانية)`,
              }
            : baseFree?.name?.en
              ? baseFree.name
              : { en: 'Free trial', ar: 'تجربة مجانية' },
        billingType: 'fixed',
        durationDays,
        price: 0,
        currency: candidatePlan?.currency || baseFree?.currency || 'USD',
        credits: grantCredits,
        aiCredits: grantCredits,
        emailCredits: grantEmailCredits,
        tools: trialTools,
        channels: baseFree?.channels ?? [],
        limits: {
          ...(candidatePlan?.limits || baseFree?.limits || { seats: 1, clients: 0 }),
          ...(requestedTierClients ? { clients: requestedTierClients } : {}),
        },
        ...(isBusinessSetup ? { businessSetupPackage: true } : {}),
        ...(candidatePlan?.officialPlanKey ? { officialPlanKey: candidatePlan.officialPlanKey } : {}),
      };

      await enforceClientLimit(providerId, account.uid);
      const { wallet: existingWallet } = await freshen(account.uid);
      const wallet = existingWallet ?? newWallet(account.uid, account.role, providerId);
      wallet.providerId = providerId;
      if (grantCredits > 0 || grantEmailCredits > 0) {
        await transfer(
          wallet,
          providerId,
          grantCredits,
          'grant',
          `Registration trial & signup grant · ${durationDays}d`,
          { refType: 'registration_link_trial', refId: linkId || syntheticTrialPlan.id },
          grantEmailCredits,
        );
      }

      const end = addDays(now, durationDays);
      const sub = {
        id: account.uid,
        subscriberId: account.uid,
        subscriberRole: account.role,
        subscriberName: account.name,
        subscriberEmail: account.email,
        providerId,
        planId: syntheticTrialPlan.id,
        plan: planSnapshot(syntheticTrialPlan),
        status: 'trialing',
        isComplimentary: false,
        paidAmount: 0,
        grantSource: 'admin_registration_link',
        ...(linkId ? { registrationLinkId: linkId } : {}),
        ...(candidatePlan ? { recommendedPlanId: candidatePlan.id } : {}),
        startedAt: now,
        trialStartedAt: now,
        currentPeriodStart: now,
        currentPeriodEnd: end,
        expiresAt: end,
        creditCycleStart: now,
        creditCycleEnd: cycleEndFrom(now, end),
        trialUsedAt: now,
        autoRenew: false,
        extraSeats: 0,
        extraTools: [],
        renewals: 0,
        creditBlocked: false,
        createdAt: existingSub?.createdAt ?? now,
      };
      saveWallet(wallet);
      saveSub(sub);
      return {
        assigned: true,
        mode: mode === 'payment_required' ? 'payment_required_with_trial' : 'trial_grant_only',
        paidAmount: 0,
        subscription: sub,
        requiresCheckout: mode === 'payment_required',
        checkoutPlanId: candidatePlan?.id ?? null,
      };
    },

    async requestPlan() {
      const providerId = providerOf(actor);
      const plan = await providerPlan(data.planId, providerId, ['plan']);
      if (!plan.visible) fail('not-found', 'This plan is not available.');
      const { sub } = await freshen(actor.uid);
      const renewal = isLive(sub, now) && sub.planId === plan.id;
      if (renewal && !sub.currentPeriodEnd) fail('failed-precondition', 'Lifetime plans never expire and do not need renewal.');
      return { request: await createRequest(providerId, plan, renewal ? 'renewal' : 'plan', 1) };
    },

    async requestAddon() {
      const providerId = providerOf(actor);
      const isDynamicUnit = Boolean(data.isDynamic || data.planId === 'dynamic_units');
      let plan;
      if (isDynamicUnit) {
        const credits = int(data.credits ?? 100, 'Credits', 1, 10000000);
        const price = Math.max(0, Math.round(Number(data.price ?? data.totalAmount ?? 0) * 100) / 100);
        const currency = CURRENCIES.includes(data.currency) ? data.currency : 'USD';
        plan = {
          id: 'dynamic_units', ownerId: providerId, kind: 'addon',
          name: { en: `${credits.toLocaleString()} Custom Credits`, ar: `${credits.toLocaleString()} رصيد مخصص` },
          price, currency, billingType: 'once', credits, addonType: 'credits', status: 'active', visible: true, tools: []
        };
      } else {
        plan = await providerPlan(data.planId, providerId, ['addon']);
        if (!plan.visible) fail('not-found', 'This add-on is not available.');
      }
      const { sub } = await freshen(actor.uid);
      if (!isLive(sub, now)) fail('failed-precondition', 'An active subscription is required before requesting add-ons.');
      const effectiveQty = isDynamicUnit ? 1 : int(data.quantity ?? 1, 'Quantity', 1, 100);
      return { request: await createRequest(providerId, plan, 'addon', effectiveQty) };
    },

    async cancelRequest() {
      const request = await store.get(`billingRequests/${identifier(data.requestId, 'request')}`);
      if (!request || request.requesterId !== actor.uid) fail('not-found', 'Request not found.');
      if (request.status !== 'pending') fail('failed-precondition', 'Only pending requests can be cancelled.');
      await releaseCoupon(request);
      const cancelled = { ...request, status: 'cancelled', decidedAt: now, decidedBy: actor.uid };
      writeRequest(request.id, cancelled);
      await writeInvoiceForRequest(cancelled, 'cancelled');
      return { success: true };
    },

    async attachReceipt() {
      const requestId = identifier(data.requestId, 'request');
      const request = await store.get(`billingRequests/${requestId}`);
      if (!request) fail('not-found', 'Request not found.');
      const isRequester = request.requesterId === actor.uid;
      const isProvider = canDecide(request.providerId);
      if (!isRequester && !isProvider) fail('permission-denied', 'You cannot update this request.');

      const rawReceipt = data.receiptUrl || data.receiptPath || data.imageUrl || data.fileUrl || data.receipt || '';
      const receiptUrl = cleanReceipt(rawReceipt);
      const rawName = data.receiptName || data.fileName || data.receiptFileName || '';
      const receiptName = text(rawName, 200, 'Receipt file name') || '';
      const transactionId = data.transactionId ? text(data.transactionId, 120, 'Transaction ID') : request.transactionId;

      const updated = {
        ...request,
        receiptUrl: receiptUrl || request.receiptUrl || '',
        receiptPath: receiptUrl || request.receiptPath || '',
        imageUrl: receiptUrl || request.imageUrl || '',
        fileUrl: receiptUrl || request.fileUrl || '',
        receiptName: receiptName || request.receiptName || 'receipt',
        fileName: receiptName || request.fileName || 'receipt',
        transactionId: transactionId || request.transactionId || '',
        updatedAt: now,
      };
      writeRequest(requestId, updated);
      return { success: true, request: updated };
    },

    async decideRequest() {
      const request = await store.get(`billingRequests/${identifier(data.requestId, 'request')}`);
      if (!request) fail('not-found', 'Request not found.');
      if (!canDecide(request.providerId)) fail('permission-denied', 'You cannot decide on this request.');
      if (request.status !== 'pending') fail('failed-precondition', 'This request was already processed.');
      const rawDecision = typeof data.decision === 'string' ? data.decision.toLowerCase().trim() : '';
      const isReject = rawDecision === 'reject' || rawDecision === 'rejected';
      const isApprove = rawDecision === 'approve' || rawDecision === 'approved';
      if (isReject) {
        const reason = text(data.reason, 300, 'Rejection reason', true);
        await releaseCoupon(request);
        const rejected = { ...request, status: 'rejected', reason, decidedAt: now, decidedBy: actor.uid };
        writeRequest(request.id, rejected);
        await writeInvoiceForRequest(rejected, 'rejected');
        return { success: true };
      }
      if (!isApprove) fail('invalid-argument', 'Choose approve or reject.');
      const reason = text(data.reason, 300, 'Reason', false);
      const target = await store.get(`users/${request.requesterId}`);
      if (target?.status === 'Deleted' || target?.deletedAt) fail('failed-precondition', 'This account has been deleted.');
      requireIndependentBilling(target);
      if (request.type === 'wallet_topup') {
        const topupAccount = { uid: request.requesterId, role: request.requesterRole, name: request.requesterName || target?.name, email: request.requesterEmail };
        // The customer pays `total` (after any coupon discount) and receives `creditAmount` (face value + bonus).
        await creditCommunicationWallet(topupAccount, request.providerId, request.creditAmount ?? request.total, request.currency ?? request.plan?.currency ?? WALLET_CURRENCY, 'Wallet top-up', { ref_type: 'request', ref_id: request.id, payment_method: request.paymentMethod ?? 'manual', ...(request.coupon?.code ? { coupon_code: request.coupon.code } : {}) });
        const approvedTopup = { ...request, status: 'approved', reason, decidedAt: now, decidedBy: actor.uid };
        writeRequest(request.id, approvedTopup);
        await writeInvoiceForRequest(approvedTopup, 'paid');
        return { success: true };
      }
      const isDynamic = request.planId === 'dynamic_units';
      const basePlan = isDynamic ? request.plan : await providerPlan(request.planId, request.providerId, request.type === 'addon' ? ['addon'] : ['plan']);
      const plan =
        !isDynamic && request.type !== 'addon' && (request.requestedTierAccounts || request.businessSetupPackage)
          ? {
              ...basePlan,
              price: request.total ?? basePlan.price,
              limits: {
                ...(basePlan.limits || {}),
                ...(request.requestedTierAccounts ? { clients: Number(request.requestedTierAccounts) } : {}),
              },
              ...(request.businessSetupPackage ? { businessSetupPackage: true } : {}),
            }
          : basePlan;
      const account = { uid: request.requesterId, role: request.requesterRole, name: request.requesterName, email: request.requesterEmail };
      const ref = { refType: 'request', refId: request.id };

      if (request.addons && request.addons.length > 0) {
        if (request.type !== 'addon') {
          await startPeriod(account, request.providerId, plan, 'plan', ref);
        }
        for (const addon of request.addons) {
          await applyAddonItem(account, request.providerId, addon, ref);
        }
      } else if (request.type === 'addon') {
        await applyAddon(account, request.providerId, plan, request.quantity ?? 1, ref);
      } else {
        await startPeriod(account, request.providerId, plan, 'plan', ref);
      }
      await grantCouponBonus(account, request.providerId, request, ref);
      const approved = { ...request, status: 'approved', reason, decidedAt: now, decidedBy: actor.uid };
      writeRequest(request.id, approved);
      await writeInvoiceForRequest(approved, 'paid');
      return { success: true };
    },

    async assignPlan() {
      if (!MANAGERS.includes(role)) fail('permission-denied', 'Only administrators can assign plans.');
      const { account, providerId } = await managedAccount(data.subscriberId);
      const plan = await providerPlan(data.planId, providerId, ['plan', 'addon']);
      const ref = { refType: 'assignment', refId: plan.id };
      const subscription = plan.kind === 'addon' ? await applyAddon(account, providerId, plan, int(data.quantity ?? 1, 'Quantity', 1, 100), ref) : await startPeriod(account, providerId, plan, 'plan', ref);
      return { subscription };
    },

    async transferCredits() {
      if (role !== 'ADMIN') fail('permission-denied', 'Only admins can transfer credits to their clients.');
      const { account, providerId } = await managedAccount(data.subscriberId);
      if (providerId !== actor.uid) fail('permission-denied', 'You can only transfer credits to your own clients.');
      const credits = int(data.amount, 'Credits', 1, 10000000);
      const reason = text(data.reason, 200, 'Reason') || 'Manual credit transfer';
      const { sub, wallet: existing } = await freshen(account.uid);
      if (!isLive(sub, now)) fail('failed-precondition', 'The client needs an active subscription to receive credits.');
      const wallet = existing ?? newWallet(account.uid, account.role, providerId);
      const email = data.bucket === 'email';
      await transfer(wallet, providerId, email ? 0 : credits, 'topup', `${reason} (expires at cycle end)`, { refType: 'transfer' }, email ? credits : 0);
      saveWallet(wallet);
      return { wallet };
    },

    async adjustCredits() {
      if (role !== 'SUPER_ADMIN') fail('permission-denied', 'Only the platform owner can adjust credits.');
      const { account, providerId } = await managedAccount(data.subscriberId);
      const delta = int(data.amount, 'Adjustment', -10000000, 10000000);
      if (!delta) fail('invalid-argument', 'Enter a non-zero adjustment.');
      const reason = text(data.reason, 200, 'Reason', true);
      const wallet = (await freshen(account.uid)).wallet ?? newWallet(account.uid, account.role, providerId);
      const bucket = data.bucket === 'email' ? 'email' : 'ai';
      const balance = creditBalance(wallet, bucket) + delta;
      if (balance < 0) fail('failed-precondition', 'The adjustment would make the balance negative.');
      wallet[creditField(bucket)] = balance;
      entry(wallet, 'adjustment', delta, reason, { refType: 'adjustment', bucket });
      saveWallet(wallet);
      return { wallet };
    },

    /** Server-only usage deduction. Pricing, payer, and entitlement are resolved in this transaction. */
    async checkUsage() { return handlers.consume(true); },

    async consume(checkOnly = false) {
      if (role !== 'SYSTEM') fail('permission-denied', 'Usage can only be recorded by the server.');
      const subscriberId = identifier(data.subscriberId, 'account');
      const account = await store.get(`users/${subscriberId}`);
      const agency = account?.accountType === 'agency';
      if (agency && account.status !== 'Active') fail('permission-denied', 'An active Agency user account is required.');
      if (data.action && (!account || account.deletedAt || /^(suspended|deactivated|deleted|inactive|pending)$/i.test(account.status ?? ''))) fail('permission-denied', 'An active account is required.');
      const payer = agency ? await agencyPayer(account) : { uid: subscriberId, role: account?.role };
      const eventId = identifier(data.idempotencyKey, 'usage event');
      const action = data.action;
      if (action && !creditActions.includes(action)) fail('invalid-argument', 'Unknown credit action.');
      const bucket = action ? creditBucket(action) : 'ai';
      const entryId = action ? `usage_${subscriberId.length}_${subscriberId}_${action}_${eventId}` : agency ? `usage_agency_${subscriberId}_${eventId}` : `usage_${eventId}`;
      if (!checkOnly && await store.get(`billingLedger/${entryId}`)) return { duplicate: true };
      const { sub, wallet } = await freshen(payer.uid);
      if (!isLive(sub, now) && !(payer.role === 'SUPER_ADMIN' && !sub)) fail('failed-precondition', 'No active subscription. Renew to continue using this feature.');
      if (agency && sub && data.tool && sub.plan?.tools?.length && !entitledTools(sub, now).includes(data.tool)) fail('failed-precondition', 'The Platform Admin plan does not include this tool.');
      const preWalletBalance = Math.max(0, Number(wallet?.balance || 0));
      const emailEntitled = bucket !== 'email'
        || !sub?.plan?.channels?.length
        || sub.plan.channels.includes('email')
        || sub.plan.channels.includes('email-sms')
        || preWalletBalance > 0;
      if (sub?.plan?.channels?.length && (action || agency && data.usageType === 'ai') && !emailEntitled) fail('failed-precondition', `Your plan does not include ${bucket === 'ai' ? 'AI' : 'email'} usage. Upgrade to continue.`);
      const providerId = agency ? payer.role === 'SUPER_ADMIN' ? PLATFORM : payer.uid : sub?.providerId ?? providerOf(account ?? {});
      const settings = action ? await store.get(creditSettingsPath(providerId)) : null;
      const rule = action ? creditRule(action, settings?.rules) : null;
      if (rule && !rule.enabled) fail('failed-precondition', `${CREDIT_ACTIONS[action][2]} is disabled by your billing administrator.`);
      const credits = rule ? rule.weight * int(data.quantity ?? 1, 'Usage quantity', 1, 10000) : int(data.amount, 'Credits', 1, 1000000);
      let activeWallet = wallet;
      let available = creditBalance(activeWallet, bucket);
      const emailAvail = bucket === 'email' ? Math.max(0, Number(activeWallet?.emailCredits || 0)) : 0;
      const generalAvail = bucket === 'email' ? Math.max(0, Number(activeWallet?.balance || 0)) : 0;
      const effectiveAvailable = bucket === 'email' ? emailAvail + generalAvail : available;
      if (bucket === 'ai' && available < credits && !checkOnly && isLive(sub, now)) {
        const recharged = await tryAutoRechargeCredits(payer.uid, sub, activeWallet, credits);
        if (recharged.recharged) {
          activeWallet = recharged.wallet;
          available = creditBalance(activeWallet, bucket);
        }
      }
      if (effectiveAvailable < credits) fail('resource-exhausted', action
        ? bucket === 'email'
          ? `Not enough credits to send email (email credits: ${emailAvail}, workspace credits: ${generalAvail}, required: ${credits}). ${agency ? 'Ask your billing administrator to top up or upgrade.' : 'Upgrade your plan or request a credit add-on to continue.'}`
          : `Not enough AI credits. ${agency ? 'Ask your billing administrator to top up or upgrade.' : 'Upgrade your plan or request a credit add-on to continue.'}`
        : 'Not enough credits. Request a credit add-on to continue.', action ? { creditBucket: bucket, shared: agency, accountRole: account.role } : undefined);
      if (checkOnly) return { balance: effectiveAvailable };
      const chargedWallet = activeWallet ?? newWallet(payer.uid, payer.role, sub?.providerId ?? PLATFORM);
      let fallbackFromAiCredits = 0;
      let finalBalance = available - credits;
      if (bucket === 'email' && emailAvail < credits) {
        fallbackFromAiCredits = credits - emailAvail;
        chargedWallet.emailCredits = 0;
        chargedWallet.balance = Math.max(0, generalAvail - fallbackFromAiCredits);
        finalBalance = 0;
      } else {
        chargedWallet[creditField(bucket)] = available - credits;
      }
      const description = action ? CREDIT_ACTIONS[action][2] : text(data.description, 200, 'Description') || 'Service usage';
      entry(chargedWallet, 'usage', -credits, description, { entryId, refType: 'usage', refId: eventId, usageType: action ? bucket : text(data.usageType, 40, 'Usage type'), ...(action ? { action, bucket, pricingProviderId: providerId, cycleStart: sub?.creditCycleStart ?? null } : {}), ...(fallbackFromAiCredits > 0 ? { fallbackFromAiCredits } : {}), ...(agency ? { subscriberId, workspaceId: account.tenantId ?? null } : {}) });
      saveWallet(chargedWallet);
      if (bucket === 'ai' && isLive(sub, now)) {
        const postRecharge = await tryAutoRechargeCredits(payer.uid, sub, chargedWallet, null);
        if (postRecharge.recharged) finalBalance = creditBalance(postRecharge.wallet, bucket);
      }
      return action ? { balance: finalBalance, entryId, ...(fallbackFromAiCredits > 0 ? { fallbackFromAiCredits, workspaceBalance: chargedWallet.balance } : {}) } : { balance: finalBalance };
    },

    async refundEmailUsage() {
      if (role !== 'SYSTEM') fail('permission-denied', 'Usage can only be reversed by the server.');
      const debitId = identifier(data.entryId, 'usage entry', 512);
      const debit = await store.get(`billingLedger/${debitId}`);
      if (debit?.bucket !== 'email' || debit.type !== 'usage' || debit.amount >= 0) return { refunded: false };
      const entryId = `refund_${debitId}`;
      if (await store.get(`billingLedger/${entryId}`)) return { refunded: false };
      const { sub, wallet } = await freshen(debit.walletId);
      if (!wallet || (sub?.creditCycleStart ?? null) !== debit.cycleStart || sub && !isLive(sub, now)) return { refunded: false };
      const fallbackRefund = Math.max(0, Number(debit.fallbackFromAiCredits || 0));
      const emailRefund = Math.max(0, -debit.amount - fallbackRefund);
      wallet.emailCredits = creditBalance(wallet, 'email') + emailRefund;
      if (fallbackRefund > 0) wallet.balance = creditBalance(wallet, 'ai') + fallbackRefund;
      entry(wallet, 'refund', -debit.amount, 'Email delivery rejected', { entryId, bucket: 'email', action: debit.action, refType: 'usage', refId: debitId, ...(fallbackRefund > 0 ? { fallbackFromAiCredits: fallbackRefund } : {}) });
      saveWallet(wallet);
      return { refunded: true };
    },

    async sharedBilling() {
      if (actor.accountType !== 'agency') fail('permission-denied', 'An Agency user account is required.');
      const payer = await agencyPayer(actor);
      const { sub, wallet } = await freshen(payer.uid);
      const communications = await store.get(`communicationWallets/${payer.uid}`);
      return {
        active: isLive(sub, now) || payer.role === 'SUPER_ADMIN' && !sub,
        credits: wallet?.balance ?? 0,
        ...(wallet?.emailCredits !== undefined ? { emailCredits: wallet.emailCredits } : {}),
        communicationBalance: communications ? Math.max(0, round4(communications.balance - (communications.held ?? 0))) : 0,
        currency: communications?.currency ?? WALLET_CURRENCY,
      };
    },

    /** The caller's Communication Wallet history. Provider cost and margin are only returned to administrators. */
    async walletLedger() {
      const showCost = role === 'ADMIN' || role === 'SUPER_ADMIN';
      const own = await store.query('communicationLedger', 'subscriber_id', actor.uid);
      const shared = showCost ? await store.query('communicationLedger', 'wallet_id', actor.uid) : [];
      const rows = [...new Map([...own, ...shared].map(row => [row.id, row])).values()];
      const entries = rows.filter(row => row.status !== 'failed')
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 200)
        .map(row => ({
          id: row.id, created_at: row.created_at, usage_type: row.usage_type, channel: row.channel ?? null, description: row.description ?? '',
          status: row.status, amount: row.amount ?? 0, balance_after: row.balance_after ?? null, currency: row.currency, quantity: row.quantity ?? 0,
          customer_charge: row.customer_charge ?? 0, ...(showCost ? { provider_cost: row.provider_cost ?? 0, margin: row.margin ?? 0 } : {}),
        }));
      return { entries };
    },

    /**
     * Request a Communication Wallet top-up from the provider (Admin → platform, User → Admin).
     * Mirrors plan checkout: manual transfers (with receipt) wait for approval in `billingRequests`;
     * confirmed gateway payments are credited instantly. Coupons reduce `total` (what is paid) and/or
     * add a bonus to `creditAmount` (what the wallet receives).
     */
    async requestWalletTopup() {
      const providerId = providerOf(actor);
      const value = amount(data.amount, 'Top-up amount');
      if (value < 1 || value > 100000) fail('invalid-argument', 'Top-up amount must be between 1 and 100,000.');
      const currency = data.currency === undefined ? WALLET_CURRENCY : data.currency;
      if (currency !== WALLET_CURRENCY) fail('invalid-argument', `Wallet top-ups are processed in ${WALLET_CURRENCY}.`);
      const key = typeof data.idempotencyKey === 'string' && /^[\w-]{8,80}$/.test(data.idempotencyKey) ? data.idempotencyKey : store.id();
      const id = `topup_${actor.uid}_${key}`;
      const existing = await store.get(`billingRequests/${id}`);
      if (existing) return { request: existing, duplicate: true };
      const isGatewayInstant = data.paymentType === 'gateway' && data.gatewayPaid === true;

      // Prevent sending new top-up request until admin approves or rejects previous pending request
      if (!isGatewayInstant) {
        const pendingList = await store.query('billingRequests', 'requesterId', actor.uid);
        let activePending = pendingList.find(r => r && r.type === 'wallet_topup' && r.status === 'pending');
        if (!activePending && actor.email) {
          const emailList = await store.query('billingRequests', 'requesterEmail', actor.email);
          activePending = emailList.find(r => r && r.type === 'wallet_topup' && r.status === 'pending');
        }
        if (activePending) fail('failed-precondition', 'You already have a pending top-up request awaiting approval.');
      }

      const resolved = data.couponCode ? await resolveCoupon(providerId, data.couponCode, 'wallet_topup', value, currency) : null;
      const payable = resolved ? resolved.payable : value;
      const creditAmount = round2(value + (resolved?.bonus ?? 0));
      const paymentMethod = text(data.paymentMethod, 60, 'Payment method') || (isGatewayInstant ? 'gateway' : 'manual');
      const receiptUrl = cleanReceipt(data.receiptUrl || data.receipt || '');
      const receiptName = text(data.receiptName, 200, 'Receipt file name') || '';
      const label = `${value.toFixed(2)} ${currency}`;
      const invoiceId = `inv_${id}`;
      const invoiceNumber = formatInvoiceNumber(id, now);
      const request = {
        id, invoiceId, invoiceNumber, requesterId: actor.uid, requesterRole: actor.role, requesterName: actor.name ?? '', requesterEmail: actor.email ?? '',
        providerId, type: 'wallet_topup', planId: 'wallet_topup', quantity: 1,
        plan: { name: { en: `Wallet top-up · ${label}`, ar: `شحن المحفظة · ${label}` }, kind: 'addon', price: payable, currency, credits: 0, billingType: 'once', addonType: null },
        mainPlanPrice: 0, addons: [], subtotal: value, discount: resolved?.discount ?? 0, totalAmount: payable, total: payable, creditAmount, currency,
        coupon: resolved ? redeemCoupon(resolved, id) : null,
        note: text(data.note, 300, 'Note'), status: isGatewayInstant ? 'approved' : 'pending', createdAt: now,
        paymentMethod, paymentType: data.paymentType === 'gateway' ? 'gateway' : 'manual',
        receiptUrl, receiptPath: receiptUrl, imageUrl: receiptUrl, fileUrl: receiptUrl, receiptName, fileName: receiptName,
        transactionId: text(data.transactionId, 120, 'Transaction ID') || '',
        ...(isGatewayInstant ? { decidedAt: now, decidedBy: 'gateway-webhook' } : {}),
      };
      if (isGatewayInstant) {
        await creditCommunicationWallet(actor, providerId, creditAmount, currency, 'Wallet top-up', { ref_type: 'gateway_payment', ref_id: id, payment_method: paymentMethod, ...(request.coupon ? { coupon_code: request.coupon.code } : {}) });
      }
      writeRequest(id, request);
      await writeInvoiceForRequest(request, isGatewayInstant ? 'paid' : 'pending');
      return { request };
    },

    /** Super Admin manual correction of a Communication Wallet. The ledger entry is the audit record. */
    async adjustWallet() {
      if (role !== 'SUPER_ADMIN') fail('permission-denied', 'Only the platform owner can adjust communication wallets.');
      const { account, providerId } = await managedAccount(data.subscriberId);
      const delta = Math.round(Number(data.amount) * 100) / 100;
      if (!Number.isFinite(delta) || !delta || Math.abs(delta) > 100000) fail('invalid-argument', 'Enter a non-zero adjustment up to 100,000.');
      const reason = text(data.reason, 200, 'Reason', true);
      const wallet = await commWallet(account.uid, account.role, providerId);
      if (round4(wallet.balance - (wallet.held ?? 0) + delta) < 0) fail('failed-precondition', 'The adjustment would make the available balance negative.');
      wallet.balance = round4(wallet.balance + delta);
      commEntry(wallet, { usage_type: 'manual_adjustment', amount: delta, balance_after: wallet.balance, description: reason, ref_type: 'adjustment' });
      saveCommWallet(wallet);
      return { wallet };
    },

    /** Toggle automatic subscription renewal paid from the Communication Wallet. */
    async setAutoRenew() {
      let targetAccount = actor;
      let targetProviderId = providerOf(actor);
      if (data.subscriberId && data.subscriberId !== actor.uid) {
        if (!MANAGERS.includes(role)) fail('permission-denied', 'Only administrators can manage client auto-renewal.');
        const managed = await managedAccount(data.subscriberId);
        targetAccount = managed.account;
        targetProviderId = managed.providerId;
      } else {
        requireIndependentBilling(actor);
      }
      const enabled = Boolean(data.enabled);
      const wallet = await commWallet(targetAccount.uid, targetAccount.role, targetProviderId);
      wallet.autoRenew = enabled;
      saveCommWallet(wallet);
      const sub = await store.get(`billingSubscriptions/${targetAccount.uid}`);
      if (sub) {
        sub.autoRenew = enabled;
        if (!enabled) sub.autoRenewError = null;
        saveSub(sub);
      }
      return { autoRenew: enabled, wallet, subscription: sub ?? null };
    },

    /** Low-balance threshold and auto-recharge preferences for the Communication Wallet (self or managed client). */
    async saveWalletSettings() {
      let targetAccount = actor;
      let providerId = providerOf(actor);
      if (data.subscriberId && data.subscriberId !== actor.uid) {
        if (!MANAGERS.includes(role)) fail('permission-denied', 'Only administrators can manage client wallet settings.');
        const managed = await managedAccount(data.subscriberId);
        targetAccount = managed.account;
        providerId = managed.providerId;
      }
      const recharge = data.autoRecharge ?? {};
      const below = recharge.below === '' || recharge.below === undefined ? '' : String(amount(recharge.below, 'Low-balance threshold'));
      const topup = recharge.amount === '' || recharge.amount === undefined ? '' : String(amount(recharge.amount, 'Recharge amount'));
      const creditAutoInput = data.creditAutoRecharge && typeof data.creditAutoRecharge === 'object' ? data.creditAutoRecharge : null;
      const creditAuto = creditAutoInput ? {
        enabled: Boolean(creditAutoInput.enabled),
        belowCredits: int(creditAutoInput.belowCredits ?? 100, 'Credit threshold', 1, 10000000),
        addCredits: int(creditAutoInput.addCredits ?? 500, 'Recharge credits', 1, 10000000),
        ...(creditAutoInput.maxPerDay !== undefined && creditAutoInput.maxPerDay !== ''
          ? { maxPerDay: int(creditAutoInput.maxPerDay, 'Daily auto-recharge limit', 1, MAX_AUTO_RECHARGE_DAILY_COUNT) }
          : {}),
        ...(creditAutoInput.maxMonthlyAmount !== undefined && creditAutoInput.maxMonthlyAmount !== ''
          ? { maxMonthlyAmount: amount(creditAutoInput.maxMonthlyAmount, 'Monthly auto-recharge cap') <= MAX_AUTO_RECHARGE_MONTHLY_CAP
            ? amount(creditAutoInput.maxMonthlyAmount, 'Monthly auto-recharge cap')
            : fail('invalid-argument', `Monthly auto-recharge cap cannot exceed ${MAX_AUTO_RECHARGE_MONTHLY_CAP}.`) }
          : {}),
      } : null;
      if (recharge.enabled === true && (!below || Number(below) <= 0 || !topup || Number(topup) <= 0) && !creditAuto?.enabled) {
        fail('failed-precondition', 'Specify a low-balance threshold and recharge amount before enabling automatic recharge.');
      }
      const wallet = await commWallet(targetAccount.uid, targetAccount.role, providerId);
      wallet.autoRecharge = {
        enabled: Boolean(recharge.enabled),
        below,
        amount: topup,
        method: text(recharge.method, 80, 'Payment method') || 'wallet',
      };
      if (creditAuto) wallet.creditAutoRecharge = creditAuto;
      if (typeof data.autoRenew === 'boolean') {
        wallet.autoRenew = data.autoRenew;
        const sub = await store.get(`billingSubscriptions/${targetAccount.uid}`);
        if (sub) {
          sub.autoRenew = data.autoRenew;
          saveSub(sub);
        }
      }
      wallet.lowBalanceThreshold = below ? Number(below) : 0;
      wallet.lowBalance = round4(wallet.balance - (wallet.held ?? 0)) < wallet.lowBalanceThreshold;
      saveCommWallet(wallet);
      return { wallet };
    },

    /** Create or edit a provider coupon (platform coupons for admins, admin coupons for their clients). */
    async saveCoupon() {
      const ownerId = ownerOf();
      const input = data.coupon && typeof data.coupon === 'object' ? data.coupon : (data.code || data.type ? data : {});
      const editing = !!input.id;
      const id = editing ? identifier(input.id, 'coupon') : couponDocId(ownerId, normalizeCouponCode(input.code));
      const existing = await store.get(`billingCoupons/${id}`);
      if (existing && existing.ownerId !== ownerId) fail('permission-denied', 'You cannot edit this coupon.');
      if (editing && !existing) fail('not-found', 'Coupon not found.');
      if (!editing && existing && existing.status !== 'archived') fail('already-exists', `The code ${existing.code} already exists.`);
      const coupon = normalizeCoupon(input, { ownerId, existing: editing ? existing : null, now });
      coupon.createdBy = coupon.createdBy ?? actor.uid;
      store.set(`billingCoupons/${coupon.id}`, coupon);
      return { coupon };
    },

    async setCouponActive() {
      const ownerId = ownerOf();
      const coupon = await store.get(`billingCoupons/${identifier(data.couponId, 'coupon')}`);
      if (!coupon || coupon.ownerId !== ownerId || coupon.status !== 'active') fail('not-found', 'Coupon not found.');
      const updated = { ...coupon, active: data.active === true, updatedAt: now };
      store.set(`billingCoupons/${coupon.id}`, updated);
      return { coupon: updated };
    },

    async archiveCoupon() {
      const ownerId = ownerOf();
      const coupon = await store.get(`billingCoupons/${identifier(data.couponId, 'coupon')}`);
      if (!coupon || coupon.ownerId !== ownerId) fail('not-found', 'Coupon not found.');
      store.set(`billingCoupons/${coupon.id}`, { ...coupon, status: 'archived', active: false, updatedAt: now });
      return { success: true };
    },

    /** Preview a coupon at checkout. The server re-validates when the request is submitted. */
    async validateCoupon() {
      const providerId = providerOf(actor);
      const context = COUPON_SCOPES.includes(data.context) ? data.context : fail('invalid-argument', 'Unknown checkout type.');
      const subtotal = amount(data.amount ?? 0, 'Order amount');
      const currency = context === 'wallet_topup' ? WALLET_CURRENCY : CURRENCIES.includes(data.currency) ? data.currency : 'USD';
      const resolved = await resolveCoupon(providerId, data.code, context, subtotal, currency);
      if (!resolved) fail('invalid-argument', 'Enter a coupon code.');
      const { coupon } = resolved;
      return {
        valid: true,
        coupon: { code: coupon.code, type: coupon.type, value: coupon.value, currency: coupon.currency, description: coupon.description, expiresAt: coupon.expiresAt },
        subtotal: resolved.subtotal, discount: resolved.discount, bonus: resolved.bonus, creditBonus: resolved.bonus, payable: resolved.payable, currency,
      };
    },

    /**
     * Communication Wallet analytics for the billing hub. Super Admin: platform-wide.
     * Admin: their clients' wallets (tenant_id = admin) plus their own agency wallet.
     */
    async walletAnalytics() {
      if (!MANAGERS.includes(role)) fail('permission-denied', 'Only administrators can view wallet analytics.');
      const platform = role === 'SUPER_ADMIN';
      const days = [7, 30, 90, 365].includes(Number(data.days)) ? Number(data.days) : 30;
      let rows, wallets;
      if (platform) {
        rows = await store.list('communicationLedger', { orderBy: 'created_at', limit: 5000 });
        wallets = await store.list('communicationWallets', { limit: 5000 });
      } else {
        const scoped = [
          ...await store.query('communicationLedger', 'tenant_id', actor.uid),
          ...await store.query('communicationLedger', 'subscriber_id', actor.uid),
          ...await store.query('communicationLedger', 'wallet_id', actor.uid),
        ];
        rows = [...new Map(scoped.map(row => [row.id, row])).values()];
        const own = await store.get(`communicationWallets/${actor.uid}`);
        wallets = [...(own ? [{ ...own, id: actor.uid }] : []), ...(await store.query('communicationWallets', 'providerId', actor.uid))];
      }
      const report = buildWalletAnalytics(rows, wallets, { now, days });
      const ids = report.accounts.slice(0, 60).map(account => account.id);
      const names = {};
      for (const uid of ids) {
        const user = await store.get(`users/${uid}`);
        if (user) names[uid] = { name: user.name || user.displayName || '', email: user.email || '', role: user.role || '' };
      }
      for (const account of report.accounts) Object.assign(account, names[account.id] ?? {});
      for (const entry of report.entries) { const who = names[entry.subscriber_id]; if (who) entry.account_name = who.name || who.email; }
      return { scope: platform ? 'platform' : 'provider', ...report };
    },

    /**
     * Read-only preflight check before initiating an external payment gateway session (Paymob / Stripe).
     * Ensures plan/add-on/coupon/subscription eligibility without creating a `pending` manual-review request.
     */
    async validateGatewayCheckout() {
      const providerId = providerOf(actor);
      const checkoutType = data.checkoutType === 'wallet_topup' ? 'wallet_topup' : data.checkoutType === 'addon' ? 'addon' : 'plan';

      if (checkoutType === 'wallet_topup') {
        const rawVal = amount(data.amount, 'Top-up amount');
        const sourceCurr = typeof data.currency === 'string' && data.currency.trim() ? data.currency.trim().toUpperCase() : WALLET_CURRENCY;
        const value = sourceCurr === WALLET_CURRENCY ? rawVal : convertMoney(rawVal, sourceCurr, WALLET_CURRENCY);
        if (value < 1 || value > 100000) fail('invalid-argument', 'Top-up amount must be between 1 and 100,000.');
        const resolved = data.couponCode ? await resolveCoupon(providerId, data.couponCode, 'wallet_topup', value, WALLET_CURRENCY) : null;
        const payable = resolved ? resolved.payable : value;
        const creditAmount = round2(value + (resolved?.bonus ?? 0));
        return { valid: true, providerId, checkoutType, payable, creditAmount, currency: WALLET_CURRENCY };
      }

      if (checkoutType === 'addon') {
        const isDynamicUnit = Boolean(data.isDynamic || data.planId === 'dynamic_units');
        let plan;
        if (isDynamicUnit) {
          const credits = int(data.credits ?? 100, 'Credits', 1, 10000000);
          const price = Math.max(0, Math.round(Number(data.price ?? data.totalAmount ?? 0) * 100) / 100);
          const currency = CURRENCIES.includes(data.currency) ? data.currency : 'USD';
          plan = {
            id: 'dynamic_units', ownerId: providerId, kind: 'addon',
            name: { en: `${credits.toLocaleString()} Custom Credits`, ar: `${credits.toLocaleString()} رصيد مخصص` },
            price, currency, billingType: 'once', credits, addonType: 'credits', status: 'active', visible: true, tools: [],
          };
        } else {
          plan = await providerPlan(data.planId, providerId, ['addon']);
          if (!plan.visible) fail('not-found', 'This add-on is not available.');
        }
        const sub = await store.get(`billingSubscriptions/${actor.uid}`);
        if (!isLive(sub, now)) fail('failed-precondition', 'An active subscription is required before requesting add-ons.');
        const quantity = isDynamicUnit ? 1 : int(data.quantity ?? 1, 'Quantity', 1, 100);
        const totalAmount = Math.round((plan.price * quantity) * 100) / 100;
        const resolved = data.couponCode ? await resolveCoupon(providerId, data.couponCode, 'addon', totalAmount, plan.currency) : null;
        return { valid: true, providerId, checkoutType, payable: resolved ? resolved.payable : totalAmount, currency: plan.currency };
      }

      const plan = await providerPlan(data.planId, providerId, ['plan']);
      if (!plan.visible) fail('not-found', 'This plan is not available.');
      const sub = await store.get(`billingSubscriptions/${actor.uid}`);
      const renewal = isLive(sub, now) && sub.planId === plan.id;
      if (renewal && !sub.currentPeriodEnd) fail('failed-precondition', 'Lifetime plans never expire and do not need renewal.');
      await enforceClientLimit(providerId, actor.uid);
      const rawAddons = Array.isArray(data.addons) ? data.addons : [];
      if (rawAddons.length > 50) fail('invalid-argument', 'Choose up to 50 add-ons.');
      let addonsTotal = 0;
      for (const item of rawAddons) {
        const qty = int(item?.qty ?? 1, 'Add-on quantity', 1, 1000);
        if (item?.type === 'unit') {
          int(item.credits, 'AI credits', 1, 10000000);
          addonsTotal += amount(item.price, 'Price');
        } else {
          const addon = await providerPlan(item?.id, providerId, ['addon']);
          if (!addon.visible || addon.currency !== plan.currency) fail('invalid-argument', 'Choose a compatible add-on.');
          addonsTotal += addon.price * qty;
        }
      }
      const totalAmount = Math.round((plan.price + addonsTotal) * 100) / 100;
      const resolved = data.couponCode ? await resolveCoupon(providerId, data.couponCode, 'plan', totalAmount, plan.currency) : null;
      return { valid: true, providerId, checkoutType: renewal ? 'renewal' : 'plan', payable: resolved ? resolved.payable : totalAmount, currency: plan.currency };
    },

    /**
     * Server-only fulfillment invoked after cryptographic verification of Paymob or Stripe payment.
     * Creates an immediately approved billing request + paid invoice and activates the plan, add-on, or wallet top-up.
     */
    async fulfillGatewayBilling() {
      const checkoutType = data.checkoutType === 'wallet_topup' ? 'wallet_topup' : data.checkoutType === 'addon' ? 'addon' : 'plan';
      const cleanSession = String(data.sessionId || '').replace(/[^\w-]/g, '').slice(0, 64);
      if (checkoutType === 'wallet_topup') {
        const providerId = providerOf(actor);
        const rawVal = amount(data.amount, 'Top-up amount');
        const sourceCurr = typeof data.currency === 'string' && data.currency.trim() ? data.currency.trim().toUpperCase() : WALLET_CURRENCY;
        const value = sourceCurr === WALLET_CURRENCY ? rawVal : convertMoney(rawVal, sourceCurr, WALLET_CURRENCY);
        const key = cleanSession || (typeof data.idempotencyKey === 'string' && /^[\w-]{8,80}$/.test(data.idempotencyKey) ? data.idempotencyKey : store.id());
        const id = data.requestId && /^[\w-]{1,150}$/.test(data.requestId) ? data.requestId : `topup_${actor.uid}_${key}`;
        const existing = await store.get(`billingRequests/${id}`);
        if (existing && existing.status === 'approved') return { request: existing, duplicate: true };

        let resolved = null;
        if (data.couponCode) {
          try {
            resolved = await resolveCoupon(providerId, data.couponCode, 'wallet_topup', value, WALLET_CURRENCY);
          } catch {
            resolved = null;
          }
        }
        const payable = resolved ? resolved.payable : value;
        const creditAmount = round2(value + (resolved?.bonus ?? 0));
        const paymentMethod = text(data.paymentMethod, 60, 'Payment method') || 'Gateway';
        const label = `${value.toFixed(2)} ${WALLET_CURRENCY}`;
        const invoiceId = existing?.invoiceId || `inv_${id}`;
        const invoiceNumber = existing?.invoiceNumber || formatInvoiceNumber(id, now);
        const request = {
          ...(existing || {}),
          id, invoiceId, invoiceNumber, requesterId: actor.uid, requesterRole: actor.role, requesterName: actor.name ?? '', requesterEmail: actor.email ?? '',
          providerId, type: 'wallet_topup', planId: 'wallet_topup', quantity: 1,
          plan: { name: { en: `Wallet top-up · ${label}`, ar: `شحن المحفظة · ${label}` }, kind: 'addon', price: payable, currency: WALLET_CURRENCY, credits: 0, billingType: 'once', addonType: null },
          mainPlanPrice: 0, addons: [], subtotal: value, discount: resolved?.discount ?? 0, totalAmount: payable, total: payable, creditAmount, currency: WALLET_CURRENCY,
          coupon: resolved ? redeemCoupon(resolved, id) : (existing?.coupon ?? null),
          note: text(data.note, 300, 'Note'), status: 'approved', createdAt: existing?.createdAt || now,
          decidedAt: now, decidedBy: text(data.decidedBy, 60, 'Decided by') || 'gateway-webhook',
          paymentMethod, paymentType: 'gateway',
          receiptUrl: '', receiptPath: '', imageUrl: '', fileUrl: '', receiptName: '', fileName: '',
          transactionId: text(data.transactionId, 120, 'Transaction ID') || cleanSession || id,
          ...(data.gatewayPayment && typeof data.gatewayPayment === 'object' ? { gatewayPayment: data.gatewayPayment } : {}),
          ...(data.paymobSessionId ? { paymobSessionId: String(data.paymobSessionId) } : {}),
          ...(data.stripeSessionId ? { stripeSessionId: String(data.stripeSessionId) } : {}),
        };
        await creditCommunicationWallet(actor, providerId, creditAmount, WALLET_CURRENCY, `Wallet top-up (${paymentMethod})`, {
          ref_type: 'gateway_payment',
          ref_id: id,
          payment_method: paymentMethod,
          ...(request.coupon?.code ? { coupon_code: request.coupon.code } : {}),
        });
        writeRequest(id, request);
        await writeInvoiceForRequest(request, 'paid');
        return { request };
      }

      internalGatewayFulfillment = true;
      if (checkoutType === 'addon') {
        return handlers.requestAddon();
      }
      return handlers.requestPlan();
    },
  };

  // Preserve the existing approval queue and atomically expose add-on requests
  // under the dedicated collection using the same ID and lifecycle status.
  function cleanReceipt(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return '';
    const value = raw.trim();
    if (value.startsWith('data:') && value.length > 900000) fail('invalid-argument', 'Receipt image is too large. Please upload an image under 650 KB or try again so it can be stored in cloud storage.');
    if (!value.startsWith('data:') && value.length > 4000) fail('invalid-argument', 'Invalid receipt link.');
    return value;
  }

  function writeRequest(id, request) {
    store.set(`billingRequests/${id}`, request);
    if (request.type === 'addon') store.set(`add_on_requests/${id}`, request);
  }

  async function createRequest(providerId, plan, type, quantity) {
    const rawReceipt = data.receiptUrl || data.receiptPath || data.imageUrl || data.fileUrl || data.receipt || data.url || data.attachmentUrl || data.documentUrl || '';
    const receiptUrl = cleanReceipt(rawReceipt);
    const rawName = data.receiptName || data.fileName || data.receiptFileName || data.name || '';
    const receiptName = text(rawName, 200, 'Receipt file name') || '';
    const rawAddons = Array.isArray(data.addons) ? data.addons : [];
    if (rawAddons.length > 50) fail('invalid-argument', 'Choose up to 50 add-ons.');
    const cleanedAddons = await Promise.all(rawAddons.map(async item => {
      const qty = int(item?.qty ?? 1, 'Add-on quantity', 1, 1000);
      if (item?.type === 'unit') {
        return {
          id: 'dynamic_units', type: 'unit', qty, addonType: 'credits',
          credits: int(item.credits, 'AI credits', 1, 10000000), price: amount(item.price, 'Price'), name: 'Custom AI credits',
        };
      }
      const addon = await providerPlan(item?.id, providerId, ['addon']);
      if (!addon.visible || addon.currency !== plan.currency || type === 'addon' && addon.id !== plan.id) fail('invalid-argument', 'Choose a compatible add-on.');
      return {
        id: addon.id, type: 'fixed', qty, addonType: addon.addonType, addonTool: addon.addonTool,
        credits: addon.addonType === 'seats' ? (addon.addonSeats ?? 1) * qty : addon.aiCredits ?? addon.credits ?? 0,
        emailCredits: addon.emailCredits ?? 0, price: addon.price, name: addon.name,
      };
    }));

    const mainPlanPrice = type === 'addon' ? 0 : Math.round(plan.price * quantity * 100) / 100;
    const addonsTotal = cleanedAddons.reduce((sum, item) => sum + (item.price * (item.type === 'unit' ? 1 : item.qty)), 0);
    const totalAmount = Math.round((type === 'addon' && !cleanedAddons.length ? (plan.price * quantity) : (mainPlanPrice + addonsTotal)) * 100) / 100;

    const isWalletPayment = data.paymentType === 'wallet';
    const isGatewayInstant = internalGatewayFulfillment && data.paymentType === 'gateway' && data.gatewayPaid === true;
    const cleanGatewaySession = isGatewayInstant && typeof data.sessionId === 'string'
      ? data.sessionId.replace(/[^\w-]/g, '').slice(0, 80)
      : '';
    const explicitGatewayId = isGatewayInstant && typeof data.requestId === 'string' && /^[\w-]{1,150}$/.test(data.requestId)
      ? data.requestId
      : (cleanGatewaySession ? `gtw_${cleanGatewaySession}` : '');
    if (isGatewayInstant && explicitGatewayId) {
      const existingApproved = await store.get(`billingRequests/${explicitGatewayId}`);
      if (existingApproved && existingApproved.status === 'approved') return existingApproved;
    }

    const allOpenForPlan = (await store.query('billingRequests', 'requesterId', actor.uid)).filter(
      item => item && item.status === 'pending' && item.planId === plan.id
    );
    const open = allOpenForPlan.find(item => !isUnfulfilledGatewayRow(item)) ?? allOpenForPlan[0];
    if (open && !isWalletPayment && !isGatewayInstant && isUnfulfilledGatewayRow(open) && data.paymentType !== 'gateway') {
      await releaseCoupon(open);
      const supersededGateway = {
        ...open,
        status: 'cancelled',
        decidedAt: now,
        decidedBy: actor.uid,
        reason: 'Superseded uncompleted gateway attempt',
      };
      writeRequest(open.id, supersededGateway);
      await writeInvoiceForRequest(supersededGateway, 'cancelled');
    } else if (open && !isWalletPayment && !isGatewayInstant) {
      if (receiptUrl || data.transactionId) {
        const updated = {
          ...open,
          mainPlanPrice,
          addons: cleanedAddons,
          totalAmount,
          total: totalAmount,
          receiptUrl: receiptUrl || open.receiptUrl || '',
          receiptPath: receiptUrl || open.receiptPath || '',
          imageUrl: receiptUrl || open.imageUrl || '',
          fileUrl: receiptUrl || open.fileUrl || '',
          receiptName: receiptName || open.receiptName || '',
          fileName: receiptName || open.fileName || '',
          paymentMethod: text(data.paymentMethod, 60, 'Payment method') || open.paymentMethod,
          paymentType: data.paymentType === 'gateway' ? 'gateway' : 'manual',
          transactionId: text(data.transactionId, 120, 'Transaction ID') || open.transactionId,
          note: text(data.note, 300, 'Note') || open.note,
          updatedAt: now,
        };
        writeRequest(open.id, updated);
        await writeInvoiceForRequest(updated, 'pending');
        return updated;
      }
      fail('already-exists', 'You already have a pending request for this item.');
    }
    if (isWalletPayment || isGatewayInstant) {
      for (const stale of allOpenForPlan) {
        if (isGatewayInstant && stale.id === explicitGatewayId) continue;
        await releaseCoupon(stale);
        const superseded = {
          ...stale,
          status: 'cancelled',
          decidedAt: now,
          decidedBy: actor.uid,
          reason: isWalletPayment ? 'Paid from Wallet instead' : 'Paid via Gateway instead',
        };
        writeRequest(stale.id, superseded);
        await writeInvoiceForRequest(superseded, 'cancelled');
      }
    }

    const id = explicitGatewayId || store.id();
    const invoiceId = `inv_${id}`;
    const invoiceNumber = formatInvoiceNumber(id, now);
    let resolved = null;
    if (data.couponCode) {
      try {
        resolved = await resolveCoupon(providerId, data.couponCode, type === 'addon' ? 'addon' : 'plan', totalAmount, plan.currency);
      } catch (err) {
        if (!isGatewayInstant) throw err;
        resolved = null;
      }
    }
    const payable = resolved ? resolved.payable : totalAmount;

    if (isGatewayInstant) {
      const redeemedCoupon = resolved ? redeemCoupon(resolved, id) : null;
      const account = { uid: actor.uid, role: actor.role, name: actor.name ?? '', email: actor.email ?? '' };
      const ref = { refType: 'request', refId: id };
      if (cleanedAddons.length > 0) {
        if (type !== 'addon') await startPeriod(account, providerId, plan, 'plan', ref);
        for (const addon of cleanedAddons) await applyAddonItem(account, providerId, addon, ref);
      } else if (type === 'addon') {
        await applyAddon(account, providerId, plan, quantity, ref);
      } else {
        await startPeriod(account, providerId, plan, 'plan', ref);
      }
      const request = {
        id, invoiceId, invoiceNumber, requesterId: actor.uid, requesterRole: actor.role, requesterName: actor.name ?? '', requesterEmail: actor.email ?? '',
        providerId, type, planId: plan.id, quantity,
        plan: { name: plan.name, kind: plan.kind, price: plan.price, currency: plan.currency, credits: plan.credits, emailCredits: plan.emailCredits ?? 0, billingType: plan.billingType, addonType: plan.addonType ?? null },
        mainPlanPrice,
        addons: cleanedAddons,
        totalAmount: payable,
        total: payable,
        ...(resolved ? { subtotal: totalAmount, discount: resolved.discount, coupon: redeemedCoupon } : {}),
        note: text(data.note, 300, 'Note'),
        status: 'approved',
        createdAt: now,
        decidedAt: now,
        decidedBy: text(data.decidedBy, 60, 'Decided by') || 'gateway-webhook',
        paymentMethod: text(data.paymentMethod, 60, 'Payment method') || 'Gateway',
        paymentType: 'gateway',
        receiptUrl: '',
        receiptPath: '',
        imageUrl: '',
        fileUrl: '',
        receiptName: '',
        fileName: '',
        transactionId: text(data.transactionId, 120, 'Transaction ID') || cleanGatewaySession || id,
        ...(data.gatewayPayment && typeof data.gatewayPayment === 'object' ? { gatewayPayment: data.gatewayPayment } : {}),
        ...(data.paymobSessionId ? { paymobSessionId: String(data.paymobSessionId) } : {}),
        ...(data.stripeSessionId ? { stripeSessionId: String(data.stripeSessionId) } : {}),
      };
      if (redeemedCoupon) await grantCouponBonus(account, providerId, request, ref);
      writeRequest(id, request);
      await writeInvoiceForRequest(request, 'paid');
      return request;
    }

    if (isWalletPayment) {
      const cw = await commWallet(actor.uid, actor.role, providerId);
      const walletCharge = convertMoney(payable, plan.currency, cw.currency);
      const available = round4((cw.balance ?? 0) - (cw.held ?? 0));
      if (walletCharge > 0 && available < walletCharge) {
        fail('failed-precondition', `Insufficient wallet balance: ${walletCharge.toFixed(2)} ${cw.currency} required, ${Math.max(0, available).toFixed(2)} ${cw.currency} available. Top up your wallet or choose Pay Now.`);
      }
      const redeemedCoupon = resolved ? redeemCoupon(resolved, id) : null;
      const usageType = type === 'addon' ? 'addon_purchase' : type === 'renewal' ? 'subscription_renewal' : 'plan_payment';
      const descLabel = type === 'addon' ? 'Add-on purchase' : type === 'renewal' ? 'Subscription renewal' : 'Plan subscription';
      await debitCommunicationWallet(actor, providerId, walletCharge, usageType, `${descLabel} · ${plan.name?.en ?? 'Plan'}`, { ref_type: 'request', ref_id: id, payment_method: 'From Wallet', ...(redeemedCoupon ? { coupon_code: redeemedCoupon.code } : {}) });
      const account = { uid: actor.uid, role: actor.role, name: actor.name ?? '', email: actor.email ?? '' };
      const ref = { refType: 'request', refId: id };
      if (cleanedAddons.length > 0) {
        if (type !== 'addon') await startPeriod(account, providerId, plan, 'plan', ref);
        for (const addon of cleanedAddons) await applyAddonItem(account, providerId, addon, ref);
      } else if (type === 'addon') {
        await applyAddon(account, providerId, plan, quantity, ref);
      } else {
        await startPeriod(account, providerId, plan, 'plan', ref);
      }
      const request = {
        id, invoiceId, invoiceNumber, requesterId: actor.uid, requesterRole: actor.role, requesterName: actor.name ?? '', requesterEmail: actor.email ?? '',
        providerId, type, planId: plan.id, quantity,
        plan: { name: plan.name, kind: plan.kind, price: plan.price, currency: plan.currency, credits: plan.credits, emailCredits: plan.emailCredits ?? 0, billingType: plan.billingType, addonType: plan.addonType ?? null },
        mainPlanPrice,
        addons: cleanedAddons,
        totalAmount: payable,
        total: payable,
        walletCharged: walletCharge,
        walletCurrency: cw.currency,
        ...(resolved ? { subtotal: totalAmount, discount: resolved.discount, coupon: redeemedCoupon } : {}),
        note: text(data.note, 300, 'Note'),
        status: 'approved',
        createdAt: now,
        decidedAt: now,
        decidedBy: 'wallet-instant',
        paymentMethod: text(data.paymentMethod, 60, 'Payment method') || 'From Wallet',
        paymentType: 'wallet',
        receiptUrl: '',
        receiptPath: '',
        imageUrl: '',
        fileUrl: '',
        receiptName: '',
        fileName: '',
        transactionId: `WALLET-${id.slice(-8).toUpperCase()}`,
      };
      if (redeemedCoupon) await grantCouponBonus(account, providerId, request, ref);
      writeRequest(id, request);
      await writeInvoiceForRequest(request, 'paid');
      return request;
    }

    const request = {
      id, invoiceId, invoiceNumber, requesterId: actor.uid, requesterRole: actor.role, requesterName: actor.name ?? '', requesterEmail: actor.email ?? '',
      providerId, type, planId: plan.id, quantity,
      plan: { name: plan.name, kind: plan.kind, price: plan.price, currency: plan.currency, credits: plan.credits, emailCredits: plan.emailCredits ?? 0, billingType: plan.billingType, addonType: plan.addonType ?? null },
      mainPlanPrice,
      addons: cleanedAddons,
      totalAmount: payable,
      total: payable,
      ...(resolved ? { subtotal: totalAmount, discount: resolved.discount, coupon: redeemCoupon(resolved, id) } : {}),
      note: text(data.note, 300, 'Note'),
      status: 'pending',
      createdAt: now,
      paymentMethod: text(data.paymentMethod, 60, 'Payment method') || (data.paymentType === 'gateway' ? 'gateway' : 'manual'),
      paymentType: data.paymentType === 'gateway' ? 'gateway' : 'manual',
      receiptUrl,
      receiptPath: receiptUrl,
      imageUrl: receiptUrl,
      fileUrl: receiptUrl,
      receiptName,
      fileName: receiptName,
      transactionId: text(data.transactionId, 120, 'Transaction ID') || '',
    };
    writeRequest(id, request);
    await writeInvoiceForRequest(request, 'pending');
    return request;
  }

  const handler = Object.hasOwn(handlers, operation) ? handlers[operation] : null;
  if (!handler) fail('invalid-argument', 'Unsupported billing operation.');
  if (role === 'SYSTEM' && !['refresh', 'consume', 'checkUsage', 'refundEmailUsage', 'provisionRegistrationLinkBilling'].includes(operation)) fail('permission-denied', 'Unsupported system operation.');
  const result = await handler();
  await store.flush();
  return result;
}
