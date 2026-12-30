/**
 * Records a call in the salesperson's browser, or a call with the AI assistant in the visitor's, and sends it in small parts, so a page that closes loses only the last
 * seconds. It has a picture when the account wants that and the visitor's page said so. It also notes who talks when. When the account wants text, every
 * turn is sent by itself too: that is how each line of the text knows who said it.
 */
import type { Side } from './desk';
import { refusal } from './liveApi';
import { MeetingPicture, type Scene } from './meetingPicture';
import { SoundMix } from './soundMix';
import { every } from './steady';

const PART_MS = 20_000, FILM_PART_MS = 10_000, LISTEN_MS = 100;
/** The server takes parts up to 5 MB. */
const MOST_BYTES = 3_500_000;
/** A turn starts after this much talking, and ends after this much silence. */
const START_MS = 200, SILENCE_MS = 900, LONGEST_TURN_MS = 25_000;
/** Turns are cut from a line that runs behind, so the first word is always in. */
const BEHIND_S = 0.6;
const RETRY_MS = [1_000, 3_000, 8_000, 15_000, 30_000];
const BITS = 32_000;
/** Enough to read a shared screen, and little enough to leave room for the call itself: about 70 MB for 15 minutes. */
const FILM_BITS = 600_000;

type Turn = { who: Side; at: number; to: number; sound: Blob | null };
type Part = { sound: Blob; seconds: number; turns: Promise<Turn>[]; last: boolean };
/** How this browser reaches the server: as a salesperson, or as the visitor of this one call. */
export type RecordAsk = <T>(act: 'start' | 'image' | 'part', data: object) => Promise<T>;
/** `film`: it records sound and picture. `on`: only the sound. */
export type RecorderState = 'on' | 'film' | 'done' | 'failed';
export const isRecording = (state: string) => state === 'on' || state === 'film';

const recordable = () => (typeof MediaRecorder === 'undefined' ? '' : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(type => MediaRecorder.isTypeSupported(type)) ?? '');
/** The film that goes with this kind of sound. Empty when this browser cannot make one. */
const filmable = (sound: string) => (!sound || typeof HTMLCanvasElement.prototype.captureStream !== 'function' ? '' : ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(type => type.slice(6, 9) === sound.slice(6, 9) && MediaRecorder.isTypeSupported(type)) ?? '');
const base64 = (blob: Blob) => new Promise<string>((done, fail) => {
  const reader = new FileReader();
  reader.onload = () => done(String(reader.result).split(',')[1] ?? '');
  reader.onerror = () => fail(reader.error ?? new Error('unreadable'));
  reader.readAsDataURL(blob);
});

/** Hears one side: when they talk, and their words by themselves. */
class Ear {
  readonly input: GainNode;
  private readonly meter: AnalyserNode;
  private readonly wave: Float32Array<ArrayBuffer>;
  private readonly behind: MediaStreamAudioDestinationNode | null;
  private quiet = 0.004;
  private loudFor = 0;
  private last = 0;
  private turn: { at: number; recorder: MediaRecorder | null; sound: Promise<Blob | null> } | null = null;
  private readonly who: Side;
  private readonly type: string;
  private readonly found: (turn: Promise<Turn>) => void;

  constructor(context: AudioContext, who: Side, type: string, words: boolean, found: (turn: Promise<Turn>) => void) {
    this.who = who;
    this.type = type;
    this.found = found;
    this.input = context.createGain();
    this.meter = context.createAnalyser();
    this.meter.fftSize = 4096;
    this.wave = new Float32Array(this.meter.fftSize);
    this.input.connect(this.meter);
    this.behind = words ? context.createMediaStreamDestination() : null;
    if (this.behind) { const delay = context.createDelay(1); delay.delayTime.value = BEHIND_S; this.input.connect(delay).connect(this.behind); }
  }

