// A manager tries the assistant with OpenAI's voice, in real Chrome windows. The connection starts with an offer from the
// browser, so the test must hand it on. Whatever ends the test, the page says why. OpenAI is a stand-in.
import assert from 'node:assert/strict';
import { fakeOpenAi, OPENAI_KEY } from './sales-agent-openai.mjs';
const openai = await fakeOpenAi();
const { db, eventually, person, startDashboard, step, switchTool, total } = await import('./sales-desk-fixture.mjs');
const { forgetVoice } = await import('../functions/sales-desk-voice.js');
await switchTool();
const kept = ['salesDeskAdmins/openai', 'salesDeskAdmins/platform'], before = await Promise.all(kept.map(async path => [path, (await db.doc(path).get()).data()]));
await db.doc(kept[0]).set({ key: OPENAI_KEY, ending: OPENAI_KEY.slice(-4) }); await db.doc(kept[1]).set({ voice: 'openai' }, { merge: true }); forgetVoice();
const sara = await person('Sara');
await sara.ask('join', { name: 'Sara' });
await sara.ask('saveSettings', { settings: { language: 'en', name: 'Nile Academy', agent: { on: true, first: true, name: 'Nour', voice: 'Kore', speech: 'en', business: 'We teach Excel', opening: '', rules: '', questions: [], handoff: { ask: true, unsure: true, above: 0 }, face: { on: true, kind: 'made', id: 'salma', url: '' } } } });
const site = await startDashboard('sales-agent-try-test', { people: { sara }, owner: sara }), { open, shot } = site;
await openai.usePage(await open('/another?as=sara'));
const card = page => page.locator('.sdk-try'), starts = page => card(page).getByRole('button', { name: 'Start a test' }), ends = page => card(page).getByRole('button', { name: 'End the test' });

try {
  let page, session;
  await step('the test connects, stays open and is a real conversation', async () => {
    page = await open('/dashboard/ai-sales-agent?tab=agent&as=sara'); await card(page).getByText('Tests left: 30 of 30.').waitFor(); await starts(page).click();
    session = await eventually(() => openai.last()?.notes.length && openai.last(), 'the assistant'); await card(page).getByText('Listening', { exact: true }).waitFor();
    await eventually(async () => await session.loud() > 5, 'the microphone');
    await session.speak('Hello, I am Nour.', 1500); await card(page).getByText('Speaking', { exact: true }).waitFor(); await card(page).getByText('Hello, I am Nour.').waitFor(); await shot(page, 't1-talking');
    await new Promise(done => setTimeout(done, 4000)); assert.equal(await ends(page).isVisible(), true, 'it stays open'); assert.equal(openai.sessions.length, 1);
    await card(page).getByText('Tests left: 29 of 30.').waitFor(); await ends(page).click(); await starts(page).waitFor(); await eventually(() => !session.open, 'the end of the connection');
  });
  await step('when the assistant says goodbye, the page says so', async () => {
    await starts(page).click(); const next = await eventually(() => openai.last() !== session && openai.last().notes.length && openai.last(), 'the assistant again');
    await next.act('end_call', { result: 'other', summary: 'A test' }).catch(() => undefined); await card(page).getByText('The assistant said goodbye, so the test is over.').waitFor(); await starts(page).waitFor(); await shot(page, 't2-goodbye');
  });
  await step('when OpenAI does not answer, the page says so', async () => {
    openai.down = true; await starts(page).click(); await card(page).getByRole('alert').getByText('The AI voice did not answer.', { exact: false }).waitFor({ timeout: 15_000 }); assert.equal(await starts(page).isEnabled(), true); await card(page).getByText('Tests left: 28 of 30.').waitFor(); await shot(page, 't3-down'); openai.down = false;
  });
  const { forgetLimits } = await import('../functions/sales-desk-limits.js'), allow = async tryMinutes => { await db.doc(kept[1]).set({ tryMinutes }, { merge: true }); forgetLimits(); await page.reload(); };
  await step('a test of one minute ends after one minute. The assistant is told before, and the page says why', async () => {
    await allow(1); await card(page).getByText('Longest test, in minutes: 1.', { exact: false }).waitFor();
    const last = openai.last(), from = Date.now(); await starts(page).click(); const next = await eventually(() => openai.last() !== last && openai.last().notes.length && openai.last(), 'the short test');
    await eventually(() => next.notes.some(text => text.startsWith('Only 20 seconds are left.')), 'the assistant is told', 50_000); assert.ok(Date.now() - from > 35_000); await card(page).getByText('The time for this test is over.').waitFor({ timeout: 30_000 });
    const took = Date.now() - from; assert.ok(took > 55_000 && took < 70_000, `${took}`); await eventually(() => !next.open, 'the end of the connection'); await shot(page, 't4-time');
  });
  await step('with one test the account can start one in all, and then the page says so, also after a reload', async () => {
    await db.doc(kept[1]).set({ tryTimes: 1 }, { merge: true }); await db.doc(`salesDesks/${sara.tenantId}/state/tests`).delete(); await allow(2); await card(page).getByText('Tests left: 1 of 1.').waitFor(); await starts(page).scrollIntoViewIfNeeded(); await shot(page, 't6-one-left');
    const last = openai.last(); await starts(page).click(); await eventually(() => openai.last() !== last && openai.last().notes.length, 'the only test'); await ends(page).click();
    const none = async () => { await card(page).getByText('Tests left: 0 of 1.').waitFor(); await card(page).getByText('You have used all of your tests.', { exact: false }).waitFor(); assert.equal(await starts(page).isDisabled(), true); };
    await none(); const tab = name => page.locator('.sdk-nav').getByText(name, { exact: true }).click(); await tab('Calls'); await card(page).waitFor({ state: 'detached' }); await tab('AI assistant'); await none(); await page.reload(); await none(); await card(page).evaluate(node => node.scrollIntoView({ block: 'center' })); await shot(page, 't7-none-left');
    await page.setViewportSize({ width: 390, height: 844 }); await card(page).scrollIntoViewIfNeeded(); await shot(page, 't8-phone'); await page.setViewportSize({ width: 1360, height: 860 });
    await db.doc(kept[1]).set({ tryTimes: 2 }, { merge: true }); forgetLimits();
    const arabic = await open('/dashboard/ai-sales-agent?tab=agent&as=sara&lang=ar'); await arabic.getByText('التجارب المتبقية: 1 من 2.').waitFor(); await arabic.locator('.sdk-try').evaluate(node => node.scrollIntoView({ block: 'center' })); await shot(arabic, 't9-ar'); await arabic.close();
  });
  await step('with 0 minutes the test is switched off', async () => {
    await allow(0); await card(page).getByText('The platform has switched off the test.').waitFor(); assert.equal(await starts(page).isDisabled(), true); await shot(page, 't5-off');
  });
  assert.deepEqual(site.errors, []);
  console.log(`ok all ${total()} steps`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally {
  await Promise.all(before.map(([path, data]) => (data ? db.doc(path).set(data) : db.doc(path).delete()))); await site.close(); await openai.close();
}
process.exit();
