// The signed-in user's preferred currency (Settings → Profile → Currency).
// Used as the fallback wherever a workspace has not chosen a currency yet,
// so new products, store settings and deal values don't default to EUR.
let preferred = '';

export function setPreferredCurrency(currency: string) {
  preferred = currency || '';
}

export function preferredCurrency(fallback = 'USD') {
  return preferred || fallback;
}
