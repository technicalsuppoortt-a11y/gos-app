// The reminder before a call reaches its longest time: 5 minutes and 1 minute before the end, for the visitor, the salesperson and a manager who joined, between real Chrome windows.
import assert from 'node:assert/strict';
import { db, eventually, person, startDashboard, step, switchTool, Timestamp, total } from './sales-desk-fixture.mjs';

await switchTool();
const sara = await person('Sara'), omar = await person('Omar', { scope: sara.tenantId }), desk = db.doc(`salesDesks/${sara.tenantId}`);
for (const one of [sara, omar]) await one.ask('join', { name: one.name });
await sara.ask('saveRep', { uid: omar.uid, receiving: true }); await sara.ask('saveRep', { uid: sara.uid, receiving: false });
await desk.collection('state').doc('limits').set({ reps: 5, minutes: 3000 });
const site = await startDashboard('sales-ending-test', { people: { sara, omar }, owner: sara }), { open, playing, shot } = site, dashboard = '/dashboard/ai-sales-agent';
/** Every sound that a page plays by itself. */
const listen = page => page.addInitScript(() => { window.notes = 0; const start = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...when) { window.notes += 1; return start.apply(this, when); }; });
/** The longest call of the platform, as the super admin sets it. */
const platform = db.doc('salesDeskAdmins/platform'), usual = (await platform.get()).data()?.longestCall ?? 120, limit = Number(process.env.MINUTES) || 5.25;
const toast = page => page.locator('.slv-ending'), chip = page => page.locator('.slv-left'), seconds = async place => { const [minutes, rest] = (await place.innerText()).match(/\d+:\d\d/)[0].split(':'); return Number(minutes) * 60 + Number(rest); };

