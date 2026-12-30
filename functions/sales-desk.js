/**
 * AI Sales Agent calls, server side. Each account has one desk:
 *   salesDesks/{tenantId}                 what the account set up
 *   salesDesks/{tenantId}/reps/{uid}      one salesperson: status and last report (written by their browser), turn (written here)
 *   salesDesks/{tenantId}/reps/{uid}/devices/{id}  their phones and browsers that get alerts, for the server only
 *   salesDesks/{tenantId}/calls/{callId}  the full record of a call, for the account only
 *   salesDesks/{tenantId}/knowledge/{id}  what the AI assistant can search: copied Knowledge Base texts, and what stands in files of the sales folder
 *   salesDesks/{tenantId}/days/{date}     daily counters
 *   salesDesks/{tenantId}/links/{id}      the call that an order or a booking came from
 *   salesDesks/{tenantId}/meetings/{id}   booked meetings that open in the call room (sales-desk-meetings.js)
 *   salesDesks/{tenantId}/recordings/{id} the sound and text of calls whose visitor said yes (sales-desk-recordings.js)
 *   salesDesks/{tenantId}/visitors/{id}   the pages people are on right now, without who they are (sales-desk-visitors.js)
 *   salesCalls/{callId}                   the little a visitor may see, opened with an unguessable id
 *   salesAgreements/{id}                  agreements sent on a call, for the server only (sales-desk-agreements.js)
 * Every change to who is on which call happens in one transaction per desk, so two calls can never take the same person.
 */
import { createHash, randomBytes } from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import { checkPlatformTool } from './platform-tools.js';
import { availability, deskOpen, MANAGER_SILENT_MS, MEETING_PATIENCE_MS, OPEN_STATUSES, routeCalls } from './sales-desk-routing.js';
import { cleanSettings, cleanSlug, deskDefaults, deskFrom, LANGUAGES, PICTURES, publicDesk, recordingLevel, agentPicture, refuse, text, timezone } from './sales-desk-settings.js';
import { callFrom, fromStore, syncCrm } from './sales-desk-crm.js';
import { linkSale } from './sales-desk-links.js';
import { chargeCall, limitsFor, monthOf, usageOf } from './sales-desk-limits.js';
import { syncTeam, takesPlace } from './sales-desk-team.js';
import { actAs, addTalk, agentFrom, cleanAgent, cleanTalk, instructions, resultOf, toolsFor } from './sales-desk-agent.js';
import { closeVoice, needsOffer, openVoice } from './sales-desk-voice.js';
import { draftAnswers } from './sales-desk-answers.js';
import { suggestionRequest } from './sales-desk-suggestions.js';
import { facesRequest } from './sales-desk-faces.js';
import { askForFilm } from './sales-desk-films.js';
import { guideBrief, guideTexts, itemTextRequest, platformGuide, sellsPlatform } from './sales-desk-knowledge.js';
import { alertsRequest, alertTeam } from './sales-desk-alerts.js';
import { followUpRequest } from './sales-desk-follow-up.js';
import { meetingOpen, meetingView, ownMeeting } from './sales-desk-meetings.js';
import { resultsOf, trackingOf } from './sales-desk-ads.js';
import { agreementRequest, sendAgreement, teamAgreement } from './sales-desk-agreements.js';
import { closeRooms, teamRequest } from './sales-desk-coach.js';
import { translateMessage, translatorName } from './sales-desk-translate.js';
import { hereRequest } from './sales-desk-visitors.js';
import { coachingRequest, forgetRecording, moveDeletion, recordingRequest, textsAllowed } from './sales-desk-recordings.js';

const TOOL = 'ai-sales-agent';
const TIME_FIELDS = new Set(['createdAt', 'answeredAt', 'endedAt', 'ringUntil', 'expiresAt', 'visitorSeen', 'lastSeen', 'lastOffered', 'connectedAt', 'resultAt', 'paidAt', 'aiAt', 'lineAt']);
const OUTCOMES = { won: 'PAYMENT_COMPLETED', qualified: 'QUALIFIED', 'follow-up': 'FOLLOW_UP_NEEDED', lost: 'CLOSED_LOST', 'not-connected': null };
const SOURCE_FIELDS = ['page', 'title', 'referrer', 'assetId', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid', 'ttclid'];
const hash = value => createHash('sha256').update(value).digest('hex');
const isKey = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const validId = value => typeof value === 'string' && /^[\w-]{1,150}$/.test(value);

const toStore = row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, TIME_FIELDS.has(key) && typeof value === 'number' ? Timestamp.fromMillis(value) : value]));
const dayOf = (now, zone) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));

/** The part of a call that the visitor's page follows. */
const visitorView = call => ({
  status: call.status === 'live' ? 'open' : !OPEN_STATUSES.includes(call.status) ? 'ended' : call.agent ? 'ai' : call.status,
  reason: call.reason ?? '', position: call.position ?? 0, hostUid: call.repUid ?? '', hostName: call.repName || call.agentName || '', expiresAt: call.expiresAt,
  // With the AI assistant: whether a person is being asked to join, or nobody could.
  ...(call.agent ? { agent: true, handoff: call.status === 'waiting' || call.status === 'ringing' ? 'calling' : call.handoff ?? '' } : {}),
  // The question about recording and its answer, whether a colleague may listen, and a manager who joined for everyone to see.
  ...(call.record ? { record: call.record } : {}), ...(call.picture ? { picture: call.picture } : {}), ...(call.recordAi ? { recordAi: call.recordAi } : {}), ...(call.told ? { told: true } : {}), ...(call.mayListen ? { mayListen: true } : {}), ...(call.translate ? { translate: call.translate } : {}), team: call.team?.guestRoom ? { name: call.team.name, room: call.team.guestRoom } : null,
});
const VIEW_FIELDS = ['status', 'reason', 'position', 'repUid', 'repName', 'expiresAt', 'handoff', 'record', 'team'];
/** The most AI calls one account can have at the same moment. */
const FORM_LIFE_MS = 24 * 3600_000, TRY_MS = 5 * 60_000, MOST_AI_CALLS = 10, MOST_PASSES = 12, MOST_KNOWLEDGE = 60, KNOWLEDGE_LETTERS = 100_000;

const shiftCache = new Map();
/** Working hours come from the team list the account already keeps. They change rarely, so they are read every 30 seconds at most. */
async function teamShifts(db, tenantId, now) {
  const cached = shiftCache.get(tenantId);
  if (cached && now - cached.at < 30_000 && now >= cached.at) return cached.shifts;
  const members = await db.collection(`settings/team_${tenantId}/members`).get();
  const shifts = new Map(members.docs.flatMap(doc => {
    const member = doc.data(), owner = member.isOwner === true || /^owner$/i.test(member.role ?? '');
    const row = { shift: owner ? null : member.shiftSchedule ?? null, share: member.leadAllocationPercent ?? null, gone: member.deleted === true || member.active === false };
    return [...new Set([member.authUid, doc.id].filter(Boolean))].map(id => [id, row]);
  }));
  shiftCache.set(tenantId, { at: now, shifts });
  return shifts;
}

const repsFrom = (snapshot, shifts) => snapshot.docs.map(doc => {
  const rep = { ...fromStore(doc.data()), uid: doc.id }, member = shifts.get(doc.id);
  return { ...rep, share: rep.share ?? member?.share ?? null, shift: member?.shift ?? null, ...(member?.gone || rep.gone ? { receiving: false } : {}) };
});
const callsFrom = snapshot => snapshot.docs.map(callFrom);

const lines = new Map();
/** Takes one change per desk at a time on this server. Other servers are kept in step by the transaction; this only saves retries. */
function inLine(tenantId, action) {
  const next = (lines.get(tenantId) ?? Promise.resolve()).then(action), done = next.catch(() => undefined);
  lines.set(tenantId, done);
  void done.then(() => { if (lines.get(tenantId) === done) lines.delete(tenantId); });
  return next;
}

