export const clock = (seconds: number) => `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.floor(Math.max(0, seconds)) % 60).padStart(2, '0')}`;
export const when = (at: number, language: string) => (at ? new Date(at).toLocaleString(language === 'ar' ? 'ar-EG-u-nu-latn' : language === 'en' ? 'en-GB' : language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

const day = (at: number | string, language: string, month: 'short' | 'long') => new Date(at).toLocaleDateString(language === 'ar' ? 'ar-EG-u-nu-latn' : language === 'en' ? 'en-GB' : language, { day: 'numeric', month, year: 'numeric' });
export const dateText = (at: number | string, language: string) => day(at, language, 'short');

/** A ready template leaves "[✎ price]" where the account's own words belong. */
export const BLANK = /\[✎\s?([^\]]+)\]/g;

/** A moment that has to be exact years later, such as a signature. */
export const momentText = (at: number, language: string) => `${day(at, language, 'long')}, ${new Date(at).toLocaleTimeString(language === 'ar' ? 'ar-EG-u-nu-latn' : language === 'en' ? 'en-GB' : language, { hour: '2-digit', minute: '2-digit' })}`;

/** Words as they are searched: small letters, no marks, and one form for each Arabic letter that people write in more than one way. */
export const plainWords = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[\u064B-\u065F\u0670\u0640\u0300-\u036f]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();

/** Only secure web addresses, and pages of this same app, are ever opened from a call. */
export function secureUrl(value: string | undefined): string {
  // The server names pages of this app without the site's address, because it does not know it.
  const full = /^\/[^/\\]/.test(value ?? '') ? window.location.origin + value : value ?? '';
  try { const url = new URL(full); return (url.protocol === 'https:' || url.origin === window.location.origin) && !url.username && !url.password ? url.href : ''; } catch { return ''; }
}

/** The player for a YouTube or Vimeo link, or an empty text when the link is a plain video file. */
export function videoPlayer(value: string): string {
  const address = secureUrl(value);
  if (!address) return '';
  const url = new URL(address), host = url.hostname.replace(/^www\.|^m\./, '');
  const youtube = host === 'youtu.be' ? url.pathname.slice(1) : host === 'youtube.com' ? url.searchParams.get('v') ?? /^\/(?:shorts|embed|live)\/([\w-]+)/.exec(url.pathname)?.[1] : '';
  if (youtube && /^[\w-]{6,20}$/.test(youtube)) return `https://www.youtube-nocookie.com/embed/${youtube}?rel=0`;
  const vimeo = host === 'vimeo.com' || host === 'player.vimeo.com' ? /(\d{6,12})/.exec(url.pathname)?.[1] : '';
  return vimeo ? `https://player.vimeo.com/video/${vimeo}` : '';
}

/** The account's own colour on the visitor's page. White text on a pale colour could not be read, so it turns dark. */
export function brandStyle(color: string): Record<string, string> {
  if (!/^#[0-9a-f]{6}$/i.test(color) || color.toUpperCase() === '#7C3AED') return {};
  const [red, green, blue] = [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16) / 255).map(part => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  const light = 0.2126 * red + 0.7152 * green + 0.0722 * blue, pale = light > 0.4;
  return {
    '--sac-accent': pale ? `color-mix(in srgb, ${color} 45%, #0E1033)` : color,
    '--sac-gradient': pale ? color : `linear-gradient(135deg, color-mix(in srgb, ${color} 74%, #000) 0%, ${color} 60%, color-mix(in srgb, ${color} 88%, #fff) 100%)`,
    '--sac-on-accent': pale ? '#0E1033' : '#fff',
    '--sac-soft': `color-mix(in srgb, ${color} 10%, #fff)`,
    '--sac-wash': `color-mix(in srgb, ${color} 18%, #fff)`,
    '--sac-shadow': `color-mix(in srgb, ${color} 70%, #000)`,
  };
}

/** WhatsApp needs the country code. Numbers written the local way, with a leading zero, get the account's own. */
export function whatsAppLink(phone: string, countryCode: string): string {
  const digits = phone.replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/\D/g, '');
  const full = phone.trim().startsWith('+') ? digits : digits.startsWith('00') ? digits.slice(2) : digits.startsWith('0') ? countryCode + digits.slice(1) : digits;
  return `https://wa.me/${full}`;
}

/** The numbers in a text, written the way the server compares them (numbersIn in sales-desk-text.js). */
export const numbersIn = (value: string): string[] => value.replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/(\d)[,٬.](?=\d{3}(?!\d))/g, '$1').replace(/(\d)[,٫](?=\d{1,2}(?!\d))/g, '$1.').match(/\d+(?:\.\d+)?/g) ?? [];
