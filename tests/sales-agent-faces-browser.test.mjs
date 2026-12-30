// The face of the AI assistant in a real browser: free 3D people, faces made with OpenAI, and a picture of the account's own. Needs the Auth, Firestore and Storage emulators.
import assert from 'node:assert/strict';
import { fakeGoogle, KEY } from './sales-agent-google.mjs';
import { fakeOpenAi, OPENAI_KEY } from './sales-agent-openai.mjs';
const google = await fakeGoogle(), openai = await fakeOpenAi();
const { db, eventually, openAi, person, startDashboard, step, switchTool, total } = await import('./sales-desk-fixture.mjs');
const kept = ['salesDeskAdmins/google', 'salesDeskAdmins/platform', 'salesDeskAdmins/openai'], before = await Promise.all(kept.map(async path => [path, (await db.doc(path).get()).data()]));
await db.doc('salesDeskAdmins/google').set({ key: KEY, ending: KEY.slice(-4) }); await db.doc('salesDeskAdmins/openai').set({ key: OPENAI_KEY, ending: OPENAI_KEY.slice(-4) }); await db.doc('salesDeskAdmins/platform').set({ voice: 'google' });
await switchTool(); await openAi();
const omar = await person('Omar'), desk = db.doc(`salesDesks/${omar.tenantId}`); await omar.ask('join', { name: 'Omar' });
await omar.ask('saveSettings', { settings: { language: 'en', name: 'Nile Academy', agent: { on: true, first: true, name: 'Noor', voice: 'Kore', speech: 'en', business: 'Courses', opening: 'Welcome to Nile Academy, how can I help you today?', rules: '', questions: [], handoff: { ask: true, unsure: true, above: 0 } } } });
const slug = (await desk.get()).data().slug, face = async () => (await desk.get()).data().agent.face;
const site = await startDashboard('sales-agent-faces-test', { people: { omar }, owner: omar }), { open, shot } = site;

/** Pages here never reach the live storage, so its addresses go to the local one. */
const stored = page => page.context().route('https://firebasestorage.googleapis.com/**', async route => {
  const answer = await fetch(route.request().url().replace('https://firebasestorage.googleapis.com', `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}`));
  await route.fulfill({ status: answer.status, contentType: answer.headers.get('content-type') ?? '', headers: { 'access-control-allow-origin': '*' }, body: Buffer.from(await answer.arrayBuffer()) });
});
/** How much the face changes from one picture to the next, the middle of six times, so that a blink does not count. The head holds still for people who asked their device for less movement. */
async function lips(page, room) {
  await page.waitForTimeout(room ? 600 : 0);
  const box = await page.locator(`${room} .slv-face canvas`).boundingBox(), clip = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.2, width: box.width * 0.4, height: box.height * 0.35 }, pictures = [];
  for (let at = 0; at < 7; at += 1) { pictures.push((await page.screenshot({ clip })).toString('base64')); await page.waitForTimeout(60); }
  return page.evaluate(async rows => {
    const read = async row => { const image = new Image(); image.src = `data:image/png;base64,${row}`; await image.decode(); const sheet = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d'); sheet.drawImage(image, 0, 0); return sheet.getImageData(0, 0, image.width, image.height).data; };
    const all = await Promise.all(rows.map(read)), changed = all.slice(1).map((now, at) => { let dots = 0; for (let dot = 0; dot < now.length; dot += 4) if (Math.abs(now[dot] - all[at][dot]) > 24) dots += 1; return dots; });
    return changed.sort((one, other) => one - other)[2];
  }, pictures);
}
const still = page => page.emulateMedia({ reducedMotion: 'reduce' });
/** A visitor on a call with the assistant, until its face is there. */
async function visit(options) {
  const page = await open(`/live/${slug}?lang=en`, options), last = google.last(); await stored(page); await still(page);
  await page.getByRole('button', { name: /Talk to Noor now/ }).click(); await eventually(() => google.last() !== last && google.last().texts.length, 'the assistant');
  return { page, session: google.last() };
}

