// The signed-in user's preferred currency (Settings → Profile → Currency).
// Used as the fallback wherever a workspace has not chosen a currency yet,
// so new products, store settings and deal values don't default to EUR.
let preferred = '';

export function setPreferredCurrency(currency: string) {
  preferred = currency || '';
}

/** Euro-zone interface languages default to EUR; everything else keeps the previous USD default. */
export function localeDefaultCurrency(language?: string): 'EUR' | 'USD' {
  const lang = (language ?? (typeof document !== 'undefined' ? document.documentElement.lang : '') ?? '').toLowerCase();
  return lang.startsWith('nl') || lang.startsWith('de') ? 'EUR' : 'USD';
}

export function preferredCurrency(fallback = localeDefaultCurrency()) {
  return preferred || fallback;
}
