/**
 * The Firestore records two browsers use to find each other. A call and each of its visitors have
 * long random ids that work like keys: only people who hold the link can open them, and nobody can
 * list them. Visitors never need an account. The matching rules are under salesCalls in firestore.rules.
 */
import {
  collection, deleteDoc, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from '../../backend/firebase';
import type { CallRoute, CallSide } from './callPeer';

const CALL_HOURS = 2;

/** The ready design of a slide. Without one it is a name, a text and perhaps a picture. */
export type SlideLook = 'cover' | 'steps' | 'list' | 'compare' | 'facts' | 'quote' | 'numbers' | 'prices';
export type ShownFile = { id: string; kind: string; title: string; url: string };
/** What the salesperson has put on the visitor's screen. */
export type Shown = {
  kind?: 'slide' | 'image' | 'pdf' | 'video' | 'file' | 'offer' | 'folder' | 'link' | 'agreement' | 'booking';
  /** The booking page that opens inside the call. */
  slug?: string;
  /** What the visitor told the salesperson or the assistant, so they do not type it again there. */
  visitor?: { name?: string; phone?: string; email?: string };
  id?: string; title?: string; body?: string; url?: string; button?: string; look?: SlideLook;
  price?: string; lines?: { label: string; value: string }[];
  files?: ShownFile[];
  step?: number; steps?: number;
  /** The picture that probably comes next, so the visitor's browser can fetch it before it is needed. */
  ahead?: string;
  /** The live screen is showing. It covers everything else while it is on. */
  screen?: boolean;
  /** The salesperson talks without a camera, so their name stands in its place. */
  cameraOff?: boolean;
  /** Their microphone is off, so the visitor knows why it is quiet. */
  micOff?: boolean;
  /** The call is being recorded now: its sound, or also a picture. */
  recording?: boolean | 'video';
};
export type Handoff = '' | 'calling' | 'nobody';
export type SalesCall = {
  hostUid: string; hostName: string; status: 'waiting' | 'ringing' | 'ai' | 'open' | 'ended'; expiresAt: Timestamp;
  /** Only on a customer's call. */
  desk?: boolean; reason?: string; position?: number;
  /** With the AI assistant: a person is being asked to join, or nobody could. */
  agent?: boolean; handoff?: Handoff;
  /** A new one means the salesperson's page started again, so the visitor connects again. */
  hostSession?: string;
  show?: Shown;
  /** What the visitor answered about recording, once they were asked. */
  record?: 'ask' | 'yes' | 'no';
  /** They read about the recording before they started the call, and were not asked. */
  told?: boolean;
  /** The recording has a picture: of what is shown and our side, or of their camera too. */
  picture?: 'team' | 'all';
  /** The visitor's browser records while the AI assistant is on the call. */
  recordAi?: 'sound' | 'film';
  mayListen?: boolean;
  /** Whose AI may translate the chat, for browsers that can't do it themselves. */
  translate?: 'google' | 'openai';
  /** A colleague of the salesperson who joined for everyone to see, with the room for their picture and sound. */
  team?: { name: string; room: string } | null;
};
export type ChatMessage = { id: string; from: 'host' | 'guest'; text: string; at: number };
export type GuestState = 'joining' | 'blocked' | 'live' | 'busy' | 'left' | 'ended';
export type Guest = {
  id: string;
  device: string;
  state: GuestState;
  /** A new session means the visitor reloaded the page, so the old connection is gone. */
  session: string;
  camera: boolean;
  /** Only there when it matters: false while their microphone is off. */
  mic?: boolean;
  offer?: { round: number; sdp: string };
  answer?: { round: number; session: string; sdp: string };
};
export type CallResult = { device: string; outcome: 'connected' | 'not-connected' | 'camera-blocked'; seconds: number; route: CallRoute; camera: boolean; at: number };
export type CallTest = { id: string; createdAt: number; results: CallResult[] };

export function randomKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(20)), byte => byte.toString(16).padStart(2, '0')).join('');
}
const callRef = (callId: string) => doc(db, 'salesCalls', callId);
const guestRef = (callId: string, guestId: string) => doc(db, 'salesCalls', callId, 'guests', guestId);
const iceRef = (callId: string, guestId: string) => collection(db, 'salesCalls', callId, 'guests', guestId, 'ice');
const testRef = (callId: string) => doc(db, 'salesCallTests', callId);

// ── Host ──────────────────────────────────────────────────────────────

export async function createCall(hostName: string): Promise<string> {
  const hostUid = auth.currentUser?.uid;
  if (!hostUid) throw new Error('Sign in to start a call.');
  const callId = randomKey();
  const batch = writeBatch(db);
  batch.set(callRef(callId), {
    hostUid,
    hostName: hostName.slice(0, 80),
    status: 'open',
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + CALL_HOURS * 3600_000),
  });
  batch.set(testRef(callId), { hostUid, createdAt: serverTimestamp(), results: [] });
  await batch.commit();
  return callId;
}

