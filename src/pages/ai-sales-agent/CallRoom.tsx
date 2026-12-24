import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, BadgeCheck, CalendarDays, FileText, Film, FolderOpen, Image as ImageIcon, Link2, Loader2, MessageCircle, Mic, MicOff, MonitorUp, Package, PhoneOff, Presentation, StopCircle, UserRound, Video, VideoOff, Volume2, X } from 'lucide-react';
import { CallChat } from './CallChat';
import { HostSession, type HostView } from './callSession';
import { openHost, randomKey, sendMessage, showToVisitor, watchMessages, type ChatMessage, type Shown } from './callStore';
import { askDesk, bookingLink, isFile, shownFrom, watchDeskCall, type CallRecord, type DeskSettings, type FolderItem, type ItemKind } from './desk';
import { deskError, money, sourceName, visitorName } from './deskText';
import { useCopy } from './copy';
import { clock, secureUrl } from './format';
import { trackOn } from './media';
import { AgentTalk, NotesList } from './NotesList';
import { ResultForm, type Notes } from './ResultForm';
import { isShowing, SharedView } from './SharedView';
import { StreamVideo } from './StreamVideo';

type Panel = 'script' | 'folder' | 'chat' | 'customer';
const KIND_ICONS: Record<ItemKind, typeof FileText> = { slide: Presentation, image: ImageIcon, pdf: FileText, video: Film, file: FileText, offer: Package };
const canShareScreen = typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function';

