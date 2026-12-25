import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, CameraOff, Check, Copy as CopyIcon, ExternalLink, Globe, Loader2, MessageCircle, Mic, MicOff, PhoneOff, Video, VideoOff } from 'lucide-react';
import { isSupportedLocale, LOCALE_OPTIONS, localeDirection } from '../../i18n/initialLocale';
import type { Language } from '../../store/slices/uiSlice';
import { CopyLanguage, useCopy } from './copy';
import { chromeLink, readDevice } from './device';
import { brandStyle, clock } from './format';
import { openDesk, refusal, rememberSource, type DeskState, type PublicDesk, type Visitor } from './liveApi';
import { AgentStart, LiveAgent } from './LiveAgent';
import { LiveCall } from './LiveCall';
import { ContactFields, LiveOptions } from './LiveOptions';
import { StreamVideo } from './StreamVideo';
import { ring } from './tone';
import { trackOn } from './media';
import { refusalText, useVisitorCall, type JoinWith, type VisitorCall } from './useVisitorCall';
import './ai-sales-agent.css';
import './live.css';

const AWAY_CHECK_MS = 60_000;

/** The page behind the "Talk to us now" button. It needs no account and nothing to install. */
export function LivePage() {
  const { slug = '' } = useParams();
  const [params] = useSearchParams();
  const wanted = params.get('lang');
  const [chosen, setChosen] = useState<Language | null>(isSupportedLocale(wanted) ? wanted : null);
  const [desk, setDesk] = useState<PublicDesk | null | undefined>(undefined);
  const [state, setState] = useState<DeskState>('away');
  const [failure, setFailure] = useState('');
  const language = chosen ?? (isSupportedLocale(desk?.language) ? desk.language : 'ar');

  useEffect(() => {
    let current = true;
    rememberSource();
    const load = (count: boolean) => openDesk(slug, count).then(answer => {
      if (!current) return;
      setDesk(answer.desk);
      setState(answer.state);
      setFailure('');
    }).catch(error => {
      if (!current) return;
      const { reason } = refusal(error);
      if (reason === 'no-desk') setDesk(null); else { setFailure('offline'); setDesk(known => known ?? undefined); }
    });
    void load(true);
    // Someone may come on duty, or go, while the visitor is still reading.
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(false); }, AWAY_CHECK_MS);
    return () => { current = false; window.clearInterval(timer); };
  }, [slug]);
  useEffect(() => { if (desk?.name) document.title = desk.name; }, [desk?.name]);

  return (
    <CopyLanguage value={language}>
      <main className="sac-full slv" lang={language} dir={localeDirection(language)} style={(desk ? brandStyle(desk.color) : {}) as CSSProperties}>
        {desk ? <LiveDesk slug={slug} desk={desk} state={state} language={language} onLanguage={setChosen} /> : <Before missing={desk === null} offline={failure === 'offline'} />}
      </main>
    </CopyLanguage>
  );
}

function Before({ missing, offline }: { missing: boolean; offline: boolean }) {
  const { t } = useCopy();
  if (!missing && !offline) return <div className="slv-center"><Loader2 size={30} className="sac-spin" aria-label={t('Loading', 'جارٍ التحميل')} /></div>;
  return (
    <div className="slv-center">
      <h1>{missing ? t('This page is not available', 'هذه الصفحة غير متاحة') : t('No connection', 'لا يوجد اتصال')}</h1>
      <p>{missing ? t('Check the link, or ask the person who sent it to you.', 'تأكد من الرابط أو اسأل من أرسله إليك.') : t('Check your internet, then reload the page.', 'تحقق من الإنترنت ثم أعد تحميل الصفحة.')}</p>
      {!missing && <button type="button" className="sac-primary" onClick={() => window.location.reload()}>{t('Reload', 'إعادة تحميل')}</button>}
    </div>
  );
}

