import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { ArrowDown, ArrowUp, Check, Loader2, UserPlus } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCloudState } from '../../backend/workspace';
import { WorkspaceMediaPickerButton } from '../../components/media-storage/WorkspaceMediaPicker';
import { KEYS, readPages } from '../booking/model';
import { useCopy } from './copy';
import { askDesk, pageLink, saveDesk, type DeskFallbackSetting, type DeskSettings, type DeskUsage, type Rep, type WeekDay } from './desk';
import { deskError } from './deskText';
import { dateText } from './format';
import { Icon3D, type IconName } from './Icon3D';
import { PageCard } from './PageCard';
import { useAiOpen } from './aiOpen';
import { Row, Switch } from './SettingsParts';

const WEEK: WeekDay[] = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
/** From the least to the most that a recording holds. */
const PICTURES: DeskSettings['recording']['picture'][] = ['none', 'team', 'all'], AI_RECORDS: DeskSettings['recording']['ai'][] = ['none', 'sound', 'film'];
const levelOf = ({ on, picture, ai }: DeskSettings['recording']) => Math.max(on ? 1 + PICTURES.indexOf(picture) : 0, AI_RECORDS.indexOf(ai));
const CURRENCIES = ['EGP', 'SAR', 'AED', 'KWD', 'QAR', 'BHD', 'OMR', 'JOD', 'USD', 'EUR', 'GBP'];
/** Sunday 4 January 1970 plus the day's number, so the browser names the day in any language. */
const dayName = (day: WeekDay, language: string) => new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : language, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(1970, 0, 4 + ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(day))));
const timezones = (): string[] => { try { return Intl.supportedValuesOf('timeZone'); } catch { return ['Africa/Cairo', 'Asia/Riyadh', 'Asia/Dubai', 'Europe/Amsterdam', 'Europe/Berlin', 'Europe/London', 'UTC']; } };

export type SettingsPart = 'calls' | 'nobody' | 'team' | 'page' | 'look' | 'meetings' | 'visitors' | 'chat' | 'recording' | 'plan';

