/** The visitor's side of the call centre: who is asking, where they came from, and what they ask the server. */
import { callBackend } from '../../backend/firebase';
import type { Language } from '../../store/slices/uiSlice';
import { browserStorage } from '../../utils/browserStorage';
import { randomKey } from './callStore';
import type { AgentLink } from './agentVoice';
import { LAST_CALL } from './saleLink';
import type { VoiceName } from './voiceLine';

export type DeskState = 'free' | 'busy' | 'away';
export type DeskFallback = { kind: 'details' } | { kind: 'booking'; slug: string } | { kind: 'video'; url: string };
export type PublicDesk = {
  id: string; name: string; logoUrl: string; color: string; language: Language; headline: string;
  contact: 'none' | 'optional' | 'required'; waitSeconds: number; fallbacks: DeskFallback[];
  /** Only when the AI assistant can take a call now. `first`: it answers before the team does. */
  /** `voice`: whose voice it is, because that company hears the visitor. */
  agent?: { name: string; first: boolean; voice?: VoiceName };
};
export type Visitor = { name?: string; phone?: string; email?: string };
export type CallAnswer = { status: 'waiting' | 'ringing' | 'ai' | 'open' | 'ended'; reason: string; position: number; hostName: string };
export type SavedCall = { slug: string; callId: string; deskId: string; guest: string; hostName: string; at: number; agent?: boolean };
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

const ask = <T>(operation: string, data: object) => callBackend<T>('publicSalesCall', { operation, ...data });

export const openDesk = (slug: string, count: boolean) => ask<{ desk: PublicDesk; state: DeskState }>('open', { slug, device: deviceKey(), count });
export const startCall = (slug: string, guest: string, visitor: Visitor & { language: string; device: string }) =>
  ask<CallAnswer & { callId: string; deskId: string }>('start', { slug, device: deviceKey(), guest, visitor, source: currentSource() });
/** A call with the AI assistant. After a call that nobody answered, what the visitor already told us comes along. */
export const startAgentCall = (slug: string, guest: string, visitor: Visitor & { language: string; device: string }, before?: SavedCall | null) =>
  ask<CallAnswer & { callId: string; deskId: string }>('start', { slug, device: deviceKey(), guest, visitor, source: currentSource(), agent: true, ...(before ? { before: { callId: before.callId, guest: before.guest } } : {}) });
/** Everything the page asks for while the assistant is on the call. */
export function agentLink(call: SavedCall, voice?: VoiceName): AgentLink {
  const send = <T>(act: string, data: object = {}) => ask<T>('agent', { act, deskId: call.deskId, callId: call.callId, guest: call.guest, ...data });
  return { voice, join: (_again, offer) => send('join', offer ? { offer } : {}), act: (name, args) => send(name, { args }), say: lines => send('say', { lines }) };
}
export const checkCall = (call: SavedCall, visitor?: Visitor) =>
  ask<CallAnswer>('check', { deskId: call.deskId, callId: call.callId, guest: call.guest, ...(visitor ? { visitor } : {}) });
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
