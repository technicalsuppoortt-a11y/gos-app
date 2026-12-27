/**
 * One browser-to-browser video connection. The guest always makes the offer and the host answers,
 * so the two sides never negotiate at the same time. Nothing here knows about Firebase.
 */
export type CallSide = 'host' | 'guest';
export type CallRoute = 'same-network' | 'internet' | 'unknown';

// Google's public STUN servers only tell each browser its own public address. There is no relay
// server, so a network that blocks direct video cannot connect.
const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
};
const CANDIDATE_BATCH_MS = 200;

type Limits = Pick<RTCRtpEncodingParameters, 'maxBitrate' | 'maxFramerate' | 'scaleResolutionDownBy' | 'priority' | 'networkPriority'>;
/** While a screen is shared the camera steps back, so a page they open reaches the visitor sooner. */
const CAMERA_BESIDE_SCREEN: Limits = { maxBitrate: 200_000, maxFramerate: 15, scaleResolutionDownBy: 2, priority: 'low', networkPriority: 'low' };
const CAMERA_ALONE: Limits = { maxBitrate: undefined, maxFramerate: undefined, scaleResolutionDownBy: 1, priority: 'low', networkPriority: 'low' };
const SHARED_SCREEN: Limits = { maxBitrate: 2_500_000, maxFramerate: 15, priority: 'high', networkPriority: 'high' };

/** A browser that does not know one of these keeps its own way, and the picture still goes through. */
async function limit(sender: RTCRtpSender | undefined, limits: Limits) {
  try {
    const settings = sender?.getParameters();
    if (!sender || !settings?.encodings?.length) return;
    Object.assign(settings.encodings[0], limits);
    await sender.setParameters(settings);
  } catch (error) { console.warn('AI Sales Agent:', (error as Error).message); }
}

type PeerEvents = {
  onRemote: (stream: MediaStream) => void;
  /** The visitor's side only: the salesperson's shared screen. It stays silent until they share something. */
  onScreen?: (stream: MediaStream) => void;
  onState: (state: RTCPeerConnectionState) => void;
  onCandidates: (round: number, candidates: string[]) => void;
};

export class CallPeer {
  readonly remote = new MediaStream();
  readonly pc = new RTCPeerConnection(RTC_CONFIG);
  /** Goes up with every new offer, so late messages from an older attempt are ignored. */
  round = 0;
  private outgoing: string[] = [];
  private outgoingTimer = 0;
  private waiting: { round: number; candidate: RTCIceCandidateInit }[] = [];
  private remoteRound = 0;
  private closed = false;

  private readonly events: PeerEvents;

  constructor(side: CallSide, local: MediaStream | null, events: PeerEvents) {
    this.events = events;
    if (side === 'guest') {
      // Both lines are always open in both directions. Someone without a camera or microphone still sees and hears
      // the other side, and can turn theirs on later with nothing to negotiate.
      for (const kind of ['audio', 'video'] as const) {
        this.pc.addTransceiver(local?.getTracks().find(item => item.kind === kind) ?? kind, { direction: 'sendrecv', streams: [local ?? new MediaStream()] });
      }
      // A third line, kept open for the shared screen, so sharing starts at once with nothing to negotiate.
      this.pc.addTransceiver('video', { direction: 'recvonly' });
    } else {
      local?.getTracks().forEach(track => this.pc.addTrack(track, local));
    }
    this.pc.ontrack = event => {
      if (event.transceiver === this.screenLine) return events.onScreen?.(new MediaStream([event.track]));
      if (!this.remote.getTracks().includes(event.track)) this.remote.addTrack(event.track);
      events.onRemote(this.remote);
    };
    this.pc.onconnectionstatechange = () => { if (!this.closed) events.onState(this.pc.connectionState); };
    this.pc.onicecandidate = event => {
      if (!event.candidate?.candidate) return;
      this.outgoing.push(JSON.stringify(event.candidate.toJSON()));
      if (!this.outgoingTimer) this.outgoingTimer = window.setTimeout(() => this.flush(), CANDIDATE_BATCH_MS);
    };
  }

  /** The second video line is always the shared screen; the first is the camera. */
  private get screenLine() {
    return this.pc.getTransceivers().filter(line => line.receiver.track.kind === 'video')[1];
  }