try {
  let boss, card, visitor;
  const save = async () => { await boss.getByRole('button', { name: 'Save the AI assistant' }).click(); await boss.getByRole('status').filter({ hasText: 'Saved' }).waitFor(); };
  await step('the manager chooses a free 3D person, sees them talk, and the voice fits the person', async () => {
    boss = await open('/dashboard/ai-sales-agent?as=omar&tab=agent'); await stored(boss); await still(boss); card = boss.locator('.sdk-look');
    await card.getByText('31 people').waitFor(); assert.equal(await card.locator('.sdk-look-list img').count(), 31);
    await card.getByRole('button', { name: 'Men', exact: true }).click(); await card.getByRole('button', { name: 'Karim' }).click();
    await card.locator('.slv-face[data-ready=true]').waitFor({ timeout: 25_000 }); assert.equal(await boss.locator('label', { hasText: /^Voice/ }).locator('select').inputValue(), 'Charon');
    const quiet = await lips(boss, '.sdk-look-stage'); await card.getByRole('button', { name: 'See it talk' }).click(); await card.getByText('Welcome to Nile Academy').waitFor(); const loud = await lips(boss, '.sdk-look-stage');
    assert.ok(loud > quiet * 3 + 25, `the lips move: ${loud} against ${quiet}`); await card.scrollIntoViewIfNeeded(); await shot(boss, 'f1-3d-people');
    assert.equal((await face()).on, false, 'nothing changes for visitors before it is saved'); await save(); assert.deepEqual(await face(), { on: true, kind: '3d', id: 'karim', url: '' });
  });

  await step('the visitor sees that person, and the lips move only while it talks', async () => {
    let session; ({ page: visitor, session } = await visit({ phone: true })); await visitor.locator('.slv-face[data-ready=true]').waitFor({ timeout: 25_000 });
    await visitor.getByText('Listening').waitFor(); await visitor.waitForTimeout(700); const quiet = await lips(visitor, ''); session.speak('Welcome to Nile Academy, how can I help you today?', 4000, true); await visitor.getByText('Speaking').waitFor(); await shot(visitor, 'f2-3d-call-phone'); const loud = await lips(visitor, '');
    assert.ok(loud > quiet * 3 + 25, `the lips move: ${loud} against ${quiet}`); await visitor.getByText('AI assistant').first().waitFor(); await visitor.context().close();
    ({ page: visitor, session } = await visit()); await visitor.locator('.slv-face[data-ready=true]').waitFor({ timeout: 25_000 }); session.speak('Welcome to Nile Academy, how can I help you today?', 4000, true); await visitor.waitForTimeout(900); await shot(visitor, 'f3-3d-call-computer'); await visitor.context().close();
  });

  await step('faces made with OpenAI stay closed until the super admin opens them', async () => {
    await card.getByRole('tab', { name: 'Made with OpenAI' }).click(); await card.getByText('This is off.').waitFor(); await shot(boss, 'f4-made-off');
    await assert.rejects(omar.ask('faces', { act: 'draw', about: 'A woman of about 30' }), error => error.details?.reason === 'faces-off' || /not switched on/.test(error.message)); assert.equal(openai.drawn.length, 0);
    await db.doc('salesDeskAdmins/platform').set({ faces: true }, { merge: true });
  });

  await step('the manager describes a person, likes the first picture, and it learns to talk', async () => {
    // Stands in for what OpenAI draws: five pictures of one invented person that differ in the mouth and the eyes.
    const painter = await open(`/live/${slug}`), pictures = await painter.evaluate(async () => {
      const { AvatarStage } = await import('/src/pages/ai-sales-agent/avatarStage.ts'), { avatarFile } = await import('/src/pages/ai-sales-agent/avatars.ts'), rows = {};
      for (const [part, pose] of Object.entries({ base: {}, open: { aa: 0.9, jaw: 0.3 }, round: { O: 1, U: 0.5 }, wide: { I: 0.9, SS: 0.4 }, blink: { blinkL: 1, blinkR: 1 } })) {
        const canvas = document.createElement('canvas'); canvas.style.cssText = 'position:fixed;inset:0;width:1024px;height:1024px'; document.body.append(canvas); const stage = new AvatarStage(canvas); await stage.load(await avatarFile('emma')); cancelAnimationFrame(stage.frame);
        for (const { mesh } of stage.moving) mesh.morphTargetInfluences.fill(0); for (const [name, value] of Object.entries({ smileL: 1.2, smileR: 1.2, ...pose })) stage.shape(name, value); stage.drawer.render(stage.scene, stage.camera);
        const sheet = Object.assign(document.createElement('canvas'), { width: 1024, height: 1024 }), ink = sheet.getContext('2d'), back = ink.createLinearGradient(0, 0, 1024, 1024); back.addColorStop(0, '#EFE9FF'); back.addColorStop(1, '#C9B8F5'); ink.fillStyle = back; ink.fillRect(0, 0, 1024, 1024); ink.drawImage(canvas, 0, 0, 1024, 1024);
        rows[part] = sheet.toDataURL('image/webp', 0.9).split(',')[1]; stage.close(); canvas.remove();
      }
      return rows;
    }); await painter.close();
    openai.draws = ({ prompt }) => pictures[/saying "ah"/.test(prompt) ? 'open' : /saying "oh"/.test(prompt) ? 'round' : /saying "ee"/.test(prompt) ? 'wide' : /blink/.test(prompt) ? 'blink' : 'base'];
    await boss.reload(); await still(boss); await card.getByRole('tab', { name: 'Made with OpenAI' }).click(); const about = card.getByLabel('Describe the person');
    await about.fill('A famous singer'); await card.getByRole('button', { name: /Draw/ }).click(); await card.getByRole('alert').waitFor(); await shot(boss, 'f5-made-refused'); assert.equal(openai.drawn.length, 0);
    await about.fill('A woman of about 30 with short dark hair and a grey blazer'); await card.getByRole('button', { name: /Draw/ }).click(); const made = card.getByRole('button', { name: /^A woman of about 30/ }); await made.waitFor({ timeout: 20_000 }); assert.equal(openai.drawn.length, 1, 'only one picture is paid for before it is liked'); await shot(boss, 'f6-made-first');
    await made.click(); await card.locator('.slv-face[data-kind=made][data-ready=true]').waitFor({ timeout: 25_000 }); assert.equal(openai.drawn.length, 5); assert.equal(await card.getByRole('alert').count(), 0);
    const quiet = await lips(boss, '.sdk-look-stage'); await card.getByRole('button', { name: 'See it talk' }).click(); await boss.waitForTimeout(300); const loud = await lips(boss, '.sdk-look-stage'); assert.ok(loud > quiet * 3 + 25, `the lips move: ${loud} against ${quiet}`); await shot(boss, 'f7-made-ready'); await save();
    assert.equal((await face()).kind, 'made'); assert.match((await face()).parts.open, /^https:\/\/firebasestorage\.googleapis\.com\/.*token=/);
  });

  await step('the visitor sees the made face, and nothing more is paid for', async () => {
    let session; ({ page: visitor, session } = await visit()); await visitor.locator('.slv-face[data-kind=made][data-ready=true]').waitFor({ timeout: 25_000 }); await visitor.waitForTimeout(700); const quiet = await lips(visitor, '');
    session.speak('Welcome to Nile Academy, how can I help you today?', 4000, true); await visitor.getByText('Speaking').waitFor(); await shot(visitor, 'f8-made-call'); const loud = await lips(visitor, ''); assert.ok(loud > quiet * 3 + 25, `the lips move: ${loud} against ${quiet}`); assert.equal(openai.drawn.length, 5); await visitor.context().close();
    // The face that visitors see cannot be deleted by accident.
    await boss.getByRole('button', { name: 'Delete this face' }).click(); await card.getByRole('alert').waitFor(); assert.equal((await desk.collection('faces').get()).size, 1);
  });

  await step('a picture of their own stays still inside a ring that moves, and the face can be switched off', async () => {
    await card.getByRole('tab', { name: 'Your own picture' }).click(); await card.getByRole('button', { name: 'Choose a picture' }).click(); await card.locator('.slv-orb[data-picture=true] img').waitFor(); assert.equal(await card.getByRole('button', { name: 'See it talk' }).count(), 0); await shot(boss, 'f9-photo'); await save(); assert.equal((await face()).kind, 'photo');
    await card.getByRole('switch', { name: 'Show a face in the call' }).click(); await save(); assert.equal((await face()).on, false);
    ({ page: visitor } = await visit({ phone: true })); await visitor.locator('.slv-orb').waitFor(); assert.equal(await visitor.locator('.slv-face').count(), 0); await visitor.context().close();
  });
  assert.deepEqual(site.errors, []);
  console.log(`${total()} checks passed`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally {
  await Promise.all(before.map(([path, data]) => (data ? db.doc(path).set(data) : db.doc(path).delete()))); await site.close(); await google.close(); await openai.close();
}
