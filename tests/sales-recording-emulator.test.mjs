// Run with Auth + Firestore + Storage emulators only (project demo-gos-user-dashboard). Never points at a live project.
// Recordings, their text and a manager on a call, against a real database and real files: who may, what stays, and what is deleted.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, serverTimestamp, setLogLevel, updateDoc } from 'firebase/firestore';
import { fakeOpenAi, OPENAI_KEY } from './sales-agent-openai.mjs';
const require = createRequire(new URL('../functions/package.json', import.meta.url));

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Start the Auth, Firestore and Storage emulators before running this test.');
const projectId = process.env.GCLOUD_PROJECT = 'demo-gos-user-dashboard';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= '127.0.0.1:9199';
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId, storageBucket: `${projectId}.appspot.com` });
const openai = await fakeOpenAi();
const { salesDesk, salesControl, publicSalesCall } = await import('../functions/index.js');
const { tidyRecordings, writeText } = await import('../functions/sales-desk-recordings.js');
const { forgetVoice } = await import('../functions/sales-desk-voice.js');
const { getFirestore: adminFirestore, Timestamp } = require('firebase-admin/firestore');
const { getAuth: adminAuth } = require('firebase-admin/auth');
const { getStorage } = require('firebase-admin/storage');
const db = adminFirestore(), auth = adminAuth(), bucket = getStorage().bucket();
setLogLevel('silent');
const run = crypto.randomUUID().slice(0, 8), apps = [], DAY = 86400_000;
const key = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), byte => byte.toString(16).padStart(2, '0')).join('');
let passed = 0;
async function step(title, action) {
  const from = Date.now();
  try { await action(); passed++; console.log(`ok   ${title} (${((Date.now() - from) / 1000).toFixed(1)} s)`); } catch (error) { console.log(`FAIL ${title}\n     ${error.message}\n${error.stack?.split('\n').slice(1, 4).join('\n')}`); process.exitCode = 1; }
}
async function refused(action, reason) {
  try { await action; } catch (error) { assert.equal(error.details?.reason ?? error.code, reason, error.message); return; }
  assert.fail(`expected a refusal: ${reason}`);
}
async function person(name, scope, { member, profile } = {}) {
  const email = `${name}-${run}@example.com`, user = await auth.createUser({ email, password: 'test-password-123', displayName: name }), tenantId = scope ?? `workspace-${user.uid}`;
  await db.doc(`users/${user.uid}`).set({ id: user.uid, name, email, role: 'USER', status: 'Active', tenantId, ...profile });
  if (!scope) await db.doc(`tenants/${tenantId}`).set({ name: `${name} business ${run}`, ownerId: user.uid });
  if (member) await db.doc(`settings/team_${tenantId}/members/${user.uid}`).set({ id: user.uid, authUid: user.uid, name, email, active: true, tenantId, ...member });
  const app = initializeApp({ apiKey: 'fake-api-key', projectId, authDomain: 'localhost' }, `${name}-${run}`); apps.push(app);
  const session = getAuth(app); connectAuthEmulator(session, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const client = getFirestore(app), [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':'); connectFirestoreEmulator(client, host, Number(port));
  await signInWithEmailAndPassword(session, email, 'test-password-123');
  const send = callable => (operation, data = {}) => callable.run({ data: { operation, ...data }, auth: { uid: user.uid, token: { email } } });
  const ask = send(salesDesk);
  return { uid: user.uid, name, tenantId, ask, control: send(salesControl), db: client, clock: async () => { await ask('join', { name }); await updateDoc(doc(client, `salesDesks/${tenantId}/reps/${user.uid}`), { status: 'available', lastSeen: serverTimestamp() }); } };
}
let address = 0;
function visitor(slug) {
  const me = { device: key(), guest: key(), slug, ip: `10.${run.charCodeAt(0)}.9.${++address}` };
  const ask = (operation, data = {}) => publicSalesCall.run({ data: { operation, slug, device: me.device, guest: me.guest, callId: me.callId, deskId: me.deskId, ...data }, rawRequest: { ip: me.ip } });
  return Object.assign(me, { ask, press: async () => { const answer = await ask('start', { visitor: { name: 'Mona', language: 'en' } }); Object.assign(me, { callId: answer.callId, deskId: answer.deskId }); return answer; } });
}
const sound = text => Buffer.from(text).toString('base64');
const kept = ['settings/platformTools', 'salesDeskAdmins/platform', 'salesDeskAdmins/openai', 'salesDeskAdmins/google'], before = await Promise.all(kept.map(async path => [path, (await db.doc(path).get()).data()]));
await db.doc('settings/platformTools').set({ tools: { 'ai-sales-agent': { enabled: true, status: 'Active' } }, revision: 1 });
await db.doc('salesDeskAdmins/none').set({ ai: true }, { merge: true }); // These accounts have no admin.
await db.doc('salesDeskAdmins/platform').set({ transcripts: false }, { merge: true });
await db.doc('salesDeskAdmins/openai').set({ key: OPENAI_KEY, ending: OPENAI_KEY.slice(-4) }); await db.doc('salesDeskAdmins/google').delete(); forgetVoice();
try {
  const owner = await person('Owner'), A = owner.tenantId, member = { permissions: ['ai-sales-agent'], role: 'Sales' };
  const [sara, omar] = await Promise.all(['Sara', 'Omar'].map(name => person(name, A, { member })));
  const rival = await person('Rival'), boss = await person('Boss', undefined, { profile: { role: 'SUPER_ADMIN' } });
  await omar.ask('join', { name: 'Omar' }); await owner.ask('join', { name: 'Owner' }); await owner.ask('saveRep', { uid: owner.uid, receiving: false });
  const desk = db.doc(`salesDesks/${A}`), slug = (await desk.get()).data().slug, callOf = async id => (await desk.collection('calls').doc(id).get()).data(), row = async id => (await desk.collection('recordings').doc(id).get()).data();
  const shared = async id => (await db.doc(`salesCalls/${id}`).get()).data(), filesOf = async id => (await bucket.getFiles({ prefix: `salesRecordings/${A}/${id}/` }))[0].map(file => file.name.split('/').pop()).sort();
  /** One answered call. */
  const talk = async (rep = sara) => { await rep.clock(); const v = visitor(slug); await v.press(); await rep.ask('accept', { callId: v.callId }); return v; };
  const over = async (v, rep = sara) => { await v.ask('leave'); await rep.ask('result', { callId: v.callId, skip: true }); };
  const rec = (rep, act, callId, data = {}) => rep.ask('recording', { act, callId, ...data });

  await step('Nothing is recorded by default, and nobody is asked', async () => {
    const v = visitor(slug), open = await v.ask('open'); assert.equal('recording' in open.desk, false); assert.equal('listening' in open.desk, false);
    const call = await talk(); assert.equal((await callOf(call.callId)).record, undefined); assert.equal('record' in await shared(call.callId), false);
    await call.ask('consent', { yes: true }); assert.equal((await callOf(call.callId)).record, undefined, 'a yes to a question nobody asked changes nothing');
    await refused(rec(sara, 'start', call.callId, { type: 'audio/webm' }), 'no-consent'); await over(call);
  });
  await step('A manager has to confirm once that the team and the law allow it, and their name is kept', async () => {
    await refused(sara.ask('saveSettings', { settings: { recording: { on: true, days: 30, text: false } } }), 'permission-denied');
    await refused(owner.ask('saveSettings', { settings: { recording: { on: true, days: 30, text: false } } }), 'confirm'); await refused(owner.ask('saveSettings', { settings: { listening: { on: true } } }), 'confirm');
    await refused(owner.ask('saveSettings', { settings: { recording: { on: true, days: 800, text: false } }, confirm: true }), 'recordingDays'); assert.equal((await desk.get()).data().recording.on, false);
    await owner.ask('saveSettings', { settings: { recording: { on: true, days: 30, text: false } }, confirm: true });
    const saved = (await desk.get()).data(); assert.equal(saved.confirmed.recording.uid, owner.uid); assert.equal(saved.confirmed.recording.name, 'Owner'); assert.ok(!saved.confirmed.listening);
    await owner.ask('saveSettings', { settings: { recording: { on: true, days: 60, text: false } } }); await owner.ask('saveSettings', { settings: { recording: { on: false, days: 60, text: false } } });
    await refused(owner.ask('saveSettings', { settings: { recording: { on: true, days: 60, text: false } } }), 'confirm');
    await owner.ask('saveSettings', { settings: { recording: { on: true, days: 60, text: true } }, confirm: true }); assert.deepEqual((await visitor(slug).ask('open')).desk.recording, { days: 60, text: true });
  });

  let first;
  await step('The visitor is asked. Without a yes nothing can be saved', async () => {
    first = await talk(); assert.equal((await shared(first.callId)).record, 'ask');
    await refused(rec(sara, 'start', first.callId, { type: 'audio/webm' }), 'no-consent');
    await refused(visitor(slug).ask('consent', { deskId: A, callId: first.callId, yes: true }), 'not-yours');
    await first.ask('consent', { yes: false }); assert.equal((await shared(first.callId)).record, 'no'); await refused(rec(sara, 'start', first.callId, { type: 'audio/webm' }), 'no-consent');
    await first.ask('consent', { yes: true }); assert.equal((await callOf(first.callId)).record, 'yes'); assert.ok((await callOf(first.callId)).recordAt);
  });
  await step('Only the salesperson of the call records it. The parts arrive in order, and the same part twice counts once', async () => {
    const id = first.callId;
    await refused(rec(omar, 'start', id, { type: 'audio/webm' }), 'no-consent').catch(() => refused(rec(omar, 'start', id, { type: 'audio/webm' }), 'gone')); await refused(rec(rival, 'start', id, { type: 'audio/webm' }), 'gone');
    await refused(rec(sara, 'start', id, { type: 'text/html' }), 'reload');
    assert.deepEqual(await rec(sara, 'start', id, { type: 'audio/webm' }), { take: 0, at: 0, text: true, picture: 'none' });
    const part = { take: 0, n: 0, sound: sound('AAAA'), seconds: 20, turns: [{ who: 'us', at: 0, to: 6000, sound: sound('say:Hello Mona, what are you looking for?') }, { who: 'them', at: 7000, to: 15_000, sound: sound('say:Your course for my daughter') }] };
    await Promise.all([rec(sara, 'part', id, part), rec(sara, 'part', id, part)]);
    await rec(sara, 'part', id, { take: 0, n: 1, sound: sound('BBBB'), seconds: 40, turns: [{ who: 'them', at: 21_000, to: 27_000, sound: sound('say:It is too expensive for me') }, { who: 'us', at: 28_000, to: 28_200, sound: sound('say:hm') }] });
    const saved = await row(id); assert.equal(saved.turns.length, 4); assert.equal(saved.takes[0].parts, 2); assert.equal((await callOf(id)).recording.state, 'recording');
    assert.equal(saved.turns.filter(turn => turn.file).length, 3, 'a sound that is too short gets no text');
    await refused(rec(omar, 'part', id, { ...part, n: 2 }), 'no-consent'); await refused(rec(sara, 'part', id, { ...part, n: 2, sound: '<script>' }), 'reload'); await refused(rec(sara, 'part', id, { ...part, n: 2, turns: [{ who: 'boss', at: 0, to: 1 }] }), 'reload');
  });
  await step('Reloading the page starts a second piece of the same recording, and the last part may come after the call', async () => {
    const id = first.callId, again = await rec(sara, 'start', id, { type: 'audio/mp4' }); assert.equal(again.take, 1); assert.ok(again.at > 0);
    await over(first); await rec(sara, 'part', id, { take: 1, n: 0, sound: sound('CCCC'), seconds: 10, turns: [{ who: 'us', at: 41_000, to: 61_000, sound: sound('say:You can pay in three parts') }], last: true });
    const saved = await row(id), call = await callOf(id); assert.equal(saved.status, 'ready'); assert.equal(saved.text, '', 'the platform does not pay for text'); assert.deepEqual(saved.talk, { us: 26, them: 14, longest: 20 }); assert.deepEqual(call.recording, { state: 'ready', seconds: 50, text: '' });
    assert.ok(Math.abs(saved.tidyAt.toMillis() - saved.startedAt.toMillis() - 60 * DAY) < 1000); await refused(rec(sara, 'part', id, { take: 1, n: 1, sound: '', seconds: 11 }), 'no-consent');
    await refused(rec(sara, 'start', id, { type: 'audio/webm' }), 'gone');
  });
  await step('The salesperson of the call and the managers can listen. A colleague, another account and every browser cannot', async () => {
    const id = first.callId, open = await rec(sara, 'open', id); assert.equal(open.takes.length, 2); assert.equal(open.name, 'Mona'); assert.equal(open.canText, false); assert.ok(!('turns' in open));
    assert.equal(Buffer.from((await rec(owner, 'sound', id, { take: 0, n: 1 })).sound, 'base64').toString(), 'BBBB'); assert.equal(Buffer.from((await rec(sara, 'sound', id, { take: 1, n: 0 })).sound, 'base64').toString(), 'CCCC');
    await refused(rec(omar, 'open', id), 'permission-denied'); await refused(rec(omar, 'sound', id, { take: 0, n: 0 }), 'permission-denied'); await refused(rec(rival, 'open', id), 'no-recording'); await refused(rec(sara, 'sound', id, { take: 0, n: 7 }), 'reload'); await refused(rec(sara, 'delete', id), 'permission-denied');
    for (const who of [owner, sara, rival]) await refused(getDoc(doc(who.db, `salesDesks/${A}/recordings/${id}`)), 'permission-denied');
  });

  await step('Text is only written when the platform and the account both switch it on', async () => {
    await refused(owner.control('save', { ai: { transcripts: true } }), 'not-allowed');
    await boss.control('save', { ai: { transcripts: true } }); assert.equal((await db.doc('salesDeskAdmins/platform').get()).data().transcripts, true); assert.equal((await owner.ask('join', { name: 'Owner' })).texts, true);
  });
  let second;
  await step('Every line knows who said it and when, and the summary points at the lines', async () => {
    second = await talk(); const id = second.callId; await second.ask('consent', { yes: true }); await rec(sara, 'start', id, { type: 'audio/webm' });
    await rec(sara, 'part', id, { take: 0, n: 0, sound: sound('DDDD'), seconds: 30, turns: [{ who: 'us', at: 500, to: 4000, sound: sound('say:Which course do you want?') }, { who: 'them', at: 5000, to: 9000, sound: sound('say:English, but the price is high') }, { who: 'us', at: 10_000, to: 14_000, sound: sound('say:   ') }], last: true });
    assert.equal((await row(id)).text, 'waiting'); assert.equal((await callOf(id)).recording.text, 'waiting');
    openai.writes = { summary: 'Mona wants English.', next: 'Send the price list', questions: [0, 1, 9], objections: [{ line: 1, about: 'The price is high' }, { line: 0, about: 'wrong side' }, { line: 44, about: 'nowhere' }] };
    assert.equal(await writeText(db, { tenantId: A, callId: id, bucket }), 'done'); assert.equal(await writeText(db, { tenantId: A, callId: id, bucket }), '', 'once');
    const open = await rec(owner, 'open', id); assert.deepEqual(open.lines.map(line => [line.who, line.at, line.text]), [['us', 500, 'Which course do you want?'], ['them', 5000, 'English, but the price is high']]);
    assert.equal(open.summary, 'Mona wants English.'); assert.deepEqual(open.questions.map(item => item.line), [0]); assert.deepEqual(open.objections, [{ line: 1, about: 'The price is high', text: 'English, but the price is high' }]);
    assert.ok(openai.heard.at(-1).languages.includes('ar')); assert.ok(openai.heard.at(-1).keywords.includes('Mona')); assert.ok(openai.written.at(-1).instructions.includes('Never judge or score')); assert.deepEqual(await filesOf(id), ['sound-0-0000'], 'the small pieces are gone');
    await over(second);
  });
  await step('When the AI does not answer the sound stays, and the text can be asked for again', async () => {
    const v = await talk(), id = v.callId; await v.ask('consent', { yes: true }); await rec(sara, 'start', id, { type: 'audio/webm' });
    await rec(sara, 'part', id, { take: 0, n: 0, sound: sound('EEEE'), seconds: 5, turns: [{ who: 'them', at: 0, to: 3000, sound: sound('say:Hello') }], last: true });
    openai.down = true; assert.equal(await writeText(db, { tenantId: A, callId: id, bucket }), 'failed'); openai.down = false; assert.equal((await rec(sara, 'open', id)).canText, true);
    await rec(sara, 'text', id); assert.equal((await row(id)).text, 'waiting'); await refused(rec(sara, 'text', id), 'text'); assert.equal(await writeText(db, { tenantId: A, callId: id, bucket }), 'done'); await over(v);
  });
  await step('The coaching page shows a manager everyone and a salesperson their own calls, with words but no score', async () => {
    const all = await owner.ask('coaching', { days: 7 }), mine = await sara.ask('coaching', { days: 7 }), none = await omar.ask('coaching', { days: 7 });
    assert.equal(all.all, true); assert.equal(all.rows.length, 3); assert.equal(mine.all, false); assert.equal(mine.rows.length, 3); assert.equal(none.rows.length, 0); assert.equal((await rival.ask('join', { name: 'Rival' }), await rival.ask('coaching', { days: 7 })).rows.length, 0);
    const found = all.rows.find(item => item.callId === second.callId); assert.deepEqual(found.talk, { us: 8, them: 4, longest: 4 }); assert.equal(found.objections[0].about, 'The price is high'); assert.equal(found.questions.length, 1); assert.ok(!Object.keys(found).some(name => /score|rating|rank/.test(name)));
  });
  await step('A visitor who changes their mind takes everything back, also up to an hour after the call', async () => {
    const v = await talk(), id = v.callId; await v.ask('consent', { yes: true }); await rec(sara, 'start', id, { type: 'audio/webm' }); await rec(sara, 'part', id, { take: 0, n: 0, sound: sound('FFFF'), seconds: 20, turns: [] }); assert.equal((await filesOf(id)).length, 1);
    await v.ask('consent', { yes: false }); assert.equal(await row(id), undefined); assert.deepEqual(await filesOf(id), []); assert.equal((await callOf(id)).recording.state, 'deleted'); await refused(rec(sara, 'part', id, { take: 0, n: 1, sound: sound('GGGG'), seconds: 40, turns: [] }), 'no-consent'); assert.deepEqual(await filesOf(id), []); await over(v);
    await second.ask('consent', { yes: false }); assert.equal(await row(second.callId), undefined); assert.deepEqual(await filesOf(second.callId), []); await refused(rec(owner, 'open', second.callId), 'no-recording');
  });
  await step('A page that closed leaves a recording that is finished by itself, and old recordings are deleted on their day', async () => {
    const v = await talk(), id = v.callId; await v.ask('consent', { yes: true }); await rec(sara, 'start', id, { type: 'audio/webm' }); await rec(sara, 'part', id, { take: 0, n: 0, sound: sound('HHHH'), seconds: 20, turns: [] }); await over(v);
    await tidyRecordings(db, { bucket }); assert.equal((await row(id)).status, 'recording'); await tidyRecordings(db, { bucket, now: Date.now() + 4 * 60_000 }); assert.equal((await row(id)).status, 'ready');
    await owner.ask('saveSettings', { settings: { recording: { on: true, days: 2, text: true } } }); for (const at of [first.callId, id]) { const saved = await row(at); assert.ok(Math.abs(saved.tidyAt.toMillis() - saved.startedAt.toMillis() - 2 * DAY) < 1000, 'the new number of days counts for what is here'); }
    await tidyRecordings(db, { bucket, now: Date.now() + DAY }); assert.ok(await row(id)); await tidyRecordings(db, { bucket, now: Date.now() + 3 * DAY }); assert.equal(await row(id), undefined); assert.deepEqual(await filesOf(first.callId), []); assert.equal((await callOf(first.callId)).recording.state, 'deleted'); assert.equal((await callOf(first.callId)).visitor.name, 'Mona', 'the call itself stays');
  });
  await step('A manager can delete a recording by hand', async () => {
    const v = await talk(), id = v.callId; await v.ask('consent', { yes: true }); await rec(sara, 'start', id, { type: 'audio/webm' }); await rec(sara, 'part', id, { take: 0, n: 0, sound: sound('IIII'), seconds: 3, turns: [], last: true }); await over(v);
    await rec(owner, 'delete', id); assert.equal(await row(id), undefined); assert.deepEqual(await filesOf(id), []);
  });
  await step('Without a question: a manager confirms the law, the page says it first, and the visitor cannot take it back', async () => {
    const told = { on: true, ask: false, days: 60, text: false }, before = { on: true, days: 60, text: false };
    await refused(owner.ask('saveSettings', { settings: { recording: told }, confirm: true }), 'confirm'); await owner.ask('saveSettings', { settings: { recording: told }, confirmTold: true });
    assert.equal((await desk.get()).data().confirmed.told.name, 'Owner'); assert.deepEqual((await visitor(slug).ask('open')).desk.recording, { days: 60, text: false, told: true });
    await sara.clock(); const v = visitor(slug), answer = await v.ask('start', { visitor: { name: 'Mona', language: 'en' }, told: true }), id = answer.callId; Object.assign(v, { callId: id, deskId: answer.deskId }); assert.equal(answer.record, 'yes'); assert.equal(answer.told, true);
    await sara.ask('accept', { callId: id }); assert.equal((await shared(id)).told, true); assert.ok((await callOf(id)).recordAt); await rec(sara, 'start', id, { type: 'audio/webm' }); await rec(sara, 'part', id, { take: 0, n: 0, sound: sound('JJJJ'), seconds: 3, turns: [], last: true });
    await refused(v.ask('consent', { yes: false }), 'told'); await over(v); await refused(v.ask('consent', { yes: false }), 'told'); assert.equal((await row(id)).status, 'ready'); assert.equal((await filesOf(id)).length, 1); await rec(owner, 'delete', id); assert.deepEqual(await filesOf(id), []);
    // A page that was open before the change never said it, so it asks.
    const old = await talk(); assert.equal((await shared(old.callId)).record, 'ask'); assert.equal((await shared(old.callId)).told, undefined); await refused(rec(sara, 'start', old.callId, { type: 'audio/webm' }), 'no-consent'); await over(old);
    // Asking again forgets the confirmation, and a page cannot claim more than the account chose.
    await owner.ask('saveSettings', { settings: { recording: before } }); assert.equal((await desk.get()).data().confirmed.told, null); await sara.clock(); const next = visitor(slug), asked = await next.ask('start', { visitor: { name: 'Mona', language: 'en' }, told: true }); assert.equal(asked.record, 'ask'); Object.assign(next, { callId: asked.callId, deskId: asked.deskId }); await next.ask('leave');
  });
  await step('With a picture: a new yes from the manager, never more than the page said, and a film that only the team can open', async () => {
    const film = picture => ({ on: true, ask: false, days: 60, text: true, picture }), url = name => `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(name)}?alt=media`;
    await owner.ask('saveSettings', { settings: { recording: { ...film('none') } }, confirmTold: true });
    await refused(owner.ask('saveSettings', { settings: { recording: film('film') }, confirm: true, confirmTold: true }), 'recording'); await refused(owner.ask('saveSettings', { settings: { recording: film('team') } }), 'confirm'); await refused(owner.ask('saveSettings', { settings: { recording: film('team') }, confirm: true }), 'confirm');
    await owner.ask('saveSettings', { settings: { recording: film('team') }, confirm: true, confirmTold: true }); assert.deepEqual((await visitor(slug).ask('open')).desk.recording, { days: 60, text: true, picture: 'team', told: true });
    await refused(owner.ask('saveSettings', { settings: { recording: film('all') } }), 'confirm'); await owner.ask('saveSettings', { settings: { recording: film('all') }, confirm: true, confirmTold: true });
    const call = async data => { await sara.clock(); const v = visitor(slug), answer = await v.ask('start', { visitor: { name: 'Mona', language: 'en' }, ...data }); Object.assign(v, { callId: answer.callId, deskId: answer.deskId }); await sara.ask('accept', { callId: v.callId }); return Object.assign(v, { picture: answer.picture }); };
    // A page that was open before the change spoke of less, so it gets less.
    let v = await call({ told: true }); assert.equal(v.picture, undefined); assert.deepEqual(await rec(sara, 'start', v.callId, { type: 'audio/webm', film: 'video/webm' }), { take: 0, at: 0, text: true, picture: 'none' }); assert.equal((await row(v.callId)).takes[0].type, 'audio/webm'); await over(v);
    v = await call({ told: true, picture: 'team' }); assert.equal(v.picture, 'team'); await over(v); v = await call({ told: true, picture: 'everything' }); assert.equal(v.picture, undefined); await over(v);
    v = await call({ told: true, picture: 'all' }); const id = v.callId; assert.equal((await shared(id)).picture, 'all'); await refused(rec(sara, 'start', id, { type: 'audio/webm', film: 'video/mp4' }), 'reload'); await refused(rec(sara, 'start', id, { type: 'audio/webm', film: 'text/html' }), 'reload');
    // The pictures of the sales folder come through the server, and nothing else does.
    const slide = `tenants/${A}/media/slide.png`, hidden = `tenants/${A}/media/private.png`; await Promise.all([slide, hidden].map(name => bucket.file(name).save(Buffer.from('PNG'), { contentType: 'image/png', resumable: false }))); await desk.update({ items: [{ id: 'one', kind: 'slide', title: 'One', url: url(slide) }] });
    const image = await rec(sara, 'image', id, { url: url(slide) }); assert.equal(image.type, 'image/png'); assert.equal(Buffer.from(image.image, 'base64').toString(), 'PNG'); await refused(rec(sara, 'image', id, { url: url(hidden) }), 'gone'); await refused(rec(omar, 'image', id, { url: url(slide) }), 'gone'); await refused(rec(sara, 'image', id, { url: 'https://example.com/a.png' }), 'gone');
    assert.deepEqual(await rec(sara, 'start', id, { type: 'audio/webm', film: 'video/webm' }), { take: 0, at: 0, text: true, picture: 'all' }); await rec(sara, 'part', id, { take: 0, n: 0, sound: sound('FILM'), seconds: 10, turns: [{ who: 'them', at: 0, to: 3000, sound: sound('say:Hello') }], last: true });
    const [voice] = await bucket.file(`salesRecordings/${A}/${id}/turn-0-0-0`).getMetadata(), [part] = await bucket.file(`salesRecordings/${A}/${id}/sound-0-0000`).getMetadata(); assert.equal(voice.contentType, 'audio/webm'); assert.equal(part.contentType, 'video/webm');
    assert.equal((await callOf(id)).recording.video, true); assert.equal((await rec(sara, 'open', id)).takes[0].type, 'video/webm'); await refused(rec(omar, 'sound', id, { take: 0, n: 0 }), 'permission-denied'); await refused(v.ask('consent', { yes: false }), 'told'); await over(v); assert.ok(await row(id)); await rec(owner, 'delete', id); assert.deepEqual(await filesOf(id), []);
    // Where the account asks first, the question also says that there is a picture.
    await owner.ask('saveSettings', { settings: { recording: { ...film('all'), ask: true } } }); v = await call({ picture: 'all' }); assert.equal((await shared(v.callId)).record, 'ask'); assert.equal((await shared(v.callId)).picture, 'all'); await refused(rec(sara, 'start', v.callId, { type: 'audio/webm', film: 'video/webm' }), 'no-consent'); await v.ask('consent', { yes: true }); assert.equal((await rec(sara, 'start', v.callId, { type: 'audio/webm', film: 'video/webm' })).picture, 'all'); await v.ask('consent', { yes: false }); assert.equal(await row(v.callId), undefined); await over(v);
    // The platform can switch the picture off for everyone. The sound stays.
    await refused(owner.control('save', { video: false }), 'not-allowed'); assert.equal((await boss.control('list')).video, true); assert.equal((await boss.control('save', { video: false })).video, false); assert.equal((await owner.ask('join', { name: 'Owner' })).video, false); assert.deepEqual((await visitor(slug).ask('open')).desk.recording, { days: 60, text: true });
    v = await call({ picture: 'all' }); assert.equal((await shared(v.callId)).record, 'ask'); assert.equal((await shared(v.callId)).picture, undefined); await over(v); await boss.control('save', { video: true }); await owner.ask('saveSettings', { settings: { recording: { on: true, days: 60, text: false } } });
  });

  const team = (who, act, callId, data = {}) => who.ask('team', { act, callId, ...data });
  await step('A manager joins openly: everyone sees the name, and no call rings for them meanwhile', async () => {
    await owner.ask('saveRep', { uid: owner.uid, receiving: true }); await owner.clock(); await db.doc(`salesDesks/${A}/reps/${omar.uid}`).update({ status: 'offline' }); await db.doc(`salesDesks/${A}/reps/${owner.uid}`).update({ status: 'offline' });
    const v = await talk(), id = v.callId; await refused(team(omar, 'join', id), 'permission-denied'); await refused(team(sara, 'join', id), 'permission-denied'); await refused(team(rival, 'join', id), 'gone'); await refused(team(owner, 'listen', id), 'no-listening');
    const { team: here } = await team(owner, 'join', id); assert.match(here.room, /^[a-f0-9]{40}$/); assert.deepEqual((await shared(id)).team, { name: 'Owner', room: here.guestRoom }); assert.equal((await shared(here.guestRoom)).hostUid, owner.uid);
    await owner.clock(); const other = visitor(slug); await other.press(); assert.equal((await callOf(other.callId)).status, 'waiting', 'the manager is taken'); await other.ask('leave'); await refused(team(owner, 'leave', id, { room: 'x' }).then(async () => { assert.ok((await callOf(id)).team); throw Object.assign(new Error(), { code: 'stays' }); }), 'stays');
    await team(owner, 'leave', id); assert.equal((await callOf(id)).team, null); assert.equal((await shared(id)).team, null); assert.equal((await shared(here.room)).status, 'ended'); await over(v); await db.doc(`salesDesks/${A}/reps/${owner.uid}`).update({ status: 'offline' });
  });
  await step('Listening needs the switch before the call starts, the visitor is told, and only the salesperson opens the manager’s voice', async () => {
    let v = await talk(); await owner.ask('saveSettings', { settings: { listening: { on: true } }, confirm: true }); await refused(team(owner, 'listen', v.callId), 'no-listening'); await over(v); assert.equal((await visitor(slug).ask('open')).desk.listening, true);
    v = await talk(); const id = v.callId; assert.equal((await shared(id)).mayListen, true); const { team: here } = await team(owner, 'listen', id); assert.equal(here.guestRoom, ''); assert.equal((await shared(id)).team, null, 'the visitor is not told who'); assert.equal((await callOf(id)).team.name, 'Owner');
    await refused(team(owner, 'voice', id, { on: true }), 'gone'); await refused(team(omar, 'voice', id, { on: true }), 'gone'); assert.equal((await callOf(id)).team.voice, false); await team(sara, 'voice', id, { on: true }); assert.equal((await callOf(id)).team.voice, true);
    await team(owner, 'note', id, { text: 'Offer the three parts' }); await refused(team(owner, 'note', id, { text: '  ' }), 'note'); await refused(team(sara, 'note', id, { text: 'hi' }), 'gone'); assert.equal((await callOf(id)).coachNotes[0].text, 'Offer the three parts'); assert.ok(!JSON.stringify(await shared(id)).includes('three parts'), 'the visitor cannot see it');
    await team(owner, 'beat', id); await over(v); assert.equal((await shared(here.room)).status, 'ended'); await refused(team(owner, 'note', id, { text: 'late' }), 'gone');
  });
} finally {
  await Promise.all(before.map(([path, data]) => (data ? db.doc(path).set(data) : db.doc(path).delete())));
  await Promise.all(apps.map(deleteApp)); await openai.close();
}
console.log(`${passed} recording checks passed${process.exitCode ? ', with failures' : ', 0 failed'}`);
process.exit(process.exitCode ?? 0);