/** The salesperson's side of a call. It stays alive while they look at other pages; `small` shows it as a corner tile. */
export function CallRoom({ callId, media, shown = {}, deskId, desk, small, onSmall, onClose }: { callId: string; media: MediaStream; shown?: Shown; deskId: string; desk: DeskSettings; small: boolean; onSmall: (small: boolean) => void; onClose: () => void }) {
  const { t } = useCopy();
  const [call, setCall] = useState<CallRecord | null | undefined>(undefined);
  const [view, setView] = useState<HostView | null>(null);
  const [show, setShow] = useState<Shown>(shown);
  const [screen, setScreen] = useState<MediaStream | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [read, setRead] = useState(0);
  const [panel, setPanel] = useState<Panel>(desk.script.length ? 'script' : desk.items.length ? 'folder' : 'chat');
  const [step, setStep] = useState(0);
  const [mic, setMic] = useState(() => trackOn(media, 'audio'));
  const [camera, setCamera] = useState(() => trackOn(media, 'video'));
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const [asked, setAsked] = useState(false);
  const [ending, setEnding] = useState(false);
  const [notes, setNotes] = useState<Notes | null>(null);
  const [unblock, setUnblock] = useState<(() => void) | null>(null);
  const [onBlocked] = useState(() => (play: () => void) => setUnblock(() => play));
  const session = useRef<HostSession | null>(null);
  const sharing = useRef<MediaStream | null>(null);
  const over = call === null || call?.status === 'ended';

  const fromAgent = Boolean(call?.agent);

  useEffect(() => watchDeskCall(deskId, callId, setCall), [deskId, callId]);
  // Someone who takes over from the AI assistant first reads what it found out.
  useEffect(() => { if (fromAgent) setPanel('customer'); }, [fromAgent]);
  useEffect(() => {
    const host = new HostSession(callId, media, setView, failure => console.warn('AI Sales Agent:', failure.message), {
      onVideo: (outcome, route) => {
        const report = () => askDesk('video', { callId, outcome, route });
        // Only counted for the results, so one more try is enough.
        void report().catch(() => new Promise(done => setTimeout(done, 3000)).then(report)).catch(() => undefined);
      },
    });
    session.current = host;
    setView(host.view);
    openHost(callId, randomKey(), shown).catch(failure => setError(deskError(failure, t)));
    const stopChat = watchMessages(callId, next => { if (next.length) setMessages(next); }, () => undefined);
    return () => { host.end(); stopChat(); sharing.current?.getTracks().forEach(track => track.stop()); sharing.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one connection for one call
  }, [callId, media]);
  useEffect(() => {
    if (!call?.answeredAt || over) return;
    const timer = window.setInterval(() => setSeconds((Date.now() - call.answeredAt) / 1000), 1000);
    return () => window.clearInterval(timer);
  }, [call?.answeredAt, over]);
  useEffect(() => { media.getAudioTracks().forEach(track => { track.enabled = mic; }); }, [media, mic]);
  useEffect(() => { media.getVideoTracks().forEach(track => { track.enabled = camera; }); }, [media, camera]);
  useEffect(() => { if (panel === 'chat' && !small) setRead(messages.length); }, [panel, small, messages.length]);
  // The room is over: the camera light goes off at once, before the notes are written.
  useEffect(() => { if (!over) return; session.current?.end(); media.getTracks().forEach(track => track.stop()); sharing.current?.getTracks().forEach(track => track.stop()); onSmall(false); }, [over, media, onSmall]);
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
    showToVisitor(callId, next).catch(failure => setError(deskError(failure, t)));
  }, [callId, t]);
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
  const shareScreen = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15 } }, audio: false });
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

  const slides = useMemo(() => desk.items.filter(item => item.kind === 'slide'), [desk.items]);
  const files = useMemo(() => desk.items.filter(isFile), [desk.items]);
  const booking = desk.fallbacks.find(row => row.kind === 'booking')?.slug;
  const slideAt = slides.findIndex(item => item.id === show.id && show.kind === 'slide');
  const name = call ? visitorName(call, t) : t('Visitor', 'الزائر');
  const unread = panel === 'chat' && !small ? 0 : messages.slice(read).filter(message => message.from === 'guest').length;
  const phase = view?.phase ?? 'waiting';
  const status = {
    waiting: t('Waiting for them to connect', 'في انتظار اتصال الزائر'), connecting: t('Connecting…', 'جارٍ الاتصال…'), live: clock(seconds),
    reconnecting: t('Reconnecting…', 'جارٍ إعادة الاتصال…'), blocked: t('Video blocked. Use the chat.', 'الفيديو محجوب. استخدم المحادثة.'),
  }[phase];

  const paid = call?.payment?.status === 'Paid' ? t('Paid {amount}', 'تم دفع {amount}', { amount: money(call.payment.amount, call.payment.currency) }) : call?.payment?.status === 'Pending' ? t('They sent an order. Check the payment.', 'أرسل الزائر طلبًا. راجع الدفع.') : call?.booking?.status === 'Booked' ? t('They booked a time.', 'حجز الزائر موعدًا.') : '';

  if (over && call === null) return null;
  if (over && call) return (
    <div className="sdk-room sdk-room-over" role="dialog" aria-modal="true" aria-label={t('Call result', 'نتيجة المكالمة')}>
      <div className="sdk-result-card">
        {call.reason !== 'rep' && <p className="sdk-ended">{call.reason === 'visitor' ? t('The visitor ended the call.', 'أنهى الزائر المكالمة.') : call.reason === 'time-limit' ? t('The call reached its time limit.', 'وصلت المكالمة إلى الحد الأقصى.') : t('The connection was lost.', 'انقطع الاتصال.')}</p>}
        <ResultForm call={call} currency={desk.currency} notes={notes ?? undefined} onDone={onClose} />
      </div>
    </div>
  );
  if (small) return (
    <button type="button" className="sdk-mini" data-sound-only={!view?.remoteCamera} onClick={() => onSmall(false)} aria-label={t('Return to the call with {name}', 'العودة إلى المكالمة مع {name}', { name })}>
      {view?.remote && <StreamVideo stream={view.remote} className="sdk-mini-video" />}
      {!(view?.remote && view.remoteCamera) && <span className="slv-letter">{[...name][0]}</span>}
      <span data-live={phase === 'live'}>{status}{unread > 0 && <i>{unread}</i>}</span>
    </button>
  );

  const tabs: [Panel, string][] = [['script', t('Script', 'النص')], ['folder', t('Folder', 'المجلد')], ['chat', t('Chat', 'المحادثة')], ['customer', t('Customer', 'العميل')]];
  const current = desk.script[Math.min(step, desk.script.length - 1)];
  return (
    <div className="sdk-room" role="dialog" aria-modal="true" aria-label={t('On a call with {name}', 'مكالمة مع {name}', { name })}>
      <header className="sdk-room-head">
        <b>{t('On a call with {name}', 'مكالمة مع {name}', { name })}</b>
        <span className="sdk-live" data-live={phase === 'live'} role="status">{status}</span>
        {paid && <span className="sdk-paid" role="status"><BadgeCheck size={17} />{paid}</span>}
        <button type="button" className="sdk-text" onClick={() => onSmall(true)}>{t('Back to the call desk', 'العودة إلى مكتب المكالمات')}</button>
      </header>
      {error && <p className="sac-error" role="alert">{error}</p>}
      <div className="sdk-room-grid">
        <section className="sdk-board" aria-label={t('What they see', 'ما يراه الزائر')}>
          <div className="sdk-board-head">
            <span>{isShowing(show) ? t('They see this', 'يرى الزائر هذا الآن') : t('They see only you', 'يراك الزائر فقط')}</span>
            {isShowing(show) && <button type="button" className="sac-secondary" onClick={() => present({})}><StopCircle size={16} />{show.screen ? t('Stop sharing', 'إيقاف المشاركة') : t('Hide it', 'إخفاء')}</button>}
          </div>
          <div className="sdk-board-body" data-empty={!isShowing(show)}>
            {isShowing(show) ? <SharedView show={show} screen={screen} hostName={t('You', 'أنت')} /> : view?.remote && view.remoteCamera ? <StreamVideo stream={view.remote} muted className="sdk-big" /> : <p>{phase === 'live' ? t('Their camera is off', 'كاميرا الزائر مغلقة') : status}</p>}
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
            <b><bdi>{name}</bdi></b>
            {unblock && <button type="button" className="sac-unblock" onClick={() => { unblock(); setUnblock(null); }}><Volume2 size={17} />{t('Turn on the sound', 'شغّل الصوت')}</button>}
          </div>
          <div className="sdk-face" data-off={!camera}><StreamVideo stream={media} muted className="sdk-face-video sdk-mirror" /><b>{t('You', 'أنت')}</b></div>
          <div className="sdk-tools">
            <button type="button" aria-pressed={!mic} aria-label={mic ? t('Mute microphone', 'كتم الميكروفون') : t('Unmute microphone', 'تشغيل الميكروفون')} onClick={() => setMic(on => !on)}>{mic ? <Mic size={20} /> : <MicOff size={20} />}</button>
            <button type="button" aria-pressed={!camera} aria-label={camera ? t('Turn camera off', 'إيقاف الكاميرا') : t('Turn camera on', 'تشغيل الكاميرا')} onClick={() => setCamera(on => !on)}>{camera ? <Video size={20} /> : <VideoOff size={20} />}</button>
            <button type="button" aria-label={unread ? t('Chat, {count} new', 'المحادثة، {count} جديد', { count: unread }) : t('Open the chat', 'افتح المحادثة')} onClick={() => setPanel('chat')}><MessageCircle size={20} />{unread > 0 && <i>{unread}</i>}</button>
          </div>
          {canShareScreen && !show.screen && <button type="button" className="sac-primary sdk-wide" onClick={() => void shareScreen()}><MonitorUp size={17} />{t('Share my screen', 'مشاركة شاشتي')}</button>}
          {files.length > 0 && show.kind !== 'folder' && <button type="button" className="sac-secondary sdk-wide" onClick={() => present({ kind: 'folder', title: '', files: files.map(({ id, kind, title, url }) => ({ id, kind, title, url })) })}><FolderOpen size={17} />{t('Share the folder', 'مشاركة المجلد')}</button>}
          {booking && <button type="button" className="sac-secondary sdk-wide" onClick={() => { present({ kind: 'link', title: t('Pick a time', 'اختر موعدًا'), url: bookingLink(booking), button: t('Open the calendar', 'افتح التقويم') }); note('sent', t('Pick a time', 'اختر موعدًا')); }}><CalendarDays size={17} />{t('Send the calendar', 'أرسل التقويم')}</button>}
          {asked ? <div className="sdk-ask" role="alertdialog" aria-label={t('End the call?', 'إنهاء المكالمة؟')}><b>{t('End the call?', 'إنهاء المكالمة؟')}</b><button type="button" className="sdk-end" autoFocus onClick={() => void finish()}>{t('End call', 'إنهاء المكالمة')}</button><button type="button" className="sac-secondary" onClick={() => setAsked(false)}>{t('Stay', 'البقاء')}</button></div>
            : <button type="button" className="sdk-end sdk-wide" disabled={ending} onClick={() => setAsked(true)}>{ending ? <Loader2 size={17} className="sac-spin" /> : <PhoneOff size={17} />}{t('End the call', 'إنهاء المكالمة')}</button>}
        </aside>
        <section className="sdk-side">
          <div className="sdk-tabs" role="tablist">{tabs.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={panel === key} onClick={() => setPanel(key)}>{label}{key === 'chat' && unread > 0 && <i>{unread}</i>}</button>)}</div>
          {panel === 'script' && (current ? <div className="sdk-script">
            <article><p className="slv-eyebrow">{t('Step {at} of {count}', 'خطوة {at} من {count}', { at: Math.min(step, desk.script.length - 1) + 1, count: desk.script.length })}</p><h3 dir="auto">{current.title}</h3><p dir="auto">{current.text}</p>
              {desk.script[step + 1] && <small>{t('Up next: {title}', 'التالي: {title}', { title: desk.script[step + 1].title })}</small>}</article>
            <footer><button type="button" className="sac-secondary" disabled={step <= 0} onClick={() => setStep(value => value - 1)}>{t('Back', 'السابق')}</button><button type="button" className="sac-primary" disabled={step >= desk.script.length - 1} onClick={() => setStep(value => value + 1)}>{t('Next', 'التالي')}<ArrowRight size={16} className="slv-flip" /></button></footer>
          </div> : <p className="sdk-none">{t('No script yet. Add one in Sales folder.', 'لا يوجد نص بعد. أضفه من مجلد المبيعات.')}</p>)}
          {panel === 'folder' && <FolderPanel items={desk.items} shown={show.id} onShow={presentItem} onLink={link => { present(link); note('sent', link.title ?? ''); }} />}
          {panel === 'chat' && <CallChat messages={messages} me="host" otherName={name} onSend={text => sendMessage(callId, 'host', text)} />}
          {panel === 'customer' && call && <CustomerPanel call={call} notes={notes} onNotes={setNotes} />}
        </section>
      </div>
    </div>
  );
}

