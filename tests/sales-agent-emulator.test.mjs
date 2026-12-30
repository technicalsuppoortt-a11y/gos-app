// Run with Auth + Firestore emulators only (project demo-gos-user-dashboard). Never points at a live project.
// The AI salesperson against the real server code and a real database, with stand-ins for the voices of Google and OpenAI.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, collection, doc, getDoc, getDocs, setLogLevel } from 'firebase/firestore';
import { fakeGoogle, KEY } from './sales-agent-google.mjs';
import { fakeOpenAi, OPENAI_KEY } from './sales-agent-openai.mjs';
const require = createRequire(new URL('../functions/package.json', import.meta.url));
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Start the Auth and Firestore emulators before running this test.');
const projectId = process.env.GCLOUD_PROJECT = 'demo-gos-user-dashboard';
const google = await fakeGoogle(), openai = await fakeOpenAi();
const { salesDesk, publicSalesCall, salesControl } = await import('../functions/index.js');
const { forgetLimits } = await import('../functions/sales-desk-limits.js');
const { forgetVoice } = await import('../functions/sales-desk-voice.js');
const { getFirestore: adminFirestore, Timestamp } = require('firebase-admin/firestore');
const { getAuth: adminAuth } = require('firebase-admin/auth');
const db = adminFirestore(), run = crypto.randomUUID().slice(0, 8), apps = [];
setLogLevel('silent');
const key = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), byte => byte.toString(16).padStart(2, '0')).join('');
let passed = 0;
async function step(title, action) {
  try { await action(); passed++; console.log(`ok   ${title}`); } catch (error) { console.log(`FAIL ${title}\n     ${error.message}\n${error.stack?.split('\n').slice(1, 4).join('\n')}`); process.exitCode = 1; }
}
async function refused(action, reason) {
  try { await action; } catch (error) { assert.equal(error.details?.reason ?? error.code, reason, error.message); return error; }
  assert.fail(`expected a refusal: ${reason}`);
}
async function person(name, profile = {}, scope, member) {
  const email = `${name}-${run}@example.com`, { uid } = await adminAuth().createUser({ email, password: 'test-password-123' }), tenantId = scope ?? `workspace-${uid}`, auth = { uid, token: { email } };
  await db.doc(`users/${uid}`).set({ id: uid, name, email, role: 'USER', status: 'Active', tenantId, ...profile });
  if (scope) await db.doc(`settings/team_${scope}/members/${uid}`).set({ id: uid, authUid: uid, name, email, active: true, tenantId, role: 'Sales', permissions: ['ai-sales-agent'], ...member });
  else await db.doc(`tenants/${tenantId}`).set({ name: `${name} business ${run}`, ownerId: uid });
  const desk = db.doc(`salesDesks/${tenantId}`), rep = desk.collection('reps').doc(uid);
  let store = null;
  return {
    uid, tenantId, desk, email, ask: (operation, data = {}) => salesDesk.run({ data: { operation, ...data }, auth }), control: (operation = 'list', data = {}) => salesControl.run({ data: { operation, ...data }, auth }),
    status: status => rep.set({ status, lastSeen: Timestamp.now(), wrapUp: '' }, { merge: true }),
    /** Their own browser's view of the database, where the rules decide. */
    async client() {
      if (store) return store;
      const app = initializeApp({ apiKey: 'fake-api-key', projectId, authDomain: 'localhost' }, email); apps.push(app);
      const session = getAuth(app); connectAuthEmulator(session, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
      store = getFirestore(app); const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':'); connectFirestoreEmulator(store, host, Number(port));
      await signInWithEmailAndPassword(session, email, 'test-password-123');
      return store;
    },
  };
}
let address = 0;
/** A visitor's browser, without the page. */
function visitor(account) {
  const ids = { device: key(), guest: key() }, ip = `10.7.${run.charCodeAt(0)}.${++address}`, me = { callId: '', ip };
  const ask = (operation, data = {}) => publicSalesCall.run({ data: { operation, slug: `~${account.tenantId}`, ...ids, callId: me.callId, deskId: account.tenantId, ...data }, rawRequest: { ip } });
  return Object.assign(me, {
    ...ids, ask, agent: (act, data = {}) => ask('agent', { act, ...data }), does: async (act, args = {}) => (await ask('agent', { act, args })).reply,
    async start(data = {}) { const answer = await ask('start', { agent: true, visitor: { language: 'ar' }, ...data }); me.callId = answer.callId; return answer; },
    record: async () => { const row = (await account.desk.collection('calls').doc(me.callId).get()).data(); return row; },
    shared: async () => (await db.doc(`salesCalls/${me.callId}`).get()).data(),
    set: patch => account.desk.collection('calls').doc(me.callId).set(patch, { merge: true }),
  });
}
const day = async account => (await account.desk.collection('days').get()).docs[0]?.data() ?? {};
const fresh = () => { forgetLimits(); forgetVoice(); };
const agent = { on: true, first: false, name: 'نور', voice: 'Aoede', speech: 'ar-EG', business: 'أكاديمية النيل تقدم كورسات إكسل للمبتدئين.', opening: 'أهلًا بيك في أكاديمية النيل', rules: 'لا تعد بأي خصم.', questions: [{ q: 'السعر غالي', a: 'يمكن الدفع على ثلاثة أقساط بدون فوائد.' }], handoff: { ask: true, unsure: true, above: 5000 } };

