import { useCallback, useEffect, useRef, useState } from 'react';
import { AgentVoice, openSpeaker, type AgentPhase, type TalkLine } from './agentVoice';
import { GuestSession, type GuestPhase } from './callSession';
import { randomKey, sendMessage, watchCall, watchMessages, type ChatMessage, type Handoff, type Shown } from './callStore';
import { readDevice } from './device';
import { agentLink, answerRecording, checkCall, forgetCall, leaveCall, refusal, saveCall, savedCall, startAgentCall, startCall, tellPicking, translateLine, type MeetingKey, type Recorded, type SavedCall, type Visitor } from './liveApi';
import { EVERYTHING, mediaProblem, openDevice, openMedia, stopMedia, type Devices, type MediaProblem } from './media';
import { every } from './steady';
import { useColleague } from './useColleague';
import type { Copy } from './copy';
import type { Language } from '../../store/slices/uiSlice';
import { handVisitor, type BookingNews } from './bookingInCall';
import type { VoiceName } from './voiceLine';

export type JoinWith = 'video' | 'sound' | 'chat';
export const JOINS: Record<JoinWith, Devices> = { video: EVERYTHING, sound: { camera: false, mic: true }, chat: { camera: false, mic: false } };
const DEVICES = 'gos.live.devices';
/** Whether they want their camera and microphone on. This tab keeps it, so a reload does not turn on a camera they turned off. */
function lastChoice(): Devices {
  try { const saved = JSON.parse(sessionStorage.getItem(DEVICES) ?? 'null') as Devices | null; return saved ? { camera: saved.camera === true, mic: saved.mic === true } : EVERYTHING; } catch { return EVERYTHING; }
}
function keepChoice(devices: Devices) { try { sessionStorage.setItem(DEVICES, JSON.stringify(devices)); } catch { /* Then the next call starts with both on. */ } }
/** idle: not calling. line: waiting for someone. agent: with the AI assistant. call: someone answered. done: over, with the reason. */
export type VisitorStage = 'idle' | 'asking' | 'line' | 'agent' | 'call' | 'done';
export type Refusal = { reason: string; minutes?: number };

const WAITING_CHECK_MS = 4_000, LIVE_CHECK_MS = 20_000;
type Live = { status: string; /** When the call reaches its longest time. */ endsAt?: number; reason: string; position: number; hostName: string; hostSession: string; show: Shown; handoff: Handoff; record: '' | 'ask' | 'yes' | 'no'; told: boolean; picture?: 'team' | 'all'; recordAi?: 'sound' | 'film'; mayListen: boolean; translate?: VoiceName; team: { name: string; room: string } | null };
const NOTHING: Live = { status: '', reason: '', position: 0, hostName: '', hostSession: '', show: {}, handoff: '', record: '', told: false, mayListen: false, team: null };

export function refusalText({ reason, minutes }: Refusal, t: Copy): string {
  switch (reason) {
    case 'too-many': return t('You tried many times. Wait {minutes} min, then try again.', 'حاولت مرات كثيرة. انتظر {minutes} دقيقة ثم حاول مرة أخرى.', { minutes: minutes ?? 10 });
    case 'contact': return t('Enter your phone number or email first.', 'اكتب رقم هاتفك أو بريدك الإلكتروني أولًا.');
    case 'email': return t('This email address is not complete.', 'البريد الإلكتروني غير مكتمل.');
    case 'phone': return t('This phone number is not correct.', 'رقم الهاتف غير صحيح.');
    case 'meeting': case 'meeting-time': return t('This meeting is not open now. Reload the page to see its time.', 'هذا الموعد غير مفتوح الآن. أعد تحميل الصفحة لترى وقته.');
    case 'offline': return t('No connection. Check your internet, then try again.', 'لا يوجد اتصال. تحقق من الإنترنت ثم حاول مرة أخرى.');
    default: return t('Something went wrong. Reload the page and try again.', 'حدث خطأ. أعد تحميل الصفحة وحاول مرة أخرى.');
  }
}

