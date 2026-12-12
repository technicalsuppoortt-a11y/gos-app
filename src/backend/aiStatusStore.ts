import { useEffect, useState, useSyncExternalStore } from 'react';

import { useSelector } from 'react-redux';
import { collection, doc, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { auth, db, primaryDb } from './firebase';
import { gosApi, type GosAssistant, type GosSource } from './gosApi';
import { entitledTools, isLive, type BillingSubscription } from './billing';
import { isDemoAccount } from './demoContext';
import { isDemoSessionActive } from '../demo/mode';
import type { RootState } from '../store';

export type UnifiedAIStatus =
  | 'Checking'
  | 'Active'
  | 'Ready'
  | 'Syncing'
  | 'Disabled'
  | 'Error';

export interface PlatformToolEntry {
  enabled?: boolean;
  status?: string;
}

interface WorkspaceMirroredAIState {
  tenantId: string;
  userId?: string;
  status: UnifiedAIStatus;
  isEnabled: boolean;
  updatedAt: string;
}

const LOCAL_MIRROR_STORAGE_KEY = 'gos.ai-status.workspaces.v1';
const BROADCAST_CHANNEL_NAME = 'gos:ai-status-sync';

/**
 * Normalizes boolean / number / string / enum variations returned by the backend AI endpoints
 * into a single canonical boolean.
 */
export function isAiEnabled(
  assistant: (Partial<GosAssistant> & Record<string, unknown>) | null | undefined,
): boolean {
  if (!assistant || typeof assistant !== 'object') return false;

  const rawFlag =
    assistant.live_enabled ??
    assistant.isAiEnabled ??
    assistant.is_ai_enabled ??
    assistant.enabled ??
    assistant.ai_enabled ??
    assistant.is_active ??
    assistant.active;

  if (typeof rawFlag === 'boolean') return rawFlag;
  if (typeof rawFlag === 'number') return rawFlag === 1;
  if (typeof rawFlag === 'string') {
    const clean = rawFlag.trim().toLowerCase();
    if (['true', '1', 'yes', 'on', 'active', 'enabled', 'live', 'ready'].includes(clean)) {
      return true;
    }
    if (['false', '0', 'no', 'off', 'disabled', 'paused', 'inactive'].includes(clean)) {
      return false;
    }
  }

  const rawEnum = assistant.aiStatus ?? assistant.ai_status ?? assistant.status;
  if (typeof rawEnum === 'string') {
    const st = rawEnum.trim().toLowerCase();
    if (['active', 'enabled', 'live', 'ready', 'online', 'syncing'].includes(st)) return true;
    if (['disabled', 'paused', 'inactive', 'off'].includes(st)) return false;
  }

  return false;
}

function hasAnyEnabledChannel(channels: unknown): boolean | null {
  if (!channels) return null;
  if (Array.isArray(channels)) {
    if (channels.length === 0) return null;
    return channels.some(item => {
      if (typeof item === 'boolean') return item;
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        if (typeof rec.enabled === 'boolean') return rec.enabled;
        if (typeof rec.status === 'string') {
          return ['connected', 'active', 'enabled', 'live'].includes(rec.status.toLowerCase());
        }
      }
      return false;
    });
  }
  if (typeof channels === 'object') {
    const vals = Object.values(channels as Record<string, unknown>);
    if (vals.length === 0) return null;
    return vals.some(v => {
      if (typeof v === 'boolean') return v;
      if (typeof v === 'number') return v === 1;
      if (typeof v === 'string') return ['true', '1', 'active', 'enabled', 'connected'].includes(v.toLowerCase());
      if (v && typeof v === 'object') {
        const rec = v as Record<string, unknown>;
        if (typeof rec.enabled === 'boolean') return rec.enabled;
        if (typeof rec.status === 'string') {
          return ['connected', 'active', 'enabled', 'live'].includes(rec.status.toLowerCase());
        }
      }
      return false;
    });
  }
  return null;
}

export function isPlatformAiToolsEnabled(
  tools: Record<string, PlatformToolEntry> | null | undefined,
): boolean {
  if (!tools || typeof tools !== 'object') return true;
  const followUp = tools['ai-followup'];
  const copilot = tools['ai-copilot'];
  if (!followUp && !copilot) return true;

  const isToolOn = (entry?: PlatformToolEntry) => {
    if (!entry) return true;
    if (entry.enabled === false) return false;
    if (typeof entry.status === 'string' && /^(disabled|maintenance)$/i.test(entry.status.trim())) {
      return false;
    }
    return true;
  };

  if (followUp && !isToolOn(followUp)) return false;
  if (!followUp && copilot && !isToolOn(copilot)) return false;
  return true;
}

/**
 * Computes the canonical header badge status from normalized backend payloads.
 */
export function normalizeBackendAiStatus(params: {
  assistant?: (Partial<GosAssistant> & Record<string, unknown>) | null;
  sources?: GosSource[] | null;
  platformTools?: Record<string, PlatformToolEntry> | null;
}): UnifiedAIStatus {
  const { assistant, sources, platformTools } = params;

  if (!isPlatformAiToolsEnabled(platformTools)) {
    return 'Disabled';
  }

  const enabled = isAiEnabled(assistant);
  if (!enabled) {
    return 'Disabled';
  }

  if (Array.isArray(sources)) {
    if (sources.some(s => ['error', 'failed'].includes(String(s?.status || '').toLowerCase()))) {
      return 'Error';
    }
    if (
      sources.some(s =>
        ['queued', 'processing', 'indexing'].includes(String(s?.status || '').toLowerCase()),
      )
    ) {
      return 'Syncing';
    }
  }

  const anyChannelActive = hasAnyEnabledChannel(assistant?.channels);
  if (anyChannelActive === false) {
    return 'Ready';
  }
  return 'Active';
}

