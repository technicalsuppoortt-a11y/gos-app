import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, initializeAuth, inMemoryPersistence, signInWithCustomToken, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { callBackend, firebaseConfig, primaryAuth, primaryDb, primaryFunctions, setBackendContext } from './firebase';
import { store } from '../store';
import { startImpersonation, stopImpersonation } from '../store/slices/authSlice';
import type { Role, Tenant, User } from '../types/auth';
import * as phoenixBrand from './phoenixBrand';
import { isOwnedSwitchAccount } from './switchAccountOwnership';
import { notifyUnifiedAIStatusChanged } from './aiStatusStore';

let secondaryApp: FirebaseApp | null = null;
let switching = false;
let sessionGeneration = 0;
let sessionExpiryTimer: ReturnType<typeof setTimeout> | undefined;

interface CachedImpersonationResult {
  customToken: string;
  user: User;
  tenant: Tenant;
  role?: 'ADMIN' | 'USER';
  expiresAt: number;
}

const impersonationTokenCache = new Map<string, CachedImpersonationResult>();
const TOKEN_CACHE_TTL_MS = 12 * 60 * 1000;
type WarmSession = { app: FirebaseApp; result: CachedImpersonationResult; ownerId: string };
const warmSessions = new Map<string, WarmSession>();
const pendingSwitches = new Map<string, Promise<'ADMIN' | 'USER'>>();

function disposeSession(app: FirebaseApp) {
  void signOut(getAuth(app)).catch(() => {}).finally(() => deleteApp(app).catch(() => {}));
}

function pruneWarmSessions(ownerId?: string) {
  if (sessionExpiryTimer) clearTimeout(sessionExpiryTimer);
  for (const [key, session] of warmSessions) {
    if (session.result.expiresAt <= Date.now() || (ownerId && session.ownerId !== ownerId)) {
      warmSessions.delete(key); impersonationTokenCache.delete(key);
      if (session.app !== secondaryApp) disposeSession(session.app);
    }
  }
  // Keep a small, bounded set of in-memory identities, never persisted logins.
  for (const [key, session] of warmSessions) {
    if (warmSessions.size <= 3) break;
    if (session.app === secondaryApp) continue;
    warmSessions.delete(key); impersonationTokenCache.delete(key); disposeSession(session.app);
  }
  const nextExpiry = Math.min(...Array.from(warmSessions.values(), session => session.result.expiresAt));
  if (Number.isFinite(nextExpiry)) sessionExpiryTimer = setTimeout(() => pruneWarmSessions(), Math.max(1, nextExpiry - Date.now()));
}

function releaseActiveContext() {
  const app = secondaryApp; secondaryApp = null; setBackendContext();
  if (app && !Array.from(warmSessions.values()).some(session => session.app === app)) disposeSession(app);
}

export interface SubAccountFallback {
  id?: string;
  name?: string;
  email?: string;
  tenantId?: string;
  avatar?: string;
  role?: Role;
  status?: string;
  accountType?: User['accountType'];
  supportParentId?: string;
  billingOwnerId?: string;
  createdBy?: string;
  ownerId?: string;
}

function prewarmRoute(path: string) {
  void import('../router/index')
    .then(m => m.preloadInitialRoute?.(path))
    .catch(() => {});
}

export function preloadAccountSwitchRoutes() {
  prewarmRoute('/dashboard');
  prewarmRoute('/admin/dashboard');
}

function applyTargetSession(session: Parameters<typeof startImpersonation>[0]) {
  // The original admin remains the principal for every authorized target switch.
  if (store.getState().auth.impersonation && store.getState().auth.impersonation?.role === 'ADMIN') store.dispatch(stopImpersonation());
  store.dispatch(startImpersonation(session));
}

/** The administrator's Firebase login is never replaced or persisted as a target login. */
export function switchToUser(id: string, tenantId?: string, fallbackAccount?: SubAccountFallback): Promise<'ADMIN' | 'USER'> {
  const state = store.getState().auth;
  const key = `${state.impersonation?.user.id || state.user?.id || ''}:${id}:${tenantId || ''}`;
  const pending = pendingSwitches.get(key);
  if (pending) return pending;
  const operation = performSwitchToUser(id, tenantId, fallbackAccount);
  pendingSwitches.set(key, operation);
  void operation.finally(() => { if (pendingSwitches.get(key) === operation) pendingSwitches.delete(key); }).catch(() => {});
  return operation;
}

