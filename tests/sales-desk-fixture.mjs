// What the AI Sales Agent browser tests share: the real pages, the real server code and a real database, on the
// Auth + Firestore emulators (project demo-gos-user-dashboard). Never points at a live project.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { appStyles } from './app-styles.mjs';
const require = createRequire(import.meta.url), functionsRequire = createRequire(new URL('../functions/package.json', import.meta.url));
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Start the Auth and Firestore emulators before running this test.');
const projectId = process.env.GCLOUD_PROJECT = 'demo-gos-user-dashboard';
// Recordings are files. Only the tests that make one need the Storage emulator.
process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= '127.0.0.1:9199';
process.env.FIREBASE_CONFIG ||= JSON.stringify({ projectId, storageBucket: `${projectId}.appspot.com` });
export const functions = await import('../functions/index.js');
const { getFirestore, Timestamp } = functionsRequire('firebase-admin/firestore');
const { getAuth } = functionsRequire('firebase-admin/auth');
export const db = getFirestore();
export { Timestamp };
export const run = crypto.randomUUID().slice(0, 6);

/** One person with an account. Without `scope` they own a new account; with it they are a member of that one. */
export async function person(name, { scope, member, profile } = {}) {
  const email = `${name.toLowerCase()}-${run}@example.com`, user = await getAuth().createUser({ email, password: 'test-password-123', displayName: name });
  const tenantId = scope ?? `workspace-${user.uid}`;
  await db.doc(`users/${user.uid}`).set({ id: user.uid, name, email, role: 'USER', status: 'Active', tenantId, ...profile });
  if (!scope) await db.doc(`tenants/${tenantId}`).set({ name: `Nile ${run}`, ownerId: user.uid });
  if (scope) await db.doc(`settings/team_${tenantId}/members/${user.uid}`).set({ id: user.uid, authUid: user.uid, name, email, active: true, tenantId, role: 'Sales', permissions: ['ai-sales-agent'], ...member });
  const ask = (operation, data = {}) => functions.salesDesk.run({ data: { operation, ...data }, auth: { uid: user.uid, token: { email } } });
  return { uid: user.uid, id: user.uid, name, email, tenantId, role: 'USER', permissions: member?.permissions ?? ['ai-sales-agent'], ...profile, ask };
}
/** The AI starts closed for everybody. The accounts of these tests have no admin, so the platform opens it for them. */
export const openAi = (ai = true) => db.doc('salesDeskAdmins/none').set({ ai }, { merge: true });
export const switchTool = async (enabled = true) => { await db.doc('settings/platformTools').set({ tools: { 'ai-sales-agent': { enabled, status: enabled ? 'Active' : 'Disabled' } }, revision: 1 }); await openAi(); };

