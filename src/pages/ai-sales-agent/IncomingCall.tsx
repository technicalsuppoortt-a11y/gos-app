import { useEffect, useState } from 'react';
import { Loader2, Mic, MicOff, Phone, SkipForward, Video } from 'lucide-react';
import { answer, askDesk, isOnline, type CallRecord, type DeskSettings, type Rep } from './desk';
import { answerError, sourceName, visitorName } from './deskText';
import { useCopy } from './copy';
import { clock, when } from './format';
import { NotesList } from './NotesList';

export function useSince(at: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  return clock((now - at) / 1000);
}

/** Whether they come in with their microphone on. It is on again for every new call, so nobody talks to a silent line by accident. Not role="switch", see JoinSwitches. */
export function MicSwitch({ on, disabled, onChange }: { on: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  const { t } = useCopy();
  return <button type="button" className="sdk-mic" aria-pressed={on} disabled={disabled} onClick={() => onChange(!on)}>{on ? <Mic size={18} /> : <MicOff size={18} />}{on ? t('Microphone on', 'الميكروفون مفتوح') : t('Microphone off', 'الميكروفون مغلق')}</button>;
}

/** The ringing call: who it is, where they came from, and what to do about it. */
export function IncomingCall({ call, desk, reps, uid, compact, onAnswered }: { call: CallRecord; desk: DeskSettings; reps: Rep[]; uid: string; compact?: boolean; onAnswered?: () => void }) {
  const { t, language } = useCopy();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [mic, setMic] = useState(true);
  const waiting = useSince(call.agent && call.lineAt || call.createdAt), name = visitorName(call, t);
  const others = reps.some(rep => rep.uid !== uid && rep.status === 'available' && rep.receiving !== false && isOnline(rep) && !call.tried.includes(rep.uid));
  const run = async (kind: 'camera' | 'sound' | 'pass') => {
    setBusy(kind);
    setError('');
    try {
      if (kind === 'pass') await askDesk('decline', { callId: call.id }); else { await answer(call.id, { camera: kind === 'camera', mic }); onAnswered?.(); }
    } catch (failure) { setError(answerError(failure, t)); } finally { setBusy(''); }
  };
  return (
    <section className="sdk-incoming" data-compact={compact} aria-label={t('Incoming call', 'مكالمة واردة')}>
      <div className="sdk-incoming-face" aria-hidden="true"><span>{call.visitor.name ? [...call.visitor.name][0] : <Video size={compact ? 22 : 34} />}</span></div>
      <div>
        <p className="sdk-incoming-kind">{call.agent ? t('{name} (AI) asks you to join', 'يطلب {name} (ذكاء اصطناعي) انضمامك', { name: call.agentName ?? '' }) : t('Incoming call', 'مكالمة واردة')}<span dir="ltr">{waiting}</span></p>
        <h2><bdi>{name}</bdi></h2>
        <p>{call.meeting ? t('Booked meeting: {what}', 'موعد محجوز: {what}', { what: [call.meeting.service, when(Date.parse(call.meeting.start), language)].filter(Boolean).join(' · ') }) : t('From: {source}', 'المصدر: {source}', { source: sourceName(call.source, t) })}</p>
        {call.agent && <NotesList notes={call.notes} seen={compact ? [] : call.seen} />}
        <div className="sdk-incoming-actions">
          <button type="button" className="sdk-answer" disabled={Boolean(busy)} onClick={() => void run('camera')}>{busy === 'camera' ? <Loader2 size={18} className="sac-spin" /> : <Video size={18} />}{call.agent ? t('Join with camera', 'انضم بالكاميرا') : t('Answer with camera', 'رد بالكاميرا')}</button>
          <button type="button" className="sdk-answer sdk-answer-sound" disabled={Boolean(busy)} onClick={() => void run('sound')}>{busy === 'sound' ? <Loader2 size={18} className="sac-spin" /> : <Phone size={18} />}{call.agent ? t('Join without camera', 'انضم بدون كاميرا') : t('Answer without camera', 'رد بدون كاميرا')}</button>
          <MicSwitch on={mic} disabled={Boolean(busy)} onChange={setMic} />
          <button type="button" className="sdk-pass" disabled={Boolean(busy)} onClick={() => void run('pass')}>{busy === 'pass' ? <Loader2 size={17} className="sac-spin" /> : <SkipForward size={17} className="slv-flip" />}{desk.mode === 'queue' ? t('Not me', 'ليس أنا') : others ? t('Pass to the next person', 'مرر إلى الشخص التالي') : t('I cannot answer', 'لا أستطيع الرد')}</button>
        </div>
        {error && <p className="sac-error" role="alert">{error}</p>}
      </div>
    </section>
  );
}