function LiveDesk({ slug, desk, state, language, onLanguage }: { slug: string; desk: PublicDesk; state: DeskState; language: Language; onLanguage: (next: Language) => void }) {
  const { t } = useCopy();
  const call = useVisitorCall(slug, language, desk?.agent?.voice);
  const [contact, setContact] = useState<Visitor>({});
  const [minimised, setMinimised] = useState(false);
  const header = (
    <header className="slv-top">
      <span className="slv-brand">{desk.logoUrl && <img src={desk.logoUrl} alt="" />}<b><bdi>{desk.name}</bdi></b></span>
      <label className="slv-language"><Globe size={16} aria-hidden="true" />
        <select value={language} aria-label={t('Language', 'اللغة')} onChange={event => onLanguage(event.target.value as Language)}>
          {LOCALE_OPTIONS.map(option => <option key={option.code} value={option.code}>{option.nativeLabel}</option>)}
        </select>
      </label>
    </header>
  );
  const inCall = call.stage === 'call' || call.stage === 'agent';
  if (call.stage === 'agent' && !minimised) return <LiveAgent call={call} deskName={desk.name} onMinimise={() => setMinimised(true)} />;
  if (inCall && !minimised) return <LiveCall call={call} deskName={desk.name} onMinimise={() => setMinimised(true)} />;
  if (call.stage === 'line') return <InLine call={call} desk={desk} header={header} />;

  const bar = (inCall || call.back) && (
    <aside className="slv-back" role="status">
      {inCall && call.remote && <StreamVideo stream={call.remote} className="slv-mini" />}
      <span><i />{(inCall ? call.live.hostName : call.back?.hostName) ? t('{name} is still on your call.', '{name} ما زال معك على المكالمة.', { name: (inCall ? call.live.hostName : call.back?.hostName) ?? '' }) : t('Your call is still open.', 'مكالمتك ما زالت مفتوحة.')}</span>
      <button type="button" disabled={call.stage === 'asking'} onClick={() => (inCall ? setMinimised(false) : void call.resume())}>{t('Back to your call', 'العودة إلى المكالمة')}</button>
      {call.back && <button type="button" className="slv-back-end" onClick={call.end}>{t('End it', 'إنهاء')}</button>}
    </aside>
  );
  const problem = call.problem && <CameraProblem call={call} join={with_ => void (call.back ? call.resume(with_) : call.wanted === 'agent' ? call.startAgent(contact, with_ === 'chat' ? 'chat' : 'sound') : call.start(contact, with_))} />;
  if (call.stage === 'done' || call.stage === 'asking' && call.live.status === 'ended') return <>{header}<Goodbye call={call} desk={desk} contact={contact} onContact={setContact} /></>;
  if (problem) return <>{header}{problem}{bar}</>;

  const away = state === 'away' && !call.back && !inCall;
  const agent = <AgentStart call={call} desk={desk} contact={contact} onContact={setContact} />, agentFirst = Boolean(desk.agent?.first) && !call.back && !inCall;
  const booking = desk.fallbacks.some(row => row.kind === 'booking') || desk.fallbacks.some(row => row.kind === 'details');
  const submit = (event: FormEvent) => { event.preventDefault(); void call.start(contact); };
  return (
    <>
      {header}
      {agentFirst || away && desk.agent ? (
        <section className="slv-start">
          <span className="slv-state" data-state={agentFirst ? 'free' : 'away'}>{agentFirst ? t('Answers right away', 'يرد عليك فورًا') : t('Our team is away right now', 'فريقنا غير متاح الآن')}</span>
          <h1>{agentFirst ? desk.headline || t('Ask what you like. Get your answer now.', 'اسأل ما تريد واحصل على إجابتك الآن.') : t('Our AI assistant can help you now', 'مساعدنا الذكي يمكنه مساعدتك الآن')}</h1>
          {agent}
          {agentFirst && state !== 'away' && desk.contact !== 'required' && <button type="button" className="sac-secondary" disabled={call.stage === 'asking'} onClick={() => void call.start(contact)}><Video size={17} />{t('Video call with a person instead', 'مكالمة فيديو مع شخص بدلًا من ذلك')}</button>}
          {desk.fallbacks.length > 0 && <details className="slv-later"><summary>{t('See other ways to reach us', 'شاهد طرقًا أخرى للتواصل')}</summary><LiveOptions desk={desk} call={null} /></details>}
        </section>
      ) : away ? (
        <section className="slv-start">
          <span className="slv-state" data-state="away">{t('Our team is away right now', 'فريقنا غير متاح الآن')}</span>
          <h1>{t('We are not here at the moment', 'لسنا متاحين في هذه اللحظة')}</h1>
          <LiveOptions desk={desk} call={null} />
          {!desk.fallbacks.length && <p>{t('Please come back a little later.', 'من فضلك عد بعد قليل.')}</p>}
        </section>
      ) : (
        <section className="slv-start"><form className="slv-ask-form" onSubmit={submit}>
          <span className="slv-state" data-state={state}>{state === 'free' ? t('A salesperson is free now', 'يوجد شخص متاح الآن') : t('Everyone is on a call. You will be next in line.', 'الجميع في مكالمات الآن. ستكون التالي في الدور.')}</span>
          <h1>{desk.headline || t('Talk to a real person, face to face, in seconds.', 'تحدث مع شخص حقيقي، وجهًا لوجه، خلال ثوانٍ.')}</h1>
          {desk.contact === 'required' && <ContactFields value={contact} onChange={setContact} required />}
          <button type="submit" className="slv-cta" disabled={call.stage === 'asking' || inCall || Boolean(call.back)}>
            <b>{t('Start a video call', 'ابدأ مكالمة فيديو')}</b>
            <span>{call.stage === 'asking' ? <Loader2 size={17} className="sac-spin" /> : <Video size={17} />}{call.stage === 'asking' ? t('Press Allow to use your camera', 'اضغط سماح لاستخدام الكاميرا') : t('A real person, not AI', 'شخص حقيقي وليس ذكاءً اصطناعيًا')}</span>
          </button>
          {call.refused && <p className="sac-error" role="alert">{refusalText(call.refused, t)}</p>}
          <ul className="slv-ticks">{[t('Free', 'مجانًا'), t('No signup', 'بدون تسجيل'), t('Nothing to install', 'لا شيء للتثبيت')].map(text => <li key={text}><Check size={15} />{text}</li>)}</ul>
          <p className="slv-small">{t('You will be on video. Nothing is recorded.', 'ستظهر بالفيديو. لا يتم تسجيل أي شيء.')}</p>
        </form>
          {booking && !bar && <details className="slv-later"><summary>{t('Not now? See other ways to reach us', 'ليس الآن؟ شاهد طرقًا أخرى للتواصل')}</summary><LiveOptions desk={desk} call={null} /></details>}
        </section>
      )}
      {bar}
    </>
  );
}