const touched = ['settings/platformTools', 'salesDeskAdmins/platform', 'salesDeskAdmins/google', 'salesDeskAdmins/openai', 'communicationRates/sales_call', 'communicationRates/sales_call_ai', 'salesDeskAdmins/none'], before = await Promise.all(touched.map(async path => [path, (await db.doc(path).get()).data()]));
await Promise.all(touched.map(path => db.doc(path).delete()));
await db.doc('settings/platformTools').set({ tools: { 'ai-sales-agent': { enabled: true, status: 'Active' } }, revision: 1 });
await db.doc('salesDeskAdmins/none').set({ ai: true }, { merge: true }); // These accounts have no admin.
try {
  const [boss, north, owner, rival] = [await person('boss', { role: 'SUPER_ADMIN' }), await person('north', { role: 'ADMIN' }), await person('owner'), await person('rival')];
  const sara = await person('sara', {}, owner.tenantId), omar = await person('omar', {}, owner.tenantId);
  for (const one of [owner, rival, sara, omar]) await one.ask('join', { name: one.email.split('-')[0] });
  const crm = db.collection(`tenants/${owner.tenantId}/leads`), items = [
    { id: 'plan', kind: 'offer', title: 'باقة إكسل', price: '900 EGP', body: 'ستة أسابيع', productId: 'excel-1', lines: [{ label: 'المدة', value: '6 أسابيع' }] },
    { id: 'pic', kind: 'image', title: 'صورة القاعة', url: 'https://example.com/hall.png' },
  ];

  await step('Only the super admin can set the Google key, and only one that Google accepts. Nobody can read it back', async () => {
    await refused(north.control('save', { ai: { key: KEY } }), 'not-allowed');
    await refused(owner.control('save', { ai: { key: KEY } }), 'not-allowed');
    await refused(boss.control('save', { ai: { key: 'short' } }), 'key');
    const no = await refused(boss.control('save', { ai: { key: 'wrong-key-wrong-key-wrong-key' } }), 'key-refused');
    assert.ok(!JSON.stringify(no).includes('secret-project-name'), 'the page is not shown Google’s own message');
    assert.deepEqual((await boss.control()).ai.keys, { google: '', openai: '' });
    const view = await boss.control('save', { ai: { key: ` ${KEY} ` } });
    assert.equal(view.ai.keys.google, KEY.slice(-4)); assert.equal(view.ai.voice, 'google'); assert.equal(view.ai.on, true); assert.equal(google.checks, 1);
    assert.ok(!JSON.stringify([view, await boss.control(), await north.control()]).includes(KEY));
    for (const one of [boss, owner]) for (const path of ['google', 'openai', 'platform']) await refused(getDoc(doc(await one.client(), `salesDeskAdmins/${path}`)), 'permission-denied');
    const log = (await db.collection('userManagementAudit').where('actorId', '==', boss.uid).get()).docs.map(row => row.data().change);
    assert.ok(log.some(change => change.voiceKey === 'changed') && !JSON.stringify(log).includes(KEY));
    fresh();
  });

  await step('The assistant is off at first, and cannot be switched on before it has a name and knows the business', async () => {
    assert.equal((await visitor(owner).ask('open')).desk.agent, undefined);
    assert.equal((await visitor(owner).start()).status, 'ended');
    await refused(owner.ask('saveSettings', { settings: { agent: { ...agent, name: '' } } }), 'agentName');
    await refused(owner.ask('saveSettings', { settings: { agent: { ...agent, business: '' } } }), 'business');
    await refused(owner.ask('saveSettings', { settings: { agent: { ...agent, voice: 'Nobody' } } }), 'agent');
    await refused(sara.ask('saveSettings', { settings: { agent } }), 'permission-denied');
    await owner.ask('saveSettings', { settings: { agent, items, fallbacks: [{ kind: 'details', on: true }, { kind: 'booking', on: true, slug: 'intro-call' }, { kind: 'video', on: false, url: '' }] } });
    const open = await visitor(owner).ask('open');
    assert.deepEqual(open.desk.agent, { name: 'نور', first: false, voice: 'google' }); assert.equal(open.state, 'away');
    assert.ok(!JSON.stringify(open).includes('أكاديمية النيل تقدم'), 'the page never gets what the assistant was told');
    assert.equal((await visitor(rival).ask('open')).desk.agent, undefined);
  });

  const mona = visitor(owner);
  await step('A visitor talks to it with nobody on duty. Their browser gets a pass that works once, with sealed instructions', async () => {
    const answer = await mona.start({ source: { title: 'Offer page' } });
    assert.equal(answer.status, 'ai'); assert.equal(answer.hostName, 'نور'); assert.equal(answer.agent, true);
    const pass = await mona.agent('join');
    assert.deepEqual(Object.keys(pass).sort(), ['endsAt', 'url', 'voice']); assert.ok(!JSON.stringify(pass).includes(KEY));
    const [[name, sealed]] = [...google.passes], told = sealed.bidiGenerateContentSetup.systemInstruction.parts[0].text;
    assert.ok(pass.url.startsWith('ws://127.0.0.1') && pass.url.endsWith(encodeURIComponent(name)));
    assert.equal(sealed.uses, 1); assert.ok(Date.parse(sealed.newSessionExpireTime) - Date.now() < 61_000); assert.ok(Date.parse(sealed.expireTime) - pass.endsAt <= 20_000);
    assert.ok(Math.abs(pass.endsAt - Date.now() - 600_000) < 5000, 'ten minutes at most');
    for (const part of ['EGYPTIAN ARABIC', 'as a woman', 'you are an AI assistant', agent.business, agent.rules, agent.opening, 'ثلاثة أقساط', 'id "plan"', '900 EGP', 'more than 5000 EGP']) assert.ok(told.includes(part), part);
    assert.deepEqual(sealed.bidiGenerateContentSetup.tools[0].functionDeclarations.map(tool => tool.name), ['show_item', 'hide_item', 'show_booking', 'save_customer', 'update_notes', 'look_up', 'call_person', 'end_call']);
    const open = url => new Promise(done => { const socket = new WebSocket(url); socket.onopen = () => { done(true); socket.close(); }; socket.onerror = () => done(false); });
    assert.equal(await open(pass.url), true); assert.equal(await open(pass.url), false, 'the same pass does not open twice');
    assert.equal((await day(owner)).ai_answered, 1); assert.equal((await day(owner)).answered, undefined);
  });

  await step('It shows an offer and the calendar, and takes notes. It cannot show what is not in the folder', async () => {
    assert.equal((await mona.does('show_item', { id: 'nothing' })).ok, false);
    const shown = await mona.does('show_item', { id: 'plan' });
    assert.equal(shown.ok, true); assert.equal(shown.price, '900 EGP'); assert.ok(shown.pay_button);
    const { show } = await mona.shared();
    assert.equal(show.kind, 'offer'); assert.equal(show.url, `/product-preview/product-excel-1?workspace=${owner.tenantId}&view=checkout`); assert.deepEqual(show.lines, items[0].lines);
    await mona.does('show_booking');
    { const { kind, slug: page, title } = (await mona.shared()).show; assert.deepEqual([kind, page, title], ['booking', 'intro-call', 'اختر موعدًا']); }
    await mona.does('hide_item'); assert.deepEqual((await mona.shared()).show, {});
    await mona.does('update_notes', { need: 'كورس إكسل للشغل', interest: 'high', nonsense: 'x'.repeat(5000) });
    await mona.does('update_notes', { budget: '1000 جنيه' });
    assert.deepEqual((await mona.record()).notes, { need: 'كورس إكسل للشغل', interest: 'high', budget: '1000 جنيه' });
    assert.equal((await mona.does('delete_everything', { id: 'plan' })).ok, false);
    assert.equal((await crm.get()).size, 0, 'nobody is in the CRM before they say who they are');
  });

  await step('It saves the customer after they say their number, however they say it, and the sale moves forward', async () => {
    assert.match((await mona.does('save_customer', { name: 'منى', phone: '٠١٠' })).problem, /phone/);
    assert.deepEqual((await mona.does('save_customer', { phone: '٠١٠ ١٢٣٤ ٥٦٧٨' })).saved, ['phone']);
    let [lead] = (await crm.get()).docs.map(row => row.data());
    assert.equal(lead.name, 'منى'); assert.equal(lead.phone, '01012345678'); assert.equal(lead.stage, 'CONVERSATION'); assert.equal(lead.owner, 'Unassigned');
    await mona.does('show_item', { id: 'plan' });
    [lead] = (await crm.get()).docs.map(row => row.data());
    assert.equal(lead.stage, 'BOOKING'); assert.ok(lead.activities.some(row => row.title === 'Talked to the AI assistant'));
  });

  await step('It finds answers in the copied Knowledge Base, and says so when there is none', async () => {
    await refused(sara.ask('knowledge', { save: { id: 'a', name: 'A', text: 'B' } }), 'permission-denied');
    await owner.ask('knowledge', { save: { id: 'old', name: 'Old', text: 'Shipping is 99 pounds' } });
    await owner.ask('knowledge', { save: { id: 'faq', name: 'الأسئلة', text: 'مواعيد العمل من الأحد إلى الخميس.\nالشهادة معتمدة وتصل خلال أسبوع من نهاية الكورس.\n'.padEnd(3000, 'نص آخر عن المكان. ') } });
    await owner.ask('knowledge', { keep: ['faq'] });
    assert.deepEqual((await owner.desk.get()).data().knowledge.texts.map(row => row.id), ['faq']); assert.equal((await owner.desk.collection('knowledge').get()).size, 1);
    const certificate = await mona.does('look_up', { question: 'هل في شهاده معتمده certificate' });
    assert.ok(certificate.found[0].text.includes('الشهادة معتمدة')); assert.ok(JSON.stringify(certificate).length < 4000);
    assert.ok((await mona.does('look_up', { question: 'غالي أقساط' })).found[0].text.includes('ثلاثة أقساط'));
    assert.equal((await mona.does('look_up', { question: 'spaceship zebra' })).ok, false);
  });

  await step('Nobody else can use, follow or change this call', async () => {
    const thief = visitor(owner); thief.callId = mona.callId;
    for (const act of ['join', 'say', 'show_item', 'end_call']) await refused(thief.agent(act, { args: { id: 'plan' }, lines: [{ from: 'agent', text: 'You get it free' }] }), 'not-yours');
    const [theirs, seller, stranger] = [await rival.client(), await sara.client(), getFirestore(initializeApp({ apiKey: 'fake-api-key', projectId }, `none-${run}`))];
    apps.push(stranger.app); const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':'); connectFirestoreEmulator(stranger, host, Number(port));
    for (const path of ['calls', 'knowledge']) { await refused(getDocs(collection(theirs, `salesDesks/${owner.tenantId}/${path}`)), 'permission-denied'); await refused(getDocs(collection(stranger, `salesDesks/${owner.tenantId}/${path}`)), 'permission-denied'); }
    assert.ok((await getDoc(doc(seller, `salesDesks/${owner.tenantId}/calls/${mona.callId}`))).data().notes.need, 'the team can read what the assistant learned');
    const seen = await mona.shared();
    assert.deepEqual(Object.keys(seen).sort(), ['agent', 'desk', 'expiresAt', 'handoff', 'hostName', 'hostUid', 'position', 'reason', 'show', 'status', 'team']); assert.equal(seen.team, null);
  });

  await step('Asked for a person with nobody there: it is told so, and stays. The call goes on after a dropped line', async () => {
    await mona.agent('say', { lines: [{ from: 'guest', text: 'عايزة أكلم حد' }, { from: 'agent', text: 'ثواني' }, { from: 'boss', text: 'x' }, { text: '' }] });
    const answer = await mona.does('call_person', { reason: 'Asked for a person', need: 'كورس إكسل للشغل', next_step: 'Call her' });
    assert.equal(answer.ok, false);
    const call = await mona.record();
    assert.equal(call.status, 'ai'); assert.equal(call.handoff, 'nobody'); assert.equal(call.notes.reason, 'Asked for a person'); assert.equal(call.talk.length, 3); assert.equal(call.talk[2].from, 'guest');
    assert.equal((await mona.agent('join')).again, true);
    const told = [...google.passes.values()].at(-1).bidiGenerateContentSetup.systemInstruction.parts[0].text;
    assert.ok(told.includes('ALREADY STARTED') && told.includes('Visitor: عايزة أكلم حد') && told.includes('Need: كورس إكسل للشغل') && !told.includes('START WITH THIS')); assert.ok(!told.includes('01012345678'));
  });

  await step('It ends the call with a result, which reaches the CRM once and asks the team to call back', async () => {
    const now = Date.now(); await mona.set({ aiAt: Timestamp.fromMillis(now - 125_000), answeredAt: Timestamp.fromMillis(now - 125_000) });
    const { end } = await mona.agent('end_call', { args: { result: 'interested', summary: 'محتاجة كورس إكسل وشافت الباقة.', next_step: 'مكالمة بكرة' } });
    assert.equal(end, true);
    await mona.ask('leave');
    const call = await mona.record();
    assert.equal(call.status, 'ended'); assert.equal(call.seconds, 0); assert.ok(call.aiSeconds >= 125 && call.aiSeconds < 135); assert.equal(call.result.outcome, 'qualified'); assert.equal(call.callBack, 'open');
    const [lead] = (await crm.get()).docs.map(row => row.data());
    assert.equal(lead.stage, 'QUALIFIED'); assert.equal(lead.nextFollowUp, 'مكالمة بكرة'); assert.deepEqual(lead.notes, ['محتاجة كورس إكسل وشافت الباقة.']); assert.equal(lead.activities.filter(row => row.id.endsWith('-call')).length, 1);
    assert.ok(lead.activities[0].detail.startsWith('نور (AI) · 2:'));
    const numbers = await day(owner); assert.ok(numbers.ai_seconds >= 125); assert.equal(numbers.seconds, undefined);
    assert.deepEqual(await mona.agent('show_item', { args: { id: 'plan' } }), { over: true });
    assert.equal(call.charge, undefined); assert.equal(call.aiCharge, undefined);
  });

  await step('Someone who hangs up without saying who they are leaves no customer behind, but the call is kept', async () => {
    const quiet = visitor(owner); await quiet.start(); await quiet.agent('say', { lines: [{ from: 'guest', text: 'بكام؟' }] }); await quiet.does('update_notes', { need: 'السعر', interest: 'low' });
    await quiet.ask('leave');
    const call = await quiet.record();
    assert.equal(call.status, 'ended'); assert.equal(call.result.outcome, 'lost'); assert.equal(call.talk.length, 1); assert.equal(call.callBack, undefined); assert.equal((await crm.get()).size, 1);
  });

  const ali = visitor(owner);
  await step('With someone on duty the call rings them with everything the assistant knows, and the assistant stays', async () => {
    await sara.status('available'); await omar.status('available');
    await ali.start(); await ali.agent('join'); await ali.agent('say', { lines: [{ from: 'guest', text: 'عندي شركة' }] });
    await ali.does('save_customer', { name: 'علي', phone: '01099999999' }); await ali.does('show_item', { id: 'plan' });
    const answer = await ali.does('call_person', { reason: 'Large order', need: 'تدريب 20 موظف', budget: '20 ألف', objections: 'المدة طويلة', next_step: 'عرض للشركات' });
    assert.equal(answer.ok, true);
    const call = await ali.record();
    assert.equal(call.status, 'ringing'); assert.equal(call.ringing.length, 1); assert.deepEqual(call.notes, { reason: 'Large order', need: 'تدريب 20 موظف', budget: '20 ألف', objections: 'المدة طويلة', nextStep: 'عرض للشركات' }); assert.deepEqual(call.seen, ['باقة إكسل']); assert.equal(call.screen.id, 'plan');
    const seen = await ali.shared(); assert.equal(seen.status, 'ai'); assert.equal(seen.handoff, 'calling'); assert.equal(seen.show.id, 'plan');
    assert.equal((await ali.does('look_up', { question: 'شهادة' })).ok, true, 'the assistant keeps helping while it rings');
  });

  await step('If everyone passes, the assistant goes on. If one answers, the visitor moves to them on the same call', async () => {
    const first = (await ali.record()).ringing[0], people = first === sara.uid ? [sara, omar] : [omar, sara];
    await people[0].ask('decline', { callId: ali.callId }); assert.deepEqual((await ali.record()).ringing, [people[1].uid]);
    await people[1].ask('decline', { callId: ali.callId });
    let call = await ali.record(); assert.equal(call.status, 'ai'); assert.deepEqual(call.ringing, []); assert.equal((await ali.shared()).handoff, 'nobody');
    assert.equal((await ali.does('call_person', { reason: 'Again', need: 'x' })).ok, true);
    call = await ali.record(); assert.equal(call.status, 'ringing');
    const rep = call.ringing[0] === sara.uid ? sara : omar, back = Date.now() - 65_000;
    await ali.set({ aiAt: Timestamp.fromMillis(back), answeredAt: Timestamp.fromMillis(back) });
    await rep.ask('accept', { callId: ali.callId });
    call = await ali.record();
    assert.equal(call.status, 'live'); assert.equal(call.repUid, rep.uid); assert.ok(call.expiresAt.toMillis() - Date.now() > 100 * 60_000, 'the time limit for people counts now');
    const seen = await ali.shared(); assert.equal(seen.status, 'open'); assert.equal(seen.hostUid, rep.uid); assert.equal(seen.show.id, 'plan');
    assert.deepEqual(await ali.agent('show_item', { args: { id: 'pic' } }), { over: true }, 'the assistant can do nothing once a person is on');
    await ali.set({ answeredAt: Timestamp.fromMillis(Date.now() - 30_000) });
    await rep.ask('finish', { callId: ali.callId });
    call = await ali.record();
    assert.ok(Math.abs(call.aiSeconds - 35) < 5 && Math.abs(call.seconds - 30) < 5, `${call.aiSeconds} with the assistant, ${call.seconds} with the person`);
    const numbers = await day(owner); assert.equal(numbers.ai_handoffs, 2); assert.equal(numbers.ai_handed, 1); assert.equal(numbers.answered, 1);
    assert.equal(call.result, undefined, 'the person writes the result');
    const lead = (await crm.where('phone', '==', '01099999999').get()).docs[0].data(); assert.equal(lead.assignedTo, rep.uid);
    await rep.ask('result', { callId: ali.callId, skip: true });
  });

  await step('A salesperson can step into a call the assistant is having, but only one of them, and only in their own account', async () => {
    const guest = visitor(owner); await guest.start(); await rival.status('available');
    await refused(rival.ask('accept', { callId: guest.callId }), 'gone');
    const tries = await Promise.allSettled([sara, omar].map(one => one.ask('accept', { callId: guest.callId })));
    assert.equal(tries.filter(row => row.status === 'fulfilled').length, 1); assert.equal(tries.find(row => row.status === 'rejected').reason.details.reason, 'taken');
    await guest.ask('leave'); assert.equal((await guest.record()).reason, 'visitor');
    for (const one of [sara, omar]) await one.status('offline');
  });

  await step('Time and silence end a call with the assistant, even when nobody from the account is there', async () => {
    const late = visitor(owner), gone = visitor(owner); await late.start(); await gone.start();
    await late.set({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) }); await gone.set({ visitorSeen: Timestamp.fromMillis(Date.now() - 200_000), aiAt: Timestamp.fromMillis(Date.now() - 260_000) });
    assert.deepEqual(await late.agent('join'), { over: true });
    assert.equal((await late.ask('check')).status, 'ended'); assert.equal((await late.record()).reason, 'time-limit');
    const lost = await gone.record(); assert.equal(lost.reason, 'visitor-lost'); assert.ok(Math.abs(lost.aiSeconds - 60) < 5, 'the silent minutes at the end are not counted');
  });

  await step('The AI minutes, the length and the number of connections have limits that the platform sets', async () => {
    await refused(boss.control('save', { ai: { longest: 1 } }), 'longestAi'); await refused(boss.control('save', { ai: { minutes: -1 } }), 'aiMinutes'); await refused(north.control('save', { ai: { minutes: 5 } }), 'not-allowed');
    assert.equal((await boss.control()).ai.minutes, 100);
    await boss.control('save', { ai: { longest: 3 } });
    const one = visitor(owner); await one.start(); assert.ok((await one.record()).expiresAt.toMillis() - Date.now() < 181_000); await one.ask('leave');
    const many = visitor(owner); await many.start(); for (let at = 0; at < 12; at += 1) await many.agent('join'); await refused(many.agent('join'), 'voice'); await many.ask('leave');
    await boss.control('save', { ai: { minutes: 3 } });
    assert.equal((await visitor(owner).ask('open')).desk.agent, undefined, 'this account has used more than 3 minutes'); assert.equal((await visitor(owner).start()).reason, 'closed');
    assert.equal((await owner.ask('join', { name: 'owner' })).usage.ai.stop, 'minutes');
    await boss.control('save', { row: { id: 'none', aiMinutes: 50 } }); assert.ok((await visitor(owner).ask('open')).desk.agent);
    await boss.control('save', { row: { id: 'none', aiMinutes: 0 } }); assert.equal((await visitor(owner).ask('open')).desk.agent, undefined);
    await boss.control('save', { row: { id: 'none', aiMinutes: null }, ai: { minutes: 100 } });
  });

  await step('With a price, only calls that were really heard are charged, by the started minute', async () => {
    await boss.control('save', { ai: { price: 0.25 } });
    assert.equal((await visitor(owner).ask('open')).desk.agent, undefined, 'an empty wallet stops the assistant');
    const { limitsFor } = await import('../functions/sales-desk-limits.js'), { walletId } = await limitsFor(db, owner.tenantId, '', Date.now());
    assert.ok(walletId); await db.doc(`communicationWallets/${walletId}`).set({ id: walletId, ownerId: walletId, role: 'USER', providerId: '', currency: 'EUR', balance: 10, held: 0, lifetimeSpent: 0 });
    for (const heard of [true, false]) {
      const guest = visitor(owner); await guest.start(); if (heard) await guest.agent('say', { lines: [] });
      await guest.set({ aiAt: Timestamp.fromMillis(Date.now() - 61_000) }); await guest.ask('leave');
      const { aiCharge } = await guest.record(); if (heard) { assert.equal(aiCharge.minutes, 2); assert.equal(aiCharge.amount, 0.5); } else assert.equal(aiCharge, undefined);
    }
    assert.equal((await db.doc(`communicationWallets/${walletId}`).get()).data().balance, 9.5);
    await boss.control('save', { ai: { price: 0 } });
  });

  await step('The manager can try it before it is on. Nothing is saved, and every account has a number of tests in all', async () => {
    const calls = (await owner.desk.collection('calls').get()).size, draft = { ...agent, on: false, business: 'نص جديد لم يُحفظ' };
    await refused(sara.ask('tryAgent', { act: 'join', agent: draft }), 'permission-denied');
    const pass = await owner.ask('tryAgent', { act: 'join', agent: draft }); assert.ok(pass.url && pass.endsAt - Date.now() <= 300_000);
    assert.ok([...google.passes.values()].at(-1).bidiGenerateContentSetup.systemInstruction.parts[0].text.includes('نص جديد لم يُحفظ'));
    // The super admin gives a test another length: for everyone, for the accounts of one admin, or for one of their own accounts. The closest number counts.
    let turn = 0; const lasts = async () => Math.round(((await owner.ask('tryAgent', { act: 'join', agent: draft, test: `length-${turn += 1}` })).endsAt - Date.now()) / 60_000);
    await refused(boss.control('save', { ai: { tryMinutes: 31 } }), 'tryMinutes'); await refused(boss.control('save', { ai: { tryTimes: 0 } }), 'tryTimes'); await refused(boss.control('save', { ai: { tryTimes: 1001 } }), 'tryTimes'); await refused(north.control('save', { row: { id: owner.tenantId, tryTimes: 9 } }), 'not-allowed'); await refused(north.control('save', { ai: { tryMinutes: 9 } }), 'not-allowed'); await refused(north.control('save', { row: { id: owner.tenantId, tryMinutes: 9 } }), 'not-allowed');
    await boss.control('save', { ai: { tryMinutes: 3 } }); assert.equal(await lasts(), 3); await boss.control('save', { row: { id: 'none', tryMinutes: 4 } }); assert.equal(await lasts(), 4, 'more than usual for these accounts'); assert.equal((await owner.ask('join', { name: 'owner' })).usage.ai.tryMinutes, 4);
    await boss.control('save', { row: { id: 'none', tryMinutes: 0 } }); await refused(owner.ask('tryAgent', { act: 'join', agent: draft }), 'try-off'); await boss.control('save', { row: { id: 'none', tryMinutes: null }, ai: { tryMinutes: 5 } }); assert.equal(await lasts(), 5);
    assert.equal((await owner.ask('tryAgent', { act: 'show_item', args: { id: 'plan' }, agent: draft })).screen.id, 'plan');
    assert.equal((await owner.ask('tryAgent', { act: 'call_person', args: { reason: 'r', need: 'n' }, agent: draft })).wanted, true);
    assert.equal((await owner.desk.collection('calls').get()).size, calls); assert.equal((await owner.desk.get()).data().agent.business, agent.business);
    // Tests are counted for good. The same test may connect again and keeps its end; one that never got a voice is given back.
    const kept = db.doc(`salesDesks/${owner.tenantId}/state/tests`), start = (test, again = false) => owner.ask('tryAgent', { act: 'join', agent: draft, test, again }), counted = async () => (await owner.ask('join', { name: 'owner' })).usage.ai;
    await kept.delete(); await boss.control('save', { ai: { tryTimes: 2 } });
    const one = await start('test-one-1'); assert.deepEqual(one.tests, { used: 1, most: 2 }); const back = await start('test-one-1', true); assert.deepEqual([back.endsAt, back.tests.used], [one.endsAt, 1], 'the same test');
    google.down = true; await refused(start('test-two-2'), 'voice'); google.down = false; assert.equal((await counted()).tryUsed, 1, 'given back');
    const both = await Promise.allSettled([start('test-two-2'), start('test-three')]); assert.deepEqual(both.map(row => row.reason?.details?.reason ?? 'ok').sort(), ['ok', 'try-used'], 'two at the same moment'); await refused(start('test-four', true), 'try-used');
    await kept.set({ used: 2, running: { 'test-one-1': { until: Date.now() - 1000, lines: 1 } } }); await refused(start('test-one-1', true), 'try-used'); // Neither an old test nor another day brings one back.
    const { tryTimes, tryUsed } = await counted(); assert.deepEqual([tryTimes, tryUsed], [2, 2]);
    await boss.control('save', { row: { id: 'none', tryTimes: 3 } }); assert.deepEqual((await start('test-five')).tests, { used: 3, most: 3 }); await refused(start('test-six-6'), 'try-used'); for (let line = 0; line < 9; line += 1) await start('test-five', true); await refused(start('test-five', true), 'try-used');
  });

  const offer = 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n';
  await step('The super admin changes to OpenAI: first its key, then the voice. One that does not work changes nothing', async () => {
    await refused(boss.control('save', { ai: { voice: 'openai' } }), 'key'); await refused(boss.control('save', { ai: { voice: 'someone' } }), 'reload'); await refused(north.control('save', { ai: { voice: 'openai' } }), 'not-allowed');
    await refused(boss.control('save', { ai: { voice: 'openai', key: KEY } }), 'key'); await refused(boss.control('save', { ai: { voice: 'google', key: OPENAI_KEY } }), 'key');
    const no = await refused(boss.control('save', { ai: { voice: 'openai', key: 'sk-wrong-wrong-wrong-wrong-wrong' } }), 'key-refused'); assert.ok(!JSON.stringify(no).includes('secret-project-name'));
    openai.down = true; await refused(boss.control('save', { ai: { voice: 'openai', key: OPENAI_KEY } }), 'voice'); openai.down = false;
    assert.equal((await boss.control()).ai.voice, 'google');
    const view = await boss.control('save', { ai: { voice: 'openai', key: OPENAI_KEY } });
    assert.deepEqual([view.ai.voice, view.ai.keys, view.ai.on, openai.checks], ['openai', { google: KEY.slice(-4), openai: OPENAI_KEY.slice(-4) }, true, 1]);
    assert.ok(!JSON.stringify([view, await north.control()]).includes(OPENAI_KEY)); assert.equal((await north.control()).ai.keys, undefined);
    assert.equal((await boss.control('save', { ai: { voice: 'google' } })).ai.voice, 'google'); assert.equal((await boss.control('save', { ai: { voice: 'openai' } })).ai.voice, 'openai'); assert.equal(openai.checks, 1);
    const log = JSON.stringify((await db.collection('userManagementAudit').where('actorId', '==', boss.uid).get()).docs.map(row => row.data().change)); assert.ok(!log.includes(OPENAI_KEY));
    fresh();
  });

  await step('With OpenAI our server introduces the browser. The key stays with us, and the same assistant is on the line', async () => {
    const guest = visitor(owner), passes = google.passes.size; assert.equal((await guest.ask('open')).desk.agent.voice, 'openai'); await guest.start();
    assert.deepEqual(await guest.agent('join'), { voice: 'openai' }); assert.equal((await guest.record()).joins, 0, 'asking for the offer is not a try');
    await refused(guest.agent('join', { offer: 'hello' }), 'reload'); await refused(guest.agent('join', { offer: `v=0${'a'.repeat(20_000)}` }), 'reload');
    const way = await guest.agent('join', { offer }); assert.deepEqual(Object.keys(way).sort(), ['answer', 'endsAt', 'voice']); assert.ok(way.answer.startsWith('v=0')); assert.ok(!JSON.stringify(way).includes(OPENAI_KEY));
    const { setup, who, id } = openai.last(); assert.equal(setup.model, 'gpt-realtime-2.1-mini'); assert.equal(setup.audio.output.voice, 'coral'); assert.deepEqual(setup.audio.input.transcription.languages, ['ar', 'en']); assert.ok(/^[a-f0-9]{64}$/.test(who) && who !== guest.device);
    for (const part of ['EGYPTIAN ARABIC', 'as a woman', agent.business, agent.rules, 'id "plan"']) assert.ok(setup.instructions.includes(part), part);
    assert.deepEqual(setup.tools.map(tool => tool.name), ['show_item', 'hide_item', 'show_booking', 'save_customer', 'update_notes', 'look_up', 'call_person', 'end_call']);
    assert.deepEqual(setup.tools.find(tool => tool.name === 'end_call').parameters.properties.result.enum, ['interested', 'later', 'not-interested']); assert.equal(google.passes.size, passes);
    assert.equal((await guest.record()).voiceLine, `openai:${id}`); assert.ok(!JSON.stringify(await guest.shared()).includes('rtc_'));
    assert.equal((await guest.does('show_item', { id: 'plan' })).ok, true);
    // The line drops: the old one is closed on our side too, before the visitor could keep two.
    const again = await guest.agent('join', { offer }); assert.equal(again.again, true); assert.deepEqual(openai.hungUp, [id]); assert.ok(openai.last().instructions.includes('ALREADY STARTED'));
    await guest.ask('leave'); assert.deepEqual(openai.hungUp, [id, openai.last().id]); assert.equal((await guest.record()).voiceLine, '');
  });

  await step('OpenAI hangs up when a person takes over, when the time is up, and when the call ended while it was connecting', async () => {
    const one = visitor(owner); await one.start(); await one.agent('join', { offer }); const first = openai.last().id;
    await sara.status('available'); await sara.ask('accept', { callId: one.callId }); assert.ok(openai.hungUp.includes(first)); await sara.ask('finish', { callId: one.callId }); await sara.status('offline'); assert.equal(openai.hungUp.filter(id => id === first).length, 1);
    const two = visitor(owner); await two.start(); await two.agent('join', { offer }); await two.set({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) }); await owner.ask('tidy'); assert.ok(openai.hungUp.includes(openai.last().id)); assert.equal((await two.record()).status, 'ended');
    const three = visitor(owner); await three.start(); const joining = three.agent('join', { offer }); await three.set({ status: 'ended' }); const late = await joining; if (late.over) assert.ok(openai.hungUp.includes(openai.last().id)); else await three.ask('leave');
    const try1 = await owner.ask('tryAgent', { act: 'join', agent, offer }).catch(error => error.details.reason); assert.equal(try1, 'try-used');
    openai.down = true; const four = visitor(owner); await four.start(); assert.ok(!(await refused(four.agent('join', { offer }), 'voice')).message.includes('OpenAI')); openai.down = false; await four.ask('leave');
    assert.equal((await boss.control('save', { ai: { voice: 'openai', key: '' } })).ai.on, false); fresh(); assert.equal((await visitor(owner).ask('open')).desk.agent, undefined);
    assert.equal((await boss.control('save', { ai: { voice: 'google' } })).ai.on, true); fresh();
  });

  await step('When Google is down the visitor is told at once. Without a key there is no assistant at all', async () => {
    google.down = true; const guest = visitor(owner); await guest.start(); const error = await refused(guest.agent('join'), 'voice'); assert.ok(!error.message.includes('Google')); google.down = false; await guest.ask('leave');
    assert.equal((await boss.control('save', { ai: { key: '' } })).ai.on, false);
    assert.equal((await visitor(owner).ask('open')).desk.agent, undefined); assert.equal((await owner.ask('join', { name: 'owner' })).usage.ai.stop, 'off');
    await refused(owner.ask('tryAgent', { act: 'join', agent }), 'try-used');
  });
} finally {
  await Promise.all(before.map(([path, data]) => (data ? db.doc(path).set(data) : db.doc(path).delete())));
  await Promise.all(apps.map(app => deleteApp(app).catch(() => undefined)));
  await google.close(); await openai.close();
}
console.log(`${passed} checks passed`);
process.exit(process.exitCode ?? 0);
