import { createContext, useCallback, useContext, useSyncExternalStore } from 'react';

interface ActiveSlotStore {
  activeKey: string | null;
  listeners: Set<() => void>;
}

const activeSlotStores = new Map<string, ActiveSlotStore>();

export const KeepAliveSlotMetaContext = createContext<{ scopeKey: string; slotKey: string } | null>(null);

function getActiveSlotStore(scopeKey: string): ActiveSlotStore {
  let entry = activeSlotStores.get(scopeKey);
  if (!entry) {
    entry = { activeKey: null, listeners: new Set() };
    activeSlotStores.set(scopeKey, entry);
  }
  return entry;
}

/**
 * Updates the active keep-alive slot key synchronously without notifying listeners yet,
 * so newly mounted or reactivated tabs read `true` on their first render frame.
 */
export function setActiveSlotKey(scopeKey: string, nextKey: string | null) {
  const entry = getActiveSlotStore(scopeKey);
  entry.activeKey = nextKey;
}

/** Notifies subscribed keep-alive tabs after paint so detached tabs pause work non-blockingly. */
export function notifyActiveSlotListeners(scopeKey: string) {
  const entry = activeSlotStores.get(scopeKey);
  if (!entry) return;
  entry.listeners.forEach(fn => fn());
}

export function disposeActiveSlotStore(scopeKey: string) {
  activeSlotStores.delete(scopeKey);
}

/**
 * Returns `true` when the surrounding keep-alive dashboard tab is currently active (or when
 * rendered outside `UserKeepAliveOutlet`). Detached background tabs flip to `false` after
 * the transition frame paints so they can pause polls/observers/store reads without stalling navigation.
 */
export function useKeepAliveTabActive(): boolean {
  const meta = useContext(KeepAliveSlotMetaContext);
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!meta) return () => {};
      const entry = getActiveSlotStore(meta.scopeKey);
      entry.listeners.add(onChange);
      return () => {
        entry.listeners.delete(onChange);
      };
    },
    [meta],
  );
  const getSnapshot = useCallback(() => {
    if (!meta) return true;
    const entry = activeSlotStores.get(meta.scopeKey);
    if (!entry || entry.activeKey === null) return true;
    return entry.activeKey === meta.slotKey;
  }, [meta]);
  return useSyncExternalStore(subscribe, getSnapshot, () => true);
}