  /** `now`: milliseconds since the recording started. */
  listen(now: number) {
    this.meter.getFloatTimeDomainData(this.wave);
    let sum = 0;
    for (const value of this.wave) sum += value * value;
    const level = Math.sqrt(sum / this.wave.length), talking = level > Math.max(0.01, this.quiet * 3);
    // The noise of the room is learned slowly, and faster when it gets quieter.
    this.quiet += (Math.min(level, 0.05) - this.quiet) * (level < this.quiet ? 0.2 : 0.004);
    if (talking) { this.loudFor += LISTEN_MS; this.last = now; } else if (!this.turn) this.loudFor = 0;
    if (!this.turn && this.loudFor >= START_MS) this.begin(Math.max(0, now - this.loudFor));
    else if (this.turn && (now - this.last > SILENCE_MS || now - this.turn.at > LONGEST_TURN_MS)) this.end(now);
  }

  private begin(at: number) {
    let recorder: MediaRecorder | null = null, sound: Promise<Blob | null> = Promise.resolve(null);
    if (this.behind) try {
      const own = recorder = new MediaRecorder(this.behind.stream, { mimeType: this.type, audioBitsPerSecond: BITS });
      sound = new Promise(done => { own.ondataavailable = event => done(event.data.size ? event.data : null); own.onerror = () => done(null); });
      own.start();
    } catch { recorder = null; }
    this.turn = { at, recorder, sound };
  }

  end(now: number) {
    const turn = this.turn;
    if (!turn) return;
    this.turn = null;
    this.loudFor = 0;
    if (turn.recorder?.state === 'recording') turn.recorder.stop();
    const to = Math.min(now, this.last + LISTEN_MS);
    this.found(turn.sound.then(sound => ({ who: this.who, at: Math.round(turn.at), to: Math.round(Math.max(to, turn.at + LISTEN_MS)), sound })));
  }
}

export class CallRecorder {
  private readonly type = recordable();
  private readonly film = filmable(this.type);
  private scene: Scene;
  private picture: MeetingPicture | null = null;
  /** The visitor was told that their own camera is in it. */
  private withThem = false;
  private mix: SoundMix | null = null;
  private ears: Record<Side, Ear> | null = null;
  private recorder: MediaRecorder | null = null;
  private readonly voices = new Map<string, MediaStream | null>();
  private take = 0;
  private offset = 0;
  private from = 0;
  private turns: Promise<Turn>[] = [];
  private queue: Part[] = [];
  private number = 0;
  private sending: Promise<void> | null = null;
  private stopListening: () => void = () => undefined;
  private over: 'stopped' | 'cancelled' | '' = '';
  private readonly changed: (state: RecorderState) => void;
  private readonly ask: RecordAsk;

  constructor(scene: Scene, changed: (state: RecorderState) => void, ask: RecordAsk) {
    this.ask = ask;
    this.scene = scene;
    this.changed = changed;
    void this.start();
  }

  /** `us`: this salesperson. `team`: a manager who joined, counted on the same side. `them`: the visitor. */
  put(name: 'us' | 'team' | 'them', stream: MediaStream | null) {
    this.voices.set(name, stream);
    this.mix?.put(name, stream);
  }

  /** What the visitor has in front of them now, and who is on the call. */
  show(scene: Scene) {
    this.scene = scene;
    this.picture?.put(this.allowed());
  }
  private allowed(): Scene { return this.withThem ? this.scene : { ...this.scene, people: this.scene.people.map(person => (person.who === 'them' ? { ...person, stream: null } : person)) }; }

  /** The server first, because a page may not always read a file from Media Storage by itself. */
  private readonly imageOf = async (url: string) => {
    try {
      const { type, image } = await this.ask<{ type: string; image: string }>('image', { url });
      return new Blob([Uint8Array.from(atob(image), letter => letter.charCodeAt(0))], { type });
    } catch { return (await fetch(url)).blob(); }
  };

