import { agencyBillingOwnerId } from './agency-billing.js';
import { mayManageUser } from './policy.js';

export function normalizePaymentRole(user) {
  const raw = String(user?.role || '').trim().toUpperCase();
  if (raw === 'OWNER') return 'USER';
  if (raw) return raw;
  return user?.uid ? 'USER' : '';
}

/**
 * Checks whether an ADMIN may manage a `scope: 'user'` payment target.
 * Allows the admin's own personal workspace or sub-accounts owned by this admin.
 */
export async function canAdminManageUserTarget(db, user, targetId, reader = ref => ref.get()) {
  if (!user?.uid || normalizePaymentRole(user) !== 'ADMIN') return false;
  const cleanTarget = String(targetId || '').trim();
  if (!cleanTarget || cleanTarget.includes('/')) return false;
  const bareTarget = cleanTarget.replace(/^workspace-/, '');
  const bareUserTenant = String(user.tenantId || '').replace(/^workspace-/, '');
  if (
    cleanTarget === user.uid ||
    cleanTarget === user.tenantId ||
    bareTarget === user.uid ||
    (bareUserTenant && bareTarget === bareUserTenant)
  ) {
    return true;
  }
  if (!db || typeof db.doc !== 'function') return false;
  const snap = await Promise.resolve(reader(db.doc(`users/${bareTarget}`))).catch(() => null);
  const target = snap?.data?.();
  if (!target) return false;
  const ownerId = agencyBillingOwnerId(target);
  if (ownerId && ownerId === user.uid) return true;
  if (target.accountType === 'agency') return false;
  if (target.supportParentId && target.supportParentId !== user.uid) return false;
  if (target.parentAdminId && target.parentAdminId !== user.uid) return false;
  if (target.createdBy && target.createdBy !== user.uid) return false;
  if (target.ownerId && target.ownerId !== user.uid) return false;
  return mayManageUser({ ...user, role: 'ADMIN' }, { ...target, id: bareTarget });
}
