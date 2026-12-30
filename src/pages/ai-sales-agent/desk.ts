/** The account's side of the call centre: its settings, its salespeople and its open calls, kept up to date in one place. */
import { useSyncExternalStore } from 'react';
import { collection, doc, getCountFromServer, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, startAfter, Timestamp, updateDoc, where, type QueryDocumentSnapshot, type Unsubscribe } from 'firebase/firestore';
import { auth, callBackend, db } from '../../backend/firebase';
import type { Language } from '../../store/slices/uiSlice';
import type { MadeParts } from './AgentFace';
import type { AgentLink, TalkLine } from './agentVoice';
import type { ChatMessage, Handoff, Shown, SlideLook } from './callStore';
import { BLANK } from './format';
import type { DeskFallback, PageFilm, Visitor } from './liveApi';
import { EVERYTHING, openMedia, stopMedia, type Devices } from './media';
import { hearTime } from './serverClock';
import { every } from './steady';
import type { SetKey } from './templates';
import type { VoiceName } from './voiceLine';

export type ItemKind = 'slide' | 'image' | 'pdf' | 'video' | 'file' | 'offer' | 'agreement';
export type FolderItem = { id: string; kind: ItemKind; title: string; body: string; url: string; /** The design of a slide. */ look?: SlideLook; lines?: { label: string; value: string }[]; price?: string; button?: string; productId?: string;
  /** Whether the AI assistant may show it by itself, and what the visitor asks about then. Items from before this choice have no `ai`, and it may. */ ai?: boolean; when?: string;
  /** Only on an agreement. `consumer`: the customer may withdraw within `withdrawDays` after signing. */ terms?: string; seller?: string; consumer?: boolean; withdrawDays?: number };