/** Runs `work` on the desk's current state, moves every open call forward, then saves all of it together. */
async function onDesk(db, tenantId, now, work) {
  const root = db.doc(`salesDesks/${tenantId}`), router = root.collection('state').doc('router');
  const shifts = await teamShifts(db, tenantId, now);
  let finished = [], voices = [], absent = [], alerts = null;
  const answer = await inLine(tenantId, () => db.runTransaction(async tx => {
    const [deskDoc, routerDoc, repDocs, callDocs] = await Promise.all([
      tx.get(root), tx.get(router), tx.get(root.collection('reps')), tx.get(root.collection('calls').where('status', 'in', OPEN_STATUSES)),
    ]);
    if (!deskDoc.exists) throw refuse('not-found', 'no-desk', 'This sales desk is not set up yet.');
    const desk = deskFrom(deskDoc.data());
    const reps = repsFrom(repDocs, shifts), calls = callsFrom(callDocs);
    const callChanges = new Map(), repChanges = new Map(), counters = {}, writes = [];
    const rang = new Map(calls.map(call => [call.id, call.ringing ?? []]));
    const state = {
      tx, root, desk, reps, calls,
      setCall(call, patch) { Object.assign(call, patch); callChanges.set(call.id, { ...callChanges.get(call.id), ...patch }); },
      addCall(call) { calls.push(call); callChanges.set(call.id, call); },
      setRep(rep, patch) { Object.assign(rep, patch); repChanges.set(rep.uid, { ...repChanges.get(rep.uid), ...patch }); },
      count(name, by = 1) { counters[name] = (counters[name] ?? 0) + by; },
      write(change) { writes.push(change); },
    };
    // A manager whose page went away is not on the call any more, and nobody is told that they are.
    const silent = calls.filter(call => call.team && now - call.team.seen >= MANAGER_SILENT_MS);
    absent = silent.map(call => call.team);
    silent.forEach(call => state.setCall(call, { team: null }));
    const result = await work(state);
    const routed = routeCalls({ desk, reps, calls, turn: routerDoc.data()?.turn ?? 0, now });
    for (const [id, patch] of routed.calls) {
      callChanges.set(id, { ...callChanges.get(id), ...patch });
      Object.assign(calls.find(call => call.id === id), patch);
    }
    for (const [uid, patch] of routed.reps) repChanges.set(uid, { ...repChanges.get(uid), ...patch });
    finished = calls.filter(call => callChanges.has(call.id) && !OPEN_STATUSES.includes(call.status));
    // The assistant leaves when a person takes over, and when the call is over.
    const left = calls.filter(call => call.voiceLine && (call.status === 'live' || finished.includes(call)));
    voices = left.map(call => call.voiceLine);
    left.forEach(call => state.setCall(call, { voiceLine: '' }));
    let seconds = 0, aiSeconds = 0;
    for (const call of finished) {
      if (call.status === 'missed') {
        state.count('missed');
        state.count(`missed_${call.reason.replaceAll('-', '_')}`);
        // Someone who came for a booked meeting and found nobody has to hear from us.
        if (call.meeting && customerKnown(call)) state.setCall(call, { callBack: 'open' });
      } else {
        const length = call.repUid ? Math.max(0, Math.round((call.endedAt - call.answeredAt) / 1000)) : 0;
        seconds += length;
        state.setCall(call, { seconds: length });
        if (call.agent) {
          const withAgent = Math.max(0, Math.round(((call.repUid ? call.answeredAt : call.endedAt) - call.aiAt) / 1000)), result = call.repUid ? null : resultOf(call);
          aiSeconds += withAgent;
          // Someone who wanted a person, or is still deciding, and left a way to reach them.
          const callBack = !call.repUid && customerKnown(call) && (call.handoff === 'nobody' || (result ?? call.result)?.outcome === 'follow-up');
          state.setCall(call, { aiSeconds: withAgent, ...(result ? { result } : {}), ...(callBack ? { callBack: 'open' } : {}) });
        }
      }
    }
    if (seconds || aiSeconds) {
      if (seconds) state.count('seconds', seconds);
      if (aiSeconds) state.count('ai_seconds', aiSeconds);
      const month = monthOf(now, desk.timezone);
      writes.push(write => write.set(root.collection('months').doc(month), { month, seconds: FieldValue.increment(seconds), ...(aiSeconds ? { aiSeconds: FieldValue.increment(aiSeconds) } : {}) }, { merge: true }));
    }
    for (const [id, patch] of callChanges) {
      tx.set(root.collection('calls').doc(id), toStore(patch), { merge: true });
      if (VIEW_FIELDS.some(field => field in patch)) tx.set(db.doc(`salesCalls/${id}`), toStore({ ...visitorView(calls.find(call => call.id === id)), desk: true }), { merge: true });
    }
    for (const [uid, patch] of repChanges) tx.set(root.collection('reps').doc(uid), toStore(patch), { merge: true });
    // Reading and writing this one record makes every assignment on a desk wait for the one before it.
    if (callChanges.size) tx.set(router, { turn: routed.turn, version: FieldValue.increment(1) }, { merge: true });
    if (Object.keys(counters).length) {
      const date = dayOf(now, desk.timezone);
      tx.set(root.collection('days').doc(date), { date, ...Object.fromEntries(Object.entries(counters).map(([key, by]) => [key, FieldValue.increment(by)])) }, { merge: true });
    }
    writes.forEach(change => change(tx));
    alerts = {
      reps, moved: calls.filter(call => 'ringing' in (callChanges.get(call.id) ?? {})).map(call => ({ call, before: rang.get(call.id) ?? [] })),
      switchedOff: [...routed.reps].filter(([, patch]) => patch.status === 'offline').map(([uid]) => uid),
    };
    return { result, desk, calls };
  }));
  await Promise.all([alertTeam(db, tenantId, alerts, now), ...voices.map(line => closeVoice(db, line, now)), ...absent.map(team => closeRooms(db, team)), ...finished.map(call => afterCall(db, tenantId, answer.desk, call, now))]);
  return answer;
}

const customerKnown = call => Boolean(call.visitor?.phone || call.visitor?.email);
const lengthText = ({ seconds = 0, aiSeconds = 0 }) => { const all = seconds + aiSeconds; return `${Math.floor(all / 60)}:${String(all % 60).padStart(2, '0')}`; };
// Fixed titles, because the CRM translates them.
const CALL_TITLES = { won: 'Sales call: sold', qualified: 'Sales call: interested', 'follow-up': 'Sales call: follow up', lost: 'Sales call: not interested', 'not-connected': 'Sales call: could not talk' };
/** An offer, or a way to pay or book, moves the customer forward. */
const shownForCrm = (what, title) => ({
  stage: what === 'offer' ? 'BOOKING_OFFERED' : 'BOOKING', forward: true,
  event: { type: what, title: what === 'offer' ? 'Saw an offer on a sales call' : 'Got a payment or booking link on a sales call', detail: title },
});
/** What a result changes on the customer in the CRM. */
const resultForCrm = result => ({
  stage: OUTCOMES[result.outcome] ?? undefined, value: result.value,
  extra: {
    ...(result.outcome === 'qualified' || result.outcome === 'won' ? { qualificationStatus: 'Qualified' } : {}),
    ...(result.nextAt ? { nextFollowUpAt: result.nextAt } : {}), ...(result.nextStep ? { nextFollowUp: result.nextStep } : {}),
    ...(result.lostReason ? { lostReason: result.lostReason } : {}), ...(result.note ? { notes: FieldValue.arrayUnion(result.note) } : {}),
  },
});
const callLine = call => ({ type: 'call', title: CALL_TITLES[call.result?.outcome] ?? 'Sales call', detail: [[call.agent && `${call.agentName} (AI)`, call.repName].filter(Boolean).join(' + '), lengthText(call), call.result?.note].filter(Boolean).join(' · ') });

/** Keeps the chat with the call, then removes the connection details, which include network addresses. */
async function afterCall(db, tenantId, desk, call, now) {
  const shared = db.doc(`salesCalls/${call.id}`);
  try {
    const messages = await shared.collection('messages').orderBy('at').limit(300).get();
    if (!messages.empty) await db.doc(`salesDesks/${tenantId}/calls/${call.id}`).set({ chat: messages.docs.map(doc => { const { from, text: words, at } = doc.data(); return { from, text: words, at }; }) }, { merge: true });
    await Promise.all(['guests', 'messages'].map(name => db.recursiveDelete(shared.collection(name))));
    await shared.set({ show: FieldValue.delete(), hostSession: FieldValue.delete(), team: FieldValue.delete() }, { merge: true });
    if (call.team) await closeRooms(db, call.team);
  } catch (error) {
    logger.error('AI Sales Agent could not tidy up a finished call.', { tenantId, callId: call.id, problem: error.message });
  }
  if (call.status === 'ended') {
    try { await chargeCall(db, tenantId, desk, call, now); } catch (error) { logger.error('AI Sales Agent could not charge a finished call.', { tenantId, callId: call.id, problem: error.message }); }
  }
  if (call.status === 'ended') {
    const { result } = call, alone = call.agent && !call.repUid;
    // Someone who only tried the assistant and said nothing about themselves is not a customer yet.
    if (alone && !customerKnown(call)) return;
    await syncCrm(db, tenantId, desk, call, now, { event: callLine(call), ...(alone && result ? resultForCrm(result) : {}) });
  }
  else if (customerKnown(call) && !call.details) await syncCrm(db, tenantId, desk, call, now, { stage: 'CLOSED_LOST', event: { type: 'missed', title: 'Missed sales call', detail: call.source?.title || call.source?.page || '' } });
}

/** Counts recent tries by one device and by one internet address. Reads now; the returned function saves. */
async function rateLimit(tx, root, name, { device, ip }, now, { perDevice, perAddress, minutes }) {
  const refs = [[device, perDevice], [ip, perAddress]].filter(([id]) => id).map(([id, most]) => ({ ref: root.collection('limits').doc(hash(`${name}/${id}`).slice(0, 40)), most }));
  const docs = await Promise.all(refs.map(({ ref }) => tx.get(ref)));
  const rows = docs.map((doc, index) => {
    const saved = doc.data(), fresh = saved && now - saved.from < minutes * 60_000;
    const row = { ...refs[index], from: fresh ? saved.from : now, count: fresh ? saved.count + 1 : 1 };
    if (row.count > row.most) throw new HttpsError('resource-exhausted', 'Too many tries. Please wait and try again.', { reason: 'too-many', minutes: Math.ceil((saved.from + minutes * 60_000 - now) / 60_000) });
    return row;
  });
  return write => rows.forEach(({ ref, from, count }) => write.set(ref, { from, count, expiresAt: Timestamp.fromMillis(Math.max(now + 86400_000, from + minutes * 60_000)) }));
}

