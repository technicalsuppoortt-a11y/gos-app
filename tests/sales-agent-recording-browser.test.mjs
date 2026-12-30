// Calls with the AI assistant are recorded in the visitor's own browser, and go on when a person takes over. Needs the Auth, Firestore and Storage emulators.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fakeGoogle, KEY } from './sales-agent-google.mjs';
const google = await fakeGoogle();
const { db, eventually, openAi, person, startDashboard, step, switchTool, total } = await import('./sales-desk-fixture.mjs');
const bucket = createRequire(new URL('../functions/package.json', import.meta.url))('firebase-admin/storage').getStorage().bucket();
const kept = ['salesDeskAdmins/google', 'salesDeskAdmins/platform', 'salesDeskAdmins/openai'], before = await Promise.all(kept.map(async path => [path, (await db.doc(path).get()).data()]));
await db.doc('salesDeskAdmins/google').set({ key: KEY, ending: KEY.slice(-4) }); await db.doc('salesDeskAdmins/openai').delete(); await db.doc('salesDeskAdmins/platform').delete();
await switchTool();
const omar = await person('Omar'), sara = await person('Sara', { scope: omar.tenantId }), desk = db.doc(`salesDesks/${omar.tenantId}`);
await openAi();
await omar.ask('join', { name: 'Omar' }); await omar.ask('saveRep', { uid: omar.uid, receiving: false });
const agent = { on: true, first: true, name: 'Nour', voice: 'Kore', speech: 'en', business: 'Courses', opening: '', rules: '', questions: [], handoff: { ask: true, unsure: true, above: 0 } };
await omar.ask('saveSettings', { settings: { language: 'en', name: 'Nile Academy', agent, items: [{ id: 'plan', kind: 'offer', title: 'Excel plan', price: '900 EGP', body: 'Six weeks', productId: 'excel-1', button: 'Pay' }] } });
const site = await startDashboard('sales-agent-recording-test', { people: { omar, sara }, owner: omar }), { open, playing, shot } = site, dashboard = '/dashboard/ai-sales-agent';
const { slug } = (await desk.get()).data(), latest = async () => { const [row] = (await desk.collection('calls').orderBy('createdAt', 'desc').limit(1).get()).docs; return { id: row.id, ...row.data() }; }, rowOf = async id => (await desk.collection('recordings').doc(id).get()).data();
const record = settings => omar.ask('saveSettings', { settings: { recording: { on: false, ask: false, days: 0, text: false, picture: 'none', ai: 'sound', ...settings } }, confirm: true, confirmTold: true });
const come = async () => { const page = await open(`/live/${slug}?lang=en`, { phone: true }); await page.getByRole('button', { name: /Talk to Nour now/ }).waitFor(); return page; };
const talk = async page => { const last = google.last(); await page.getByRole('button', { name: /Talk to Nour now/ }).click(); await eventually(() => google.last() !== last && google.last().texts.length, 'the assistant'); return google.last(); };
const hang = async page => { await page.getByRole('button', { name: 'End call' }).click(); await page.getByRole('alertdialog').getByRole('button', { name: 'End call' }).click(); };

