import { downloadBlob } from '../utils/downloadBlob';
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { gosApi, type ApiRecord } from './gosApi';
import { store, type RootState } from '../store';
import { hydrateCRM, addLead, updateLead, savePipeline, deleteLeads, reconcileLeads, type CanonicalLead } from '../store/slices/crmSlice';
import type { Pipeline } from '../pages/crm/model';
import { normalizeCRMLead, mergeCRMLeads, exportCSV as exportLocalCSV } from '../pages/crm/model';
import { showToast } from '../utils/toast';
import { GosApiError } from './gosTransport';
import { doc, getDoc, updateDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { callBackend, db } from './firebase';
import { moveLead } from '../store/slices/crmSlice';
import { registerScopedCacheClearer } from './bootCache';

const missingApiLead = (error: unknown) => error instanceof GosApiError &&
  (error.code === 'lead_not_found' || error.status === 404 && /lead.*not.found|lead_not_found/i.test(error.message));

const isApiFirestoreBridgeError = (error: unknown) =>
  error instanceof GosApiError &&
  error.status >= 500 &&
  /firestore/i.test(`${error.code || ''} ${error.message || ''}`);

async function moveWorkspaceLead(id: string, stage: string) {
  const state = store.getState();
  const scope = state.auth.tenant?.id;
  if (!scope || !state.crm.leads.some(lead => lead.id === id)) throw new Error('This lead is no longer available in your workspace.');
  // Await the canonical write before reporting success. Keep the booking ID and all
  // consent/booking metadata; creating a new API ID would duplicate this contact.
  const ref = doc(db, 'tenants', scope, 'leads', id);
  if (!(await getDoc(ref)).exists()) throw new Error('This lead is no longer available in your workspace.');
  await updateDoc(ref, {
    stage,
    lifecycleStage: stage,
    ...(stage === 'QUALIFIED' ? { qualificationStatus: 'Qualified' } : {}),
    lastActivity: new Date().toISOString(),
  });
  if (store.getState().auth.tenant?.id !== scope) return;
  store.dispatch({ type: 'crm/setLeadBackend', payload: { scope, id, backend: 'firestore' } });
  store.dispatch(moveLead({ id, stage: stage as CanonicalLead['lifecycleStage'] }));
  return store.getState().crm.leads.find(lead => lead.id === id);
}

export function normalizeLead(row: ApiRecord): CanonicalLead {
  const existing = store.getState().crm.leads.find(lead => lead.id === row.id);
  const normalized = normalizeCRMLead(row, existing);
  const merged = mergeCRMLeads([normalized], existing ? [existing] : [])[0];
  if (existing?.assignedAgentName && (!row.owner || row.owner === 'Unassigned')) {
    return { ...merged, owner: existing.assignedAgentName, assignedTo: existing.assignedTo, assignedAgentName: existing.assignedAgentName, handoffTimestamp: existing.handoffTimestamp };
  }
  return merged;
}
export function leadPayload(row: Partial<CanonicalLead>) {
  const body: ApiRecord = {};
  for (const field of ['name', 'email', 'phone', 'company', 'source', 'owner', 'value', 'tags'] as const) if (row[field] !== undefined) body[field] = row[field];
  if (row.pipelineId !== undefined) body.pipeline_id = row.pipelineId;
  if (row.lifecycleStage !== undefined) body.lifecycle_stage = row.lifecycleStage;
  return body;
}
function hydrateAPILeadList(rows: ApiRecord[], scope: string, pipelines = store.getState().crm.pipelines) {
  if (store.getState().auth.tenant?.id !== scope) return;
  const current = store.getState().crm;
  const apiLeads = rows.map(normalizeLead);
  const ids = new Set(apiLeads.map(lead => lead.id));
  // API mirrors deduplicate by native ID; independent workspace captures stay visible.
  store.dispatch(hydrateCRM({
    leads: mergeCRMLeads(apiLeads, current.leads), pipelines,
    apiLeadIds: [...ids], apiLeadScope: scope,
  }));
}
export async function refreshGosCRM(signal?: AbortSignal) {
  const scope = store.getState().auth.tenant?.id;
  const [leads, pipelines] = await Promise.all([gosApi.leads(undefined, signal), gosApi.pipelines(signal)]);
  if (signal?.aborted || !scope || store.getState().auth.tenant?.id !== scope) return;
  if (!Array.isArray(leads.leads) || !Array.isArray(pipelines.pipelines)) throw new Error('The Upklick API returned invalid CRM data.');
  const current = store.getState().crm;
  const apiPipelines = (pipelines.pipelines as Pipeline[]).map(pipeline => {
    const existing = current.pipelines.find(item => item.id === pipeline.id);
    return existing?.archived ? { ...pipeline, archived: true, archivedAt: existing.archivedAt } : pipeline;
  });
  const apiPipelineIds = new Set(apiPipelines.map(p => p.id));
  const mergedPipelines = [...apiPipelines, ...current.pipelines.filter(p => !apiPipelineIds.has(p.id))].sort((a, b) => {
    if (a.id === 'main') return -1;
    if (b.id === 'main') return 1;
    return 0;
  });
  hydrateAPILeadList(leads.leads, scope, mergedPipelines);
}
async function updateWorkspaceLead(id: string, changes: Partial<CanonicalLead>) {
  const scope = store.getState().auth.tenant?.id;
  const lead = store.getState().crm.leads.find(item => item.id === id);
  if (!scope || !lead) throw new Error('This contact is no longer available. Refresh the pipeline.');
  const ref = doc(db, 'tenants', scope, 'leads', id);
  if (!(await getDoc(ref)).exists()) throw new Error('This contact is no longer available. Refresh the pipeline.');
  const saved = { ...changes, lastActivity: new Date().toISOString() };
  await updateDoc(ref, JSON.parse(JSON.stringify(saved)));
  if (store.getState().auth.tenant?.id !== scope) return undefined;
  store.dispatch({ type: 'crm/setLeadBackend', payload: { scope, id, backend: 'firestore' } });
  store.dispatch(updateLead({ id, changes: saved }));
  return { ...lead, ...saved };
}
function isWorkspaceOnlyLead(id: string) {
  const state = store.getState();
  const scope = state.auth.tenant?.id;
  const backend = scope && state.crm.leadBackends?.[scope]?.[id];
  return backend ? backend === 'firestore' : state.crm.apiLeadScope === scope && !state.crm.apiLeadIds.includes(id);
}
export async function bulkGosCRM(ids: string[], action: 'tag' | 'owner' | 'stage' | 'delete', value?: string) {
  const scope = store.getState().auth.tenant?.id;
  if (!scope) throw new Error('Sign in to update contacts.');
  const unique = [...new Set(ids)];
  const workspaceIds = unique.filter(isWorkspaceOnlyLead), apiIds = unique.filter(id => !isWorkspaceOnlyLead(id));
  if (apiIds.length) {
    await gosApi.bulkLeads(apiIds, action, value);
    if (store.getState().auth.tenant?.id !== scope) return;
    if (action === 'delete') {
      // API leads also keep a Firestore mirror (tasks, consent, archive). Remove it too, otherwise
      // the "deleted" contact comes back on the next load (GDPR erasure must be complete).
      await Promise.all(apiIds.map(id => deleteDoc(doc(db, 'tenants', scope, 'leads', id)).catch(() => undefined)));
      store.dispatch(deleteLeads(apiIds));
    }
  }
  for (const id of workspaceIds) {
    if (store.getState().auth.tenant?.id !== scope) return;
    const lead = store.getState().crm.leads.find(item => item.id === id);
    if (!lead) continue;
    if (action === 'delete') {
      const ref = doc(db, 'tenants', scope, 'leads', id);
      if ((await getDoc(ref)).exists()) await deleteDoc(ref);
      if (store.getState().auth.tenant?.id !== scope) return;
      store.dispatch(deleteLeads([id]));
    } else if (action === 'stage') await moveWorkspaceLead(id, value!);
    else await updateWorkspaceLead(id, action === 'owner' ? { owner: value! } : { tags: [...new Set([...lead.tags, value!])] });
  }
  if (apiIds.length && action !== 'delete') await refreshGosCRM();
}
// Pipeline DELETE is not in the Upklick contract. Persist a reversible workspace archive.
export async function archiveGosPipeline(pipelineId: string) {
  const state = store.getState(); const scope = state.auth.tenant?.id;
  const pipeline = state.crm.pipelines.find(item => item.id === pipelineId && !item.archived);
  if (!scope || !pipeline) throw new Error('This pipeline is no longer available.');
  if (state.crm.pipelines.filter(item => !item.archived).length <= 1) throw new Error('Keep at least one active pipeline.');
  if (state.crm.leads.some(lead => (lead.pipelineId || 'main') === pipelineId)) throw new Error('Move this pipeline’s contacts before archiving it.');
  const archived = { ...pipeline, archived: true, archivedAt: new Date().toISOString() };
  await setDoc(doc(db, 'tenants', scope, 'pipelines', pipelineId), archived, { merge: true });
  if (store.getState().auth.tenant?.id !== scope) return undefined;
  store.dispatch(savePipeline(archived));
  return archived;
}
export async function attachGosProduct(leadId: string, product: { id: string; name: string }) {
  const lead = store.getState().crm.leads.find(item => item.id === leadId);
  if (!lead || !product.id || !product.name.trim()) throw new Error('Choose an available contact and product.');
  if (lead.attachedProducts?.some(item => item.productId === product.id)) return lead;
  return dispatchGosCRM(updateLead({ id: leadId, changes: { attachedProducts: [...(lead.attachedProducts ?? []), { productId: product.id, productName: product.name, attachedAt: new Date().toISOString() }] } }));
}
export async function exportGosCRM(leads: CanonicalLead[], pipelineId: string) {
  const state = store.getState();
  const pipelineLeads = state.crm.leads.filter(lead => (lead.pipelineId || 'main') === pipelineId &&
    (state.crm.apiLeadScope !== state.auth.tenant?.id || state.crm.apiLeadIds.includes(lead.id)));
  if (leads.some(lead => isWorkspaceOnlyLead(lead.id))) return exportLocalCSV(leads);
  // The collection only supports pipeline-wide server exports. Keep filtered exports precise.
  if (leads.length !== pipelineLeads.length || !pipelineLeads.every(lead => leads.some(row => row.id === lead.id))) return exportLocalCSV(leads);
  try {
    const csv = await gosApi.exportLeads(pipelineId);
    if (typeof csv !== 'string' || !csv.trim()) throw new Error('The export returned no data. Please try again.');
    downloadBlob(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }), 'gos-contacts.csv');
  } catch (e) { showToast.error((e as Error).message); }
}
export async function installGosPreset(key: string) {
  try {
    // Confirm the preset catalog is accessible before installing a server-defined preset.
    await gosApi.presets();
    const result = await gosApi.installPreset(key) as { pipeline: Pipeline };
    store.dispatch(savePipeline(result.pipeline)); return result.pipeline;
  } catch (e) { showToast.error((e as Error).message); return undefined; }
}
const CRM_SWR_TTL_MS = 15 * 60 * 1000;
const CRM_SOFT_FRESH_MS = 15_000;
const warmCrmSyncedScopes = new Set<string>();
const lastCrmSyncAtByScope = new Map<string, number>();
const inFlightCrmSyncByScope = new Map<string, Promise<void>>();