function loadPersistedWorkspaceMirrors(): Map<string, WorkspaceMirroredAIState> {
  const map = new Map<string, WorkspaceMirroredAIState>();
  if (typeof window === 'undefined') return map;
  try {
    const raw = window.localStorage.getItem(LOCAL_MIRROR_STORAGE_KEY);
    if (!raw) return map;
    const parsed = JSON.parse(raw) as Record<string, WorkspaceMirroredAIState>;
    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        if (v && typeof v.status === 'string') {
          map.set(k, v);
        }
      }
    }
  } catch {
    /* ignore storage access errors */
  }
  return map;
}

function savePersistedWorkspaceMirrors(map: Map<string, WorkspaceMirroredAIState>) {
  if (typeof window === 'undefined') return;
  try {
    const plain: Record<string, WorkspaceMirroredAIState> = {};
    for (const [k, v] of map.entries()) {
      plain[k] = v;
    }
    window.localStorage.setItem(LOCAL_MIRROR_STORAGE_KEY, JSON.stringify(plain));
  } catch {
    /* ignore storage quota */
  }
}

const workspaceMirrors = loadPersistedWorkspaceMirrors();
function sameMirrorState(previous: WorkspaceMirroredAIState | undefined, record: WorkspaceMirroredAIState): boolean {
  return previous?.tenantId === record.tenantId && previous.userId === record.userId && previous.status === record.status && previous.isEnabled === record.isEnabled;
}
const statusByScopeCache = new Map<string, UnifiedAIStatus>();
const listeners = new Set<() => void>();

let broadcastChannel: BroadcastChannel | null = null;
if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
  try {
    broadcastChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    broadcastChannel.onmessage = event => {
      const msg = event?.data as
        | { type?: string; record?: WorkspaceMirroredAIState; aliases?: string[] }
        | undefined;
      if (msg?.type === 'ai-status-mirror' && msg.record?.tenantId) {
        if ([msg.record.tenantId, ...(msg.aliases ?? [])].every(key => sameMirrorState(workspaceMirrors.get(key), msg.record!))) return;
        workspaceMirrors.set(msg.record.tenantId, msg.record);
        for (const alias of msg.aliases ?? []) {
          if (alias) workspaceMirrors.set(alias, msg.record);
        }
        window.dispatchEvent(new Event('gos:ai-mirror-changed'));
        emitChange();
      } else if (msg?.type === 'ai-status-refresh') {
        window.dispatchEvent(new Event('gos:ai-status-changed'));
      }
    };
  } catch {
    broadcastChannel = null;
  }
}

interface StoreSnapshot {
  scopeKey: string;
  status: UnifiedAIStatus;
  platformTools: Record<string, PlatformToolEntry>;
  adminFocusedWorkspaceId: string;
  updatedAt: number;
}

let currentSnapshot: StoreSnapshot = {
  scopeKey: '',
  status: 'Checking',
  platformTools: {},
  adminFocusedWorkspaceId: '',
  updatedAt: 0,
};

function emitChange() {
  listeners.forEach(fn => fn());
}

function subscribeStore(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getStoreSnapshot(): StoreSnapshot {
  return currentSnapshot;
}

export function setAdminFocusedWorkspaceScope(workspaceId: string) {
  const clean = String(workspaceId || '').trim();
  if (currentSnapshot.adminFocusedWorkspaceId === clean) return;
  currentSnapshot = {
    ...currentSnapshot,
    adminFocusedWorkspaceId: clean,
    updatedAt: Date.now(),
  };
  emitChange();
  notifyUnifiedAIStatusChanged();
}

function recordWorkspaceMirror(
  record: WorkspaceMirroredAIState,
  aliases: string[] = [],
  persistFirestore = false,
) {
  const cleanKeys = [
    ...new Set([record.tenantId, record.userId ?? '', ...aliases].map(s => s.trim()).filter(Boolean)),
  ];
  if (cleanKeys.every(key => sameMirrorState(workspaceMirrors.get(key), record))) return;
  for (const key of cleanKeys) {
    workspaceMirrors.set(key, record);
  }
  savePersistedWorkspaceMirrors(workspaceMirrors);

  if (persistFirestore && auth.currentUser) {
    for (const key of cleanKeys) {
      if (key.includes('/')) continue;
      void setDoc(doc(db, 'settings', `aiStatusMirror_${key}`), record, { merge: true }).catch(
        () => null,
      );
    }
  }

  try {
    broadcastChannel?.postMessage({
      type: 'ai-status-mirror',
      record,
      aliases: cleanKeys,
    });
  } catch {
    /* ignore */
  }
}

let activeAgencyInheritanceContext: {
  enabled: boolean;
  parentAdminId: string;
  parentAdminTenantId: string;
  hasEntitledAiAccess: boolean;
} = {
  enabled: false,
  parentAdminId: '',
  parentAdminTenantId: '',
  hasEntitledAiAccess: true,
};

function resolveParentAdminInheritedStatus(params: {
  parentAdminId: string;
  parentAdminTenantId: string;
  platformTools: Record<string, PlatformToolEntry>;
  backendHealthy: boolean;
  hasEntitledAiAccess?: boolean;
}): UnifiedAIStatus {
  const {
    parentAdminId,
    parentAdminTenantId,
    platformTools,
    backendHealthy,
    hasEntitledAiAccess = true,
  } = params;
  if (!isPlatformAiToolsEnabled(platformTools) || !hasEntitledAiAccess) {
    return 'Disabled';
  }

  const candidateKeys = [
    parentAdminTenantId,
    parentAdminId,
    parentAdminId ? `workspace-${parentAdminId}` : '',
  ]
    .map(k => k.trim())
    .filter(Boolean);

  for (const key of candidateKeys) {
    const mirror = workspaceMirrors.get(key);
    if (!mirror || mirror.status === 'Checking') continue;
    if (mirror.status === 'Disabled' && !mirror.isEnabled) {
      return 'Disabled';
    }
    if (mirror.status === 'Active' || mirror.status === 'Syncing' || mirror.status === 'Ready') {
      return mirror.status;
    }
  }

  return backendHealthy ? 'Active' : 'Disabled';
}

export function publishAssistantToUnifiedAIStore(
  scopeKey: string,
  assistant: Partial<GosAssistant> & Record<string, unknown>,
  sources?: GosSource[],
  _role?: string | null,
  tenantId?: string,
  userId?: string,
) {
  const ownEnabled = isAiEnabled(assistant);
  const nextStatus =
    !ownEnabled && activeAgencyInheritanceContext.enabled
      ? resolveParentAdminInheritedStatus({
          parentAdminId: activeAgencyInheritanceContext.parentAdminId,
          parentAdminTenantId: activeAgencyInheritanceContext.parentAdminTenantId,
          platformTools: currentSnapshot.platformTools,
          backendHealthy: true,
          hasEntitledAiAccess: activeAgencyInheritanceContext.hasEntitledAiAccess,
        })
      : normalizeBackendAiStatus({
          assistant,
          sources: sources ?? null,
          platformTools: currentSnapshot.platformTools,
        });

  statusByScopeCache.set(scopeKey, nextStatus);
  if (currentSnapshot.scopeKey === scopeKey && currentSnapshot.status !== nextStatus) {
    currentSnapshot = {
      ...currentSnapshot,
      status: nextStatus,
      updatedAt: Date.now(),
    };
    emitChange();
  }

  const effectiveTenant = (tenantId || userId || '').trim();
  if (effectiveTenant && (ownEnabled || !activeAgencyInheritanceContext.enabled)) {
    const bareId = effectiveTenant.replace(/^workspace-/, '');
    const aliases = [
      effectiveTenant,
      bareId,
      bareId ? `workspace-${bareId}` : '',
      userId || '',
    ].filter(Boolean);
    recordWorkspaceMirror(
      {
        tenantId: effectiveTenant,
        ...(userId ? { userId } : {}),
        status: nextStatus,
        isEnabled: ownEnabled,
        updatedAt: new Date().toISOString(),
      },
      aliases,
      true,
    );
  }
}

export function notifyUnifiedAIStatusChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('gos:ai-status-changed'));
  }
  try {
    broadcastChannel?.postMessage({ type: 'ai-status-refresh' });
  } catch {
    /* ignore */
  }
}

