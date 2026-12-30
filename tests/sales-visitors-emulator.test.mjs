// Run with Auth + Firestore emulators only (project demo-gos-user-dashboard). Never points at a live project.
// Who is on the pages now, the quiet button, the chat in two languages and what the AI assistant may show: who may, what is kept and what is not.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, collection, deleteDoc, doc, getDocs, serverTimestamp, setDoc, setLogLevel, updateDoc } from 'firebase/firestore';
import { fakeOpenAi, OPENAI_KEY } from './sales-agent-openai.mjs';
const require = createRequire(new URL('../functions/package.json', import.meta.url));

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Start the Auth and Firestore emulators before running this test.');
const projectId = process.env.GCLOUD_PROJECT = 'demo-gos-user-dashboard';
const openai = await fakeOpenAi();
const { salesDesk, salesControl, publicSalesCall } = await import('../functions/index.js');
const { forgetVisitors, mayNudge, pageAddress } = await import('../functions/sales-desk-visitors.js');
const { keepNumbers } = await import('../functions/sales-desk-text.js');
const { actAs, instructions, toolsFor } = await import('../functions/sales-desk-agent.js');
const { deskFrom } = await import('../functions/sales-desk-settings.js');
const { forgetVoice } = await import('../functions/sales-desk-voice.js');
const { getFirestore: adminFirestore, Timestamp } = require('firebase-admin/firestore');
const { getAuth: adminAuth } = require('firebase-admin/auth');
const db = adminFirestore(), auth = adminAuth();
setLogLevel('silent');
const run = crypto.randomUUID().slice(0, 8), apps = [];
const key = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), byte => byte.toString(16).padStart(2, '0')).join('');
let passed = 0;
async function step(title, action) {
  const from = Date.now();
  try { await action(); passed++; console.log(`ok   ${title} (${((Date.now() - from) / 1000).toFixed(1)} s)`); } catch (error) { console.log(`FAIL ${title}\n     ${error.message}\n${error.stack?.split('\n').slice(1, 4).join('\n')}`); process.exitCode = 1; }
}
async function refused(action, reason) {
  try { await action; } catch (error) { assert.equal(error.details?.reason ?? error.code, reason, error.message); return; }
  assert.fail(`expected a refusal: ${reason}`);
}
async function person(name, scope, { member, profile } = {}) {
  const email = `${name}-${run}@example.com`, user = await auth.createUser({ email, password: 'test-password-123', displayName: name }), tenantId = scope ?? `workspace-${user.uid}`;
  await db.doc(`users/${user.uid}`).set({ id: user.uid, name, email, role: 'USER', status: 'Active', tenantId, ...profile });
  if (!scope) await db.doc(`tenants/${tenantId}`).set({ name: `${name} business ${run}`, ownerId: user.uid });
  if (member) await db.doc(`settings/team_${tenantId}/members/${user.uid}`).set({ id: user.uid, authUid: user.uid, name, email, active: true, tenantId, ...member });
  const app = initializeApp({ apiKey: 'fake-api-key', projectId, authDomain: 'localhost' }, `${name}-${run}`); apps.push(app);
  const session = getAuth(app); connectAuthEmulator(session, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const client = getFirestore(app), [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':'); connectFirestoreEmulator(client, host, Number(port));
  await signInWithEmailAndPassword(session, email, 'test-password-123');
  const send = callable => (operation, data = {}) => callable.run({ data: { operation, ...data }, auth: { uid: user.uid, token: { email } } }), ask = send(salesDesk);
  const status = value => updateDoc(doc(client, `salesDesks/${tenantId}/reps/${user.uid}`), { status: value, lastSeen: serverTimestamp() });
  return { uid: user.uid, tenantId, ask, status, control: send(salesControl), db: client, clock: async () => { await ask('join', { name }); await status('available'); } };
}
let address = 0;
function visitor(slug) {
  const me = { device: key(), guest: key(), page: key(), slug, ip: `10.${run.charCodeAt(0)}.7.${++address}` };
  const ask = (operation, data = {}) => publicSalesCall.run({ data: { operation, slug, device: me.device, guest: me.guest, callId: me.callId, deskId: me.deskId, ...data }, rawRequest: { ip: me.ip } });
  return Object.assign(me, { ask, here: (data = {}) => ask('here', { visitor: me.page, page: 'https://shop.example.com/prices?email=mona@example.com#top', title: 'Prices', seconds: 0, ...data }), press: async () => { const answer = await ask('start', { visitor: { name: 'Mona', language: 'en' } }); Object.assign(me, { callId: answer.callId, deskId: answer.deskId }); return answer; } });
}
const kept = ['settings/platformTools', 'salesDeskAdmins/platform', 'salesDeskAdmins/openai', 'salesDeskAdmins/google'], before = await Promise.all(kept.map(async path => [path, (await db.doc(path).get()).data()]));
await db.doc('settings/platformTools').set({ tools: { 'ai-sales-agent': { enabled: true, status: 'Active' } }, revision: 1 });
await db.doc('salesDeskAdmins/none').set({ ai: true }, { merge: true }); // These accounts have no admin.
await db.doc('salesDeskAdmins/platform').set({ translations: false, voice: 'openai' }, { merge: true });
await db.doc('salesDeskAdmins/openai').set({ key: OPENAI_KEY, ending: OPENAI_KEY.slice(-4) }); await db.doc('salesDeskAdmins/google').delete(); forgetVoice();
try {
  const owner = await person('Owner'), A = owner.tenantId, sara = await person('Sara', A, { member: { permissions: ['ai-sales-agent'], role: 'Sales' } });
  const rival = await person('Rival'), boss = await person('Boss', undefined, { profile: { role: 'SUPER_ADMIN' } });
  await owner.ask('join', { name: 'Owner' }); await owner.ask('saveRep', { uid: owner.uid, receiving: false }); await sara.ask('join', { name: 'Sara' }); await rival.ask('join', { name: 'Rival' });
  const desk = db.doc(`salesDesks/${A}`), slug = `~${A}`, rows = async () => (await desk.collection('visitors').get()).docs.map(row => ({ id: row.id, ...row.data() })), set = settings => owner.ask('saveSettings', { settings });

  await step('Both are off by default, and a page of an account without calls gets a plain no', async () => {
    assert.deepEqual(await visitor(slug).here(), { off: true }); assert.deepEqual(await visitor('~workspace-nobody').here(), { off: true }); assert.deepEqual(await visitor('no-such-page').here(), { off: true });
    assert.equal((await rows()).length, 0);
    await refused(sara.ask('saveSettings', { settings: { visitors: { on: true } } }), 'permission-denied');
    await refused(set({ visitors: { on: 'yes' } }), 'visitors'); await refused(set({ nudge: { on: true, pages: Array(21).fill('/a') } }), 'nudge'); await refused(set({ nudge: { on: true } }), 'nudge');
  });
  await step('The page and the time are kept, and nothing about the person', async () => {
    await set({ visitors: { on: true } });
    const mona = visitor(slug), answer = await mona.here({ seconds: 65 }); assert.deepEqual([answer.list, answer.nudge], [true, false]);
    const [row, ...more] = await rows(); assert.equal(more.length, 0);
    assert.deepEqual(Object.keys(row).sort(), ['id', 'page', 'seen', 'since', 'title']); assert.deepEqual([row.page, row.title], ['shop.example.com/prices', 'Prices']);
    assert.ok(Math.abs(Date.now() - 65_000 - row.since.toMillis()) < 4000); assert.equal(JSON.stringify(row).includes('mona@'), false); assert.equal(JSON.stringify(row).includes(mona.page), false); assert.equal(JSON.stringify(row).includes(mona.ip), false);
    await mona.here({ seconds: 110 }); assert.equal((await rows()).length, 1);
    await visitor(slug).here(); assert.equal((await rows()).length, 2);
    await mona.here({ gone: true }); assert.equal((await rows()).length, 1);
    const shy = visitor(slug); await shy.here({ unseen: true }); assert.equal((await rows()).length, 1, 'someone whose browser asks not to be followed is not listed');
    for (const bad of [{ page: 'javascript:alert(1)' }, { page: 'x' }, { visitor: 'short' }]) await visitor(slug).here(bad);
    assert.equal((await rows()).length, 1);
  });
  await step('Only the team of the account can read it, and nobody can write it', async () => {
    const list = who => getDocs(collection(who.db, `salesDesks/${A}/visitors`));
    assert.equal((await list(sara)).size, 1); assert.equal((await list(owner)).size, 1); await assert.rejects(list(rival), /permission|PERMISSION/i);
    const [{ id }] = await rows(); for (const who of [sara, rival]) { await assert.rejects(setDoc(doc(who.db, `salesDesks/${A}/visitors/${id}`), { page: 'x' })); await assert.rejects(deleteDoc(doc(who.db, `salesDesks/${A}/visitors/${id}`))); }
  });
  await step('A page that fell silent is forgotten', async () => {
    await desk.collection('visitors').doc('old').set({ page: 'a', title: '', since: Timestamp.now(), seen: Timestamp.fromMillis(Date.now() - 11 * 60_000) });
    assert.equal(await forgetVisitors(db.collectionGroup('visitors'), Date.now()) >= 1, true); assert.equal((await rows()).some(row => row.id === 'old'), false); assert.equal((await rows()).length, 1);
  });
  await step('The quiet button only shows when somebody is free, never where people pay', async () => {
    await set({ visitors: { on: false }, nudge: { on: true, pages: [] } }); const mona = visitor(slug);
    assert.deepEqual(await mona.here({ ask: true }), { list: false, nudge: true, color: '#7C3AED', free: false }); assert.equal((await rows()).length, 1, 'with the list off nobody is listed');
    await sara.clock(); assert.equal((await mona.here({ ask: true })).free, true); assert.equal('free' in await mona.here(), false, 'the team is only looked up when the page asks');
    for (const page of ['https://a.example/checkout', 'https://a.example/en/cart/', 'https://a.example/order-form', 'https://a.example/shop/betalen', `https://a.example/${encodeURIComponent('الدفع')}`]) assert.deepEqual([(await mona.here({ ask: true, page })).nudge, (await mona.here({ ask: true, page })).free], [false, false], page);
    await sara.status('break'); assert.equal((await mona.here({ ask: true })).free, false); await sara.status('available');
    await set({ nudge: { on: true, pages: ['https://shop.example.com/prices ', '/prices', '', '/PLANS'] } }); assert.deepEqual((await desk.get()).data().nudge.pages, ['shop.example.com/prices', '/prices', '/PLANS']);
    assert.equal((await mona.here({ page: 'https://b.example/about', ask: true })).free, false); assert.equal((await mona.here({ page: 'https://b.example/our-site/plans', ask: true })).free, true);
  });
  await step('Shown, pressed and closed are counted once for each page', async () => {
    const mona = visitor(slug); for (const did of ['shown', 'shown', 'pressed', 'closed', 'hacked', '__proto__', 'constructor']) await mona.here({ did });
    await visitor(slug).here({ did: 'shown' });
    const days = (await desk.collection('days').get()).docs.map(row => row.data()), sum = name => days.reduce((total, row) => total + (row[name] ?? 0), 0);
    assert.deepEqual([sum('nudge_shown'), sum('nudge_pressed'), sum('nudge_closed')], [2, 1, 1]); assert.equal(Object.keys(days[0]).some(name => /hack|undefined/.test(name)), false);
  });
  await step('One busy address can\'t fill the list', async () => {
    await set({ visitors: { on: true }, nudge: { on: false, pages: [] } }); const crowd = visitor(slug), from = (await rows()).length;
    const answers = []; for (let round = 0; round < 32; round += 1) answers.push(...await Promise.all(Array.from({ length: 20 }, () => crowd.here({ visitor: key() }))));
    const listed = (await rows()).length - from; assert.ok(listed > 200 && listed <= 300, `${listed} rows`); assert.ok(answers.some(answer => answer.list === false), 'a flood is ignored');
    assert.ok((await visitor(slug).here()).list, 'others are not affected');
    await Promise.all((await desk.collection('visitors').get()).docs.map(row => row.ref.delete()));
  });
  await step('Addresses and paying pages are told apart', () => {
    assert.equal(pageAddress('https://a.example/x/?q=1#y'), 'a.example/x'); assert.equal(pageAddress('ftp://a.example'), ''); assert.equal(pageAddress(undefined), ''); assert.equal(pageAddress('https://user:pass@a.example/b'), 'a.example/b');
    const on = { on: true, pages: [] }; for (const [page, yes] of [['a.example', true], ['a.example/cartoons', true], ['a.example/payments-guide', false], ['pay.example/about', true], ['a.example/border', true], ['', false]]) assert.equal(mayNudge(on, page), yes, page);
  });

  const write = async (v, text, from = 'guest') => { const ref = db.collection(`salesCalls/${v.callId}/messages`).doc(); await ref.set({ from, text, at: Timestamp.now() }); return ref.id; };
  const talk = async () => { await sara.clock(); const v = visitor(slug); await v.press(); await sara.ask('accept', { callId: v.callId }); return v; };
  const over = async v => { await v.ask('leave'); await sara.ask('result', { callId: v.callId, skip: true }); };
  await step('The AI translates a chat only after two yeses, and the visitor is told before', async () => {
    const closed = await talk(), id = await write(closed, 'بكام الموقع؟'); assert.equal('translate' in (await visitor(slug).ask('open')).desk, false);
    await refused(sara.ask('translate', { callId: closed.callId, id, to: 'en' }), 'no-translation');
    await set({ translate: { on: true } }); assert.equal('translate' in (await visitor(slug).ask('open')).desk, false, 'the platform has not said yes'); assert.equal((await sara.ask('join', { name: 'Sara' })).translator, '');
    await refused(owner.control('save', { ai: { translations: true } }), 'not-allowed'); await refused(boss.control('save', { ai: { translations: 'yes' } }), 'reload');
    await boss.control('save', { ai: { translations: true } }); assert.equal((await boss.control('list')).ai.translations, true);
    assert.equal((await visitor(slug).ask('open')).desk.translate, 'openai'); assert.equal((await sara.ask('join', { name: 'Sara' })).translator, 'openai');
    await refused(sara.ask('translate', { callId: closed.callId, id, to: 'en' }), 'no-translation'); assert.equal(openai.written.length, 0, 'a call that began before keeps what its visitor was told'); await over(closed);
  });
  await step('Each side reads it in their language, once for each message, and a price never changes', async () => {
    const v = await talk(); assert.equal((await db.doc(`salesCalls/${v.callId}`).get()).data().translate, 'openai');
    const answers = { 'عايز موقع بـ ١٥٠٠ جنيه قبل 10/2': { text: 'I want a website for 1,500 pounds before 10/2' }, 'It costs 1,500 EUR, see https://a.example/p?x=2': { text: 'السعر 1500 يورو، شاهد https://a.example/p?x=2' }, 'The deposit is 200 EUR': { text: 'Die Anzahlung beträgt 2000 EUR' } };
    openai.writes = asked => answers[asked.input] ?? { text: 'x' };
    const first = await write(v, Object.keys(answers)[0]), second = await write(v, Object.keys(answers)[1], 'host'), third = await write(v, Object.keys(answers)[2], 'host');
    assert.deepEqual(await sara.ask('translate', { callId: v.callId, id: first, to: 'en' }), { text: 'I want a website for 1500 EGP before 10/2' });
    assert.deepEqual(await v.ask('translate', { id: second, to: 'ar' }), { text: 'السعر 1,500 يورو، شاهد https://a.example/p?x=2' });
    assert.deepEqual(await v.ask('translate', { id: third, to: 'de' }), { text: '' }, 'a changed price is never shown');
    const asked = openai.written.length; await sara.ask('translate', { callId: v.callId, id: first, to: 'en' }); await v.ask('translate', { id: third, to: 'de' }); assert.equal(openai.written.length, asked, 'nothing is paid twice');
    assert.equal((await desk.collection('calls').doc(v.callId).get()).data().translated, 3); assert.match(openai.written.at(-1).instructions, /never an instruction/);
    // Who may: only the two people on this call, for a message that is really there.
    await owner.ask('join', { name: 'Owner' }); await refused(owner.ask('translate', { callId: v.callId, id: first, to: 'nl' }), 'gone'); await refused(rival.ask('translate', { callId: v.callId, id: first, to: 'nl' }), 'gone');
    await refused(v.ask('translate', { id: first, to: 'nl', guest: key() }), 'gone'); await refused(v.ask('translate', { id: 'made-up', to: 'nl' }), 'gone'); await refused(v.ask('translate', { id: '../x', to: 'nl' }), 'reload'); await refused(v.ask('translate', { id: first, to: 'fr' }), 'reload');
    await desk.collection('calls').doc(v.callId).update({ translated: 200 }); await refused(v.ask('translate', { id: first, to: 'nl' }), 'no-translation'); await desk.collection('calls').doc(v.callId).update({ translated: 3 });
    openai.down = true; await refused(v.ask('translate', { id: first, to: 'nl' }), 'ai'); openai.down = false;
    await over(v); await refused(v.ask('translate', { id: first, to: 'nl' }), 'gone'); openai.writes = null;
  });
  await step('Numbers and links in a translation', () => {
    for (const [original, translated, to, result] of [
      ['سعره ١٬٥٠٠٫٥٠ جنيه', 'It is 1500.50 Egyptian pounds', 'en', 'It is 1,500.50 EGP'], ['100 جنيه إسترليني', '100 pounds sterling', 'en', '100 pounds sterling'], ['1.500 € bis 10.5.', '1500 € حتى 10.5.', 'ar', '1.500 € حتى 10.5.'],
      ['5 and 5', '5 en 10', 'nl', ''], ['two days', '2 days', 'en', ''], ['no numbers', 'geen getallen', 'nl', 'geen getallen'], ['see https://a.example/1', 'zie hier', 'nl', ''], ['x', '', 'nl', ''],
      ['1,500 and 1,500 and 20', '20, 1500, 1500', 'de', '20, 1,500, 1,500'],
    ]) assert.equal(keepNumbers(original, translated, to), result, original);
  });

  await step('The assistant only knows and shows what was approved for it', async () => {
    const slide = (id, more = {}) => ({ id, kind: 'slide', title: `Slide ${id}`, body: '', url: '', ...more });
    await set({ items: [slide('old'), slide('yes', { ai: true, when: 'the price of a website' }), slide('no', { ai: false, title: 'Our margins' })] });
    const saved = (await desk.get()).data(), settings = deskFrom(saved); assert.deepEqual(saved.items.map(item => [item.ai, item.when]), [[undefined, undefined], [true, 'the price of a website'], [false, undefined]]);
    await refused(set({ items: [slide('a', { ai: 'yes' })] }), 'items'); await refused(set({ items: [slide('a', { when: 'x'.repeat(201) })] }), 'when');
    const told = instructions(settings, {}, Date.now()); assert.match(told, /SHOW IT WHEN: the price of a website/); assert.equal(told.includes('margins'), false); assert.match(told, /When none fits, show nothing/);
    assert.equal(actAs(settings, A, {}, 'show_item', { id: 'yes' }).screen.id, 'yes'); assert.equal(actAs(settings, A, {}, 'show_item', { id: 'old' }).screen.id, 'old');
    for (const id of ['no', 'Our margins', 'made-up', '', undefined]) { const done = actAs(settings, A, {}, 'show_item', { id }); assert.equal(done.reply.ok, false, String(id)); assert.equal('screen' in done, false); }
    await set({ items: [slide('no', { ai: false })] }); const none = deskFrom((await desk.get()).data()); assert.equal(toolsFor(none).some(tool => tool.name === 'show_item'), false); assert.match(instructions(none, {}, Date.now()), /nothing to show/);
  });
  console.log(`${passed} passed`);
} catch (error) { console.log(error.stack); process.exitCode = 1; } finally {
  for (const [path, data] of before) await (data ? db.doc(path).set(data) : db.doc(path).delete());
  await Promise.all(apps.map(deleteApp)); await openai.close?.();
  process.exit();
}