const [firestoreHost, firestorePort] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
const backend = `
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { doc, initializeFirestore, connectFirestoreEmulator, setDoc } from 'firebase/firestore';
const app = initializeApp({ apiKey: 'fake-api-key', projectId: '${projectId}', authDomain: 'localhost' });
export const auth = getAuth(app); connectAuthEmulator(auth, 'http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}', { disableWarnings: true });
export const db = initializeFirestore(app, {}); connectFirestoreEmulator(db, '${firestoreHost}', ${firestorePort});
export const firebaseEnabled = true, functions = {}, storage = {}, app_ = app, firebaseApp = app, firebaseConfig = {}, primaryAuth = auth, primaryDb = db, primaryFunctions = {};
export const backendError = error => error.message;
// A second sign-in beside the owner's own, as on the live site, so the owner stays signed in while adding people.
export const provisionTeamMemberAuth = async ({ email, password, displayName, userProfile }) => {
  const other = initializeApp({ apiKey: 'fake-api-key', projectId: '${projectId}', authDomain: 'localhost' }, 'team-' + email), theirs = getAuth(other); connectAuthEmulator(theirs, 'http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}', { disableWarnings: true });
  const theirDb = initializeFirestore(other, {}); connectFirestoreEmulator(theirDb, '${firestoreHost}', ${firestorePort});
  const { user } = await createUserWithEmailAndPassword(theirs, email, password); await updateProfile(user, { displayName });
  await setDoc(doc(theirDb, 'users', user.uid), { ...userProfile, id: user.uid, uid: user.uid }, { merge: true }).catch(() => null); // The rules refuse this one on the live site too.
  return { uid: user.uid, email };
};
export const createClientAuthUser = async () => null, sendOfficialPasswordResetEmail = async () => true, setBackendContext = () => undefined;
export const signIn = email => signInWithEmailAndPassword(auth, email, 'test-password-123');
export async function callBackend(name, data) {
  const answer = await fetch('/@call/' + name, { method: 'POST', body: JSON.stringify({ data, uid: auth.currentUser?.uid, email: auth.currentUser?.email }) }).then(response => response.json());
  if (answer.error) throw Object.assign(new Error(answer.error.message), { code: 'functions/' + answer.error.code, details: answer.error.details });
  return answer.result;
}
`;
export const calls = [];
/** Starts a small site with the given entry module, and a browser with test cameras. */
export async function start(name, entry, modules = {}) {
  const server = await createServer({
    configFile: false, cacheDir: `node_modules/.vite-${name}`, logLevel: 'error', appType: 'custom', server: { host: '127.0.0.1', port: 0, hmr: false },
    optimizeDeps: { entries: [], include: ['react', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-router-dom', 'react-redux', '@reduxjs/toolkit', 'lucide-react', 'i18next', 'react-i18next', 'firebase/app', 'firebase/auth', 'firebase/firestore', 'firebase/storage', 'sonner', 'three', 'three/addons/loaders/GLTFLoader.js', 'three/addons/libs/meshopt_decoder.module.js'] },
    plugins: [react(), {
      name, enforce: 'pre',
      resolveId: id => id === '/@test-entry' ? id : undefined,
      load(id) {
        if (id === '/@test-entry') return entry;
        const path = id.replaceAll('\\', '/').split('?')[0];
        for (const [file, code] of Object.entries(modules)) if (path.endsWith(file)) return code;
        if (path.endsWith('/src/backend/firebase.ts')) return backend;
      },
      configureServer(vite) {
        vite.middlewares.use(async (req, res, next) => {
          // Published pages and other websites reach this one by its own address.
          const open = req.url === '/publicSalesCall';
          if (!open && !req.url.startsWith('/@call/')) return next();
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const { data, uid, email } = JSON.parse(Buffer.concat(chunks).toString()), fn = open ? 'publicSalesCall' : req.url.slice(7);
          calls.push({ fn, ...data });
          res.setHeader('content-type', 'application/json');
          try {
            const result = await functions[fn].run({ data, rawRequest: { ip: '10.9.8.7' }, ...(uid ? { auth: { uid, token: { email } } } : {}) });
            res.end(JSON.stringify({ result: result ?? null }));
          } catch (error) { res.end(JSON.stringify({ error: { code: error.code ?? 'internal', message: error.message, details: error.details } })); }
        });
        return () => vite.middlewares.use(async (req, res) => {
          res.setHeader('content-type', 'text/html');
          res.end(await vite.transformIndexHtml(req.url, '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@test-entry"></script></body></html>'));
        });
      },
    }],
  });
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome', args: ['--enable-unsafe-swiftshader', '--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--auto-select-desktop-capture-source=Entire screen', '--autoplay-policy=no-user-gesture-required'] });
  const shots = process.env.SCREENSHOT_DIR; if (shots) fs.mkdirSync(shots, { recursive: true });
  const errors = [], pages = [];
  async function open(path, { camera = true, phone = false, userAgent, context: shared, network = true } = {}) {
    const context = shared ?? await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1360, height: 860 }, deviceScaleFactor: Number(process.env.SCREENSHOT_SCALE || 1), userAgent, permissions: ['camera', 'microphone'] });
    if (!shared) {
      // Keeps each connection within reach, so a test can act out a lost or blocked network.
      await context.addInitScript(allowed => { const Native = window.RTCPeerConnection; window.peers = []; window.RTCPeerConnection = class extends Native { constructor(config) { super({ ...config, iceTransportPolicy: allowed || window.networkFixed ? 'all' : 'relay' }); window.peers.push(this); } }; }, network);
      if (!camera) await context.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Permission denied', 'NotAllowedError'); }; });
      context.setDefaultTimeout(10_000); context.setDefaultNavigationTimeout(40_000); // The first page of a run is built while it loads.
      await context.route(url => !['127.0.0.1', 'localhost'].includes(url.hostname), route => route.abort()); // A test never reaches the live services.
    }
    const page = await context.newPage(); pages.push(page);
    page.on('pageerror', error => errors.push(`${path}: ${error.message}`));
    // React's own warnings about broken markup, such as a form inside a form.
    page.on('console', message => { if (message.type() === 'error' && /cannot (contain|be a (child|descendant))|unique "key"|Maximum update depth/.test(message.text())) errors.push(`${path}: ${message.text().slice(0, 200)}`); });
    await page.goto(origin + path);
    return page;
  }
  return {
    origin, browser, errors, open,
    async shot(page, file) { if (!shots) return; await page.bringToFront(); await new Promise(done => setTimeout(done, 350)); await page.screenshot({ path: `${shots}/${file}.png` }); },
    /** New pictures keep arriving. The page is asked again and again from here, because waitForFunction takes the promise of an async check for a yes. */
    playing: (page, selector) => eventually(() => page.evaluate(async target => {
      const video = document.querySelector(target); if (!video?.videoWidth || video.paused) return false;
      const before = video.getVideoPlaybackQuality().totalVideoFrames; await new Promise(done => setTimeout(done, 250)); return video.getVideoPlaybackQuality().totalVideoFrames > before;
    }, selector).catch(() => false), `moving pictures in ${selector}`, 12_000),
    async close() { await browser.close(); await server.close(); },
    async report(error) { for (const page of pages) if (!page.isClosed()) console.log('---', page.url(), '\n', (await page.locator('body').innerText().catch(() => '')).slice(0, 900)); console.log(error.stack?.split('\n').slice(0, 6).join('\n')); console.log(errors); },
  };
}
/** The dashboard of one account, with the ringing on every page, a customer's page and the page visitors open. */
export function startDashboard(name, { people, owner }, modules = {}) {
  return start(name, `
import React from 'react'; import { createRoot } from 'react-dom/client'; import { Provider } from 'react-redux'; import { configureStore } from '@reduxjs/toolkit';
import { BrowserRouter, Routes, Route, Link, useLocation } from 'react-router-dom';
import i18n, { i18nReady } from '/src/i18n/i18n.ts'; ${appStyles}
import { signIn } from '/src/backend/firebase.ts';
import { AISalesAgentPage } from '/src/pages/ai-sales-agent/AISalesAgentPage.tsx';
import { SalesDeskHost } from '/src/pages/ai-sales-agent/SalesDeskHost.tsx'; import { ownDesk } from '/src/pages/ai-sales-agent/ownDesk.ts';
import { LeadCalls } from '/src/pages/ai-sales-agent/LeadCalls.tsx';
import { LivePage } from '/src/pages/ai-sales-agent/LivePage.tsx';
import { AgreementPage } from '/src/pages/ai-sales-agent/AgreementPage.tsx';
await i18nReady;
const h = React.createElement;
const Settings = React.lazy(() => import('/src/pages/settings/SettingsWorkspace.tsx').then(all => ({ default: all.SettingsWorkspace })));
const Book = React.lazy(() => import('/src/pages/booking/PublicBookingPage.tsx').then(all => ({ default: all.PublicBookingPage ?? all.default })));
if (/^\\/(live|agreement|book)\\//.test(location.pathname)) createRoot(document.getElementById('root')).render(h(BrowserRouter, null, h(Routes, null, h(Route, { path: '/live/:slug', element: h(LivePage) }), h(Route, { path: '/agreement/:key', element: h(AgreementPage) }), h(Route, { path: '/book/:slug', element: h(React.Suspense, null, h(Provider, { store: configureStore({ reducer: () => ({ ui: { language: 'en' }, auth: {} }) }) }, h(Book))) }))));
else {
  const people = ${JSON.stringify(Object.fromEntries(Object.entries(people).map(([key, row]) => [key, { id: row.uid, name: row.name, email: row.email }])))};
  const search = new URLSearchParams(location.search), who = search.get('as') || sessionStorage.who, lang = search.get('lang') || sessionStorage.lang || 'en';
  sessionStorage.who = who; sessionStorage.lang = lang; window.speak = next => i18n.changeLanguage(next);
  await i18n.changeLanguage(lang); document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  people[who].id = (await signIn(people[who].email)).user.uid;
  // A headless browser has no screen to pick, so a drawing stands in for it.
  navigator.mediaDevices.getDisplayMedia = async () => {
    const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 360; const draw = canvas.getContext('2d');
    setInterval(() => { draw.fillStyle = '#5B21B6'; draw.fillRect(0, 0, 640, 360); draw.fillStyle = '#fff'; draw.font = '40px sans-serif'; draw.fillText('My screen ' + Date.now() % 1000, 60, 190); }, 60);
    return canvas.captureStream(15);
  };
  const tenant = { id: '${owner.tenantId}', name: 'Nile' };
  // ?switched=agency or user: an admin switched to this account. ?by: the admin's role. ?half: the switch did not sign in as the account.
  const switched = search.get('switched'), person = { ...people[who], ...(switched === 'agency' ? { accountType: 'agency' } : {}), ...(search.get('half') ? { id: 'someone-else' } : {}) }, impersonation = switched ? { role: search.get('by') || 'ADMIN', user: { id: 'the-admin', name: 'Admin' } } : null;
  const store = configureStore({ reducer: (state = { auth: { user: person, tenant, role: 'USER', token: 't', impersonation }, ui: { language: lang } }) => state });
  const Shell = () => { const { pathname } = useLocation(); return h('div', { style: { minHeight: '100vh', background: '#F8F7FC' } }, h('nav', null, h(Link, { to: '/dashboard/crm' }, 'Go to CRM'), ' ', h(Link, { to: '/dashboard/ai-sales-agent' }, 'Go to calls')),
    ownDesk(store.getState().auth) && h(SalesDeskHost, { deskId: tenant.id, uid: people[who].id, onDeskPage: pathname === '/dashboard/ai-sales-agent', onRoom: open => { window.holding = open; } }),
    h(Routes, null, h(Route, { path: '/dashboard/ai-sales-agent', element: h(AISalesAgentPage) }), h(Route, { path: '/dashboard/settings/*', element: h(React.Suspense, null, h(Settings)) }), h(Route, { path: '/lead/:id', element: h(LeadCalls, { leadId: location.pathname.slice(6) }) }), h(Route, { path: '*', element: h('h1', null, 'Another page') }))); };
  createRoot(document.getElementById('root')).render(h(Provider, { store }, h(BrowserRouter, null, h(Shell))));
}
`, {
  '/src/backend/workspace.tsx': `
    export const readCachedAssetsWorkspace = () => null;
    const rows = { 'entity:products': [{ id: 'course-1', name: 'Sales course', price: 1500, currency: 'EGP', status: 'Published' }, { id: 'x', name: 'Draft product', price: 1, currency: 'EGP', status: 'Draft' }], 'gos.booking-links.v1': [{ id: 'b1', name: 'Intro call', slug: 'intro-call' }] };
    export const cloudStorage = { getItem: key => rows[key] ? JSON.stringify(rows[key]) : null, setItem: async () => {} };
    export const flushAssetWrites = async () => undefined, readEntities = name => rows['entity:' + name] ?? [];
    export const useEntities = name => rows['entity:' + name] ?? []; export const useCloudState = (key, fallback) => [rows[key] ?? fallback, () => {}];`,
  '/src/components/media-storage/WorkspaceMediaPicker.tsx': `
    import React from 'react'; const media = { id: 'm1', name: 'Price list.pdf', mediaType: 'file', fileFormat: 'PDF', mimeType: 'application/pdf', url: 'https://files.example.com/prices.pdf' };
    export const WorkspaceMediaPickerButton = ({ label, className, onSelectItem, onSelectUrl }) => React.createElement('button', { type: 'button', className, onClick: () => { onSelectItem?.(media); onSelectUrl?.(media.url, media); } }, label);`,
  // The owner may do everything. Anyone else is a team member with the permissions they were made with; the permission itself has its own tests.
  '/src/pages/settings/useModuleAccess.ts': `import { useSelector } from 'react-redux'; const permissions = ${JSON.stringify(Object.fromEntries(Object.values(people).map(row => [row.uid, row.permissions])))};
    export const useModuleAccess = () => { const id = useSelector(state => state.auth.user.id); return key => id === '${owner.uid}' || permissions[id]?.includes(key); };
    export const useWorkspaceAccess = () => { const canAccess = useModuleAccess(); return { canAccess, canWrite: canAccess }; };`,
  '/src/backend/optInTools.ts': 'export const useHiddenTools = () => [];',
  ...modules,
  });
}
let passed = 0;
export async function step(title, action) {
  const from = Date.now();
  await action();
  passed += 1;
  console.log(`ok   ${title} (${((Date.now() - from) / 1000).toFixed(1)} s)`);
}
export const total = () => passed;
export const eventually = async (check, title, ms = 8000) => {
  const until = Date.now() + ms;
  for (;;) { const value = await check(); if (value) return value; if (Date.now() > until) throw new Error(`Never happened: ${title}`); await new Promise(done => setTimeout(done, 150)); }
};
