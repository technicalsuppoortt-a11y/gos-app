import { cloudStorage } from '../../backend/workspace';
import { preferredCurrency } from '../../backend/defaultCurrency';
import { browserStorage } from '../../utils/browserStorage';
export interface WorkspacePreferences {
  name: string; email: string; currency: string; timezone: string;
  stripe: boolean; paypal: boolean; applePay: boolean; googlePay: boolean;
  taxRate: number; inclusiveTax: boolean; receipts: boolean; receiptPrefix: string;
  guestCheckout: boolean; collectName: boolean; requirePhone: boolean; redirectUrl: string;
  paymentMethods?: Array<{ id: string; provider: string; name: string; type: string; status: string; createdAt?: string }>;
}
export const defaultWorkspacePreferences: WorkspacePreferences = {
  name: 'Upklick Store', email: 'billing@example.com', currency: 'EUR', timezone: 'Africa/Cairo',
  stripe: true, paypal: true, applePay: true, googlePay: true,
  taxRate: 0, inclusiveTax: false, receipts: true, receiptPrefix: 'Upklick',
  guestCheckout: true, collectName: true, requirePhone: false, redirectUrl: '',
  paymentMethods: [],
};
export function readWorkspacePreferences(key: string): WorkspacePreferences {
  const defaults = { ...defaultWorkspacePreferences, currency: preferredCurrency() };
  try {
    const stored = JSON.parse(cloudStorage.getItem(`${key}:settings`) ?? browserStorage.getItem(`${key}:settings:fallback`) ?? '{}');
    return { ...defaults, ...stored, currency: stored?.currency || defaults.currency };
  }
  catch { return defaults; }
}
export async function saveWorkspacePreferences(key: string, preferences: WorkspacePreferences) {
  if (!preferences.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(preferences.email)) throw new Error('Enter a store name and valid billing email.');
  if (!Number.isFinite(preferences.taxRate) || preferences.taxRate < 0 || preferences.taxRate > 100) throw new Error('Tax rate must be between 0 and 100.');
  if (preferences.redirectUrl) { try { if (!['https:', 'http:'].includes(new URL(preferences.redirectUrl).protocol)) throw new Error(); } catch { throw new Error('Enter an HTTP or HTTPS redirect URL.'); } }
  const value = JSON.stringify(preferences);
  await cloudStorage.setItem(`${key}:settings`, value, { silent: true });
  browserStorage.removeItem(`${key}:settings:fallback`);
}