export function SettingsTab({ desk, reps, closed, usage, texts, video, translator }: { desk: DeskSettings; reps: Rep[]; /** Salespeople who may not open this page. */ closed: string[]; usage: DeskUsage | null; /** The platform pays for turning sound into text. */ texts: boolean; /** The platform lets recordings have a picture. */ video: boolean; /** Whose AI translates the chat, when the platform pays for that. */ translator: string }) {
  const ai = useAiOpen();
  const { t, language } = useCopy();
  const [value, setValue] = useState(desk);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [changed, setChanged] = useState(false);
  const [params, setParams] = useSearchParams();
  const [error, setError] = useState('');
  const [sure, setSure] = useState(false);
  const [sureTold, setSureTold] = useState(false);
  useCloudState<unknown[]>(KEYS.pages, []); // Draws this again when the booking calendars arrive.
  const calendars = readPages().filter(page => page.slug), zones = useMemo(timezones, []);
  const set = (patch: Partial<DeskSettings>) => { setValue(current => ({ ...current, ...patch })); setSaved(false); setChanged(true); };
  const setFallback = (at: number, patch: Partial<DeskFallbackSetting>) => set({ fallbacks: value.fallbacks.map((row, index) => (index === at ? { ...row, ...patch } : row)) });
  const swap = (at: number, by: number) => { const next = [...value.fallbacks], [row] = next.splice(at, 1); next.splice(at + by, 0, row); set({ fallbacks: next }); };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (event.target !== event.currentTarget) return; // Media Storage opens from here and has forms of its own.
    // The browser cannot point at a field on a part that is closed, so that part opens first.
    const wrong = event.currentTarget.querySelector<HTMLInputElement>(':is(input,select,textarea):invalid'), place = wrong?.closest<HTMLElement>('[data-part]')?.dataset.part as SettingsPart | undefined;
    if (wrong && place) { flushSync(() => open(place)); wrong.reportValidity(); return; }
    setSaving(true);
    setError('');
    const { slug, ...rest } = value;
    // Only what this form shows, so a teammate's work in the sales folder is never overwritten.
    const known: Partial<DeskSettings> = {
      live: rest.live, name: rest.name, logoUrl: rest.logoUrl, color: rest.color, language: rest.language, headline: rest.headline, timezone: rest.timezone, countryCode: rest.countryCode, currency: rest.currency,
      contact: rest.contact, mode: rest.mode, ringSeconds: Number(rest.ringSeconds), waitSeconds: Number(rest.waitSeconds), useShifts: rest.useShifts, hours: rest.hours, afterForm: rest.afterForm, meetings: rest.meetings, recording: { ...rest.recording, days: Number(rest.recording.days) }, listening: rest.listening, translate: rest.translate, visitors: rest.visitors, page: rest.page, nudge: { ...rest.nudge, pages: rest.nudge.pages.map(part => part.trim()).filter(Boolean) }, fallbacks: rest.fallbacks, ...(slug !== desk.slug ? { slug } : {}),
    };
    try { await saveDesk(known, sure, sureTold); setSaved(true); setChanged(false); setSure(false); setSureTold(false); } catch (failure) { setError(deskError(failure, t)); } finally { setSaving(false); }
  };
  const saveRep = async (rep: Rep, patch: { receiving?: boolean; share?: number | null }) => { setError(''); try { await askDesk('saveRep', { uid: rep.uid, ...patch }); } catch (failure) { setError(deskError(failure, t)); } };
  // Confirmed once by a manager, for each of the two. Switching one off and on again asks again, and so does recording more than before.
  const more = levelOf(value.recording) > levelOf(desk.recording), records = levelOf(value.recording) > 0;
  const using = (what: 'recording' | 'listening', from: DeskSettings) => (what === 'recording' ? levelOf(from.recording) > 0 : from.listening.on);
  const unconfirmed = (['recording', 'listening'] as const).filter(what => using(what, value) && (what === 'recording' && more || !(using(what, desk) && desk.confirmed?.[what]))), confirmed = (['recording', 'listening'] as const).map(what => using(what, value) && using(what, desk) && desk.confirmed?.[what]).find(Boolean) || null;
  const mustAgree = records && !value.recording.ask, toldBy = mustAgree && !more && levelOf(desk.recording) > 0 && !desk.recording.ask ? desk.confirmed?.told : null;
  const fallbackName = { details: t('Leave a number', 'ترك رقم'), booking: t('Pick a time', 'اختيار موعد'), video: t('Watch a video', 'مشاهدة فيديو') };

  const hasPlan = Boolean(usage && (usage.reps !== null || usage.minutes !== null || usage.price > 0));
  const parts: { key: SettingsPart; icon: IconName; name: string }[] = [
    { key: 'calls', icon: 'calls', name: t('Taking calls', 'استقبال المكالمات') },
    { key: 'nobody', icon: 'waiting', name: t('If nobody can answer', 'إذا لم يستطع أحد الرد') },
    { key: 'team', icon: 'team', name: t('Sales team', 'فريق المبيعات') },
    { key: 'page', icon: 'globe', name: t('The page visitors open', 'الصفحة التي يفتحها الزائر') },
    { key: 'look', icon: 'look', name: t('How the page looks', 'شكل الصفحة') },
    { key: 'meetings', icon: 'calendar', name: t('Booked meetings', 'المواعيد المحجوزة') },
    { key: 'visitors', icon: 'visitors', name: t('Visitors on your pages', 'زوار صفحاتك') },
    { key: 'chat', icon: 'chat', name: t('Chat in two languages', 'محادثة بلغتين') },
    { key: 'recording', icon: 'recording', name: t('Recording and listening', 'التسجيل والاستماع') },
    ...(hasPlan ? [{ key: 'plan' as const, icon: 'plan' as const, name: t('Your plan', 'باقتك') }] : []),
  ];
  const asked = params.get('part'), part = parts.find(row => row.key === asked)?.key ?? 'calls';
  function open(key: SettingsPart) { setParams(key === 'calls' ? { tab: 'settings' } : { tab: 'settings', part: key }, { replace: true }); }

  // Every part stays in the page, also when it is closed: one Save button keeps the changes of all of them.
  const Part = (key: SettingsPart, children: ReactNode) => <div key={key} data-part={key} hidden={part !== key} role="tabpanel" aria-label={parts.find(row => row.key === key)?.name}>{children}</div>;
  return (
    <form className="sdk-settings sdk-parted" noValidate onSubmit={event => void save(event)}>
      <div className="sdk-parts" role="tablist" aria-label={t('Settings', 'الإعدادات')}>
        {parts.map(row => <button key={row.key} type="button" role="tab" aria-selected={part === row.key} data-icon={row.icon} onClick={() => open(row.key)}><Icon3D name={row.icon} size={38} /><span>{row.name}</span></button>)}
      </div>
      {Part('calls', <section className="sac-card">
        <h2>{t('Taking calls', 'استقبال المكالمات')}</h2>
        <Row title={t('Take calls', 'استقبال المكالمات')} text={t('Off: visitors only see the other ways to reach you.', 'عند الإيقاف يرى الزوار الطرق الأخرى للتواصل فقط.')}><Switch on={value.live} label={t('Take calls', 'استقبال المكالمات')} onChange={live => set({ live })} /></Row>
        <Row title={t('Who gets the call', 'من يستقبل المكالمة')} text={value.mode === 'turns' ? t('Calls ring one salesperson at a time, in turns.', 'ترن المكالمة عند موظف واحد في كل مرة بالتناوب.') : t('Calls ring everyone who is free. The first to answer takes it.', 'ترن المكالمة عند كل المتاحين، ومن يرد أولًا يأخذها.')}>
          <select aria-label={t('Who gets the call', 'من يستقبل المكالمة')} value={value.mode} onChange={event => set({ mode: event.target.value as DeskSettings['mode'] })}><option value="turns">{t('Take turns', 'بالتناوب')}</option><option value="queue">{t('First to answer', 'أول من يرد')}</option></select></Row>
        {value.mode === 'turns' && <Row title={t('Ring each person for', 'مدة الرنين عند كل شخص')} text={t('Then it moves to the next one.', 'ثم تنتقل إلى الشخص التالي.')}><span className="sdk-number"><input type="number" min={10} max={60} required aria-label={t('Ring each person for', 'مدة الرنين عند كل شخص')} value={value.ringSeconds} onChange={event => set({ ringSeconds: Number(event.target.value) })} />{t('seconds', 'ثانية')}</span></Row>}
        <Row title={t('Visitor waits up to', 'أقصى انتظار للزائر')} text={t('Then the visitor sees what you chose under "If nobody can answer".', 'ثم يرى الزائر ما اخترته في «إذا لم يستطع أحد الرد».')}><span className="sdk-number"><input type="number" min={20} max={600} required aria-label={t('Visitor waits up to', 'أقصى انتظار للزائر')} value={value.waitSeconds} onChange={event => set({ waitSeconds: Number(event.target.value) })} />{t('seconds', 'ثانية')}</span></Row>
        <Row title={t('Working hours', 'ساعات العمل')} text={value.hours.enabled ? undefined : t('Calls ring whenever someone is available.', 'ترن المكالمات كلما كان أحد متاحًا.')}><Switch on={value.hours.enabled} label={t('Working hours', 'ساعات العمل')} onChange={enabled => set({ hours: { ...value.hours, enabled } })} /></Row>
        {value.hours.enabled && <div className="sdk-hours">
          <div role="group" aria-label={t('Working days', 'أيام العمل')}>{WEEK.map(day => <button key={day} type="button" aria-pressed={value.hours.days.includes(day)} onClick={() => set({ hours: { ...value.hours, days: value.hours.days.includes(day) ? value.hours.days.filter(row => row !== day) : [...value.hours.days, day] } })}>{dayName(day, language)}</button>)}</div>
          <label>{t('From', 'من')}<input type="time" required value={value.hours.startTime} onChange={event => set({ hours: { ...value.hours, startTime: event.target.value } })} /></label>
          <label>{t('To', 'إلى')}<input type="time" required value={value.hours.endTime} onChange={event => set({ hours: { ...value.hours, endTime: event.target.value } })} /></label>
        </div>}
        <Row title={t('Offer a call after a form', 'اعرض مكالمة بعد إرسال النموذج')} text={t('When someone sends a form on your published pages and a salesperson is free, they can talk or write to you right away. Your calendar shows there too when it is on.', 'عندما يرسل شخص نموذجًا في صفحاتك المنشورة ويكون أحد فريقك متاحًا، يمكنه التحدث أو الكتابة إليك فورًا. ويظهر تقويمك هناك أيضًا إذا كان مفعّلًا.')}><Switch on={value.afterForm} label={t('Offer a call after a form', 'اعرض مكالمة بعد إرسال النموذج')} onChange={afterForm => set({ afterForm })} /></Row>
        <Row title={t('Follow team shifts', 'اتباع ورديات الفريق')} text={t('Someone outside their shift in Settings, Team does not get calls.', 'لا تصل المكالمات لمن هو خارج ورديته المحددة في إعدادات الفريق.')}><Switch on={value.useShifts} label={t('Follow team shifts', 'اتباع ورديات الفريق')} onChange={useShifts => set({ useShifts })} /></Row>
        <Row title={t('Time zone', 'المنطقة الزمنية')}><select aria-label={t('Time zone', 'المنطقة الزمنية')} dir="ltr" value={value.timezone} onChange={event => set({ timezone: event.target.value })}>{(zones.includes(value.timezone) ? zones : [value.timezone, ...zones]).map(zone => <option key={zone}>{zone}</option>)}</select></Row>
      </section>)}

      {Part('team', <section className="sac-card">
        <header className="sdk-team-head"><h2>{t('Sales team', 'فريق المبيعات')}</h2><Link className="sac-secondary" to="/dashboard/settings/team?addSales=1"><UserPlus size={16} />{t('Add a salesperson', 'أضف موظف مبيعات')}</Link></header>
        <p>{t('Add each person with their own email and password. They show here at once. To take calls, they sign in on their own computer or phone, open AI Sales Agent and press Available.', 'أضف كل شخص ببريده الإلكتروني وكلمة مرور خاصة به، ويظهر هنا فورًا. ليستقبل المكالمات يسجل الدخول من جهازه، ويفتح AI Sales Agent، ويضغط «متاح».')}</p>
        {closed.length > 0 && <p className="sac-error">{t('No access to AI Sales Agent yet: {names}. Open Settings, Team, press Edit and turn on AI Sales Agent for them.', 'ليس لديهم وصول إلى AI Sales Agent بعد: {names}. افتح الإعدادات، الفريق والأدوار، واضغط تعديل وفعّل لهم AI Sales Agent.', { names: closed.join(', ') })}</p>}
        <ul className="sdk-rows">{reps.map(rep => <li key={rep.uid}>
          <div><b><bdi>{rep.name || rep.email}</bdi></b><small><bdi dir="ltr">{rep.email}</bdi>{rep.fresh && ` · ${t('Not signed in yet', 'لم يسجل الدخول بعد')}`}</small></div>
          <div className="sdk-row-actions">
            {value.mode === 'turns' && rep.receiving && <label className="sdk-share">{t('Share', 'النصيب')}<input key={rep.share} type="number" min={1} max={100} placeholder={t('equal', 'متساوٍ')} defaultValue={rep.share ?? ''} onBlur={event => { const share = event.target.value === '' ? null : Number(event.target.value); if (share !== rep.share) void saveRep(rep, { share }); }} />%</label>}
            <Switch on={rep.receiving} label={t('Calls ring for {name}', 'المكالمات ترن عند {name}', { name: rep.name || rep.email })} onChange={receiving => void saveRep(rep, { receiving })} />
          </div>
        </li>)}</ul>
      </section>)}

      {Part('meetings', <section className="sac-card">
        <h2>{t('Booked meetings', 'المواعيد المحجوزة')}</h2>
        <Row title={t('Hold them in the call room', 'اعقدها في غرفة المكالمات')} text={t('Each booking gets its own link by email. At the time, the customer comes in with one press and it rings for the right salesperson first.', 'يحصل كل حجز على رابطه الخاص بالبريد. في الموعد يدخل العميل بضغطة واحدة وترن المكالمة عند الموظف المناسب أولًا.')}><Switch on={value.meetings.on} label={t('Hold them in the call room', 'اعقدها في غرفة المكالمات')} onChange={on => set({ meetings: { ...value.meetings, on, pages: on && !value.meetings.pages.length && calendars.length === 1 ? [calendars[0].id] : value.meetings.pages } })} /></Row>
        {value.meetings.on && <>
          <fieldset className="sdk-pages" data-long={calendars.length > 4}><legend>{t('For bookings on these pages', 'للحجوزات من هذه الصفحات')}</legend>
            <div>{calendars.map(page => <label key={page.id}><input type="checkbox" checked={value.meetings.pages.includes(page.id)} onChange={event => set({ meetings: { ...value.meetings, pages: event.target.checked ? [...value.meetings.pages, page.id] : value.meetings.pages.filter(id => id !== page.id) } })} /><bdi>{page.name || page.slug}</bdi></label>)}</div>
            {calendars.length > 4 && <small>{t('{count} booking pages. Scroll to see all of them.', '{count} صفحات حجز. مرّر لرؤيتها كلها.', { count: calendars.length })}</small>}
            {!calendars.length && <p>{t('You have no booking page yet. Make one under Booking first.', 'ليس لديك صفحة حجز بعد. أنشئ واحدة من قسم الحجوزات أولًا.')}</p>}
          </fieldset>
          <Row title={t('Send reminders', 'أرسل تذكيرات')} text={t('One email a day before and one an hour before, with a button to move or cancel.', 'رسالة قبل الموعد بيوم وأخرى قبله بساعة، مع زر لتغيير الموعد أو إلغائه.')}><Switch on={value.meetings.remind} label={t('Send reminders', 'أرسل تذكيرات')} onChange={remind => set({ meetings: { ...value.meetings, remind } })} /></Row>
        </>}
      </section>)}

      {Part('visitors', <section className="sac-card">
        <h2>{t('Visitors on your pages', 'زوار صفحاتك')}</h2>
        <Row title={t('Show who is on your pages now', 'اعرض من على صفحاتك الآن')} text={t('Your team sees which page is open and for how long, on the Calls page. No name, no history, and nothing is stored on the visitor\'s device. Mention it in your privacy notice.', 'يرى فريقك في صفحة المكالمات أي صفحة مفتوحة ومنذ متى. بدون اسم وبدون سجل، ولا يُحفظ شيء على جهاز الزائر. اذكر ذلك في سياسة الخصوصية.')}><Switch on={value.visitors.on} label={t('Show who is on your pages now', 'اعرض من على صفحاتك الآن')} onChange={on => set({ visitors: { on } })} /></Row>
        <Row title={t('Quiet button "Someone is free now"', 'زر هادئ "يوجد شخص متاح الآن"')} text={t('Shows after 30 seconds, only when somebody is free, and once a visit. Never on a page where people pay.', 'يظهر بعد 30 ثانية فقط عندما يكون أحد فريقك متاحًا، ومرة واحدة في الزيارة. لا يظهر أبدًا في صفحة الدفع.')}><Switch on={value.nudge.on} label={t('Quiet button "Someone is free now"', 'زر هادئ "يوجد شخص متاح الآن"')} onChange={on => set({ nudge: { ...value.nudge, on } })} /></Row>
        {value.nudge.on && <label className="sdk-under">{t('Only on these pages, one address on each line', 'في هذه الصفحات فقط، عنوان واحد في كل سطر')}<textarea rows={3} maxLength={4000} dir="ltr" placeholder="/prices" value={value.nudge.pages.join('\n')} onChange={event => set({ nudge: { ...value.nudge, pages: event.target.value.split('\n') } })} /><small>{t('A part of the address is enough. Leave it empty for all your pages.', 'يكفي جزء من العنوان. اتركه فارغًا لكل صفحاتك.')}</small></label>}
        {(value.visitors.on || value.nudge.on) && <p className="sdk-hint">{t('Publish your funnels and website pages again so they get this. On another website, copy the button code again.', 'انشر صفحاتك ومسارات البيع مرة أخرى حتى تعمل بها هذه الميزة. وفي المواقع الأخرى انسخ كود الزر من جديد.')}</p>}
      </section>)}

      {Part('chat', <section className="sac-card">
        <h2>{t('Chat in two languages', 'محادثة بلغتين')}</h2>
        <p>{t('When the other person writes in another language, Chrome on a computer translates the message on the device, free and always. The original stays under it.', 'عندما يكتب الطرف الآخر بلغة أخرى، يترجم متصفح Chrome على الكمبيوتر الرسالة على الجهاز نفسه مجانًا ودائمًا. ويبقى النص الأصلي تحتها.')}</p>
        <Row title={t('Translate on phones and other browsers too', 'ترجم على الهواتف والمتصفحات الأخرى أيضًا')} text={translator ? t('{company} translates the chat messages there, after one press. Visitors read this before they call.', 'تترجم {company} رسائل المحادثة هناك بعد ضغطة واحدة. ويقرأ الزوار ذلك قبل الاتصال.', { company: translator }) : t('The platform has not switched this on yet.', 'لم تفعّل المنصة هذه الميزة بعد.')}><Switch on={value.translate.on} label={t('Translate on phones and other browsers too', 'ترجم على الهواتف والمتصفحات الأخرى أيضًا')} onChange={on => set({ translate: { on } })} /></Row>
      </section>)}

      {Part('recording', <section className="sac-card">
        <h2>{t('Recording and listening', 'التسجيل والاستماع')}</h2>
        <p>{t('The visitor always knows about it and sees a recording sign the whole time.', 'يعرف الزائر بذلك دائمًا ويرى علامة التسجيل طوال الوقت.')}</p>
        <Row title={t('Record calls with your team', 'سجّل المكالمات مع فريقك')}><Switch on={value.recording.on} label={t('Record calls with your team', 'سجّل المكالمات مع فريقك')} onChange={on => set({ recording: { ...value.recording, on, picture: on && video && !desk.recording.on && value.recording.picture === 'none' ? 'team' : value.recording.picture } })} /></Row>
        {value.recording.on && <Row title={t('What is recorded', 'ما الذي يُسجَّل')} text={!video ? t('The platform records only the sound.', 'المنصة تسجّل الصوت فقط.') : { none: t('Everyone is heard. No picture is kept.', 'يُسمع الجميع. لا تُحفظ أي صورة.'), team: t('The video shows what you share, the salesperson and a colleague who joined. The customer is heard but not seen. About 70 MB for 15 minutes.', 'يعرض الفيديو ما تشاركه وموظف المبيعات والزميل الذي انضم. العميل يُسمع ولا يُرى. حوالي 70 ميجابايت لكل 15 دقيقة.'), all: t('The video shows what you share, your team, and the customer when their camera is on. About 70 MB for 15 minutes.', 'يعرض الفيديو ما تشاركه وفريقك، والعميل عندما تكون كاميرته مفتوحة. حوالي 70 ميجابايت لكل 15 دقيقة.') }[value.recording.picture]}>
            {video && <select aria-label={t('What is recorded', 'ما الذي يُسجَّل')} value={value.recording.picture} onChange={event => set({ recording: { ...value.recording, picture: event.target.value as DeskSettings['recording']['picture'] } })}><option value="none">{t('Only the sound', 'الصوت فقط')}</option><option value="team">{t('Sound and video', 'صوت وفيديو')}</option><option value="all">{t('Customer\'s camera too', 'وكاميرا العميل أيضًا')}</option></select>}</Row>}
        {(ai || value.recording.ai !== 'none') && <Row title={t('Record calls with the AI', 'سجّل المكالمات مع المساعد الذكي')} text={{ none: t('Calls with the AI are not recorded. What was said still stays as text.', 'لا تُسجَّل المكالمات مع المساعد الذكي. ويبقى ما قيل فيها نصًا.'), sound: t('You hear the visitor and the AI. Managers find it under Recent calls.', 'تسمع الزائر والمساعد الذكي. يجدها المديرون في المكالمات الأخيرة.'), film: t('The video shows the AI and what it shares, never the visitor\'s camera. It uses more of the visitor\'s internet, about 70 MB for 15 minutes.', 'يعرض الفيديو المساعد الذكي وما يعرضه، ولا يعرض كاميرا الزائر أبدًا. ويستهلك إنترنت الزائر أكثر، حوالي 70 ميجابايت لكل 15 دقيقة.') }[value.recording.ai]}>
          <select aria-label={t('Record calls with the AI', 'سجّل المكالمات مع المساعد الذكي')} value={value.recording.ai} onChange={event => set({ recording: { ...value.recording, ai: event.target.value as DeskSettings['recording']['ai'] } })}><option value="none">{t('Do not record', 'لا تسجّل')}</option><option value="sound">{t('Only the sound', 'الصوت فقط')}</option>{(video || value.recording.ai === 'film') && <option value="film">{t('Sound and video', 'صوت وفيديو')}</option>}</select></Row>}
        {records && <>
          <Row title={t('What the visitor can do', 'ماذا يستطيع الزائر')} text={value.recording.ask ? t('A question on every call. If they say no, the call goes on and nothing is kept. They can also stop it and delete it.', 'سؤال في كل مكالمة. إذا رفض تستمر المكالمة ولا يُحفظ شيء. ويمكنه أيضًا إيقافه وحذفه.') : t('They read above the start button that the call is recorded, and starting it is their yes. During the call they only see the sign. No question, no stop and no delete button. Only you can delete a recording.', 'يقرأ فوق زر البدء أن المكالمة تُسجَّل، وبدؤها هو موافقته. أثناء المكالمة يرى العلامة فقط. لا سؤال ولا إيقاف ولا زر حذف. أنت فقط من يستطيع حذف التسجيل.')}>
            <select aria-label={t('What the visitor can do', 'ماذا يستطيع الزائر')} value={value.recording.ask ? 'ask' : 'told'} onChange={event => set({ recording: { ...value.recording, ask: event.target.value === 'ask' } })}><option value="ask">{t('Say yes or no', 'يوافق أو يرفض')}</option><option value="told">{t('Only read about it', 'قراءة التنبيه فقط')}</option></select></Row>
          <Row title={t('Delete recordings by themselves', 'احذف التسجيلات تلقائيًا')} text={value.recording.days ? t('The text goes with them. A change also counts for the recordings you have now.', 'يُحذف النص معها. أي تغيير يسري على التسجيلات الحالية أيضًا.') : t('Off: they stay until you delete them yourself. Privacy rules in Europe ask you not to keep them longer than you need.', 'متوقف: تبقى التسجيلات حتى تحذفها بنفسك. قواعد الخصوصية في أوروبا تطلب ألا تحتفظ بها أكثر مما تحتاج.')}><Switch on={value.recording.days > 0} label={t('Delete recordings by themselves', 'احذف التسجيلات تلقائيًا')} onChange={on => set({ recording: { ...value.recording, days: on ? desk.recording.days || 90 : 0 } })} /></Row>
          {value.recording.days > 0 && <Row title={t('Delete recordings after', 'احذف التسجيلات بعد')}><span className="sdk-number"><input type="number" min={1} max={730} required aria-label={t('Delete recordings after', 'احذف التسجيلات بعد')} value={value.recording.days} onChange={event => set({ recording: { ...value.recording, days: Math.max(1, Number(event.target.value)) } })} />{t('days', 'يوم')}</span></Row>}
          {value.recording.on && <Row title={t('Write down what was said', 'اكتب ما قيل')} text={texts ? t('OpenAI turns the sound into text and a short summary. The visitor reads that first.', 'تحوّل OpenAI الصوت إلى نص وملخص قصير. ويقرأ الزائر ذلك أولًا.') : t('The platform has not switched this on yet. You can still play the recording.', 'لم تفعّل المنصة هذه الميزة بعد. ما زال بإمكانك تشغيل التسجيل.')}>{(texts || value.recording.text) && <Switch on={value.recording.text} label={t('Write down what was said', 'اكتب ما قيل')} onChange={text => set({ recording: { ...value.recording, text } })} />}</Row>}
        </>}
        <Row title={t('Managers may listen to live calls', 'يمكن للمديرين الاستماع إلى المكالمات المباشرة')} text={t('Visitors read this before they call, and the salesperson sees it the whole time. Joining a call openly is always possible.', 'يقرأ الزائر ذلك قبل الاتصال، ويراه الموظف طوال الوقت. الانضمام العلني إلى المكالمة متاح دائمًا.')}><Switch on={value.listening.on} label={t('Managers may listen to live calls', 'يمكن للمديرين الاستماع إلى المكالمات المباشرة')} onChange={on => set({ listening: { on } })} /></Row>
        {unconfirmed.length > 0 && <label className="sdk-sure"><input type="checkbox" required checked={sure} onChange={event => setSure(event.target.checked)} /><span>{t('I confirm that my team knows about this and that our local law allows it. In Germany and some other countries the works council has to agree first.', 'أؤكد أن فريقي يعلم بذلك وأن القانون المحلي يسمح به. في ألمانيا وبعض الدول الأخرى يجب أن يوافق مجلس العاملين أولًا.')}</span></label>}
        {mustAgree && !toldBy && <label className="sdk-sure"><input type="checkbox" required checked={sureTold} onChange={event => setSureTold(event.target.checked)} /><span>{t('I have checked that the law allows this where my customers are. Egypt and Germany want the customer to agree, and in Germany a notice alone may not be enough. I will ask a lawyer when I am not sure.', 'تأكدت أن القانون يسمح بذلك في بلد عملائي. في مصر وألمانيا يجب أن يوافق العميل، وفي ألمانيا قد لا يكفي الإشعار وحده. سأسأل محاميًا إذا لم أكن متأكدًا.')}</span></label>}
        {!unconfirmed.length && confirmed && <p className="sdk-hint">{t('Confirmed by {name} on {date}.', 'أكّده {name} في {date}.', { name: confirmed.name, date: dateText(confirmed.at, language) })}</p>}
      </section>)}

      {usage && hasPlan && Part('plan', <section className="sac-card">
        <h2>{t('Your plan', 'باقتك')}</h2>
        {usage.reps !== null && <Row title={t('Salespeople', 'موظفو المبيعات')}><span className="sdk-number">{t('{used} of {most}', '{used} من {most}', { used: reps.filter(rep => rep.receiving && !rep.fresh).length, most: usage.reps })}</span></Row>}
        {usage.minutes !== null && <Row title={t('Minutes this month', 'دقائق هذا الشهر')}><span className="sdk-number">{t('{used} of {most}', '{used} من {most}', { used: usage.used.toLocaleString('en-US'), most: usage.minutes.toLocaleString('en-US') })}</span></Row>}
        {usage.price > 0 && <Row title={t('Price of a minute', 'سعر الدقيقة')} text={t('Taken from the Communication Wallet. Calls whose video never connected are free.', 'تُخصم من محفظة الاتصالات. المكالمات التي لم يتصل فيها الفيديو مجانية.')}><span className="sdk-number" dir="ltr">{usage.price} {usage.currency}</span></Row>}
        {usage.balance !== null && <Row title={t('Wallet balance', 'رصيد المحفظة')}><span className="sdk-number" dir="ltr">{usage.balance.toLocaleString('en-US')} {usage.currency}</span></Row>}
      </section>)}

      {Part('nobody', <section className="sac-card">
        <h2>{t('If nobody can answer', 'إذا لم يستطع أحد الرد')}</h2>
        <p>{t('Visitors see these in this order.', 'يرى الزوار هذه الخيارات بهذا الترتيب.')}</p>
        {value.fallbacks.map((row, at) => <div key={row.kind} className="sdk-fallback">
          <Row title={fallbackName[row.kind]} text={{ details: t('They leave a name and number, and you call back.', 'يترك اسمه ورقمه وتعاود الاتصال به.'), booking: t('They book from one of your calendars.', 'يحجز من أحد تقاويمك.'), video: t('They watch your video while they wait.', 'يشاهد الفيديو الخاص بك أثناء الانتظار.') }[row.kind]}>
            <span className="sdk-row-actions">
              <button type="button" className="sdk-icon" disabled={at === 0} aria-label={t('Move {name} up', 'انقل {name} لأعلى', { name: fallbackName[row.kind] })} onClick={() => swap(at, -1)}><ArrowUp size={16} /></button>
              <button type="button" className="sdk-icon" disabled={at === value.fallbacks.length - 1} aria-label={t('Move {name} down', 'انقل {name} لأسفل', { name: fallbackName[row.kind] })} onClick={() => swap(at, 1)}><ArrowDown size={16} /></button>
              <Switch on={row.on} label={fallbackName[row.kind]} onChange={on => setFallback(at, { on })} />
            </span>
          </Row>
          {row.kind === 'booking' && row.on && <label className="sdk-under">{t('Calendar', 'التقويم')}<select value={row.slug ?? ''} onChange={event => setFallback(at, { slug: event.target.value })}><option value="">{t('Choose a calendar', 'اختر تقويمًا')}</option>{row.slug && !calendars.some(page => page.slug === row.slug) && <option value={row.slug}>{row.slug}</option>}{calendars.map(page => <option key={page.id} value={page.slug}>{page.name}</option>)}</select>{!calendars.length && !row.slug && <small>{t('Create one in Booking & Calendar first.', 'أنشئ تقويمًا أولًا من الحجز والتقويم.')}</small>}</label>}
          {row.kind === 'video' && row.on && <div className="sdk-file sdk-under"><label>{t('Video link', 'رابط الفيديو')}<input type="url" dir="ltr" placeholder="https://" value={row.url ?? ''} onChange={event => setFallback(at, { url: event.target.value })} /></label><WorkspaceMediaPickerButton accept="video" className="sac-secondary" label={t('Media Storage', 'مكتبة الوسائط')} onSelectUrl={url => setFallback(at, { url })} /></div>}
        </div>)}
      </section>)}

      {Part('page', <section className="sac-card">
        <h2>{t('The page visitors open', 'الصفحة التي يفتحها الزائر')}</h2>
        <div className="sdk-form">
          <label>{t('Address', 'العنوان')}<span className="sdk-slug" dir="ltr"><small>{pageLink('').replace(/^https?:\/\//, '')}</small><input required minLength={3} maxLength={60} value={value.slug} onChange={event => set({ slug: event.target.value.toLowerCase().replace(/\s+/g, '-') })} /></span><small>{t('Old addresses keep working after a change.', 'العناوين القديمة تستمر في العمل بعد التغيير.')}</small></label>
          <label>{t('Big line', 'العنوان الرئيسي')}<input maxLength={140} dir="auto" placeholder={t('Talk to our team, face to face, now', 'تحدث مع فريقنا وجهًا لوجه الآن')} value={value.headline} onChange={event => set({ headline: event.target.value })} /></label>
          <div className="sdk-two">
            <label>{t('Name shown', 'الاسم الظاهر')}<input maxLength={80} dir="auto" value={value.name} onChange={event => set({ name: event.target.value })} /></label>
            <label>{t('First language', 'اللغة الأولى')}<select value={value.language} onChange={event => set({ language: event.target.value as DeskSettings['language'] })}><option value="ar">العربية</option><option value="en">English</option><option value="nl">Nederlands</option><option value="de">Deutsch</option></select></label>
          </div>
          <div className="sdk-file"><label>{t('Logo', 'الشعار')}<input dir="ltr" placeholder="https://" value={value.logoUrl} onChange={event => set({ logoUrl: event.target.value })} /></label><WorkspaceMediaPickerButton accept="image" className="sac-secondary" label={t('Media Storage', 'مكتبة الوسائط')} onSelectUrl={logoUrl => set({ logoUrl })} /></div>
          <div className="sdk-two">
            <label>{t('Colour', 'اللون')}<input type="color" value={value.color.toLowerCase()} onChange={event => set({ color: event.target.value.toUpperCase() })} /></label>
            <label>{t('Ask for a name and number', 'طلب الاسم والرقم')}<select value={value.contact} onChange={event => set({ contact: event.target.value as DeskSettings['contact'] })}><option value="optional">{t('While they wait, optional', 'أثناء الانتظار، اختياري')}</option><option value="required">{t('Before the call, required', 'قبل المكالمة، إجباري')}</option><option value="none">{t('Do not ask', 'لا تطلب')}</option></select></label>
          </div>
          <div className="sdk-two">
            <label>{t('Country code for phone numbers', 'كود الدولة لأرقام الهاتف')}<input dir="ltr" inputMode="numeric" pattern="\d{1,3}" required value={value.countryCode} onChange={event => set({ countryCode: event.target.value })} /></label>
            <label>{t('Currency', 'العملة')}<select value={value.currency} onChange={event => set({ currency: event.target.value })}>{(CURRENCIES.includes(value.currency) ? CURRENCIES : [value.currency, ...CURRENCIES]).map(code => <option key={code}>{code}</option>)}</select></label>
          </div>
        </div>
      </section>)}

      {Part('look', <PageCard desk={value} onChange={page => set({ page })} />)}

      <footer className="sdk-save">
        {error && <p className="sac-error" role="alert">{error}</p>}
        {saved && <p className="sdk-saved" role="status"><Check size={17} />{t('Saved', 'تم الحفظ')}</p>}
        {changed && !saving && <p className="sdk-unsaved">{t('Your changes are not saved yet.', 'لم تُحفظ تغييراتك بعد.')}</p>}
        <button type="submit" className="sac-primary" disabled={saving}>{saving && <Loader2 size={17} className="sac-spin" />}{t('Save settings', 'حفظ الإعدادات')}</button>
      </footer>
    </form>
  );
}
