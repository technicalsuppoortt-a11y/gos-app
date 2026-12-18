import { createHash, randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { agencyLandingWrites } from './agency-workspace.js';
import { executeBilling } from './billing-engine.js';
import { assertEmailNotRegistered } from './email-uniqueness.js';
import { isSuspended } from './super-admin.js';

export const ALL_ADMIN_PERMISSION_IDS = [
  'dashboard',
  'tools',
  'users',
  'admin-center',
  'business-assets',
  'plans',
  'conversations',
  'analytics',
  'support',
  'settings',
  'admin-settings:workspace',
  'admin-settings:security',
  'admin-settings:integrations',
  'admin-settings:domains',
  'admin-settings:transactions',
  'admin-settings:events',
];

const ADMIN_SETTINGS_IDS = ALL_ADMIN_PERMISSION_IDS.filter(id =>
  id.startsWith('admin-settings:'),
);
const validAdminPermSet = new Set(ALL_ADMIN_PERMISSION_IDS);

export function sanitizeAdminPermissions(raw) {
  if (!Array.isArray(raw)) return [...ALL_ADMIN_PERMISSION_IDS];
  if (raw.includes('*')) return [...ALL_ADMIN_PERMISSION_IDS];
  const set = new Set(
    raw.filter(id => typeof id === 'string' && validAdminPermSet.has(id)),
  );
  const hasGranular = ADMIN_SETTINGS_IDS.some(id => set.has(id));
  if (hasGranular) {
    set.add('settings');
  } else if (set.has('settings')) {
    for (const sid of ADMIN_SETTINGS_IDS) set.add(sid);
  }
  if (set.size === 0) set.add('dashboard');
  return ALL_ADMIN_PERMISSION_IDS.filter(id => set.has(id));
}

export const ALL_USER_PERMISSION_IDS = [
  'home',
  'copilot',
  'funnels',
  'inbox',
  'crm',
  'contacts',
  'follow-up',
  'booking',
  'products',
  'media-storage',
  'analytics',
  'settings:profile',
  'settings:business',
  'settings:domains',
  'settings:email',
  'settings:billing',
  'settings:payment-methods',
  'settings:integrations',
  'settings:team',
  'settings:support-team',
  'settings:pixel',
  'settings:security',
  'settings:privacy',
];

const validUserPermSet = new Set(ALL_USER_PERMISSION_IDS);

export function sanitizeUserPermissions(raw) {
  if (!Array.isArray(raw)) return [...ALL_USER_PERMISSION_IDS];
  if (raw.includes('*')) return [...ALL_USER_PERMISSION_IDS];
  const filtered = Array.from(
    new Set(raw.filter(id => typeof id === 'string' && validUserPermSet.has(id))),
  );
  return filtered.length > 0 ? filtered : ['home'];
}

export function buildUserTabPermissionsMap(allowed) {
  const set = new Set(allowed);
  const hasWildcard = set.has('*');
  const out = {};
  for (const id of ALL_USER_PERMISSION_IDS) {
    out[id] = hasWildcard || set.has(id);
  }
  return out;
}

function cleanText(value, max) {
  return typeof value === 'string' && value.trim().length <= max
    ? value.trim()
    : '';
}

function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validId(value) {
  return typeof value === 'string' && /^[\w-]{1,128}$/.test(value);
}

function transactionStore(db, tx) {
  return {
    get: async path => {
      const snap = await tx.get(typeof db.doc === 'function' ? db.doc(path) : path);
      if (typeof snap?.data === 'function') return snap.data();
      return snap?.exists ? snap.data() : undefined;
    },
    query: async (collectionName, field, value) => {
      if (typeof db.collection !== 'function') return [];
      const snap = await tx.get(db.collection(collectionName).where(field, '==', value));
      return snap.docs ? snap.docs.map(d => ({ ...d.data(), id: d.id })) : [];
    },
    id: () =>
      typeof db.collection === 'function'
        ? db.collection('billingLedger').doc().id
        : `bill_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    commit: writes => {
      for (const [path, data] of writes) {
        if (typeof tx.set === 'function') {
          tx.set(typeof db.doc === 'function' ? db.doc(path) : path, data);
        } else if (typeof tx.update === 'function') {
          tx.update(path, data);
        }
      }
    },
  };
}

async function withRegistrationLock(db, lockId, action) {
  const ref = db.doc(`platformAccountLocks/${lockId}`);
  const token = randomUUID();
  await db.runTransaction(async tx => {
    const current = (await tx.get(ref)).data();
    if (current?.expiresAt > Date.now()) {
      throw new HttpsError(
        'aborted',
        'A registration request is already in progress. Please wait a moment.',
      );
    }
    tx.set(ref, { token, expiresAt: Date.now() + 120000 });
  });
  try {
    return await action();
  } finally {
    await db
      .runTransaction(async tx => {
        if ((await tx.get(ref)).data()?.token === token) tx.delete(ref);
      })
      .catch(() => null);
  }
}

/**
 * Public self-registration callable scoped strictly under the Admin who owns `linkId`.
 * Atomically enforces active status and `maxAccounts` capacity, creates the tenant-scoped
 * account (`USER`, `AGENCY`, or `ADMIN`) with configured trial/permissions, and increments `usedCount`.
 */
export async function registerFromAdminLinkRequest(request, { db, auth }) {
  const input = request?.data ?? {};
  const linkId = cleanText(input.linkId, 80);
  const name = cleanText(input.name, 80);
  const email = cleanText(input.email, 160).toLowerCase();
  const password = input.password;
  const requestId = input.requestId;
  const rawLang =
    typeof input.language === 'string' ? input.language.toLowerCase() : 'en';
  const brandLang = rawLang.startsWith('ar') ? 'ar' : 'en';

  if (!linkId || !/^[a-zA-Z0-9_-]{3,80}$/.test(linkId)) {
    throw new HttpsError('invalid-argument', 'Invalid registration link.');
  }
  if (name.length < 2) {
    throw new HttpsError(
      'invalid-argument',
      'Enter your full name (at least 2 characters).',
    );
  }
  if (!isEmail(email)) {
    throw new HttpsError('invalid-argument', 'Enter a valid email address.');
  }
  if (
    typeof password !== 'string' ||
    password.length < 8 ||
    password.length > 128
  ) {
    throw new HttpsError(
      'invalid-argument',
      'Enter a password between 8 and 128 characters.',
    );
  }
  if (!validId(requestId)) {
    throw new HttpsError(
      'invalid-argument',
      'A valid registration token is required.',
    );
  }

  const uid = createHash('sha256')
    .update(`admin-reg-link:${linkId}:${requestId}`)
    .digest('hex')
    .slice(0, 28);
  const userRef = db.doc(`users/${uid}`);
  const linkRef = db.doc(`settings/adminRegistrationLinks/links/${linkId}`);

  return withRegistrationLock(db, uid, async () => {
    const existing = (await userRef.get()).data();
    if (existing) {
      if (
        existing.email !== email ||
        existing.registrationLinkId !== linkId
      ) {
        throw new HttpsError(
          'already-exists',
          'This registration request token has already been used.',
        );
      }
      return {
        id: uid,
        role: existing.role === 'ADMIN' ? 'ADMIN' : 'USER',
        ...(existing.accountType === 'agency' ? { accountType: 'agency' } : {}),
        tenantId: existing.tenantId,
        planAssigned: true,
      };
    }

    await assertEmailNotRegistered(db, auth, email, uid);

    const now = new Date().toISOString();

    // 1. Atomically validate link state, owner Admin status, and reserve 1 capacity slot
    const reserved = await db.runTransaction(async tx => {
      const linkSnap = await tx.get(linkRef);
      const linkData = linkSnap.data();
      if (!linkSnap.exists || !linkData || linkData.deleted) {
        throw new HttpsError(
          'not-found',
          'This registration link is unavailable or has been deleted.',
        );
      }
      if (linkData.active === false) {
        throw new HttpsError(
          'failed-precondition',
          'Registrations through this link are currently paused.',
        );
      }
      const ownerId = String(linkData.ownerId || '').trim();
      if (!ownerId || ownerId.includes('/')) {
        throw new HttpsError(
          'failed-precondition',
          'This registration link has an invalid workspace owner.',
        );
      }

      if (ownerId !== 'platform') {
        const ownerSnap = await tx.get(db.doc(`users/${ownerId}`));
        const ownerData = ownerSnap.data();
        if (
          !ownerSnap.exists ||
          !ownerData ||
          isSuspended(ownerData) ||
          !['ADMIN', 'SUPER_ADMIN', 'admin', 'super_admin'].includes(
            String(ownerData.role || ''),
          )
        ) {
          throw new HttpsError(
            'failed-precondition',
            'The administrator workspace owning this link is not active.',
          );
        }
      }

      const rawMax = Number(linkData.maxAccounts);
      const maxAccounts =
        linkData.maxAccounts === 0 || linkData.maxAccounts === '0'
          ? 0
          : Number.isFinite(rawMax) && rawMax >= 0
            ? Math.trunc(rawMax)
            : 1;
      const usedCount = Math.max(
        0,
        Math.trunc(Number(linkData.usedCount) || 0),
      );
      if (maxAccounts > 0 && usedCount >= maxAccounts) {
        throw new HttpsError(
          'resource-exhausted',
          'This registration link has reached its maximum account limit.',
        );
      }

      const nextUsed = usedCount + 1;
      tx.update(linkRef, {
        usedCount: nextUsed,
        lastRegisteredAt: now,
        ...(maxAccounts > 0 && nextUsed >= maxAccounts
          ? { limitReachedAt: now }
          : {}),
      });

      return {
        ownerId,
        accountType: String(linkData.accountType || 'USER').toUpperCase(),
        applyFreeTrial: linkData.applyFreeTrial !== false,
        userPermissions: linkData.userPermissions,
        userTemplateId:
          typeof linkData.userTemplateId === 'string'
            ? linkData.userTemplateId
            : null,
        adminPermissions: linkData.adminPermissions,
      };
    });

    const rollbackSlot = async () => {
      await db
        .runTransaction(async tx => {
          const snap = await tx.get(linkRef);
          if (!snap.exists) return;
          const currentUsed = Math.max(
            0,
            Math.trunc(Number(snap.data()?.usedCount) || 0),
          );
          if (currentUsed > 0) {
            tx.update(linkRef, { usedCount: currentUsed - 1 });
          }
        })
        .catch(() => null);
    };

    const ownerId = reserved.ownerId;
    const isAgency = reserved.accountType === 'AGENCY';
    const isAdmin = reserved.accountType === 'ADMIN';
    const targetRole = isAdmin ? 'ADMIN' : 'USER';
    const tenantId = `workspace-${uid}`;
    const workspaceName = `${name}'s workspace`;

    let authCreated = false;
    try {
      await auth.createUser({
        uid,
        email,
        password,
        displayName: name,
        emailVerified: true,
      });
      authCreated = true;
    } catch (err) {
      await rollbackSlot();
      if (
        err?.code === 'auth/email-already-exists' ||
        err?.code === 'auth/uid-already-exists'
      ) {
        throw new HttpsError(
          'already-exists',
          'This email address already has an account. Please sign in instead.',
        );
      }
      throw err;
    }

    const cleanUserPerms = isAgency
      ? sanitizeUserPermissions(reserved.userPermissions)
      : ALL_USER_PERMISSION_IDS;
    const isFullUserAccess = ALL_USER_PERMISSION_IDS.every(id =>
      cleanUserPerms.includes(id),
    );
    const cleanAdminPerms = isAdmin
      ? sanitizeAdminPermissions(reserved.adminPermissions)
      : ALL_ADMIN_PERMISSION_IDS;
    const isFullAdmin = ALL_ADMIN_PERMISSION_IDS.every(id =>
      cleanAdminPerms.includes(id),
    );

    try {
      await auth.setCustomUserClaims(uid, {
        role: targetRole,
        tenantId,
        ...(isAgency ? { accountType: 'agency' } : {}),
        ...(isAdmin
          ? {
              parentAdminId: ownerId,
              allowedAdminTabs: cleanAdminPerms,
            }
          : {}),
      });

      const batch = db.batch();
      const root = db.doc(`tenants/${tenantId}`);

      if (isAgency) {
        const hasAnySettings = cleanUserPerms.some(id =>
          id.startsWith('settings:'),
        );
        const expandedModules = isFullUserAccess
          ? ['*', ...ALL_USER_PERMISSION_IDS, 'settings']
          : hasAnySettings
            ? [...cleanUserPerms, 'settings']
            : [...cleanUserPerms];
        const tabPermissionsMap = buildUserTabPermissionsMap(cleanUserPerms);

        batch.create(userRef, {
          id: uid,
          email,
          name,
          role: 'USER',
          accountType: 'agency',
          tenantId,
          tenantName: workspaceName,
          supportParentId: ownerId,
          billingOwnerId: ownerId,
          createdBy: ownerId,
          ownerId,
          status: 'Active',
          created: now,
          activatedAt: now,
          mfa: false,
          registrationLinkId: linkId,
          signupSource: 'admin_registration_link',
        });

        batch.create(root, {
          name: workspaceName,
          ownerId: uid,
          accountType: 'agency',
          billingOwnerId: ownerId,
          agencyLandingSeeded: true,
        });

        const memberPayload = {
          id: uid,
          name,
          email,
          role: isFullUserAccess ? 'Owner' : 'AgencyUser',
          isOwner: isFullUserAccess,
          active: true,
          status: 'Active',
          preset: isFullUserAccess ? 'full' : 'custom',
          permissions: expandedModules,
          allowedModules: expandedModules,
          tabPermissions: tabPermissionsMap,
          activatedAt: now,
          updatedAt: now,
          updatedBy: ownerId,
          deleted: false,
        };

        batch.create(
          db.doc(`tenants/${tenantId}/members/${uid}`),
          memberPayload,
        );
        batch.set(
          db.doc(`settings/team_${tenantId}/members/${uid}`),
          memberPayload,
          { merge: true },
        );
        batch.set(
          db.doc(`settings/agencyUserPermissions/users/${uid}`),
          {
            userId: uid,
            tenantId,
            name,
            email,
            permissions: cleanUserPerms,
            isFullAccess: isFullUserAccess,
            templateId: reserved.userTemplateId,
            copiedFromUserId: null,
            copiedFromName: null,
            updatedAt: now,
            updatedBy: ownerId,
            deleted: false,
          },
          { merge: true },
        );

        for (const [assetRef, assetValue] of agencyLandingWrites(
          root,
          ownerId,
          now,
          brandLang,
        )) {
          batch.create(assetRef, assetValue);
        }
      } else if (isAdmin) {
        batch.create(userRef, {
          id: uid,
          email,
          name,
          role: 'ADMIN',
          tenantId,
          tenantName: workspaceName,
          parentAdminId: ownerId,
          supportParentId: ownerId,
          createdBy: ownerId,
          ownerId,
          adminPermissions: cleanAdminPerms,
          status: 'Active',
          created: now,
          activatedAt: now,
          mfa: false,
          registrationLinkId: linkId,
          signupSource: 'admin_registration_link',
        });

        batch.create(root, {
          name: workspaceName,
          ownerId: uid,
          supportParentId: ownerId,
        });

        batch.create(db.doc(`tenants/${tenantId}/members/${uid}`), {
          name,
          email,
          role: 'Owner',
          status: 'Active',
          active: true,
          permissions: ['*'],
          activatedAt: now,
        });

        batch.set(
          db.doc(`settings/adminUserPermissions/users/${uid}`),
          {
            userId: uid,
            tenantId,
            name,
            email,
            permissions: cleanAdminPerms,
            isFullAccess: isFullAdmin,
            ownerId,
            updatedAt: now,
            updatedBy: ownerId,
            deleted: false,
          },
          { merge: true },
        );
      } else {
        // Standard USER sub-account strictly under ownerId
        batch.create(userRef, {
          id: uid,
          email,
          name,
          role: 'USER',
          tenantId,
          tenantName: workspaceName,
          supportParentId: ownerId,
          createdBy: ownerId,
          ownerId,
          status: 'Active',
          created: now,
          activatedAt: now,
          mfa: false,
          applyFreePlan: reserved.applyFreeTrial,
          registrationLinkId: linkId,
          signupSource: 'admin_registration_link',
        });

        batch.create(root, {
          name: workspaceName,
          ownerId: uid,
          supportParentId: ownerId,
        });

        batch.create(db.doc(`tenants/${tenantId}/members/${uid}`), {
          name,
          email,
          role: 'Owner',
          status: 'Active',
          active: true,
          permissions: ['*'],
          activatedAt: now,
        });
      }

      batch.create(db.collection('userManagementAudit').doc(), {
        actorId: ownerId,
        userId: uid,
        role: targetRole,
        ...(isAgency ? { accountType: 'agency' } : {}),
        registrationLinkId: linkId,
        type: 'user.registered_via_link',
        createdAt: FieldValue.serverTimestamp(),
      });

      await batch.commit();
    } catch (error) {
      if (authCreated) {
        await auth.deleteUser(uid).catch(() => null);
      }
      await rollbackSlot();
      throw error;
    }

    // Auto-assign Admin's Free Trial / Free Plan when accountType === 'USER' and applyFreeTrial === true
    let planAssigned = false;
    if (!isAgency && !isAdmin && reserved.applyFreeTrial) {
      try {
        await db.runTransaction(async tx => {
          const store = transactionStore(db, tx);
          const billingActor = {
            uid,
            role: 'USER',
            name,
            email,
            supportParentId: ownerId,
          };
          const initResult = await executeBilling(
            'initializeAccountPlan',
            { subscriberId: uid },
            billingActor,
            store,
            now,
          );
          planAssigned = Boolean(initResult?.assigned);
        });
      } catch (err) {
        console.warn(
          'Free trial auto-assignment skipped on registration link signup:',
          err?.message,
        );
      }
    }

    return {
      id: uid,
      role: targetRole,
      ...(isAgency ? { accountType: 'agency' } : {}),
      tenantId,
      planAssigned,
    };
  });
}
