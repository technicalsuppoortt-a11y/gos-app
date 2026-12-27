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
    boss = await open(`${dashboard}?as=omar&tab=settings`); rep = await open(`${dashboard}?as=sara`); await withVoice(rep, SARA); await withVoice(boss, OMAR);
    assert.equal(await rep.getByRole('button', { name: 'Coaching' }).count(), 0);
    await boss.getByRole('switch', { name: 'Record the sound of calls' }).click(); await boss.getByRole('switch', { name: 'Write down what was said' }).click(); await boss.getByLabel('Delete recordings after').fill('60'); await boss.getByRole('switch', { name: 'Managers may listen to live calls' }).click();
    await boss.getByRole('button', { name: 'Save settings' }).click(); assert.equal((await desk.get()).data().recording.on, false, 'the box is not ticked');
    await boss.getByRole('checkbox', { name: /I confirm that my team knows/ }).check(); await boss.getByText('Recording and listening').scrollIntoViewIfNeeded(); await shot(boss, 'e1-settings-en');
    await boss.getByRole('button', { name: 'Save settings' }).click(); await boss.getByText('Confirmed by Omar').waitFor(); assert.deepEqual((await desk.get()).data().recording, { on: true, days: 60, text: true });
    await rep.getByRole('button', { name: 'Coaching' }).waitFor(); await rep.getByRole('button', { name: 'Start taking calls' }).click(); slug = (await desk.get()).data().slug; await boss.goto(`${site.origin}${dashboard}`); await withVoice(boss, OMAR);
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
    await rep.getByRole('button', { name: 'End the call' }).click(); await rep.getByRole('button', { name: 'End call', exact: true }).click(); await visitor.getByText('The sound of this call is deleted after 60 days.').waitFor(); await shot(visitor, 'e11-goodbye-en');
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
