// Run with Auth + Firestore + Storage emulators only (project demo-gos-user-dashboard). Never points at a live project.
// What the AI assistant knows: the whole platform for an account that sells it, and what stands in the files of the Sales folder.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fakeGoogle, KEY } from './sales-agent-google.mjs';
import { fakeOpenAi, OPENAI_KEY } from './sales-agent-openai.mjs';
const require = createRequire(new URL('../functions/package.json', import.meta.url));
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Start the Auth and Firestore emulators before running this test.');
process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= '127.0.0.1:9199';
const projectId = process.env.GCLOUD_PROJECT = 'demo-gos-user-dashboard';
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId, storageBucket: `${projectId}.appspot.com` });
process.env.SALES_AI_PATIENCE = '5';
const google = await fakeGoogle(), openai = await fakeOpenAi();
const { salesDesk, publicSalesCall, salesControl } = await import('../functions/index.js');
const { forgetLimits } = await import('../functions/sales-desk-limits.js'), { forgetVoice } = await import('../functions/sales-desk-voice.js'), { forgetGuides } = await import('../functions/sales-desk-knowledge.js');
const { findAnswers } = await import('../functions/sales-desk-agent.js'), { PLATFORM_KNOWLEDGE } = await import('../functions/sales-platform-knowledge.js'), { readFilm } = await import('../functions/sales-desk-films.js');
const { getFirestore } = require('firebase-admin/firestore'), { getAuth } = require('firebase-admin/auth'), { getStorage } = require('firebase-admin/storage');
const db = getFirestore(), bucket = getStorage().bucket(), run = crypto.randomUUID().slice(0, 8);
const key = () => crypto.randomUUID().replaceAll('-', '') + '00000000';
let passed = 0, address = 0;
async function step(title, action) {
  try { await action(); passed++; console.log(`ok   ${title}`); } catch (error) { console.log(`FAIL ${title}\n     ${error.message}\n${error.stack?.split('\n').slice(1, 4).join('\n')}`); process.exitCode = 1; }
}
async function refused(action, reason) {
  try { await action; } catch (error) { assert.equal(error.details?.reason ?? error.code, reason, error.message); return error; }
  assert.fail(`expected a refusal: ${reason}`);
}
async function person(name, profile = {}, tenant = {}) {
  const { uid } = await getAuth().createUser({ email: `${name}-${run}@example.com`, password: 'test-password-123' }), tenantId = `workspace-${uid}`, auth = { uid, token: { email: `${name}-${run}@example.com` } };
  await db.doc(`users/${uid}`).set({ id: uid, name, email: auth.token.email, role: 'USER', status: 'Active', tenantId, ...profile });
  await db.doc(`tenants/${tenantId}`).set({ name: `${name} business`, ownerId: uid, ...tenant });
  return { uid, tenantId, ask: (operation, data = {}) => salesDesk.run({ data: { operation, ...data }, auth }), control: (operation, data = {}) => salesControl.run({ data: { operation, ...data }, auth }) };
}
/** A visitor on a call with the assistant. `told`: its instructions, as Google got them. */
async function visitor(account) {
  const ids = { device: key(), guest: key() }, ip = `10.9.${run.charCodeAt(0)}.${++address}`;
  const ask = (operation, data = {}) => publicSalesCall.run({ data: { operation, slug: `~${account.tenantId}`, deskId: account.tenantId, ...ids, ...data }, rawRequest: { ip } });
  const { callId } = await ask('start', { agent: true, visitor: { language: 'ar' } });
  await ask('agent', { act: 'join', callId });
  const told = [...google.passes.values()].at(-1).bidiGenerateContentSetup.systemInstruction.parts[0].text;
  return { told, does: async (act, args) => (await ask('agent', { act, args, callId })).reply, leave: () => ask('leave', { callId }) };
}
const agent = { on: true, name: 'نور', speech: 'ar-EG', platform: true }, off = { ...agent, platform: false, business: 'أكاديمية تقدم كورسات إكسل.' };
const touched = ['settings/platformTools', 'salesDeskAdmins/platform', 'salesDeskAdmins/google', 'salesDeskAdmins/openai', 'communicationRates/sales_call', 'communicationRates/sales_call_ai', 'salesDeskAdmins/none', `billingPlans/know-${run}`, `billingPlans/know-old-${run}`, `billingPlans/know-brand-${run}`], before = await Promise.all(touched.map(async path => [path, (await db.doc(path).get()).data()]));
const fileUrl = (path, name = bucket.name) => `https://firebasestorage.googleapis.com/v0/b/${name}/o/${encodeURIComponent(path)}?alt=media&token=x`;
const plan = (ownerId, name, price, extra = {}) => ({ ownerId, kind: 'plan', audience: 'admin', status: 'active', visible: true, price, currency: 'USD', billingType: 'monthly', aiCredits: 4000, name: { en: name, ar: `باقة ${name}` }, features: { en: ['Everything included'], ar: ['كل شيء مشمول'] }, ...extra });
try {
  await Promise.all(touched.map(path => db.doc(path).delete()));
  const [boss, partner, plain] = [await person('boss', { role: 'SUPER_ADMIN' }), await person('partner', { role: 'ADMIN' }), await person('plain', { role: 'ADMIN' })];
  await db.doc('settings/platformTools').set({ tools: { 'ai-sales-agent': { enabled: true, status: 'Active', admins: null, accounts: null } }, revision: 1 });
  for (const id of ['none', partner.uid, plain.uid, boss.uid]) await db.doc(`salesDeskAdmins/${id}`).set({ ai: true });
  const under = async admin => { const one = await person(`shop-${admin?.uid.slice(0, 4) ?? 'own'}`, admin ? { supportParentId: admin.uid } : {}, admin ? { supportParentId: admin.uid, billingOwnerId: admin.uid } : {}); if (admin) await db.doc(`settings/platformTools_admin_${admin.uid}`).set({ tools: { 'ai-sales-agent': { enabled: true, status: 'Active' } } }); await db.doc(`salesDesks/${one.tenantId}/state/limits`).set({ ai: true }); return one; };
  const own = await under(null), shop = await under(partner), other = await under(plain);
  await db.doc(`dashboardBrands/${partner.uid}`).set({ values: { name: 'Orbit Cloud' } });
  await Promise.all([
    db.doc(`billingPlans/know-${run}`).set(plan('platform', `Growth ${run}`, 149)), db.doc(`billingPlans/know-old-${run}`).set(plan('platform', `Old ${run}`, 77, { status: 'archived' })),
    db.doc(`billingPlans/know-brand-${run}`).set(plan(partner.uid, `Orbit Pro ${run}`, 39, { audience: 'user', currency: 'EUR' })),
  ]);
  await boss.control('save', { ai: { key: KEY } }); forgetLimits(); forgetVoice(); forgetGuides();
  for (const one of [own, shop, other]) await one.ask('join', { name: 'owner' });

  await step('Every text of the guide is short enough to be heard whole, in two languages with the same numbers', async () => {
    const numbers = value => (value.replace(/\+20 103 897 9275|01038979275/g, '').match(/\d+/g) ?? []).sort().join(' ');
    assert.equal(new Set(PLATFORM_KNOWLEDGE.map(row => row.id)).size, PLATFORM_KNOWLEDGE.length);
    for (const row of PLATFORM_KNOWLEDGE) { assert.ok(row.en.length <= 700 && row.ar.length <= 700, row.id); assert.equal(numbers(row.ar), numbers(row.en), row.id); if (!row.own) assert.ok(!/upk?lick/i.test(JSON.stringify(row)), `${row.id} names UpKlick`); }
  });

  await step('Without the switch the assistant knows nothing about the platform', async () => {
    await own.ask('saveSettings', { settings: { agent: off } });
    const guest = await visitor(own); assert.ok(!guest.told.includes('THE PLATFORM YOU SELL')); assert.equal((await guest.does('look_up', { question: 'free trial تجربة مجانية' })).ok, false); await guest.leave();
    await refused(own.ask('saveSettings', { settings: { agent: { ...off, business: '' } } }), 'business'); await refused(own.ask('saveSettings', { settings: { agent: { ...agent, platform: 'yes' } } }), 'agent');
  });

  await step('An account that sells the platform starts with the switch on, and nobody else does', async () => {
    await partner.ask('join', { name: 'owner' }); const about = async one => (await db.doc(`salesDesks/${one.tenantId}`).get()).data();
    assert.deepEqual([(await about(partner)).agent?.platform, (await about(partner)).sells, (await about(partner)).agent?.on ?? false], [true, true, false]);
    assert.deepEqual([(await about(shop)).agent?.platform ?? false, (await about(shop)).sells], [false, false]);
    // Somebody who turned it off keeps it off.
    await partner.ask('saveSettings', { settings: { agent: { ...off, on: false } } }); await partner.ask('join', { name: 'owner' }); assert.equal((await about(partner)).agent.platform, false);
  });

  await step('With it, the assistant sells UpKlick: every tool, the published plans of this moment, and what is not ready yet', async () => {
    await own.ask('saveSettings', { settings: { agent } });
    const guest = await visitor(own);
    for (const part of ['THE PLATFORM YOU SELL', 'This business sells UpKlick', '99 US dollars', `Growth ${run}`, '149 USD a month', 'Never promise a date', 'support@upklick.net']) assert.ok(guest.told.includes(part), part);
    assert.ok(!guest.told.includes(`Old ${run}`) && !guest.told.includes('{P}'));
    const first = async question => (await guest.does('look_up', { question })).found?.[0].name ?? '';
    const asked = { 'السعر سعر الاشتراك price subscription': 'Price', 'تجربة مجانية free trial': 'Free trial', 'ربط واتساب connect WhatsApp': 'Connecting WhatsApp', 'استرداد فلوس refund': 'Refunds', 'مزامنة تقويم جوجل Google Calendar': 'What is not ready', 'فوري كاشير Fawry Kashier': 'How your own customers', 'علامة بيضاء باسمي white label': 'White-label', 'نطاق دومين domain': 'Your own web address', 'أمان البيانات data safe': 'Safety of data', 'إلغاء cancel': 'Renewing', 'عنوان الشركة phone address': 'Contact', 'إعلانات فيسبوك Facebook ads': 'Marketing: Facebook', 'رسائل SMS': 'What is not ready' };
    for (const [question, answer] of Object.entries(asked)) assert.ok((await first(question)).startsWith(answer), `${question}: ${await first(question)}`);
    assert.ok(JSON.stringify(await guest.does('look_up', { question: `Growth ${run} plan باقة` })).includes('149 USD')); await guest.leave();
  });

  await step('A partner with its own brand sells under its own name and prices. UpKlick is never named', async () => {
    await shop.ask('saveSettings', { settings: { agent } });
    const guest = await visitor(shop); assert.ok(guest.told.includes('This business sells Orbit Cloud') && guest.told.includes('39 EUR a month')); assert.ok(!/upk?lick|99 US|149 USD/i.test(guest.told));
    for (const question of ['price سعر', 'white label', 'contact address phone', 'refund استرداد', 'trial', 'ask copilot']) assert.ok(!/upk?lick|\+20 103/i.test(JSON.stringify(await guest.does('look_up', { question }))), question);
    await guest.leave(); const guide = await shop.ask('platformGuide'); assert.equal(guide.name, 'Orbit Cloud'); assert.ok(!/upk?lick/i.test(JSON.stringify(guide)));
    await other.ask('saveSettings', { settings: { agent } }); assert.equal((await other.ask('platformGuide')).name, 'UpKlick', 'an admin without a brand of its own sells UpKlick');
  });

  await step('It answers from everything that stands on the items it may show, and from nothing on the others', async () => {
    await own.ask('saveSettings', { settings: { agent, items: [
      { id: 'offer', kind: 'offer', title: 'عرض التدريب', price: '900 EGP', body: 'التدريب في قاعة المعادي ومعه شهادة معتمدة', url: 'https://example.com/pay', lines: [{ label: 'المدة', value: 'ستة أسابيع' }] },
      { id: 'secret', kind: 'slide', title: 'هامش الربح', body: 'الهامش الداخلي أربعون بالمئة', url: '', ai: false },
    ] } });
    const guest = await visitor(own); assert.ok(JSON.stringify(await guest.does('look_up', { question: 'شهادة معتمدة' })).includes('المعادي')); assert.ok(!JSON.stringify(await guest.does('look_up', { question: 'هامش الربح الداخلي' })).includes('أربعون')); await guest.leave();
  });

  const path = `tenants/${own.tenantId}/commerce/media/1_prices.pdf`, foreign = `tenants/${shop.tenantId}/commerce/media/1_other.pdf`, pdf = Buffer.from('%PDF-1.4 a small test file');
  await step('A file is read by the AI, checked by a manager, and only then known', async () => {
    await Promise.all([bucket.file(path).save(pdf, { contentType: 'application/pdf', resumable: false }), bucket.file(`${path}.txt`).save('الشحن مجاني فوق 500 جنيه', { contentType: 'text/plain; charset=utf-8', resumable: false }), bucket.file(foreign).save(pdf, { contentType: 'application/pdf', resumable: false }), bucket.file(`${path}.zip`).save(pdf, { contentType: 'application/zip', resumable: false })]);
    const item = (id, url, extra = {}) => ({ id, kind: 'pdf', title: `ملف ${id}`, body: '', url, ...extra });
    await own.ask('saveSettings', { settings: { agent, items: [item('list', fileUrl(path)), item('ship', fileUrl(`${path}.txt`)), item('zip', fileUrl(`${path}.zip`)), item('theirs', fileUrl(foreign)), item('bucket', fileUrl(path, 'someone-else')), item('web', 'https://example.com/a.pdf'), item('gone', fileUrl(`${path}.none`))] } });
    google.writes = { text: 'كورس التصوير سعره 1450 جنيه ويبدأ في مارس' };
    assert.deepEqual(await own.ask('itemText', { act: 'read', item: 'list' }), google.writes);
    const sent = google.written.at(-1).contents[0].parts; assert.deepEqual(sent[1], { inlineData: { mimeType: 'application/pdf', data: pdf.toString('base64') } });
    let guest = await visitor(own); assert.equal((await guest.does('look_up', { question: 'كورس التصوير مارس' })).found?.some(row => row.text.includes('1450')) ?? false, false, 'not before it is saved'); await guest.leave();
    // The page reads new files by itself: the text is put aside, and a file that cannot be read says why.
    const row = async id => (await db.doc(`salesDesks/${own.tenantId}`).get()).data().knowledge.items.find(one => one.id === id);
    await own.ask('itemText', { act: 'read', item: 'list', keep: true }); assert.deepEqual([(await row('list')).draft, (await row('list')).url], [true, fileUrl(path)]); assert.deepEqual(await own.ask('itemText', { act: 'get', item: 'list' }), { ...google.writes, draft: true });
    guest = await visitor(own); assert.ok(!guest.told.includes('look_up knows what stands in it')); assert.ok(!JSON.stringify(await guest.does('look_up', { question: 'كورس التصوير مارس' })).includes('1450'), 'not before somebody has checked it'); await guest.leave();
    await refused(own.ask('itemText', { act: 'read', item: 'zip', keep: true }), 'file-type'); assert.deepEqual([(await row('zip')).problem, (await row('zip')).letters], ['file-type', 0]); await refused(own.ask('itemText', { act: 'read', item: 'gone', keep: true }), 'file-gone'); assert.equal((await row('gone')).problem, 'file-gone');
    await own.ask('itemText', { act: 'save', item: 'list', text: google.writes.text }); assert.equal((await row('list')).draft, undefined);
    assert.deepEqual(await own.ask('itemText', { act: 'get', item: 'list' }), google.writes);
    guest = await visitor(own); assert.ok(guest.told.includes('look_up knows what stands in it')); assert.ok(JSON.stringify(await guest.does('look_up', { question: 'كورس التصوير مارس' })).includes('1450')); await guest.leave();
    const asked = google.written.length; assert.equal((await own.ask('itemText', { act: 'read', item: 'ship' })).text, 'الشحن مجاني فوق 500 جنيه'); assert.equal(google.written.length, asked, 'plain text needs no AI');
  });
  await step('Files of other accounts, other places and other kinds are not read', async () => {
    for (const [item, reason] of Object.entries({ theirs: 'file-place', bucket: 'file-place', web: 'file-place', zip: 'file-type', gone: 'file-gone', nothing: 'reload' })) await refused(own.ask('itemText', { act: 'read', item }), reason);
    await refused(own.ask('itemText', { act: 'save', item: 'list', text: 'x'.repeat(20_001) }), 'knowledge'); await refused(own.ask('itemText', { act: 'steal', item: 'list' }), 'knowledge');
    const { uid } = await getAuth().createUser({ email: `rep-${run}@example.com` }), auth = { uid, token: { email: `rep-${run}@example.com` } };
    await db.doc(`users/${uid}`).set({ id: uid, name: 'rep', email: auth.token.email, role: 'USER', status: 'Active', tenantId: own.tenantId }); await db.doc(`settings/team_${own.tenantId}/members/${uid}`).set({ id: uid, authUid: uid, name: 'rep', email: auth.token.email, active: true, tenantId: own.tenantId, role: 'Sales', permissions: ['ai-sales-agent'] });
    for (const operation of ['itemText', 'platformGuide']) await refused(salesDesk.run({ data: { operation, act: 'get', item: 'list' }, auth }), 'permission-denied');
  });
  await step('A film is watched in the background, put aside until it is checked, and never stays with Google', async () => {
    const root = db.doc(`salesDesks/${own.tenantId}`), saved = (await root.get()).data().items, row = async id => (await root.get()).data().knowledge.items.find(one => one.id === id), film = (id, url) => ({ id, kind: 'video', title: `Film ${id}`, body: '', url }), watch = id => readFilm(db, { tenantId: own.tenantId, itemId: id, bucket });
    const read = (item, data = {}) => own.ask('itemText', { act: 'read', item, keep: true, ...data }), name = `tenants/${own.tenantId}/media/film.mp4`, big = Buffer.alloc(9 * 1024 * 1024, 7); await bucket.file(name).save(big, { contentType: 'video/mp4', resumable: false }); await bucket.file(`${name}.avi`).save(pdf, { contentType: 'video/x-msvideo', resumable: false });
    await own.ask('saveSettings', { settings: { items: [...saved, film('own', fileUrl(name)), film('tube', 'https://youtu.be/dQw4w9WgXcQ?t=4'), film('other', 'https://vimeo.com/123456789'), film('avi', fileUrl(`${name}.avi`)), film('lost', fileUrl(`${name}.none`)), film('theirs2', fileUrl(foreign))] } });
    assert.deepEqual(await read('own'), { text: '', waiting: true }); assert.equal((await row('own')).waiting, true); assert.equal((await root.collection('films').doc('own').get()).data().state, 'waiting');
    google.writes = { text: 'دورة الرسم سعرها 2300 جنيه وتبدأ يوم السبت' }; assert.equal(await watch('own'), 'done'); assert.equal(await watch('own'), '', 'once');
    const [lent] = google.films, asked = google.written.at(-1); assert.deepEqual([lent.type, lent.size, lent.bytes, lent.pieces, lent.gone], ['video/mp4', big.length, big.length, 2, true]); assert.deepEqual(asked.contents[0].parts[0], { fileData: { fileUri: `https://google.test/${lent.name}`, mimeType: 'video/mp4' }, videoMetadata: { endOffset: '1200s' } });
    assert.equal((await row('own')).draft, true); assert.equal((await row('own')).waiting, undefined); assert.equal((await root.collection('films').get()).size, 0); assert.deepEqual(await own.ask('itemText', { act: 'get', item: 'own' }), { ...google.writes, draft: true });
    let guest = await visitor(own); assert.ok(!JSON.stringify(await guest.does('look_up', { question: 'دورة الرسم' })).includes('2300'), 'not before somebody has checked it'); await guest.leave(); await own.ask('itemText', { act: 'save', item: 'own', text: google.writes.text });
    guest = await visitor(own); assert.ok(JSON.stringify(await guest.does('look_up', { question: 'دورة الرسم' })).includes('2300')); await guest.leave();
    // A public film on YouTube needs no copy.
    await read('tube'); assert.equal(await watch('tube'), 'done'); assert.equal(google.films.length, 1); assert.deepEqual(google.written.at(-1).contents[0].parts[0], { fileData: { fileUri: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, videoMetadata: { endOffset: '1200s' } });
    for (const [item, reason] of Object.entries({ other: 'film-place', theirs2: 'film-place', avi: 'film-type', lost: 'file-gone' })) { await refused(read(item), reason); assert.equal((await row(item)).problem, reason); }
    // When it goes wrong, what was known before stays.
    await read('own'); google.writes = null; assert.equal(await watch('own'), 'film-failed'); assert.equal((await row('own')).problem, 'film-failed'); assert.equal(google.films.at(-1).gone, true); assert.ok((await own.ask('itemText', { act: 'get', item: 'own' })).text.includes('2300'));
    await read('own'); await own.ask('saveSettings', { settings: { items: saved } }); assert.equal(await watch('own'), '', 'a film that was taken away is not read'); assert.equal((await root.collection('films').get()).size, 0);
    await refused(own.control('save', { ai: { films: false } }), 'not-allowed'); assert.equal((await boss.control('list')).ai.films, true); assert.equal((await boss.control('save', { ai: { films: false } })).ai.films, false); await own.ask('saveSettings', { settings: { items: [...saved, film('own', fileUrl(name))] } }); await refused(read('own'), 'film-off'); await boss.control('save', { ai: { films: true } });
    // What was known about films that are gone goes with the next change.
    await own.ask('saveSettings', { settings: { items: saved } }); await own.ask('itemText', { act: 'save', item: 'ship', text: '' }); assert.equal((await root.collection('knowledge').get()).docs.some(doc => doc.id === 'item_own'), false);
  });
  await step('Copying the Knowledge Base again keeps the texts of files. A changed or removed file is forgotten', async () => {
    const root = db.doc(`salesDesks/${own.tenantId}`), about = async () => { const { items, ...rest } = (await root.get()).data().knowledge; return { ...rest, items: items.filter(row => !row.problem) }; }, items = (await root.get()).data().items;
    await own.ask('knowledge', { save: { id: 'faq', name: 'FAQ', text: 'We open at nine.' } }); assert.equal((await own.ask('knowledge', { open: 'faq' })).text, 'We open at nine.'); await own.ask('knowledge', { keep: ['faq'] }); assert.equal((await about()).items.length, 1); assert.equal((await about()).texts.length, 1);
    await own.ask('knowledge', { keep: [] }); assert.equal((await about()).items[0].id, 'list'); assert.equal((await root.collection('knowledge').get()).size, 1);
    await own.ask('saveSettings', { settings: { items: items.map(item => (item.id === 'list' ? { ...item, url: fileUrl(`${path}.new`) } : item)) } });
    let guest = await visitor(own); assert.ok(!guest.told.includes('look_up knows what stands in it')); assert.ok(!JSON.stringify(await guest.does('look_up', { question: 'كورس التصوير مارس' })).includes('1450')); await guest.leave();
    await own.ask('saveSettings', { settings: { items: items.filter(item => item.id !== 'list') } }); await own.ask('itemText', { act: 'save', item: 'ship', text: 'الشحن مجاني' }); assert.deepEqual((await about()).items.map(row => row.id), ['ship']); assert.deepEqual((await root.collection('knowledge').get()).docs.map(doc => doc.id), ['item_ship']);
    await own.ask('itemText', { act: 'save', item: 'ship', text: '' }); assert.deepEqual((await about()).items, []);
  });
  await step('OpenAI reads the same files when its key is the one in use', async () => {
    await boss.control('save', { ai: { voice: 'openai', key: OPENAI_KEY } }); forgetLimits(); forgetVoice(); openai.writes = { text: 'Course: 1450 EGP' };
    await bucket.file(`${path}.png`).save(pdf, { contentType: 'image/png', resumable: false }); const items = [['a', path, 'pdf'], ['b', `${path}.png`, 'image']].map(([id, file, kind]) => ({ id, kind, title: id, body: '', url: fileUrl(file) }));
    await own.ask('saveSettings', { settings: { items } });
    for (const [item, type] of [['a', 'input_file'], ['b', 'input_image']]) { assert.equal((await own.ask('itemText', { act: 'read', item })).text, 'Course: 1450 EGP'); const [text, file] = openai.written.at(-1).input[0].content; assert.equal(text.type, 'input_text'); assert.equal(file.type, type); assert.ok((file.file_data ?? file.image_url).startsWith(`data:${type === 'input_file' ? 'application/pdf' : 'image/png'};base64,`)); }
    openai.writes = { text: ' ' }; await refused(own.ask('itemText', { act: 'read', item: 'a' }), 'file-empty');
    // With only this key a film is heard and not seen.
    const film = `tenants/${own.tenantId}/media/heard.mp4`; await bucket.file(film).save(pdf, { contentType: 'video/mp4', resumable: false }); await bucket.file(`${film}.big`).save(Buffer.alloc(26 * 1024 * 1024), { contentType: 'video/mp4', resumable: false }); await own.ask('saveSettings', { settings: { items: [['f', fileUrl(film)], ['g', fileUrl(`${film}.big`)], ['y', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ']].map(([id, url]) => ({ id, kind: 'video', title: id, body: '', url })) } });
    await boss.control('save', { ai: { voice: 'google', key: '' } }); await boss.control('save', { ai: { voice: 'openai' } }); forgetVoice(); openai.hears = () => 'The course costs 1450.'; await own.ask('itemText', { act: 'read', item: 'f' }); assert.equal(await readFilm(db, { tenantId: own.tenantId, itemId: 'f', bucket }), 'done');
    const row = (await db.doc(`salesDesks/${own.tenantId}`).get()).data().knowledge.items.find(one => one.id === 'f'); assert.deepEqual([row.draft, row.heard], [true, true]); assert.equal((await own.ask('itemText', { act: 'get', item: 'f' })).text, 'The course costs 1450.'); await refused(own.ask('itemText', { act: 'read', item: 'g' }), 'film-large'); await refused(own.ask('itemText', { act: 'read', item: 'y' }), 'film-google');
  });
  assert.ok(findAnswers([{ name: 'a', text: 'hello', also: 'مرحبا' }], 'مرحبا')[0].text === 'hello');
} finally {
  await Promise.all(before.map(([path, data]) => (data ? db.doc(path).set(data) : db.doc(path).delete())));
  await google.close(); await openai.close();
}
console.log(`${passed} checks passed`);
process.exit(process.exitCode ?? 0);
