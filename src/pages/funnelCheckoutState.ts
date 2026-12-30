import React from 'react';
import type { Product } from './commerce/model';

export type FunnelBuyerInfo = {
  name: string;
  email: string;
  phone: string;
};

export type FunnelOrderConfirmation = {
  orderId: string;
  status: 'paid' | 'pending' | 'rejected' | 'unverified';
  rawStatus?: string;
  productId?: string;
  productName?: string;
  amount?: number;
  currency?: string;
  method?: string;
  verified: boolean;
  portalPath?: string;
  loginPortalPath?: string;
  credentialsEmailed?: boolean;
  savedAt: number;
};

export type FunnelCheckoutContextValue = {
  assetId?: string;
  tenantId?: string;
  hasPaymentOnPage: boolean;
  hasPaymentInFunnel: boolean;
  buyer: FunnelBuyerInfo;
  setBuyer: (patch: Partial<FunnelBuyerInfo>) => void;
  orderConfirmation: FunnelOrderConfirmation | null;
  setOrderConfirmation: (next: FunnelOrderConfirmation | null) => void;
  orderVerifying: boolean;
  navigateToOrderOffer: () => void;
  navigateToThankYou: (order: FunnelOrderConfirmation, nextStepOverride?: string) => void;
};

export const FunnelCheckoutContext = React.createContext<FunnelCheckoutContextValue | null>(null);

const SYMBOL_TO_ISO: Record<string, string> = {
  '$': 'USD',
  'us$': 'USD',
  'usd': 'USD',
  '€': 'EUR',
  'eur': 'EUR',
  '£': 'GBP',
  'gbp': 'GBP',
  'egp': 'EGP',
  'le': 'EGP',
  'ج.م': 'EGP',
  'sar': 'SAR',
  'ر.س': 'SAR',
  'aed': 'AED',
  'د.إ': 'AED',
};

export function normalizeCurrencyCode(raw?: string | null): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return 'USD';
  const mapped = SYMBOL_TO_ISO[cleaned.toLowerCase()];
  if (mapped) return mapped;
  const upper = cleaned.toUpperCase();
  if (/^[A-Z]{3}$/.test(upper)) return upper;
  return 'USD';
}

export function currencySymbolOrCode(raw?: string | null): string {
  const code = normalizeCurrencyCode(raw);
  if (code === 'USD') return '$';
  if (code === 'EUR') return '€';
  if (code === 'GBP') return '£';
  return code;
}

/** Extracts a finite non-negative numeric amount from either a number or formatted string like "$97.00" or "US$19". */
export function parseNumericPrice(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return raw;
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^free$/i.test(trimmed)) return 0;
  // Strip currency codes/symbols and spaces; keep digits, dots, commas.
  const stripped = trimmed.replace(/[^0-9.,]/g, '');
  if (!stripped) return null;
  const normalized =
    stripped.includes('.') && stripped.includes(',')
      ? stripped.replace(/,/g, '')
      : stripped.includes(',') && /,\d{1,2}$/.test(stripped)
        ? stripped.replace(',', '.')
        : stripped.replace(/,/g, '');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/** Extracts authoritative amount + ISO currency from a workspace Product object. */
export function resolveProductAmountAndCurrency(product?: Product | null): {
  amount: number;
  currency: string;
} | null {
  if (!product) return null;
  const cfgAmount = product.config?.amount;
  const amount =
    typeof cfgAmount === 'number' && Number.isFinite(cfgAmount) && cfgAmount >= 0
      ? cfgAmount
      : parseNumericPrice(product.price);
  if (amount === null) return null;
  const cfgCurrency = product.config?.currency;
  let currency = cfgCurrency ? normalizeCurrencyCode(cfgCurrency) : '';
  if (!currency && typeof product.price === 'string') {
    const upper = product.price.toUpperCase();
    if (upper.includes('EUR') || product.price.includes('€')) currency = 'EUR';
    else if (upper.includes('GBP') || product.price.includes('£')) currency = 'GBP';
    else if (upper.includes('EGP')) currency = 'EGP';
    else if (upper.includes('SAR')) currency = 'SAR';
    else if (upper.includes('AED')) currency = 'AED';
    else currency = 'USD';
  }
  return { amount, currency: currency || 'USD' };
}

