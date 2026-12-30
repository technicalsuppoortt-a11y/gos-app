/**
 * How much an account may use its AI Sales Agent, and what a minute costs:
 *   salesDeskAdmins/platform            longest call, longest AI call and usual AI minutes, for everyone
 *   salesDeskAdmins/{admin uid}         most salespeople, minutes and AI minutes in each of that admin's accounts, set by the platform
 *   salesDesks/{tenantId}/state/limits  the same for one account, set by its admin
 *                                       in all three: how long a test of the assistant may last, set by the platform
 *   communicationRates/sales_call       price of a minute, paid from the Communication Wallet
 *   communicationRates/sales_call_ai    price of a minute with the AI assistant
 * The server alone reads and writes these.
 */
import { chargeUsage, findPayer } from './communication-ledger.js';
import { round4 } from './billing-engine.js';
import { NO_ADMIN } from './platform-tools.js';
import { aiFrom } from './sales-desk-ai-access.js';
import { voiceState } from './sales-desk-voice.js';
import { refuse } from './sales-desk-settings.js';

export const LONGEST_CALL_MINUTES = 120;
export const CALL_RATE = 'sales_call', AI_RATE = 'sales_call_ai';
/** The AI voice costs the platform money for every minute, so an account nobody set a number for still has one. */
export const AI_MINUTES = 100, LONGEST_AI_MINUTES = 10;
/** Trying the assistant on its own page is paid by the platform too. How long one test may last, and how many an account may start in all, not in a day. */
export const TRY_MINUTES = 5, TRY_TIMES = 30;
export const monthOf = (now, zone) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit' }).format(new Date(now)).slice(0, 7);
export const priceFrom = (data, key = CALL_RATE) => (data && data.active !== false && Number(data.customer_charge) > 0
  ? { key, provider_cost: Number(data.provider_cost) || 0, customer_charge: Number(data.customer_charge), currency: data.currency || 'EUR' } : null);

const kept = new Map();
/** Forgets what this server remembered, after a change. Other servers follow within 30 seconds. */
export const forgetLimits = () => kept.clear();

/** The lower of the two limits counts. A missing limit means there is none. `fresh`: also what was changed in the last 30 seconds, on whichever server. */
export async function limitsFor(db, tenantId, adminId, now, fresh = false) {
  const saved = kept.get(tenantId);
  if (!fresh && saved && saved.adminId === adminId && now >= saved.at && now - saved.at < 30_000) return saved.limits;
  const [own, above, platform, rate, aiRate] = (await db.getAll(
    db.doc(`salesDesks/${tenantId}/state/limits`), db.doc(`salesDeskAdmins/${adminId || NO_ADMIN}`), db.doc('salesDeskAdmins/platform'), db.doc(`communicationRates/${CALL_RATE}`), db.doc(`communicationRates/${AI_RATE}`),
  )).map(doc => doc.data() ?? {});
  const least = key => { const numbers = [own[key], above[key]].filter(Number.isFinite); return numbers.length ? Math.min(...numbers) : null; };
  const price = priceFrom(rate), aiPrice = priceFrom(aiRate, AI_RATE), payer = price || aiPrice ? await findPayer({ get: ref => ref.get() }, db, { businessId: tenantId }) : null;
  const limits = {
    reps: least('reps'), minutes: least('minutes'), price, aiPrice, walletId: payer?.ok ? payer.walletId : '',
    longestCall: Math.min(Number.isFinite(platform.longestCall) ? platform.longestCall : LONGEST_CALL_MINUTES, LONGEST_CALL_MINUTES),
    /** Whether recordings may have a picture. They take far more room than sound. */ video: platform.video !== false,
    /** The AI is open for this account. */ ai: await aiFrom(db, { tenantId, adminId, own, above }),
    aiMinutes: least('aiMinutes') ?? platform.aiMinutes ?? AI_MINUTES, longestAi: platform.longestAi ?? LONGEST_AI_MINUTES,
    // Only the platform sets these, so the number closest to the account counts, not the lowest.
    tryMinutes: own.tryMinutes ?? above.tryMinutes ?? platform.tryMinutes ?? TRY_MINUTES, tryTimes: own.tryTimes ?? above.tryTimes ?? platform.tryTimes ?? TRY_TIMES,
  };
  kept.set(tenantId, { at: now, adminId, limits });
  return limits;
}

