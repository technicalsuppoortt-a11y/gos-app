import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Check, Loader2 } from 'lucide-react';
import { useCloudState } from '../../backend/workspace';
import { WorkspaceMediaPickerButton } from '../../components/media-storage/WorkspaceMediaPicker';
import { KEYS, readPages } from '../booking/model';
import { useCopy } from './copy';
import { askDesk, pageLink, saveDesk, type DeskFallbackSetting, type DeskSettings, type DeskUsage, type Rep, type WeekDay } from './desk';
import { deskError } from './deskText';

const WEEK: WeekDay[] = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const CURRENCIES = ['EGP', 'SAR', 'AED', 'KWD', 'QAR', 'BHD', 'OMR', 'JOD', 'USD', 'EUR', 'GBP'];
/** Sunday 4 January 1970 plus the day's number, so the browser names the day in any language. */
const dayName = (day: WeekDay, language: string) => new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : language, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(1970, 0, 4 + ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(day))));
const timezones = (): string[] => { try { return Intl.supportedValuesOf('timeZone'); } catch { return ['Africa/Cairo', 'Asia/Riyadh', 'Asia/Dubai', 'Europe/Amsterdam', 'Europe/Berlin', 'Europe/London', 'UTC']; } };

export function Row({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return <div className="sdk-setting"><div><b>{title}</b>{text && <small>{text}</small>}</div>{children}</div>;
}
export function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="sdk-switch" onClick={() => onChange(!on)}><i /></button>;
}

