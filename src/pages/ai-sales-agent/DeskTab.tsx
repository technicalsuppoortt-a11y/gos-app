import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Code2, Copy as CopyIcon, ExternalLink, Link2, Loader2, MessageCircle, Phone, QrCode, UserPlus, Video } from 'lucide-react';
import { QrCodeSvg } from '../../components/common/QrCodeSvg';
import { useCopy, type Copy } from './copy';
import { AlertsCard } from './AlertsCard';
import { answer, isOnline, lengthOf, me, myCall, onPhone, pageLink, ringingForMe, setStatus, useDesk, watchCallBacks, watchRecentCalls, type CallRecord, type Rep } from './desk';
import { answerError, callState, deskError, sourceName, visitorName, whoAnswered } from './deskText';
import { clock, whatsAppLink, when } from './format';
import { serverAddress } from './here';
import { IncomingCall, MicSwitch, useSince } from './IncomingCall';
import { LiveCalls } from './LiveCalls';
import { MeetingsCard } from './MeetingsCard';
import { NotesList } from './NotesList';
import { RecordingButton } from './RecordingView';
import { ResultForm } from './ResultForm';
import { VisitorsNow } from './VisitorsNow';

const startOfDay = () => new Date().setHours(0, 0, 0, 0);

export function DeskTab({ canManage }: { canManage: boolean }) {
  const { t, language } = useCopy();
  const { deskId, uid, desk, reps, calls, room, coach } = useDesk();
  const mine = me(), current = myCall(), ringing = room ? null : ringingForMe();
  const [count, setCount] = useState(20);
  const [recent, setRecent] = useState<CallRecord[] | null>(null);
  const [callBacks, setCallBacks] = useState<CallRecord[]>([]);
  const [editing, setEditing] = useState<CallRecord | null>(null);
  const [error, setError] = useState('');
  useEffect(() => watchRecentCalls(deskId, count, setRecent, failure => setError(deskError(failure, t))), [deskId, count, t]);
  useEffect(() => watchCallBacks(deskId, setCallBacks), [deskId]);

  const today = useMemo(() => { const from = startOfDay(), sums = new Map<string, number>(); recent?.forEach(call => { if (call.repUid && call.answeredAt >= from) sums.set(call.repUid, (sums.get(call.repUid) ?? 0) + 1); }); return sums; }, [recent]);
  if (!desk) return null;
  const waiting = calls.filter(call => ['waiting', 'ringing'].includes(call.status) && call.id !== ringing?.id), withAgent = calls.filter(call => call.status === 'ai'), live = calls.filter(call => call.status === 'live');
  const available = reps.filter(rep => rep.status === 'available' && rep.receiving && isOnline(rep) && !live.some(call => call.repUid === rep.uid));
  const team = [...reps].sort((a, b) => Number(b.uid === uid) - Number(a.uid === uid) || Number(isOnline(b)) - Number(isOnline(a)) || a.name.localeCompare(b.name));

  return (
    <>
      {error && <p className="sac-error" role="alert">{error}</p>}
      <div className="sdk-top">
        {ringing ? <IncomingCall call={ringing} desk={desk} reps={reps} uid={uid} /> : (
          <section className="sdk-incoming sdk-idle" data-on={mine?.status === 'available'}>
            <div>
              <p className="sdk-incoming-kind">{current ? t('You are on a call', 'أنت في مكالمة') : !desk.live ? t('The call page is off', 'صفحة المكالمات متوقفة') : mine?.status === 'available' ? t('You are taking calls', 'أنت تستقبل المكالمات') : t('You are not taking calls', 'أنت لا تستقبل المكالمات')}</p>
              <h2>{current ? <bdi>{visitorName(current, t)}</bdi> : waiting.length ? t('{count} waiting', '{count} في الانتظار', { count: waiting.length }) : t('No one is waiting', 'لا أحد في الانتظار')}</h2>
              <p>{current ? t('New calls go to your teammates until you finish.', 'المكالمات الجديدة تذهب لزملائك حتى تنتهي.') : mine?.status === 'available' ? mine.phones ? t('It rings here, and your phone gets an alert when this page is closed.', 'سترن هنا، ويصل تنبيه إلى هاتفك عندما تكون الصفحة مغلقة.') : t('Keep this tab open. It rings here and on every page of the dashboard.', 'اترك هذه الصفحة مفتوحة. سترن هنا وفي كل صفحات لوحة التحكم.') : t('Set yourself to Available and calls start ringing here.', 'اجعل حالتك متاحًا لتبدأ المكالمات في الرنين هنا.')}</p>
              {mine && !current && mine.receiving && mine.status !== 'available' && <button type="button" className="sdk-answer" onClick={() => { if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); void setStatus('available').catch(failure => setError(deskError(failure, t))); }}><Phone size={17} />{t('Start taking calls', 'ابدأ استقبال المكالمات')}</button>}
            </div>
          </section>
        )}
        <section className="sac-card sdk-team">
          <header><h2>{t('Team now', 'الفريق الآن')}</h2><span>{t('Available: {count}', 'المتاحون: {count}', { count: available.length })}</span></header>
          <ul>{team.map(rep => <TeamRow key={rep.uid} rep={rep} you={rep.uid === uid} call={live.find(call => call.repUid === rep.uid)} today={today.get(rep.uid) ?? 0} t={t} />)}</ul>
          {canManage && <Link className="sac-secondary" to="/dashboard/settings/team?addSales=1"><UserPlus size={16} />{t('Add a salesperson', 'أضف موظف مبيعات')}</Link>}
        </section>
      </div>

      {mine?.receiving && <AlertsCard />}

      {waiting.length > 0 && <section className="sac-card"><h2>{t('Waiting now', 'في الانتظار الآن')}</h2><ul className="sdk-rows">{waiting.map(call => <WaitingRow key={call.id} call={call} reps={reps} t={t} />)}</ul></section>}

      {canManage && <LiveCalls calls={live.filter(call => call.repUid !== uid)} listening={desk.listening.on} free={!current && !room && !coach && !ringing} />}

      {withAgent.length > 0 && <section className="sac-card"><h2>{t('With the AI now', 'مع المساعد الذكي الآن')}</h2><ul className="sdk-rows">{withAgent.map(call => <AgentRow key={call.id} call={call} canJoin={Boolean(mine?.receiving) && !current && !room} t={t} />)}</ul></section>}

      {desk.visitors.on && <VisitorsNow deskId={deskId} />}

      <MeetingsCard deskId={deskId} desk={desk} reps={reps} uid={uid} canManage={canManage} />

      <CallLink slug={desk.slug} />

      {callBacks.length > 0 && <section className="sac-card">
        <h2>{t('Call these people back', 'عاود الاتصال بهؤلاء')}</h2>
        <ul className="sdk-rows">{callBacks.map(call => <li key={call.id}>
          <div><b><bdi>{visitorName(call, t)}</bdi></b><small>{[when(call.createdAt, language), sourceName(call.source, t), call.agent && whoAnswered(call, t)].filter(Boolean).join(' · ')}</small>{(call.details?.message || call.result?.note) && <p dir="auto">{call.details?.message || call.result?.note}</p>}</div>
          <div className="sdk-row-actions">
            {call.visitor.phone && <a className="sac-secondary" href={`tel:${call.visitor.phone}`}><Phone size={15} /><bdi dir="ltr">{call.visitor.phone}</bdi></a>}
            {call.visitor.phone && <a className="sac-secondary" href={whatsAppLink(call.visitor.phone, desk.countryCode)} target="_blank" rel="noreferrer"><MessageCircle size={15} />WhatsApp</a>}
            {!call.visitor.phone && call.visitor.email && <a className="sac-secondary" href={`mailto:${call.visitor.email}`}><bdi dir="ltr">{call.visitor.email}</bdi></a>}
            <button type="button" className="sac-primary" onClick={() => setEditing(call)}>{t('Save result', 'سجّل النتيجة')}</button>
          </div>
        </li>)}</ul>
      </section>}

      <section className="sac-card">
        <h2>{t('Recent calls', 'المكالمات الأخيرة')}</h2>
        {recent && !recent.length && <p>{t('Your first call will show here. Put the call link in an ad or on a page to start.', 'ستظهر أول مكالمة هنا. ضع رابط المكالمة في إعلان أو صفحة للبدء.')}</p>}
        {recent && recent.length > 0 && <div className="sac-table-wrap">
          <table className="sac-table sdk-calls">
            <thead><tr><th>{t('Customer', 'العميل')}</th><th>{t('Came from', 'المصدر')}</th><th>{t('Answered by', 'رد عليها')}</th><th>{t('Length', 'المدة')}</th><th>{t('Result', 'النتيجة')}</th><th>{t('Time', 'الوقت')}</th><th><span className="sdk-hidden">{t('Edit', 'تعديل')}</span></th></tr></thead>
            <tbody>{recent.map(call => { const result = callState(call, t); return <tr key={call.id}>
              <td>{call.leadId ? <Link to={`/dashboard/contacts/${call.leadId}`}><bdi>{visitorName(call, t)}</bdi></Link> : <bdi>{visitorName(call, t)}</bdi>}</td>
              <td className="sdk-source" title={sourceName(call.source, t)}><bdi>{sourceName(call.source, t)}</bdi></td>
              <td><bdi>{whoAnswered(call, t)}</bdi></td>
              <td dir="ltr">{lengthOf(call) ? clock(lengthOf(call)) : ''}</td>
              <td><span className="sdk-pill" data-tone={result.tone}>{result.text}</span></td>
              <td>{when(call.createdAt, language)}</td>
              <td><RecordingButton call={call} canManage={canManage} uid={uid} />{(call.status === 'ended' || call.status === 'missed') && (canManage || !call.repUid || call.repUid === uid) && <button type="button" className="sdk-text" onClick={() => setEditing(call)}>{call.result ? t('Edit', 'تعديل') : t('Add result', 'أضف النتيجة')}</button>}</td>
            </tr>; })}</tbody>
          </table>
        </div>}
        {recent && recent.length === count && <button type="button" className="sac-secondary sdk-more" onClick={() => setCount(value => value + 30)}>{t('Show more', 'عرض المزيد')}</button>}
      </section>
      {editing && <div className="sdk-room sdk-room-over" role="dialog" aria-modal="true" aria-label={t('Call result', 'نتيجة المكالمة')} onKeyDown={event => { if (event.key === 'Escape') setEditing(null); }}><div className="sdk-result-card"><ResultForm call={editing} currency={desk.currency} canSkip={false} onDone={() => setEditing(null)} /></div></div>}
    </>
  );
}

