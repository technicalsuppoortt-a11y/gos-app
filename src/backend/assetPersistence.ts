type Row = { id: string; [key: string]: any };
type AssetWorkspace = { assets: Row[]; domains: Row[] };
export type AssetWrite = { resource: 'assets' | 'domains'; id: string; value?: Row };

export function workspaceWrites(previous: AssetWorkspace, next: AssetWorkspace, retry: AssetWrite[] = []): AssetWrite[] {
  const writes: AssetWrite[] = [];
  for (const resource of ['assets', 'domains'] as const) {
    const rows = next[resource];
    if (!Array.isArray(rows) || rows.some(row => !row || typeof row.id !== 'string' || !row.id.trim() || row.id.includes('..') || row.id.includes('/') || !/^[\w.-]{1,150}$/.test(row.id)) || new Set(rows.map(row => row.id)).size !== rows.length) throw new Error('Each workspace record must have a unique valid ID.');
    const before = new Map(previous[resource].map(row => [row.id, row]));
    const dirty = new Set(retry.filter(write => write.resource === resource).map(write => write.id));
    // Include earlier unconfirmed writes so a newer draft repairs a failed save.
    for (const row of rows) if (dirty.has(row.id) || JSON.stringify(before.get(row.id)) !== JSON.stringify(row)) writes.push({ resource, id: row.id, value: row });
    const ids = new Set(rows.map(row => row.id));
    for (const id of new Set([...before.keys(), ...dirty])) if (!ids.has(id)) writes.push({ resource, id });
  }
  if (writes.length > 450) throw new Error('Save fewer than 450 assets and domains together.');
  for (const domain of next.domains) {
    if (domain.assetId && !next.assets.some(asset => asset.id === domain.assetId)) throw new Error('Choose an existing asset for this domain.');
  }
  return writes;
}

/** Serializes & coalesces saves, protects optimistic drafts from older listener echoes, and
 * commits asset/domain reassignment in one atomic backend operation. Rapid edits while a
 * commit is in flight coalesce into a single follow-up commit instead of N sequential commits. */
export function createAssetPersistence(deps: {
  scope: () => string;
  read: () => AssetWorkspace;
  publish: (workspace: AssetWorkspace) => void;
  commit: (scope: string, writes: AssetWrite[]) => Promise<unknown>;
}) {
  let queue: Promise<unknown> = Promise.resolve();
  let generation = 0;
  let revision = 0;
  let protectedDraft = false;
  let lastError: unknown;
  let inFlight = false;
  let coalescedTail: Promise<unknown> | null = null;
  let pendingBatchWrites = new Map<string, AssetWrite>();
  const rollbackByKey = new Map<string, AssetWorkspace>();
  const dirty = new Map<string, AssetWrite>();

  const scheduleCommit = (scope: string): Promise<unknown> => {
    const currentGeneration = generation;
    const run = queue.catch(() => {}).then(async () => {
      if (generation !== currentGeneration || deps.scope() !== scope) {
        throw new Error('The workspace changed before this draft could be saved.');
      }
      const writesToCommit = [...pendingBatchWrites.values()];
      pendingBatchWrites = new Map();
      coalescedTail = null;
      if (!writesToCommit.length) return;
      const targetRevision = revision;
      const snapshotBeforeCommit = deps.read();
      const rollbackIds = new Set(writesToCommit.map(w => `${w.resource}/${w.id}`));
      inFlight = true;
      try {
        await deps.commit(scope, writesToCommit);
        if (targetRevision === revision && generation === currentGeneration && pendingBatchWrites.size === 0) {
          protectedDraft = false;
          lastError = undefined;
          dirty.clear();
          rollbackByKey.delete(scope);
        }
      } catch (error) {
        const code = String((error as { code?: string })?.code || '');
        const message = error instanceof Error ? error.message : String(error || '');
        const isPermissionFailure =
          code === 'permission-denied' ||
          code === 'unauthenticated' ||
          /permission|insufficient|unauthorized/i.test(message);
        if (generation === currentGeneration) {
          if (isPermissionFailure) {
            for (const key of rollbackIds) dirty.delete(key);
            if (dirty.size === 0 && pendingBatchWrites.size === 0) {
              protectedDraft = false;
            }
            const beforeRollback = rollbackByKey.get(scope);
            if (beforeRollback) {
              deps.publish(beforeRollback);
            } else {
              deps.publish({
                assets: snapshotBeforeCommit.assets.filter(a => !writesToCommit.some(w => w.resource === 'assets' && w.id === a.id && w.value)),
                domains: snapshotBeforeCommit.domains.filter(d => !writesToCommit.some(w => w.resource === 'domains' && w.id === d.id && w.value)),
              });
            }
            rollbackByKey.delete(scope);
          } else {
            lastError = error;
            // Preserve unconfirmed writes so the next save retries the full dirty delta.
            for (const write of writesToCommit) {
              const key = `${write.resource}/${write.id}`;
              if (!dirty.has(key)) dirty.set(key, write);
            }
          }
        }
        throw error;
      } finally {
        inFlight = false;
      }
    });
    queue = run;
    void run.catch(() => {});
    return run;
  };

  return {
    isProtected: () => protectedDraft,
    mergeSnapshot(resource: 'assets' | 'domains', rows: Row[]) {
      if (!protectedDraft) return rows;
      const changed = new Set([...dirty.values()].filter(write => write.resource === resource).map(write => write.id));
      return [...rows.filter(row => !changed.has(row.id)), ...deps.read()[resource].filter(row => changed.has(row.id))];
    },
    reset() {
      generation++;
      revision++;
      protectedDraft = false;
      lastError = undefined;
      inFlight = false;
      coalescedTail = null;
      pendingBatchWrites.clear();
      rollbackByKey.clear();
      dirty.clear();
      queue = Promise.resolve();
    },
    flush: async () => {
      for (;;) {
        const tail = queue;
        try { await tail; } catch (error) { if (tail === queue) throw error; }
        if (tail === queue) break;
      }
      if (lastError) throw lastError;
    },
    save(next: AssetWorkspace): Promise<unknown> {
      const scope = deps.scope();
      if (!scope) return Promise.resolve();
      const previous = deps.read();
      const writes = workspaceWrites(previous, next, [...dirty.values()]);
      if (!writes.length) return queue;
      if (!rollbackByKey.has(scope)) rollbackByKey.set(scope, previous);
      for (const write of writes) {
        const key = `${write.resource}/${write.id}`;
        dirty.set(key, write);
        pendingBatchWrites.set(key, write);
      }
      revision++;
      protectedDraft = true;
      lastError = undefined;
      deps.publish(next);

      if (inFlight && coalescedTail) {
        // Coalesce into the already-scheduled single follow-up commit.
        return coalescedTail;
      }
      const pending = scheduleCommit(scope);
      if (inFlight) {
        coalescedTail = pending;
      }
      return pending;
    },
  };
}
