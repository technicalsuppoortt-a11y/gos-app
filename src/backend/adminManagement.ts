import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, setDoc, where, type DocumentSnapshot, type Query, type QuerySnapshot, type FirestoreError } from 'firebase/firestore';
import { getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';
import { firebaseApp, primaryAuth, primaryDb, backendError } from './firebase';
import { decodeFirestoreValue, encodeFirestoreValue } from './firestoreCodec';
import type { RootState } from '../store';
import type { Directory, LiveRecord, ManagementResource } from '../pages/admin/live-model';
import type { ManagedTemplate } from '../pages/admin/managed-template';
import { initializeTemplateAsset } from '../pages/system-template-assets';
import { validateSystemTemplate } from '../pages/system-template-validation';
import { isPlatformTeamRole } from '../router/platformAccess';
import { buildOfficialFunnelManagedTemplates } from './officialTemplateDesigns';
import { isOwnedSwitchAccount } from './switchAccountOwnership';

type SessionSnapshotCache = {
  tenants: Directory;
  users: Directory;
  templates: ManagedTemplate[];
  rows: Map<string, LiveRecord[]>;
  hydrated: Set<string>;
};

const sessionCaches = new Map<string, SessionSnapshotCache>();
const SWR_STORAGE_PREFIX = 'gos.admin.mgmt.swr.v2:';
const SWR_TTL_MS = 15 * 60 * 1000;
const SWR_MAX_CHARS = 320_000;

function swrStorageKey(sessionKey: string): string {
  return `${SWR_STORAGE_PREFIX}${sessionKey}`;
}

function hydrateCacheFromSessionStorage(sessionKey: string, entry: SessionSnapshotCache) {
  if (!sessionKey || typeof sessionStorage === 'undefined') return;
  try {
    const raw = sessionStorage.getItem(swrStorageKey(sessionKey));
    if (!raw) return;
    const parsed = JSON.parse(raw) as {
      savedAt?: number;
      tenants?: Directory;
      users?: Directory;
      rows?: Record<string, LiveRecord[]>;
      hydrated?: string[];
    };
    if (!parsed || typeof parsed.savedAt !== 'number' || Date.now() - parsed.savedAt > SWR_TTL_MS) {
      sessionStorage.removeItem(swrStorageKey(sessionKey));
      return;
    }
    if (parsed.tenants && typeof parsed.tenants === 'object') entry.tenants = { ...parsed.tenants };
    if (parsed.users && typeof parsed.users === 'object') entry.users = { ...parsed.users };
    if (parsed.rows && typeof parsed.rows === 'object') {
      for (const [addr, list] of Object.entries(parsed.rows)) {
        if (Array.isArray(list)) entry.rows.set(addr, list);
      }
    }
    if (Array.isArray(parsed.hydrated)) {
      for (const h of parsed.hydrated) {
        if (typeof h === 'string') entry.hydrated.add(h);
      }
    }
  } catch {
    /* Ignore malformed or unavailable sessionStorage */
  }
}

function persistCacheToSessionStorage(sessionKey: string, entry: SessionSnapshotCache) {
  if (!sessionKey || typeof sessionStorage === 'undefined') return;
  try {
    const rowsObj: Record<string, LiveRecord[]> = {};
    for (const [addr, list] of entry.rows.entries()) {
      rowsObj[addr] = list.slice(0, 120);
    }
    const serialized = JSON.stringify({
      savedAt: Date.now(),
      tenants: entry.tenants,
      users: entry.users,
      rows: rowsObj,
      hydrated: [...entry.hydrated],
    });
    if (serialized.length <= SWR_MAX_CHARS) {
      sessionStorage.setItem(swrStorageKey(sessionKey), serialized);
    }
  } catch {
    /* Ignore quota errors */
  }
}

function getSessionCache(sessionKey: string): SessionSnapshotCache {
  let entry = sessionCaches.get(sessionKey);
  if (!entry) {
    entry = { tenants: {}, users: {}, templates: [], rows: new Map(), hydrated: new Set() };
    hydrateCacheFromSessionStorage(sessionKey, entry);
    sessionCaches.set(sessionKey, entry);
  }
  return entry;
}

function isOwnedTenantDoc(adminUid: string, adminTenantId: string, id: string, data: Record<string, any> | undefined, ownedTenantIds: Set<string>): boolean {
  if (!adminUid || !id || id === 'platform') return false;
  if (id === adminUid || id === `workspace-${adminUid}` || (adminTenantId && id === adminTenantId)) return true;
  if (ownedTenantIds.has(id)) return true;
  if (!data) return false;
  return (
    data.ownerId === adminUid ||
    data.ownerUid === adminUid ||
    data.billingOwnerId === adminUid ||
    data.supportParentId === adminUid ||
    data.createdBy === adminUid
  );
}

function snapshotFromCache(
  sessionKey: string,
  scope: string,
  resources: readonly ManagementResource[],
  templates: boolean,
  serverOnly: boolean,
) {
  if (!sessionKey || serverOnly) {
    return {
      scope,
      records: [] as LiveRecord[],
      tenants: {} as Directory,
      users: {} as Directory,
      templates: [] as ManagedTemplate[],
      loading: true,
      error: '',
      sourceErrors: {} as Record<string, string>,
      pendingSources: templates ? ['templates'] : ['directory', 'users'],
    };
  }
  const cache = getSessionCache(sessionKey);
  if (templates) {
    const ready = cache.hydrated.has('templates');
    return {
      scope,
      records: [] as LiveRecord[],
      tenants: { ...cache.tenants },
      users: { ...cache.users },
      templates: [...cache.templates],
      loading: !ready,
      error: '',
      sourceErrors: {} as Record<string, string>,
      pendingSources: ready ? [] : ['templates'],
    };
  }
  const pending: string[] = [];
  if (!cache.hydrated.has('directory')) pending.push('directory');
  if (!cache.hydrated.has('users')) pending.push('users');
  const records: LiveRecord[] = [];
  for (const tid of Object.keys(cache.tenants)) {
    for (const res of resources) {
      const addr = `${tid}/${res}`;
      if (cache.hydrated.has(addr)) {
        const list = cache.rows.get(addr);
        if (list) records.push(...list);
      } else {
        pending.push(addr);
      }
    }
  }
  return {
    scope,
    records,
    tenants: { ...cache.tenants },
    users: { ...cache.users },
    templates: [...cache.templates],
    loading: pending.length > 0,
    error: '',
    sourceErrors: {} as Record<string, string>,
    pendingSources: pending,
  };
}

// This hook never enters the tenant workspace store, changes backend context, or writes tenant documents.
export function useAdminManagement(resources: readonly ManagementResource[], templates = false, serverOnly = false, reload = 0, enabled = true, dashboard = false) {
  const { role, user, tenant, impersonation } = useSelector((s: RootState) => s.auth);
  const key = resources.join(',');
  const adminTenantId = tenant?.id && tenant.id !== 'platform' ? tenant.id : '';
  const sessionKey = user?.id && !impersonation ? `${user.id}:${adminTenantId}:${role}` : '';
  const scope = `${user?.id ?? ''}:${adminTenantId}:${role}:${!!impersonation}:${key}:${templates}:${serverOnly}:${reload}`;
  const [state, setState] = useState<{ scope: string; records: LiveRecord[]; tenants: Directory; users: Directory; templates: ManagedTemplate[]; loading: boolean; error: string; sourceErrors: Record<string, string>; pendingSources: string[] }>(() =>
    snapshotFromCache(sessionKey, scope, resources, templates, serverOnly),
  );
  useEffect(() => {
    if (!enabled) return;
    if (reload > 0 && sessionKey && !dashboard) {
      sessionCaches.get(sessionKey)?.hydrated.clear();
    }
    const initial = snapshotFromCache(sessionKey, scope, resources, templates, serverOnly);
    setState(initial);
    const platformScope = isPlatformTeamRole(role);
    if (!user || impersonation || !(role === 'ADMIN' || platformScope)) {
      setState({ ...initial, records: [], tenants: {}, users: {}, templates: [], loading: false, error: 'Administrator access is required.' });
      return;
    }
    const cache = getSessionCache(sessionKey);
    let active = true, generation = 0;
    let cleanups: (() => void)[] = [];
    let persistTimer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      generation++;
      clearTimeout(persistTimer);
      cleanups.forEach(fn => fn());
      cleanups = [];
    };
    const authStop = onAuthStateChanged(primaryAuth, account => {
      stop();
      if (!account || account.uid !== user.id) {
        sessionCaches.delete(sessionKey);
        setState({ ...initial, records: [], tenants: {}, users: {}, templates: [], loading: false, error: 'Waiting for the administrator session. Sign in again if needed.' });
        return;
      }
      const warm = snapshotFromCache(sessionKey, scope, resources, templates, serverOnly);
      setState(warm);
      const sessionGeneration = generation;
      const valid = () => active && generation === sessionGeneration;
      const pending = new Set<string>(warm.pendingSources);
      const tenants: Directory = { ...warm.tenants }, users: Directory = { ...warm.users };
      const listeners = new Map<string, () => void>();
      const directTenantListeners = new Map<string, () => void>();
      const rows = new Map<string, LiveRecord[]>();
      for (const tid of Object.keys(tenants)) {
        for (const res of resources) {
          const addr = `${tid}/${res}`;
          const cachedRows = cache.rows.get(addr);
          if (cachedRows) rows.set(addr, cachedRows);
        }
      }
      const failures: Record<string, string> = {};
      let fatalError = '';
      let publishTimer: ReturnType<typeof setTimeout> | undefined;
      const settleTimer = !serverOnly
        ? setTimeout(() => {
            if (!valid() || pending.size === 0) return;
            for (const item of [...pending]) {
              cache.hydrated.add(item);
              pending.delete(item);
            }
            commit();
          }, 5000)
        : undefined;
      cleanups.push(() => {
        clearTimeout(publishTimer);
        clearTimeout(persistTimer);
        if (settleTimer) clearTimeout(settleTimer);
      });
      const schedulePersist = () => {
        if (serverOnly || !sessionKey) return;
        clearTimeout(persistTimer);
        persistTimer = setTimeout(() => {
          if (valid()) persistCacheToSessionStorage(sessionKey, cache);
        }, 250);
      };
      const commit = () => {
        publishTimer = undefined;
        if (valid()) {
          setState(s => ({
            ...s,
            scope,
            records: [...rows.values()].flat(),
            tenants: { ...tenants },
            users: { ...users },
            loading: pending.size > 0 && !fatalError,
            error: fatalError || (serverOnly ? Object.values(failures).join(' ') : ''),
            sourceErrors: { ...failures },
            pendingSources: [...pending],
          }));
          schedulePersist();
        }
      };
      const publish = () => {
        if (!dashboard || serverOnly) { commit(); return; }
        if (publishTimer === undefined) publishTimer = setTimeout(commit, 16);
      };
      const fail = (label: string, error: unknown) => {
        if (!valid()) return;
        pending.delete(label);
        if (platformScope && role !== 'SUPER_ADMIN') { publish(); return; }
        if (label === 'directory' || label === 'templates') {
          fatalError = backendError(error);
          rows.clear();
          Object.keys(tenants).forEach(id => delete tenants[id]);
          listeners.forEach(unsubscribe => unsubscribe()); listeners.clear();
          if (label === 'templates') setState(s => ({ ...s, templates: [] }));
        } else {
          failures[label] = backendError(error);
        }
        if (label === 'users') Object.keys(users).forEach(id => delete users[id]);
        publish();
      };
      const watch = (target: Query, source: string, next: (snapshot: QuerySnapshot) => void, error: (error: FirestoreError) => void) => onSnapshot(target, { includeMetadataChanges: serverOnly }, snapshot => {
        if (!valid()) return;
        if (serverOnly && snapshot.metadata.fromCache) { pending.add(source); publish(); return; }
        delete failures[source];
        next(snapshot);
      }, error);
      cleanups.push(() => {
        listeners.forEach(fn => fn());
        listeners.clear();
        directTenantListeners.forEach(fn => fn());
        directTenantListeners.clear();
      });

      if (templates) {
        cleanups.push(watch(collection(primaryDb, 'templateCatalog'), 'templates', snapshot => {
          if (!valid()) return;
          const decoded = snapshot.docs.map(item => ({ ...decodeFirestoreValue(item.data()), id: item.id }));
          cache.templates = decoded;
          cache.hydrated.add('templates');
          setState(s => ({ ...s, scope, templates: decoded }));
          pending.delete('templates'); publish();
        }, error => fail('templates', error)));
        return;
      }

      const attachResourceListeners = (tenantId: string) => {
        for (const resource of resources) {
          const address = `${tenantId}/${resource}`;
          if (listeners.has(address)) continue;
          if (!cache.hydrated.has(address) || serverOnly) pending.add(address);
          listeners.set(address, watch(collection(primaryDb, 'tenants', tenantId, resource), address, records => {
            if (!valid() || !tenants[tenantId]) return;
            const mapped = records.docs.map(record => ({ id: record.id, path: record.ref.path, workspaceId: tenantId, data: decodeFirestoreValue(record.data()) }));
            rows.set(address, mapped);
            cache.rows.set(address, mapped);
            cache.hydrated.add(address);
            pending.delete(address); publish();
          }, error => { rows.delete(address); cache.rows.delete(address); cache.hydrated.delete(address); pending.delete(address); fail(address, error); publish(); }));
        }
      };

      const pruneDisallowedTenants = (allowedIds: Set<string>) => {
        for (const id of Object.keys(tenants)) {
          if (!allowedIds.has(id)) delete tenants[id];
        }
        for (const [address, unsubscribe] of listeners) {
          if (!allowedIds.has(address.split('/')[0])) {
            unsubscribe();
            listeners.delete(address);
            rows.delete(address);
            cache.rows.delete(address);
            cache.hydrated.delete(address);
            pending.delete(address);
            delete failures[address];
          }
        }
      };

      if (platformScope) {
        // Platform Super Admin & authorized platform staff view all platform workspaces
        cleanups.push(watch(query(collection(primaryDb, 'users'), where('role', '==', 'USER')), 'users', snapshot => {
          if (!valid()) return;
          Object.keys(users).forEach(id => delete users[id]);
          snapshot.docs.forEach(item => { users[item.id] = item.data(); });
          cache.users = { ...users };
          cache.hydrated.add('users');
          pending.delete('users'); publish();
        }, error => fail('users', error)));

        cleanups.push(watch(collection(primaryDb, 'tenants'), 'directory', snapshot => {
          if (!valid()) return;
          const ids = new Set(snapshot.docs.map(item => item.id));
          pruneDisallowedTenants(ids);
          snapshot.docs.forEach(item => {
            tenants[item.id] = item.data();
            attachResourceListeners(item.id);
          });
          cache.tenants = { ...tenants };
          cache.hydrated.add('directory');
          pending.delete('directory'); publish();
        }, error => fail('directory', error)));
        return;
      }

      // =========================================================================
      // STRICT PER-ADMIN ISOLATION (role === 'ADMIN')
      // Only query & attach listeners to this Admin's own workspace + owned sub-accounts
      // =========================================================================
      const userBuckets = new Map<string, Map<string, Record<string, any>>>();
      const userQueryFields = ['supportParentId', 'billingOwnerId', 'createdBy', 'ownerId'] as const;
      const pendingUserFields = new Set<string>(userQueryFields);

      const tenantQueryBuckets = new Map<string, Map<string, Record<string, any>>>();
      const tenantQueryFields = ['ownerId', 'ownerUid', 'billingOwnerId', 'supportParentId'] as const;
      const pendingTenantFields = new Set<string>(tenantQueryFields);
      const directTenantDocs = new Map<string, Record<string, any> | null>();

      const computeOwnedTenantIds = (): Set<string> => {
        const ids = new Set<string>();
        const primaryOwnId = adminTenantId || `workspace-${user.id}`;
        ids.add(primaryOwnId);
        if (adminTenantId && adminTenantId !== user.id) ids.add(user.id);
        for (const [subUid, uData] of Object.entries(users)) {
          const tid = typeof uData.tenantId === 'string' && uData.tenantId.trim() && uData.tenantId !== 'platform'
            ? uData.tenantId.trim()
            : `workspace-${subUid}`;
          ids.add(tid);
        }
        return ids;
      };

      const reconcileScopedTenants = () => {
        if (!valid()) return;
        const ownedTenantIds = computeOwnedTenantIds();

        // Ensure direct doc listeners exist for the Admin's own workspace & owned sub-account workspaces
        for (const tid of ownedTenantIds) {
          if (directTenantListeners.has(tid)) continue;
          directTenantListeners.set(
            tid,
            onSnapshot(
              doc(primaryDb, 'tenants', tid),
              (snap: DocumentSnapshot) => {
                if (!valid()) return;
                directTenantDocs.set(tid, snap.exists() ? (snap.data() as Record<string, any>) : null);
                reconcileScopedTenants();
              },
              () => {
                if (!valid()) return;
                directTenantDocs.set(tid, null);
                reconcileScopedTenants();
              },
            ),
          );
        }
        for (const [tid, unsub] of directTenantListeners.entries()) {
          if (!ownedTenantIds.has(tid)) {
            unsub();
            directTenantListeners.delete(tid);
            directTenantDocs.delete(tid);
          }
        }

        const mergedTenants: Directory = {};
        for (const bucket of tenantQueryBuckets.values()) {
          for (const [tid, tData] of bucket.entries()) {
            if (isOwnedTenantDoc(user.id, adminTenantId, tid, tData, ownedTenantIds)) {
              mergedTenants[tid] = tData;
            }
          }
        }
        for (const tid of ownedTenantIds) {
          const directData = directTenantDocs.get(tid);
          if (directData) {
            mergedTenants[tid] = directData;
          } else if (!mergedTenants[tid]) {
            // Do not synthesize a duplicate phantom tenant under raw `user.id` when `adminTenantId` (`workspace-<uid>`) is the real workspace
            if (tid === user.id && adminTenantId && adminTenantId !== user.id) {
              continue;
            }
            const matchingUser = Object.entries(users).find(([, u]) => u.tenantId === tid)
              ?? (tid.startsWith('workspace-') ? [tid.slice('workspace-'.length), users[tid.slice('workspace-'.length)]] : undefined)
              ?? (users[tid] ? [tid, users[tid]] : undefined);
            const matchedUserData = matchingUser?.[1];
            const fallbackName = matchedUserData?.tenantName
              || (matchedUserData?.name ? `${matchedUserData.name}'s workspace` : '')
              || (matchedUserData?.email ? `${String(matchedUserData.email).split('@')[0]}'s workspace` : '')
              || (tid === adminTenantId || tid === user.id || tid === `workspace-${user.id}`
                ? user.name || 'Main Workspace'
                : tid);
            const inheritedCreated = matchedUserData?.createdAt ?? matchedUserData?.created ?? matchedUserData?.joined;
            mergedTenants[tid] = {
              name: fallbackName,
              ownerId: matchingUser?.[0] || user.id,
              email: matchedUserData?.email || '',
              status: matchedUserData?.status || 'Active',
              ...(inheritedCreated ? { createdAt: inheritedCreated } : {}),
              ...(matchedUserData?.accountType ? { accountType: matchedUserData.accountType } : {}),
              ...(matchedUserData?.defaultAgencyFor ? { defaultAgencyFor: matchedUserData.defaultAgencyFor } : {}),
            };
          }
        }

        const allowedIds = new Set(Object.keys(mergedTenants));
        pruneDisallowedTenants(allowedIds);
        for (const [tid, tData] of Object.entries(mergedTenants)) {
          tenants[tid] = tData;
          attachResourceListeners(tid);
        }

        cache.tenants = { ...tenants };
        if (pendingTenantFields.size === 0 && pendingUserFields.size === 0) {
          cache.hydrated.add('directory');
          pending.delete('directory');
        }
        publish();
      };

      const reconcileScopedUsers = () => {
        if (!valid()) return;
        const mergedUsers: Directory = {};
        for (const bucket of userBuckets.values()) {
          for (const [uidKey, uData] of bucket.entries()) {
            if (uidKey === user.id || uData.activatedUid || uData.deletedAt) continue;
            const normRole = String(uData.role || '').trim().toUpperCase();
            const isOwnedSubAdmin =
              normRole === 'ADMIN' && Boolean(uData.parentAdminId && uData.parentAdminId === user.id);
            const isSubAccountRole = !normRole || normRole === 'USER' || normRole === 'AGENCY';
            if ((isSubAccountRole && isOwnedSwitchAccount(user.id, uData)) || isOwnedSubAdmin) {
              mergedUsers[uidKey] = uData;
            }
          }
        }
        Object.keys(users).forEach(id => delete users[id]);
        Object.assign(users, mergedUsers);
        cache.users = { ...users };
        if (pendingUserFields.size === 0) {
          cache.hydrated.add('users');
          pending.delete('users');
        }
        reconcileScopedTenants();
      };

      for (const field of userQueryFields) {
        cleanups.push(
          watch(
            query(collection(primaryDb, 'users'), where(field, '==', user.id)),
            `users:${field}`,
            snapshot => {
              const map = new Map<string, Record<string, any>>();
              snapshot.docs.forEach(d => map.set(d.id, d.data()));
              userBuckets.set(field, map);
              pendingUserFields.delete(field);
              reconcileScopedUsers();
            },
            () => {
              pendingUserFields.delete(field);
              reconcileScopedUsers();
            },
          ),
        );
      }

      for (const field of tenantQueryFields) {
        cleanups.push(
          watch(
            query(collection(primaryDb, 'tenants'), where(field, '==', user.id)),
            `tenants:${field}`,
            snapshot => {
              const map = new Map<string, Record<string, any>>();
              snapshot.docs.forEach(d => map.set(d.id, d.data()));
              tenantQueryBuckets.set(field, map);
              pendingTenantFields.delete(field);
              reconcileScopedTenants();
            },
            () => {
              pendingTenantFields.delete(field);
              reconcileScopedTenants();
            },
          ),
        );
      }

      // Immediately start resolving the Admin's own workspace without waiting for user queries
      reconcileScopedTenants();
    });
    return () => { active = false; authStop(); stop(); };
  }, [key, templates, role, user?.id, adminTenantId, !!impersonation, serverOnly, reload, enabled, sessionKey, scope, dashboard]);
  return state.scope === scope ? state : snapshotFromCache(sessionKey, scope, resources, templates, serverOnly);
}

