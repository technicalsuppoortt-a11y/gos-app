/**
 * The visitor's side of a call with the AI assistant. The browser sends the microphone straight to Google's voice
 * service and plays the answer. Our server gives out the pass, does what the assistant asks for, and keeps the words.
 */
export type TalkLine = { from: 'agent' | 'guest'; text: string };
export type AgentPhase = 'connecting' | 'listening' | 'speaking' | 'reconnecting' | 'failed';
/** Where the assistant's requests go: the visitor's call, or a manager's test. */
export type AgentLink = {
  /** `again` in the answer: this call had already started, so the assistant does not greet twice. */
  join: (again: boolean) => Promise<{ url?: string; endsAt?: number; again?: boolean; over?: boolean }>;
  act: (name: string, args: Record<string, unknown>) => Promise<{ reply?: unknown; end?: boolean; over?: boolean }>;
  say: (lines: TalkLine[]) => Promise<unknown>;
};
export type AgentEvents = { onPhase: (phase: AgentPhase) => void; onTalk: (lines: TalkLine[]) => void; onEnd: (reason: 'agent' | 'time-limit' | 'over') => void };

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
const SAVE_MS = 5_000, WRAP_UP_MS = 60_000, CONNECT_MS = 15_000, MOST_TRIES = 4;
/** The assistant takes notes without stopping the conversation, so the answer to these stays silent. */
const QUIET = new Set(['update_notes']);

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

/** Phones only allow sound that starts from a press, so the page opens this at once and hands it over later. */
export function openSpeaker(): AudioContext | null {
  try { const context = new AudioContext(); void context.resume().catch(() => undefined); return context; } catch { return null; }
}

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

export class AgentVoice {
  private socket: WebSocket | null = null;
  private ready = false;
  private stopped = false;
  private tries = 0;
  private joined = false;
  private greet = true;
  private ending = false;
  private phase: AgentPhase = 'connecting';
  private playing = new Set<AudioBufferSourceNode>();
  private playAt = 0;
  private readonly meter: AnalyserNode | null = null;
  private lines: TalkLine[] = [];
  private open: TalkLine | null = null;
  private unsaved: TalkLine[] = [];
  private cancelled = new Set<string>();
  private timers: number[] = [];
  private connectTimer = 0;
  private ear: { node: AudioWorkletNode; source: MediaStreamAudioSourceNode } | null = null;
  private pending: string[] = [];

  private readonly link: AgentLink;
  private readonly events: AgentEvents;
  private readonly speaker: AudioContext | null;
  private readonly microphone: MediaStream | null;

  constructor(link: AgentLink, events: AgentEvents, speaker: AudioContext | null, microphone: MediaStream | null) {
    this.link = link;
    this.events = events;
    this.speaker = speaker;
    this.microphone = microphone;
    if (speaker) {
      this.meter = speaker.createAnalyser();
      this.meter.fftSize = 256;
      this.meter.connect(speaker.destination);
    }
    this.timers.push(window.setInterval(() => void this.save(), SAVE_MS));
  }

  async start() {
    void this.listen();
    await this.connect();
  }

  /** How loud the assistant is right now, from 0 to 1, for the moving picture. */
  level(): number {
    if (!this.meter || !this.playing.size) return 0;
    const data = new Uint8Array(this.meter.fftSize);
    this.meter.getByteTimeDomainData(data);
    let most = 0;
    for (const value of data) most = Math.max(most, Math.abs(value - 128));
    return Math.min(1, most / 90);
  }

  /** Something the visitor typed. */
  write(text: string) {
    const clean = text.trim().slice(0, 1000);
    if (!clean) return;
    this.close();
    this.lines = [...this.lines, { from: 'guest', text: clean }];
    this.unsaved.push({ from: 'guest', text: clean });
    this.events.onTalk(this.lines);
    this.quiet();
    this.tell(clean);
  }
  /** Tells the assistant about something that happened on the page. In brackets, so it does not sound like the visitor. */
  note(text: string) { this.tell(`(${text})`); }

