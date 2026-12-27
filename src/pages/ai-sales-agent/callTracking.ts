/**
 * What a visitor did, for the account's own Meta and Google numbers. Nothing is loaded or sent before the visitor says yes,
 * and no name, number or word from the call is ever part of it.
 */
import { callBackend } from '../../backend/firebase';
import { loadTracking, sendTracking } from '../../backend/marketingTracking';
import { browserStorage } from '../../utils/browserStorage';

export type TrackingIds = { meta?: string; google?: string };
export type CallKeys = { callId: string; deskId: string; guest: string };
type Results = { tracking?: TrackingIds; talked: boolean; booking?: string; sales: { id: string; amount: number; currency: string }[] };

const CHOICE = 'gos.live.ads', SENT = 'gos.live.ads-sent';
/** We ask again after half a year. */
const CHOICE_LIFE_MS = 182 * 86400_000, MOST_SENT = 60;

function read<T>(name: string, empty: T): T { try { return (JSON.parse(browserStorage.getItem(name) ?? 'null') as T | null) ?? empty; } catch { return empty; } }
function write(name: string, value: unknown) { try { browserStorage.setItem(name, JSON.stringify(value)); } catch { /* Then we ask again next time. */ } }

/** What this visitor chose for this account, or null when they were not asked yet. */
export function adChoice(deskId: string): boolean | null {
  const saved = read<Record<string, { yes: boolean; at: number }>>(CHOICE, {})[deskId];
  return saved && Date.now() - saved.at < CHOICE_LIFE_MS ? saved.yes : null;
}

const lists = (ids: TrackingIds) => ({ meta: ids.meta ? [ids.meta] : [], google: ids.google ? [ids.google] : [] });
let paused = false;
/** Google and Meta each get told that this visitor agreed, in the way they ask for it. */
function load(ids: TrackingIds) {
  if (ids.google) (window as unknown as Record<string, unknown>)[`ga-disable-${ids.google}`] = false;
  loadTracking(lists(ids));
  if (ids.google) window.gtag?.('consent', 'update', { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted', analytics_storage: 'granted' });
  if (paused) { window.fbq?.('consent', 'grant'); paused = false; }
}

export function chooseAds(deskId: string, ids: TrackingIds, yes: boolean) {
  const before = adChoice(deskId);
  write(CHOICE, { ...read<Record<string, unknown>>(CHOICE, {}), [deskId]: { yes, at: Date.now() } });
  if (yes) return startAds(ids);
  if (!before) return;
  // They changed their mind: stop at once, and take back the cookies that were made.
  paused = true;
  window.fbq?.('consent', 'revoke');
  if (ids.google) (window as unknown as Record<string, unknown>)[`ga-disable-${ids.google}`] = true;
  const parts = window.location.hostname.split('.');
  for (const name of document.cookie.split('; ').map(row => row.split('=')[0]).filter(row => /^(_fbp|_fbc|_ga|_gcl)/.test(row))) {
    document.cookie = `${name}=;max-age=0;path=/`;
    parts.forEach((_, at) => { document.cookie = `${name}=;max-age=0;path=/;domain=.${parts.slice(at).join('.')}`; });
  }
}
/** After a yes: the page was opened. */
export function startAds(ids: TrackingIds) {
  load(ids);
  sendTracking(lists(ids), 'PageView', { page_path: window.location.pathname });
}

/** Sends one thing once, whichever page of this browser notices it first. */
function once(ids: TrackingIds, key: string, event: string, payload: Record<string, unknown>) {
  const sent = read<string[]>(SENT, []);
  if (sent.includes(key)) return;
  write(SENT, [...sent, key].slice(-MOST_SENT));
  sendTracking(lists(ids), event, payload, key);
}
export function reportTalk(call: CallKeys, ids: TrackingIds) { if (adChoice(call.deskId)) once(ids, `call-${call.callId.slice(0, 24)}`, 'Contact', {}); }

/** Asks the server what came out of this visitor's call, and reports what was not reported yet. Returns the sales so far. */
export async function reportResults(call: CallKeys): Promise<string[]> {
  if (!adChoice(call.deskId)) return [];
  const found = await callBackend<Results>('publicSalesCall', { operation: 'results', deskId: call.deskId, callId: call.callId, guest: call.guest });
  const { tracking: ids, talked, booking, sales } = found;
  // They may have changed their mind while we were asking.
  if (!ids || !adChoice(call.deskId)) return [];
  if (talked || booking || sales.length) load(ids);
  if (talked) reportTalk(call, ids);
  if (booking) once(ids, `booking-${booking}`, 'BookMeeting', {});
  for (const sale of sales) once(ids, `order-${sale.id}`, 'Purchase', { value: sale.amount, currency: sale.currency, transaction_id: sale.id });
  return sales.map(sale => sale.id);
}
