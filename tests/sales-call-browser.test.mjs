// A real video call between two Chrome windows with test cameras. Needs the Auth + Firestore emulators
// (project demo-gos-user-dashboard) and playwright-core. Never points at a live project.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { appStyles } from './app-styles.mjs';
const require = createRequire(import.meta.url), functionsRequire = createRequire(new URL('../functions/package.json', import.meta.url));
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { initializeApp } = functionsRequire('firebase-admin/app');
const { getFirestore } = functionsRequire('firebase-admin/firestore');
const { getAuth } = functionsRequire('firebase-admin/auth');
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Start the Auth and Firestore emulators before running this test.');
const projectId = 'demo-gos-user-dashboard', [firestoreHost, firestorePort] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
const app = initializeApp({ projectId }), db = getFirestore(app), email = `call-host+${crypto.randomUUID().slice(0, 8)}@example.com`;
const user = await getAuth(app).createUser({ email, password: 'test-password-123' });
await db.doc(`users/${user.uid}`).set({ id: user.uid, name: 'Sara', email, role: 'USER', status: 'Active' });
await db.doc('settings/platformTools').set({ tools: { 'ai-sales-agent': { enabled: true, status: 'Active' } }, revision: 1 });

const backend = `
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from 'firebase/auth';
import { initializeFirestore, connectFirestoreEmulator } from 'firebase/firestore';
const app = initializeApp({ apiKey: 'fake-api-key', projectId: '${projectId}', authDomain: 'localhost' });
export const auth = getAuth(app); connectAuthEmulator(auth, 'http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}', { disableWarnings: true });
export const db = initializeFirestore(app, {}); connectFirestoreEmulator(db, '${firestoreHost}', ${firestorePort});
export const backendError = error => error.message;
export const signIn = () => signInWithEmailAndPassword(auth, '${email}', 'test-password-123');
`;
const entry = `
import React from 'react'; import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux'; import { configureStore } from '@reduxjs/toolkit';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import ui from '/src/store/slices/uiSlice.ts'; import i18n, { i18nReady } from '/src/i18n/i18n.ts'; ${appStyles}
import { signIn } from '/src/backend/firebase.ts';
import { ConnectionTest } from '/src/pages/ai-sales-agent/ConnectionTest.tsx'; import '/src/pages/ai-sales-agent/ai-sales-agent.css'; import { GuestCallPage } from '/src/pages/ai-sales-agent/GuestCallPage.tsx';
const direction = () => { document.documentElement.dir = i18n.language.startsWith('ar') ? 'rtl' : 'ltr'; document.documentElement.lang = i18n.language; };
await i18nReady; i18n.on('languageChanged', direction); if (location.pathname === '/host') { await i18n.changeLanguage(new URLSearchParams(location.search).get('lang') || 'en'); await signIn(); } direction();
const store = configureStore({ reducer: { ui, auth: () => ({ user: { id: '${user.uid}', name: 'Sara' } }) } });
createRoot(document.getElementById('root')).render(React.createElement(Provider, { store }, React.createElement(BrowserRouter, null, React.createElement(Routes, null, React.createElement(Route, { path: '/host', element: React.createElement('div', { className: 'sac-page' }, React.createElement(ConnectionTest)) }), React.createElement(Route, { path: '/call/:callId', element: React.createElement(GuestCallPage) })))));
`;
const server = await createServer({
  configFile: false, cacheDir: 'node_modules/.vite-sales-call-test', logLevel: 'error', appType: 'custom', server: { host: '127.0.0.1', port: 0 },
  optimizeDeps: { entries: [], include: ['react', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-router-dom', 'react-redux', '@reduxjs/toolkit', 'lucide-react', 'i18next', 'react-i18next', 'firebase/app', 'firebase/auth', 'firebase/firestore'] },
  plugins: [react(), {
    name: 'sales-call-fixture', enforce: 'pre',
    resolveId: id => id === '/@sales-call-entry' ? id : undefined,
    load(id) { if (id === '/@sales-call-entry') return entry; if (id.replaceAll('\\', '/').endsWith('/src/backend/firebase.ts')) return backend; },
    configureServer(vite) {
      return () => vite.middlewares.use(async (req, res) => {
        res.setHeader('content-type', 'text/html');
        res.end(await vite.transformIndexHtml(req.url, '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@sales-call-entry"></script></body></html>'));
      });
    },
  }],
});
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome', args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const shots = process.env.SCREENSHOT_DIR; if (shots) fs.mkdirSync(shots, { recursive: true });
const shot = async (page, name) => { if (!shots) return; await page.bringToFront(); await new Promise(done => setTimeout(done, 300)); await page.screenshot({ path: `${shots}/${name}.png` }); };
const errors = [], pages = [];
async function open(path, { camera = true, phone = false, userAgent } = {}) {
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 860 }, userAgent, permissions: camera ? ['camera', 'microphone'] : [] });
  // Keeps each connection within reach, so the test can act out a lost network.
  await context.addInitScript(() => { const Native = window.RTCPeerConnection; window.peers = []; window.RTCPeerConnection = class extends Native { constructor(...args) { super(...args); window.peers.push(this); } }; });
  if (!camera) await context.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Permission denied', 'NotAllowedError'); }; });
  context.setDefaultTimeout(9000); context.setDefaultNavigationTimeout(40_000); // The first page of a run is built while it loads.
  const page = await context.newPage(); pages.push(page);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + path);
  return page;
}
/** Asked again and again from here, because waitForFunction takes the promise of an async check for a yes. */
const playing = async page => {
  for (const until = Date.now() + 20_000; Date.now() < until; await new Promise(done => setTimeout(done, 150))) {
    if (await page.evaluate(async () => {
      const video = document.querySelector('.sac-remote'), audio = document.querySelector('.sac-remote + audio'); if (!video?.videoWidth) return false;
      const start = video.currentTime, heard = audio.currentTime; await new Promise(done => setTimeout(done, 400)); return video.currentTime > start && audio.currentTime > heard;
    }).catch(() => false)) return;
  }
  throw new Error('The other side is not playing.');
};
const step = async (name, action) => {
  const start = Date.now();
  try { await action(); } catch (error) {
    for (const [index, page] of pages.entries()) if (!page.isClosed()) console.error(`page ${index}: ${(await page.locator('body').innerText()).slice(0, 400).replaceAll('\n', ' | ')}`);
    throw new Error(`${name}: ${error.message}`, { cause: error });
  }
  console.log(`ok ${name} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
};

try {
  const host = await open('/host');
  let link = '', callId = '', guest;
  await step('the salesperson starts a call and gets a link', async () => {
    await shot(host, 'host-start');
    await host.getByRole('button', { name: 'Start a test call' }).click();
    link = new URL(await host.getByLabel('Call link', { exact: true }).inputValue()).pathname + '?lang=ar';
    callId = link.split('/')[2].split('?')[0]; assert.match(callId, /^[a-f0-9]{40}$/);
    await shot(host, 'host-waiting');
  });
  await step('a visitor whose app blocks the camera gets help, and the salesperson is told', async () => {
    const page = await open(link, { camera: false, phone: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0' });
    await page.getByRole('button', { name: 'انضم للمكالمة' }).click();
    await page.getByRole('heading', { name: 'لم تفتح الكاميرا' }).waitFor();
    await shot(page, 'guest-blocked-ar');
    await host.getByText('iPhone, Instagram').first().waitFor();
    await host.getByText('Camera or microphone blocked').first().waitFor();
    await page.context().close();
  });
  await step('a visitor joins in Arabic and both sides see moving video', async () => {
    guest = await open(link, { phone: true });
    assert.equal(await guest.evaluate(() => document.documentElement.dir), 'rtl');
    await shot(guest, 'guest-lobby-ar');
    await guest.getByRole('button', { name: 'انضم للمكالمة' }).click();
    await Promise.all([playing(guest), playing(host)]);
    await guest.getByText('مباشر', { exact: true }).waitFor(); await host.getByText('Live', { exact: true }).waitFor();
    // Sound, camera, and a line kept open for a shared screen, which a trial call leaves unused.
    assert.deepEqual(await guest.evaluate(() => window.peers[0].getReceivers().map(item => item.track.kind)), ['audio', 'video', 'video']);
    await shot(guest, 'guest-live-ar'); await shot(host, 'host-live');
  });
  await step('the result is saved for the salesperson', async () => {
    await host.getByText(/Connected in [\d.]+ s/).first().waitFor();
    const { results } = (await db.doc(`salesCallTests/${callId}`).get()).data();
    assert.deepEqual(results.map(item => item.outcome), ['camera-blocked', 'connected']);
  });
  await step('a second visitor is told the line is busy', async () => {
    const page = await open(link.replace('ar', 'en'), { phone: true });
    await page.getByRole('button', { name: 'Join the call' }).click();
    await page.getByRole('heading', { name: 'The line is busy' }).waitFor();
    await playing(guest); await page.context().close();
  });
  await step('the call finds a new path after the network drops', async () => {
    await guest.evaluate(() => { const peer = window.peers.at(-1); Object.defineProperty(peer, 'connectionState', { value: 'disconnected', configurable: true }); peer.onconnectionstatechange(new Event('x')); delete peer.connectionState; });
    await guest.getByText('انقطع الاتصال. جارٍ إعادة الاتصال…').waitFor();
    const deadline = Date.now() + 12000; let record;
    do { await new Promise(done => setTimeout(done, 300)); record = (await db.collection(`salesCalls/${callId}/guests`).get()).docs.map(item => item.data()).find(item => item.answer?.round === 2); } while (!record && Date.now() < deadline);
    assert.ok(record, 'the salesperson answered the new offer');
    await Promise.all([playing(guest), playing(host)]);
  });
  await step('a visitor who reloads the page can join again', async () => {
    await guest.reload();
    await guest.getByRole('button', { name: 'انضم للمكالمة' }).click();
    await Promise.all([playing(guest), playing(host)]);
  });
  await step('ending the call ends it for both and removes the connection details', async () => {
    await host.getByRole('button', { name: 'End call' }).click();
    await guest.getByRole('heading', { name: 'انتهت المكالمة' }).waitFor();
    await host.getByRole('button', { name: 'Start a test call' }).waitFor();
    const deadline = Date.now() + 8000; let left;
    do { await new Promise(done => setTimeout(done, 200)); left = (await db.collection(`salesCalls/${callId}/guests`).get()).size; } while (left && Date.now() < deadline);
    assert.equal(left, 0); assert.equal((await db.collectionGroup('ice').get()).docs.filter(item => item.ref.path.includes(callId)).length, 0);
    await shot(host, 'host-results');
  });
  await step('the salesperson page in Arabic', async () => { const page = await open('/host?lang=ar', { phone: true }); await page.getByText('نتائج الاختبار').waitFor(); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await shot(page, 'host-ar-phone'); });
  assert.deepEqual(errors, []);
  console.log('PASS sales call: two browsers connected through Firestore only');
} finally {
  await browser.close(); await server.close();
}
process.exit(0);