/** What a call remembers about an agreement that was sent on it. */
export type SentAgreement = { title: string; price: string; itemId: string; status: 'sent' | 'signed' | 'withdrawn'; at: number };
export type ScriptStep = { title: string; text: string };
/** What customers often say, and a hint for the team. A `draft` was written by the AI and waits for a manager. */
export type TeamAnswer = { id: string; title: string; hint: string; fact: string; checkedAt: string; draft?: boolean };
export type WeekDay = 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat';
export type DeskFallbackSetting = { kind: DeskFallback['kind']; on: boolean; slug?: string; url?: string };
export type FilmSetting = Omit<PageFilm, 'kind'> & { kind: 'none' | PageFilm['kind'] };
export type DeskSettings = {
  slug: string; live: boolean; name: string; logoUrl: string; color: string; language: Language; headline: string;
  timezone: string; countryCode: string; currency: string; contact: 'none' | 'optional' | 'required';
  mode: 'turns' | 'queue'; ringSeconds: number; waitSeconds: number; useShifts: boolean;
  hours: { enabled: boolean; days: WeekDay[]; startTime: string; endTime: string };
  /** Offer a call to people who just sent a form. */ afterForm: boolean;
  /** Bookings on these pages (their ids) open in the call room. `remind`: also an email a day and an hour before. */ meetings: { on: boolean; pages: string[]; remind: boolean };
  /** `ask`: the visitor says yes or no; without it they read it before they start. `picture`: only the sound, also what is shown and our side, or the customer's camera too. `text`: the AI writes down what was said. */ recording: { on: boolean; ask: boolean; days: number; text: boolean; picture: 'none' | 'team' | 'all'; /** Calls with the AI assistant, apart from the ones with people: nothing, the sound, or also a film of the screen. */ ai: 'none' | 'sound' | 'film' };
  /** Managers may listen to a live call without the visitor seeing them. */ listening: { on: boolean };
  /** The platform's AI may translate the chat for browsers that can't. */ translate: { on: boolean };
  /** The team sees which pages are open now. */ visitors: { on: boolean };
  /** The quiet "Someone is free now" button. `pages`: parts of the address where it may show; none means every page. */ nudge: { on: boolean; pages: string[] };
  /** How the visitor's page looks. `compare`: half of the visitors get the quiet one. */ page: { lively: boolean; compare: boolean; explainer: boolean; phone: boolean; film: FilmSetting };
  /** Who confirmed that the team and the law allow it, and when. */ confirmed?: Partial<Record<'recording' | 'listening' | 'told', { uid: string; name: string; at: string } | null>>;
  fallbacks: DeskFallbackSetting[]; script: ScriptStep[]; answers: TeamAnswer[]; items: FolderItem[];
  agent: AgentSettings; 
  /** Copied texts of the Knowledge Base, and which files of the sales folder the assistant has read (`url`: that very file). */ knowledge?: { at?: string; texts?: { id: string; name: string; letters: number; /** Switched off: it stays here, but the assistant does not use it. */ off?: true }[]; /** Files of the Knowledge Base that a manager took away from the assistant. */ skip?: { id: string; name: string }[]; items?: { id: string; url: string; letters: number; at: string; /** Read by the AI, and not checked by a person yet: the assistant does not use it. */ draft?: boolean; /** Only the sound of a film was used. */ heard?: boolean; /** A film that is being watched, which takes minutes. */ waiting?: boolean; /** Why it could not be read. */ problem?: string }[] };
  /** This account sells the platform itself, as a partner or as the platform. */ sells?: boolean;
};
export type AgentVoiceName = 'Kore' | 'Aoede' | 'Leda' | 'Sulafat' | 'Puck' | 'Charon' | 'Orus' | 'Achird';
export type AgentSpeech = 'ar-EG' | 'ar-SA' | 'ar' | 'en' | 'nl' | 'de';
/** What the account tells its AI assistant. `first`: it answers before the team, instead of only when nobody can. */
export type AgentStyle = 'friendly' | 'formal' | 'lively' | 'brief';
export type AgentSettings = {
  on: boolean; first: boolean; name: string; voice: AgentVoiceName; speech: AgentSpeech; style: AgentStyle; business: string; policies: string; opening: string; rules: string;
  questions: { q: string; a: string }[]; handoff: { ask: boolean; unsure: boolean; above: number };
  /** How it looks during a call. Off: a circle with its first letter. */ face: AgentFaceSetting;
  /** The account sells the platform itself, so the assistant knows all of it. */ platform: boolean;
  /** The ready texts this account started from. Missing: nobody has seen them yet. Null: somebody took them out. */ ready?: AgentReady | null;
};
export type AgentFaceSetting = { on: boolean; kind: '3d' | 'made' | 'photo'; id: string; url: string; parts?: MadeParts };
export type AgentReady = { kind: SetKey; language: Language; /** The account's own details, such as a price, by the key of the open place. */ values: Record<string, string> };
/** What the assistant learned about the visitor. */
export type AgentNotes = { reason?: string; need?: string; budget?: string; objections?: string; interest?: 'high' | 'medium' | 'low'; nextStep?: string };
/** What the visitor wrote in the form they sent just before the call. */
export type SentAnswers = { title: string; answers: { label: string; value: string }[] };
export type RepStatus = 'available' | 'break' | 'offline';
export type Rep = { uid: string; name: string; email: string; status: RepStatus; lastSeen: number; receiving: boolean; share: number | null; wrapUp: string; /** How many of their devices get an alert when a visitor calls. */ phones: number; /** Added to the team, and has not opened the page yet. */ fresh?: boolean; /** Not in the account's team any more. */ gone?: boolean };
export type Outcome = 'won' | 'qualified' | 'follow-up' | 'lost' | 'not-connected';
export type CallOutcome = { outcome: Outcome; value: number; note: string; lostReason: string; nextStep: string; nextAt: string };
export type CallRecord = {
  id: string; status: 'waiting' | 'ringing' | 'live' | 'ai' | 'ended' | 'missed'; reason: string; position: number;
  visitor: Visitor & { language?: string; device?: string }; source: Record<string, string>;
  ringing: string[]; tried: string[]; repUid: string; repName: string; leadId: string;
  createdAt: number; ringUntil: number; visitorSeen: number; expiresAt: number; answeredAt: number; endedAt: number;
  seconds?: number; waitSeconds?: number; result?: CallOutcome; video?: 'connected' | 'blocked'; callBack?: 'open' | 'done';
  details?: { message: string; at: string }; chat?: Omit<ChatMessage, 'id'>[]; payment?: { amount: number; currency: string; status: 'Pending' | 'Paid' | 'Refunded' | 'Rejected'; name: string };
  booking?: { id: string; startsAt: string; name: string; status: 'Booked' | 'Canceled' };
  /** How far they are on the calendar that is on their screen. */ picking?: { step: 'choosing' | 'form' | 'booked' | 'cancelled'; at: number; start?: string };
  /** The booked meeting this customer came for. */ meeting?: { id: string; start: string; service: string };
  /** The emails a person sent after the call. */ mails?: { subject: string; body: string; to: string; by: string; at: number }[];
  /** Set on every call that started with the AI assistant, also after a person took over. */
  agent?: boolean; agentName?: string; aiAt?: number; lineAt?: number; aiSeconds?: number; heard?: boolean; handoff?: Handoff;
  notes?: AgentNotes; seen?: string[]; screen?: Shown; usedAnswers?: string[]; form?: SentAnswers; agreements?: Record<string, SentAgreement>;
  /** The last offer the visitor saw, and the last way to pay or book they got. */
  shown?: { offer?: string; sent?: string }; talk?: { from: 'agent' | 'guest'; text: string; at: number }[];
  /** What the visitor answered about recording. Not there when the account does not record. */ record?: 'ask' | 'yes' | 'no'; /** Only the part with the assistant is recorded. */ recordTeam?: false;
  /** The visitor was told before the call that a colleague may listen. */ mayListen?: boolean;
  /** Whose AI may translate the chat of this call. */ translate?: VoiceName;
  recording?: { state: 'recording' | 'ready' | 'deleted'; seconds: number; text: TextState; video?: true };
  /** A manager who is on this call now. */ team?: CallTeam | null; coachNotes?: { text: string; at: number; by: string }[];
};
/** The text of a recording. Empty: nobody asked for it. */
export type TextState = '' | 'waiting' | 'working' | 'done' | 'failed' | 'empty';
export type CallTeam = { uid: string; name: string; mode: 'join' | 'listen'; room: string; guestRoom: string; voice: boolean; at: number; seen: number };

