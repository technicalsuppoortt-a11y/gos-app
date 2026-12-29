import i18n from '../../../i18n/i18n';
import type { Language } from '../../../store/slices/uiSlice';
import { ar } from './ar';
import { de } from './de';
import { en } from './en';
import { nl } from './nl';
import type { OfficialLandingCopy } from './types';

const BUNDLES: Record<Language, OfficialLandingCopy> = { en, ar, nl, de };

let registered = false;

export function ensureOfficialLandingI18n(): void {
  if (registered || !i18n.isInitialized) return;
  registered = true;
  (Object.keys(BUNDLES) as Language[]).forEach(locale => {
    i18n.addResourceBundle(locale, 'officialLanding', BUNDLES[locale], true, true);
  });
}

export function getOfficialLandingCopy(language?: string): OfficialLandingCopy {
  ensureOfficialLandingI18n();
  const normalized = (language || 'en').slice(0, 2) as Language;
  return BUNDLES[normalized] ?? en;
}

export type { OfficialAgencyTier, OfficialCompareBrand, OfficialCompareRow, OfficialLandingCopy, OfficialNavLink } from './types';
