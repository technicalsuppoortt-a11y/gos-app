// The visitor's page of the AI Sales Agent in real Chrome windows, against the real server code and database.
import assert from 'node:assert/strict';
import { calls, db, eventually, person, start, step, switchTool, total } from './sales-desk-fixture.mjs';
import { appStyles } from './app-styles.mjs';

await switchTool();
const sara = await person('Sara');
await sara.ask('join', { name: 'Sara' });
await sara.ask('saveSettings', { settings: { language: 'en', contact: 'optional', fallbacks: [{ kind: 'details', on: true }, { kind: 'booking', on: true, slug: 'intro-call' }, { kind: 'video', on: false, url: '' }] } });
const desk = db.doc(`salesDesks/${sara.tenantId}`), { slug } = (await desk.get()).data();

// The visitor's page is the real one. The salesperson here is only the connection code; their own page has its own test.
const site = await start('sales-visitor-test', `
import React from 'react'; import { createRoot } from 'react-dom/client'; import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { i18nReady } from '/src/i18n/i18n.ts'; ${appStyles}
import { signIn, callBackend } from '/src/backend/firebase.ts';
import { CallBar } from '/src/pages/ai-sales-agent/CallBar.tsx';
import { executeButtonAction } from '/src/pages/button-actions.tsx';
import { LivePage } from '/src/pages/ai-sales-agent/LivePage.tsx';
import { HostSession } from '/src/pages/ai-sales-agent/callSession.ts';
import { openHost, randomKey, sendMessage, showToVisitor, watchMessages } from '/src/pages/ai-sales-agent/callStore.ts';
await i18nReady;
if (location.pathname === '/rep') {
  await signIn('${sara.email}');
  const media = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
  window.host = async id => {
    window.session?.end();
    window.session = new HostSession(id, media, view => { window.view = view; const video = document.querySelector('video'); if (video.srcObject !== view.remote) { video.srcObject = view.remote; video.play().catch(() => {}); } }, error => console.log(error.message),
      { onVideo: (outcome, route) => void callBackend('salesDesk', { operation: 'video', callId: id, outcome, route }) });
    await openHost(id, randomKey());
    watchMessages(id, next => { window.messages = next; }, () => {});
  };
  window.tools = { sendMessage, showToVisitor };
  document.body.innerHTML = '<video class="rep-video" muted playsinline></video>'; window.ready = true;
} else if (location.pathname === '/plain-site') {
  const script = document.createElement('script'); script.src = '/live-button.js'; script.dataset.desk = '${slug}'; script.dataset.text = 'كلمنا الآن'; document.body.append(script);
} else createRoot(document.getElementById('root')).render(React.createElement(BrowserRouter, null, React.createElement(Routes, null, React.createElement(Route, { path: '/s/:id', element: React.createElement(React.Fragment, null,
  React.createElement('button', { onClick: () => executeButtonAction({ id: 'b', type: 'Button', content: { destinationType: 'Talk to Us Now' } }, { tenantId: '${sara.tenantId}', assetId: 'funnel-7', pageName: 'Offer page' }) }, 'Talk to us'),
  React.createElement(CallBar, { tenantId: '${sara.tenantId}', language: 'ar', page: 'Offer page', assetId: 'funnel-7' })) }), React.createElement(Route, { path: '/live/:slug', element: React.createElement(LivePage) }), React.createElement(Route, { path: '*', element: React.createElement('h1', null, 'Another page') }))));
`, {
  // The Builder's own pickers are not part of this test.
  '/src/pages/AssetControls.tsx': 'export const AssetSelect = () => null;',
  '/src/components/media-storage/WorkspaceMediaPicker.tsx': 'export const WorkspaceMediaPickerButton = () => null;',
  '/src/backend/optInTools.ts': 'export const useHiddenTools = () => [];',
});
const { open, playing, shot } = site;
const available = () => desk.collection('reps').doc(sara.uid).set({ status: 'available', lastSeen: new Date(), wrapUp: '' }, { merge: true });
const onlyCall = async status => eventually(async () => (await desk.collection('calls').where('status', '==', status).get()).docs[0], `a ${status} call`);

