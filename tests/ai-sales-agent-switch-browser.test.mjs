// The AI Sales Agent switch, from the Tools page to the customer's menu. Needs the Auth + Firestore emulators
// (project demo-gos-user-dashboard) and playwright-core. Never points at a live project.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
const require = createRequire(import.meta.url), functionsRequire = createRequire(new URL('../functions/package.json', import.meta.url));
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { initializeApp } = functionsRequire('firebase-admin/app');
const { getFirestore } = functionsRequire('firebase-admin/firestore');
const { getAuth } = functionsRequire('firebase-admin/auth');
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Start the Auth and Firestore emulators before running this test.');
const projectId = 'demo-gos-user-dashboard', [firestoreHost, firestorePort] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
const db = getFirestore(initializeApp({ projectId })), run = crypto.randomUUID().slice(0, 8);
async function person(name, role, more = {}) {
  const email = `${name}+${run}@example.com`, { uid } = await getAuth().createUser({ email, password: 'test-password-123' });
  const user = { id: uid, name, email, role, status: 'Active', tenantId: `workspace-${uid}`, ...more };
  await db.doc(`users/${uid}`).set(user);
  return user;
}
const owner = await person('platform', 'SUPER_ADMIN'), admin = await person('admin', 'ADMIN');
const client = await person('client', 'USER', { supportParentId: admin.id }), people = { owner, admin, client };
// The state of a live account today: every older tool saved, AI Sales Agent never mentioned.
await db.doc('settings/platformTools').set({ tools: { 'crm-pipeline': { enabled: true, status: 'Active', accessTier: 'all', maintenanceNotice: '' } }, revision: 1 });

