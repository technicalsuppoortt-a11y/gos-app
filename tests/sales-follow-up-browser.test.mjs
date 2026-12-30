// The email after a call: the AI writes a first version, the salesperson changes it, and nothing leaves before Send.
// The AI and the mail service are stand-ins, so nothing is sent and nothing is paid.
import assert from 'node:assert/strict';
import { db, eventually, functions, person, startDashboard, step, switchTool, Timestamp, total } from './sales-desk-fixture.mjs';
import { fakeOpenAi, OPENAI_KEY } from './sales-agent-openai.mjs';

const openai = await fakeOpenAi(), mails = [], realFetch = globalThis.fetch; let mailWorks = true;
globalThis.fetch = async (url, options) => {
  if (!String(url).startsWith('https://api.resend.com/')) return realFetch(url, options);
  if (!mailWorks) return new Response('{}', { status: 500 });
  const id = options.headers['Idempotency-Key']; if (!mails.some(mail => mail.id === id)) mails.push({ ...JSON.parse(options.body), id });
  return Response.json({ id: 'mail' });
};
const mailOn = on => { process.env.RESEND_API_KEY = on ? 'test-mail-key' : ''; process.env.COMMERCE_PORTAL_FROM = on ? 'Upklick <hello@example.com>' : ''; }; mailOn(true); process.env.APP_ORIGIN = 'https://app.example.com';
const keys = db.doc('salesDeskAdmins/openai'); await db.doc('salesDeskAdmins/google').delete(); await db.doc('salesDeskAdmins/platform').set({ voice: 'openai' }, { merge: true }); await keys.set({ key: OPENAI_KEY, ending: 'abcd' });