registerScopedCacheClearer(() => {
  warmCrmSyncedScopes.clear();
  lastCrmSyncAtByScope.clear();
  inFlightCrmSyncByScope.clear();
});

function crmSwrKey(activeScope: string): string {
  return `gos.crm.swr.v1:${activeScope}`;
}

function hydrateCrmFromSwrIfPresent(activeScope: string, tenantScope: string): boolean {
  if (!activeScope || activeScope === ':' || !tenantScope) return false;
  try {
    if (typeof sessionStorage === 'undefined') return false;
    const raw = sessionStorage.getItem(crmSwrKey(activeScope));
    if (!raw) return false;
    const parsed = JSON.parse(raw) as {
      ts?: number;
      leads?: CanonicalLead[];
      pipelines?: Pipeline[];
      apiLeadIds?: string[];
    };
    if (!parsed || typeof parsed.ts !== 'number' || Date.now() - parsed.ts > CRM_SWR_TTL_MS) return false;
    if (!Array.isArray(parsed.leads) || !Array.isArray(parsed.pipelines)) return false;
    if (store.getState().auth.tenant?.id !== tenantScope) return false;
    const current = store.getState().crm;
    if (current.apiLeadScope === tenantScope && current.leads.length > 0) return true;
    const mergedPipelines = parsed.pipelines.length ? parsed.pipelines : current.pipelines;
    store.dispatch(
      hydrateCRM({
        leads: mergeCRMLeads(parsed.leads, current.leads),
        pipelines: mergedPipelines,
        apiLeadIds: Array.isArray(parsed.apiLeadIds) ? parsed.apiLeadIds : parsed.leads.map(l => l.id),
        apiLeadScope: tenantScope,
      }),
    );
    warmCrmSyncedScopes.add(activeScope);
    return true;
  } catch {
    return false;
  }
}

