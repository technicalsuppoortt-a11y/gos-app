// Shared per-product payment method selection & filtering helper.
// Used by both frontend (`src/`) and backend Cloud Functions (`functions/`).

const VALID_ID = /^[\w-]{1,80}$/;

export function normalizeProductPaymentSelection(experience) {
  const mode = experience?.paymentMethodsMode === 'selected' ? 'selected' : 'all';
  const raw = Array.isArray(experience?.allowedPaymentMethods) ? experience.allowedPaymentMethods : [];
  const allowed = [];
  const seen = new Set();
  for (const item of raw) {
    const id = String(item ?? '').trim().toLowerCase();
    if (!id || !VALID_ID.test(id) || seen.has(id)) continue;
    seen.add(id);
    allowed.push(id);
    if (allowed.length >= 32) break;
  }
  return { mode, allowed };
}

export function isCheckoutMethodAllowed(method, experience) {
  const { mode, allowed } = normalizeProductPaymentSelection(experience);
  if (mode !== 'selected') return true;
  if (!allowed.length) return false;

  const id = String(method?.id || '').trim().toLowerCase();
  const provider = String(method?.provider || '').trim().toLowerCase();
  const option = String(method?.paymentOption || '').trim().toLowerCase();

  if (provider === 'paymob') {
    const hasGeneric = allowed.includes('paymob');
    const hasCard = allowed.includes('paymob_card');
    const hasWallet = allowed.includes('paymob_wallet');
    if (id && allowed.includes(id)) return true;
    if (id === 'paymob_card') return hasCard || hasGeneric;
    if (id === 'paymob_wallet') return hasWallet || hasGeneric;
    if (option === 'card') return hasCard || (hasGeneric && !hasWallet);
    if (option === 'wallet') return hasWallet || (hasGeneric && !hasCard);
    if (id === 'paymob' || option === 'any') return hasGeneric || hasCard || hasWallet;
    return hasGeneric && !hasCard && !hasWallet;
  }

  return Boolean((id && allowed.includes(id)) || (provider && allowed.includes(provider)));
}

export function filterProductCheckoutMethods(methods, experience) {
  return (Array.isArray(methods) ? methods : []).filter(method => isCheckoutMethodAllowed(method, experience));
}

export function resolveAllowedPaymobOption(requestedOption, experience) {
  const reqOpt = requestedOption === 'card' || requestedOption === 'wallet' ? requestedOption : 'any';
  const { mode, allowed } = normalizeProductPaymentSelection(experience);
  if (mode !== 'selected') return { allowed: true, paymentOption: reqOpt };
  if (!allowed.length) return { allowed: false, paymentOption: reqOpt };

  const hasGeneric = allowed.includes('paymob');
  const hasCard = allowed.includes('paymob_card');
  const hasWallet = allowed.includes('paymob_wallet');
  const cardAllowed = hasCard || (hasGeneric && !hasWallet);
  const walletAllowed = hasWallet || (hasGeneric && !hasCard);

  if (reqOpt === 'card') return { allowed: cardAllowed, paymentOption: 'card' };
  if (reqOpt === 'wallet') return { allowed: walletAllowed, paymentOption: 'wallet' };
  if (cardAllowed && walletAllowed) return { allowed: true, paymentOption: 'any' };
  if (cardAllowed) return { allowed: true, paymentOption: 'card' };
  if (walletAllowed) return { allowed: true, paymentOption: 'wallet' };
  return { allowed: false, paymentOption: 'any' };
}
