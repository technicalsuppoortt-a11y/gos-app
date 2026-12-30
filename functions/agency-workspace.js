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

function cleanAgencyText(value, maxLen = 120) {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

/**
 * Idempotently provisions an Admin's own default `Agency User` sub-account (`agency-${adminUid}`)
 * inside their `Sub Accounts` list without creating duplicate Firebase Auth email collisions,
 * without deducting any wallet credits (`0 cr`), and without fabricating MRR or subscriptions.
 *
 * Options:
 * - `attachExistingWorkspaceTenantId`: when upgrading an existing `Direct Sales` (`USER`) account
 *   to `ADMIN`, attaches their existing `tenants/${tenantId}` workspace to the default Agency User
 *   so all existing CRM leads, funnels, bookings, and media are preserved with zero data loss.
 */
export async function ensureDefaultAgencySubAccount(db, auth, adminUid, options = {}) {
  const uid = cleanAgencyText(adminUid, 128);
  if (!uid || uid.includes('/')) {
    return { created: false, reason: 'invalid_admin_uid' };
  }

  const adminRef = db.doc(`users/${uid}`);
  const preAdminSnap = await adminRef.get();
  if (!preAdminSnap.exists) {
    return { created: false, reason: 'admin_not_found' };
  }
  const preAdmin = preAdminSnap.data() || {};
  const adminRole = String(preAdmin.role || '').trim().toUpperCase();
  const adminStatus = String(preAdmin.status || 'Active').trim().toLowerCase();
  if (
    adminRole !== 'ADMIN' ||
    preAdmin.accountType === 'agency' ||
    preAdmin.deletedAt ||
    adminStatus === 'deactivated' ||
    adminStatus === 'suspended'
  ) {
    return { created: false, reason: 'not_eligible_admin' };
  }

  const agencyId = cleanAgencyText(preAdmin.defaultAgencyUserId, 140) || `agency-${uid}`;
  const agencyRef = db.doc(`users/${agencyId}`);

  // Fast-path sentinel check: never duplicate or resurrect an intentionally removed default account.
  if (preAdmin.defaultAgencySubAccountSeededAt) {
    return {
      created: false,
      agencyId,
      reason: 'already_seeded',
    };
  }

  const preAgencySnap = await agencyRef.get();
  if (preAgencySnap.exists) {
    const existingAgency = preAgencySnap.data() || {};
    const existingTenantId = cleanAgencyText(existingAgency.tenantId, 140) || `workspace-${agencyId}`;
    const seededAt = existingAgency.created || new Date().toISOString();
    await adminRef.set(
      {
        defaultAgencyUserId: agencyId,
        defaultAgencySubAccountSeededAt: seededAt,
      },
      { merge: true },
    );
    if (auth && typeof auth.getUser === 'function') {
      const authUser = await auth.getUser(agencyId).catch(e => (e?.code === 'auth/user-not-found' ? null : Promise.reject(e)));
      if (!authUser) {
        await auth.createUser({
          uid: agencyId,
          displayName: cleanAgencyText(existingAgency.name || preAdmin.name || 'Agency', 120),
          disabled: false,
        });
      } else if (authUser.disabled) {
        await auth.updateUser(agencyId, { disabled: false }).catch(() => null);
      }
      await auth
        .setCustomUserClaims(agencyId, {
          role: 'USER',
          tenantId: existingTenantId,
          accountType: 'agency',
        })
        .catch(() => null);
    }
    return {
      created: false,
      agencyId,
      tenantId: existingTenantId,
      reason: 'already_exists',
    };
  }

  const adminName = cleanAgencyText(preAdmin.name || preAdmin.displayName || '', 120) || 'Admin';
  const adminEmail = cleanAgencyText(preAdmin.email || preAdmin.contactEmail || '', 160).toLowerCase();
  const baseWorkspaceName =
    cleanAgencyText(preAdmin.businessName || preAdmin.tenantName || '', 100) || `${adminName}'s workspace`;
  const agencyWorkspaceTitle = baseWorkspaceName.toLowerCase().endsWith('agency')
    ? baseWorkspaceName
    : `${baseWorkspaceName} Agency`;

  const requestedAttachTenantId = cleanAgencyText(options.attachExistingWorkspaceTenantId || '', 140);
  let agencyTenantId = `workspace-${agencyId}`;
  if (requestedAttachTenantId && !requestedAttachTenantId.includes('/')) {
    const attachSnap = await db.doc(`tenants/${requestedAttachTenantId}`).get();
    if (attachSnap.exists) {
      agencyTenantId = requestedAttachTenantId;
    }
  }

  // Provision Firebase Auth identity for the Agency User WITHOUT an email address
  // so it never collides with the Admin's own email (`auth/email-already-exists`).
  let authCreatedNow = false;
  if (auth && typeof auth.getUser === 'function') {
    const existingAuth = await auth
      .getUser(agencyId)
      .catch(e => (e?.code === 'auth/user-not-found' ? null : Promise.reject(e)));
    if (!existingAuth) {
      await auth.createUser({
        uid: agencyId,
        displayName: adminName,
        disabled: false,
      });
      authCreatedNow = true;
    } else if (existingAuth.disabled) {
      await auth.updateUser(agencyId, { disabled: false });
    }
    await auth.setCustomUserClaims(agencyId, {
      role: 'USER',
      tenantId: agencyTenantId,
      accountType: 'agency',
    });
  }

  const now = new Date().toISOString();
  const tenantRef = db.doc(`tenants/${agencyTenantId}`);
  const memberRef = tenantRef.collection('members').doc(agencyId);

  try {
    const result = await db.runTransaction(async tx => {
      const [adminSnap, agencySnap, tenantSnap] = await Promise.all([
        tx.get(adminRef),
        tx.get(agencyRef),
        tx.get(tenantRef),
      ]);
      const adminDoc = adminSnap.data() || {};
      if (!adminSnap.exists || String(adminDoc.role || '').toUpperCase() !== 'ADMIN' || adminDoc.deletedAt) {
        return { created: false, agencyId, reason: 'not_eligible_admin' };
      }
      if (adminDoc.defaultAgencySubAccountSeededAt || agencySnap.exists) {
        if (!adminDoc.defaultAgencySubAccountSeededAt) {
          tx.set(
            adminRef,
            {
              defaultAgencyUserId: agencyId,
              defaultAgencySubAccountSeededAt: agencySnap.data()?.created || now,
            },
            { merge: true },
          );
        }
        return {
          created: false,
          agencyId,
          tenantId: agencySnap.data()?.tenantId || agencyTenantId,
          reason: 'already_seeded',
        };
      }

      tx.create(agencyRef, {
        id: agencyId,
        name: adminName,
        contactEmail: adminEmail,
        role: 'USER',
        status: 'Active',
        created: now,
        createdAt: now,
        activatedAt: now,
        createdBy: uid,
        ownerId: uid,
        tenantId: agencyTenantId,
        tenantName: agencyWorkspaceTitle,
        accountType: 'agency',
        defaultAgencyFor: uid,
        isDefaultAgencyAccount: true,
        supportParentId: uid,
        billingOwnerId: uid,
        ...(adminDoc.businessSetupPackage ? { businessSetupPackage: true } : {}),
        ...(adminDoc.officialPlanKey ? { officialPlanKey: adminDoc.officialPlanKey } : {}),
      });

      if (tenantSnap.exists) {
        tx.set(
          tenantRef,
          {
            accountType: 'agency',
            ownerId: agencyId,
            previousOwnerId: uid,
            billingOwnerId: uid,
            agencyLandingSeeded: true,
            updatedAt: now,
          },
          { merge: true },
        );
      } else {
        tx.create(tenantRef, {
          name: agencyWorkspaceTitle,
          ownerId: agencyId,
          accountType: 'agency',
          billingOwnerId: uid,
          agencyLandingSeeded: true,
          created: now,
          createdAt: now,
        });
      }

      tx.set(
        memberRef,
        {
          id: agencyId,
          name: adminName,
          email: adminEmail,
          role: 'Owner',
          isOwner: true,
          status: 'Active',
          active: true,
          permissions: ['*'],
          activatedAt: now,
          updatedAt: now,
          deleted: false,
        },
        { merge: true },
      );

      tx.set(
        adminRef,
        {
          defaultAgencyUserId: agencyId,
          defaultAgencySubAccountSeededAt: now,
        },
        { merge: true },
      );

      return { created: true, agencyId, tenantId: agencyTenantId, reason: 'provisioned' };
    });

    if (!result.created && authCreatedNow && auth && typeof auth.deleteUser === 'function') {
      await auth.deleteUser(agencyId).catch(() => null);
    }
    return result;
  } catch (err) {
    if (authCreatedNow && auth && typeof auth.deleteUser === 'function') {
      await auth.deleteUser(agencyId).catch(() => null);
    }
    throw err;
  }
}