  private async start() {
    if (!this.type) return this.changed('failed');
    try {
      const answer = await this.ask<{ take: number; at: number; text: boolean; picture: 'none' | 'team' | 'all' }>('start', { type: this.type.split(';')[0], ...(this.film ? { film: this.film.split(';')[0] } : {}) }), filmed = answer.picture !== 'none';
      if (this.over) return;
      const mix = this.mix = new SoundMix(name => this.ears?.[name === 'them' ? 'them' : 'us'].input ?? null), found = (turn: Promise<Turn>) => { this.turns.push(turn); };
      this.ears = { us: new Ear(mix.context, 'us', this.type, answer.text, found), them: new Ear(mix.context, 'them', this.type, answer.text, found) };
      this.take = answer.take;
      this.offset = answer.at;
      this.voices.forEach((stream, name) => mix.put(name, stream));
      this.withThem = answer.picture === 'all';
      if (filmed) this.picture = new MeetingPicture(this.allowed(), this.imageOf);
      const recorder = this.recorder = this.picture
        ? new MediaRecorder(new MediaStream([...mix.stream.getAudioTracks(), this.picture.track]), { mimeType: this.film, audioBitsPerSecond: BITS, videoBitsPerSecond: FILM_BITS })
        : new MediaRecorder(mix.stream, { mimeType: this.type, audioBitsPerSecond: BITS });
      recorder.ondataavailable = event => this.add(event.data, recorder.state === 'inactive');
      recorder.onerror = () => { if (!this.over) { void this.stop(); this.changed('failed'); } };
      recorder.start(filmed ? FILM_PART_MS : PART_MS);
      this.from = performance.now();
      this.stopListening = every(LISTEN_MS, () => { const now = this.now(); this.ears?.us.listen(now); this.ears?.them.listen(now); });
      this.changed(filmed ? 'film' : 'on');
    } catch (error) {
      this.release();
      // The salesperson stopped it before this page was loaded again.
      this.changed(refusal(error).reason === 'no-consent' ? 'done' : 'failed');
    }
  }

  private now() { return this.offset + performance.now() - this.from; }

  private add(sound: Blob, last: boolean) {
    if (this.over === 'cancelled') return;
    const seconds = (performance.now() - this.from) / 1000;
    for (let from = 0; from === 0 || from < sound.size; from += MOST_BYTES) this.queue.push({ sound: sound.slice(from, from + MOST_BYTES), seconds, last: last && from + MOST_BYTES >= sound.size, turns: this.turns.splice(0) });
    this.sending ??= this.send().finally(() => { this.sending = null; window.removeEventListener('beforeunload', this.warn); });
    // On a slow line the end of a film is still on its way when the call is over.
    if (last) window.addEventListener('beforeunload', this.warn);
  }
  private readonly warn = (event: BeforeUnloadEvent) => event.preventDefault();

  /** One at a time and in order. A part that does not arrive is sent again, because the next one only fits after it. */
  private async send() {
    for (let part = this.queue[0], tries = 0; part && this.over !== 'cancelled'; part = this.queue[0]) {
      try {
        const turns = await Promise.all((await Promise.all(part.turns)).map(async ({ sound, ...turn }) => ({ ...turn, ...(sound ? { sound: await base64(sound) } : {}) })));
        await this.ask('part', { take: this.take, n: this.number, sound: await base64(part.sound), seconds: part.seconds, turns, ...(part.last ? { last: true } : {}) });
        this.queue.shift();
        this.number += 1;
        tries = 0;
      } catch (error) {
        if (['no-consent', 'reload'].includes(refusal(error).reason) || tries >= RETRY_MS.length * 2) { this.queue = []; this.cancel(); return this.changed('failed'); }
        await new Promise(done => setTimeout(done, RETRY_MS[Math.min(tries, RETRY_MS.length - 1)]));
        tries += 1;
      }
    }
  }

  /** The end of the recording. The last part is sent in the background, also when the call screen is gone. */
  async stop() {
    if (this.over) return;
    this.over = 'stopped';
    this.stopListening();
    const now = this.now(), recorder = this.recorder;
    this.ears?.us.end(now);
    this.ears?.them.end(now);
    if (recorder?.state === 'recording') {
      const last = new Promise(done => recorder.addEventListener('stop', done, { once: true }));
      recorder.stop();
      await last;
    }
    this.release();
    this.changed('done');
  }

  /** The visitor took their yes back. Nothing more leaves this browser. */
  cancel() {
    this.over = 'cancelled';
    this.queue = [];
    this.stopListening();
    if (this.recorder?.state === 'recording') this.recorder.stop();
    this.release();
  }

  private release() { this.picture?.close(); this.picture = null; this.mix?.close(); this.mix = null; this.ears = null; }
}
