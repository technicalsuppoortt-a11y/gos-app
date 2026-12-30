/** Joins callPeer (the video) and callStore (the records) into the two sides of a call. */
import type { Unsubscribe } from 'firebase/firestore';
import { CallPeer, type CallRoute } from './callPeer';
import {
  answerGuest, endCall, enterCall, randomKey, saveResults, sendCandidates, sendOffer, setGuestState,
  tellDevices, watchCall, watchCandidates, watchGuest, watchGuests, type CallResult, type Guest, type GuestState, type Shown,
} from './callStore';

const CONNECT_LIMIT_MS = 30_000;
const DROP_GRACE_MS = 3_000;
/** How long a visitor's page waits for the salesperson's page to react before it asks again. Longer each time, so an answer over a slow line still arrives in time. */
const KNOCKS_MS = [2_500, 5_000, 10_000];

export type HostPhase = 'waiting' | 'connecting' | 'live' | 'reconnecting' | 'blocked';
/** A customer's call, not a trial: the server keeps its record and ends it, and hears whether the video worked. */
export type DeskCall = { onVideo: (outcome: 'connected' | 'blocked', route: CallRoute) => void };
export type HostView = { phase: HostPhase; device: string; remote: MediaStream | null; remoteCamera: boolean; remoteMic: boolean; result: CallResult | null };

