import { useUILanguage } from '../../i18n/display';

export type MediaLocale = 'en' | 'ar' | 'nl' | 'de';

export function resolveMediaLocale(lang?: string): MediaLocale {
  const clean = (lang || 'en').toLowerCase();
  if (clean.startsWith('ar')) return 'ar';
  if (clean.startsWith('nl')) return 'nl';
  if (clean.startsWith('de')) return 'de';
  return 'en';
}

export function useMediaText() {
  const rawLang = useUILanguage();
  const locale = resolveMediaLocale(rawLang);
  const isRtl = locale === 'ar';
  const dir: 'rtl' | 'ltr' = isRtl ? 'rtl' : 'ltr';

  const tr = (en: string, ar: string, nl?: string, de?: string): string => {
    if (locale === 'ar') return ar;
    if (locale === 'nl') return nl || en;
    if (locale === 'de') return de || en;
    return en;
  };

  return { locale, isRtl, dir, tr };
}
