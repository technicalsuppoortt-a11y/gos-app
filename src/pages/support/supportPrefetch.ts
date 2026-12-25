import { Timestamp } from 'firebase/firestore';
import { callBackend } from '../../backend/firebase';
import { registerScopedCacheClearer } from '../../backend/bootCache';
import type { Contact, Room } from './support-model';

const CONTACTS_TIMEOUT_MS = 12000;
const CONTACTS_MEM_FRESH_MS = 60_000;
const SUPPORT_SWR_TTL_MS = 15 * 60 * 1000;
const CONTACTS_SWR_PREFIX = 'gos.support.contacts.v2:';
const ROOMS_SWR_PREFIX = 'gos.support.rooms.v1:';

const inFlight = new Map<string, Promise<Contact[]>>();
const resolvedContactsCache = new Map<string, { contacts: Contact[]; ts: number }>();

registerScopedCacheClearer(() => {
  inFlight.clear();
  resolvedContactsCache.clear();
});

function contactsCacheKey(uid: string, role: string, tenantId = '') {
  return `${uid}:${tenantId}:${role}`;
}

function roomsStorageKey(uid: string, tenantId = '') {
  return `${ROOMS_SWR_PREFIX}${uid}:${tenantId}`;
}

function contactsStorageKey(uid: string, role: string, tenantId = '') {
  return `${CONTACTS_SWR_PREFIX}${uid}:${tenantId}:${role}`;
}

export function readCachedSupportContacts(uid: string, role: string, tenantId = ''): Contact[] | null {
  if (!uid || !role) return null;
  const key = contactsCacheKey(uid, role, tenantId);
  const mem = resolvedContactsCache.get(key);
  if (mem && Date.now() - mem.ts <= SUPPORT_SWR_TTL_MS) {
    return mem.contacts;
  }
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(contactsStorageKey(uid, role, tenantId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { contacts?: Contact[]; ts?: number };
    if (!parsed || typeof parsed.ts !== 'number' || Date.now() - parsed.ts > SUPPORT_SWR_TTL_MS) return null;
    if (!Array.isArray(parsed.contacts)) return null;
    resolvedContactsCache.set(key, { contacts: parsed.contacts, ts: parsed.ts });
    return parsed.contacts;
  } catch {
    return null;
  }
}

export function writeCachedSupportContacts(uid: string, role: string, contacts: Contact[], tenantId = ''): void {
  if (!uid || !role) return;
  const key = contactsCacheKey(uid, role, tenantId);
  const ts = Date.now();
  resolvedContactsCache.set(key, { contacts, ts });
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(contactsStorageKey(uid, role, tenantId), JSON.stringify({ contacts, ts }));
  } catch {
    /* ignore storage quota errors */
  }
}

interface SerializedRoom {
  id: string;
  lastMessage: string;
  lastMessageId?: string;
  lastAuthorId?: string;
  hiddenPreviewFor?: string[];
  updatedAtMs?: number;
  readAtMs?: Record<string, number>;
}

export function readCachedSupportRooms(uid: string, tenantId = ''): Room[] | null {
  if (!uid) return null;
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(roomsStorageKey(uid, tenantId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { rooms?: SerializedRoom[]; ts?: number };
    if (!parsed || typeof parsed.ts !== 'number' || Date.now() - parsed.ts > SUPPORT_SWR_TTL_MS) return null;
    if (!Array.isArray(parsed.rooms)) return null;
    return parsed.rooms.map(item => {
      const readAt: Record<string, Timestamp> | undefined = item.readAtMs
        ? Object.fromEntries(
            Object.entries(item.readAtMs)
              .filter(([, ms]) => typeof ms === 'number' && Number.isFinite(ms))
              .map(([memberUid, ms]) => [memberUid, Timestamp.fromMillis(ms)]),
          )
        : undefined;
      return {
        id: item.id,
        lastMessage: item.lastMessage ?? '',
        ...(item.lastMessageId ? { lastMessageId: item.lastMessageId } : {}),
        ...(item.lastAuthorId ? { lastAuthorId: item.lastAuthorId } : {}),
        ...(Array.isArray(item.hiddenPreviewFor) ? { hiddenPreviewFor: item.hiddenPreviewFor } : {}),
        ...(typeof item.updatedAtMs === 'number' && Number.isFinite(item.updatedAtMs)
          ? { updatedAt: Timestamp.fromMillis(item.updatedAtMs) }
          : {}),
        ...(readAt ? { readAt } : {}),
      };
    });
  } catch {
    return null;
  }
}

export function writeCachedSupportRooms(uid: string, tenantId: string, rooms: Room[]): void {
  if (!uid) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const serialized: SerializedRoom[] = rooms.slice(0, 100).map(room => {
      const updatedAtMs = room.updatedAt?.toMillis?.();
      const readAtMs = room.readAt
        ? Object.fromEntries(
            Object.entries(room.readAt)
              .map(([memberUid, ts]) => [memberUid, ts?.toMillis?.()] as const)
              .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1])),
          )
        : undefined;
      return {
        id: room.id,
        lastMessage: room.lastMessage ?? '',
        ...(room.lastMessageId ? { lastMessageId: room.lastMessageId } : {}),
        ...(room.lastAuthorId ? { lastAuthorId: room.lastAuthorId } : {}),
        ...(Array.isArray(room.hiddenPreviewFor) ? { hiddenPreviewFor: room.hiddenPreviewFor } : {}),
        ...(typeof updatedAtMs === 'number' && Number.isFinite(updatedAtMs) ? { updatedAtMs } : {}),
        ...(readAtMs && Object.keys(readAtMs).length > 0 ? { readAtMs } : {}),
      };
    });
    localStorage.setItem(roomsStorageKey(uid, tenantId), JSON.stringify({ rooms: serialized, ts: Date.now() }));
  } catch {
    /* ignore storage quota errors */
  }
}

/**
 * Starts the `supportChat` contacts request once per `(uid, tenantId, role)` so SupportChat
 * can consume the cached or in-flight response without waiting for layout/membership setup.
 */
export function prefetchSupportContacts(uid: string, role: string, tenantId = ''): Promise<Contact[]> {
  if (!uid || !role) return Promise.resolve([]);
  const key = contactsCacheKey(uid, role, tenantId);
  const mem = resolvedContactsCache.get(key);
  if (mem && Date.now() - mem.ts < CONTACTS_MEM_FRESH_MS) {
    return Promise.resolve(mem.contacts);
  }
  const existing = inFlight.get(key);
  if (existing) return existing;

  const pending = callBackend<{ contacts: Contact[] }>(
    'supportChat',
    { operation: 'contacts' },
    CONTACTS_TIMEOUT_MS,
  )
    .then(r => {
      const next = Array.isArray(r?.contacts) ? r.contacts : [];
      writeCachedSupportContacts(uid, role, next, tenantId);
      return next;
    })
    .finally(() => {
      if (inFlight.get(key) === pending) inFlight.delete(key);
    });

  inFlight.set(key, pending);
  return pending;
}

/**
 * Returns a fresh cached or existing in-flight contacts request when `forceRefresh` is false,
 * or triggers a fresh backend fetch otherwise.
 */
export function fetchSupportContacts(
  uid: string,
  role: string,
  forceRefresh = false,
  tenantId = '',
): Promise<Contact[]> {
  if (!uid || !role) return Promise.resolve([]);
  const key = contactsCacheKey(uid, role, tenantId);
  if (forceRefresh) {
    inFlight.delete(key);
    resolvedContactsCache.delete(key);
  }
  return prefetchSupportContacts(uid, role, tenantId);
}
