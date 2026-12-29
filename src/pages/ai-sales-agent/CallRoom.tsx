import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, BadgeCheck, CalendarDays, Ear, FileSignature, FileText, Film, FolderOpen, Image as ImageIcon, Link2, Loader2, MessageCircle, Mic, MicOff, MonitorUp, Package, PhoneOff, Presentation, StopCircle, UserRound, Video, VideoOff, Volume2, X } from 'lucide-react';
import { sendAgreement } from './agreements';
import { TeamAgreement } from './AgreementSheet';
import { AnswersPanel } from './AnswersPanel';
import { CallChat } from './CallChat';
import { useChatTranslation } from './chatTranslation';
import { HostSession, type HostView } from './callSession';
import { openHost, randomKey, sendMessage, showToVisitor, watchMessages, type ChatMessage, type Shown } from './callStore';
import { askDesk, blanksIn, bookingLink, isFile, pictureAhead, rememberDevice, shownFrom, slidesOf, watchDeskCall, type CallRecord, type DeskSettings, type FolderItem, type ItemKind } from './desk';
import { agreementsOf, cameraError, deskError, money, sourceName, visitorName } from './deskText';
import { useCopy } from './copy';
import { EndingSoon, TimeLeft, useEndingSoon } from './EndingSoon';
import { BLANK, clock, secureUrl } from './format';
import { openDevice, trackOn } from './media';
import { AgentTalk, NotesList } from './NotesList';
import { ResultForm, type Notes } from './ResultForm';
import { isShowing, SharedView } from './SharedView';
import { StreamVideo } from './StreamVideo';
import { CoachNotes, RecordingLine, TeamBanner } from './TeamOnCall';
import { useCallRecorder } from './useCallRecorder';
import { useManager } from './useColleague';

type Panel = 'script' | 'answers' | 'folder' | 'chat' | 'customer';
const KIND_ICONS: Record<ItemKind, typeof FileText> = { slide: Presentation, image: ImageIcon, pdf: FileText, video: Film, file: FileText, offer: Package, agreement: FileSignature };
/** A bigger picture than this takes much longer to arrive and is no easier to read on the visitor's side. */
const SCREEN_SIZE = { width: { max: 1920 }, height: { max: 1200 }, frameRate: { ideal: 15, max: 15 } };
const canShareScreen = typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function';

/** The visitor's page also says when the salesperson's camera or microphone is off, and while it is recorded. */
const shownWith = (show: Shown, media: MediaStream, recording: Shown['recording'] = false): Shown => ({ ...show, ...(media.getVideoTracks().length ? {} : { cameraOff: true }), ...(trackOn(media, 'audio') ? {} : { micOff: true }), ...(recording ? { recording } : {}) });

