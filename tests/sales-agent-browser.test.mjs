// A visitor talking to the AI salesperson in real Chrome windows, against the real server code and database. Google is a stand-in.
import assert from 'node:assert/strict';
import { fakeGoogle, KEY } from './sales-agent-google.mjs';
import { appStyles } from './app-styles.mjs';
const google = await fakeGoogle();
const { calls, db, eventually, person, start, step, switchTool, total } = await import('./sales-desk-fixture.mjs');
await switchTool();
const keyRef = db.doc('salesDeskAdmins/google'), keyBefore = (await keyRef.get()).data();
await keyRef.set({ key: KEY, ending: KEY.slice(-4) });
const sara = await person('Sara');
await sara.ask('join', { name: 'Sara' });
const agent = { on: true, first: false, name: 'نور', voice: 'Kore', speech: 'ar-EG', business: 'كورسات إكسل', opening: '', rules: '', questions: [], handoff: { ask: true, unsure: true, above: 0 } };
await sara.ask('saveSettings', { settings: {
  language: 'ar', name: 'أكاديمية النيل', contact: 'optional', waitSeconds: 60, agent, items: [{ id: 'plan', kind: 'offer', title: 'باقة إكسل', price: '900 EGP', body: 'ستة أسابيع مع شهادة', productId: 'excel-1', button: 'اشترك الآن', lines: [{ label: 'المدة', value: '6 أسابيع' }] }],
  fallbacks: [{ kind: 'details', on: true }, { kind: 'booking', on: true, slug: 'intro-call' }, { kind: 'video', on: false, url: '' }],
} });
const desk = db.doc(`salesDesks/${sara.tenantId}`), { slug } = (await desk.get()).data(), rep = desk.collection('reps').doc(sara.uid);

const site = await start('sales-agent-test', `
import React from 'react'; import { createRoot } from 'react-dom/client'; import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { i18nReady } from '/src/i18n/i18n.ts'; ${appStyles}
import { signIn } from '/src/backend/firebase.ts';
import { LivePage } from '/src/pages/ai-sales-agent/LivePage.tsx';
import { HostSession } from '/src/pages/ai-sales-agent/callSession.ts';
import { openHost, randomKey } from '/src/pages/ai-sales-agent/callStore.ts';
await i18nReady;
if (location.pathname === '/rep') {
  await signIn('${sara.email}');
  const media = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
  window.host = async (id, show) => { window.session = new HostSession(id, media, view => { window.view = view; }, error => console.log(error.message), { onVideo: () => {} }); await openHost(id, randomKey(), show); };
  window.ready = true;
} else createRoot(document.getElementById('root')).render(React.createElement(BrowserRouter, null, React.createElement(Routes, null, React.createElement(Route, { path: '/live/:slug', element: React.createElement(LivePage) }), React.createElement(Route, { path: '*', element: React.createElement('h1', null, 'Another page') }))));
`, { '/src/pages/AssetControls.tsx': 'export const AssetSelect = () => null;', '/src/components/media-storage/WorkspaceMediaPicker.tsx': 'export const WorkspaceMediaPickerButton = () => null;', '/src/backend/optInTools.ts': 'export const useHiddenTools = () => [];' });
const { open, playing, shot } = site;
const latest = async () => { const [row] = (await desk.collection('calls').orderBy('createdAt', 'desc').limit(1).get()).docs; return { id: row.id, ...row.data() }; };
/** Counts what the page plays, so a test can tell that the assistant is really heard. */
const listen = page => page.addInitScript(() => {
  const start = AudioBufferSourceNode.prototype.start, stop = AudioBufferSourceNode.prototype.stop; window.heard = { pieces: 0, seconds: 0, stopped: 0, state: '' };
  AudioBufferSourceNode.prototype.start = function (...args) { window.heard.pieces += 1; window.heard.seconds += this.buffer.duration; window.heard.state = this.context.state; return start.apply(this, args); };
  AudioBufferSourceNode.prototype.stop = function (...args) { window.heard.stopped += 1; return stop.apply(this, args); };
});
const visit = async options => { const page = await open('/another', options); await listen(page); await page.goto(`${site.origin}/live/${slug}`); return page; };

