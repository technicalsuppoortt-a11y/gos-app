/** The account's side of the call centre: its settings, its salespeople and its open calls, kept up to date in one place. */
import { useSyncExternalStore } from 'react';
import { collection, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, Timestamp, updateDoc, where, type Unsubscribe } from 'firebase/firestore';
import { auth, callBackend, db } from '../../backend/firebase';
import type { Language } from '../../store/slices/uiSlice';
import type { AgentLink, TalkLine } from './agentVoice';
import type { ChatMessage, Handoff, Shown } from './callStore';
import type { DeskFallback, Visitor } from './liveApi';
import { openMedia, stopMedia } from './media';
import { every } from './steady';
import type { VoiceName } from './voiceLine';

export type ItemKind = 'slide' | 'image' | 'pdf' | 'video' | 'file' | 'offer';
export type FolderItem = { id: string; kind: ItemKind; title: string; body: string; url: string; lines?: { label: string; value: string }[]; price?: string; button?: string; productId?: string };
export type ScriptStep = { title: string; text: string };
export type WeekDay = 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat';
export type DeskFallbackSetting = { kind: DeskFallback['kind']; on: boolean; slug?: string; url?: string };
export type DeskSettings = {
  slug: string; live: boolean; name: string; logoUrl: string; color: string; language: Language; headline: string;
  timezone: string; countryCode: string; currency: string; contact: 'none' | 'optional' | 'required';
  mode: 'turns' | 'queue'; ringSeconds: number; waitSeconds: number; useShifts: boolean;
  hours: { enabled: boolean; days: WeekDay[]; startTime: string; endTime: string };
  fallbacks: DeskFallbackSetting[]; script: ScriptStep[]; items: FolderItem[];
  agent: AgentSettings; knowledge?: { at: string; texts: { id: string; name: string; letters: number }[] };
};
export type AgentVoiceName = 'Kore' | 'Aoede' | 'Leda' | 'Sulafat' | 'Puck' | 'Charon' | 'Orus' | 'Achird';
export type AgentSpeech = 'ar-EG' | 'ar-SA' | 'ar' | 'en' | 'nl' | 'de';
/** What the account tells its AI assistant. `first`: it answers before the team, instead of only when nobody can. */
export type AgentStyle = 'friendly' | 'formal' | 'lively' | 'brief';
export type AgentSettings = {
  on: boolean; first: boolean; name: string; voice: AgentVoiceName; speech: AgentSpeech; style: AgentStyle; business: string; policies: string; opening: string; rules: string;
  questions: { q: string; a: string }[]; handoff: { ask: boolean; unsure: boolean; above: number };
};
/** What the assistant learned about the visitor. */
export type AgentNotes = { reason?: string; need?: string; budget?: string; objections?: string; interest?: 'high' | 'medium' | 'low'; nextStep?: string };
export type RepStatus = 'available' | 'break' | 'offline';
export type Rep = { uid: string; name: string; email: string; status: RepStatus; lastSeen: number; receiving: boolean; share: number | null; wrapUp: string };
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
  /** Set on every call that started with the AI assistant, also after a person took over. */
  agent?: boolean; agentName?: string; aiAt?: number; lineAt?: number; aiSeconds?: number; heard?: boolean; handoff?: Handoff;
  notes?: AgentNotes; seen?: string[]; screen?: Shown;
  /** The last offer the visitor saw, and the last way to pay or book they got. */
  shown?: { offer?: string; sent?: string }; talk?: { from: 'agent' | 'guest'; text: string; at: number }[];
};

const REPORT_MS = 15_000, TIDY_MS = 20_000, FORGOTTEN_MS = 10 * 60_000;
/** Longer than the server's own limit, because this computer's clock may be a little off. */
const SILENT_MS = 90_000;

