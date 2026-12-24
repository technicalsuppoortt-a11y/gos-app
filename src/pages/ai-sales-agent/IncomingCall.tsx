import { useEffect, useState } from 'react';
import { Loader2, SkipForward, Video } from 'lucide-react';
import { answer, askDesk, isOnline, type CallRecord, type DeskSettings, type Rep } from './desk';
import { answerError, sourceName, visitorName } from './deskText';
import { useCopy } from './copy';
import { clock } from './format';
import { NotesList } from './NotesList';

export function useSince(at: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  return clock((now - at) / 1000);
}

/** The ringing call: who it is, where they came from, and the two things to do about it. */
export function IncomingCall({ call, desk, reps, uid, compact, onAnswered }: { call: CallRecord; desk: DeskSettings; reps: Rep[]; uid: string; compact?: boolean; onAnswered?: () => void }) {
  const { t } = useCopy();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const waiting = useSince(call.agent && call.lineAt || call.createdAt), name = visitorName(call, t);
  const others = reps.some(rep => rep.uid !== uid && rep.status === 'available' && rep.receiving !== false && isOnline(rep) && !call.tried.includes(rep.uid));
  const run = async (kind: 'answer' | 'pass') => {
    setBusy(kind);
    setError('');
    try {
      if (kind === 'answer') { await answer(call.id); onAnswered?.(); } else await askDesk('decline', { callId: call.id });
    } catch (failure) { setError(answerError(failure, t)); } finally { setBusy(''); }
  };
  return (
    <section className="sdk-incoming" data-compact={compact} aria-label={t('Incoming call', 'مكالمة واردة')}>
      <div className="sdk-incoming-face" aria-hidden="true"><span>{call.visitor.name ? [...call.visitor.name][0] : <Video size={compact ? 22 : 34} />}</span></div>
      <div>
        <p className="sdk-incoming-kind">{call.agent ? t('{name} (AI) asks you to join', 'يطلب {name} (ذكاء اصطناعي) انضمامك', { name: call.agentName ?? '' }) : t('Incoming call', 'مكالمة واردة')}<span dir="ltr">{waiting}</span></p>
        <h2><bdi>{name}</bdi></h2>
        <p>{t('From: {source}', 'المصدر: {source}', { source: sourceName(call.source, t) })}</p>
        {call.agent && <NotesList notes={call.notes} seen={compact ? [] : call.seen} />}
        <div className="sdk-incoming-actions">
          <button type="button" className="sdk-answer" disabled={Boolean(busy)} onClick={() => void run('answer')}>{busy === 'answer' ? <Loader2 size={18} className="sac-spin" /> : <Video size={18} />}{call.agent ? t('Join the call', 'انضم إلى المكالمة') : t('Answer', 'رد')}</button>
          <button type="button" className="sdk-pass" disabled={Boolean(busy)} onClick={() => void run('pass')}>{busy === 'pass' ? <Loader2 size={17} className="sac-spin" /> : <SkipForward size={17} className="slv-flip" />}{desk.mode === 'queue' ? t('Not me', 'ليس أنا') : others ? t('Pass to the next person', 'مرر إلى الشخص التالي') : t('I cannot answer', 'لا أستطيع الرد')}</button>
        </div>
        {error && <p className="sac-error" role="alert">{error}</p>}
      </div>
    </section>
  );
}
