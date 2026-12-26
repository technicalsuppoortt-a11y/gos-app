import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { gosApi, type GosAssistant, type GosSource } from './gosApi';
import { notifyUnifiedAIStatusChanged, publishAssistantToUnifiedAIStore } from './aiStatusStore';
import { registerScopedCacheClearer } from './bootCache';
import { store, type RootState } from '../store';
import { showToast } from '../utils/toast';

const warmGosAICache = new Map<string, { sources: GosSource[]; assistant: GosAssistant; ts: number }>();
const inFlightGosAIPrefetch = new Map<string, Promise<void>>();
const GOS_AI_SWR_TTL_MS = 10 * 60 * 1000;

registerScopedCacheClearer(() => {
  warmGosAICache.clear();
  inFlightGosAIPrefetch.clear();
});

function gosAiSwrKey(scopeKey: string) {
  return `gos.ai.swr.v1:${scopeKey}`;
}

function readWarmGosAI(scopeKey: string): { sources: GosSource[]; assistant: GosAssistant; ts: number } | undefined {
  if (!scopeKey || scopeKey === ':') return undefined;
  const mem = warmGosAICache.get(scopeKey);
  if (mem) return mem;
  try {
    if (typeof sessionStorage === 'undefined') return undefined;
    const raw = sessionStorage.getItem(gosAiSwrKey(scopeKey));
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { sources?: GosSource[]; assistant?: GosAssistant; ts?: number };
    if (!parsed || typeof parsed.ts !== 'number' || Date.now() - parsed.ts > GOS_AI_SWR_TTL_MS) return undefined;
    if (!Array.isArray(parsed.sources) || !parsed.assistant?.channels) return undefined;
    const entry = { sources: parsed.sources, assistant: parsed.assistant, ts: parsed.ts };
    warmGosAICache.set(scopeKey, entry);
    return entry;
  } catch {
    return undefined;
  }
}

function writeWarmGosAI(scopeKey: string, sources: GosSource[], assistant: GosAssistant) {
  if (!scopeKey || scopeKey === ':') return;
  const entry = { sources, assistant, ts: Date.now() };
  warmGosAICache.set(scopeKey, entry);
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.setItem(gosAiSwrKey(scopeKey), JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors safely.
  }
}

/** Prefetches AI assistant & knowledge sources into the scoped SWR cache during idle/hover. */
export function prefetchGosAI(): Promise<void> {
  const st = store.getState().auth;
  if (!st.token || !st.user?.id || !st.tenant?.id) return Promise.resolve();
  const scopeKey = `${st.user.id}:${st.tenant.id}`;
  const cached = readWarmGosAI(scopeKey);
  if (cached && Date.now() - cached.ts < 30_000) return Promise.resolve();
  const existing = inFlightGosAIPrefetch.get(scopeKey);
  if (existing) return existing;
  const pending = (async () => {
    void gosApi.me().catch(() => {});
    let pair: [{ sources: GosSource[] }, { assistant: GosAssistant }];
    try {
      pair = await Promise.all([gosApi.sources(), gosApi.assistant()]);
    } catch {
      await gosApi.me();
      pair = await Promise.all([gosApi.sources(), gosApi.assistant()]);
    }
    const [knowledge, config] = pair;
    const currentAuth = store.getState().auth;
    if (`${currentAuth.user?.id ?? ''}:${currentAuth.tenant?.id ?? ''}` !== scopeKey) return;
    if (!Array.isArray(knowledge.sources) || !config.assistant?.channels) return;
    writeWarmGosAI(scopeKey, knowledge.sources, config.assistant);
  })()
    .catch(() => {})
    .finally(() => {
      if (inFlightGosAIPrefetch.get(scopeKey) === pending) inFlightGosAIPrefetch.delete(scopeKey);
    });
  inFlightGosAIPrefetch.set(scopeKey, pending);
  return pending;
}