export const defaults: DeskSettings = {
  slug: '', live: true, name: '', logoUrl: '', color: '#7C3AED', language: 'ar', headline: '', timezone: 'Africa/Cairo', countryCode: '20', currency: 'EGP', contact: 'optional',
  mode: 'turns', ringSeconds: 20, waitSeconds: 60, useShifts: true, hours: { enabled: false, days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'], startTime: '10:00', endTime: '18:00' },
  fallbacks: [{ kind: 'details', on: true }, { kind: 'booking', on: false, slug: '' }, { kind: 'video', on: false, url: '' }], script: [], items: [],
  agent: { on: false, first: false, name: '', voice: 'Kore', speech: 'ar-EG', style: 'friendly', business: '', policies: '', opening: '', rules: '', questions: [], handoff: { ask: true, unsure: true, above: 0 } },
};

const deskFrom = (saved: Partial<DeskSettings>): DeskSettings => ({ ...defaults, ...saved, agent: { ...defaults.agent, ...saved.agent, handoff: { ...defaults.agent.handoff, ...saved.agent?.handoff } } });

type State = {
  deskId: string; uid: string;
  /** Undefined until the first answer from the database. */
  desk: DeskSettings | null | undefined; reps: Rep[]; calls: CallRecord[];
  problem: string;
  /** The call whose room is open in this window, and what the AI assistant had on the visitor's screen when it was taken over. */
  room: { callId: string; media: MediaStream; show?: Shown } | null;
};
const EMPTY: State = { deskId: '', uid: '', desk: undefined, reps: [], calls: [], problem: '', room: null };
let state = EMPTY;
const listeners = new Set<() => void>();
function set(next: Partial<State>) { state = { ...state, ...next }; listeners.forEach(listener => listener()); }
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useDesk = () => useSyncExternalStore(subscribe, () => state);
export const deskState = () => state;

const numbers = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, typeof (value as Timestamp | null)?.toMillis === 'function' ? (value as Timestamp).toMillis() : value]));
const callFrom = (id: string, row: Record<string, unknown>) => ({ visitor: {}, source: {}, ringing: [], tried: [], reason: '', repName: '', repUid: '', leadId: '', position: 0, ...numbers(row), id }) as unknown as CallRecord;
const repFrom = (id: string, row: Record<string, unknown>) => ({ name: '', email: '', status: 'offline', lastSeen: 0, receiving: true, share: null, wrapUp: '', ...numbers(row), uid: id }) as Rep;

/** Follows one account for one person until it is stopped, and tells the server that they are there. */
export function followDesk(deskId: string, uid: string): () => void {
  set({ ...EMPTY, deskId, uid });
  const root = doc(db, 'salesDesks', deskId);
  const fail = (error: Error) => set({ problem: error.message, desk: state.desk ?? null });
  let first = true;
  const stops: Unsubscribe[] = [
    onSnapshot(root, snap => set({ desk: snap.exists() ? deskFrom(snap.data() as Partial<DeskSettings>) : null, problem: '' }), fail),
    onSnapshot(collection(root, 'reps'), snap => {
      set({ reps: snap.docs.map(item => repFrom(item.id, item.data())) });
      const mine = me();
      if (!mine || !first) return;
      first = false;
      // Left available yesterday and only opened the app now: ask them to say so again before it rings.
      if (mine.status !== 'offline' && Date.now() - mine.lastSeen > FORGOTTEN_MS) void setStatus('offline').catch(() => undefined); else report();
    }, fail),
    onSnapshot(query(collection(root, 'calls'), where('status', 'in', ['waiting', 'ringing', 'live', 'ai'])), snap => set({ calls: snap.docs.map(item => callFrom(item.id, item.data())).sort((a, b) => a.createdAt - b.createdAt) }), fail),
    every(REPORT_MS, report),
    every(TIDY_MS, () => {
      const now = Date.now();
      const quiet = state.calls.some(call => (call.status === 'live' || call.agent ? now - call.visitorSeen > 200_000 || now > call.expiresAt + 10_000 : now - call.visitorSeen > 45_000));
      if (quiet && me()) void askDesk('tidy').catch(() => undefined);
    }),
  ];
  return () => { stops.forEach(stop => stop()); closeRoom(); set(EMPTY); };
}

export const me = () => state.reps.find(rep => rep.uid === state.uid) ?? null;
export const isOnline = (rep: Rep) => rep.status !== 'offline' && (rep.status === 'break' || Date.now() - rep.lastSeen < SILENT_MS);
export const myCall = (snapshot = state) => snapshot.calls.find(call => call.status === 'live' && call.repUid === snapshot.uid) ?? null;
export const ringingForMe = (snapshot = state) => snapshot.calls.find(call => call.status === 'ringing' && call.ringing.includes(snapshot.uid)) ?? null;

const repRef = () => doc(db, 'salesDesks', state.deskId, 'reps', state.uid);
function report() {
  const mine = me();
  if (mine && (mine.status === 'available' || myCall())) void updateDoc(repRef(), { status: mine.status, lastSeen: serverTimestamp() }).catch(() => undefined);
}
export const setStatus = (status: RepStatus) => updateDoc(repRef(), { status, lastSeen: serverTimestamp() });