/** Centralized currency formatter — guarantees a single currency symbol (never `$$97.00`). */
export function formatCheckoutMoney(
  amount: number,
  currencyRaw?: string | null,
  language = 'en',
): string {
  const safeAmount = Number.isFinite(amount) && amount >= 0 ? amount : 0;
  const code = normalizeCurrencyCode(currencyRaw);
  const locale = language.toLowerCase().startsWith('ar')
    ? 'ar-EG-u-nu-latn'
    : language.toLowerCase().startsWith('de')
      ? 'de-DE'
      : language.toLowerCase().startsWith('nl')
        ? 'nl-NL'
        : 'en-US';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: safeAmount % 1 === 0 ? 2 : 2,
      maximumFractionDigits: 2,
    }).format(safeAmount);
  } catch {
    const sym = currencySymbolOrCode(code);
    return /^[A-Z]{3}$/.test(sym)
      ? `${safeAmount.toFixed(2)} ${sym}`
      : `${sym}${safeAmount.toFixed(2)}`;
  }
}

/**
 * Replaces hardcoded template price labels (e.g. `Complete Secure Order ($97) →` or
 * `One-time payment of $97`) with the authoritative formatted price while leaving
 * custom non-price user prose intact.
 */
export function syncTemplatePriceLabel(
  rawText: string | undefined,
  formattedPrice: string,
  fallbackBase: string,
): string {
  const text = String(rawText || '').trim();
  if (!text) return `${fallbackBase} (${formattedPrice})`;
  if (text.includes('{{price}}')) {
    return text.replace(/\{\{price\}\}/g, formattedPrice);
  }
  // Replace parenthesized price tokens like `($97)`, `($97.00)`, `(US$19)`, `(€29)` inside checkout CTA buttons.
  const parenPriceRe = /\(\s*(?:(?:US|CA|AU)?[$€£]|(?:USD|EUR|GBP|EGP|SAR|AED)\s*)\s*\d+(?:[.,]\d+)?\s*(?:USD|EUR|GBP|EGP|SAR|AED)?\s*\)/gi;
  if (parenPriceRe.test(text)) {
    return text.replace(parenPriceRe, `(${formattedPrice})`);
  }
  // Replace standalone currency-prefixed template amounts like `One-time payment of $97`
  const inlinePriceRe = /(?:^|(?<=\s))(?:US\$|\$|€|£)\s*\d+(?:[.,]\d+)?(?=\s|$|[.,·—–-])/g;
  if (inlinePriceRe.test(text)) {
    return text.replace(inlinePriceRe, formattedPrice);
  }
  return text;
}

const ORDER_STORAGE_PREFIX = 'upklick.funnel.order.v1:';

export function readStoredFunnelOrder(assetId?: string): FunnelOrderConfirmation | null {
  if (!assetId || typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(`${ORDER_STORAGE_PREFIX}${assetId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FunnelOrderConfirmation;
    if (!parsed || typeof parsed.orderId !== 'string') return null;
    if (Date.now() - Number(parsed.savedAt || 0) > 6 * 3600 * 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeStoredFunnelOrder(assetId: string | undefined, order: FunnelOrderConfirmation | null): void {
  if (!assetId || typeof window === 'undefined') return;
  try {
    if (!order) {
      window.sessionStorage.removeItem(`${ORDER_STORAGE_PREFIX}${assetId}`);
      return;
    }
    window.sessionStorage.setItem(`${ORDER_STORAGE_PREFIX}${assetId}`, JSON.stringify(order));
  } catch {
    /* ignore storage errors */
  }
}
