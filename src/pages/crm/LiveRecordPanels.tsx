import { CRMActionBoundary } from './CRMActions';
export { LiveOrders } from './LiveOrders';
import { useEffect, useState } from 'react';
import { CalendarDays, MessageCircle } from 'lucide-react';
import { useEntities } from '../../backend/workspace';
import { gosApi, inboxRetryAfterMs, type ApiRecord } from '../../backend/gosApi';
import { GosApiError } from '../../backend/gosTransport';
import type { CanonicalLead } from '../../store/slices/crmSlice';
import { translateText } from '../../i18n/display';
import { linkedToLead } from './recordLinks';

const date = (value?: string) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('en-US') : value || '';

export function LiveConversations({ lead }: { lead: CanonicalLead }) {
  const local = useEntities<ApiRecord>('conversations').filter(row => linkedToLead(row, lead));
  const [remote, setRemote] = useState<ApiRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const leadId = lead.id, leadEmail = lead.email, leadPhone = lead.phone;
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let running = false;
    let retryUntil = 0;
    setRemote([]); setLoading(true); setError('');
    async function load() {
      if (running || document.hidden || controller.signal.aborted) return;
      running = true;
      setLoading(true);
      let retryAfterMs = 0;
      try {
        const list = await gosApi.conversations(controller.signal);
        if (controller.signal.aborted) return;
        const linked = list.conversations.filter(row => linkedToLead(row, { id: leadId, email: leadEmail, phone: leadPhone }));
        if (inboxRetryAfterMs()) {
          setRemote(previous => previous.length ? previous : linked);
          setError('');
          return;
        }
        const details = await Promise.all(linked.map(row => gosApi.conversation(row.id, controller.signal)));
        if (!controller.signal.aborted) { setRemote(details.map(item => ({ ...item.conversation, messages: item.messages }))); setError(''); }
      } catch (err) {
        if (!controller.signal.aborted) {
          const rateLimited = err instanceof GosApiError && err.status === 429;
          retryAfterMs = rateLimited ? Math.max(30000, Number(err.details?.retryAfterMs) || 0) : 0;
          retryUntil = Date.now() + retryAfterMs;
          setError(rateLimited ? '' : (err as Error).message);
        }
      }
      finally { running = false; if (!controller.signal.aborted) setLoading(false); }
    }
    const onRefresh = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(load, Math.max(400, retryUntil - Date.now(), inboxRetryAfterMs()));
    };
    void load();
    window.addEventListener('focus', onRefresh);
    document.addEventListener('visibilitychange', onRefresh);
    return () => { controller.abort(); clearTimeout(timer); window.removeEventListener('focus', onRefresh); document.removeEventListener('visibilitychange', onRefresh); };
  }, [leadId, leadEmail, leadPhone, revision]);
  const ids = new Set(remote.map(row => row.id));
  const rows = [...remote, ...local.filter(row => !ids.has(row.id))];
  return <CRMActionBoundary busy={loading}>{error && <p className="crm-error" role="alert">{error} <button disabled={loading} onClick={() => setRevision(value => value + 1)}>{translateText("Retry")}</button></p>}
    {rows.length ? <div className="crm-conversation-grid">{rows.map(row => <article className="crm-thread" key={row.id}><header><MessageCircle size={16}/><b>{row.channel}</b><span>{row.status}</span></header>{(row.messages ?? []).slice().sort((a: ApiRecord, b: ApiRecord) => Date.parse(a.created_at || a.time || '') - Date.parse(b.created_at || b.time || '')).map((message: ApiRecord) => <div className="crm-thread-message" key={message.id}><b>{message.role || message.sender || message.sender_type}</b><p>{message.body || message.text}</p><small>{date(message.created_at || message.time)}</small></div>)}</article>)}</div> : !loading && <p className="crm-empty">{translateText('No conversations linked to this contact.')}{translateText(" Threads require a matching contact ID, email or phone.")}</p>}</CRMActionBoundary>;
}

export function LiveAppointments({ lead }: { lead: CanonicalLead }) {
  const rows = useEntities<ApiRecord>('bookings').filter(row => linkedToLead(row, lead, 'booking'));
  return rows.length ? <div>{rows.slice().sort((a, b) => Date.parse(b.start || b.date || '') - Date.parse(a.start || a.date || '')).map(row => <div className="crm-feed-item" key={row.id}><CalendarDays size={20}/><div><b>{row.serviceName || row.title || translateText("Appointment")}</b><p>{date(row.start || row.date)} {row.time || ''}</p></div><span>{row.status}</span></div>)}</div> : <p className="crm-empty">{translateText('No appointments recorded for this contact.')}</p>;
}

export function LiveAutomation({ lead }: { lead: CanonicalLead }) {
  const workflows = useEntities<ApiRecord>('workflows').filter(row => linkedToLead(row, lead) || row.leadIds?.includes(lead.id));
  const [loading, setLoading] = useState(true);
  const [assistant, setAssistant] = useState<{ live_enabled: boolean; channels: Record<string, boolean> }>();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let running = false;
    async function load() {
      if (running || document.hidden || controller.signal.aborted) return;
      running = true;
      setLoading(true);
      try {
        const data = await gosApi.assistant(controller.signal);
        if (!controller.signal.aborted) { setAssistant(data.assistant); setError(''); }
      } catch (err) { if (!controller.signal.aborted) setError((err as Error).message); }
      finally { running = false; if (!controller.signal.aborted) setLoading(false); }
    }
    const onRefresh = () => { clearTimeout(timer); if (!document.hidden) timer = setTimeout(load, 400); };
    void load();
    window.addEventListener('focus', onRefresh);
    window.addEventListener('gos:ai-status-changed', onRefresh);
    document.addEventListener('visibilitychange', onRefresh);
    return () => {
      controller.abort(); clearTimeout(timer);
      window.removeEventListener('focus', onRefresh);
      window.removeEventListener('gos:ai-status-changed', onRefresh);
      document.removeEventListener('visibilitychange', onRefresh);
    };
  }, []);
  return <CRMActionBoundary busy={loading}><div>{error ? <p className="crm-error" role="alert">{error}</p> : assistant ? <><p>{translateText("Live AI replies: ")}<b>{assistant.live_enabled ? translateText("Enabled") : translateText("Paused")}</b></p><p className="crm-muted">{Object.entries(assistant.channels).map(([channel, enabled]) => channel + ': ' + (enabled ? 'enabled' : 'paused')).join(' · ')}</p></> : <p className="crm-muted">{translateText("Loading automation status…")}</p>}{workflows.map(row => <div className="crm-feed-item" key={row.id}><b>{row.name || translateText("Follow-up sequence")}</b><span>{row.status || (row.enabled ? translateText("Enabled") : translateText("Paused"))}</span></div>)}{!workflows.length && <p className="crm-muted">{translateText("No automated sequences linked to this contact.")}</p>}</div></CRMActionBoundary>;
}