export const askDesk = <T = { ok: true }>(operation: string, data: object = {}) => callBackend<T>('salesDesk', { operation, ...data });
/** What this account may use, set by its admin and the platform. `null` means no limit. */
export type DeskUsage = { used: number; minutes: number | null; reps: number | null; price: number; currency: string; balance: number | null; stop: '' | 'minutes' | 'wallet';
  /** `off`: the platform has not set up the AI voice. */
  ai: { used: number; minutes: number; price: number; stop: '' | 'off' | 'minutes' | 'wallet'; voice?: VoiceName };
};
export const joinDesk = (name: string) => askDesk<{ deskId: string; full: boolean; usage: DeskUsage }>('join', { name });
export const saveDesk = (settings: Partial<DeskSettings>) => askDesk('saveSettings', { settings });
export const saveResult = (callId: string, result: Partial<CallOutcome>, visitor: Visitor) => askDesk<{ ok: true; leadId?: string }>('result', { callId, result, visitor });
export const skipResult = (callId: string) => askDesk('result', { callId, skip: true });

/** Talking to the assistant as it is written on the page now, saved or not. Nothing about it is kept. */
export type TryAnswer = { reply?: unknown; end?: object; screen?: Shown; notes?: AgentNotes; visitor?: Visitor; person?: boolean; wanted?: boolean };
export function tryLink(agent: AgentSettings, voice: VoiceName | undefined, talk: () => TalkLine[], onDone: (name: string, answer: TryAnswer) => void): AgentLink {
  return {
    voice, join: (again, offer) => askDesk('tryAgent', { act: 'join', agent, again, talk: talk().slice(-14), ...(offer ? { offer } : {}) }).then(answer => ({ ...(answer as object), again })),
    act: async (name, args) => { const answer = await askDesk<TryAnswer>('tryAgent', { act: name, args, agent }); onDone(name, answer); return { reply: answer.reply, end: Boolean(answer.end) }; },
    say: async () => undefined,
  };
}
export const saveKnowledge = (data: { save?: { id: string; name: string; text: string }; keep?: string[] }) => askDesk('knowledge', data);
/** How long a call took in all: with the assistant and with a person. */
export const lengthOf = (call: Pick<CallRecord, 'seconds' | 'aiSeconds'>) => (call.seconds ?? 0) + (call.aiSeconds ?? 0);

/** Opens the camera first, so a salesperson whose camera is blocked never takes a call they cannot hold. */
export async function answer(callId: string) {
  const media = await openMedia();
  try { await askDesk('accept', { callId }); } catch (error) { stopMedia(media); throw error; }
  closeRoom();
  set({ room: { callId, media, show: state.calls.find(call => call.id === callId)?.screen } });
}
/** Back into a call after this page was reloaded. */
export async function reopenRoom(callId: string) {
  const media = await openMedia();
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
export const watchCallBacks = (deskId: string, next: (calls: CallRecord[]) => void) =>
  onSnapshot(query(collection(db, 'salesDesks', deskId, 'calls'), where('callBack', '==', 'open'), limit(50)), snap => next(snap.docs.map(item => callFrom(item.id, item.data())).sort((a, b) => a.createdAt - b.createdAt)), () => next([]));

/** The counters the server keeps for one day, in the account's own time zone. */
export type DayNumbers = { date: string } & Partial<Record<'views' | 'presses' | 'answered' | 'waited' | 'missed' | 'seconds' | 'video_connected' | 'video_blocked' | 'chose_details' | 'chose_booking' | 'chose_video' | 'ai_answered' | 'ai_handoffs' | 'ai_handed' | 'ai_seconds', number>>;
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
export const bookingLink = (slug: string) => `${window.location.origin}/book/${encodeURIComponent(slug)}`;
export const pageLink = (slug: string) => `${window.location.origin}/live/${encodeURIComponent(slug)}`;

/** Exactly what the visitor's page needs to draw an item, and nothing more. */
export function shownFrom(item: FolderItem, desk: DeskSettings, deskId: string): Shown {
  const slides = desk.items.filter(row => row.kind === 'slide'), place = slides.indexOf(item);
  return {
    kind: item.kind, id: item.id, title: item.title,
    ...(item.body ? { body: item.body } : {}),
    ...(item.productId ? { url: productLink(deskId, item.productId) } : item.url ? { url: item.url } : {}),
    ...(item.button ? { button: item.button } : {}),
    ...(item.price ? { price: item.price } : {}),
    ...(item.lines?.length ? { lines: item.lines } : {}),
    ...(place >= 0 && slides.length > 1 ? { step: place + 1, steps: slides.length } : {}),
  };
}
export const isFile = (item: FolderItem) => ['image', 'pdf', 'video', 'file'].includes(item.kind);
export const currentUid = () => auth.currentUser?.uid ?? '';