function TeamRow({ rep, you, call, today, t }: { rep: Rep; you: boolean; call?: CallRecord; today: number; t: Copy }) {
  const online = isOnline(rep);
  const state = call ? 'busy' : !online || !rep.receiving ? 'off' : rep.status === 'break' ? 'break' : rep.wrapUp ? 'break' : 'free';
  const label = call ? t('On a call', 'في مكالمة') : !rep.receiving ? t('No calls', 'بدون مكالمات') : rep.fresh ? t('Not signed in yet', 'لم يسجل الدخول بعد') : !online ? t('Off', 'غير متاح') : rep.status === 'break' ? t('Break', 'استراحة') : rep.wrapUp ? t('Writing the result', 'يسجل النتيجة') : onPhone(rep) ? t('Available by phone', 'متاح عبر الهاتف') : t('Available', 'متاح');
  return <li><span className="sdk-avatar" aria-hidden="true">{[...(rep.name || rep.email || '?')][0].toUpperCase()}</span><div><b><bdi>{rep.name || rep.email}</bdi>{you && ` (${t('you', 'أنت')})`}</b><small>{call ? t('With {name}', 'مع {name}', { name: visitorName(call, t) }) : t('Calls today: {count}', 'مكالمات اليوم: {count}', { count: today })}</small></div><span className="sdk-state" data-state={state}>{label}</span></li>;
}
function WaitingRow({ call, reps, t }: { call: CallRecord; reps: Rep[]; t: Copy }) {
  const since = useSince(call.createdAt), names = call.ringing.map(id => reps.find(rep => rep.uid === id)?.name).filter(Boolean).join(', ');
  return <li><div><b><bdi>{visitorName(call, t)}</bdi></b><small>{[sourceName(call.source, t), call.agent && t('Talking to {name} (AI) meanwhile', 'يتحدث الآن مع {name} (ذكاء اصطناعي)', { name: call.agentName ?? '' })].filter(Boolean).join(' · ')}</small></div><small>{names ? t('Ringing {name}', 'يرن عند {name}', { name: names }) : t('In line', 'في الصف')}</small><span dir="ltr" className="sdk-clock">{since}</span></li>;
}