const REPORT_MS = 15_000, TIDY_MS = 20_000, FORGOTTEN_MS = 10 * 60_000;
/** Longer than the server's own limit, because this computer's clock may be a little off. */
const SILENT_MS = 90_000;
/** As long as the server calls someone's phone after their page was last open. */
const PHONE_REACH_MS = 12 * 3600_000;

export const defaults: DeskSettings = {
  slug: '', live: true, name: '', logoUrl: '', color: '#7C3AED', language: 'ar', headline: '', timezone: 'Africa/Cairo', countryCode: '20', currency: 'EGP', contact: 'optional',
  mode: 'turns', ringSeconds: 20, waitSeconds: 60, useShifts: true, hours: { enabled: false, days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'], startTime: '10:00', endTime: '18:00' },
  afterForm: false, meetings: { on: false, pages: [], remind: true }, recording: { on: false, ask: true, days: 90, text: false, picture: 'none', ai: 'none' }, listening: { on: false }, translate: { on: false }, visitors: { on: false }, nudge: { on: false, pages: [] }, page: { lively: true, compare: false, explainer: true, phone: true, film: { kind: 'none', url: '', poster: '', wide: false, seconds: 0, name: '' } }, fallbacks: [{ kind: 'details', on: true }, { kind: 'booking', on: false, slug: '' }, { kind: 'video', on: false, url: '' }], script: [], answers: [], items: [],
  agent: { on: false, first: false, name: '', voice: 'Kore', speech: 'ar-EG', style: 'friendly', business: '', policies: '', opening: '', rules: '', questions: [], handoff: { ask: true, unsure: true, above: 0 }, face: { on: false, kind: '3d', id: '', url: '' }, platform: false },
};

const deskFrom = (saved: Partial<DeskSettings>): DeskSettings => ({ ...defaults, ...saved, meetings: { ...defaults.meetings, ...saved.meetings }, recording: { ...defaults.recording, ...(saved.recording?.on ? { ai: 'sound' as const } : {}), ...saved.recording }, listening: { ...defaults.listening, ...saved.listening }, translate: { ...defaults.translate, ...saved.translate }, visitors: { ...defaults.visitors, ...saved.visitors }, nudge: { ...defaults.nudge, ...saved.nudge }, page: { ...defaults.page, ...saved.page, film: { ...defaults.page.film, ...saved.page?.film } }, agent: { ...defaults.agent, ...saved.agent, handoff: { ...defaults.agent.handoff, ...saved.agent?.handoff }, face: { ...defaults.agent.face, ...saved.agent?.face } } });

type State = {
  deskId: string; uid: string;
  /** Undefined until the first answer from the database. */
  desk: DeskSettings | null | undefined; reps: Rep[]; calls: CallRecord[];
  problem: string;
  /** The call whose room is open in this window, and what the AI assistant had on the visitor's screen when it was taken over. */
  room: { callId: string; media: MediaStream; show?: Shown } | null;
  /** The call that somebody is writing a follow-up email about. */
  mail: CallRecord | null;
  /** The call of a teammate that this manager is on. */
  coach: { call: CallRecord; team: CallTeam; media: MediaStream } | null;
};
const EMPTY: State = { deskId: '', uid: '', desk: undefined, reps: [], calls: [], problem: '', room: null, mail: null, coach: null };
let state = EMPTY;
const listeners = new Set<() => void>();
function set(next: Partial<State>) { state = { ...state, ...next }; listeners.forEach(listener => listener()); }
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useDesk = () => useSyncExternalStore(subscribe, () => state);
export const deskState = () => state;

const numbers = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, typeof (value as Timestamp | null)?.toMillis === 'function' ? (value as Timestamp).toMillis() : value]));
const callFrom = (id: string, row: Record<string, unknown>) => ({ visitor: {}, source: {}, ringing: [], tried: [], reason: '', repName: '', repUid: '', leadId: '', position: 0, ...numbers(row), id }) as unknown as CallRecord;
const repFrom = (id: string, row: Record<string, unknown>) => ({ name: '', email: '', status: 'offline', lastSeen: 0, receiving: true, share: null, wrapUp: '', phones: 0, ...numbers(row), uid: id }) as Rep;

