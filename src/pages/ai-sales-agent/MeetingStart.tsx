import { useEffect, useRef, useState } from 'react';
import { CalendarClock, Loader2, Video } from 'lucide-react';
import { browserStorage } from '../../utils/browserStorage';
import { BookingInPage } from './BookingFrame';
import { useCopy } from './copy';
import { askingFor, joinNote, JoinSwitches } from './JoinSwitches';
import { openMeeting, refusal, type MeetingInfo, type MeetingKey, type PublicDesk } from './liveApi';
import { privacyNote, RecordNotice } from './RecordQuestion';
import { refusalText, type VisitorCall } from './useVisitorCall';

const MEETING = 'gos.live.meeting', CHECK_MS = 60_000;

/** The key from the link in the email. The browser keeps it, so the page still knows the meeting after a reload. */
export function meetingKey(slug: string, value: string | null): MeetingKey | null {
  const [, id, secret] = /^([\w-]{1,150})\.([a-f0-9]{64})$/.exec(value ?? '') ?? [];
  if (id) { try { browserStorage.setItem(MEETING, JSON.stringify({ slug, id, secret })); } catch { /* The link in the email still works. */ } return { id, secret }; }
  try {
    const saved = JSON.parse(browserStorage.getItem(MEETING) ?? 'null') as (MeetingKey & { slug: string }) | null;
    return saved?.id && saved.slug === slug ? { id: saved.id, secret: saved.secret } : null;
  } catch { return null; }
}
const forgetMeeting = () => { try { browserStorage.removeItem(MEETING); } catch { /* Nothing was kept. */ } };

/** The booking page knows a visitor by a key that their browser made. On another device, the key from the email takes its place. */
function handKey(key: MeetingKey) {
  const name = `gos.booking.token.${key.id}`;
  try { if (!localStorage.getItem(name)) localStorage.setItem(name, key.secret); sessionStorage.setItem(name, key.secret); } catch { /* Then the page shows its calendar only. */ }
}

/** Follows the booked meeting behind this link. Undefined while it loads, null when there is none any more. */
export function useMeeting(slug: string, key: MeetingKey | null): [meeting: MeetingInfo | null | undefined, lookAgain: () => void] {
  const [info, setInfo] = useState<MeetingInfo | null | undefined>(key ? undefined : null);
  const [, draw] = useState(0), [asked, setAsked] = useState(0);
  useEffect(() => {
    if (!key) return;
    let current = true;
    const load = () => openMeeting(slug, key).then(answer => {
      if (!current) return;
      if (answer.state === 'over') forgetMeeting();
      setInfo(answer.state === 'over' ? null : answer);
    }).catch(error => { if (!current) return; if (refusal(error).reason === 'meeting') { forgetMeeting(); setInfo(null); } else setInfo(known => known ?? null); });
    void load();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, CHECK_MS);
    // The door opens on time, also when nobody touches the page.
    const tick = window.setInterval(() => draw(value => value + 1), 5_000);
    return () => { current = false; window.clearInterval(timer); window.clearInterval(tick); };
  }, [slug, key, asked]);
  return [info?.state === 'later' && Date.now() >= Date.parse(info.opensAt) ? { ...info, state: 'open' } : info, () => setAsked(count => count + 1)];
}

