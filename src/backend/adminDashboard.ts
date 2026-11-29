import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { onAuthStateChanged } from 'firebase/auth';
import { httpsCallable, getFunctions } from 'firebase/functions';
import { firebaseApp, primaryAuth, backendError } from './firebase';
import type { RootState } from '../store';
export type DashboardHealthItem = { id: string; name: string; kind: string; status: 'healthy' | 'error' | 'unreachable' | 'disabled' | 'unverified'; mode: string; detail: string; latencyMs: number | null };
export type DashboardHealth = { checkedAt: string; services: DashboardHealthItem[]; gateways: DashboardHealthItem[] };
const functions = getFunctions(firebaseApp, import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || 'us-central1');
const checkStatus = httpsCallable<undefined, DashboardHealth>(functions, 'adminDashboardStatus', { timeout: 30000 });
const healthCache = new Map<string, { data: DashboardHealth; fetchedAt: number }>();

export function useDashboardHealth(reload: number) {
  const { user, role, impersonation } = useSelector((s: RootState) => s.auth);
  const sessionKey = `${user?.id ?? ''}:${role}:${!!impersonation}`;
  const scope = `${sessionKey}:${reload}`;
  const cached = reload === 0 ? healthCache.get(sessionKey) : undefined;
  const [state, setState] = useState<{ scope: string; data: DashboardHealth | null; loading: boolean; error: string }>(() => ({
    scope,
    data: cached?.data ?? null,
    loading: !cached,
    error: '',
  }));
  useEffect(() => {
    let active = true, generation = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const prevData = healthCache.get(sessionKey)?.data ?? null;
    const empty = { scope, data: prevData, loading: true, error: '' };
    if (!user || impersonation || !['ADMIN', 'SUPER_ADMIN'].includes(role ?? '')) {
      setState({ scope, data: null, loading: false, error: 'Administrator access is required.' });
      return;
    }
    const freshEntry = reload === 0 ? healthCache.get(sessionKey) : undefined;
    if (freshEntry && Date.now() - freshEntry.fetchedAt < 45000) {
      setState({ scope, data: freshEntry.data, loading: false, error: '' });
    } else {
      setState(empty);
    }
    const stop = () => { generation++; clearTimeout(timer); };
    const unsubscribe = onAuthStateChanged(primaryAuth, account => {
      stop();
      if (account?.uid !== user.id) { setState({ scope, data: null, loading: false, error: 'Waiting for the administrator session.' }); return; }
      const session = generation;
      const check = async (preserveExisting = false) => {
        if (!active || generation !== session) return;
        const latest = healthCache.get(sessionKey)?.data ?? null;
        if (!preserveExisting || !latest) {
          setState(prev => ({ scope, data: latest ?? prev.data, loading: true, error: '' }));
        }
        try {
          const result = await checkStatus();
          if (!result.data || typeof result.data.checkedAt !== 'string' || !Array.isArray(result.data.services) || !Array.isArray(result.data.gateways)) throw new Error('The backend returned an invalid health report.');
          healthCache.set(sessionKey, { data: result.data, fetchedAt: Date.now() });
          if (active && generation === session) setState({ scope, data: result.data, loading: false, error: '' });
        } catch (error) {
          if (active && generation === session) setState(prev => ({ scope, data: latest ?? prev.data, loading: false, error: backendError(error) }));
        }
        if (active && generation === session) timer = setTimeout(() => void check(true), 60000);
      };
      const existing = reload === 0 ? healthCache.get(sessionKey) : undefined;
      if (existing && Date.now() - existing.fetchedAt < 45000) {
        setState({ scope, data: existing.data, loading: false, error: '' });
        timer = setTimeout(() => void check(true), Math.max(5000, 60000 - (Date.now() - existing.fetchedAt)));
      } else {
        void check(Boolean(prevData));
      }
    });
    return () => { active = false; stop(); unsubscribe(); };
  }, [scope, sessionKey, reload, user?.id, role, !!impersonation]);
  return state.scope === scope ? state : { data: healthCache.get(sessionKey)?.data ?? null, loading: true, error: '' };
}
