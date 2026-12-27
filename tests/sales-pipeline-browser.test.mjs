// The sales pipeline in real Chrome windows: the CRM's own customers, put there by the real server code, moved by hand and by a call.
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { collection, connectFirestoreEmulator, doc, getDocs, getFirestore, limit, orderBy, query, setLogLevel, updateDoc, where } from 'firebase/firestore';
import { db, eventually, person, startDashboard, step, switchTool, total } from './sales-desk-fixture.mjs';
import { syncCrm } from '../functions/sales-desk-crm.js';

await switchTool();
const sara = await person('Sara'), omar = await person('Omar', { scope: sara.tenantId }), lina = await person('Lina', { scope: sara.tenantId, member: { permissions: ['ai-sales-agent', 'contacts'] } });
const viewer = await person('Vera', { scope: sara.tenantId, member: { role: 'Viewer', permissions: ['crm'] } }), seller = await person('Kim', { scope: sara.tenantId, member: { permissions: ['crm'] } }), gone = await person('Gina', { scope: sara.tenantId, member: { active: false, permissions: ['crm'] } }), stranger = await person('Stan');
await sara.ask('join', { name: 'Sara' });
const root = db.doc(`tenants/${sara.tenantId}`), desk = db.doc(`salesDesks/${sara.tenantId}`), settings = { countryCode: '20', currency: 'EGP' }, now = Date.now();
/** A finished call and what it did in the CRM. */
async function called(minutesAgo, call, details) {
  const at = now - minutesAgo * 60_000, ref = desk.collection('calls').doc(), row = { status: 'ended', reason: 'rep', source: {}, ringing: [], tried: [], repUid: '', repName: '', leadId: '', ...call };
  await ref.set({ ...row, createdAt: new Date(at), endedAt: new Date(at + 60_000) });
  return syncCrm(db, sara.tenantId, settings, { ...row, id: ref.id }, at, { event: { type: 'end', title: 'Sales call', detail: '' }, ...details });
}
// This customer was in the CRM before, in another pipeline.
await root.collection('leads').doc('old').set({ id: 'old', name: 'Old Customer', phone: '01000000009', email: '', pipelineId: 'main', stage: 'QUALIFIED', lifecycleStage: 'QUALIFIED', createdAt: new Date(now).toISOString(), lastActivity: new Date(now).toISOString() });
const rep = { uid: sara.uid, name: 'Sara' }, by = { repUid: sara.uid, repName: 'Sara', answeredAt: new Date(now) };
const mona = await called(50, { ...by, visitor: { name: 'Mona Adel', phone: '01000000001' }, source: { title: 'Pricing', utm_source: 'facebook', utm_campaign: 'Winter' }, waitSeconds: 12, seconds: 270, shown: { sent: 'Excel course' } }, { stage: 'BOOKING', rep });
await called(40, { ...by, visitor: { name: 'Ali Samir', phone: '01000000002' }, seconds: 300, result: { outcome: 'won', value: 900, note: '', lostReason: '', nextStep: '', nextAt: '' }, payment: { amount: 900, currency: 'EGP', status: 'Paid', name: 'Excel course' } }, { stage: 'PAYMENT_COMPLETED', value: 900, rep });
await called(30, { agent: true, agentName: 'Nour', visitor: { name: 'Karim Said', phone: '01000000003' }, aiSeconds: 95, result: { outcome: 'follow-up', value: 0, note: '', lostReason: '', nextStep: 'Send a group price', nextAt: '' } }, { stage: 'FOLLOW_UP_NEEDED', extra: { nextFollowUp: 'Send a group price' } });
await called(20, { ...by, visitor: { name: 'Hoda', phone: '01000000004' }, seconds: 60, result: { outcome: 'lost', value: 0, note: '', lostReason: 'Price', nextStep: '', nextAt: '' } }, { stage: 'CLOSED_LOST', rep, extra: { lostReason: 'Price' } });
await called(10, { ...by, visitor: { name: 'Old Customer', phone: '01000000009' }, seconds: 60 }, { stage: 'BOOKING', rep });

const site = await startDashboard('sales-pipeline-test', { people: { sara, omar, lina }, owner: sara }), { open, shot } = site, board = '/dashboard/ai-sales-agent?tab=pipeline';
const column = (page, name) => page.getByRole('region', { name, exact: true }), stageOf = async id => { const lead = (await root.collection('leads').doc(id).get()).data(); return [lead.stage, lead.lifecycleStage]; };
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

