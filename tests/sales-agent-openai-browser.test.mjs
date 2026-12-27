// A visitor talking to the AI salesperson with OpenAI's voice, in real Chrome windows, against the real server code and
// database. OpenAI is a stand-in, but the connection to it is a real one: live sound both ways and a text channel.
import assert from 'node:assert/strict';
import { fakeGoogle, KEY } from './sales-agent-google.mjs';
import { fakeOpenAi, OPENAI_KEY } from './sales-agent-openai.mjs';
import { appStyles } from './app-styles.mjs';
const google = await fakeGoogle(), openai = await fakeOpenAi();
const { db, eventually, person, start, step, switchTool, total } = await import('./sales-desk-fixture.mjs');
const { forgetVoice } = await import('../functions/sales-desk-voice.js');
await switchTool();
const kept = ['salesDeskAdmins/openai', 'salesDeskAdmins/google', 'salesDeskAdmins/platform'], before = await Promise.all(kept.map(async path => [path, (await db.doc(path).get()).data()]));
const use = async voice => { await db.doc('salesDeskAdmins/platform').set({ voice }, { merge: true }); forgetVoice(); };
await db.doc('salesDeskAdmins/openai').set({ key: OPENAI_KEY, ending: OPENAI_KEY.slice(-4) }); await db.doc('salesDeskAdmins/google').set({ key: KEY, ending: KEY.slice(-4) }); await use('openai');
const sara = await person('Sara');
await sara.ask('join', { name: 'Sara' });
const agent = { on: true, first: true, name: 'نور', voice: 'Kore', speech: 'ar-EG', business: 'كورسات إكسل', opening: '', rules: '', questions: [], handoff: { ask: true, unsure: true, above: 0 } };
await sara.ask('saveSettings', { settings: { language: 'ar', name: 'أكاديمية النيل', contact: 'optional', waitSeconds: 60, agent, items: [{ id: 'plan', kind: 'offer', title: 'باقة إكسل', price: '900 EGP', body: 'ستة أسابيع مع شهادة', productId: 'excel-1', button: 'اشترك الآن' }], fallbacks: [{ kind: 'details', on: true }, { kind: 'booking', on: true, slug: 'intro-call' }, { kind: 'video', on: false, url: '' }] } });
const desk = db.doc(`salesDesks/${sara.tenantId}`), { slug } = (await desk.get()).data();

const site = await start('sales-agent-openai-test', `
import React from 'react'; import { createRoot } from 'react-dom/client'; import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { i18nReady } from '/src/i18n/i18n.ts'; ${appStyles}
import { LivePage } from '/src/pages/ai-sales-agent/LivePage.tsx';
await i18nReady;
createRoot(document.getElementById('root')).render(React.createElement(BrowserRouter, null, React.createElement(Routes, null, React.createElement(Route, { path: '/live/:slug', element: React.createElement(LivePage) }), React.createElement(Route, { path: '*', element: React.createElement('h1', null, 'Another page') }))));
`, { '/src/pages/AssetControls.tsx': 'export const AssetSelect = () => null;', '/src/components/media-storage/WorkspaceMediaPicker.tsx': 'export const WorkspaceMediaPickerButton = () => null;', '/src/backend/optInTools.ts': 'export const useHiddenTools = () => [];' });
const { open, shot } = site;
await openai.usePage(await open('/another'));
const latest = async () => { const [row] = (await desk.collection('calls').orderBy('createdAt', 'desc').limit(1).get()).docs; return { id: row.id, ...row.data() }; };
/** Keeps the page's players within reach, so a test can tell that the assistant is really heard. */
const listen = page => page.addInitScript(() => { const Native = window.Audio; window.players = []; window.Audio = class extends Native { constructor(...args) { super(...args); window.players.push(this); } }; });
const visit = async options => { const page = await open('/another', options); await listen(page); await page.goto(`${site.origin}/live/${slug}`); return page; };
const connected = async previous => { await eventually(() => openai.last() !== previous && openai.last()?.notes.length, 'the assistant', 12_000); return openai.last(); };
const say = page => page.getByRole('region', { name: 'مكالمة مع المساعد الذكي' });

