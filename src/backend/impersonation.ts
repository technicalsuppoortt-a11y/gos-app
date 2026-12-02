import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, inMemoryPersistence, setPersistence, signInWithCustomToken, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { callBackend, firebaseConfig, primaryAuth, primaryDb, primaryFunctions, setBackendContext } from './firebase';
import { store } from '../store';
import { loginSuccess, startImpersonation, stopImpersonation } from '../store/slices/authSlice';
import type { Role, Tenant, User } from '../types/auth';
import * as phoenixBrand from './phoenixBrand';
import { isOwnedSwitchAccount } from './switchAccountOwnership';
import { notifyUnifiedAIStatusChanged } from './aiStatusStore';

let secondaryApp: FirebaseApp | null = null;
let switching = false;

interface CachedImpersonationResult {
  customToken: string;
  user: User;
  tenant: Tenant;
  role?: 'ADMIN' | 'USER';
  expiresAt: number;
}

const impersonationTokenCache = new Map<string, CachedImpersonationResult>();
const TOKEN_CACHE_TTL_MS = 12 * 60 * 1000;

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

/** The administrator's Firebase login is never replaced or persisted as a target login. */
export async function switchToUser(id: string, tenantId?: string, fallbackAccount?: SubAccountFallback) {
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
  switching = true;
  let app: FirebaseApp | null = null;
  let switchError: unknown;
  try {
    try {
      const now = Date.now();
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

      if (!cachedResult || cachedResult.expiresAt <= now) {
        impersonationTokenCache.set(cacheKey, {
          ...result,
          expiresAt: now + TOKEN_CACHE_TTL_MS,
        });
      }

      app = initializeApp(firebaseConfig, `impersonation-${crypto.randomUUID()}`);
      const targetAuth = getAuth(app);
      await setPersistence(targetAuth, inMemoryPersistence);
      const credential = await signInWithCustomToken(targetAuth, result.customToken);
      const token = await credential.user.getIdToken();
      if (primaryAuth.currentUser?.uid !== parentAdminUid) {
        throw new Error('Your session changed. Try again.');
      }
      if (secondaryApp) clearImpersonationContext(true);
      secondaryApp = app;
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
      store.dispatch(startImpersonation({ user: enrichedUser, tenant: result.tenant, role, token }));
      notifyUnifiedAIStatusChanged();
      return role;
    } catch (error) {
      impersonationTokenCache.delete(cacheKey);
      switchError = error;
      if (app) {
        await signOut(getAuth(app)).catch(() => {});
        await deleteApp(app).catch(() => {});
        app = null;
      }
      if (!fallbackAccount) throw error;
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

    const isAgency = docData?.accountType === 'agency' || cached?.accountType === 'agency';
    const rawRole = String(docData?.role || cached?.role || 'USER').toUpperCase();
    const resolvedRole: 'ADMIN' | 'USER' = rawRole === 'ADMIN' && effectiveRole === 'SUPER_ADMIN' ? 'ADMIN' : 'USER';
    const resolvedName = docData?.name || cached?.name || docData?.email?.split('@')[0] || cached?.email?.split('@')[0] || 'Sub-Account';
    const resolvedEmail = docData?.email || cached?.email || '';
    const resolvedAvatar = docData?.avatar || cached?.avatar;
    const resolvedTenantId = (tenantId && tenantId.trim()) || docData?.tenantId || cached?.tenantId || (resolvedRole === 'ADMIN' ? id : `workspace-${id}`);
    const resolvedTenantName = docData?.tenantName || `${resolvedName}'s workspace`;

    if (!store.getState().auth.isAuthenticated || primaryAuth.currentUser?.uid !== parentAdminUid) throw switchError;
    clearImpersonationContext(true);
    if (inheritedPhoenixBrand) phoenixBrand.restorePhoenixBrand?.(inheritedPhoenixBrand);
    store.dispatch(
      startImpersonation({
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
      })
    );
    notifyUnifiedAIStatusChanged();
    return resolvedRole;
  } finally {
    switching = false;
  }
}

export function clearImpersonationContext(preserveBrand = false) {
  const app = secondaryApp;
  secondaryApp = null;
  setBackendContext();
  if (!preserveBrand) phoenixBrand.clearPhoenixBrand();
  if (app) void signOut(getAuth(app)).catch(() => {}).finally(() => deleteApp(app).catch(() => {}));
}

export async function returnToAdmin(): Promise<string> {
  const original = store.getState().auth.impersonation;
  if (!original) return '/admin/dashboard';
  const adminUid = primaryAuth.currentUser?.uid;
  if (adminUid !== original.user.id) throw new Error('Your original account is no longer available.');

  const initialTarget = original.role === 'SUPER_ADMIN' ? '/super-admin' : '/admin/dashboard';
  prewarmRoute(initialTarget);

  // Optimistic immediate session restoration (<20ms) so UI transitions without waiting on Firestore/Brand I/O
  clearImpersonationContext(true);
  store.dispatch(loginSuccess({ ...original, role: original.role }));
  store.dispatch(stopImpersonation());
  notifyUnifiedAIStatusChanged();

  // Revalidate admin profile & reload Phoenix brand non-blockingly in the background
  void getDoc(doc(primaryDb, 'users', adminUid))
    .then(snapshot => {
      const profile = snapshot.data();
      if (!profile || primaryAuth.currentUser?.uid !== adminUid) return;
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