/** A visitor who is talking to the AI assistant. Anyone who takes calls can step in, and the assistant leaves. */
function AgentRow({ call, canJoin, t }: { call: CallRecord; canJoin: boolean; t: Copy }) {
  const since = useSince(call.aiAt ?? call.createdAt), [busy, setBusy] = useState(''), [error, setError] = useState(''), [mic, setMic] = useState(true);
  const join = async (how: 'camera' | 'sound') => { setBusy(how); setError(''); try { await answer(call.id, { camera: how === 'camera', mic }); } catch (failure) { setError(answerError(failure, t)); setBusy(''); } };
  return <li>
    <div><b><bdi>{visitorName(call, t)}</bdi></b><small>{[sourceName(call.source, t), call.handoff === 'nobody' && t('Asked for a person. Nobody could join.', 'طلب شخصًا ولم يتمكن أحد من الانضمام.')].filter(Boolean).join(' · ')}</small><NotesList notes={call.notes} seen={call.seen} />{error && <p className="sac-error" role="alert">{error}</p>}</div>
    <span dir="ltr" className="sdk-clock">{since}</span>
    {canJoin && <button type="button" className="sac-primary" disabled={Boolean(busy)} onClick={() => void join('camera')}>{busy === 'camera' ? <Loader2 size={16} className="sac-spin" /> : <Video size={16} />}{t('Join with camera', 'انضم بالكاميرا')}</button>}
    {canJoin && <button type="button" className="sac-secondary" disabled={Boolean(busy)} onClick={() => void join('sound')}>{busy === 'sound' ? <Loader2 size={16} className="sac-spin" /> : <Phone size={16} />}{t('Join without camera', 'انضم بدون كاميرا')}</button>}
    {canJoin && <MicSwitch on={mic} disabled={Boolean(busy)} onChange={setMic} />}
  </li>;
}

