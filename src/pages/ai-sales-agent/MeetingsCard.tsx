import { useEffect, useState } from 'react';
import { Check, Copy as CopyIcon } from 'lucide-react';
import { useCopy } from './copy';
import { askDesk, meetingLink, watchMeetings, type DeskSettings, type Meeting, type Rep } from './desk';
import { deskError } from './deskText';
import { when } from './format';
import { Pager, usePages, useRows } from './Pager';

/** Who is coming, when, and who expects them. */
export function MeetingsCard({ deskId, desk, reps, uid, canManage }: { deskId: string; desk: DeskSettings; reps: Rep[]; uid: string; canManage: boolean }) {
  const { t, language } = useCopy();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [size, setSize] = useRows('meetings', 5), { page, setPage, shown } = usePages(meetings, size);
  const [copied, setCopied] = useState('');
  const [error, setError] = useState('');
  useEffect(() => watchMeetings(deskId, setMeetings), [deskId]);
  if (!meetings.length) return null;
  const give = async (id: string, to: string) => { setError(''); try { await askDesk('meetingRep', { id, uid: to }); } catch (failure) { setError(deskError(failure, t)); } };
  const copy = async (meeting: Meeting) => { try { await navigator.clipboard.writeText(meetingLink(desk.slug, meeting)); setCopied(meeting.id); window.setTimeout(() => setCopied(''), 2000); } catch { setCopied(''); } };
  return (
    <section className="sac-card">
      <h2>{t('Booked meetings', 'المواعيد المحجوزة')}</h2>
      {error && <p className="sac-error" role="alert">{error}</p>}
      <ul className="sdk-rows">{shown.map(meeting => <li key={meeting.id}>
        <div><b><bdi>{meeting.name || meeting.email}</bdi></b><small>{[when(meeting.startsAt, language), meeting.service, meeting.joinedAt && t('Came in', 'حضر')].filter(Boolean).join(' · ')}</small>
          {meeting.mailProblem && <p className="sac-error">{t('The email with the link did not leave. Copy the link and send it yourself.', 'لم تُرسل الرسالة التي بها الرابط. انسخ الرابط وأرسله بنفسك.')}</p>}</div>
        <div className="sdk-row-actions">
          <label className="sdk-share">{t('With', 'مع')}<select value={meeting.repUid} aria-label={t('Who expects {name}', 'من ينتظر {name}', { name: meeting.name || meeting.email })} disabled={!canManage && meeting.repUid === uid} onChange={event => void give(meeting.id, event.target.value)}>
            {!meeting.repUid && <option value="">{t('Anyone', 'أي موظف')}</option>}
            {reps.filter(rep => canManage || rep.uid === uid || rep.uid === meeting.repUid).map(rep => <option key={rep.uid} value={rep.uid}>{rep.name || rep.email}</option>)}
          </select></label>
          <button type="button" className="sac-secondary" onClick={() => void copy(meeting)}>{copied === meeting.id ? <Check size={16} /> : <CopyIcon size={16} />}{copied === meeting.id ? t('Copied', 'تم النسخ') : t('Copy their link', 'انسخ رابطه')}</button>
        </div>
      </li>)}</ul>
      <Pager name={t('Booked meetings', 'المواعيد المحجوزة')} page={page} size={size} total={meetings.length} onPage={setPage} onSize={setSize} />
    </section>
  );
}
