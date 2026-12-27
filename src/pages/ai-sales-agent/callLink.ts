import { isPlatformHostname } from '../../backend/siteDomains';

/** Pages on a customer's own domain, and pages published as their own small site, are outside the app that runs the calls. */
function appOrigin() {
  const outside = !isPlatformHostname(window.location.hostname) || Boolean(document.getElementById('gos-publication-data'));
  if (!outside) return window.location.origin;
  const project = String(import.meta.env.VITE_FIREBASE_PROJECT_ID || 'gos-app-3c7fb');
  return project === 'gos-app-3c7fb' ? 'https://app.upklick.net' : `https://${project}.web.app`;
}

const PASSED_ON = /^(utm_\w+|fbclid|gclid|ttclid)$/;
/**
 * The address of a call page, together with the page the visitor is on and the ad that brought them. `desk` is the
 * account's own page name, or ~ and the account id for buttons on its own pages, which keeps them working when the name changes.
 */
export function liveCallLink(desk: string, { assetId, title, form, join, lang }: { assetId?: string; title?: string; /** The form they just sent, by its random id. Their name and number are never in the address. */ form?: string; join?: 'sound' | 'chat'; lang?: string } = {}) {
  const link = new URL(`/live/${encodeURIComponent(desk)}`, appOrigin());
  new URLSearchParams(window.location.search).forEach((value, name) => { if (PASSED_ON.test(name)) link.searchParams.set(name, value); });
  link.searchParams.set('from', window.location.origin + window.location.pathname);
  if (assetId) link.searchParams.set('asset', assetId);
  if (title) link.searchParams.set('title', title.slice(0, 200));
  if (form) link.searchParams.set('form', form);
  if (lang) link.searchParams.set('lang', lang);
  if (join) link.searchParams.set('join', join);
  return link.href;
}
export const bookingPageLink = (slug: string) => new URL(`/book/${encodeURIComponent(slug)}`, appOrigin()).href;
