import { createHash, randomUUID } from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';

export const EMAIL_ALREADY_EXISTS_IN_SCOPE = 'EMAIL_ALREADY_EXISTS_IN_SCOPE';
export const EMAIL_ALREADY_REGISTERED_GLOBALLY = 'EMAIL_ALREADY_REGISTERED_GLOBALLY';

export const SAME_SCOPE_EMAIL_MESSAGE = 'This email address is already registered under this admin.';
export const GLOBAL_AUTH_EMAIL_MESSAGE =
  'This email address is already registered to another account on the platform. Please sign in with it or use a different email address.';
export const DUPLICATE_EMAIL_MESSAGE = SAME_SCOPE_EMAIL_MESSAGE;

export const SCOPED_EMAIL_LOCKS_COLLECTION = 'scopedEmailLocks';
const CLAIM_TTL_MS = 120000;

export function normalizeAccountEmail(raw) {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

export function normalizeScopeOwnerId(raw) {
  if (typeof raw !== 'string') return 'platform';
  const cleaned = raw.trim();
  if (!cleaned || cleaned.includes('/')) return 'platform';
  return cleaned;
}

export function isDeletedUserDoc(data) {
  if (!data || typeof data !== 'object') return false;
  if (data.deletedAt || data.deleted === true) return true;
  return String(data.status || '').trim().toLowerCase() === 'deleted';
}

/**
 * Resolves the canonical parent/admin scope key for an existing `users/{uid}` document
 * so legacy accounts created before `scopedEmailLocks` remain protected against duplicates.
 */
export function resolveExistingUserScopeOwnerId(data) {
  if (!data || typeof data !== 'object') return 'platform';
  if (typeof data.scopeOwnerId === 'string' && data.scopeOwnerId.trim() && !data.scopeOwnerId.includes('/')) {
    return data.scopeOwnerId.trim();
  }
  const role = String(data.role || '').trim().toUpperCase();
  if (['SUPER_ADMIN', 'PLATFORM_SUPPORT', 'PLATFORM_FINANCE'].includes(role)) {
    return 'platform';
  }
  if (role === 'ADMIN') {
    const explicitParent = String(data.parentAdminId || data.resellerParentId || '').trim();
    if (explicitParent && !explicitParent.includes('/')) return explicitParent;
    const owner = String(data.ownerId || '').trim();
    if (owner && !owner.includes('/')) return owner;
    // Platform-created Admins from super-admin.js / admin-trial-signup.js belong to the `platform` scope.
    if (!data.registrationLinkId && data.defaultAgencyUserId) return 'platform';
    const support = String(data.supportParentId || '').trim();
    if (support && !support.includes('/')) return support;
    return 'platform';
  }
  const parent = String(
    data.ownerAdminId ||
      data.ownerId ||
      data.billingOwnerId ||
      data.supportParentId ||
      data.createdBy ||
      '',
  ).trim();
  if (parent && !parent.includes('/')) return parent;
  if (typeof data.tenantId === 'string' && data.tenantId.trim() && !data.tenantId.includes('/')) {
    return data.tenantId.trim();
  }
  return 'platform';
}

export function scopedEmailLockId(scopeOwnerId, rawEmail) {
  const cleanScope = normalizeScopeOwnerId(scopeOwnerId);
  const cleanEmail = normalizeAccountEmail(rawEmail);
  return createHash('sha256').update(`${cleanScope}:${cleanEmail}`).digest('hex');
}

export function scopedEmailLockRef(db, scopeOwnerId, rawEmail) {
  if (!db || typeof db.doc !== 'function') return null;
  const lockId = scopedEmailLockId(scopeOwnerId, rawEmail);
  return db.doc(`${SCOPED_EMAIL_LOCKS_COLLECTION}/${lockId}`);
}

export function createScopedEmailError(code = EMAIL_ALREADY_EXISTS_IN_SCOPE) {
  if (code === EMAIL_ALREADY_REGISTERED_GLOBALLY) {
    return new HttpsError('already-exists', GLOBAL_AUTH_EMAIL_MESSAGE, {
      code: EMAIL_ALREADY_REGISTERED_GLOBALLY,
      scope: 'global_auth',
    });
  }
  return new HttpsError('already-exists', SAME_SCOPE_EMAIL_MESSAGE, {
    code: EMAIL_ALREADY_EXISTS_IN_SCOPE,
    scope: 'same_admin',
  });
}

export function buildActiveScopedEmailLock(claim, uid, extra = {}) {
  const now = new Date().toISOString();
  return {
    scopeOwnerId: claim.scopeOwnerId,
    normalizedEmail: claim.normalizedEmail,
    uid: String(uid || claim.uid || '').trim(),
    role: extra.role || claim.role || '',
    status: 'active',
    createdAt: claim.createdAt || now,
    updatedAt: now,
  };
}

function docMatchesScope(docId, data, cleanScope) {
  if (!data || isDeletedUserDoc(data)) return false;
  if (docId && docId === cleanScope) return true;
  return resolveExistingUserScopeOwnerId(data) === cleanScope;
}

async function queryUsersByEmail(db, tx, cleanEmail) {
  if (!db || typeof db.collection !== 'function') return [];
  const usersCol = db.collection('users');
  if (!usersCol || typeof usersCol.where !== 'function') return [];
  const q = usersCol.where('email', '==', cleanEmail).limit(10);
  if (tx && typeof tx.get === 'function') {
    try {
      const snap = await tx.get(q);
      return snap?.docs || [];
    } catch {
      // Fallback for lightweight unit-test transaction mocks that only support DocumentReference.
    }
  }
  const snap = await q.get();
  return snap?.docs || [];
}

/**
 * Atomically claims `(scopeOwnerId, normalizedEmail)` inside a Firestore transaction
 * before any Firebase Auth user is created, link counter incremented, or credit deducted.
 *
 * - Rejects concurrent or existing same-scope duplicates with `EMAIL_ALREADY_EXISTS_IN_SCOPE`.
 * - Rejects global single-pool Firebase Auth collisions from a different admin with
 *   `EMAIL_ALREADY_REGISTERED_GLOBALLY` (and releases the in-flight claim immediately).
 */
export async function claimScopedEmailLock(
  db,
  auth,
  { scopeOwnerId = 'platform', email, uid = '', role = '', excludeUid = '' } = {},
) {
  const cleanEmail = normalizeAccountEmail(email);
  const cleanScope = normalizeScopeOwnerId(scopeOwnerId);
  if (!cleanEmail) {
    return {
      lockRef: null,
      lockId: '',
      scopeOwnerId: cleanScope,
      normalizedEmail: '',
      uid: String(uid || '').trim(),
      role,
      token: '',
      createdAt: new Date().toISOString(),
      claimed: false,
    };
  }

  const candidateUid = String(uid || `pending:${randomUUID()}`).trim();
  const token = randomUUID();
  const now = new Date().toISOString();
  const lockId = scopedEmailLockId(cleanScope, cleanEmail);
  const lockRef = scopedEmailLockRef(db, cleanScope, cleanEmail);

  let claimed = false;

  if (db && typeof db.runTransaction === 'function' && lockRef) {
    await db.runTransaction(async tx => {
      const lockSnap = await tx.get(lockRef);
      if (lockSnap?.exists) {
        const lockData = typeof lockSnap.data === 'function' ? lockSnap.data() || {} : {};
        const lockUid = String(lockData.uid || '').trim();
        const sameExcludedUid = Boolean(excludeUid && lockUid && lockUid === excludeUid);
        if (!sameExcludedUid) {
          const isClaiming = lockData.status === 'claiming';
          const claimStillLive = isClaiming && Number(lockData.expiresAt || 0) > Date.now();
          if (claimStillLive) {
            throw createScopedEmailError(EMAIL_ALREADY_EXISTS_IN_SCOPE);
          }
          if (!isClaiming) {
            // Self-heal stale locks if the owning user document was deleted outside normal handlers.
            if (lockUid && !lockUid.startsWith('pending:') && typeof db.doc === 'function') {
              const ownerSnap = await tx.get(db.doc(`users/${lockUid}`));
              const ownerData = ownerSnap?.exists && typeof ownerSnap.data === 'function' ? ownerSnap.data() : null;
              if (ownerData && !isDeletedUserDoc(ownerData)) {
                throw createScopedEmailError(EMAIL_ALREADY_EXISTS_IN_SCOPE);
              }
            } else {
              throw createScopedEmailError(EMAIL_ALREADY_EXISTS_IN_SCOPE);
            }
          }
        }
      }

      // Check existing Firestore users (backward-compatible for legacy accounts without a lock doc).
      const matchingDocs = await queryUsersByEmail(db, tx, cleanEmail);
      for (const doc of matchingDocs) {
        if (!doc || (excludeUid && doc.id === excludeUid)) continue;
        const data = typeof doc.data === 'function' ? doc.data() : {};
        if (docMatchesScope(doc.id, data, cleanScope)) {
          throw createScopedEmailError(EMAIL_ALREADY_EXISTS_IN_SCOPE);
        }
      }

      tx.set(lockRef, {
        scopeOwnerId: cleanScope,
        normalizedEmail: cleanEmail,
        uid: candidateUid,
        role: role || '',
        status: 'claiming',
        token,
        expiresAt: Date.now() + CLAIM_TTL_MS,
        createdAt: now,
        updatedAt: now,
      });
    });
    claimed = true;
  } else if (db && typeof db.collection === 'function') {
    const matchingDocs = await queryUsersByEmail(db, null, cleanEmail);
    for (const doc of matchingDocs) {
      if (!doc || (excludeUid && doc.id === excludeUid)) continue;
      const data = typeof doc.data === 'function' ? doc.data() : {};
      if (docMatchesScope(doc.id, data, cleanScope)) {
        throw createScopedEmailError(EMAIL_ALREADY_EXISTS_IN_SCOPE);
      }
    }
  }

  const claim = {
    lockRef,
    lockId,
    scopeOwnerId: cleanScope,
    normalizedEmail: cleanEmail,
    uid: candidateUid,
    role: role || '',
    token,
    createdAt: now,
    claimed,
  };

  // Validate against single-pool Firebase Auth outside the Firestore transaction.
  if (auth && typeof auth.getUserByEmail === 'function') {
    let existingAuth = null;
    try {
      existingAuth = await auth.getUserByEmail(cleanEmail);
    } catch (error) {
      if (error?.code !== 'auth/user-not-found') {
        await releaseScopedEmailLock(db, claim);
        throw error;
      }
    }
    if (existingAuth && existingAuth.uid !== excludeUid) {
      await releaseScopedEmailLock(db, claim);
      // Also inspect the existing Auth user's Firestore doc to catch legacy mixed-case email rows in the same scope.
      if (db && typeof db.doc === 'function') {
        const existingDocSnap = await db.doc(`users/${existingAuth.uid}`).get().catch(() => null);
        const existingData = existingDocSnap?.exists ? existingDocSnap.data() : null;
        if (existingData && docMatchesScope(existingAuth.uid, existingData, cleanScope)) {
          throw createScopedEmailError(EMAIL_ALREADY_EXISTS_IN_SCOPE);
        }
      }
      throw createScopedEmailError(EMAIL_ALREADY_REGISTERED_GLOBALLY);
    }
  }

  return claim;
}

export async function finalizeScopedEmailLock(db, claim, uid, extra = {}) {
  if (!claim?.lockRef || !claim?.normalizedEmail) return;
  const payload = buildActiveScopedEmailLock(claim, uid, extra);
  if (typeof claim.lockRef.set === 'function') {
    await claim.lockRef.set(payload);
  } else if (db && typeof db.doc === 'function') {
    await db.doc(`${SCOPED_EMAIL_LOCKS_COLLECTION}/${claim.lockId}`).set(payload);
  }
}

/**
 * Safely releases either an in-flight claim (matching `token`) or an active lock (matching `uid`).
 * Never throws when called during rollback or cleanup.
 */
export async function releaseScopedEmailLock(db, claimOrTarget) {
  if (!db || !claimOrTarget) return;
  const lockRef =
    claimOrTarget.lockRef ||
    (claimOrTarget.email || claimOrTarget.normalizedEmail
      ? scopedEmailLockRef(db, claimOrTarget.scopeOwnerId, claimOrTarget.email || claimOrTarget.normalizedEmail)
      : null);
  if (!lockRef) return;

  const expectedToken = claimOrTarget.token || '';
  const expectedUid = String(claimOrTarget.uid || '').trim();

  try {
    if (typeof db.runTransaction === 'function') {
      await db.runTransaction(async tx => {
        const snap = await tx.get(lockRef);
        if (!snap?.exists) return;
        const data = typeof snap.data === 'function' ? snap.data() || {} : {};
        if (expectedToken) {
          if (data.status === 'claiming' && data.token === expectedToken) {
            tx.delete(lockRef);
          }
          return;
        }
        if (!expectedUid || String(data.uid || '').trim() === expectedUid) {
          tx.delete(lockRef);
        }
      });
    } else if (typeof lockRef.delete === 'function') {
      await lockRef.delete();
    }
  } catch (error) {
    console.warn('Scoped email lock release failed:', error?.code || error?.message || error);
  }
}

/**
 * Translates a Firebase Auth `auth/email-already-exists` race error into the accurate
 * structured `HttpsError` (`EMAIL_ALREADY_EXISTS_IN_SCOPE` vs `EMAIL_ALREADY_REGISTERED_GLOBALLY`).
 */
export async function classifyAuthEmailConflictError(
  db,
  error,
  { scopeOwnerId = 'platform', email = '', excludeUid = '' } = {},
) {
  const code = error?.code || '';
  if (code !== 'auth/email-already-exists' && code !== 'auth/uid-already-exists') {
    return error;
  }
  const cleanEmail = normalizeAccountEmail(email);
  const cleanScope = normalizeScopeOwnerId(scopeOwnerId);
  if (cleanEmail && db && typeof db.collection === 'function') {
    try {
      const docs = await queryUsersByEmail(db, null, cleanEmail);
      for (const doc of docs) {
        if (!doc || (excludeUid && doc.id === excludeUid)) continue;
        const data = typeof doc.data === 'function' ? doc.data() : {};
        if (docMatchesScope(doc.id, data, cleanScope)) {
          return createScopedEmailError(EMAIL_ALREADY_EXISTS_IN_SCOPE);
        }
      }
    } catch {
      /* fall through to global conflict */
    }
  }
  return createScopedEmailError(EMAIL_ALREADY_REGISTERED_GLOBALLY);
}

/**
 * Backward-compatible non-locking validator for callers that only perform a read check.
 * Prefer `claimScopedEmailLock` for all account creation and email-update mutations.
 */
export async function assertEmailNotRegistered(db, auth, rawEmail, excludeUid = '', options = {}) {
  const cleanEmail = normalizeAccountEmail(rawEmail);
  if (!cleanEmail) return cleanEmail;
  const cleanScope = normalizeScopeOwnerId(options.scopeOwnerId || 'platform');

  if (db && typeof db.collection === 'function') {
    const docs = await queryUsersByEmail(db, null, cleanEmail);
    for (const doc of docs) {
      if (!doc || (excludeUid && doc.id === excludeUid)) continue;
      const data = typeof doc.data === 'function' ? doc.data() : {};
      if (docMatchesScope(doc.id, data, cleanScope)) {
        throw createScopedEmailError(EMAIL_ALREADY_EXISTS_IN_SCOPE);
      }
    }
  }

  if (auth && typeof auth.getUserByEmail === 'function') {
    let existingAuth = null;
    try {
      existingAuth = await auth.getUserByEmail(cleanEmail);
    } catch (error) {
      if (error?.code !== 'auth/user-not-found') {
        throw error;
      }
    }
    if (existingAuth && existingAuth.uid !== excludeUid) {
      if (db && typeof db.doc === 'function') {
        const snap = await db.doc(`users/${existingAuth.uid}`).get().catch(() => null);
        const data = snap?.exists ? snap.data() : null;
        if (data && docMatchesScope(existingAuth.uid, data, cleanScope)) {
          throw createScopedEmailError(EMAIL_ALREADY_EXISTS_IN_SCOPE);
        }
      }
      throw createScopedEmailError(EMAIL_ALREADY_REGISTERED_GLOBALLY);
    }
  }

  return cleanEmail;
}
