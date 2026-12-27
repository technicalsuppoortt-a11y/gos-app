// The question about ad measurement: nothing of Meta or Google before a yes, then only the account's own ids, and each result once.
import assert from 'node:assert/strict';
import { calls, db, eventually, functions, person, startDashboard, step, switchTool, Timestamp, total } from './sales-desk-fixture.mjs';

await switchTool();
const sara = await person('Sara'), omar = await person('Omar', { scope: sara.tenantId }), rival = await person('Rival');
await sara.ask('join', { name: 'Sara' }); await omar.ask('join', { name: 'Omar' }); await rival.ask('join', { name: 'Rival' });
const desk = db.doc(`salesDesks/${sara.tenantId}`), tenant = db.doc(`tenants/${sara.tenantId}`), META = '1234567890123', GOOGLE = 'G-NILE1234';
const ids = (scope, data) => db.doc(`tenants/${scope}/preferences/marketingTracking`).set(data);
await ids(sara.tenantId, { metaId: META, googleId: GOOGLE, enabled: true }); await ids(rival.tenantId, { metaId: '9999999999999', googleId: '', enabled: false });
await db.doc('settings/marketingTracking').set({ metaId: '5555555555555', googleId: 'G-PLATFORM1', enabled: true });
const slug = (await desk.get()).data().slug, link = `/live/${slug}?lang=en`;
const site = await startDashboard('sales-ads-test', { people: { sara, omar }, owner: sara }), { open, shot } = site;
/** Everything the page asked for outside this computer. */
function watch(page) { const asked = []; page.on('request', request => { const { hostname } = new URL(request.url()); if (hostname && !['127.0.0.1', 'localhost'].includes(hostname) && request.url().startsWith('http')) asked.push(request.url()); }); return asked; }
const meta = page => page.evaluate(() => (window.fbq?.queue ?? []).map(row => [...row]));
const google = page => page.evaluate(() => (window.dataLayer ?? []).map(row => [...row]).filter(row => row[0] === 'event').map(([, name, data]) => [name, data]));
const sent = async (page, name) => (await meta(page)).filter(row => row[0] === 'trackSingle' && row[2] === name);
const duty = () => desk.collection('reps').doc(omar.uid).set({ status: 'available', lastSeen: Timestamp.now(), wrapUp: '' }, { merge: true });
const box = page => page.getByRole('region', { name: 'Ad measurement' });
const latest = async () => { const [doc] = (await desk.collection('calls').orderBy('createdAt', 'desc').limit(1).get()).docs; return { ...doc.data(), id: doc.id }; };