/** The link, the QR code and the button code for pages outside this app. */
function CallLink({ slug }: { slug: string }) {
  const { t } = useCopy();
  const [copied, setCopied] = useState('');
  const [open, setOpen] = useState<'' | 'qr' | 'code'>('');
  const link = pageLink(slug), code = `<script async src="${window.location.origin}/live-button.js" data-desk="${slug}"${serverAddress() ? ` data-server="${serverAddress()}"` : ''} data-text="${t('Talk to us now', 'كلمنا الآن')}"></script>`;
  const copy = async (what: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(what); window.setTimeout(() => setCopied(''), 2000); } catch { setCopied(''); } };
  return (
    <section className="sac-card sdk-link">
      <div className="sdk-link-row">
        <div><h2>{t('Your call link', 'رابط المكالمة')}</h2><p>{t('Use it in ads and messages, or put the button on any page.', 'استخدمه في الإعلانات والرسائل، أو ضع الزر في أي صفحة.')}</p></div>
        <label className="sdk-address"><Link2 size={16} /><input readOnly dir="ltr" value={link} aria-label={t('Your call link', 'رابط المكالمة')} onFocus={event => event.target.select()} /></label>
        <button type="button" className="sac-primary" onClick={() => void copy('link', link)}>{copied === 'link' ? <Check size={16} /> : <CopyIcon size={16} />}{copied === 'link' ? t('Copied', 'تم النسخ') : t('Copy link', 'نسخ الرابط')}</button>
        <a className="sac-secondary" href={link} target="_blank" rel="noreferrer"><ExternalLink size={15} />{t('See what visitors see', 'شاهد ما يراه الزائر')}</a>
      </div>
      <div className="sdk-link-more">
        <button type="button" className="sdk-text" aria-expanded={open === 'qr'} onClick={() => setOpen(open === 'qr' ? '' : 'qr')}><QrCode size={16} />{t('QR code', 'رمز QR')}</button>
        <button type="button" className="sdk-text" aria-expanded={open === 'code'} onClick={() => setOpen(open === 'code' ? '' : 'code')}><Code2 size={16} />{t('Button for another website', 'زر لموقع آخر')}</button>
        <span>{t('On your own funnel and website pages, choose the button action "Talk to Us Now".', 'في صفحاتك هنا، اختر للزر الإجراء "تحدث معنا الآن".')}</span>
      </div>
      {open === 'qr' && <div className="sac-qr"><QrCodeSvg value={link} size={180} label={t('Call link as a QR code', 'رابط المكالمة كرمز QR')} /></div>}
      {open === 'code' && <div className="sdk-code"><code dir="ltr">{code}</code><button type="button" className="sac-secondary" onClick={() => void copy('code', code)}>{copied === 'code' ? <Check size={16} /> : <CopyIcon size={16} />}{copied === 'code' ? t('Copied', 'تم النسخ') : t('Copy code', 'نسخ الكود')}</button></div>}
    </section>
  );
}