function cleanVisitor(input = {}) {
  const email = text(input.email, 254, 'email').toLowerCase(), phone = text(input.phone, 40, 'phone');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw refuse('invalid-argument', 'email', 'Enter a valid email address.');
  if (phone && !/^[+\d٠-٩۰-۹][\d٠-٩۰-۹\s().-]{5,38}$/.test(phone)) throw refuse('invalid-argument', 'phone', 'Enter a valid phone number.');
  return { name: text(input.name, 120, 'name'), phone, email, language: LANGUAGES.includes(input.language) ? input.language : 'en', device: text(input.device, 60, 'device') };
}
function cleanSource(input) {
  const source = {};
  for (const field of SOURCE_FIELDS) {
    const value = typeof input?.[field] === 'string' ? input[field].trim().slice(0, 300) : '';
    if (value) source[field] = value;
  }
  return source;
}

/** What the visitor wrote in a form just before this call. Its random id went only to the browser that sent it. */
async function sentForm(db, tenantId, id, now) {
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) return null;
  const lead = (await db.doc(`tenants/${tenantId}/leads/${id}`).get()).data();
  if (!lead?.sourceFormId || lead.archived || now - Date.parse(lead.createdAt) > FORM_LIFE_MS) return null;
  const labels = lead.customFieldLabels ?? {}, line = (value, most) => String(value ?? '').trim().slice(0, most), known = [lead.name, lead.email, lead.phone].map(value => line(value, 300));
  const rows = Object.entries(lead.customFields ?? {}).map(([key, value]) => ({ label: line(labels[key] || key, 120), value: line(value, 600) }));
  const answers = [...rows, ...(lead.message && !rows.some(row => row.value === line(lead.message, 600)) ? [{ label: 'Message', value: line(lead.message, 600) }] : [])].filter(row => row.value && !known.includes(row.value)).slice(0, 30);
  const visitor = {};
  // One detail that a call could not have, such as a number that is too short, must not stop the call.
  for (const field of ['name', 'phone', 'email']) { try { visitor[field] = cleanVisitor({ [field]: line(lead[field], 254) })[field]; } catch { visitor[field] = ''; } }
  if ([visitor.phone, visitor.email, 'Website visitor'].includes(visitor.name)) visitor.name = '';
  return { id, visitor, form: { title: line(lead.sourceAssetName || lead.sourceStep, 160), answers } };
}

async function deskBySlug(db, value) {
  // Buttons on the account's own pages name the account itself, so they keep working when its page name changes.
  if (typeof value === 'string' && value.startsWith('~')) {
    const tenantId = value.slice(1);
    if (!validId(tenantId) || !(await db.doc(`salesDesks/${tenantId}`).get()).exists) throw refuse('not-found', 'no-desk', 'This page is not available.');
    try { await checkPlatformTool(db, tenantId, TOOL); } catch { throw refuse('not-found', 'no-desk', 'This page is not available.'); }
    return tenantId;
  }
  let slug = '';
  try { slug = cleanSlug(value); } catch { /* not an address we ever hand out */ }
  const link = slug ? (await db.doc(`salesDeskLinks/${slug}`).get()).data() : null;
  if (!link) throw refuse('not-found', 'no-desk', 'This page is not available.');
  try { await checkPlatformTool(db, link.tenantId, TOOL); } catch { throw refuse('not-found', 'no-desk', 'This page is not available.'); }
  return link.tenantId;
}
const deskNames = new Map();
/** The account behind a page that reports every minute. Its name and its rights are looked up once a minute at most. */
async function hereDesk(db, slug, now) {
  const cached = deskNames.get(slug);
  if (cached && now - cached.at < 60_000 && now >= cached.at) return cached.tenantId;
  if (deskNames.size > 5000) deskNames.clear();
  let tenantId = '';
  try { tenantId = await deskBySlug(db, slug); } catch (error) { if (error.details?.reason !== 'no-desk') throw error; }
  deskNames.set(slug, { at: now, tenantId });
  return tenantId;
}
/** Whether a salesperson could take a call now, and what the account has used. */
async function teamState(db, tenantId, desk, at) {
  const root = db.doc(`salesDesks/${tenantId}`);
  const [repDocs, callDocs, shifts, usage] = await Promise.all([root.collection('reps').get(), root.collection('calls').where('status', 'in', OPEN_STATUSES).get(), teamShifts(db, tenantId, at), usageOf(db, tenantId, desk, at)]);
  return { usage, state: usage.stop ? 'away' : availability({ desk, reps: repsFrom(repDocs, shifts), calls: callsFrom(callDocs), now: at }) };
}

const knowledgeCache = new Map();
/** The account's own texts and, when it sells the platform, everything about the platform, for the assistant to search in. */
async function knowledgeOf(db, tenantId, desk, now) {
  const cached = knowledgeCache.get(tenantId), fresh = cached && now - cached.at < 60_000 && now >= cached.at;
  const [texts, guide] = await Promise.all([
    // Copied texts, and one for each file of the sales folder that was read. What nobody has checked yet does not count.
    fresh ? cached.texts : db.collection(`salesDesks/${tenantId}/knowledge`).limit(MOST_KNOWLEDGE * 2).get().then(({ docs }) => docs.map(doc => doc.data()).filter(row => !row.draft && !row.off)),
    desk.agent.platform ? platformGuide(db, desk.adminId ?? '', now) : null,
  ]);
  if (!fresh) knowledgeCache.set(tenantId, { at: now, texts });
  return guide ? [...texts, ...guideTexts(guide)] : texts;
}
const platformBrief = async (db, desk, now) => (desk.agent.platform ? guideBrief(await platformGuide(db, desk.adminId ?? '', now)) : '');

/**
 * What the visitor's browser asks for while the AI assistant is on the call: a pass to the voice, something the
 * assistant wants to do, or keeping what was said. The browser belongs to the visitor, so nothing here can reach
 * further than their own call.
 */
async function agentRequest({ db, input, at }) {
  if (!validId(input.deskId) || !isKey(input.callId) || !isKey(input.guest)) throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
  const tenantId = input.deskId, root = db.doc(`salesDesks/${tenantId}`), ref = root.collection('calls').doc(input.callId), shared = db.doc(`salesCalls/${input.callId}`);
  const [deskDoc, saved] = await Promise.all([root.get(), ref.get()]), call = saved.exists ? callFrom(saved) : null, desk = deskFrom(deskDoc.data());
  if (!call?.agent || call.guestHash !== hash(input.guest)) throw refuse('permission-denied', 'not-yours', 'This call is not available.');
  const seen = Timestamp.fromMillis(at);

  if (input.act === 'say') {
    // The last words can arrive just after the call is over.
    if (call.endedAt && at - call.endedAt > 60_000) return { over: true };
    const lines = cleanTalk(input.lines, at);
    await db.runTransaction(async tx => {
      const { talk } = (await tx.get(ref)).data();
      tx.set(ref, { ...(lines.length ? { talk: addTalk(talk, lines) } : {}), heard: true, ...(call.endedAt ? {} : { visitorSeen: seen }) }, { merge: true });
    });
    return { ok: true };
  }
  if (!OPEN_STATUSES.includes(call.status) || call.status === 'live' || at >= call.expiresAt) return { over: true };

  if (input.act === 'join') {
    const first = await needsOffer(db, input.offer, at);
    if (first) return first;
    const joins = await db.runTransaction(async tx => {
      const before = (await tx.get(ref)).data().joins ?? 0;
      if (before >= MOST_PASSES) throw refuse('resource-exhausted', 'voice', 'The AI voice did not answer.');
      tx.set(ref, { joins: before + 1, visitorSeen: seen }, { merge: true });
      return before;
    });
    const { way, line } = await openVoice(db, {
      tenantId, instructions: instructions(desk, { ...call, joins }, at, await platformBrief(db, desk, at)), tools: toolsFor(desk), agent: desk.agent, offer: input.offer, who: call.deviceHash, now: at, until: Math.max(call.expiresAt + 20_000, at + 90_000),
    });
    if (line) {
      // The call can end while the voice is being opened. Then nobody else would close it.
      const old = await db.runTransaction(async tx => {
        const { status, voiceLine = '' } = (await tx.get(ref)).data();
        if (!OPEN_STATUSES.includes(status) || status === 'live') return line;
        tx.update(ref, { voiceLine: line });
        return voiceLine;
      });
      await closeVoice(db, old, at);
      if (old === line) return { over: true };
    }
    return { ...way, endsAt: call.expiresAt, ...(joins ? { again: true } : {}) };
  }

  const done = actAs(desk, tenantId, call, input.act, input.args, {
    texts: input.act === 'look_up' ? await knowledgeOf(db, tenantId, desk, at) : [],
    people: input.act === 'call_person' && (await teamState(db, tenantId, desk, at)).state !== 'away',
  });
  const patch = {
    ...(done.screen ? { screen: done.screen, ...(done.screen.kind === 'booking' ? { picking: FieldValue.delete() } : {}) } : {}), ...(done.shown ? { seen: FieldValue.arrayUnion(done.shown.title) } : {}),
    ...(done.shown?.what ? { shown: { ...call.shown, [done.shown.what]: done.shown.title } } : {}),
    ...(done.visitor ? { visitor: { ...call.visitor, ...done.visitor } } : {}), ...(done.notes ? { notes: { ...call.notes, ...done.notes } } : {}),
    ...(done.wanted ? { handoff: 'nobody' } : {}),
    // Money that already came in says more than the assistant's own view of the call.
    ...(done.end && call.result?.outcome !== 'won' ? { result: { value: 0, lostReason: done.end.outcome === 'lost' ? 'Other' : '', nextAt: '', ...done.end }, resultAt: seen } : {}),
  };
  if (Object.keys(patch).length) await ref.update({ ...patch, visitorSeen: seen });
  if (done.screen) await shared.set({ show: done.screen }, { mergeFields: ['show'] });
  if (done.person) await onDesk(db, tenantId, at, async state => {
    const open = state.calls.find(row => row.id === call.id);
    if (open?.status !== 'ai') return;
    // The assistant stays until somebody answers, also when its own time runs out while they are being called.
    state.setCall(open, { status: 'waiting', ringing: [], tried: [], lineAt: at, handoff: 'calling', expiresAt: Math.max(open.expiresAt, at + desk.waitSeconds * 1000 + 30_000) });
    state.count('ai_handoffs');
  });
  const now = { ...call, visitor: patch.visitor ?? call.visitor };
  if (customerKnown(now)) {
    if (done.visitor) await syncCrm(db, tenantId, desk, now, at, { stage: 'CONVERSATION', forward: true, event: { type: 'start', title: 'Talked to the AI assistant', detail: call.source?.title || call.source?.page || '' } });
    if (done.shown?.what && call.shown?.[done.shown.what] !== done.shown.title) await syncCrm(db, tenantId, desk, now, at, shownForCrm(done.shown.what, done.shown.title));
  }
  return { reply: done.reply, ...(done.end ? { end: true } : {}) };
}

