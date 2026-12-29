// Run with Auth + Firestore emulators only (project demo-gos-user-dashboard). Never points at a live project.
// Two White Label admins side by side: who gets the AI Sales Agent, how much, at what price, and nothing crossing over.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../functions/package.json', import.meta.url));
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Start the Auth and Firestore emulators before running this test.');
process.env.GCLOUD_PROJECT = 'demo-gos-user-dashboard';
const { salesDesk, publicSalesCall, salesControl } = await import('../functions/index.js');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const db = getFirestore(), run = crypto.randomUUID().slice(0, 8);
const key = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), byte => byte.toString(16).padStart(2, '0')).join('');
let passed = 0;
async function step(title, action) {
  try { await action(); passed++; console.log(`ok   ${title}`); } catch (error) { console.log(`FAIL ${title}\n     ${error.message}\n${error.stack?.split('\n').slice(1, 4).join('\n')}`); process.exitCode = 1; }
}
async function refused(action, reason) {
  try { await action; } catch (error) { assert.equal(error.details?.reason ?? error.code, reason, error.message); return; }
  assert.fail(`expected a refusal: ${reason}`);
}
async function person(name, profile = {}, scope) {
  const uid = `${name}-${run}`, tenantId = scope ?? `workspace-${uid}`, email = `${uid}@example.com`, auth = { uid, token: { email } };
  await db.doc(`users/${uid}`).set({ name, email, role: 'USER', status: 'Active', tenantId, ...profile });
  if (scope) await db.doc(`settings/team_${scope}/members/${uid}`).set({ id: uid, authUid: uid, name, email, active: true, tenantId, role: 'Sales', permissions: ['ai-sales-agent'] });
  else await db.doc(`tenants/${tenantId}`).set({ name: `${name} business ${run}`, ownerId: uid });
  const desk = db.doc(`salesDesks/${tenantId}`);
  return {
    uid, tenantId, desk, ask: (operation, data = {}) => salesDesk.run({ data: { operation, ...data }, auth }), control: (operation = 'list', data = {}) => salesControl.run({ data: { operation, ...data }, auth }),
    async ready() { await this.ask('join', { name }); await desk.collection('reps').doc(uid).set({ status: 'available', lastSeen: Timestamp.now() }, { merge: true }); },
  };
}
let address = 0;
async function call(account, { seconds = 0, video = 'connected' } = {}, rep = account) {
  const ids = { device: key(), guest: key() }, ip = `10.9.${run.charCodeAt(0)}.${++address}`, slug = `~${account.tenantId}`;
  const visit = (operation, data = {}) => publicSalesCall.run({ data: { operation, slug, ...ids, deskId: account.tenantId, ...data }, rawRequest: { ip } });
  const opened = await visit('open'), started = await visit('start', { visitor: { name: 'Mona Secret', phone: '01012345678' } }), record = account.desk.collection('calls').doc(started.callId || 'none');
  if (seconds) {
    await rep.ask('accept', { callId: started.callId });
    await rep.ask('video', { callId: started.callId, outcome: video });
    await record.update({ answeredAt: Timestamp.fromMillis(Date.now() - seconds * 1000) });
    await rep.ask('finish', { callId: started.callId });
    await rep.ask('result', { callId: started.callId, skip: true });
  }
  return { ...started, opened, visit, read: async () => (await record.get()).data() };
}