export class HostSession {
  view: HostView = { phase: 'waiting', device: '', remote: null, remoteCamera: false, remoteMic: true, result: null };
  private peer: CallPeer | null = null;
  private active: { id: string; session: string; startedAt: number; saved: boolean } | null = null;
  private handled = new Map<string, string>();
  private known = new Set<string>();
  private results: CallResult[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  private stopGuests: Unsubscribe;
  private stopIce: Unsubscribe = () => undefined;
  private limit = 0;
  private closed = false;

  private readonly callId: string;
  private readonly local: MediaStream;
  private readonly changed: (view: HostView) => void;
  private readonly failed: (error: Error) => void;
  private readonly desk: DeskCall | null;
  private screen: MediaStreamTrack | null = null;

  constructor(callId: string, local: MediaStream, changed: (view: HostView) => void, failed: (error: Error) => void, desk: DeskCall | null = null) {
    this.callId = callId;
    this.desk = desk;
    this.local = local;
    this.changed = changed;
    this.failed = failed;
    // One at a time: two visitors who arrive together must not both take the line.
    this.stopGuests = watchGuests(callId, guests => {
      this.queue = this.queue.then(() => this.sync(guests)).catch(error => { if (!this.closed) failed(error as Error); });
    }, failed);
  }

  private set(next: Partial<HostView>) {
    this.view = { ...this.view, ...next };
    if (!this.closed) this.changed(this.view);
  }

  private async sync(guests: Guest[]) {
    if (this.closed) return;
    guests.forEach(guest => this.known.add(guest.id));
    const current = this.active && guests.find(guest => guest.id === this.active?.id);
    if (this.active && (!current || current.state === 'left')) this.drop();
    else if (current && (current.camera !== this.view.remoteCamera || (current.mic !== false) !== this.view.remoteMic)) this.set({ remoteCamera: current.camera, remoteMic: current.mic !== false });
    for (const guest of guests) {
      const step = `${guest.session}:${guest.offer?.round ?? 0}:${guest.state === 'blocked' ? 'blocked' : ''}`;
      // Someone who was told that the line is busy has to press again, and that makes a new entry. Until then nobody is there.
      if (guest.state === 'left' || guest.state === 'busy' || this.handled.get(guest.id) === step) continue;
      if (guest.state === 'blocked') {
        this.handled.set(guest.id, step);
        await this.save({ device: guest.device, outcome: 'camera-blocked', seconds: 0, route: 'unknown', camera: false, at: Date.now() });
        continue;
      }
      if (!guest.offer) continue;
      if (this.active && this.active.id !== guest.id) {
        // In a customer's call this is the same person in a new tab, so the call moves there. In a trial it is somebody else.
        const id = this.desk ? this.active.id : guest.id;
        if (this.desk) this.drop();
        await setGuestState(this.callId, id, 'busy').catch(() => undefined);
        if (!this.desk) continue;
      }
      this.handled.set(guest.id, step);
      await this.answer(guest, guest.offer);
    }
  }

  private async answer(guest: Guest, offer: NonNullable<Guest['offer']>) {
    const fresh = this.active?.session !== guest.session;
    if (fresh) {
      this.drop();
      this.active = { id: guest.id, session: guest.session, startedAt: Date.now(), saved: false };
      this.peer = new CallPeer('host', this.local, {
        onRemote: remote => this.set({ remote }),
        onState: state => void this.onState(state, guest),
        onCandidates: (round, items) => void sendCandidates(this.callId, guest.id, 'host', guest.session, round, items).catch(this.failed),
      });
      this.set({ phase: 'connecting', device: guest.device, remoteCamera: guest.camera, remoteMic: guest.mic !== false, result: null });
      this.startLimit(guest);
    }
    const peer = this.peer!;
    const sdp = await peer.answer(offer.round, offer.sdp);
    if (peer !== this.peer) return;
    if (fresh) for (const track of [this.local.getAudioTracks()[0], this.local.getVideoTracks()[0]]) if (track) await peer.send(track.kind as 'audio' | 'video', track);
    if (fresh && this.screen) await peer.shareScreen(this.screen);
    if (fresh) {
      this.stopIce = watchCandidates(this.callId, guest.id, 'guest', guest.session, (round, items) => void peer.addCandidates(round, items));
    }
    await answerGuest(this.callId, guest.id, { round: offer.round, session: guest.session, sdp });
  }

  private startLimit(guest: Guest) {
    window.clearTimeout(this.limit);
    this.limit = window.setTimeout(() => {
      const active = this.active;
      if (!active) return;
      if (!active.saved) {
        active.saved = true;
        void this.save({ device: guest.device, outcome: 'not-connected', seconds: Math.round(CONNECT_LIMIT_MS / 1000), route: 'unknown', camera: guest.camera, at: Date.now() });
      }
      this.drop();
      if (this.desk) this.set({ phase: 'blocked' });
    }, CONNECT_LIMIT_MS);
  }

  private async onState(state: RTCPeerConnectionState, guest: Guest) {
    if (this.active?.session !== guest.session) return;
    if (state === 'connected') {
      window.clearTimeout(this.limit);
      this.set({ phase: 'live' });
      const active = this.active;
      if (active.saved) return;
      active.saved = true;
      const seconds = Math.round((Date.now() - active.startedAt) / 100) / 10;
      await this.save({ device: guest.device, outcome: 'connected', seconds, route: await this.peer!.route(), camera: guest.camera, at: Date.now() });
    } else if ((state === 'disconnected' || state === 'failed') && this.view.phase === 'live') {
      this.set({ phase: 'reconnecting' });
      this.startLimit(guest);
    }
  }

  private async save(result: CallResult) {
    this.set({ result });
    if (this.desk) {
      if (result.outcome !== 'camera-blocked') this.desk.onVideo(result.outcome === 'connected' ? 'connected' : 'blocked', result.route);
      return;
    }
    // The rules keep up to 50 results for one call.
    this.results = [...this.results, result].slice(-50);
    await saveResults(this.callId, this.results).catch(this.failed);
  }

  private drop() {
    window.clearTimeout(this.limit);
    this.stopIce();
    this.stopIce = () => undefined;
    this.peer?.close();
    this.peer = null;
    this.active = null;
    this.set({ phase: 'waiting', remote: null });
  }

  /** Turns the camera or microphone on or off for the other side. The caller keeps `local` up to date for the next connection. */
  async send(kind: 'audio' | 'video', track: MediaStreamTrack | null) { await this.peer?.send(kind, track); }

  /** Shows this screen to the visitor, also after they reconnect. Null stops it. */
  async shareScreen(track: MediaStreamTrack | null) {
    this.screen = track;
    await this.peer?.shareScreen(track);
  }

  end() {
    if (this.closed) return;
    this.closed = true;
    this.stopGuests();
    this.drop();
    if (this.desk) return;
    void endCall(this.callId, [...this.known]).catch(() => undefined);
  }
}

const devicesOf = (local: MediaStream | null) => ({ camera: Boolean(local?.getVideoTracks().length), mic: Boolean(local?.getAudioTracks().some(track => track.enabled)) });

export type GuestPhase = 'ringing' | 'connecting' | 'live' | 'reconnecting' | 'busy' | 'failed' | 'ended';

type GuestEvents = { onPhase: (phase: GuestPhase) => void; onRemote: (stream: MediaStream) => void; onScreen?: (stream: MediaStream) => void; /** What the host says about their own side, such as a camera that is off. */ onShow?: (show: Shown) => void; onError: (error: Error) => void };

export class GuestSession {
  phase: GuestPhase = 'ringing';
  private readonly session = randomKey();
  private readonly peer: CallPeer;
  private stops: Unsubscribe[] = [];
  private dropTimer = 0;
  private knocking = 0;
  private limit = 0;
  private closed = false;

