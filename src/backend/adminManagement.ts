import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, setDoc, where, type Query, type QuerySnapshot, type FirestoreError } from 'firebase/firestore';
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

type SessionSnapshotCache = {
  tenants: Directory;
  users: Directory;
  templates: ManagedTemplate[];
  rows: Map<string, LiveRecord[]>;
  hydrated: Set<string>;
};

const sessionCaches = new Map<string, SessionSnapshotCache>();

function getSessionCache(sessionKey: string): SessionSnapshotCache {
  let entry = sessionCaches.get(sessionKey);
  if (!entry) {
    entry = { tenants: {}, users: {}, templates: [], rows: new Map(), hydrated: new Set() };
    sessionCaches.set(sessionKey, entry);
  }
  return entry;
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
  const { role, user, impersonation } = useSelector((s: RootState) => s.auth);
  const key = resources.join(',');
  const sessionKey = user?.id && !impersonation ? `${user.id}:${role}` : '';
  const scope = `${user?.id ?? ''}:${role}:${!!impersonation}:${key}:${templates}:${serverOnly}:${reload}`;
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
    if (!user || impersonation || !(role === 'ADMIN' || isPlatformTeamRole(role))) {
      setState({ ...initial, records: [], tenants: {}, users: {}, templates: [], loading: false, error: 'Administrator access is required.' });
      return;
    }
    const cache = getSessionCache(sessionKey);
    let active = true, generation = 0;
    let cleanups: (() => void)[] = [];
    const stop = () => { generation++; cleanups.forEach(fn => fn()); cleanups = []; };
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
      cleanups.push(() => clearTimeout(publishTimer));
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
        }
      };
      // Coalesce the dashboard's collection fan-out into one aggregate per frame.
      // Other management consumers retain their synchronous publication behavior.
      const publish = () => {
        if (!dashboard || serverOnly) { commit(); return; }
        if (publishTimer === undefined) publishTimer = setTimeout(commit, 16);
      };
      const fail = (label: string, error: unknown) => {
        if (!valid()) return;
        pending.delete(label);
        if (isPlatformTeamRole(role) && role !== 'SUPER_ADMIN') { publish(); return; }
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
        // The production dashboard never promotes an SDK cache snapshot to live data when serverOnly is true.
        if (serverOnly && snapshot.metadata.fromCache) { pending.add(source); publish(); return; }
        delete failures[source];
        next(snapshot);
      }, error);
      cleanups.push(() => { listeners.forEach(fn => fn()); listeners.clear(); });
      if (!templates) cleanups.push(watch(query(collection(primaryDb, 'users'), where('role', '==', 'USER')), 'users', snapshot => {
        if (!valid()) return;
        Object.keys(users).forEach(id => delete users[id]);
        snapshot.docs.forEach(item => { users[item.id] = item.data(); });
        cache.users = { ...users };
        cache.hydrated.add('users');
        pending.delete('users'); publish();
      }, error => fail('users', error)));
      if (templates) cleanups.push(watch(collection(primaryDb, 'templateCatalog'), 'templates', snapshot => {
        if (!valid()) return;
        const decoded = snapshot.docs.map(item => ({ ...decodeFirestoreValue(item.data()), id: item.id }));
        cache.templates = decoded;
        cache.hydrated.add('templates');
        setState(s => ({ ...s, scope, templates: decoded }));
        pending.delete('templates'); publish();
      }, error => fail('templates', error)));
      if (templates) return;
      cleanups.push(watch(collection(primaryDb, 'tenants'), 'directory', snapshot => {
        if (!valid()) return;
        const ids = new Set(snapshot.docs.map(item => item.id));
        for (const id of Object.keys(tenants)) if (!ids.has(id)) delete tenants[id];
        for (const [address, unsubscribe] of listeners) if (!ids.has(address.split('/')[0])) {
          unsubscribe(); listeners.delete(address); rows.delete(address); cache.rows.delete(address); cache.hydrated.delete(address); pending.delete(address); delete failures[address];
        }
        snapshot.docs.forEach(item => {
          tenants[item.id] = item.data();
          for (const resource of resources) {
            const address = `${item.id}/${resource}`;
            if (listeners.has(address)) continue;
            if (!cache.hydrated.has(address) || serverOnly) pending.add(address);
            listeners.set(address, watch(collection(primaryDb, 'tenants', item.id, resource), address, records => {
              if (!valid() || !tenants[item.id]) return;
              const mapped = records.docs.map(record => ({ id: record.id, path: record.ref.path, workspaceId: item.id, data: decodeFirestoreValue(record.data()) }));
              rows.set(address, mapped);
              cache.rows.set(address, mapped);
              cache.hydrated.add(address);
              pending.delete(address); publish();
            }, error => { rows.delete(address); cache.rows.delete(address); cache.hydrated.delete(address); pending.delete(address); fail(address, error); publish(); }));
          }
        });
        cache.tenants = { ...tenants };
        cache.hydrated.add('directory');
        pending.delete('directory'); publish();
      }, error => fail('directory', error)));
    });
    return () => { active = false; authStop(); stop(); };
  }, [key, templates, role, user?.id, !!impersonation, serverOnly, reload, enabled, sessionKey, scope, dashboard]);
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
