// Alerts on a salesperson's phone: the switch, who gets one and when, and what the phone shows. The browser makers'
// own servers are played by this file, which opens every locked message the way a phone would.
import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, hkdfSync } from 'node:crypto';
import { db, eventually, functions, person, startDashboard, step, switchTool, Timestamp, total } from './sales-desk-fixture.mjs';

const random = size => Buffer.from(crypto.getRandomValues(new Uint8Array(size))), key = () => random(20).toString('hex');
const phones = new Map(), sent = [], away = new Set();
function phone(host = 'fcm.googleapis.com') {
  const lock = createECDH('prime256v1'); lock.generateKeys();
  const auth = random(16), endpoint = `https://${host}/fcm/send/${key()}`;
  phones.set(endpoint, { lock, auth });
  return { endpoint, keys: { p256dh: lock.getPublicKey('base64url'), auth: auth.toString('base64url') } };
}
function unlock(endpoint, sealed) {
  const { lock, auth } = phones.get(endpoint), salt = sealed.subarray(0, 16), theirs = sealed.subarray(21, 86), body = sealed.subarray(86);
  const derive = (secret, mixed, info, length) => Buffer.from(hkdfSync('sha256', secret, mixed, info, length));
  const first = derive(lock.computeSecret(theirs), auth, Buffer.concat([Buffer.from('WebPush: info\0'), lock.getPublicKey(), theirs]), 32);
  const cipher = createDecipheriv('aes-128-gcm', derive(first, salt, 'Content-Encoding: aes128gcm\0', 16), derive(first, salt, 'Content-Encoding: nonce\0', 12));
  cipher.setAuthTag(body.subarray(-16));
  return JSON.parse(Buffer.concat([cipher.update(body.subarray(0, -16)), cipher.final()]).subarray(0, -1).toString());
}
const realFetch = globalThis.fetch;
globalThis.fetch = async (address, options = {}) => {
  if (!phones.has(String(address))) return realFetch(address, options);
  if (away.has(String(address))) return new Response('', { status: 410 });
  sent.push({ to: String(address), headers: options.headers, message: unlock(String(address), Buffer.from(options.body)) });
  return new Response('', { status: 201 });
};

