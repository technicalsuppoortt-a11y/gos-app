import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CalendarClock, Clock, Loader2, Package, UserRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { displayStage, type Pipeline } from '../crm/model';
import type { CanonicalLead } from '../../store/slices/crmSlice';
import { useCopy, type Copy } from './copy';
import { lengthOf, MOST_DEALS, moveDeal, SALES_PIPELINE, useDesk, watchDeals, watchRecentCalls, watchStages, type CallRecord, type Deal, type DealStage, type DeskSettings } from './desk';
import { AgreementLines } from './AgreementSheet';
import { callState, deskError, everyLostReason, money, sourceName, whoAnswered } from './deskText';
import { clock, when } from './format';

/** The nine stages the server starts the pipeline with. A stage the account renamed in its CRM keeps that name. */
const stagesIn = (t: Copy): [string, string, string, string][] => [
  ['LEAD_CAPTURED', 'New Lead', t('New Lead', 'عميل جديد'), '#2396ef'], ['CONTACT_CREATED', 'Waiting', t('Waiting', 'في الانتظار'), '#f59e0b'], ['CONVERSATION', 'In Call', t('In Call', 'في مكالمة'), '#7C5CFC'],
  ['QUALIFIED', 'Qualified', t('Qualified', 'مهتم ومناسب'), '#10b981'], ['BOOKING_OFFERED', 'Offer Presented', t('Offer Presented', 'تم تقديم العرض'), '#ec4899'], ['BOOKING', 'Payment / Booking Sent', t('Payment / Booking Sent', 'أُرسل الدفع أو الحجز'), '#6366f1'],
  ['PAYMENT_COMPLETED', 'Won', t('Won', 'تم البيع'), '#22c55e'], ['FOLLOW_UP_NEEDED', 'Follow-up', t('Follow-up', 'متابعة'), '#64748b'], ['CLOSED_LOST', 'Lost / No Answer', t('Lost / No Answer', 'مفقود أو لم يُرد عليه'), '#ef4444'],
];

/** Every customer who came from a call, in the stage of the sale they are in. They are the CRM's own records, so a move here is a move there. */
export function PipelineTab({ desk, canMove }: { desk: DeskSettings; canMove: boolean }) {
  const { t, language } = useCopy();
  const { deskId } = useDesk();
  const [deals, setDeals] = useState<Deal[] | null>(null);
  const [saved, setSaved] = useState<DealStage[]>([]);
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [over, setOver] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    setDeals(null);
    setError('');
    const stops = [watchDeals(deskId, setDeals, failure => setError(deskError(failure, t))), watchStages(deskId, setSaved), watchRecentCalls(deskId, MOST_DEALS, setCalls, () => setCalls([]))];
    return () => stops.forEach(stop => stop());
  }, [deskId, t]);

  const stages = useMemo(() => {
    const known = stagesIn(t);
    return saved.length ? saved.map(stage => ({ ...stage, label: known.find(([id, label]) => id === stage.id && label === stage.label)?.[2] ?? stage.label })) : known.map(([id, , label, color]) => ({ id, label, color }));
  }, [saved, t]);
  // The newest call of each customer. The list is newest first, so an older call never replaces it.
  const latest = useMemo(() => { const found = new Map<string, CallRecord>(); for (const call of calls) if (call.leadId && !found.has(call.leadId)) found.set(call.leadId, call); return found; }, [calls]);
  const columns = useMemo(() => {
    const pipeline = { id: SALES_PIPELINE, name: '', stages } as Pipeline, rows = new Map(stages.map(stage => [stage.id, [] as Deal[]]));
    for (const deal of deals ?? []) rows.get(displayStage({ lifecycleStage: deal.lifecycleStage ?? deal.stage } as CanonicalLead, pipeline))?.push(deal);
    return stages.map(stage => ({ stage, deals: rows.get(stage.id) ?? [] }));
  }, [stages, deals]);

  const move = async (id: string, stage: string) => {
    if (columns.some(column => column.stage.id === stage && column.deals.some(deal => deal.id === id))) return;
    setError('');
    try { await moveDeal(deskId, id, stage); } catch (failure) { setError(deskError(failure, t)); }
  };

  return (
    <>
      <div className="sdk-section-head sdk-pipe-head">
        <p>{t('New customers from calls come here by themselves, and move on while the call goes on. Customers you already had stay in their own pipeline.', 'يظهر هنا العملاء الجدد من المكالمات تلقائيًا، وينتقلون مع تقدم المكالمة. أما عملاؤك السابقون فيبقون في مسارهم.')}</p>
        <Link className="sac-secondary" to="/dashboard/crm">{t('Open the CRM', 'افتح إدارة العملاء')}<ArrowRight size={16} /></Link>
      </div>
      {error && <p className="sac-error" role="alert">{error}</p>}
      {!deals ? !error && <p className="sdk-loading" role="status"><Loader2 size={22} className="sac-spin" />{t('Loading', 'جارٍ التحميل')}</p> : <>
        {!deals.length && <p className="sdk-info">{t('No customers yet. The first one comes here with your first call.', 'لا يوجد عملاء بعد. سيظهر أول عميل هنا مع أول مكالمة.')}</p>}
        <div className="sdk-pipe" tabIndex={0} role="group" aria-label={t('Pipeline', 'مسار المبيعات')}>
          {columns.map(({ stage, deals: rows }) => {
            const value = rows.reduce((total, deal) => total + (Number(deal.value) || 0), 0);
            return (
              <section key={stage.id} aria-label={stage.label} data-empty={!rows.length} data-over={over === stage.id}
                onDragOver={event => { if (!canMove) return; event.preventDefault(); setOver(stage.id); }}
                onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(''); }}
                onDrop={event => { event.preventDefault(); setOver(''); if (canMove) void move(event.dataTransfer.getData('text/plain'), stage.id); }}>
                <header><i style={{ background: stage.color }} /><h2>{stage.label}</h2><span>{rows.length}</span>{value > 0 && <small><bdi>{money(value, desk.currency)}</bdi></small>}</header>
                <ul>{rows.map(deal => <Card key={deal.id} deal={deal} call={latest.get(deal.id)} stages={stages} stage={stage.id} currency={desk.currency} language={language} onMove={canMove ? next => void move(deal.id, next) : undefined} />)}</ul>
              </section>
            );
          })}
        </div>
        {deals.length >= MOST_DEALS && <p className="sdk-info">{t('These are the latest {count} customers. The CRM has all of them.', 'هؤلاء أحدث {count} عميل. وتجد الجميع في إدارة العملاء.', { count: MOST_DEALS })}</p>}
      </>}
    </>
  );
}