try {
  let rep, visitor, boss, callId;
  /** Moves the end of the call, in the record of the team and in the one that the visitor's page follows. */
  const endsIn = async left => { const expiresAt = Timestamp.fromMillis(Date.now() + left * 1000); await Promise.all([desk.collection('calls').doc(callId).update({ expiresAt }), db.doc(`salesCalls/${callId}`).update({ expiresAt })]); };
  /** As if they went to another tab, or came back. */
  const away = (page, hidden) => page.evaluate(value => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => value }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
  await step(`with a longest call of ${limit} minutes the reminder comes ${Math.round((limit - 5) * 60)} seconds after the answer, however long the visitor waited`, async () => {
    await platform.set({ longestCall: limit }, { merge: true });
    rep = await open(`${dashboard}?as=omar`); await listen(rep); await rep.reload(); await rep.getByRole('radio', { name: 'Available', exact: true }).click();
    // This phone's own clock is 7 minutes ahead.
    visitor = await open('/live/not-there', { phone: true }); await listen(visitor); await visitor.addInitScript(() => { const real = Date.now.bind(Date); Date.now = () => real() + 7 * 60_000; });
    await visitor.goto(`${site.origin}/live/${(await desk.get()).data().slug}?lang=ar`); await visitor.getByRole('button', { name: /ابدأ مكالمة فيديو/ }).first().click();
    await rep.getByRole('button', { name: 'Answer with camera' }).waitFor(); await rep.waitForTimeout(4000); await rep.getByRole('button', { name: 'Answer with camera' }).click(); await playing(rep, '.sdk-people .sdk-face-video');
    const live = (await desk.collection('calls').where('status', '==', 'live').get()).docs[0], answered = live.data().answeredAt.toMillis(); callId = live.id;
    assert.equal(live.data().expiresAt.toMillis() - answered, limit * 60_000); for (const page of [rep, visitor]) assert.equal(await toast(page).count(), 0, 'not before its time');
    await Promise.all([rep, visitor].map(async page => { await toast(page).waitFor({ timeout: limit * 60_000 }); const after = (Date.now() - answered) / 1000; assert.ok(Math.abs(after - (limit - 5) * 60) < 3, `the reminder came ${after} seconds after the answer`); }));
    await shot(rep, 'n0-on-time-rep-en');
  });
  await step('three people on a call, and nothing about its end while there is time', async () => {
    boss = await open(`${dashboard}?as=sara`); await listen(boss); await boss.reload(); await boss.getByRole('button', { name: 'Join without camera' }).click(); await boss.getByText('Both of them see and hear you').waitFor();
    await endsIn(11 * 60); await rep.waitForTimeout(1500);
    for (const page of [rep, visitor, boss]) { assert.equal(await toast(page).count(), 0); assert.equal(await chip(page).count(), 0); }
  });
  await step('5 minutes before the end everybody sees it and hears it once, also with a wrong clock', async () => {
    const before = await Promise.all([rep, visitor, boss].map(page => page.evaluate(() => window.notes)));
    await away(boss, true); await endsIn(302);
    await rep.getByText('This call ends within 5 minutes.').waitFor(); await rep.getByText('Agree on the next step before it ends.').waitFor(); await visitor.getByText('تنتهي هذه المكالمة خلال 5 دقائق.').waitFor(); await boss.getByText('This call ends within 5 minutes.').waitFor();
    for (const page of [rep, visitor, boss]) { const left = await seconds(toast(page)); assert.ok(left <= 300 && left > 285, `the time on the reminder: ${left}`); }
    await Promise.all([shot(rep, 'n1-five-rep-en'), shot(visitor, 'n1-five-visitor-ar')]);
    const after = await Promise.all([rep, visitor, boss].map(page => page.evaluate(() => window.notes))); assert.deepEqual(after.map((count, at) => count - before[at]), [3, 3, 3], 'one short sound each');
    assert.equal(await visitor.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  });
  await step('closed, the time that is left stays in the bar. Left alone, the reminder steps aside by itself', async () => {
    await toast(rep).getByRole('button', { name: 'Close' }).click(); await chip(rep).waitFor();
    const first = await seconds(chip(rep)); await eventually(async () => await seconds(chip(rep)) < first, 'the clock runs'); await shot(rep, 'n2-bar-rep-en');
    await toast(visitor).waitFor({ state: 'detached', timeout: 25_000 }); await chip(visitor).waitFor(); await shot(visitor, 'n2-bar-visitor-ar');
    // The manager was on another tab all that time, so theirs waits for them.
    assert.equal(await toast(boss).count(), 1); await away(boss, false); await boss.waitForTimeout(2000); assert.equal(await toast(boss).count(), 1);
    await toast(boss).getByRole('button', { name: 'Close' }).click(); await chip(boss).waitFor();
  });
  await step('1 minute before the end it comes back, also for a salesperson who looks at another page and a visitor who went back to the page', async () => {
    await rep.getByRole('button', { name: 'Back to the call desk' }).click(); await rep.getByRole('link', { name: 'Go to CRM' }).click(); await visitor.locator('.slv-minimise').click(); await visitor.locator('.slv-back').waitFor();
    await endsIn(62); await rep.getByText('This call ends within a minute.').waitFor(); await visitor.getByText('تنتهي هذه المكالمة خلال دقيقة.').waitFor(); await boss.getByText('This call ends within a minute.').waitFor();
    await Promise.all([shot(rep, 'n3-minute-rep-en'), shot(visitor, 'n3-minute-visitor-ar')]);
  });
  await step('at its longest time the call ends, says why, and the reminder is gone', async () => {
    await endsIn(-11); await rep.getByText('The call reached its time limit.').waitFor({ timeout: 30_000 });
    for (const page of [rep, visitor, boss]) { await eventually(async () => await toast(page).count() + await chip(page).count() === 0, 'nothing is left of the reminder'); }
    assert.equal((await desk.collection('calls').doc(callId).get()).data().reason, 'time-limit');
  });
  assert.deepEqual(site.errors, []); console.log(`${total()} checks passed`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally { await platform.set({ longestCall: usual }, { merge: true }); await site.close(); }
process.exit(process.exitCode ?? 0);
