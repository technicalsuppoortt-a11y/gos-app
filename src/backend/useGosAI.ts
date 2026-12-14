import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { gosApi, type GosAssistant, type GosSource } from './gosApi';
import { notifyUnifiedAIStatusChanged, publishAssistantToUnifiedAIStore } from './aiStatusStore';
import { store, type RootState } from '../store';
import { showToast } from '../utils/toast';

const warmGosAICache = new Map<string, { sources: GosSource[]; assistant: GosAssistant }>();

export function useGosAI() {
  const scopeKey = useSelector(
    (s: RootState) => `${s.auth.user?.id ?? ''}:${s.auth.tenant?.id ?? ''}`,
  );
  const warmInitial = warmGosAICache.get(scopeKey);
  const [sources, setSources] = useState<GosSource[]>(() => warmInitial?.sources ?? []);
  const [assistant, setAssistant] = useState<GosAssistant>(
    () => warmInitial?.assistant ?? { live_enabled: false, channels: {} },
  );
  const [loading, setLoading] = useState<boolean>(() => !warmInitial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const mutation = useRef(false);
  const retry = useCallback(() => {
    setLoading(true);
    setRevision(value => value + 1);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let polls = 0;
    let running = false;
    const warm = warmGosAICache.get(scopeKey);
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
        await gosApi.me(controller.signal);
        const [knowledge, config] = await Promise.all([gosApi.sources(controller.signal), gosApi.assistant(controller.signal)]);
        if (controller.signal.aborted) return;
        if (!Array.isArray(knowledge.sources) || !config.assistant?.channels) throw new Error('The Upklick API returned invalid knowledge or assistant data.');
        warmGosAICache.set(scopeKey, { sources: knowledge.sources, assistant: config.assistant });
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
    const onVisible = () => { if (!document.hidden) void load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { controller.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [revision, scopeKey]);
  const updateAssistant = async (changes: Partial<GosAssistant>) => {
    if (mutation.current || loading || error) return false;
    mutation.current = true; setSaving(true);
    try {
      const result = await gosApi.updateAssistant(changes);
      warmGosAICache.set(scopeKey, { sources, assistant: result.assistant });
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
      notifyUnifiedAIStatusChanged();
      return true;
    }
    catch (e) { showToast.error((e as Error).message); return false; }
    finally { mutation.current = false; setSaving(false); }
  };
  return { sources, loading, saving, error, retry, assistant, updateAssistant };
}
