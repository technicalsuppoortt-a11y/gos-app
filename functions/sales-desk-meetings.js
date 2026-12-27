/**
 * Meetings from the account's booking pages, held in the same call room.
 *   salesDesks/{tenantId}/meetings/{bookingId}   who, when, who expects them, and which email comes next
 * The booking stays the account's own record. This one follows it: a booking that is moved or cancelled changes its meeting.
 * The customer's link holds a random key, so nobody can guess it.
 */
import { randomBytes } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { checkPlatformTool } from './platform-tools.js';
import { fromStore } from './sales-desk-crm.js';
import { mailerFor } from './sales-desk-mail.js';
import { meetingMail } from './sales-desk-meeting-mail.js';
import { deskFrom, LANGUAGES, refuse } from './sales-desk-settings.js';

const MINUTE = 60_000, HOUR = 60 * MINUTE;
/** The room opens a little before the time, and stays open for people who are late. */
const EARLY_MS = 10 * MINUTE, LATE_MS = 30 * MINUTE;
const MOST_TRIES = 3, TRY_AGAIN_MS = 5 * MINUTE, MOST_AT_ONCE = 50;
const isId = value => typeof value === 'string' && /^[\w-]{1,150}$/.test(value), isSecret = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const zoneOf = (value, other) => { try { new Intl.DateTimeFormat('en', { timeZone: value }); return value || other; } catch { return other; } };

/** The email after this one. Someone who books for this afternoon gets no reminder that says "tomorrow". */
export function nextMail(sent, { startsAt, since, remind }) {
  if (remind && !['day', 'hour'].includes(sent) && startsAt - since > 26 * HOUR) return { mailNext: 'day', mailAt: startsAt - 24 * HOUR };
  if (remind && sent !== 'hour' && startsAt - since > 90 * MINUTE) return { mailNext: 'hour', mailAt: startsAt - HOUR };
  return { mailNext: '', mailAt: null };
}
const timed = row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, ['mailAt', 'startsAt', 'since', 'joinedAt'].includes(key) && typeof value === 'number' ? Timestamp.fromMillis(value) : value]));

/** Runs each time a booking changes, and when we learn which call it came from. Saving the same change twice gives the same result. */
export async function followBooking(db, { tenantId, bookingId, booking, call, now }) {
  const root = db.doc(`salesDesks/${tenantId}`), ref = root.collection('meetings').doc(bookingId), [deskDoc, saved] = await Promise.all([root.get(), ref.get()]);
  if (!deskDoc.exists) return;
  const desk = deskFrom(deskDoc.data()), old = saved.exists ? fromStore(saved.data()) : null;
  if (!booking || booking.status === 'Canceled') { if (old?.status === 'booked') await ref.update({ status: 'cancelled', mailAt: null, mailNext: '' }); return; }
  const startsAt = Date.parse(booking.start), duration = Math.min(24 * 60, Math.max(5, Number(booking.duration) || 30));
  // A booking that still waits for approval or money is not a meeting yet.
  if (booking.status !== 'Confirmed' || Number.isNaN(startsAt) || startsAt + duration * MINUTE < now) return;
  if (!old) {
    if (!desk.meetings.on || !desk.meetings.pages.includes(booking.calendarId)) return;
    try { await checkPlatformTool(db, tenantId, 'ai-sales-agent'); } catch { return; }
  }
  const [calendarDoc, reps] = await Promise.all([db.doc(`tenants/${tenantId}/calendars/${booking.calendarId}`).get(), root.collection('reps').get()]), page = calendarDoc.data() ?? {};
  const people = reps.docs.map(doc => ({ ...doc.data(), uid: doc.id }));
  // The salesperson who had this customer on a call, or else the one the booking page names.
  const own = people.find(rep => rep.uid === call?.repUid) ?? (page.hostName ? people.find(rep => same(rep.name, page.hostName)) : undefined);
  await db.runTransaction(async tx => {
    const before = fromStore((await tx.get(ref)).data()), first = !before.secret, moved = !first && (before.startsAt !== startsAt || before.status !== 'booked');
    const row = {
      status: 'booked', start: new Date(startsAt).toISOString(), startsAt, duration, timezone: zoneOf(booking.timezone, desk.timezone), name: String(booking.name ?? '').slice(0, 120), email: String(booking.email ?? '').slice(0, 254),
      phone: String(booking.whatsapp ?? booking.phone ?? '').slice(0, 40), service: String(booking.serviceName ?? page.name ?? '').slice(0, 150), calendarId: String(booking.calendarId ?? ''), bookingPage: String(page.slug ?? ''),
      canChange: page.active === true && page.afterBooking?.allowCancelReschedule !== false, language: LANGUAGES.includes(page.language) ? page.language : desk.language,
    };
    const patch = {
      ...Object.fromEntries(Object.entries(row).filter(([key, value]) => before[key] !== value)), ...(own && !before.repUid ? { repUid: own.uid, repName: own.name ?? '' } : {}),
      ...(first ? { id: bookingId, tenantId, secret: randomBytes(32).toString('hex'), createdAt: new Date(now).toISOString(), ...(own ? {} : { repUid: '', repName: '' }) } : {}),
      ...(first || moved ? { since: now, mailNext: first ? 'confirm' : 'moved', mailAt: now, mailTries: 0, mailProblem: '' } : {}),
    };
    if (Object.keys(patch).length) tx.set(ref, timed(patch), { merge: true });
  });
}

