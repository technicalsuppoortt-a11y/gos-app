/** The visitor's side of the call centre: who is asking, where they came from, and what they ask the server. */
import { callBackend } from '../../backend/firebase';
import type { Language } from '../../store/slices/uiSlice';
import { browserStorage } from '../../utils/browserStorage';
import type { BookingNews } from './bookingInCall';
import { randomKey } from './callStore';
import type { AgentLink } from './agentVoice';
import type { FaceLook } from './AgentFace';
import type { TrackingIds } from './callTracking';
import { LAST_CALL } from './saleLink';
import { hearTime } from './serverClock';
import type { VoiceName } from './voiceLine';

export type DeskState = 'free' | 'busy' | 'away';
export type DeskFallback = { kind: 'details' } | { kind: 'booking'; slug: string } | { kind: 'video'; url: string };
/** The film on the first screen. 'ready' comes with the app and shows an actor; 'own' was added by the account. */
export type PageFilm = { kind: 'drawing' | 'ready' | 'own'; url: string; poster: string; wide: boolean; seconds: number; name: string };
/** What the page with movement shows besides the button. Without it the visitor gets the quiet page. */
export type PageLook = { explainer: boolean; phone: boolean; film?: PageFilm };
export type Recorded = { /** 0: until somebody deletes it. */ days: number; text: boolean; picture?: 'team' | 'all'; /** Nobody asks: they read it next to the button, and starting the call is their yes. */ told?: boolean };
export type PublicDesk = {
  id: string; name: string; logoUrl: string; color: string; language: Language; headline: string;
  contact: 'none' | 'optional' | 'required'; waitSeconds: number; fallbacks: DeskFallback[];
  /** Only when the AI assistant can take a call now. `first`: it answers before the team does. */
  /** `voice`: whose voice it is, because that company hears the visitor. */
  agent?: { name: string; first: boolean; voice?: VoiceName; /** How it looks. Without it: a circle with its first letter. */ face?: FaceLook; /** What a call with it may record. A person can take such a call over, so this also covers what the account records then. */ recording?: Recorded };
  /** The account offers a call to people who just sent one of its forms. */
  afterForm?: boolean;
  /** Calls may be recorded. `picture`: with a picture too, of what is shown and the team, or of the visitor's camera as well. `text`: OpenAI also writes down what was said. */
  recording?: Recorded;
  /** A colleague of the salesperson may listen to the call. */
  listening?: boolean;
  /** Whose AI may translate the chat, when the visitor's or the salesperson's browser can't do it itself. */
  translate?: VoiceName;
  page?: PageLook;
  /** The account's own ad and statistics ids. They are only used after the visitor says yes. */
  tracking?: TrackingIds;
};
export type Visitor = { name?: string; phone?: string; email?: string };
export type CallAnswer = { status: 'waiting' | 'ringing' | 'ai' | 'open' | 'ended'; reason: string; position: number; hostName: string };
export type SavedCall = { slug: string; callId: string; deskId: string; guest: string; hostName: string; at: number; agent?: boolean };
/** What the link in a meeting email holds. */
export type MeetingKey = { id: string; secret: string };
/** later: the room is not open yet. open: they can come in. */
export type MeetingInfo = { service: string; start: string; duration: number; name: string; hostName: string; opensAt: string; state: 'later' | 'open' | 'over' | 'cancelled'; bookingPage: string; canChange: boolean };
type Source = Record<string, string>;

const DEVICE = 'gos.live.device', CALL = 'gos.live.call', SOURCE = 'gos.live.source';
const CALL_LIFE_MS = 2 * 3600_000, SOURCE_LIFE_MS = 30 * 86400_000;
const CAMPAIGN = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid', 'ttclid'];

function read<T>(name: string): T | null {
  try { return JSON.parse(browserStorage.getItem(name) ?? 'null') as T | null; } catch { return null; }
}
function write(name: string, value: unknown) {
  try { browserStorage.setItem(name, JSON.stringify(value)); } catch { /* A private window may keep nothing. The call still works. */ }
}

let unsavedDevice = '';
/** A random name for this browser. It holds the visitor's place in line and stops one person filling it. */
function deviceKey() {
  const saved = read<string>(DEVICE);
  if (saved && /^[a-f0-9]{40}$/.test(saved)) return saved;
  unsavedDevice ||= randomKey();
  write(DEVICE, unsavedDevice);
  return unsavedDevice;
}

export function savedCall(slug?: string): SavedCall | null {
  const call = read<SavedCall>(CALL);
  return call?.callId && Date.now() - call.at < CALL_LIFE_MS && (!slug || call.slug === slug) ? call : null;
}
export function saveCall(call: SavedCall) {
  write(CALL, call);
  write(LAST_CALL, { callId: call.callId, deskId: call.deskId, guest: call.guest, at: call.at });
}
export const forgetCall = () => { try { browserStorage.removeItem(CALL); } catch { /* Nothing was kept. */ } };

/**
 * Keeps the first ad or link that brought this person here, for 30 days, so a call can be traced back to it
 * even if they looked at other pages first. Runs on published pages and on the call page.
 */
