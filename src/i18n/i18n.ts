import { localeDirection, normalizeLocale, resolveInitialLocale, SUPPORTED_LOCALES } from './initialLocale';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from './locales/en.json';
import { ensureDisplayLocale, hasDisplayLocaleLoaded } from './translate';

const loadedI18nLocales = new Set(['en']);
const localeResourceLoads: Partial<Record<'ar' | 'nl' | 'de', Promise<void>>> = {};
let rawChangeLanguage: ((lng?: string, callback?: Parameters<typeof i18n.changeLanguage>[1]) => ReturnType<typeof i18n.changeLanguage>) | null = null;

export async function ensureLocaleResources(language?: string | null): Promise<void> {
  const normalized = normalizeLocale(language);
  if (!normalized || normalized === 'en') return;
  const loadJson = loadedI18nLocales.has(normalized)
    ? Promise.resolve()
    : (localeResourceLoads[normalized] ??= (async () => {
        const mod =
          normalized === 'ar'
            ? await import('./locales/ar.json')
            : normalized === 'nl'
              ? await import('./locales/nl.json')
              : await import('./locales/de.json');
        i18n.addResourceBundle(normalized, 'translation', mod.default, true, true);
        loadedI18nLocales.add(normalized);
      })().finally(() => {
        delete localeResourceLoads[normalized];
      }));
  await Promise.all([loadJson, ensureDisplayLocale(normalized)]);
  if (i18n.isInitialized && rawChangeLanguage && normalizeLocale(i18n.language) === normalized && i18n.resolvedLanguage !== normalized) {
    await rawChangeLanguage(normalized);
  }
}

const initialLocale = resolveInitialLocale();

i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
    },
    lng: initialLocale,
    fallbackLng: 'en',
    supportedLngs: [...SUPPORTED_LOCALES],
    interpolation: {
      escapeValue: false, // react already safes from xss
    },
  });

rawChangeLanguage = i18n.changeLanguage.bind(i18n);
i18n.changeLanguage = (async (lng?: string, callback?: Parameters<typeof i18n.changeLanguage>[1]) => {
  await ensureLocaleResources(lng);
  return rawChangeLanguage!(lng, callback);
}) as typeof i18n.changeLanguage;

export const i18nReady: Promise<void> =
  initialLocale === 'en' ? Promise.resolve() : ensureLocaleResources(initialLocale);

export function hasInitialLocaleReady(): boolean {
  return initialLocale === 'en' || (loadedI18nLocales.has(initialLocale) && hasDisplayLocaleLoaded(initialLocale));
}

// Setup initial direction and document lang based on active locale
export function syncDocumentLanguage(language: string) {
  if (typeof document === 'undefined') return;
  const resolved = normalizeLocale(language) ?? 'en';
  const dir = localeDirection(resolved);
  document.documentElement.dir = dir;
  document.documentElement.lang = resolved;
  document.body?.setAttribute('dir', dir);
}
syncDocumentLanguage(i18n.language);
i18n.on('languageChanged', syncDocumentLanguage);

export default i18n;