export function MeetingStart({ desk, info, meeting, call, canTalkNow, change, onChanged }: { desk: PublicDesk; info: MeetingInfo; meeting: MeetingKey; call: VisitorCall; canTalkNow: boolean; /** They pressed "move or cancel" in the email. */ change: boolean; onChanged: () => void }) {
  const { t, language } = useCopy(), [calendar, setCalendar] = useState<'' | 'change' | 'new'>(change && info.canChange ? 'change' : ''), place = useRef<HTMLDivElement>(null);
  useEffect(() => { if (calendar) place.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [calendar]);
  // A part of this page. What they change there shows at once in the lines above it.
  const sheet = calendar && <div className="slv-card slv-book" ref={place}>
    <header><span><b>{calendar === 'change' ? t('Move or cancel', 'غيّر الموعد أو ألغه') : t('Pick a time', 'اختر موعدًا')}</b></span><button type="button" className="sac-secondary" onClick={() => { setCalendar(''); onChanged(); }}>{t('Close', 'إغلاق')}</button></header>
    <BookingInPage key={calendar} slug={info.bookingPage} bookingId={calendar === 'change' ? (handKey(meeting), meeting.id) : undefined} onNews={({ step }) => { if (step === 'booked' || step === 'cancelled') onChanged(); }} />
  </div>;
  const locale = language === 'ar' ? 'ar-EG-u-nu-latn' : language === 'en' ? 'en-GB' : language, start = new Date(info.start);
  const day = start.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' }), hour = (at: Date) => at.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const again = info.bookingPage && <button type="button" className="sac-secondary" onClick={() => setCalendar('new')}><CalendarClock size={17} />{t('Pick another time', 'اختر موعدًا آخر')}</button>;
  if (info.state === 'cancelled') return <section className="slv-start"><span className="slv-state" data-state="away">{t('Meeting cancelled', 'تم إلغاء الموعد')}</span><h1>{t('This meeting was cancelled', 'تم إلغاء هذا الموعد')}</h1>{again}{sheet}</section>;
  const open = info.state === 'open', busy = call.stage === 'asking';
  return (
    <section className="slv-start">
      <span className="slv-state" data-state="free">{open ? t('Your meeting is open', 'غرفة الموعد مفتوحة') : t('Your meeting is booked', 'تم حجز موعدك')}</span>
      <h1>{open ? info.hostName ? t('{name} is expecting you', '{name} في انتظارك', { name: info.hostName }) : t('We are expecting you', 'نحن في انتظارك') : info.hostName ? t('Your meeting with {name}', 'موعدك مع {name}', { name: info.hostName }) : t('Your meeting with us', 'موعدك معنا')}</h1>
      <div className="slv-card slv-meeting">{info.service && <b><bdi>{info.service}</bdi></b>}<span><CalendarClock size={18} />{day}</span><strong><bdi>{hour(start)}</bdi> – <bdi>{hour(new Date(start.getTime() + info.duration * 60_000))}</bdi></strong></div>
      {open ? <>
        <JoinSwitches call={call} />
        <RecordNotice desk={desk} />
        <button type="button" className="slv-cta" disabled={busy} onClick={() => void call.start({ name: info.name })}>
          <b>{t('Join the meeting', 'ادخل الموعد')}</b><span>{busy ? <Loader2 size={17} className="sac-spin" /> : <Video size={17} />}{busy ? askingFor(call.devices, t) : t('Opens here, nothing to install', 'يفتح هنا، دون تثبيت أي شيء')}</span>
        </button>
        <p className="slv-small">{joinNote(call.devices, t)} {privacyNote(desk, t)}</p>
      </> : <p>{t('The room opens here at {time}. Keep this page or the email.', 'تفتح الغرفة هنا الساعة {time}. احتفظ بهذه الصفحة أو بالرسالة.', { time: hour(new Date(info.opensAt)) })}</p>}
      {call.refused && <p className="sac-error" role="alert">{refusalText(call.refused, t)}</p>}
      {!open && canTalkNow && <RecordNotice desk={desk} />}
      <div className="slv-meeting-more">
        {info.canChange && <button type="button" className="sac-secondary" onClick={() => setCalendar('change')}><CalendarClock size={17} />{t('Move or cancel', 'غيّر الموعد أو ألغه')}</button>}
        {!open && canTalkNow && <button type="button" className="sac-secondary" disabled={busy} onClick={() => void call.start({ name: info.name })}><Video size={17} />{t('Talk to someone now', 'تحدث مع شخص الآن')}</button>}
      </div>
      {sheet}
    </section>
  );
}