function persistCrmSwr(activeScope: string, tenantScope: string): void {
  if (!activeScope || activeScope === ':' || !tenantScope) return;
  try {
    if (typeof sessionStorage === 'undefined') return;
    const state = store.getState();
    if (state.auth.tenant?.id !== tenantScope) return;
    const { leads, pipelines, apiLeadIds } = state.crm;
    const serialized = JSON.stringify({
      ts: Date.now(),
      leads: leads.slice(0, 300),
      pipelines,
      apiLeadIds: apiLeadIds.slice(0, 300),
    });
    if (serialized.length <= 240_000) {
      sessionStorage.setItem(crmSwrKey(activeScope), serialized);
    }
  } catch {
    // Ignore storage quota errors safely.
  }
}

function runDedupedCrmSync(activeScope: string, tenantScope: string, force = false): Promise<void> {
  if (!activeScope || activeScope === ':' || !tenantScope) return Promise.resolve();
  const lastAt = lastCrmSyncAtByScope.get(activeScope) ?? 0;
  if (!force && warmCrmSyncedScopes.has(activeScope) && Date.now() - lastAt < CRM_SOFT_FRESH_MS) {
    return Promise.resolve();
  }
  const existing = inFlightCrmSyncByScope.get(activeScope);
  if (existing) return existing;

  const pending = gosApi
    .me()
    .then(() => refreshGosCRM())
    .then(() => {
      if (store.getState().auth.tenant?.id !== tenantScope) return;
      warmCrmSyncedScopes.add(activeScope);
      lastCrmSyncAtByScope.set(activeScope, Date.now());
      persistCrmSwr(activeScope, tenantScope);
    })
    .finally(() => {
      if (inFlightCrmSyncByScope.get(activeScope) === pending) {
        inFlightCrmSyncByScope.delete(activeScope);
      }
    });

  inFlightCrmSyncByScope.set(activeScope, pending);
  return pending;
}

