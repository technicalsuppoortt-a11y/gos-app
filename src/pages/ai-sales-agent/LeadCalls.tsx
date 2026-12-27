import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { useHiddenTools } from '../../backend/optInTools';
import { useWorkspaceAccess } from '../settings/useModuleAccess';
import { AgreementLines } from './AgreementSheet';
import { useCopy } from './copy';
import { lengthOf, watchLeadCalls, type CallRecord } from './desk';
import { callState, money, sourceName, whoAnswered } from './deskText';
import { clock, when } from './format';
import { AgentTalk, NotesList } from './NotesList';
import { RecordingButton } from './RecordingView';
import './ai-sales-agent.css';
import './live.css';
import './desk.css';

/** The customer's video calls, on their page in the CRM: who answered, how long, what came of it, and what was written. */
export function LeadCalls({ leadId }: { leadId: string }) {
  const { t, language } = useCopy();
  const scope = useSelector((state: RootState) => state.auth.tenant?.id ?? ''), hidden = useHiddenTools().includes('ai-sales-agent');
  const uid = useSelector((state: RootState) => state.auth.user?.id ?? ''), { canAccess } = useWorkspaceAccess();
  const [calls, setCalls] = useState<CallRecord[]>([]);
  useEffect(() => (scope && leadId && !hidden ? watchLeadCalls(scope, leadId, setCalls) : setCalls([])), [scope, leadId, hidden]);
  if (!calls.length) return null;
  return (
    <section className="sdk-page sdk-lead-calls" aria-label={t('Video calls', 'مكالمات الفيديو')}>
      <h2>{t('Video calls', 'مكالمات الفيديو')}</h2>
      <ul className="sdk-rows">{calls.map(call => { const state = callState(call, t); return <li key={call.id}>
        <div>
          <b>{whoAnswered(call, t) ? t('With {name}', 'مع {name}', { name: whoAnswered(call, t) }) : t('Not answered', 'لم يُرد عليه')}</b>
          <small>{[when(call.createdAt, language), lengthOf(call) ? clock(lengthOf(call)) : '', sourceName(call.source, t)].filter(Boolean).join(' · ')}</small>
          {call.result?.note && <p dir="auto">{call.result.note}</p>}
          <AgreementLines call={call} />
          {call.payment && <p>{call.payment.name} · <bdi>{money(call.payment.amount, call.payment.currency)}</bdi></p>}
          {call.booking?.status === 'Booked' && <p>{t('Booked: {time}', 'موعد محجوز: {time}', { time: when(Date.parse(call.booking.startsAt), language) })}</p>}
          {call.agent && <><NotesList notes={call.notes} seen={call.seen} /><AgentTalk call={call} /></>}
          {call.chat && call.chat.length > 0 && <details><summary>{t('Read the chat', 'اقرأ المحادثة')}</summary><div className="sdk-chat-log">{call.chat.map((line, index) => <p key={index} dir="auto"><b>{line.from === 'host' ? call.repName : t('Customer', 'العميل')}</b> {line.text}</p>)}</div></details>}
        </div>
        <RecordingButton call={call} canManage={canAccess('settings')} uid={uid} />
        <span className="sdk-pill" data-tone={state.tone}>{state.text}</span>
      </li>; })}</ul>
    </section>
  );
}
