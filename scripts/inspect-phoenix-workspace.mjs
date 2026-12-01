import { createRequire } from 'node:module';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const email = process.argv[2]?.trim().toLowerCase();
if (!email || !email.includes('@')) throw new Error('Usage: node scripts/inspect-phoenix-workspace.mjs EMAIL');
const localCli = fileURLToPath(new URL('../node_modules/.cache/firebase-deploy-cli/node_modules/firebase-tools/package.json', import.meta.url));
const cli = createRequire(existsSync(localCli) ? localCli : path.join(process.env.APPDATA, 'npm/node_modules/firebase-tools/package.json'));
const { getGlobalDefaultAccount, getAccessToken } = cli('./lib/auth.js');
const account = getGlobalDefaultAccount();
if (!account) throw new Error('Firebase CLI sign-in is required.');
const access = account.tokens.access_token && account.tokens.expires_at > Date.now() + 60000
  ? account.tokens : await getAccessToken(account.tokens.refresh_token, account.tokens.scopes ?? ['https://www.googleapis.com/auth/cloud-platform']);
async function read(url, body) {
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${access.access_token}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30000),
  });
  const data = await response.json();
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Inspection HTTP ${response.status}: ${data.error?.message}`);
  return data;
}
const fields = ['tenantId', 'gosUid', 'phoenixUid', 'ownerId', 'ownerUid', 'role', 'active', 'status', 'sourceUid', 'revision', 'sourceProject'];
const base = 'https://firestore.googleapis.com/v1/projects/gos-app-3c7fb/databases/(default)/documents';
async function document(path) {
  const data = await read(`${base}/${path}?${fields.map(field => `mask.fieldPaths=${field}`).join('&')}`);
  const result = data ? Object.fromEntries(Object.entries(data.fields ?? {}).map(([key, value]) => [key, value.stringValue ?? value.booleanValue ?? value.integerValue ?? null])) : null;
  console.log(JSON.stringify({ path, fields: result }));
  return result;
}
const ids = {};
for (const project of ['gos-app-3c7fb', 'phoenix-app-8bc7b']) {
  const data = await read(`https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts:lookup`, { email: [email] });
  const user = data?.users?.[0];
  ids[project] = user?.localId;
  console.log(JSON.stringify({ project, uid: user?.localId ?? null, disabled: user?.disabled ?? false, emailVerified: user?.emailVerified ?? false }));
}
const gosUid = ids['gos-app-3c7fb'];
const initialProfile = gosUid ? await document(`users/${gosUid}`) : null;
const sourceUid = ids['phoenix-app-8bc7b'] || initialProfile?.phoenixUid;
const link = sourceUid ? await document(`phoenixAccounts/${sourceUid}`) : null;
for (const uid of new Set([gosUid, link?.gosUid].filter(Boolean))) {
  const profile = await document(`users/${uid}`);
  await document(`users/${uid}/brandEngine/current`);
  for (const tenantId of new Set([profile?.tenantId, link?.tenantId, `workspace-${uid}`].filter(Boolean))) {
    await document(`tenants/${tenantId}`);
    await document(`tenants/${tenantId}/members/${uid}`);
  }
}

if (process.argv.includes('--repair-plan') || process.argv.includes('--apply')) {
  const fail = message => { throw new Error(`Repair stopped: ${message}`); };
  if (!gosUid || !sourceUid || link?.gosUid !== gosUid) fail('account identities do not match');
  const records = new Map();
  async function full(path) {
    const data = await read(`${base}/${path}`);
    if (data) records.set(path, data);
    return data;
  }
  const value = (doc, field) => doc?.fields?.[field]?.stringValue;
  const profile = await full(`users/${gosUid}`);
  const target = value(profile, 'tenantId');
  const oldTenant = link.tenantId;
  if (!target || target === oldTenant) fail('there is no conflicting workspace to repair');
  if (value(profile, 'phoenixUid') !== sourceUid || value(profile, 'role') !== 'ADMIN' || value(profile, 'status') !== 'Active') fail('profile is not an active linked admin');
  const owner = await full(`tenants/${target}`);
  const oldOwner = await full(`tenants/${oldTenant}`);
  for (const tenant of [owner, oldOwner]) {
    const owners = [value(tenant, 'ownerId'), value(tenant, 'ownerUid')].filter(Boolean);
    if (!owners.length || owners.some(uid => uid !== gosUid)) fail('both workspaces must belong exclusively to this account');
  }
  const member = await full(`tenants/${target}/members/${gosUid}`);
  if (value(member, 'role') !== 'Owner' || member?.fields?.active?.booleanValue !== true) fail('target owner membership is not active');
  const linkDoc = await full(`phoenixAccounts/${sourceUid}`);
  if (value(linkDoc, 'gosUid') !== gosUid || value(linkDoc, 'tenantId') !== oldTenant) fail('link changed during inspection');
  const current = await full(`users/${gosUid}/brandEngine/current`);
  if (value(current, 'sourceUid') !== sourceUid || value(current, 'tenantId') !== oldTenant || value(current, 'status') !== 'prepared') fail('published platform does not match the link');
  const changes = [linkDoc, current];
  const snapshotId = value(current, 'snapshotId');
  if (snapshotId) {
    const snapshot = await full(`users/${gosUid}/brandEngineSnapshots/${snapshotId}`);
    if (snapshot && value(snapshot, 'tenantId') === oldTenant && value(snapshot, 'sourceUid') === sourceUid) changes.push(snapshot);
  }
  const brands = await read(`${base}:runQuery`, { structuredQuery: {
    from: [{ collectionId: 'publicTenantBrands' }],
    where: { fieldFilter: { field: { fieldPath: 'ownerUid' }, op: 'EQUAL', value: { stringValue: gosUid } } },
  } });
  for (const entry of brands) {
    if (value(entry.document, 'tenantId') === oldTenant) {
      records.set(entry.document.name.split('/documents/')[1], entry.document);
      changes.push(entry.document);
    }
  }
  const changedNames = new Set(changes.map(doc => doc.name));
  const writes = [
    ...[...records.values()].filter(doc => !changedNames.has(doc.name)).map(doc => ({ verify: doc.name, currentDocument: { updateTime: doc.updateTime } })),
    ...changes.map(doc => ({ update: { name: doc.name, fields: { tenantId: { stringValue: target } } }, updateMask: { fieldPaths: ['tenantId'] }, currentDocument: { updateTime: doc.updateTime } })),
  ];
  console.log(JSON.stringify({ repair: { from: oldTenant, to: target, documents: changes.map(doc => doc.name.split('/documents/')[1]), apply: process.argv.includes('--apply') } }));
  if (process.argv.includes('--apply')) {
    const directory = fileURLToPath(new URL('../artifacts/phoenix-workspace-repair/', import.meta.url));
    mkdirSync(directory, { recursive: true });
    const backupPath = path.join(directory, `${Date.now()}.json`);
    writeFileSync(backupPath, JSON.stringify({ email, documents: [...records.values()] }, null, 2));
    const committed = await read(`${base}:commit`, { writes });
    console.log(JSON.stringify({ repaired: true, commitTime: committed.commitTime, backupPath }));
    for (const doc of changes) await document(doc.name.split('/documents/')[1]);
  }
}