  /** Sends this camera or microphone to the other side, or none. The first line of a kind is always theirs. */
  async send(kind: 'audio' | 'video', track: MediaStreamTrack | null) {
    await this.pc.getTransceivers().find(line => line.receiver.track.kind === kind)?.sender.replaceTrack(track);
  }

  /** The host's side: show this screen to the visitor, or stop when there is none. */
  async shareScreen(track: MediaStreamTrack | null) {
    const camera = this.pc.getTransceivers().find(line => line.receiver.track.kind === 'video')?.sender, screen = this.screenLine?.sender;
    await limit(camera, track ? CAMERA_BESIDE_SCREEN : CAMERA_ALONE);
    if (track) await limit(screen, SHARED_SCREEN);
    await screen?.replaceTrack(track);
  }

  private flush() {
    this.outgoingTimer = 0;
    const batch = this.outgoing.splice(0);
    if (batch.length && !this.closed) this.events.onCandidates(this.round, batch);
  }

  async offer(iceRestart = false): Promise<string> {
    this.round += 1;
    const offer = await this.pc.createOffer({ iceRestart });
    await this.pc.setLocalDescription(offer);
    return offer.sdp ?? '';
  }

  /** The host's side: take an offer and return the answer to send back. */
  async answer(round: number, sdp: string): Promise<string> {
    this.round = round;
    await this.pc.setRemoteDescription({ type: 'offer', sdp });
    await this.acceptWaiting(round);
    // Open in both directions even without a camera or microphone, so they can be turned on later with nothing to negotiate.
    const screen = this.screenLine;
    for (const kind of ['audio', 'video']) {
      const line = this.pc.getTransceivers().find(item => item.receiver.track.kind === kind);
      if (line && line.direction !== 'sendrecv') line.direction = 'sendrecv';
    }
    if (screen && screen.direction !== 'sendonly') screen.direction = 'sendonly';
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    return answer.sdp ?? '';
  }

  async acceptAnswer(round: number, sdp: string) {
    if (round !== this.round || this.pc.signalingState !== 'have-local-offer') return;
    await this.pc.setRemoteDescription({ type: 'answer', sdp });
    await this.acceptWaiting(round);
  }

  async addCandidates(round: number, candidates: string[]) {
    for (const text of candidates) {
      let candidate: RTCIceCandidateInit;
      try { candidate = JSON.parse(text) as RTCIceCandidateInit; } catch { continue; }
      if (round === this.remoteRound) await this.pc.addIceCandidate(candidate).catch(() => undefined);
      else if (round > this.remoteRound) this.waiting.push({ round, candidate });
    }
  }

  private async acceptWaiting(round: number) {
    this.remoteRound = round;
    const ready = this.waiting.filter(item => item.round === round);
    this.waiting = this.waiting.filter(item => item.round > round);
    for (const item of ready) await this.pc.addIceCandidate(item.candidate).catch(() => undefined);
  }

  /** Whether the two sides found each other on one network or across the internet. */
  async route(): Promise<CallRoute> {
    try {
      const stats = await this.pc.getStats();
      type Entry = { type: string; selectedCandidatePairId?: string; state?: string; nominated?: boolean; localCandidateId?: string; remoteCandidateId?: string; candidateType?: string };
      const all = new Map<string, Entry>();
      stats.forEach((entry: Entry & { id: string }) => all.set(entry.id, entry));
      const entries = [...all.values()];
      const chosen = entries.find(entry => entry.type === 'transport' && entry.selectedCandidatePairId)?.selectedCandidatePairId;
      const pair = chosen ? all.get(chosen) : entries.find(entry => entry.type === 'candidate-pair' && entry.nominated && entry.state === 'succeeded');
      const kinds = [pair?.localCandidateId, pair?.remoteCandidateId].map(id => all.get(id ?? '')?.candidateType);
      if (!pair || kinds.includes(undefined)) return 'unknown';
      return kinds.every(kind => kind === 'host') ? 'same-network' : 'internet';
    } catch {
      return 'unknown';
    }
  }

  close() {
    this.closed = true;
    window.clearTimeout(this.outgoingTimer);
    this.pc.close();
  }
}
