/**
 * Who is on the account's pages right now: salesDesks/{tenantId}/visitors/{id} holds the page and since when, and
 * nothing about the person. Their browser makes a new random id for every page it opens and keeps it nowhere, so two
 * visits can't be put together. A row goes when they leave, or a few minutes after their page falls silent.
 *
 * The same request answers whether the page may show the quiet "Someone is free now" button.
 */
import { createHash } from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { deskFrom } from './sales-desk-settings.js';

const FORGET_MS = 10 * 60_000, TIDY_MS = 5 * 60_000, WINDOW_MS = 10 * 60_000, DAY_SECONDS = 86400;
/** Many people can share one address, such as an office or a phone network. */
const MOST_PER_ADDRESS = 600, MOST_AT_ONCE = 300;
const DID = { shown: 'nudge_shown', pressed: 'nudge_pressed', closed: 'nudge_closed' };
/** Nobody is disturbed while they pay. */
const PAYING = /(^|[/_-])(checkout|check-out|cart|basket|order|orders|order-form|bestellen|bestellung|bestelling|payment|payments|pay|kasse|warenkorb|bezahlen|zahlung|afrekenen|betalen|betaling|winkelwagen|winkelmandje|السلة|سلة|الدفع|دفع|إتمام-الطلب)([/_.-]|$)/i;

const line = (value, most) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, most) : '');
/** Only which page it is. What stands behind ? and # can hold a name or an email address. */
export function pageAddress(value) {
  try {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol)) return '';
    let path = url.pathname;
    try { path = decodeURI(path); } catch { /* It stays as it came. */ }
    return `${url.host}${path}`.replace(/\/$/, '').slice(0, 300);
  } catch { return ''; }
}
export const mayNudge = (nudge, address) => nudge.on && Boolean(address) && !PAYING.test(address.slice(address.indexOf('/') < 0 ? address.length : address.indexOf('/')))
  && (!nudge.pages.length || nudge.pages.some(part => address.toLowerCase().includes(part.toLowerCase())));

// These only hold off one busy address or one broken page. They live on this server alone, so they cost nothing to check.
const askers = new Map(), rooms = new Map();
function tooMany(ip, now) {
  if (askers.size > 5000) askers.clear();
  const row = askers.get(ip), fresh = row && now - row.from < WINDOW_MS;
  if (!fresh) { askers.set(ip, { from: now, count: 1 }); return false; }
  row.count += 1;
  return row.count > MOST_PER_ADDRESS;
}
function roomOf(tenantId, now) {
  if (rooms.size > 2000) rooms.clear();
  if (!rooms.has(tenantId)) rooms.set(tenantId, { people: new Map(), tidied: 0 });
  const room = rooms.get(tenantId);
  for (const [id, person] of room.people) if (now - person.at > FORGET_MS) room.people.delete(id);
  return room;
}

/** `state`: asks whether a salesperson is free. It is only asked when the button could show. `dayOf`: today for this account. */
export async function hereRequest({ db, root, input, ip, at, state, dayOf }) {
  const desk = deskFrom((await root.get()).data()), { visitors, nudge } = desk;
  if (!visitors.on && !nudge.on) return { off: true };
  const visitor = typeof input.visitor === 'string' && /^[a-f0-9]{40}$/.test(input.visitor) ? input.visitor : '';
  if (!visitor || tooMany(ip, at)) return { list: false, nudge: false };
  const id = createHash('sha256').update(visitor).digest('hex').slice(0, 24), ref = root.collection('visitors').doc(id), room = roomOf(root.id, at);
  const person = room.people.get(id) ?? { at, did: new Set() }, address = pageAddress(input.page), offer = mayNudge(nudge, address);

  const did = Object.hasOwn(DID, input.did ?? '') && nudge.on && !person.did.has(input.did) ? input.did : '';
  if (did) {
    person.did.add(did);
    const date = dayOf(at, desk.timezone);
    await root.collection('days').doc(date).set({ date, [DID[did]]: FieldValue.increment(1) }, { merge: true });
  }
  if (input.gone === true) {
    room.people.delete(id);
    if (visitors.on) await ref.delete();
    return { list: visitors.on, nudge: offer };
  }
  const list = visitors.on && Boolean(address) && input.unseen !== true && (room.people.has(id) || room.people.size < MOST_AT_ONCE);
  if (list || did) room.people.set(id, { ...person, at });
  if (list) {
    const seconds = Number.isFinite(input.seconds) ? Math.min(DAY_SECONDS, Math.max(0, Math.round(input.seconds))) : 0;
    await ref.set({ page: address, title: line(input.title, 160), since: Timestamp.fromMillis(at - seconds * 1000), seen: Timestamp.fromMillis(at) });
  }
  if (at - room.tidied > TIDY_MS) { room.tidied = at; await forgetVisitors(root.collection('visitors'), at); }
  return { list: visitors.on, nudge: offer, color: desk.color, ...(input.ask === true ? { free: offer && await state(desk) === 'free' } : {}) };
}

/** Deletes the rows of pages that fell silent. */
export async function forgetVisitors(source, now) {
  const old = await source.where('seen', '<', Timestamp.fromMillis(now - FORGET_MS)).limit(200).get();
  if (old.empty) return 0;
  const batch = source.firestore.batch();
  old.docs.forEach(doc => batch.delete(doc.ref));
  await batch.commit();
  return old.size;
}
