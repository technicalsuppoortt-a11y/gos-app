import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function harness(serverOnly = true, resources = ['transactions'], dashboard = false) {
  let state, effect, authChanged;
  const timers = new Map();
  let timerId = 0, publications = 0;
  const listeners = new Map();
  const auth = { user: { id: 'admin' }, role: 'ADMIN', impersonation: null };
  const stubs = {
    react: { useState: initial => { state ??= initial; return [state, next => { publications++; state = typeof next === 'function' ? next(state) : next; }]; }, useEffect: callback => { effect = callback; } },
    'react-redux': { useSelector: read => read({ auth }) },
    'firebase/auth': { onAuthStateChanged: (_, callback) => { authChanged = callback; return () => {}; } },
    'firebase/firestore': {
      collection: (_, ...path) => ({ path: path.join('/') }), query: value => value, where: () => ({}),
      onSnapshot: (target, options, next, error) => { listeners.set(target.path, { next, error, options }); return () => listeners.delete(target.path); },
    },
    './firebase': { primaryAuth: {}, primaryDb: {}, backendError: error => error.message },
    './firestoreCodec': { decodeFirestoreValue: value => value },
    '../router/platformAccess': { isPlatformTeamRole: role => ['SUPER_ADMIN', 'PLATFORM_SUPPORT', 'PLATFORM_FINANCE'].includes(role) },
  };
  const exports = {};
  const source = fs.readFileSync(new URL('../src/backend/adminManagement.ts', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { exports, require: name => stubs[name] ?? {},
    setTimeout: fn => { timers.set(++timerId, fn); return timerId; },
    clearTimeout: id => timers.delete(id),
  });
  const render = reload => exports.useAdminManagement(resources, false, serverOnly, reload ?? 0, true, dashboard);
  render(); const cleanup = effect(); authChanged({ uid: 'admin' });
  const emit = (path, docs, fromCache = false) => listeners.get(path).next({ metadata: { fromCache }, docs: docs.map(([id, data]) => ({ id, ref: { path: `${path}/${id}` }, data: () => data })) });
  const flush = () => { const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()); };
  return { render, emit, listeners, cleanup, flush, publications: () => publications, authChanged: account => authChanged(account) };
}

test('dashboard coalesces collection updates and reuses cached records during refresh', () => {
  const h = harness(false, ['transactions'], true);
  const before = h.publications();
  h.emit('users', []);
  h.emit('tenants', [['workspace', { name: 'Workspace' }]]);
  h.emit('tenants/workspace/transactions', [['real', { amount: 42 }]]);
  assert.equal(h.publications(), before, 'No per-collection React publications');
  h.flush();
  assert.equal(h.publications(), before + 1);
  assert.equal(h.render().loading, false);
  assert.equal(h.render(1).records[0].id, 'real', 'Refresh immediately reads the scoped cache');
  h.emit('tenants/workspace/transactions', [['updated', { amount: 84 }]]);
  h.authChanged(null);
  h.flush();
  assert.equal(h.render().records.length, 0, 'Queued updates cannot restore data after logout');
  h.cleanup();
});