try {
  let page, session;
  await step('the page says that OpenAI hears them, and one press connects them. Our key is nowhere in the page', async () => {
    page = await visit({ phone: true }); await page.getByText('تحوّل OpenAI الصوت إلى نص', { exact: false }).waitFor(); assert.equal(openai.sessions.length, 0, 'nothing is sent anywhere before the press'); await shot(page, 'o1-start');
    await page.getByRole('button', { name: /تحدث مع نور الآن/ }).click(); await say(page).waitFor(); session = await connected();
    assert.ok(session.notes[0].includes('Greet them now')); assert.equal(session.asked, 1); assert.equal(google.sessions.length, 0); assert.equal(session.setup.audio.output.voice, 'marin');
    assert.equal((await latest()).joins, 1); assert.ok(!(await page.content()).includes(OPENAI_KEY));
  });

  await step('the microphone reaches OpenAI, and the visitor hears the answer', async () => {
    await eventually(async () => await session.loud() > 5, 'the microphone');
    await session.speak('أهلًا بيك، أنا نور المساعدة الذكية لأكاديمية النيل. تحب تتعلم إيه؟', 1800);
    await page.getByText('يتحدث', { exact: true }).waitFor(); await page.getByText('أنا نور المساعدة الذكية', { exact: false }).waitFor();
    await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('.slv-orb')).getPropertyValue('--level')) > 0.05); await shot(page, 'o2-speaking');
    const player = await page.evaluate(() => { const last = window.players.at(-1); return { paused: last.paused, muted: last.muted, live: last.srcObject.getAudioTracks()[0].readyState, time: last.currentTime }; }); assert.equal(player.paused, false); assert.equal(player.muted, false); assert.equal(player.live, 'live'); assert.ok(player.time > 0);
    await page.getByText('يستمع إليك', { exact: true }).waitFor();
  });

  await step('they interrupt it. What they said is written later, but stands in the right place', async () => {
    await session.speak('عندنا باقات كتير جدًا', 0); await page.getByText('يتحدث', { exact: true }).waitFor();
    const write = await session.hear('عايز كورس إكسل', { interrupts: true, late: 300 }); await page.getByText('يستمع إليك', { exact: true }).waitFor();
    await session.speak('تمام، عندي باقة مناسبة.', 300); await write(); await session.hear(''); await page.getByRole('button', { name: 'النص' }).click();
    const lines = page.getByRole('log'); await lines.getByText('عايز كورس إكسل').waitFor(); const text = await lines.innerText(); assert.ok(text.indexOf('عايز كورس إكسل') < text.indexOf('عندي باقة مناسبة') && text.indexOf('عايز كورس إكسل') > text.indexOf('باقات كتير'), text);
  });

  await step('they write, and get an answer. The words are saved in the same order', async () => {
    const asked = session.asked; await page.getByLabel('اكتب رسالة').fill('بكام؟'); await page.getByRole('button', { name: 'إرسال' }).click(); await eventually(() => session.texts.includes('بكام؟') && session.asked === asked + 1, 'the written question');
    await session.speak('الباقة بتسعمية جنيه.', 300); await page.getByRole('log').getByText('الباقة بتسعمية جنيه.').waitFor(); await shot(page, 'o3-text');
    await eventually(async () => (await latest()).talk?.length >= 6, 'the saved words', 9000);
    const { talk, heard } = await latest(); assert.deepEqual(talk.map(line => line.from), ['agent', 'agent', 'guest', 'agent', 'guest', 'agent']); assert.equal(talk[2].text, 'عايز كورس إكسل'); assert.equal(heard, true);
    await page.getByRole('button', { name: 'إغلاق النص' }).click();
  });

  await step('it shows an offer and goes on talking about it. After a note it only speaks when it had said nothing', async () => {
    const shown = await session.act('show_item', { id: 'plan' }); assert.equal(shown.ok, true); assert.equal(shown.goesOn, true); await page.getByRole('heading', { name: 'باقة إكسل' }).waitFor(); await shot(page, 'o4-offer');
    assert.equal((await session.act('update_notes', { need: 'كورس إكسل', interest: 'high' }, 'تمام جدًا.')).goesOn, false); assert.equal((await session.act('update_notes', { budget: '1000' })).goesOn, true);
    const { notes } = await latest(); assert.equal(notes.need, 'كورس إكسل'); assert.equal(notes.budget, '1000'); assert.equal(session.clashes, 0);
  });

  await step('while the visitor is talking it waits, and answers once', async () => {
    const asked = session.asked; await session.send({ type: 'input_audio_buffer.speech_started', item_id: 'x' }); await page.getByRole('button', { name: 'تحدث مع شخص' }).click();
    await eventually(() => session.notes.some(text => text.includes('nobody can join right now')), 'the assistant is told'); await new Promise(done => setTimeout(done, 300)); assert.equal(session.asked, asked, 'it does not talk over them');
    await session.send({ type: 'input_audio_buffer.speech_stopped', item_id: 'x' }); await session.speak('للأسف مفيش حد متاح.', 200); await new Promise(done => setTimeout(done, 300)); assert.equal(session.asked, asked); assert.equal((await latest()).handoff, 'nobody');
  });

  await step('a dropped line comes back by itself, and the assistant goes on where it stopped', async () => {
    const old = session; await old.drop(); session = await connected(old); assert.ok(session.notes[0].includes('The line is back')); assert.ok(session.instructions.includes('ALREADY STARTED') && session.instructions.includes('بكام؟'));
    await page.getByText('يستمع إليك', { exact: true }).waitFor(); await eventually(async () => await session.loud() > 5, 'the microphone again'); assert.ok(openai.hungUp.includes(old.id));
  });

  await step('it says goodbye once and ends the call. The line is closed on both sides', async () => {
    const asked = session.asked, end = session.act('end_call', { result: 'interested', summary: 'محتاج كورس إكسل.', next_step: 'مكالمة' }, 'شكرًا ليك، مع السلامة.'); assert.equal((await end).goesOn, false); assert.equal(session.asked, asked);
    await page.getByRole('heading', { name: 'شكرًا لحديثك مع نور' }).waitFor(); await eventually(async () => (await latest()).status === 'ended', 'the end'); assert.equal((await latest()).result.outcome, 'qualified');
    await eventually(() => !session.open && openai.hungUp.includes(session.id), 'the closed line'); await page.context().close();
  });

  await step('without a microphone they can write, and still hear it', async () => {
    page = await visit({ camera: false }); await page.getByRole('button', { name: /تحدث مع نور الآن/ }).click(); await page.getByRole('heading', { name: 'لم يفتح الميكروفون' }).waitFor(); await page.getByRole('button', { name: 'اكتب بدلًا من الكلام' }).click();
    const old = session; session = await connected(old); await page.getByLabel('اكتب رسالة').fill('مرحبا'); await page.keyboard.press('Enter'); await eventually(() => session.texts.includes('مرحبا'), 'the text'); assert.ok(await session.loud() <= 1, 'it hears silence');
    await session.speak('أهلًا بيك.', 900); await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('.slv-orb')).getPropertyValue('--level')) > 0.05); await page.context().close();
  });

  await step('the super admin changes back to Google while a page is open: the next press simply uses it', async () => {
    page = await visit({}); await page.getByText('تحوّل OpenAI الصوت إلى نص', { exact: false }).waitFor(); await use('google'); const count = openai.sessions.length;
    await page.getByRole('button', { name: /تحدث مع نور الآن/ }).click(); await eventually(() => google.last()?.texts[0]?.includes('Greet them now'), 'Google'); await page.getByText('يستمع إليك', { exact: true }).waitFor(); assert.equal(openai.sessions.length, count);
    // And the other way round, in the middle of a call: the line drops, and the new voice takes over.
    await use('openai'); google.last().drop(); session = await connected(session); assert.ok(session.notes[0].includes('The line is back')); await eventually(async () => await session.loud() > 5, 'the microphone'); await page.context().close();
  });

  await step('when OpenAI is down, the page says so and offers to try again', async () => {
    openai.down = true; page = await visit({}); await page.getByRole('button', { name: /تحدث مع نور الآن/ }).click(); await page.getByText('لم يرد المساعد').waitFor({ timeout: 15_000 }); openai.down = false;
    const old = session; await page.getByRole('button', { name: 'حاول مرة أخرى' }).click(); session = await connected(old); assert.ok(session.open);
    // Connected, but without credit there are no answers. It tries once more, then says so instead of staying silent.
    session.broken = true; const asked = session.asked; await page.getByRole('button', { name: 'النص' }).click(); await page.getByLabel('اكتب رسالة').fill('مرحبا'); await page.keyboard.press('Enter'); await page.getByText('لم يرد المساعد').waitFor(); assert.equal(session.asked, asked + 2); await eventually(() => !session.open, 'the closed line');
    const silent = session; await page.getByRole('button', { name: 'حاول مرة أخرى' }).click(); session = await connected(silent); await page.getByText('يستمع إليك', { exact: true }).waitFor(); await page.context().close();
  });
  assert.deepEqual(site.errors, []);
  console.log(`${total()} checks passed`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally {
  await Promise.all(before.map(([path, data]) => (data ? db.doc(path).set(data) : db.doc(path).delete()))); await site.close(); await google.close(); await openai.close();
}
process.exit(process.exitCode ?? 0);
