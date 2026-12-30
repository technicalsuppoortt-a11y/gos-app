// The visitor's page with movement: first screen, 40-second film, 3D phone, waiting and goodbye, an account's own film, and the comparison with the quiet page.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { db, eventually, person, startDashboard, step, switchTool, total } from './sales-desk-fixture.mjs';

await switchTool();
const omar = await person('Omar'), sara = await person('Sara', { scope: omar.tenantId }), desk = db.doc(`salesDesks/${omar.tenantId}`), live = `/live/~${omar.tenantId}`, dashboard = '/dashboard/ai-sales-agent';
await omar.ask('join', { name: 'Omar' }); await omar.ask('saveRep', { uid: omar.uid, receiving: false }); await sara.ask('join', { name: 'Sara' });
await desk.set({ name: 'Nile Studio', language: 'en' }, { merge: true });
const files = new Map(), film = 'https://files.example.com/';
const site = await startDashboard('sales-live-page-test', { people: { omar, sara }, owner: omar }, {
  // Media Storage keeps the files with the test instead of in the cloud.
  '/src/backend/mediaStorage.ts': `export async function uploadWorkspaceMediaFile(file, { onProgress } = {}) {
    onProgress?.(40); const data = await new Promise(done => { const reader = new FileReader(); reader.onload = () => done(reader.result.split(',')[1]); reader.readAsDataURL(file); });
    await window.keepFile(file.name, file.type, data); onProgress?.(100); return { url: '${film}' + file.name, storagePath: 'tenants/x/' + file.name }; }`,
});
const on = (status = 'available') => desk.collection('reps').doc(sara.uid).set({ status, lastSeen: new Date(Date.now() + 300_000), wrapUp: '' }, { merge: true });
/** `fetched`: the films this page asked for. */
async function open(path, { init, motion = 'no-preference', width, height, ...options } = {}) {
  const page = await site.open('/live/nothing', options), fetched = [];
  if (width) await page.setViewportSize({ width, height });
  await page.exposeFunction('keepFile', (name, type, data) => { files.set(name, { type, body: Buffer.from(data, 'base64') }); });
  await page.context().route(`${film}**`, route => { const name = route.request().url().slice(film.length), file = files.get(name); if (!file) return route.abort(); fetched.push(name);
    // In parts, as Firebase Storage does. Without them a browser does not know how long such a film is.
    const from = Number(/bytes=(\d+)-/.exec(route.request().headers().range ?? '')?.[1] ?? -1); return route.fulfill({ contentType: file.type, ...(from < 0 ? { body: file.body } : { status: 206, body: file.body.subarray(from), headers: { 'accept-ranges': 'bytes', 'content-range': `bytes ${from}-${file.body.length - 1}/${file.body.length}` } }) }); });
  await page.emulateMedia({ reducedMotion: motion }); if (init) await page.addInitScript(init);
  await page.goto(site.origin + path); return Object.assign(page, { fetched });
}
const visit = async (options = {}, more = '') => { const page = await open(`${live}?lang=${options.lang ?? 'en'}${more}`, { phone: true, ...options }); await page.locator('h1').waitFor(); return page; };
const narrow = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
/** Words on a white card that nobody can read, because they are nearly as light as the card. */
const unreadable = page => page.evaluate(() => {
  const numbers = color => (color.match(/[\d.]+/g) ?? []).map(Number), light = ([r, g, b]) => [r, g, b].map(part => part / 255).map(part => (part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)).reduce((sum, part, at) => sum + part * [0.2126, 0.7152, 0.0722][at], 0);
  const behind = node => { for (let at = node; at; at = at.parentElement) { const style = getComputedStyle(at), [r, g, b, alpha = 1] = numbers(style.backgroundColor); if (style.backgroundImage !== 'none') return null; if (alpha > 0.95) return [r, g, b]; } return [255, 255, 255]; };
  return [...document.querySelectorAll('.slv-card, .slv-card *')].filter(node => [...node.childNodes].some(child => child.nodeType === 3 && child.textContent.trim()) && node.getClientRects().length).flatMap(node => {
    const back = behind(node); if (!back) return []; const [one, two] = [light(numbers(getComputedStyle(node).color)), light(back)].sort((a, b) => b - a); return (one + 0.05) / (two + 0.05) < 4.5 ? [node.textContent.trim().slice(0, 40)] : [];
  });
});
const part = page => page.locator('.slw-steps').evaluate(list => { const items = [...list.children]; return items.findIndex(item => item.dataset.now === 'true') + Number(getComputedStyle(list).getPropertyValue('--slw-part')); });
const running = page => page.evaluate(() => document.getAnimations().filter(one => one.playState === 'running').map(one => `${one.animationName ?? one.transitionProperty} ${one.effect.target.className?.baseVal ?? one.effect.target.className}`));
const middle = (page, target) => page.locator(target).evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
let failed = false;
try {
  await on();
  const boss = await open(`${dashboard}?as=omar&tab=settings&part=look`), card = boss.locator('.sac-card').filter({ has: boss.getByRole('heading', { name: 'How the page looks' }) });
  await card.waitFor();
  const saved = async () => { await boss.getByRole('button', { name: 'Save settings' }).click(); await boss.getByText('Saved', { exact: true }).waitFor(); return (await desk.get()).data().page; };
  // The film to keep takes as long as it plays, so it is made while the other steps go on.
  await card.getByText('Save it as a video file').click(); await card.getByLabel('Language').selectOption('de'); await card.getByLabel('Shape').selectOption('tall');
  const maker = await open(`${dashboard}?as=omar&tab=settings&part=look`); await maker.getByText('Save it as a video file').click(); await maker.getByLabel('Shape').selectOption('tall'); await maker.locator('.sdk-save-film').getByLabel('Language').selectOption('ar');
  const kept = maker.waitForEvent('download', { timeout: 120_000 }); kept.catch(() => undefined); await maker.getByRole('button', { name: 'Make the file' }).click(); await maker.getByText('Keep this page open and in front.').waitFor();

  await step('the first screen: the button is there without scrolling, and the five steps move', async () => {
    for (const [width, height] of [[390, 844], [360, 640], [1440, 860]]) {
      const page = await visit({ width, height, phone: width < 500 }); const box = await page.locator('.slv-cta').boundingBox(); assert.ok(box.y + box.height <= height, `the button ends at ${Math.round(box.y + box.height)} of ${height}`); assert.ok(await narrow(page));
      const from = await part(page); await eventually(async () => await part(page) > from + 0.15, 'the steps moved'); if (width !== 390) { await page.close(); continue; }
      await page.getByRole('button', { name: 'Stop the movement' }).click(); await page.waitForTimeout(200); const stopped = await part(page); await page.waitForTimeout(600); assert.equal(await part(page), stopped); await page.getByRole('button', { name: 'Start the movement' }).click(); await eventually(async () => await part(page) !== stopped, 'it goes on');
      assert.equal(await page.getByText('Recorded film').count(), 0, 'a drawing is not called a film'); await site.shot(page, 'g1-first-phone'); await page.close();
    }
  });
  await step('the 40-second film waits for a press, plays, jumps, and stops when they scroll away', async () => {
    const page = await visit(), slider = page.getByRole('slider', { name: 'Place in the film' }), at = async () => Number(await slider.inputValue());
    await middle(page, '.slw-short'); assert.equal(await slider.count(), 0); await page.getByRole('button', { name: 'See how it works in 40 seconds' }).click();
    await eventually(async () => await at() > 0.8, 'it plays'); await page.locator('.slw-short-bar').getByRole('button', { name: 'Pause' }).click(); const paused = await at(); await page.waitForTimeout(400); assert.equal(await at(), paused);
    await slider.fill('26'); const colours = await page.locator('.slw-short canvas').evaluate(canvas => new Set(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data).size); assert.ok(colours > 60, 'a picture is drawn'); await site.shot(page, 'g2-film-phone');
    await page.locator('.slw-short-bar').getByRole('button', { name: 'Play the film' }).click(); await eventually(async () => await at() > 26.4, 'it goes on from there'); await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(500); const left = await at(); await page.waitForTimeout(500); assert.equal(await at(), left);
    await slider.fill('39.6'); await middle(page, '.slw-short'); await page.locator('.slw-short-bar').getByRole('button', { name: 'Play the film' }).click(); await page.locator('.slw-short-bar').getByRole('button', { name: 'Play again' }).waitFor(); await page.close();
  });
  await step('the 3D phone turns as they scroll', async () => {
    const page = await visit({ phone: false }); await page.locator('.slw-scene').waitFor(); await middle(page, '.slw-scene'); const turn = () => page.locator('.slw-scene').evaluate(scene => Number(scene.style.getPropertyValue('--slw-turn')));
    await page.mouse.move(700, 500); await page.mouse.wheel(0, 150); await page.waitForTimeout(400); const one = await turn(); await page.mouse.wheel(0, -300); await eventually(async () => Math.abs(await turn() - one) > 0.2, 'another angle'); await page.waitForTimeout(900); await site.shot(page, 'g3-phone-desk'); await page.close();
  });
  await step('the button comes along on a phone, and leads through waiting to goodbye in the same style', async () => {
    const page = await visit(); await page.locator('.slw-scene').waitFor(); assert.equal(await page.locator('.slw-bar').count(), 0); await middle(page, '.slw-scene'); await page.locator('.slw-bar').getByRole('button', { name: 'Talk to us now' }).click();
    await page.getByRole('heading', { name: 'Ringing the sales team' }).waitFor(); assert.equal(await page.locator('.slw-room').getAttribute('data-part'), 'wait'); await page.getByText('You can ask to see prices and pages on your own screen.').waitFor(); await page.getByText('You can switch your camera or microphone off at any moment.').waitFor(); assert.deepEqual(await unreadable(page), []); await site.shot(page, 'g4-waiting-phone');
    await page.getByRole('button', { name: 'Cancel the call' }).click(); await page.locator('.slw-steps').waitFor(); assert.equal(await page.evaluate(() => scrollY), 0, 'back at the top');
    for (const [reason, words, file] of [['timeout', 'Everyone is busy right now', 'g4-missed-phone'], ['rep', 'Thank you for your time', 'g4-goodbye-phone']]) {
      await page.locator('.slv-cta').click(); await page.getByRole('heading', { name: 'Ringing the sales team' }).waitFor(); const [call] = (await desk.collection('calls').orderBy('createdAt', 'desc').limit(1).get()).docs; await call.ref.set({ status: 'ended', reason }, { merge: true });
      await page.getByRole('heading', { name: words }).waitFor(); assert.equal(await page.locator('.slw-room').getAttribute('data-part'), 'bye'); assert.ok(await narrow(page)); assert.deepEqual(await unreadable(page), []); await page.waitForTimeout(700); await site.shot(page, file); if (reason === 'timeout') { await page.getByLabel('Your name').fill('Mona Adel'); await page.getByLabel('Phone number').fill('01000000001'); await page.getByRole('button', { name: 'Contact me' }).click(); await page.getByText('We have your details.', { exact: false }).waitFor(); assert.deepEqual(await unreadable(page), []); } await page.getByRole('button', { name: 'Call again' }).click(); await page.locator('.slw-steps').waitFor();
    }
    await page.close();
  });
  await step('nobody there: the other ways come first, without a film or a promise', async () => {
    await on('offline'); const page = await visit(); await page.getByRole('heading', { name: 'We are not here at the moment' }).waitFor(); await page.getByRole('button', { name: 'Contact me' }).waitFor(); assert.equal(await page.locator('.slw-steps, .slw-short, .slw-bar').count(), 0); assert.ok(await narrow(page)); await site.shot(page, 'g5-away-phone'); await page.close(); await on();
  });
  await step('a device that asks for less motion gets none', async () => {
    const page = await visit({ motion: 'reduce' }); await page.locator('.slw-scene').waitFor(); assert.deepEqual(await running(page), []); const at = await part(page); await page.waitForTimeout(500); assert.equal(await part(page), at); assert.equal(await page.locator('.slv-cta').isVisible(), true); await page.close();
  });
  await step('a manager records 8 seconds, and the page shows it as a recording with the name', async () => {
    await card.getByLabel('Who is in the picture').selectOption('own'); await card.getByRole('button', { name: 'Record 8 seconds' }).click(); await card.getByRole('button', { name: 'Start in 3 seconds' }).click(); await card.locator('b[role=status]').waitFor();
    await card.getByLabel('Your film').waitFor({ timeout: 25_000 }); await card.getByLabel('Name on the film (optional)').fill('Sara'); await card.scrollIntoViewIfNeeded(); await site.shot(boss, 'g6-settings-en'); const { film: own } = await saved();
    assert.deepEqual({ kind: own.kind, seconds: own.seconds, name: own.name }, { kind: 'own', seconds: 8, name: 'Sara' }); const file = files.get(own.url.slice(film.length)); assert.ok(file.body.length > 20_000 && file.body.length < 2_500_000, `${file.body.length} bytes`); assert.match(file.type, /^video\/(mp4|webm)$/); assert.equal(files.get(own.poster.slice(film.length)).type, 'image/jpeg');
    const page = await visit(); await page.getByText('Sara · Recorded film').waitFor(); await site.playing(page, 'video.slw-film'); assert.ok(page.fetched[0].endsWith('.jpg'), 'the picture comes first');
    const { muted, sound, length } = await page.locator('video.slw-film').evaluate(video => ({ muted: video.muted, sound: video.webkitAudioDecodedByteCount, length: video.duration })); assert.deepEqual([muted, sound], [true, 0]); assert.ok(length > 7 && length < 9.5, `${length} s`);
    assert.equal(/talking now|\blive\b/i.test(await page.locator('.slw-window').innerText()), false); await site.shot(page, 'g7-own-film-phone'); await page.locator('.slv-cta').click(); await page.getByRole('heading', { name: 'Ringing the sales team' }).waitFor(); assert.equal(await page.locator('video.slw-film').count(), 0, 'the film is gone during a call'); await page.getByRole('button', { name: 'Cancel the call' }).click(); await page.close();
    const wide = await visit({ phone: false }); await site.playing(wide, 'video.slw-film'); await site.shot(wide, 'g8-own-film-desk'); await wide.close();
  });
  await step('someone who saves data, or whose phone refuses to play, keeps the picture', async () => {
    const page = await visit({ init: () => Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '4g' } }) }); await page.waitForTimeout(1500); assert.equal(await page.locator('video.slw-film').count(), 0); assert.ok(page.fetched.every(name => name.endsWith('.jpg'))); await page.close();
    const tired = await visit({ init: () => { HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('', 'NotAllowedError')); } }); await tired.locator('video.slw-film').waitFor({ state: 'attached' }); await tired.waitForTimeout(600); assert.equal(await tired.locator('video.slw-film').getAttribute('data-on'), 'false'); const at = await part(tired); await eventually(async () => await part(tired) > at + 0.1, 'the steps go on by themselves'); await tired.close();
  });
  await step('a file of their own is made small, and one that is too short is refused', async () => {
    const short = Buffer.from(await boss.evaluate(async () => { const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'), parts = [], recorder = new MediaRecorder(canvas.captureStream(10)); recorder.ondataavailable = event => parts.push(event.data);
      const timer = setInterval(() => { ctx.fillStyle = `hsl(${Date.now() / 20 % 360} 60% 45%)`; ctx.fillRect(0, 0, 300, 150); }, 100); recorder.start(); await new Promise(done => setTimeout(done, 1200)); await new Promise(done => { recorder.onstop = done; recorder.stop(); }); clearInterval(timer); return [...new Uint8Array(await new Blob(parts).arrayBuffer())]; }));
    const [name, { body: long, type }] = [...files].find(([name]) => /\.(mp4|webm)$/.test(name)), input = card.locator('input[type=file]');
    await input.setInputFiles({ name: 'short.webm', mimeType: 'video/webm', buffer: short }); await card.getByText('The film is too short. It needs 3 seconds or more.').waitFor(); await input.setInputFiles({ name: 'notes.mp4', mimeType: 'video/mp4', buffer: Buffer.from('this is not a film') }); await card.getByText('This browser cannot open that film. Try an MP4 file.').waitFor();
    const before = files.size; await input.setInputFiles({ name, mimeType: type, buffer: long }); await eventually(() => files.size === before + 2, 'the new film', 30_000).catch(async error => { throw new Error(`${error.message} (${await card.locator('.sdk-film').innerText()})`); }); await card.getByRole('button', { name: 'Choose a file' }).waitFor(); const { film: own } = await saved(); assert.equal(own.wide, true); assert.equal(own.seconds, 8); assert.equal(own.name, 'Sara', 'the name stays');
    const page = await visit({ phone: false }); await site.playing(page, '.slw-window video.slw-film'); assert.deepEqual(await page.locator('video.slw-film').evaluate(video => [video.videoWidth, video.videoHeight]), [1280, 720]); await page.close();
  });
  await step('parts off, and the quiet page', async () => {
    await card.getByLabel('Who is in the picture').selectOption('none'); await card.getByRole('switch', { name: '40-second film' }).click(); assert.equal((await saved()).explainer, false); let page = await visit(); await page.locator('.slw-scene').waitFor(); assert.equal(await page.locator('.slw-short').count(), 0); await page.close();
    await card.getByRole('switch', { name: 'Page with movement' }).click(); await saved(); page = await visit(); await page.locator('.slv-cta').waitFor(); assert.equal(await page.locator('.slw').count(), 0); await page.close();
    await card.getByRole('switch', { name: 'Page with movement' }).click(); await card.getByRole('switch', { name: '40-second film' }).click(); await card.getByRole('switch', { name: 'Compare it with the quiet page' }).click(); const now = await saved(); assert.deepEqual([now.lively, now.explainer, now.compare], [true, true, true]);
  });
  await step('Results compares the two pages and says when it is too early', async () => {
    await visit().then(page => page.close()); const results = await open(`${dashboard}?as=omar&tab=results`); await results.getByRole('heading', { name: 'Which page brings more calls' }).waitFor(); await results.getByText('Too early to tell. Wait until each page was opened 100 times.').waitFor();
    const day = (await desk.collection('days').get()).docs[0].ref; for (const [numbers, words] of [[{ views_lively: 400, presses_lively: 60, views_quiet: 400, presses_quiet: 52 }, 'No clear difference yet. What you see may be chance.'], [{ views_lively: 400, presses_lively: 80, views_quiet: 400, presses_quiet: 40 }, 'The page with movement brings more calls. This is most likely not chance.'], [{ views_lively: 400, presses_lively: 30, views_quiet: 400, presses_quiet: 70 }, 'The quiet page brings more calls. This is most likely not chance.']]) { await day.set(numbers, { merge: true }); await results.getByRole('button', { name: 'Refresh' }).click(); await results.getByText(words).waitFor(); }
    await results.getByText('30 of 400 pressed the button').waitFor(); await results.locator('.sdk-looks').scrollIntoViewIfNeeded(); await site.shot(results, 'g9-results-en'); await results.close(); await desk.set({ page: { compare: false } }, { merge: true });
  });
  await step('Arabic, Dutch and German, on the smallest phone, light and dark', async () => {
    const english = await visit(); await english.locator('.slw-end').waitFor(); const words = page => page.evaluate(() => [...document.querySelectorAll('.slv :is(h1,h2,h3,p,li,b,span,button,a,label,summary)')].filter(element => !element.children.length).map(element => element.textContent.trim()).filter(text => /\p{L}{3}/u.test(text))); const known = new Set(await words(english)); await english.close();
    for (const lang of ['ar', 'nl', 'de']) { const page = await visit({ lang, width: 360, height: 640 }); await page.locator('.slw-end').waitFor(); await eventually(async () => (await words(page)).filter(text => known.has(text) && !/Nile Studio|Video|^3D/.test(text)).length === 0, `no English left in ${lang}: ${(await words(page)).filter(text => known.has(text))}`); assert.ok(await narrow(page), lang); const box = await page.locator('.slv-cta').boundingBox(); assert.ok(box.y < 640 - 48, `${lang}: the button starts at ${Math.round(box.y)}`);
      if (lang === 'de') await page.evaluate(() => document.documentElement.classList.add('dark')); await site.shot(page, `g10-first-${lang}`); await middle(page, '.slw-short'); await page.waitForTimeout(300); await site.shot(page, `g11-film-${lang}`); await middle(page, '.slw-points'); await page.waitForTimeout(700); await site.shot(page, `g12-points-${lang}`); await page.close(); }
  });
  await step('the 40-second film as a file', async () => { const file = await kept; assert.match(file.suggestedFilename(), /^how-a-call-works-ar-tall\.(mp4|webm)$/); const { size } = fs.statSync(await file.path()); assert.ok(size > 300_000 && size < 25_000_000, `${size} bytes`); if (process.env.SCREENSHOT_DIR) await file.saveAs(`${process.env.SCREENSHOT_DIR}/${file.suggestedFilename()}`); console.log(`     ${file.suggestedFilename()}: ${Math.round(size / 1000)} KB`); });
  assert.deepEqual(site.errors, []);
} catch (error) { failed = true; await site.report(error); }
console.log(`${total()} checks passed.`); await site.close(); process.exit(failed ? 1 : 0);