  private readonly callId: string;
  private readonly guestId: string;
  private readonly device: string;
  private readonly local: MediaStream | null;
  private readonly events: GuestEvents;

  constructor(callId: string, guestId: string, device: string, local: MediaStream | null, events: GuestEvents) {
    this.callId = callId;
    this.guestId = guestId;
    this.device = device;
    this.local = local;
    this.events = events;
    this.peer = new CallPeer('guest', local, {
      onRemote: events.onRemote,
      onScreen: events.onScreen,
      onState: state => this.onState(state),
      onCandidates: (round, items) => void sendCandidates(callId, guestId, 'guest', this.session, round, items).catch(this.fail),
    });
  }

  private set(phase: GuestPhase) {
    if (this.closed || this.phase === phase) return;
    this.phase = phase;
    this.events.onPhase(phase);
  }

  private fail = (error: Error) => { if (!this.closed) this.events.onError(error); };

  async start() {
    const sdp = await this.peer.offer(), devices = devicesOf(this.local);
    await enterCall(this.callId, this.guestId, {
      device: this.device,
      state: 'joining',
      session: this.session,
      camera: devices.camera,
      ...(devices.mic ? {} : { mic: false }),
      offer: { round: this.peer.round, sdp },
    });
    if (this.closed) return;
    this.stops.push(
      watchCandidates(this.callId, this.guestId, 'host', this.session, (round, items) => void this.peer.addCandidates(round, items)),
      watchGuest(this.callId, this.guestId, guest => this.onGuest(guest), this.fail),
      watchCall(this.callId, call => { if (!call || call.status === 'ended') this.finish('ended'); else this.events.onShow?.(call.show ?? {}); }, this.fail),
    );
    this.knock();
  }

  /** Both pages open their side at the same moment, and then the first news can get lost. A new offer is new news, so nobody stays on "Connecting". */
  private knock(times = 0) {
    if (times === KNOCKS_MS.length) return;
    this.knocking = window.setTimeout(() => {
      if (this.closed || this.phase !== 'ringing') return;
      void this.reconnect();
      this.knock(times + 1);
    }, KNOCKS_MS[times]);
  }

  private onGuest(guest: Guest | null) {
    if (!guest || guest.state === 'ended') return this.finish('ended');
    if (guest.state === 'busy') return this.finish('busy');
    const answer = guest.answer;
    if (answer?.session !== this.session) return;
    if (this.phase === 'ringing') { this.set('connecting'); this.startLimit(); }
    void this.peer.acceptAnswer(answer.round, answer.sdp).catch(this.fail);
  }

  private onState(state: RTCPeerConnectionState) {
    window.clearTimeout(this.dropTimer);
    if (state === 'connected') {
      window.clearTimeout(this.limit);
      this.set('live');
    } else if ((this.phase === 'live' || this.phase === 'reconnecting') && (state === 'disconnected' || state === 'failed')) {
      if (this.phase === 'live') { this.set('reconnecting'); this.startLimit(); }
      this.dropTimer = window.setTimeout(() => void this.reconnect(), state === 'failed' ? 500 : DROP_GRACE_MS);
    } else if (state === 'failed') {
      this.finish('failed');
    }
  }

  /** Moving from Wi-Fi to mobile data changes the address, so both sides look for a new path. */
  private async reconnect() {
    if (this.closed) return;
    try {
      const sdp = await this.peer.offer(true);
      await sendOffer(this.callId, this.guestId, { round: this.peer.round, sdp });
    } catch (error) {
      this.fail(error as Error);
    }
  }

  private startLimit() {
    window.clearTimeout(this.limit);
    this.limit = window.setTimeout(() => this.finish('failed'), CONNECT_LIMIT_MS);
  }

  private finish(phase: 'busy' | 'failed' | 'ended', state?: GuestState) {
    if (this.closed) return;
    this.set(phase);
    this.closed = true;
    window.clearTimeout(this.limit);
    window.clearTimeout(this.dropTimer);
    window.clearTimeout(this.knocking);
    this.stops.forEach(stop => stop());
    this.peer.close();
    if (state || phase === 'failed') void setGuestState(this.callId, this.guestId, 'left').catch(() => undefined);
  }

  /** Their camera or microphone went on or off. Null sends nothing. */
  async send(kind: 'audio' | 'video', track: MediaStreamTrack | null) {
    if (this.closed) return;
    await this.peer.send(kind, track);
    await tellDevices(this.callId, this.guestId, devicesOf(this.local)).catch(() => undefined);
  }

  leave() { this.finish('ended', 'left'); }
}
