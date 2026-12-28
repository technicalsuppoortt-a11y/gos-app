// Run with Auth + Firestore emulators only (project demo-gos-user-dashboard). Never points at a live project.
// The AI Sales Agent call engine against a real database: turns, two calls at once, accounts kept apart, limits and the CRM.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, addDoc, collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, setLogLevel, updateDoc } from 'firebase/firestore';
const require = createRequire(new URL('../functions/package.json', import.meta.url));

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Start the Auth and Firestore emulators before running this test.');
const projectId = process.env.GCLOUD_PROJECT = 'demo-gos-user-dashboard';
const { salesDesk, publicSalesCall, linkOrderToSalesCall, linkBookingToSalesCall } = await import('../functions/index.js');
// A second copy of the server code, the way a busy day runs it. Only the database keeps the two in step.
const secondServer = await import('../functions/sales-desk.js?second');
const { forgetLimits } = await import('../functions/sales-desk-limits.js');
const { getFirestore: adminFirestore, Timestamp } = require('firebase-admin/firestore');
const { getAuth: adminAuth } = require('firebase-admin/auth');
const db = adminFirestore(), auth = adminAuth();
setLogLevel('silent');
const run = crypto.randomUUID().slice(0, 8), apps = [];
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
  const email = `${name}-${run}@example.com`;
  const user = await auth.createUser({ email, password: 'test-password-123', displayName: name });
  const tenantId = scope ?? `workspace-${user.uid}`;
  await db.doc(`users/${user.uid}`).set({ id: user.uid, name, email, role: 'USER', status: 'Active', tenantId, ...profile });
  if (!scope) await db.doc(`tenants/${tenantId}`).set({ name: `${name} business ${run}`, ownerId: user.uid });
  if (member) await db.doc(`settings/team_${tenantId}/members/${user.uid}`).set({ id: user.uid, authUid: user.uid, name, email, active: true, tenantId, ...member });
  const app = initializeApp({ apiKey: 'fake-api-key', projectId, authDomain: 'localhost' }, `${name}-${run}`); apps.push(app);
  const session = getAuth(app); connectAuthEmulator(session, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const client = getFirestore(app), [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':'); connectFirestoreEmulator(client, host, Number(port));
  await signInWithEmailAndPassword(session, email, 'test-password-123');
  const ask = (operation, data = {}) => salesDesk.run({ data: { operation, ...data }, auth: { uid: user.uid, token: { email } } });
  const status = value => updateDoc(doc(client, `salesDesks/${tenantId}/reps/${user.uid}`), { status: value, lastSeen: serverTimestamp() });
  return { uid: user.uid, name, tenantId, ask, status, db: client, clock: async () => { await ask('join', { name }); await status('available'); } };
}
let address = 0;
function visitor(slug, extra = {}) {
  const me = { device: key(), guest: key(), slug, ip: `10.${run.charCodeAt(0)}.${++address >> 8}.${address & 255}`, ...extra };
  const ask = (operation, data = {}) => {
    const request = { data: { operation, slug: me.slug, device: me.device, guest: me.guest, callId: me.callId, deskId: me.deskId, ...data }, rawRequest: { ip: me.ip } };
    return me.second ? secondServer.publicSalesCallRequest(request, { db }) : publicSalesCall.run(request);
  };
  return Object.assign(me, { ask, press: async data => { const answer = await ask('start', data); Object.assign(me, { callId: answer.callId, deskId: answer.deskId }); return answer; } });
}
const desk = scope => db.doc(`salesDesks/${scope}`);
const record = async (scope, id) => (await desk(scope).collection('calls').doc(id).get()).data();
const slugOf = async scope => (await desk(scope).get()).data().slug;
const age = (scope, id, seconds) => desk(scope).collection('calls').doc(id).update({ ringUntil: Timestamp.fromMillis(Date.now() - 1000), createdAt: Timestamp.fromMillis(Date.now() - seconds * 1000) });
const members = { permissions: ['ai-sales-agent'], role: 'Sales' };