try {
  await step('an unknown address says so, and nothing else', async () => {
    const page = await open('/live/nothing-here');
    await page.getByText('هذه الصفحة غير متاحة').waitFor();
    await page.context().close();
  });

  await step('with nobody on duty the visitor gets the other ways to reach the team, in Arabic too', async () => {
    const page = await open(`/live/${slug}`, { phone: true });
    await page.getByRole('heading', { name: 'We are not here at the moment' }).waitFor();
    await shot(page, 'v1-away-en');
    await page.getByLabel('Language').selectOption('ar');
    await page.getByRole('heading', { name: 'لسنا متاحين في هذه اللحظة' }).waitFor();
    assert.equal(await page.locator('main').getAttribute('dir'), 'rtl');
    await shot(page, 'v1-away-ar');
    await page.getByLabel('اسمك').fill('منى عادل');
    await page.getByLabel('رقم الهاتف').fill('0100 555 0101');
    await page.getByRole('button', { name: 'تواصلوا معي' }).click();
    await page.getByText('وصلتنا بياناتك').waitFor();
    const lead = await eventually(async () => (await db.collection(`tenants/${sara.tenantId}/leads`).get()).docs.find(doc => doc.data().name === 'منى عادل'), 'the lead');
    assert.equal(lead.data().stage, 'LEAD_CAPTURED');
    await page.context().close();
  });

  await available();
  const rep = await open('/rep');
  await rep.waitForFunction(() => window.ready);
  let page;
  await step('one press rings the team, and the ad that brought the visitor is kept', async () => {
    page = await open(`/live/${slug}?utm_source=instagram&utm_campaign=winter&from=https%3A%2F%2Fexample.com%2Fpricing&title=Pricing`, { phone: true });
    await page.getByText('A salesperson is free now').waitFor();
    await shot(page, 'v2-start-en');
    for (const [lang, press] of [['de', 'Videoanruf starten'], ['nl', 'Start een videogesprek']]) {
      await page.getByRole('combobox').first().selectOption(lang);
      await page.getByRole('button', { name: new RegExp(press) }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, lang);
      await shot(page, `v2-start-${lang}`);
    }
    await page.getByRole('combobox').first().selectOption('en');
    await page.getByRole('button', { name: /Start a video call/ }).click();
    await page.getByRole('heading', { name: 'Ringing the sales team' }).waitFor();
    await playing(page, '.slv-rings-video');
    const call = (await onlyCall('ringing')).data();
    assert.deepEqual({ ...call.source, referrer: undefined }, { utm_source: 'instagram', utm_campaign: 'winter', page: 'https://example.com/pricing', title: 'Pricing', referrer: undefined });
  });

  await step('while they wait they can mute, and leave a name and number', async () => {
    await page.getByLabel('Your name').fill('Ahmed Hassan');
    await page.getByLabel('Phone number').fill('+20 100 555 0102');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByText('Saved. If the call drops').waitFor();
    await page.getByRole('button', { name: 'Mute microphone' }).click();
    await shot(page, 'v3-ringing-en');
    assert.equal((await onlyCall('ringing')).data().visitor.name, 'Ahmed Hassan');
  });

  let callId;
  await step('when a salesperson answers, both see and hear each other, and a muted visitor stays muted', async () => {
    callId = (await onlyCall('ringing')).id;
    await sara.ask('accept', { callId });
    await page.getByRole('region', { name: 'Video call' }).waitFor();
    await rep.evaluate(id => window.host(id), callId);
    await playing(page, '.slv-remote');
    await playing(rep, '.rep-video');
    await page.getByRole('button', { name: 'Unmute microphone' }).waitFor();
    assert.equal(await page.evaluate(() => window.peers.at(-1).getSenders().find(sender => sender.track?.kind === 'audio').track.enabled), false);
    await page.getByRole('button', { name: 'Unmute microphone' }).click();
    await shot(page, 'v4-call-en');
    await eventually(async () => (await desk.collection('calls').doc(callId).get()).data().video === 'connected', 'the video result on the call');
  });

  await step('slides, offers and a folder appear on the visitor\'s phone', async () => {
    const show = value => rep.evaluate(([id, shown]) => window.tools.showToVisitor(id, shown), [callId, value]);
    const next = page.waitForRequest('https://files.example.com/second-slide.png');
    await show({ kind: 'slide', title: 'Every visitor meets your team', body: 'They press one button on your page and you are on their screen.', step: 1, steps: 3, ahead: 'https://files.example.com/second-slide.png' });
    await page.getByRole('heading', { name: 'Every visitor meets your team' }).waitFor();
    await next;
    await shot(page, 'v5-slide-en');
    await show({ kind: 'offer', title: 'Everything to get started', lines: [{ label: 'On our website', value: '1,200 EGP a month' }, { label: 'Setup with our team', value: '800 EGP' }], price: '1,500 EGP', button: 'Start now', url: 'https://pay.example.com/x' });
    assert.equal(await page.getByRole('link', { name: 'Start now' }).getAttribute('href'), 'https://pay.example.com/x');
    await shot(page, 'v6-offer-en');
    await show({ kind: 'folder', files: [{ id: 'a', kind: 'pdf', title: 'Price list', url: 'https://files.example.com/p.pdf' }, { id: 'b', kind: 'image', title: 'Unsafe', url: 'javascript:alert(1)' }] });
    await page.getByRole('link', { name: 'Price list' }).waitFor();
    assert.equal(await page.getByRole('link', { name: 'Unsafe' }).count(), 0);
    await shot(page, 'v7-folder-en');
  });

  await step('a shared screen starts with no new connection', async () => {
    const before = await page.evaluate(() => window.peers.length), limits = () => rep.evaluate(() => window.session.peer.pc.getTransceivers().filter(line => line.receiver.track.kind === 'video').map(line => { const { maxBitrate, scaleResolutionDownBy, priority } = line.sender.getParameters().encodings[0]; return { maxBitrate, scaleResolutionDownBy, priority }; }));
    await rep.evaluate(id => window.tools.showToVisitor(id, { screen: true }), callId); await page.getByText('Their screen is opening…').waitFor();
    await rep.evaluate(async id => {
      const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 360; const draw = canvas.getContext('2d');
      window.painting = setInterval(() => { draw.fillStyle = '#5B21B6'; draw.fillRect(0, 0, 640, 360); draw.fillStyle = '#fff'; draw.font = '40px sans-serif'; draw.fillText('My screen ' + Date.now() % 1000, 60, 190); }, 60);
      await window.session.shareScreen(canvas.captureStream(15).getVideoTracks()[0]); await window.tools.showToVisitor(id, { screen: true });
    }, callId);
    await playing(page, '.slv-screen'); await page.getByText('Their screen is opening…').waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => window.peers.length), before);
    assert.deepEqual(await limits(), [{ maxBitrate: 200_000, scaleResolutionDownBy: 2, priority: 'low' }, { maxBitrate: 2_500_000, scaleResolutionDownBy: undefined, priority: 'high' }], 'the screen goes before the camera');
    await shot(page, 'v8-screen-en');
    await rep.evaluate(async id => { clearInterval(window.painting); await window.session.shareScreen(null); await window.tools.showToVisitor(id, {}); }, callId);
    await page.locator('.slv-screen').waitFor({ state: 'detached' });
    const [camera] = await limits(); assert.deepEqual([camera.maxBitrate, camera.scaleResolutionDownBy], [undefined, 1], 'the camera is itself again');
  });

  await step('they can write to each other', async () => {
    await rep.evaluate(id => window.tools.sendMessage(id, 'host', 'Here is the link: https://example.com/offer'), callId);
    await page.getByRole('button', { name: 'Chat, 1 new' }).click();
    await page.getByRole('link', { name: 'https://example.com/offer' }).waitFor();
    await page.getByRole('textbox', { name: 'Write a message' }).fill('Thank you, شكرًا');
    await page.keyboard.press('Enter');
    await rep.waitForFunction(() => window.messages?.length === 2 && window.messages[1].text === 'Thank you, شكرًا' && window.messages[1].from === 'guest');
    await shot(page, 'v9-chat-en');
    await page.getByRole('button', { name: 'Close the chat' }).click();
  });

  await step('the visitor can look at the page and come back, and a reload brings the same call back', async () => {
    await page.getByRole('button', { name: 'Back to the page' }).click();
    await page.getByText('Sara is still on your call.').waitFor();
    await shot(page, 'v10-back-en');
    await page.getByRole('button', { name: 'Back to your call' }).click();
    await playing(page, '.slv-remote');
    await page.reload();
    await page.getByText('Sara is still on your call.').waitFor();
    await page.getByRole('button', { name: 'Back to your call' }).click();
    await playing(page, '.slv-remote');
    await playing(rep, '.rep-video');
    assert.equal((await desk.collection('calls').get()).docs.filter(doc => doc.data().status === 'live').length, 1);
  });

  await step('when the salesperson reloads, the video comes back by itself', async () => {
    await rep.reload();
    await rep.waitForFunction(() => window.ready);
    await rep.evaluate(id => window.host(id), callId);
    await playing(rep, '.rep-video');
    await playing(page, '.slv-remote');
  });

  await step('ending asks first, then says thank you', async () => {
    await page.getByRole('button', { name: 'End call' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'End call' }).click();
    await page.getByRole('heading', { name: 'Thank you for talking to Sara' }).waitFor();
    await eventually(async () => (await desk.collection('calls').doc(callId).get()).data().status === 'ended', 'the end on the server');
    const saved = await eventually(async () => { const data = (await desk.collection('calls').doc(callId).get()).data(); return data.chat && data; }, 'the saved chat');
    assert.equal(saved.chat.length, 2);
    await shot(page, 'v11-thanks-en');
    await page.context().close();
  });

  await step('a phone that blocks the camera can still join with chat, and sees the salesperson', async () => {
    await available();
    const blocked = await open(`/live/${slug}?lang=ar`, { phone: true, camera: false, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0' });
    await blocked.getByRole('button', { name: /ابدأ مكالمة فيديو/ }).click();
    await blocked.getByRole('heading', { name: 'لم تفتح الكاميرا' }).waitFor();
    await blocked.getByText('فتح في المتصفح', { exact: false }).first().waitFor();
    await shot(blocked, 'v12-camera-ar');
    await blocked.getByRole('button', { name: 'شاهد واكتب في المحادثة' }).click();
    const id = (await onlyCall('ringing')).id;
    await sara.ask('accept', { callId: id });
    await rep.evaluate(callId_ => window.host(callId_), id);
    await playing(blocked, '.slv-remote');
    await shot(blocked, 'v13-call-ar');
    await sara.ask('finish', { callId: id });
    await blocked.getByRole('heading', { name: 'شكرًا لحديثك مع Sara' }).waitFor();
    await blocked.context().close();
  });

  await step('nobody answers: the visitor is offered a time or a call back', async () => {
    await available();
    const waiting = await open(`/live/${slug}`, { phone: true });
    await waiting.getByRole('button', { name: /Start a video call/ }).click();
    const id = (await onlyCall('ringing')).id;
    await sara.ask('decline', { callId: id });
    await waiting.getByRole('heading', { name: 'Everyone is busy right now' }).waitFor();
    await shot(waiting, 'v14-options-en');
    await waiting.getByRole('region', { name: 'Pick a time' }).scrollIntoViewIfNeeded();
    { const frame = waiting.locator('.slv-inplace iframe'); await frame.waitFor(); assert.match(await frame.getAttribute('src'), /^\/book\/intro-call\?in=call/); assert.ok(!calls.some(call => call.operation === 'chose'), 'seeing it is not choosing it'); await (await (await frame.elementHandle()).contentFrame()).evaluate(() => window.parent.postMessage({ source: 'gos-booking', step: 'form' }, window.location.origin)); }
    await eventually(async () => calls.some(call => call.operation === 'chose' && call.kind === 'booking'), 'the choice being counted');
    await waiting.context().close();
  });
  await step('the Builder button and the code for other websites open the call page, and going back brings a way to return', async () => {
    const other = await open('/plain-site?utm_source=tiktok', { phone: true });
    const link = new URL(await other.getByRole('link', { name: 'كلمنا الآن' }).getAttribute('href'));
    assert.equal(link.pathname, `/live/${slug}`);
    assert.equal(link.searchParams.get('utm_source'), 'tiktok');
    await other.context().close();

    await available();
    const site_ = await open('/s/funnel-7?utm_source=google&utm_campaign=eid', { phone: true });
    await site_.getByRole('button', { name: 'Talk to us' }).click();
    await site_.waitForURL('**/live/~**');
    await site_.getByRole('button', { name: /Start a video call/ }).click();
    const ringing = await onlyCall('ringing');
    assert.equal(ringing.data().source.assetId, 'funnel-7');
    assert.equal(ringing.data().source.utm_campaign, 'eid');
    await sara.ask('accept', { callId: ringing.id });
    await rep.evaluate(id => window.host(id), ringing.id);
    await playing(site_, '.slv-remote');
    await site_.goBack();
    await site_.getByText('Sara ما زال معك على المكالمة.').waitFor();
    await shot(site_, 'v15-bar-ar');
    await site_.getByRole('link', { name: 'العودة إلى المكالمة' }).click();
    await site_.getByRole('button', { name: 'Back to your call' }).click();
    await playing(site_, '.slv-remote');
    await sara.ask('finish', { callId: ringing.id });
    await site_.getByRole('heading', { name: 'Thank you for talking to Sara' }).waitFor();
    await site_.context().close();
  });
  assert.deepEqual(site.errors, []);
  console.log(`${total()} passed`);
} catch (error) { process.exitCode = 1; console.log('FAIL'); await site.report(error); } finally { await site.close(); process.exit(process.exitCode ?? 0); }
