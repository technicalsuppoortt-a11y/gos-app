/**
 * Alerts on a salesperson's own phone or computer when a visitor calls, also while the page is closed.
 * This is the standard Web Push that browsers have built in (RFC 8030, 8291 and 8292): the browser gives an address at
 * its own maker (Google, Apple, Mozilla or Microsoft), and the message is locked so that only that browser can read it.
 * It needs no outside account: the platform's own pair of keys is made here the first time and kept on the server.
 */
import { createCipheriv, createECDH, createHash, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto';
import { logger } from 'firebase-functions';
import { REP_SILENT_MS } from './sales-desk-routing.js';
import { LANGUAGES, refuse, text } from './sales-desk-settings.js';

const KEYS = 'salesDeskAdmins/alerts', MOST_DEVICES = 6;
/** Only the makers of browsers. The address comes from a browser, so without this list our server could be sent anywhere. */
const MAKERS = /(^|\.)(googleapis\.com|google\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
const bytes = value => Buffer.from(String(value ?? ''), 'base64url');
const deviceId = endpoint => createHash('sha256').update(endpoint).digest('hex').slice(0, 40);

let known = null;
export const forgetAlertKeys = () => { known = null; };
/** The platform's own pair of keys. The public half goes to browsers; the private half never leaves the server. */
async function alertKeys(db) {
  if (known) return known;
  const ref = db.doc(KEYS);
  known = await db.runTransaction(async tx => {
    const saved = (await tx.get(ref)).data();
    if (saved?.publicKey && saved.privateKey) return saved;
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }), { x, y, d } = privateKey.export({ format: 'jwk' });
    const made = { publicKey: Buffer.concat([Buffer.from([4]), bytes(x), bytes(y)]).toString('base64url'), privateKey: { x, y, d }, createdAt: new Date().toISOString() };
    tx.set(ref, made);
    return made;
  });
  return known;
}

