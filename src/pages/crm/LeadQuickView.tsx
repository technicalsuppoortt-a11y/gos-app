import { localizeNode, translateText, useUILanguage } from '../../i18n/display';
import { useState } from 'react';
import { useSelector } from 'react-redux';
import { useCurrency } from '../../context/CurrencyContext';
import { safeDate } from '../../utils/safeDate';
import type { RootState } from '../../store';
import type { CanonicalLead } from '../../store/slices/crmSlice';
import { QuickDetails } from '../../components/ui/QuickDetails';
import { CRMRouting, type CRMRoute } from '../CRMRouting';

export function LeadQuickView({ lead, close, save, fullRecord, busy }: { lead: CanonicalLead; close: () => void; save: (changes: Partial<CanonicalLead>) => Promise<unknown>; fullRecord: () => void; busy: boolean }) {
  const language = useUILanguage();
  const { currency: activeCurrency, formatPrice } = useCurrency();
  const [note, setNote] = useState('');
  const [route, setRoute] = useState<CRMRoute>({ pipelineId: lead.pipelineId || 'main', stageId: lead.stage });
  const [saving, setSaving] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('');
  const pipelines = useSelector((s: RootState) => s.crm.pipelines);
  const target = pipelines.find(p => p.id === (route.pipelineId || 'main') && !p.archived);
  const changed = (route.pipelineId || 'main') !== (lead.pipelineId || 'main') || route.stageId !== lead.stage;
  const fields = lead as CanonicalLead & { customFields?: Record<string, unknown>; customFieldLabels?: Record<string, string> };
  const formatTimestamp = (raw?: string) => {
    if (!raw) return '—';
    const parsed = safeDate(raw);
    if (!parsed) return raw;
    const lower = (language || '').toLowerCase();
    if (lower.startsWith('nl')) {
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${pad(parsed.getDate())}-${pad(parsed.getMonth() + 1)}-${parsed.getFullYear()} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
    }
    const locale = lower.startsWith('de') ? 'de-DE' : lower.startsWith('ar') ? 'ar-EG' : 'en-US';
    return parsed.toLocaleString(locale, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: !lower.startsWith('de'),
    });
  };
  const persist = async (changes: Partial<CanonicalLead>, success: string) => {
    setSaving(true); setError(''); setMessage('');
    try { const result = await save(changes); if (!result) throw new Error(translateText('Changes could not be saved. Please try again.')); setMessage(translateText(success)); return true; }
    catch (err) { setError(err instanceof Error ? translateText(err.message) : translateText('Changes could not be saved. Please try again.')); return false; }
    finally { setSaving(false); }
  };
  const translatableFields = new Set(['Source', 'Booking status', 'Qualification', 'Owner']);
  const detailsRows = Object.entries({
    Email: lead.email || '—',
    Phone: lead.phone || '—',
    Company: lead.company || '—',
    Source: /^(checkout|service|services)$/i.test(String(lead.source || '')) ? 'Services' : (lead.source || '—'),
    ...(lead.bookingStatus && lead.bookingStatus !== 'Not Scheduled' ? { 'Booking status': lead.bookingStatus === 'Pending' ? 'Pending Booking' : lead.bookingStatus } : {}),
    ...(lead.qualificationStatus ? { Qualification: lead.qualificationStatus } : {}),
    ...(lead.interest ? { Purchased: lead.interest } : {}),
    Owner: lead.owner || 'Unassigned',
    Value: formatPrice(lead.value || 0, (lead as { currency?: string }).currency || activeCurrency),
    Created: formatTimestamp(lead.createdAt),
  });
  return <QuickDetails title={lead.name || translateText('Lead details')} close={close}>
    <section><h3>{translateText("Contact info")}</h3><dl>{detailsRows.map(([label, value]) => {
      const strVal = String(value ?? '—');
      const renderedValue = strVal !== '—' && translatableFields.has(label) ? translateText(strVal) : strVal;
      return <div key={label}><dt>{translateText(label)}</dt><dd>{renderedValue}</dd></div>;
    })}</dl></section>
    <section><h3>{translateText("Pipeline routing")}</h3><p className="detail-muted">{translateText("Transfer this lead to an active pipeline and choose its destination stage.")}</p><CRMRouting disabled={busy || saving} value={route} onChange={next => { setRoute(next); setMessage(''); setError(''); }}/><button type="button" className="detail-primary" disabled={busy || saving || !changed || !target?.stages.some(s => s.id === route.stageId)} onClick={() => void persist({ pipelineId: target!.id, stage: route.stageId as CanonicalLead['stage'], lifecycleStage: route.stageId as CanonicalLead['stage'] }, 'Pipeline routing saved.')}>{saving ? translateText("Saving…") : translateText("Save pipeline routing")}</button></section>
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    <section><h3>{translateText("Custom fields")}</h3>{Object.keys(fields.customFields ?? {}).length ? <dl>{Object.entries(fields.customFields ?? {}).map(([key, value]) => <div key={key}><dt>{fields.customFieldLabels?.[key] || key}</dt><dd>{String(value)}</dd></div>)}</dl> : <p className="detail-muted">{translateText("No custom fields added.")}</p>}</section>
    <section><h3>{translateText("Notes")}</h3>{lead.notes?.map((n, i) => <p key={i}>{n}</p>)}<form onSubmit={async e => { e.preventDefault(); if (note.trim() && await persist({ notes: [...(lead.notes ?? []), note.trim()] }, 'Note added.')) setNote(''); }}><textarea aria-label={translateText("New note")} value={note} onChange={e => setNote(e.target.value)}/><button disabled={busy || saving || !note.trim()} className="detail-primary">{translateText("Add note")}</button></form></section>
    <section><h3>{translateText("Activity")}</h3>{lead.activities?.length ? lead.activities.map((a, i) => <article key={a.id || i}><b>{localizeNode(a.title)}</b><p>{localizeNode(a.detail)}</p><small>{formatTimestamp(a.at)}</small></article>) : <p className="detail-muted">{translateText("No activity yet.")}</p>}</section>
    <button className="detail-primary" onClick={fullRecord}>{translateText("Open full record")}</button>
  </QuickDetails>;
}
