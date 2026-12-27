/**
 * Agreements that a customer signs on a sales call, or later from an email.
 *   salesAgreements/{id}   the text exactly as it was sent, and what happened to it. For the server only.
 * The account writes the text once, in its sales folder. The customer holds their own open call, or a link with a random key.
 * The team sees what state an agreement is in but never gets that link, so nobody here can sign in the customer's name.
 */
import { createHash, randomBytes } from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { agreementMail } from './sales-desk-agreement-mail.js';
import { callFrom, fromStore, syncCrm } from './sales-desk-crm.js';
import { mailerFor } from './sales-desk-mail.js';
import { deskFrom, LANGUAGES, refuse, text } from './sales-desk-settings.js';

const DAY_MS = 86400_000, SIGN_DAYS = 30, MOST_MAILS = 5;
const LOCALES = { ar: 'ar-EG-u-nu-latn', en: 'en-GB', nl: 'nl', de: 'de' };
const isKey = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const hash = value => createHash('sha256').update(value).digest('hex');
const row = (db, id) => db.doc(`salesAgreements/${id}`);
const gone = () => refuse('not-found', 'agreement-gone', 'This agreement is not available.');

const dayIn = (at, zone) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(at));
/** The last day to withdraw. The day of signing does not count, and a period that would end in a weekend ends on the Monday. */
export function lastDayOf(signedAt, days, zone) {
  const last = new Date(Date.parse(`${dayIn(signedAt, zone)}T00:00:00Z`) + days * DAY_MS), weekend = { 6: 2, 0: 1 }[last.getUTCDay()] ?? 0;
  return new Date(last.getTime() + weekend * DAY_MS).toISOString().slice(0, 10);
}
/** Puts the customer's name, the price, the date and the company's name where the account's text asks for them. */
export const fillTerms = (terms, values) => terms.replace(/\{(name|price|date|company)\}/g, (_, key) => values[key]);
/** The date is written the way the text itself is, whatever language the account's pages are in. */
const languageOf = (terms, language) => (/[\u0600-\u06ff]/.test(terms) ? 'ar' : language === 'ar' ? 'en' : language);
export const companyOf = seller => seller.split('\n')[0].trim();

const stateOf = (saved, at) => (saved.status === 'sent' && at >= saved.expiresAt ? 'expired' : saved.status);
const canWithdraw = (saved, at) => saved.status === 'signed' && saved.consumer && dayIn(at, saved.zone) <= saved.lastDay;
/** What both sides may read. */
const agreementView = (saved, at) => ({
  id: saved.id, title: saved.title, terms: saved.terms, price: saved.price, seller: saved.seller, consumer: saved.consumer, withdrawDays: saved.withdrawDays,
  name: saved.name, status: stateOf(saved, at), createdAt: saved.createdAt, expiresAt: saved.expiresAt,
  ...(saved.signedAt ? { signedName: saved.signedName, signedAt: saved.signedAt, lastDay: saved.lastDay } : {}), ...(saved.withdrawnAt ? { withdrawnAt: saved.withdrawnAt } : {}),
});
/** The few words of it that the call keeps, for the team's lists. */
const onCall = (saved, status, at) => ({ title: saved.title, price: saved.price, itemId: saved.itemId, status, at });