/** Which of the two pages this visitor gets while the account compares them. The same person always gets the same one. Empty when nothing is compared. */
const lookOf = (desk, tenantId, device) => (!desk.page.lively || !desk.page.compare || !device ? '' : parseInt(hash(`look.${tenantId}.${device}`).slice(0, 2), 16) % 2 ? 'quiet' : 'lively');

/** What visitors can do. They have no account: the page address, a random call id and their own random key are all they hold. */
export async function publicSalesCallRequest(request, { db, now = Date.now, mail, origin = '', bucket }) {
  const input = request.data ?? {}, at = now(), ip = request.rawRequest?.ip ?? '';
  const device = isKey(input.device) ? input.device : '';

  if (input.operation === 'open') {
    const tenantId = await deskBySlug(db, input.slug), root = db.doc(`salesDesks/${tenantId}`);
    const desk = deskFrom((await root.get()).data()), { state, usage } = await teamState(db, tenantId, desk, at), look = lookOf(desk, tenantId, device);
    if (input.count === true) {
      await db.runTransaction(async tx => {
        const save = await rateLimit(tx, root, 'open', { device, ip }, at, { perDevice: 20, perAddress: 300, minutes: 10 });
        save(tx);
        const date = dayOf(at, desk.timezone);
        tx.set(root.collection('days').doc(date), { date, views: FieldValue.increment(1), ...(look ? { [`views_${look}`]: FieldValue.increment(1) } : {}) }, { merge: true });
      }).catch(() => undefined);
    }
    const tracking = await trackingOf(db, tenantId, at);
    return { desk: { ...publicDesk(tenantId, desk, { agent: desk.agent.on && !usage.ai.stop, voice: usage.ai.voice, translate: desk.translate.on ? await translatorName(db, tenantId, at) : '', quiet: look === 'quiet', video: usage.limits.video }), ...(tracking ? { tracking } : {}) }, state };
  }
  if (input.operation === 'here') {
    const tenantId = typeof input.slug === 'string' && input.slug.length <= 200 ? await hereDesk(db, input.slug, at) : '';
    // Every published page asks this once a visit, also the pages of accounts that never use calls. For them it is a plain no.
    if (!tenantId) return { off: true };
    return hereRequest({ db, root: db.doc(`salesDesks/${tenantId}`), input, ip, at, dayOf, state: async desk => (await teamState(db, tenantId, desk, at)).state });
  }
  if (input.operation === 'meeting') return meetingView(await ownMeeting(db, await deskBySlug(db, input.slug), input.meeting), at);

  if (input.operation === 'start') {
    if (!isKey(input.guest) || !device) throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
    const tenantId = await deskBySlug(db, input.slug), visitor = cleanVisitor(input.visitor), source = cleanSource(input.source);
    const root = db.doc(`salesDesks/${tenantId}`);
    const settings = deskFrom((await root.get()).data());
    // After a call nobody answered, what they told us then comes along.
    if (isKey(input.before?.callId) && isKey(input.before?.guest)) {
      const earlier = (await root.collection('calls').doc(input.before.callId).get()).data();
      if (earlier?.guestHash === hash(input.before.guest)) for (const field of ['name', 'phone', 'email']) visitor[field] ||= earlier.visitor?.[field] ?? '';
    }
    // Someone who comes for a booked meeting is known already, and is expected, also outside working hours.
    const meeting = input.meeting ? await ownMeeting(db, tenantId, input.meeting) : null;
    if (meeting && !meetingOpen(meeting, at)) throw refuse('failed-precondition', 'meeting-time', 'This meeting is not open now.');
    if (meeting) { for (const field of ['name', 'phone', 'email']) { try { visitor[field] ||= cleanVisitor({ [field]: meeting[field] })[field]; } catch { /* Not in a form a call can keep. */ } } source.title ||= meeting.service; }
    const sent = await sentForm(db, tenantId, input.form, at);
    if (sent) for (const field of ['name', 'phone', 'email']) visitor[field] ||= sent.visitor[field];
    if (settings.contact === 'required' && !visitor.phone && !visitor.email) throw refuse('invalid-argument', 'contact', 'Enter your phone number or email first.');
    const { limits, stop, ai } = await usageOf(db, tenantId, settings, at), agent = input.agent === true;
    if (agent && (!settings.agent.on || ai.stop)) return { callId: '', deskId: tenantId, status: 'ended', reason: 'closed' };
    // Never more than the page has said: one that only spoke of the sound gets a recording of the sound.
    const { recording } = settings, wanted = agent ? agentPicture(recording) : recording.picture;
    const picture = PICTURES[Math.min(limits.video ? PICTURES.indexOf(wanted) : 0, Math.max(0, PICTURES.indexOf(input.picture)))];
    const recordAi = !agent || recording.ai === 'none' ? '' : recording.ai === 'film' && picture !== 'none' ? 'film' : 'sound', recorded = recording.on || Boolean(recordAi);
    const callId = randomBytes(20).toString('hex'), translate = !agent && settings.translate.on ? await translatorName(db, tenantId, at) : '';
    const { result, desk, calls } = await onDesk(db, tenantId, at, async state => {
      const mine = state.calls.find(call => call.deviceHash === hash(device) && Boolean(call.agent) === agent);
      if (mine) {
        // The same person opened the page again. They get their call back instead of a second place in line.
        state.setCall(mine, { guestHash: hash(input.guest), visitorSeen: at, visitor: { ...mine.visitor, ...Object.fromEntries(Object.entries(visitor).filter(([, value]) => value)) } });
        return { callId: mine.id, again: true };
      }
      const save = await rateLimit(state.tx, root, 'start', { device, ip }, at, { perDevice: 6, perAddress: 40, minutes: 10 });
      state.write(save);
      state.count('presses');
      const look = lookOf(state.desk, tenantId, device);
      if (look) state.count(`presses_${look}`);
      if (agent ? state.calls.filter(call => call.agent && call.status !== 'live').length >= MOST_AI_CALLS : !meeting && !deskOpen(state.desk, at) || stop) return { callId: '' };
      if (agent) state.count('ai_answered');
      state.addCall({
        ...(agent ? { agent: true, agentName: state.desk.agent.name, aiAt: at, answeredAt: at, handoff: '', joins: 0 } : {}),
        id: callId, tenantId, status: agent ? 'ai' : 'waiting', reason: '', ringing: [], tried: [], position: 0, repUid: '', repName: '', leadId: '',
        createdAt: at, visitorSeen: at, expiresAt: at + (agent ? limits.longestAi * 60_000 : limits.longestCall * 60_000 + Math.max(state.desk.waitSeconds * 1000, meeting ? MEETING_PATIENCE_MS : 0)),
        guestHash: hash(input.guest), deviceHash: hash(device), visitor, source, ...(sent ? { form: sent.form, formLead: sent.id, leadId: sent.id } : {}),
        ...(meeting ? { meeting: { id: meeting.id, start: meeting.start, service: meeting.service }, wanted: meeting.repUid ?? '' } : {}),
        // What the page told this visitor before they called holds for the whole call.
        // A page that did not say it is recorded, for example one that was open before the setting changed, still asks.
        ...(!recorded ? {} : !recording.ask && input.told === true ? { record: 'yes', told: true, recordAt: Timestamp.fromMillis(at) } : { record: 'ask' }), ...(recorded && picture !== 'none' ? { picture } : {}), ...(recordAi ? { recordAi } : {}), ...(recorded && !recording.on ? { recordTeam: false } : {}), ...(state.desk.listening.on ? { mayListen: true } : {}), ...(translate ? { translate } : {}),
      });
      if (meeting) state.write(write => write.set(root.collection('meetings').doc(meeting.id), { callId, joinedAt: Timestamp.fromMillis(at) }, { merge: true }));
      return { callId };
    });
    if (!result.callId) return { callId: '', deskId: tenantId, status: 'ended', reason: 'closed' };
    const call = calls.find(row => row.id === result.callId);
    if (!result.again && customerKnown(call) && OPEN_STATUSES.includes(call.status)) {
      await syncCrm(db, tenantId, desk, call, at, { stage: agent ? 'CONVERSATION' : 'CONTACT_CREATED', event: { type: 'start', title: agent ? 'Talked to the AI assistant' : 'Pressed Talk to us', detail: source.title || source.page || '' } });
    }
    return { callId: call.id, deskId: tenantId, ...visitorView(call), expiresAt: undefined, now: at };
  }

  if (input.operation === 'agent') return agentRequest({ db, input, at });
  if (input.operation === 'translate') {
    if (!validId(input.deskId) || !isKey(input.guest)) throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
    return translateMessage(db, { tenantId: input.deskId, input, guest: input.guest, at });
  }
  if (input.operation === 'agreement') return agreementRequest(db, input, at, { mail, origin });

  // A call with the assistant is recorded in the visitor's own browser, because nobody of the team is there. It can only add to its own call.
  if (input.operation === 'record') {
    if (!validId(input.deskId) || !isKey(input.callId) || !isKey(input.guest) || !['start', 'part', 'image'].includes(input.act)) throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
    return recordingRequest(db, db.doc(`salesDesks/${input.deskId}`), '', input, at, { guest: hash(input.guest), bucket: bucket() });
  }

  // Yes or no to recording. A no after a yes stops it, and what was recorded until then is deleted.
  if (input.operation === 'consent') {
    if (!validId(input.deskId) || !isKey(input.callId) || !isKey(input.guest) || typeof input.yes !== 'boolean') throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
    const ref = db.doc(`salesDesks/${input.deskId}/calls/${input.callId}`), record = input.yes ? 'yes' : 'no';
    const before = await db.runTransaction(async tx => {
      const call = (await tx.get(ref)).data();
      if (!call || call.guestHash !== hash(input.guest)) throw refuse('permission-denied', 'not-yours', 'This call is not available.');
      // They read it before they started the call. The team can still stop a recording, and a manager can delete it.
      if (call.told) throw refuse('failed-precondition', 'told', 'The recording is part of this call.');
      // A yes only counts while the call is open. A no counts for an hour after it too.
      const over = !OPEN_STATUSES.includes(call.status), late = at - (call.endedAt?.toMillis() ?? at) > 3600_000;
      if (!call.record || call.record === record || input.yes && over || late) return '';
      tx.update(ref, { record, recordAt: Timestamp.fromMillis(at) });
      if (!over) tx.set(db.doc(`salesCalls/${input.callId}`), { record }, { merge: true });
      return call.record;
    });
    if (!input.yes && before === 'yes') await forgetRecording(db, input.deskId, input.callId, bucket());
    return { ok: true };
  }

  // What came out of the visitor's own call, for the account's ad and statistics numbers. The page only asks after a yes.
  if (input.operation === 'results') {
    if (!validId(input.deskId) || !isKey(input.callId) || !isKey(input.guest)) throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
    const [call, tracking] = await Promise.all([db.doc(`salesDesks/${input.deskId}/calls/${input.callId}`).get(), trackingOf(db, input.deskId, at)]);
    return call.data()?.guestHash === hash(input.guest) && tracking ? { tracking, ...resultsOf(call.data()) } : { talked: false, sales: [] };
  }

  // How far the visitor is with the calendar on their screen, for the salesperson. The booking itself comes from the booking page.
  if (input.operation === 'picking') {
    if (!validId(input.deskId) || !isKey(input.callId) || !isKey(input.guest) || !['choosing', 'form', 'booked', 'cancelled'].includes(input.step)) throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
    const ref = db.doc(`salesDesks/${input.deskId}/calls/${input.callId}`), call = (await ref.get()).data(), start = typeof input.start === 'string' && Number.isFinite(Date.parse(input.start)) ? new Date(input.start).toISOString() : '';
    if (call?.guestHash === hash(input.guest) && OPEN_STATUSES.includes(call.status) && (call.picking?.step !== input.step || call.picking.start !== (start || undefined))) await ref.update({ picking: { step: input.step, at, ...(start ? { start } : {}) } });
    return { ok: true };
  }

  // Sent by the checkout or booking page in the browser that made the call.
  if (input.operation === 'bought') {
    if (!validId(input.deskId) || !validId(input.id) || !['order', 'booking'].includes(input.kind) || !isKey(input.callId) || !isKey(input.guest)) throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
    const call = (await db.doc(`salesDesks/${input.deskId}/calls/${input.callId}`).get()).data();
    if (call?.guestHash === hash(input.guest)) await linkSale(db, { tenantId: input.deskId, callId: input.callId, kind: input.kind, id: input.id, now: at });
    return { ok: true };
  }

  if (input.operation === 'details' || input.operation === 'chose') {
    const tenantId = validId(input.deskId) ? input.deskId : '';
    if (!tenantId || !device) throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
    const root = db.doc(`salesDesks/${tenantId}`), deskDoc = await root.get();
    if (!deskDoc.exists) throw refuse('not-found', 'no-desk', 'This page is not available.');
    const desk = deskFrom(deskDoc.data()), date = dayOf(at, desk.timezone);
    const own = isKey(input.callId) && isKey(input.guest) ? await root.collection('calls').doc(input.callId).get() : null;
    const saved = own?.exists && own.data().guestHash === hash(input.guest) ? { ...fromStore(own.data()), id: own.id } : null;
    if (input.operation === 'chose') {
      if (!['booking', 'video'].includes(input.kind)) throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
      await db.runTransaction(async tx => {
        const save = await rateLimit(tx, root, 'chose', { device, ip }, at, { perDevice: 20, perAddress: 200, minutes: 10 });
        save(tx);
        tx.set(root.collection('days').doc(date), { date, [`chose_${input.kind}`]: FieldValue.increment(1) }, { merge: true });
        if (saved) tx.set(own.ref, { chose: input.kind }, { merge: true });
      });
      return { ok: true };
    }
    const visitor = cleanVisitor(input.visitor), message = text(input.message, 1000, 'message');
    if (!visitor.phone && !visitor.email) throw refuse('invalid-argument', 'contact', 'Enter your phone number or email.');
    const callId = saved?.id ?? randomBytes(20).toString('hex'), ref = root.collection('calls').doc(callId);
    const call = saved ?? {
      id: callId, tenantId, status: 'missed', reason: 'closed', ringing: [], tried: [], position: 0, repUid: '', repName: '', leadId: '',
      createdAt: at, endedAt: at, visitorSeen: at, guestHash: isKey(input.guest) ? hash(input.guest) : '', deviceHash: hash(device), source: cleanSource(input.source),
    };
    Object.assign(call, { visitor: { ...call.visitor, ...visitor, name: visitor.name || call.visitor?.name || '' }, details: { message, at: new Date(at).toISOString() }, callBack: 'open' });
    await db.runTransaction(async tx => {
      const save = await rateLimit(tx, root, 'details', { device, ip }, at, { perDevice: 5, perAddress: 40, minutes: 10 });
      save(tx);
      tx.set(ref, toStore(call), { merge: true });
      tx.set(root.collection('days').doc(date), { date, chose_details: FieldValue.increment(1) }, { merge: true });
    });
    await syncCrm(db, tenantId, desk, call, at, { stage: 'LEAD_CAPTURED', event: { type: 'details', title: 'Asked for a call back', detail: message } });
    return { ok: true };
  }

  if (input.operation === 'check' || input.operation === 'leave') {
    if (!validId(input.deskId) || !isKey(input.callId) || !isKey(input.guest)) throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
    const ref = db.doc(`salesDesks/${input.deskId}/calls/${input.callId}`), saved = (await ref.get()).data();
    if (!saved || saved.guestHash !== hash(input.guest)) throw refuse('permission-denied', 'not-yours', 'This call is not available.');
    if (!OPEN_STATUSES.includes(saved.status)) return { ...visitorView(fromStore(saved)), expiresAt: undefined };
    // While they wait, visitors can add their name and number.
    const given = input.operation === 'check' && input.visitor ? Object.fromEntries(Object.entries(cleanVisitor(input.visitor)).filter(([key, value]) => value && ['name', 'phone', 'email'].includes(key))) : null;
    const visitor = given ? { ...saved.visitor, ...given } : saved.visitor;
    if (input.operation === 'check' && (saved.status === 'live' || saved.status === 'ai' && at < saved.expiresAt.toMillis())) {
      await ref.update({ visitorSeen: Timestamp.fromMillis(at), ...(given ? { visitor } : {}) });
      return { ...visitorView(saved), expiresAt: undefined, now: at };
    }
    const { calls, desk } = await onDesk(db, input.deskId, at, async state => {
      const call = state.calls.find(row => row.id === input.callId);
      if (!call) return;
      if (input.operation === 'check') state.setCall(call, { visitorSeen: at, ...(given ? { visitor } : {}) });
      else if (call.status === 'live') endLive(state, call, 'visitor', at);
      else if (call.agent) state.setCall(call, { status: 'ended', reason: 'visitor', ringing: [], endedAt: at });
      else state.setCall(call, { status: 'missed', reason: 'visitor-left', ringing: [], endedAt: at });
    });
    const call = calls.find(row => row.id === input.callId);
    if (call && given && customerKnown(call)) await syncCrm(db, input.deskId, desk, call, at, { stage: 'CONTACT_CREATED', forward: Boolean(call.agent), event: { type: 'start', title: 'Pressed Talk to us', detail: call.source?.title || call.source?.page || '' } });
    return call ? { ...visitorView(call), expiresAt: undefined, now: at } : { status: 'ended', reason: '' };
  }
  throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
}

