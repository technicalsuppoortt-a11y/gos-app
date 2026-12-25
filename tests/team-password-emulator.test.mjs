// Run with Auth + Firestore emulators only (project demo-gos-user-dashboard). Never points at a live project.
// Runs the real team code from src/backend/settings.ts against the real rules: invite, change a password, remove.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { initializeApp, deleteApp } from 'firebase/app';
import * as authSdk from 'firebase/auth';
import * as firestoreSdk from 'firebase/firestore';
const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: initializeAdmin, deleteApp: deleteAdmin } = require('firebase-admin/app');
const { getFirestore: adminFirestore } = require('firebase-admin/firestore');
const { getAuth: adminAuth } = require('firebase-admin/auth');

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Start the Auth and Firestore emulators before running this test.');
const projectId = 'demo-gos-user-dashboard', run = crypto.randomUUID().slice(0, 8), apps = [];
const server = initializeAdmin({ projectId }, 'team-password-server'), db = adminFirestore(server), auth = adminAuth(server);
function open(name) {
  const app = initializeApp({ apiKey: 'fake-api-key', projectId, authDomain: 'localhost' }, `${name}-${run}-${apps.length}`); apps.push(app);
  const session = authSdk.getAuth(app); authSdk.connectAuthEmulator(session, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const database = firestoreSdk.getFirestore(app), [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  firestoreSdk.connectFirestoreEmulator(database, host, Number(port));
  return { auth: session, db: database };
}
const load = (path, map) => {
  const code = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', 'require', code)(module, module.exports, id => map[id] ?? assert.fail(`Unexpected import ${id}`));
  return module.exports;
};

try {
  const email = `owner+${run}@example.com`, owner = await auth.createUser({ email, password: 'owner-password' }), scope = `workspace-${owner.uid}`;
  await db.doc(`users/${owner.uid}`).set({ id: owner.uid, name: 'Owner', email, role: 'USER', status: 'Active', tenantId: scope });
  await db.doc(`tenants/${scope}`).set({ name: 'Workspace', ownerId: owner.uid });
  const client = open('owner');
  await authSdk.signInWithEmailAndPassword(client.auth, email, 'owner-password');

  let offline = false;
  const provisionTeamMemberAuth = async ({ email: address, password, previousPassword }) => {
    if (offline) throw Object.assign(new Error('network'), { code: 'auth/network-request-failed' });
    const other = open('member').auth, target = password || previousPassword;
    try { return { uid: (await authSdk.createUserWithEmailAndPassword(other, address, target)).user.uid }; }
    catch (error) {
      if (error.code !== 'auth/email-already-in-use') throw error;
      const { user } = await authSdk.signInWithEmailAndPassword(other, address, target)
        .catch(() => authSdk.signInWithEmailAndPassword(other, address, previousPassword));
      if (password) await authSdk.updatePassword(user, password);
      return { uid: user.uid, alreadyExists: true };
    }
  };
  const state = { auth: { user: { id: owner.uid, email, name: 'Owner' }, tenant: { id: scope, name: 'Workspace' }, role: 'USER' } };
  const { firebaseSettingsRequest: request } = load('../src/backend/settings.ts', {
    'firebase/auth': authSdk, 'firebase/firestore': firestoreSdk,
    './firebase': { auth: client.auth, db: client.db, backendError: error => error.message, callBackend: async () => { throw new Error('unused'); }, provisionTeamMemberAuth },
    '../store': { store: { getState: () => state, dispatch: () => {} } }, '../store/slices/authSlice': {},
    './workspacePreferences': { profileSettingsRef: (tenant, uid) => firestoreSdk.doc(client.db, 'tenants', tenant, 'workspaceState', `gos-settings-v1%3A${tenant}%3A${uid}`), personalPreferencesRef: uid => firestoreSdk.doc(client.db, 'users', uid, 'preferences', 'dashboard') },
    '../utils/toast': { showToast: {} }, './notifications': { pushWorkspaceNotification: async () => null },
    '../pages/settings/localState': { ALL_SHIFT_DAYS: [], modulePermissions: [], buildTabPermissionsMap: () => ({}), defaultSupportShiftSchedule: () => ({}), defaultWorkspaceTimezone: () => 'UTC' },
  });
  const canSignIn = async (address, password) => authSdk.signInWithEmailAndPassword(open('check').auth, address, password).then(() => true, () => false);
  const everywhere = async (uid, address) => (await Promise.all([`settings/team_${scope}/members/${uid}`, `settings/teamMemberUid_${uid}`, `settings/teamMember_${address.replace(/[^a-z0-9@._-]/g, '_')}`].map(path => db.doc(path).get()))).map(snap => snap.data());

  const address = `member+${run}@example.com`;
  const { member } = await request('/team', { name: 'Member', email: address, role: 'Sales', password: 'first-password', permissions: ['inbox'] });
  assert.equal(member.authPassword, undefined);
  assert.equal(await canSignIn(address, 'first-password'), true);
  for (const record of await everywhere(member.id, address)) { assert.equal(record.tenantId, scope); assert.equal(record.hasPassword, true); assert.equal('authPassword' in record, false); }
  assert.equal((await db.doc(`settings/team_${scope}/credentials/${member.id}`).get()).data().authPassword, 'first-password');

  // A record from before this change still holds its password. The next save uses it, then moves it.
  await db.doc(`settings/team_${scope}/credentials/${member.id}`).delete();
  for (const path of [`team_${scope}/members/${member.id}`, `teamMemberUid_${member.id}`]) await db.doc(`settings/${path}`).update({ authPassword: 'first-password' });
  await request(`/team/${member.id}`, { name: 'Member', email: address, role: 'Sales', password: 'second-password', permissions: ['inbox'] }, 'PATCH');
  assert.equal(await canSignIn(address, 'second-password'), true);
  assert.equal(await canSignIn(address, 'first-password'), false);
  for (const record of await everywhere(member.id, address)) assert.equal('authPassword' in record, false);
  assert.equal((await db.doc(`settings/team_${scope}/credentials/${member.id}`).get()).data().authPassword, 'second-password');

  await request(`/team/${member.id}`, { name: 'Renamed', email: address, role: 'Sales', permissions: ['inbox', 'crm'] }, 'PATCH');
  assert.equal((await everywhere(member.id, address))[0].name, 'Renamed');
  assert.equal((await request('/team', undefined, 'GET')).members.length, 2);

  offline = true;
  await assert.rejects(request('/team', { name: 'Nobody', email: `nobody+${run}@example.com`, role: 'Sales', password: 'some-password', permissions: [] }));
  assert.equal((await db.collection(`settings/team_${scope}/members`).where('name', '==', 'Nobody').get()).size, 0);
  offline = false;

  await request(`/team/${member.id}`, undefined, 'DELETE');
  assert.equal((await db.doc(`settings/team_${scope}/credentials/${member.id}`).get()).exists, false);
  assert.equal((await db.doc(`settings/teamMemberUid_${member.id}`).get()).data().deleted, true);
  console.log('PASS team passwords: invite, move from an older record, change, rename, failed invite and removal.');
} finally { await Promise.all(apps.map(app => deleteApp(app))); await deleteAdmin(server); }