function InLine({ call, desk, header }: { call: VisitorCall; desk: PublicDesk; header: React.ReactNode }) {
  const { t } = useCopy();
  const [seconds, setSeconds] = useState(0);
  const { local, live, since } = call;
  const [mic, setMic] = useState(() => trackOn(local, 'audio'));
  const [camera, setCamera] = useState(() => trackOn(local, 'video'));
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((Date.now() - since) / 1000), 500);
    return () => window.clearInterval(timer);
  }, [since]);
  useEffect(() => ring('waiting'), []);
  useEffect(() => { local?.getAudioTracks().forEach(track => { track.enabled = mic; }); }, [local, mic]);
  useEffect(() => { local?.getVideoTracks().forEach(track => { track.enabled = camera; }); }, [local, camera]);
  const hasCamera = Boolean(local?.getVideoTracks().length), hasMic = Boolean(local?.getAudioTracks().length);
  return (
    <>
      {header}
      <section className="slv-line">
        <div className="slv-rings"><div className="slv-rings-face" data-off={!camera}>
          {local && hasCamera ? <StreamVideo stream={local} muted className="slv-rings-video" /> : desk.logoUrl ? <img src={desk.logoUrl} alt="" /> : <b>{[...desk.name][0] ?? ''}</b>}
        </div></div>
        <h1>{live.position > 1 ? t('You are number {place} in line', 'رقمك في الدور {place}', { place: live.position }) : t('Ringing the sales team', 'جارٍ الاتصال بفريق المبيعات')}</h1>
        <p role="status">{live.position > 1 ? t('Everyone is on a call. The next person free picks up.', 'الجميع في مكالمات. سيرد عليك أول شخص متاح.') : t('The first person free picks up. Keep this page open.', 'سيرد عليك أول شخص متاح. اترك هذه الصفحة مفتوحة.')}</p>
        <span className="slv-clock" dir="ltr">{clock(seconds)}</span>
        {(hasMic || hasCamera) && <div className="slv-toggles">
          {hasMic && <button type="button" aria-pressed={!mic} aria-label={mic ? t('Mute microphone', 'كتم الميكروفون') : t('Unmute microphone', 'تشغيل الميكروفون')} onClick={() => setMic(on => !on)}>{mic ? <Mic size={20} /> : <MicOff size={20} />}</button>}
          {hasCamera && <button type="button" aria-pressed={!camera} aria-label={camera ? t('Turn camera off', 'إيقاف الكاميرا') : t('Turn camera on', 'تشغيل الكاميرا')} onClick={() => setCamera(on => !on)}>{camera ? <Video size={20} /> : <VideoOff size={20} />}</button>}
        </div>}
        {desk.contact === 'optional' && <WhileWaiting call={call} />}
        <button type="button" className="slv-cancel" onClick={call.end}><PhoneOff size={17} />{t('Cancel the call', 'إلغاء المكالمة')}</button>
      </section>
    </>
  );
}