/** Follows one account for one person until it is stopped, and tells the server that they are there. */
export function followDesk(deskId: string, uid: string): () => void {
  set({ ...EMPTY, deskId, uid });
  const root = doc(db, 'salesDesks', deskId);
  const fail = (error: Error) => set({ problem: error.message, desk: state.desk ?? null });
  let first = true;
  const stops: Unsubscribe[] = [
    onSnapshot(root, snap => set({ desk: snap.exists() ? deskFrom(snap.data() as Partial<DeskSettings>) : null, problem: '' }), fail),
    onSnapshot(collection(root, 'reps'), snap => {
      set({ reps: snap.docs.map(item => repFrom(item.id, item.data())).filter(rep => !rep.gone || rep.uid === uid) });
      const mine = me();
      if (!mine || !first) return;
      first = false;
      // Left available yesterday and only opened the app now: ask them to say so again before it rings.
      // With alerts on their phone they can be available with the page closed, so opening it changes nothing.
      if (mine.status !== 'offline' && Date.now() - mine.lastSeen > (mine.phones ? PHONE_REACH_MS : FORGOTTEN_MS)) void setStatus('offline').catch(() => undefined); else report();
    }, fail),
    onSnapshot(query(collection(root, 'calls'), where('status', 'in', ['waiting', 'ringing', 'live', 'ai'])), snap => set({ calls: snap.docs.map(item => callFrom(item.id, item.data())).sort((a, b) => a.createdAt - b.createdAt) }), fail),
    every(REPORT_MS, report),
    every(TIDY_MS, () => {
      const now = Date.now();
      const quiet = state.calls.some(call => (call.status === 'live' || call.agent ? now - call.visitorSeen > 200_000 || now > call.expiresAt + 10_000 || call.team && now - call.team.seen > 90_000 : now - call.visitorSeen > 45_000));
      if (quiet && me()) void askDesk('tidy').catch(() => undefined);
    }),
  ];
  return () => { stops.forEach(stop => stop()); closeRoom(); leaveCoaching(); set(EMPTY); };
}

export const me = () => state.reps.find(rep => rep.uid === state.uid) ?? null;
const atPage = (rep: Rep) => Date.now() - rep.lastSeen < SILENT_MS;
/** Not at the page, but an alert on their phone reaches them. */
export const onPhone = (rep: Rep) => rep.status === 'available' && rep.phones > 0 && !atPage(rep) && Date.now() - rep.lastSeen < PHONE_REACH_MS;
export const isOnline = (rep: Rep) => rep.status !== 'offline' && (rep.status === 'break' || atPage(rep) || onPhone(rep));
export const myCall = (snapshot = state) => snapshot.calls.find(call => call.status === 'live' && call.repUid === snapshot.uid) ?? null;
export const ringingForMe = (snapshot = state) => snapshot.calls.find(call => call.status === 'ringing' && call.ringing.includes(snapshot.uid)) ?? null;

const repRef = () => doc(db, 'salesDesks', state.deskId, 'reps', state.uid);
function report() {
  const mine = me();
  if (mine && (mine.status === 'available' || myCall())) void updateDoc(repRef(), { status: mine.status, lastSeen: serverTimestamp() }).catch(() => undefined);
}
export const setStatus = (status: RepStatus) => updateDoc(repRef(), { status, lastSeen: serverTimestamp() });

export const askDesk = <T = { ok: true }>(operation: string, data: object = {}) => callBackend<T>('salesDesk', { operation, ...data }).then(hearTime);
/** What this account may use, set by its admin and the platform. `null` means no limit. */
export type DeskUsage = { used: number; minutes: number | null; reps: number | null; price: number; currency: string; balance: number | null; stop: '' | 'minutes' | 'wallet';
  /** `closed`: nobody opened the AI for this account. `off`: the platform has not set up the AI voice. */
  ai: { used: number; minutes: number; price: number; stop: '' | 'closed' | 'off' | 'minutes' | 'wallet'; voice?: VoiceName; /** How long the platform lets a test last. 0: no tests. */ tryMinutes?: number; /** How many tests this account gets in all, and how many it started. */ tryTimes?: number; tryUsed?: number };
};
export const joinDesk = (name: string) => askDesk<{ deskId: string; full: boolean; /** Salespeople who may not open this page. Only a manager gets their names. */ closed: string[]; texts: boolean; /** Recordings may have a picture. */ video: boolean; translator: VoiceName | ''; usage: DeskUsage }>('join', { name });
/** `confirm`: a manager has just ticked that the team and the law allow recording or listening. `confirmTold`: also without asking the visitor. */
export async function saveDesk(settings: Partial<DeskSettings>, confirm = false, confirmTold = false) {
  await askDesk('saveSettings', { settings, ...(confirm ? { confirm } : {}), ...(confirmTold ? { confirmTold } : {}) });
  // The news from the database can come a moment later. Until then a second change would start from the old list and drop the first one.
  if (state.desk) set({ desk: deskFrom({ ...state.desk, ...settings }) });
}
export const saveResult = (callId: string, result: Partial<CallOutcome>, visitor: Visitor) => askDesk<{ ok: true; leadId?: string }>('result', { callId, result, visitor });
export const skipResult = (callId: string) => askDesk('result', { callId, skip: true });