async function performSwitchToUser(id: string, tenantId?: string, fallbackAccount?: SubAccountFallback): Promise<'ADMIN' | 'USER'> {
  if (typeof id !== 'string' || !id.trim() || id !== id.trim() || id.includes('/')) throw new Error('Choose a valid user account.');
  if (tenantId !== undefined && tenantId !== '' && (typeof tenantId !== 'string' || !tenantId.trim() || tenantId !== tenantId.trim() || tenantId.includes('/'))) {
    throw new Error('Choose a valid user workspace.');
  }
  const state = store.getState().auth;
  const effectiveRole = state.impersonation?.role ?? state.role ?? '';
  if (switching || !['ADMIN', 'SUPER_ADMIN'].includes(effectiveRole)) {
    throw new Error('Administrator access is required.');
  }

  const parentAdminUid = state.impersonation?.user.id ?? state.user?.id ?? '';
  if (id === parentAdminUid) {
    throw new Error('You are already viewing this administrator account.');
  }

  if (
    effectiveRole === 'SUPER_ADMIN' &&
    fallbackAccount &&
    ((fallbackAccount.role && fallbackAccount.role !== 'ADMIN') || fallbackAccount.accountType === 'agency')
  ) {
    throw new Error('Super Admin workspace switching is restricted to Admin accounts only.');
  }

  if (fallbackAccount?.status) {
    if (/^(pending|invited)$/i.test(fallbackAccount.status)) {
      throw new Error('This sub-account has not completed activation yet.');
    }
    if (/^(deactivated|inactive|suspended|deleted)$/i.test(fallbackAccount.status)) {
      throw new Error('Activate this sub-account before switching into its workspace.');
    }
  }

  // Preload target dashboard layout & chunk in parallel with token exchange
  prewarmRoute('/dashboard');

  const adminToken = state.impersonation?.token || state.token || '';
  const inheritedPhoenixBrand = effectiveRole === 'ADMIN' ? phoenixBrand.getPhoenixBrand?.() ?? null : null;
  const cacheKey = `${parentAdminUid}:${id}:${tenantId ?? ''}`;
  const generation = sessionGeneration;
  pruneWarmSessions(parentAdminUid);
  switching = true;
  let app: FirebaseApp | null = null;
  let switchError: unknown;
  try {
    try {
      const now = Date.now();
      const warm = warmSessions.get(cacheKey);
      if (warm && getAuth(warm.app).currentUser?.uid === id) {
        const token = await getAuth(warm.app).currentUser!.getIdToken();
        if (generation !== sessionGeneration || primaryAuth.currentUser?.uid !== parentAdminUid || !store.getState().auth.isAuthenticated) throw new Error('Your session changed. Try again.');
        if (secondaryApp !== warm.app) releaseActiveContext();
        secondaryApp = warm.app; setBackendContext(warm.app);
        if (inheritedPhoenixBrand) phoenixBrand.restorePhoenixBrand?.(inheritedPhoenixBrand);
        else phoenixBrand.clearPhoenixBrand();
        const role = warm.result.role ?? 'USER';
        const user = { ...warm.result.user, ...(warm.result.user.accountType === 'agency' && !warm.result.user.billingOwnerId ? { billingOwnerId: parentAdminUid } : {}) };
        applyTargetSession({ user, tenant: warm.result.tenant, role, token });
        notifyUnifiedAIStatusChanged();
        return role;
      }
      // Initialize the isolated in-memory app while the server authorizes the target.
      app = initializeApp(firebaseConfig, `impersonation-${crypto.randomUUID()}`);
      const targetAuth = initializeAuth(app, { persistence: inMemoryPersistence });
      const authReady = targetAuth.authStateReady();
      const cachedResult = impersonationTokenCache.get(cacheKey);
      const result =
        cachedResult && cachedResult.expiresAt > now
          ? cachedResult
          : await callBackend<{ customToken: string; user: User; tenant: Tenant; role?: 'ADMIN' | 'USER' }>(
              'manageUser',
              {
                operation: 'impersonate',
                id,
                ...(tenantId ? { tenantId } : {}),
              },
              12000,
              primaryFunctions,
            );

      if (
        effectiveRole === 'SUPER_ADMIN' &&
        ((result.role ?? 'USER') !== 'ADMIN' || result.user?.accountType === 'agency')
      ) {
        throw new Error('Super Admin workspace switching is restricted to Admin accounts only.');
      }

      if (!cachedResult || cachedResult.expiresAt <= now) {
        impersonationTokenCache.set(cacheKey, {
          ...result,
          expiresAt: now + TOKEN_CACHE_TTL_MS,
        });
      }

      await authReady;
      const credential = await signInWithCustomToken(targetAuth, result.customToken);
      const token = await credential.user.getIdToken();
      if (generation !== sessionGeneration || primaryAuth.currentUser?.uid !== parentAdminUid || !store.getState().auth.isAuthenticated) {
        throw new Error('Your session changed. Try again.');
      }
      if (secondaryApp) releaseActiveContext();
      secondaryApp = app;
      warmSessions.set(cacheKey, { app, ownerId: parentAdminUid, result: { ...result, expiresAt: impersonationTokenCache.get(cacheKey)?.expiresAt ?? now + TOKEN_CACHE_TTL_MS } });
      pruneWarmSessions(parentAdminUid);
      setBackendContext(app);
      if (inheritedPhoenixBrand) phoenixBrand.restorePhoenixBrand?.(inheritedPhoenixBrand);
      else phoenixBrand.clearPhoenixBrand();
      const role = result.role ?? 'USER';
      const enrichedUser: User = {
        ...result.user,
        ...(result.user.accountType === 'agency' && !result.user.billingOwnerId && parentAdminUid
          ? { billingOwnerId: parentAdminUid }
          : {}),
      };
      applyTargetSession({ user: enrichedUser, tenant: result.tenant, role, token });
      notifyUnifiedAIStatusChanged();
      return role;
    } catch (error) {
      impersonationTokenCache.delete(cacheKey);
      const failedWarm = warmSessions.get(cacheKey);
      if (failedWarm) { warmSessions.delete(cacheKey); if (failedWarm.app !== secondaryApp) disposeSession(failedWarm.app); }
      switchError = error;
      if (app) {
        await signOut(getAuth(app)).catch(() => {});
        await deleteApp(app).catch(() => {});
        app = null;
      }
      if (generation !== sessionGeneration || !fallbackAccount) throw error;
    }

    // Client-side impersonation fallback for verified owned active sub-accounts
    let docData: Record<string, any> | undefined;
    try {
      const snap = await getDoc(doc(primaryDb, 'users', id));
      docData = snap.data();
    } catch {
      docData = undefined;
    }
    const cached = fallbackAccount;
    const effectiveDoc = docData ?? (cached as Record<string, any> | undefined);
    const effectiveStatus = String(docData?.status || cached?.status || 'Active');
    if (/^(pending|invited)$/i.test(effectiveStatus)) {
      throw new Error('This sub-account has not completed activation yet.');
    }
    if (/^(deactivated|inactive|suspended|deleted)$/i.test(effectiveStatus)) {
      throw new Error('Activate this sub-account before switching into its workspace.');
    }
    if (effectiveRole === 'ADMIN' && (!effectiveDoc || !isOwnedSwitchAccount(parentAdminUid, effectiveDoc))) {
      throw switchError instanceof Error
        ? switchError
        : new Error('You do not have permission to switch into this account.');
    }

    const isAgency =
      String(docData?.accountType ?? '').toLowerCase() === 'agency' ||
      String(cached?.accountType ?? '').toLowerCase() === 'agency';
    const rawRole = String(docData?.role || cached?.role || 'USER').toUpperCase();
    if (effectiveRole === 'SUPER_ADMIN' && (rawRole !== 'ADMIN' || isAgency)) {
      throw new Error('Super Admin workspace switching is restricted to Admin accounts only.');
    }
    const resolvedRole: 'ADMIN' | 'USER' = rawRole === 'ADMIN' && effectiveRole === 'SUPER_ADMIN' ? 'ADMIN' : 'USER';
    const resolvedName = docData?.name || cached?.name || docData?.email?.split('@')[0] || cached?.email?.split('@')[0] || 'Sub-Account';
    const resolvedEmail = docData?.email || cached?.email || '';
    const resolvedAvatar = docData?.avatar || cached?.avatar;
    const resolvedTenantId = (tenantId && tenantId.trim()) || docData?.tenantId || cached?.tenantId || (resolvedRole === 'ADMIN' ? id : `workspace-${id}`);
    const resolvedTenantName = docData?.tenantName || `${resolvedName}'s workspace`;

    if (generation !== sessionGeneration || !store.getState().auth.isAuthenticated || primaryAuth.currentUser?.uid !== parentAdminUid) throw switchError;
    releaseActiveContext();
    if (inheritedPhoenixBrand) phoenixBrand.restorePhoenixBrand?.(inheritedPhoenixBrand);
    applyTargetSession({
        user: {
          id,
          name: resolvedName,
          email: resolvedEmail,
          ...(resolvedAvatar ? { avatar: resolvedAvatar } : {}),
          ...(isAgency
            ? {
                accountType: 'agency',
                billingOwnerId:
                  docData?.billingOwnerId ||
                  docData?.createdBy ||
                  docData?.supportParentId ||
                  cached?.billingOwnerId ||
                  cached?.supportParentId ||
                  parentAdminUid,
              }
            : {}),
        },
        tenant: {
          id: resolvedTenantId,
          name: resolvedTenantName,
        },
        role: resolvedRole,
        token: adminToken,
      });
    notifyUnifiedAIStatusChanged();
    return resolvedRole;
  } finally {
    switching = false;
  }
}