function WhileWaiting({ call }: { call: VisitorCall }) {
  const { t } = useCopy();
  const [value, setValue] = useState<Visitor>({});
  const [state, setState] = useState<'open' | 'busy' | 'saved'>('open');
  const [error, setError] = useState('');
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setState('busy');
    setError('');
    try { await call.addContact(value); setState('saved'); } catch (failure) { setError(refusalText(refusal(failure), t)); setState('open'); }
  };
  if (state === 'saved') return <p className="slv-saved" role="status"><Check size={16} />{t('Saved. If the call drops, we can call you back.', 'تم الحفظ. إذا انقطعت المكالمة يمكننا الاتصال بك.')}</p>;
  return (
    <form className="slv-card" onSubmit={event => void save(event)}>
      <b>{t('While you wait, who are we talking to?', 'أثناء الانتظار، مع من سنتحدث؟')}</b>
      <ContactFields value={value} onChange={setValue} />
      {error && <p className="sac-error" role="alert">{error}</p>}
      <button type="submit" className="sac-secondary" disabled={state === 'busy' || !value.name && !value.phone && !value.email}>{t('Save', 'حفظ')}</button>
    </form>
  );
}

function CameraProblem({ call, join }: { call: VisitorCall; join: (how: JoinWith) => void }) {
  const { t } = useCopy(), voiceOnly = call.wanted === 'agent' || Boolean(call.back?.agent);
  const device = useMemo(() => readDevice(), []);
  const [copied, setCopied] = useState<'yes' | 'no' | ''>('');
  const copy = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied('yes'); window.setTimeout(() => setCopied(''), 2000); } catch { setCopied('no'); }
  };
  const words = {
    missing: t('No camera or microphone was found on this device.', 'لا توجد كاميرا أو ميكروفون على هذا الجهاز.'),
    'in-use': t('Another app is using the camera. Close it, then try again.', 'تطبيق آخر يستخدم الكاميرا. أغلقه ثم حاول مرة أخرى.'),
    unsupported: t('This browser cannot open the camera.', 'هذا المتصفح لا يستطيع فتح الكاميرا.'),
    blocked: t('Allow the camera and microphone for this site, then try again.', 'اسمح بالكاميرا والميكروفون لهذا الموقع ثم حاول مرة أخرى.'),
  }[call.problem ?? 'blocked'];
  return (
    <section className="slv-start">
      <span className="sac-orb" data-problem="true"><CameraOff size={26} /></span>
      <h1>{voiceOnly ? t('The microphone did not open', 'لم يفتح الميكروفون') : t('The camera did not open', 'لم تفتح الكاميرا')}</h1>
      <p>{device.inside && call.problem !== 'missing' ? t('{app} may not allow the camera here. Open this page in your browser instead.', 'قد لا يسمح {app} بفتح الكاميرا هنا. افتح هذه الصفحة في المتصفح.', { app: device.app || t('This app', 'هذا التطبيق') }) : words}</p>
      {device.inside && <div className="sac-outside">
        {device.android && <a className="sac-secondary" href={chromeLink(window.location.href)}><ExternalLink size={16} />{t('Open in Chrome', 'افتح في Chrome')}</a>}
        <button type="button" className="sac-secondary" onClick={() => void copy()}>{copied === 'yes' ? <Check size={16} /> : <CopyIcon size={16} />}{copied === 'yes' ? t('Copied', 'تم النسخ') : t('Copy link', 'نسخ الرابط')}</button>
        <p>{copied === 'no' ? t('Copy the address from the top of the screen.', 'انسخ العنوان من أعلى الشاشة.') : device.ios
          ? t('Tap the ••• menu at the top or bottom of the screen and choose “Open in browser”.', 'اضغط على قائمة ••• أعلى أو أسفل الشاشة واختر «فتح في المتصفح».')
          : t('You can also copy the link and paste it in your browser.', 'يمكنك أيضًا نسخ الرابط ولصقه في المتصفح.')}</p>
      </div>}
      <div className="slv-ways">
        <button type="button" className="sac-primary" onClick={() => join(voiceOnly ? 'sound' : 'video')}>{voiceOnly ? <Mic size={18} /> : <Video size={18} />}{t('Try again', 'حاول مرة أخرى')}</button>
        {!voiceOnly && <button type="button" className="sac-secondary" onClick={() => join('sound')}><Mic size={17} />{t('Join with sound only', 'انضم بالصوت فقط')}</button>}
        <button type="button" className="sac-secondary" onClick={() => join('chat')}><MessageCircle size={17} />{voiceOnly ? t('Write instead of talking', 'اكتب بدلًا من الكلام') : t('Watch and write in chat', 'شاهد واكتب في المحادثة')}</button>
      </div>
      {call.refused && <p className="sac-error" role="alert">{refusalText(call.refused, t)}</p>}
    </section>
  );
}