/** The salesperson puts an agreement from the folder on the customer's screen. One that the same customer has not signed yet is replaced. */
export async function sendAgreement(db, root, uid, input, at) {
  if (!isKey(input.callId)) throw refuse('invalid-argument', 'gone', 'This call is not available.');
  const [deskDoc, repDoc] = await Promise.all([root.get(), root.collection('reps').doc(uid).get()]), desk = deskFrom(deskDoc.data()), rep = repDoc.data() ?? {};
  const item = desk.items.find(one => one.id === input.itemId && one.kind === 'agreement');
  if (!item) throw refuse('not-found', 'agreement', 'Choose an agreement from the sales folder.');
  const name = text(input.name, 120, 'name'), price = text(input.price, 60, 'price');
  if (!name) throw refuse('invalid-argument', 'customer', 'Enter the customer\'s name.');
  const ref = root.collection('calls').doc(input.callId), secret = randomBytes(20).toString('hex'), id = hash(secret).slice(0, 40);
  const { saved, call } = await db.runTransaction(async tx => {
    const [callDoc, earlier] = await Promise.all([tx.get(ref), tx.get(db.collection('salesAgreements').where('callId', '==', input.callId))]);
    const open = callDoc.exists ? callFrom(callDoc) : null;
    if (!open || open.repUid !== uid || open.status !== 'live') throw refuse('failed-precondition', 'gone', 'This call is not available.');
    const date = new Date(at).toLocaleDateString(LOCALES[languageOf(item.terms, desk.language)], { day: 'numeric', month: 'long', year: 'numeric', timeZone: desk.timezone });
    const next = {
      id, secret, tenantId: root.id, callId: open.id, itemId: item.id, title: item.title, price, seller: item.seller, name, zone: desk.timezone,
      terms: fillTerms(item.terms, { name, price, date, company: companyOf(item.seller) }), consumer: item.consumer, withdrawDays: item.withdrawDays,
      rep: { uid, name: rep.name ?? open.repName, email: rep.email ?? '' }, email: open.visitor?.email ?? '', status: 'sent', mails: 0, createdAt: at, expiresAt: at + SIGN_DAYS * DAY_MS,
    };
    const replaced = earlier.docs.filter(doc => doc.data().status === 'sent');
    replaced.forEach(doc => tx.update(doc.ref, { status: 'canceled' }));
    tx.create(row(db, id), { ...next, createdAt: Timestamp.fromMillis(at), expiresAt: Timestamp.fromMillis(next.expiresAt) });
    tx.set(ref, { agreements: { ...Object.fromEntries(replaced.map(doc => [doc.id, FieldValue.delete()])), [id]: onCall(next, 'sent', at) } }, { merge: true });
    return { saved: next, call: open };
  });
  await syncCrm(db, root.id, desk, call, at, { stage: 'BOOKING', forward: true, event: { type: `agreement-${id.slice(0, 8)}`, title: 'Got an agreement on a sales call', detail: [saved.title, saved.price].filter(Boolean).join(' · ') } });
  return { id, title: saved.title, price: saved.price };
}

/** The account's own people read what was sent and signed. */
export async function teamAgreement(db, tenantId, id, at) {
  const saved = isKey(id) ? fromStore((await row(db, id).get()).data()) : null;
  if (saved?.tenantId !== tenantId) throw gone();
  return { ...agreementView(saved, at), email: saved.email, rep: saved.rep.name };
}

/** The customer's own agreement, opened with the key from their link or with the call they are on. */
async function ownAgreement(db, input) {
  if (isKey(input.key)) {
    const saved = await row(db, hash(input.key).slice(0, 40)).get();
    if (saved.exists) return fromStore(saved.data());
  } else if (isKey(input.id) && isKey(input.callId) && isKey(input.guest)) {
    const saved = fromStore((await row(db, input.id).get()).data());
    if (saved.callId === input.callId) {
      const call = (await db.doc(`salesDesks/${saved.tenantId}/calls/${saved.callId}`).get()).data();
      if (call?.guestHash === hash(input.guest)) return saved;
    }
  }
  throw gone();
}