export function useGosAI(enabled = true) {
  const scopeKey = useSelector(
    (s: RootState) => `${s.auth.user?.id ?? ''}:${s.auth.tenant?.id ?? ''}`,
  );
  const warmInitial = readWarmGosAI(scopeKey);
  const [sources, setSources] = useState<GosSource[]>(() => warmInitial?.sources ?? []);
  const [assistant, setAssistant] = useState<GosAssistant>(
    () => warmInitial?.assistant ?? { live_enabled: false, channels: {} },
  );
  const [loading, setLoading] = useState<boolean>(() => enabled && !warmInitial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const mutation = useRef(false);
  const lastFetchedRef = useRef(0);
  const retry = useCallback(() => {
    setLoading(true);
    setRevision(value => value + 1);
  }, []);
  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let polls = 0;
    let running = false;
    const warm = readWarmGosAI(scopeKey);
    if (warm) {
      setSources(warm.sources);
      setAssistant(warm.assistant);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError('');
    async function load() {
      if (running || document.hidden || controller.signal.aborted) return;
      running = true;
      clearTimeout(timer);
      try {
        // Start sources & assistant in parallel with /auth/me instead of waiting serially.
        void gosApi.me(controller.signal).catch(() => {});
        let pair: [{ sources: GosSource[] }, { assistant: GosAssistant }];
        try {
          pair = await Promise.all([gosApi.sources(controller.signal), gosApi.assistant(controller.signal)]);
        } catch (firstErr) {
          if (controller.signal.aborted) throw firstErr;
          await gosApi.me(controller.signal);
          pair = await Promise.all([gosApi.sources(controller.signal), gosApi.assistant(controller.signal)]);
        }
        const [knowledge, config] = pair;
        if (controller.signal.aborted) return;
        if (!Array.isArray(knowledge.sources) || !config.assistant?.channels) throw new Error('The Upklick API returned invalid knowledge or assistant data.');
        lastFetchedRef.current = Date.now();
        writeWarmGosAI(scopeKey, knowledge.sources, config.assistant);
        setSources(knowledge.sources); setAssistant(config.assistant); setLoading(false);
        const st = store.getState().auth;
        const normalizedRole = String(st.role || '').toUpperCase();
        publishAssistantToUnifiedAIStore(
          `${normalizedRole}:${st.user?.id || ''}:${st.tenant?.id || ''}:${Boolean(st.impersonation)}:`,
          config.assistant as Partial<GosAssistant> & Record<string, unknown>,
          knowledge.sources,
          normalizedRole,
          st.tenant?.id || st.user?.id,
          st.user?.id,
        );
        if (knowledge.sources.some(source => ['queued', 'processing'].includes(source.status))) timer = setTimeout(poll, 3000);
      } catch (e) { if (!controller.signal.aborted) { setError((e as Error).message); setLoading(false); } }
      finally { running = false; }
    }
    async function poll() {
      if (running || document.hidden || controller.signal.aborted) return;
      running = true;
      try {
        const result = await gosApi.sources(controller.signal);
        if (controller.signal.aborted) return;
        if (!Array.isArray(result.sources)) throw new Error('The Upklick API returned an invalid source list.');
        setSources(previous => {
          result.sources.forEach(source => {
            if (source.status === 'ready' && previous.some(old => old.id === source.id && old.status !== 'ready')) showToast.success(`${source.name} is ready.`);
          });
          return result.sources;
        });
        if (result.sources.some(source => ['queued', 'processing'].includes(source.status))) {
          if (++polls < 60) timer = setTimeout(poll, 5000);
          else setError('Indexing is still pending. Refresh to check again; the server queue worker may need attention.');
        }
      } catch (e) { if (!controller.signal.aborted) setError((e as Error).message); }
      finally { running = false; }
    }
    void load();
    const onVisible = () => {
      if (!document.hidden && Date.now() - lastFetchedRef.current > 15_000) void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => { controller.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [enabled, revision, scopeKey]);
  const updateAssistant = async (changes: Partial<GosAssistant>) => {
    if (mutation.current || loading || error) return false;
    mutation.current = true; setSaving(true);
    try {
      const result = await gosApi.updateAssistant(changes);
      writeWarmGosAI(scopeKey, sources, result.assistant);
      setAssistant(result.assistant);
      const st = store.getState().auth;
      const normalizedRole = String(st.role || '').toUpperCase();
      publishAssistantToUnifiedAIStore(
        `${normalizedRole}:${st.user?.id || ''}:${st.tenant?.id || ''}:${Boolean(st.impersonation)}:`,
        result.assistant as Partial<GosAssistant> & Record<string, unknown>,
        sources,
        normalizedRole,
        st.tenant?.id || st.user?.id,
        st.user?.id,
      );
      notifyUnifiedAIStatusChanged(true);
      return true;
    }
    catch (e) { showToast.error((e as Error).message); return false; }
    finally { mutation.current = false; setSaving(false); }
  };
  return { sources, loading, saving, error, retry, assistant, updateAssistant };
}