function endLive(state, call, reason, at) {
  state.setCall(call, { status: 'ended', reason, endedAt: at });
  const rep = state.reps.find(row => row.uid === call.repUid);
  if (rep) state.setRep(rep, { wrapUp: call.id });
}

/** First visit: the desk takes the account's own name, logo and language, and gets its page address. */
async function ensureDesk(db, tenantId) {
  const root = db.doc(`salesDesks/${tenantId}`);
  if ((await root.get()).exists) return;
  const [tenant, preferences] = await Promise.all([db.doc(`tenants/${tenantId}`).get(), db.doc(`tenants/${tenantId}/preferences/general`).get()]);
  const values = preferences.data()?.values ?? {}, name = String(values.name || tenant.data()?.name || '').slice(0, 80);
  const base = name.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'sales';
  const start = {
    ...deskDefaults, name, logoUrl: typeof values.logoUrl === 'string' && values.logoUrl.length <= 2000 && /^(https:\/\/|\/[^/])/.test(values.logoUrl) ? values.logoUrl : '',
    language: LANGUAGES.includes(values.language) ? values.language : deskDefaults.language,
    currency: /^[A-Z]{3}$/.test(values.currency ?? '') ? values.currency : deskDefaults.currency,
  };
  try { if (values.timezone) start.timezone = timezone(values.timezone); } catch { /* keeps the default */ }
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const slug = cleanSlug(attempt || base.length < 3 ? `${base}-${randomBytes(2).toString('hex')}` : base);
    const done = await db.runTransaction(async tx => {
      const link = db.doc(`salesDeskLinks/${slug}`), [desk, taken] = await Promise.all([tx.get(root), tx.get(link)]);
      if (desk.exists) return true;
      if (taken.exists) return false;
      tx.set(link, { tenantId, createdAt: new Date().toISOString() });
      tx.set(root, { ...start, tenantId, slug, createdAt: new Date().toISOString() });
      return true;
    });
    if (done) return;
  }
  throw refuse('unavailable', 'busy', 'The sales desk could not be created. Try again.');
}