/** Talking to the assistant as it is written on the page now, saved or not. Nothing about it is kept. */
export type TryAnswer = { reply?: unknown; end?: object; screen?: Shown; notes?: AgentNotes; visitor?: Visitor; person?: boolean; wanted?: boolean };
export function tryLink(agent: AgentSettings, voice: VoiceName | undefined, talk: () => TalkLine[], onDone: (name: string, answer: TryAnswer) => void, onCount: (used: number, most: number) => void): AgentLink {
  const test = crypto.randomUUID(); // The server counts a test once, also when its line drops and comes back.
  return {
    voice, join: (again, offer) => askDesk<{ tests?: { used: number; most: number } }>('tryAgent', { act: 'join', test, agent, again, talk: talk().slice(-14), ...(offer ? { offer } : {}) }).then(({ tests, ...answer }) => { if (tests) onCount(tests.used, tests.most); return { ...answer, again }; }),
    act: async (name, args) => { const answer = await askDesk<TryAnswer>('tryAgent', { act: name, args, agent }); onDone(name, answer); return { reply: answer.reply, end: Boolean(answer.end) }; },
    say: async () => undefined,
  };
}
export const saveKnowledge = (data: { save?: { id: string; name: string; text: string }; keep?: string[]; use?: { id: string; on: boolean }; skip?: { id: string; name: string }[] }) => askDesk('knowledge', data);
/** How long a call took in all: with the assistant and with a person. */
export const lengthOf = (call: Pick<CallRecord, 'seconds' | 'aiSeconds'>) => (call.seconds ?? 0) + (call.aiSeconds ?? 0);

const OFF: Record<keyof Devices, string> = { camera: 'sales-desk-camera-off', mic: 'sales-desk-mic-off' };
/** The camera and the microphone stay as they left them when the page is reloaded during a call. */
export function rememberDevice(callId: string, kind: keyof Devices, on: boolean) {
  try { if (on) sessionStorage.removeItem(OFF[kind]); else sessionStorage.setItem(OFF[kind], callId); } catch { /* Then a reload opens it again. */ }
}
function wasOn(callId: string, kind: keyof Devices) { try { return sessionStorage.getItem(OFF[kind]) !== callId; } catch { return true; } }
/** The microphone always opens, also when it starts silent, so it is there the moment they need it. */
async function openRoomMedia({ camera, mic }: Devices) {
  const media = await openMedia({ camera, mic: true });
  media.getAudioTracks().forEach(track => { track.enabled = mic; });
  return media;
}

/** Opens the camera or microphone first, so a salesperson whose device is blocked never takes a call they cannot hold. */
export async function answer(callId: string, devices: Devices = EVERYTHING) {
  const media = await openRoomMedia(devices);
  try { await askDesk('accept', { callId }); } catch (error) { stopMedia(media); throw error; }
  closeRoom();
  rememberDevice(callId, 'camera', devices.camera);
  rememberDevice(callId, 'mic', devices.mic);
  set({ room: { callId, media, show: state.calls.find(call => call.id === callId)?.screen } });
}
/** Back into a call after this page was reloaded. */
export async function reopenRoom(callId: string) {
  const media = await openRoomMedia({ camera: wasOn(callId, 'camera'), mic: wasOn(callId, 'mic') });
  closeRoom();
  set({ room: { callId, media } });
}
export function closeRoom() {
  if (!state.room) return;
  stopMedia(state.room.media);
  set({ room: null });
}

export const watchDeskCall = (deskId: string, callId: string, next: (call: CallRecord | null) => void) =>
  onSnapshot(doc(db, 'salesDesks', deskId, 'calls', callId), snap => next(snap.exists() ? callFrom(snap.id, snap.data()) : null), () => next(null));
export const watchRecentCalls = (deskId: string, count: number, next: (calls: CallRecord[]) => void, fail: (error: Error) => void) =>
  onSnapshot(query(collection(db, 'salesDesks', deskId, 'calls'), orderBy('createdAt', 'desc'), limit(count)), snap => next(snap.docs.map(item => callFrom(item.id, item.data()))), fail);
