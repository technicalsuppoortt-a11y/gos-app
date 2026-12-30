// The team's answers: a list the manager keeps, a first draft by the AI (a stand-in, no cost), and finding one in a call.
import assert from 'node:assert/strict';
import { db, eventually, functions, person, startDashboard, step, switchTool, total } from './sales-desk-fixture.mjs';
import { fakeGoogle, KEY } from './sales-agent-google.mjs';
import { fakeOpenAi, OPENAI_KEY } from './sales-agent-openai.mjs';

await switchTool();
const google = await fakeGoogle(), openai = await fakeOpenAi();
const sara = await person('Sara'), omar = await person('Omar', { scope: sara.tenantId });
await sara.ask('join', { name: 'Sara' }); await omar.ask('join', { name: 'Omar' });
const desk = db.doc(`salesDesks/${sara.tenantId}`), answers = async () => (await desk.get()).data().answers ?? [];
const refused = reason => error => error.details?.reason === reason;
const keys = { google: db.doc('salesDeskAdmins/google'), openai: db.doc('salesDeskAdmins/openai'), platform: db.doc('salesDeskAdmins/platform') };
const { forgetVoice } = await import('../functions/sales-desk-voice.js');
const useKeys = async (voice, given) => { await Promise.all([keys.google.delete(), keys.openai.delete(), keys.platform.set({ voice }, { merge: true })]); for (const [name, key] of Object.entries(given)) await keys[name].set({ key, ending: key.slice(-4) }); forgetVoice(); };
const row = (more = {}) => ({ id: 'a1', title: 'It is too expensive', hint: 'Ask what they compare it with.', fact: '', checkedAt: new Date().toISOString(), ...more });
let site;
try {
  await step('only a manager changes the list, and only whole answers are kept', async () => {
    await assert.rejects(omar.ask('saveSettings', { settings: { answers: [row()] } })); await assert.rejects(omar.ask('draftAnswers', {}));
    for (const bad of [[row({ hint: '' })], [row({ title: ' ' })], [row(), row()], [row({ id: '../x' })], [row({ checkedAt: 'soon' })], Array.from({ length: 41 }, (_, at) => row({ id: `a${at}` }))]) await assert.rejects(sara.ask('saveSettings', { settings: { answers: bad } }), refused('answers'));
    await sara.ask('saveSettings', { settings: { answers: [row({ extra: 'x' })] } });
    assert.deepEqual(Object.keys((await answers())[0]).sort(), ['checkedAt', 'fact', 'hint', 'id', 'title']);
    const { desk: open } = await functions.publicSalesCall.run({ data: { operation: 'open', slug: (await desk.get()).data().slug }, rawRequest: { ip: '10.4.4.4' } });
    assert.equal(JSON.stringify(open).includes('compare it with'), false, 'visitors never get them');
  });
  await step('the AI needs a text and a key, and writes only what stands in the text', async () => {
    await useKeys('openai', { openai: OPENAI_KEY });
    await assert.rejects(sara.ask('draftAnswers', {}), refused('no-texts'));
    await sara.ask('saveSettings', { settings: { script: [{ title: 'Offer', text: 'The Growth plan is 1,500 EGP a month. Setup takes ٣ days.' }], items: [{ id: 'o1', kind: 'offer', title: 'Growth plan', body: 'Setup is included', url: '', lines: [{ label: 'Setup', value: 'free' }], price: '1,500 EGP' }] } });
    await useKeys('openai', {}); await assert.rejects(sara.ask('draftAnswers', {}), refused('ai-off'));
    await useKeys('openai', { openai: OPENAI_KEY }); await assert.rejects(sara.ask('draftAnswers', {}), refused('ai'));
    openai.writes = { answers: [
      { objection: 'How long does it take?', hint: 'Show the calendar.', fact: 'Setup takes 3 days.' }, { objection: 'I want a discount', hint: 'Offer 20% off.', fact: '' },
      { objection: 'Is it safe?', hint: 'Ask what worries them.', fact: '99 companies use it.' }, { objection: 'it is too EXPENSIVE', hint: 'Again', fact: '' }, { objection: 'The price', hint: 'Compare per month.', fact: 'It is 1500 EGP a month.' },
    ] };
    assert.deepEqual(await sara.ask('draftAnswers', { language: 'ar' }), { added: 3 });
    const drafts = (await answers()).slice(1);
    assert.deepEqual(drafts.map(({ title, fact, draft }) => [title, fact, draft]), [['How long does it take?', 'Setup takes 3 days.', true], ['Is it safe?', '', true], ['The price', 'It is 1500 EGP a month.', true]], 'made-up numbers and repeats are left out');
    const asked = openai.written.at(-1);
    assert.ok(asked.input.includes('1,500 EGP') && asked.input.includes('- It is too expensive') && asked.instructions.includes('Arabic'));
    assert.equal(asked.model, 'gpt-6-luna');
  });
  await step('Google writes them too, also when the chosen voice has no key', async () => {
    await useKeys('openai', { google: KEY }); google.writes = { answers: [{ objection: 'I must ask my partner', hint: 'Offer a second call with both.', fact: '' }] };
    assert.deepEqual(await sara.ask('draftAnswers', { language: 'en' }), { added: 1 });
    const asked = google.written.at(-1); assert.equal(asked.model, 'gemini-3.8-flash'); assert.equal(asked.generationConfig.responseFormat.text.mimeType, 'APPLICATION_JSON');
    await useKeys('google', { google: KEY }); google.writes = null; await assert.rejects(sara.ask('draftAnswers', {}), refused('ai'));
    await desk.set({ answers: [] }, { merge: true });
    for (let round = 0; round < 5; round += 1) await sara.ask('draftAnswers', {}).catch(() => undefined);
    await assert.rejects(sara.ask('draftAnswers', {}), refused('too-many'));
    for (const doc of (await desk.collection('limits').get()).docs) await doc.ref.delete();
  });
  await step('the page: draft, approve, write one, and it is still there after a reload', async () => {
    site = await startDashboard('sales-answers-test', { people: { sara, omar }, owner: sara });
    google.writes = { answers: [{ objection: 'How long does it take?', hint: 'Show the calendar and pick a start day together.', fact: 'Setup takes 3 days.' }, { objection: 'I must ask my partner', hint: 'Offer a second call with both of them.', fact: '' }] };
    let page = await site.open('/dashboard/ai-sales-agent?as=sara&tab=folder');
    await page.getByText('No answers yet.').waitFor(); await page.getByRole('button', { name: 'Draft answers with AI' }).click();
    await page.getByText('2 drafts are ready.').waitFor(); assert.equal(await page.getByText('Drafts wait for you').count(), 0, 'one message is enough');
    await site.shot(page, 'b1-answers-drafts-en');
    await page.locator('li', { hasText: 'How long does it take?' }).getByRole('button', { name: 'Approve' }).click(); await page.getByText('Drafts wait for you: 1.').waitFor();
    await page.getByRole('button', { name: 'Add an answer' }).click();
    await page.getByLabel('What the customer says').fill('السعر مرتفع'); await page.getByLabel('Short hint').fill('اسأله بماذا يقارنه، ثم اعرض ما يشمله السعر.'); await page.getByLabel('A fact that helps (optional)').fill('الإعداد مجاني.');
    await page.getByRole('button', { name: 'Save', exact: true }).last().click();
    await eventually(async () => (await answers()).length === 3, 'saved');
    await page.reload(); await page.getByText('السعر مرتفع').waitFor(); assert.equal(await page.getByText('Draft by AI').count(), 1);
    const old = await answers(); await desk.update({ answers: old.map(item => (item.title === 'السعر مرتفع' ? { ...item, checkedAt: '2026-06-01T00:00:00.000Z' } : item)) });
    await page.getByText('Is it still right?').waitFor(); await page.close();
  });
  await step('in a call: search in Arabic, one press opens it, and the visitor sees nothing', async () => {
    await db.doc(`salesDesks/${sara.tenantId}/reps/${omar.uid}`).set({ status: 'available' }, { merge: true });
    const page = await site.open('/dashboard/ai-sales-agent?as=omar'); await page.getByRole('radio', { name: 'Available', exact: true }).click();
    const visitor = await site.open(`/live/${(await desk.get()).data().slug}?lang=en`); await visitor.getByRole('button', { name: 'Start a video call' }).click();
    await page.getByRole('button', { name: 'Answer with camera' }).click(); const room = page.getByRole('dialog', { name: /On a call with/ }); await room.waitFor();
    await room.getByRole('tab', { name: 'Answers' }).click();
    assert.equal(await room.getByText('I must ask my partner').count(), 0, 'a draft stays with the manager');
    await room.getByLabel('Search the answers').fill('السَّعر'); assert.equal(await room.locator('.sdk-find li').count(), 1);
    await room.getByRole('button', { name: 'السعر مرتفع' }).click(); await room.getByText('الإعداد مجاني.').waitFor(); await room.getByText('Make sure before you promise anything.').waitFor();
    await site.shot(page, 'b2-answers-call-en'); await page.evaluate(() => window.speak('ar')); await page.evaluate(() => { document.documentElement.dir = 'rtl'; }); await site.shot(page, 'b3-answers-call-ar'); await page.evaluate(() => { document.documentElement.dir = 'ltr'; return window.speak('en'); });
    await room.getByRole('button', { name: 'السعر مرتفع' }).click(); await room.getByRole('button', { name: 'السعر مرتفع' }).click();
    const call = async () => (await desk.collection('calls').get()).docs[0];
    await eventually(async () => (await call()).data().usedAnswers?.length === 1, 'counted once');
    assert.equal((await visitor.locator('body').innerText()).includes('السعر مرتفع'), false);
    const { id } = await call(); await assert.rejects(sara.ask('usedAnswer', { callId: id, id: 'a1' }), refused('gone'));
    await omar.ask('finish', { callId: id }); await omar.ask('result', { callId: id, result: { outcome: 'won', value: 1500 } });
    await assert.rejects(omar.ask('usedAnswer', { callId: id, id: 'a1' }), refused('gone')); await visitor.close(); await page.close();
    const list = await site.open('/dashboard/ai-sales-agent?as=sara&tab=folder&lang=ar'); await list.getByText('استُخدمت في 1 مكالمات، نجح منها 1').waitFor(); await site.shot(list, 'b4-answers-list-ar');
    assert.deepEqual(site.errors, []);
  });
  console.log(`${total()} answer checks passed`);
} catch (error) { process.exitCode = 1; await site?.report(error); console.log(error.stack?.split('\n').slice(0, 5).join('\n')); } finally { await site?.close(); await google.close(); await openai.close(); }
process.exit();
