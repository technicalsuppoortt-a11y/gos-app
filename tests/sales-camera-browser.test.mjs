// Coming into a call with the camera on or off and the microphone on or off, for both sides, and changing it during the call, between two real Chrome windows.
import assert from 'node:assert/strict';
import { db, eventually, person, startDashboard, step, switchTool, total } from './sales-desk-fixture.mjs';

await switchTool();
const sara = await person('Sara'), desk = db.doc(`salesDesks/${sara.tenantId}`);
await desk.collection('state').doc('limits').set({ reps: 5, minutes: 3000 });
const site = await startDashboard('sales-camera-test', { people: { sara }, owner: sara });
const { open, playing, shot } = site;
const dashboard = '/dashboard/ai-sales-agent';

/** Every request for a camera or microphone, and whether a camera is running now. */
const watchDevices = page => page.evaluate(() => {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  window.asks = []; window.cameras = [];
  navigator.mediaDevices.getUserMedia = async want => { window.asks.push(Object.keys(want).sort().join('+')); const got = await real(want); window.cameras.push(...got.getVideoTracks()); return got; };
});
const cameraRuns = page => page.evaluate(() => window.cameras.some(track => track.readyState === 'live'));
/** The other side's sound arrives and the page really plays it. A page can hold a live sound track and still be silent. */
const sound = (page, face = '.slv-remote') => page.evaluate(async face => { const audio = document.querySelector(`${face} + audio`), track = audio?.srcObject?.getAudioTracks()[0], before = audio?.currentTime; await new Promise(done => setTimeout(done, 300)); return Boolean(track) && track.readyState === 'live' && !track.muted && !audio.muted && audio.currentTime > before; }, face);
/** New pictures keep arriving, not only sound. */
const moving = async page => { const count = () => page.evaluate(() => { const video = document.querySelector('.slv-remote'); return video?.videoWidth ? video.getVideoPlaybackQuality().totalVideoFrames : 0; }); const before = await count(); await page.waitForTimeout(400); return before > 0 && await count() > before; };

/** How loud the other side is for this page. Chrome's test microphone beeps, so a silent line is really silent. */
const loud = (page, face) => page.evaluate(async face => {
  const context = new AudioContext(), meter = context.createAnalyser(), data = new Uint8Array(meter.fftSize); let most = 0;
  await context.resume(); context.createMediaStreamSource(document.querySelector(`${face} + audio`).srcObject).connect(meter);
  for (let i = 0; i < 60; i++) { await new Promise(done => setTimeout(done, 25)); meter.getByteTimeDomainData(data); for (const value of data) most = Math.max(most, Math.abs(value - 128)); }
  await context.close(); return most;
}, face);
/** The last step of loudness is only rounding. */
const silent = async (page, face) => await loud(page, face) < 3;
const REP = '.sdk-people .sdk-face-video:not(.sdk-mirror)', VISITOR = '.slv-remote';

