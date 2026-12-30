// The booking calendar opens inside the call, inside the call with the AI assistant and inside the live page, never on another page. Needs the Auth and Firestore emulators.
import assert from 'node:assert/strict';
import { fakeGoogle, KEY } from './sales-agent-google.mjs';
const google = await fakeGoogle();
const { db, eventually, openAi, person, run, startDashboard, step, switchTool, total } = await import('./sales-desk-fixture.mjs');
const kept = ['salesDeskAdmins/google', 'salesDeskAdmins/platform', 'salesDeskAdmins/openai'], before = await Promise.all(kept.map(async path => [path, (await db.doc(path).get()).data()]));
await db.doc('salesDeskAdmins/google').set({ key: KEY, ending: KEY.slice(-4) }); await db.doc('salesDeskAdmins/openai').delete(); await db.doc('salesDeskAdmins/platform').delete();
await switchTool(); await openAi();
const sara = await person('Sara'), desk = db.doc(`salesDesks/${sara.tenantId}`), tenant = db.doc(`tenants/${sara.tenantId}`); await sara.ask('join', { name: 'Sara' });
const week = [0, 1, 2, 3, 4, 5, 6].map(day => ({ day, enabled: true, start: '00:00', end: '23:30' })), slug = `nile-intro-${run}`;
await tenant.collection('calendars').doc('b1').set({ active: true, name: 'Intro call', slug, hostTimezone: 'Africa/Cairo', duration: 30, durationOptions: [30], minNotice: 0, maxAdvanceBooking: 60, availability: week, free: true, language: 'en', hostName: 'Sara', afterBooking: { allowCancelReschedule: true }, questions: [
  { id: 'name', label: 'Name', type: 'text', required: true }, { id: 'email', label: 'Email', type: 'email', required: true }, { id: 'whatsapp', label: 'WhatsApp', type: 'phone', required: true }] });
const settings = more => sara.ask('saveSettings', { settings: { language: 'en', name: 'Nile Academy', fallbacks: [{ kind: 'booking', on: true, slug }, { kind: 'details', on: true }, { kind: 'video', on: false, url: '' }], ...more } });
await settings({});
const site = await startDashboard('sales-booking-inside-test', { people: { sara }, owner: sara }, {
  // The looks of a booking page come from the website builder, and have their own tests.
  '/src/pages/booking/BookingTemplateShell.tsx': 'export const BookingTemplateShell = ({ children }) => children, resolveBookingDesign = () => undefined, useBookingWebsiteAndTemplateCatalog = () => [];',
  '/src/pages/booking/pendingLeadSync.ts': 'export const recordPendingScreeningLead = async () => undefined;',
}), { open, playing, shot } = site, dashboard = '/dashboard/ai-sales-agent';
const live = (await desk.get()).data().slug, latest = async () => { const [row] = (await desk.collection('calls').orderBy('createdAt', 'desc').limit(1).get()).docs; return { id: row.id, ...row.data() }; };
/** Picks the first free time and reads what the form knows already. */
const pick = async page => { const book = page.frameLocator('.slv-booking iframe'); await book.locator('.bk-date-grid button:not(:disabled)').last().click(); await book.locator('.bk-slot-list button:not(:disabled)').nth(3).click(); return book; };
const form = async book => { await book.getByRole('button', { name: /Continue/ }).click(); await book.getByRole('heading', { name: 'Your details' }).waitFor(); };
const known = async book => Promise.all(['name', 'email', 'whatsapp'].map(id => book.locator(`#question-${id}`).inputValue()));

