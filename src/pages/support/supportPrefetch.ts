import { callBackend } from '../../backend/firebase';
import type { Contact } from './support-model';

const CONTACTS_TIMEOUT_MS = 20000;
const inFlight = new Map<string, Promise<Contact[]>>();

function cacheKey(uid: string, role: string) {
  return `${uid}:${role}`;
}

/**
 * Starts the `supportChat` contacts request once per `(uid, role)` so SupportChat
 * can consume the in-flight response without waiting for layout/membership setup.
 */
export function prefetchSupportContacts(uid: string, role: string): Promise<Contact[]> {
  if (!uid || !role) return Promise.resolve([]);
  const key = cacheKey(uid, role);
  const existing = inFlight.get(key);
  if (existing) return existing;

  const pending = callBackend<{ contacts: Contact[] }>(
    'supportChat',
    { operation: 'contacts' },
    CONTACTS_TIMEOUT_MS,
  )
    .then(r => (Array.isArray(r?.contacts) ? r.contacts : []))
    .finally(() => {
      if (inFlight.get(key) === pending) inFlight.delete(key);
    });

  inFlight.set(key, pending);
  return pending;
}

/**
 * Returns an existing in-flight contacts request when `forceRefresh` is false,
 * or triggers a fresh backend fetch otherwise.
 */
export function fetchSupportContacts(
  uid: string,
  role: string,
  forceRefresh = false,
): Promise<Contact[]> {
  if (forceRefresh && uid && role) {
    inFlight.delete(cacheKey(uid, role));
  }
  return prefetchSupportContacts(uid, role);
}