try {
  let page;
  await step('each customer from a call is in the stage of their sale, with what happened', async () => {
    page = await open(`${board}&as=sara`);
    const sent = column(page, 'Payment / Booking Sent'); await sent.getByRole('link', { name: 'Mona Adel' }).waitFor();
    assert.equal(await page.getByRole('region').count() >= 9, true);
    for (const text of ['Sara', 'Excel course', 'Waited 0:12 · Talked 4:30', 'Pricing · facebook · Winter', 'No result yet']) await sent.getByText(text, { exact: true }).waitFor();
    const won = column(page, 'Won'); await won.getByText('Paid', { exact: true }).waitFor(); assert.equal(await won.getByText('900 EGP').count(), 2, 'the customer and the total of the stage');
    const later = column(page, 'Follow-up'); await later.getByText('Nour (AI)').waitFor(); await later.getByText('Send a group price').waitFor();
    await column(page, 'Lost / No Answer').getByText('Not interested · Price').waitFor();
    assert.equal(await page.getByText('Old Customer').count(), 0, 'a customer of before stays in their own pipeline'); assert.deepEqual(await stageOf('old'), ['QUALIFIED', 'QUALIFIED']);
    await shot(page, 'p1-pipeline-en');
  });

  await step('a customer is moved with the list, and by dragging, and the CRM has it at once', async () => {
    await page.getByLabel('Stage of Mona Adel').selectOption({ label: 'Qualified' });
    await column(page, 'Qualified').getByRole('link', { name: 'Mona Adel' }).waitFor(); await eventually(async () => (await stageOf(mona)).join() === 'QUALIFIED,QUALIFIED', 'the move in the CRM');
    await page.getByRole('listitem').filter({ hasText: 'Mona Adel' }).dragTo(column(page, 'Offer Presented'));
    await column(page, 'Offer Presented').getByRole('link', { name: 'Mona Adel' }).waitFor(); await eventually(async () => (await stageOf(mona)).join() === 'BOOKING_OFFERED,BOOKING_OFFERED', 'the drag in the CRM');
  });

  await step('a stage renamed in the CRM keeps its new name, and a move from elsewhere shows by itself', async () => {
    const pipeline = root.collection('pipelines').doc('ai-sales'), { stages } = (await pipeline.get()).data();
    await pipeline.set({ stages: stages.map(stage => (stage.id === 'QUALIFIED' ? { ...stage, label: 'Hot customers' } : stage)) }, { merge: true });
    await root.collection('leads').doc(mona).set({ stage: 'QUALIFIED', lifecycleStage: 'QUALIFIED' }, { merge: true });
    await column(page, 'Hot customers').getByRole('link', { name: 'Mona Adel' }).waitFor(); await pipeline.set({ stages }, { merge: true }); await column(page, 'Qualified').waitFor(); await page.context().close();
  });

  await step('only people who may see customers get the pipeline, and only those who may change the CRM move them', async () => {
    const other = await open(`${board}&as=omar`); await other.getByRole('button', { name: 'Calls', exact: true }).waitFor(); assert.equal(await other.getByRole('button', { name: 'Pipeline', exact: true }).count(), 0); await other.context().close();
    const reader = await open(`${board}&as=lina`); await column(reader, 'Qualified').getByRole('link', { name: 'Mona Adel' }).waitFor(); assert.equal(await reader.getByLabel('Stage of Mona Adel').count(), 0); assert.equal(await reader.locator('.sdk-pipe li[draggable=true]').count(), 0); await reader.context().close();
  });

  await step('the database itself lets in the same people, and nobody from another account', async () => {
    setLogLevel('silent');
    // As on the live site, where people added to a team have no profile of their own.
    await Promise.all([omar, gone].map(one => db.doc(`users/${one.uid}`).delete()));
    const app = initializeApp({ apiKey: 'fake-api-key', projectId: 'demo-gos-user-dashboard' }), auth = getAuth(app), client = getFirestore(app), [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
    connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true }); connectFirestoreEmulator(client, host, Number(port));
    const may = action => action().then(() => true, error => { assert.equal(error.code, 'permission-denied'); return false; });
    // The account's general rule lets every one of its people read customers. The page itself hides them from people without that permission, such as Omar.
    for (const [who, reads, moves] of [[sara, true, true], [seller, true, true], [lina, true, false], [viewer, true, false], [omar, true, false], [gone, false, false], [stranger, false, false]]) {
      await signInWithEmailAndPassword(auth, who.email, 'test-password-123'); const leads = collection(client, 'tenants', sara.tenantId, 'leads');
      assert.equal(await may(() => getDocs(query(leads, where('pipelineId', '==', 'ai-sales'), orderBy('lastActivity', 'desc'), limit(300)))), reads, `${who.name} reads`);
      assert.equal(await may(() => updateDoc(doc(leads, mona), { stage: 'QUALIFIED', lifecycleStage: 'QUALIFIED', lastActivity: new Date().toISOString(), updatedAt: new Date().toISOString() })), moves, `${who.name} moves`);
    }
  });

  await step('Arabic, Dutch, German, a phone and the dark theme', async () => {
    for (const [lang, stage, phone, dark] of [['ar', 'مهتم ومناسب', false, false], ['ar', 'مهتم ومناسب', true, false], ['de', 'Qualifiziert', false, false], ['nl', 'Gekwalificeerd', true, false], ['en', 'Qualified', false, true]]) {
      const look = await open(`${board}&as=sara&lang=${lang}`, { phone }); await look.locator('#root>div').waitFor(); if (dark) await look.evaluate(() => { document.documentElement.classList.add('dark'); document.querySelector('#root>div').style.background = '#0E0D22'; });
      await column(look, stage).getByRole('link', { name: 'Mona Adel' }).waitFor(); assert.equal(await fits(look), true, `${lang} fits`);
      if (phone) await column(look, stage).scrollIntoViewIfNeeded();
      await shot(look, `p2-${lang}${phone ? '-phone' : ''}${dark ? '-dark' : ''}`); await look.context().close();
    }
  });

  assert.deepEqual(site.errors, []);
  console.log(`${total()} checks passed`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally { await site.close(); }
process.exit(process.exitCode ?? 0);