export function rememberSource(page: Source = {}) {
  const params = new URLSearchParams(window.location.search), found: Source = {};
  for (const name of CAMPAIGN) { const value = params.get(name); if (value) found[name] = value.slice(0, 300); }
  let referrer = '';
  try { referrer = document.referrer && new URL(document.referrer).origin !== window.location.origin ? document.referrer : ''; } catch { /* Not an address. */ }
  const saved = read<Source & { at?: number }>(SOURCE);
  const fresh = saved && Date.now() - Number(saved.at ?? 0) < SOURCE_LIFE_MS ? saved : null;
  if (fresh && (CAMPAIGN.some(name => fresh[name]) || !Object.keys(found).length)) return;
  if (!Object.keys(found).length && !referrer && !page.page) return;
  write(SOURCE, { ...page, ...found, ...(referrer ? { referrer: referrer.slice(0, 300) } : {}), at: Date.now() });
}

/** The page whose button was pressed, together with the first ad or link. */
function currentSource(): Source {
  const params = new URLSearchParams(window.location.search);
  const { at: _at, ...first } = read<Source & { at?: number }>(SOURCE) ?? {};
  const pressed = Object.fromEntries([['page', params.get('from')], ['title', params.get('title')], ['assetId', params.get('asset')]].filter(([, value]) => value)) as Source;
  return { ...first, ...pressed };
}

const ask = <T>(operation: string, data: object) => callBackend<T>('publicSalesCall', { operation, ...data }).then(hearTime);

export const openDesk = (slug: string, count: boolean) => ask<{ desk: PublicDesk; state: DeskState }>('open', { slug, device: deviceKey(), count });
/** What this page has said about recording. The server never records more than that. */
const saidBefore = (recording: PublicDesk['recording']) => ({ ...(recording?.told ? { told: true } : {}), ...(recording?.picture ? { picture: recording.picture } : {}) });
/** `form`: the form they just sent, so its answers come along. `meeting`: the booked meeting they come for. */
export const startCall = (slug: string, guest: string, visitor: Visitor & { language: string; device: string }, form?: string, meeting?: MeetingKey, recording?: PublicDesk['recording']) =>
  ask<CallAnswer & { callId: string; deskId: string }>('start', { slug, ...saidBefore(recording), device: deviceKey(), guest, visitor, source: currentSource(), ...(form ? { form } : {}), ...(meeting ? { meeting } : {}) });
export const openMeeting = (slug: string, meeting: MeetingKey) => ask<MeetingInfo>('meeting', { slug, meeting });
/** A call with the AI assistant. After a call that nobody answered, what the visitor already told us comes along. */
export const startAgentCall = (slug: string, guest: string, visitor: Visitor & { language: string; device: string }, before?: SavedCall | null, form?: string, recording?: PublicDesk['recording']) =>
  ask<CallAnswer & { callId: string; deskId: string }>('start', { slug, ...saidBefore(recording), device: deviceKey(), guest, visitor, source: currentSource(), agent: true, ...(form ? { form } : {}), ...(before ? { before: { callId: before.callId, guest: before.guest } } : {}) });
/** Everything the page asks for while the assistant is on the call. */
export function agentLink(call: SavedCall, voice?: VoiceName): AgentLink {
  const send = <T>(act: string, data: object = {}) => ask<T>('agent', { act, deskId: call.deskId, callId: call.callId, guest: call.guest, ...data });
  return { voice, join: (_again, offer) => send('join', offer ? { offer } : {}), act: (name, args) => send(name, { args }), say: lines => send('say', { lines }) };
}
export const checkCall = (call: SavedCall, visitor?: Visitor) =>
  ask<CallAnswer>('check', { deskId: call.deskId, callId: call.callId, guest: call.guest, ...(visitor ? { visitor } : {}) });
/** The visitor's browser records a call with the assistant, and only its own call. */
export const recordCall = <T>(call: SavedCall, act: 'start' | 'image' | 'part', data: object) => ask<T>('record', { act, deskId: call.deskId, callId: call.callId, guest: call.guest, ...data });
/** The salesperson, or the assistant, sees how far they are with the calendar. */
export const tellPicking = (call: SavedCall, news: BookingNews) => void ask('picking', { deskId: call.deskId, callId: call.callId, guest: call.guest, ...news }).catch(() => undefined);
/** Yes or no to recording. A no after a yes deletes what was recorded. */
export const answerRecording = (call: SavedCall, yes: boolean) => ask<{ ok: true }>('consent', { deskId: call.deskId, callId: call.callId, guest: call.guest, yes });
export const translateLine = (call: SavedCall, id: string, to: Language) => ask<{ text: string }>('translate', { deskId: call.deskId, callId: call.callId, guest: call.guest, id, to });
export const leaveCall = (call: SavedCall) => ask<CallAnswer>('leave', { deskId: call.deskId, callId: call.callId, guest: call.guest });
export const leaveDetails = (deskId: string, visitor: Visitor & { language: string; device: string }, message: string, call?: SavedCall | null) =>
  ask<{ ok: true }>('details', { deskId, device: deviceKey(), visitor, message, source: currentSource(), ...(call ? { callId: call.callId, guest: call.guest } : {}) });
export const countChoice = (deskId: string, kind: 'booking' | 'video', call?: SavedCall | null) =>
  void ask('chose', { deskId, device: deviceKey(), kind, ...(call ? { callId: call.callId, guest: call.guest } : {}) }).catch(() => undefined);

/** The short reason the server gives with every refusal. */
export function refusal(error: unknown): { reason: string; minutes?: number } {
  const { details, code } = (error ?? {}) as { details?: { reason?: string; minutes?: number }; code?: string };
  return { reason: details?.reason ?? (code === 'functions/unavailable' || code === 'functions/internal' ? 'offline' : ''), minutes: details?.minutes };
}