/** What the account's own people can do. `workspace` checks who they are and which account they belong to. */
export async function salesDeskRequest(request, { db, workspace, now = Date.now, mail, bucket }) {
  const input = request.data ?? {};
  // A call that is already open can be finished and written up after the tool is switched off.
  const closing = ['video', 'finish', 'tidy', 'result'].includes(input.operation) || input.operation === 'recording' && input.act === 'part' || input.operation === 'team' && input.act === 'leave';
  const { user, root: tenant } = await workspace(request, TOOL, { evenIfOff: closing });
  const tenantId = tenant.id, uid = user.uid, at = now();
  const adminId = closing ? '' : await checkPlatformTool(db, tenantId, TOOL);
  const root = db.doc(`salesDesks/${tenantId}`);
  const manager = async () => { await workspace(request, 'settings'); };
  /** At most `perDevice` times a day for the whole account. */
  const limit = (name, perDevice) => db.runTransaction(async tx => { (await rateLimit(tx, root, name, { device: tenantId }, at, { perDevice, minutes: 24 * 60 }))(tx); });

  switch (input.operation) {
    case 'join': {
      await ensureDesk(db, tenantId);
      const closed = await syncTeam(db, root, tenantId, at);
      const [deskDoc, reps] = await Promise.all([root.get(), root.collection('reps').get()]), mine = reps.docs.find(doc => doc.id === uid)?.data();
      if (deskDoc.data().adminId !== adminId) await root.set({ adminId }, { merge: true });
      // Looked up once. An account that sells the platform starts with an assistant that knows it, unless the assistant is talking to visitors already.
      if (deskDoc.data().sells === undefined) { const sells = await sellsPlatform(db, (await tenant.get()).data() ?? {}); await root.set({ sells, ...(sells && !deskDoc.data().agent?.on ? { agent: { platform: true } } : {}) }, { merge: true }); }
      const { limits, used, balance, stop, ai } = await usageOf(db, tenantId, { ...deskFrom(deskDoc.data()), adminId }, at);
      const taking = reps.docs.filter(doc => doc.id !== uid && takesPlace(doc.data())).length;
      const full = limits.reps !== null && taking >= limits.reps;
      const name = text(input.name, 80, 'name') || mine?.name || user.name || user.email || '';
      await root.collection('reps').doc(uid).set({ uid, name, email: user.email || '', ...(mine ? {} : { status: 'offline', receiving: !full, share: null, turn: 0, createdAt: Timestamp.fromMillis(at) }), ...(mine && full ? { receiving: false } : {}), ...(mine?.fresh ? { fresh: false } : {}) }, { merge: true });
      return { deskId: tenantId, full, closed: closed.length ? await manager().then(() => closed, () => []) : [], texts: await textsAllowed(db, tenantId, at), video: limits.video, translator: await translatorName(db, tenantId, at), usage: { used, minutes: limits.minutes, reps: limits.reps, price: limits.price?.customer_charge ?? 0, currency: (limits.price ?? limits.aiPrice)?.currency ?? '', balance, stop, ai } };
    }
    case 'accept': {
      if (!isKey(input.callId)) throw refuse('invalid-argument', 'gone', 'This call is no longer waiting.');
      const { longestCall } = await limitsFor(db, tenantId, adminId, at, true);
      const { calls, desk } = await onDesk(db, tenantId, at, async state => {
        const call = state.calls.find(row => row.id === input.callId), rep = state.reps.find(row => row.uid === uid);
        if (!rep) throw refuse('failed-precondition', 'join', 'Open the AI Sales Agent page first.');
        if (call?.status === 'live' && call.repUid === uid) return;
        if (state.calls.some(row => row.status === 'live' && row.repUid === uid)) throw refuse('failed-precondition', 'on-call', 'Finish your current call first.');
        if (!call) throw refuse('failed-precondition', 'gone', 'This visitor has left.');
        if (call.status === 'live') throw refuse('failed-precondition', 'taken', 'Someone else has just answered this call.');
        // Anyone on the team can step into a call the AI assistant is having.
        if (!call.ringing?.includes(uid) && !((state.desk.mode === 'queue' || call.agent) && rep.receiving !== false)) throw refuse('failed-precondition', 'moved', 'This call has moved to someone else.');
        state.setCall(call, { status: 'live', reason: '', repUid: uid, repName: rep.name, ringing: [], position: 0, answeredAt: at, visitorSeen: at, waitSeconds: call.agent && !call.lineAt ? 0 : Math.max(0, Math.round((at - (call.lineAt ?? call.createdAt)) / 1000)),
          // The time they waited, or talked with the assistant, does not count.
          expiresAt: at + longestCall * 60_000 });
        if (call.agent) state.count('ai_handed');
        state.setRep(rep, { lastSeen: at, wrapUp: '', ...(rep.unanswered ? { unanswered: 0 } : {}) });
        state.count('answered');
        state.count('waited', call.waitSeconds);
      });
      const call = calls.find(row => row.id === input.callId);
      await syncCrm(db, tenantId, desk, call, at, { stage: 'CONVERSATION', rep: { uid, name: call.repName }, event: { type: 'call', title: 'Sales call', detail: call.repName } });
      return { ok: true, leadId: call.leadId, now: at };
    }
    // The switch for alerts on this person's own phone or computer.
    case 'alerts': return alertsRequest(db, root, uid, input, at);
    case 'decline': {
      await onDesk(db, tenantId, at, async state => {
        const call = state.calls.find(row => row.id === input.callId);
        if (!call || !call.ringing?.includes(uid)) return;
        state.setCall(call, { status: 'waiting', ringing: call.ringing.filter(id => id !== uid), tried: [...new Set([...call.tried, uid])], ...(call.meeting ? { declined: [...new Set([...(call.declined ?? []), uid])] } : {}) });
      });
      return { ok: true };
    }
    // An offer or a way to pay reached the visitor's screen, so the customer moves on in the pipeline.
    case 'shown': {
      if (!isKey(input.callId) || !['offer', 'sent'].includes(input.what)) throw refuse('invalid-argument', 'gone', 'This call is not available.');
      const ref = root.collection('calls').doc(input.callId), [saved, deskDoc] = await Promise.all([ref.get(), root.get()]);
      const call = saved.exists ? callFrom(saved) : null, title = text(input.title, 120, 'title');
      if (!call || call.repUid !== uid || call.status !== 'live') throw refuse('failed-precondition', 'gone', 'This call is not available.');
      // A calendar that comes on their screen starts from the beginning.
      if (input.calendar === true) await ref.update({ picking: FieldValue.delete() });
      if (call.shown?.[input.what] === title) return { ok: true };
      await ref.set({ shown: { [input.what]: title } }, { merge: true });
      await syncCrm(db, tenantId, deskFrom(deskDoc.data()), call, at, shownForCrm(input.what, title));
      return { ok: true };
    }
    // One of the team's answers was opened during the call, so the account can see which ones help.
    case 'usedAnswer': {
      if (!isKey(input.callId) || !validId(input.id)) throw refuse('invalid-argument', 'gone', 'This call is not available.');
      const ref = root.collection('calls').doc(input.callId), call = (await ref.get()).data();
      if (!call || call.repUid !== uid || call.status !== 'live') throw refuse('failed-precondition', 'gone', 'This call is not available.');
      if ((call.usedAnswers ?? []).length < 40) await ref.update({ usedAnswers: FieldValue.arrayUnion(input.id), helped: true });
      return { ok: true };
    }
    // Who expects the customer of a booked meeting. Anyone who takes calls can take one over; a manager can give it to someone.
    case 'meetingRep': {
      if (!validId(input.id) || !validId(input.uid)) throw refuse('invalid-argument', 'rep', 'Choose a salesperson.');
      if (input.uid !== uid) await manager();
      const ref = root.collection('meetings').doc(input.id), [meeting, rep] = await Promise.all([ref.get(), root.collection('reps').doc(input.uid).get()]);
      if (!meeting.exists) throw refuse('not-found', 'meeting', 'This meeting is not available.');
      if (!rep.exists) throw refuse('not-found', 'rep', 'This person has not opened the AI Sales Agent page yet.');
      await ref.update({ repUid: input.uid, repName: rep.data().name ?? '' });
      return { ok: true };
    }
    // The email after the call. The AI writes the first version, and nothing leaves before a person presses Send.
    case 'followUp': return followUpRequest(db, root, uid, input, at, { manager, mail, limit });
    case 'recording': return recordingRequest(db, root, uid, input, at, { manager, bucket: bucket(), limit });
    // A manager who joins a call, listens to it, or writes a note that only the salesperson sees.
    case 'team': return { ...await teamRequest(db, root, uid, input, at, { manager, onDesk: work => onDesk(db, tenantId, at, work) }), now: at };
    case 'coaching': return coachingRequest(db, root, uid, input, at, { isManager: () => manager().then(() => true, () => false) });
    // Answers for the assistant that were found in recorded calls. A manager takes each one over, or not.
    case 'suggestions': return suggestionRequest(db, root, input, at, { manager, limit });
    case 'translate': return translateMessage(db, { tenantId, input, uid, at });
    case 'sendAgreement': return sendAgreement(db, root, uid, input, at);
    case 'agreement': return teamAgreement(db, tenantId, input.id, at);
    // The salesperson's browser reports once whether the two sides could see each other.
    case 'video': {
      if (!isKey(input.callId) || !['connected', 'blocked'].includes(input.outcome)) throw refuse('invalid-argument', 'gone', 'This call is not available.');
      const ref = root.collection('calls').doc(input.callId);
      await db.runTransaction(async tx => {
        const [saved, deskDoc] = await Promise.all([tx.get(ref), tx.get(root)]), call = saved.data();
        if (!call || call.repUid !== uid || call.video === 'connected' || call.video === input.outcome) return;
        tx.set(ref, { video: input.outcome, route: ['same-network', 'internet'].includes(input.route) ? input.route : '', ...(input.outcome === 'connected' ? { connectedAt: Timestamp.fromMillis(at) } : {}) }, { merge: true });
        const date = dayOf(at, deskFrom(deskDoc.data()).timezone);
        // A second try that works takes back the failure counted before it.
        const change = { [`video_${input.outcome}`]: FieldValue.increment(1), ...(call.video === 'blocked' ? { video_blocked: FieldValue.increment(-1) } : {}) };
        tx.set(root.collection('days').doc(date), { date, ...change }, { merge: true });
      });
      return { ok: true, now: at };
    }
    case 'finish': {
      await onDesk(db, tenantId, at, async state => {
        const call = state.calls.find(row => row.id === input.callId);
        if (!call || call.status !== 'live') return;
        if (call.repUid !== uid) await manager();
        endLive(state, call, 'rep', at);
      });
      return { ok: true };
    }
    // Browsers ask for this when they notice that a call has gone quiet and nothing else is moving it.
    case 'tidy': {
      await onDesk(db, tenantId, at, async () => undefined);
      return { ok: true };
    }
    case 'result': return saveResult({ db, root, tenantId, uid, input, at, manager });
    case 'saveSettings': {
      await manager();
      const { slug, ...values } = input.settings ?? {};
      const saved = Object.keys(values).length ? cleanSettings(values) : {}, address = slug === undefined ? null : cleanSlug(slug);
      if (!address && !Object.keys(saved).length) throw refuse('invalid-argument', 'settings', 'Nothing to save.');
      let days = null;
      await db.runTransaction(async tx => {
        const link = address ? db.doc(`salesDeskLinks/${address}`) : null, taken = link ? await tx.get(link) : null, before = (await tx.get(root)).data() ?? {};
        // Recording and listening need the team's agreement, and in some countries the works council's. A manager says so by name.
        const confirmed = { ...before.confirmed }, was = deskFrom(before).recording;
        // A yes to recording the sound is not a yes to recording more.
        if (saved.recording && recordingLevel(saved.recording) > recordingLevel(was)) Object.assign(confirmed, { recording: null, told: null });
        for (const what of ['recording', 'listening'].filter(name => saved[name])) {
          if (what === 'recording' ? !recordingLevel(saved.recording) : !saved[what].on) confirmed[what] = null;
          else if (!confirmed[what] && input.confirm !== true) throw refuse('failed-precondition', 'confirm', 'Confirm first that your team and the law allow this.');
          else confirmed[what] ??= { uid, name: user.name || user.email || '', at: new Date(at).toISOString() };
        }
        // Recording without a question needs a yes of its own: in some countries telling people is not enough.
        if (saved.recording) {
          if (!recordingLevel(saved.recording) || saved.recording.ask) confirmed.told = null;
          else if (!confirmed.told && input.confirmTold !== true) throw refuse('failed-precondition', 'confirm', 'Confirm first that the law allows this.');
          else confirmed.told ??= { uid, name: user.name || user.email || '', at: new Date(at).toISOString() };
        }
        days = saved.recording && saved.recording.days !== deskFrom(before).recording.days ? saved.recording.days : null;
        if (taken?.exists && taken.data().tenantId !== tenantId) throw refuse('already-exists', 'slug-taken', 'This address is already used. Choose another one.');
        // Earlier addresses keep working, because they may already be printed in ads.
        if (link && !taken.exists) tx.set(link, { tenantId, createdAt: new Date(at).toISOString() });
        tx.set(root, { ...saved, ...(saved.recording || saved.listening ? { confirmed } : {}), ...(address ? { slug: address } : {}), updatedAt: new Date(at).toISOString(), updatedBy: uid }, { merge: true });
      });
      if (days !== null) await moveDeletion(db, tenantId, days);
      return { ok: true };
    }
    // The account's Knowledge Base lives in another service that needs a signed-in person, so its texts are copied here for the assistant.
    case 'knowledge': {
      await manager();
      const { save, keep, open, use, skip } = input, files = root.collection('knowledge');
      if (open !== undefined) { if (!validId(open)) throw refuse('invalid-argument', 'knowledge', 'This text could not be opened.'); return { text: (await files.doc(open).get()).data()?.text ?? '' }; }
      if (save) {
        const row = { id: text(save.id, 150, 'knowledge'), name: text(save.name, 200, 'knowledge'), text: String(save.text ?? '').trim().slice(0, KNOWLEDGE_LETTERS) };
        if (!validId(row.id) || !row.text) throw refuse('invalid-argument', 'knowledge', 'This text could not be copied.');
        await files.doc(row.id).set({ ...row, at: new Date(at).toISOString() }, { merge: true });
      }
      if (keep) {
        if (!Array.isArray(keep) || keep.length > MOST_KNOWLEDGE) throw refuse('invalid-argument', 'knowledge', `Copy up to ${MOST_KNOWLEDGE} texts.`);
        const docs = (await files.get()).docs.filter(doc => !doc.data().item), left = docs.filter(doc => keep.includes(doc.id));
        await Promise.all(docs.filter(doc => !keep.includes(doc.id)).map(doc => doc.ref.delete()));
        await root.set({ knowledge: { at: new Date(at).toISOString(), texts: left.map(doc => ({ id: doc.id, name: doc.data().name, letters: doc.data().text.length, ...(doc.data().off ? { off: true } : {}) })) } }, { merge: true });
        knowledgeCache.delete(tenantId);
      }
      // A text that is switched off stays here, but the assistant never sees it.
      if (use) {
        if (!validId(use.id) || typeof use.on !== 'boolean') throw refuse('invalid-argument', 'knowledge', 'This text could not be changed.');
        await db.runTransaction(async tx => {
          const [saved, about] = await Promise.all([tx.get(files.doc(use.id)), tx.get(root)]);
          if (!saved.exists || saved.data().item) throw refuse('not-found', 'knowledge', 'This text is not here any more.');
          tx.update(saved.ref, { off: !use.on });
          tx.set(root, { knowledge: { texts: (about.data().knowledge?.texts ?? []).map(({ off: _, ...row }) => (row.id === use.id ? { ...row, ...(use.on ? {} : { off: true }) } : { ...row, ...(_ ? { off: true } : {}) })) } }, { merge: true });
        });
        knowledgeCache.delete(tenantId);
      }
      // Files of the Knowledge Base that a manager took away from the assistant. They are not copied again by themselves.
      if (skip) {
        if (!Array.isArray(skip) || skip.length > 300 || skip.some(row => !validId(row?.id))) throw refuse('invalid-argument', 'knowledge', 'This text could not be changed.');
        await root.set({ knowledge: { skip: skip.map(row => ({ id: row.id, name: String(row.name ?? '').slice(0, 200) })) } }, { merge: true });
      }
      return { ok: true };
    }
    // What stands in a file of the sales folder, for the assistant to answer from.
    case 'itemText': {
      await manager();
      const desk = deskFrom((await root.get()).data());
      const limit = (what, most) => () => db.runTransaction(async tx => { (await rateLimit(tx, root, what, { device: tenantId }, at, { perDevice: most, minutes: 24 * 60 }))(tx); });
      const film = input.act === 'read' && desk.items.find(item => item.id === input.item && item.kind === 'video');
      if (film) return askForFilm(db, root, tenantId, film, at, { bucket, limit: limit('films', 15) });
      const answer = await itemTextRequest(db, root, tenantId, desk, input, at, { bucket, limit: limit('files', 60) });
      if (input.act !== 'get') knowledgeCache.delete(tenantId);
      return answer;
    }
    // What the assistant knows about the platform, for the people who set it up.
    case 'platformGuide': { await manager(); return platformGuide(db, adminId, at); }
    // The AI writes the first version of the team's answers. They wait for a manager's yes before the team sees them.
    case 'draftAnswers': {
      await manager();
      const desk = deskFrom((await root.get()).data()), language = LANGUAGES.includes(input.language) ? input.language : desk.language;
      await db.runTransaction(async tx => { (await rateLimit(tx, root, 'drafts', { device: tenantId }, at, { perDevice: 10, minutes: 24 * 60 }))(tx); });
      const drafts = await draftAnswers(db, desk, { tenantId, texts: await knowledgeOf(db, tenantId, desk, at), language, newId: () => randomBytes(6).toString('hex'), now: at });
      // The manager may have changed the list while the AI was writing.
      await db.runTransaction(async tx => {
        const { answers = [] } = (await tx.get(root)).data();
        tx.set(root, { answers: [...answers, ...drafts].slice(0, 40) }, { merge: true });
      });
      return { added: drafts.length };
    }
    // Faces for the assistant, drawn with OpenAI.
    case 'faces': {
      await manager();
      return facesRequest(db, root, input, at, { bucket: bucket(), limit: (name, most) => db.runTransaction(async tx => { (await rateLimit(tx, root, name, { device: tenantId }, at, { perDevice: most, minutes: 30 * 24 * 60 }))(tx); }).catch(error => { throw error.details?.reason === 'too-many' ? refuse('resource-exhausted', 'faces-month', 'No more new faces this month.') : error; }) });
    }
    // Talking to the assistant before it is switched on. Nothing is saved and nobody rings.
    case 'tryAgent': {
      await manager();
      const saved = deskFrom((await root.get()).data()), desk = { ...saved, agent: agentFrom(cleanAgent({ ...input.agent, on: false })) };
      const call = { visitor: { language: desk.language }, talk: cleanTalk(input.talk, at), joins: input.again === true ? 1 : 0, notes: {} };
      if (input.act !== 'join') return actAs(desk, tenantId, call, input.act, input.args, { texts: input.act === 'look_up' ? await knowledgeOf(db, tenantId, desk, at) : [] });
      const first = await needsOffer(db, input.offer, at);
      if (first) return first;
      await db.runTransaction(async tx => { (await rateLimit(tx, root, 'try', { device: tenantId }, at, { perDevice: 30, minutes: 24 * 60 }))(tx); });
      const until = at + TRY_MS;
      const { way } = await openVoice(db, { tenantId, instructions: instructions(desk, call, at, await platformBrief(db, desk, at)), tools: toolsFor(desk), agent: desk.agent, offer: input.offer, who: hash(uid), now: at, until });
      return { ...way, endsAt: until };
    }
    case 'saveRep': {
      await manager();
      if (!validId(input.uid)) throw refuse('invalid-argument', 'rep', 'Choose a salesperson.');
      const patch = {};
      if (typeof input.receiving === 'boolean') patch.receiving = input.receiving;
      if (input.share !== undefined) {
        if (input.share !== null && (!Number.isInteger(input.share) || input.share < 1 || input.share > 100)) throw refuse('invalid-argument', 'share', 'Enter a share from 1 to 100.');
        patch.share = input.share;
      }
      const ref = root.collection('reps').doc(input.uid), [rep, reps, { reps: most }] = await Promise.all([ref.get(), root.collection('reps').get(), limitsFor(db, tenantId, adminId, at)]);
      if (!rep.exists) throw refuse('not-found', 'rep', 'This person has not opened the AI Sales Agent page yet.');
      if (patch.receiving && most !== null && reps.docs.filter(doc => doc.id !== input.uid && takesPlace(doc.data())).length >= most) throw new HttpsError('failed-precondition', 'Your plan has no more salespeople.', { reason: 'rep-limit', most });
      if (Object.keys(patch).length) await ref.set(patch, { merge: true });
      return { ok: true };
    }
    default: throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
  }
}