export async function saveManagedTemplate(template: ManagedTemplate) {
  if (!primaryAuth.currentUser) throw new Error('Sign in to manage templates.');
  template = initializeTemplateAsset(template);
  const errors = validateSystemTemplate(template);
  if (errors.length) throw new Error(errors.join(' '));
  if (!template.name.trim() || !template.content || !Array.isArray(template.content.steps)) throw new Error('Template name and valid content are required.');
  await setDoc(doc(primaryDb, 'templateCatalog', template.id), {
    ...encodeFirestoreValue(template), source: 'official', updated: new Date().toISOString(),
    active: template.active !== false && (!template.status || template.status === 'Published'),
    status: template.active !== false && (!template.status || template.status === 'Published') ? 'Published' : 'Draft',
    updatedAt: serverTimestamp(), updatedBy: primaryAuth.currentUser.uid,
  });
}
/** Uploads a gallery image for a system template (or an admin's own template when ownerUid is set) and returns its URL. */
export async function uploadTemplateThumbnail(templateId: string, file: File, ownerUid = '') {
  if (!primaryAuth.currentUser) throw new Error('Sign in to manage templates.');
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Choose a PNG, JPG or WebP image.');
  if (!file.size || file.size > 5 * 1024 * 1024) throw new Error('Choose an image up to 5 MB.');
  const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const target = ref(getStorage(firebaseApp), ownerUid ? `templateThumbnails/admins/${ownerUid}/${templateId}/${Date.now()}.${extension}` : `templateThumbnails/${templateId}/${Date.now()}.${extension}`);
  await uploadBytes(target, file, { contentType: file.type });
  return getDownloadURL(target);
}
export async function syncOfficialFunnelTemplatesToFirestore(existingTemplates: ManagedTemplate[] = []) {
  if (!primaryAuth.currentUser) throw new Error('Sign in to manage templates.');
  const existingById = new Map(existingTemplates.map(item => [item.id, item]));
  const starters = buildOfficialFunnelManagedTemplates();
  let synced = 0;
  for (const starter of starters) {
    const prev = existingById.get(starter.id);
    const merged: ManagedTemplate = prev
      ? {
          ...starter,
          ...prev,
          title_en: prev.title_en || prev.name || starter.title_en,
          title_ar: prev.title_ar?.trim() ? prev.title_ar : starter.title_ar,
          description_en: prev.description_en || prev.description || starter.description_en,
          description_ar: prev.description_ar?.trim() ? prev.description_ar : starter.description_ar,
          design_en: prev.design_en?.html ? prev.design_en : starter.design_en,
          design_ar: prev.design_ar === null ? null : prev.design_ar?.html ? prev.design_ar : starter.design_ar,
          builderDocument: prev.builderDocument?.pages?.length ? prev.builderDocument : starter.builderDocument,
          builder_document_ar: prev.builder_document_ar?.pages?.length ? prev.builder_document_ar : starter.builder_document_ar,
          thumbnail: prev.thumbnail?.startsWith('https://') ? prev.thumbnail : starter.thumbnail,
          status: prev.status || 'Published',
          active: prev.active ?? true,
        }
      : starter;
    await saveManagedTemplate(merged);
    synced++;
  }
  return synced;
}
export async function deleteManagedTemplate(id: string) {
  await deleteDoc(doc(primaryDb, 'templateCatalog', id));
}
