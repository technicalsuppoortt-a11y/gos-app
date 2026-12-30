import { loudness, type VoiceAsk, type VoiceLine, type VoiceLineEvents, type VoiceWay } from './voiceLine';

/**
 * The assistant's voice from Google. The page sends the microphone over a WebSocket, a small piece at a time, and plays
 * the pieces of the answer one after the other.
 */
type ServerMessage = {
  setupComplete?: object; goAway?: object;
  serverContent?: {
    interrupted?: boolean; turnComplete?: boolean; modelTurn?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] };
    inputTranscription?: { text?: string }; outputTranscription?: { text?: string };
  };
  toolCall?: { functionCalls?: { id: string; name: string; args?: Record<string, unknown> }[] };
  toolCallCancellation?: { ids?: string[] };
};
const MODEL = 'models/gemini-4-live', HEARD_RATE = 16_000, SPOKEN_RATE = 24_000;

/** Runs beside the page: turns the microphone into the 16 kHz sound the service listens to, in pieces of 40 ms. */
const EAR = `registerProcessor('ear', class extends AudioWorkletProcessor {
  constructor() { super(); this.step = sampleRate / ${HEARD_RATE}; this.at = 0; this.sum = 0; this.count = 0; this.out = new Int16Array(${HEARD_RATE * 0.04}); this.size = 0; }
  process(inputs) {
    const input = inputs[0][0];
    if (input) for (let i = 0; i < input.length; i++) {
      this.sum += input[i]; this.count++; this.at++;
      if (this.at < this.step) continue;
      this.at -= this.step;
      const value = Math.max(-1, Math.min(1, this.sum / this.count));
      this.out[this.size++] = value * 32767; this.sum = 0; this.count = 0;
      if (this.size === this.out.length) { this.port.postMessage(this.out.slice()); this.size = 0; }
    }
    return true;
  }
});`;

const toBase64 = (samples: Int16Array) => {
  const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
  let text = '';
  for (let at = 0; at < bytes.length; at += 1) text += String.fromCharCode(bytes[at]);
  return btoa(text);
};
function fromBase64(data: string): Float32Array<ArrayBuffer> {
  const text = atob(data), bytes = new Uint8Array(text.length - text.length % 2);
  for (let at = 0; at < bytes.length; at += 1) bytes[at] = text.charCodeAt(at);
  const view = new DataView(bytes.buffer), sound = new Float32Array(bytes.length / 2);
  for (let at = 0; at < sound.length; at += 1) sound[at] = view.getInt16(at * 2, true) / 32768;
  return sound;
}

export class GoogleLine implements VoiceLine {
  private socket: WebSocket | null = null;
  private ready = false;
  private playing = new Set<AudioBufferSourceNode>();
  private playAt = 0;
  private readonly meter: AnalyserNode | null = null;
  private ear: { node: AudioWorkletNode; source: MediaStreamAudioSourceNode } | null = null;
  private stopped = false;

  private readonly events: VoiceLineEvents;
  private readonly speaker: AudioContext | null;
  private readonly microphone: MediaStream | null;

  /** `tap`: everything the assistant says also goes there, for the recording and for the lips of its picture. */
  constructor(events: VoiceLineEvents, speaker: AudioContext | null, microphone: MediaStream | null, tap: AudioNode | null = null) {
    this.events = events;
    this.speaker = speaker;
    this.microphone = microphone;
    if (speaker) {
      this.meter = speaker.createAnalyser();
      this.meter.fftSize = 256;
      this.meter.connect(speaker.destination);
      if (tap) this.meter.connect(tap);
    }
    void this.listen();
  }

  async open({ url = '' }: VoiceWay) {
    const socket = new WebSocket(url);
    socket.binaryType = 'arraybuffer';
    this.socket = socket;
    socket.onopen = () => socket.send(JSON.stringify({ setup: { model: MODEL } }));
    socket.onmessage = event => {
      if (this.socket !== socket) return;
      try { this.receive(JSON.parse(typeof event.data === 'string' ? event.data : new TextDecoder().decode(event.data as ArrayBuffer)) as ServerMessage); } catch { /* One message that cannot be read is skipped. */ }
    };
    socket.onclose = () => { if (this.socket === socket) this.events.onLost(); };
  }
  close() { const socket = this.socket; this.socket = null; this.ready = false; try { socket?.close(); } catch { /* It was closed already. */ } }
  stop() {
    this.stopped = true;
    this.hush();
    this.ear?.source.disconnect();
    this.ear?.node.port.close();
    this.ear?.node.disconnect();
    this.close();
  }

