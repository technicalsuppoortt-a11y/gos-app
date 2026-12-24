// Run with Auth + Firestore emulators only (project demo-gos-user-dashboard). Never points at a live project.
// Checks who can read and write settings/**: the app's own reads and writes must pass, everything else must not.
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInAnonymously, signInWithEmailAndPassword } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, collection, deleteDoc, deleteField, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore';
const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: initializeAdmin, deleteApp: deleteAdmin } = require('firebase-admin/app');
const { getFirestore: adminFirestore } = require('firebase-admin/firestore');
const { getAuth: adminAuth } = require('firebase-admin/auth');

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Start the Auth and Firestore emulators before running this test.');
const projectId = 'demo-gos-user-dashboard';
const server = initializeAdmin({ projectId }, 'settings-rules-server');
const db = adminFirestore(server), auth = adminAuth(server);
const run = crypto.randomUUID().slice(0, 8), apps = [], failures = [];
let passed = 0;
const sha = value => createHash('sha256').update(value).digest('hex');
const emailKey = email => email.toLowerCase().replace(/[^a-z0-9@._-]/g, '_');

function open(name) {
  const app = initializeApp({ apiKey: 'fake-api-key', projectId, authDomain: 'localhost' }, `${name}-${run}`); apps.push(app);
  const session = getAuth(app); connectAuthEmulator(session, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const database = getFirestore(app), [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(database, host, Number(port));
  return { session, db: database };
}
async function account(name, { profile, claims } = {}) {
  const email = `${name}+${run}@example.com`.toLowerCase();
  const user = await auth.createUser({ email, password: 'test-password-123' });
  if (profile) await db.doc(`users/${user.uid}`).set({ id: user.uid, name, email, status: 'Active', ...(typeof profile === 'function' ? profile(user.uid) : profile) });
  if (claims) await auth.setCustomUserClaims(user.uid, claims);
  const client = open(name);
  await signInWithEmailAndPassword(client.session, email, 'test-password-123');
  return { uid: user.uid, email, db: client.db };
}
async function check(expected, title, action) {
  let result = 'allowed', detail = '';
  try { await action(); } catch (error) { result = error.code === 'permission-denied' ? 'denied' : `error ${error.code || error.message}`; detail = String(error.message); }
  // A refusal has to come from a rule that said no, not from Firebase giving up half way through.
  if (result === expected && !(expected === 'denied' && /maximum of 1000 expressions/.test(detail))) passed++;
  else failures.push(`${title}: expected ${expected}, got ${result}${/maximum of 1000/.test(detail) ? ' (expression limit)' : ''}`);
}
const ok = (title, action) => check('allowed', title, action);
const no = (title, action) => check('denied', title, action);
const at = (who, ...path) => doc(who.db, 'settings', ...path);
const read = (who, ...path) => () => getDoc(at(who, ...path));
const list = (who, ...path) => () => getDocs(collection(who.db, 'settings', ...path));
const write = (who, path, data) => () => setDoc(at(who, ...path), data, { merge: true });
const replace = (who, path, data) => () => setDoc(at(who, ...path), data);

try {
  const [admin, otherAdmin, superAdmin] = await Promise.all([
    account('admin', { profile: uid => ({ role: 'ADMIN', tenantId: `workspace-${uid}` }) }),
    account('other-admin', { profile: uid => ({ role: 'ADMIN', tenantId: `workspace-${uid}` }) }),
    account('super', { profile: { role: 'SUPER_ADMIN', tenantId: 'platform' } }),
  ]);
  const [owner, stranger] = await Promise.all([
    account('owner', { profile: uid => ({ role: 'USER', tenantId: `workspace-${uid}`, supportParentId: admin.uid, ownerId: admin.uid }) }),
    account('stranger', { profile: uid => ({ role: 'USER', tenantId: `workspace-${uid}` }) }),
  ]);
  const A = `workspace-${owner.uid}`, B = `workspace-${stranger.uid}`;
  // Team members are created from the browser, so most have a sign-in but no users/{uid} profile.
  const [member, manager, viewer, removed, invited, customer, newCustomer, affiliate, staff, staffHr, signup, guest, visitor] = await Promise.all([
    account('member'), account('manager'), account('viewer'), account('removed'), account('invited'),
    account('customer', { profile: { role: 'CUSTOMER', tenantId: A, portalProvisioned: true }, claims: { role: 'CUSTOMER', tenantId: A } }),
    account('new-customer'),
    account('affiliate', { profile: { role: 'AFFILIATE' } }),
    account('staff', { profile: { role: 'PLATFORM_SUPPORT', allowedTabs: ['support'] } }),
    account('staff-hr', { profile: { role: 'PLATFORM_SUPPORT', allowedTabs: ['team_management'] } }),
    account('signup'),
    (async () => { const c = open('guest'); await signInAnonymously(c.session); return { uid: c.session.currentUser.uid, db: c.db }; })(),
    Promise.resolve(open('visitor')),
  ]);
  const everyoneElse = { stranger, signup, customer, 'new customer': newCustomer, affiliate, staff, 'removed member': removed, 'anonymous guest': guest, 'logged-out visitor': visitor };
  const outsiders = (title, action) => Promise.all(Object.entries(everyoneElse).map(([name, who]) => no(`${title} by ${name}`, action(who))));

  const team = (person, extra) => ({ id: person.uid, authUid: person.uid, tenantId: A, ownerId: owner.uid, name: person.email, email: person.email, active: true, status: 'Active', isOwner: false, deleted: false, permissions: [], allowedModules: [], ...extra });
  const records = {
    [member.uid]: team(member, { role: 'Support', permissions: ['inbox'], allowedModules: ['inbox'] }),
    [manager.uid]: team(manager, { role: 'Manager', permissions: ['settings', 'settings:team', 'inbox'], allowedModules: ['settings', 'settings:team', 'inbox'] }),
    [viewer.uid]: team(viewer, { role: 'Viewer', permissions: ['inbox'], allowedModules: ['inbox'] }),
    [removed.uid]: team(removed, { role: 'Support', permissions: ['*'], deleted: true, active: false, status: 'Inactive' }),
    [owner.uid]: team(owner, { role: 'Owner', isOwner: true, permissions: ['*'] }),
  };
  const seed = db.batch();
  const put = (path, data) => seed.set(db.doc(path), data);
  put(`tenants/${A}`, { name: 'A', ownerId: owner.uid }); put(`tenants/${B}`, { name: 'B', ownerId: stranger.uid });
  for (const [id, data] of Object.entries(records)) {
    put(`settings/team_${A}/members/${id}`, data);
    put(`settings/teamMemberUid_${id}`, data);
    put(`settings/teamMember_${emailKey(data.email)}`, data);
  }
  put(`settings/team_${A}/credentials/${member.uid}`, { authPassword: 'secret-1', updatedAt: 'x', updatedBy: owner.uid });
  put(`settings/team_${A}/credentials/${owner.uid}`, { authPassword: 'secret-2', updatedAt: 'x', updatedBy: owner.uid });
  put(`settings/team_${A}/auditLogs/one`, { actorId: owner.uid, createdAt: '1' });
  put('settings/adminGeneral', { values: { smtpHost: 'x', smtpSecretReference: 'y' }, revision: 1 });
  put(`settings/adminGeneral_${admin.uid}`, { values: { name: 'Agency', smtpHost: 'x' }, revision: 1 });
  put('settings/platformTools', { tools: {}, revision: 1 }); put(`settings/platformTools_admin_${admin.uid}`, { tools: {}, revision: 1 });
  put('settings/paymentMethods', { methods: [] }); put(`settings/paymentMethods_user_${A}`, { methods: [] }); put('settings/paymentMethods_super_admin', { methods: [] });
  put('settings/teamMemberPermissions', { members: { [staffHr.uid]: { allowedTabs: ['team_management'] }, [staff.uid]: { allowedTabs: ['support'] } } });
  put('settings/platformDataMirror', { accounts: [{ email: 'client@example.com' }] }); put('settings/platformOperations', { settings: {}, revision: 1 });
  put('settings/marketingTracking', { metaId: '' });
  for (const [group, sub] of [['checkoutRequests', 'items'], ['checkoutDecisionEmails', 'items'], ['notifications', 'items'], ['conversationReports', 'items'], ['adminTransferReviews', 'items'], ['supportRouting', 'assignments'], ['inboxMirror', 'conversations']]) put(`settings/${group}_${A}/${sub}/one`, { status: 'Pending', customerEmail: 'buyer@example.com', tenantId: A, readBy: [], acknowledgedBy: [] });
  const hash = sha(newCustomer.email);
  put(`settings/portalRoute_${hash}`, { role: 'CUSTOMER', mustChangePassword: true, primaryPurchaseId: `${A}_p1`, purchaseIds: [`${A}_p1`], items: [{ purchaseId: `${A}_p1`, tenantId: A }] });
  put(`settings/portalDelivery_p1_${hash.slice(0, 24)}`, { tenantId: A, customerEmailHash: hash, status: 'Active' });
  put(`settings/personalPreferences_${owner.uid}`, { language: 'ar' }); put(`settings/userProfile_${A}_${owner.uid}`, { name: 'Owner' }); put(`settings/workspaceBusiness_${A}`, { name: 'A' });
  put(`settings/aiStatusMirror_${admin.uid}`, { status: 'active' }); put(`settings/accountFilterViews_${admin.uid}`, { views: [] });
  put(`settings/adminUserPermissions/users/${admin.uid}`, { permissions: ['overview'], ownerId: superAdmin.uid }); put(`settings/adminUserPermissions/users/sub-admin`, { permissions: ['overview'], ownerId: admin.uid });
  put(`settings/agencyUserPermissions/users/${owner.uid}`, { permissions: [] }); put('settings/agencyAccountTemplates/items/mine', { ownerId: admin.uid, active: true });
  put(`settings/customerPurchases_${A}/items/one`, { status: 'Active' }); put('settings/somethingNew', { a: 1 });
  await seed.commit();

  // Team members and their passwords
  const teamDoc = ['team_' + A, 'members'];
  for (const [name, who] of Object.entries({ owner, member, manager, viewer, admin, 'super admin': superAdmin })) await ok(`team list by ${name}`, list(who, ...teamDoc));
  await outsiders('team list', who => list(who, ...teamDoc));
  await outsiders('one team record', who => read(who, ...teamDoc, member.uid === who.uid ? owner.uid : member.uid));
  await ok('own team record by a removed member', read(removed, ...teamDoc, removed.uid));
  const hire = team(invited, { role: 'Support', permissions: ['inbox'], allowedModules: ['inbox'] });
  await ok('owner invites', write(owner, [...teamDoc, invited.uid], hire));
  await ok('owner writes uid lookup', write(owner, [`teamMemberUid_${invited.uid}`], hire));
  await ok('owner writes email lookup', write(owner, [`teamMember_${emailKey(invited.email)}`], hire));
  await ok('manager edits an ordinary member', write(manager, [...teamDoc, invited.uid], { ...hire, role: 'Sales' }));
  await ok('manager updates the uid lookup', write(manager, [`teamMemberUid_${invited.uid}`], { ...hire, role: 'Sales' }));
  await ok('admin edits a client team', write(admin, [...teamDoc, invited.uid], hire));
  await ok('owner saves a member password', replace(owner, [`team_${A}`, 'credentials', invited.uid], { authPassword: 'abc123', updatedAt: 'x', updatedBy: owner.uid }));
  await ok('manager saves a member password', replace(manager, [`team_${A}`, 'credentials', invited.uid], { authPassword: 'abc124', updatedAt: 'x', updatedBy: manager.uid }));
  await ok('owner reads a member password record', read(owner, `team_${A}`, 'credentials', member.uid));
  await no('manager reads the owner password record', read(manager, `team_${A}`, 'credentials', owner.uid));
  for (const [name, who] of Object.entries({ member, viewer })) await no(`password record by ${name}`, read(who, `team_${A}`, 'credentials', member.uid));
  await outsiders('password record', who => read(who, `team_${A}`, 'credentials', member.uid));
  await no('password inside a team record', write(owner, [...teamDoc, invited.uid], { ...hire, authPassword: 'abc123' }));
  await no('password inside a uid lookup', write(owner, [`teamMemberUid_${invited.uid}`], { ...hire, authPassword: 'abc123' }));
  await db.doc(`settings/team_${A}/members/${invited.uid}`).update({ authPassword: 'old-password' });
  await ok('older record with a password can be edited', write(owner, [...teamDoc, invited.uid], { role: 'Sales' }));
  await ok('older record drops its password', write(owner, [...teamDoc, invited.uid], { authPassword: deleteField() }));
  for (const [name, who] of Object.entries({ member, viewer, stranger, signup, customer, affiliate, staff, removed, guest, visitor })) {
    await no(`${name} makes themselves owner`, write(who, [...teamDoc, who.uid || 'visitor'], { ...hire, role: 'Owner', isOwner: true, permissions: ['*'] }));
    await no(`${name} points their account at the workspace`, write(who, [`teamMemberUid_${who.uid || 'visitor'}`], { ...hire, tenantId: A, role: 'Owner' }));
  }
  await no('manager promotes themselves', write(manager, [...teamDoc, manager.uid], { role: 'Owner', isOwner: true }));
  await no('manager gives full access', write(manager, [...teamDoc, invited.uid], { permissions: ['*'] }));
  await no('manager edits the owner', write(manager, [...teamDoc, owner.uid], { active: false }));
  await no('manager removes the owner', () => deleteDoc(at(manager, ...teamDoc, owner.uid)));
  await no('stranger takes over a uid lookup', write(stranger, [`teamMemberUid_${member.uid}`], { ...records[member.uid], tenantId: B }));
  await no('stranger takes over an email lookup', write(stranger, [`teamMember_${emailKey(member.email)}`], { ...records[member.uid], tenantId: B }));
  await no('stranger claims an account that has its own workspace', write(stranger, [`teamMemberUid_${owner.uid}`], { ...hire, tenantId: B }));
  await no('stranger claims a super admin account', write(stranger, [`teamMemberUid_${superAdmin.uid}`], { ...hire, tenantId: B, role: 'Viewer' }));
  await no('email lookup filed under another address', write(stranger, [`teamMember_someone@example.com`], { ...hire, tenantId: B }));
  await ok('sign-in uid lookup', read(member, `teamMemberUid_${member.uid}`));
  await ok('sign-in email lookup', read(member, `teamMember_${emailKey(member.email)}`));
  await ok('sign-in team record', read(member, ...teamDoc, member.uid));
  await ok('owner reads a lookup', read(owner, `teamMember_${emailKey(member.email)}`));
  await outsiders('uid lookup', who => read(who, `teamMemberUid_${member.uid}`));
  await outsiders('email lookup', who => read(who, `teamMember_${emailKey(member.email)}`));
  await ok('owner removes a member', () => deleteDoc(at(owner, ...teamDoc, invited.uid)));
  await ok('owner closes the lookup', write(owner, [`teamMemberUid_${invited.uid}`], { deleted: true, active: false }));
  await ok('another workspace hires a removed person', write(stranger, [`teamMemberUid_${invited.uid}`], { ...hire, tenantId: B, ownerId: stranger.uid }));
  await ok('member writes the team log', write(owner, [`team_${A}`, 'auditLogs', 'two'], { id: 'two', type: 'team.member', actorId: owner.uid, createdAt: '2' }));
  await ok('team log', () => getDocs(query(collection(owner.db, 'settings', `team_${A}`, 'auditLogs'), orderBy('createdAt', 'desc'))));
  await no('team log cannot be rewritten', write(owner, [`team_${A}`, 'auditLogs', 'one'], { type: 'forged' }));
  await outsiders('team log', who => list(who, `team_${A}`, 'auditLogs'));
  for (const [name, who] of Object.entries({ owner, admin, 'super admin': superAdmin, stranger, visitor })) await no(`dump of all settings by ${name}`, () => getDocs(collection(who.db, 'settings')));

  // Platform records
  await ok('super admin saves the tools', replace(superAdmin, ['platformTools'], { tools: Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`tool-${i}`, { enabled: true }])), revision: 2, updatedBy: superAdmin.uid, ownerId: superAdmin.uid, updatedAt: serverTimestamp() }));
  await ok('admin saves own tools', replace(admin, [`platformTools_admin_${admin.uid}`], { tools: {}, revision: 2, updatedBy: admin.uid, ownerId: admin.uid, updatedAt: serverTimestamp() }));
  await no('admin changes the platform tools', replace(admin, ['platformTools'], { tools: {}, revision: 9, updatedBy: admin.uid }));
  await no('admin changes another admin tools', replace(otherAdmin, [`platformTools_admin_${admin.uid}`], { tools: {}, revision: 9, updatedBy: otherAdmin.uid }));
  await no('owner changes the platform tools', replace(owner, ['platformTools'], { tools: {}, revision: 9, updatedBy: owner.uid }));
  for (const [name, who] of Object.entries({ owner, member, customer, affiliate, staff, admin })) { await ok(`tools by ${name}`, read(who, 'platformTools')); }
  await ok('admin tools by a linked client', read(owner, `platformTools_admin_${admin.uid}`));
  for (const [name, who] of Object.entries({ guest, visitor })) await no(`tools by ${name}`, read(who, 'platformTools'));
  await ok('super admin mail settings', read(superAdmin, 'adminGeneral'));
  await ok('admin mail settings', read(admin, `adminGeneral_${admin.uid}`));
  await ok('admin saves mail settings', replace(admin, [`adminGeneral_${admin.uid}`], { values: { smtpHost: 'x' }, revision: 2, updatedBy: admin.uid }));
  await ok('linked client reads the provider brand', read(owner, `adminGeneral_${admin.uid}`));
  await outsiders('platform mail settings', who => read(who, 'adminGeneral'));
  await outsiders('admin mail settings', who => read(who, `adminGeneral_${admin.uid}`));
  await no('owner writes admin mail settings', write(owner, [`adminGeneral_${admin.uid}`], { values: {} }));
  await ok('super admin reads the platform copy', read(superAdmin, 'platformDataMirror')); await ok('super admin saves the platform copy', write(superAdmin, ['platformDataMirror'], { usage: [] })); await ok('staff reads the platform copy', read(staff, 'platformDataMirror'));
  for (const [name, who] of Object.entries({ owner, admin, stranger, signup, customer, guest, visitor })) { await no(`platform copy by ${name}`, read(who, 'platformDataMirror')); await no(`staff permissions by ${name}`, read(who, 'teamMemberPermissions')); await no(`staff permissions written by ${name}`, write(who, ['teamMemberPermissions'], { members: { [who.uid || 'v']: { allowedTabs: ['overview'] } } })); }
  await ok('staff reads staff permissions', read(staff, 'teamMemberPermissions'));
  await ok('super admin sets staff permissions', write(superAdmin, ['teamMemberPermissions'], { members: { [staff.uid]: { allowedTabs: ['support', 'usage_revenue'] } } }));
  await ok('staff with team access sets staff permissions', write(staffHr, ['teamMemberPermissions'], { members: { [staff.uid]: { allowedTabs: ['support'] } } }));
  await no('staff with team access widens their own', write(staffHr, ['teamMemberPermissions'], { members: { [staffHr.uid]: { allowedTabs: ['overview', 'team_management'] } } }));
  await no('staff widens their own', write(staff, ['teamMemberPermissions'], { members: { [staff.uid]: { allowedTabs: ['overview'] } } }));
  await ok('super admin reads platform operations', read(superAdmin, 'platformOperations'));
  for (const [name, who] of Object.entries({ owner, admin, visitor })) await no(`platform operations by ${name}`, read(who, 'platformOperations'));
  await no('platform operations are server-only', write(superAdmin, ['platformOperations'], { revision: 9 }));
  const tracking = { schemaVersion: 1, metaId: '', googleId: '', enabled: true, customEvents: [], advancedMode: false, webhookUrl: '' };
  await ok('visitor reads tracking', read(visitor, 'marketingTracking')); await no('owner changes platform tracking', replace(owner, ['marketingTracking'], { ...tracking, updatedBy: owner.uid }));
  await ok('super admin changes platform tracking', replace(superAdmin, ['marketingTracking'], { ...tracking, updatedBy: superAdmin.uid }));
  await no('admin changes platform tracking', replace(admin, ['marketingTracking'], { ...tracking, updatedBy: admin.uid }));

  // Payments
  const pay = { methods: [], revision: 1, scope: 'user', tenantId: A };
  for (const id of ['paymentMethods', `paymentMethods_user_${A}`, `stripePublic_user_${A}`, `paymobPublic_user_${A}`]) await ok(`checkout reads ${id.split('_')[0]}`, read(visitor, id));
  for (const kind of ['paymentMethods', 'stripePublic', 'paymobPublic']) {
    await ok(`owner saves ${kind}`, replace(owner, [`${kind}_user_${A}`], pay)); await ok(`owner saves ${kind} by account id`, replace(owner, [`${kind}_user_${owner.uid}`], pay));
    await ok(`admin saves own ${kind}`, replace(admin, [`${kind}_admin_${admin.uid}`], pay)); await ok(`admin saves own ${kind} by workspace`, replace(admin, [`${kind}_admin_workspace-${admin.uid}`], pay));
    await no(`admin changes another admin ${kind}`, replace(otherAdmin, [`${kind}_admin_${admin.uid}`], pay));
    for (const [name, who] of Object.entries({ member, viewer, manager })) await no(`${name} changes ${kind}`, replace(who, [`${kind}_user_${A}`], pay));
    await outsiders(`${kind} change`, who => replace(who, [`${kind}_user_${A}`], pay));
  }
  await ok('super admin saves platform payments', replace(superAdmin, ['paymentMethods'], pay)); await ok('super admin saves the platform copy of payments', replace(superAdmin, ['paymentMethods_super_admin'], pay)); await ok('super admin saves stripe', replace(superAdmin, ['stripePublic_super_admin_platform'], pay));
  for (const [name, who] of Object.entries({ admin, owner, stranger })) { await no(`${name} changes platform payments`, replace(who, ['paymentMethods'], pay)); await no(`${name} changes the platform copy of payments`, replace(who, ['paymentMethods_super_admin'], pay)); }

  // Orders from the checkout page
  const order = { id: 'o', tenantId: A, customerEmail: 'b@example.com', status: 'Pending', amount: 50 };
  await ok('signed-in buyer leaves a request', write(stranger, [`checkoutRequests_${A}`, 'items', 'o1'], order));
  await ok('signed-in buyer takes a free product', write(stranger, [`checkoutRequests_${A}`, 'items', 'o2'], { ...order, status: 'Approved', amount: 0 }));
  await no('buyer approves a paid order', write(stranger, [`checkoutRequests_${A}`, 'items', 'o3'], { ...order, status: 'Approved' }));
  await no('buyer approves an existing order', write(stranger, [`checkoutRequests_${A}`, 'items', 'o1'], { status: 'Approved' }));
  await no('logged-out visitor writes an order', write(visitor, [`checkoutRequests_${A}`, 'items', 'o4'], order)); await no('guest writes an order', write(guest, [`checkoutRequests_${A}`, 'items', 'o5'], order));
  await ok('owner approves', write(owner, [`checkoutRequests_${A}`, 'items', 'o1'], { status: 'Approved', decidedBy: owner.uid })); await ok('member approves', write(member, [`checkoutRequests_${A}`, 'items', 'o1'], { status: 'Rejected' })); await no('viewer approves', write(viewer, [`checkoutRequests_${A}`, 'items', 'o1'], { status: 'Approved' }));
  await ok('owner logs a decision email', write(owner, [`checkoutDecisionEmails_${A}`, 'items', 'o1_approve'], { to: 'b@example.com' }));

  // Workspace records
  for (const [group, sub] of [['checkoutRequests', 'items'], ['notifications', 'items'], ['conversationReports', 'items'], ['supportRouting', 'assignments'], ['inboxMirror', 'conversations']]) {
    for (const [name, who] of Object.entries({ owner, member, viewer, admin })) await ok(`${group} by ${name}`, list(who, `${group}_${A}`, sub));
    await outsiders(group, who => list(who, `${group}_${A}`, sub));
    if (group !== 'checkoutRequests') await outsiders(`${group} write`, who => write(who, [`${group}_${A}`, sub, 'forged'], { tenantId: A }));
  }
  await ok('member routes a chat', write(member, [`supportRouting_${A}`, 'assignments', 'lead'], { assignedTo: member.uid })); await no('viewer routes a chat', write(viewer, [`supportRouting_${A}`, 'assignments', 'lead'], { assignedTo: viewer.uid }));
  await ok('member copies a chat', write(member, [`inboxMirror_${A}`, 'conversations', 'c'], { name: 'x' })); await ok('member marks a notice read', write(member, [`notifications_${A}`, 'items', 'one'], { readBy: [member.uid] })); await ok('admin sends a notice', write(admin, [`notifications_${A}`, 'items', 'two'], { titleEn: 'x' }));
  await ok('admin sends a report', write(admin, [`conversationReports_${A}`, 'items', 'two'], { title: 'x', acknowledgedBy: [] })); await ok('member confirms a report', write(member, [`conversationReports_${A}`, 'items', 'two'], { acknowledgedBy: [member.uid], acknowledgedAt: 'x' })); await no('member rewrites a report', write(member, [`conversationReports_${A}`, 'items', 'two'], { title: 'y' }));
  await ok('admin review notes', list(admin, `adminTransferReviews_${A}`, 'items')); await ok('admin writes review notes', write(admin, [`adminTransferReviews_${A}`, 'items', 'c'], { latestRating: 5 })); await no('owner reads admin review notes', list(owner, `adminTransferReviews_${A}`, 'items'));
  await ok('owner business card', read(owner, `workspaceBusiness_${A}`)); await ok('member business card', read(member, `workspaceBusiness_${A}`)); await ok('owner saves the business card', write(owner, [`workspaceBusiness_${A}`], { name: 'B' })); await no('member saves the business card', write(member, [`workspaceBusiness_${A}`], { name: 'B' })); await outsiders('business card', who => read(who, `workspaceBusiness_${A}`));
  await ok('AI status of the provider', read(owner, `aiStatusMirror_${admin.uid}`)); await ok('owner AI status', write(owner, [`aiStatusMirror_${A}`], { status: 'active' })); await ok('owner AI status by account id', write(owner, [`aiStatusMirror_${owner.uid}`], { status: 'active' })); await no('stranger AI status', write(stranger, [`aiStatusMirror_${A}`], { status: 'off' }));

  // Personal records
  await ok('own preferences', read(owner, `personalPreferences_${owner.uid}`)); await ok('save own preferences', write(owner, [`personalPreferences_${owner.uid}`], { language: 'en' })); await ok('admin saves client preferences', write(admin, [`personalPreferences_${owner.uid}`], { language: 'en' })); await ok('customer saves own preferences', write(customer, [`personalPreferences_${customer.uid}`], { language: 'en' })); await outsiders('preferences', who => read(who, `personalPreferences_${owner.uid}`));
  await ok('own profile copy', read(owner, `userProfile_${A}_${owner.uid}`)); await ok('save own profile copy', write(owner, [`userProfile_${A}_${owner.uid}`], { name: 'x' })); await outsiders('profile copy', who => read(who, `userProfile_${A}_${owner.uid}`));
  await ok('own saved views', read(admin, `accountFilterViews_${admin.uid}`)); await ok('save own views', write(admin, [`accountFilterViews_${admin.uid}`], { views: [] }));

  // Customer portal
  await ok('sign-in page reads the portal route', read(visitor, `portalRoute_${hash}`)); await ok('customer opens the delivery', read(newCustomer, `portalDelivery_p1_${hash.slice(0, 24)}`)); await ok('customer confirms the new password', write(newCustomer, [`portalRoute_${hash}`], { mustChangePassword: false, passwordChangedAt: 'x', updatedAt: 'x' })); await no('customer adds a purchase', write(newCustomer, [`portalRoute_${hash}`], { purchaseIds: ['free'], items: [{ purchaseId: 'free', tenantId: A }] }));
  const route = { role: 'CUSTOMER', mustChangePassword: false, primaryPurchaseId: 'p2', purchaseIds: ['p2', `${A}_p1`], items: [{ purchaseId: 'p2', tenantId: A, deliveryDocId: 'd', grantedAt: 'x' }, { purchaseId: `${A}_p1`, tenantId: A }], updatedAt: 'x' };
  await ok('merchant updates the portal route', write(owner, [`portalRoute_${hash}`], route)); await no('stranger rewrites the portal route', write(stranger, [`portalRoute_${hash}`], route));
  await ok('merchant saves a delivery', write(owner, [`portalDelivery_p2_${hash.slice(0, 24)}`], { tenantId: A, customerEmailHash: hash })); await no('stranger takes over a delivery', write(stranger, [`portalDelivery_p1_${hash.slice(0, 24)}`], { tenantId: B }));
  for (const [name, who] of Object.entries({ stranger, signup, guest, visitor })) await no(`delivery by ${name}`, read(who, `portalDelivery_p1_${hash.slice(0, 24)}`));

  // Agency and sub-admin access
  await ok('own admin access', read(admin, 'adminUserPermissions', 'users', admin.uid)); await ok('admin access list', list(admin, 'adminUserPermissions', 'users')); await no('admin widens own access', write(admin, ['adminUserPermissions', 'users', admin.uid], { permissions: ['*'] })); await ok('admin sets a sub-admin', write(admin, ['adminUserPermissions', 'users', 'sub-admin'], { permissions: ['overview'], ownerId: admin.uid })); await no('admin sets another admin sub-admin', write(otherAdmin, ['adminUserPermissions', 'users', 'sub-admin'], { permissions: ['*'], ownerId: otherAdmin.uid })); await ok('super admin sets an admin', write(superAdmin, ['adminUserPermissions', 'users', admin.uid], { permissions: ['*'], ownerId: superAdmin.uid }));
  await ok('agency access list', list(admin, 'agencyUserPermissions', 'users')); await ok('own agency access', read(owner, 'agencyUserPermissions', 'users', owner.uid)); await ok('admin sets agency access', write(admin, ['agencyUserPermissions', 'users', owner.uid], { permissions: ['x'] })); await no('owner widens own agency access', write(owner, ['agencyUserPermissions', 'users', owner.uid], { permissions: ['*'] })); await outsiders('agency access list', who => list(who, 'agencyUserPermissions', 'users'));
  await ok('agency templates', list(admin, 'agencyAccountTemplates', 'items')); await ok('admin saves a template', write(admin, ['agencyAccountTemplates', 'items', 'mine'], { active: false })); await ok('admin adds a template', write(admin, ['agencyAccountTemplates', 'items', 'new'], { ownerId: admin.uid })); await no('admin edits another admin template', write(otherAdmin, ['agencyAccountTemplates', 'items', 'mine'], { active: false })); await ok('admin deletes a template', () => deleteDoc(at(admin, 'agencyAccountTemplates', 'items', 'new'))); await outsiders('agency templates', who => list(who, 'agencyAccountTemplates', 'items'));

  // Anything not named in the rules
  for (const [name, who] of Object.entries({ owner, admin, 'super admin': superAdmin, visitor })) { await no(`unknown record by ${name}`, read(who, 'somethingNew')); await no(`unknown record written by ${name}`, write(who, ['somethingNew'], { a: 2 })); await no(`old purchases by ${name}`, list(who, `customerPurchases_${A}`, 'items')); }

  if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
  console.log(`${passed} settings access checks passed, ${failures.length} failed.`);
} finally { await Promise.all(apps.map(app => deleteApp(app))); await deleteAdmin(server); }
