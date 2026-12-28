import { useState } from 'react';
import { Circle, Ear, Loader2, UserRoundPlus } from 'lucide-react';
import { useCopy } from './copy';
import { askTeam, type CallRecord, type CallTeam } from './desk';
import { deskError } from './deskText';
import { when } from './format';
import { isRecording } from './callRecorder';
import type { Recording } from './useCallRecorder';

/** Stands at the top of the salesperson's screen for as long as a manager is there. Nobody listens unseen. */
export function TeamBanner({ callId, team, name }: { callId: string; team: CallTeam; name: string }) {
  const { t } = useCopy();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const voice = async () => { setBusy(true); setError(''); try { await askTeam('voice', callId, { on: !team.voice }); } catch (failure) { setError(deskError(failure, t)); } finally { setBusy(false); } };
  return (
    <div className="sdk-coach" role="status" data-mode={team.mode}>
      {team.mode === 'listen' ? <Ear size={19} aria-hidden="true" /> : <UserRoundPlus size={19} aria-hidden="true" />}
      <p><b>{team.mode === 'listen' ? t('Your manager {name} is listening', 'مديرك {name} يستمع الآن', { name: team.name }) : t('{name} joined the call', 'انضم {name} إلى المكالمة', { name: team.name })}</b>
        <span>{team.mode === 'join' ? t('{name} sees and hears them.', 'يراه {name} ويسمعه.', { name }) : team.voice ? t('Only you hear them. {name} does not.', 'أنت فقط من يسمعه. {name} لا يسمعه.', { name }) : t('They cannot talk to you now.', 'لا يمكنه التحدث إليك الآن.')}</span></p>
      {team.mode === 'listen' && <button type="button" className="sac-secondary" aria-pressed={team.voice} disabled={busy} onClick={() => void voice()}>{busy && <Loader2 size={16} className="sac-spin" />}{team.voice ? t('Stop their voice', 'أوقف صوته') : t('Let them talk to me', 'اسمح له بالتحدث إليّ')}</button>}
      {error && <p className="sac-error" role="alert">{error}</p>}
    </div>
  );
}

/** Notes from the manager. The visitor never gets them, not even when the salesperson shares this screen with the chat open. */
export function CoachNotes({ notes }: { notes: NonNullable<CallRecord['coachNotes']> }) {
  const { t, language } = useCopy();
  const [last, ...older] = [...notes].reverse();
  if (!last) return null;
  return (
    <section className="sdk-coach-notes" aria-live="polite" aria-label={t('Notes from your manager', 'ملاحظات من مديرك')}>
      <small>{t('Only you see this. From {name}', 'أنت فقط من يرى هذا. من {name}', { name: last.by })}</small>
      <p dir="auto">{last.text}</p>
      {older.length > 0 && <details><summary>{t('Earlier notes: {count}', 'ملاحظات سابقة: {count}', { count: older.length })}</summary><ul>{older.map(note => <li key={note.at} dir="auto">{note.text} <small>{when(note.at, language)}</small></li>)}</ul></details>}
    </section>
  );
}

/** Whether this call is recorded, in the salesperson's own words for it, and the way to stop. */
export function RecordingLine({ recording, onStop }: { recording: Recording; onStop: () => void }) {
  const { t } = useCopy();
  if (!recording) return null;
  const words = {
    ask: t('Asking if we may record', 'نسأل عن إذن التسجيل'), no: t('They said no to recording', 'رفض الزائر التسجيل'), on: t('Recording sound', 'يتم تسجيل الصوت'), film: t('Recording sound and video', 'يتم تسجيل الصوت والفيديو'),
    done: t('The recording is saved', 'تم حفظ التسجيل'), failed: t('The recording stopped. The call goes on.', 'توقف التسجيل. المكالمة مستمرة.'),
  }[recording], on = isRecording(recording);
  return <span className="sdk-rec" data-state={on ? 'on' : recording} role="status">{on && <Circle size={11} fill="currentColor" aria-hidden="true" />}{words}{on && <button type="button" onClick={onStop}>{t('Stop recording', 'أوقف التسجيل')}</button>}</span>;
}