/** Everything that happens to one visitor's call, from the button to the goodbye. The page only draws it. */
export function useVisitorCall(slug: string, language: string, platformVoice?: VoiceName, form?: string, meeting?: MeetingKey, /** What the page says about recording a call with a person, and one with the assistant. */ recording?: Recorded, agentRecording?: Recorded) {
  const [stage, setStage] = useState<VisitorStage>('idle');
  const [call, setCall] = useState<SavedCall | null>(null);
  const [back, setBack] = useState<SavedCall | null>(null);
  const [live, setLive] = useState<Live>(NOTHING);
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [screen, setScreen] = useState<MediaStream | null>(null);
  const [video, setVideo] = useState<GuestPhase>('ringing');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [problem, setProblem] = useState<MediaProblem | null>(null);
  const [refused, setRefused] = useState<Refusal | null>(null);
  const [since, setSince] = useState(0);
  const [attempt, setAttempt] = useState(0);
  /** What the last press asked for, so "try again" repeats the same thing. */
  const [wanted, setWanted] = useState<'person' | 'agent'>('person');
  const [voice, setVoice] = useState<AgentVoice | null>(null);
  const [talk, setTalk] = useState<TalkLine[]>([]);
  const [agentPhase, setAgentPhase] = useState<AgentPhase>('connecting');
  /** Before a call: what they want to bring. During it: what is on now. */
  const [devices, setDevices] = useState(lastChoice);
  const [turning, setTurning] = useState<keyof Devices | ''>('');
  const [deviceProblem, setDeviceProblem] = useState<MediaProblem | null>(null);
  const speaker = useRef<AudioContext | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const session = useRef<GuestSession | null>(null);
  const mounted = useRef(true);
  const now = useRef({ stage, call });
  useEffect(() => { now.current = { stage, call }; }, [stage, call]);

  const release = useCallback(() => { stopMedia(stream.current); stream.current = null; setLocal(null); setRemote(null); setScreen(null); setDevices(lastChoice()); setTurning(''); setDeviceProblem(null); }, []);
  const finish = useCallback((reason: string) => {
    forgetCall();
    release();
    setBack(null);
    setLive(current => ({ ...current, status: 'ended', reason }));
    setStage('done');
  }, [release]);

  // A call that is still open from before a reload, or from another page of this site.
  useEffect(() => {
    const saved = savedCall(slug);
    if (!saved) return;
    let current = true;
    checkCall(saved).then(answer => {
      if (!current) return;
      if (answer.status === 'ended') return forgetCall();
      setBack({ ...saved, hostName: answer.hostName || saved.hostName });
    }).catch(() => forgetCall());
    return () => { current = false; };
  }, [slug]);

  // Follow the call: instant news from the record. One listener for the whole call, because the salesperson's page says that it
  // is ready right after the call opens, and that news was sometimes lost when the listener started again at that moment.
  const callId = call?.callId ?? '', following = stage === 'line' || stage === 'agent' || stage === 'call';
  useEffect(() => {
    if (!following || !call) return;
    const ended = (reason: string) => { if (mounted.current) finish(reason); };
    return watchCall(call.callId, record => {
      if (!record) return;
      if (record.status === 'ended') return ended(record.reason ?? '');
      setLive({ status: record.status, endsAt: record.expiresAt?.toMillis(), reason: '', position: record.position ?? 0, hostName: record.hostName, hostSession: record.hostSession ?? '', show: record.show ?? {}, handoff: record.handoff ?? '', record: record.record ?? '', told: record.told === true, picture: record.picture, recordAi: record.recordAi, mayListen: record.mayListen === true, translate: record.translate, team: record.team ?? null });
      if (record.status === 'open') { setStage(current => (current === 'line' || current === 'agent' ? 'call' : current)); saveCall({ ...call, hostName: record.hostName, at: Date.now() }); }
    }, () => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the id stands for the whole call
  }, [callId, following, finish]);
  // A regular sign of life, so the place in line is kept.
  useEffect(() => {
    if (!following || !call) return;
    const ended = (reason: string) => { if (mounted.current) finish(reason); };
    const check = () => void checkCall(call).then(answer => { if (answer.status === 'ended') ended(answer.reason); })
      .catch(error => { if (refusal(error).reason === 'not-yours') ended(''); });
    const stopChecking = every(stage === 'line' ? WAITING_CHECK_MS : LIVE_CHECK_MS, check);
    const seen = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', seen);
    return () => { stopChecking(); document.removeEventListener('visibilitychange', seen); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the id stands for the whole call
  }, [callId, following, stage, finish]);
  useEffect(() => { if (stage === 'call') setSince(Date.now()); }, [stage]);

  // The video starts when the salesperson's page says it is ready, and starts again if that page was reloaded.
  const ready = stage === 'call' ? live.hostSession : '';
  useEffect(() => {
    if (!ready || !call) return;
    let current = true;
    setRemote(null);
    setScreen(null);
    setVideo('ringing');
    const next = new GuestSession(call.callId, call.guest, readDevice().label, stream.current, {
      onPhase: phase => { if (current) setVideo(phase); },
      onRemote: value => { if (current) setRemote(value); },
      onScreen: value => { if (current) setScreen(value); },
      onError: () => undefined,
    });
    session.current = next;
    next.start().catch(() => { if (current) setVideo('failed'); });
    return () => { current = false; next.leave(); if (session.current === next) session.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the id stands for the whole call
  }, [ready, callId, attempt]);
  // A colleague of the salesperson who joined has a line of their own.
  const { stream: colleague, cameraOff: colleagueUnseen, send: sendColleague } = useColleague(stage === 'call' && live.team?.room || '', () => stream.current);
  useEffect(() => (stage === 'call' && callId ? watchMessages(callId, next => { if (next.length) setMessages(next); }, () => undefined) : undefined), [stage, callId]);

  // The AI assistant talks from the moment the call opens until a person takes over or someone ends it.
  useEffect(() => {
    if (stage !== 'agent' || !call) return;
    let current = true;
    setTalk([]);
    setAgentPhase('connecting');
    const next = new AgentVoice(agentLink(call, platformVoice), {
      onPhase: phase => { if (current) setAgentPhase(phase); },
      onTalk: lines => { if (current) setTalk(lines); },
      // The server may have said that the call is over because a person has just joined. The record tells us which.
      onEnd: reason => { if (current && reason !== 'over') { void leaveCall(call).catch(() => undefined); finish(reason === 'agent' ? 'visitor' : reason); } },
    }, speaker.current ?? openSpeaker(), stream.current?.getAudioTracks().length ? stream.current : null);
    speaker.current = null;
    setVoice(next);
    void next.start();
    return () => { current = false; next.stop(); setVoice(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the id stands for the whole call
  }, [stage, callId, finish]);
  const { handoff } = live, asked = useRef<Handoff>(''), booked = useRef('');
  useEffect(() => {
    if (asked.current === 'calling' && handoff === 'nobody') voice?.note('Nobody could join after all. Say sorry in one sentence, and offer the calendar or a call back.');
    asked.current = handoff;
  }, [handoff, voice]);

  // Keeps a phone's screen on during the call.
  useEffect(() => {
    if (!following) return;
    let lock: WakeLockSentinel | null = null, over = false;
    navigator.wakeLock?.request('screen').then(value => { if (over) void value.release(); else lock = value; }).catch(() => undefined);
    return () => { over = true; void lock?.release().catch(() => undefined); };
  }, [following]);

  useEffect(() => {
    mounted.current = true;
    const hide = () => {
      session.current?.leave();
      if (now.current.stage === 'line' && now.current.call) void leaveCall(now.current.call).catch(() => undefined);
    };
    // The browser's Back button can bring the page back exactly as it was, with its connection gone.
    const show = (event: PageTransitionEvent) => { if (event.persisted && now.current.call) window.location.reload(); };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    return () => {
      mounted.current = false;
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
      hide();
      stopMedia(stream.current);
    };
  }, []);

  /** Opens the camera or microphone. Null means the visitor has to choose what to do about it. */
  const openFor = async (join: Devices): Promise<{ media: MediaStream } | null> => {
    setRefused(null);
    setProblem(null);
    setStage('asking');
    try {
      const media = await openMedia(join);
      if (!mounted.current) { stopMedia(media); return null; }
      return { media };
    } catch (error) {
      setProblem(mediaProblem(error));
      setStage('idle');
      return null;
    }
  };
  const enter = (next: SavedCall, media: MediaStream, status: string, hostName: string) => {
    stream.current = media;
    setLocal(media);
    setDevices({ camera: media.getVideoTracks().length > 0, mic: media.getAudioTracks().length > 0 });
    setMessages([]);
    setLive({ ...NOTHING, status, hostName });
    setBack(null);
    setCall(next);
    saveCall(next);
    setSince(Date.now());
    setStage(status === 'open' ? 'call' : status === 'ai' ? 'agent' : 'line');
  };
  /** The AI assistant needs a loudspeaker that was opened by this same press. */
  const readySpeaker = () => { void speaker.current?.close().catch(() => undefined); speaker.current = openSpeaker(); };

  const start = async (visitor: Visitor, join: Devices = devices) => {
    setWanted('person');
    handVisitor(visitor);
    const opened = await openFor(join);
    if (!opened) return;
    const guest = randomKey(), device = readDevice().label;
    try {
      const answer = await startCall(slug, guest, { ...visitor, language, device: join.camera ? device : `${device} · ${join.mic ? 'sound' : 'chat'}` }, form, meeting, recording);
      if (!mounted.current) return stopMedia(opened.media);
      if (!answer.callId || answer.status === 'ended') { stopMedia(opened.media); return finish(answer.reason || 'closed'); }
      enter({ slug, callId: answer.callId, deskId: answer.deskId, guest, hostName: answer.hostName, at: Date.now() }, opened.media, answer.status, answer.hostName);
    } catch (error) {
      stopMedia(opened.media);
      setRefused(refusal(error));
      setStage('idle');
    }
  };
  const startAgent = async (visitor: Visitor, join: Devices = JOINS.sound) => {
    setWanted('agent');
    handVisitor(visitor);
    readySpeaker();
    const before = call, opened = await openFor(join);
    if (!opened) return;
    const guest = randomKey(), device = readDevice().label;
    try {
      const answer = await startAgentCall(slug, guest, { ...visitor, language, device }, before, form, agentRecording);
      if (!mounted.current) return stopMedia(opened.media);
      if (!answer.callId || answer.status === 'ended') { stopMedia(opened.media); return finish(answer.reason || 'closed'); }
      enter({ slug, callId: answer.callId, deskId: answer.deskId, guest, hostName: answer.hostName, at: Date.now(), agent: true }, opened.media, answer.status, answer.hostName);
    } catch (error) {
      stopMedia(opened.media);
      setRefused(refusal(error));
      setStage('idle');
    }
  };
  const resume = async (join: Devices = back?.agent ? JOINS.sound : devices) => {
    if (!back) return;
    if (back.agent) readySpeaker();
    const opened = await openFor(join);
    if (!opened) return;
    try {
      const answer = await checkCall(back);
      if (answer.status === 'ended') { stopMedia(opened.media); return finish(answer.reason); }
      enter({ ...back, at: Date.now() }, opened.media, answer.status, answer.hostName);
    } catch (error) {
      stopMedia(opened.media);
      setRefused(refusal(error));
      setStage('idle');
    }
  };
  /** How far they are with the calendar on their screen: the salesperson sees it, and the assistant hears that it worked. */
  const onBooking = (news: BookingNews) => {
    if (!call) return;
    tellPicking(call, news);
    const when = news.start && new Date(news.start).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }), happened = `${news.step} ${news.start ?? ''}`;
    if (news.step === 'booked' && booked.current !== happened) voice?.note(`The visitor has just booked an appointment in the calendar${when ? `: ${when}, in their own time` : ''}. Say in one sentence that it is booked, then go on.`);
    if (news.step === 'booked') booked.current = happened;
  };
  /** The visitor leaves the line, or ends the call. */
  const end = () => {
    const open = call ?? back, wasLive = stage === 'call' || stage === 'agent' || Boolean(back);
    if (open) void leaveCall(open).catch(() => undefined);
    if (wasLive) return finish('visitor');
    forgetCall();
    release();
    setCall(null);
    setBack(null);
    setStage('idle');
  };
  /** Turns a camera or microphone on or off, before the call or during it. Off means off: the camera itself stops. A silent microphone stays open, so it is back at once. */
  const turn = async (kind: keyof Devices, on: boolean) => {
    const media = stream.current, choice = { ...devices, [kind]: on }, keep = () => { setDevices(choice); keepChoice({ ...lastChoice(), [kind]: on }); };
    setDeviceProblem(null);
    if (!media) return keep();
    if (turning) return;
    const line = kind === 'camera' ? 'video' : 'audio', old = media.getTracks().find(track => track.kind === line);
    let track = old ?? null;
    if (old && kind === 'mic') old.enabled = on;
    else if (old) { media.removeTrack(old); old.stop(); track = null; }
    else if (on) {
      setTurning(kind);
      try { track = await openDevice(kind); } catch (error) { return setDeviceProblem(mediaProblem(error)); } finally { setTurning(''); }
      // The call ended while the browser was asking.
      if (stream.current !== media) return track.stop();
      media.addTrack(track);
    }
    keep();
    await Promise.all([session.current?.send(line, track), sendColleague(line, track)]);
  };
  const answerRecord = async (yes: boolean) => {
    if (!call) return;
    await answerRecording(call, yes);
    setLive(current => ({ ...current, record: yes ? 'yes' : 'no' }));
  };
  const translate = useCallback((id: string, to: Language) => (call ? translateLine(call, id, to) : Promise.reject(new Error('No call'))), [call]);
  const reset = () => { setCall(null); setBack(null); setLive(NOTHING); setProblem(null); setRefused(null); setStage('idle'); };

  return {
    stage, call, back, live, local, remote, screen, colleague, colleagueUnseen, video, messages, problem, refused, since, wanted, voice, talk, agentPhase, devices, turning, deviceProblem,
    start, startAgent, resume, end, reset, turn, answerRecord, choose: setDevices,
    retryVideo: () => setAttempt(value => value + 1),
    translate,
    say: (text: string) => sendMessage(callId, 'guest', text),
    onBooking, addContact: (visitor: Visitor) => (handVisitor(visitor), call ? checkCall(call, visitor) : Promise.reject(new Error('No call'))),
  };
}
export type VisitorCall = ReturnType<typeof useVisitorCall>;