test('chart motion handles interrupted updates, bucket count changes and reduced motion', () => {
  let state, effect, ref, now = 0, nextFrame = 0;
  const frames = new Map();
  const preference = { matches: false, addEventListener() {}, removeEventListener() {} };
  const react = {
    useMemo: fn => fn(),
    useState: initial => { state ??= initial(); return [state, value => { state = value; }]; },
    useRef: initial => { ref ??= { current: initial }; return ref; },
    useEffect: fn => { effect = fn; },
  };
  const exports = {};
  const source = fs.readFileSync(new URL('../src/pages/admin/useOverviewChartMotion.ts', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, {
    exports, require: () => react, window: { matchMedia: () => preference }, performance: { now: () => now },
    requestAnimationFrame: fn => { frames.set(++nextFrame, fn); return nextFrame; },
    cancelAnimationFrame: id => frames.delete(id),
  });
  const render = points => exports.useOverviewChartMotion(points, 158);
  const advance = time => { now = time; const pending = [...frames.values()]; frames.clear(); pending.forEach(fn => fn(time)); };
  const first = [{ x: 42, y: 100 }, { x: 600, y: 30 }];
  render(first);
  const cleanup = effect();
  advance(160);
  assert.ok(state[1].y > 30 && state[1].y < 158);
  const interruptedY = state[1].y;
  cleanup();
  const next = [{ x: 42, y: 120 }, { x: 300, y: 80 }, { x: 600, y: 50 }];
  render(next);
  const stop = effect();
  advance(160);
  assert.equal(state.length, 3);
  assert.equal(state[2].y, interruptedY, 'An interrupted animation starts from its visible position');
  advance(480);
  assert.equal(state[2].y, 50);
  stop();
  preference.matches = true;
  render(first);
  effect();
  assert.equal(state[1].y, 30);
  assert.equal(frames.size, 0, 'Reduced motion applies final geometry without animation frames');
});
test('server-only dashboard ignores cached records and waits for every authoritative source', () => {
  const h = harness();
  h.emit('users', [], false);
  h.emit('tenants', [['workspace', { name: 'Workspace' }]], false);
  assert.equal(h.listeners.get('tenants/workspace/transactions').options.includeMetadataChanges, true);
  h.emit('tenants/workspace/transactions', [['cached-demo', { amount: 99999 }]], true);
  assert.equal(h.render().loading, true); assert.equal(h.render().records.length, 0);
  h.emit('tenants/workspace/transactions', [['real', { amount: 42 }]], false);
  assert.equal(h.render().loading, false); assert.equal(h.render().records[0].id, 'real');
  h.emit('tenants/workspace/transactions', [['cached-demo', { amount: 99999 }]], true);
  assert.equal(h.render().loading, true); assert.equal(h.render().records[0].id, 'real');
  h.emit('tenants/workspace/transactions', [], false);
  assert.equal(h.render().loading, false); assert.equal(h.render().records.length, 0);
  h.cleanup(); assert.equal(h.listeners.size, 0);
});
test('errors, refresh and logout cannot retain a successful dashboard state', () => {
  const h = harness();
  h.emit('users', []); h.emit('tenants', [['workspace', {}]]);
  const oldListener = h.listeners.get('tenants/workspace/transactions');
  oldListener.error(Error('Permission denied'));
  assert.match(h.render().error, /Permission denied/);
  assert.equal(h.render(1).loading, true); assert.equal(h.render(1).records.length, 0);
  h.authChanged(null);
  oldListener.next({ metadata: { fromCache: false }, docs: [] });
  assert.match(h.render().error, /Waiting for the administrator session/);
  h.cleanup();
});
test('existing non-dashboard consumers retain their cache behavior', () => {
  const h = harness(false);
  h.emit('users', [], true); h.emit('tenants', [], true);
  assert.equal(h.render().loading, false);
  h.cleanup();
});
test('a restricted log collection settles independently and preserves accessible records', () => {
  const h = harness(false, ['conversations', 'handoffLogs', 'aiUsage']);
  h.emit('users', []); h.emit('tenants', [['workspace', {}]]);
  h.listeners.get('tenants/workspace/handoffLogs').error(Error('Permission denied'));
  assert.equal(h.render().loading, true, 'Other sources must still finish');
  h.emit('tenants/workspace/conversations', [['thread', { name: 'Accessible thread' }]]);
  h.emit('tenants/workspace/aiUsage', []);
  assert.equal(h.render().loading, false); assert.equal(h.render().error, '');
  assert.equal(h.render().records[0].id, 'thread');
  assert.match(h.render().sourceErrors['workspace/handoffLogs'], /Permission denied/);
  h.cleanup();
});
test('restricted user attribution does not strand the loading state', () => {
  const h = harness(false);
  h.listeners.get('users').error(Error('User attribution unavailable'));
  h.emit('tenants', []);
  assert.equal(h.render().loading, false);
  assert.equal(h.render().error, '');
  assert.match(h.render().sourceErrors.users, /unavailable/);
  h.cleanup();
});
test('the main dashboard route directly loads the live component, outside the demo repository', () => {
  const router = fs.readFileSync(new URL('../src/router/index.tsx', import.meta.url), 'utf8');
  assert.match(router, /path: 'dashboard', element: <Suspended><AdminDashboard\s*\/>/);
  const dashboard = fs.readFileSync(new URL('../src/pages/admin/AdminLiveDashboard.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(dashboard, /readRows|saveRows|localStorage|sessionStorage|useOnboarding|Demo workspace|100% Operational/);
});