/** Prefetches CRM leads & pipelines on sidebar hover or dashboard idle (strictly tenant-scoped & deduped). */
export function prefetchGosCRM(): Promise<void> {
  const authState = store.getState().auth;
  const userId = authState.user?.id ?? '';
  const tenantScope = authState.tenant?.id ?? '';
  if (!authState.token || !userId || !tenantScope) return Promise.resolve();
  const activeScope = `${userId}:${tenantScope}`;
  hydrateCrmFromSwrIfPresent(activeScope, tenantScope);
  return runDedupedCrmSync(activeScope, tenantScope, false).catch(() => {});
}

export function useGosCRM() {
  const userId = useSelector((state: RootState) => state.auth.user?.id ?? '');
  const tenantScope = useSelector((state: RootState) => state.auth.tenant?.id ?? '');
  const activeScope = `${userId}:${tenantScope}`;
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(() => {
    const hasWarm = warmCrmSyncedScopes.has(activeScope) || hydrateCrmFromSwrIfPresent(activeScope, tenantScope);
    const hasFresh = Date.now() - (lastCrmSyncAtByScope.get(activeScope) ?? 0) < CRM_SOFT_FRESH_MS;
    return !(hasWarm && hasFresh);
  });
  const [hasSettled, setHasSettled] = useState(
    () => warmCrmSyncedScopes.has(activeScope) || store.getState().crm.leads.length > 0,
  );
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!userId || !tenantScope) {
      setSyncing(false);
      return;
    }
    let active = true;
    const seeded = hydrateCrmFromSwrIfPresent(activeScope, tenantScope);
    if (seeded || warmCrmSyncedScopes.has(activeScope) || store.getState().crm.leads.length > 0) {
      setHasSettled(true);
    }
    const force = revision > 0;
    const isFresh = !force && warmCrmSyncedScopes.has(activeScope) && Date.now() - (lastCrmSyncAtByScope.get(activeScope) ?? 0) < CRM_SOFT_FRESH_MS;
    if (isFresh) {
      setSyncing(false);
      setError('');
      return;
    }
    setSyncing(true);
    setError('');
    runDedupedCrmSync(activeScope, tenantScope, force)
      .then(() => {
        if (!active) return;
        setHasSettled(true);
        setError('');
      })
      .catch(e => {
        if (!active) return;
        if (!warmCrmSyncedScopes.has(activeScope) && store.getState().crm.leads.length === 0) {
          setError((e as Error).message);
        }
      })
      .finally(() => {
        if (active) {
          setSyncing(false);
          setHasSettled(true);
        }
      });
    return () => {
      active = false;
    };
  }, [activeScope, userId, tenantScope, revision]);

  // `loading` is true only on a cold initial fetch when no cached/Firestore rows are ready yet.
  // `syncing` stays true during non-blocking background reconciliation so the inline header pill can show.
  const loading = syncing && !hasSettled;
  return {
    loading,
    syncing,
    error,
    retry: () => {
      setSyncing(true);
      setError('');
      setRevision(v => v + 1);
    },
  };
}
export async function resolveGosLead(id: string, signal?: AbortSignal, preferWorkspace = false): Promise<{ lead: CanonicalLead; backend: 'api' | 'firestore' } | undefined> {
  const scope = store.getState().auth.tenant?.id;
  if (!scope) throw new Error('Sign in to open this contact.');
  const currentScope = () => !signal?.aborted && store.getState().auth.tenant?.id === scope;
  const commitSource = (lead: CanonicalLead, backend: 'api' | 'firestore') => {
    if (!currentScope()) return undefined;
    store.dispatch({ type: 'crm/setLeadBackend', payload: { scope, id, backend } });
    return { lead, backend };
  };
  async function workspace() {
    const snapshot = await getDoc(doc(db, 'tenants', scope!, 'leads', id));
    if (!currentScope() || !snapshot.exists()) return undefined;
    // The document ID is authoritative, even if a legacy embedded id is stale.
    return normalizeCRMLead({ ...snapshot.data(), id }, store.getState().crm.leads.find(lead => lead.id === id));
  }
  const useWorkspace = preferWorkspace || isWorkspaceOnlyLead(id);
  if (useWorkspace) {
    const lead = await workspace();
    if (!currentScope()) return undefined;
    if (lead) return commitSource(lead, 'firestore');
    if (preferWorkspace) throw new Error('This contact is no longer available in your workspace.');
  }
  try {
    const result = await gosApi.lead(id, signal);
    if (!currentScope()) return undefined;
    if (result.lead) return commitSource(normalizeLead(result.lead), 'api');
  } catch (error) { if (!missingApiLead(error)) throw error; }
  const lead = useWorkspace ? undefined : await workspace();
  if (!currentScope()) return undefined;
  if (lead) return commitSource(lead, 'firestore');
  throw new Error('This contact is no longer available in your workspace.');
}
// Poll the owning store after resolution; a Firestore fallback never clears the board.
export function useGosLead(leadId?: string) {
  const [error, setError] = useState(''); const [loading, setLoading] = useState(true); const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!leadId) { setLoading(false); return; }
    const controller = new AbortController(); const scope = store.getState().auth.tenant?.id;
    let timer: ReturnType<typeof setTimeout>; let workspaceOnly = false; let isInitial = true;
    async function load() {
      if (isInitial) setLoading(true);
      setError('');
      try {
        const result = await resolveGosLead(leadId!, controller.signal, workspaceOnly);
        if (!result || controller.signal.aborted || store.getState().auth.tenant?.id !== scope) return;
        workspaceOnly = result.backend === 'firestore';
        store.dispatch(
          store.getState().crm.leads.some(lead => lead.id === result.lead.id)
            ? reconcileLeads({ updates: [{ id: result.lead.id, changes: result.lead }] })
            : reconcileLeads({ adds: [result.lead] })
        );
      } catch (err) { if (!controller.signal.aborted) setError((err as Error).message); }
      finally {
        if (!controller.signal.aborted) {
          if (isInitial) { isInitial = false; setLoading(false); }
          timer = setTimeout(load, 10000);
        }
      }
    }
    void load(); return () => { controller.abort(); clearTimeout(timer); };
  }, [leadId, revision]);
  return { error, loading, retry: () => setRevision(value => value + 1) };
}
// Server responses supply IDs. Only commit canonical CRM fields after API success.
export async function dispatchGosCRM(action: { type: string; payload?: any }): Promise<any> {
  const authState = store.getState().auth;
  if (authState.user?.isTeamMember && /^viewer$/i.test(String(authState.user.teamRole || ''))) {
    throw new Error('Viewers have read-only access and cannot modify CRM records.');
  }
  const p = action.payload;
  if (action.type === addLead.type) {
    const data = await gosApi.createLead(leadPayload(p)) as { lead: ApiRecord };
    const lead = normalizeLead(data.lead);
    const current = store.getState().crm; const scope = store.getState().auth.tenant?.id;
    store.dispatch(hydrateCRM({ leads: [lead, ...current.leads.filter(item => item.id !== lead.id)], pipelines: current.pipelines, apiLeadIds: [...(current.apiLeadIds ?? []), lead.id], apiLeadScope: scope })); return lead;
  }
  if (action.type === 'crm/moveLead') {
    if (isWorkspaceOnlyLead(p.id)) return moveWorkspaceLead(p.id, p.stage);
    try {
      const existing = await gosApi.lead(p.id) as { lead?: ApiRecord | null; leads?: ApiRecord[] };
      const scope = store.getState().auth.tenant?.id;
      if (existing.leads && scope) hydrateAPILeadList(existing.leads, scope);
      if (!existing.lead) return await moveWorkspaceLead(p.id, p.stage);
    } catch (error) {
      if (!missingApiLead(error) && !isApiFirestoreBridgeError(error)) throw error;
      return await moveWorkspaceLead(p.id, p.stage);
    }
    let data: { lead: ApiRecord };
    try { data = await gosApi.moveLead(p.id, p.stage) as { lead: ApiRecord }; }
    catch (error) {
      // The record may have disappeared between the lookup and the stage write,
      // or the API's server-side Firestore bridge may be unreachable (5xx).
      if (!missingApiLead(error) && !isApiFirestoreBridgeError(error)) throw error;
      return await moveWorkspaceLead(p.id, p.stage);
    }
    const canonical = normalizeLead(data.lead);
    const scope = store.getState().auth.tenant?.id;
    if (scope) await setDoc(doc(db, 'tenants', scope, 'leads', p.id), JSON.parse(JSON.stringify(canonical)), { merge: true });
    store.dispatch(updateLead({ id: p.id, changes: canonical })); return data.lead;
  }
  if (action.type === 'crm/addLeadNote') {
    const saveNoteToWorkspace = () => {
      const lead = store.getState().crm.leads.find(item => item.id === p.id);
      if (!lead) throw new Error('This contact is no longer available.');
      return updateWorkspaceLead(p.id, { notes: [p.note, ...lead.notes], activities: [{ id: crypto.randomUUID(), type: 'note', title: 'Internal note added', detail: p.note, at: new Date().toISOString() }, ...lead.activities] });
    };
    if (isWorkspaceOnlyLead(p.id)) return saveNoteToWorkspace();
    try {
      const data = await gosApi.addNote(p.id, p.note) as { lead: ApiRecord };
      store.dispatch(updateLead({ id: p.id, changes: normalizeLead(data.lead) })); return data.lead;
    } catch (error) {
      if (!missingApiLead(error)) throw error;
      return saveNoteToWorkspace();
    }
  }
  if (action.type === updateLead.type || action.type === 'crm/setLeadConsent' || action.type === 'crm/setLeadFollowUpState') {
    const changes = action.type === updateLead.type ? p.changes : action.type === 'crm/setLeadConsent' ? p.consent : { followUpState: p.followUpState };
    const scope = store.getState().auth.tenant?.id;
    const existing = store.getState().crm.leads.find(lead => lead.id === p.id);
    if (!scope || !existing) throw new Error('This lead is no longer available in your workspace.');
    if (isWorkspaceOnlyLead(p.id)) return updateWorkspaceLead(p.id, changes);
    const body = leadPayload(changes); delete body.lifecycle_stage;
    let canonical = existing;
    if (Object.keys(body).length) {
      try {
        const data = await gosApi.updateLead(p.id, body) as { lead: ApiRecord };
        canonical = normalizeLead(data.lead);
      } catch (error) {
        if (!missingApiLead(error) && !isApiFirestoreBridgeError(error)) throw error;
        return updateWorkspaceLead(p.id, changes);
      }
    }
    if (changes.lifecycleStage !== undefined) {
      try {
        const data = await gosApi.moveLead(p.id, changes.lifecycleStage) as { lead: ApiRecord };
        canonical = normalizeLead(data.lead);
      } catch (error) {
        if (!missingApiLead(error) && !isApiFirestoreBridgeError(error)) throw error;
        return updateWorkspaceLead(p.id, changes);
      }
    }
    // Tasks, consent and follow-up fields are not in the Laravel contract.
    // Await their tenant-scoped Firestore write before reporting a successful save.
    const local = Object.fromEntries(Object.entries(changes).filter(([key]) => !(key in body) && key !== 'pipelineId' && key !== 'lifecycleStage' && key !== 'stage'));
    if (Object.keys(local).length || changes.pipelineId !== undefined || changes.stage !== undefined || changes.lifecycleStage !== undefined) {
      const activity = { id: crypto.randomUUID(), type: 'system' as const, title: 'Contact updated', detail: Object.keys(local).join(', '), at: new Date().toISOString() };
      const next = { ...canonical, ...changes, activities: [activity, ...canonical.activities] };
      await setDoc(doc(db, 'tenants', scope, 'leads', p.id), JSON.parse(JSON.stringify(next)), { merge: true });
      canonical = next;
    }
    if (store.getState().auth.tenant?.id !== scope) return undefined;
    store.dispatch(updateLead({ id: p.id, changes: canonical })); return canonical;
  }
  if (action.type === deleteLeads.type) {
    await bulkGosCRM(p, 'delete'); return p;
  }
  if (action.type === savePipeline.type) {
    const body = { name: p.name, stages: p.stages };
    const data = await (store.getState().crm.pipelines.some(row => row.id === p.id) ? gosApi.updatePipeline(p.id, body) : gosApi.createPipeline(body)) as { pipeline: Pipeline };
    store.dispatch(savePipeline(data.pipeline)); return data.pipeline;
  }
  return store.dispatch(action);
}