function FolderPanel({ items, shown, onShow, onLink }: { items: FolderItem[]; shown?: string; onShow: (item: FolderItem) => void; onLink: (show: Shown) => void }) {
  const { t } = useCopy();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [bad, setBad] = useState(false);
  const send = (event: FormEvent) => {
    event.preventDefault();
    const address = secureUrl(url.trim());
    if (!address) return setBad(true);
    onLink({ kind: 'link', title: title.trim().slice(0, 120) || t('Open this link', 'افتح هذا الرابط'), url: address });
    setOpen(false); setTitle(''); setUrl(''); setBad(false);
  };
  return (
    <div className="sdk-folder">
      {!items.length && <p className="sdk-none">{t('The sales folder is empty. Add prices, files and offers in Sales folder.', 'مجلد المبيعات فارغ. أضف الأسعار والملفات والعروض من مجلد المبيعات.')}</p>}
      <ul>{items.map(item => { const Icon = KIND_ICONS[item.kind]; return <li key={item.id}><button type="button" aria-pressed={shown === item.id} onClick={() => onShow(item)}><span className="slv-file-icon"><Icon size={17} /></span><b><bdi>{item.title}</bdi></b><small>{shown === item.id ? t('Showing', 'معروض') : item.kind === 'offer' ? item.price || t('Offer', 'عرض') : t('Show', 'اعرض')}</small></button></li>; })}</ul>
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
