import { useState } from 'react';
import { Circle, Loader2 } from 'lucide-react';
import { useCopy, type Copy } from './copy';
import type { PublicDesk, Recorded } from './liveApi';
import { COMPANY } from './voiceLine';
import type { VisitorCall } from './useVisitorCall';

/** What the page says about recording and listening before anyone calls. */
export const privacyNote = (desk: PublicDesk, t: Copy) => [
  !desk.recording ? t('Nothing is recorded.', 'لا يتم تسجيل أي شيء.') : !desk.recording.told && (desk.recording.picture ? t('We ask before we record the call. You can say no.', 'سنسألك قبل تسجيل المكالمة، ويمكنك الرفض.') : t('We ask before we record the sound. You can say no.', 'سنسألك قبل تسجيل الصوت، ويمكنك الرفض.')),
  desk.listening && t('A colleague may listen to the call to help.', 'قد يستمع زميل إلى المكالمة للمساعدة.'),
  desk.translate && t('{company} may translate the chat.', 'قد تترجم {company} المحادثة المكتوبة.', { company: COMPANY[desk.translate] }),
].filter(Boolean).join(' ');

/** For an account that records without a question. It stands right above every button that starts a call, so nobody is recorded without having read it. */
export function RecordNotice({ desk, recording = desk.recording }: { desk: PublicDesk; recording?: Recorded }) {
  const { t } = useCopy();
  if (!recording?.told) return null;
  const { picture, days, text } = recording, who = { name: desk.name, days };
  return (
    <p className="slv-told"><Circle size={11} fill="currentColor" aria-hidden="true" /><span>
      {!days ? picture === 'all' ? t('{name} records its calls with sound and video, also your camera when it is on, and keeps them until they are no longer needed. By starting the call, you agree.', 'تسجّل {name} مكالماتها بالصوت والفيديو، ومعها كاميرتك إذا كانت مفتوحة، وتحتفظ بها حتى تنتهي الحاجة إليها. ببدء المكالمة أنت توافق على ذلك.', who)
        : picture ? t('{name} records its calls with sound and video, but not your camera, and keeps them until they are no longer needed. By starting the call, you agree.', 'تسجّل {name} مكالماتها بالصوت والفيديو بدون كاميرتك، وتحتفظ بها حتى تنتهي الحاجة إليها. ببدء المكالمة أنت توافق على ذلك.', who)
          : t('{name} records the sound of its calls and keeps it until it is no longer needed. By starting the call, you agree.', 'تسجّل {name} صوت مكالماتها وتحتفظ به حتى تنتهي الحاجة إليه. ببدء المكالمة أنت توافق على ذلك.', who)
      : picture === 'all' ? t('{name} records its calls with sound and video, also your camera when it is on, and deletes them after {days} days. By starting the call, you agree.', 'تسجّل {name} مكالماتها بالصوت والفيديو، ومعها كاميرتك إذا كانت مفتوحة، وتحذفها بعد {days} يومًا. ببدء المكالمة أنت توافق على ذلك.', who)
        : picture ? t('{name} records its calls with sound and video, but not your camera, and deletes them after {days} days. By starting the call, you agree.', 'تسجّل {name} مكالماتها بالصوت والفيديو بدون كاميرتك، وتحذفها بعد {days} يومًا. ببدء المكالمة أنت توافق على ذلك.', who)
          : t('{name} records the sound of its calls and deletes it after {days} days. By starting the call, you agree.', 'تسجّل {name} صوت مكالماتها وتحذفه بعد {days} يومًا. ببدء المكالمة أنت توافق على ذلك.', who)}
      {text && ` ${t('OpenAI also turns the sound into text.', 'كما تحوّل OpenAI الصوت إلى نص.')}`}
    </span></p>
  );
}

/** What the page said about recording this visitor's own call. */
const rulesOf = (call: VisitorCall, desk: PublicDesk) => (call.call?.agent ? desk.agent?.recording : null) ?? desk.recording;