function resolveAdminUnifiedStatus(params: {
  adminAssistant: (Partial<GosAssistant> & Record<string, unknown>) | null;
  adminSources: GosSource[] | null;
  platformTools: Record<string, PlatformToolEntry>;
  focusedWorkspaceId: string;
  managedWorkspaceIds: string[];
  backendHealthy: boolean;
}): UnifiedAIStatus {
  const {
    adminAssistant,
    adminSources,
    platformTools,
    focusedWorkspaceId,
    managedWorkspaceIds,
    backendHealthy,
  } = params;

  if (!isPlatformAiToolsEnabled(platformTools)) {
    return 'Disabled';
  }

  // 1. If a specific workspace is selected on /admin/conversations, reflect its exact backend status
  if (focusedWorkspaceId) {
    const bare = focusedWorkspaceId.replace(/^workspace-/, '');
    const focusedMirror =
      workspaceMirrors.get(focusedWorkspaceId) ??
      workspaceMirrors.get(bare) ??
      workspaceMirrors.get(`workspace-${bare}`);
    if (focusedMirror && focusedMirror.status !== 'Checking') {
      return focusedMirror.status;
    }
  }

  // 2. If the admin's own backend assistant is explicitly enabled, normalize it directly
  if (adminAssistant && isAiEnabled(adminAssistant)) {
    return normalizeBackendAiStatus({
      assistant: adminAssistant,
      sources: adminSources,
      platformTools,
    });
  }

  // 3. Check the active / pinned sub-account workspace if one was recently viewed on /dashboard
  // Only prefer its mirror when that sub-account explicitly enabled its own AI configuration.
  if (typeof window !== 'undefined') {
    try {
      const activeSubId = (window.localStorage.getItem('activeSubAccountId') || '').trim();
      if (activeSubId) {
        const subMirror =
          workspaceMirrors.get(`workspace-${activeSubId}`) ?? workspaceMirrors.get(activeSubId);
        if (subMirror && subMirror.status !== 'Checking' && subMirror.isEnabled) {
          return subMirror.status;
        }
      }
    } catch {
      /* ignore */
    }
  }

  // 4. Aggregate across managed workspaces that have synced their backend AI status
  const candidateMirrors: WorkspaceMirroredAIState[] = [];
  const seenTenants = new Set<string>();
  const lookupIds =
    managedWorkspaceIds.length > 0
      ? managedWorkspaceIds
      : [...workspaceMirrors.keys()];

  for (const id of lookupIds) {
    const bare = id.replace(/^workspace-/, '');
    const m =
      workspaceMirrors.get(id) ??
      workspaceMirrors.get(`workspace-${bare}`) ??
      workspaceMirrors.get(bare);
    if (m && m.status !== 'Checking' && !seenTenants.has(m.tenantId)) {
      seenTenants.add(m.tenantId);
      candidateMirrors.push(m);
    }
  }

  if (candidateMirrors.length > 0) {
    // Sort most recently updated workspace first
    candidateMirrors.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    if (candidateMirrors.some(m => m.status === 'Active')) return 'Active';
    if (candidateMirrors.some(m => m.status === 'Syncing')) return 'Syncing';
    if (candidateMirrors.some(m => m.status === 'Ready')) return 'Ready';
    if (candidateMirrors.some(m => m.status === 'Error')) return 'Error';
    return 'Disabled';
  }

  // 5. Fallback before any workspace mirror is recorded: Admin accounts govern platform/workspace AI
  // rather than owning a personal /dashboard/follow-up bot, so reflect backend & platform tool readiness.
  return backendHealthy ? 'Active' : 'Disabled';
}