try {
  await step('an account without its own ids asks nothing, and the platform\'s ids are never used', async () => {
    const page = await open(`/live/${(await db.doc(`salesDesks/${rival.tenantId}`).get()).data().slug}?lang=en`), asked = watch(page);
    await page.getByText('We are not here at the moment').or(page.getByRole('button', { name: 'Start a video call' })).first().waitFor(); await page.waitForTimeout(500);
    assert.equal(await box(page).count(), 0); assert.deepEqual(asked.filter(url => /facebook|googletagmanager|google-analytics|doubleclick/.test(url)), []); await page.context().close();
    const page2 = await functions.publicSalesCall.run({ data: { operation: 'open', slug }, rawRequest: { ip: '10.1.1.1' } }); assert.deepEqual(page2.desk.tracking, { meta: META, google: GOOGLE });
  });

  await step('no: the call works, nothing of Meta or Google is loaded, and the choice stays after a reload', async () => {
    await duty();
    const page = await open(link), asked = watch(page); await box(page).waitFor(); await shot(page, 'c1-consent-en'); assert.equal(await page.evaluate(() => typeof window.fbq + typeof window.gtag), 'undefinedundefined', 'nothing before an answer');
    const [no, yes] = await Promise.all(['No', 'Yes'].map(name => box(page).getByRole('button', { name, exact: true }).evaluate(button => { const { width, height } = button.getBoundingClientRect(), style = getComputedStyle(button); return [Math.round(width), Math.round(height), style.backgroundColor, style.color, style.fontWeight].join(); }))); assert.equal(no, yes, 'both answers look the same');
    await box(page).getByRole('button', { name: 'No', exact: true }).click(); await page.getByText('Ad measurement is off.').waitFor();
    await page.getByRole('button', { name: 'Start a video call' }).click(); await page.getByText('Ringing the sales team').waitFor(); const { id } = await latest(); await omar.ask('accept', { callId: id }); await page.getByText('Omar').first().waitFor();
    assert.equal(await page.getByText('Ad measurement is off.').count(), 0, 'not over the call'); await omar.ask('finish', { callId: id }); await page.getByRole('heading', { name: 'Thank you for talking to Omar' }).waitFor(); await omar.ask('result', { callId: id, skip: true });
    await page.reload(); await page.getByText('Ad measurement is off.').waitFor(); await page.waitForTimeout(400);
    assert.deepEqual(asked.filter(url => /facebook|googletagmanager|google-analytics|doubleclick/.test(url)), []); assert.equal(await page.evaluate(() => typeof window.fbq + typeof window.gtag), 'undefinedundefined'); assert.equal(calls.filter(call => call.operation === 'results').length, 0);
    await page.context().close();
  });

  let page, asked, call;
  await step('yes: only this account\'s own ids are loaded, and the page view goes to them', async () => {
    await duty(); page = await open(link); asked = watch(page); await box(page).getByRole('button', { name: 'Yes', exact: true }).click(); await page.getByText('You allowed ad measurement.').waitFor();
    await eventually(async () => asked.some(url => url.includes('connect.facebook.net')) && asked.some(url => url.includes(`googletagmanager.com/gtag/js?id=${GOOGLE}`)), 'both scripts');
    const queue = await meta(page); assert.deepEqual(queue.filter(row => row[0] === 'init').map(row => row[1]), [META]); assert.deepEqual(new Set(queue.filter(row => row[0].startsWith('track')).map(row => row[1])), new Set([META]));
    assert.equal((await sent(page, 'PageView')).length, 1); const views = (await google(page)).filter(([name]) => name === 'page_view'); assert.equal(views.length, 1); assert.deepEqual(views[0][1].send_to, [GOOGLE]);
  });

  await step('a talk, a booking and a paid order are each reported once, with the amount and without a name', async () => {
    await page.getByRole('button', { name: 'Start a video call' }).click(); await page.getByText('Ringing the sales team').waitFor(); assert.equal((await sent(page, 'Contact')).length, 0, 'ringing is not a talk yet');
    await page.getByLabel('Your name').fill('Mona Adel'); await page.getByLabel('Phone number').fill('01012345678'); await page.getByRole('button', { name: 'Save', exact: true }).click(); await page.getByText('Saved. If the call drops').waitFor();
    call = await latest(); await omar.ask('accept', { callId: call.id }); await eventually(async () => (await sent(page, 'Contact')).length === 1, 'the talk');
    const order = { status: 'Pending', total: 900, currency: 'EGP', productName: 'Excel course', customerName: 'Mona Adel', customerPhone: '01012345678', createdAt: new Date().toISOString() }, change = async (kind, id, data, run) => { await tenant.collection(kind).doc(id).set(data, { merge: true }); await run.run({ params: { tenantId: sara.tenantId, orderId: id, bookingId: id }, data: { after: { data: () => data } } }); };
    await change('orders', 'o1', order, functions.linkOrderToSalesCall); await change('bookings', 'b1', { id: 'b1', status: 'Confirmed', start: new Date(Date.now() + 86400_000).toISOString(), duration: 30, name: 'Mona Adel', whatsapp: '01012345678', email: 'mona@example.com', serviceName: 'Demo', calendarId: 'x' }, functions.linkBookingToSalesCall);
    await omar.ask('finish', { callId: call.id }); await page.getByRole('heading', { name: 'Thank you for talking to Omar' }).waitFor(); await omar.ask('result', { callId: call.id, skip: true });
    await eventually(async () => (await sent(page, 'Schedule')).length === 1, 'the booking'); assert.equal((await sent(page, 'Purchase')).length, 0, 'money that did not come in is no sale');
    await change('orders', 'o1', { ...order, status: 'Paid' }, functions.linkOrderToSalesCall); const back = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await back();
    await eventually(async () => (await sent(page, 'Purchase')).length === 1, 'the sale'); await back(); await back(); await page.waitForTimeout(500);
    const [[, , , payload, options]] = await sent(page, 'Purchase'); assert.deepEqual([payload.value, payload.currency, payload.transaction_id, options.eventID], [900, 'EGP', 'o1', 'order-o1']); assert.equal((await sent(page, 'Purchase')).length, 1);
    const events = await google(page); assert.deepEqual(events.map(([name]) => name), ['page_view', 'contact', 'book_meeting', 'purchase']); assert.equal(/Mona|0101|example\.com/.test(JSON.stringify([events, await meta(page)])), false, 'no personal detail');
    await page.reload(); await page.getByText('You allowed ad measurement.').waitFor(); await page.waitForTimeout(700); for (const name of ['Contact', 'Schedule', 'Purchase']) assert.equal((await sent(page, name)).length, 0, `${name} is not sent again`);
  });

  await step('somebody else cannot read what came out of a call', async () => {
    const ask = guest => functions.publicSalesCall.run({ data: { operation: 'results', deskId: sara.tenantId, callId: call.id, guest }, rawRequest: { ip: '10.1.1.2' } });
    assert.deepEqual(await ask('0'.repeat(40)), { talked: false, sales: [] });
  });

  await step('they change their mind: measuring stops at once and the cookies go', async () => {
    await page.evaluate(() => { document.cookie = '_fbp=fb.1.2.3;path=/'; document.cookie = '_ga=GA1.1.1;path=/'; document.cookie = 'keep=1;path=/'; });
    await page.getByRole('button', { name: 'Change', exact: true }).click(); await box(page).getByRole('button', { name: 'No', exact: true }).click(); await page.getByText('Ad measurement is off.').waitFor();
    assert.equal(await page.evaluate(() => document.cookie), 'keep=1'); assert.equal(await page.evaluate(id => window[`ga-disable-${id}`], GOOGLE), true); assert.ok((await meta(page)).some(row => row[0] === 'consent' && row[1] === 'revoke')); await page.context().close();
  });

  await step('Arabic, Dutch and German, on a phone and in dark', async () => {
    for (const [lang, name] of [['ar', 'قياس الإعلانات'], ['nl', 'Advertenties meten'], ['de', 'Messung von Anzeigen']]) {
      const look = await open(`/live/${slug}?lang=${lang}`, { phone: true }); await look.getByRole('region', { name }).waitFor(); assert.equal(await look.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${lang} fits`);
      if (lang === 'de') await look.evaluate(() => document.documentElement.classList.add('dark')); await shot(look, `c2-consent-${lang}-phone`); await look.context().close();
    }
  });
  assert.deepEqual(site.errors, []); console.log(`${total()} checks passed`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally { await site.close(); }
process.exit(process.exitCode ?? 0);
