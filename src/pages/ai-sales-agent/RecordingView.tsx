import { useCallback, useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Maximize, Pause, Play, RefreshCw, Trash2, X } from 'lucide-react';
import { useCopy } from './copy';
import { askRecording, type CallRecord, type RecordedLine, type RecordingInfo } from './desk';
import { deskError } from './deskText';
import { clock, dateText, when } from './format';

const LOOK_MS = 5_000, AT_ONCE = 6, SPEEDS = [1, 1.5, 2];
/** Somewhere past the end. A recording that a browser recorded has no length in it, and going there makes the player find out. */
const PAST_THE_END = 1e7;

/** Fetches the small parts of one piece and puts them back together. */
async function pieceOf(callId: string, take: number, { parts, type }: RecordingInfo['takes'][number], there: (share: number) => void) {
  const bytes = new Array<Uint8Array<ArrayBuffer>>(parts);
  let next = 0, done = 0;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, parts) }, async () => {
    for (let n = next++; n < parts; n = next++) { bytes[n] = Uint8Array.from(atob((await askRecording<{ sound: string }>('sound', callId, { take, n })).sound), letter => letter.charCodeAt(0)); there(++done / parts); }
  }));
  return URL.createObjectURL(new Blob(bytes, { type }));
}

/** Who talked how much, as one bar. The numbers stand beside it, so nobody has to read the colours. */
export function TalkBar({ us, them, name }: { us: number; them: number; name: string }) {
  const { t } = useCopy(), share = Math.round((us / Math.max(1, us + them)) * 100);
  return (
    <div className="sdk-share-bar">
      <div aria-hidden="true"><i style={{ width: `${share}%` }} /><i /></div>
      <p><span><b dir="ltr">{share}%</b> <bdi>{name}</bdi></span><span>{t('Customer', 'العميل')} <b dir="ltr">{100 - share}%</b></span></p>
    </div>
  );
}

/** Press a recorded call to play it. Managers get every call; a salesperson gets their own. */
export function RecordingButton({ call, canManage, uid }: { call: CallRecord; canManage: boolean; uid: string }) {
  const { t } = useCopy(), [open, setOpen] = useState(false);
  if (call.recording?.state !== 'ready' || !canManage && call.repUid !== uid) return null;
  return <><button type="button" className="sdk-text" onClick={() => setOpen(true)}><Play size={15} />{call.recording.video ? t('Watch', 'شاهد') : t('Listen', 'استمع')}</button>{open && <RecordingView callId={call.id} canManage={canManage} onClose={() => setOpen(false)} />}</>;
}

