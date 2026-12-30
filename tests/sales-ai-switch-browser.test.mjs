// An account that the AI is not open for: no page of the AI assistant, nothing that offers the AI, and people can still call the team. Then the AI is opened.
import assert from 'node:assert/strict';
import { calls, db, eventually, openAi, person, startDashboard, step, switchTool, Timestamp, total } from './sales-desk-fixture.mjs';

await switchTool(); await openAi(false);
const keyRef = db.doc('salesDeskAdmins/google'), keyBefore = (await keyRef.get()).data(); await keyRef.set({ key: 'a-key-that-no-test-may-use', ending: '-use' });
const sara = await person('Sara'), desk = db.doc(`salesDesks/${sara.tenantId}`); await sara.ask('join', { name: 'Sara' });
// Set up before the platform closed the AI for them.
await desk.set({ name: 'Nile', language: 'en', agent: { on: true, first: true, name: 'Nour', voice: 'Kore', business: 'Websites for shops.' }, items: [{ id: 's1', kind: 'slide', title: 'Welcome', body: 'Hello', url: '', lines: [], ai: true }] }, { merge: true });
const site = await startDashboard('sales-ai-switch-test', { people: { sara }, owner: sara }), { open, shot } = site, dashboard = '/dashboard/ai-sales-agent';
const tab = (page, name) => page.getByRole('navigation', { name: 'AI Sales Agent' }).getByRole('button', { name, exact: true });

try {
  let page;
  await step('without the AI there is no such page, not even from a link to it', async () => {
    page = await open(`${dashboard}?as=sara&tab=agent`); await page.getByRole('heading', { name: 'Sales team', exact: true }).or(page.getByRole('radio', { name: 'Available', exact: true })).or(page.getByRole('radio', { name: 'Available', exact: true })).first().waitFor();
    await eventually(async () => await tab(page, 'Calls').getAttribute('aria-current') === 'page', 'they land on the calls'); assert.equal(await tab(page, 'AI assistant').count(), 0); assert.equal(await tab(page, 'Settings').count(), 1);
    await shot(page, 's1-no-ai-en');
  });
  await step('the sales folder offers nothing that the AI would do', async () => {
    await tab(page, 'Sales folder').click(); await page.getByText('Welcome', { exact: true }).first().waitFor();
    for (const text of [/AI may show it/, /Not for the AI/, /Draft answers with AI/, /The AI uses only/]) assert.equal(await page.getByText(text).count(), 0, String(text));
    await page.getByText('No answers yet. Start with "It is too expensive".', { exact: true }).waitFor(); await shot(page, 's2-folder-no-ai-en');
    await page.getByRole('button', { name: 'Add a slide' }).click(); await page.getByRole('dialog').waitFor(); assert.equal(await page.getByRole('dialog').getByRole('checkbox').count(), 0); await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Ready templates' }).click(); const gallery = page.getByRole('dialog', { name: 'Ready templates' }); await gallery.getByText('For any business').waitFor();
    for (const text of ['What the AI starts with', 'The AI assistant may show these slides and this offer by itself']) assert.equal(await gallery.getByText(text).count(), 0, text);
    await gallery.getByRole('button', { name: 'Add to my sales folder' }).click(); await gallery.waitFor({ state: 'detached' }); const { items, agent } = (await desk.get()).data();
    assert.ok(items.length > 1); assert.ok(items.slice(1).every(item => item.ai === false)); assert.deepEqual([agent.business, agent.on], ['Websites for shops.', true], 'what they wrote for the assistant is kept');
  });
  await step('visitors meet the team, not the assistant, and the email after the call starts empty', async () => {
    await desk.collection('reps').doc(sara.uid).set({ status: 'available', receiving: true, lastSeen: Timestamp.now() }, { merge: true }); await page.goto(`${site.origin}${dashboard}`); await page.getByRole('radio', { name: 'Available', checked: true }).waitFor();
    const visitor = await open(`/live/${(await desk.get()).data().slug}?lang=en`, { phone: true }); await visitor.getByRole('button', { name: /Start a video call/ }).waitFor(); assert.equal(await visitor.getByText(/AI assistant|Nour/).count(), 0);
    await visitor.getByRole('button', { name: /Start a video call/ }).click(); await page.getByRole('button', { name: 'Answer with camera' }).click(); await page.getByRole('dialog', { name: /On a call with/ }).waitFor();
    const [doc] = (await desk.collection('calls').where('status', '==', 'live').get()).docs; await doc.ref.update({ visitor: { ...doc.data().visitor, name: 'Mona Adel', email: 'mona@example.com' } }); await sara.ask('finish', { callId: doc.id });
    await page.getByRole('radio', { name: /Follow/ }).click(); await page.getByRole('button', { name: 'Save and write an email' }).click(); await page.getByLabel('Subject').waitFor();
    assert.equal(await page.getByLabel('Subject').inputValue(), ''); assert.equal(await page.getByRole('button', { name: 'Write it again' }).count(), 0); assert.equal(await page.locator('.sdk-result .sac-error').count(), 0);
    await page.getByLabel('Message').fill('Hello Mona'); await page.getByRole('dialog', { name: 'Email after the call' }).getByLabel('Language').selectOption('ar'); await page.waitForTimeout(400); assert.equal(await page.getByLabel('Message').inputValue(), 'Hello Mona', 'another language does not wipe their words');
    await shot(page, 's3-email-by-hand-en'); await page.getByRole('button', { name: 'Not now' }).click(); await visitor.context().close();
    assert.equal(calls.some(call => call.operation === 'itemText' && call.act === 'read'), false, 'no file was read by the AI');
  });
  await step('once the AI is open, the page is there with everything they had written', async () => {
    await openAi(); (await import('../functions/sales-desk-limits.js')).forgetLimits();
    await page.evaluate(() => { sessionStorage.lang = 'ar'; }); await page.goto(`${site.origin}${dashboard}?tab=agent`); await tab(page, 'المساعد الذكي').waitFor(); await eventually(() => page.evaluate(() => [...document.querySelectorAll('textarea')].some(box => box.value === 'Websites for shops.')), 'what they wrote about their business'); assert.equal(await tab(page, 'المساعد الذكي').getAttribute('aria-current'), 'page');
    await shot(page, 's4-ai-open-ar');
  });
  assert.deepEqual(site.errors, []); console.log(`${total()} checks passed`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally { await site.close(); await openAi(); await (keyBefore ? keyRef.set(keyBefore) : keyRef.delete()); }
process.exit(process.exitCode ?? 0);