const touched = ['settings/platformTools', 'salesDeskAdmins/platform', 'salesDeskAdmins/google', 'communicationRates/sales_call', 'salesDeskAdmins/none'], before = await Promise.all(touched.map(async path => [path, (await db.doc(path).get()).data()]));
await Promise.all(touched.map(path => db.doc(path).delete()));
await db.doc('settings/platformTools').set({ tools: { 'crm-pipeline': { enabled: true, status: 'Active', settings: { seats: 4 } } }, revision: 7 });
try {
  const boss = await person('boss', { role: 'SUPER_ADMIN' }), north = await person('north', { role: 'ADMIN' }), south = await person('south', { role: 'ADMIN' });
  const cairo = await person('cairo', { supportParentId: north.uid }), giza = await person('giza', { supportParentId: north.uid }), luxor = await person('luxor', { supportParentId: south.uid });
  const direct = await person('direct'), bossClient = await person('bossclient', { supportParentId: boss.uid }), sara = await person('sara', { createdBy: 'someone' }, cairo.tenantId);
  const rowOf = (view, id) => view.rows.find(row => row.id === id), works = account => account.ask('join').then(() => true, () => false);
  const all = () => Promise.all([cairo, giza, luxor, direct, bossClient].map(works));

  await step('Nobody has it until the platform turns it on, and the other tools are left as they were', async () => {
    const view = await boss.control();
    assert.equal(view.on, false); assert.ok(rowOf(view, north.uid)); assert.ok(rowOf(view, south.uid)); assert.ok(rowOf(view, 'none')); assert.equal(rowOf(view, cairo.uid), undefined);
    assert.deepEqual(await all(), [false, false, false, false, false]);
    assert.equal((await north.control()).allowed, false);
  });
  await step('The platform can start with one admin only', async () => {
    const view = await boss.control('save', { on: true, everyone: false, row: { id: north.uid, on: true } });
    assert.equal(view.on, true); assert.equal(view.everyone, false); assert.equal(rowOf(view, north.uid).on, true); assert.equal(rowOf(view, south.uid).on, false);
    await south.control('save', { on: true });
    assert.equal((await south.control()).allowed, false); assert.equal((await north.control()).allowed, true);
    assert.deepEqual(await all(), [false, false, false, false, false], 'the chosen admin has not turned it on yet');
    await north.control('save', { on: true });
    assert.deepEqual(await all(), [true, true, false, false, false]);
    const saved = (await db.doc('settings/platformTools').get()).data();
    assert.deepEqual(saved.tools['crm-pipeline'], { enabled: true, status: 'Active', settings: { seats: 4 } }); assert.equal(saved.revision, 8); assert.equal(saved.tools['ai-sales-agent'].enforcedBySuperAdmin, false);
  });
  await step('Then everyone, including accounts with no admin and the super admin’s own', async () => {
    await boss.control('save', { everyone: true });
    assert.deepEqual(await all(), [true, true, true, true, true]);
  });
  await step('An admin turns it off for one account, or picks accounts one by one', async () => {
    await north.control('save', { row: { id: giza.tenantId, on: false } });
    assert.deepEqual(await all(), [true, false, true, true, true]);
    await refused(publicSalesCall.run({ data: { operation: 'open', slug: `~${giza.tenantId}` } }), 'no-desk');
    await north.control('save', { everyone: false }); assert.equal(await works(cairo), false);
    await north.control('save', { row: { id: cairo.tenantId, on: true } }); assert.deepEqual([await works(cairo), await works(giza)], [true, false]);
    // Turning everything off and on again keeps the choices, at both levels.
    await north.control('save', { on: false }); assert.equal(await works(cairo), false);
    const back = await north.control('save', { on: true }); assert.equal(back.everyone, false); assert.deepEqual([await works(cairo), await works(giza)], [true, false]);
    await boss.control('save', { everyone: false, row: { id: north.uid, on: true } }); await boss.control('save', { on: false });
    const again = await boss.control('save', { on: true }); assert.equal(again.everyone, false); assert.equal(rowOf(again, north.uid).on, true); assert.equal(rowOf(again, south.uid).on, false);
    await boss.control('save', { everyone: true });
    await north.control('save', { everyone: true, row: { id: giza.tenantId, on: true } });
  });
  await step('Admins see and change only their own accounts, and only the platform sets the price', async () => {
    const [mine, theirs] = [await north.control(), await south.control()];
    assert.deepEqual(mine.rows.map(row => row.id).sort(), [cairo.tenantId, giza.tenantId].sort()); assert.deepEqual(theirs.rows.map(row => row.id), [luxor.tenantId]);
    await refused(south.control('save', { row: { id: cairo.tenantId, on: false } }), 'not-allowed'); await refused(south.control('save', { row: { id: direct.tenantId, minutes: 5 } }), 'not-allowed');
    await refused(south.control('save', { price: 0 }), 'not-allowed'); await refused(south.control('save', { longestCall: 60 }), 'not-allowed');
    await refused(cairo.control(), 'not-allowed'); await refused(sara.control(), 'not-allowed');
    await db.doc(`settings/adminUserPermissions/users/${south.uid}`).set({ permissions: ['dashboard'] }); await refused(south.control(), 'not-allowed');
    await db.doc(`settings/adminUserPermissions/users/${south.uid}`).delete();
    await refused(boss.control('save', { row: { id: north.uid, minutes: 1.5 } }), 'minutes'); await refused(boss.control('save', { price: -1 }), 'price');
  });
  await step('The lower limit counts: salespeople', async () => {
    await boss.control('save', { row: { id: north.uid, reps: 1 } });
    await north.control('save', { row: { id: cairo.tenantId, reps: 5 } });
    assert.deepEqual((await north.control()).caps, { reps: 1, minutes: null });
    assert.equal((await sara.ask('join')).full, true); await refused(cairo.ask('saveRep', { uid: sara.uid, receiving: true }), 'rep-limit');
    await boss.control('save', { row: { id: north.uid, reps: null } });
    const answer = await sara.ask('join'); assert.equal(answer.full, false); assert.equal(answer.usage.reps, 5);
    await cairo.ask('saveRep', { uid: sara.uid, receiving: true });
  });
  await step('Calls live now: the platform and the account’s own admin see them, without the visitor’s name', async () => {
    await cairo.ready(); await luxor.ready();
    const open = await call(cairo); await cairo.ask('accept', { callId: open.callId });
    const [platform, mine, theirs] = [await boss.control(), await north.control(), await south.control()];
    assert.equal(platform.live.filter(row => row.account === `cairo business ${run}`).length, 1); assert.equal(mine.live.length, 1); assert.equal(mine.live[0].rep, 'cairo'); assert.equal(theirs.live.length, 0);
    assert.ok(!JSON.stringify([platform, mine]).includes('Mona'));
    // The visitor closed the page and nobody has opened the account since.
    const record = db.doc(`salesDesks/${cairo.tenantId}/calls/${open.callId}`), { visitorSeen } = (await record.get()).data();
    await record.update({ visitorSeen: new Date(Date.now() - 300_000) }); assert.equal((await north.control()).live.length, 0, 'a visitor who left is not on a call'); await record.update({ visitorSeen });
    await cairo.ask('finish', { callId: open.callId }); await cairo.ask('result', { callId: open.callId, skip: true });
  });
  await step('No price, no charge. With a price, a call is charged once, by the started minute', async () => {
    await call(cairo, { seconds: 61 }); const entries = db.collection('communicationLedger').where('business_id', '==', cairo.tenantId);
    assert.equal((await entries.get()).size, 0);
    assert.equal((await boss.control('save', { price: 0.05 })).price, 0.05);
    assert.equal((await cairo.ask('join')).usage.stop, 'wallet'); const none = await call(cairo); assert.equal(none.opened.state, 'away'); assert.equal(none.reason, 'closed');
    await db.doc(`communicationWallets/${cairo.uid}`).set({ id: cairo.uid, ownerId: cairo.uid, role: 'USER', providerId: north.uid, currency: 'EUR', balance: 1, held: 0, lifetimeSpent: 0 });
    const paid = await call(cairo, { seconds: 61 }), saved = await paid.read();
    assert.deepEqual(saved.charge, { minutes: 2, amount: 0.1, currency: 'EUR' });
    await cairo.ask('finish', { callId: paid.callId });
    const [entry, ...rest] = (await entries.get()).docs.map(doc => doc.data()); assert.equal(rest.length, 0);
    assert.equal(entry.amount, -0.1); assert.equal(entry.wallet_id, cairo.uid); assert.equal(entry.tenant_id, north.uid); assert.equal(entry.quantity, 2); assert.equal(entry.message_id, paid.callId);
    assert.equal((await db.doc(`communicationWallets/${cairo.uid}`).get()).data().balance, 0.9);
    await call(cairo, { seconds: 61, video: 'blocked' }); assert.equal((await entries.get()).size, 1, 'a call whose video never connected is free');
    assert.equal((await call(luxor)).opened.state, 'away', 'the other admin’s account has its own, empty wallet');
    await boss.control('save', { price: 0 });
  });
  await step('Minutes stop at the monthly limit, and the next month starts again', async () => {
    const view = await boss.control(); assert.ok(rowOf(view, north.uid).used >= 3); assert.equal(rowOf(view, south.uid).used, 0);
    await north.control('save', { row: { id: cairo.tenantId, minutes: 2 } });
    assert.equal((await cairo.ask('join')).usage.stop, 'minutes'); assert.equal((await call(cairo)).opened.state, 'away'); assert.equal((await call(luxor)).opened.state, 'free');
    const [month] = (await cairo.desk.collection('months').get()).docs; await cairo.desk.collection('months').doc('2020-01').set(month.data()); await month.ref.delete();
    assert.equal((await cairo.ask('join')).usage.stop, ''); await cairo.ready();
    await north.control('save', { row: { id: cairo.tenantId, minutes: null } });
  });
  await step('The longest call is set for the whole platform', async () => {
    await boss.control('save', { longestCall: 10 });
    const open = await call(cairo), saved = await open.read(); assert.equal(Math.round((saved.expiresAt.toMillis() - saved.createdAt.toMillis()) / 60_000), 11);
    // The time starts when somebody answers, however long the visitor waited, and with a number that another server saved a second ago.
    await db.doc('salesDeskAdmins/platform').set({ longestCall: 7 }, { merge: true }); await cairo.ready(); await cairo.ask('accept', { callId: open.callId });
    const live = await open.read(); assert.equal(live.status, 'live'); assert.equal(live.expiresAt.toMillis() - live.answeredAt.toMillis(), 7 * 60_000);
    assert.equal((await db.doc(`salesCalls/${open.callId}`).get()).data().expiresAt.toMillis(), live.expiresAt.toMillis(), 'the visitor’s page has the same end');
    await cairo.ask('finish', { callId: open.callId }); await cairo.ask('result', { callId: open.callId, skip: true }); await cairo.ready();
  });
  await step('Nobody has the AI until the platform opens it for an admin, and that admin for an account', async () => {
    const stops = async () => Promise.all([cairo, giza, luxor, direct, bossClient].map(async account => (await account.ask('join')).usage.ai.stop));
    await boss.control('save', { row: { id: north.uid, on: true } });
    let view = await boss.control(); assert.ok(view.rows.every(row => row.ai === false)); assert.deepEqual(await stops(), ['closed', 'closed', 'closed', 'closed', 'closed']);
    let mine = await north.control(); assert.equal(mine.ai.open, false); assert.ok(mine.rows.every(row => row.ai === false));
    await refused(north.control('save', { row: { id: cairo.tenantId, ai: true } }), 'ai-closed'); await refused(cairo.control('save', { row: { id: cairo.tenantId, ai: true } }), 'not-allowed');
    await refused(boss.control('save', { row: { id: north.uid, ai: 'yes' } }), 'reload');
    // Every paid use says no before a word goes to the AI company.
    const { callId } = await call(cairo, { seconds: 61 });
    await db.doc('salesDeskAdmins/google').set({ key: 'no-test-may-use-this-key', ending: '-key' });
    await cairo.desk.set({ items: [{ id: 'prices', kind: 'pdf', title: 'Prices', url: 'https://files.example.com/prices.pdf' }] }, { merge: true });
    await refused(cairo.ask('draftAnswers'), 'ai-closed'); await refused(cairo.ask('itemText', { act: 'read', item: 'prices' }), 'ai-closed'); await refused(cairo.ask('tryAgent', { act: 'join', offer: `v=0\r\n${'a=x\r\n'.repeat(20)}`, agent: {} }), 'ai-closed');
    await cairo.desk.collection('calls').doc(callId).set({ visitor: { email: 'mona@example.com' } }, { merge: true });
    const letter = await cairo.ask('followUp', { act: 'draft', callId }); assert.deepEqual([letter.ai, letter.subject, letter.body], [false, '', ''], 'the email starts empty');
    // The first switch alone opens nothing for the admin's accounts, only for the admin's own workspace.
    view = await boss.control('save', { row: { id: north.uid, ai: true } }); assert.equal(rowOf(view, north.uid).ai, true); assert.equal(rowOf(view, south.uid).ai, false);
    assert.deepEqual(await stops(), ['closed', 'closed', 'closed', 'closed', 'closed']);
    await db.doc(`salesDesks/${north.tenantId}`).set({ adminId: north.uid }, { merge: true }); const { aiOpen } = await import('../functions/sales-desk-ai-access.js'); assert.equal(await aiOpen(db, north.tenantId), true);
    mine = await north.control('save', { row: { id: cairo.tenantId, ai: true } }); assert.equal(mine.ai.open, true); assert.equal(rowOf(mine, cairo.tenantId).ai, true); assert.equal(rowOf(mine, giza.tenantId).ai, false);
    const [first, ...others] = await stops(); assert.notEqual(first, 'closed'); assert.deepEqual(others, ['closed', 'closed', 'closed', 'closed']);
    await refused(south.control('save', { row: { id: cairo.tenantId, ai: false } }), 'not-allowed'); await refused(giza.ask('draftAnswers'), 'ai-closed');
    // Accounts with no admin, and those right under the super admin, need the first switch only.
    await boss.control('save', { row: { id: 'none', ai: true } }); await boss.control('save', { row: { id: boss.uid, ai: true } }); assert.deepEqual((await stops()).map(stop => stop === 'closed'), [false, true, true, false, false]);
    await boss.control('save', { view: 'admin', row: { id: bossClient.tenantId, ai: false } }); assert.equal((await stops())[4], 'closed');
    // Closed above: closed below at once. The admin's own choice is still there when it opens again.
    await boss.control('save', { row: { id: north.uid, ai: false } }); assert.equal((await stops())[0], 'closed'); await refused(cairo.ask('draftAnswers'), 'ai-closed');
    await north.control('save', { row: { id: cairo.tenantId, reps: 5 } });
    await boss.control('save', { row: { id: north.uid, ai: true } }); assert.notEqual((await stops())[0], 'closed');
    await north.control('save', { row: { id: cairo.tenantId, ai: false } }); assert.equal((await stops())[0], 'closed');
  });
  await step('Switched off during a call: that call can be finished and written up, and no new one starts', async () => {
    await cairo.ready(); const open = await call(cairo); await cairo.ask('accept', { callId: open.callId });
    await north.control('save', { on: false });
    await refused(open.visit('open'), 'no-desk'); await refused(cairo.ask('join'), 'failed-precondition');
    assert.equal((await open.visit('check', { callId: open.callId })).status, 'open');
    await cairo.ask('finish', { callId: open.callId }); await cairo.ask('result', { callId: open.callId, result: { outcome: 'won', value: 200 } });
    assert.equal((await open.read()).result.value, 200);
  });
  await step('Every change is written down with who made it', async () => {
    const saved = (await db.collection('userManagementAudit').where('actorId', '==', north.uid).get()).docs.map(doc => doc.data());
    assert.ok(saved.length >= 6); assert.ok(saved.every(row => row.type === 'sales-agent.changed')); assert.ok(saved.some(row => row.change.on === false));
  });
} finally {
  await Promise.all(before.map(([path, data]) => (data ? db.doc(path).set(data) : db.doc(path).delete())));
}
console.log(`${passed} control checks passed${process.exitCode ? ', with failures' : ', 0 failed'}`);
process.exit(process.exitCode ?? 0);
