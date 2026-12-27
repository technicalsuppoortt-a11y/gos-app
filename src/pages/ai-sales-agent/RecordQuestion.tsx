import { useState } from 'react';
import { Circle, Loader2 } from 'lucide-react';
import { useCopy, type Copy } from './copy';
import type { PublicDesk } from './liveApi';
import { COMPANY } from './voiceLine';
import type { VisitorCall } from './useVisitorCall';

/** What the page says about recording and listening before anyone calls. */
export const privacyNote = (desk: PublicDesk, t: Copy) => [
  desk.recording ? t('We ask before we record the sound. You can say no.', 'سنسألك قبل تسجيل الصوت، ويمكنك الرفض.') : t('Nothing is recorded.', 'لا يتم تسجيل أي شيء.'),
  desk.listening && t('A colleague may listen to the call to help.', 'قد يستمع زميل إلى المكالمة للمساعدة.'),
  desk.translate && t('{company} may translate the chat.', 'قد تترجم {company} المحادثة المكتوبة.', { company: COMPANY[desk.translate] }),
].filter(Boolean).join(' ');

/** Asked once, with a yes and a no that weigh the same. The call goes on either way, also while nobody answers. */
export function RecordQuestion({ call, desk }: { call: VisitorCall; desk: PublicDesk }) {
  const { t } = useCopy();
  const [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  if (call.live.record !== 'ask') return null;
  const answer = async (yes: boolean) => { setBusy(true); setFailed(false); try { await call.answerRecord(yes); } catch { setFailed(true); } finally { setBusy(false); } };
  return (
    <div className="slv-record" role="group" aria-label={t('May we record the sound of this call?', 'هل يمكننا تسجيل صوت هذه المكالمة؟')}>
      <b>{t('May we record the sound of this call?', 'هل يمكننا تسجيل صوت هذه المكالمة؟')}</b>
      <p>{t('{name} listens to it to serve you better, and deletes it after {days} days. Your picture is never recorded. If you say no, the call goes on the same way.', 'تستمع إليه {name} لتحسين خدمتك، وتحذفه بعد {days} يومًا. لا يتم تسجيل صورتك أبدًا. إذا رفضت، تستمر المكالمة كما هي.', { name: desk.name, days: desk.recording?.days ?? 90 })}{desk.recording?.text && ` ${t('OpenAI also turns the sound into text.', 'كما تحوّل OpenAI الصوت إلى نص.')}`}</p>
      {failed && <p role="alert">{t('Your answer did not arrive. Try again.', 'لم تصل إجابتك. حاول مرة أخرى.')}</p>}
      <div><button type="button" disabled={busy} onClick={() => void answer(false)}>{t('No', 'لا')}</button><button type="button" disabled={busy} onClick={() => void answer(true)}>{t('Yes', 'نعم')}</button></div>
    </div>
  );
}

/** Shown as long as the sound is recorded. Stopping it here also deletes what was recorded until then. */
export function RecordMark({ call }: { call: VisitorCall }) {
  const { t } = useCopy();
  const [asked, setAsked] = useState(false), [busy, setBusy] = useState(false);
  const { record, show } = call.live;
  if (record !== 'yes' || !show.recording) return null;
  const stop = async () => { setBusy(true); try { await call.answerRecord(false); } catch { /* The mark stays, so they see that it still records. */ } finally { setBusy(false); setAsked(false); } };
  return (
    <div className="slv-recording" role="status">
      <span><Circle size={11} fill="currentColor" aria-hidden="true" />{t('Recording sound', 'يتم تسجيل الصوت')}</span>
      {asked ? <button type="button" disabled={busy} onClick={() => void stop()}>{busy && <Loader2 size={14} className="sac-spin" />}{t('Yes, stop and delete it', 'نعم، أوقفه واحذفه')}</button> : <button type="button" onClick={() => setAsked(true)}>{t('Stop', 'إيقاف')}</button>}
    </div>
  );
}

/** After the call: what was kept, and one press to have it deleted. */
export function RecordGoodbye({ call, desk }: { call: VisitorCall; desk: PublicDesk }) {
  const { t } = useCopy();
  const [state, setState] = useState<'' | 'busy' | 'failed'>('');
  const { record } = call.live;
  if (!call.call || record !== 'yes' && record !== 'no' || !desk.recording) return null;
  if (record === 'no') return state ? <p className="slv-saved" role="status">{t('The recording is deleted.', 'تم حذف التسجيل.')}</p> : null;
  const remove = async () => { setState('busy'); try { await call.answerRecord(false); } catch { setState('failed'); } };
  return <p className="slv-small">{t('The sound of this call is deleted after {days} days.', 'يُحذف صوت هذه المكالمة بعد {days} يومًا.', { days: desk.recording.days })} <button type="button" className="slv-text" disabled={state === 'busy'} onClick={() => void remove()}>{t('Delete it now', 'احذفه الآن')}</button>{state === 'failed' && <span role="alert"> {t('Something went wrong. Reload the page and try again.', 'حدث خطأ. أعد تحميل الصفحة وحاول مرة أخرى.')}</span>}</p>;
}
