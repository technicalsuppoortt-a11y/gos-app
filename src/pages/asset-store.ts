import { pendingDomains } from '../backend/pendingDomains';
import { store } from '../store';
import { cloudStorage, readCachedAssetsWorkspace } from '../backend/workspace';
import { useSyncExternalStore, type SetStateAction } from 'react';
import { readWorkspace, storageKey, type Asset, type Domain, type Workspace } from './asset-model';
import { showToast } from '../utils/toast';
import { backendError } from '../backend/firebase';

let workspace: Workspace | null = null;
let lastCachedAssetsRef: unknown[] | null = null;
let lastCachedDomainsRef: unknown[] | null = null;
let lastPendingSignature = '';
const scope = () => store.getState().auth.tenant?.id ?? '';
const withPending = (value: Workspace): Workspace => {
  const pending = pendingDomains(scope());
  return pending.length ? { ...value, domains: [...value.domains.filter(item => !pending.some(local => local.id === item.id)), ...pending] } : value;
};
const readFastWorkspace = (): Workspace => {
  const cached = readCachedAssetsWorkspace();
  if (cached) {
    return { assets: cached.assets as Asset[], domains: cached.domains as Domain[] };
  }
  return readWorkspace();
};
const refreshWorkspaceIfChanged = (): boolean => {
  const pending = pendingDomains(scope());
  const pendingSig = pending.length ? pending.map(d => `${d.id}:${d.status}`).join('|') : '';
  const cached = readCachedAssetsWorkspace();
  if (
    cached &&
    workspace &&
    cached.assets === lastCachedAssetsRef &&
    cached.domains === lastCachedDomainsRef &&
    pendingSig === lastPendingSignature
  ) {
    return false;
  }
  const base: Workspace = cached
    ? { assets: cached.assets as Asset[], domains: cached.domains as Domain[] }
    : readWorkspace();
  lastCachedAssetsRef = cached ? cached.assets : null;
  lastCachedDomainsRef = cached ? cached.domains : null;
  lastPendingSignature = pendingSig;
  workspace = withPending(base);
  return true;
};
const snapshot = () => {
  if (!workspace) {
    refreshWorkspaceIfChanged();
  }
  return workspace!;
};
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') window.addEventListener('storage', event => {
  if (event.key === storageKey || event.key === null) {
    if (refreshWorkspaceIfChanged()) {
      listeners.forEach(fn => fn());
    }
  }
});
if (typeof window !== 'undefined') window.addEventListener('gos-pending-domains-change', () => {
  if (refreshWorkspaceIfChanged()) {
    listeners.forEach(fn => fn());
  }
});
export function useAssetWorkspace(): [Workspace, (update: SetStateAction<Workspace>) => Promise<unknown>] {
  const state = useSyncExternalStore(fn => { listeners.add(fn); return () => { listeners.delete(fn); }; }, snapshot, snapshot);
  return [state, update => {
    const currentScope = scope();
    // Guard clause: If workspace ID is temporarily undefined during a refresh cycle,
    // silently wait for the auth/workspace context to hydrate instead of immediately showing an error notification.
    if (!currentScope) {
      return Promise.resolve();
    }
    const current = withPending(readFastWorkspace());
    const next = typeof update === 'function' ? update(current) : update;
    try {
      if (!next || !Array.isArray(next.assets) || !Array.isArray(next.domains)) {
        return Promise.resolve();
      }
      const validAssets = next.assets.filter(a => a && typeof a.id === 'string' && a.id.trim());
      const validDomains = next.domains.filter(d => d && typeof d.id === 'string' && d.id.trim());
      const sanitizedNext = { ...next, assets: validAssets, domains: validDomains };

      // cloudStorage publishes both collections atomically into its in-memory
      // cache before the backend write. Observe asynchronous failures as well.
      const local = pendingDomains(currentScope), raw = readFastWorkspace();
      const persisted = { ...sanitizedNext, domains: sanitizedNext.domains.flatMap(domain => {
        if (!local.some(item => item.id === domain.id)) return [domain];
        const saved = raw.domains.find(item => item.id === domain.id);
        return saved ? [saved] : [];
      }) };
      const previousWorkspace = workspace;
      const pending = cloudStorage.setItem(storageKey, JSON.stringify(persisted));
      lastCachedAssetsRef = null;
      lastCachedDomainsRef = null;
      workspace = withPending(sanitizedNext);
      void pending.catch(error => {
        const code = String((error as { code?: string })?.code || '');
        const msg = error instanceof Error ? error.message : String(error || '');
        if (/workspace changed/i.test(msg)) return;
        const isPermissionFailure =
          code === 'permission-denied' ||
          code === 'unauthenticated' ||
          /permission|insufficient|unauthorized/i.test(msg);
        lastCachedAssetsRef = null;
        lastCachedDomainsRef = null;
        workspace = isPermissionFailure && previousWorkspace ? withPending(previousWorkspace) : withPending(readFastWorkspace());
        listeners.forEach(fn => fn());
        if (/workspace is still loading/i.test(msg)) {
          showToast.error('Your workspace is still loading. Please try again.');
          return;
        }
        showToast.error(backendError(error));
      });
      listeners.forEach(fn => fn());
      return pending;
    } catch (error) {
      lastCachedAssetsRef = null;
      lastCachedDomainsRef = null;
      workspace = withPending(readFastWorkspace());
      listeners.forEach(fn => fn());
      const msg = error instanceof Error ? error.message : String(error || '');
      if (/workspace changed/i.test(msg)) {
        return Promise.resolve();
      }
      if (/workspace is still loading/i.test(msg)) {
        showToast.error('Your workspace is still loading. Please try again.');
      } else {
        showToast.error(backendError(error));
      }
      const pending = Promise.reject(error);
      void pending.catch(() => {});
      return pending;
    }
  }];
}
