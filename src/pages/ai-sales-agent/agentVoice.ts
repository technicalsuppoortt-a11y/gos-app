/**
 * The visitor's side of a call with the AI assistant. The voice itself comes from Google or OpenAI, straight to the
 * browser. Our server opens it, does what the assistant asks for, and keeps the words.
 */
import { GoogleLine } from './googleLine';
import { OpenAiLine } from './openaiLine';
import type { VoiceAsk, VoiceLine, VoiceLineEvents, VoiceName, VoiceWay } from './voiceLine';

/** `ago`: how long before it was sent this was said, in milliseconds. A recording finds the place with it. */
export type TalkLine = { from: 'agent' | 'guest'; text: string; ago?: number };
export type AgentPhase = 'connecting' | 'listening' | 'speaking' | 'reconnecting' | 'failed';
/** Where the assistant's requests go: the visitor's call, or a manager's test. */
export type AgentLink = {
  /** The voice the platform uses, when the page knows it. The server has the last word. */
  voice?: VoiceName;
  /** `again` in the answer: this call had already started, so the assistant does not greet twice. */
  join: (again: boolean, offer?: string) => Promise<VoiceWay & { endsAt?: number; again?: boolean; over?: boolean }>;
  act: (name: string, args: Record<string, unknown>) => Promise<{ reply?: unknown; end?: boolean; over?: boolean }>;
  say: (lines: TalkLine[]) => Promise<unknown>;
};
export type AgentEvents = { onPhase: (phase: AgentPhase) => void; onTalk: (lines: TalkLine[]) => void; onEnd: (reason: 'agent' | 'time-limit' | 'over') => void };

const VOICES = { google: GoogleLine, openai: OpenAiLine };
const SAVE_MS = 5_000, WRAP_UP_MS = 60_000, CONNECT_MS = 15_000, MOST_TRIES = 4, LATE_LINES = 6;
/** The assistant takes notes without stopping the conversation, so the answer to these stays silent. */
const QUIET = new Set(['update_notes']);

/** Phones only allow sound that starts from a press, so the page opens this at once and hands it over later. */
export function openSpeaker(): AudioContext | null {
  try { const context = new AudioContext(); void context.resume().catch(() => undefined); return context; } catch { return null; }
}

export class AgentVoice {
  private line: { name: VoiceName; voice: VoiceLine } | null = null;
  private ready = false;
  private stopped = false;
  private lastTry = false;
  private tries = 0;
  private joined = false;
  private greet = true;
  private ending = false;
  private phase: AgentPhase = 'connecting';
  /** Everything that was said, in order. A line stays open while words are still coming. */
  private lines: (TalkLine & { id: string; open: boolean; at: number })[] = [];
  private kept = 0;
  private unsaved: (TalkLine & { at: number })[] = [];
  private cancelled = new Set<string>();
  private timers: number[] = [];
  private connectTimer = 0;
  private pending: { text: string; fromPage: boolean }[] = [];

  private readonly link: AgentLink;
  private readonly events: AgentEvents;
  private readonly speaker: AudioContext | null;
  private readonly microphone: MediaStream | null;
  /** What the assistant says, also after the line dropped and came back. */
  readonly tap: GainNode | null;
  readonly sound: MediaStream | null;
  /** The assistant's moving picture, when it has one, for a recording with a picture. */
  face: MediaStream | null = null;

  constructor(link: AgentLink, events: AgentEvents, speaker: AudioContext | null, microphone: MediaStream | null) {
    this.link = link;
    this.events = events;
    this.speaker = speaker;
    this.microphone = microphone;
    this.tap = speaker?.createGain() ?? null;
    const kept = speaker?.createMediaStreamDestination();
    if (this.tap && kept) this.tap.connect(kept);
    this.sound = kept?.stream ?? null;
    this.timers.push(window.setInterval(() => void this.save(), SAVE_MS));
  }

  async start() {
    if (this.link.voice) this.use(this.link.voice);
    await this.connect();
  }

  /** How loud the assistant is right now, from 0 to 1, for the moving picture. */
  level(): number { return this.line?.voice.level() ?? 0; }