/** The salesperson's notes. Saving or skipping them puts the person back in line for the next call. */
async function saveResult({ db, root, tenantId, uid, input, at, manager }) {
  if (!isKey(input.callId)) throw refuse('invalid-argument', 'gone', 'This call is not available.');
  const ref = root.collection('calls').doc(input.callId), [deskDoc, saved] = await Promise.all([root.get(), ref.get()]);
  const call = saved.exists ? { ...fromStore(saved.data()), id: saved.id } : null;
  if (!call) throw refuse('not-found', 'gone', 'This call is not available.');
  if (call.repUid !== uid && call.repUid) await manager();
  const desk = deskFrom(deskDoc.data()), rep = root.collection('reps').doc(call.repUid || uid);
  const free = async () => { if ((await rep.get()).data()?.wrapUp === call.id) await rep.set({ wrapUp: '' }, { merge: true }); };
  if (input.skip === true) { await free(); return { ok: true }; }
  const result = input.result ?? {};
  if (!Object.hasOwn(OUTCOMES, result.outcome)) throw refuse('invalid-argument', 'outcome', 'Choose how the call went.');
  const value = result.value === undefined || result.value === null || result.value === '' ? 0 : Number(result.value);
  if (!Number.isFinite(value) || value < 0 || value > 1e9) throw refuse('invalid-argument', 'value', 'Enter the amount as a number.');
  const nextAt = text(result.nextAt, 40, 'nextAt');
  if (nextAt && Number.isNaN(Date.parse(nextAt))) throw refuse('invalid-argument', 'nextAt', 'Choose a valid date.');
  const clean = { outcome: result.outcome, note: text(result.note, 2000, 'note'), lostReason: result.outcome === 'lost' ? text(result.lostReason, 80, 'lostReason') : '', nextStep: text(result.nextStep, 200, 'nextStep'), nextAt: nextAt ? new Date(nextAt).toISOString() : '', value };
  const given = cleanVisitor({ ...call.visitor, ...Object.fromEntries(['name', 'phone', 'email'].filter(key => typeof input.visitor?.[key] === 'string').map(key => [key, input.visitor[key]])) });
  Object.assign(call, { result: clean, visitor: { ...call.visitor, ...given } });
  await ref.set({ result: clean, resultAt: Timestamp.fromMillis(at), visitor: call.visitor, ...(call.callBack ? { callBack: 'done' } : {}) }, { merge: true });
  await free();
  const leadId = await syncCrm(db, tenantId, desk, call, at, {
    ...resultForCrm(clean), ...(call.repUid ? { rep: { uid: call.repUid, name: call.repName } } : {}), event: callLine(call),
  });
  return { ok: true, leadId };
}
