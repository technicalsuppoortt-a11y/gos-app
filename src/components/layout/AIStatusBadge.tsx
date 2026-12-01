import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Bot } from 'lucide-react';
import type { RootState } from '../../store';
import { gosApi } from '../../backend/gosApi';
import { translateText as t, useUILanguage } from '../../i18n/display';
import './ai-status-badge.css';

type Status = 'Checking' | 'Active' | 'Ready' | 'Syncing' | 'Disabled' | 'Error';

export function AIStatusBadge() {
  useUILanguage();
  const scope = useSelector((s: RootState) => `${s.auth.user?.id}:${s.auth.tenant?.id}`);
  const [state, setState] = useState<{ scope: string; status: Status }>({ scope: '', status: 'Checking' });
  const status = state.scope === scope ? state.status : 'Checking';
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (pending || document.hidden || controller.signal.aborted) return;
      pending = true;
      try {
        const [{ assistant }, { sources }] = await Promise.all([gosApi.assistant(controller.signal), gosApi.sources(controller.signal)]);
        if (controller.signal.aborted) return;
        if (typeof assistant?.live_enabled !== 'boolean' || !assistant.channels || !Array.isArray(sources)) throw new Error('Invalid AI status.');
        const next: Status = !assistant.live_enabled ? 'Disabled' : sources.some(source => ['error', 'failed'].includes(source.status)) ? 'Error' : sources.some(source => ['queued', 'processing'].includes(source.status)) ? 'Syncing' : Object.values(assistant.channels).some(Boolean) ? 'Active' : 'Ready';
        setState({ scope, status: next });
      } catch { if (!controller.signal.aborted) setState({ scope, status: 'Error' }); }
      finally { pending = false; }
    }
    void refresh();
    const interval = setInterval(() => { void refresh(); }, 30000);
    const update = () => { void refresh(); };
    window.addEventListener('focus', update);
    window.addEventListener('gos:ai-status-changed', update);
    document.addEventListener('visibilitychange', update);
    return () => { controller.abort(); clearInterval(interval); window.removeEventListener('focus', update); window.removeEventListener('gos:ai-status-changed', update); document.removeEventListener('visibilitychange', update); };
  }, [scope]);
  const label = `${t('AI Status')}: ${t(status)}`;
  return <span className="topbar-ai-status" data-status={status.toLowerCase()} role="status" aria-live="polite" aria-label={label} title={label}><Bot size={15} aria-hidden="true"/><i aria-hidden="true"/><span>{t('AI')} · {t(status)}</span></span>;
}
