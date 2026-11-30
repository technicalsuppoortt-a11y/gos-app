// Isolated UI & interaction regression test for Admin Shell, Ask Upklick Drawer v2, Overview & System Health.
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import assert from 'node:assert/strict';

const profile = await mkdtemp(join(tmpdir(), 'gos-admin-overview-'));
const artifacts = process.env.ADMIN_SHOT_DIR ? resolve(process.env.ADMIN_SHOT_DIR) : resolve('artifacts/admin-overview');
await mkdir(artifacts, { recursive: true });

const server = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.vite-admin-overview',
  optimizeDeps: {
    noDiscovery: true,
    include: [
      'react',
      'react/jsx-runtime',
      'react-dom/client',
      'react-dom',
      'react-redux',
      'react-router-dom',
      '@reduxjs/toolkit',
      'framer-motion',
      'sonner',
      'lucide-react',
      'i18next',
      'react-i18next',
      'clsx',
      'tailwind-merge',
    ],
  },
  server: { host: '127.0.0.1', port: 5199 },
  plugins: [
    react(),
    {
      name: 'isolate-admin-overview-firebase',
      enforce: 'pre',
      resolveId(source) {
        if (source === 'firebase/firestore') return '\0mock-firestore';
      },
      load(id) {
        if (id === '\0mock-firestore') {
          return `
            const now = Date.now();
            const day = 86400000;
            const memDocs = new Map();
            export const collection = (_db, ...segments) => ({ kind: 'col', name: segments.join('/') });
            export const doc = (_db, ...segments) => ({ kind: 'doc', col: segments[0], id: segments[segments.length - 1], path: segments.join('/') });
            export const query = (target) => target;
            export const where = () => ({});
            export const orderBy = () => ({});
            export const limit = () => ({});
            export const serverTimestamp = () => new Date().toISOString();
            export const getDoc = async (ref) => ({ exists: () => memDocs.has(ref.path), data: () => memDocs.get(ref.path) });
            export const getDocs = async () => ({ docs: [] });
            export const setDoc = async (ref, value) => {
              memDocs.set(ref.path, value);
              window.__lastFirestoreWrite = { path: ref.path, value };
            };
            export const addDoc = async () => ({ id: 'new' });
            export const updateDoc = async () => {};
            export const deleteDoc = async (ref) => { memDocs.delete(ref.path); };
            export const writeBatch = () => ({ set: () => {}, update: () => {}, delete: () => {}, commit: async () => {} });
            export const runTransaction = async (_db, fn) => fn({ get: async () => ({ exists: () => false, data: () => undefined }), set: () => {}, update: () => {}, delete: () => {} });
            export class Timestamp { constructor(s = 0, n = 0) { this.seconds = s; this.nanoseconds = n; } toDate() { return new Date(this.seconds * 1000); } static now() { return new Timestamp(Math.floor(Date.now() / 1000), 0); } static fromDate(d) { return new Timestamp(Math.floor(d.getTime() / 1000), 0); } }
            export const onSnapshot = (target, onNext) => {
              const cb = typeof onNext === 'function' ? onNext : () => {};
              if (target?.name === 'billingSubscriptions') {
                cb({
                  docs: [
                    { id: 'u-1', data: () => ({ subscriberId: 'u-1', subscriberName: 'شركة المدى', providerId: 'admin-1', status: 'active', startedAt: new Date(now - 20 * day).toISOString(), expiresAt: new Date(now + 4 * day).toISOString(), plan: { name: { en: 'Pro', ar: 'احترافية' }, price: 299, currency: 'USD', billingType: 'monthly' } }) },
                    { id: 'u-2', data: () => ({ subscriberId: 'u-2', subscriberName: 'عيادات النخبة', providerId: 'admin-1', status: 'active', startedAt: new Date(now - 5 * day).toISOString(), expiresAt: new Date(now + 25 * day).toISOString(), plan: { name: { en: 'Growth', ar: 'نمو' }, price: 199, currency: 'USD', billingType: 'monthly' } }) },
                  ],
                });
              } else if (target?.name === 'billingRequests') {
                cb({
                  docs: [
                    { id: 'req-1', data: () => ({ id: 'req-1', status: 'approved', requesterName: 'شركة المدى', createdAt: new Date(now - 14 * 60000).toISOString(), plan: { name: { en: 'Pro Plan', ar: 'خطة احترافية' }, price: 299, currency: 'USD' } }) },
                  ],
                });
              } else if (target?.kind === 'doc' && target?.col === 'billingSubscriptions') {
                cb({ exists: () => true, id: target.id, data: () => ({ id: target.id, subscriberId: target.id, status: 'active', expiresAt: new Date(now + 28 * day).toISOString(), plan: { name: { en: 'Agency Pro', ar: 'احترافية' }, price: 199, currency: 'USD', billingType: 'monthly' } }) });
              } else if (target?.kind === 'doc' && memDocs.has(target.path)) {
                cb({ exists: () => true, id: target.id, data: () => memDocs.get(target.path) });
              } else {
                cb({ docs: [], exists: () => false, data: () => undefined });
              }
              return () => {};
            };
          `;
        }
        const normalized = id.replaceAll('\\', '/');
        if (normalized.endsWith('/src/router/adminPreload.ts')) {
          return `export const preloadAdminRoute = async () => {}; export const warmAdminRoutes = () => {};`;
        }
        if (normalized.endsWith('/src/backend/adminManagement.ts')) {
          return `
            const now = Date.now();
            const day = 86400000;
            const tenants = {
              'ws-1': { name: 'شركة المدى', ownerUid: 'u-1', createdAt: new Date(now - 20 * day).toISOString() },
              'ws-2': { name: 'عيادات النخبة', ownerUid: 'u-2', createdAt: new Date(now - 5 * day).toISOString() },
              'ws-dup-a': { name: 'My platform', ownerUid: 'u-3', createdAt: new Date(now - 9 * day).toISOString() },
              'ws-dup-b': { name: 'My platform', ownerUid: 'u-4', createdAt: new Date(now - 8 * day).toISOString() },
            };
            const users = {
              'u-1': { name: 'أحمد العتيبي', email: 'ahmed@mada.sa', status: 'Active', createdAt: new Date(now - 20 * day).toISOString() },
              'u-2': { name: 'نورة السالم', email: 'noura@elite.sa', status: 'Active', createdAt: new Date(now - 2 * day).toISOString() },
            };
            const records = [
              { id: 'l-1', path: 'tenants/ws-1/leads/l-1', workspaceId: 'ws-1', data: { name: 'أحمد العتيبي', source: 'Meta Ads', stage: 'WON', createdAt: new Date(now - 3 * day).toISOString() } },
              { id: 'l-2', path: 'tenants/ws-1/leads/l-2', workspaceId: 'ws-1', data: { name: 'نورة السالم', source: 'Funnel Opt-in', stage: 'QUALIFIED', createdAt: new Date(now - 6 * day).toISOString() } },
              { id: 'l-3', path: 'tenants/ws-2/leads/l-3', workspaceId: 'ws-2', data: { name: 'خالد الزهراني', source: 'Lead Form', stage: 'NEW', createdAt: new Date(now - 1 * day).toISOString() } },
              { id: 'l-4', path: 'tenants/ws-2/leads/l-4', workspaceId: 'ws-2', data: { name: 'سارة الحربي', source: 'Google Ads', stage: 'CONVERSATION', createdAt: new Date(now - 12 * day).toISOString() } },
              { id: 'c-1', path: 'tenants/ws-1/conversations/c-1', workspaceId: 'ws-1', data: { customerName: 'أحمد العتيبي', lastMessageText: 'هل يمكنني تحديث خطتي الحالية؟', channel: 'whatsapp', status: 'open', updatedAt: new Date(now - 4 * 60000).toISOString() } },
              { id: 'c-2', path: 'tenants/ws-2/conversations/c-2', workspaceId: 'ws-2', data: { customerName: 'نورة السالم', lastMessageText: 'أحتاج إلى مساعدة في ربط النطاق.', channel: 'messenger', status: 'open', updatedAt: new Date(now - 12 * 60000).toISOString() } },
              { id: 'c-3', path: 'tenants/ws-2/conversations/c-3', workspaceId: 'ws-2', data: { customerName: 'خالد الزهراني', lastMessageText: 'ما هي خيارات الاشتراك المتاحة؟', channel: 'webchat', status: 'open', updatedAt: new Date(now - 27 * 60000).toISOString() } },
              { id: 'a-1', path: 'tenants/ws-1/assets/a-1', workspaceId: 'ws-1', data: { name: 'Product Funnel', templateId: 'tpl-1', kind: 'funnel', status: 'Published', createdAt: new Date(now - 4 * day).toISOString() } },
              { id: 'a-2', path: 'tenants/ws-2/assets/a-2', workspaceId: 'ws-2', data: { name: 'Lead Form', templateId: 'tpl-2', kind: 'form', status: 'Published', createdAt: new Date(now - 2 * day).toISOString() } },
              { id: 'ai-1', path: 'tenants/ws-1/aiUsage/ai-1', workspaceId: 'ws-1', data: { model: 'gpt-4o', totalTokens: 48200, createdAt: new Date(now - 1 * day).toISOString() } },
              { id: 'tx-1', path: 'tenants/ws-1/transactions/tx-1', workspaceId: 'ws-1', data: { amount: 490, currency: 'USD', status: 'Completed', createdAt: new Date(now - 3 * day).toISOString() } },
            ];
            export const useAdminManagement = () => ({ records, tenants, users, templates: [], loading: false, error: '', sourceErrors: {}, pendingSources: [] });
            export const saveManagedTemplate = async () => {};
            export const uploadTemplateThumbnail = async () => '';
            export const syncOfficialFunnelTemplatesToFirestore = async () => 0;
            export const deleteManagedTemplate = async () => {};
          `;
        }
        if (normalized.endsWith('/src/backend/adminDashboard.ts')) {
          return `
            export const useDashboardHealth = () => ({
              loading: false,
              error: '',
              data: {
                checkedAt: '2026-11-29T13:24:00.000Z',
                services: [
                  { id: 'firestore', name: 'Cloud Data Sync', kind: 'Infrastructure', status: 'healthy', mode: 'server', latencyMs: 74, detail: 'Server read completed.' },
                  { id: 'functions', name: 'Backend Services', kind: 'Backend', status: 'healthy', mode: 'server', latencyMs: null, detail: 'Authenticated dashboard callable completed.' },
                  { id: 'gos-api', name: 'GOS API', kind: 'Backend gateway', status: 'healthy', mode: 'server', latencyMs: 182, detail: 'Health endpoint responded successfully.' },
                ],
                gateways: [
                  { id: 'stripe', name: 'Stripe', kind: 'Payment gateway', status: 'error', mode: 'sandbox', latencyMs: 135, detail: 'Provider check failed (HTTP 401).' },
                ],
              },
            });
          `;
        }
        if (normalized.endsWith('/src/backend/templateOwnership.ts')) {
          return `
            const templates = [
              { id: 'tpl-1', name: 'Product Landing Page', title_en: 'Product Landing Page', title_ar: 'صفحة هبوط للمنتج', category: 'Funnels', source: 'official', active: true, status: 'Published', updated: '2026-11-28T10:00:00Z', usageCount: 24, tags: [], content: { headline: 'H', steps: [], settings: {} } },
              { id: 'tpl-2', name: 'Lead Capture Form', title_en: 'Lead Capture Form', title_ar: 'نموذج جمع العملاء المحتملين', category: 'Forms', source: 'official', active: true, status: 'Published', updated: '2026-11-27T10:00:00Z', usageCount: 15, tags: [], content: { headline: 'H', steps: [], settings: {} } },
              { id: 'tpl-3', name: 'Follow-up Workflow', title_en: 'Follow-up Workflow', title_ar: 'سير عمل المتابعة', category: 'Automations', source: 'official', active: true, status: 'Published', updated: '2026-11-26T10:00:00Z', usageCount: 9, tags: [], content: { headline: 'H', steps: [], settings: {} } },
            ];
            export const useTemplateLibrary = (scope) => ({ templates: scope === 'general' || scope === 'system' ? templates : [], hidden: [], loading: false, error: '' });
            export const useManagedTemplatePreview = () => ({ loading: false, error: '' });
            export const saveAdminTemplate = async () => {};
            export const deleteAdminTemplate = async () => {};
            export const setGeneralTemplateHidden = async () => {};
            export const duplicateToMyTemplates = async () => 'copy';
          `;
        }
        if (normalized.endsWith('/src/backend/credits.ts')) {
          return `export const useCredits = () => 184;`;
        }
        if (normalized.endsWith('/src/backend/workspace.tsx')) {
          return `import { useState } from 'react'; export const cloudStorage = { getItem: () => null, setItem: async () => {}, removeItem: async () => {} }; export const useEntities = () => []; export const readCloud = (_, f) => f; export const useCloudState = (_, f) => useState(f); export const WorkspaceData = ({ children }) => children;`;
        }
        if (normalized.endsWith('/src/backend/firebase.ts')) {
          return `
            export const firebaseApp = {};
            export const firebaseConfig = {};
            export const setBackendContext = () => {};
            export const auth = { currentUser: { uid: 'admin-1' }, authStateReady: async () => {} };
            export const primaryAuth = { currentUser: { uid: 'admin-1' } };
            export const db = { __mock: true };
            export const primaryDb = { __mock: true };
            export const storage = {};
            export const primaryFunctions = {};
            export const functions = {};
            export const createClientAuthUser = async () => ({ uid: '', email: '' });
            export const provisionTeamMemberAuth = async () => ({ uid: '', email: '' });
            export const backendError = (e) => e?.message || String(e);
            export const callBackend = async (name, data) => {
              window.__lastBackendCall = { name, data };
              if (name === 'billingService' && data?.operation === 'getCreditWeights') {
                return {
                  rules: {
                    copilot_chat: { enabled: true, weight: 2 },
                    copilot_deep_research: { enabled: true, weight: 8 },
                    copilot_image_attachment: { enabled: true, weight: 3 },
                    copilot_document_attachment: { enabled: true, weight: 4 },
                    copilot_video_attachment: { enabled: true, weight: 6 },
                    voice_extract: { enabled: true, weight: 4 },
                  }
                };
              }
              if (name === 'agencyGosUsage') {
                await new Promise(r => setTimeout(r, 180));
                const isDeep = Boolean(data?.payload?.deepResearch);
                const attKind = data?.payload?.attachmentKind;
                const attWeight = attKind === 'image' ? 3 : attKind === 'document' ? 4 : attKind === 'video' ? 6 : attKind === 'audio' ? 4 : 0;
                const deducted = (isDeep ? 8 : 2) + attWeight;
                return {
                  text: [
                    'إليك تقرير أداء شامل لآخر 30 يومًا:',
                    '',
                    '1. **إجمالي العملاء**: 4 حسابات (2 حساب نشط).',
                    '2. **الاشتراكات النشطة**: 2، مع واحدة ستنتهي خلال 7 أيام.',
                    '3. **الإيرادات الشهرية المتكررة (MRR)**: 498 دولار، بينما الإيرادات المسجلة بلغت 490 دولار.',
                    '4. **مصادر العملاء المحتملين**:',
                    '- الإعلانات المدفوعة: 2 (50%)',
                    '- الصفحات المقصودة: 1 (25%)',
                    '- النماذج: 1 (25%)',
                    '5. **صحة النظام**:',
                    '- مزامنة بيانات السحابة: صحية',
                    '- خدمات الخلفية: صحية',
                    '- GOS API: صحية',
                    '- Stripe: هناك خطأ.',
                    '',
                    '### نصائح عملية:',
                    '- **التركيز على تحسين التحويلات** من العملاء المحتملين إلى العملاء الفعليين.',
                    '- **مراقبة الاشتراكات القريبة من الانتهاء** لضمان عدم فقدان الإيرادات المتكررة.',
                    '- **إصلاح خطأ Stripe** لتحسين نظام الدفع وضمان تجربة سلسة للعملاء.',
                  ].join('\\n'),
                  creditsDeducted: deducted,
                  remainingCredits: 184 - deducted,
                };
              }
              return {};
            };
            export const sendOfficialPasswordResetEmail = async () => true;
          `;
        }
        if (normalized.endsWith('/src/backend/session.tsx')) {
          return `
            export class SessionError extends Error {}
            export const sessionErrorMessage = () => '';
            export const consumeAuthNotice = () => null;
            export const forceSignOut = async () => {};
            export const PHOENIX_HANDOFF_TOKEN_KEY = 'gos.phoenix.handoff_token';
            export const isPhoenixHandoffPending = () => false;
            export const beginActivation = () => {};
            export const endActivation = async () => {};
            export const resolveSession = async () => ({});
            export const login = async () => ({});
            export const logoutFirebase = async () => {};
            export const completeCustomerFirstLoginPasswordChange = async () => ({});
            export const FirebaseSession = ({ children }) => children;
          `;
        }
        if (normalized.endsWith('/src/backend/adminUsers.ts')) {
          return `export const useAdminUsers = () => ({ invites: [], loading: false, error: '' }); export const manageAccount = async () => ({}); export const activationUrl = () => ''; export const getActivationLink = async () => '';`;
        }
        if (normalized.endsWith('/src/pages/commerce/repository.ts')) {
          return `export const useProducts = () => [];`;
        }
        if (normalized.endsWith('/src/pages/settings/useModuleAccess.ts')) {
          return `export const useModuleAccess = () => () => true; export const moduleForPath = (p) => p;`;
        }
      },
    },
    {
      name: 'admin-overview-harness',
      configureServer(vite) {
        vite.middlewares.use('/__admin-overview', async (_req, res) => {
          res.setHeader('Content-Type', 'text/html');
          res.end(
            await vite.transformIndexHtml(
              '/__admin-overview',
              `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">
                import React from 'react';
                import { createRoot } from 'react-dom/client';
                import { Provider } from 'react-redux';
                import { createMemoryRouter, RouterProvider, Navigate } from 'react-router-dom';
                import { store } from '/src/store/index.ts';
                import { loginSuccess } from '/src/store/slices/authSlice.ts';
                import { setLanguage, toggleTheme } from '/src/store/slices/uiSlice.ts';
                import i18n from '/src/i18n/i18n.ts';
                import { AdminLayout } from '/src/components/layout/AdminLayout.tsx';
                import { AdminDashboard } from '/src/pages/admin/AdminDashboard.tsx';
                import { CurrencyProvider } from '/src/context/CurrencyContext.tsx';
                import { ThemeProvider } from '/src/context/ThemeProvider.tsx';
                import { Toaster } from 'sonner';
                import '/src/index.css';
                import '/src/layout-shell.css';
                import '/src/global-controls.css';
                import '/src/theme-surfaces.css';
                import '/src/light-contrast.css';
                import '/src/module-updates.css';
                import '/src/i18n/rtl.css';

                localStorage.clear();
                store.dispatch(loginSuccess({
                  user: { id: 'admin-1', name: 'Admin', email: 'admin@upklick.app' },
                  role: 'ADMIN',
                  tenant: { id: 'ws-1', name: 'Main Workspace' },
                  token: 'admin-token',
                }));
                store.dispatch(setLanguage('en'));
                await i18n.changeLanguage('en');

                const StubPage = ({ name }) => React.createElement('div', { className: 'adm-workspace', style: { padding: 16 } }, React.createElement('h1', null, name));
                const router = createMemoryRouter([
                  {
                    path: '/admin',
                    element: React.createElement(AdminLayout),
                    children: [
                      { index: true, element: React.createElement(Navigate, { to: '/admin/dashboard', replace: true }) },
                      { path: 'dashboard', element: React.createElement(AdminDashboard) },
                      { path: 'tools', element: React.createElement(StubPage, { name: 'All Tools' }) },
                      { path: 'users', element: React.createElement(StubPage, { name: 'Sub Accounts' }) },
                      { path: 'conversations', element: React.createElement(StubPage, { name: 'Conversations' }) },
                      { path: 'plans', element: React.createElement(StubPage, { name: 'Plans' }) },
                      { path: 'templates', element: React.createElement(StubPage, { name: 'Templates' }) },
                      { path: 'analytics', element: React.createElement(StubPage, { name: 'Analytics' }) },
                      { path: 'payments-gateways', element: React.createElement(StubPage, { name: 'Payment Gateways' }) },
                    ],
                  },
                ], { initialEntries: ['/admin/dashboard'] });

                window.__setLang = async (lang) => { store.dispatch(setLanguage(lang)); await i18n.changeLanguage(lang); };
                window.__toggleDark = () => store.dispatch(toggleTheme());
                window.__navigate = (p) => router.navigate(p);

                createRoot(document.getElementById('root')).render(
                  React.createElement(Provider, { store },
                    React.createElement(CurrencyProvider, null,
                      React.createElement(ThemeProvider, null,
                        React.createElement(RouterProvider, { router }),
                        React.createElement(Toaster)
                      )
                    )
                  )
                );
              </script></body></html>`,
            ),
          );
        });
      },
    },
  ],
});