export function SettingsTab({ desk, reps, usage }: { desk: DeskSettings; reps: Rep[]; usage: DeskUsage | null }) {
  const { t, language } = useCopy();
  const [value, setValue] = useState(desk);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  useCloudState<unknown[]>(KEYS.pages, []); // Draws this again when the booking calendars arrive.
  const calendars = readPages().filter(page => page.slug), zones = useMemo(timezones, []);
  const set = (patch: Partial<DeskSettings>) => { setValue(current => ({ ...current, ...patch })); setSaved(false); };
  const setFallback = (at: number, patch: Partial<DeskFallbackSetting>) => set({ fallbacks: value.fallbacks.map((row, index) => (index === at ? { ...row, ...patch } : row)) });
  const swap = (at: number, by: number) => { const next = [...value.fallbacks], [row] = next.splice(at, 1); next.splice(at + by, 0, row); set({ fallbacks: next }); };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    const { slug, ...rest } = value;
    // Only what this form shows, so a teammate's work in the sales folder is never overwritten.
    const known: Partial<DeskSettings> = {
      live: rest.live, name: rest.name, logoUrl: rest.logoUrl, color: rest.color, language: rest.language, headline: rest.headline, timezone: rest.timezone, countryCode: rest.countryCode, currency: rest.currency,
      contact: rest.contact, mode: rest.mode, ringSeconds: Number(rest.ringSeconds), waitSeconds: Number(rest.waitSeconds), useShifts: rest.useShifts, hours: rest.hours, fallbacks: rest.fallbacks, ...(slug !== desk.slug ? { slug } : {}),
    };
    try { await saveDesk(known); setSaved(true); } catch (failure) { setError(deskError(failure, t)); } finally { setSaving(false); }
  };
  const saveRep = async (rep: Rep, patch: { receiving?: boolean; share?: number | null }) => { setError(''); try { await askDesk('saveRep', { uid: rep.uid, ...patch }); } catch (failure) { setError(deskError(failure, t)); } };
  const fallbackName = { details: t('Leave a number', 'ترك رقم'), booking: t('Pick a time', 'اختيار موعد'), video: t('Watch a video', 'مشاهدة فيديو') };

  return (
    <form className="sdk-settings" onSubmit={event => void save(event)}>
      <div>
      <section className="sac-card">
        <h2>{t('Taking calls', 'استقبال المكالمات')}</h2>
        <Row title={t('Take calls', 'استقبال المكالمات')} text={t('Off: visitors only see the other ways to reach you.', 'عند الإيقاف يرى الزوار الطرق الأخرى للتواصل فقط.')}><Switch on={value.live} label={t('Take calls', 'استقبال المكالمات')} onChange={live => set({ live })} /></Row>
        <Row title={t('Who gets the call', 'من يستقبل المكالمة')} text={value.mode === 'turns' ? t('Calls ring one salesperson at a time, in turns.', 'ترن المكالمة عند موظف واحد في كل مرة بالتناوب.') : t('Calls ring everyone who is free. The first to answer takes it.', 'ترن المكالمة عند كل المتاحين، ومن يرد أولًا يأخذها.')}>
          <select aria-label={t('Who gets the call', 'من يستقبل المكالمة')} value={value.mode} onChange={event => set({ mode: event.target.value as DeskSettings['mode'] })}><option value="turns">{t('Take turns', 'بالتناوب')}</option><option value="queue">{t('First to answer', 'أول من يرد')}</option></select></Row>
        {value.mode === 'turns' && <Row title={t('Ring each person for', 'مدة الرنين عند كل شخص')} text={t('Then it moves to the next one.', 'ثم تنتقل إلى الشخص التالي.')}><span className="sdk-number"><input type="number" min={10} max={60} required aria-label={t('Ring each person for', 'مدة الرنين عند كل شخص')} value={value.ringSeconds} onChange={event => set({ ringSeconds: Number(event.target.value) })} />{t('seconds', 'ثانية')}</span></Row>}
        <Row title={t('Visitor waits up to', 'أقصى انتظار للزائر')} text={t('Then the visitor sees the options below.', 'ثم يرى الزائر الخيارات التالية.')}><span className="sdk-number"><input type="number" min={20} max={600} required aria-label={t('Visitor waits up to', 'أقصى انتظار للزائر')} value={value.waitSeconds} onChange={event => set({ waitSeconds: Number(event.target.value) })} />{t('seconds', 'ثانية')}</span></Row>
        <Row title={t('Working hours', 'ساعات العمل')} text={value.hours.enabled ? undefined : t('Calls ring whenever someone is available.', 'ترن المكالمات كلما كان أحد متاحًا.')}><Switch on={value.hours.enabled} label={t('Working hours', 'ساعات العمل')} onChange={enabled => set({ hours: { ...value.hours, enabled } })} /></Row>
        {value.hours.enabled && <div className="sdk-hours">
          <div role="group" aria-label={t('Working days', 'أيام العمل')}>{WEEK.map(day => <button key={day} type="button" aria-pressed={value.hours.days.includes(day)} onClick={() => set({ hours: { ...value.hours, days: value.hours.days.includes(day) ? value.hours.days.filter(row => row !== day) : [...value.hours.days, day] } })}>{dayName(day, language)}</button>)}</div>
          <label>{t('From', 'من')}<input type="time" required value={value.hours.startTime} onChange={event => set({ hours: { ...value.hours, startTime: event.target.value } })} /></label>
          <label>{t('To', 'إلى')}<input type="time" required value={value.hours.endTime} onChange={event => set({ hours: { ...value.hours, endTime: event.target.value } })} /></label>
        </div>}
        <Row title={t('Follow team shifts', 'اتباع ورديات الفريق')} text={t('Someone outside their shift in Settings, Team does not get calls.', 'لا تصل المكالمات لمن هو خارج ورديته المحددة في إعدادات الفريق.')}><Switch on={value.useShifts} label={t('Follow team shifts', 'اتباع ورديات الفريق')} onChange={useShifts => set({ useShifts })} /></Row>
        <Row title={t('Time zone', 'المنطقة الزمنية')}><select aria-label={t('Time zone', 'المنطقة الزمنية')} dir="ltr" value={value.timezone} onChange={event => set({ timezone: event.target.value })}>{(zones.includes(value.timezone) ? zones : [value.timezone, ...zones]).map(zone => <option key={zone}>{zone}</option>)}</select></Row>
      </section>

      <section className="sac-card">
        <h2>{t('Sales team', 'فريق المبيعات')}</h2>
        <p>{t('Add people in Settings, Team with access to AI Sales Agent. They show here after they open this page once.', 'أضف الأشخاص من الإعدادات ثم الفريق مع صلاحية AI Sales Agent. يظهرون هنا بعد فتح هذه الصفحة مرة واحدة.')}</p>
        <ul className="sdk-rows">{reps.map(rep => <li key={rep.uid}>
          <div><b><bdi>{rep.name || rep.email}</bdi></b><small><bdi dir="ltr">{rep.email}</bdi></small></div>
          <div className="sdk-row-actions">
            {value.mode === 'turns' && rep.receiving && <label className="sdk-share">{t('Share', 'النصيب')}<input key={rep.share} type="number" min={1} max={100} placeholder={t('equal', 'متساوٍ')} defaultValue={rep.share ?? ''} onBlur={event => { const share = event.target.value === '' ? null : Number(event.target.value); if (share !== rep.share) void saveRep(rep, { share }); }} />%</label>}
            <Switch on={rep.receiving} label={t('Calls ring for {name}', 'المكالمات ترن عند {name}', { name: rep.name || rep.email })} onChange={receiving => void saveRep(rep, { receiving })} />
          </div>
        </li>)}</ul>
      </section>

      {usage && (usage.reps !== null || usage.minutes !== null || usage.price > 0) && <section className="sac-card">
        <h2>{t('Your plan', 'باقتك')}</h2>
        {usage.reps !== null && <Row title={t('Salespeople', 'موظفو المبيعات')}><span className="sdk-number">{t('{used} of {most}', '{used} من {most}', { used: reps.filter(rep => rep.receiving).length, most: usage.reps })}</span></Row>}
        {usage.minutes !== null && <Row title={t('Minutes this month', 'دقائق هذا الشهر')}><span className="sdk-number">{t('{used} of {most}', '{used} من {most}', { used: usage.used.toLocaleString('en-US'), most: usage.minutes.toLocaleString('en-US') })}</span></Row>}
        {usage.price > 0 && <Row title={t('Price of a minute', 'سعر الدقيقة')} text={t('Taken from the Communication Wallet. Calls whose video never connected are free.', 'تُخصم من محفظة الاتصالات. المكالمات التي لم يتصل فيها الفيديو مجانية.')}><span className="sdk-number" dir="ltr">{usage.price} {usage.currency}</span></Row>}
        {usage.balance !== null && <Row title={t('Wallet balance', 'رصيد المحفظة')}><span className="sdk-number" dir="ltr">{usage.balance.toLocaleString('en-US')} {usage.currency}</span></Row>}
      </section>}
      </div>

      <div>
      <section className="sac-card">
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
      </section>

      <section className="sac-card">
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
      </section>
      </div>

      <footer className="sdk-save">
        {error && <p className="sac-error" role="alert">{error}</p>}
        {saved && <p className="sdk-saved" role="status"><Check size={17} />{t('Saved', 'تم الحفظ')}</p>}
        <button type="submit" className="sac-primary" disabled={saving}>{saving && <Loader2 size={17} className="sac-spin" />}{t('Save settings', 'حفظ الإعدادات')}</button>
      </footer>
    </form>
  );
}
