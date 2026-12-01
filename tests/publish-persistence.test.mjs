import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

function load(file, imports = {}) {
  const source = fs.readFileSync(new URL(file, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 } }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(name => imports[name] ?? {}, exports);
  return exports;
}
const { applyAssetPublication } = load('../src/backend/assetPublication.ts');
const asset = { id: 'form-1', kind: 'website', formAsset: true, document: { funnel: { status: 'Draft' }, pages: [{ id: 'home', status: 'Draft', sections: [] }] } };
const release = { url: 'https://example.com/live', draftChanged: false };

function hosting({ flushError, backendError, changeScope } = {}) {
  let scope = 'tenant-a';
  const calls = [], reflected = [];
  const mod = load('../src/backend/hosting.ts', {
    '../store': { store: { getState: () => ({ auth: { tenant: { id: scope } } }) } },
    '../pages/asset-model': { readWorkspace: () => ({ assets: [asset] }) },
    './workspace': { flushAssetWrites: async () => { calls.push('flush'); if (flushError) throw flushError; }, reflectAssetPublication: (...args) => reflected.push(args) },
    './firebase': { callBackend: async (name, input) => { calls.push([name, input]); if (backendError) throw backendError; if (changeScope) scope = 'tenant-b'; return release; } },
  });
  return { ...mod, calls, reflected };
}

test('failed draft persistence stops publishing without returning a fallback URL', async () => {
  const h = hosting({ flushError: new Error('Save failed') });
  await assert.rejects(h.publishWorkspaceAsset(asset.id), /Save failed/);
  assert.deepEqual(h.calls, ['flush']);
  assert.equal(h.reflected.length, 0);
});

test('backend publication failures propagate without a success URL or live state', async () => {
  const h = hosting({ backendError: new Error('Permission denied') });
  await assert.rejects(h.publishWorkspaceAsset(asset.id), /Permission denied/);
  assert.equal(h.reflected.length, 0);
});

test('a committed release is reflected immediately after the backend confirms it', async () => {
  const h = hosting();
  assert.deepEqual(await h.publishWorkspaceAsset(asset.id), release);
  assert.deepEqual(h.calls, ['flush', ['publishAsset', { assetId: asset.id }]]);
  assert.deepEqual(h.reflected, [[asset, release]]);
});

test('publication cannot update another workspace after an account switch', async () => {
  const h = hosting({ changeScope: true });
  await h.publishWorkspaceAsset(asset.id);
  assert.equal(h.reflected.length, 0);
});

test('Forms and Funnels receive Published status at both document and page levels', () => {
  for (const kind of ['website', 'funnel']) {
    const draft = { ...structuredClone(asset), kind };
    const next = applyAssetPublication(draft, draft, release);
    assert.equal(next.document.funnel.status, 'Published');
    assert.equal(next.document.pages[0].status, 'Published');
    assert.equal(next.publishedUrl, release.url);
    assert.equal(draft.document.funnel.status, 'Draft');
  }
});

test('newer local or server edits remain drafts while retaining the deployed URL', () => {
  const newer = structuredClone(asset);
  newer.document.pages[0].sections.push({ id: 'new-edit' });
  assert.equal(applyAssetPublication(newer, asset, release).document.funnel.status, 'Draft');
  assert.equal(applyAssetPublication(asset, asset, { ...release, draftChanged: true }).document.funnel.status, 'Draft');
  assert.equal(applyAssetPublication(newer, asset, release).publishedUrl, release.url);
});

test('survey installation adds three Firebase catalog records without replacing existing templates', async () => {
  const rows = new Map([['unrelated-template', { name: 'Keep me' }]]);
  const definitions = JSON.parse(fs.readFileSync(new URL('../src/backend/survey-template-data.json', import.meta.url), 'utf8'));
  let role = 'SUPER_ADMIN';
  const { syncSurveyTemplates } = load('../src/backend/surveyTemplates.ts', {
    'firebase/firestore': { doc: (_db, _collection, id) => id, serverTimestamp: () => 'server-time', runTransaction: async (_db, run) => run({ get: async id => ({ exists: () => rows.has(id) }), set: (id, value) => rows.set(id, value) }) },
    './firebase': { primaryAuth: { currentUser: { uid: 'super-admin' } }, primaryDb: {} },
    '../store': { store: { getState: () => ({ auth: { role } }) } },
    './firestoreCodec': { encodeFirestoreValue: value => value },
    '../pages/page-templates': { createPageAsset: (_kind, _name, page) => ({ document: { funnel: { status: 'Draft' }, pages: [{ sections: [{ content: { customFields: JSON.stringify(page.fields) } }] }] } }) },
    '../pages/system-template-validation': { validateSystemTemplate: () => [] },
    './survey-template-data.json': definitions,
  });
  assert.equal(await syncSurveyTemplates(), 3);
  assert.equal(rows.size, 4);
  const id = definitions[0].id;
  rows.set(id, { ...rows.get(id), name: 'Edited by Super Admin', active: false, status: 'Draft' });
  assert.equal(await syncSurveyTemplates(), 0);
  assert.equal(rows.get(id).name, 'Edited by Super Admin');
  assert.equal(rows.get(id).active, false);
  assert.equal(rows.get('unrelated-template').name, 'Keep me');
  role = 'ADMIN';
  await assert.rejects(syncSurveyTemplates(), /Super Admin/);
});