  /** What the page says stands in brackets, so it does not sound like the visitor. */
  tell(text: string, fromPage: boolean) { this.send({ realtimeInput: { text: fromPage ? `(${text})` : text } }); }
  reply({ id, name }: VoiceAsk, reply: unknown, need: 'answer' | 'goodbye' | 'nothing') {
    this.send({ toolResponse: { functionResponses: [{ id, name, response: reply, ...(need === 'nothing' ? { scheduling: 'SILENT' } : {}) }] } });
  }
  private send(message: object) { if (this.ready && this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message)); }

  private receive(message: ServerMessage) {
    if (message.setupComplete) { this.ready = true; this.events.onReady(); return; }
    if (message.goAway) return this.events.onLeaving();
    const content = message.serverContent;
    if (content) {
      if (content.interrupted) this.hush();
      if (content.inputTranscription?.text) this.events.onWords('guest', content.inputTranscription.text);
      if (content.outputTranscription?.text) this.events.onWords('agent', content.outputTranscription.text);
      for (const part of content.modelTurn?.parts ?? []) if (part.inlineData?.data && (part.inlineData.mimeType ?? 'audio/pcm').startsWith('audio/pcm')) this.play(part.inlineData.data, part.inlineData.mimeType);
      if (content.turnComplete || content.interrupted) this.events.onWordsDone();
    }
    message.toolCallCancellation?.ids?.forEach(id => this.events.onCancel(id));
    if (message.toolCall?.functionCalls?.length) this.events.onAsk(message.toolCall.functionCalls);
  }

  // ── Sound ───────────────────────────────────────────────────────────

  private async listen() {
    if (!this.speaker || !this.microphone?.getAudioTracks().length) return;
    const address = URL.createObjectURL(new Blob([EAR], { type: 'text/javascript' }));
    try {
      await this.speaker.audioWorklet.addModule(address);
      if (this.stopped) return;
      const source = this.speaker.createMediaStreamSource(this.microphone), node = new AudioWorkletNode(this.speaker, 'ear', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
      node.port.onmessage = event => this.send({ realtimeInput: { audio: { data: toBase64(event.data as Int16Array), mimeType: `audio/pcm;rate=${HEARD_RATE}` } } });
      source.connect(node);
      this.ear = { node, source };
    } catch { /* The visitor can still write, and still hears the answers. */ } finally { URL.revokeObjectURL(address); }
  }
  private play(data: string, type?: string) {
    if (!this.speaker || !this.meter) return;
    if (this.speaker.state !== 'running') void this.speaker.resume().catch(() => undefined);
    const sound = fromBase64(data), rate = Number(/rate=(\d+)/.exec(type ?? '')?.[1]) || SPOKEN_RATE;
    if (!sound.length) return;
    const buffer = this.speaker.createBuffer(1, sound.length, rate), source = this.speaker.createBufferSource();
    buffer.copyToChannel(sound, 0);
    source.buffer = buffer;
    source.connect(this.meter);
    // The pieces are lined up one after the other. A little room at the start covers an uneven connection.
    const now = this.speaker.currentTime;
    if (this.playAt < now + 0.02) this.playAt = now + 0.12;
    source.start(this.playAt);
    this.playAt += buffer.duration;
    this.playing.add(source);
    this.events.onSpeaking(true);
    source.onended = () => { this.playing.delete(source); if (!this.playing.size) this.events.onSpeaking(false); };
  }
  /** What was still to be said is dropped at once. */
  hush() {
    for (const source of this.playing) { source.onended = null; try { source.stop(); } catch { /* It had not started. */ } }
    this.playing.clear();
    this.playAt = 0;
    this.events.onSpeaking(false);
  }
  busy() { return this.playing.size > 0; }
  level() { return this.playing.size ? loudness(this.meter) : 0; }
}