const backend = `
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { initializeFirestore, connectFirestoreEmulator } from 'firebase/firestore';
const app = initializeApp({ apiKey: 'fake-api-key', projectId: '${projectId}', authDomain: 'localhost' });
export const auth = getAuth(app), primaryAuth = auth; connectAuthEmulator(auth, 'http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}', { disableWarnings: true });
export const db = initializeFirestore(app, {}), primaryDb = db; connectFirestoreEmulator(db, '${firestoreHost}', ${firestorePort});
export const storage = {}, functions = {}, firebaseConfig = { projectId: '${projectId}' };
export const backendError = error => error.message; export const callBackend = async () => ({});
`;
const entry = `
import React from 'react'; import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux'; import { store } from '/src/store/index.ts';
import { MemoryRouter } from 'react-router-dom'; import { signInWithEmailAndPassword } from 'firebase/auth';
import '/src/index.css'; import { auth } from '/src/backend/firebase.ts';
import { AdminTools } from '/src/pages/admin/AdminTools.tsx'; import { useHiddenTools } from '/src/backend/optInTools.ts'; import { PlatformToolBoundary } from '/src/backend/platformTools.tsx';
const people = ${JSON.stringify(people)}, who = people[location.pathname.slice(1)];
await signInWithEmailAndPassword(auth, who.email, 'test-password-123');
const real = store.getState(), state = { ...real, auth: { ...real.auth, user: who, role: who.role, tenant: { id: who.tenantId } } };
store.getState = () => state;
const Menu = () => React.createElement('nav', null, useHiddenTools().includes('ai-sales-agent') ? 'menu without it' : 'menu with AI Sales Agent');
const Client = () => React.createElement(React.Fragment, null, React.createElement(Menu), React.createElement(PlatformToolBoundary, null, React.createElement('main', null, 'the call page')));
createRoot(document.getElementById('root')).render(React.createElement(Provider, { store }, React.createElement(MemoryRouter, { initialEntries: ['/dashboard/ai-sales-agent'] }, React.createElement(who.role === 'USER' ? Client : AdminTools))));
`;
const server = await createServer({
  configFile: false, cacheDir: 'node_modules/.vite-sales-switch-test', logLevel: 'error', appType: 'custom', server: { host: '127.0.0.1', port: 0 },
  optimizeDeps: { entries: [], include: ['react', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-router-dom', 'react-redux', '@reduxjs/toolkit', 'lucide-react', 'i18next', 'react-i18next', 'firebase/app', 'firebase/auth', 'firebase/firestore', 'firebase/storage', 'firebase/functions', 'framer-motion'] },
  plugins: [react(), {
    name: 'sales-switch-fixture', enforce: 'pre',
    resolveId: id => id === '/@switch-entry' ? id : undefined,
    load(id) { if (id === '/@switch-entry') return entry; if (id.replaceAll('\\', '/').endsWith('/src/backend/firebase.ts')) return backend; },
    configureServer(vite) {
      return () => vite.middlewares.use(async (req, res) => {
        res.setHeader('content-type', 'text/html');
        res.end(await vite.transformIndexHtml(req.url, '<!doctype html><html><body><div id="root"></div><script type="module" src="/@switch-entry"></script></body></html>'));
      });
    },
  }],
});
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome', args: ['--no-sandbox'] });
const pages = {};
try {
  for (const name of Object.keys(people)) {
    const context = await browser.newContext({ viewport: { width: 1360, height: 900 } }); context.setDefaultTimeout(12000);
    const page = pages[name] = await context.newPage();
    page.on('pageerror', error => console.error(`${name}: ${error.message}`));
    page.on('dialog', dialog => dialog.accept());
    await page.goto(`${origin}/${name}`);
  }
  const card = page => page.locator('[data-tool-id="ai-sales-agent"]'), toggle = page => card(page).getByRole('switch');
  const on = page => page.getByText('menu with AI Sales Agent').waitFor(), off = page => page.getByText('menu without it').waitFor();
  const { owner: platform, admin: agency, client: customer } = pages;

  await card(platform).waitFor(); await agency.locator('[data-tool-id="crm-pipeline"]').waitFor(); await off(customer);
  assert.equal(await toggle(platform).getAttribute('aria-checked'), 'false');
  assert.equal(await platform.locator('[data-tool-id="crm-pipeline"]').getByRole('switch').getAttribute('aria-checked'), 'true');
  assert.equal(await card(agency).count(), 0);
  assert.equal(await customer.getByText('the call page').count(), 0);
  console.log('ok off by default: only the super admin sees the card, and the customer sees nothing');

  await toggle(platform).click(); await card(agency).waitFor();
  assert.equal(await toggle(agency).getAttribute('aria-checked'), 'false'); await off(customer);
  if (process.env.SCREENSHOT_DIR) { await platform.bringToFront(); await card(platform).screenshot({ path: `${process.env.SCREENSHOT_DIR}/tool-card.png` }); }
  console.log('ok the super admin turns it on: the admin now sees the card, and the customer still sees nothing');

  await toggle(agency).click(); await on(customer); await customer.getByText('the call page').waitFor();
  console.log('ok the admin turns it on: the customer gets the tab and the page');

  // The choices made on the tool's own page are kept when this page is saved.
  const saved = path => db.doc(`settings/${path}`).get().then(doc => doc.data().tools['ai-sales-agent'].settings), choose = (path, settings) => db.doc(`settings/${path}`).set({ tools: { 'ai-sales-agent': { settings } } }, { merge: true });
  await choose(`platformTools_admin_${admin.id}`, { accountsDefault: 'on', accounts: { other: false } }); await choose('platformTools', { adminsDefault: 'off', admins: { [admin.id]: true } }); await choose(`platformTools_admin_${owner.id}`, { accounts: { mine: false } });
  await toggle(agency).click(); await off(customer);
  await toggle(agency).click(); await on(customer);
  await toggle(platform).click(); await off(customer); await card(agency).waitFor({ state: 'detached' });
  await toggle(platform).click(); await on(customer);
  assert.deepEqual(await saved(`platformTools_admin_${admin.id}`), { accountsDefault: 'on', accounts: { other: false } });
  assert.deepEqual(await saved('platformTools'), { adminsDefault: 'off', admins: { [admin.id]: true } });
  assert.deepEqual(await saved(`platformTools_admin_${owner.id}`), { accounts: { mine: false } });
  console.log('ok saving this page keeps who was chosen on the tool\'s own page');
  await toggle(platform).click(); await off(customer); await card(agency).waitFor({ state: 'detached' });
  assert.equal(await customer.getByText('the call page').count(), 0);
  console.log('ok either of them can turn it off again');
  console.log('PASS AI Sales Agent switch');
} catch (error) {
  for (const [name, page] of Object.entries(pages)) console.error(`${name}: ${(await page.locator('body').innerText()).slice(0, 300).replaceAll('\n', ' | ')}`);
  throw error;
} finally {
  await browser.close(); await server.close();
}
process.exit(0);