  /** Something the visitor typed. */
  write(text: string) {
    const clean = text.trim().slice(0, 1000);
    if (!clean) return;
    this.closeLines();
    this.lines.push({ from: 'guest', text: clean, id: '', open: false, at: Date.now() });
    this.showTalk();
    this.line?.voice.hush();
    this.tell(clean, false);
  }
  /** Tells the assistant about something that happened on the page. */
  note(text: string) { this.tell(text, true); }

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
    this.closeLines();
    void this.save();
    this.timers.forEach(timer => { window.clearInterval(timer); window.clearTimeout(timer); });
    window.clearTimeout(this.connectTimer);
    this.line?.voice.stop();
    void this.speaker?.close().catch(() => undefined);
  }

  // ── The connection ──────────────────────────────────────────────────

  private use(name: VoiceName) {
    if (this.line?.name === name) return this.line.voice;
    this.line?.voice.stop();
    const voice: VoiceLine = new VOICES[name](this.heard, this.speaker, this.microphone, this.tap);
    this.line = { name, voice };
    return voice;
  }
  private async connect() {
    this.tries += 1;
    this.ready = false;
    try {
      this.closeLines();
      await this.save();
      let way = await this.link.join(this.joined, await this.line?.voice.offer?.());
      if (this.stopped) return;
      if (way.over) return this.end('over');
      const voice = this.use(way.voice ?? 'google');
      if (voice.offer && !way.answer) way = await this.link.join(this.joined, await voice.offer());
      if (this.stopped) return;
      if (way.over || !way.url && !way.answer) return this.end('over');
      if (way.endsAt && !this.joined) this.watchTime(way.endsAt);
      this.greet = !this.joined && !way.again;
      window.clearTimeout(this.connectTimer);
      this.connectTimer = window.setTimeout(() => { if (!this.ready) this.lost(); }, CONNECT_MS);
      await voice.open(way);
    } catch {
      if (!this.stopped) this.lost();
    }
  }
  private hangUp() { this.ready = false; window.clearTimeout(this.connectTimer); this.line?.voice.close(); }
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

  private tell(text: string, fromPage: boolean) { if (this.ready) this.line?.voice.tell(text, fromPage); else this.pending.push({ text, fromPage }); }

  private readonly heard: VoiceLineEvents = {
    onReady: () => {
      window.clearTimeout(this.connectTimer);
      this.ready = true;
      this.joined = true;
      this.tries = 0;
      this.show('listening');
      const waiting = this.pending.splice(0);
      if (this.greet) this.note('The visitor has just joined the call. Greet them now.');
      else if (!waiting.length) this.note('The line is back. Go on from where you stopped, in one short sentence.');
      waiting.forEach(({ text, fromPage }) => this.tell(text, fromPage));
    },
    onLost: () => this.lost(),
    // Connecting again would not help, so the page says so and the visitor decides.
    onSilent: () => { this.hangUp(); this.show('failed'); },
    // The service closes long connections. The call goes on over a new one as soon as the assistant has finished its sentence.
    onLeaving: () => this.whenQuiet(() => { if (this.ready) { this.hangUp(); this.show('reconnecting'); void this.connect(); } }, 3000),
    onSpeaking: on => { if (on) this.show('speaking'); else if (this.phase === 'speaking') this.show('listening'); },
    onPlace: (from, id) => { this.lines.push({ from, text: '', id, open: true, at: Date.now() }); },
    onWords: (from, text, id = '') => {
      let line = id ? this.lines.find(row => row.id === id) : this.lines.at(-1);
      if (!id && line && (!line.open || line.from !== from)) { line.open = false; line = undefined; }
      if (line) line.text = `${line.text}${text}`.trimStart(); else this.lines.push({ from, text: text.trimStart(), id, open: true, at: Date.now() });
      this.showTalk();
    },
    onWordsDone: id => { if (id) this.lines.forEach(line => { if (line.id === id) line.open = false; }); else this.closeLines(); },
    onAsk: asks => void this.work(asks),
    onCancel: id => { this.cancelled.add(id); },
  };

  private async work(asks: VoiceAsk[]) {
    for (const ask of asks) {
      let answer: Awaited<ReturnType<AgentLink['act']>>;
      try { answer = await this.link.act(ask.name, ask.args ?? {}); } catch { answer = { reply: { ok: false, problem: 'This did not work. Go on without it.' } }; }
      if (this.stopped) return;
      if (answer.over) return this.end('over');
      if (this.ready && !this.cancelled.has(ask.id)) this.line?.voice.reply(ask, answer.reply ?? {}, QUIET.has(ask.name) ? 'nothing' : answer.end ? 'goodbye' : 'answer');
      if (answer.end) { this.ending = true; this.timers.push(window.setTimeout(() => this.whenQuiet(() => this.end('agent'), 12_000), 1500)); }
    }
  }
  private end(reason: 'agent' | 'time-limit' | 'over') { if (this.stopped) return; this.stop(); this.events.onEnd(reason); }
  private watchTime(endsAt: number) {
    // The server's clock and this device's clock can differ by minutes, but a call is never longer than half an hour.
    const left = Math.min(30 * 60_000, Math.max(30_000, endsAt - Date.now())), wrapUp = Math.min(WRAP_UP_MS, left / 3);
    this.timers.push(
      window.setTimeout(() => this.note(`${wrapUp === WRAP_UP_MS ? 'One minute is' : `Only ${Math.round(wrapUp / 1000)} seconds are`} left. Finish what you are saying, make sure you have their name and phone number, tell them what happens next, say goodbye and call end_call.`), left - wrapUp),
      window.setTimeout(() => this.end('time-limit'), left),
    );
  }
  private whenQuiet(action: () => void, atMost: number) {
    const until = Date.now() + atMost;
    const look = () => { if (this.stopped) return; if (!this.line?.voice.busy() || Date.now() > until) action(); else this.timers.push(window.setTimeout(look, 150)); };
    look();
  }
  private show(phase: AgentPhase) { if (phase !== this.phase && !this.stopped) { this.phase = phase; this.events.onPhase(phase); } }

  // ── Words ───────────────────────────────────────────────────────────

  private showTalk() { this.events.onTalk(this.lines.filter(line => line.text).map(({ from, text }) => ({ from, text }))); }
  private closeLines() { this.lines.forEach(line => { line.open = false; }); }
  private async save() {
    // Lines are saved in order, so one that is still open holds back the ones after it. But not for ever.
    this.lines.slice(this.kept, -LATE_LINES).forEach(line => { line.open = false; });
    for (let line = this.lines[this.kept]; line && !line.open; line = this.lines[this.kept]) {
      this.kept += 1;
      if (line.text.trim()) this.unsaved.push({ from: line.from, text: line.text.trim(), at: line.at });
    }
    if (!this.joined || !this.unsaved.length) return;
    const lines = this.unsaved.splice(0, 40);
    try { await this.link.say(lines.map(({ at, ...line }) => ({ ...line, ago: Math.max(0, Date.now() - at) }))); } catch {
      this.unsaved.unshift(...lines);
      // Nothing saves again once the call is over, so the last words get a second try.
      if (this.stopped && !this.lastTry) { this.lastTry = true; window.setTimeout(() => void this.save(), 1500); }
    }
  }
}
