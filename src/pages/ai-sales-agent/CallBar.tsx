import { useEffect, useState } from 'react';
import { CopyLanguage, useCopy } from './copy';
import { checkCall, forgetCall, rememberSource, savedCall, type SavedCall } from './liveApi';
import type { Language } from '../../store/slices/uiSlice';
import './ai-sales-agent.css';
import './live.css';

/** On the account's own pages: brings a visitor who went back during a call to the call again. */
export function CallBar({ tenantId, language, page, assetId }: { tenantId: string; language: string; page: string; assetId: string }) {
  const [call, setCall] = useState<SavedCall | null>(null);
  useEffect(() => { rememberSource({ page: window.location.origin + window.location.pathname, title: page.slice(0, 200), assetId }); }, [page, assetId]);
  useEffect(() => {
    let current = true;
    const look = () => {
      const saved = savedCall();
      if (!saved || saved.deskId !== tenantId) return setCall(null);
      checkCall(saved).then(answer => {
        if (answer.status === 'ended') forgetCall();
        if (current) setCall(answer.status === 'ended' ? null : { ...saved, hostName: answer.hostName || saved.hostName });
      }).catch(() => { if (current) setCall(null); });
    };
    look();
    window.addEventListener('pageshow', look);
    return () => { current = false; window.removeEventListener('pageshow', look); };
  }, [tenantId]);
  if (!call) return null;
  return <CopyLanguage value={language as Language}><Bar call={call} rtl={language.startsWith('ar')} /></CopyLanguage>;
}

function Bar({ call, rtl }: { call: SavedCall; rtl: boolean }) {
  const { t } = useCopy();
  return (
    <aside className="slv-back slv-back-page" role="status" dir={rtl ? 'rtl' : 'ltr'}>
      <span><i />{call.hostName ? t('{name} is still on your call.', '{name} ما زال معك على المكالمة.', { name: call.hostName }) : t('Your call is still open.', 'مكالمتك ما زالت مفتوحة.')}</span>
      <a href={`/live/${encodeURIComponent(call.slug)}`}>{t('Back to your call', 'العودة إلى المكالمة')}</a>
    </aside>
  );
}