await server.listen();
const browser = spawn(
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=9355', `--user-data-dir=${profile}`, 'about:blank'],
  { windowsHide: true, stdio: 'ignore' },
);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;

try {
  let tabs;
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      tabs = await (await fetch('http://127.0.0.1:9355/json', { signal: AbortSignal.timeout(1000) })).json();
      if (tabs?.length) break;
    } catch {
      await pause(120);
    }
  }
  assert.ok(tabs?.length, 'Headless Edge must start');
  socket = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });

  const requests = new Map();
  const errors = [];
  let counter = 0;
  socket.addEventListener('message', event => {
    const data = JSON.parse(event.data);
    if (data.id) {
      const req = requests.get(data.id);
      if (!req) return;
      clearTimeout(req.timer);
      requests.delete(data.id);
      data.error ? req.reject(data.error) : req.resolve(data.result);
    } else if (data.method === 'Runtime.exceptionThrown') {
      errors.push(data.params.exceptionDetails.exception?.description || data.params.exceptionDetails.text);
    } else if (data.method === 'Runtime.consoleAPICalled' && data.params.type === 'error') {
      errors.push(data.params.args.map(v => v.value ?? v.description).join(' '));
    }
  });

  const cdp = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++counter;
      const timer = setTimeout(() => {
        requests.delete(id);
        reject(new Error('Browser command timed out: ' + method));
      }, 15000);
      requests.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });

  async function evaluate(expression) {
    const result = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    }
    return result.result.value;
  }

  async function wait(expression) {
    for (let attempt = 0; attempt < 200; attempt++) {
      if (errors.length > 0) throw new Error('Browser error: ' + JSON.stringify(errors));
      if (await evaluate(expression)) return;
      await pause(100);
    }
    const diag = await evaluate(`({ href: location.href, html: document.body?.innerHTML?.slice(0, 400) })`).catch(() => ({}));
    throw new Error('Timed out: ' + expression + ' | errors=' + JSON.stringify(errors) + ' | diag=' + JSON.stringify(diag));
  }

  const screenshot = async name => {
    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(artifacts, `${name}.png`), Buffer.from(shot.data, 'base64'));
  };

  await cdp('Runtime.enable');
  await cdp('Page.enable');
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url: 'http://127.0.0.1:5199/__admin-overview' });

  await wait('!!document.querySelector(".adm-unified-shell") && !!document.querySelector(".adm-ov-kpis")');
  await pause(350);

  // 1. Verify Compact English Desktop Overview + Proportions
  const enState = await evaluate(`({
    kpis: document.querySelectorAll('.adm-ov-kpi').length,
    kpiFontSize: parseFloat(getComputedStyle(document.querySelector('.adm-ov-kpi-value')).fontSize),
    titleFontSize: parseFloat(getComputedStyle(document.querySelector('.adm-ov-title-row h1')).fontSize),
    lineHeightPx: document.querySelector('.adm-ov-line-svg').getBoundingClientRect().height,
    askBtn: document.querySelector('.adm-ask-upklick-btn')?.textContent?.trim(),
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  })`);
  assert.equal(enState.kpis, 4, 'Must render 4 deduplicated KPI cards');
  assert.ok(enState.kpiFontSize <= 22, `KPI value font size should be compact (<=22px), got ${enState.kpiFontSize}`);
  assert.ok(enState.titleFontSize <= 21, `Page heading font size should be compact (<=21px), got ${enState.titleFontSize}`);
  assert.ok(enState.lineHeightPx <= 175, `Line chart height should be compact (<=175px), got ${enState.lineHeightPx}`);
  assert.equal(enState.askBtn, 'Ask Upklick');
  assert.ok(enState.scrollWidth <= enState.innerWidth + 1, 'No horizontal overflow on English desktop');
  await screenshot('01-admin-overview-en-light');

  // 2. Switch to Arabic RTL + Open Ask Upklick Drawer
  await evaluate(`window.__setLang('ar')`);
  await pause(250);
  await evaluate(`document.querySelector('.adm-ask-upklick-btn').click()`);
  await wait('!!document.querySelector(".auk-drawer")');
  await pause(200);

  const drawerWidth = await evaluate(`document.querySelector('.auk-drawer').getBoundingClientRect().width`);
  assert.ok(drawerWidth <= 364, `Drawer width must be compact (<=364px), got ${drawerWidth}`);
  await screenshot('02-admin-overview-ar-drawer-welcome');

  // 3. Test Custom Searchable Scope Dropdown + Focus Hygiene
  await evaluate(`document.querySelector('.auk-scope-trigger').click()`);
  await wait('!!document.querySelector(".auk-scope-popover")');
  await pause(150);
  const scopeOptionsInfo = await evaluate(`({
    count: document.querySelectorAll('.auk-scope-option').length,
    dupHints: Array.from(document.querySelectorAll('.auk-scope-opt-hint')).map(n => n.textContent.trim()).filter(Boolean),
  })`);
  assert.equal(scopeOptionsInfo.count, 6, 'Should render 2 global options + 4 client workspaces');
  assert.ok(scopeOptionsInfo.dupHints.some(h => h.startsWith('#')), 'Duplicate client names must show disambiguating #code');
  await screenshot('03-admin-scope-dropdown-ar');

  // Focusing composer input must auto-close scope dropdown AND have zero inner outline
  await evaluate(`document.querySelector('.auk-input-form input').focus()`);
  await pause(120);
  const focusHygiene = await evaluate(`({
    popoverStillOpen: !!document.querySelector('.auk-scope-popover'),
    inputOutlineStyle: getComputedStyle(document.querySelector('.auk-input-form input')).outlineStyle,
  })`);
  assert.equal(focusHygiene.popoverStillOpen, false, 'Focusing chat input must close open scope dropdown');
  assert.equal(focusHygiene.inputOutlineStyle, 'none', 'Inner input must not render rectangular focus outline');

  // 4. Attach a Document + Select 30-day Deep Report -> Verify Differentiated Credits (8 + 4 = 12 credits!)
  await evaluate(`(() => {
    const input = document.querySelector('.auk-footer input[type="file"]');
    const dt = new DataTransfer();
    dt.items.add(new File(['month,revenue\\nNov,490'], 'q4-metrics.csv', { type: 'text/csv' }));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await wait('!!document.querySelector(".auk-composer-attachment")');
  const attBadgeText = await evaluate(`document.querySelector('.auk-composer-att-cost')?.textContent?.trim() || ''`);
  assert.ok(attBadgeText.includes('+4'), `Document attachment must show +4 credit weight, got: ${attBadgeText}`);

  // Select 30-day report preset with attached document -> Total cost should be 8 + 4 = 12 credits
  await evaluate(`document.querySelectorAll('.auk-prompt-card')[3].click()`);
  await wait('!!document.querySelector(".auk-task-preview")');
  const previewText = await evaluate(`document.querySelector('.auk-task-preview')?.textContent || ''`);
  assert.ok(previewText.includes('12'), `Combined Deep Report (8) + Document (+4) must equal 12 credits, got: ${previewText}`);
  await screenshot('04-admin-paid-preview-differentiated-ar');

  // Confirm & verify AI Thinking Shimmer appears first, then Executive Structured Response
  await evaluate(`document.querySelector('.auk-confirm-btn').click()`);
  await wait('!!document.querySelector(".auk-thinking-card")');
  await wait('!!document.querySelector(".auk-exec-response") && document.querySelector(".auk-exec-response").getAttribute("data-streaming") === "false"');
  await pause(150);

  const execState = await evaluate(`({
    rawText: document.querySelector('.auk-exec-response')?.textContent || '',
    numCards: document.querySelectorAll('.auk-exec-num-card').length,
    statusPills: document.querySelectorAll('.auk-exec-status').length,
    hasTakeawaysCard: !!document.querySelector('.auk-takeaways-card'),
    creditBadge: document.querySelector('.auk-credit-deducted-badge')?.textContent?.trim() || '',
    timestamps: document.querySelectorAll('.auk-msg-timestamp').length,
    payloadAttKind: window.__lastBackendCall?.data?.payload?.attachmentKind,
  })`);
  assert.ok(!execState.rawText.includes('**') && !execState.rawText.includes('###'), 'Executive response must strip all raw Markdown ** and ###');
  assert.equal(execState.numCards, 5, 'Must render 5 structured numbered metric cards');
  assert.ok(execState.statusPills >= 4, 'Must render semantic status badges for system health sub-items');
  assert.equal(execState.hasTakeawaysCard, true, 'Must render highlighted actionable recommendations card');
  assert.ok(execState.creditBadge.includes('-12') && execState.creditBadge.includes('172'), `Deducted credit badge must show -12 and 172 remaining, got: ${execState.creditBadge}`);
  assert.ok(execState.timestamps >= 2, 'Must show both Sent and Received timestamps');
  assert.equal(execState.payloadAttKind, 'document', 'Backend payload must include attachmentKind="document"');

  // Rate response Helpful (ThumbsUp) & verify active state + Firestore persistence
  await evaluate(`document.querySelector('.auk-msg-actions button').click()`);
  await pause(100);
  const ratedUp = await evaluate(`document.querySelector('.auk-msg-actions button').classList.contains('is-rated-up')`);
  assert.equal(ratedUp, true, 'ThumbsUp rating button must highlight immediately');
  assert.ok(await evaluate(`!!window.__lastFirestoreWrite`), 'Thread & rating must persist to Firestore workspaceState');
  await screenshot('05-admin-executive-response-ar');

  // 5. Start New Chat -> Open Previous Chats -> Filter by Helpful & Reopen without re-streaming
  await evaluate(`document.querySelector('.auk-header-actions button[aria-label]').click()`);
  await pause(150);
  assert.equal(await evaluate(`document.querySelectorAll('.auk-prompt-card').length`), 4, 'New chat must reset to welcome prompts');

  await evaluate(`document.querySelectorAll('.auk-header-actions .auk-icon-btn')[1].click()`);
  await wait('!!document.querySelector(".auk-history-view")');
  await evaluate(`document.querySelectorAll('.auk-hist-chip')[3].click()`); // 'Helpful' filter tab
  await pause(120);
  assert.equal(await evaluate(`document.querySelectorAll('.auk-thread-card').length`), 1, 'Helpful filter must match rated thread');
  await screenshot('06-admin-previous-chats-ar');

  // Reopen saved thread and assert it renders immediately with data-streaming="false" (no re-animation)
  await evaluate(`document.querySelector('.auk-thread-open-btn').click()`);
  await wait('!!document.querySelector(".auk-exec-response")');
  const reopenedStreaming = await evaluate(`document.querySelector('.auk-exec-response').getAttribute('data-streaming')`);
  assert.equal(reopenedStreaming, 'false', 'Reopened previous chat must render immediately without re-animating');

  // 6. Close drawer -> Verify Dutch (nl), German (de) Dark Mode & Mobile Arabic Dark
  await evaluate(`document.querySelector('.auk-header-actions button:last-child').click()`);
  await pause(150);
  await evaluate(`window.__setLang('nl')`);
  await pause(200);
  assert.equal(await evaluate(`document.querySelector('.adm-ask-upklick-btn')?.textContent?.trim()`), 'Vraag Upklick');

  await evaluate(`window.__setLang('de'); window.__toggleDark();`);
  await pause(250);
  assert.equal(await evaluate(`document.querySelector('.adm-ask-upklick-btn')?.textContent?.trim()`), 'Upklick fragen');
  await screenshot('07-admin-overview-de-dark');

  await evaluate(`window.__setLang('ar')`);
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await pause(250);
  assert.ok(await evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Mobile Arabic overview must have zero horizontal overflow');
  await screenshot('08-admin-overview-mobile-ar-dark');

  assert.deepEqual(errors, [], `No browser console or runtime errors allowed, got: ${errors.join(' | ')}`);
  console.log('PASS Admin Compact Overview & Ask Upklick v2 (Scope Dropdown, Focus Hygiene, Differentiated Credits, Attachments, Streaming, Executive UI, Ratings, History) across en/ar/nl/de, Light/Dark & Mobile.');
} finally {
  socket?.close();
  browser.kill();
  await server.close();
  await pause(400);
  assert.equal(dirname(resolve(profile)), resolve(tmpdir()));
  await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }).catch(() => {});
}