/** The last call of a page. The next page starts after it. */
export type CallPageEnd = QueryDocumentSnapshot;
export const watchCallPage = (deskId: string, size: number, after: CallPageEnd | null, next: (calls: CallRecord[], end: CallPageEnd | null) => void, fail: (error: Error) => void) =>
  onSnapshot(query(collection(db, 'salesDesks', deskId, 'calls'), orderBy('createdAt', 'desc'), ...(after ? [startAfter(after)] : []), limit(size)), snap => next(snap.docs.map(item => callFrom(item.id, item.data())), snap.docs.at(-1) ?? null), fail);
export const countCalls = async (deskId: string) => (await getCountFromServer(collection(db, 'salesDesks', deskId, 'calls'))).data().count;
/** Every call since a moment, for the numbers of today. */
export const watchCallsSince = (deskId: string, from: number, next: (calls: CallRecord[]) => void) =>
  onSnapshot(query(collection(db, 'salesDesks', deskId, 'calls'), where('createdAt', '>=', Timestamp.fromMillis(from)), orderBy('createdAt', 'desc'), limit(MOST_CALLS)), snap => next(snap.docs.map(item => callFrom(item.id, item.data()))), () => next([]));
export const watchCallBacks = (deskId: string, next: (calls: CallRecord[]) => void) =>
  onSnapshot(query(collection(db, 'salesDesks', deskId, 'calls'), where('callBack', '==', 'open'), limit(MOST_CALLS)), snap => next(snap.docs.map(item => callFrom(item.id, item.data())).sort((a, b) => b.createdAt - a.createdAt)), () => next([]));

/** The counters the server keeps for one day, in the account's own time zone. */
export type DayNumbers = { date: string } & Partial<Record<'views' | 'presses' | 'answered' | 'waited' | 'missed' | 'seconds' | 'video_connected' | 'video_blocked' | 'nudge_shown' | 'nudge_pressed' | 'nudge_closed' | 'views_lively' | 'views_quiet' | 'presses_lively' | 'presses_quiet' | 'chose_details' | 'chose_booking' | 'chose_video' | 'ai_answered' | 'ai_handoffs' | 'ai_handed' | 'ai_seconds', number>>;
/** Every answered call once, also when the AI assistant passed it to a person. */
export const answeredOn = (day: DayNumbers) => Math.max(0, (day.answered ?? 0) + (day.ai_answered ?? 0) - (day.ai_handed ?? 0));
export const MOST_CALLS = 1000;
export const dayIn = (at: number, timezone: string) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(at));
/** Everything the results page adds up, for the last `count` days with today included. */
export async function loadResults(deskId: string, timezone: string, count: number) {
  const now = Date.now(), dates = Array.from({ length: count }, (_, index) => dayIn(now - (count - 1 - index) * 86400_000, timezone));
  const root = doc(db, 'salesDesks', deskId);
  const [days, calls] = await Promise.all([
    getDocs(query(collection(root, 'days'), where('date', '>=', dates[0]))),
    getDocs(query(collection(root, 'calls'), where('createdAt', '>=', Timestamp.fromDate(new Date(now - count * 86400_000))), orderBy('createdAt', 'desc'), limit(MOST_CALLS))),
  ]);
  const saved = new Map(days.docs.map(item => [item.id, item.data() as DayNumbers]));
  return { days: dates.map(date => ({ ...saved.get(date), date })), calls: calls.docs.map(item => callFrom(item.id, item.data())).filter(call => dayIn(call.createdAt, timezone) >= dates[0]) };
}

/** A booking whose customer comes into the call room. `mailProblem`: the email with the link did not leave, so the team has to send it. */
export type Meeting = {
  id: string; status: 'booked' | 'cancelled'; startsAt: number; duration: number; name: string; email: string; phone: string; service: string; language: Language;
  repUid: string; repName: string; secret: string; joinedAt?: number; callId?: string; mailProblem?: '' | 'off' | 'failed'; mailed?: Record<string, string>;
};
/** The next meetings, from two hours back so the one that is going on stays in view. */
export const watchMeetings = (deskId: string, next: (meetings: Meeting[]) => void) =>
  onSnapshot(query(collection(db, 'salesDesks', deskId, 'meetings'), where('startsAt', '>=', Timestamp.fromMillis(Date.now() - 2 * 3600_000)), orderBy('startsAt'), limit(60)), snap => next(snap.docs.map(item => ({ ...numbers(item.data()), id: item.id }) as unknown as Meeting).filter(row => row.status === 'booked')), () => next([]));