try {
  let page, rep;
  await step('on the live page the calendar opens over the page, and closing it brings them back', async () => {
    page = await open(`/live/${live}?lang=en`, { phone: true }); const address = page.url(); await page.getByRole('button', { name: /Pick a time/ }).first().click(); const sheet = page.getByRole('dialog', { name: 'Pick a time' }); await sheet.waitFor(); const book = await pick(page); await shot(page, 'b1-live-page-phone');
    await form(book); await book.locator('#question-name').fill('Mona Adel'); await book.locator('#question-email').fill('mona@example.com'); await book.locator('#question-whatsapp').fill('+201012345678'); await shot(page, 'b2-live-page-form'); await book.getByRole('button', { name: /Confirm|Book/ }).last().click();
    await sheet.getByRole('button', { name: 'Done' }).waitFor({ timeout: 15000 }); await shot(page, 'b3-live-page-booked'); assert.equal(page.url(), address, 'no other page'); assert.equal((await tenant.collection('bookings').get()).size, 1); await sheet.getByRole('button', { name: 'Done' }).click(); await sheet.waitFor({ state: 'detached' }); await page.context().close();
    const wide = await open(`/live/${live}?lang=en`); await wide.getByRole('button', { name: /Pick a time/ }).first().click(); await wide.frameLocator('.slv-booking iframe').locator('.bk-date-grid button:not(:disabled)').first().waitFor(); await wide.waitForTimeout(400); await shot(wide, 'b4-live-page-computer'); await wide.context().close();
  });

  await step('in a call: the salesperson sends it, the visitor picks and books, and the salesperson follows it', async () => {
    rep = await open(`${dashboard}?as=sara`); await rep.getByRole('radio', { name: 'Available', exact: true }).click(); await rep.getByText('You are available').first().waitFor({ timeout: 4000 }).catch(() => undefined);
    page = await open(`/live/${live}?lang=en`); await page.getByRole('button', { name: /Talk to/ }).first().click(); await rep.getByRole('button', { name: 'Answer with camera' }).click(); await playing(page, '.slv-remote');
    const { id } = await latest(); await desk.collection('calls').doc(id).set({ visitor: { name: 'Omar Hassan', phone: '+201098765432', email: 'omar@example.com' } }, { merge: true });
    const room = rep.getByRole('dialog', { name: /On a call with/ }); await room.getByRole('button', { name: 'Send the calendar' }).click(); const progress = room.locator('.sdk-picking'), now = text => progress.locator('li[data-state=now]', { hasText: text }).waitFor();
    await now('Omar Hassan is choosing a time'); const book = await pick(page); await shot(page, 'b5-call-visitor'); await shot(rep, 'b6-call-salesperson-choosing'); await form(book); assert.deepEqual(await known(book), ['Omar Hassan', 'omar@example.com', '+201098765432'], 'nobody types their name twice'); await now('Omar Hassan is filling in the form');
    await page.getByRole('button', { name: /^Chat/ }).click(); await page.getByRole('button', { name: 'Close the chat' }).click(); assert.equal((await known(book))[0], 'Omar Hassan', 'the chat does not throw the form away'); await shot(page, 'b7-call-visitor-form');
    await book.getByRole('button', { name: /Confirm|Book/ }).last().click(); await progress.locator('li[data-state=done]', { hasText: /^Booked: / }).waitFor({ timeout: 15000 }); await shot(rep, 'b8-call-salesperson-booked'); await shot(page, 'b9-call-visitor-booked');
    await eventually(async () => (await latest()).booking?.status === 'Booked', 'the call knows the booking'); assert.equal(await page.locator('.slv-video').getAttribute('data-live'), 'true', 'the call goes on');
    assert.equal((await db.doc(`salesCalls/${id}`).get()).data().show.kind, 'booking'); await room.getByRole('button', { name: 'Hide it' }).click(); await page.locator('.slv-booking').waitFor({ state: 'detached' });
    await rep.getByRole('button', { name: 'End the call' }).click(); await rep.getByRole('button', { name: 'End call', exact: true }).click(); await rep.getByRole('button', { name: 'Skip' }).click(); await page.context().close(); await rep.close();
  });

  await step('in a call with the assistant: it shows the calendar, keeps talking, and hears that it is booked', async () => {
    await settings({ agent: { on: true, first: true, name: 'Nour', voice: 'Kore', speech: 'en', business: 'Courses', opening: '', rules: '', questions: [], handoff: { ask: true, unsure: true, above: 0 } } });
    page = await open(`/live/${live}?lang=en`, { phone: true }); const last = google.last(); await page.getByRole('button', { name: /Talk to Nour now/ }).click(); await eventually(() => google.last() !== last && google.last().texts.length, 'the assistant'); const session = google.last();
    await session.act('save_customer', { name: 'Laila Samir', phone: '+201111111111' }); assert.equal((await session.act('show_booking', {})).ok, true); session.speak('Pick the time that suits you.', 800);
    const book = await pick(page); await shot(page, 'b10-agent-phone'); await form(book); assert.equal((await known(book))[0], 'Laila Samir'); await book.locator('#question-email').fill('laila@example.com'); await book.getByRole('button', { name: /Confirm|Book/ }).last().click();
    await eventually(() => session.texts.some(text => /has just booked an appointment/.test(text)), 'the assistant hears it', 15000); assert.equal(session.texts.filter(text => /has just booked/.test(text)).length, 1); await shot(page, 'b11-agent-booked');
    assert.equal((await latest()).picking.step, 'booked'); await page.context().close();
  });
  assert.deepEqual(site.errors, []);
  console.log(`${total()} checks passed`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally {
  await Promise.all(before.map(([path, data]) => (data ? db.doc(path).set(data) : db.doc(path).delete()))); await site.close(); await google.close();
}
