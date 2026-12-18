import { HttpsError } from 'firebase-functions/v2/https';

export const DUPLICATE_EMAIL_MESSAGE = 'This email already has an account.';

export function normalizeAccountEmail(raw) {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

function isDeletedUserDoc(data) {
  if (!data || typeof data !== 'object') return false;
  if (data.deletedAt || data.deleted === true) return true;
  return String(data.status || '').trim().toLowerCase() === 'deleted';
}

/**
 * Enforces strict single-account-per-email uniqueness across both Firebase Auth
 * and Firestore `users` records before provisioning or updating an account email.
 */
export async function assertEmailNotRegistered(db, auth, rawEmail, excludeUid = '') {
  const cleanEmail = normalizeAccountEmail(rawEmail);
  if (!cleanEmail) return cleanEmail;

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
      // Allow re-entrant retry of a disabled identity sharing the exact excluded uid only.
      throw new HttpsError('already-exists', DUPLICATE_EMAIL_MESSAGE);
    }
  }

  if (db && typeof db.collection === 'function') {
    const usersCol = db.collection('users');
    if (usersCol && typeof usersCol.where === 'function') {
      const snap = await usersCol.where('email', '==', cleanEmail).limit(5).get();
      const conflict = (snap?.docs || []).find(doc => {
        if (!doc || doc.id === excludeUid) return false;
        const data = typeof doc.data === 'function' ? doc.data() : {};
        return !isDeletedUserDoc(data);
      });
      if (conflict) {
        throw new HttpsError('already-exists', DUPLICATE_EMAIL_MESSAGE);
      }
    }
  }

  return cleanEmail;
}