function Goodbye({ call, desk, contact, onContact }: { call: VisitorCall; desk: PublicDesk; contact: Visitor; onContact: (next: Visitor) => void }) {
  const { t } = useCopy();
  const { reason, hostName } = call.live;
  const talked = ['visitor', 'rep', 'time-limit'].includes(reason), cut = ['visitor-lost', 'rep-lost', ''].includes(reason) && Boolean(hostName);
  const title = talked ? hostName ? t('Thank you for talking to {name}', 'شكرًا لحديثك مع {name}', { name: hostName }) : t('Thank you for your time', 'شكرًا على وقتك')
    : cut ? t('The call was cut', 'انقطعت المكالمة')
    : reason === 'closed' && call.call?.agent ? t('Our AI assistant is busy right now', 'مساعدنا الذكي مشغول الآن')
    : reason === 'closed' || reason === 'nobody' ? t('Our team is away right now', 'فريقنا غير متاح الآن')
    : reason === 'visitor-left' || !reason ? t('The call has ended', 'انتهت المكالمة')
    : t('Everyone is busy right now', 'الجميع مشغولون الآن');
  const text = talked ? t('You can call again whenever you like.', 'يمكنك الاتصال مرة أخرى في أي وقت.')
    : cut ? t('Call again and we will pick up where you stopped.', 'اتصل مرة أخرى لنكمل من حيث توقفنا.')
    : desk.fallbacks.length ? t('Choose what suits you.', 'اختر ما يناسبك.') : t('Please try again in a few minutes.', 'حاول مرة أخرى بعد بضع دقائق.');
  const missed = !talked && !cut;
  return (
    <section className="slv-start">
      <span className="sac-orb">{missed ? <PhoneOff size={26} /> : <Check size={28} />}</span>
      <h1>{title}</h1>
      <p>{text}</p>
      {missed && desk.agent && !call.call?.agent && <AgentStart call={call} desk={desk} contact={contact} onContact={onContact} />}
      {missed && <LiveOptions desk={desk} call={call.call} />}
      <button type="button" className={missed && desk.fallbacks.length ? 'sac-secondary' : 'sac-primary'} onClick={call.reset}>{t('Call again', 'اتصل مرة أخرى')}<ArrowRight size={17} className="slv-flip" /></button>
    </section>
  );
}
