import { useEffect, useState } from 'react';
import { ChevronDown, MessageCircle, Mic, MicOff, PhoneOff, RefreshCw, Video, VideoOff, Volume2, X } from 'lucide-react';
import { CallChat } from './CallChat';
import { useCopy } from './copy';
import { clock } from './format';
import { trackOn } from './media';
import { isShowing, SharedView } from './SharedView';
import { StreamVideo } from './StreamVideo';
import type { VisitorCall } from './useVisitorCall';

/** The visitor's call: the salesperson on top, and what they show, or the chat, below. */
export function LiveCall({ call, deskName, onMinimise }: { call: VisitorCall; deskName: string; onMinimise: () => void }) {
  const { t } = useCopy();
  const { local, remote, screen, live, video, messages, since } = call;
  const [mic, setMic] = useState(() => trackOn(local, 'audio'));
  const [camera, setCamera] = useState(() => trackOn(local, 'video'));
  const [chatOpen, setChatOpen] = useState(false);
  const [read, setRead] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [unblock, setUnblock] = useState<(() => void) | null>(null);
  const [onBlocked] = useState(() => (play: () => void) => setUnblock(() => play));
  const [asked, setAsked] = useState(false);
  const hasMic = Boolean(local?.getAudioTracks().length), hasCamera = Boolean(local?.getVideoTracks().length);
  const broken = video === 'failed', elsewhere = video === 'busy';
  const showing = isShowing(live.show), chatting = chatOpen || broken;
  const name = live.hostName || deskName;
  const unread = chatting ? 0 : messages.slice(read).filter(message => message.from === 'host').length;

  useEffect(() => { if (chatting) setRead(messages.length); }, [chatting, messages.length]);
  useEffect(() => { local?.getAudioTracks().forEach(track => { track.enabled = mic; }); }, [local, mic]);
  useEffect(() => { local?.getVideoTracks().forEach(track => { track.enabled = camera; }); }, [local, camera]);
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((Date.now() - since) / 1000), 1000);
    return () => window.clearInterval(timer);
  }, [since]);

  const status = video === 'live' ? clock(seconds) : video === 'reconnecting' ? t('Reconnecting…', 'جارٍ إعادة الاتصال…') : broken ? t('No video', 'بدون فيديو') : t('Connecting…', 'جارٍ الاتصال…');
  return (
    <section className="slv-call" data-split={showing || chatting} aria-label={t('Video call', 'مكالمة فيديو')}>
      <div className="slv-video" data-live={video === 'live'}>
        {remote && !broken && <StreamVideo stream={remote} className="slv-remote" onBlocked={onBlocked} />}
        {(!remote || broken) && <div className="slv-cover"><span className="slv-letter">{[...name][0] ?? ''}</span></div>}
        <header>
          <button type="button" className="slv-minimise" aria-label={t('Back to the page', 'العودة إلى الصفحة')} onClick={onMinimise}><ChevronDown size={18} /></button>
          <b><bdi>{name}</bdi></b>
          <span role="status" data-live={video === 'live'}>{status}</span>
        </header>
        {local && hasCamera && !broken && <div className="slv-self" data-off={!camera}><StreamVideo stream={local} muted className="slv-self-video" /></div>}
        {unblock && <button type="button" className="sac-unblock" onClick={() => { unblock(); setUnblock(null); }}><Volume2 size={18} />{t('Tap to turn on the sound', 'اضغط لتشغيل الصوت')}</button>}
        <div className="slv-controls">
          {hasMic && <button type="button" aria-pressed={!mic} aria-label={mic ? t('Mute microphone', 'كتم الميكروفون') : t('Unmute microphone', 'تشغيل الميكروفون')} onClick={() => setMic(on => !on)}>{mic ? <Mic size={20} /> : <MicOff size={20} />}</button>}
          {hasCamera && <button type="button" aria-pressed={!camera} aria-label={camera ? t('Turn camera off', 'إيقاف الكاميرا') : t('Turn camera on', 'تشغيل الكاميرا')} onClick={() => setCamera(on => !on)}>{camera ? <Video size={20} /> : <VideoOff size={20} />}</button>}
          <button type="button" aria-pressed={chatOpen} aria-label={unread ? t('Chat, {count} new', 'المحادثة، {count} جديد', { count: unread }) : t('Chat', 'المحادثة')} onClick={() => setChatOpen(open => !open)}><MessageCircle size={20} />{unread > 0 && <i>{unread}</i>}</button>
          <button type="button" className="slv-hang" aria-label={t('End call', 'إنهاء المكالمة')} onClick={() => setAsked(true)}><PhoneOff size={20} /></button>
        </div>
        {asked && <div className="slv-ask" role="alertdialog" aria-label={t('End the call?', 'إنهاء المكالمة؟')}>
          <b>{t('End the call?', 'إنهاء المكالمة؟')}</b>
          <button type="button" className="slv-hang" autoFocus onClick={call.end}>{t('End call', 'إنهاء المكالمة')}</button>
          <button type="button" onClick={() => setAsked(false)}>{t('Stay', 'البقاء')}</button>
        </div>}
      </div>
      {(showing || chatting || elsewhere) && <div className="slv-panel">
        {elsewhere && <div className="slv-notice"><p>{t('You opened this call in another tab.', 'فتحت هذه المكالمة في نافذة أخرى.')}</p><button type="button" className="sac-secondary" onClick={call.retryVideo}>{t('Continue here', 'أكمل هنا')}</button></div>}
        {broken && <div className="slv-notice">
          <p>{t('This network blocks video calls. Keep talking to {name} in the chat, or switch between Wi-Fi and mobile data and try again.', 'هذه الشبكة تمنع مكالمات الفيديو. أكمل حديثك مع {name} في المحادثة، أو بدّل بين الواي فاي وبيانات الهاتف وحاول مرة أخرى.', { name })}</p>
          <button type="button" className="sac-secondary" onClick={call.retryVideo}><RefreshCw size={16} />{t('Try video again', 'جرّب الفيديو مرة أخرى')}</button>
        </div>}
        {showing && !(chatOpen && !broken) && <SharedView show={live.show} screen={screen} hostName={name} />}
        {chatting && <div className="slv-chat-wrap">
          {!broken && <button type="button" className="slv-close" aria-label={t('Close the chat', 'إغلاق المحادثة')} onClick={() => setChatOpen(false)}><X size={18} /></button>}
          <CallChat messages={messages} me="guest" otherName={name} onSend={call.say} autoFocus={chatOpen} />
        </div>}
      </div>}
    </section>
  );
}
