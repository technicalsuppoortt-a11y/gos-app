// Recording with the visitor's yes, listening back, and a manager on a live call, between real Chrome windows. Needs the Auth, Firestore and Storage emulators.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { db, eventually, person, startDashboard, step, switchTool, total } from './sales-desk-fixture.mjs';
import { fakeOpenAi, OPENAI_KEY } from './sales-agent-openai.mjs';
import { writeText } from '../functions/sales-desk-recordings.js';
import { forgetVoice } from '../functions/sales-desk-voice.js';
const bucket = createRequire(new URL('../functions/package.json', import.meta.url))('firebase-admin/storage').getStorage().bucket();

const openai = await fakeOpenAi(), kept = ['salesDeskAdmins/platform', 'salesDeskAdmins/openai', 'salesDeskAdmins/google'], before = await Promise.all(kept.map(async path => [path, (await db.doc(path).get()).data()]));
await db.doc('salesDeskAdmins/platform').set({ transcripts: true }, { merge: true }); await db.doc('salesDeskAdmins/openai').set({ key: OPENAI_KEY, ending: OPENAI_KEY.slice(-4) }); await db.doc('salesDeskAdmins/google').delete(); forgetVoice();
await switchTool();
const omar = await person('Omar'), sara = await person('Sara', { scope: omar.tenantId }), desk = db.doc(`salesDesks/${omar.tenantId}`);
await desk.collection('state').doc('limits').set({ reps: 5, minutes: 3000 });
const site = await startDashboard('sales-recording-test', { people: { omar, sara }, owner: omar });
const { open, playing, shot } = site, dashboard = '/dashboard/ai-sales-agent';
const callOf = async id => (await desk.collection('calls').doc(id).get()).data(), rowOf = async id => (await desk.collection('recordings').doc(id).get()).data();

/** A microphone that is silent until the test speaks. Each person has their own pitch, so it is clear who is heard. */
const withVoice = (page, pitch) => page.evaluate(pitch => {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices), context = new AudioContext(), voice = context.createOscillator(), level = context.createGain(), out = context.createMediaStreamDestination();
  voice.frequency.value = pitch; level.gain.value = 0; voice.connect(level).connect(out); voice.start(); window.sources = [];
  window.say = async ms => { level.gain.value = 0.35; await new Promise(done => setTimeout(done, ms)); level.gain.value = 0; await new Promise(done => setTimeout(done, 1100)); };
  navigator.mediaDevices.getUserMedia = async want => { const got = want.video ? await real({ video: want.video }) : new MediaStream(); if (want.audio) got.addTrack(out.stream.getAudioTracks()[0].clone()); return got; };
}, pitch);
/** How strong this pitch is in what the page plays. */
const hears = (page, selector, pitch, ms = 900) => page.evaluate(async ([selector, pitch, ms]) => {
  const context = new AudioContext({ sampleRate: 48000 }), meter = context.createAnalyser(); meter.fftSize = 8192; meter.smoothingTimeConstant = 0; const data = new Uint8Array(meter.frequencyBinCount); let most = 0;
  await context.resume(); for (const audio of document.querySelectorAll(selector)) if (audio.srcObject?.getAudioTracks().length && !audio.paused) context.createMediaStreamSource(audio.srcObject).connect(meter);
  for (const until = performance.now() + ms; performance.now() < until;) { await new Promise(done => setTimeout(done, 40)); meter.getByteFrequencyData(data); const at = Math.round(pitch / (48000 / 8192)); most = Math.max(most, ...data.slice(at - 1, at + 2)); }
  await context.close(); return most;
}, [selector, pitch, ms]);
const heard = async (from, page, pitch, selector = 'audio') => { const talking = from.evaluate(() => window.say(1200)); const level = await hears(page, selector, pitch); await talking; return level > 120; };
const SARA = 440, MONA = 880, OMAR = 1500;