/** What is used and what is left this month. `stop` says why no new call can start. For the AI, `closed` means that nobody opened it for this account, and `off` that the platform has no key. */
export async function usageOf(db, tenantId, desk, now) {
  const limits = await limitsFor(db, tenantId, desk.adminId ?? '', now);
  const [month, wallet, voice] = await Promise.all([
    db.doc(`salesDesks/${tenantId}/months/${monthOf(now, desk.timezone)}`).get(),
    (limits.price || limits.aiPrice) && limits.walletId ? db.doc(`communicationWallets/${limits.walletId}`).get() : null,
    voiceState(db, now),
  ]);
  const used = Math.round((month.data()?.seconds ?? 0) / 60), money = wallet?.data();
  const balance = limits.price || limits.aiPrice ? round4((money?.balance ?? 0) - (money?.held ?? 0)) : null;
  const stop = limits.minutes !== null && used >= limits.minutes ? 'minutes' : limits.price && balance < limits.price.customer_charge ? 'wallet' : '';
  const aiUsed = Math.round((month.data()?.aiSeconds ?? 0) / 60);
  const aiStop = !limits.ai ? 'closed' : !voice.ready ? 'off' : aiUsed >= limits.aiMinutes ? 'minutes' : limits.aiPrice && balance < limits.aiPrice.customer_charge ? 'wallet' : '';
  return { limits, used, balance, stop, ai: { used: aiUsed, minutes: limits.aiMinutes, price: limits.aiPrice?.customer_charge ?? 0, stop: aiStop, voice: voice.voice, tryMinutes: limits.tryMinutes, tryTimes: limits.tryTimes } };
}

export const testsRef = (db, tenantId) => db.doc(`salesDesks/${tenantId}/state/tests`);
/** A test may connect again when its line drops, but not without end. */
const MOST_LINES = 10;
/**
 * Starts a test of the assistant, or lets a running one connect again. Every test counts once and for good. `undo` gives it back when the voice never answered.
 */
export async function countTest(db, tenantId, id, { tryMinutes, tryTimes }, now) {
  const ref = testsRef(db, tenantId), key = typeof id === 'string' && /^[\w-]{8,60}$/.test(id) ? id : 'page';
  const read = async tx => { const saved = (await tx.get(ref)).data() ?? {}; return { used: saved.used ?? 0, running: Object.fromEntries(Object.entries(saved.running ?? {}).filter(([, row]) => row.until > now)) }; };
  const { until, used, first } = await db.runTransaction(async tx => {
    const { used: before, running } = await read(tx), row = running[key];
    if (row && row.lines >= MOST_LINES || !row && before >= tryTimes) throw refuse('resource-exhausted', 'try-used', 'All tests of this account are used.');
    running[key] = row ? { ...row, lines: row.lines + 1 } : { until: now + tryMinutes * 60_000, lines: 1 };
    tx.set(ref, { used: before + (row ? 0 : 1), running });
    return { until: running[key].until, used: before + (row ? 0 : 1), first: !row };
  });
  const undo = () => (first ? db.runTransaction(async tx => { const { used: counted, running } = await read(tx); if (!running[key]) return; delete running[key]; tx.set(ref, { used: Math.max(0, counted - 1), running }); }) : undefined);
  return { until, tests: { used, most: tryTimes }, undo };
}

/** Charges a finished call by the started minute: its time with a person and its time with the assistant. Time that never connected is free. */
export async function chargeCall(db, tenantId, desk, call, now) {
  const { price, aiPrice } = await limitsFor(db, tenantId, desk.adminId ?? '', now);
  const parts = [
    { field: 'charge', rate: price, seconds: call.video === 'connected' ? call.seconds : 0, id: call.id, description: 'Sales call' },
    { field: 'aiCharge', rate: aiPrice, seconds: call.heard ? call.aiSeconds : 0, id: `${call.id}-ai`, description: 'Sales call with the AI assistant' },
  ].filter(part => part.rate && part.seconds);
  for (const { field, rate, seconds, id, description } of parts) {
    const minutes = Math.ceil(seconds / 60);
    const charge = await db.runTransaction(tx => chargeUsage(tx, db, {
      businessId: tenantId, messageId: id, messagePath: `salesDesks/${tenantId}/calls/${call.id}`, channel: CALL_RATE, provider: 'upklick', quantity: minutes, rate, description,
    }, new Date(now).toISOString()));
    if (charge.ok && !charge.duplicate) await db.doc(`salesDesks/${tenantId}/calls/${call.id}`).set({ [field]: { minutes, amount: charge.customer_charge, currency: charge.currency } }, { merge: true });
  }
}