try {
  let page, session, boss;
  await step('a manager gives calls with the AI their own switch, apart from calls with people', async () => {
    boss = await open(`${dashboard}?as=omar&tab=settings&part=recording`); const choice = boss.getByLabel('Record calls with the AI'); await choice.waitFor(); assert.equal(await choice.inputValue(), 'none');
    await choice.selectOption('sound'); assert.equal(await boss.getByRole('switch', { name: 'Record calls with your team' }).getAttribute('aria-checked'), 'false'); await boss.getByLabel('What the visitor can do').selectOption('told');
    await boss.getByRole('checkbox', { name: /I confirm that my team knows/ }).check(); await boss.getByRole('checkbox', { name: /I have checked that the law/ }).check(); await shot(boss, 'r1-settings'); await boss.getByRole('button', { name: 'Save settings' }).click(); await boss.getByText('Confirmed by Omar').waitFor();
    const { recording } = (await desk.get()).data(); assert.equal(recording.ai, 'sound'); assert.equal(recording.on, false);
  });

  await step('the visitor reads it first, sees the sign during the call, and both voices are in the recording', async () => {
    page = await come(); await page.getByText('Nile Academy records the sound of its calls and deletes it after 90 days. By starting the call, you agree.').waitFor(); await shot(page, 'r2-told');
    session = await talk(page); await page.getByText('Recording sound').waitFor(); await shot(page, 'r3-recording');
    session.speak('Welcome to Nile Academy.', 2000); await new Promise(done => setTimeout(done, 3500)); session.hear('I want the Excel course.'); await new Promise(done => setTimeout(done, 6500));
    const { id, recordAi, recordTeam } = await latest(); assert.equal(recordAi, 'sound'); assert.equal(recordTeam, false); await hang(page);
    await eventually(async () => (await rowOf(id))?.status === 'ready', 'the last part', 15_000); const row = await rowOf(id);
    assert.equal(row.takes.length, 1); assert.equal(row.takes[0].agent, true); assert.ok(row.takes[0].seconds >= 9, `${row.takes[0].seconds} seconds`); assert.equal(row.repUid, ''); assert.equal(row.agentName, 'Nour');
    assert.ok(row.turns.some(turn => turn.who === 'us' && turn.to - turn.at > 1500), 'the assistant is heard'); assert.ok(row.turns.every(turn => !turn.file), 'its words are known already');
    const [files] = await bucket.getFiles({ prefix: `salesRecordings/${omar.tenantId}/${id}/` }); assert.ok(files.length >= 1); assert.equal((await latest()).recording.state, 'ready'); await eventually(async () => (await latest()).talk?.length === 2, 'the words'); await page.context().close();
  });

  await step('the manager listens to it, with what was said next to it', async () => {
    await boss.goto(`${site.origin}${dashboard}`); await boss.locator('[data-list=calls]').getByRole('button', { name: 'Listen' }).first().click(); const view = boss.getByRole('dialog', { name: 'Recording of a call' });
    await view.getByRole('heading', { name: /^Nour with/ }).waitFor(); await view.getByText('Welcome to Nile Academy.').waitFor(); await view.getByText('I want the Excel course.').waitFor(); await eventually(() => view.getByRole('button', { name: 'Play' }).isEnabled(), 'the sound', 8000); await shot(boss, 'r4-listen');
    await view.getByRole('button', { name: 'Play' }).click(); await view.getByRole('button', { name: 'Pause' }).waitFor(); assert.ok(await boss.evaluate(() => document.querySelector('.sdk-recording audio').duration > 8)); await view.getByRole('button', { name: 'Close' }).click();
  });

  await step('with sound and video the film shows what the assistant shares, and never the visitor', async () => {
    await record({ ai: 'film', days: 30 }); page = await come(); await page.getByText(/records its calls with sound and video, but not your camera, and deletes them after 30 days/).waitFor(); session = await talk(page); await page.getByText('Nour is recording sound and video, not your camera').waitFor();
    session.speak('Look at this offer.', 800); assert.equal((await session.act('show_item', { id: 'plan' })).ok, true); await page.getByRole('heading', { name: 'Excel plan' }).waitFor(); await new Promise(done => setTimeout(done, 5000)); await shot(page, 'r5-film'); const { id } = await latest(); await hang(page);
    await eventually(async () => (await rowOf(id))?.status === 'ready', 'the last part', 15_000); assert.match((await rowOf(id)).takes[0].type, /^video\//); await page.context().close();
    await boss.reload(); await boss.locator('[data-list=calls]').getByRole('button', { name: 'Watch' }).first().click(); const view = boss.getByRole('dialog', { name: 'Recording of a call' }); await eventually(() => view.getByRole('button', { name: 'Play', exact: true }).isEnabled(), 'the film', 10_000); await view.getByRole('button', { name: 'Play', exact: true }).click(); await new Promise(done => setTimeout(done, 3500)); await shot(boss, 'r6-watch'); await view.getByRole('button', { name: 'Close' }).click();
  });

  await step('a person takes over: the same recording goes on in their browser, and each part says who it was', async () => {
    await record({ on: true, ai: 'sound', ask: false, days: 30 }); const rep = await open(`${dashboard}?as=sara`); await rep.getByRole('radio', { name: 'Available', exact: true }).click(); page = await come(); session = await talk(page); await page.getByText('Recording sound').waitFor(); session.speak('One moment, I will get a colleague.', 1000);
    await new Promise(done => setTimeout(done, 2500)); await page.getByRole('button', { name: 'Talk to a person' }).click(); await rep.getByRole('button', { name: 'Join with camera' }).click(); await playing(page, '.slv-remote'); const { id } = await latest();
    await eventually(async () => (await rowOf(id))?.takes.length === 2, 'the second part', 15_000); await page.getByText('Recording sound').waitFor(); await new Promise(done => setTimeout(done, 4000)); assert.equal((await rowOf(id)).status, 'recording', 'the end of the first part does not close it'); await shot(page, 'r7-person');
    await rep.getByRole('button', { name: 'End the call' }).click(); await rep.getByRole('button', { name: 'End call', exact: true }).click(); await eventually(async () => (await rowOf(id))?.status === 'ready', 'the last part', 15_000);
    const row = await rowOf(id); assert.deepEqual(row.takes.map(take => Boolean(take.agent)), [true, false]); assert.ok(row.takes.every(take => take.parts > 0)); assert.equal(row.repUid, sara.uid); await rep.getByRole('button', { name: 'Skip' }).click();
    await boss.reload(); await boss.locator('[data-list=calls]').getByRole('button', { name: 'Listen' }).first().click(); await boss.getByRole('button', { name: /^Part 1 · Nour/ }).waitFor(); await boss.getByRole('button', { name: /^Part 2 · Sara/ }).waitFor(); await shot(boss, 'r8-two-parts');
    await page.context().close(); await rep.close();
  });

  await step('when they are asked and say no, nothing is kept; without the switch there is no word about it', async () => {
    await record({ ask: true }); page = await come(); session = await talk(page); const question = page.getByRole('group', { name: 'May we record the sound of this call?' }); await question.waitFor(); await shot(page, 'r9-asked'); const { id } = await latest(); assert.equal(await rowOf(id), undefined);
    await question.getByRole('button', { name: 'Yes' }).click(); await page.getByText('Recording sound').waitFor(); await eventually(async () => await rowOf(id), 'the recording'); await page.getByRole('button', { name: 'Stop', exact: true }).click(); await page.getByRole('button', { name: 'Yes, stop and delete it' }).click(); await eventually(async () => !await rowOf(id), 'the deletion'); await page.getByText('Recording sound').waitFor({ state: 'detached' }); await hang(page); await page.context().close();
    await record({ ai: 'none' }); page = await come(); session = await talk(page); await new Promise(done => setTimeout(done, 1500)); const last = await latest(); assert.equal(last.record, undefined); assert.equal(await rowOf(last.id), undefined); await hang(page); await page.context().close();
  });
  assert.deepEqual(site.errors, []);
  console.log(`${total()} checks passed`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally {
  await Promise.all(before.map(([path, data]) => (data ? db.doc(path).set(data) : db.doc(path).delete()))); await site.close(); await google.close();
}
process.exit(process.exitCode ?? 0);