await switchTool();
const sara = await person('Sara'), omar = await person('Omar', { scope: sara.tenantId }), lina = await person('Lina', { scope: sara.tenantId }), rival = await person('Rival');
for (const one of [sara, omar, lina, rival]) await one.ask('join', { name: one.name });
await sara.ask('saveSettings', { settings: { language: 'en', items: [{ id: 'plan', kind: 'offer', title: 'Growth plan', body: 'Setup takes 3 days.', url: '', price: '1,500 EUR', lines: [] }].map(({ lines, ...item }) => item) } }).catch(error => assert.fail(error.message));
const desk = db.doc(`salesDesks/${sara.tenantId}`), refused = reason => error => error.details?.reason === reason || assert.fail(`${error.details?.reason}: ${error.message}`);
// Its made-up name holds digits, and those would count as numbers that were said.
await desk.set({ name: 'Nile' }, { merge: true });
const key = () => Buffer.from(crypto.getRandomValues(new Uint8Array(20))).toString('hex'), ask = (operation, data = {}) => functions.publicSalesCall.run({ data: { operation, ...data }, rawRequest: { ip: `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });
const ready = () => desk.collection('reps').doc(omar.uid).set({ status: 'available', lastSeen: Timestamp.now(), wrapUp: '' }, { merge: true });
/** A call of Omar that has ended, with what was said and shown on it. */
async function endedCall(visitor = { name: 'Mona Adel', email: 'mona@example.com', phone: '01012345678', language: 'en' }) {
  await ready(); const guest = key(), { callId, deskId } = await ask('start', { slug: `~${sara.tenantId}`, device: key(), guest, visitor }); await omar.ask('accept', { callId });
  await desk.collection('calls').doc(callId).update({ shown: { offer: 'Growth plan' } }); await omar.ask('finish', { callId }); await omar.ask('result', { callId, outcome: 'follow-up', note: 'Has 12 shops. Seems unsure about money.', nextStep: 'Send the offer' }).catch(async () => omar.ask('result', { callId, skip: true }));
  return callId;
}
const callOf = async id => (await desk.collection('calls').doc(id).get()).data(), draft = { subject: 'Your Growth plan', body: 'Hello Mona,\n\nThank you for the talk. The Growth plan costs 1,500 EUR and setup takes 3 days.\n\nWarm regards,\nOmar' };
let site;
try {
  let call;
  await step('the AI writes from the call and the offers only, in the customer\'s language, and nothing is sent', async () => {
    call = await endedCall(); openai.writes = draft; const answer = await omar.ask('followUp', { callId: call, act: 'draft' }); assert.deepEqual(answer, { ...draft, check: [], language: 'en' }); assert.equal(mails.length, 0);
    const asked = JSON.stringify(openai.written.at(-1)); assert.match(asked, /Growth plan/); assert.match(asked, /1,500 EUR/); assert.match(asked, /Mona Adel/); assert.equal(/01012345678|mona@example\.com/.test(asked), false, 'no phone number or address for the AI'); assert.match(asked, /Write in English/);
    await omar.ask('followUp', { callId: call, act: 'draft', language: 'ar' }); assert.match(JSON.stringify(openai.written.at(-1)), /Write in Arabic/);
  });

  await step('a number that was never said is pointed out', async () => {
    openai.writes = { ...draft, body: `${draft.body}\n\nYou save 20% until 31 January.` }; assert.deepEqual((await omar.ask('followUp', { callId: call, act: 'draft' })).check, ['20', '31']);
    openai.writes = { ...draft, body: 'Der Growth plan kostet 1.500 EUR, also ١٬٥٠٠ EUR.' }; assert.deepEqual((await omar.ask('followUp', { callId: call, act: 'draft' })).check, [], 'the same price written another way'); openai.writes = draft;
  });

  await step('only the salesperson of the call, or a manager', async () => {
    for (const act of ['draft', 'send']) { await assert.rejects(lina.ask('followUp', { callId: call, act, ...draft })); await assert.rejects(rival.ask('followUp', { callId: call, act, ...draft }), refused('gone')); }
    assert.equal((await sara.ask('followUp', { callId: call, act: 'draft' })).subject, draft.subject); assert.equal(mails.length, 0);
  });

  await step('Send: one email in the account\'s name, answers go to the salesperson, and it is on the call', async () => {
    await assert.rejects(omar.ask('followUp', { callId: call, act: 'send', subject: ' ', body: 'x' }), refused('follow-up'));
    await omar.ask('followUp', { callId: call, act: 'send', subject: draft.subject, body: `${draft.body} <b>x</b>`, language: 'en' }); assert.equal(mails.length, 1); const [mail] = mails;
    assert.deepEqual([[mail.to].flat()[0], mail.subject, [mail.reply_to].flat()[0]], ['mona@example.com', draft.subject, omar.email]); assert.match(mail.text, /after your call with Nile/); assert.equal(mail.html.includes('<b>x</b>'), false, 'text stays text'); assert.match(mail.html, /&lt;b&gt;x/);
    const saved = await callOf(call); assert.deepEqual(saved.mails.map(row => [row.subject, row.to, row.by]), [[draft.subject, 'mona@example.com', 'Omar']]);
    const lead = (await db.collection(`tenants/${sara.tenantId}/leads`).get()).docs.map(doc => doc.data()).find(row => row.email === 'mona@example.com'); assert.ok(lead.activities.some(row => row.title === 'Follow-up email after a sales call'), 'and with the customer');
  });

  await step('at most three after one call; no address and no mail service each say so', async () => {
    for (const number of [2, 3]) await omar.ask('followUp', { callId: call, act: 'send', subject: `Number ${number}`, body: 'Hello' }); await assert.rejects(omar.ask('followUp', { callId: call, act: 'send', subject: 'Four', body: 'Hello' }), refused('follow-up-limit')); assert.equal(mails.length, 3);
    const nameless = await endedCall({ language: 'en' }); await assert.rejects(omar.ask('followUp', { callId: nameless, act: 'send', ...draft }), refused('no-email'));
    const other = await endedCall(); mailOn(false); await assert.rejects(omar.ask('followUp', { callId: other, act: 'send', ...draft }), refused('mail-off')); mailOn(true); mailWorks = false; await assert.rejects(omar.ask('followUp', { callId: other, act: 'send', ...draft }), refused('mail')); mailWorks = true; assert.equal((await callOf(other)).mails, undefined, 'an email that did not leave is not on the call');
  });

  site = await startDashboard('sales-follow-up-test', { people: { sara, omar }, owner: sara }); const { open, shot } = site;
  await step('after a call: Save and write an email, read, change, Send; a new call still rings over it', async () => {
    mails.length = 0; openai.writes = { ...draft, body: `${draft.body}\n\nYou save 20%.` }; const page = await open('/dashboard/ai-sales-agent?as=omar'); await page.getByRole('radio', { name: 'Available', exact: true }).click();
    const link = `/live/${(await desk.get()).data().slug}?lang=en`, visitor = await open(link); await visitor.getByRole('button', { name: 'Start a video call' }).click(); await page.getByRole('button', { name: 'Answer with camera' }).click(); const room = page.getByRole('dialog', { name: /On a call with/ }); await room.waitFor();
    const [doc] = (await desk.collection('calls').orderBy('createdAt', 'desc').limit(1).get()).docs; await doc.ref.update({ visitor: { ...doc.data().visitor, name: 'Mona Adel', email: 'mona@example.com' } }); await omar.ask('finish', { callId: doc.id });
    await page.getByRole('radio', { name: /Follow/ }).click(); await page.getByRole('button', { name: 'Save and write an email' }).click(); await page.getByRole('heading', { name: 'Email after the call' }).waitFor(); await page.getByLabel('Subject').waitFor();
    assert.equal(await page.getByLabel('Subject').inputValue(), draft.subject); await page.getByText('They are not in the call or your offers: 1500, 3, 20').waitFor(); await shot(page, 'c11-follow-up-en'); assert.equal(mails.length, 0, 'nothing leaves by itself');
    await page.getByLabel('Message').fill('Hello Mona, thank you for the talk today.'); await eventually(async () => (await page.getByText(/Check these numbers/).count()) === 0, 'the changed text has no doubtful number');
    // While they write, the next visitor calls.
    const second = await open(link); await second.getByRole('button', { name: 'Start a video call' }).click(); const alert = page.getByRole('alertdialog', { name: 'Incoming call' }); await alert.waitFor(); await alert.getByRole('button', { name: 'Answer with camera' }).click({ trial: true }); await shot(page, 'c12-follow-up-ringing-en');
    await second.getByRole('button', { name: 'Cancel the call' }).click(); await alert.waitFor({ state: 'detached' }); assert.equal(await page.getByLabel('Message').inputValue(), 'Hello Mona, thank you for the talk today.', 'what they wrote is still there');
    await page.getByRole('button', { name: 'Send', exact: true }).click(); await page.getByText('The email is on its way to mona@example.com').waitFor(); assert.equal(mails.length, 1); assert.match(mails[0].text, /thank you for the talk today/); await page.getByRole('button', { name: 'Done' }).click(); await page.getByRole('heading', { name: 'Sent' }).waitFor({ state: 'detached' });
    await visitor.context().close(); await second.context().close(); await page.evaluate(() => window.speak('ar')); await page.close();
  });
  assert.deepEqual(site.errors, []); console.log(`${total()} checks passed`);
} catch (error) { if (site) await site.report(error); else console.log(error.stack?.split('\n').slice(0, 7).join('\n')); process.exitCode = 1; } finally { await site?.close(); await keys.delete(); await db.doc('salesDeskAdmins/platform').set({ voice: 'google' }, { merge: true }); }
process.exit(process.exitCode ?? 0);