/** What the customer can do with their agreement: read, sign, get it by email, and withdraw from it. */
export async function agreementRequest(db, input, at, { mail, origin }) {
  const found = await ownAgreement(db, input), ref = row(db, found.id), root = db.doc(`salesDesks/${found.tenantId}`);
  const [deskDoc, mailer] = await Promise.all([root.get(), mailerFor(db, found.tenantId, mail)]), desk = deskFrom(deskDoc.data());
  const language = LANGUAGES.includes(input.language) ? input.language : desk.language, link = `${origin}/agreement/${found.secret}?lang=${language}`;
  const answer = (saved, more = {}) => ({
    ...agreementView(saved, at), email: saved.email, canWithdraw: canWithdraw(saved, at), mail: Boolean(mailer), path: `/agreement/${saved.secret}`,
    brand: { name: desk.name, logoUrl: desk.logoUrl, color: desk.color, language: desk.language }, ...more,
  });
  const email = text(input.email, 254, 'email').toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw refuse('invalid-argument', 'email', 'Enter a valid email address.');
  /** The customer's copy in their language, and the team's in the account's own. */
  const tellBoth = async (saved, what) => {
    if (!mailer) return { copied: false };
    const [copied] = await Promise.all([
      saved.email ? mailer(saved.email, agreementMail(what, saved, { language, link, canWithdraw: canWithdraw(saved, at) }), `${saved.id}/${what}/customer`) : false,
      saved.rep.email ? mailer(saved.rep.email, agreementMail(what, saved, { language: desk.language, team: true }), `${saved.id}/${what}/team`) : false,
    ]);
    return { copied };
  };
  /** Changes the agreement once, together with the call it came from. A second press gives the same answer. */
  const change = (allowed, patch, status) => db.runTransaction(async tx => {
    const saved = fromStore((await tx.get(ref)).data());
    if (!allowed(saved)) return { saved, changed: false };
    const next = { ...saved, ...patch(saved), status };
    tx.update(ref, Object.fromEntries(Object.entries({ ...patch(saved), status }).map(([key, value]) => [key, key.endsWith('At') ? Timestamp.fromMillis(value) : value])));
    tx.set(root.collection('calls').doc(saved.callId), { agreements: { [saved.id]: onCall(saved, status, at) } }, { merge: true });
    return { saved: next, changed: true };
  });
  const inCrm = async (saved, details) => {
    const doc = await root.collection('calls').doc(saved.callId).get();
    if (!doc.exists) return;
    const call = callFrom(doc);
    // Someone who gave no email during the call is known by the one they signed with.
    if (saved.email && !call.visitor?.phone && !call.visitor?.email) {
      call.visitor = { ...call.visitor, name: call.visitor?.name || saved.signedName, email: saved.email };
      await doc.ref.set({ visitor: call.visitor }, { merge: true });
    }
    await syncCrm(db, saved.tenantId, desk, call, at, details);
  };

  switch (input.act) {
    case 'read': return answer(found);
    case 'sign': {
      const signedName = text(input.name, 120, 'name');
      if (signedName.length < 2) throw refuse('invalid-argument', 'signature', 'Type your full name to sign.');
      if (input.agreed !== true) throw refuse('invalid-argument', 'agreed', 'Tick the box to say that you agree.');
      // A consumer must get the agreement in a form they can keep.
      if (found.consumer && mailer && !email && !found.email) throw refuse('invalid-argument', 'email', 'Enter your email address, so we can send you your copy.');
      const { saved, changed } = await change(now => stateOf(now, at) === 'sent', now => ({ signedName, signedAt: at, lastDay: now.consumer ? lastDayOf(at, now.withdrawDays, now.zone) : '', email: email || now.email }), 'signed');
      if (!changed) {
        if (saved.status === 'signed') return answer(saved);
        throw refuse('failed-precondition', saved.status === 'canceled' ? 'agreement-replaced' : 'agreement-expired', 'This agreement can no longer be signed.');
      }
      const [told] = await Promise.all([tellBoth(saved, 'signed'), inCrm(saved, { stage: 'BOOKING', forward: true, event: { type: `signed-${saved.id.slice(0, 8)}`, title: 'Signed an agreement', detail: [saved.title, saved.price, saved.signedName].filter(Boolean).join(' · ') } })]);
      return answer(saved, told);
    }
    // The link to sign later, or one more copy of what was signed.
    case 'mail': {
      if (!email) throw refuse('invalid-argument', 'email', 'Enter a valid email address.');
      if (!mailer) throw refuse('failed-precondition', 'no-mail', 'Email is not set up here.');
      const { saved, count } = await db.runTransaction(async tx => {
        const now = fromStore((await tx.get(ref)).data()), state = stateOf(now, at);
        if (state === 'canceled' || state === 'expired') throw refuse('failed-precondition', state === 'canceled' ? 'agreement-replaced' : 'agreement-expired', 'This agreement can no longer be signed.');
        if (now.mails >= MOST_MAILS) throw refuse('resource-exhausted', 'mails', 'This agreement was already sent many times.');
        tx.update(ref, { mails: now.mails + 1, email });
        return { saved: { ...now, email }, count: now.mails };
      });
      const copied = await mailer(email, agreementMail(saved.status === 'sent' ? 'link' : saved.status, saved, { language, link, canWithdraw: canWithdraw(saved, at) }), `${saved.id}/${saved.status}/again-${count}`);
      if (!copied) throw refuse('unavailable', 'mail-failed', 'The email could not be sent.');
      return answer(saved, { copied });
    }
    case 'withdraw': {
      const { saved, changed } = await change(now => canWithdraw(now, at), now => ({ withdrawnAt: at, email: email || now.email }), 'withdrawn');
      if (!changed) {
        if (saved.status === 'withdrawn') return answer(saved);
        throw refuse('failed-precondition', 'withdraw-late', 'This agreement can no longer be withdrawn from here.');
      }
      // A sale that was taken back is no longer counted as one, unless the same customer signed something else on that call.
      const over = await db.runTransaction(async tx => {
        const callRef = root.collection('calls').doc(saved.callId), { result, agreements = {} } = (await tx.get(callRef)).data() ?? {};
        if (Object.values(agreements).some(other => other.status === 'signed')) return false;
        if (result?.outcome === 'won') tx.set(callRef, { result: { ...result, outcome: 'lost', lostReason: 'Withdrew', value: 0 } }, { merge: true });
        return true;
      });
      const [told] = await Promise.all([tellBoth(saved, 'withdrawn'), inCrm(saved, { ...(over ? { stage: 'CLOSED_LOST', extra: { lostReason: 'Withdrew' } } : {}), event: { type: `withdrawn-${saved.id.slice(0, 8)}`, title: 'Withdrew from an agreement', detail: [saved.title, saved.price, saved.signedName].filter(Boolean).join(' · ') } })]);
      return answer(saved, told);
    }
    default: throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
  }
}
