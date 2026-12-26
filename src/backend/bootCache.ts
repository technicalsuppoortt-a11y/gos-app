import type { StoredAuth } from '../types/auth';

const SESSION_BOOT_PREFIX = 'gos.session.swr.v1:';
const SESSION_BOOT_TTL_MS = 15 * 60 * 1000;

export const SCOPED_CACHE_PREFIXES = [
  SESSION_BOOT_PREFIX,
  'gos.ai.swr.v1:',
  'gos.ai.channels.v1:',
  'gos.followup.overview.v1:',
  'gos.agent.config.v1:',
  'gos.automation.flows.v1:',
  'gos.automation.stats.v1:',
  'gos.support.contacts.v2:',
  'gos.support.rooms.v1:',
  'gos-support-contacts:',
  'gos.platform.tools.v1:',
  'gos.ws.swr.v2:',
  'gos.crm.swr.v1:',
  'gos.ai-status.workspaces.v1',
  'gos.payment-methods.swr.v1:',
  'gos.stripe-connect.swr.v1:',
] as const;

const clearers = new Set<() => void>();

/** Registers an in-memory cache clearing callback invoked on logout or account switch. */
export function registerScopedCacheClearer(fn: () => void): () => void {
  clearers.add(fn);
  return () => {
    clearers.delete(fn);
  };
}

function purgeStorageByPrefixes(storage: Storage | undefined) {
  if (!storage) return;
  const toRemove: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key) continue;
    if (SCOPED_CACHE_PREFIXES.some(prefix => key.startsWith(prefix))) {
      toRemove.push(key);
    }
  }
  for (const key of toRemove) {
    storage.removeItem(key);
  }
}

/** Clears every registered in-memory SWR cache and scoped browser storage entry. */
export function clearAllScopedUserCaches(): void {
  for (const clear of clearers) {
    try {
      clear();
    } catch {
      /* never block logout or account switching on cache cleanup */
    }
  }
  try {
    if (typeof sessionStorage !== 'undefined') purgeStorageByPrefixes(sessionStorage);
  } catch {
    /* ignore restricted storage */
  }
  try {
    if (typeof localStorage !== 'undefined') purgeStorageByPrefixes(localStorage);
  } catch {
    /* ignore restricted storage */
  }
}

export type BootSessionSnapshot = Omit<StoredAuth, 'token'>;

interface StoredBootSessionEnvelope extends BootSessionSnapshot {
  ts: number;
}

/** Reads a minimal, token-free USER boot snapshot for instant shell rendering on reload. */
export function readBootSessionSnapshot(uid: string): BootSessionSnapshot | null {
  if (!uid) return null;
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(`${SESSION_BOOT_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredBootSessionEnvelope> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.ts !== 'number' || Date.now() - parsed.ts > SESSION_BOOT_TTL_MS) return null;
    if (parsed.role !== 'USER') return null;
    if (!parsed.user || parsed.user.id !== uid) return null;
    if (!parsed.tenant?.id) return null;
    if (parsed.user.mustChangePassword || parsed.user.requiresPasswordChange) return null;
    return {
      user: parsed.user,
      role: parsed.role,
      tenant: parsed.tenant,
    };
  } catch {
    return null;
  }
}

/** Persists a minimal, token-free USER boot snapshot in sessionStorage. */
export function writeBootSessionSnapshot(session: StoredAuth): void {
  if (session.role !== 'USER') return;
  if (!session.user?.id || !session.tenant?.id) return;
  if (session.user.mustChangePassword || session.user.requiresPasswordChange) return;
  try {
    if (typeof sessionStorage === 'undefined') return;
    const payload: StoredBootSessionEnvelope = {
      ts: Date.now(),
      user: session.user,
      role: session.role,
      tenant: session.tenant,
    };
    sessionStorage.setItem(`${SESSION_BOOT_PREFIX}${session.user.id}`, JSON.stringify(payload));
  } catch {
    /* ignore storage quota or privacy-mode errors */
  }
}

/** Removes all persisted boot session snapshots from sessionStorage. */
export function clearBootSessionSnapshots(): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const toRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith(SESSION_BOOT_PREFIX)) {
        toRemove.push(key);
      }
    }
    for (const key of toRemove) {
      sessionStorage.removeItem(key);
    }
  } catch {
    /* ignore restricted storage */
  }
}