try {
  let rep, visitor, slug;
  const cover = () => visitor.locator('.slv-cover[data-solid=true]');
  await step('a call can be answered without a camera, and the camera never turns on', async () => {
    rep = await open(`${dashboard}?as=sara`);
    await rep.getByRole('radio', { name: 'Available', exact: true }).click();
    await rep.getByText('Available: 1').waitFor();
    await watchDevices(rep);
    slug = (await desk.get()).data().slug;
    visitor = await open(`/live/${slug}?lang=en`, { phone: true });
    await visitor.getByRole('button', { name: /Start a video call/ }).click();
    await rep.getByRole('button', { name: 'Answer with camera' }).waitFor(); await shot(rep, 'c1-ringing-en');
    await rep.getByRole('link', { name: 'Go to CRM' }).click(); await rep.getByRole('alertdialog', { name: 'Incoming call' }).waitFor(); await shot(rep, 'c1-alert-en');
    await rep.getByRole('button', { name: 'Answer without camera' }).click();
    await visitor.getByText('Sara is talking to you without a camera').waitFor();
    await eventually(() => sound(visitor), 'the sound at the visitor');
    await playing(rep, '.sdk-people .sdk-face-video');
    await rep.getByText('They hear you. Your camera is off.').waitFor();
    assert.deepEqual(await rep.evaluate(() => window.asks), ['audio']);
    await shot(rep, 'c2-room-sound-en'); await shot(visitor, 'c3-visitor-sound-en');
  });

  await step('the camera can be turned on during the call, and off again', async () => {
    await rep.getByRole('button', { name: 'Turn camera on' }).click();
    await cover().waitFor({ state: 'hidden' });
    await playing(visitor, '.slv-remote');
    await eventually(() => moving(visitor), 'moving pictures at the visitor');
    await shot(rep, 'c4-room-camera-en');
    await rep.getByRole('button', { name: 'Turn camera off' }).click();
    await cover().waitFor();
    assert.equal(await cameraRuns(rep), false);
    assert.equal(await sound(visitor), true);
  });

  await step('it stays off when something is shown, and after the page is reloaded', async () => {
    await rep.getByRole('tab', { name: 'Folder' }).click();
    await rep.getByRole('button', { name: 'Send another link' }).click();
    await rep.getByLabel('Text on the screen').fill('Our prices'); await rep.getByLabel('Link', { exact: true }).fill('https://example.com/prices'); await rep.getByRole('button', { name: 'Show it to them' }).click();
    await visitor.getByText('Our prices').waitFor(); await cover().waitFor(); await shot(visitor, 'c5-visitor-link-en');
    rep.on('dialog', dialog => void dialog.accept().catch(() => undefined));
    await rep.reload();
    await rep.getByRole('button', { name: 'Return to the call' }).waitFor(); await watchDevices(rep);
    await rep.getByRole('button', { name: 'Return to the call' }).click();
    await rep.getByText('They hear you. Your camera is off.').waitFor(); await cover().waitFor();
    await eventually(() => sound(visitor), 'the sound after the reload');
    assert.deepEqual(await rep.evaluate(() => window.asks), ['audio']);
    await rep.getByRole('button', { name: 'Turn camera on' }).click();
    await cover().waitFor({ state: 'hidden' }); await eventually(() => moving(visitor), 'moving pictures after the reload');
  });

  /** The call ends, and the salesperson is free for the next one. */
  const finish = async () => { await visitor.getByRole('button', { name: 'End call', exact: true }).click(); await visitor.getByRole('alertdialog').getByRole('button', { name: 'End call' }).click(); await rep.getByRole('button', { name: 'Skip' }).click(); await visitor.context().close(); };
  /** A new visitor who chooses first, then presses the button. */
  const come = async (off, button, options = {}) => {
    visitor = await open(`/live/${slug}?lang=en`, { phone: true, ...options }); await visitor.getByRole('button', { name: 'Camera on' }).waitFor(); await watchDevices(visitor);
    for (const name of off) await visitor.getByRole('button', { name: `${name} on` }).click();
    if (options.shot) await shot(visitor, options.shot);
    await visitor.getByRole('button', { name: button }).click(); await rep.getByRole('button', { name: 'Answer with camera' }).waitFor();
  };
  const asks = () => visitor.evaluate(() => window.asks), room = () => rep.locator('.sdk-people .sdk-face').first();
  await step('a visitor can come in with the camera off: it is never asked for, they are heard, and they can turn it on later', async () => {
    await finish(); await come(['Camera'], /Start a voice call/, { shot: 'd1-visitor-camera-off-en' }); assert.deepEqual(await asks(), ['audio']);
    await rep.getByRole('button', { name: 'Answer with camera' }).click(); await playing(visitor, VISITOR); await eventually(() => sound(rep, REP), 'the visitor at the salesperson'); assert.ok(await loud(rep, REP) > 5); assert.equal(await room().getAttribute('data-sound-only'), 'true'); await shot(rep, 'd2-room-visitor-camera-off-en');
    await visitor.getByRole('button', { name: 'Turn camera on' }).click(); await playing(rep, REP); await eventually(async () => await room().getAttribute('data-sound-only') === 'false', 'the picture of the visitor'); await playing(visitor, '.slv-self-video'); assert.deepEqual(await asks(), ['audio', 'video']); await shot(visitor, 'd3-visitor-camera-on-en');
    await visitor.getByRole('button', { name: 'Turn camera off' }).click(); await eventually(async () => await room().getAttribute('data-sound-only') === 'true', 'no picture any more'); assert.equal(await cameraRuns(visitor), false); assert.ok(await loud(rep, REP) > 5);
  });
  await step('the visitor’s choice is still there after they reload the page', async () => {
    await visitor.reload(); await visitor.getByRole('button', { name: 'Back to your call' }).waitFor(); await watchDevices(visitor); await visitor.getByRole('button', { name: 'Back to your call' }).click(); await playing(visitor, VISITOR); assert.deepEqual(await asks(), ['audio']); await eventually(() => sound(rep, REP), 'the visitor after the reload');
    await finish();
  });
  await step('a visitor can come in with camera and microphone off: nothing is asked, they see and hear, and can talk when they want', async () => {
    await come(['Camera', 'Microphone'], /Start the call/, { shot: 'd4-visitor-both-off-en' }); assert.deepEqual(await asks(), []);
    await rep.getByRole('button', { name: 'Answer with camera' }).click(); await playing(visitor, VISITOR); await eventually(() => sound(visitor), 'the salesperson at the visitor'); assert.ok(await loud(visitor, VISITOR) > 5); await room().getByLabel('Microphone off').waitFor(); assert.ok(await silent(rep, REP)); await shot(rep, 'd5-room-visitor-mic-off-en');
    await visitor.getByRole('button', { name: 'Unmute microphone' }).click(); await room().getByLabel('Microphone off').waitFor({ state: 'detached' }); await eventually(async () => await loud(rep, REP) > 5, 'the visitor’s voice'); assert.deepEqual(await asks(), ['audio']);
    await visitor.getByRole('button', { name: 'Mute microphone' }).click(); await room().getByLabel('Microphone off').waitFor(); assert.ok(await silent(rep, REP)); await finish();
  });
  await step('a visitor can come in seen but not heard, and the salesperson with the microphone off, and each sees it', async () => {
    await come(['Microphone'], /Start a video call/); assert.deepEqual(await asks(), ['video']); await rep.getByRole('button', { name: 'Microphone on' }).click(); await shot(rep, 'd6-ringing-mic-off-en');
    await rep.getByRole('button', { name: 'Answer with camera' }).click(); await playing(rep, REP); await playing(visitor, VISITOR); await visitor.getByText('Microphone off').waitFor(); await rep.getByText('They cannot hear you. Your microphone is off.').waitFor(); assert.ok(await silent(visitor, VISITOR)); await shot(visitor, 'd7-visitor-sees-mic-off-en'); await shot(rep, 'd8-room-both-mics-off-en');
    await rep.reload(); await rep.getByRole('button', { name: 'Return to the call' }).click(); await rep.getByText('They cannot hear you. Your microphone is off.').waitFor(); await rep.locator('.sdk-live[data-live=true]').waitFor(); await eventually(() => sound(visitor), 'the new connection'); assert.ok(await silent(visitor, VISITOR));
    await rep.getByRole('button', { name: 'Unmute microphone' }).click(); await visitor.getByText('Microphone off').waitFor({ state: 'detached' }); await eventually(async () => await loud(visitor, VISITOR) > 5, 'the salesperson’s voice'); await finish();
  });
  await step('a browser that refuses the camera later says what to do, and the call goes on', async () => {
    await come(['Camera', 'Microphone'], /Start the call/, { camera: false }); await rep.getByRole('button', { name: 'Answer without camera' }).click(); await cover().waitFor(); await eventually(() => sound(visitor), 'the sound'); await visitor.getByRole('button', { name: 'Turn camera on' }).click(); await visitor.getByText('Allow the camera and microphone for this site, then try again.').waitFor(); assert.equal(await sound(visitor), true); await shot(visitor, 'd9-visitor-refused-en'); await finish();
  });
  await step('the choice is there in Arabic, Dutch and German, and fits a small phone', async () => {
    for (const [lang, name] of [['ar', 'الكاميرا مفتوحة'], ['nl', 'Camera aan'], ['de', 'Kamera an']]) { const page = await open(`/live/${slug}?lang=${lang}`, { phone: true }); await page.getByRole('button', { name }).click(); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.slv-join button')].every(button => button.offsetHeight > 40 && button.scrollWidth <= button.clientWidth + 1)), 'the words fit in their buttons'); await shot(page, `d10-choice-${lang}-phone`); await page.context().close(); }
  });

  assert.deepEqual(site.errors, []);
  console.log(`\n${total()} checks passed.`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally { await site.close(); process.exit(); }
