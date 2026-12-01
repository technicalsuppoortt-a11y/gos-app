import { HttpsError } from 'firebase-functions/v2/https';
import { agencyBillingOwnerId } from './agency-billing.js';

// Retained for all existing provisioning callers. Platform content is never a tenant asset.
export function agencyLandingWrites() {
  return [];
}

export async function reconcileAgencyWorkspace(db, user) {
  if (user.role !== 'USER' || user.accountType !== 'agency' || user.status !== 'Active' || !/^[\w-]{1,150}$/.test(user.tenantId ?? '')) {
    throw new HttpsError('permission-denied', 'An active Agency user account is required.');
  }
  const root = db.doc(`tenants/${user.tenantId}`);
  const profileRef = db.doc(`users/${user.uid}`);
  return db.runTransaction(async tx => {
    const [tenant, profile] = await Promise.all([tx.get(root), tx.get(profileRef)]);
    const current = profile.data();
    const workspace = tenant.data();
    if (workspace?.accountType !== 'agency' || workspace.ownerId !== user.uid || current?.accountType !== 'agency' || current.status !== 'Active' || current.tenantId !== root.id) {
      throw new HttpsError('permission-denied', 'This Agency user workspace is unavailable.');
    }
    if (workspace.agencyLandingSeeded && current.billingOwnerId && current.billingOwnerId === workspace.billingOwnerId) return { ready: true };
    const billingOwnerId = agencyBillingOwnerId(current);
    const subscriptionRef = db.doc(`billingSubscriptions/${user.uid}`);
    const subscription = await tx.get(subscriptionRef);
    const now = new Date().toISOString();
    if (billingOwnerId && current.billingOwnerId !== billingOwnerId) tx.update(profileRef, { billingOwnerId });
    tx.update(root, { agencyLandingSeeded: true, ...(billingOwnerId ? { billingOwnerId } : {}) });
    const previous = subscription.data();
    if (['active', 'trialing'].includes(previous?.status)) {
      tx.update(subscriptionRef, { status: 'cancelled', statusBeforeSharedBilling: previous.status, updatedAt: now });
    }
    return { ready: true };
  });
}