/** Asked once, with a yes and a no that weigh the same. The call goes on either way, also while nobody answers. */
export function RecordQuestion({ call, desk }: { call: VisitorCall; desk: PublicDesk }) {
  const { t } = useCopy();
  const [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  if (call.live.record !== 'ask') return null;
  const { picture } = call.live, title = picture ? t('May we record this call?', 'هل يمكننا تسجيل هذه المكالمة؟') : t('May we record the sound of this call?', 'هل يمكننا تسجيل صوت هذه المكالمة؟'), who = { name: desk.name, days: rulesOf(call, desk)?.days ?? 90 };
  const answer = async (yes: boolean) => { setBusy(true); setFailed(false); try { await call.answerRecord(yes); } catch { setFailed(true); } finally { setBusy(false); } };
  return (
    <div className="slv-record" role="group" aria-label={title}>
      <b>{title}</b>
      <p>{!who.days ? picture === 'all' ? t('{name} records sound and video to serve you better, also your camera when it is on, and keeps it until it is no longer needed. If you say no, the call goes on the same way.', 'تسجّل {name} الصوت والفيديو لتحسين خدمتك، ومعهما كاميرتك إذا كانت مفتوحة، وتحتفظ بالتسجيل حتى تنتهي الحاجة إليه. إذا رفضت، تستمر المكالمة كما هي.', who)
        : picture ? t('{name} records sound and video to serve you better, but not your camera, and keeps it until it is no longer needed. If you say no, the call goes on the same way.', 'تسجّل {name} الصوت والفيديو لتحسين خدمتك بدون كاميرتك، وتحتفظ بالتسجيل حتى تنتهي الحاجة إليه. إذا رفضت، تستمر المكالمة كما هي.', who)
          : t('{name} listens to it to serve you better, and keeps it until it is no longer needed. Your picture is never recorded. If you say no, the call goes on the same way.', 'تستمع إليه {name} لتحسين خدمتك، وتحتفظ به حتى تنتهي الحاجة إليه. لا يتم تسجيل صورتك أبدًا. إذا رفضت، تستمر المكالمة كما هي.', who)
      : picture === 'all' ? t('{name} records sound and video to serve you better, also your camera when it is on, and deletes it after {days} days. If you say no, the call goes on the same way.', 'تسجّل {name} الصوت والفيديو لتحسين خدمتك، ومعهما كاميرتك إذا كانت مفتوحة، وتحذف التسجيل بعد {days} يومًا. إذا رفضت، تستمر المكالمة كما هي.', who)
        : picture ? t('{name} records sound and video to serve you better, but not your camera, and deletes it after {days} days. If you say no, the call goes on the same way.', 'تسجّل {name} الصوت والفيديو لتحسين خدمتك بدون كاميرتك، وتحذف التسجيل بعد {days} يومًا. إذا رفضت، تستمر المكالمة كما هي.', who)
          : t('{name} listens to it to serve you better, and deletes it after {days} days. Your picture is never recorded. If you say no, the call goes on the same way.', 'تستمع إليه {name} لتحسين خدمتك، وتحذفه بعد {days} يومًا. لا يتم تسجيل صورتك أبدًا. إذا رفضت، تستمر المكالمة كما هي.', who)}{desk.recording?.text && ` ${t('OpenAI also turns the sound into text.', 'كما تحوّل OpenAI الصوت إلى نص.')}`}</p>
      {failed && <p role="alert">{t('Your answer did not arrive. Try again.', 'لم تصل إجابتك. حاول مرة أخرى.')}</p>}
      <div><button type="button" disabled={busy} onClick={() => void answer(false)}>{t('No', 'لا')}</button><button type="button" disabled={busy} onClick={() => void answer(true)}>{t('Yes', 'نعم')}</button></div>
    </div>
  );
}

/** Shown as long as it records, with the name of the person who does. Someone who was asked can stop it here, which also deletes what was recorded until then. */
export function RecordMark({ call, recorded = call.live.show.recording ?? false }: { call: VisitorCall; recorded?: boolean | 'video' }) {
  const { t } = useCopy();
  const [asked, setAsked] = useState(false), [busy, setBusy] = useState(false);
  const { record, told, picture, hostName } = call.live;
  if (record !== 'yes' || !recorded) return null;
  const stop = async () => { setBusy(true); try { await call.answerRecord(false); } catch { /* The mark stays, so they see that it still records. */ } finally { setBusy(false); setAsked(false); } };
  return (
    <div className="slv-recording" data-told={told} role="status">
      <span><Circle size={11} fill="currentColor" aria-hidden="true" />{recorded !== 'video' ? t('Recording sound', 'يتم تسجيل الصوت') : picture === 'all' ? t('{name} is recording sound and video', '{name}: جارٍ تسجيل الصوت والفيديو', { name: hostName }) : t('{name} is recording sound and video, not your camera', '{name}: جارٍ تسجيل الصوت والفيديو بدون كاميرتك', { name: hostName })}</span>
      {!told && (asked ? <button type="button" disabled={busy} onClick={() => void stop()}>{busy && <Loader2 size={14} className="sac-spin" />}{t('Yes, stop and delete it', 'نعم، أوقفه واحذفه')}</button> : <button type="button" onClick={() => setAsked(true)}>{t('Stop', 'إيقاف')}</button>)}
    </div>
  );
}

/** After the call: what was kept, and for someone who was asked, one press to have it deleted. */
export function RecordGoodbye({ call, desk }: { call: VisitorCall; desk: PublicDesk }) {
  const { t } = useCopy();
  const [state, setState] = useState<'' | 'busy' | 'failed'>('');
  const { record, told } = call.live, rules = rulesOf(call, desk);
  if (!call.call || record !== 'yes' && record !== 'no' || !rules) return null;
  if (record === 'no') return state ? <p className="slv-saved" role="status">{t('The recording is deleted.', 'تم حذف التسجيل.')}</p> : null;
  const remove = async () => { setState('busy'); try { await call.answerRecord(false); } catch { setState('failed'); } };
  return <p className="slv-small">{rules.days ? t('The recording of this call is deleted after {days} days.', 'يُحذف تسجيل هذه المكالمة بعد {days} يومًا.', { days: rules.days }) : t('The recording of this call is kept until it is no longer needed.', 'يُحتفظ بتسجيل هذه المكالمة حتى تنتهي الحاجة إليه.')}{!told && <> <button type="button" className="slv-text" disabled={state === 'busy'} onClick={() => void remove()}>{t('Delete it now', 'احذفه الآن')}</button></>}{state === 'failed' && <span role="alert"> {t('Something went wrong. Reload the page and try again.', 'حدث خطأ. أعد تحميل الصفحة وحاول مرة أخرى.')}</span>}</p>;
}