/** Locks a message for one browser (RFC 8291). `own` and `salt` are given only by the test that compares with the standard's example. */
export function seal(message, { p256dh, auth }, { own, salt = randomBytes(16) } = {}) {
  const pair = createECDH('prime256v1');
  if (own) pair.setPrivateKey(own); else pair.generateKeys();
  const theirs = bytes(p256dh), ours = pair.getPublicKey();
  const derive = (secret, mixed, info, length) => Buffer.from(hkdfSync('sha256', secret, mixed, info, length));
  const first = derive(pair.computeSecret(theirs), bytes(auth), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, ours]), 32);
  const cipher = createCipheriv('aes-128-gcm', derive(first, salt, 'Content-Encoding: aes128gcm\0', 16), derive(first, salt, 'Content-Encoding: nonce\0', 12));
  const size = Buffer.alloc(4); size.writeUInt32BE(4096);
  return Buffer.concat([salt, size, Buffer.from([ours.length]), ours, cipher.update(Buffer.concat([Buffer.from(message), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
}

/** Says which server is sending (RFC 8292). Good for half a day, and only for this one maker. */
function proof(endpoint, { publicKey, privateKey }, now) {
  const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'gos-app-3c7fb';
  const words = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: `https://${project}.web.app` })}`;
  const signature = sign('sha256', Buffer.from(words), { key: { ...privateKey, kty: 'EC', crv: 'P-256' }, format: 'jwk', dsaEncoding: 'ieee-p1363' });
  return `vapid t=${words}.${signature.toString('base64url')}, k=${publicKey}`;
}

/** Sends one message to one browser. `gone` means the browser no longer wants any. */
async function send(db, { endpoint, keys }, message, { lasts, topic, now }) {
  const response = await fetch(endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000), body: seal(JSON.stringify(message), keys),
    headers: {
      Authorization: proof(endpoint, await alertKeys(db), now), 'Content-Type': 'application/octet-stream', 'Content-Encoding': 'aes128gcm',
      TTL: String(lasts), Urgency: 'high',
      // A later message about the same call takes the place of one that has not arrived yet.
      ...(topic ? { Topic: topic } : {}),
    },
  });
  if (response.ok) return 'sent';
  if (response.status === 404 || response.status === 410) return 'gone';
  throw new Error(`The browser's maker answered ${response.status}.`);
}

const WORDS = {
  call: { en: 'Incoming call', ar: 'مكالمة واردة', nl: 'Inkomende oproep', de: 'Eingehender Anruf' },
  missed: { en: 'Missed call', ar: 'مكالمة فائتة', nl: 'Gemiste oproep', de: 'Verpasster Anruf' },
  answered: { en: '{name} answered', ar: 'رد {name} على المكالمة', nl: '{name} heeft opgenomen', de: '{name} hat angenommen' },
  test: { en: 'Alerts work on this device', ar: 'التنبيهات تعمل على هذا الجهاز', nl: 'Meldingen werken op dit apparaat', de: 'Benachrichtigungen funktionieren auf diesem Gerät' },
  testBody: { en: 'This is how a call will look.', ar: 'هكذا ستظهر المكالمة.', nl: 'Zo ziet een oproep eruit.', de: 'So sieht ein Anruf aus.' },
  off: { en: 'You are set to Off', ar: 'تم ضبط حالتك على غير متاح', nl: 'Je staat op Uit', de: 'Sie sind auf Aus gestellt' },
  offBody: { en: 'Three calls in a row were not answered. Set yourself to Available when you are back.', ar: 'لم يتم الرد على ثلاث مكالمات متتالية. اجعل حالتك متاحًا عندما تعود.', nl: 'Drie oproepen op rij zijn niet beantwoord. Zet jezelf op Beschikbaar als je terug bent.', de: 'Drei Anrufe in Folge blieben unbeantwortet. Stellen Sie sich auf Verfügbar, wenn Sie zurück sind.' },
  visitor: { en: 'Visitor', ar: 'زائر', nl: 'Bezoeker', de: 'Besucher' },
};
/** Where the visitor came from, in a few words: the page and the ad. */
const cameFrom = (source = {}) => [source.title, source.utm_source || (source.fbclid ? 'Facebook' : source.gclid ? 'Google' : source.ttclid ? 'TikTok' : '')].filter(Boolean).join(' · ').slice(0, 120);
const say = (key, language, name = '') => (WORDS[key][language] ?? WORDS[key].en).replace('{name}', name);
const PAGE = '/dashboard/ai-sales-agent';

const devicesOf = async (root, uid) => (await root.collection('reps').doc(uid).collection('devices').get()).docs;
async function toDevices(db, root, uid, message, options) {
  const docs = await devicesOf(root, uid);
  const answers = await Promise.all(docs.map(async doc => {
    const device = doc.data();
    try { return [doc, await send(db, device, message(LANGUAGES.includes(device.language) ? device.language : 'en'), options)]; } catch (error) {
      logger.warn('AI Sales Agent could not send an alert.', { problem: error.message });
      return [doc, 'failed'];
    }
  }));
  const gone = answers.filter(([, answer]) => answer === 'gone').map(([doc]) => doc);
  if (gone.length) await forgetDevices(db, root, uid, gone.map(doc => doc.id));
  return answers.filter(([, answer]) => answer === 'sent').length;
}

/** `phones` on the salesperson's record says how many devices ring for them, so the router needs no extra reading. */
async function forgetDevices(db, root, uid, ids) {
  const rep = root.collection('reps').doc(uid), devices = rep.collection('devices');
  await db.runTransaction(async tx => {
    const all = await tx.get(devices);
    if (!(await tx.get(rep)).exists) return;
    const left = all.docs.filter(doc => !ids.includes(doc.id));
    all.docs.filter(doc => ids.includes(doc.id)).forEach(doc => tx.delete(doc.ref));
    tx.set(rep, { phones: left.length }, { merge: true });
  });
}

/**
 * After a change on the desk: rings the devices of everyone the call has just reached, and takes the alert back
 * from everyone it has left. `moved` holds { call, before } with the people it was ringing for until now.
 */
export async function alertTeam(db, tenantId, { reps, moved, switchedOff = [] }, now) {
  const root = db.doc(`salesDesks/${tenantId}`), repOf = uid => reps.find(rep => rep.uid === uid), reach = uid => repOf(uid)?.phones > 0;
  const jobs = [];
  for (const { call, before } of moved) {
    const name = call.visitor?.name || call.visitor?.phone || '', topic = call.id.slice(0, 32), url = `${PAGE}?call=${call.id}`;
    const ringing = call.status === 'ringing' ? call.ringing : [];
    for (const uid of ringing.filter(id => !before.includes(id) && reach(id))) {
      jobs.push(toDevices(db, root, uid, language => ({ type: 'call', id: call.id, title: say('call', language), body: [name || say('visitor', language), cameFrom(call.source)].filter(Boolean).join(' · '), url, language }), { lasts: Math.max(20, Math.round((call.ringUntil - now) / 1000)), topic, now }));
    }
    for (const uid of before.filter(id => !ringing.includes(id) && reach(id))) {
      // Someone with the page open has seen what happened there, so their phone only goes quiet.
      const taken = call.status === 'live', quiet = taken && call.repUid === uid || now - (repOf(uid).lastSeen ?? 0) < REP_SILENT_MS;
      jobs.push(toDevices(db, root, uid, language => ({
        type: quiet ? 'over' : taken ? 'answered' : 'missed', id: call.id, title: taken ? say('answered', language, call.repName) : say('missed', language), body: name || say('visitor', language), url: PAGE, language,
      }), { lasts: 4 * 3600, topic, now }));
    }
  }
  for (const uid of switchedOff) jobs.push(toDevices(db, root, uid, language => ({ type: 'note', id: 'off', title: say('off', language), body: say('offBody', language), url: PAGE, language }), { lasts: 12 * 3600, topic: 'off', now }));
  // An alert is extra. When it fails, the call goes on ringing in the open pages and moves to the next person as always.
  await Promise.all(jobs.map(job => job.catch(error => logger.warn('AI Sales Agent could not send alerts.', { tenantId, problem: error.message }))));
}

function cleanDevice(input) {
  const endpoint = text(input?.endpoint, 1000, 'device'), p256dh = text(input?.keys?.p256dh, 120, 'device'), auth = text(input?.keys?.auth, 60, 'device');
  let address = null;
  try { address = new URL(endpoint); } catch { /* refused below */ }
  if (address?.protocol !== 'https:' || address.port || address.username || !MAKERS.test(address.hostname) || bytes(p256dh).length !== 65 || bytes(p256dh)[0] !== 4 || bytes(auth).length !== 16) throw refuse('invalid-argument', 'device', 'This browser cannot get alerts.');
  return { endpoint: address.href, keys: { p256dh, auth } };
}

/** The switch on the salesperson's own page. Everyone can reach only their own devices. */
export async function alertsRequest(db, root, uid, input, now) {
  const rep = root.collection('reps').doc(uid), devices = rep.collection('devices');
  if (!(await rep.get()).exists) throw refuse('failed-precondition', 'join', 'Open the AI Sales Agent page first.');
  if (input.act === 'on') {
    const device = cleanDevice(input.device), id = deviceId(device.endpoint), name = text(input.name, 60, 'device') || 'Browser';
    await db.runTransaction(async tx => {
      const all = (await tx.get(devices)).docs.filter(doc => doc.id !== id).sort((a, b) => a.data().at.localeCompare(b.data().at));
      const extra = all.slice(0, Math.max(0, all.length - MOST_DEVICES + 1));
      extra.forEach(doc => tx.delete(doc.ref));
      tx.set(devices.doc(id), { ...device, name, language: LANGUAGES.includes(input.language) ? input.language : 'en', at: new Date(now).toISOString() });
      tx.set(rep, { phones: all.length - extra.length + 1, unanswered: 0 }, { merge: true });
    });
  } else if (input.act === 'off') {
    await forgetDevices(db, root, uid, [text(input.id, 40, 'device')]);
  } else if (input.act === 'test') {
    const sent = await toDevices(db, root, uid, language => ({ type: 'test', id: 'test', title: say('test', language), body: say('testBody', language), url: PAGE, language }), { lasts: 60, topic: 'test', now });
    if (!sent) throw refuse('unavailable', 'alert', 'The alert could not be sent.');
  } else if (input.act !== 'list') throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
  const [{ publicKey }, docs] = await Promise.all([alertKeys(db), devicesOf(root, uid)]);
  return { key: publicKey, devices: docs.map(doc => ({ id: doc.id, name: doc.data().name, at: doc.data().at })).sort((a, b) => b.at.localeCompare(a.at)) };
}