export function watchGuests(callId: string, next: (guests: Guest[]) => void, fail: (error: Error) => void): Unsubscribe {
  return onSnapshot(collection(callRef(callId), 'guests'), snap => next(snap.docs.map(item => ({ ...item.data(), id: item.id }) as Guest)), fail);
}

export const answerGuest = (callId: string, guestId: string, answer: NonNullable<Guest['answer']>) =>
  updateDoc(guestRef(callId, guestId), { answer, state: 'live' });
export const setGuestState = (callId: string, guestId: string, state: GuestState) =>
  updateDoc(guestRef(callId, guestId), { state });
export const saveResults = (callId: string, results: CallResult[]) =>
  updateDoc(testRef(callId), { results });

/** Ends the call, then removes the connection details, which include network addresses. */
export async function endCall(callId: string, guestIds: string[]) {
  await updateDoc(callRef(callId), { status: 'ended' });
  for (const guestId of guestIds) {
    const ice = await getDocs(iceRef(callId, guestId));
    await Promise.all(ice.docs.map(item => deleteDoc(item.ref)));
    await deleteDoc(guestRef(callId, guestId));
  }
}

export function watchTests(next: (tests: CallTest[]) => void, fail: (error: Error) => void): Unsubscribe {
  const mine = query(collection(db, 'salesCallTests'), where('hostUid', '==', auth.currentUser?.uid ?? ''), limit(200));
  return onSnapshot(mine, snap => next(snap.docs
    .map(item => ({ id: item.id, createdAt: (item.data().createdAt as Timestamp | null)?.toMillis() ?? Date.now(), results: (item.data().results ?? []) as CallResult[] }))
    .sort((a, b) => b.createdAt - a.createdAt)), fail);
}

// ── Guest ─────────────────────────────────────────────────────────────

/** Calls `next` with null when the link is wrong or the call has expired. */
export function watchCall(callId: string, next: (call: SalesCall | null) => void, fail: (error: Error) => void): Unsubscribe {
  return onSnapshot(callRef(callId), snap => next(snap.exists() ? snap.data() as SalesCall : null), fail);
}
export function watchGuest(callId: string, guestId: string, next: (guest: Guest | null) => void, fail: (error: Error) => void): Unsubscribe {
  return onSnapshot(guestRef(callId, guestId), snap => next(snap.exists() ? { ...snap.data(), id: snap.id } as Guest : null), fail);
}
export const enterCall = (callId: string, guestId: string, guest: Omit<Guest, 'id' | 'answer'>) =>
  setDoc(guestRef(callId, guestId), { ...guest, createdAt: serverTimestamp() });
/** The visitor turned their camera or microphone on or off, so the salesperson's page can say so. */
export const tellDevices = (callId: string, guestId: string, devices: { camera: boolean; mic: boolean }) => updateDoc(guestRef(callId, guestId), devices);
export const sendOffer = (callId: string, guestId: string, offer: NonNullable<Guest['offer']>) =>
  updateDoc(guestRef(callId, guestId), { offer, state: 'joining' });

// ── Both sides ────────────────────────────────────────────────────────

export const sendCandidates = (callId: string, guestId: string, from: CallSide, session: string, round: number, items: string[]) =>
  setDoc(doc(iceRef(callId, guestId)), { from, session, round, items });

export function watchCandidates(callId: string, guestId: string, from: CallSide, session: string, next: (round: number, items: string[]) => void): Unsubscribe {
  return onSnapshot(iceRef(callId, guestId), snap => {
    for (const change of snap.docChanges()) {
      if (change.type !== 'added') continue;
      const data = change.doc.data() as { from: CallSide; session: string; round: number; items: string[] };
      if (data.from === from && data.session === session) next(data.round, data.items);
    }
  }, () => undefined);
}

export const sendMessage = (callId: string, from: ChatMessage['from'], text: string) =>
  setDoc(doc(collection(callRef(callId), 'messages')), { from, text: text.trim().slice(0, 1000), at: serverTimestamp() });

export function watchMessages(callId: string, next: (messages: ChatMessage[]) => void, fail: (error: Error) => void): Unsubscribe {
  return onSnapshot(query(collection(callRef(callId), 'messages'), orderBy('at'), limit(300)), snap => next(snap.docs.map(item => {
    const data = item.data() as { from: ChatMessage['from']; text: string; at: Timestamp | null };
    // The server's time arrives a moment after the message itself.
    return { id: item.id, from: data.from, text: data.text, at: data.at?.toMillis() ?? Date.now() };
  })), fail);
}

/** The salesperson's page tells the visitor's page that it is ready, and what to show. */
export const openHost = (callId: string, hostSession: string, show: Shown = {}) => updateDoc(callRef(callId), { hostSession, show });
export const showToVisitor = (callId: string, show: Shown) => updateDoc(callRef(callId), { show });