export function RecordingView({ callId, line, canManage, onClose }: { callId: string; /** Starts at this line of the text. */ line?: number; canManage: boolean; onClose: () => void }) {
  const { t, ar, language } = useCopy();
  const [info, setInfo] = useState<RecordingInfo | null>(null);
  const [error, setError] = useState('');
  const [take, setTake] = useState(0);
  const [sounds, setSounds] = useState<Record<number, string>>({});
  const [ready, setReady] = useState(false);
  const [there, setThere] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState('');
  const player = useRef<HTMLVideoElement & HTMLAudioElement>(null), box = useRef<HTMLDivElement>(null), text = useRef<HTMLOListElement>(null);
  /** Where to go once the sound of the chosen piece is there. */
  const goal = useRef<{ at: number; play: boolean } | null>(null), started = useRef(false), addresses = useRef<string[]>([]), measuring = useRef(false);

  const look = useCallback(async () => { try { setInfo(await askRecording<RecordingInfo>('open', callId)); setError(''); } catch (failure) { setError(deskError(failure, t)); } }, [callId, t]);
  useEffect(() => { void look(); }, [look]);
  const writing = info?.text === 'waiting' || info?.text === 'working';
  useEffect(() => { if (!writing) return; const timer = window.setInterval(() => void look(), LOOK_MS); return () => window.clearInterval(timer); }, [writing, look]);
  useEffect(() => { box.current?.focus(); const made = addresses.current; return () => made.forEach(address => URL.revokeObjectURL(address)); }, []);

  const piece = info?.takes[take], source = sounds[take], film = Boolean(piece?.type.startsWith('video/')), pieces = info?.takes.length ?? 0;
  useEffect(() => {
    if (!piece?.parts || source) return;
    let open = true;
    setReady(false);
    setThere(0);
    pieceOf(callId, take, piece, share => { if (open) setThere(share); }).then(address => { addresses.current.push(address); if (open) setSounds(current => ({ ...current, [take]: address })); }).catch(failure => { if (open) setError(deskError(failure, t)); });
    return () => { open = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the parts of a finished recording do not change
  }, [callId, take, Boolean(piece), source]);

  const go = useCallback((next: number, seconds: number, play: boolean) => {
    const audio = player.current;
    goal.current = { at: seconds, play };
    if (next !== take) { setTake(next); setAt(seconds); setReady(false); return; }
    if (!audio || !ready) return;
    goal.current = null;
    audio.currentTime = seconds;
    setAt(seconds);
    if (play) void audio.play().catch(() => undefined);
  }, [take, ready]);
  const goLine = useCallback((row: RecordedLine, play = true) => { if (info) go(row.take, Math.max(0, (row.at - info.takes[row.take].at) / 1000 - 0.3), play); }, [info, go]);
  const settle = () => {
    const audio = player.current;
    if (!audio) return;
    if (!measuring.current && !Number.isFinite(audio.duration)) { measuring.current = true; audio.currentTime = PAST_THE_END; return; }
    measuring.current = false;
    const target = goal.current;
    goal.current = null;
    audio.currentTime = target?.at ?? 0;
    audio.playbackRate = speed;
    setReady(true);
    if (target?.play) void audio.play().catch(() => undefined);
  };
  // Opened from a line on the coaching page: go there once the text is known.
  useEffect(() => { if (line === undefined || started.current || !info?.lines[line]) return; started.current = true; goLine(info.lines[line]); }, [line, info, goLine]);

  const now = piece ? piece.at + at * 1000 : 0;
  const current = useMemo(() => { const lines = info ? [...info.before, ...info.lines] : []; let found = -1; lines.forEach((row, index) => { if (row.take === take && row.at - 350 <= now) found = index; }); return found; }, [info, take, now]);
  // Keeps the line that is spoken in view, but only while it plays, so nobody is pulled away from what they read.
  useEffect(() => { if (playing) text.current?.children[current]?.scrollIntoView({ block: 'nearest' }); }, [current, playing]);

  const toggle = () => { const audio = player.current; if (!audio) return; if (audio.paused) void audio.play().catch(() => undefined); else audio.pause(); };
  const act = async (what: 'delete' | 'text') => {
    setBusy(what);
    try { await askRecording(what, callId); if (what === 'delete') return onClose(); await look(); } catch (failure) { setError(deskError(failure, t)); }
    setBusy('');
  };
  const media = {
    ref: player, src: source, preload: 'auto', onLoadedMetadata: settle, onSeeked: () => { if (measuring.current) settle(); }, onPlay: () => setPlaying(true), onPause: () => setPlaying(false),
    onTimeUpdate: (event: SyntheticEvent<HTMLMediaElement>) => { if (!measuring.current) setAt(event.currentTarget.currentTime); },
    onEnded: () => { if (!measuring.current && take + 1 < pieces) go(take + 1, 0, true); }, onError: () => setError(t('This browser cannot play the recording. Try Chrome or Edge.', 'لا يستطيع هذا المتصفح تشغيل التسجيل. جرّب Chrome أو Edge.')),
  };
  const agent = info?.agentName || t('AI assistant', 'مساعد ذكي'), rep = info?.repName || (info?.takes.every(row => row.agent) ? agent : t('Salesperson', 'موظف المبيعات')), said = info ? [...info.before, ...(info.text === 'done' ? info.lines : [])] : [], seconds = info?.takes.reduce((sum, row) => sum + row.seconds, 0) ?? 0;

  return createPortal(
    <div className="sac-page sdk-layer" dir={ar ? 'rtl' : 'ltr'} lang={language}>
      <div className="sdk-room sdk-room-over" role="dialog" aria-modal="true" aria-label={t('Recording of a call', 'تسجيل مكالمة')} onKeyDown={event => { if (event.key === 'Escape') onClose(); }}>
        <div className="sdk-result-card sdk-recording" data-film={film} ref={box} tabIndex={-1}>
          <button type="button" className="slv-close" aria-label={t('Close', 'إغلاق')} onClick={onClose}><X size={18} /></button>
          {error && <p className="sac-error" role="alert">{error}</p>}
          {!info && !error && <p className="sdk-loading" role="status"><Loader2 size={22} className="sac-spin" />{t('Loading', 'جارٍ التحميل')}</p>}
          {info && <>
            <header><h2>{t('{rep} with {name}', '{rep} مع {name}', { rep, name: info.name || t('New visitor', 'زائر جديد') })}</h2><small>{[when(info.startedAt, language), clock(seconds)].join(' · ')}</small></header>
            {pieces > 1 && <div className="sdk-pieces" role="group" aria-label={t('Parts of the recording', 'أجزاء التسجيل')}>{info.takes.map((row, index) => <button key={index} type="button" aria-pressed={index === take} disabled={!row.parts} onClick={() => go(index, 0, playing)}>{t('Part {at}', 'الجزء {at}', { at: index + 1 })} · <bdi>{row.agent ? agent : rep}</bdi></button>)}</div>}
            {film && <div className="sdk-playback" data-ready={ready}>{source && <video key={source} {...media} playsInline onClick={toggle} />}{!ready && <p role="status"><Loader2 size={22} className="sac-spin" />{t('Loading', 'جارٍ التحميل')} <bdi dir="ltr">{Math.round(there * 100)}%</bdi></p>}</div>}
            <div className="sdk-player" data-film={film}>
              <button type="button" className="sdk-play" disabled={!ready} aria-label={playing ? t('Pause', 'إيقاف مؤقت') : t('Play', 'تشغيل')} onClick={toggle}>{!ready ? <Loader2 size={20} className="sac-spin" /> : playing ? <Pause size={20} /> : <Play size={20} />}</button>
              <input type="range" dir="ltr" min={0} max={Math.max(1, piece?.seconds ?? 1)} step={0.1} value={Math.min(at, piece?.seconds ?? 1)} disabled={!ready} aria-label={t('Place in the recording', 'الموضع في التسجيل')} aria-valuetext={clock(at)} onChange={event => go(take, Number(event.target.value), false)} />
              <span dir="ltr">{clock(at)} / {clock(piece?.seconds ?? 0)}</span>
              <button type="button" className="sdk-speed" aria-label={t('Speed: {speed}', 'السرعة: {speed}', { speed })} onClick={() => { const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; setSpeed(next); if (player.current) player.current.playbackRate = next; }}><bdi dir="ltr">{speed}×</bdi></button>
              {film ? <button type="button" className="sdk-full" disabled={!ready} aria-label={t('Full screen', 'ملء الشاشة')} onClick={() => void player.current?.requestFullscreen?.().catch(() => undefined)}><Maximize size={19} /></button> : source && <audio key={source} {...media} />}
            </div>
            <TalkBar us={info.talk.us} them={info.talk.them} name={rep} />

            {writing && <p className="sdk-info" role="status"><Loader2 size={16} className="sac-spin" /> {t('The text is being written. This can take a few minutes.', 'تتم كتابة النص الآن. قد يستغرق ذلك بضع دقائق.')}</p>}
            {info.text === 'empty' && <p className="sdk-info">{t('Nobody could be understood on this recording.', 'لم يكن الكلام واضحًا في هذا التسجيل.')}</p>}
            {(info.text === 'failed' || info.canText) && !writing && <p className="sdk-info">{t('The text could not be written.', 'تعذرت كتابة النص.')} {info.canText && <button type="button" className="sdk-text" disabled={busy === 'text'} onClick={() => void act('text')}><RefreshCw size={15} />{t('Try again', 'حاول مرة أخرى')}</button>}</p>}
            {info.text === 'done' && <section className="sdk-summary">
                <h3>{t('Summary by AI', 'ملخص بالذكاء الاصطناعي')}</h3>
                <p dir="auto">{info.summary}</p>
                {info.next && <p dir="auto"><b>{t('Next step:', 'الخطوة التالية:')}</b> {info.next}</p>}
                {info.objections.length > 0 && <div className="sdk-doubts"><b>{t('Doubts they had', 'اعتراضات العميل')}</b>{info.objections.map(row => <button key={row.line} type="button" onClick={() => goLine(info.lines[row.line])}><Play size={13} /><bdi>{row.about}</bdi></button>)}</div>}
              </section>}
            {said.length > 0 && <>
              <h3>{t('What was said', 'ما قيل في المكالمة')}</h3>
              <p className="sdk-hint">{t('Press a line to hear it. A machine wrote this, so check prices and names with the sound.', 'اضغط على أي سطر لتسمعه. النص مكتوب آليًا، لذلك تأكد من الأسعار والأسماء بالصوت.')}</p>
              <ol className="sdk-lines" ref={text}>{said.map((row, index) => <li key={index} data-who={row.who}><button type="button" aria-current={index === current ? 'true' : undefined} onClick={() => goLine(row)}><small><bdi>{row.who === 'us' ? info.takes[row.take]?.agent ? agent : rep : t('Customer', 'العميل')}</bdi> <span dir="ltr">{clock(row.at / 1000)}</span></small><span dir="auto">{row.text}</span></button></li>)}</ol>
            </>}

            <footer>
              <small>{info.until > 0 && t('Deleted by itself on {date}.', 'يُحذف تلقائيًا في {date}.', { date: dateText(info.until, language) })}</small>
              {canManage && (asked ? <span className="sdk-row-actions"><b>{t('Delete the recording and the text?', 'حذف التسجيل والنص؟')}</b><button type="button" className="sdk-danger" disabled={busy === 'delete'} onClick={() => void act('delete')}>{busy === 'delete' && <Loader2 size={15} className="sac-spin" />}{t('Delete', 'حذف')}</button><button type="button" className="sac-secondary" onClick={() => setAsked(false)}>{t('Keep', 'احتفظ به')}</button></span>
                : <button type="button" className="sdk-text" onClick={() => setAsked(true)}><Trash2 size={15} />{t('Delete now', 'احذف الآن')}</button>)}
            </footer>
          </>}
        </div>
      </div>
    </div>, document.body);
}
