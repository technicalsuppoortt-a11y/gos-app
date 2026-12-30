import { useEffect, useState } from 'react';
import { ChevronDown, MessageCircle, MicOff, PhoneOff, RefreshCw, Volume2, X } from 'lucide-react';
import { AgreementSign } from './AgreementSign';
import { CallChat } from './CallChat';
import { useChatTranslation } from './chatTranslation';
import { useCopy } from './copy';
import { TimeLeft, type Ending } from './EndingSoon';
import { clock } from './format';
import { canOpenDevices } from './media';
import { DeviceButtons, deviceWords } from './JoinSwitches';
import { BookingFrame } from './BookingFrame';
import { isShowing, SharedView, useAhead } from './SharedView';
import { StreamVideo } from './StreamVideo';
import type { PublicDesk } from './liveApi';
import { RecordMark, RecordQuestion } from './RecordQuestion';
import type { VisitorCall } from './useVisitorCall';

/** The visitor's call: the salesperson on top, and what they show, or the chat, below. */
export function LiveCall({ call, desk, ending, onMinimise }: { call: VisitorCall; desk: PublicDesk; ending: Ending | null; onMinimise: () => void }) {
  const { t } = useCopy();
  const { local, remote, screen, live, video, messages, since } = call;
  const translation = useChatTranslation(messages, 'guest', live.translate, call.translate);
  const [chatOpen, setChatOpen] = useState(false);
  const [read, setRead] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [unblock, setUnblock] = useState<(() => void) | null>(null);
  const [onBlocked] = useState(() => (play: () => void) => setUnblock(() => play));
  const [asked, setAsked] = useState(false);
  const broken = video === 'failed', elsewhere = video === 'busy';
  const booking = live.show.kind === 'booking' && live.show.slug;
  const showing = isShowing(live.show), unseen = Boolean(live.show.cameraOff), chatting = chatOpen || broken;
  const name = live.hostName || desk.name;
  const unread = chatting ? 0 : messages.slice(read).filter(message => message.from === 'host').length;

  useAhead(live.show);
  useEffect(() => { if (chatting) setRead(messages.length); }, [chatting, messages.length]);
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((Date.now() - since) / 1000), 1000);
    return () => window.clearInterval(timer);
  }, [since]);

  const status = video === 'live' ? clock(seconds) : video === 'reconnecting' ? t('Reconnecting…', 'جارٍ إعادة الاتصال…') : broken ? t('No video', 'بدون فيديو') : t('Connecting…', 'جارٍ الاتصال…');
  return (
    <section className="slv-call" data-split={showing || chatting} data-booking={Boolean(booking) && !live.show.screen} aria-label={t('Video call', 'مكالمة فيديو')}>
      <div className="slv-video" data-live={video === 'live'}>
        {remote && !broken && <StreamVideo stream={remote} className="slv-remote" onBlocked={onBlocked} />}
        {(!remote || broken || unseen) && <div className="slv-cover" data-solid={unseen}><span className="slv-letter">{[...name][0] ?? ''}</span>{unseen && !broken && <small>{t('{name} is talking to you without a camera', '{name} يتحدث معك بدون كاميرا', { name })}</small>}</div>}
        <header>
          <button type="button" className="slv-minimise" aria-label={t('Back to the page', 'العودة إلى الصفحة')} onClick={onMinimise}><ChevronDown size={18} /></button>
          <b><bdi>{name}</bdi></b>
          {live.show.micOff && !broken && <span className="slv-quiet"><MicOff size={14} aria-hidden="true" />{t('Microphone off', 'الميكروفون مغلق')}</span>}
          <span role="status" data-live={video === 'live'}>{status}</span>
          <TimeLeft ending={ending} />
        </header>
        {local && call.devices.camera && !broken && <div className="slv-self"><StreamVideo stream={local} muted className="slv-self-video" /></div>}
        {call.deviceProblem && <p className="slv-device-note" role="alert">{deviceWords(call.deviceProblem, t)}</p>}
        {live.team && <div className="slv-colleague" role="group" aria-label={t('{name} is on the call too', '{name} معكم في المكالمة أيضًا', { name: live.team.name })}>{call.colleague && <StreamVideo stream={call.colleague} className="slv-colleague-video" onBlocked={onBlocked} />}{(!call.colleague || call.colleagueUnseen) && <span className="slv-letter">{[...live.team.name][0]}</span>}<b><bdi>{live.team.name}</bdi></b></div>}
        <div className="slv-notes"><RecordMark call={call} />{live.mayListen && !live.team && <span>{t('A colleague may listen', 'قد يستمع زميل')}</span>}</div>
        <RecordQuestion call={call} desk={desk} />
        {unblock && <button type="button" className="sac-unblock" onClick={() => { unblock(); setUnblock(null); }}><Volume2 size={18} />{t('Tap to turn on the sound', 'اضغط لتشغيل الصوت')}</button>}
        <div className="slv-controls">
          {!broken && canOpenDevices() && <DeviceButtons call={call} />}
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
        {/* Half a booking is not thrown away when they open the chat for a moment. */}
        {showing && (booking || !(chatOpen && !broken)) && <div className="slv-kept" hidden={chatOpen && !broken}><SharedView show={live.show} screen={screen} hostName={name} booking={booking && <BookingFrame key={booking} slug={booking} visitor={live.show.visitor} onNews={call.onBooking} />} agreement={call.call && live.show.id && <AgreementSign key={live.show.id} inCall access={{ id: live.show.id, deskId: call.call.deskId, callId: call.call.callId, guest: call.call.guest }} />} /></div>}
        {chatting && <div className="slv-chat-wrap">
          {!broken && <button type="button" className="slv-close" aria-label={t('Close the chat', 'إغلاق المحادثة')} onClick={() => setChatOpen(false)}><X size={18} /></button>}
          <CallChat messages={messages} me="guest" otherName={name} onSend={call.say} autoFocus={chatOpen} translation={translation} />
        </div>}
      </div>}
    </section>
  );
}