export function clearImpersonationContext(preserveBrand = false) {
  sessionGeneration++;
  if (sessionExpiryTimer) clearTimeout(sessionExpiryTimer);
  const app = secondaryApp;
  secondaryApp = null;
  const apps = new Set(Array.from(warmSessions.values(), session => session.app));
  if (app) apps.add(app);
  warmSessions.clear(); impersonationTokenCache.clear(); pendingSwitches.clear();
  setBackendContext();
  if (!preserveBrand) phoenixBrand.clearPhoenixBrand();
  apps.forEach(disposeSession);
}

export async function returnToAdmin(): Promise<string> {
  const generation = ++sessionGeneration;
  const original = store.getState().auth.impersonation;
  if (!original) return '/admin/dashboard';
  const adminUid = primaryAuth.currentUser?.uid;
  if (adminUid !== original.user.id) throw new Error('Your original account is no longer available.');

  const initialTarget = original.role === 'SUPER_ADMIN' ? '/super-admin' : '/admin/dashboard';
  prewarmRoute(initialTarget);

  // Optimistic immediate session restoration (<20ms) so UI transitions without waiting on Firestore/Brand I/O
  releaseActiveContext();
  store.dispatch(stopImpersonation());
  notifyUnifiedAIStatusChanged();

  // Revalidate admin profile & reload Phoenix brand non-blockingly in the background
  void getDoc(doc(primaryDb, 'users', adminUid))
    .then(snapshot => {
      const profile = snapshot.data();
      if (!profile || generation !== sessionGeneration || store.getState().auth.impersonation || store.getState().auth.user?.id !== adminUid || primaryAuth.currentUser?.uid !== adminUid) return;
      if (/^(deactivated|inactive|suspended|deleted)$/i.test(profile.status || '')) return;
      if (typeof profile.phoenixUid === 'string' && profile.phoenixUid) {
        void phoenixBrand
          .loadPhoenixBrand?.(
            adminUid,
            profile.phoenixUid,
            String(profile.tenantId || original.tenant?.id || ''),
            String(profile.email || original.user.email || ''),
          )
          .catch(() => {});
      }
    })
    .catch(() => {});

  return initialTarget;
}
