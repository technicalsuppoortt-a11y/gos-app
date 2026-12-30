import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { BookingInPage } from './BookingFrame';
import { useCopy } from './copy';
import { Icon3D } from './Icon3D';
import { readDevice } from './device';
import { countChoice, leaveDetails, refusal, type DeskFallback, type PublicDesk, type SavedCall, type Visitor } from './liveApi';
import { VideoPlayer } from './SharedView';
import { refusalText } from './useVisitorCall';

export function ContactFields({ value, onChange, required }: { value: Visitor; onChange: (next: Visitor) => void; required?: boolean }) {
  const { t } = useCopy();
  const [kind, setKind] = useState<'phone' | 'email'>(value.email ? 'email' : 'phone');
  return (
    <div className="slv-fields">
      <label>{t('Your name', 'اسمك')}<input value={value.name ?? ''} maxLength={120} autoComplete="name" onChange={event => onChange({ ...value, name: event.target.value })} /></label>
      <div className="slv-field">
        <label>{kind === 'phone' ? t('Phone number', 'رقم الهاتف') : t('Email', 'البريد الإلكتروني')}
          {kind === 'phone'
            ? <input key="phone" type="tel" dir="ltr" required={required} maxLength={40} value={value.phone ?? ''} autoComplete="tel" onChange={event => onChange({ ...value, phone: event.target.value })} />
            : <input key="email" type="email" dir="ltr" required={required} maxLength={254} value={value.email ?? ''} autoComplete="email" onChange={event => onChange({ ...value, email: event.target.value })} />}
        </label>
        <button type="button" onClick={() => { setKind(kind === 'phone' ? 'email' : 'phone'); onChange({ name: value.name }); }}>{kind === 'phone' ? t('Use email instead', 'استخدم البريد الإلكتروني') : t('Use phone instead', 'استخدم رقم الهاتف')}</button>
      </div>
    </div>
  );
}

/** What a visitor can do when nobody can take the call, in the order the account chose. */
export function LiveOptions({ desk, call }: { desk: PublicDesk; call: SavedCall | null }) {
  const { t } = useCopy(), /** Chosen once they have picked a time, because everybody sees the calendar. */ counted = useRef(false);
  const one = (option: DeskFallback) => {
    if (option.kind === 'booking') return (
      <section key="booking" className="slv-card slv-book" aria-label={t('Pick a time', 'اختر موعدًا')}>
        <header><Icon3D name="calendar" size={38} /><span><b>{t('Pick a time', 'اختر موعدًا')}</b><small>{t('Book a call for when it suits you.', 'احجز مكالمة في الوقت المناسب لك.')}</small></span></header>
        <BookingInPage slug={option.slug} onNews={({ step }) => { if (step === 'form' && !counted.current) { counted.current = true; countChoice(desk.id, 'booking', call); } }} />
      </section>
    );
    if (option.kind === 'video') return (
      <div key="video" className="slv-card" onClickCapture={() => countChoice(desk.id, 'video', call)}><b>{t('Watch how it works', 'شاهد كيف يعمل')}</b><VideoPlayer url={option.url} title={desk.name} /></div>
    );
    return <CallMeBack key="details" desk={desk} call={call} />;
  };
  return <div className="slv-options">{desk.fallbacks.map(one)}</div>;
}

function CallMeBack({ desk, call }: { desk: PublicDesk; call: SavedCall | null }) {
  const { t, language } = useCopy();
  const device = useMemo(() => readDevice().label, []);
  const [value, setValue] = useState<Visitor>({});
  const [message, setMessage] = useState('');
  const [state, setState] = useState<'open' | 'busy' | 'sent'>('open');
  const [error, setError] = useState('');
  const send = async (event: FormEvent) => {
    event.preventDefault();
    setState('busy');
    setError('');
    try { await leaveDetails(desk.id, { ...value, language, device }, message, call); setState('sent'); } catch (failure) { setError(refusalText(refusal(failure), t)); setState('open'); }
  };
  if (state === 'sent') return <p className="slv-card slv-saved" role="status"><Check size={18} />{t('We have your details. Someone will contact you.', 'وصلتنا بياناتك. سيتواصل معك أحد أفراد الفريق.')}</p>;
  return (
    <form className="slv-card" onSubmit={event => void send(event)}>
      <b>{t('Leave your number and we will call you', 'اترك رقمك وسنتصل بك')}</b>
      <ContactFields value={value} onChange={setValue} required />
      <label className="slv-fields">{t('What do you need? (optional)', 'ماذا تحتاج؟ (اختياري)')}<textarea rows={2} maxLength={1000} value={message} dir="auto" onChange={event => setMessage(event.target.value)} /></label>
      {error && <p className="sac-error" role="alert">{error}</p>}
      <button type="submit" className="sac-primary" disabled={state === 'busy'}>{state === 'busy' && <Loader2 size={17} className="sac-spin" />}{t('Contact me', 'تواصلوا معي')}</button>
    </form>
  );
}