const IMPORT_CHUNK_SIZE = 150;
const API_IMPORT_FIELDS = new Set(['name', 'email', 'phone', 'company', 'source', 'owner', 'value', 'tags']);
const isUnreachableApiError = (error: unknown) =>
  !(error instanceof GosApiError) || error.status >= 500 || error.status === 429 || error.status === 404;

export async function importGosCRMContacts(options: {
  rows: string[][];
  mapping: Record<string, number>;
  pipelineId: string;
  duplicates: 'skip' | 'update';
  onProgress?: (done: number, total: number) => void;
}): Promise<{ added: number; updated: number; skipped: number; backend: 'api' | 'firestore' | 'mixed' }> {
  const { rows, mapping, pipelineId, duplicates, onProgress } = options;
  if (rows.length < 2) return { added: 0, updated: 0, skipped: 0, backend: 'api' };

  const header = rows[0];
  const dataRows = rows.slice(1);
  const total = dataRows.length;
  const apiMapping = Object.fromEntries(Object.entries(mapping).filter(([key]) => API_IMPORT_FIELDS.has(key)));
  const quoteCell = (value: string) => '"' + value.replaceAll('"', '""') + '"';

  const targetPipeline = pipelineId || 'main';
  const existingLeads = store.getState().crm.leads;
  const existingInTarget = new Set<string>();
  const existingInOtherPipelines = new Set<string>();
  for (const lead of existingLeads) {
    if (!lead.email) continue;
    const em = lead.email.trim().toLowerCase();
    if ((lead.pipelineId || 'main') === targetPipeline) existingInTarget.add(em);
    else existingInOtherPipelines.add(em);
  }

  const emailIdx = mapping.email;
  const hasNotesColumn = typeof mapping.notes === 'number' && mapping.notes >= 0 && dataRows.some(r => String(r[mapping.notes] ?? '').trim().length > 0);
  const hasCrossPipelineEmails =
    typeof emailIdx === 'number' &&
    dataRows.some(row => {
      const em = String(row[emailIdx] ?? '').trim().toLowerCase();
      return em.includes('@') && !existingInTarget.has(em) && existingInOtherPipelines.has(em);
    });

  let added = 0;
  let updated = 0;
  let skipped = 0;
  let usedApi = false;
  let usedFirestore = false;
  // Route directly to the pipeline-scoped Cloud Function when `notes` is mapped (unsupported
  // by the legacy CSV endpoint) or when emails exist in other pipelines, avoiding wasted double-calls.
  let apiReachable = !hasNotesColumn && !hasCrossPipelineEmails;
  const allFirestoreLeads: CanonicalLead[] = [];

  for (let offset = 0; offset < total; offset += IMPORT_CHUNK_SIZE) {
    const chunk = dataRows.slice(offset, offset + IMPORT_CHUNK_SIZE);
    let chunkResult: { added: number; updated: number; skipped: number } | undefined;

    if (apiReachable) {
      try {
        const csv = [header, ...chunk].map(row => row.map(quoteCell).join(',')).join('\n');
        const response = await gosApi.importLeads({ pipeline_id: pipelineId, duplicates, mapping: apiMapping, csv }) as { import: { added: number; updated: number; skipped: number } };
        const imp = response.import;
        const skippedAcrossPipelines =
          (imp.added ?? 0) === 0 &&
          (imp.updated ?? 0) === 0 &&
          (imp.skipped ?? 0) > 0 &&
          typeof emailIdx === 'number' &&
          chunk.some(row => {
            const em = String(row[emailIdx] ?? '').trim().toLowerCase();
            return em.includes('@') && !existingInTarget.has(em);
          });
        if (!skippedAcrossPipelines) {
          chunkResult = imp;
          usedApi = true;
        } else {
          apiReachable = false;
        }
      } catch (error) {
        if (!isUnreachableApiError(error)) throw error;
        apiReachable = false;
      }
    }

    if (!chunkResult) {
      const contacts = chunk.map(row => {
        const get = (field: string) => {
          const idx = mapping[field];
          return typeof idx === 'number' && idx >= 0 ? String(row[idx] ?? '').trim() : '';
        };
        return {
          name: get('name'),
          email: get('email'),
          phone: get('phone'),
          company: get('company'),
          source: get('source') || 'CSV Import',
          owner: get('owner') || 'Unassigned',
          value: get('value'),
          tags: get('tags'),
          notes: get('notes'),
        };
      });
      const fallback = await callBackend<{ import: { added: number; updated: number; skipped: number }; leads: ApiRecord[] }>(
        'importCrmContacts',
        { pipelineId, duplicates, contacts },
        60000,
      );
      chunkResult = fallback.import;
      usedFirestore = true;
      if (Array.isArray(fallback.leads) && fallback.leads.length) {
        for (const raw of fallback.leads) allFirestoreLeads.push(normalizeLead(raw));
      }
    }

    added += chunkResult.added ?? 0;
    updated += chunkResult.updated ?? 0;
    skipped += chunkResult.skipped ?? 0;
    onProgress?.(Math.min(total, offset + chunk.length), total);
  }

  if (allFirestoreLeads.length) {
    const scope = store.getState().auth.tenant?.id;
    const current = store.getState().crm;
    store.dispatch(
      hydrateCRM({
        leads: mergeCRMLeads(allFirestoreLeads, current.leads),
        pipelines: current.pipelines,
        firestoreLeadIds: allFirestoreLeads.map(l => l.id),
        firestoreLeadScope: scope,
      }),
    );
  }

  if (usedApi) {
    await refreshGosCRM().catch(() => undefined);
  }

  const backend = usedApi && usedFirestore ? 'mixed' : usedFirestore ? 'firestore' : 'api';
  return { added, updated, skipped, backend };
}
