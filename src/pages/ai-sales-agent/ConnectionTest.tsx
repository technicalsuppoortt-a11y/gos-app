import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Check, Copy as CopyIcon, Loader2, MessageCircle, Video } from 'lucide-react';
import { QrCodeSvg } from '../../components/common/QrCodeSvg';
import { backendError } from '../../backend/firebase';
import type { RootState } from '../../store';
import { CallStage } from './CallStage';
import { HostSession, type HostView } from './callSession';
import { createCall, watchTests, type CallResult, type CallTest } from './callStore';
import { useCopy, type Copy } from './copy';
import { when } from './format';
import { mediaProblem, openMedia, stopMedia } from './media';
import './ai-sales-agent.css';

function resultText(result: CallResult, t: Copy) {
  if (result.outcome === 'camera-blocked') return t('Camera or microphone blocked', 'الكاميرا أو الميكروفون محجوب');
  if (result.outcome === 'not-connected') return t('The network blocked the call', 'الشبكة منعت المكالمة');
  return t('Connected in {seconds} s', 'تم الاتصال خلال {seconds} ثانية', { seconds: result.seconds });
}
function routeText(result: CallResult, t: Copy) {
  if (result.outcome !== 'connected') return '';
  if (result.route === 'same-network') return t('Same Wi-Fi network', 'نفس شبكة الواي فاي');
  if (result.route === 'internet') return t('Across the internet', 'عبر الإنترنت');
  return '';
}

