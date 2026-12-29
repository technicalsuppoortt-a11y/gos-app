import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Ear, Loader2, LogOut, Mic, MicOff, Send, Video, VideoOff, Volume2 } from 'lucide-react';
import { HostSession, type HostView } from './callSession';
import { openHost, randomKey, showToVisitor } from './callStore';
import { useCopy } from './copy';
import { askTeam, leaveCoaching, watchDeskCall, type CallRecord, type CallTeam } from './desk';
import { cameraError, deskError, visitorName } from './deskText';
import { EndingSoon, TimeLeft, useEndingSoon } from './EndingSoon';
import { when } from './format';
import { useSince } from './IncomingCall';
import { refusal } from './liveApi';
import { openDevice, trackOn } from './media';
import { every } from './steady';
import { StreamVideo } from './StreamVideo';

const BEAT_MS = 20_000;
type Line = 'rep' | 'visitor';

/**
 * A manager on a teammate's call. Joined: all three see and hear each other, over one line to each of the two. Listening:
 * one line to the salesperson, whose page sends the sound of the call. The salesperson sees it the whole time.
 */
export function TeamRoom({ coach, deskId }: { coach: { call: CallRecord; team: CallTeam; media: MediaStream }; deskId: string }) {
  const { t, language } = useCopy(), { team, media } = coach, joined = team.mode === 'join', callId = coach.call.id;
  const [call, setCall] = useState<CallRecord | null>(coach.call);
  const [views, setViews] = useState<Partial<Record<Line, HostView>>>({});
  const [mic, setMic] = useState(() => trackOn(media, 'audio'));
  const [camera, setCamera] = useState(() => media.getVideoTracks().length > 0);
  const [turning, setTurning] = useState(false);
  const [note, setNote] = useState(''), [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [unblock, setUnblock] = useState<(() => void) | null>(null);
  const [onBlocked] = useState(() => (play: () => void) => setUnblock(() => play));
  const [gone, setGone] = useState(false);
  const lines = useRef<Partial<Record<Line, HostSession>>>({}), here = useRef(false);
  const since = useSince(coach.call.answeredAt || team.at);

  useEffect(() => watchDeskCall(deskId, callId, setCall), [deskId, callId]);
  // Another page of this manager may have taken over, or the server let go of a page that was quiet for too long.
  const mine = call?.team?.room === team.room;
  useEffect(() => { if (mine) here.current = true; else if (here.current) setGone(true); }, [mine]);
  const over = gone || !call || call.status !== 'live', ending = useEndingSoon(call?.expiresAt, !over);

  const rooms = useCallback(() => [team.room, team.guestRoom].filter(Boolean), [team.room, team.guestRoom]);
  useEffect(() => {
    const open = (line: Line, room: string) => {
      const next = lines.current[line] = new HostSession(room, media, view => setViews(current => ({ ...current, [line]: view })), () => undefined, { onVideo: () => undefined });
      openHost(room, randomKey(), media.getVideoTracks().length ? {} : { cameraOff: true }).catch(failure => setError(deskError(failure, t)));
      return next;
    };
    const both = [open('rep', team.room), ...(team.guestRoom ? [open('visitor', team.guestRoom)] : [])];
    return () => { both.forEach(line => line.end()); lines.current = {}; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one pair of lines for one visit
  }, [team.room, team.guestRoom, media]);
  useEffect(() => (over ? undefined : every(BEAT_MS, () => { void askTeam('beat', callId).catch(failure => { if (refusal(failure).reason === 'gone') setGone(true); }); })), [over, callId]);
  useEffect(() => { if (!over) return; Object.values(lines.current).forEach(line => line?.end()); media.getTracks().forEach(track => track.stop()); }, [over, media]);

  const send = useCallback((kind: 'audio' | 'video', track: MediaStreamTrack | null) => Promise.all(Object.values(lines.current).map(line => line?.send(kind, track))), []);
  const allowed = joined || Boolean(call?.team?.voice);
  // The salesperson took the voice back: the microphone itself closes.
  useEffect(() => {
    if (allowed) return;
    media.getAudioTracks().forEach(track => { media.removeTrack(track); track.stop(); });
    setMic(false);
    void send('audio', null);
  }, [allowed, media, send]);
  const turn = async (kind: 'camera' | 'mic') => {
    setError('');
    setTurning(true);
    try {
      const sound = kind === 'mic', [old] = sound ? media.getAudioTracks() : media.getVideoTracks();
      if (sound && old) { old.enabled = !old.enabled; setMic(old.enabled); return; }
      const track = old ? null : await openDevice(kind);
      if (old) { media.removeTrack(old); old.stop(); }
      if (track) media.addTrack(track);
      if (sound) setMic(Boolean(track)); else setCamera(Boolean(track));
      await send(sound ? 'audio' : 'video', track);
      if (!sound) await Promise.all(rooms().map(room => showToVisitor(room, track ? {} : { cameraOff: true })));
    } catch (failure) { setError(failure instanceof DOMException ? cameraError(failure, t, true) : deskError(failure, t)); } finally { setTurning(false); }
  };
  const write = async (event: FormEvent) => {
    event.preventDefault();
    if (!note.trim()) return;
    setSending(true);
    setError('');
    try { await askTeam('note', callId, { text: note.trim() }); setNote(''); } catch (failure) { setError(deskError(failure, t)); } finally { setSending(false); }
  };

  const rep = coach.call.repName || t('Salesperson', 'موظف المبيعات'), visitor = visitorName(call ?? coach.call, t), notes = (call?.coachNotes ?? []).filter(row => row.at >= team.at);
  const connected = views.rep?.phase === 'live';
  const face = (line: Line, name: string) => { const view = views[line]; return (
    <div className="sdk-face" data-live={view?.phase === 'live'} data-sound-only={!view?.remoteCamera}>
      {view?.remote && <StreamVideo stream={view.remote} className="sdk-face-video" onBlocked={onBlocked} />}
      {!(joined && view?.remote && view.remoteCamera) && <span className="slv-letter">{[...name][0]}</span>}
      <b>{joined && view?.phase === 'live' && !view.remoteMic && <MicOff size={14} aria-label={t('Microphone off', 'الميكروفون مغلق')} />}<bdi>{name}</bdi></b>
    </div>
  ); };

  if (over) return (
    <div className="sdk-room sdk-room-over" role="dialog" aria-modal="true" aria-label={t('The call is over', 'انتهت المكالمة')}><div className="sdk-result-card sdk-result">
      <h2>{gone && call?.status === 'live' ? t('You are no longer on this call', 'لم تعد في هذه المكالمة') : t('The call is over', 'انتهت المكالمة')}</h2>
      <button type="button" className="sac-primary" autoFocus onClick={leaveCoaching}>{t('Close', 'إغلاق')}</button>
    </div></div>
  );
  return (
    <div className="sdk-room sdk-coaching" role="dialog" aria-modal="true" aria-label={t('On {rep}\'s call with {name}', 'في مكالمة {rep} مع {name}', { rep, name: visitor })}>
      <EndingSoon ending={ending} />
      <header className="sdk-room-head">
        <b>{t('On {rep}\'s call with {name}', 'في مكالمة {rep} مع {name}', { rep, name: visitor })}</b>
        <span className="sdk-live" data-live={connected} role="status">{connected ? since : t('Connecting…', 'جارٍ الاتصال…')}</span>
        <TimeLeft ending={ending} />
        <button type="button" className="sdk-end" onClick={leaveCoaching}><LogOut size={17} className="slv-flip" />{joined ? t('Leave the call', 'مغادرة المكالمة') : t('Stop listening', 'إيقاف الاستماع')}</button>
      </header>
      {error && <p className="sac-error" role="alert">{error}</p>}
      <div className="sdk-coaching-grid">
        <section className="sdk-board">
          <div className="sdk-board-head"><span>{joined ? t('Both of them see and hear you', 'كلاهما يراك ويسمعك') : mic ? t('Only {rep} hears you', '{rep} فقط يسمعك', { rep }) : t('They cannot hear you. {rep} sees that you are listening.', 'لا يسمعانك. {rep} يرى أنك تستمع.', { rep })}</span></div>
          <div className="sdk-faces">
            {face('rep', rep)}
            {joined ? face('visitor', visitor) : <div className="sdk-face" data-sound-only><span className="slv-letter">{[...visitor][0]}</span><b><bdi>{visitor}</bdi></b></div>}
            {joined && <div className="sdk-face" data-off={!camera}>{camera ? <StreamVideo stream={media} muted className="sdk-face-video sdk-mirror" /> : <VideoOff size={26} aria-hidden="true" />}<b>{t('You', 'أنت')}</b></div>}
          </div>
          {unblock && <button type="button" className="sac-unblock" onClick={() => { unblock(); setUnblock(null); }}><Volume2 size={17} />{t('Turn on the sound', 'شغّل الصوت')}</button>}
          {joined ? <div className="sdk-tools">
            <button type="button" aria-pressed={!mic} disabled={turning} aria-label={mic ? t('Mute microphone', 'كتم الميكروفون') : t('Unmute microphone', 'تشغيل الميكروفون')} onClick={() => void turn('mic')}>{mic ? <Mic size={20} /> : <MicOff size={20} />}</button>
            <button type="button" aria-pressed={!camera} disabled={turning} aria-label={camera ? t('Turn camera off', 'إيقاف الكاميرا') : t('Turn camera on', 'تشغيل الكاميرا')} onClick={() => void turn('camera')}>{camera ? <Video size={20} /> : <VideoOff size={20} />}</button>
          </div> : <div className="sdk-whisper">
            <button type="button" className={mic ? 'sac-primary' : 'sac-secondary'} aria-pressed={mic} disabled={!allowed || turning} onClick={() => void turn('mic')}>{mic ? <Mic size={18} /> : <MicOff size={18} />}{mic ? t('{rep} hears you', '{rep} يسمعك', { rep }) : t('Talk to {rep}', 'تحدث إلى {rep}', { rep })}</button>
            <small>{allowed ? t('{name} does not hear you.', '{name} لا يسمعك.', { name: visitor }) : t('{rep} has to allow this first, on their own screen.', 'يجب أن يسمح {rep} بذلك أولًا من شاشته.', { rep })}</small>
          </div>}
        </section>
        <section className="sdk-side sdk-note-side">
          <h2>{t('Write to {rep}', 'اكتب إلى {rep}', { rep })}</h2>
          <p><Ear size={16} aria-hidden="true" />{t('Only {rep} sees your notes. {name} never does.', 'ملاحظاتك تظهر لـ {rep} فقط، ولا تظهر أبدًا لـ {name}.', { rep, name: visitor })}</p>
          <ul>{notes.map(row => <li key={row.at} dir="auto">{row.text}<small>{when(row.at, language)}</small></li>)}</ul>
          <form onSubmit={event => void write(event)}>
            <textarea rows={3} maxLength={500} dir="auto" value={note} aria-label={t('Your note', 'ملاحظتك')} placeholder={t('For example: offer the three payments', 'مثلًا: اعرض الدفع على ثلاث دفعات')} onChange={event => setNote(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
            <button type="submit" className="sac-primary" disabled={sending || !note.trim()}>{sending ? <Loader2 size={16} className="sac-spin" /> : <Send size={16} />}{t('Send the note', 'أرسل الملاحظة')}</button>
          </form>
        </section>
      </div>
    </div>
  );
}