/** The salesperson's side of a call. It stays alive while they look at other pages; `small` shows it as a corner tile. */
export function CallRoom({ callId, media, shown = {}, deskId, desk, small, onSmall, onClose }: { callId: string; media: MediaStream; shown?: Shown; deskId: string; desk: DeskSettings; small: boolean; onSmall: (small: boolean) => void; onClose: () => void }) {
  const { t } = useCopy();
  const [call, setCall] = useState<CallRecord | null | undefined>(undefined);
  const [view, setView] = useState<HostView | null>(null);
  // With nothing on the visitor's screen yet, the first slide is what most likely comes.
  const [show, setShow] = useState<Shown>(() => (isShowing(shown) ? shown : pictureAhead(slidesOf(desk), 0)));
  const [screen, setScreen] = useState<MediaStream | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [read, setRead] = useState(0);
  const [panel, setPanel] = useState<Panel>(desk.script.length ? 'script' : desk.items.length ? 'folder' : 'chat');
  const [step, setStep] = useState(0);
  const [mic, setMic] = useState(() => trackOn(media, 'audio'));
  const [camera, setCamera] = useState(() => media.getVideoTracks().length > 0);
  const [turning, setTurning] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const [asked, setAsked] = useState(false);
  const [ending, setEnding] = useState(false);
  const [notes, setNotes] = useState<Notes | null>(null);
  const [unblock, setUnblock] = useState<(() => void) | null>(null);
  const [onBlocked] = useState(() => (play: () => void) => setUnblock(() => play));
  const session = useRef<HostSession | null>(null);
  const sharing = useRef<MediaStream | null>(null);
  const showing = useRef(show), closed = useRef(false);
  useEffect(() => { showing.current = show; }, [show]);
  const over = call === null || call?.status === 'ended';
  const soon = useEndingSoon(call?.expiresAt, !over), reminder = <EndingSoon ending={soon} tip={t('Agree on the next step before it ends.', 'اتفق على الخطوة التالية قبل أن تنتهي.')} />;
  const askTranslation = useCallback((id: string, to: string) => askDesk<{ text: string }>('translate', { callId, id, to }), [callId]);
  const translation = useChatTranslation(messages, 'host', call?.translate, askTranslation);
  const manager = useManager(call, over, media, view?.remote ?? null), { team } = manager;
  const name = call ? visitorName(call, t) : t('Visitor', 'الزائر'), joined = team?.mode === 'join' ? team : null, [font] = useState(() => getComputedStyle(document.body).fontFamily || 'sans-serif');
  const { recording, stop: stopRecording } = useCallRecorder(callId, call?.record, over, { us: media, them: view?.remote ?? null, team: joined ? manager.stream : null }, {
    show, screen, people: [
      { who: 'us', name: call?.repName || t('Salesperson', 'موظف المبيعات'), stream: media }, ...(joined ? [{ who: 'team' as const, name: joined.name, stream: manager.cameraOff ? null : manager.stream }] : []),
      { who: 'them', name, stream: view?.remoteCamera ? view.remote : null },
    ],
    words: { font, now: t('Now', 'الآن'), withUs: t('With us', 'معنا'), onThisCall: t('On this call', 'سعر هذه المكالمة'), folder: t('Shared folder', 'مجلد مشترك'), film: t('Video', 'فيديو'), file: t('File', 'ملف'), link: t('Link', 'الرابط'), agreement: t('Agreement', 'اتفاق') },
  });
  const taped = useRef<Shown['recording']>(false);

  const fromAgent = Boolean(call?.agent), toldFirst = fromAgent || Boolean(call?.form);

  useEffect(() => watchDeskCall(deskId, callId, setCall), [deskId, callId]);
  // What the visitor already told the AI assistant, or wrote in a form, is read first.
  useEffect(() => { if (toldFirst) setPanel('customer'); }, [toldFirst]);
  useEffect(() => {
    const host = new HostSession(callId, media, setView, failure => console.warn('AI Sales Agent:', failure.message), {
      onVideo: (outcome, route) => {
        const report = () => askDesk('video', { callId, outcome, route });
        // Only counted for the results, so one more try is enough.
        void report().catch(() => new Promise(done => setTimeout(done, 3000)).then(report)).catch(() => undefined);
      },
    });
    session.current = host;
    closed.current = false;
    setView(host.view);
    openHost(callId, randomKey(), shownWith(showing.current, media)).catch(failure => setError(deskError(failure, t)));
    const stopChat = watchMessages(callId, next => { if (next.length) setMessages(next); }, () => undefined);
    return () => { closed.current = true; host.end(); stopChat(); sharing.current?.getTracks().forEach(track => track.stop()); sharing.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one connection for one call
  }, [callId, media]);
  useEffect(() => {
    if (!call?.answeredAt || over) return;
    const timer = window.setInterval(() => setSeconds((Date.now() - call.answeredAt) / 1000), 1000);
    return () => window.clearInterval(timer);
  }, [call?.answeredAt, over]);
  useEffect(() => { if (panel === 'chat' && !small) setRead(messages.length); }, [panel, small, messages.length]);
  // The room is over: the camera light goes off at once, before the notes are written.
  useEffect(() => { if (!over) return; closed.current = true; session.current?.end(); media.getTracks().forEach(track => track.stop()); sharing.current?.getTracks().forEach(track => track.stop()); onSmall(false); }, [over, media, onSmall]);
  // Closing the window by mistake would cut a customer off.
  useEffect(() => {
    if (over) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [over]);

  const put = useCallback((next: Shown) => {
    setShow(next);
    setError('');
    showToVisitor(callId, shownWith(next, media, taped.current)).catch(failure => setError(deskError(failure, t)));
  }, [callId, media, t]);
  // The visitor sees the red dot for exactly as long as it records.
  useEffect(() => {
    const now = recording === 'film' ? 'video' : recording === 'on';
    if (over || taped.current === now) return;
    taped.current = now;
    showToVisitor(callId, shownWith(showing.current, media, taped.current)).catch(() => undefined);
  }, [recording, over, callId, media]);
  // Off means off: the camera itself stops, so its light goes out. Turning it on asks for it again.
  const turnCamera = async () => {
    setError('');
    setTurning(true);
    try {
      const [old] = media.getVideoTracks(), track = old ? null : await openDevice('camera');
      if (old) { media.removeTrack(old); old.stop(); }
      if (track) { if (closed.current) return track.stop(); media.addTrack(track); }
      rememberDevice(callId, 'camera', Boolean(track));
      setCamera(Boolean(track));
      await Promise.all([session.current?.send('video', track), manager.send('video', track)]);
      await showToVisitor(callId, shownWith(showing.current, media, taped.current));
    } catch (failure) { setError(failure instanceof DOMException ? cameraError(failure, t, true) : deskError(failure, t)); } finally { setTurning(false); }
  };
  const turnMic = () => {
    const on = !mic;
    media.getAudioTracks().forEach(track => { track.enabled = on; });
    rememberDevice(callId, 'mic', on);
    setMic(on);
    void manager.send('audio', media.getAudioTracks()[0] ?? null);
    showToVisitor(callId, shownWith(showing.current, media, taped.current)).catch(failure => setError(deskError(failure, t)));
  };
  const stopScreen = useCallback(() => {
    sharing.current?.getTracks().forEach(track => track.stop());
    sharing.current = null;
    setScreen(null);
    void session.current?.shareScreen(null);
  }, []);
  const present = (next: Shown) => { if (sharing.current) stopScreen(); put(next); };
  // The customer moves on in the pipeline when an offer, a payment page or a calendar reaches their screen.
  const note = (what: 'offer' | 'sent', title: string) => void askDesk('shown', { callId, what, title: title.slice(0, 120) }).catch(() => undefined);
  const presentItem = (item: FolderItem) => { present(shownFrom(item, desk, deskId)); if (item.kind === 'offer') note(item.productId || item.url ? 'sent' : 'offer', item.title); };
  // The server writes this customer's own copy first. What it returns is the only thing the salesperson can show.
  const presentAgreement = async (item: FolderItem, customer: string, price: string) => { const sent = await sendAgreement(callId, item, customer, price); present({ kind: 'agreement', ...sent }); };
  const shareScreen = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: SCREEN_SIZE, audio: false });
      const [track] = stream.getVideoTracks();
      // Keeps small text sharp instead of keeping movement smooth.
      if ('contentHint' in track) track.contentHint = 'detail';
      track.onended = () => { stopScreen(); put({}); };
      sharing.current = stream;
      setScreen(stream);
      await session.current?.shareScreen(track);
      put({ screen: true });
    } catch (failure) {
      if ((failure as DOMException).name !== 'NotAllowedError') setError(t('Your screen could not be shared.', 'تعذرت مشاركة الشاشة.'));
    }
  };
  const finish = async () => {
    setAsked(false);
    setEnding(true);
    try { await askDesk('finish', { callId }); } catch (failure) { setError(deskError(failure, t)); setEnding(false); }
  };

  const slides = useMemo(() => slidesOf(desk), [desk]);
  const files = useMemo(() => desk.items.filter(isFile), [desk.items]);
  const answers = useMemo(() => desk.answers.filter(row => !row.draft), [desk.answers]);
  const booking = desk.fallbacks.find(row => row.kind === 'booking')?.slug;
  const slideAt = slides.findIndex(item => item.id === show.id && show.kind === 'slide');
  const unread = panel === 'chat' && !small ? 0 : messages.slice(read).filter(message => message.from === 'guest').length;
  const phase = view?.phase ?? 'waiting';
  const status = {
    waiting: t('Waiting for them to connect', 'في انتظار اتصال الزائر'), connecting: t('Connecting…', 'جارٍ الاتصال…'), live: clock(seconds),
    reconnecting: t('Reconnecting…', 'جارٍ إعادة الاتصال…'), blocked: t('Video blocked. Use the chat.', 'الفيديو محجوب. استخدم المحادثة.'),
  }[phase];

  const paid = call?.payment?.status === 'Paid' ? t('Paid {amount}', 'تم دفع {amount}', { amount: money(call.payment.amount, call.payment.currency) }) : call?.payment?.status === 'Pending' ? t('They sent an order. Check the payment.', 'أرسل الزائر طلبًا. راجع الدفع.') : call?.booking?.status === 'Booked' ? t('They booked a time.', 'حجز الزائر موعدًا.') : '';

  const agreements = call ? agreementsOf(call) : [], signed = agreements.find(row => row.status === 'signed');
  const onScreen = show.kind === 'agreement' ? agreements.find(row => row.id === show.id) : undefined;

  if (over && call === null) return null;
  if (over && call) return (
    <div className="sdk-room sdk-room-over" role="dialog" aria-modal="true" aria-label={t('Call result', 'نتيجة المكالمة')}>
      <div className="sdk-result-card">
        {call.reason !== 'rep' && <p className="sdk-ended">{call.reason === 'visitor' ? t('The visitor ended the call.', 'أنهى الزائر المكالمة.') : call.reason === 'time-limit' ? t('The call reached its time limit.', 'وصلت المكالمة إلى الحد الأقصى.') : t('The connection was lost.', 'انقطع الاتصال.')}</p>}
        <ResultForm call={call} currency={desk.currency} notes={notes ?? undefined} onDone={onClose} />
      </div>
    </div>
  );
  if (small) return (<>{reminder}
    <button type="button" className="sdk-mini" data-sound-only={!view?.remoteCamera} onClick={() => onSmall(false)} aria-label={t('Return to the call with {name}', 'العودة إلى المكالمة مع {name}', { name })}>
      {view?.remote && <StreamVideo stream={view.remote} className="sdk-mini-video" />}
      {!(view?.remote && view.remoteCamera) && <span className="slv-letter">{[...name][0]}</span>}
      {team && <Ear size={18} className="sdk-mini-ear" aria-label={t('Your manager {name} is on this call', 'مديرك {name} في هذه المكالمة', { name: team.name })} />}
      {team && (team.mode === 'join' || team.voice) && manager.stream && <StreamVideo stream={manager.stream} className="sdk-hidden" />}
      <span data-live={phase === 'live'}>{status}{unread > 0 && <i>{unread}</i>}</span>
    </button>
  </>);

  const tabs: [Panel, string][] = [['script', t('Script', 'النص')], ...(answers.length ? [['answers', t('Answers', 'الإجابات')] as [Panel, string]] : []), ['folder', t('Folder', 'المجلد')], ['chat', t('Chat', 'المحادثة')], ['customer', t('Customer', 'العميل')]];
  const current = desk.script[Math.min(step, desk.script.length - 1)];
  return (
    <div className="sdk-room" role="dialog" aria-modal="true" aria-label={t('On a call with {name}', 'مكالمة مع {name}', { name })}>
      {reminder}
      <header className="sdk-room-head">
        <b>{t('On a call with {name}', 'مكالمة مع {name}', { name })}</b>
        <span className="sdk-live" data-live={phase === 'live'} role="status">{status}</span>
        <TimeLeft ending={soon} />
        <RecordingLine recording={recording} onStop={stopRecording} />
        {paid && <span className="sdk-paid" role="status"><BadgeCheck size={17} />{paid}</span>}
        {signed && <span className="sdk-paid" role="status"><FileSignature size={17} />{t('Signed: {title}', 'تم التوقيع: {title}', { title: signed.title })}</span>}
        <button type="button" className="sdk-text" onClick={() => onSmall(true)}>{t('Back to the call desk', 'العودة إلى مكتب المكالمات')}</button>
      </header>
      {error && <p className="sac-error" role="alert">{error}</p>}
      {team && <TeamBanner callId={callId} team={team} name={name} />}
      <div className="sdk-room-grid">
        <section className="sdk-board" aria-label={t('What they see', 'ما يراه الزائر')}>
          <div className="sdk-board-head">
            <span>{isShowing(show) ? t('They see this', 'يرى الزائر هذا الآن') : !mic ? t('They cannot hear you. Your microphone is off.', 'لا يسمعك الزائر. الميكروفون مغلق.') : camera ? t('They see only you', 'يراك الزائر فقط') : t('They hear you. Your camera is off.', 'يسمعك الزائر. الكاميرا مغلقة.')}</span>
            {isShowing(show) && <button type="button" className="sac-secondary" onClick={() => present({})}><StopCircle size={16} />{show.screen ? t('Stop sharing', 'إيقاف المشاركة') : t('Hide it', 'إخفاء')}</button>}
          </div>
          <div className="sdk-board-body" data-empty={!isShowing(show)}>
            {isShowing(show) ? <SharedView show={show} screen={screen} hostName={t('You', 'أنت')} agreement={show.id && <TeamAgreement key={show.id} id={show.id} status={onScreen?.status} />} /> : view?.remote && view.remoteCamera ? <StreamVideo stream={view.remote} muted className="sdk-big" /> : <p>{phase === 'live' ? t('Their camera is off', 'كاميرا الزائر مغلقة') : status}</p>}
          </div>
          {slides.length > 0 && !show.screen && <div className="sdk-slides">
            <button type="button" className="sac-secondary" disabled={slideAt <= 0} onClick={() => present(shownFrom(slides[slideAt - 1], desk, deskId))}><ArrowLeft size={16} className="slv-flip" />{t('Back', 'السابق')}</button>
            <span>{slideAt < 0 ? t('Slides: {count}', 'الشرائح: {count}', { count: slides.length }) : t('Slide {at} of {count}', 'شريحة {at} من {count}', { at: slideAt + 1, count: slides.length })}</span>
            <button type="button" className="sac-primary" disabled={slideAt >= slides.length - 1} onClick={() => present(shownFrom(slides[slideAt + 1], desk, deskId))}>{slideAt < 0 ? t('Show slides', 'اعرض الشرائح') : t('Next', 'التالي')}<ArrowRight size={16} className="slv-flip" /></button>
          </div>}
        </section>
        <aside className="sdk-people">
          <div className="sdk-face" data-live={phase === 'live'} data-sound-only={!view?.remoteCamera}>
            {view?.remote && <StreamVideo stream={view.remote} className="sdk-face-video" onBlocked={onBlocked} />}
            {!(view?.remote && view.remoteCamera) && <span className="slv-letter">{[...name][0]}</span>}
            <b>{view && !view.remoteMic && phase === 'live' && <MicOff size={14} aria-label={t('Microphone off', 'الميكروفون مغلق')} />}<bdi>{name}</bdi></b>
            {unblock && <button type="button" className="sac-unblock" onClick={() => { unblock(); setUnblock(null); }}><Volume2 size={17} />{t('Turn on the sound', 'شغّل الصوت')}</button>}
          </div>
          <div className="sdk-face" data-off={!camera}>{camera ? <StreamVideo stream={media} muted className="sdk-face-video sdk-mirror" /> : <VideoOff size={26} aria-hidden="true" />}<b>{t('You', 'أنت')}</b></div>
          {team?.mode === 'join' && <div className="sdk-face" data-off={!manager.stream || manager.cameraOff}>{manager.stream && <StreamVideo stream={manager.stream} className="sdk-face-video" onBlocked={onBlocked} />}{(!manager.stream || manager.cameraOff) && <span className="slv-letter">{[...team.name][0]}</span>}<b><bdi>{team.name}</bdi></b></div>}
          {team?.mode === 'listen' && team.voice && manager.stream && <StreamVideo stream={manager.stream} className="sdk-hidden" onBlocked={onBlocked} />}
          <div className="sdk-tools">
            <button type="button" aria-pressed={!mic} aria-label={mic ? t('Mute microphone', 'كتم الميكروفون') : t('Unmute microphone', 'تشغيل الميكروفون')} onClick={turnMic}>{mic ? <Mic size={20} /> : <MicOff size={20} />}</button>
            <button type="button" aria-pressed={!camera} disabled={turning} aria-label={camera ? t('Turn camera off', 'إيقاف الكاميرا') : t('Turn camera on', 'تشغيل الكاميرا')} onClick={() => void turnCamera()}>{camera ? <Video size={20} /> : <VideoOff size={20} />}</button>
            <button type="button" aria-label={unread ? t('Chat, {count} new', 'المحادثة، {count} جديد', { count: unread }) : t('Open the chat', 'افتح المحادثة')} onClick={() => setPanel('chat')}><MessageCircle size={20} />{unread > 0 && <i>{unread}</i>}</button>
          </div>
          {canShareScreen && !show.screen && <button type="button" className="sac-primary sdk-wide" onClick={() => void shareScreen()}><MonitorUp size={17} />{t('Share my screen', 'مشاركة شاشتي')}</button>}
          {files.length > 0 && show.kind !== 'folder' && <button type="button" className="sac-secondary sdk-wide" onClick={() => present({ kind: 'folder', title: '', files: files.map(({ id, kind, title, url }) => ({ id, kind, title, url })) })}><FolderOpen size={17} />{t('Share the folder', 'مشاركة المجلد')}</button>}
          {booking && <button type="button" className="sac-secondary sdk-wide" onClick={() => { present({ kind: 'link', title: t('Pick a time', 'اختر موعدًا'), url: bookingLink(booking), button: t('Open the calendar', 'افتح التقويم') }); note('sent', t('Pick a time', 'اختر موعدًا')); }}><CalendarDays size={17} />{t('Send the calendar', 'أرسل التقويم')}</button>}
          {asked ? <div className="sdk-ask" role="alertdialog" aria-label={t('End the call?', 'إنهاء المكالمة؟')}><b>{t('End the call?', 'إنهاء المكالمة؟')}</b><button type="button" className="sdk-end" autoFocus onClick={() => void finish()}>{t('End call', 'إنهاء المكالمة')}</button><button type="button" className="sac-secondary" onClick={() => setAsked(false)}>{t('Stay', 'البقاء')}</button></div>
            : <button type="button" className="sdk-end sdk-wide" disabled={ending} onClick={() => setAsked(true)}>{ending ? <Loader2 size={17} className="sac-spin" /> : <PhoneOff size={17} />}{t('End the call', 'إنهاء المكالمة')}</button>}
        </aside>
        <section className="sdk-side">
          <CoachNotes notes={call?.coachNotes ?? []} />
          <div className="sdk-tabs" role="tablist">{tabs.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={panel === key} onClick={() => setPanel(key)}>{label}{key === 'chat' && unread > 0 && <i>{unread}</i>}</button>)}</div>
          {panel === 'script' && (current ? <div className="sdk-script">
            <article><p className="slv-eyebrow">{t('Step {at} of {count}', 'خطوة {at} من {count}', { at: Math.min(step, desk.script.length - 1) + 1, count: desk.script.length })}</p><h3 dir="auto">{current.title}</h3><p dir="auto">{current.text}</p>
              {desk.script[step + 1] && <small>{t('Up next: {title}', 'التالي: {title}', { title: desk.script[step + 1].title })}</small>}</article>
            <footer><button type="button" className="sac-secondary" disabled={step <= 0} onClick={() => setStep(value => value - 1)}>{t('Back', 'السابق')}</button><button type="button" className="sac-primary" disabled={step >= desk.script.length - 1} onClick={() => setStep(value => value + 1)}>{t('Next', 'التالي')}<ArrowRight size={16} className="slv-flip" /></button></footer>
          </div> : <p className="sdk-none">{t('No script yet. Add one in Sales folder.', 'لا يوجد نص بعد. أضفه من مجلد المبيعات.')}</p>)}
          {panel === 'answers' && <AnswersPanel callId={callId} answers={answers} />}
          {panel === 'folder' && <FolderPanel items={desk.items} shown={onScreen?.itemId ?? show.id} customer={notes?.name || call?.visitor.name || ''} onShow={presentItem} onAgreement={presentAgreement} onLink={link => { present(link); note('sent', link.title ?? ''); }} />}
          {panel === 'chat' && <CallChat messages={messages} me="host" otherName={name} onSend={text => sendMessage(callId, 'host', text)} translation={translation} />}
          {panel === 'customer' && call && <CustomerPanel call={call} notes={notes} onNotes={setNotes} />}
        </section>
      </div>
    </div>
  );
}