/** A call between this device and any phone, to check that video works on it before real visitors use it. */
export function ConnectionTest() {
  const { language, t } = useCopy();
  const hostName = useSelector((state: RootState) => state.auth.user?.name ?? '');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [callId, setCallId] = useState('');
  const [view, setView] = useState<HostView | null>(null);
  const [tests, setTests] = useState<CallTest[]>([]);
  const [copied, setCopied] = useState(false);
  const session = useRef<HostSession | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const mounted = useRef(true);

  useEffect(() => watchTests(setTests, failure => setError(backendError(failure))), []);

  const end = useCallback(() => {
    session.current?.end();
    session.current = null;
    stopMedia(stream.current);
    stream.current = null;
    if (!mounted.current) return;
    setLocal(null);
    setCallId('');
    setView(null);
  }, []);
  useEffect(() => {
    mounted.current = true;
    // A closed tab cannot be relied on to finish, so calls also expire by themselves.
    window.addEventListener('pagehide', end);
    return () => { mounted.current = false; window.removeEventListener('pagehide', end); end(); };
  }, [end]);

  const start = async () => {
    setStarting(true);
    setError('');
    try {
      let media: MediaStream;
      try {
        media = await openMedia();
      } catch (failure) {
        setError({
          blocked: t('Your browser blocked the camera or microphone. Allow them for this site, then try again.', 'المتصفح منع الكاميرا أو الميكروفون. اسمح بهما لهذا الموقع ثم حاول مرة أخرى.'),
          missing: t('No camera or microphone was found on this device.', 'لا توجد كاميرا أو ميكروفون على هذا الجهاز.'),
          'in-use': t('Another program is using your camera. Close it, then try again.', 'برنامج آخر يستخدم الكاميرا. أغلقه ثم حاول مرة أخرى.'),
          unsupported: t('This browser cannot make video calls.', 'هذا المتصفح لا يدعم مكالمات الفيديو.'),
        }[mediaProblem(failure)]);
        return;
      }
      if (!mounted.current) return stopMedia(media);
      stream.current = media;
      const id = await createCall(hostName);
      if (!mounted.current) return stopMedia(media);
      session.current = new HostSession(id, media, setView, failure => setError(backendError(failure)));
      setView(session.current.view);
      setLocal(media);
      setCallId(id);
    } catch (failure) {
      stopMedia(stream.current);
      stream.current = null;
      setError(backendError(failure));
    } finally {
      if (mounted.current) setStarting(false);
    }
  };

  const link = callId ? `${window.location.origin}/call/${callId}?lang=${language}` : '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError(t('The link could not be copied. Select it and copy it yourself.', 'تعذر نسخ الرابط. حدده وانسخه بنفسك.'));
    }
  };
  const status = {
    waiting: t('Waiting for the other phone', 'في انتظار الهاتف الآخر'),
    connecting: t('Connecting…', 'جارٍ الاتصال…'),
    live: t('Live', 'مباشر'),
    reconnecting: t('Connection lost. Reconnecting…', 'انقطع الاتصال. جارٍ إعادة الاتصال…'),
    blocked: t('The network blocked the call', 'الشبكة منعت المكالمة'),
  }[view?.phase ?? 'waiting'];
  const rows = tests.flatMap(test => test.results.map(result => ({ ...result, id: `${test.id}:${result.at}` }))).sort((a, b) => b.at - a.at).slice(0, 30);

  return (
    <>
      {error && <p className="sac-error" role="alert">{error}</p>}

      {!callId && (
        <section className="sac-card sac-start">
          <span className="sac-orb"><Video size={26} /></span>
          <h2>{t('Start a test call', 'ابدأ مكالمة تجريبية')}</h2>
          <p>{t('Your camera opens and you get a link. Open the link on another phone and press Join. Nothing is recorded.', 'ستفتح الكاميرا ويظهر لك رابط. افتح الرابط على هاتف آخر واضغط انضمام. لا يتم تسجيل أي شيء.')}</p>
          <button type="button" className="sac-primary" disabled={starting} onClick={() => void start()}>
            {starting ? <Loader2 size={18} className="sac-spin" /> : <Video size={18} />}{t('Start a test call', 'ابدأ مكالمة تجريبية')}
          </button>
        </section>
      )}

      {callId && (
        <div className="sac-live">
          <CallStage local={local} remote={view?.remote ?? null} remoteCamera={view?.remoteCamera} title={view?.phase === 'waiting' ? t('Test call', 'مكالمة تجريبية') : view?.device ?? ''} status={status} live={view?.phase === 'live'} onEnd={end} />
          <aside className="sac-card sac-share">
            <h2>{t('Open this on the other phone', 'افتح هذا على الهاتف الآخر')}</h2>
            <div className="sac-qr"><QrCodeSvg value={link} size={172} label={t('Call link as a QR code', 'رابط المكالمة كرمز QR')} /></div>
            <input className="sac-link" readOnly dir="ltr" value={link} aria-label={t('Call link', 'رابط المكالمة')} onFocus={event => event.target.select()} />
            <div className="sac-share-actions">
              <button type="button" className="sac-secondary" onClick={() => void copy()}>{copied ? <Check size={16} /> : <CopyIcon size={16} />}{copied ? t('Copied', 'تم النسخ') : t('Copy link', 'نسخ الرابط')}</button>
              <a className="sac-secondary" href={`https://wa.me/?text=${encodeURIComponent(link)}`} target="_blank" rel="noreferrer"><MessageCircle size={16} />WhatsApp</a>
            </div>
            <p>{t('To test inside Instagram or Facebook, send the link to yourself in a message there and tap it. The link stops working after 2 hours or when you end the call.', 'للاختبار داخل إنستجرام أو فيسبوك، أرسل الرابط لنفسك في رسالة هناك ثم اضغط عليه. يتوقف الرابط بعد ساعتين أو عند إنهاء المكالمة.')}</p>
            {view?.result && <p className="sac-result" data-ok={view.result.outcome === 'connected'} role="status"><b>{view.result.device}</b>{resultText(view.result, t)}</p>}
          </aside>
        </div>
      )}

      {rows.length > 0 && (
        <section className="sac-card">
          <h2>{t('Test results', 'نتائج الاختبار')}</h2>
          <div className="sac-table-wrap">
            <table className="sac-table">
              <thead><tr><th>{t('Phone and app', 'الهاتف والتطبيق')}</th><th>{t('Result', 'النتيجة')}</th><th>{t('Connection', 'الاتصال')}</th><th>{t('Time', 'الوقت')}</th></tr></thead>
              <tbody>
                {rows.map(row => (
                  <tr key={row.id}>
                    <td><bdi>{row.device}</bdi></td>
                    <td><span className="sac-pill" data-ok={row.outcome === 'connected'}>{resultText(row, t)}</span></td>
                    <td>{routeText(row, t)}</td>
                    <td>{when(row.at, language)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
