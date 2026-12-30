import { loudness, type VoiceAsk, type VoiceLine, type VoiceLineEvents, type VoiceWay } from './voiceLine';

/**
 * The assistant's voice from OpenAI. The browser and OpenAI are connected directly, the way a video call is: the
 * microphone and the voice are live sound, and everything else goes over a small text channel beside them.
 */
type Item = { id?: string; type?: string; status?: string; name?: string; call_id?: string; arguments?: string };
type ServerEvent = {
  type: string; item_id?: string; transcript?: string; delta?: string; item?: Item & { role?: string };
  response?: { status?: string; output?: Item[] }; error?: { code?: string; event_id?: string };
};
const OFFER_MS = 5000, BACK_MS = 5000;

export class OpenAiLine implements VoiceLine {
  private peer: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;
  private meter: AnalyserNode | null = null;
  private heard: AudioNode | null = null;
  private readonly player = new Audio();
  private lostTimer = 0;

  /** The assistant is making an answer. It can make only one at a time. */
  private answering = false;
  private speaking = false;
  /** The visitor is talking. The service answers by itself when they stop. */
  private listening = false;
  /** Something new came that deserves an answer, as soon as there is room for one. */
  private wanted = false;
  /** What the assistant asked for and has not heard back about. */
  private waiting = new Set<string>();
  private answerAfter = false;
  private spoke = false;
  private asked = 0;
  private failures = 0;

  private readonly events: VoiceLineEvents;
  private readonly speaker: AudioContext | null;
  private readonly microphone: MediaStream | null;

  /** Everything the assistant says also goes here, for the recording and for the lips of its picture. */
  private readonly tap: AudioNode | null;

  constructor(events: VoiceLineEvents, speaker: AudioContext | null, microphone: MediaStream | null, tap: AudioNode | null = null) {
    this.tap = tap;
    this.events = events;
    this.speaker = speaker;
    this.microphone = microphone;
    this.player.autoplay = true;
  }

  /** The browser's half of the connection. Our server hands it over and brings the other half back. */
  async offer(): Promise<string> {
    this.close();
    const peer = new RTCPeerConnection(), channel = peer.createDataChannel('oai-events');
    this.peer = peer;
    this.channel = channel;
    // Without a microphone it still needs something to listen to, so it gets silence.
    const track = this.microphone?.getAudioTracks()[0] ?? this.speaker?.createMediaStreamDestination().stream.getAudioTracks()[0];
    if (track) peer.addTrack(track, this.microphone ?? new MediaStream([track])); else peer.addTransceiver('audio', { direction: 'recvonly' });
    peer.ontrack = event => { if (this.peer === peer) this.play(event.streams[0] ?? new MediaStream([event.track])); };
    peer.onconnectionstatechange = () => {
      if (this.peer !== peer) return;
      window.clearTimeout(this.lostTimer);
      // A phone that changes from one network to another often finds its way back within seconds.
      if (peer.connectionState === 'disconnected') this.lostTimer = window.setTimeout(() => this.lost(peer), BACK_MS);
      if (peer.connectionState === 'failed') this.lost(peer);
    };
    channel.onopen = () => { if (this.channel === channel) this.events.onReady(); };
    channel.onclose = () => { if (this.channel === channel) this.lost(peer); };
    channel.onmessage = event => {
      if (this.channel !== channel) return;
      try { this.receive(JSON.parse(event.data as string) as ServerEvent); } catch { /* One message that cannot be read is skipped. */ }
    };
    await peer.setLocalDescription();
    // The addresses of this browser belong in the offer. They are there in a moment; a slow network does not hold up the call.
    if (peer.iceGatheringState !== 'complete') await new Promise<void>(done => {
      const timer = window.setTimeout(done, OFFER_MS);
      peer.onicecandidate = event => { if (!event.candidate) { window.clearTimeout(timer); done(); } };
    });
    return peer.localDescription?.sdp ?? '';
  }
  async open({ answer = '' }: VoiceWay) { await this.peer?.setRemoteDescription({ type: 'answer', sdp: answer }); }
  private lost(peer: RTCPeerConnection) { if (this.peer === peer) this.events.onLost(); }

  close() {
    const { peer, channel } = this;
    this.peer = null;
    this.channel = null;
    window.clearTimeout(this.lostTimer);
    this.answering = this.speaking = this.listening = this.wanted = this.answerAfter = this.spoke = false;
    this.waiting.clear();
    this.failures = 0;
    this.heard?.disconnect();
    this.heard = null;
    this.player.srcObject = null;
    channel?.close();
    peer?.close();
  }
  stop() { this.close(); }

  // ── Talking to the assistant ────────────────────────────────────────