const linkOf = (origin, desk, meeting) => `${origin}/live/${encodeURIComponent(desk.slug)}?meet=${meeting.id}.${meeting.secret}&lang=${meeting.language}`;

/** Sends the emails whose time has come. Runs every minute. */
export async function sendMeetingMails(db, { mail, origin, now = Date.now() }) {
  const due = await db.collectionGroup('meetings').where('mailAt', '<=', Timestamp.fromMillis(now)).orderBy('mailAt').limit(MOST_AT_ONCE).get();
  const results = await Promise.all(due.docs.map(doc => sendOne(db, doc.ref, { mail, origin, now }).catch(error => { logger.error('AI Sales Agent could not send a meeting email.', { meeting: doc.ref.path, problem: error.message }); return ''; })));
  return results.filter(Boolean);
}
async function sendOne(db, ref, { mail, origin, now }) {
  const root = ref.parent.parent, desk = deskFrom((await root.get()).data()), remind = desk.meetings.remind;
  const plan = (meeting, sent) => nextMail(sent, { ...meeting, remind });
  // Taking it first keeps two runs from sending the same email.
  const meeting = await db.runTransaction(async tx => {
    const saved = fromStore((await tx.get(ref)).data());
    if (saved.status !== 'booked' || !saved.mailNext || !saved.mailAt || saved.mailAt > now) return null;
    const reminder = saved.mailNext === 'day' || saved.mailNext === 'hour';
    if (now >= saved.startsAt || reminder && !remind) { tx.update(ref, { mailNext: '', mailAt: null }); return null; }
    // After a time without service, "tomorrow" would no longer be true.
    if (saved.mailNext === 'day' && saved.startsAt - now < 20 * HOUR) { tx.update(ref, timed(plan(saved, 'day'))); return null; }
    tx.update(ref, { mailAt: Timestamp.fromMillis(now + TRY_AGAIN_MS), mailTries: (saved.mailTries ?? 0) + 1 });
    return { ...saved, mailTries: (saved.mailTries ?? 0) + 1 };
  });
  if (!meeting) return '';
  const what = meeting.mailNext, mailer = await mailerFor(db, root.id, mail), rep = meeting.repUid ? (await root.collection('reps').doc(meeting.repUid).get()).data() : null;
  const company = desk.name || 'Upklick', link = linkOf(origin, desk, meeting), id = `${ref.path}/${what}/${meeting.startsAt}`;
  const sent = mailer && meeting.email ? await mailer(meeting.email, meetingMail(what, meeting, { company, link, language: meeting.language, replyTo: rep?.email }), `${id}/customer`) : false;
  if (sent && rep?.email && what !== 'day') await mailer(rep.email, meetingMail(what, meeting, { company, link: `${origin}/dashboard/ai-sales-agent`, language: desk.language, zone: desk.timezone, team: true }), `${id}/team`);
  const next = timed({ ...plan(meeting, what), mailTries: 0 });
  // Without a mail service, or after three tries, the team sees that they have to send the link themselves.
  if (sent) await ref.update({ ...next, mailProblem: '', [`mailed.${what}`]: new Date(now).toISOString() });
  else if (!mailer) await ref.update({ mailNext: '', mailAt: null, mailProblem: 'off' });
  else if (meeting.mailTries >= MOST_TRIES) await ref.update({ ...next, mailProblem: 'failed' });
  return sent ? what : '';
}

/** The meeting behind a customer's link. */
export async function ownMeeting(db, tenantId, input) {
  const saved = isId(input?.id) && isSecret(input?.secret) ? fromStore((await db.doc(`salesDesks/${tenantId}/meetings/${input.id}`).get()).data()) : null;
  if (saved?.secret !== input?.secret || !saved) throw refuse('not-found', 'meeting', 'This meeting is not available.');
  return saved;
}
export const meetingOpen = (meeting, at) => meeting.status === 'booked' && at >= meeting.startsAt - EARLY_MS && at < meeting.startsAt + meeting.duration * MINUTE + LATE_MS;
/** What the customer's page shows. Their phone number and email stay with us: the link may have been forwarded. */
export const meetingView = (meeting, at) => ({
  service: meeting.service, start: meeting.start, duration: meeting.duration, name: meeting.name, hostName: meeting.repName ?? '', opensAt: new Date(meeting.startsAt - EARLY_MS).toISOString(),
  state: meeting.status === 'cancelled' ? 'cancelled' : meetingOpen(meeting, at) ? 'open' : at < meeting.startsAt ? 'later' : 'over', bookingPage: meeting.bookingPage, canChange: Boolean(meeting.canChange && meeting.bookingPage) && at < meeting.startsAt,
});

/** The link in a meeting email opens the same booking as the browser that made it. `read` is a plain or a transaction read. */
export async function opensBooking(read, tenantRef, bookingId, token) {
  if (!isId(bookingId) || !isSecret(token)) return false;
  return (await read(tenantRef.firestore.doc(`salesDesks/${tenantRef.id}/meetings/${bookingId}`))).data()?.secret === token;
}
