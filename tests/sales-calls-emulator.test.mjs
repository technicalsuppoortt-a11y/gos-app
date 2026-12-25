// Run with Auth + Firestore emulators only (project demo-gos-user-dashboard). Never points at a live project.
// Checks who can open, join and end an AI Sales Agent call.
import { createRequire } from 'node:module';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInAnonymously, signInWithEmailAndPassword } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where } from 'firebase/firestore';
const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: initializeAdmin, deleteApp: deleteAdmin } = require('firebase-admin/app');
const { getFirestore: adminFirestore } = require('firebase-admin/firestore');
const { getAuth: adminAuth } = require('firebase-admin/auth');

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Start the Auth and Firestore emulators before running this test.');
const projectId = 'demo-gos-user-dashboard';
const server = initializeAdmin({ projectId }, 'sales-calls-server');
const db = adminFirestore(server), auth = adminAuth(server);
const run = crypto.randomUUID().slice(0, 8), apps = [], failures = [];
let passed = 0;
const key = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), byte => byte.toString(16).padStart(2, '0')).join('');

function open(name) {
  const app = initializeApp({ apiKey: 'fake-api-key', projectId, authDomain: 'localhost' }, `${name}-${run}`); apps.push(app);
  const session = getAuth(app); connectAuthEmulator(session, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const database = getFirestore(app), [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(database, host, Number(port));
  return { session, db: database };
}
async function account(name, profile) {
  const email = `${name}+${run}@example.com`;
  const user = await auth.createUser({ email, password: 'test-password-123' });
  if (profile) await db.doc(`users/${user.uid}`).set({ id: user.uid, name, email, status: 'Active', ...profile });
  const client = open(name);
  await signInWithEmailAndPassword(client.session, email, 'test-password-123');
  return { uid: user.uid, db: client.db };
}
async function check(expected, title, action) {
  let result = 'allowed', detail = '';
  try { await action(); } catch (error) { result = error.code === 'permission-denied' ? 'denied' : `error ${error.code || error.message}`; detail = String(error.message); }
  if (result === expected && !(expected === 'denied' && /maximum of 1000 expressions/.test(detail))) passed++;
  else failures.push(`${title}: expected ${expected}, got ${result}`);
}
const ok = (title, action) => check('allowed', title, action);
const no = (title, action) => check('denied', title, action);
const switchTool = enabled => db.doc('settings/platformTools').set({ tools: { 'ai-sales-agent': { enabled, status: enabled ? 'Active' : 'Disabled' } }, revision: 1 });
const later = hours => Timestamp.fromMillis(Date.now() + hours * 3600_000);
const call = (hostUid, more = {}) => ({ hostUid, hostName: 'Sara', status: 'open', createdAt: serverTimestamp(), expiresAt: later(2), ...more });
const offer = (round = 1) => ({ round, sdp: 'v=0' });
const guest = (more = {}) => ({ device: 'iPhone, Safari', state: 'joining', session: key(), camera: true, offer: offer(), createdAt: serverTimestamp(), ...more });
const ice = (from, more = {}) => ({ from, session: key(), round: 1, items: ['{}'], ...more });
const before = (await db.doc('settings/platformTools').get()).data();

try {
  const [host, other, suspended] = await Promise.all([account('host', { role: 'USER' }), account('other', { role: 'USER' }), account('suspended', { role: 'USER', status: 'Suspended' })]);
  const visitor = open('visitor'), stranger = open('stranger'), anonymous = open('anonymous');
  await signInAnonymously(anonymous.session);
  const calls = (who, ...path) => doc(who.db, 'salesCalls', ...path);
  const id = key(), g = key(), g2 = key();

  await switchTool(false);
  await no('Start a call while the platform switch is off', () => setDoc(calls(host, key()), call(host.uid)));
  await switchTool(true);
  await ok('Start a call while the switch is on', () => setDoc(calls(host, id), call(host.uid)));
  await no('Start a call for someone else', () => setDoc(calls(other, key()), call(host.uid)));
  await no('Start a call without signing in', () => setDoc(calls(visitor, key()), call('visitor')));
  await no('Start a call from an anonymous account', () => setDoc(calls(anonymous, key()), call(anonymous.session.currentUser.uid)));
  await no('Start a call from a suspended account', () => setDoc(calls(suspended, key()), call(suspended.uid)));
  await no('Start a call with an easy id', () => setDoc(calls(host, 'sales'), call(host.uid)));
  await no('Start a call that lasts for days', () => setDoc(calls(host, key()), call(host.uid, { expiresAt: later(48) })));
  await no('Start a call with extra fields', () => setDoc(calls(host, key()), call(host.uid, { note: 'x' })));

  await ok('A visitor opens the call from its link', () => getDoc(calls(visitor, id)));
  await ok('A visitor opens a link that does not exist', () => getDoc(calls(visitor, key())));
  await no('A visitor lists calls', () => getDocs(collection(visitor.db, 'salesCalls')));
  await no('A signed-in person lists calls', () => getDocs(collection(other.db, 'salesCalls')));
  await no('A signed-in person lists calls by host', () => getDocs(query(collection(other.db, 'salesCalls'), where('hostUid', '==', host.uid))));
  await no('A visitor ends the call', () => updateDoc(calls(visitor, id), { status: 'ended' }));
  await no('Another person ends the call', () => updateDoc(calls(other, id), { status: 'ended' }));
  await no('A visitor takes over the call', () => updateDoc(calls(visitor, id), { hostUid: 'visitor' }));
  await no('The host makes the call last longer', () => updateDoc(calls(host, id), { expiresAt: later(100) }));
  await no('A visitor deletes the call', () => deleteDoc(calls(visitor, id)));

  await ok('A visitor joins', () => setDoc(calls(visitor, id, 'guests', g), guest()));
  await ok('A visitor joins again after a reload', () => setDoc(calls(visitor, id, 'guests', g), guest()));
  await ok('A visitor reports a blocked camera', () => setDoc(calls(visitor, id, 'guests', g2), { device: 'iPhone, Instagram', state: 'blocked', session: key(), camera: false, createdAt: serverTimestamp() }));
  await no('A visitor joins with an easy id', () => setDoc(calls(visitor, id, 'guests', 'me'), guest()));
  await no('A visitor joins as already live', () => setDoc(calls(visitor, id, 'guests', key()), guest({ state: 'live' })));
  await no('A visitor adds extra fields', () => setDoc(calls(visitor, id, 'guests', key()), guest({ admin: true })));
  await no('A visitor sends a huge offer', () => setDoc(calls(visitor, id, 'guests', key()), guest({ offer: { round: 1, sdp: 'x'.repeat(40000) } })));
  await no('A visitor sends a very long device name', () => setDoc(calls(visitor, id, 'guests', key()), guest({ device: 'x'.repeat(61) })));
  await no('A visitor joins a call that does not exist', () => setDoc(calls(visitor, key(), 'guests', key()), guest()));
  await ok('A visitor reads their own place in the call', () => getDoc(calls(visitor, id, 'guests', g)));
  await no('Someone else with the link lists the visitors', () => getDocs(collection(calls(stranger, id), 'guests')));
  await no('Another signed-in person lists the visitors', () => getDocs(collection(calls(other, id), 'guests')));
  await no('Someone lists visitors across all calls', () => getDocs(collectionGroup(stranger.db, 'guests')));
  await no('Someone lists network addresses across all calls', () => getDocs(collectionGroup(other.db, 'ice')));
  await ok('The host lists the visitors', () => getDocs(collection(calls(host, id), 'guests')));
  await ok('The host answers', () => updateDoc(calls(host, id, 'guests', g), { answer: { round: 1, session: key(), sdp: 'v=0' }, state: 'live' }));
  await no('Another person answers', () => updateDoc(calls(other, id, 'guests', g), { answer: { round: 1, session: key(), sdp: 'v=0' }, state: 'live' }));
  await no('A visitor writes the answer', () => updateDoc(calls(visitor, id, 'guests', g), { answer: { round: 1, session: key(), sdp: 'bad' } }));
  await no('The host changes the visitor’s offer', () => updateDoc(calls(host, id, 'guests', g), { offer: { round: 5, sdp: 'v=0' }, state: 'live' }));
  await ok('A visitor looks for a new network path', () => updateDoc(calls(visitor, id, 'guests', g), { offer: offer(2), state: 'joining' }));
  await ok('The host marks a second visitor as waiting', () => updateDoc(calls(host, id, 'guests', g2), { state: 'busy' }));

  await ok('A visitor sends network addresses', () => setDoc(calls(visitor, id, 'guests', g, 'ice', 'a'), ice('guest')));
  await ok('The host sends network addresses', () => setDoc(calls(host, id, 'guests', g, 'ice', 'b'), ice('host')));
  await no('A visitor sends addresses as the host', () => setDoc(calls(visitor, id, 'guests', g, 'ice', 'c'), ice('host')));
  await no('Another person sends addresses as the host', () => setDoc(calls(other, id, 'guests', g, 'ice', 'd'), ice('host')));
  await no('A visitor changes sent addresses', () => setDoc(calls(visitor, id, 'guests', g, 'ice', 'b'), ice('guest')));
  await no('A visitor sends a flood of addresses at once', () => setDoc(calls(visitor, id, 'guests', g, 'ice', 'e'), ice('guest', { items: Array(61).fill('{}') })));
  await ok('Both sides read the addresses', async () => { await getDocs(collection(calls(visitor, id, 'guests', g), 'ice')); await getDocs(collection(calls(host, id, 'guests', g), 'ice')); });
  await no('A visitor deletes the addresses', () => deleteDoc(calls(visitor, id, 'guests', g, 'ice', 'a')));
  await ok('A visitor leaves', () => updateDoc(calls(visitor, id, 'guests', g), { state: 'left' }));

  const tests = (who, callId) => doc(who.db, 'salesCallTests', callId);
  await ok('The host saves test results', async () => { await setDoc(tests(host, id), { hostUid: host.uid, createdAt: serverTimestamp(), results: [] }); await updateDoc(tests(host, id), { results: [{ device: 'iPhone' }] }); });
  await ok('The host lists their own results', () => getDocs(query(collection(host.db, 'salesCallTests'), where('hostUid', '==', host.uid))));
  await no('Another person reads the results', () => getDoc(tests(other, id)));
  await no('Another person lists the results', () => getDocs(query(collection(other.db, 'salesCallTests'), where('hostUid', '==', host.uid))));
  await no('A visitor writes results', () => updateDoc(tests(visitor, id), { results: [] }));

  await ok('The host ends the call', () => updateDoc(calls(host, id), { status: 'ended' }));
  await no('A visitor joins a call that has ended', () => setDoc(calls(visitor, id, 'guests', key()), guest()));
  await no('The host opens the call again', () => updateDoc(calls(host, id), { status: 'open' }));
  await ok('The host clears the connection details', async () => {
    await Promise.all(['a', 'b'].map(name => deleteDoc(calls(host, id, 'guests', g, 'ice', name))));
    await Promise.all([g, g2].map(name => deleteDoc(calls(host, id, 'guests', name))));
  });
  const old = key();
  await db.doc(`salesCalls/${old}`).set({ hostUid: host.uid, hostName: 'Sara', status: 'open', expiresAt: new Date(Date.now() - 1000) });
  await no('A visitor joins an expired call', () => setDoc(calls(visitor, old, 'guests', key()), guest()));
} finally {
  if (before) await db.doc('settings/platformTools').set(before); else await db.doc('settings/platformTools').delete();
  await Promise.all(apps.map(app => deleteApp(app)));
  await deleteAdmin(server);
}
for (const failure of failures) console.error('FAIL', failure);
console.log(`${passed} sales call access checks passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