/** Somebody on one of the account's pages. Only the page is known. */
export type PageVisitor = { id: string; page: string; title: string; since: number; seen: number };
export const watchVisitors = (deskId: string, next: (rows: PageVisitor[]) => void) =>
  onSnapshot(query(collection(db, 'salesDesks', deskId, 'visitors'), where('seen', '>=', Timestamp.fromMillis(Date.now() - 10 * 60_000)), orderBy('seen', 'desc'), limit(300)), snap => next(snap.docs.map(item => ({ ...numbers(item.data()), id: item.id }) as PageVisitor)), () => next([]));
export const meetingLink = (slug: string, meeting: Meeting) => `${pageLink(slug)}?meet=${meeting.id}.${meeting.secret}&lang=${meeting.language}`;

export type MailDraft = { subject: string; body: string; /** Numbers that stand nowhere in the call or the offers. */ check: string[]; language: Language; /** The AI is not open for this account, so the salesperson writes it. */ ai?: false };
export const draftFollowUp = (callId: string, language?: Language) => askDesk<MailDraft>('followUp', { act: 'draft', callId, ...(language ? { language } : {}) });
export const writeMail = (call: CallRecord | null) => set({ mail: call });
export const sendFollowUp = (callId: string, mail: { subject: string; body: string; language: Language }) => askDesk('followUp', { act: 'send', callId, ...mail });

/** Who talks: our side or the visitor. Times are in milliseconds from the start of the recording. */
export type Side = 'us' | 'them';
export type RecordedLine = { who: Side; at: number; to: number; take: number; text: string };
export type RecordingInfo = {
  status: 'recording' | 'ready'; takes: { type: string; at: number; parts: number; seconds: number; /** The part with the AI assistant. */ agent?: true }[]; talk: Record<Side | 'longest', number>;
  text: TextState; canText: boolean; lines: RecordedLine[]; summary: string; next: string; questions: { line: number; text: string }[]; objections: { line: number; about: string; text: string }[];
  startedAt: number; until: number; repName: string; agentName: string; name: string; /** What was said with the assistant, before a person took over. */ before: RecordedLine[];
};
export const askRecording = <T = { ok: true }>(act: 'start' | 'image' | 'part' | 'open' | 'sound' | 'text' | 'delete', callId: string, data: object = {}) => askDesk<T>('recording', { act, callId, ...data });
export type CoachRow = { callId: string; repUid: string; repName: string; name: string; outcome: Outcome | ''; at: number; seconds: number; talk: Record<Side | 'longest', number>; text: TextState; questions: { line: number; text: string }[]; objections: { line: number; about: string; text: string }[] };
/** The recorded calls side by side. A salesperson only gets their own. */
export const loadCoaching = (days: number) => askDesk<{ all: boolean; rows: CoachRow[] }>('coaching', { days });

/** An answer that our salesperson gave on a recorded call, proposed for the assistant. `callId` is empty when the recording is gone. */
export type Suggestion = { id: string; q: string; a: string; at: number; by: string; line: number; callId: string };
/** `calls`: how many recordings with a text were not looked at yet. `allowed`: the platform lets calls be written down. */
export type Suggestions = { rows: Suggestion[]; calls: number; allowed: boolean; looked?: number; found?: number };
export const askSuggestions = <T = Suggestions>(act: 'list' | 'find' | 'use' | 'drop', data: object = {}) => askDesk<T>('suggestions', { act, ...data });

export const askTeam = <T = { ok: true }>(act: 'join' | 'listen' | 'leave' | 'note' | 'beat' | 'voice', callId: string, data: object = {}) => askDesk<T>('team', { act, callId, ...data });
/** The server lets go of a manager whose page says nothing for a minute. */
export const teamThere = (call: Pick<CallRecord, 'team'>) => Boolean(call.team) && Date.now() - call.team!.seen < 90_000;
/** A manager comes onto a teammate's call: seen and heard by both, or only listening. */
export async function startCoaching(call: CallRecord, mode: CallTeam['mode'], devices: Devices = EVERYTHING) {
  const media = mode === 'join' ? await openRoomMedia(devices) : new MediaStream();
  try { set({ coach: { call, team: (await askTeam<{ team: CallTeam }>(mode, call.id)).team, media } }); } catch (error) { stopMedia(media); throw error; }
}
export function leaveCoaching() {
  if (!state.coach) return;
  const { call, team, media } = state.coach;
  stopMedia(media);
  set({ coach: null });
  void askTeam('leave', call.id, { room: team.room }).catch(() => undefined);
}

/** Prices and offers change, so an answer is looked at again after three months. */
export const isOld = (answer: TeamAnswer) => Date.now() - Date.parse(answer.checkedAt) > 90 * 86400_000;
export type AnswerUse = { calls: number; won: number };
/** In how many calls each answer was opened, and how many of those ended in a sale. */
export async function answerUse(deskId: string) {
  const found = await getDocs(query(collection(db, 'salesDesks', deskId, 'calls'), where('helped', '==', true), orderBy('createdAt', 'desc'), limit(500))), use = new Map<string, AnswerUse>();
  for (const call of found.docs.map(item => item.data() as Pick<CallRecord, 'usedAnswers' | 'result'>)) for (const id of call.usedAnswers ?? []) {
    const row = use.get(id) ?? { calls: 0, won: 0 };
    use.set(id, { calls: row.calls + 1, won: row.won + Number(call.result?.outcome === 'won') });
  }
  return use;
}

