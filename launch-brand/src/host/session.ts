import { browserSessionPersistence, onAuthStateChanged, setPersistence, signInWithCustomToken, signOut, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { useStore } from '../store/useStore';
import { normalizeRole } from '../shared/permissions';
import { PLATFORM_ENDPOINT } from './config';
import { isTransitioningToPlatform, openGosPlatform, requestGosPlatform } from '../services/gosPlatform';
import { serviceEntitlementFromClaims } from '../features/access/servicePeriod';

// Launch Brand opens only from Joe Academy's "Build brand" button. Joe Academy
// asks gos-app for a one-time ticket (60 seconds, single use) and opens
// /launch-brand#ticket=... ; this file trades it once for a gos sign-in.
// The sign-in lasts for this browser tab only, so a copied link never works.

type SessionError = 'expired' | 'failed' | null;
let sessionError: SessionError = null;
const errorListeners = new Set<() => void>();
export const getSessionError = () => sessionError;
export function subscribeSessionError(listener: () => void) {
  errorListeners.add(listener);
  return () => { errorListeners.delete(listener); };
}
function setSessionError(error: SessionError) {
  sessionError = error;
  errorListeners.forEach(listener => listener());
}

async function exchangeTicket(ticket: string) {
  const response = await fetch(PLATFORM_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'launch-brand-exchange', ticket }),
    signal: AbortSignal.timeout(60000),
  });
  const result = await response.json().catch(() => ({}));
  if (response.ok && result.platformDeployed === true) return { platformDeployed: true } as const;
  if (!response.ok || !result.customToken) {
    const error = new Error(result.error || 'Could not open Launch Brand.');
    (error as Error & { code?: string }).code = result.code;
    throw error;
  }
  return result as { customToken: string; language?: 'ar' | 'en'; theme?: 'light' | 'dark' };
}

function accountUser(user: User, claims: Record<string, unknown>, profile: Record<string, any> | null) {
  // Joe Academy stores its Firebase User here. The gos sign-in has no email of
  // its own, so the Joe Academy identity from the ticket fills those fields.
  return {
    uid: user.uid,
    email: (claims.sourceEmail as string | undefined) || profile?.email || null,
    emailVerified: claims.sourceEmailVerified === true,
    displayName: profile?.displayName || profile?.name || (claims.sourceName as string | undefined) || '',
    photoURL: profile?.photoURL || profile?.avatar || null,
    // Signed claims from the Joe Academy ticket; the profile copy is only a record.
    serviceEntitlement: serviceEntitlementFromClaims(claims),
    getIdToken: (forceRefresh?: boolean) => user.getIdToken(forceRefresh),
  };
}

// Local preview only: `npm run dev:launch-brand` with the Firebase Auth and
// Firestore emulators running, opened as /launch-brand/?devpreview=1. The Auth
// emulator accepts an unsigned custom token, so no Joe Academy ticket is needed.
// import.meta.env.DEV is false in production builds, so none of this ships.
const devPreview = import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === 'true'
  && new URLSearchParams(window.location.search).get('devpreview') === '1';
function devPreviewToken() {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const now = Math.floor(Date.now() / 1000);
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
    iss: 'firebase-auth-emulator@example.com', sub: 'dev-preview-user', aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    iat: now, exp: now + 3600, uid: 'dev-preview-user',
    claims: { launchBrand: true, sourceName: 'Preview User', sourceEmail: 'preview@example.test' },
  })}.`;
}

export function startLaunchBrandSession() {
  const store = useStore.getState();
  store.setIsAuthLoading(true);
  const params = new URLSearchParams(window.location.hash.slice(1));
  const ticket = params.get('ticket');
  if (ticket) window.history.replaceState(null, '', window.location.pathname + window.location.search);

  // Restoring from the back-forward cache skips auth initialization.
  window.addEventListener('pagehide', event => {
    if (event.persisted) document.documentElement.style.visibility = 'hidden';
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) window.location.reload();
  });

  let leavingForPlatform = false;
  let ticketVerifiedNotDeployed = false;
  const leaveForPlatform = () => {
    leavingForPlatform = true;
    if (auth.currentUser) {
      void openGosPlatform().catch(() => {
        window.location.replace('/admin');
      });
      return;
    }
    window.location.replace('/admin');
  };
  const signIn = (async () => {
    const [, ticketResult] = await Promise.all([
      setPersistence(auth, browserSessionPersistence),
      ticket ? exchangeTicket(ticket) : Promise.resolve(null),
    ]);
    if (devPreview) { await signInWithCustomToken(auth, devPreviewToken()); return; }
    if (!ticketResult) return;
    if ('platformDeployed' in ticketResult) { leaveForPlatform(); return; }
    ticketVerifiedNotDeployed = true;
    if (ticketResult.language === 'ar' || ticketResult.language === 'en') useStore.getState().setLanguage(ticketResult.language);
    if (ticketResult.theme === 'light' || ticketResult.theme === 'dark') useStore.getState().setTheme(ticketResult.theme);
    await signInWithCustomToken(auth, ticketResult.customToken);
  })();

  void signIn.catch(async error => {
    console.warn('[Launch Brand] Could not open from Joe Academy', { code: (error as { code?: string }).code });
    setSessionError((error as { code?: string }).code === 'launch-brand/ticket-invalid' ? 'expired' : 'failed');
    await signOut(auth).catch(() => undefined);
  }).finally(() => {
    if (leavingForPlatform) return;
    onAuthStateChanged(auth, async user => {
      if (leavingForPlatform || isTransitioningToPlatform()) return;
      const state = useStore.getState();
      if (!user) {
        state.setUser(null);
        state.setUserProfile(null);
        state.setAccountAccess(null);
        state.setAuthenticated(false);
        state.setIsAuthLoading(false);
        return;
      }
      try {
        // Kick off workspace draft prefetch on the same Firestore connection immediately
        // in parallel with token/status/profile checks instead of waiting for BrandEngineModule mount.
        void import('../modules/brand-engine/services/brandDraft')
          .then(m => m.prefetchBrandDraft(user.uid))
          .catch(() => undefined);

        const skipStatusCheck = devPreview || ticketVerifiedNotDeployed;
        ticketVerifiedNotDeployed = false;

        const [tokenResult, statusResult, profileSnap] = await Promise.all([
          user.getIdTokenResult(),
          skipStatusCheck ? Promise.resolve({ deployed: false }) : requestGosPlatform('platform-status'),
          devPreview ? Promise.resolve(null) : getDoc(doc(db, 'users', user.uid)),
        ]);
        if (auth.currentUser?.uid !== user.uid) return;
        const claims = tokenResult.claims as Record<string, unknown>;
        if (claims.launchBrand !== true) throw new Error('Not a Launch Brand session.');
        if (!skipStatusCheck) {
          if (statusResult.deployed === true) { leaveForPlatform(); return; }
          if (statusResult.deployed !== false) throw new Error('Could not verify Launch Brand access.');
        }
        const profile = profileSnap ? profileSnap.data() ?? null : null;
        state.setUser(accountUser(user, claims, profile));
        state.setUserProfile(profile ? { id: user.uid, ...profile } : null);
        state.setRole(normalizeRole(profile?.role));
        state.setAccountAccess(null);
        state.setAuthenticated(true);
      } catch (error) {
        console.warn('[Launch Brand] Session rejected', { reason: error instanceof Error ? error.message : 'unknown' });
        setSessionError('failed');
        await signOut(auth).catch(() => undefined);
        return;
      }
      state.setIsAuthLoading(false);
    });
  });
}