function Card({ deal, call, stages, stage, currency, language, onMove }: { deal: Deal; call?: CallRecord; stages: DealStage[]; stage: string; currency: string; language: string; onMove?: (stage: string) => void }) {
  const { t } = useCopy();
  const name = deal.name && deal.name !== 'Website visitor' ? deal.name : deal.phone || deal.email || t('New visitor', 'زائر جديد');
  const state = call && callState(call, t), offered = [...new Set([call?.shown?.offer, call?.shown?.sent])].filter(Boolean).join(' · ');
  const who = (call && whoAnswered(call, t)) || deal.assignedAgentName || (deal.owner !== 'Unassigned' && deal.owner) || t('Nobody yet', 'لا أحد بعد');
  const source = call ? sourceName(call.source, t) : [deal.sourceAssetName, deal.utmSource, deal.campaign].filter(Boolean).join(' · ');
  const times = call && [call.waitSeconds ? t('Waited {time}', 'انتظر {time}', { time: clock(call.waitSeconds) }) : '', lengthOf(call) ? t('Talked {time}', 'تحدث {time}', { time: clock(lengthOf(call)) }) : ''].filter(Boolean).join(' · ');
  const nextAt = Date.parse(deal.nextFollowUpAt ?? ''), next = [deal.nextFollowUp, nextAt ? when(nextAt, language) : ''].filter(Boolean).join(' · ');
  const reason = stage === 'CLOSED_LOST' && deal.lostReason && !(call && deal.lostReason === 'Withdrew') ? everyLostReason(t).find(([key]) => key === deal.lostReason)?.[1] ?? deal.lostReason : '';
  return (
    <li draggable={Boolean(onMove)} onDragStart={event => { event.dataTransfer.setData('text/plain', deal.id); event.dataTransfer.effectAllowed = 'move'; }}>
      <div className="sdk-deal-top"><Link draggable={false} to={`/dashboard/contacts/${encodeURIComponent(deal.id)}`}><bdi>{name}</bdi></Link>{Number(deal.value) > 0 && <b><bdi>{money(Number(deal.value), deal.currency || currency)}</bdi></b>}</div>
      {state && <span className="sdk-pill" data-tone={state.tone}>{reason ? `${state.text} · ${reason}` : state.text}</span>}
      <p><UserRound size={14} aria-hidden="true" /><bdi>{who}</bdi></p>
      {call && <AgreementLines call={call} />}
      {offered && <p><Package size={14} aria-hidden="true" /><bdi>{offered}</bdi></p>}
      {next && <p><CalendarClock size={14} aria-hidden="true" /><bdi>{next}</bdi></p>}
      {times && <p><Clock size={14} aria-hidden="true" />{times}</p>}
      {source && <small><bdi>{source}</bdi></small>}
      {onMove && <select aria-label={t('Stage of {name}', 'مرحلة {name}', { name })} value={stage} onChange={event => onMove(event.target.value)}>{stages.map(row => <option key={row.id} value={row.id}>{row.label}</option>)}</select>}
    </li>
  );
}
