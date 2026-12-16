import { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { backendError, callBackend } from './firebase';
import type { RootState } from '../store';

export type AgentProfile = { name: string; role: string; language: string; goal: string };
const defaults: AgentProfile = { name: 'Upklick Assistant', role: 'Business assistant', language: 'Auto-detect contact language', goal: 'Appointments' };
const warmAgentProfileCache = new Map<string, AgentProfile>();

export function useAgentConfiguration() {
  const scopeKey = useSelector(
    (s: RootState) => `${s.auth.user?.id ?? ''}:${s.auth.tenant?.id ?? ''}`,
  );
  const warmInitial = warmAgentProfileCache.get(scopeKey);
  const [profile, setProfile] = useState<AgentProfile>(() => warmInitial ?? defaults);
  const [loading, setLoading] = useState<boolean>(() => !warmInitial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const mutation = useRef(false);
  useEffect(() => {
    let active = true;
    const warm = warmAgentProfileCache.get(scopeKey);
    if (warm) {
      setProfile(warm);
      setLoading(false);
    }
    callBackend<{ agent: AgentProfile }>('agentConfiguration', { operation: 'get' })
      .then(result => {
        if (active) {
          warmAgentProfileCache.set(scopeKey, result.agent);
          setProfile(result.agent);
        }
      })
      .catch(error => {
        if (active) {
          const isDev = import.meta.env.DEV;
          const msg = String(error?.message || '');
          const isNetworkOrCORS = msg.includes('CORS') || msg.includes('Failed to fetch') || msg.includes('network') || msg.includes('internal');
          if (isDev && isNetworkOrCORS) {
            console.warn('[useAgentConfiguration] Remote function not reachable; using defaults for local development.');
            warmAgentProfileCache.set(scopeKey, defaults);
            setProfile(defaults);
          } else if (!warm) {
            setError(backendError(error));
          }
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision, scopeKey]);
  return { profile, loading, saving, error, retry: () => { setLoading(true); setError(''); setRevision(value => value + 1); },
    save: async (agent: AgentProfile) => {
      if (loading || error || mutation.current) return false;
      mutation.current = true; setSaving(true);
      try {
        const result = await callBackend<{ agent: AgentProfile }>('agentConfiguration', { operation: 'save', agent });
        warmAgentProfileCache.set(scopeKey, result.agent);
        setProfile(result.agent); return true;
      } catch (error) { setError(backendError(error)); return false; }
      finally { mutation.current = false; setSaving(false); }
    },
  };
}