  private send(message: object) { if (this.channel?.readyState === 'open') this.channel.send(JSON.stringify(message)); }
  private add(item: object) { this.send({ type: 'conversation.item.create', item }); }
  tell(text: string, fromPage: boolean) {
    this.add({ type: 'message', role: fromPage ? 'system' : 'user', content: [{ type: 'input_text', text }] });
    this.answer();
  }
  reply({ id }: VoiceAsk, reply: unknown, need: 'answer' | 'goodbye' | 'nothing') {
    if (!this.waiting.delete(id)) return;
    this.add({ type: 'function_call_output', call_id: id, output: JSON.stringify(reply) });
    // A note needs no answer, and nobody says goodbye twice. But when it said nothing at all, the visitor is still waiting.
    if (need === 'answer' || !this.spoke) this.answerAfter = true;
    if (!this.waiting.size && this.answerAfter) { this.answerAfter = false; this.answer(); }
  }
  /** Asks for an answer now, or right after the one that is being made. When the visitor is talking, one comes by itself. */
  private answer() {
    if (this.answering || this.listening) { this.wanted = true; return; }
    this.answering = true;
    this.wanted = false;
    this.asked += 1;
    this.send({ type: 'response.create', event_id: `answer-${this.asked}` });
  }

  private receive(event: ServerEvent) {
    switch (event.type) {
      // What the visitor said is written down a little later, often after the answer has begun. This keeps its place.
      case 'input_audio_buffer.speech_started': this.listening = true; break;
      case 'input_audio_buffer.speech_stopped': this.listening = false; break;
      case 'input_audio_buffer.committed': this.events.onPlace('guest', event.item_id ?? ''); break;
      case 'conversation.item.input_audio_transcription.completed': this.events.onWords('guest', event.transcript ?? '', event.item_id); this.events.onWordsDone(event.item_id); break;
      case 'conversation.item.input_audio_transcription.failed': this.events.onWordsDone(event.item_id); break;
      case 'response.output_audio_transcript.delta': this.events.onWords('agent', event.delta ?? '', event.item_id); break;
      case 'response.output_audio_transcript.done': this.events.onWordsDone(event.item_id); break;
      case 'output_audio_buffer.started': this.say(true); break;
      case 'output_audio_buffer.stopped': case 'output_audio_buffer.cleared': this.say(false); break;
      case 'response.created': this.answering = true; this.wanted = false; break;
      case 'response.done': if (event.response?.status === 'failed') this.failed(); else this.done(event.response?.output ?? []); break;
      case 'error': {
        if (!event.error?.event_id?.startsWith('answer-')) break;
        // Another answer came first. Ours follows it. After any other problem the visitor can simply go on talking.
        if (event.error.code === 'conversation_already_has_active_response') this.wanted = true; else this.answering = false;
        break;
      }
      default:
    }
  }
  /** One more try, because a busy moment passes. */
  private failed() {
    this.answering = false;
    this.failures += 1;
    if (this.failures > 1) this.events.onSilent(); else this.answer();
  }
  /** An answer is complete: its words, and what the assistant wants done. */
  private done(output: Item[]) {
    this.answering = false;
    this.failures = 0;
    this.spoke = output.some(item => item.type === 'message');
    // When the visitor interrupts, the last request can be cut off halfway.
    const calls = output.filter(item => item.type === 'function_call' && item.status === 'completed' && item.call_id && item.name).map(item => {
      let args: Record<string, unknown> = {};
      try { args = JSON.parse(item.arguments || '{}') as Record<string, unknown>; } catch { /* It asked in a way nobody can read. The server says what is missing. */ }
      return { id: item.call_id!, name: item.name!, args };
    });
    calls.forEach(call => this.waiting.add(call.id));
    if (calls.length) this.events.onAsk(calls);
    if (this.wanted && calls.length) { this.wanted = false; this.answerAfter = true; } else if (this.wanted) this.answer();
  }

  // ── Sound ───────────────────────────────────────────────────────────

  private play(stream: MediaStream) {
    this.player.srcObject = stream;
    if (this.speaker) {
      this.heard = this.speaker.createMediaStreamSource(stream);
      this.meter ??= Object.assign(this.speaker.createAnalyser(), { fftSize: 256 });
      this.heard.connect(this.meter);
      if (this.tap) this.heard.connect(this.tap);
    }
    // Some phones do not let a page start sound by itself. The speaker was opened by the visitor's own press, so it may.
    this.player.play().catch((error: DOMException) => { if (error.name === 'NotAllowedError' && this.speaker) this.heard?.connect(this.speaker.destination); });
  }
  private say(on: boolean) { this.speaking = on; this.events.onSpeaking(on); }
  hush() {
    this.wanted = false;
    if (this.answering) this.send({ type: 'response.cancel' });
    if (this.speaking) this.send({ type: 'output_audio_buffer.clear' });
  }
  busy() { return this.speaking || this.answering; }
  level() { return this.speaking ? loudness(this.meter) : 0; }
}
