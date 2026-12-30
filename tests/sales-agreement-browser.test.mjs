// Agreements: written once by the account, signed on the call or later from an email, and withdrawn from.
// Emails go to a stand-in for the mail service, so nothing is sent.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { db, eventually, functions, person, startDashboard, step, switchTool, Timestamp, total } from './sales-desk-fixture.mjs';
import { lastDayOf } from '../functions/sales-desk-agreements.js';
import { toolsFor } from '../functions/sales-desk-agent.js';
import { deskFrom } from '../functions/sales-desk-settings.js';

const mails = [], realFetch = globalThis.fetch; let mailWorks = true;
globalThis.fetch = async (url, options) => {
  if (!String(url).startsWith('https://api.resend.com/')) return realFetch(url, options);
  if (!mailWorks) return new Response('{}', { status: 500 });
  mails.push({ ...JSON.parse(options.body), id: options.headers['Idempotency-Key'] });
  return Response.json({ id: `mail-${mails.length}` });
};
const mailOn = on => { process.env.RESEND_API_KEY = on ? 'test-mail-key' : ''; process.env.COMMERCE_PORTAL_FROM = on ? 'Upklick <hello@example.com>' : ''; };
mailOn(true); process.env.APP_ORIGIN = 'https://app.example.com';

await switchTool();
const sara = await person('Sara'), omar = await person('Omar', { scope: sara.tenantId }), rival = await person('Rival');
await sara.ask('join', { name: 'Sara' }); await omar.ask('join', { name: 'Omar' }); await rival.ask('join', { name: 'Rival' });
const desk = db.doc(`salesDesks/${sara.tenantId}`), tenant = db.doc(`tenants/${sara.tenantId}`), refused = reason => error => error.details?.reason === reason || assert.fail(`${error.details?.reason}: ${error.message}`);
const key = () => Buffer.from(crypto.getRandomValues(new Uint8Array(20))).toString('hex'), DAY = 86400_000;
const ask = (operation, data = {}) => functions.publicSalesCall.run({ data: { operation, ...data }, rawRequest: { ip: `10.8.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });
const agreement = (access, act = 'read', data = {}) => ask('agreement', { ...access, act, ...data });
const item = (more = {}) => ({ id: 'deal', kind: 'agreement', title: 'Growth plan', body: '', url: '', terms: 'Between {company} and {name}, on {date}.\nPrice: {price}.', price: '1,500 EUR', seller: 'Nile Studio B.V.\nKeizersgracht 1, Amsterdam\nhello@nile.example', consumer: true, withdrawDays: 14, ...more });
const row = id => db.doc(`salesAgreements/${id}`), callOf = async id => (await desk.collection('calls').doc(id).get()).data();
/** A call that Omar has answered, and everything its customer holds. */
async function liveCall(visitor = {}) {
  await desk.collection('reps').doc(omar.uid).set({ status: 'available', lastSeen: Timestamp.now(), wrapUp: '' }, { merge: true });
  const guest = key(), { callId, deskId } = await ask('start', { slug: `~${sara.tenantId}`, device: key(), guest, visitor });
  await omar.ask('accept', { callId });
  return { callId, access: id => ({ id, deskId, callId, guest }), send: (more = {}) => omar.ask('sendAgreement', { callId, itemId: 'deal', name: 'Mona Adel', price: '1,500 EUR', ...more }), end: async () => { await omar.ask('finish', { callId }); await omar.ask('result', { callId, skip: true }); } };
}
let site;
try {
  await step('only a manager writes one, only a whole one is kept, and the AI never gets it', async () => {
    await assert.rejects(omar.ask('saveSettings', { settings: { items: [item()] } }));
    for (const [bad, reason] of [[{ terms: ' ' }, 'terms'], [{ seller: '' }, 'seller'], [{ withdrawDays: 13 }, 'withdrawDays'], [{ consumer: 'yes' }, 'consumer'], [{ terms: 'x'.repeat(10_001) }, 'terms']]) await assert.rejects(sara.ask('saveSettings', { settings: { items: [item(bad)] } }), refused(reason));
    await assert.rejects(sara.ask('saveSettings', { settings: { items: Array.from({ length: 11 }, (_, at) => item({ id: `d${at}` })) } }), refused('agreements'));
    await sara.ask('saveSettings', { settings: { items: [item()] } });
    assert.equal(toolsFor(deskFrom((await desk.get()).data())).some(tool => tool.name === 'show_item'), false);
  });
  await step('the days to withdraw: the day of signing is not counted, and a weekend moves to Monday', async () => {
    assert.equal(lastDayOf(Date.parse('2026-12-24T10:00:00Z'), 14, 'Africa/Cairo'), '2027-01-07');
    assert.equal(lastDayOf(Date.parse('2026-12-24T23:30:00Z'), 14, 'Africa/Cairo'), '2027-01-08', 'already the 25th in Cairo');
    assert.equal(lastDayOf(Date.parse('2026-12-26T10:00:00Z'), 14, 'Europe/Berlin'), '2027-01-11', 'a Saturday');
    assert.equal(lastDayOf(Date.parse('2026-12-27T10:00:00Z'), 14, 'Europe/Berlin'), '2027-01-11', 'a Sunday');
  });
  await step('only the person on the call sends it, and only the customer opens and signs it', async () => {
    const call = await liveCall({ name: 'Mona', phone: '01001234567', language: 'en' });
    await assert.rejects(sara.ask('sendAgreement', { callId: call.callId, itemId: 'deal', name: 'Mona' }), refused('gone')); await assert.rejects(rival.ask('sendAgreement', { callId: call.callId, itemId: 'deal', name: 'Mona' }), refused('agreement'));
    await assert.rejects(call.send({ name: ' ' }), refused('customer')); await assert.rejects(call.send({ itemId: 'other' }), refused('agreement'));
    const first = await call.send(), sent = await call.send({ price: '1,400 EUR' }), { secret } = (await row(sent.id).get()).data();
    assert.deepEqual(Object.keys(sent).sort(), ['id', 'price', 'title']);
    const mine = await agreement(call.access(sent.id)); assert.ok(/^Between Nile Studio B.V. and Mona Adel, on \d+ [A-Z][a-z]+ \d{4}\./.test(mine.terms) && mine.terms.includes('Price: 1,400 EUR.')); assert.equal(/[{}]/.test(mine.terms), false);
    assert.equal((await agreement(call.access(first.id))).status, 'canceled'); await assert.rejects(agreement(call.access(first.id), 'sign', { name: 'Mona Adel', agreed: true, email: 'mona@example.com' }), refused('agreement-replaced'));
    const team = await omar.ask('agreement', { id: sent.id }); assert.equal(JSON.stringify([team, await callOf(call.callId), (await db.doc(`salesCalls/${call.callId}`).get()).data()]).includes(secret), false, 'the team never sees the key');
    await assert.rejects(rival.ask('agreement', { id: sent.id }), refused('agreement-gone'));
    for (const wrong of [{ ...call.access(sent.id), guest: key() }, { ...call.access(sent.id), callId: key() }, { id: sent.id }, { key: key() }, { key: sent.id }, {}]) await assert.rejects(agreement(wrong), refused('agreement-gone'));
    await assert.rejects(agreement({ key: secret }, 'sign', { name: 'M', agreed: true }), refused('signature')); await assert.rejects(agreement({ key: secret }, 'sign', { name: 'Mona Adel' }), refused('agreed'));
    await assert.rejects(agreement({ key: secret }, 'sign', { name: 'Mona Adel', agreed: true }), refused('email')); assert.equal(mails.length, 0);
    // Somebody signed in as the salesperson asks the database itself.
    const { idToken } = await realFetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=x`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: omar.email, password: 'test-password-123', returnSecureToken: true }) }).then(answer => answer.json());
    const look = path => realFetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/demo-gos-user-dashboard/databases/(default)/documents/${path}`, { headers: { authorization: `Bearer ${idToken}` } }).then(answer => answer.status);
    assert.deepEqual(await Promise.all([look(`salesDesks/${sara.tenantId}`), look(`salesAgreements/${sent.id}`), look('salesAgreements'), look(`salesDesks/${sara.tenantId}/reps/${omar.uid}/devices`)]), [200, 403, 403, 403]);
    await call.end();
  });
  await step('signing: both sides get a copy, the call and the CRM know, and a second press changes nothing', async () => {
    const call = await liveCall({ name: 'Nour', phone: '01005550001', language: 'nl' }), { id } = await call.send({ name: 'Nour' });
    const signed = await agreement(call.access(id), 'sign', { name: 'Nour Hassan', email: 'Nour@Example.com', agreed: true, language: 'nl' });
    assert.deepEqual([signed.status, signed.signedName, signed.copied, signed.canWithdraw], ['signed', 'Nour Hassan', true, true]); assert.equal(signed.lastDay, lastDayOf(Date.now(), 14, 'Africa/Cairo'));
    const [customer, team] = [mails.find(mail => mail.to[0] === 'nour@example.com'), mails.find(mail => mail.to[0] === omar.email)];
    assert.ok(customer.subject.startsWith('Nile Studio B.V.: je kopie') && customer.reply_to === omar.email && customer.text.includes('Between Nile Studio B.V. and Nour') && customer.text.includes('Herroep de overeenkomst hier') && customer.html.includes('Keizersgracht 1'));
    assert.ok(team.html.includes('dir="rtl"') && team.subject.includes('Nour Hassan') && !team.text.includes('/agreement/'), 'the team copy has no link');
    const count = mails.length; assert.equal((await agreement(call.access(id), 'sign', { name: 'Someone else', email: 'x@example.com', agreed: true })).signedName, 'Nour Hassan'); assert.equal(mails.length, count);
    assert.equal((await callOf(call.callId)).agreements[id].status, 'signed');
    const lead = (await tenant.collection('leads').where('phone', '==', '01005550001').get()).docs[0].data(); assert.equal(lead.stage, 'BOOKING'); assert.deepEqual(lead.activities.slice(0, 2).map(line => line.title), ['Signed an agreement', 'Got an agreement on a sales call']);
    // A newer one never touches what was signed.
    await call.send({ name: 'Nour' }); assert.equal((await agreement(call.access(id))).status, 'signed'); await call.end();
  });
  await step('withdrawing: only a private person, only in time, and a sale is no longer a sale', async () => {
    const call = await liveCall({ name: 'Adam', phone: '01005550002', language: 'en' }), { id } = await call.send({ name: 'Adam' }), mine = call.access(id);
    await assert.rejects(agreement(mine, 'withdraw'), refused('withdraw-late')); await agreement(mine, 'sign', { name: 'Adam Ali', email: 'adam@example.com', agreed: true });
    await omar.ask('finish', { callId: call.callId }); await omar.ask('result', { callId: call.callId, result: { outcome: 'won', value: 1500, note: 'Great' } });
    await row(id).update({ lastDay: '2026-01-01' }); assert.equal((await agreement(mine)).canWithdraw, false); await assert.rejects(agreement(mine, 'withdraw'), refused('withdraw-late')); await row(id).update({ lastDay: lastDayOf(Date.now(), 14, 'Africa/Cairo') });
    mails.length = 0; const gone = await agreement(mine, 'withdraw', { language: 'en' }); assert.equal(gone.status, 'withdrawn'); assert.ok(gone.withdrawnAt && gone.copied);
    assert.ok(mails.some(mail => mail.to[0] === 'adam@example.com' && mail.subject === 'Nile Studio B.V.: we received your withdrawal' && /withdrawal from this agreement on \d+ \w+ \d{4}/.test(mail.text)) && mails.some(mail => mail.to[0] === omar.email));
    const saved = await callOf(call.callId); assert.equal(saved.agreements[id].status, 'withdrawn'); assert.deepEqual([saved.result.outcome, saved.result.lostReason, saved.result.value, saved.result.note], ['lost', 'Withdrew', 0, 'Great']);
    const lead = (await tenant.collection('leads').where('phone', '==', '01005550002').get()).docs[0].data(); assert.deepEqual([lead.stage, lead.lostReason, lead.activities[0].title], ['CLOSED_LOST', 'Withdrew', 'Withdrew from an agreement']);
    // Two were signed on one call. Withdrawing from one of them leaves the sale of the other.
    const both = await liveCall({ name: 'Two', phone: '01005550003' }), pair = [await both.send({ name: 'Two' })]; await agreement(both.access(pair[0].id), 'sign', { name: 'Two Signs', email: 'two@example.com', agreed: true }); pair.push(await both.send({ name: 'Two' })); await agreement(both.access(pair[1].id), 'sign', { name: 'Two Signs', email: 'two@example.com', agreed: true }); await both.end();
    await agreement(both.access(pair[0].id), 'withdraw'); assert.equal((await tenant.collection('leads').where('phone', '==', '01005550003').get()).docs[0].data().stage, 'BOOKING');
    await sara.ask('saveSettings', { settings: { items: [item({ consumer: false })] } });
    const firm = await liveCall({ name: 'Firm' }), deal = await firm.send({ name: 'Firm' }), done = await agreement(firm.access(deal.id), 'sign', { name: 'The Firm', agreed: true });
    assert.deepEqual([done.status, done.canWithdraw, done.lastDay], ['signed', false, '']); await assert.rejects(agreement(firm.access(deal.id), 'withdraw'), refused('withdraw-late')); await firm.end();
    await sara.ask('saveSettings', { settings: { items: [item()] } });
  });
  await step('later, too late, too many emails, and no email service', async () => {
    const call = await liveCall({ name: 'Lina', language: 'de' }), { id } = await call.send({ name: 'Lina' }), mine = call.access(id); mails.length = 0;
    await agreement(mine, 'mail', { email: 'lina@example.com', language: 'de' }); const [, secret] = /https:\/\/app\.example\.com\/agreement\/([a-f0-9]{40})\?lang=de/.exec(mails[0].text); assert.equal((await agreement({ key: secret })).name, 'Lina');
    for (let round = 0; round < 4; round += 1) await agreement(mine, 'mail', { email: 'lina@example.com' }); assert.equal(new Set(mails.map(mail => mail.id)).size, 5); await assert.rejects(agreement(mine, 'mail', { email: 'lina@example.com' }), refused('mails'));
    await row(id).update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) }); assert.equal((await agreement({ key: secret })).status, 'expired'); await assert.rejects(agreement({ key: secret }, 'sign', { name: 'Lina', agreed: true }), refused('agreement-expired'));
    const next = await call.send({ name: 'Lina' }); mailWorks = false; await assert.rejects(agreement(call.access(next.id), 'mail', { email: 'lina@example.com' }), refused('mail-failed'));
    const signed = await agreement(call.access(next.id), 'sign', { name: 'Lina Weber', email: 'lina@example.com', agreed: true }); assert.deepEqual([signed.status, signed.copied], ['signed', false], 'a broken mail service never undoes a signature'); mailWorks = true;
    mailOn(false); const last = await call.send({ name: 'Lina' }), plain = await agreement(call.access(last.id)); assert.equal(plain.mail, false); await assert.rejects(agreement(call.access(last.id), 'mail', { email: 'lina@example.com' }), refused('no-mail'));
    assert.equal((await agreement(call.access(last.id), 'sign', { name: 'Lina Weber', agreed: true })).status, 'signed', 'without email there is no copy to ask an address for'); mailOn(true); await call.end();
  });

  await step('the manager writes one from the example and reads it in four languages', async () => {
    await desk.set({ items: [], name: 'Nile' }, { merge: true }); site = await startDashboard('sales-agreement-test', { people: { sara, omar }, owner: sara });
    const page = await site.open('/dashboard/ai-sales-agent?as=sara&tab=folder'); await page.getByRole('button', { name: 'Add an agreement' }).click();
    const form = page.getByRole('dialog', { name: 'Agreement' }); await form.getByLabel('Name', { exact: true }).fill('Growth plan, 6 months'); await form.getByLabel(/^Your company/).fill('Nile Studio B.V.\nKeizersgracht 1, Amsterdam\nhello@nile.example');
    await form.getByRole('button', { name: 'Start from an example' }).click(); await form.getByText('Replace the parts between').waitFor(); await site.shot(page, 'd1-agreement-form-en');
    const words = form.getByLabel('Text of the agreement'); await words.fill('This agreement is between {company} and '); await form.getByRole('button', { name: 'Customer\'s name' }).click(); assert.equal(await words.inputValue(), 'This agreement is between {company} and {name}');
    await words.fill('This agreement is between {company} and {name}, on {date}.\n\n1. What you get\nA website, two ad campaigns and a monthly report.\n\n2. Price and payment\nThe price is {price} a month, paid on the first day.\n\n3. Stopping\nEach side can stop with one month\'s notice.');
    await form.getByLabel(/^Price/).fill('1,500 EUR'); await form.getByRole('button', { name: 'Save', exact: true }).click(); await form.waitFor({ state: 'detached' });
    assert.deepEqual((({ consumer, withdrawDays, seller }) => [consumer, withdrawDays, seller.split('\n').length])((await desk.get()).data().items[0]), [true, 14, 3]);
    await page.getByRole('button', { name: 'Preview' }).click(); const seen = page.getByRole('dialog', { name: 'What the customer sees' });
    for (const [name, line] of [['English', 'you have 14 days to withdraw'], ['العربية', 'لديك 14 يومًا للانسحاب'], ['Nederlands', '14 dagen'], ['Deutsch', '14 Tage']]) { await seen.getByRole('button', { name }).click(); await seen.getByText(line).waitFor(); await site.shot(page, `d2-preview-${name === 'العربية' ? 'ar' : name.slice(0, 2).toLowerCase()}`); }
    await page.close();
  });
  let link, office;
  await step('on the call: the customer reads, ticks and signs, and the salesperson sees it at once', async () => {
    await desk.collection('reps').doc(omar.uid).set({ status: 'available', lastSeen: Timestamp.now(), wrapUp: '' }, { merge: true });
    office = await site.open('/dashboard/ai-sales-agent?as=omar'); await office.getByRole('radio', { name: 'Available', exact: true }).click();
    const visitor = await site.open(`/live/${(await desk.get()).data().slug}?lang=en`, { phone: true }); await visitor.getByRole('button', { name: 'Start a video call' }).click();
    await office.getByRole('button', { name: 'Answer with camera' }).click(); const room = office.getByRole('dialog', { name: /On a call with/ }); await room.getByRole('tab', { name: 'Folder' }).click();
    await room.getByRole('button', { name: /Growth plan, 6 months/ }).click(); await room.getByLabel('Customer\'s name').fill('Mona Adel'); await site.shot(office, 'd3-send-en'); await room.getByRole('button', { name: 'Show it to them' }).click();
    await room.getByText('Waiting for their signature').waitFor(); assert.equal(await room.getByRole('checkbox').count(), 0, 'the salesperson has nothing to sign with');
    await visitor.getByText('This agreement is between Nile Studio B.V. and Mona Adel').waitFor(); const sign = visitor.getByRole('button', { name: 'Order with obligation to pay' });
    assert.ok(await visitor.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await site.shot(visitor, 'd4-visitor-top-en');
    await visitor.getByLabel(/^Your full name/).fill('Mona Adel'); await visitor.getByLabel('Your email').fill('mona@example.com'); await sign.click(); assert.equal(await visitor.getByText('Thank you. This agreement is signed.').count(), 0, 'not without the tick');
    await visitor.getByRole('checkbox').check(); await sign.scrollIntoViewIfNeeded(); await site.shot(visitor, 'd5-visitor-sign-en'); mails.length = 0; await sign.click(); await visitor.getByText('Thank you. This agreement is signed.').waitFor(); await visitor.getByText('We sent a copy to mona@example.com.').waitFor();
    await office.getByText('Signed: Growth plan, 6 months').waitFor(); await room.getByText('Signed by Mona Adel').waitFor(); await site.shot(office, 'd6-signed-en'); await site.shot(visitor, 'd7-visitor-signed-en');
    link = new URL(/https:\/\/\S+/.exec(mails.find(mail => mail.to[0] === 'mona@example.com').text)[0]);
    // A second one, for later. The customer hangs up before signing.
    await room.getByRole('button', { name: /Growth plan, 6 months/ }).click(); await room.getByLabel('Customer\'s name').fill('Karim'); await room.getByRole('button', { name: 'Show it to them' }).click();
    await visitor.getByText('and Karim, on').waitFor(); await visitor.getByRole('button', { name: 'End call' }).click(); await visitor.getByRole('alertdialog').getByRole('button', { name: 'End call' }).click();
    await visitor.getByText('Thank you for talking to Omar').waitFor(); await visitor.getByRole('button', { name: 'Send it to me, I will sign later' }).click(); await visitor.getByLabel('Your email').fill('karim@example.com'); mails.length = 0;
    await visitor.getByRole('button', { name: 'Send it to me', exact: true }).click(); await visitor.getByText('We sent it to karim@example.com.').waitFor(); await site.shot(visitor, 'd8-later-en'); await visitor.context().close();
  });
  await step('from the email: sign in German, and withdraw in two steps from the first link', async () => {
    const address = new URL(/https:\/\/\S+/.exec(mails[0].text)[0]), page = await site.open(`${address.pathname}?lang=de`, { phone: true });
    await page.getByRole('button', { name: 'Zahlungspflichtig bestellen' }).waitFor(); await page.getByLabel(/^Dein vollständiger Name/).fill('Karim Said'); await page.getByRole('checkbox').check(); await page.getByRole('button', { name: 'Zahlungspflichtig bestellen' }).click();
    await page.getByRole('button', { name: 'Vertrag widerrufen' }).waitFor(); await site.shot(page, 'd9-page-signed-de'); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.getByRole('combobox').selectOption('nl'); await page.getByRole('button', { name: 'Herroep de overeenkomst hier' }).waitFor(); await page.close();
    const mine = await site.open(`${link.pathname}?lang=ar`, { phone: true }); await mine.getByRole('button', { name: 'الانسحاب من الاتفاق' }).click(); await mine.getByRole('button', { name: 'الاحتفاظ بالاتفاق' }).click(); assert.equal((await row(createHash('sha256').update(link.pathname.split('/')[2]).digest('hex').slice(0, 40)).get()).data().status, 'signed');
    await mine.getByRole('button', { name: 'الانسحاب من الاتفاق' }).click(); await mine.getByRole('button', { name: 'تأكيد الانسحاب' }).scrollIntoViewIfNeeded(); await site.shot(mine, 'd10-withdraw-ar'); await mine.getByRole('button', { name: 'تأكيد الانسحاب' }).click(); await mine.getByText('استلمنا انسحابك.').waitFor();
    await site.shot(mine, 'd11-withdrawn-ar'); await mine.reload(); await mine.getByText('استلمنا انسحابك.').waitFor();
    await mine.emulateMedia({ media: 'print' }); assert.equal(await mine.getByRole('button').count(), 0, 'nothing to press on paper'); await mine.getByText('Keizersgracht 1, Amsterdam').waitFor(); await mine.close();
    const missing = await site.open(`/agreement/${key()}?lang=en`); await missing.getByRole('heading', { name: 'This agreement is not available' }).waitFor(); await missing.close();
  });
  await step('the team reads it in the pipeline and on the customer\'s page, with the date', async () => {
    const result = office.getByRole('dialog', { name: 'Call result' }); await result.waitFor(); await result.getByRole('button', { name: /Skip/ }).click();
    const page = await site.open('/dashboard/ai-sales-agent?as=sara&tab=pipeline'); await page.getByText('Nour').first().waitFor(); const card = page.locator('li', { hasText: 'Adam' }).last(); await card.getByText(/Growth plan · Withdrawn \d/).waitFor(); await card.getByText('Withdrawn', { exact: true }).waitFor(); await card.scrollIntoViewIfNeeded(); await site.shot(page, 'd12-pipeline-en');
    await card.getByRole('button', { name: 'Read' }).click(); const read = page.getByRole('dialog', { name: 'Agreement' }); await read.getByText('Signed by Adam Ali').waitFor(); await site.shot(page, 'd13-read-en');
    await page.emulateMedia({ media: 'print' }); await read.getByText('Keizersgracht 1').waitFor(); assert.equal(await page.getByRole('heading', { name: 'AI Sales Agent' }).count(), 0, 'only the agreement is printed'); await page.emulateMedia({ media: 'screen' }); await page.keyboard.press('Escape');
    const lead = (await tenant.collection('leads').where('phone', '==', '01005550001').get()).docs[0].id; await page.goto(`${site.origin}/lead/${lead}?as=sara`); await page.getByText(/Growth plan · Signed \d/).waitFor(); await page.close();
  });
  assert.deepEqual(site.errors, []);
  console.log(`${total()} steps passed`);
} catch (error) { if (site) await site.report(error); else console.log(error); process.exitCode = 1; } finally { await site?.close(); process.exit(); }