try {
  let boss, rep, visitor, slug, first;
  const come = async (options = {}) => {
    visitor = await open(`/live/${slug}?lang=en`, { phone: true, ...options }); await withVoice(visitor, MONA);
    await visitor.getByRole('button', { name: /Start a video call/ }).click(); await rep.getByRole('button', { name: 'Answer with camera' }).click(); await playing(visitor, '.slv-remote'); await playing(rep, '.sdk-people .sdk-face-video:not(.sdk-mirror)');
    return (await desk.collection('calls').orderBy('createdAt', 'desc').limit(1).get()).docs[0].id;
  };
  const finish = async () => { await rep.getByRole('button', { name: 'End the call' }).click(); await rep.getByRole('button', { name: 'End call', exact: true }).click(); await rep.getByRole('button', { name: 'Skip' }).click(); await rep.getByText('You are taking calls').waitFor(); await visitor.close(); };
  const question = () => visitor.getByRole('group', { name: 'May we record the sound of this call?' });

  await step('a manager switches recording and listening on, after confirming that it is allowed', async () => {
    boss = await open(`${dashboard}?as=omar&tab=settings&part=recording`); rep = await open(`${dashboard}?as=sara`); await withVoice(rep, SARA); await withVoice(boss, OMAR);
    assert.equal(await rep.getByRole('button', { name: 'Coaching' }).count(), 0);
    await boss.getByRole('switch', { name: 'Record calls with your team' }).click(); assert.equal(await boss.getByLabel('What is recorded').inputValue(), 'team', 'sound and video at first'); await boss.getByLabel('What is recorded').selectOption('none'); await boss.getByRole('switch', { name: 'Write down what was said' }).click(); await boss.getByLabel('Delete recordings after').fill('60'); await boss.getByRole('switch', { name: 'Managers may listen to live calls' }).click();
    await boss.getByRole('button', { name: 'Save settings' }).click(); assert.equal((await desk.get()).data().recording.on, false, 'the box is not ticked');
    await boss.getByRole('checkbox', { name: /I confirm that my team knows/ }).check(); await boss.getByRole('heading', { name: 'Recording and listening' }).scrollIntoViewIfNeeded(); await shot(boss, 'e1-settings-en');
    await boss.getByRole('button', { name: 'Save settings' }).click(); await boss.getByText('Confirmed by Omar').waitFor(); assert.deepEqual((await desk.get()).data().recording, { on: true, ask: true, days: 60, text: true, picture: 'none', ai: 'none' });
    await rep.getByRole('button', { name: 'Coaching' }).waitFor(); await rep.getByRole('radio', { name: 'Available', exact: true }).click(); slug = (await desk.get()).data().slug; await boss.goto(`${site.origin}${dashboard}`); await withVoice(boss, OMAR);
  });

  await step('the page says it before the call, and nothing is recorded until the visitor says yes', async () => {
    const page = await open(`/live/${slug}?lang=en`, { phone: true }); await page.getByText('We ask before we record the sound. You can say no. A colleague may listen to the call to help.').waitFor(); await shot(page, 'e2-page-en'); await page.close();
    first = await come(); await question().waitFor(); await rep.getByText('Asking if we may record').waitFor(); await shot(visitor, 'e3-question-en'); assert.equal(await rowOf(first), undefined);
    await question().getByRole('button', { name: 'Yes' }).click(); await visitor.getByText('Recording sound').waitFor(); await rep.getByText('Recording sound').waitFor(); await shot(visitor, 'e4-visitor-recording-en');
    await rep.evaluate(() => window.say(1500)); await visitor.evaluate(() => window.say(2500)); await rep.evaluate(() => window.say(1000));
  });

  await step('a manager listens: the salesperson sees it, the visitor was told, and nobody hears the manager', async () => {
    await boss.getByRole('heading', { name: 'Calls going on now' }).waitFor(); await shot(boss, 'e5-live-calls-en'); await boss.getByRole('button', { name: 'Listen' }).click();
    await rep.getByText('Your manager Omar is listening').waitFor(); await visitor.getByText('A colleague may listen').waitFor(); await boss.locator('.sdk-coaching .sdk-live[data-live=true]').waitFor();
    assert.ok(await heard(visitor, boss, MONA), 'the visitor at the manager'); assert.ok(await heard(rep, boss, SARA), 'the salesperson at the manager');
    assert.equal(await boss.getByRole('button', { name: 'Talk to Sara' }).isDisabled(), true); assert.equal((await boss.evaluate(() => document.querySelector('.sdk-coaching').innerText)).includes('They cannot hear you. Sara sees that you are listening.'), true);
  });
  await step('a note reaches only the salesperson, who alone decides whether the manager may talk to them', async () => {
    await boss.getByLabel('Your note').fill('Offer the three payments'); await boss.keyboard.press('Enter'); await rep.getByText('Offer the three payments').waitFor(); await boss.locator('.sdk-note-side li').getByText('Offer the three payments').waitFor(); assert.equal(await visitor.getByText('Offer the three payments').count(), 0);
    await rep.getByRole('button', { name: 'Let them talk to me' }).click(); await boss.getByRole('button', { name: 'Talk to Sara' }).click(); await boss.getByRole('button', { name: 'Sara hears you' }).waitFor(); await shot(boss, 'e6-listening-en'); await shot(rep, 'e7-room-listened-en');
    assert.ok(await heard(boss, rep, OMAR), 'the manager at the salesperson'); assert.ok(!await heard(boss, visitor, OMAR), 'the visitor must not hear the manager');
    await rep.getByRole('button', { name: 'Stop their voice' }).click(); await boss.getByRole('button', { name: 'Talk to Sara' }).waitFor(); assert.ok(!await heard(boss, rep, OMAR)); await boss.getByRole('button', { name: 'Stop listening' }).click(); await rep.getByText('Your manager Omar is listening').waitFor({ state: 'detached' });
  });

  await step('a manager joins openly: all three see and hear each other', async () => {
    await boss.getByRole('button', { name: 'Join with camera' }).click(); await visitor.getByRole('group', { name: 'Omar is on the call too' }).waitFor(); await playing(visitor, '.slv-colleague-video'); await rep.getByText('Omar joined the call').waitFor(); await playing(rep, '.sdk-people .sdk-face:nth-of-type(3) .sdk-face-video');
    assert.ok(await heard(boss, visitor, OMAR), 'the manager at the visitor'); assert.ok(await heard(boss, rep, OMAR), 'the manager at the salesperson'); assert.ok(await heard(visitor, boss, MONA), 'the visitor at the manager'); assert.ok(await heard(rep, boss, SARA), 'the salesperson at the manager');
    await shot(boss, 'e8-joined-en'); await shot(visitor, 'e9-visitor-joined-en'); await shot(rep, 'e10-room-joined-en');
    await boss.getByRole('button', { name: 'Turn camera off' }).click(); await visitor.locator('.slv-colleague .slv-letter').waitFor(); await rep.locator('.sdk-people .sdk-face .slv-letter').waitFor();
    await boss.getByRole('button', { name: 'Leave the call' }).click(); await visitor.locator('.slv-colleague').waitFor({ state: 'detached' }); assert.ok(await heard(visitor, rep, MONA), 'the call itself goes on');
  });

  await step('after the call the recording is there, with who said what', async () => {
    await rep.getByRole('button', { name: 'End the call' }).click(); await rep.getByRole('button', { name: 'End call', exact: true }).click(); await visitor.getByText('The recording of this call is deleted after 60 days.').waitFor(); await shot(visitor, 'e11-goodbye-en');
    await eventually(async () => (await rowOf(first))?.status === 'ready', 'the last part', 15_000); const row = await rowOf(first), long = row.turns.filter(turn => turn.file);
    assert.equal(row.text, 'waiting'); assert.deepEqual(long.slice(0, 3).map(turn => turn.who), ['us', 'them', 'us']); assert.ok(Math.abs(long[1].to - long[1].at - 2500) < 700, `the visitor spoke 2.5 seconds, not ${long[1].to - long[1].at} ms`); assert.ok(row.takes[0].seconds > 15); assert.ok(row.talk.us > 0 && row.talk.them > 0);
    const words = { us: ['Hello Mona, which course do you want?', 'You can pay in three parts.'], them: ['English for my daughter. Is it expensive?'] }, order = [...long].sort((a, b) => a.at - b.at), count = { us: 0, them: 0 }, sizes = [];
    openai.hears = piece => { sizes.push(piece.size); return 'A few more words.'; }; openai.writes = { summary: 'Mona wants an English course for her daughter and asked about the price.', next: 'Send the price list tomorrow', questions: [0], objections: [{ line: 1, about: 'Worried about the price' }] };
    assert.equal(await writeText(db, { tenantId: omar.tenantId, callId: first, bucket }), 'done'); assert.ok(sizes.every(size => size > 500), 'every turn has sound in it');
    // The stand-in cannot know which turn it got, because they are sent together.
    const lines = (await rowOf(first)).lines.map(line => ({ ...line, text: words[line.who][count[line.who]++] ?? line.text })); assert.equal(lines.length, order.length); await desk.collection('recordings').doc(first).update({ lines, 'objections': [{ line: 1, about: 'Worried about the price', text: lines[1].text }], questions: [{ line: 0, text: lines[0].text }] });
    await rep.getByRole('button', { name: 'Skip' }).click(); await rep.getByText('You are taking calls').waitFor();
  });
  await step('it plays, a press on a line jumps to it, and the salesperson hears their own calls', async () => {
    await rep.getByRole('button', { name: 'Listen' }).click(); const view = rep.getByRole('dialog', { name: 'Recording of a call' }), player = () => rep.evaluate(() => { const audio = document.querySelector('.sdk-player audio'); return { at: audio.currentTime, on: !audio.paused, long: audio.duration }; });
    await view.getByText('Mona wants an English course').waitFor(); await view.getByRole('button', { name: 'Play' }).click(); await eventually(async () => (await player()).at > 0.6, 'the sound plays'); assert.ok(Number.isFinite((await player()).long)); assert.equal(await view.getByRole('button', { name: 'Delete now' }).count(), 0, 'only a manager deletes');
    const saved = await rowOf(first), last = saved.lines[saved.lines.length - 1]; await view.locator('.sdk-lines button').last().click(); const now = await eventually(async () => { const { at } = await player(); return at > last.at / 1000 - 0.6 && at; }, 'the jump'); assert.ok(now < last.at / 1000 + 2, `${now} for ${last.at}`); await view.locator('.sdk-lines button').last().and(rep.locator('[aria-current=true]')).waitFor();
    await view.getByRole('button', { name: 'Speed: 1' }).click(); assert.equal(await rep.evaluate(() => document.querySelector('.sdk-player audio').playbackRate), 1.5); await view.getByRole('slider').fill('1'); await eventually(async () => (await player()).at < 4, 'the slider'); await shot(rep, 'e12-recording-en'); await rep.keyboard.press('Escape'); await view.waitFor({ state: 'detached' });
  });
  await step('the coaching page shows what happened, without a score, and a quote opens the call at that moment', async () => {
    await boss.getByRole('button', { name: 'Coaching' }).click(); await boss.getByRole('heading', { name: 'What held customers back' }).waitFor(); await boss.getByText('Worried about the price').waitFor(); await shot(boss, 'e13-coaching-en');
    await boss.getByRole('button', { name: /^Hear it: English for my daughter/ }).click(); const row = await rowOf(first); await eventually(() => boss.evaluate(at => { const audio = document.querySelector('.sdk-player audio'); return audio && audio.currentTime > at / 1000 - 0.6 && !audio.paused; }, row.lines[1].at), 'it starts at the line');
    await boss.getByRole('button', { name: 'Close' }).click();
  });

  await step('a no is a no: the call goes on and nothing is kept. A yes that is taken back deletes what was there', async () => {
    let id = await come(); await question().getByRole('button', { name: 'No' }).click(); await rep.getByText('They said no to recording').waitFor(); assert.ok(await heard(visitor, rep, MONA)); assert.equal(await rowOf(id), undefined); await finish(); assert.equal(await rowOf(id), undefined);
    id = await come(); await question().getByRole('button', { name: 'Yes' }).click(); await visitor.getByText('Recording sound').waitFor(); await eventually(() => rowOf(id), 'it records'); await visitor.locator('.slv-recording').getByRole('button', { name: 'Stop' }).click(); await visitor.getByRole('button', { name: 'Yes, stop and delete it' }).click();
    await rep.getByText('They said no to recording').waitFor(); await visitor.getByText('Recording sound').waitFor({ state: 'detached' }); await eventually(async () => !await rowOf(id), 'it is deleted'); assert.equal((await bucket.getFiles({ prefix: `salesRecordings/${omar.tenantId}/${id}/` }))[0].length, 0); assert.ok(await heard(visitor, rep, MONA)); await finish(); assert.equal((await callOf(id)).recording.state, 'deleted');
  });
  await step('a reload in the middle goes on in a second piece, and the salesperson can stop recording', async () => {
    const id = await come(); await question().getByRole('button', { name: 'Yes' }).click(); await rep.getByText('Recording sound').waitFor(); await rep.evaluate(() => window.say(900)); rep.on('dialog', dialog => void dialog.accept().catch(() => undefined));
    await rep.reload(); await withVoice(rep, SARA); await rep.getByRole('button', { name: 'Return to the call' }).click(); await rep.getByText('Recording sound').waitFor(); await rep.evaluate(() => window.say(900)); await rep.getByRole('button', { name: 'Stop recording' }).click(); await rep.getByText('The recording is saved').waitFor();
    await eventually(async () => (await rowOf(id))?.status === 'ready', 'it is closed', 15_000); const row = await rowOf(id); assert.equal(row.takes.length, 2); assert.ok(row.takes[1].at > 0); await visitor.getByText('Recording sound').waitFor({ state: 'detached' }); await finish();
  });

  await step('without a question: the visitor reads it above the button, sees it the whole time, and has no way to stop or delete it', async () => {
    const admin = await open(`${dashboard}?as=omar&tab=settings&part=recording`); await admin.getByLabel('What the visitor can do').selectOption('told'); await admin.getByRole('checkbox', { name: /I have checked that the law allows this/ }).check(); await admin.getByRole('heading', { name: 'Recording and listening' }).scrollIntoViewIfNeeded(); await shot(admin, 'e18-told-settings-en');
    await admin.getByRole('button', { name: 'Save settings' }).click(); await eventually(async () => (await desk.get()).data().recording.ask === false, 'it is saved'); await admin.close();
    for (const lang of ['ar', 'nl', 'de']) { const page = await open(`/live/${slug}?lang=${lang}`, { phone: true }); await page.locator('.slv-told').first().waitFor(); await shot(page, `e19-told-page-${lang}-phone`); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${lang} page fits`); await page.close(); }
    const id = await come(); await visitor.getByText('Recording sound').waitFor(); await rep.getByText('Recording sound').waitFor(); assert.equal(await question().count(), 0); assert.equal(await visitor.locator('.slv-recording button').count(), 0); await shot(visitor, 'e20-told-call-en'); await visitor.evaluate(() => window.say(900));
    await rep.getByRole('button', { name: 'End the call' }).click(); await rep.getByRole('button', { name: 'End call', exact: true }).click(); await visitor.getByText('The recording of this call is deleted after 60 days.').waitFor(); assert.equal(await visitor.getByRole('button', { name: 'Delete it now' }).count(), 0); await shot(visitor, 'e21-told-goodbye-en');
    await eventually(async () => (await rowOf(id))?.status === 'ready', 'it is kept', 15_000); await rep.getByRole('button', { name: 'Skip' }).click(); await rep.getByText('You are taking calls').waitFor(); await visitor.close();
    // Someone who pressed on another page has not read it there, so they press here.
    const joined = await open(`/live/${slug}?lang=en&form=${"a".repeat(32)}&join=sound`); await joined.locator('.slv-told').first().waitFor(); await joined.getByRole('button', { name: /Start a voice call/ }).waitFor(); await joined.close();
  });

  await step('sound and video: only a sign for the visitor, and the film shows what was shared and who was there', async () => {
    const look = { kind: 'slide', button: '', price: '', url: '' };
    await desk.update({ items: [{ id: 'one', ...look, title: 'What you get', body: 'Everything for your shop in one place.', look: 'list', lines: [{ label: 'A page that sells', value: 'Ready in a day' }, { label: 'Your own calendar', value: '' }] }, { id: 'two', ...look, title: 'الأسعار', body: '', look: 'prices', lines: [{ label: 'شهري', value: '500 جنيه' }, { label: 'سنوي', value: '5000 جنيه' }] }] });
    const admin = await open(`${dashboard}?as=omar&tab=settings&part=recording`); await admin.getByLabel('What is recorded').selectOption('all'); await admin.getByRole('button', { name: 'Save settings' }).click(); assert.equal((await desk.get()).data().recording.picture, 'none', 'a picture needs a new yes');
    await admin.getByRole('checkbox', { name: /I confirm that my team knows/ }).check(); await admin.getByRole('checkbox', { name: /I have checked that the law allows this/ }).check(); await admin.getByRole('heading', { name: 'Recording and listening' }).scrollIntoViewIfNeeded(); await shot(admin, 'f1-video-settings-en');
    await admin.getByRole('button', { name: 'Save settings' }).click(); await eventually(async () => (await desk.get()).data().recording.picture === 'all', 'it is saved'); await admin.close();
    for (const lang of ['ar', 'nl', 'de', 'en']) { const page = await open(`/live/${slug}?lang=${lang}`, { phone: true }); await page.locator('.slv-told').first().waitFor(); await shot(page, `f2-video-page-${lang}-phone`); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${lang} page fits`); await page.close(); }
    const id = await come(); await visitor.getByText('Sara is recording sound and video').waitFor(); await rep.getByText('Recording sound and video').waitFor(); assert.equal(await visitor.locator('.slv-recording button').count(), 0); await shot(visitor, 'f3-video-call-en');
    await rep.waitForTimeout(1500); await rep.getByRole('button', { name: 'Show slides' }).click(); await visitor.getByText('A page that sells').waitFor(); await visitor.evaluate(() => window.say(1500)); await rep.getByRole('dialog', { name: /On a call with/ }).getByRole('button', { name: 'Next', exact: true }).first().click(); await visitor.getByText('500 جنيه').waitFor(); await rep.evaluate(() => window.say(1500));
    await rep.getByRole('button', { name: 'Share my screen' }).click(); await playing(visitor, '.slv-screen'); await rep.waitForTimeout(2500); await shot(rep, 'f4-video-room-en');
    await rep.getByRole('button', { name: 'End the call' }).click(); await rep.getByRole('button', { name: 'End call', exact: true }).click(); await visitor.getByText('The recording of this call is deleted after 60 days.').waitFor(); assert.equal(await visitor.getByRole('button', { name: 'Delete it now' }).count(), 0); await visitor.close();
    const row = await eventually(async () => { const saved = await rowOf(id); return saved?.status === 'ready' && saved; }, 'the film is saved', 20_000); assert.equal(row.takes[0].type, 'video/webm'); assert.equal((await callOf(id)).recording.video, true); assert.ok(row.turns.some(turn => turn.who === 'them')); await rep.getByRole('button', { name: 'Skip' }).click(); await rep.getByText('You are taking calls').waitFor();
    await rep.getByRole('button', { name: 'Watch' }).first().click(); const view = rep.getByRole('dialog', { name: 'Recording of a call' }), film = view.locator('.sdk-playback video'); await view.locator('.sdk-play:not(:disabled)').waitFor();
    const size = await film.evaluate(video => ({ width: video.videoWidth, height: video.videoHeight, long: video.duration })); assert.deepEqual([size.width, size.height], [1600, 900]); assert.ok(size.long > 8 && size.long < 60, `${size.long} seconds`);
    // Every scene is looked at: the two people, a slide, the Arabic slide, the shared screen.
    const seen = async at => { await view.getByRole('slider').fill(String(at)); await rep.waitForTimeout(500); return film.evaluate(video => { const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 90; const ctx = canvas.getContext('2d'); ctx.drawImage(video, 0, 0, 160, 90); const at = (x, y, width, height) => { const { data } = ctx.getImageData(x, y, width, height), sum = [0, 0, 0]; for (let i = 0; i < data.length; i += 4) for (const c of [0, 1, 2]) sum[c] += data[i + c]; return sum.map(value => value / (data.length / 4)); }; return { at: video.currentTime, stage: at(5, 5, 115, 80), them: at(130, 30, 24, 14) }; }); };
    const scenes = []; for (let at = 0.5; at < size.long; at += 1.5) { scenes.push(await seen(at)); await shot(rep, `f5-film-${String(scenes.length).padStart(2, '0')}`); }
    assert.ok(scenes.some(scene => scene.stage.every(value => value > 215)), `a white slide is in the film: ${JSON.stringify(scenes.map(scene => scene.stage.map(Math.round)))}`); await view.getByRole('slider').fill('0'); await view.getByRole('button', { name: 'Play' }).click(); await eventually(() => film.evaluate(video => video.currentTime > 0.6 && !video.paused), 'the film plays'); await rep.keyboard.press('Escape'); await view.waitFor({ state: 'detached' });
    const page = await open(`${dashboard}?as=omar&lang=ar`, { phone: true }); await page.getByRole('button', { name: 'شاهد' }).first().click(); await page.locator('.sdk-play:not(:disabled)').waitFor(); await page.getByRole('slider').fill('4'); await page.waitForTimeout(500); await shot(page, 'f6-film-ar-phone'); assert.ok(await page.evaluate(() => { const card = document.querySelector('.sdk-recording'); return card.scrollWidth <= card.clientWidth + 1; }), 'the film fits'); await page.close();
    await writeText(db, { tenantId: omar.tenantId, callId: id, bucket }); assert.equal((await rowOf(id)).text, 'done', 'the words of a film are written down too');
  });
  await step('with a picture but not of the customer, they are asked for exactly that, and their camera is not in it', async () => {
    await desk.update({ 'recording.picture': 'team', 'recording.ask': true }); const id = await come(); const ask = visitor.getByRole('group', { name: 'May we record this call?' }); await ask.getByText('but not your camera').waitFor(); await shot(visitor, 'f7-video-question-en'); await ask.getByRole('button', { name: 'Yes' }).click();
    await visitor.getByText('Sara is recording sound and video, not your camera').waitFor(); await rep.waitForTimeout(3000); await rep.getByRole('button', { name: 'Stop recording' }).click(); await rep.getByText('The recording is saved').waitFor(); await visitor.getByText('Sara is recording').waitFor({ state: 'detached' }); await finish(); await eventually(async () => (await rowOf(id))?.status === 'ready', 'it is closed', 15_000);
    await rep.getByRole('button', { name: 'Watch' }).first().click(); await rep.locator('.sdk-play:not(:disabled)').waitFor(); await rep.getByRole('slider').fill('2'); await rep.waitForTimeout(500); await shot(rep, 'f8-film-team-en');
    const [us, them] = await rep.locator('.sdk-playback video').evaluate(video => { const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 90; const ctx = canvas.getContext('2d'); ctx.drawImage(video, 0, 0, 160, 90); return [20, 100].map(x => { const { data } = ctx.getImageData(x, 15, 40, 12), sum = [0, 0, 0]; for (let i = 0; i < data.length; i += 4) for (const c of [0, 1, 2]) sum[c] += data[i + c]; return sum.map(value => value / (data.length / 4)); }); });
    assert.ok(us[1] > 110, `the salesperson is in it: ${us}`); assert.ok(them[1] < 70, `the customer is not: ${them}`); await rep.keyboard.press('Escape');
  });

  await step('it reads well in Arabic, Dutch and German, on a phone and in the dark', async () => {
    for (const lang of ['ar', 'nl', 'de']) {
      const page = await open(`${dashboard}?as=omar&lang=${lang}&tab=coaching`, { phone: true }); await page.locator('.sdk-quotes button').first().waitFor(); await shot(page, `e14-coaching-${lang}-phone`); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${lang} coaching fits`);
      await page.locator('.sdk-quotes button').first().click(); await page.locator('.sdk-lines').waitFor(); await page.locator('.sdk-play:not(:disabled)').waitFor(); await shot(page, `e15-recording-${lang}-phone`); assert.ok(await page.evaluate(() => { const card = document.querySelector('.sdk-recording'); return card.scrollWidth <= card.clientWidth + 1; }), `${lang} recording fits`); await page.close();
    }
    await boss.evaluate(() => document.documentElement.classList.add('dark')); await shot(boss, 'e16-coaching-dark'); await boss.getByRole('button', { name: /^Hear it: English for my daughter/ }).click(); await boss.locator('.sdk-play:not(:disabled)').waitFor(); await shot(boss, 'e17-recording-dark');
    await boss.getByRole('button', { name: 'Delete now' }).click(); await boss.getByRole('button', { name: 'Delete', exact: true }).click(); await eventually(async () => !await rowOf(first), 'the manager deletes it');
  });

  assert.deepEqual(site.errors, []);
  console.log(`\n${total()} checks passed.`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally { await Promise.all(before.map(([path, data]) => (data ? db.doc(path).set(data) : db.doc(path).delete()))); await openai.close(); await site.close(); process.exit(); }