const before = (await db.doc('settings/platformTools').get()).data();
await db.doc('settings/platformTools').set({ tools: { 'ai-sales-agent': { enabled: true, status: 'Active' } }, revision: 1 });
try {
  const owner = await person('Owner'), A = owner.tenantId;
  const [sara, omar, nour] = await Promise.all(['Sara', 'Omar', 'Nour'].map(name => person(name, A, { member: members })));
  const clerk = await person('Clerk', A, { member: { permissions: ['crm'], role: 'Sales' } });
  const rival = await person('Rival'), B = rival.tenantId;
  let slug;

  await step('A first visit creates the desk with its own address, and a second account gets a different one', async () => {
    await owner.ask('join', { name: 'Owner' }); await rival.ask('join', { name: 'Rival' });
    slug = await slugOf(A);
    assert.ok(slug.startsWith('owner-business'), slug); assert.notEqual(slug, await slugOf(B));
    await refused(rival.ask('saveSettings', { settings: { slug } }), 'slug-taken');
  });
  await step('Nobody on duty is said before the visitor presses, and at once if they press anyway', async () => {
    const v = visitor(slug);
    assert.equal((await v.ask('open')).state, 'away');
    assert.equal((await v.press()).reason, 'nobody');
  });
  await step('People without the permission cannot use the desk', () => refused(clerk.ask('join'), 'permission-denied'));

  await Promise.all([sara, omar, nour].map(rep => rep.clock()));
  await step('Twelve visitors press at the same moment: three ring, each a different salesperson, nine wait in order', async () => {
    const crowd = Array.from({ length: 12 }, (_, i) => visitor(slug, { second: i % 2 === 1 }));
    await Promise.all(crowd.map(v => v.press()));
    const calls = await Promise.all(crowd.map(v => record(A, v.callId)));
    const ringing = calls.filter(call => call.status === 'ringing').map(call => call.ringing);
    assert.equal(ringing.length, 3); assert.equal(new Set(ringing.flat()).size, 3);
    assert.deepEqual(calls.filter(call => call.status !== 'ringing').map(call => call.status), Array(9).fill('waiting'));
    assert.deepEqual(calls.map(call => call.position).sort((a, b) => a - b), Array.from({ length: 12 }, (_, i) => i + 1));
    // Everyone answers at the same moment, and tries to take a second call too.
    const reps = { [sara.uid]: sara, [omar.uid]: omar, [nour.uid]: nour };
    const wanted = calls.filter(call => call.status === 'ringing');
    await Promise.all(wanted.map(call => reps[call.ringing[0]].ask('accept', { callId: call.id })));
    const tries = await Promise.allSettled(calls.flatMap(call => Object.values(reps).map(rep => rep.ask('accept', { callId: call.id }))));
    const live = (await desk(A).collection('calls').where('status', '==', 'live').get()).docs.map(d => d.data());
    assert.equal(live.length, 3); assert.equal(new Set(live.map(call => call.repUid)).size, 3);
    assert.equal(tries.filter(row => row.status === 'fulfilled').length, 3);
    await Promise.all(crowd.map(v => v.ask('leave')));
    assert.equal((await desk(A).collection('calls').where('status', 'in', ['waiting', 'ringing', 'live']).get()).size, 0);
    await Promise.all(live.map(call => reps[call.repUid].ask('result', { callId: call.id, skip: true })));
  });
  await step('Three calls go round the team one by one', async () => {
    const order = [];
    for (let i = 0; i < 6; i++) {
      const v = visitor(slug); await v.press();
      const [uid] = (await record(A, v.callId)).ringing; order.push(uid);
      await v.ask('leave');
    }
    assert.equal(new Set(order.slice(0, 3)).size, 3); assert.deepEqual(order.slice(0, 3), order.slice(3));
  });
  await step('An ignored call moves on, a declined call moves on, then the visitor is told nobody answered', async () => {
    const v = visitor(slug); await v.press();
    const first = (await record(A, v.callId)).ringing[0]; await age(A, v.callId, 20); await v.ask('check');
    const second = (await record(A, v.callId)).ringing[0]; assert.notEqual(second, first);
    await [sara, omar, nour].find(rep => rep.uid === second).ask('decline', { callId: v.callId });
    const third = (await record(A, v.callId)).ringing[0]; assert.ok(third && ![first, second].includes(third));
    await refused([sara, omar, nour].find(rep => rep.uid === first).ask('accept', { callId: v.callId }), 'moved');
    await age(A, v.callId, 40);
    assert.equal((await v.ask('check')).reason, 'no-answer');
  });
  await step('Queue mode rings everyone, and only one of three who answer together gets the call', async () => {
    await owner.ask('saveSettings', { settings: { mode: 'queue' } });
    const v = visitor(slug); await v.press();
    assert.equal((await record(A, v.callId)).ringing.length, 3);
    const answers = await Promise.allSettled([sara, omar, nour].map(rep => rep.ask('accept', { callId: v.callId })));
    assert.equal(answers.filter(row => row.status === 'fulfilled').length, 1);
    assert.deepEqual([...new Set(answers.filter(row => row.status === 'rejected').map(row => row.reason.details.reason))], ['taken']);
    const call = await record(A, v.callId), view = (await db.doc(`salesCalls/${v.callId}`).get()).data();
    assert.equal(view.status, 'open'); assert.equal(view.hostUid, call.repUid); assert.equal(view.visitor, undefined); assert.equal(view.tenantId, undefined);
    const rep = [sara, omar, nour].find(row => row.uid === call.repUid), other = [sara, omar, nour].find(row => row.uid !== call.repUid);
    // The salesperson shows something, both chat, then the visitor hangs up.
    await updateDoc(doc(rep.db, 'salesCalls', v.callId), { hostSession: key(), show: { kind: 'slide', title: 'Hello' } });
    await assert.rejects(updateDoc(doc(other.db, 'salesCalls', v.callId), { hostSession: key() }), /permission/i);
    await assert.rejects(updateDoc(doc(rep.db, 'salesCalls', v.callId), { status: 'ended' }), /permission/i);
    await addDoc(collection(rep.db, 'salesCalls', v.callId, 'messages'), { from: 'host', text: 'Welcome', at: serverTimestamp() });
    await assert.rejects(addDoc(collection(other.db, 'salesCalls', v.callId, 'messages'), { from: 'host', text: 'Not mine', at: serverTimestamp() }), /permission/i);
    await v.ask('leave');
    const ended = await record(A, v.callId);
    assert.equal(ended.status, 'ended'); assert.equal(ended.reason, 'visitor'); assert.equal(ended.chat[0].text, 'Welcome');
    assert.equal((await db.collection(`salesCalls/${v.callId}/messages`).get()).size, 0);
    assert.equal((await desk(A).collection('reps').doc(rep.uid).get()).data().wrapUp, v.callId);
    assert.ok(ended.leadId);
    await rep.ask('result', { callId: v.callId, result: { outcome: 'won', value: 250, note: 'Bought the big package' }, visitor: { name: 'Mona Adel', phone: '01001234567' } });
    assert.equal((await desk(A).collection('reps').doc(rep.uid).get()).data().wrapUp, '');
    const saved = await record(A, v.callId), lead = (await db.doc(`tenants/${A}/leads/${saved.leadId}`).get()).data();
    assert.equal(lead.name, 'Mona Adel'); assert.equal(lead.stage, 'PAYMENT_COMPLETED'); assert.equal(lead.value, 250); assert.equal(lead.pipelineId, 'ai-sales'); assert.equal(lead.assignedTo, rep.uid);
    assert.equal((await db.doc(`tenants/${A}/leads/${ended.leadId}`).get()).exists, ended.leadId === saved.leadId);
    assert.equal((await db.collection(`tenants/${A}/leads`).where('salesCallId', '==', v.callId).get()).size, 1);
    await owner.ask('saveSettings', { settings: { mode: 'turns' } });
  });
  await step('The same customer calling again, written another way, is one customer with two calls', async () => {
    const v = visitor(slug); await v.press({ visitor: { name: 'Mona', phone: '+20 100 123 4567', language: 'ar' } });
    const call = await record(A, v.callId), lead = (await db.doc(`tenants/${A}/leads/${call.leadId}`).get()).data();
    assert.equal(lead.name, 'Mona Adel'); assert.equal(lead.stage, 'CONTACT_CREATED');
    assert.equal(new Set(lead.activities.map(item => item.salesCallId)).size, 2);
    assert.equal((await db.collection(`tenants/${A}/leads`).where('phoneKey', '==', '201001234567').get()).size, 1);
    await v.ask('leave');
    assert.equal((await db.doc(`tenants/${A}/leads/${call.leadId}`).get()).data().stage, 'CLOSED_LOST');
  });
  await step('A customer the account already had keeps their own pipeline, stage and owner', async () => {
    await db.doc(`tenants/${A}/leads/old`).set({ id: 'old', name: 'Karim', phone: '010 9999 8888', email: 'karim@example.com', pipelineId: 'main', stage: 'QUALIFIED', lifecycleStage: 'QUALIFIED', owner: 'Hady', createdAt: new Date().toISOString(), activities: [{ id: 'x', type: 'note', title: 'Old note', at: '' }] });
    const v = visitor(slug); await v.press({ visitor: { phone: '+201099998888' } });
    const call = await record(A, v.callId); assert.equal(call.leadId, 'old');
    await [sara, omar, nour].find(row => row.uid === call.ringing[0]).ask('accept', { callId: v.callId });
    const lead = (await db.doc(`tenants/${A}/leads/old`).get()).data();
    assert.deepEqual([lead.stage, lead.pipelineId, lead.owner, lead.name], ['QUALIFIED', 'main', 'Hady', 'Karim']); assert.ok(lead.activities.some(item => item.id === 'x')); assert.ok(lead.activities.some(item => item.salesCallId === v.callId));
    const taker = [sara, omar, nour].find(row => row.uid === call.ringing[0]);
    await taker.ask('finish', { callId: v.callId }); await taker.ask('result', { callId: v.callId, skip: true });
  });
  await step('Nobody from another account can read, change or answer anything', async () => {
    const v = visitor(slug); await v.press();
    for (const path of [`salesDesks/${A}`, `salesDesks/${A}/calls/${v.callId}`, `salesDesks/${A}/reps/${sara.uid}`, `salesDesks/${A}/meetings/m1`]) await assert.rejects(getDoc(doc(rival.db, path)), /permission/i, path);
    for (const name of ['reps', 'calls', 'days', 'months']) await assert.rejects(getDocs(collection(rival.db, `salesDesks/${A}/${name}`)), /permission/i, name);
    for (const name of ['reps', 'calls']) await assert.rejects(getDocs(collectionGroup(rival.db, name)), /permission/i);
    await assert.rejects(getDocs(collection(clerk.db, `salesDesks/${A}/calls`)), /permission/i, 'a colleague without the permission');
    await refused(rival.ask('accept', { callId: v.callId }), 'gone');
    await refused(rival.ask('result', { callId: v.callId, skip: true }), 'gone');
    assert.equal((await getDocs(collection(sara.db, `salesDesks/${A}/calls`))).size > 0, true);
    // A salesperson's browser may report its status and nothing else.
    await assert.rejects(updateDoc(doc(sara.db, `salesDesks/${A}/reps/${sara.uid}`), { receiving: true, turn: 0 }), /permission/i);
    await assert.rejects(updateDoc(doc(sara.db, `salesDesks/${A}/reps/${omar.uid}`), { status: 'break', lastSeen: serverTimestamp() }), /permission/i);
    await assert.rejects(setDoc(doc(sara.db, `salesDesks/${A}/calls/${v.callId}`), { status: 'live' }, { merge: true }), /permission/i);
    await assert.rejects(deleteDoc(doc(sara.db, `salesDesks/${A}`)), /permission/i);
    await v.ask('leave');
  });
  await step('A visitor cannot follow or end somebody else’s call', async () => {
    const mine = visitor(slug), other = visitor(slug); await mine.press(); await other.press();
    await refused(mine.ask('leave', { callId: other.callId }), 'not-yours'); await refused(mine.ask('check', { callId: other.callId }), 'not-yours');
    await mine.ask('leave'); await other.ask('leave');
  });
  await step('Pressing again gives the same call back, and pressing many times is stopped', async () => {
    const v = visitor(slug); await v.press(); const first = v.callId;
    v.guest = key(); await v.press(); assert.equal(v.callId, first);
    for (let i = 0; i < 5; i++) { await v.ask('leave'); await v.press(); }
    await v.ask('leave');
    await refused(v.press(), 'too-many');
  });
  await step('A call back request reaches the CRM once, and needs a phone or email', async () => {
    const v = visitor(slug); v.deskId = A;
    await refused(v.ask('details', { visitor: { name: 'Laila' } }), 'contact');
    await refused(v.ask('details', { visitor: { email: 'not an email' } }), 'email');
    await v.ask('details', { visitor: { name: 'Laila', email: 'Laila@Example.com' }, message: 'After five please', source: { page: 'https://shop.example/prices', utm_source: 'instagram', secret: 'x' } });
    const [lead] = (await db.collection(`tenants/${A}/leads`).where('email', '==', 'laila@example.com').get()).docs.map(d => d.data());
    assert.equal(lead.stage, 'LEAD_CAPTURED'); assert.equal(lead.attribution.utm_source, 'instagram'); assert.equal(lead.attribution.secret, undefined);
    const call = await record(A, lead.salesCallId); assert.equal(call.callBack, 'open'); assert.equal(call.details.message, 'After five please');
  });
  /** Saves a record and runs what the live system runs on that change. */
  const change = async (collection, id, data) => {
    await db.doc(`tenants/${A}/${collection}/${id}`).set(data, { merge: true });
    const after = await db.doc(`tenants/${A}/${collection}/${id}`).get();
    await (collection === 'orders' ? linkOrderToSalesCall.run({ params: { tenantId: A, orderId: id }, data: { after } }) : linkBookingToSalesCall.run({ params: { tenantId: A, bookingId: id }, data: { after } }));
  };
  const talk = async visitorDetails => {
    const v = visitor(slug); await v.press({ visitor: visitorDetails });
    const call = await record(A, v.callId), rep = [sara, omar, nour].find(row => row.uid === call.ringing[0]);
    await rep.ask('accept', { callId: v.callId });
    return { v, rep, lead: async () => (await db.doc(`tenants/${A}/leads/${(await record(A, v.callId)).leadId}`).get()).data() };
  };
  await step('An offer and a payment link move the customer forward, never back', async () => {
    const { v, rep, lead } = await talk({ name: 'Heba', phone: '01055550001' });
    assert.equal((await lead()).stage, 'CONVERSATION');
    await rep.ask('shown', { callId: v.callId, what: 'offer', title: 'Starter' }); assert.equal((await lead()).stage, 'BOOKING_OFFERED');
    await rep.ask('shown', { callId: v.callId, what: 'sent', title: 'Starter' }); assert.equal((await lead()).stage, 'BOOKING');
    await rep.ask('shown', { callId: v.callId, what: 'offer', title: 'Bigger plan' }); assert.equal((await lead()).stage, 'BOOKING');
    await rep.ask('finish', { callId: v.callId }); await rep.ask('result', { callId: v.callId, skip: true });
    await refused(rep.ask('shown', { callId: v.callId, what: 'offer', title: 'Late' }), 'gone');
    // Heba pays an hour later with the same number written another way.
    await change('orders', 'heba-1', { status: 'Pending', customerEmail: 'heba@example.com', customerPhone: '+20 105 555 0001', total: 1500, currency: 'EGP', productName: 'Starter', createdAt: new Date().toISOString() });
    assert.deepEqual([(await record(A, v.callId)).payment.status, (await record(A, v.callId)).result], ['Pending', undefined]);
    await change('orders', 'heba-1', { status: 'Paid' }); await change('orders', 'heba-1', { status: 'Paid' });
    const call = await record(A, v.callId), customer = await lead();
    assert.deepEqual(call.payment, { amount: 1500, currency: 'EGP', status: 'Paid', name: 'Starter' });
    assert.equal(call.result.outcome, 'won'); assert.equal(call.result.value, 1500);
    assert.equal(customer.stage, 'PAYMENT_COMPLETED'); assert.equal(customer.value, 1500);
    assert.equal(customer.activities.filter(item => item.type === 'payment').length, 1);
    await change('orders', 'heba-1', { status: 'Refunded' }); assert.equal((await record(A, v.callId)).payment.status, 'Refunded');
  });
  await step('Someone who pays with other details is still linked, but only from the browser that made the call', async () => {
    const { v, rep } = await talk({ name: 'No contact' });
    await rep.ask('finish', { callId: v.callId }); await rep.ask('result', { callId: v.callId, skip: true });
    await change('orders', 'other-1', { status: 'Paid', customerEmail: 'someone@example.com', total: 700, currency: 'EGP', productName: 'Course', createdAt: new Date().toISOString() });
    assert.equal((await record(A, v.callId)).payment, undefined);
    await visitor(slug).ask('bought', { deskId: A, callId: v.callId, kind: 'order', id: 'other-1' });
    assert.equal((await record(A, v.callId)).payment, undefined);
    await v.ask('bought', { kind: 'order', id: 'other-1' });
    const call = await record(A, v.callId); assert.equal(call.payment.amount, 700); assert.ok(call.leadId);
  });
  await step('A booking after a missed call closes the call back', async () => {
    const v = visitor(slug); v.deskId = A;
    await v.ask('details', { visitor: { name: 'Dina', phone: '01055550009' }, message: '' });
    const [doc] = (await desk(A).collection('calls').where('contactKeys', 'array-contains', '201055550009').get()).docs;
    await change('bookings', 'book-1', { status: 'Confirmed', name: 'Dina', email: 'dina@example.com', whatsapp: '01055550009', start: '2026-12-28T10:00:00.000Z', serviceName: 'Intro call' });
    const call = await record(A, doc.id); assert.equal(call.callBack, 'done'); assert.equal(call.booking.name, 'Intro call'); assert.equal(call.booking.status, 'Booked');
    await change('bookings', 'book-1', { status: 'Canceled' }); assert.equal((await record(A, doc.id)).booking.status, 'Canceled');
    // An order in an account without a desk does nothing.
    assert.equal(await linkOrderToSalesCall.run({ params: { tenantId: `none-${run}`, orderId: 'x' }, data: { after: { data: () => ({ status: 'Paid', customerEmail: 'a@b.co' }) } } }), '');
  });
  await step('Taking someone off calls, going on a break and the salesperson limit all work', async () => {
    await refused(sara.ask('saveRep', { uid: omar.uid, receiving: false }), 'permission-denied');
    await owner.ask('saveRep', { uid: omar.uid, receiving: false }); await nour.status('break');
    const v = visitor(slug); await v.press(); assert.deepEqual((await record(A, v.callId)).ringing, [sara.uid]); await v.ask('leave');
    await desk(A).collection('state').doc('limits').set({ reps: 2 }); forgetLimits();
    await owner.ask('saveRep', { uid: nour.uid, receiving: false }); await owner.ask('saveRep', { uid: owner.uid, receiving: true });
    await refused(owner.ask('saveRep', { uid: omar.uid, receiving: true }), 'rep-limit');
    await desk(A).collection('state').doc('limits').delete(); forgetLimits();
  });
  await step('Someone added to the account’s team is in the sales team at once, and leaves it when they are removed', async () => {
    const owner = await person('boss'), team = db.collection(`settings/team_${owner.tenantId}/members`), reps = async () => Object.fromEntries((await desk(owner.tenantId).collection('reps').get()).docs.map(row => [row.id, row.data()]));
    await desk(owner.tenantId).collection('state').doc('limits').set({ reps: 2 });
    const add = (id, row) => team.doc(id).set({ id, authUid: id, name: id, email: `${id}@example.com`, active: true, tenantId: owner.tenantId, ...row });
    const seller = await person('seller', owner.tenantId, { member: members });
    await Promise.all([add('helper', { role: 'Support', permissions: ['*'] }), add('writer', { role: 'Editor', permissions: ['ai-sales-agent'] }), add('locked', { role: 'Sales', permissions: ['crm'] }), add('left', { ...members, active: false })]);
    const joined = await owner.ask('join', { name: 'Boss' }), first = await reps();
    assert.deepEqual(Object.keys(first).sort(), [owner.uid, seller.uid, 'helper'].sort()); assert.deepEqual(joined.closed, ['locked']);
    assert.deepEqual([first[seller.uid].fresh, first[seller.uid].status, first[seller.uid].receiving, first[owner.uid].fresh], [true, 'offline', true, undefined]);
    assert.equal(joined.full, false, 'people who never signed in take no place from those who do');
    // The manager can decide before the first sign-in, and the person takes calls after it.
    await owner.ask('saveRep', { uid: 'helper', receiving: false }); await seller.clock();
    const { [seller.uid]: mine } = await reps(); assert.deepEqual([mine.fresh, mine.status, mine.receiving, mine.name], [false, 'available', true, 'seller']);
    const guest = visitor(await slugOf(owner.tenantId)); await guest.press({ visitor: { name: 'Mona' } });
    assert.deepEqual((await record(owner.tenantId, guest.callId)).ringing, [seller.uid]); await guest.ask('leave');
    assert.deepEqual((await seller.ask('join', { name: 'seller' })).closed, [], 'only a manager reads who has no access');
    // Removed from the team, and added again.
    await team.doc('helper').delete(); await team.doc(seller.uid).update({ active: false }); await owner.ask('join', { name: 'Boss' });
    const later = await reps(); assert.equal('helper' in later, false); assert.deepEqual([later[seller.uid].gone, later[seller.uid].status], [true, 'offline']);
    await team.doc(seller.uid).update({ active: true }); await owner.ask('join', { name: 'Boss' }); assert.equal((await reps())[seller.uid].gone, false);
  });

  await step('Settings are checked before they are saved, and an old address keeps working', async () => {
    for (const [settings, reason] of [[{ slug: 'a' }, 'slug'], [{ ringSeconds: 5 }, 'ringSeconds'], [{ logoUrl: 'javascript:alert(1)' }, 'logo'], [{ tenantId: B }, 'settings'],
      [{ fallbacks: [{ kind: 'video', on: true, url: '' }, { kind: 'booking', on: false }, { kind: 'details', on: true }] }, 'video'], [{ items: [{ id: 'one', kind: 'pdf', title: 'Prices', url: 'http://x.example' }] }, 'link']]) await refused(owner.ask('saveSettings', { settings }), reason);
    await refused(sara.ask('saveSettings', { settings: { live: false } }), 'permission-denied');
    await owner.ask('saveSettings', { settings: { slug: `talk-${run}`, headline: 'Talk to us' } });
    assert.equal((await visitor(slug).ask('open')).desk.headline, 'Talk to us'); assert.equal((await visitor(`talk-${run}`).ask('open')).desk.headline, 'Talk to us');
  });
  await step('The daily numbers add up', async () => {
    const [day] = (await desk(A).collection('days').get()).docs.map(d => d.data());
    const calls = (await desk(A).collection('calls').get()).docs.map(d => d.data());
    assert.equal(day.answered, calls.filter(call => call.answeredAt).length);
    assert.equal(day.missed, calls.filter(call => call.status === 'missed' && call.reason !== 'closed').length);
    assert.equal(day.presses, calls.filter(call => call.reason !== 'closed').length);
  });
  await step('Switching the tool off closes the visitor page and the desk', async () => {
    await db.doc('settings/platformTools').set({ tools: { 'ai-sales-agent': { enabled: false, status: 'Disabled' } }, revision: 2 });
    await refused(visitor(slug).ask('open'), 'no-desk'); await refused(owner.ask('join'), 'failed-precondition');
  });
} finally {
  if (before) await db.doc('settings/platformTools').set(before); else await db.doc('settings/platformTools').delete();
  await Promise.all(apps.map(deleteApp));
}
console.log(`${passed} call engine checks passed${process.exitCode ? ', with failures' : ', 0 failed'}`);
process.exit(process.exitCode ?? 0);