let globalPlatformToolsMap: Record<string, PlatformToolEntry> = {};
let scopedAdminToolsMap: Record<string, PlatformToolEntry> = {};
let platformToolsUnsub: (() => void) | null = null;
let platformToolsRefCount = 0;

function mergeAiToolPolicies(
  globalTools: Record<string, PlatformToolEntry>,
  adminTools: Record<string, PlatformToolEntry>,
): Record<string, PlatformToolEntry> {
  const merged: Record<string, PlatformToolEntry> = { ...globalTools };
  for (const [id, adminEntry] of Object.entries(adminTools)) {
    const globalEntry = globalTools[id];
    if (
      globalEntry &&
      (globalEntry.enabled === false ||
        /^(disabled|maintenance)$/i.test(String(globalEntry.status || '').trim()))
    ) {
      merged[id] = globalEntry;
    } else {
      merged[id] = { ...globalEntry, ...adminEntry };
    }
  }
  return merged;
}

function retainPlatformToolsWatcher() {
  platformToolsRefCount += 1;
  if (!platformToolsUnsub) {
    try {
      platformToolsUnsub = onSnapshot(
        doc(primaryDb, 'settings', 'platformTools'),
        snap => {
          globalPlatformToolsMap = (snap.data()?.tools ?? {}) as Record<string, PlatformToolEntry>;
          currentSnapshot = {
            ...currentSnapshot,
            platformTools: mergeAiToolPolicies(globalPlatformToolsMap, scopedAdminToolsMap),
            updatedAt: Date.now(),
          };
          notifyUnifiedAIStatusChanged();
          emitChange();
        },
        () => {
          /* keep defaults if auxiliary settings doc is unavailable */
        },
      );
    } catch {
      platformToolsUnsub = null;
    }
  }
  return () => {
    platformToolsRefCount = Math.max(0, platformToolsRefCount - 1);
    if (platformToolsRefCount === 0 && platformToolsUnsub) {
      platformToolsUnsub();
      platformToolsUnsub = null;
    }
  };
}

