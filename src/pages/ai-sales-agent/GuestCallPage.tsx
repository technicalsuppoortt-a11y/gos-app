import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { useParams, useSearchParams } from 'react-router-dom';
import { CameraOff, Check, Copy as CopyIcon, ExternalLink, Languages, Loader2, Video } from 'lucide-react';
import { backendError } from '../../backend/firebase';
import { isSupportedLocale } from '../../i18n/initialLocale';
import { setLanguage } from '../../store/slices/uiSlice';
import { CallStage } from './CallStage';
import { GuestSession, type GuestPhase } from './callSession';
import { enterCall, randomKey, watchCall, type SalesCall } from './callStore';
import { useCopy } from './copy';
import { chromeLink, readDevice } from './device';
import { mediaProblem, openMedia, stopMedia, type MediaProblem } from './media';
import './ai-sales-agent.css';

/** The same tab keeps its place in the call when the page is reloaded. */
function guestKey(callId: string) {
  const name = `sales-call:${callId}`;
  try {
    const saved = sessionStorage.getItem(name);
    if (saved) return saved;
    const key = randomKey();
    sessionStorage.setItem(name, key);
    return key;
  } catch {
    return randomKey();
  }
}

/** The visitor's side of a call. It opens from a link, with no account and nothing to install. */
export function GuestCallPage() {
  const { callId = '' } = useParams();
  const [params] = useSearchParams();
  const dispatch = useDispatch();
  const { ar, t } = useCopy();
  const device = useMemo(() => readDevice(), []);
  const guestId = useMemo(() => guestKey(callId), [callId]);
  const [call, setCall] = useState<SalesCall | null | undefined>(undefined);
  const [phase, setPhase] = useState<GuestPhase | 'lobby' | 'asking'>('lobby');
  const [problem, setProblem] = useState<MediaProblem | null>(null);
  const [error, setError] = useState('');
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [copied, setCopied] = useState(false);
  const session = useRef<GuestSession | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const mounted = useRef(true);

  const wanted = params.get('lang');
  useEffect(() => { if (isSupportedLocale(wanted)) dispatch(setLanguage(wanted)); }, [dispatch, wanted]);
  useEffect(() => { document.title = t('Live video call', 'مكالمة فيديو مباشرة'); }, [t]);
  useEffect(() => watchCall(callId, setCall, () => setCall(null)), [callId]);

  const release = useCallback(() => {
    stopMedia(stream.current);
    stream.current = null;
    if (mounted.current) { setLocal(null); setRemote(null); }
  }, []);
  const leave = useCallback(() => { session.current?.leave(); session.current = null; release(); }, [release]);
  useEffect(() => {
    mounted.current = true;
    window.addEventListener('pagehide', leave);
    return () => { mounted.current = false; window.removeEventListener('pagehide', leave); leave(); };
  }, [leave]);

  const connect = async (media: MediaStream | null) => {
    stream.current = media;
    setLocal(media);
    setProblem(null);
    setPhase('ringing');
    const next = new GuestSession(callId, guestId, device.label, media, {
      onPhase: value => {
        setPhase(value);
        if (['busy', 'failed', 'ended'].includes(value)) { session.current = null; release(); }
      },
      onRemote: setRemote,
      onError: failure => setError(backendError(failure)),
    });
    session.current = next;
    try {
      await next.start();
    } catch (failure) {
      leave();
      setPhase('lobby');
      setError(backendError(failure));
    }
  };
  const join = async () => {
    setError('');
    setPhase('asking');
    try {
      const media = await openMedia();
      if (!mounted.current) return stopMedia(media);
      await connect(media);
    } catch (failure) {
      setProblem(mediaProblem(failure));
      setPhase('lobby');
      // Tells the other side why nobody appeared, which is what the trial is for.
      void enterCall(callId, guestId, { device: device.label, state: 'blocked', session: randomKey(), camera: false }).catch(() => undefined);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError(t('Copy the address from the top of the screen.', 'انسخ العنوان من أعلى الشاشة.'));
    }
  };

  if (['ringing', 'connecting', 'live', 'reconnecting'].includes(phase)) {
    const status = {
      ringing: t('Calling…', 'جارٍ الاتصال بالفريق…'),
      connecting: t('Connecting…', 'جارٍ الاتصال…'),
      live: t('Live', 'مباشر'),
      reconnecting: t('Connection lost. Reconnecting…', 'انقطع الاتصال. جارٍ إعادة الاتصال…'),
    }[phase as 'ringing' | 'connecting' | 'live' | 'reconnecting'];
    return <main className="sac-full"><CallStage local={local} remote={remote} title={call?.hostName || t('Live video call', 'مكالمة فيديو مباشرة')} status={status} live={phase === 'live'} onEnd={leave} /></main>;
  }

  const over = call === null || call?.status === 'ended' || call && call.expiresAt.toMillis() < Date.now() || phase === 'ended';
  const outside = (
    <div className="sac-outside">
      {device.android && <a className="sac-secondary" href={chromeLink(window.location.href)}><ExternalLink size={16} />{t('Open in Chrome', 'افتح في Chrome')}</a>}
      <button type="button" className="sac-secondary" onClick={() => void copy()}>{copied ? <Check size={16} /> : <CopyIcon size={16} />}{copied ? t('Copied', 'تم النسخ') : t('Copy link', 'نسخ الرابط')}</button>
      <p>{device.ios
        ? t('Tap the ••• menu at the top or bottom of the screen and choose “Open in browser”. You can also copy the link and paste it in Safari.', 'اضغط على قائمة ••• أعلى أو أسفل الشاشة واختر «فتح في المتصفح». يمكنك أيضًا نسخ الرابط ولصقه في Safari.')
        : t('You can also copy the link and paste it in your browser.', 'يمكنك أيضًا نسخ الرابط ولصقه في المتصفح.')}</p>
    </div>
  );

  return (
    <main className="sac-full sac-lobby">
      <button type="button" className="sac-lang" onClick={() => dispatch(setLanguage(ar ? 'en' : 'ar'))}><Languages size={16} />{ar ? 'English' : 'العربية'}</button>
      <section className="sac-card sac-start">
        {call === undefined && <Loader2 size={26} className="sac-spin" aria-label={t('Loading', 'جارٍ التحميل')} />}
        {over && <>
          <span className="sac-orb"><Video size={26} /></span>
          <h1>{t('This call has ended', 'انتهت المكالمة')}</h1>
          <p>{t('Ask for a new link to talk again.', 'اطلب رابطًا جديدًا للتحدث مرة أخرى.')}</p>
        </>}
        {call && !over && <>
          <span className="sac-orb" data-problem={Boolean(problem)}>{problem ? <CameraOff size={26} /> : <Video size={26} />}</span>
          {phase === 'busy' ? <>
            <h1>{t('The line is busy', 'الخط مشغول')}</h1>
            <p>{t('Someone else is in this call. Try again in a moment.', 'يوجد شخص آخر في هذه المكالمة. حاول بعد لحظات.')}</p>
          </> : phase === 'failed' ? <>
            <h1>{t('The call could not connect', 'تعذر الاتصال')}</h1>
            <p>{t('This network may block video calls. Switch between Wi-Fi and mobile data, then try again.', 'قد تكون هذه الشبكة تمنع مكالمات الفيديو. بدّل بين الواي فاي وبيانات الهاتف ثم حاول مرة أخرى.')}</p>
          </> : problem ? <>
            <h1>{t('The camera did not open', 'لم تفتح الكاميرا')}</h1>
            <p>{problem === 'missing' ? t('No camera or microphone was found on this device.', 'لا توجد كاميرا أو ميكروفون على هذا الجهاز.')
              : problem === 'in-use' ? t('Another app is using the camera. Close it, then try again.', 'تطبيق آخر يستخدم الكاميرا. أغلقه ثم حاول مرة أخرى.')
              : device.inside ? t('{app} may not allow the camera here. Open the link in your browser instead.', 'قد لا يسمح {app} بفتح الكاميرا هنا. افتح الرابط في المتصفح.', { app: device.app || t('This app', 'هذا التطبيق') })
              : t('Allow the camera and microphone for this site, then try again.', 'اسمح بالكاميرا والميكروفون لهذا الموقع ثم حاول مرة أخرى.')}</p>
          </> : <>
            <h1>{call.hostName ? t('{name} is ready to talk', 'يمكنك الآن التحدث مع {name}', { name: call.hostName }) : t('Your call is ready', 'مكالمتك جاهزة')}</h1>
            <p>{t('Your phone will ask to use the camera and microphone. Press Allow.', 'سيطلب هاتفك استخدام الكاميرا والميكروفون. اضغط سماح.')}</p>
          </>}
          {problem && device.inside && outside}
          <button type="button" className="sac-primary" disabled={phase === 'asking'} onClick={() => void join()}>
            {phase === 'asking' ? <Loader2 size={18} className="sac-spin" /> : <Video size={18} />}
            {problem || phase === 'busy' || phase === 'failed' ? t('Try again', 'حاول مرة أخرى') : t('Join the call', 'انضم للمكالمة')}
          </button>
          {problem && <button type="button" className="sac-text" onClick={() => void connect(null)}>{t('Join without my camera', 'انضم بدون الكاميرا')}</button>}
          {device.inside && !problem && <details className="sac-more"><summary>{t('Problem joining?', 'مشكلة في الانضمام؟')}</summary>{outside}</details>}
        </>}
        {error && <p className="sac-error" role="alert">{error}</p>}
      </section>
      <small className="sac-note">{t('Nothing is recorded.', 'لا يتم تسجيل أي شيء.')}</small>
    </main>
  );
}
