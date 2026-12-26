import { HttpsError } from 'firebase-functions/v2/https';
import { agencyBillingOwnerId } from './agency-billing.js';
import { mayManageUser } from './policy.js';

function isAdminOwnedSubAccount(adminUid, target) {
  if (!adminUid || !target) return false;
  if (target.accountType === 'agency') {
    return agencyBillingOwnerId(target) === adminUid;
  }
  const owner =
    target.supportParentId ||
    target.billingOwnerId ||
    target.createdBy ||
    target.ownerId ||
    '';
  return owner === adminUid;
}

export async function createImpersonationSession(user, target, id, { db, auth }) {
  const role = target.role;
  if (!mayManageUser(user, { ...target, id }) || !(role === 'USER' || role === 'ADMIN' && user.role === 'SUPER_ADMIN')) throw new HttpsError('permission-denied', 'You cannot switch to this account.');
  if (user.role === 'ADMIN' && !isAdminOwnedSubAccount(user.uid, target)) {
    throw new HttpsError('permission-denied', 'You cannot switch to this account.');
  }
  if (!/^(active|activated)$/i.test(target.status) || typeof target.tenantId !== 'string' || !target.tenantId || target.tenantId.includes('/')) throw new HttpsError('failed-precondition', 'Choose an active user with a workspace.');
  const [memberSnap, tenantSnap, account] = await Promise.all([
    db.doc(`tenants/${target.tenantId}/members/${id}`).get(),
    db.doc(`tenants/${target.tenantId}`).get(),
    auth.getUser(id),
  ]);
  const member = memberSnap.data();
  const tenantDoc = tenantSnap.data();
  const ownsWorkspace =
    target.tenantId === id ||
    target.tenantId === `workspace-${id}` ||
    tenantDoc?.ownerId === id ||
    tenantDoc?.ownerUid === id;
  const memberAllowed = member ? member.active !== false && member.status !== 'Deactivated' : ownsWorkspace;
  if (!memberAllowed || account.disabled) throw new HttpsError('failed-precondition', 'This user cannot access their workspace.');
  const agencyIdentity = target.accountType === 'agency' ? { accountType: 'agency' } : {};
  const phoenixIdentity = typeof target.phoenixUid === 'string' && target.phoenixUid ? { phoenixUid: target.phoenixUid } : {};
  // Authorization is complete: mint the token and record the audit entry concurrently.
  const [customToken] = await Promise.all([
    auth.createCustomToken(id, { role, tenantId: target.tenantId, impersonatedBy: user.uid, ...agencyIdentity, ...phoenixIdentity }),
    db.collection('userManagementAudit').add({ actorId: user.uid, type: 'user.impersonated', userId: id, tenantId: target.tenantId, createdAt: new Date().toISOString() }),
  ]);
  return { customToken, role, user: { id, name: target.name || target.email, email: target.email || target.contactEmail || '', ...(target.avatar ? { avatar: target.avatar } : {}), ...agencyIdentity }, tenant: { id: target.tenantId, name: target.tenantName || 'Your workspace' } };
}