function FolderPanel({ items, shown, customer, onShow, onAgreement, onLink }: { items: FolderItem[]; shown?: string; customer: string; onShow: (item: FolderItem) => void; onAgreement: (item: FolderItem, customer: string, price: string) => Promise<void>; onLink: (show: Shown) => void }) {
  const { t } = useCopy();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [bad, setBad] = useState(false);
  const [filling, setFilling] = useState<{ item: FolderItem; name: string; price: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = (event: FormEvent) => {
    event.preventDefault();
    const address = secureUrl(url.trim());
    if (!address) return setBad(true);
    onLink({ kind: 'link', title: title.trim().slice(0, 120) || t('Open this link', 'افتح هذا الرابط'), url: address });
    setOpen(false); setTitle(''); setUrl(''); setBad(false);
  };
  const fill = async (event: FormEvent) => {
    event.preventDefault();
    if (!filling) return;
    setBusy(true);
    setError('');
    try { await onAgreement(filling.item, filling.name.trim(), filling.price.trim()); setFilling(null); } catch (failure) { setError(deskError(failure, t)); } finally { setBusy(false); }
  };
  const press = (item: FolderItem) => { setError(''); if (item.kind === 'agreement') setFilling({ item, name: customer, price: item.price ?? '' }); else { setFilling(null); onShow(item); } };
  return (
    <div className="sdk-folder">
      {!items.length && <p className="sdk-none">{t('The sales folder is empty. Add prices, files and offers in Sales folder.', 'مجلد المبيعات فارغ. أضف الأسعار والملفات والعروض من مجلد المبيعات.')}</p>}
      <ul>{items.map(item => { const Icon = KIND_ICONS[item.kind]; const open = item.kind !== 'agreement' && blanksIn(item).length > 0; return <li key={item.id}><button type="button" aria-pressed={shown === item.id} disabled={open} onClick={() => press(item)}><span className="slv-file-icon"><Icon size={17} /></span><b><bdi>{item.title.replace(BLANK, '$1')}</bdi></b><small>{open ? t('Not finished', 'غير مكتمل') : shown === item.id ? t('Showing', 'معروض') : item.kind === 'offer' ? item.price || t('Offer', 'عرض') : item.kind === 'agreement' ? t('To sign', 'للتوقيع') : t('Show', 'اعرض')}</small></button>
        {filling?.item.id === item.id && <form onSubmit={event => void fill(event)}>
          <button type="button" className="slv-close" aria-label={t('Close', 'إغلاق')} onClick={() => setFilling(null)}><X size={17} /></button>
          <label>{t('Customer\'s name', 'اسم العميل')}<input required autoFocus maxLength={120} dir="auto" value={filling.name} onChange={event => setFilling({ ...filling, name: event.target.value })} /></label>
          <label>{t('Price', 'السعر')}<input maxLength={60} dir="auto" value={filling.price} onChange={event => setFilling({ ...filling, price: event.target.value })} /></label>
          {error && <p className="sac-error" role="alert">{error}</p>}
          <button type="submit" className="sac-primary" disabled={busy}>{busy && <Loader2 size={16} className="sac-spin" />}{t('Show it to them', 'اعرضه للزائر')}</button>
        </form>}</li>; })}</ul>
      {open ? <form onSubmit={send}>
        <button type="button" className="slv-close" aria-label={t('Close', 'إغلاق')} onClick={() => setOpen(false)}><X size={17} /></button>
        <label>{t('Text on the screen', 'النص الظاهر')}<input value={title} maxLength={120} dir="auto" placeholder={t('Pay here', 'ادفع من هنا')} onChange={event => setTitle(event.target.value)} /></label>
        <label>{t('Link', 'الرابط')}<input value={url} dir="ltr" inputMode="url" placeholder="https://" required onChange={event => { setUrl(event.target.value); setBad(false); }} /></label>
        {bad && <p className="sac-error" role="alert">{t('The link must start with https.', 'يجب أن يبدأ الرابط بـ https.')}</p>}
        <button type="submit" className="sac-primary">{t('Show it to them', 'اعرضه للزائر')}</button>
      </form> : <button type="button" className="sac-secondary sdk-wide" onClick={() => setOpen(true)}><Link2 size={16} />{t('Send another link', 'أرسل رابطًا آخر')}</button>}
    </div>
  );
}

function CustomerPanel({ call, notes, onNotes }: { call: CallRecord; notes: Notes | null; onNotes: (notes: Notes) => void }) {
  const { t } = useCopy();
  const value = notes ?? { name: call.visitor.name ?? '', phone: call.visitor.phone ?? '', email: call.visitor.email ?? '', note: '' };
  const field = (key: keyof Notes) => ({ value: value[key], onChange: (event: { target: { value: string } }) => onNotes({ ...value, [key]: event.target.value }) });
  return (
    <div className="sdk-customer">
      {call.agent && <section className="sdk-from-agent"><h3>{t('What {name} (AI) learned', 'ما عرفه {name} (ذكاء اصطناعي)', { name: call.agentName ?? '' })}</h3><NotesList notes={call.notes} seen={call.seen} /><AgentTalk call={call} open={!call.notes || !Object.keys(call.notes).length} /></section>}
      {call.form && <section className="sdk-from-agent"><h3>{t('What they wrote in “{form}”', 'ما كتبه في «{form}»', { form: call.form.title })}</h3><dl className="sdk-notes">{call.form.answers.map(({ label, value: words }, at) => <div key={at}><dt dir="auto">{label}</dt><dd dir="auto">{words}</dd></div>)}</dl></section>}
      <p><UserRound size={16} />{t('From: {source}', 'المصدر: {source}', { source: sourceName(call.source, t) })}</p>
      {call.visitor.device && <p><Video size={16} /><bdi>{call.visitor.device}</bdi></p>}
      <label>{t('Name', 'الاسم')}<input maxLength={120} dir="auto" {...field('name')} /></label>
      <label>{t('Phone', 'الهاتف')}<input type="tel" dir="ltr" maxLength={40} {...field('phone')} /></label>
      <label>{t('Email', 'البريد الإلكتروني')}<input type="email" dir="ltr" maxLength={254} {...field('email')} /></label>
      <label>{t('Notes', 'ملاحظات')}<textarea rows={5} dir="auto" maxLength={2000} {...field('note')} /></label>
      <small>{t('Saved with the result when the call ends.', 'تُحفظ مع النتيجة عند انتهاء المكالمة.')}</small>
    </div>
  );
}