  /** The visitor pressed the button for a person, so this does not wait for the assistant to decide. */
  async person() {
    const answer = await this.link.act('call_person', { reason: 'Pressed the button to talk to a person' }).catch(() => null);
    const joining = (answer?.reply as { ok?: boolean } | undefined)?.ok === true;
    this.note(joining ? 'The visitor pressed the button to talk to a person. A salesperson is being called now. Say so in one sentence and keep helping them meanwhile.' : 'The visitor pressed the button to talk to a person, but nobody can join right now. Say sorry in one sentence and offer a call back or the calendar.');
    return joining;
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    this.close();
    void this.save();
    this.timers.forEach(timer => { window.clearInterval(timer); window.clearTimeout(timer); });
    window.clearTimeout(this.connectTimer);
    this.quiet();
    this.ear?.source.disconnect();
    this.ear?.node.port.close();
    this.ear?.node.disconnect();
    this.hangUp();
    void this.speaker?.close().catch(() => undefined);
  }

  // ── The connection ──────────────────────────────────────────────────

  private async connect() {
    this.tries += 1;
    this.ready = false;
    try {
      await this.save();
      const { url, endsAt, again, over } = await this.link.join(this.joined);
      if (this.stopped) return;
      if (over || !url) return this.end('over');
      if (endsAt && !this.joined) this.watchTime(endsAt);
      this.greet = !this.joined && !again;
      const socket = new WebSocket(url);
      socket.binaryType = 'arraybuffer';
      this.socket = socket;
      window.clearTimeout(this.connectTimer);
      this.connectTimer = window.setTimeout(() => { if (this.socket === socket && !this.ready) socket.close(); }, CONNECT_MS);
      socket.onopen = () => socket.send(JSON.stringify({ setup: { model: MODEL } }));
      socket.onmessage = event => {
        if (this.socket !== socket) return;
        try { this.receive(JSON.parse(typeof event.data === 'string' ? event.data : new TextDecoder().decode(event.data as ArrayBuffer)) as ServerMessage); } catch { /* One message that cannot be read is skipped. */ }
      };
      socket.onclose = () => { if (this.socket === socket) this.lost(); };
    } catch {
      if (!this.stopped) this.lost();
    }
  }
  private hangUp() { const socket = this.socket; this.socket = null; this.ready = false; try { socket?.close(); } catch { /* It was closed already. */ } }
  private lost() {
    this.hangUp();
    if (this.stopped) return;
    if (this.ending) return this.end('agent');
    if (this.tries >= MOST_TRIES) return this.show('failed');
    this.show(this.joined ? 'reconnecting' : 'connecting');
    this.timers.push(window.setTimeout(() => { if (!this.stopped) void this.connect(); }, 600 * this.tries));
  }
  /** For the "try again" button. */
  again() { this.tries = 0; this.show('reconnecting'); void this.connect(); }