export function useUnifiedAIStatus(): UnifiedAIStatus {

  const userId = useSelector((s: RootState) => s.auth.user?.id || '');
  const tenantId = useSelector((s: RootState) => s.auth.tenant?.id || '');
  const role = useSelector((s: RootState) => s.auth.role || '');
  const isImpersonating = useSelector((s: RootState) => Boolean(s.auth.impersonation));
  const accountType = useSelector((s: RootState) => s.auth.user?.accountType || '');
  const isTeamMember = useSelector((s: RootState) => Boolean(s.auth.user?.isTeamMember));
  const teamOwnerId = useSelector((s: RootState) => s.auth.user?.ownerId || '');
  const impersonatorRole = useSelector((s: RootState) =>
    String(s.auth.impersonation?.role || '').toUpperCase(),
  );
  const parentAdminId = useSelector(
    (s: RootState) =>
      s.auth.impersonation?.user?.id ||
      s.auth.user?.billingOwnerId ||
      s.auth.user?.supportParentId ||
      s.auth.user?.parentAdminId ||
      (!s.auth.user?.isTeamMember ? s.auth.user?.ownerId : '') ||
      '',
  );
  const parentAdminTenantId = useSelector(
    (s: RootState) => s.auth.impersonation?.tenant?.id || '',
  );

  const snap = useSyncExternalStore(subscribeStore, getStoreSnapshot, getStoreSnapshot);
  const focusedWs = snap.adminFocusedWorkspaceId;
  const normalizedRole = String(role || '').toUpperCase();
  const isAdminSurfaceRole =
    (normalizedRole === 'ADMIN' || normalizedRole === 'SUPER_ADMIN') && !isImpersonating;

  // Live subscription / shared-billing entitlement state for USER workspaces
  const bypassEntitlementWatcher =
    isAdminSurfaceRole || isDemoAccount || isDemoSessionActive() || !userId;
  const entitlementScope = bypassEntitlementWatcher
    ? ''
    : `${userId}:${tenantId}:${accountType}:${parentAdminId}:${isImpersonating}:${isTeamMember}:${teamOwnerId}`;

  const [entitlementState, setEntitlementState] = useState<{
    scope: string;
    entitled: boolean;
  }>({ scope: '', entitled: true });

  useEffect(() => {
    if (!entitlementScope) return;

    const isAgencyAccount = accountType === 'agency';
    const targetDb = isImpersonating ? primaryDb : db;
    const unsubs: Array<() => void> = [];

    if (isAgencyAccount) {
      if (!parentAdminId) return;
      let parentSub: BillingSubscription | null | undefined = undefined;
      let parentCredits: number | null = null;
      let parentRole = '';

      const evaluateAgency = () => {
        if (parentSub === undefined && parentCredits === null && !parentRole) return;
        const isParentSuper = parentRole.toUpperCase() === 'SUPER_ADMIN';
        let nextEntitled = true;
        if (isParentSuper && !parentSub) {
          nextEntitled = true;
        } else if (parentSub) {
          const subActive = isLive(parentSub);
          const tools = entitledTools(parentSub);
          const hasAiTool =
            !parentSub.plan?.tools?.length ||
            tools.includes('ai-copilot') ||
            tools.includes('ai-followup');
          const hasAiChannel =
            !parentSub.plan?.channels?.length || parentSub.plan.channels.includes('ai');
          nextEntitled = subActive && hasAiTool && hasAiChannel;
        } else {
          nextEntitled = Boolean((parentCredits ?? 0) > 0 || isImpersonating);
        }
        setEntitlementState({ scope: entitlementScope, entitled: nextEntitled });
        notifyUnifiedAIStatusChanged();
      };

      unsubs.push(
        onSnapshot(
          doc(targetDb, 'users', parentAdminId),
          uSnap => {
            parentRole = String(uSnap.data()?.role || '');
            evaluateAgency();
          },
          () => {
            parentRole = 'ADMIN';
            evaluateAgency();
          },
        ),
        onSnapshot(
          doc(targetDb, 'billingSubscriptions', parentAdminId),
          sSnap => {
            parentSub = sSnap.exists() ? (sSnap.data() as BillingSubscription) : null;
            evaluateAgency();
          },
          () => {
            parentSub = null;
            evaluateAgency();
          },
        ),
        onSnapshot(
          doc(targetDb, 'billingWallets', parentAdminId),
          wSnap => {
            parentCredits = wSnap.exists() ? Number(wSnap.data()?.balance ?? 0) : 0;
            evaluateAgency();
          },
          () => {
            parentCredits = 0;
            evaluateAgency();
          },
        ),
      );
      return () => {
        unsubs.forEach(fn => fn());
      };
    }

    // Standard USER or Workspace Team Member: evaluate subscription & wallet on the workspace subscriber UID
    const subscriberId =
      (isTeamMember && teamOwnerId) ||
      (tenantId ? tenantId.replace(/^workspace-/, '') : '') ||
      userId;

    if (!subscriberId) return;

    let userSub: BillingSubscription | null | undefined = undefined;
    let userCredits: number | null = null;

    const evaluateUser = () => {
      if (userSub === undefined) return;
      let nextEntitled = false;
      if (userSub && isLive(userSub)) {
        const tools = entitledTools(userSub);
        const hasAiTool =
          !userSub.plan?.tools?.length ||
          tools.includes('ai-copilot') ||
          tools.includes('ai-followup');
        const hasAiChannel =
          !userSub.plan?.channels?.length || userSub.plan.channels.includes('ai');
        nextEntitled = hasAiTool && hasAiChannel;
      } else if ((userCredits ?? 0) > 0) {
        nextEntitled = true;
      }
      setEntitlementState({ scope: entitlementScope, entitled: nextEntitled });
      notifyUnifiedAIStatusChanged();
    };

    unsubs.push(
      onSnapshot(
        doc(targetDb, 'billingSubscriptions', subscriberId),
        sSnap => {
          userSub = sSnap.exists() ? (sSnap.data() as BillingSubscription) : null;
          evaluateUser();
        },
        () => {
          userSub = null;
          evaluateUser();
        },
      ),
      onSnapshot(
        doc(targetDb, 'billingWallets', subscriberId),
        wSnap => {
          userCredits = wSnap.exists() ? Number(wSnap.data()?.balance ?? 0) : 0;
          evaluateUser();
        },
        () => {
          userCredits = 0;
          evaluateUser();
        },
      ),
    );

    return () => {
      unsubs.forEach(fn => fn());
    };
  }, [
    entitlementScope,
    userId,
    tenantId,
    accountType,
    parentAdminId,
    isImpersonating,
    isTeamMember,
    teamOwnerId,
  ]);

  const entitlementReady =
    bypassEntitlementWatcher ||
    (accountType === 'agency' && !parentAdminId) ||
    entitlementState.scope === entitlementScope;
  const aiEntitled = bypassEntitlementWatcher
    ? true
    : accountType === 'agency' && !parentAdminId
      ? true
      : entitlementState.scope === entitlementScope
        ? entitlementState.entitled
        : true;

  const isAdminLinkedUserRole =
    !isAdminSurfaceRole &&
    Boolean(
      parentAdminId ||
        accountType === 'agency' ||
        (isImpersonating &&
          (impersonatorRole === 'ADMIN' || impersonatorRole === 'SUPER_ADMIN')),
    );

  const scopeKey = `${normalizedRole}:${userId}:${tenantId}:${isImpersonating}:${isAdminLinkedUserRole ? `linked:${parentAdminId}:${aiEntitled}` : `user:${aiEntitled}`}:${isAdminSurfaceRole ? focusedWs : ''}`;

  const adminToolsOwnerId =
    normalizedRole === 'SUPER_ADMIN'
      ? ''
      : isAdminSurfaceRole
        ? userId
        : parentAdminId;

  useEffect(() => {
    return retainPlatformToolsWatcher();
  }, []);

  useEffect(() => {
    if (!adminToolsOwnerId) {
      scopedAdminToolsMap = {};
      currentSnapshot = {
        ...currentSnapshot,
        platformTools: { ...globalPlatformToolsMap },
        updatedAt: Date.now(),
      };
      emitChange();
      return;
    }
    try {
      const unsub = onSnapshot(
        doc(primaryDb, 'settings', `platformTools_admin_${adminToolsOwnerId}`),
        snap => {
          scopedAdminToolsMap = (snap.data()?.tools ?? {}) as Record<string, PlatformToolEntry>;
          currentSnapshot = {
            ...currentSnapshot,
            platformTools: mergeAiToolPolicies(globalPlatformToolsMap, scopedAdminToolsMap),
            updatedAt: Date.now(),
          };
          notifyUnifiedAIStatusChanged();
          emitChange();
        },
        () => {},
      );
      return () => unsub();
    } catch {
      return undefined;
    }
  }, [adminToolsOwnerId]);

  // Real-time Firestore listener for parent Admin AI status mirror when signed in as an Admin-linked user
  useEffect(() => {
    if (!userId || isAdminSurfaceRole || !parentAdminId || !auth.currentUser) return;
    let active = true;
    const targetDb = isImpersonating ? primaryDb : db;
    const keys = [
      ...new Set(
        [parentAdminId, `workspace-${parentAdminId}`, parentAdminTenantId]
          .map(k => k.trim())
          .filter(k => k && !k.includes('/')),
      ),
    ];
    const unsubs: Array<() => void> = [];
    for (const key of keys) {
      try {
        unsubs.push(
          onSnapshot(
            doc(targetDb, 'settings', `aiStatusMirror_${key}`),
            docSnap => {
              if (!active || !docSnap.exists()) return;
              const raw = docSnap.data() as Partial<WorkspaceMirroredAIState>;
              if (!raw || typeof raw.status !== 'string') return;
              const record: WorkspaceMirroredAIState = {
                tenantId: String(raw.tenantId || key),
                ...(raw.userId ? { userId: String(raw.userId) } : {}),
                status: raw.status as UnifiedAIStatus,
                isEnabled: Boolean(raw.isEnabled),
                updatedAt: String(raw.updatedAt || new Date().toISOString()),
              };
              if (sameMirrorState(workspaceMirrors.get(key), record)) return;
              workspaceMirrors.set(key, record);
              savePersistedWorkspaceMirrors(workspaceMirrors);
              window.dispatchEvent(new Event('gos:ai-mirror-changed'));
            },
            () => {},
          ),
        );
      } catch {
        /* optional mirror doc */
      }
    }
    return () => {
      active = false;
      unsubs.forEach(fn => fn());
    };
  }, [userId, isAdminSurfaceRole, parentAdminId, parentAdminTenantId, isImpersonating]);

  // Real-time Firestore listener for workspace AI status mirrors when in Admin view
  useEffect(() => {
    if (!userId || !isAdminSurfaceRole || !auth.currentUser) return;

    let active = true;
    const mirrorUnsubs = new Map<string, () => void>();
    const managedIdsSet = new Set<string>();

    const watchMirrorDoc = (wsId: string) => {
      const clean = wsId.trim();
      if (!clean || clean.includes('/') || mirrorUnsubs.has(clean)) return;
      managedIdsSet.add(clean);
      try {
        const unsub = onSnapshot(
          doc(primaryDb, 'settings', `aiStatusMirror_${clean}`),
          docSnap => {
            if (!active || !docSnap.exists()) return;
            const raw = docSnap.data() as Partial<WorkspaceMirroredAIState>;
            if (!raw || typeof raw.status !== 'string') return;
            const record: WorkspaceMirroredAIState = {
              tenantId: String(raw.tenantId || clean),
              ...(raw.userId ? { userId: String(raw.userId) } : {}),
              status: raw.status as UnifiedAIStatus,
              isEnabled: Boolean(raw.isEnabled),
              updatedAt: String(raw.updatedAt || new Date().toISOString()),
            };
            if (sameMirrorState(workspaceMirrors.get(clean), record)) return;
            workspaceMirrors.set(clean, record);
            savePersistedWorkspaceMirrors(workspaceMirrors);
            window.dispatchEvent(new Event('gos:ai-mirror-changed'));
          },
          () => {
            /* optional doc */
          },
        );
        mirrorUnsubs.set(clean, unsub);
      } catch {
        /* ignore */
      }
    };

    if (focusedWs) {
      watchMirrorDoc(focusedWs);
      const bare = focusedWs.replace(/^workspace-/, '');
      if (bare) {
        watchMirrorDoc(bare);
        watchMirrorDoc(`workspace-${bare}`);
      }
    }

    try {
      const activeSub = (
        window.localStorage.getItem(`activeSubAccountId:${userId}`) ||
        window.localStorage.getItem('activeSubAccountId') ||
        ''
      ).trim();
      if (activeSub) {
        watchMirrorDoc(activeSub);
        watchMirrorDoc(`workspace-${activeSub}`);
      }
    } catch {
      /* ignore */
    }

    let tenantsUnsub: (() => void) | null = null;
    let usersUnsub: (() => void) | null = null;

    try {
      const tenantsQuery =
        normalizedRole === 'SUPER_ADMIN'
          ? collection(primaryDb, 'tenants')
          : query(collection(primaryDb, 'tenants'), where('ownerId', '==', userId));
      tenantsUnsub = onSnapshot(
        tenantsQuery,
        qSnap => {
          if (!active) return;
          for (const d of qSnap.docs.slice(0, 25)) {
            watchMirrorDoc(d.id);
          }
        },
        () => {},
      );
    } catch {
      tenantsUnsub = null;
    }

    try {
      const usersQuery =
        normalizedRole === 'SUPER_ADMIN'
          ? query(collection(primaryDb, 'users'), where('role', '==', 'USER'))
          : query(collection(primaryDb, 'users'), where('supportParentId', '==', userId));
      usersUnsub = onSnapshot(
        usersQuery,
        qSnap => {
          if (!active) return;
          for (const d of qSnap.docs.slice(0, 25)) {
            const uData = d.data();
            watchMirrorDoc(d.id);
            watchMirrorDoc(`workspace-${d.id}`);
            if (typeof uData?.tenantId === 'string' && uData.tenantId.trim()) {
              watchMirrorDoc(uData.tenantId.trim());
            }
          }
        },
        () => {},
      );
    } catch {
      usersUnsub = null;
    }

    return () => {
      active = false;
      tenantsUnsub?.();
      usersUnsub?.();
      mirrorUnsubs.forEach(fn => fn());
      mirrorUnsubs.clear();
    };
  }, [userId, isAdminSurfaceRole, normalizedRole, focusedWs]);

  useEffect(() => {
    if (!userId) return;

    const cached = statusByScopeCache.get(scopeKey);
    if (currentSnapshot.scopeKey !== scopeKey) {
      currentSnapshot = {
        ...currentSnapshot,
        scopeKey,
        status: cached ?? 'Checking',
        updatedAt: Date.now(),
      };
      emitChange();
    }

    const controller = new AbortController();
    let inFlight = false;
    let lastAdminAssistant: (Partial<GosAssistant> & Record<string, unknown>) | null = null;
    let lastAdminSources: GosSource[] | null = null;
    let lastBackendHealthy = true;

    const recomputeAdminFromMirrors = () => {
      if (!isAdminSurfaceRole || controller.signal.aborted) return;
      const resolved = resolveAdminUnifiedStatus({
        adminAssistant: lastAdminAssistant,
        adminSources: lastAdminSources,
        platformTools: currentSnapshot.platformTools,
        focusedWorkspaceId: currentSnapshot.adminFocusedWorkspaceId,
        managedWorkspaceIds: [...workspaceMirrors.keys()],
        backendHealthy: lastBackendHealthy,
      });
      statusByScopeCache.set(scopeKey, resolved);
      if (currentSnapshot.scopeKey === scopeKey && currentSnapshot.status !== resolved) {
        currentSnapshot = {
          ...currentSnapshot,
          status: resolved,
          updatedAt: Date.now(),
        };
        emitChange();
      }
    };

    let lastRefresh = 0;
    const refresh = async () => {
      if (inFlight || document.hidden || controller.signal.aborted || Date.now() - lastRefresh < 30000) {
        if (isAdminSurfaceRole) recomputeAdminFromMirrors();
        return;
      }
      lastRefresh = Date.now();
      inFlight = true;
      try {
        if (!isPlatformAiToolsEnabled(currentSnapshot.platformTools)) {
          statusByScopeCache.set(scopeKey, 'Disabled');
          if (!controller.signal.aborted) {
            currentSnapshot = {
              ...currentSnapshot,
              scopeKey,
              status: 'Disabled',
              updatedAt: Date.now(),
            };
            emitChange();
          }
          return;
        }

        if (isAdminSurfaceRole) {
          activeAgencyInheritanceContext = {
            enabled: false,
            parentAdminId: '',
            parentAdminTenantId: '',
            hasEntitledAiAccess: true,
          };
          const [healthRes, assistantRes, sourcesRes] = await Promise.allSettled([
            gosApi.health(controller.signal),
            gosApi.assistant(controller.signal),
            gosApi.sources(controller.signal),
          ]);
          if (controller.signal.aborted) return;

          lastAdminAssistant =
            assistantRes.status === 'fulfilled' && assistantRes.value?.assistant
              ? (assistantRes.value.assistant as Partial<GosAssistant> & Record<string, unknown>)
              : null;
          lastAdminSources =
            sourcesRes.status === 'fulfilled' && Array.isArray(sourcesRes.value?.sources)
              ? sourcesRes.value.sources
              : null;
          lastBackendHealthy =
            healthRes.status === 'fulfilled' || assistantRes.status === 'fulfilled';

          const resolved = resolveAdminUnifiedStatus({
            adminAssistant: lastAdminAssistant,
            adminSources: lastAdminSources,
            platformTools: currentSnapshot.platformTools,
            focusedWorkspaceId: currentSnapshot.adminFocusedWorkspaceId,
            managedWorkspaceIds: [...workspaceMirrors.keys()],
            backendHealthy: lastBackendHealthy,
          });

          statusByScopeCache.set(scopeKey, resolved);
          const adminEffectiveKey = (tenantId || userId).trim();
          if (adminEffectiveKey) {
            recordWorkspaceMirror(
              {
                tenantId: adminEffectiveKey,
                ...(userId ? { userId } : {}),
                status: resolved,
                isEnabled:
                  resolved === 'Active' || resolved === 'Ready' || resolved === 'Syncing',
                updatedAt: new Date().toISOString(),
              },
              [userId, `workspace-${userId}`].filter(Boolean),
              true,
            );
          }
          currentSnapshot = {
            ...currentSnapshot,
            scopeKey,
            status: resolved,
            updatedAt: Date.now(),
          };
          emitChange();
          return;
        }

        if (!entitlementReady) {
          return;
        }

        if (!aiEntitled) {
          activeAgencyInheritanceContext = {
            enabled: false,
            parentAdminId: '',
            parentAdminTenantId: '',
            hasEntitledAiAccess: false,
          };
          statusByScopeCache.set(scopeKey, 'Disabled');
          if (!controller.signal.aborted) {
            currentSnapshot = {
              ...currentSnapshot,
              scopeKey,
              status: 'Disabled',
              updatedAt: Date.now(),
            };
            emitChange();
          }
          return;
        }

        if (isAdminLinkedUserRole) {
          activeAgencyInheritanceContext = {
            enabled: true,
            parentAdminId,
            parentAdminTenantId,
            hasEntitledAiAccess: aiEntitled,
          };
          const [healthRes, assistantRes, sourcesRes] = await Promise.allSettled([
            gosApi.health(controller.signal),
            gosApi.assistant(controller.signal),
            gosApi.sources(controller.signal),
          ]);
          if (controller.signal.aborted) return;

          const subAssistant =
            assistantRes.status === 'fulfilled' && assistantRes.value?.assistant
              ? (assistantRes.value.assistant as Partial<GosAssistant> & Record<string, unknown>)
              : null;
          const subSources =
            sourcesRes.status === 'fulfilled' && Array.isArray(sourcesRes.value?.sources)
              ? sourcesRes.value.sources
              : null;
          const backendHealthy =
            healthRes.status === 'fulfilled' || assistantRes.status === 'fulfilled';

          if (subAssistant && isAiEnabled(subAssistant)) {
            publishAssistantToUnifiedAIStore(
              scopeKey,
              subAssistant,
              subSources ?? [],
              normalizedRole,
              tenantId || userId,
              userId,
            );
            return;
          }

          const inheritedStatus = resolveParentAdminInheritedStatus({
            parentAdminId,
            parentAdminTenantId,
            platformTools: currentSnapshot.platformTools,
            backendHealthy,
            hasEntitledAiAccess: aiEntitled,
          });
          statusByScopeCache.set(scopeKey, inheritedStatus);

          const effectiveSubKey = (tenantId || userId).trim();
          if (effectiveSubKey) {
            const bareSub = effectiveSubKey.replace(/^workspace-/, '');
            for (const staleKey of [effectiveSubKey, bareSub, bareSub ? `workspace-${bareSub}` : '', userId]) {
              if (!staleKey) continue;
              const existing = workspaceMirrors.get(staleKey);
              if (existing && !existing.isEnabled && existing.status === 'Disabled') {
                workspaceMirrors.delete(staleKey);
              }
            }
            savePersistedWorkspaceMirrors(workspaceMirrors);
          }

          currentSnapshot = {
            ...currentSnapshot,
            scopeKey,
            status: inheritedStatus,
            updatedAt: Date.now(),
          };
          emitChange();
          return;
        }

        activeAgencyInheritanceContext = {
          enabled: false,
          parentAdminId: '',
          parentAdminTenantId: '',
          hasEntitledAiAccess: aiEntitled,
        };

        // Standalone User Workspace
        const [healthRes, assistantRes, sourcesRes] = await Promise.allSettled([
          gosApi.health(controller.signal),
          gosApi.assistant(controller.signal),
          gosApi.sources(controller.signal),
        ]);
        if (controller.signal.aborted) return;

        const standaloneAssistant =
          assistantRes.status === 'fulfilled' && assistantRes.value?.assistant
            ? (assistantRes.value.assistant as Partial<GosAssistant> & Record<string, unknown>)
            : null;
        const standaloneSources =
          sourcesRes.status === 'fulfilled' && Array.isArray(sourcesRes.value?.sources)
            ? sourcesRes.value.sources
            : null;
        const backendHealthy =
          healthRes.status === 'fulfilled' || assistantRes.status === 'fulfilled';

        if (standaloneAssistant && isAiEnabled(standaloneAssistant)) {
          publishAssistantToUnifiedAIStore(
            scopeKey,
            standaloneAssistant,
            standaloneSources ?? [],
            normalizedRole,
            tenantId || userId,
            userId,
          );
          return;
        }

        const fallbackStatus: UnifiedAIStatus =
          aiEntitled && backendHealthy ? 'Active' : 'Disabled';
        statusByScopeCache.set(scopeKey, fallbackStatus);
        currentSnapshot = {
          ...currentSnapshot,
          scopeKey,
          status: fallbackStatus,
          updatedAt: Date.now(),
        };
        emitChange();
      } catch {
        if (!controller.signal.aborted) {
          const fallback: UnifiedAIStatus =
            !isPlatformAiToolsEnabled(currentSnapshot.platformTools) || !aiEntitled
              ? 'Disabled'
              : 'Active';
          statusByScopeCache.set(scopeKey, fallback);
          currentSnapshot = {
            ...currentSnapshot,
            scopeKey,
            status: fallback,
            updatedAt: Date.now(),
          };
          emitChange();
        }
      } finally {
        inFlight = false;
      }
    };

    // Coalesce bursts of triggers (focus + visibility + storage) into one refresh; each refresh
    // performs network requests and a store emit, so it must never run once per event.
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (refreshTimer !== null) return;
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        void refresh();
      }, Math.max(400, 30000 - (Date.now() - lastRefresh)));
    };

    void refresh();
    // Idle dashboards do not poll. Mount, focus and actual status changes refresh the cache.

    const onStatusChanged = () => {
      if (document.visibilityState === 'hidden') return;
      if (isAdminSurfaceRole) recomputeAdminFromMirrors();
      scheduleRefresh();
    };
    let mirrorTimer: ReturnType<typeof setTimeout> | null = null;
    const onMirrorChanged = () => {
      if (mirrorTimer !== null) return;
      mirrorTimer = setTimeout(() => {
        mirrorTimer = null;
        if (isAdminSurfaceRole) recomputeAdminFromMirrors();
        else scheduleRefresh();
      }, 400);
    };

    const onStorage = (e: StorageEvent) => {
      // The workspace store dispatches synthetic, key-less `storage` events on every Firestore
      // snapshot (storageArea === null). Those never touch the AI mirrors, so only react to a real
      // cross-tab clear (key null with a storage area) or to the mirror / sub-account keys.
      const isRealClear = !e.key && e.storageArea !== null;
      if (isRealClear || e.key === LOCAL_MIRROR_STORAGE_KEY || e.key === 'activeSubAccountId') {
        const latest = loadPersistedWorkspaceMirrors();
        for (const [k, v] of latest.entries()) workspaceMirrors.set(k, v);
        if (isAdminSurfaceRole) recomputeAdminFromMirrors();
        scheduleRefresh();
      }
    };

    window.addEventListener('focus', onStatusChanged);
    window.addEventListener('gos:ai-status-changed', onStatusChanged);
    window.addEventListener('gos:ai-mirror-changed', onMirrorChanged);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onStatusChanged);

    return () => {
      controller.abort();
      if (refreshTimer !== null) clearTimeout(refreshTimer);
      if (mirrorTimer !== null) clearTimeout(mirrorTimer);
      window.removeEventListener('focus', onStatusChanged);
      window.removeEventListener('gos:ai-status-changed', onStatusChanged);
      window.removeEventListener('gos:ai-mirror-changed', onMirrorChanged);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onStatusChanged);
    };
  }, [
    scopeKey,
    isAdminSurfaceRole,
    isAdminLinkedUserRole,
    aiEntitled,
    entitlementReady,
    parentAdminId,
    parentAdminTenantId,
    userId,
    tenantId,
    normalizedRole,
  ]);

  if (snap.scopeKey === scopeKey) return snap.status;
  return statusByScopeCache.get(scopeKey) ?? 'Checking';
}
