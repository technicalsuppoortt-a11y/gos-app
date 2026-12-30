// Booked meetings in the call room: the customer's own link, the emails around it, who it rings for, and moving or cancelling.
// Emails go to a stand-in for the mail service, so nothing is sent.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { db, eventually, functions, person, run, startDashboard, step, switchTool, Timestamp, total } from './sales-desk-fixture.mjs';
import { sendMeetingMails } from '../functions/sales-desk-meetings.js';

const mails = [], realFetch = globalThis.fetch; let mailWorks = true;
globalThis.fetch = async (url, options) => {
  if (!String(url).startsWith('https://api.resend.com/')) return realFetch(url, options);
  if (!mailWorks) return new Response('{}', { status: 500 });
  const id = options.headers['Idempotency-Key']; if (!mails.some(mail => mail.id === id)) mails.push({ ...JSON.parse(options.body), id });
  return Response.json({ id: 'mail' });
};
process.env.RESEND_API_KEY = 'test-mail-key'; process.env.COMMERCE_PORTAL_FROM = 'Upklick <hello@example.com>'; process.env.APP_ORIGIN = 'https://app.example.com';
const service = { key: 'test-mail-key', sender: 'Upklick <hello@example.com>' }, MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

await switchTool();
// Meetings of an earlier run on the same emulator would still ask for their emails.
for (const doc of (await db.collectionGroup('meetings').where('mailAt', '>', Timestamp.fromMillis(0)).get()).docs) await doc.ref.update({ mailAt: null });
const sara = await person('Sara'), omar = await person('Omar', { scope: sara.tenantId }), lina = await person('Lina', { scope: sara.tenantId }), rival = await person('Rival');
for (const one of [sara, omar, lina, rival]) await one.ask('join', { name: one.name });
const desk = db.doc(`salesDesks/${sara.tenantId}`), tenant = db.doc(`tenants/${sara.tenantId}`), refused = reason => error => error.details?.reason === reason || assert.fail(`${error.details?.reason}: ${error.message}`);
const slug = (await desk.get()).data().slug, meetingRef = id => desk.collection('meetings').doc(id), meetingOf = async id => { const row = (await meetingRef(id).get()).data(); return row && { ...row, startsAt: row.startsAt.toMillis(), mailAt: row.mailAt?.toMillis() ?? null }; };
const key = () => Buffer.from(crypto.getRandomValues(new Uint8Array(20))).toString('hex');
const ask = (operation, data = {}) => functions.publicSalesCall.run({ data: { operation, slug, ...data }, rawRequest: { ip: `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });
const week = [0, 1, 2, 3, 4, 5, 6].map(day => ({ day, enabled: true, start: '00:00', end: '23:59' }));
const calendar = { active: true, name: 'Discovery call', slug: `nile-discovery-${run}`, hostTimezone: 'UTC', duration: 30, durationOptions: [30], minNotice: 0, maxAdvanceBooking: 60, availability: week, free: true, language: 'en', hostName: 'omar', afterBooking: { allowCancelReschedule: true }, questions: [] };
await tenant.collection('calendars').doc('b1').set(calendar); await tenant.collection('calendars').doc('b2').set({ ...calendar, slug: `nile-other-${run}`, name: 'Other', hostName: '' });
/** The start of a whole minute, far enough from midnight for the calendar's own rules. */
const at = ahead => { const day = new Date(Math.ceil((Date.now() + ahead) / MINUTE) * MINUTE), minutes = day.getUTCHours() * 60 + day.getUTCMinutes(); return minutes > 23 * 60 ? new Date(day.getTime() + 90 * MINUTE) : day; };
/** What the booking page sends, and then what the database trigger does with it. */
const follow = async id => { const data = (await tenant.collection('bookings').doc(id).get()).data(); await functions.linkBookingToSalesCall.run({ params: { tenantId: sara.tenantId, bookingId: id }, data: { after: { data: () => data } } }); };
async function book(id, start, { operation = 'create', token = `${id}-${'k'.repeat(40)}`, page = calendar.slug, name = 'Mona Adel', ...more } = {}) {
  const booking = { id, name, email: 'Mona@Example.com', whatsapp: '01012345678', date: start.toISOString().slice(0, 10), time: start.toISOString().slice(11, 16), start: start.toISOString(), duration: 30, timezone: 'Africa/Cairo', location: 'video', ...more };
  const answer = await functions.publicBooking.run({ data: { operation, slug: page, booking, token }, rawRequest: { ip: '10.9.9.9' } }); await follow(id); return answer;
}
const later = async ahead => { mails.length = 0; return sendMeetingMails(db, { mail: service, origin: 'https://app.example.com', now: Date.now() + ahead }); };
const to = who => mails.filter(mail => [mail.to].flat().includes(who)), linkIn = mail => mail.html.match(/href="([^"]*\/live\/[^"]*)"/)[1].replaceAll('&amp;', '&');
let site;
try {
  await step('off by default: a booking stays a booking', async () => {
    await book('m0', at(2 * DAY)); assert.equal(await meetingOf('m0'), undefined); await tenant.collection('bookings').doc('m0').delete();
    await assert.rejects(omar.ask('saveSettings', { settings: { meetings: { on: true, pages: ['b1'], remind: true } } }));
    await assert.rejects(sara.ask('saveSettings', { settings: { meetings: { on: true, pages: [], remind: true } } }), refused('meetings'));
    await sara.ask('saveSettings', { settings: { language: 'en', meetings: { on: true, pages: ['b1'], remind: true } } });
    await book('m9', at(3 * DAY), { page: `nile-other-${run}` }); assert.equal(await meetingOf('m9'), undefined, 'only the chosen booking pages'); await tenant.collection('bookings').doc('m9').delete();
  });

  let start = at(2 * DAY + 2 * HOUR);
  await step('a booking gets its own link, for the salesperson the page names, and one email each', async () => {
    await book('m1', start); const row = await meetingOf('m1');
    assert.deepEqual([row.status, row.startsAt, row.repUid, row.repName, row.email, row.mailNext, row.language, row.canChange], ['booked', start.getTime(), omar.uid, 'Omar', 'mona@example.com', 'confirm', 'en', true]); assert.match(row.secret, /^[a-f0-9]{64}$/);
    await follow('m1'); assert.equal((await meetingOf('m1')).secret, row.secret, 'the same change twice keeps the link');
    assert.deepEqual(await later(0), ['confirm']); const [mail] = to('mona@example.com'); assert.equal(to('mona@example.com').length, 1);
    assert.match(mail.subject, /your meeting is booked/); assert.match(mail.text, /Hello Mona Adel/); assert.match(mail.text, /Omar will be there for you/); assert.match(mail.text, new RegExp(start.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' }))); assert.match(mail.text, /Africa\/Cairo time/);
    assert.equal(linkIn(mail), `https://app.example.com/live/${slug}?meet=m1.${row.secret}&lang=en`);
    const file = Buffer.from(mail.attachments[0].content, 'base64').toString(); assert.match(file, new RegExp(`DTSTART:${start.toISOString().replace(/[-:]|\.\d{3}/g, '')}`)); assert.ok(file.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
    const [team] = to(omar.email); assert.match(team.subject, /^New meeting: Mona Adel/); assert.match(team.text, /01012345678/); assert.equal(team.html.includes(row.secret), false, 'the customer\'s key stays with the customer');
    assert.deepEqual(await later(0), [], 'and not a second time');
  });

  await step('one reminder a day before and one an hour before, each once', async () => {
    const until = start.getTime() - Date.now(); assert.deepEqual(await later(until - 24 * HOUR - 5 * MINUTE), []);
    assert.deepEqual(await later(until - 24 * HOUR + MINUTE), ['day']); assert.match(to('mona@example.com')[0].subject, /is tomorrow/); assert.equal(to(omar.email).length, 0); assert.deepEqual(await later(until - 24 * HOUR + 2 * MINUTE), []);
    assert.deepEqual(await later(until - HOUR + MINUTE), ['hour']); assert.match(to('mona@example.com')[0].subject, /in one hour/); assert.match(to(omar.email)[0].text, /rings for you first/); assert.deepEqual(await later(until - HOUR + 2 * MINUTE), []); assert.equal((await meetingOf('m1')).mailAt, null);
  });

  await step('booked for two hours from now: one reminder. Cancelled: nothing more', async () => {
    const soon = at(2 * HOUR); await book('m2', soon, { name: 'Ali' }); assert.deepEqual(await later(0), ['confirm']); const row = await meetingOf('m2'); assert.equal(row.mailNext, 'hour'); assert.equal(row.mailAt, soon.getTime() - HOUR);
    await book('m3', at(3 * HOUR), { name: 'Hoda' }); await later(0); await book('m3', at(3 * HOUR), { operation: 'cancel' });
    assert.deepEqual([(await meetingOf('m3')).status, (await meetingOf('m3')).mailAt], ['cancelled', null]);
    assert.deepEqual(await later(soon.getTime() - HOUR - Date.now() + MINUTE), ['hour']); assert.match(to('mona@example.com')[0].text, /Hello Ali/); assert.deepEqual(await later(3 * HOUR - 30 * MINUTE), [], 'the cancelled one stays quiet');
    await book('m4', at(50 * MINUTE), { name: 'Late' }); await later(0); assert.equal((await meetingOf('m4')).mailAt, null, 'no reminder right after the first email'); await book('m4', at(50 * MINUTE), { operation: 'cancel' }); await book('m2', soon, { operation: 'cancel' });
  });

  await step('the link in the email moves or cancels it on another device; a wrong one does not', async () => {
    const { secret } = await meetingOf('m1'), wrong = 'f'.repeat(64); start = at(4 * DAY);
    const seen = await functions.publicBooking.run({ data: { operation: 'availability', slug: calendar.slug, bookingId: 'm1', token: secret }, rawRequest: { ip: '10.9.9.8' } }); assert.equal(seen.bookings.find(row => row.id === 'm1').name, 'Mona Adel');
    const closed = await functions.publicBooking.run({ data: { operation: 'availability', slug: calendar.slug, bookingId: 'm1', token: wrong }, rawRequest: { ip: '10.9.9.8' } }); assert.equal(closed.bookings.find(row => row.id === 'm1').name, undefined);
    await assert.rejects(book('m1', start, { operation: 'reschedule', token: wrong }), { code: 'permission-denied' }); await assert.rejects(book('m1', start, { operation: 'cancel', token: wrong }), { code: 'permission-denied' });
    const before = (await tenant.collection('bookings').doc('m1').get()).data().managementTokenHash; await book('m1', start, { operation: 'reschedule', token: secret });
    assert.equal((await tenant.collection('bookings').doc('m1').get()).data().managementTokenHash, before, 'the browser that booked it can still change it'); assert.equal(before, createHash('sha256').update(`m1-${'k'.repeat(40)}`).digest('hex'));
    assert.equal((await meetingOf('m1')).secret, secret, 'the same link'); assert.deepEqual(await later(0), ['moved']); assert.match(to('mona@example.com')[0].subject, /new meeting time/); assert.match(to(omar.email)[0].subject, /^Meeting moved/); assert.equal((await meetingOf('m1')).mailNext, 'day', 'and the reminders follow the new time');
  });

  await step('no mail service, or a broken one: the team is told', async () => {
    await book('m5', at(5 * DAY), { name: 'Nour' }); mails.length = 0; await sendMeetingMails(db, { mail: { key: '', sender: '' }, origin: 'https://app.example.com', now: Date.now() }); assert.equal((await meetingOf('m5')).mailProblem, 'off');
    await book('m6', at(6 * DAY), { name: 'Karim' }); mailWorks = false; for (const wait of [0, 6, 12]) assert.deepEqual(await later(wait * MINUTE), []); mailWorks = true; const row = await meetingOf('m6'); assert.equal(row.mailProblem, 'failed'); assert.equal(row.mailNext, 'day', 'the reminder is still tried');
    await book('m5', at(5 * DAY), { operation: 'cancel' }); await book('m6', at(6 * DAY), { operation: 'cancel' });
  });

  await step('only its own customer opens it, and only around its time', async () => {
    const { secret } = await meetingOf('m1'), meeting = { id: 'm1', secret }; const view = await ask('meeting', { meeting }); assert.deepEqual([view.state, view.hostName, view.canChange, view.email, view.phone], ['later', 'Omar', true, undefined, undefined]);
    for (const bad of [{ id: 'm1', secret: 'f'.repeat(64) }, { id: 'm1' }, { id: '../x', secret }, null]) await assert.rejects(ask('meeting', { meeting: bad }), refused('meeting'));
    await assert.rejects(ask('meeting', { slug: (await db.doc(`salesDesks/${rival.tenantId}`).get()).data().slug, meeting }), refused('meeting'));
    await assert.rejects(ask('start', { device: key(), guest: key(), visitor: {}, meeting }), refused('meeting-time'));
    await assert.rejects(rival.ask('meetingRep', { id: 'm1', uid: rival.uid }), refused('meeting')); await assert.rejects(omar.ask('meetingRep', { id: 'm1', uid: lina.uid })); await lina.ask('meetingRep', { id: 'm1', uid: lina.uid }); assert.equal((await meetingOf('m1')).repName, 'Lina'); await sara.ask('meetingRep', { id: 'm1', uid: omar.uid });
  });

  site = await startDashboard('sales-meetings-test', { people: { sara, omar, lina }, owner: sara }); const { open: visit, shot } = site;
  // The booking page has its own tests. Here it only has to be reached.
  const open = async (path, options) => { const page = await visit('/live/none', options); await page.context().route('**/book/**', route => route.fulfill({ contentType: 'text/html', body: 'The booking page' })); await page.goto(site.origin + path); return page; };
  await step('settings: choose the booking pages; the list shows who is coming and who expects them', async () => {
    const page = await open('/dashboard/ai-sales-agent?as=sara&tab=settings&part=meetings'), card = page.locator('section', { hasText: 'Hold them in the call room' }).last(); await card.waitFor(); await card.scrollIntoViewIfNeeded(); await shot(page, 'c3-meeting-settings-en');
    const box = card.getByRole('checkbox', { name: 'Intro call' }); { await box.uncheck(); await page.getByRole('button', { name: 'Save settings' }).click(); await page.getByText('Choose the booking pages.').waitFor(); await box.check(); await page.getByRole('button', { name: 'Save settings' }).click(); await eventually(async () => (await desk.get()).data().meetings.pages.join() === 'b1', 'saved'); }
    await page.goto(`${site.origin}/dashboard/ai-sales-agent?as=sara`); const row = page.locator('section', { hasText: 'Booked meetings' }).locator('li', { hasText: 'Mona Adel' }); await row.waitFor(); assert.equal(await row.getByLabel('Who expects Mona Adel').inputValue(), omar.uid); await shot(page, 'c4-meetings-list-en');
    await row.getByLabel('Who expects Mona Adel').selectOption({ label: 'Lina' }); await eventually(async () => (await meetingOf('m1')).repUid === lina.uid, 'given to Lina'); await page.close();
  });

  const { secret } = await meetingOf('m1'), link = `/live/${slug}?meet=m1.${secret}&lang=en`;
  await step('the link before the time: when, with whom, and the key leaves the address', async () => {
    const page = await open(link); await page.getByRole('heading', { name: 'Your meeting with Lina' }).waitFor(); assert.equal(page.url().includes(secret), false); await page.getByRole('button', { name: 'Move or cancel' }).waitFor(); assert.equal(await page.getByRole('button', { name: 'Join the meeting' }).count(), 0); await shot(page, 'c5-meeting-later-en');
    await page.reload(); await page.getByRole('heading', { name: 'Your meeting with Lina' }).waitFor();
    await page.getByRole('button', { name: 'Move or cancel' }).click(); { const frame = page.locator('.slv-inplace iframe'); await frame.waitFor(); const at = new URL(await frame.getAttribute('src'), site.origin); assert.equal(at.pathname, `/book/${calendar.slug}`); assert.equal(at.searchParams.get('bookingId'), 'm1'); assert.ok(page.url().includes('/live/'), 'no other page'); } assert.equal(await page.evaluate(() => sessionStorage.getItem('gos.booking.token.m1')), secret); await page.context().close();
    const direct = await open(`${link}&change=1`); await direct.locator('.slv-inplace iframe').waitFor(); await direct.context().close();
  });

  await step('at the time: it rings for the right salesperson first, with the customer\'s name', async () => {
    const soon = Date.now() + 5 * MINUTE; await meetingRef('m1').update({ startsAt: Timestamp.fromMillis(soon), start: new Date(soon).toISOString() });
    // Omar is free too, and has waited longer, but the meeting is with Lina.
    const omars = await open('/dashboard/ai-sales-agent?as=omar'), linas = await open('/dashboard/ai-sales-agent?as=lina'); for (const page of [omars, linas]) await page.getByRole('radio', { name: 'Available', exact: true }).click();
    const page = await open(link); await page.getByRole('heading', { name: 'Lina is expecting you' }).waitFor(); await shot(page, 'c6-meeting-open-en'); await page.getByRole('button', { name: 'Join the meeting' }).click(); await page.getByText('Telling Lina that you are here').waitFor(); await shot(page, 'c7-meeting-ringing-en');
    await linas.getByRole('button', { name: 'Answer with camera' }).waitFor(); await linas.locator('.sdk-incoming').getByRole('heading', { name: 'Mona Adel' }).waitFor(); await linas.getByText(/Booked meeting: Discovery call/).waitFor(); assert.equal(await omars.getByRole('button', { name: 'Answer with camera' }).count(), 0, 'not for Omar'); await shot(linas, 'c8-meeting-alert-en');
    await linas.getByRole('button', { name: 'Answer with camera' }).click(); const room = linas.getByRole('dialog', { name: /On a call with/ }); await room.waitFor(); await site.playing(linas, '.sdk-room video');
    const [call] = (await desk.collection('calls').orderBy('createdAt', 'desc').limit(1).get()).docs.map(doc => ({ ...doc.data(), id: doc.id })); assert.deepEqual([call.repUid, call.visitor.name, call.visitor.phone, call.visitor.email, call.meeting.id, call.wanted], [lina.uid, 'Mona Adel', '01012345678', 'mona@example.com', 'm1', lina.uid]); assert.ok((await meetingOf('m1')).joinedAt);
    await lina.ask('finish', { callId: call.id }); await lina.ask('result', { callId: call.id, skip: true }); await page.context().close(); await omars.context().close(); await linas.context().close();
  });

  await step('nobody takes it: the customer is on the list of people to call back', async () => {
    await desk.collection('reps').doc(lina.uid).set({ status: 'offline' }, { merge: true }); await desk.collection('reps').doc(omar.uid).set({ status: 'offline' }, { merge: true });
    const guest = key(), device = key(), { callId, deskId } = await ask('start', { device, guest, visitor: {}, meeting: { id: 'm1', secret } }); const row = desk.collection('calls').doc(callId); assert.equal((await row.get()).data().status, 'waiting', 'they may wait, also when nobody is free yet');
    await row.update({ createdAt: Timestamp.fromMillis(Date.now() - 6 * MINUTE), waitingSince: Timestamp.fromMillis(Date.now() - 6 * MINUTE) }); await ask('check', { deskId, callId, guest }); await eventually(async () => (await row.get()).data().status === 'missed', 'missed after five minutes'); assert.equal((await row.get()).data().callBack, 'open');
  });

  await step('cancelled, and in the other languages on a phone', async () => {
    const words = { ar: 'ادخل الموعد', nl: 'Naar de afspraak', de: 'Zum Termin' };
    for (const [lang, name] of Object.entries(words)) { const page = await open(link.replace('lang=en', `lang=${lang}`), { phone: true }); await page.getByRole('button', { name: new RegExp(name) }).waitFor(); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${lang} fits`); if (lang === 'nl') await page.evaluate(() => document.documentElement.classList.add('dark')); await shot(page, `c9-meeting-${lang}-phone`); await page.context().close(); }
    await book('m1', start, { operation: 'cancel' }); const page = await open(link); await page.getByRole('heading', { name: 'This meeting was cancelled' }).waitFor(); await page.getByRole('button', { name: 'Pick another time' }).waitFor(); await shot(page, 'c10-meeting-cancelled-en'); await page.context().close();
    await assert.rejects(ask('start', { device: key(), guest: key(), visitor: {}, meeting: { id: 'm1', secret } }), refused('meeting-time'));
    for (const language of ['ar', 'nl', 'de']) { const id = `lang-${language}`; await tenant.collection('calendars').doc('b1').update({ language }); await book(id, at(7 * DAY + ['ar', 'nl', 'de'].indexOf(language) * HOUR)); await later(0); const [mail] = to('mona@example.com'); assert.match(mail.subject, { ar: /تم تأكيد موعدك/, nl: /je afspraak staat vast/, de: /Dein Termin steht fest/ }[language]); assert.equal(/\{\w+\}/.test(mail.text + mail.subject), false); if (language === 'ar') assert.match(mail.html, /dir="rtl"/); }
  });
  assert.deepEqual(site.errors, []); console.log(`${total()} checks passed`);
} catch (error) { if (site) await site.report(error); else console.log(error.stack?.split('\n').slice(0, 7).join('\n')); process.exitCode = 1; } finally { await site?.close(); }
process.exit(process.exitCode ?? 0);