  private send(message: object) { if (this.ready && this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message)); }
  private tell(text: string) { if (this.ready) this.send({ realtimeInput: { text } }); else this.pending.push(text); }

  private receive(message: ServerMessage) {
    if (message.setupComplete) {
      window.clearTimeout(this.connectTimer);
      this.ready = true;
      this.joined = true;
      this.tries = 0;
      this.show('listening');
      const waiting = this.pending.splice(0);
      if (this.greet) this.note('The visitor has just joined the call. Greet them now.');
      else if (!waiting.length) this.note('The line is back. Go on from where you stopped, in one short sentence.');
      waiting.forEach(text => this.tell(text));
      return;
    }
    // The service closes long connections. The call goes on over a new one as soon as the assistant has finished its sentence.
    if (message.goAway) { this.whenQuiet(() => { if (this.ready) { this.hangUp(); this.show('reconnecting'); void this.connect(); } }, 3000); return; }
    const content = message.serverContent;
    if (content) {
      if (content.interrupted) this.quiet();
      if (content.inputTranscription?.text) this.hear('guest', content.inputTranscription.text);
      if (content.outputTranscription?.text) this.hear('agent', content.outputTranscription.text);
      for (const part of content.modelTurn?.parts ?? []) if (part.inlineData?.data && (part.inlineData.mimeType ?? 'audio/pcm').startsWith('audio/pcm')) this.play(part.inlineData.data, part.inlineData.mimeType);
      if (content.turnComplete || content.interrupted) this.close();
    }
    message.toolCallCancellation?.ids?.forEach(id => this.cancelled.add(id));
    if (message.toolCall?.functionCalls?.length) void this.work(message.toolCall.functionCalls);
  }

  private async work(calls: { id: string; name: string; args?: Record<string, unknown> }[]) {
    for (const { id, name, args } of calls) {
      let answer: Awaited<ReturnType<AgentLink['act']>>;
      try { answer = await this.link.act(name, args ?? {}); } catch { answer = { reply: { ok: false, problem: 'This did not work. Go on without it.' } }; }
      if (this.stopped) return;
      if (answer.over) return this.end('over');
      if (!this.cancelled.has(id)) this.send({ toolResponse: { functionResponses: [{ id, name, response: answer.reply ?? {}, ...(QUIET.has(name) ? { scheduling: 'SILENT' } : {}) }] } });
      if (answer.end) { this.ending = true; this.timers.push(window.setTimeout(() => this.whenQuiet(() => this.end('agent'), 12_000), 1500)); }
    }
  }
  private end(reason: 'agent' | 'time-limit' | 'over') { if (this.stopped) return; this.stop(); this.events.onEnd(reason); }
  private watchTime(endsAt: number) {
    // The server's clock and this device's clock can differ by minutes, but a call is never longer than half an hour.
    const left = Math.min(30 * 60_000, Math.max(30_000, endsAt - Date.now()));
    this.timers.push(
      window.setTimeout(() => this.note('One minute is left. Finish what you are saying, make sure you have their name and phone number, tell them what happens next, say goodbye and call end_call.'), Math.max(5_000, left - WRAP_UP_MS)),
      window.setTimeout(() => this.end('time-limit'), left),
    );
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
    this.show('speaking');
    source.onended = () => { this.playing.delete(source); if (!this.playing.size && this.phase === 'speaking') this.show('listening'); };
  }
  /** The visitor started to talk, so what was still to be said is dropped at once. */
  private quiet() {
    for (const source of this.playing) { source.onended = null; try { source.stop(); } catch { /* It had not started. */ } }
    this.playing.clear();
    this.playAt = 0;
    if (this.phase === 'speaking') this.show('listening');
  }
  private whenQuiet(action: () => void, atMost: number) {
    const until = Date.now() + atMost;
    const look = () => { if (this.stopped) return; if (!this.playing.size || Date.now() > until) action(); else this.timers.push(window.setTimeout(look, 150)); };
    look();
  }
  private show(phase: AgentPhase) { if (phase !== this.phase && !this.stopped) { this.phase = phase; this.events.onPhase(phase); } }

  // ── Words ───────────────────────────────────────────────────────────

  private hear(from: TalkLine['from'], text: string) {
    if (this.open && this.open.from !== from) this.close();
    if (this.open) { this.open = { from, text: this.open.text + text }; this.lines = [...this.lines.slice(0, -1), this.open]; } else { this.open = { from, text: text.trimStart() }; this.lines = [...this.lines, this.open]; }
    this.events.onTalk(this.lines);
  }
  private close() { if (this.open?.text.trim()) this.unsaved.push({ from: this.open.from, text: this.open.text.trim() }); this.open = null; }
  private async save() {
    if (!this.joined || !this.unsaved.length) return;
    const lines = this.unsaved.splice(0, 40);
    try { await this.link.say(lines); } catch { if (!this.stopped) this.unsaved.unshift(...lines); }
  }
}
