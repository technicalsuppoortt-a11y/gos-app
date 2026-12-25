import { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { backendError, callBackend } from './firebase';
import { registerScopedCacheClearer } from './bootCache';
import type { RootState } from '../store';

export type AgentProfile = { name: string; role: string; language: string; goal: string };
const defaults: AgentProfile = { name: 'Upklick', role: 'Business assistant', language: 'Auto-detect contact language', goal: 'Appointments' };
const AGENT_CONFIG_SWR_PREFIX = 'gos.agent.config.v1:';
const AGENT_CONFIG_TTL_MS = 10 * 60 * 1000;
const warmAgentProfileCache = new Map<string, { agent: AgentProfile; ts: number }>();
const inFlightAgentConfig = new Map<string, Promise<AgentProfile>>();

registerScopedCacheClearer(() => {
  warmAgentProfileCache.clear();
  inFlightAgentConfig.clear();
});

function readWarmAgentProfile(scopeKey: string): AgentProfile | null {
  if (!scopeKey || scopeKey === ':') return null;
  const mem = warmAgentProfileCache.get(scopeKey);
  if (mem && Date.now() - mem.ts <= AGENT_CONFIG_TTL_MS) return mem.agent;
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(`${AGENT_CONFIG_SWR_PREFIX}${scopeKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { agent?: AgentProfile; ts?: number };
    if (!parsed || typeof parsed.ts !== 'number' || Date.now() - parsed.ts > AGENT_CONFIG_TTL_MS) return null;
    if (!parsed.agent || typeof parsed.agent.name !== 'string') return null;
    warmAgentProfileCache.set(scopeKey, { agent: parsed.agent, ts: parsed.ts });
    return parsed.agent;
  } catch {
    return null;
  }
}

function writeWarmAgentProfile(scopeKey: string, agent: AgentProfile): void {
  if (!scopeKey || scopeKey === ':') return;
  const ts = Date.now();
  warmAgentProfileCache.set(scopeKey, { agent, ts });
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.setItem(`${AGENT_CONFIG_SWR_PREFIX}${scopeKey}`, JSON.stringify({ agent, ts }));
  } catch {
    /* ignore storage quota errors */
  }
}

function fetchAgentConfigDeduplicated(scopeKey: string): Promise<AgentProfile> {
  if (scopeKey && scopeKey !== ':') {
    const existing = inFlightAgentConfig.get(scopeKey);
    if (existing) return existing;
  }
  const pending = callBackend<{ agent: AgentProfile }>('agentConfiguration', { operation: 'get' })
    .then(result => result.agent)
    .finally(() => {
      if (scopeKey && inFlightAgentConfig.get(scopeKey) === pending) {
        inFlightAgentConfig.delete(scopeKey);
      }
    });
  if (scopeKey && scopeKey !== ':') inFlightAgentConfig.set(scopeKey, pending);
  return pending;
}

export function useAgentConfiguration(enabled = true) {
  const scopeKey = useSelector(
    (s: RootState) => `${s.auth.user?.id ?? ''}:${s.auth.tenant?.id ?? ''}`,
  );
  const warmInitial = readWarmAgentProfile(scopeKey);
  const [profile, setProfile] = useState<AgentProfile>(() => warmInitial ?? defaults);
  const [loading, setLoading] = useState<boolean>(() => enabled && !warmInitial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const mutation = useRef(false);
  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let active = true;
    const warm = readWarmAgentProfile(scopeKey);
    if (warm) {
      setProfile(warm);
      setLoading(false);
    }
    fetchAgentConfigDeduplicated(scopeKey)
      .then(agent => {
        if (active) {
          writeWarmAgentProfile(scopeKey, agent);
          setProfile(agent);
        }
      })
      .catch(error => {
        if (active) {
          const isDev = import.meta.env.DEV;
          const msg = String(error?.message || '');
          const isNetworkOrCORS = msg.includes('CORS') || msg.includes('Failed to fetch') || msg.includes('network') || msg.includes('internal');
          if (isDev && isNetworkOrCORS) {
            console.warn('[useAgentConfiguration] Remote function not reachable; using defaults for local development.');
            writeWarmAgentProfile(scopeKey, defaults);
            setProfile(defaults);
          } else if (!warm) {
            setError(backendError(error));
          }
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [enabled, revision, scopeKey]);
  return { profile, loading, saving, error, retry: () => { setLoading(true); setError(''); setRevision(value => value + 1); },
    save: async (agent: AgentProfile) => {
      if (loading || error || mutation.current) return false;
      mutation.current = true; setSaving(true);
      try {
        const result = await callBackend<{ agent: AgentProfile }>('agentConfiguration', { operation: 'save', agent });
        writeWarmAgentProfile(scopeKey, result.agent);
        setProfile(result.agent); return true;
      } catch (error) { setError(backendError(error)); return false; }
      finally { mutation.current = false; setSaving(false); }
    },
  };
}
