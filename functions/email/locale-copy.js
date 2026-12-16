// Localized copy for customer-facing marketing and follow-up emails.
// Keeps greeting, footer and unsubscribe text in the recipient workspace's language
// instead of hard-coded English or Arabic.

export const EMAIL_LOCALES = ['nl', 'en', 'ar', 'de'];

const COPY = {
  nl: {
    dir: 'ltr',
    greeting: name => `Beste ${name},`,
    neutralGreeting: 'Hallo,',
    messageFrom: brand => `Bericht van ${brand}`,
    unsubscribePrompt: 'Wil je geen e-mails meer ontvangen?',
    unsubscribeLink: 'Afmelden',
    rights: (year, brand) => `&copy; ${year} ${brand}. Alle rechten voorbehouden.`,
  },
  en: {
    dir: 'ltr',
    greeting: name => `Hi ${name},`,
    neutralGreeting: 'Hello,',
    messageFrom: brand => `A message from ${brand}`,
    unsubscribePrompt: "Don't want these emails?",
    unsubscribeLink: 'Unsubscribe',
    rights: (year, brand) => `&copy; ${year} ${brand}. All rights reserved.`,
  },
  ar: {
    dir: 'rtl',
    greeting: name => `مرحباً ${name}،`,
    neutralGreeting: 'مرحباً،',
    messageFrom: brand => `رسالة من ${brand}`,
    unsubscribePrompt: 'لا ترغب في رسائل التسويق؟',
    unsubscribeLink: 'إلغاء الاشتراك',
    rights: (year, brand) => `&copy; ${year} ${brand}. جميع الحقوق محفوظة.`,
  },
  de: {
    dir: 'ltr',
    greeting: name => `Hallo ${name},`,
    neutralGreeting: 'Hallo,',
    messageFrom: brand => `Nachricht von ${brand}`,
    unsubscribePrompt: 'Keine E-Mails mehr erhalten?',
    unsubscribeLink: 'Abmelden',
    rights: (year, brand) => `&copy; ${year} ${brand}. Alle Rechte vorbehalten.`,
  },
};

export function normalizeEmailLocale(raw, fallback = 'en') {
  const value = String(raw || '').trim().toLowerCase();
  if (value.startsWith('nl') || value === 'dutch' || value === 'nederlands') return 'nl';
  if (value.startsWith('ar') || value === 'arabic') return 'ar';
  if (value.startsWith('de') || value === 'german' || value === 'deutsch') return 'de';
  if (value.startsWith('en') || value === 'english') return 'en';
  return EMAIL_LOCALES.includes(fallback) ? fallback : 'en';
}

export function emailCopy(locale) {
  return COPY[normalizeEmailLocale(locale)];
}

/** First name of a contact, or '' when no real name is known (never the email prefix). */
export function contactFirstName(contact = {}) {
  const explicit = String(contact.firstName || contact.first_name || '').trim();
  if (explicit) return explicit;
  const full = String(contact.name || '').trim();
  if (!full || full.includes('@')) return '';
  return full.split(/\s+/)[0];
}

export function contactLastName(contact = {}) {
  const explicit = String(contact.lastName || contact.last_name || '').trim();
  if (explicit) return explicit;
  const parts = String(contact.name || '').trim().split(/\s+/);
  return parts.length > 1 ? parts.slice(1).join(' ') : '';
}

const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function unsubscribeFooterHtml(url, locale) {
  const copy = emailCopy(locale);
  return `<p style="margin:28px 0 0;font-size:12px;color:#a0aec0;text-align:center;" dir="${copy.dir}">${escapeHtml(copy.unsubscribePrompt)} <a href="${escapeHtml(url)}" style="color:#a0aec0;">${escapeHtml(copy.unsubscribeLink)}</a></p>`;
}

/** Adds an unsubscribe line to HTML that does not already contain the link. */
export function ensureUnsubscribeHtml(html, url, locale) {
  const source = String(html || '');
  if (!url || source.includes(url)) return source;
  const footer = unsubscribeFooterHtml(url, locale);
  return /<\/body>/i.test(source) ? source.replace(/<\/body>/i, `${footer}</body>`) : `${source}${footer}`;
}

/** Adds an unsubscribe line to a plain-text body that does not already contain the link. */
export function ensureUnsubscribeText(text, url, locale) {
  const source = String(text || '');
  if (!url || source.includes(url)) return source;
  const copy = emailCopy(locale);
  return `${source.trimEnd()}\n\n--\n${copy.unsubscribePrompt} ${copy.unsubscribeLink}: ${url}`;
}
