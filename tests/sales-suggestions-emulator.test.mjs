// Run with Auth + Firestore + Storage emulators only (project demo-gos-user-dashboard). Never points at a live project.
// Answers for the assistant that were found in recorded calls: only what the team said, nothing about a person, and nothing without a manager.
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
const { salesDesk, salesControl } = await import('../functions/index.js');
const { forgetRecording } = await import('../functions/sales-desk-recordings.js');
const { forgetVoice } = await import('../functions/sales-desk-voice.js');
const { getFirestore: adminFirestore, Timestamp } = require('firebase-admin/firestore');
const { getAuth: adminAuth } = require('firebase-admin/auth');
const db = adminFirestore(), auth = adminAuth();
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
const kept = ['settings/platformTools', 'salesDeskAdmins/platform', 'salesDeskAdmins/openai', 'salesDeskAdmins/google'], before = await Promise.all(kept.map(async path => [path, (await db.doc(path).get()).data()]));
await db.doc('settings/platformTools').set({ tools: { 'ai-sales-agent': { enabled: true, status: 'Active' } }, revision: 1 });
await db.doc('salesDeskAdmins/none').set({ ai: true }, { merge: true }); // These accounts have no admin.
await db.doc('salesDeskAdmins/platform').set({ transcripts: false }, { merge: true });
await db.doc('salesDeskAdmins/openai').set({ key: OPENAI_KEY, ending: OPENAI_KEY.slice(-4) }); await db.doc('salesDeskAdmins/google').delete(); forgetVoice();
try {
  const owner = await person('Owner'), member = { permissions: ['ai-sales-agent'], role: 'Sales' }, sara = await person('Sara', owner.tenantId, { member }), other = await person('Other'), boss = await person('Boss', undefined, { profile: { role: 'SUPER_ADMIN' } });
  await owner.ask('join', { name: 'Owner' });
  const root = db.doc(`salesDesks/${owner.tenantId}`), suggest = (act, data = {}) => owner.ask('suggestions', { act, ...data }), questions = async () => (await root.get()).data().agent?.questions ?? [];
  /** A recorded call with its text, as the text writer leaves it. */
  let hours = 0;
  const call = async (name, lines, patch = {}) => {
    const id = key(), startedAt = Timestamp.fromMillis(Date.now() - ++hours * 3600_000);
    await root.collection('calls').doc(id).set({ status: 'ended', repUid: sara.uid, repName: 'Sara', visitor: { name }, startedAt });
    await root.collection('recordings').doc(id).set({ status: 'ready', text: 'done', repUid: sara.uid, repName: 'Sara', startedAt, talk: { us: 1, them: 1, longest: 1 }, takes: [], lines: lines.map(([who, text], at) => ({ who, text, at, to: at + 1, take: 0 })), ...patch });
    return id;
  };
  const answers = found => { openai.writes = { found }; };

  await step('Only a manager sees the suggestions, and only when calls may be written down', async () => {
    await refused(sara.ask('suggestions', { act: 'list' }), 'permission-denied'); await refused(suggest('find'), 'texts-off');
    assert.deepEqual(await suggest('list'), { rows: [], calls: 0, allowed: false }); await boss.control('save', { ai: { transcripts: true } }); assert.equal((await suggest('list')).allowed, true); await refused(suggest('find'), 'no-calls');
  });
  let first, second;
  await step('A question and the answer our salesperson gave are proposed. What was made up or is about a person is not', async () => {
    first = await call('Mona Adel', [['them', 'Hello, can I pay in parts?'], ['us', 'Yes, in three parts of 1,500, without interest.'], ['them', 'I am Mona, my number is 0100 123 4567'], ['us', 'Thank you Mona.'], ['them', 'And do you have parking?']]);
    second = await call('', [['us', 'Do you have a question?'], ['them', 'هل يوجد شهادة؟'], ['us', 'نعم، شهادة معتمدة بعد الاختبار.']]);
    await call('Late', [['them', 'Not written yet']], { text: 'waiting' }); assert.equal((await suggest('list')).calls, 2);
    answers([
      { call: 0, line: 0, question: 'Can I pay in parts?', answer: 'Yes, in three parts of 1500, without interest.' }, { call: 0, line: 0, question: 'can I pay in PARTS', answer: 'Yes.' }, { call: 0, line: 0, question: 'What does it cost?', answer: 'It costs 999.' },
      { call: 0, line: 2, question: 'Who is asking?', answer: 'That was Mona.' }, { call: 0, line: 2, question: 'How can I reach you?', answer: 'Write to me@example.com' }, { call: 0, line: 4, question: 'Is there parking?', answer: 'Yes.' }, { call: 0, line: 1, question: 'Our own line', answer: 'Yes.' },
      { call: 7, line: 0, question: 'No such call', answer: 'Yes.' }, { call: 1, line: 1, question: 'هل يوجد شهادة؟', answer: 'نعم، شهادة معتمدة بعد الاختبار.' },
    ]);
    const found = await suggest('find', { language: 'en' }); assert.deepEqual([found.looked, found.found, found.calls], [2, 2, 0]);
    assert.deepEqual(found.rows.map(({ q, a, by, line, callId }) => ({ q, a, by, line, callId })), [{ q: 'Can I pay in parts?', a: 'Yes, in three parts of 1500, without interest.', by: 'Sara', line: 0, callId: first }, { q: 'هل يوجد شهادة؟', a: 'نعم، شهادة معتمدة بعد الاختبار.', by: 'Sara', line: 1, callId: second }]);
    const sent = JSON.stringify(openai.written.at(-1)); assert.ok(sent.includes('in three parts') && sent.includes('Write in English') && !sent.includes('Not written yet')); assert.deepEqual(await questions(), [], 'nothing reaches the assistant by itself');
    await assert.rejects(getDoc(doc(owner.db, `salesDesks/${owner.tenantId}/suggestions/${found.rows[0].id}`)), /permission/i, 'closed to browsers'); await refused(suggest('find'), 'no-calls'); assert.deepEqual((await other.ask('suggestions', { act: 'list' })).rows, []);
  });
  await step('"Use it" adds the answer in the words of the manager, once. "No" is never proposed again', async () => {
    const [pay, paper] = (await suggest('list')).rows; await refused(sara.ask('suggestions', { act: 'use', id: pay.id, q: 'x', a: 'y' }), 'permission-denied'); await refused(other.ask('suggestions', { act: 'use', id: pay.id, q: 'x', a: 'y' }), 'suggestion-gone'); await refused(suggest('use', { id: pay.id, q: '  ', a: 'y' }), 'suggestion-empty');
    await owner.ask('saveSettings', { settings: { agent: { name: 'Nour', business: 'A course', questions: [{ q: 'Old', a: 'Known' }] } } });
    assert.deepEqual(await suggest('use', { id: pay.id, q: 'Can I pay in parts?', a: 'Yes, three parts.' }), { ok: true, q: 'Can I pay in parts?', a: 'Yes, three parts.' }); assert.deepEqual(await questions(), [{ q: 'Old', a: 'Known' }, { q: 'Can I pay in parts?', a: 'Yes, three parts.' }]); assert.equal((await root.get()).data().agent.name, 'Nour'); await refused(suggest('use', { id: pay.id, q: 'x', a: 'y' }), 'suggestion-gone');
    await suggest('drop', { id: paper.id }); assert.deepEqual((await root.collection('suggestions').doc(paper.id).get()).data().a, undefined); assert.deepEqual((await suggest('list')).rows, []);
    await call('', [['them', 'هل يوجد شهادة'], ['us', 'نعم.'], ['them', 'How long is it?'], ['us', 'Six weeks.']]); answers([{ call: 0, line: 0, question: 'هل يوجد شهاده؟'.replace('ده', 'دة'), answer: 'نعم.' }, { call: 0, line: 0, question: 'Can I pay in parts', answer: 'نعم.' }, { call: 0, line: 2, question: 'How long is it?', answer: 'Six weeks.' }]);
    const next = await suggest('find'); assert.deepEqual(next.rows.map(row => row.q), ['How long is it?']); assert.ok(JSON.stringify(openai.written.at(-1)).includes('Already known, do not repeat these'));
  });
  await step('A full list says so, and a deleted recording takes what waits along', async () => {
    const [row] = (await suggest('list')).rows, bucket = { deleteFiles: async () => {} };
    await owner.ask('saveSettings', { settings: { agent: { name: 'Nour', business: 'A course', questions: Array.from({ length: 40 }, (_, at) => ({ q: `q${at}`, a: 'a' })) } } }); await refused(suggest('use', { id: row.id, q: row.q, a: row.a }), 'questions-full'); assert.equal((await suggest('list')).rows.length, 1, 'it waits until there is room');
    await forgetRecording(db, owner.tenantId, first, bucket); assert.equal((await suggest('list')).rows.length, 1); assert.equal((await root.collection('suggestions').where('callId', '==', first).get()).size, 1, 'one that is used is the account’s own text now');
    await forgetRecording(db, owner.tenantId, row.callId, bucket); assert.deepEqual((await suggest('list')).rows, []);
  });
  await step('When the AI does not answer the calls wait for the next time, and a day has a limit', async () => {
    await call('', [['them', 'Where are you?'], ['us', 'In Cairo.']]); openai.writes = null; await refused(suggest('find'), 'ai'); assert.equal((await suggest('list')).calls, 1);
    answers([]); const none = await suggest('find'); assert.deepEqual([none.looked, none.found, none.calls], [1, 0, 0]);
    await call('', [['them', 'Again?'], ['us', 'Yes.']]); await suggest('find'); await call('', [['them', 'Again?'], ['us', 'Yes.']]); await refused(suggest('find'), 'too-many');
  });
} finally {
  await Promise.all(before.map(([path, data]) => (data ? db.doc(path).set(data) : db.doc(path).delete()))); forgetVoice();
  await Promise.all(apps.map(app => deleteApp(app))); await openai.close();
}
console.log(`${passed} checks passed`);
process.exit(process.exitCode ?? 0);
