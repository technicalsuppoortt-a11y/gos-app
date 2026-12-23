export type AssetLanguage = 'en' | 'ar' | 'nl' | 'de';

const NORMALIZE_LANG = (raw?: unknown): AssetLanguage | null => {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'ar' || s.startsWith('ar-')) return 'ar';
  if (s === 'nl' || s.startsWith('nl-')) return 'nl';
  if (s === 'de' || s.startsWith('de-')) return 'de';
  if (s === 'en' || s.startsWith('en-')) return 'en';
  return null;
};

export function detectTextLanguage(text: string): AssetLanguage {
  const sample = String(text || '');
  if (/\b(Dutch|Nederlands)\b|"language"\s*:\s*"nl"/i.test(sample)) return 'nl';
  if (/\b(German|Deutsch)\b|"language"\s*:\s*"de"/i.test(sample)) return 'de';
  if (/[\u0600-\u06FF]/.test(sample)) return 'ar';
  if (/\b(formulier|aanvraag|bedankt|verzenden|afspraak|gegevens|uw|naam|telefoonnummer|bericht|stuur)\b/i.test(sample)) {
    return 'nl';
  }
  if (/\b(formular|anfrage|danke|absenden|termin|ihre|bitte|vorname|nachname|telefonnummer|nachricht|senden)\b/i.test(sample)) {
    return 'de';
  }
  return 'en';
}

export function resolveAssetLanguage(
  asset?: { name?: string; description?: string; language?: string; document?: { language?: string } } | null,
  page?: { headline?: string; subheadline?: string; name?: string; language?: string; sections?: Array<{ content?: Record<string, string> }> } | null,
): AssetLanguage {
  const explicit =
    NORMALIZE_LANG(page?.language) ||
    NORMALIZE_LANG(asset?.document?.language) ||
    NORMALIZE_LANG(asset?.language);
  if (explicit) return explicit;

  const sectionText = (page?.sections || [])
    .slice(0, 6)
    .map(s => `${s?.content?.title || ''} ${s?.content?.body || ''} ${s?.content?.button || ''}`)
    .join(' ');
  const combined = `${asset?.name || ''} ${asset?.description || ''} ${page?.name || ''} ${page?.headline || ''} ${page?.subheadline || ''} ${sectionText}`;
  return detectTextLanguage(combined);
}

export function defaultFormThankYou(lang: AssetLanguage, formTitle: string): string {
  const title = String(formTitle || '').trim();
  if (lang === 'ar') {
    return title
      ? `تم استلام بياناتك في "${title}" بنجاح! سيتواصل معك فريقنا قريباً.`
      : 'شكراً لك! تم استلام بياناتك بنجاح وسيتواصل معك فريقنا قريباً.';
  }
  if (lang === 'nl') {
    return title
      ? `Bedankt! Uw inzending voor "${title}" is ontvangen. Ons team neemt spoedig contact met u op.`
      : 'Bedankt! Uw inzending is ontvangen. Ons team neemt spoedig contact met u op.';
  }
  if (lang === 'de') {
    return title
      ? `Vielen Dank! Ihre Anfrage für "${title}" ist eingegangen. Unser Team meldet sich in Kürze bei Ihnen.`
      : 'Vielen Dank! Ihre Anfrage ist eingegangen. Unser Team meldet sich in Kürze bei Ihnen.';
  }
  return title
    ? `Thank you! Your submission for "${title}" has been received and our team will reach out shortly.`
    : 'Thank you! Your submission has been received and our team will reach out shortly.';
}

export function defaultFormSubmitLabel(lang: AssetLanguage, isBookingOrQuote = false): string {
  if (lang === 'ar') return isBookingOrQuote ? 'تأكيد وإرسال الطلب' : 'إرسال البيانات الآن';
  if (lang === 'nl') return isBookingOrQuote ? 'Aanvraag versturen' : 'Gegevens verzenden';
  if (lang === 'de') return isBookingOrQuote ? 'Anfrage absenden' : 'Daten absenden';
  return isBookingOrQuote ? 'Request Consultation' : 'Submit Details';
}