await switchTool();
const sara = await person('Sara'), omar = await person('Omar', { scope: sara.tenantId }), rival = await person('Rival');
const desk = db.doc(`salesDesks/${sara.tenantId}`), rep = who => desk.collection('reps').doc(who.uid);
await desk.collection('state').doc('limits').set({ reps: 5, minutes: 3000 });
await sara.ask('join', { name: 'Sara' }); await omar.ask('join', { name: 'Omar' }); await rival.ask('join', { name: 'Rival' });
const { slug } = (await desk.get()).data();
const seen = (who, ago, more = {}) => rep(who).set({ status: 'available', lastSeen: Timestamp.fromMillis(Date.now() - ago), wrapUp: '', ...more }, { merge: true });
const visit = () => { const me = { slug, device: key(), guest: key() }; const ask = (operation, data = {}) => functions.publicSalesCall.run({ data: { operation, ...me, ...data }, rawRequest: { ip: `10.3.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } }); return { ask, press: async data => Object.assign(me, await ask('start', data)) }; };
const take = (from = 0) => sent.slice(from).map(({ to, message }) => [to, message.type]);
const hour = 3600_000;
let site;
try {
  const saraPhone = phone(), omarPhone = phone('web.push.apple.com');
  await step('only a browser maker\'s address is taken, and everyone reaches only their own devices', async () => {
    for (const endpoint of ['https://example.com/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.example/x', 'https://10.0.0.1/x', 'https://fcm.googleapis.com:8443/x']) await assert.rejects(sara.ask('alerts', { act: 'on', device: { ...saraPhone, endpoint } }), error => error.details.reason === 'device', endpoint);
    await assert.rejects(sara.ask('alerts', { act: 'on', device: { ...saraPhone, keys: { p256dh: 'AAAA', auth: 'AAAA' } } }), error => error.details.reason === 'device');
    const { key: shared, devices } = await sara.ask('alerts', { act: 'on', device: saraPhone, name: 'Android, Chrome', language: 'ar' });
    assert.equal(Buffer.from(shared, 'base64url').length, 65); assert.deepEqual(devices.map(row => row.name), ['Android, Chrome']);
    assert.equal(JSON.stringify(devices).includes('googleapis'), false);
    const mine = await omar.ask('alerts', { act: 'on', device: omarPhone, name: 'iPhone, Safari', language: 'en' });
    assert.equal(mine.key, shared); assert.deepEqual(mine.devices.map(row => row.name), ['iPhone, Safari']);
    await omar.ask('alerts', { act: 'off', id: devices[0].id });
    assert.equal((await sara.ask('alerts', { act: 'list' })).devices.length, 1); assert.equal((await rep(sara).get()).data().phones, 1);
  });
  await step('a phone in a pocket makes its owner free, and it gets the alert in its own language', async () => {
    await seen(sara, 2 * hour); await rep(omar).set({ status: 'offline' }, { merge: true });
    const guest = visit();
    assert.equal((await guest.ask('open')).state, 'free');
    const from = sent.length, answer = await guest.press({ visitor: { name: 'Mona' }, source: { title: 'Prices', utm_source: 'facebook' } });
    assert.equal(answer.status, 'ringing');
    const [one] = sent.slice(from); assert.equal(sent.length, from + 1); assert.equal(one.to, saraPhone.endpoint);
    assert.deepEqual(one.message, { type: 'call', id: answer.callId, title: 'مكالمة واردة', body: 'Mona · Prices · facebook', url: `/dashboard/ai-sales-agent?call=${answer.callId}`, language: 'ar' });
    assert.equal(one.headers.Urgency, 'high'); assert.equal(one.headers.TTL, '35'); assert.equal(one.headers.Topic, answer.callId.slice(0, 32));
    const [words, signature] = [one.headers.Authorization.match(/t=([\w-]+\.[\w-]+)\.([\w-]+), k=([\w-]+)/)].map(found => [JSON.parse(Buffer.from(found[1].split('.')[1], 'base64url')), found[2]])[0];
    assert.equal(words.aud, 'https://fcm.googleapis.com'); assert.equal(Buffer.from(signature, 'base64url').length, 64); assert.ok(words.exp * 1000 < Date.now() + 24 * hour);
    // Answered on the phone: it only goes quiet.
    await sara.ask('accept', { callId: answer.callId });
    assert.deepEqual(take(from + 1), [[saraPhone.endpoint, 'over']]);
    await sara.ask('finish', { callId: answer.callId }); await seen(sara, 2 * hour);
  });
  await step('open pages come first, and the phone alert says who answered instead', async () => {
    await seen(omar, 0);
    let from = sent.length; const guest = visit(), { callId } = await guest.press();
    assert.deepEqual(take(from), [[omarPhone.endpoint, 'call']], 'Omar has the page open');
    await omar.ask('decline', { callId });
    assert.deepEqual(take(from + 1).sort(), [[omarPhone.endpoint, 'over'], [saraPhone.endpoint, 'call']].sort(), 'then Sara\'s phone');
    from = sent.length;
    await desk.set({ mode: 'queue' }, { merge: true });
    const second = visit(), other = await second.press(); assert.equal(sent.length > from, true);
    from = sent.length; await omar.ask('accept', { callId: other.callId });
    const told = sent.slice(from).find(row => row.to === saraPhone.endpoint && row.message.id === other.callId);
    assert.equal(told.message.type, 'answered'); assert.equal(told.message.title, 'رد Omar على المكالمة');
    await omar.ask('finish', { callId: other.callId }); await guest.ask('leave'); await desk.set({ mode: 'turns' }, { merge: true });
  });
  await step('three alerts that nobody takes set the person to Off, and they are told', async () => {
    await seen(sara, 2 * hour, { unanswered: 0 }); await rep(omar).set({ status: 'offline' }, { merge: true });
    for (let round = 1; round <= 3; round += 1) {
      const from = sent.length, guest = visit(), { callId } = await guest.press();
      await desk.collection('calls').doc(callId).update({ ringUntil: Timestamp.fromMillis(Date.now() - 1000) });
      assert.equal((await guest.ask('check')).reason, round < 3 ? 'no-answer' : 'nobody');
      assert.deepEqual(take(from).map(([, type]) => type).sort(), round < 3 ? ['call', 'missed'] : ['call', 'missed', 'note'], `round ${round}`);
    }
    assert.equal((await rep(sara).get()).data().status, 'offline');
    assert.equal((await visit().ask('open')).state, 'away');
  });
  await step('after half a day, on a break or when the phone is gone, nobody is promised to a visitor', async () => {
    await seen(sara, 13 * hour); assert.equal((await visit().ask('open')).state, 'away');
    await seen(sara, 2 * hour, { status: 'break' }); assert.equal((await visit().ask('open')).state, 'away');
    await seen(sara, 2 * hour); away.add(saraPhone.endpoint);
    const guest = visit(); await guest.press();
    await eventually(async () => (await rep(sara).get()).data().phones === 0, 'the phone is forgotten');
    assert.equal((await rep(sara).collection('devices').get()).size, 0);
    await guest.ask('leave');
  });
  await step('the switch on the page, a test alert, and a call that wakes a closed page', async () => {
    site = await startDashboard('sales-alerts-test', { people: { sara, omar }, owner: sara });
    const context = await site.browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera', 'microphone', 'notifications'] }), device = phone();
    await context.addInitScript(subscription => {
      const given = { endpoint: subscription.endpoint, toJSON: () => subscription, unsubscribe: async () => { delete localStorage.pushed; return true; } };
      PushManager.prototype.subscribe = async () => { localStorage.pushed = 'yes'; return given; };
      PushManager.prototype.getSubscription = async () => (localStorage.pushed ? given : null);
    }, device);
    await rep(sara).set({ status: 'offline' }, { merge: true });
    let page = await site.open('/dashboard/ai-sales-agent?as=sara', { context });
    await page.getByRole('button', { name: 'Turn on for this device' }).click();
    await page.getByText('This device', { exact: true }).waitFor(); await page.getByRole('radio', { name: 'Available', exact: true }).click();
    await page.getByText('your phone gets an alert when this page is closed').waitFor();
    await page.getByRole('button', { name: 'Send a test' }).click(); await page.getByText('Sent. It appears in a few seconds.').waitFor();
    assert.equal(sent.at(-1).message.title, 'Alerts work on this device');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await site.shot(page, 'a1-alerts-phone-en');
    // The phone itself: the real service worker gets the real message.
    const cdp = await context.newCDPSession(page); let registrationId = '';
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => { registrationId = registrations.at(-1)?.registrationId ?? registrationId; });
    await cdp.send('ServiceWorker.enable'); await eventually(async () => registrationId, 'the service worker');
    const shown = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(({ title, body, tag, data, silent }) => ({ title, body, tag, url: data.url, silent })));
    const deliver = message => cdp.send('ServiceWorker.deliverPushMessage', { origin: site.origin, registrationId, data: JSON.stringify(message) });
    const call = { type: 'call', id: 'c1', title: 'Incoming call', body: 'Mona', url: '/dashboard/ai-sales-agent?call=c1', language: 'en' };
    await deliver(call); await new Promise(done => setTimeout(done, 600)); assert.deepEqual(await shown(), [], 'the page on the screen rings by itself');
    await page.goto(`${site.origin}/live/nobody-here`);
    await deliver(call); assert.deepEqual(await eventually(async () => { const list = await shown(); return list.length && list; }, 'the alert'), [{ title: 'Incoming call', body: 'Mona', tag: 'sales-c1', url: call.url, silent: false }]);
    await deliver({ ...call, type: 'missed', title: 'Missed call', url: '/dashboard/ai-sales-agent' });
    await eventually(async () => { const list = await shown(); return list.length === 1 && list[0].title === 'Missed call' && list[0].silent; }, 'the missed call in its place');
    await deliver({ ...call, type: 'over', title: 'Mona' }); await eventually(async () => !(await shown()).length, 'the alert goes away');
    // Opened from the alert.
    await page.close(); await seen(sara, 60_000 * 5);
    const guest = visit(), { callId, status } = await guest.press({ visitor: { name: 'Mona' } }); assert.equal(status, 'ringing');
    assert.equal(sent.at(-1).to, device.endpoint);
    page = await site.open(`${sent.at(-1).message.url}&as=sara`, { context });
    await page.getByRole('heading', { name: 'Mona' }).waitFor(); await page.getByRole('button', { name: 'Answer with camera' }).click();
    await page.getByRole('dialog', { name: /call/i }).first().waitFor(); await eventually(async () => (await desk.collection('calls').doc(callId).get()).data().status === 'live', 'answered');
    await sara.ask('finish', { callId }); await page.close(); await sara.ask('result', { callId, skip: true });
    page = await site.open(`/dashboard/ai-sales-agent?as=sara&lang=ar&call=${key()}`, { context });
    await page.getByText('هذه المكالمة لم تعد في انتظارك').waitFor(); await site.shot(page, 'a2-alerts-phone-ar');
    await page.getByRole('button', { name: /أوقف التنبيهات على/ }).click(); await page.getByRole('button', { name: 'فعّلها على هذا الجهاز' }).waitFor();
    assert.equal((await rep(sara).get()).data().phones, 0);
    assert.deepEqual(site.errors, []);
  });
  console.log(`${total()} alert checks passed`);
} catch (error) { process.exitCode = 1; await site?.report(error); console.log(error.stack?.split('\n').slice(0, 5).join('\n')); } finally { await site?.close(); globalThis.fetch = realFetch; }
process.exit();