try {
  let page, session;
  await step('with nobody on duty the page offers the AI assistant, and says that it is one before anyone presses', async () => {
    page = await visit({ phone: true });
    await page.getByRole('heading', { name: 'مساعدنا الذكي يمكنه مساعدتك الآن' }).waitFor();
    await page.getByText('ستتحدث مع ذكاء اصطناعي وليس شخصًا', { exact: false }).waitFor();
    assert.equal(google.sessions.length, 0, 'nothing is sent anywhere before the press');
    await shot(page, 'a1-start-ar');
    await page.getByLabel('اللغة').selectOption('en');
    await page.getByRole('button', { name: /Talk to نور now/ }).waitFor();
    await shot(page, 'a1-start-en');
    await page.getByLabel('Language').selectOption('ar');
  });

  await step('one press and they are talking: the microphone reaches the voice service, and the answer is heard', async () => {
    await page.getByRole('button', { name: /تحدث مع نور الآن/ }).click();
    await page.getByRole('region', { name: 'مكالمة مع المساعد الذكي' }).waitFor();
    session = await eventually(() => google.last(), 'a connection');
    await eventually(() => session.texts[0]?.includes('Greet them now'), 'the first word');
    assert.deepEqual(session.sent, { model: 'models/gemini-4-live' }, 'the browser sends no instructions of its own');
    session.speak('أهلًا بيك، أنا نور المساعدة الذكية لأكاديمية النيل. تحب تتعلم إيه؟', 1600);
    await page.getByText('يتحدث', { exact: true }).waitFor(); await page.getByText('أنا نور المساعدة الذكية', { exact: false }).waitFor();
    await shot(page, 'a2-speaking');
    await page.getByText('يستمع إليك', { exact: true }).waitFor();
    const heard = await page.evaluate(() => window.heard); assert.equal(heard.pieces, 8); assert.ok(Math.abs(heard.seconds - 1.6) < 0.01); assert.equal(heard.state, 'running');
    await eventually(() => session.audio > 32_000 && session.loud > 300, 'the microphone'); assert.equal(session.type, 'audio/pcm;rate=16000');
    // One second of sound is 32,000 bytes. Much more or less would make voices sound too fast or too slow to the service.
    const before = session.audio, from = Date.now(); await new Promise(done => setTimeout(done, 2000)); const rate = (session.audio - before) / (Date.now() - from) * 1000; assert.ok(rate > 28_000 && rate < 36_000, `${rate} bytes a second`);
  });

  await step('when the visitor starts to talk, the assistant stops at once', async () => {
    session.speak('عندنا باقات كتير جدًا', 4000);
    await page.getByText('يتحدث', { exact: true }).waitFor();
    session.interrupt(); session.hear('عايز '); session.hear('كورس إكسل');
    await page.getByText('عايز كورس إكسل').waitFor(); await page.getByText('يستمع إليك', { exact: true }).waitFor();
    assert.ok((await page.evaluate(() => window.heard.stopped)) > 0);
  });

  await step('an offer appears with its price and pay button while they talk, and the notes are kept', async () => {
    const answer = await session.act('show_item', { id: 'plan' }); assert.equal(answer.ok, true);
    await page.getByRole('heading', { name: 'باقة إكسل' }).waitFor();
    assert.equal(await page.getByRole('link', { name: /اشترك الآن/ }).getAttribute('href'), `${site.origin}/product-preview/product-excel-1?workspace=${sara.tenantId}&view=checkout`);
    assert.equal((await session.act('update_notes', { need: 'كورس إكسل', interest: 'high' })).scheduling, 'SILENT');
    await shot(page, 'a3-offer');
    // The way to a person stays on the screen of a phone, whatever is shown.
    const way = await page.getByRole('button', { name: 'تحدث مع شخص' }).boundingBox(), size = page.viewportSize(); assert.ok(way && way.y >= 0 && way.y + way.height <= size.height && way.x >= 0 && way.x + way.width <= size.width);
    assert.equal(await page.evaluate(([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest('.slv-person button')), [way.x + way.width / 2, way.y + way.height / 2]), true, 'nothing lies over it');
  });

  await step('they can write instead of talking, and everything that was said is saved', async () => {
    await page.getByRole('button', { name: 'النص' }).click();
    await page.getByLabel('اكتب رسالة').fill('بكام؟'); await page.getByRole('button', { name: 'إرسال' }).click();
    await eventually(() => session.texts.includes('بكام؟'), 'the written question');
    session.speak('الباقة بتسعمية جنيه.', 300);
    await page.getByRole('log').getByText('الباقة بتسعمية جنيه.').waitFor(); await shot(page, 'a4-text');
    await eventually(async () => (await latest()).talk?.length >= 5, 'the saved words', 9000);
    const { talk, heard } = await latest(); assert.deepEqual(talk.map(line => line.from), ['agent', 'agent', 'guest', 'guest', 'agent']); assert.equal(talk[2].text, 'عايز كورس إكسل'); assert.equal(heard, true);
    await page.getByRole('button', { name: 'إغلاق النص' }).click();
  });

  await step('a dropped line comes back by itself, and the assistant goes on where it stopped', async () => {
    const count = google.sessions.length; session.drop();
    await eventually(() => google.sessions.length > count && google.last().texts.length, 'a new connection');
    session = google.last(); assert.ok(session.instructions.includes('ALREADY STARTED') && session.instructions.includes('بكام؟')); assert.ok(session.texts[0].includes('The line is back'));
    await page.getByText('يستمع إليك', { exact: true }).waitFor();
    session.goAway(); await eventually(() => google.sessions.length > count + 1 && google.last().texts.length, 'a new connection before the old one closes'); session = google.last();
    await eventually(() => session.audio > 3000, 'the microphone again');
  });

  await step('a reload brings them back to the same call, without a second greeting', async () => {
    const { id } = await latest(); await page.reload();
    await page.getByRole('button', { name: 'العودة إلى المكالمة' }).click();
    await page.getByRole('region', { name: 'مكالمة مع المساعد الذكي' }).waitFor();
    await eventually(() => google.last() !== session && google.last().texts.length, 'the call again'); session = google.last();
    assert.ok(session.texts[0].includes('The line is back')); assert.equal((await latest()).id, id); await page.getByRole('heading', { name: 'باقة إكسل' }).waitFor();
  });

  await step('they press "Talk to a person" with nobody there: they are told, and the assistant offers something else', async () => {
    await page.getByRole('button', { name: 'تحدث مع شخص' }).click();
    await eventually(() => session.texts.some(text => text.includes('nobody can join right now')), 'the assistant is told');
    assert.equal((await latest()).handoff, 'nobody');
  });

  await step('the assistant says goodbye and ends the call. The page thanks them, and the microphone is off', async () => {
    session.speak('شكرًا ليك، مع السلامة.', 600); await session.act('end_call', { result: 'interested', summary: 'محتاج كورس إكسل.', next_step: 'مكالمة' });
    await page.getByRole('heading', { name: 'شكرًا لحديثك مع نور' }).waitFor(); await shot(page, 'a5-goodbye');
    await eventually(async () => (await latest()).status === 'ended', 'the end'); const call = await latest(); assert.equal(call.result.outcome, 'qualified'); assert.equal(call.reason, 'visitor');
    await eventually(() => !session.open, 'the closed connection'); await page.context().close();
  });

  await step('nobody answers a video call: the AI assistant is the first thing they are offered, and it knows their name', async () => {
    await rep.set({ status: 'available', lastSeen: new Date(), wrapUp: '' }, { merge: true });
    page = await visit({}); await page.getByRole('button', { name: /ابدأ مكالمة فيديو/ }).click();
    await page.getByText('جارٍ الاتصال بفريق المبيعات').waitFor(); await page.getByLabel('اسمك').fill('منى'); await page.getByLabel('رقم الهاتف').fill('01012345678'); await page.getByRole('button', { name: 'حفظ', exact: true }).click(); await page.getByText('تم الحفظ', { exact: false }).waitFor();
    await sara.ask('decline', { callId: (await latest()).id });
    const offer = page.getByRole('button', { name: /تحدث مع نور الآن/ }); await offer.waitFor(); await shot(page, 'a6-after-missed');
    await offer.click(); await eventually(() => google.last() !== session && google.last().texts.length, 'the assistant'); session = google.last();
    const call = await latest(); assert.equal(call.visitor.name, 'منى'); assert.equal(call.visitor.phone, '01012345678'); assert.ok(session.instructions.includes('name منى') && !session.instructions.includes('01012345678'));
  });

  await step('a person joins the same call: the assistant leaves, the offer stays on the screen, and they see each other', async () => {
    await session.act('show_item', { id: 'plan' }); await page.getByRole('heading', { name: 'باقة إكسل' }).waitFor();
    await rep.set({ lastSeen: new Date() }, { merge: true });
    assert.equal((await session.act('call_person', { reason: 'Asked for a person', need: 'كورس إكسل' })).ok, true);
    await page.getByText('نطلب من شخص الانضمام', { exact: false }).waitFor(); await shot(page, 'a7-asking');
    const host = await open('/rep'); await host.waitForFunction(() => window.ready);
    const { id, screen } = await latest(); await sara.ask('accept', { callId: id }); await host.evaluate(([call, show]) => window.host(call, show), [id, screen]);
    await playing(page, '.slv-remote'); await eventually(() => !session.open, 'the assistant is gone');
    await page.getByRole('heading', { name: 'باقة إكسل' }).waitFor(); await page.getByText('Sara').first().waitFor(); await shot(page, 'a8-person');
    await host.waitForFunction(() => window.view?.remote?.getAudioTracks().length === 1);
    await sara.ask('finish', { callId: id }); await page.getByRole('heading', { name: 'شكرًا لحديثك مع Sara' }).waitFor(); await page.context().close(); await host.context().close();
    await rep.set({ status: 'offline', wrapUp: '' }, { merge: true });
  });

  await step('when the assistant answers first, it is the big button, also without a microphone', async () => {
    await sara.ask('saveSettings', { settings: { agent: { ...agent, first: true } } });
    page = await visit({ camera: false }); await page.getByRole('button', { name: /تحدث مع نور الآن/ }).click();
    await page.getByRole('heading', { name: 'لم يفتح الميكروفون' }).waitFor(); await page.getByRole('button', { name: 'اكتب بدلًا من الكلام' }).click();
    await eventually(() => google.last() !== session && google.last().texts.length, 'the assistant'); session = google.last();
    await page.getByLabel('اكتب رسالة').fill('مرحبا'); await page.keyboard.press('Enter'); await eventually(() => session.texts.includes('مرحبا'), 'the text'); assert.equal(session.audio, 0); await shot(page, 'a9-write-only');
    await page.getByRole('button', { name: 'إنهاء المكالمة' }).click(); await page.getByRole('alertdialog').getByRole('button', { name: 'إنهاء المكالمة' }).click(); await page.getByRole('heading', { name: 'شكرًا لحديثك مع نور' }).waitFor(); await page.context().close();
  });

  await step('when the voice service is down, the page says so and offers to try again', async () => {
    google.down = true; page = await visit({}); await page.getByRole('button', { name: /تحدث مع نور الآن/ }).click();
    await page.getByText('لم يرد المساعد').waitFor({ timeout: 15_000 }); google.down = false; const count = google.sessions.length;
    await page.getByRole('button', { name: 'حاول مرة أخرى' }).click(); await eventually(() => google.sessions.length > count && google.last().texts.length, 'the second try'); assert.ok(google.last().texts[0].includes('The line is back') || google.last().texts[0].includes('Greet'));
    await page.context().close();
  });
  assert.ok(!JSON.stringify(calls.map(call => call.operation)).includes('null')); assert.deepEqual(site.errors, []);
  console.log(`${total()} checks passed`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally {
  await (keyBefore ? keyRef.set(keyBefore) : keyRef.delete()); await site.close(); await google.close();
}
process.exit(process.exitCode ?? 0);