/** One customer in the account's CRM, as far as the pipeline shows them. */
export type Deal = { id: string; name?: string; phone?: string; email?: string; stage?: string; lifecycleStage?: string; value?: number; currency?: string; assignedAgentName?: string; owner?: string; sourceAssetName?: string; utmSource?: string; campaign?: string; nextFollowUp?: string; nextFollowUpAt?: string; lostReason?: string; lastActivity?: string; archived?: boolean };
export type DealStage = { id: string; label: string; color: string };
export const SALES_PIPELINE = 'ai-sales', MOST_DEALS = 300;
/** The CRM's own records, newest first. There is no second list of customers. */
export const watchDeals = (deskId: string, next: (deals: Deal[]) => void, fail: (error: Error) => void) =>
  onSnapshot(query(collection(db, 'tenants', deskId, 'leads'), where('pipelineId', '==', SALES_PIPELINE), orderBy('lastActivity', 'desc'), limit(MOST_DEALS)), snap => next(snap.docs.map(item => ({ ...item.data() as Deal, id: item.id })).filter(deal => !deal.archived)), fail);
/** The stages as this account keeps them in the CRM. Empty until the first call makes the pipeline. */
export const watchStages = (deskId: string, next: (stages: DealStage[]) => void) =>
  onSnapshot(doc(db, 'tenants', deskId, 'pipelines', SALES_PIPELINE), snap => next((snap.data()?.stages as DealStage[] | undefined) ?? []), () => next([]));
/** Writes what the CRM's own board writes when a customer is moved. */
export function moveDeal(deskId: string, id: string, stage: string) {
  const at = new Date().toISOString();
  return updateDoc(doc(db, 'tenants', deskId, 'leads', id), { stage, lifecycleStage: stage, lastActivity: at, updatedAt: at });
}
export const watchLeadCalls = (deskId: string, leadId: string, next: (calls: CallRecord[]) => void) =>
  onSnapshot(query(collection(db, 'salesDesks', deskId, 'calls'), where('leadId', '==', leadId), limit(50)), snap => next(snap.docs.map(item => callFrom(item.id, item.data())).sort((a, b) => b.createdAt - a.createdAt)), () => next([]));

export const productLink = (deskId: string, productId: string) => `${window.location.origin}/product-preview/${encodeURIComponent(`product-${productId}`)}?workspace=${encodeURIComponent(deskId)}&view=checkout`;
export const pageLink = (slug: string) => `${window.location.origin}/live/${encodeURIComponent(slug)}`;

/** What still has to be filled in. Until then nobody can show the item, and the server gives it to no assistant either (sales-desk-text.js). */
export const blanksIn = (item: FolderItem) => [...new Set([item.title, item.body, item.price, item.button, ...(item.lines ?? []).flatMap(line => [line.label, line.value])].flatMap(text => [...(text ?? '').matchAll(BLANK)].map(found => found[1])))];
export const slidesOf = (desk: Pick<DeskSettings, 'items'>) => desk.items.filter(item => item.kind === 'slide' && !blanksIn(item).length);
/** Exactly what the visitor's page needs to draw an item, and nothing more. */
export function shownFrom(item: FolderItem, desk: DeskSettings, deskId: string): Shown {
  const slides = slidesOf(desk), place = slides.indexOf(item);
  return {
    kind: item.kind, id: item.id, title: item.title, ...(item.look ? { look: item.look } : {}),
    ...(item.body ? { body: item.body } : {}),
    ...(item.productId ? { url: productLink(deskId, item.productId) } : item.url ? { url: item.url } : {}),
    ...(item.button ? { button: item.button } : {}),
    ...(item.price ? { price: item.price } : {}),
    ...(item.lines?.length ? { lines: item.lines } : {}),
    ...(place >= 0 && slides.length > 1 ? { step: place + 1, steps: slides.length } : {}),
    ...(place >= 0 ? pictureAhead(slides, place + 1) : {}),
  };
}
/** The address of the picture on this slide, for the visitor's browser to fetch in advance. */
export const pictureAhead = (slides: FolderItem[], place: number): Pick<Shown, 'ahead'> => (slides[place]?.url ? { ahead: slides[place].url } : {});
export const isFile = (item: FolderItem) => ['image', 'pdf', 'video', 'file'].includes(item.kind);
export const currentUid = () => auth.currentUser?.uid ?? '';
