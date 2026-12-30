/**
 * Mouth shapes from sound. It listens to what the assistant says while it is said and works out how the mouth stands:
 * how loud it is opens the mouth, and where the energy lies between low and high tones tells the vowels and the hissing
 * sounds apart. No text and no service is needed, so it works for every language and for both voices.
 */
export type Mouth = { aa: number; E: number; I: number; O: number; U: number; SS: number; PP: number; jaw: number };
export const SHUT: Mouth = { aa: 0, E: 0, I: 0, O: 0, U: 0, SS: 0, PP: 0, jaw: 0 };
const SHAPES = Object.keys(SHUT) as (keyof Mouth)[];
/** Where each vowel has its energy: the middle of its first and second strong tone, in Hz. The last number makes up for low tones, which are always louder. */
const VOWELS: [keyof Mouth, number, number, number][] = [['aa', 780, 1300, 3.4], ['E', 520, 1900, 1.8], ['I', 320, 2400, 1.4], ['O', 480, 900, 1], ['U', 330, 760, 0.6]];

/** The mouth that fits one moment of sound. `tones`: 0 to 255 for each step of `step` Hz. */
export function mouthOf(tones: ArrayLike<number>, step: number): Mouth {
  const energy = (from: number, to: number) => { let sum = 0, count = 0; for (let at = Math.max(1, Math.round(from / step)); at <= Math.min(tones.length - 1, Math.round(to / step)); at += 1) { sum += (tones[at] / 255) ** 2; count += 1; } return count ? sum / count : 0; };
  const voiced = energy(150, 3200), hiss = energy(4500, 9000), loud = Math.min(1, Math.sqrt(voiced) * 1.75);
  if (loud < 0.1 && hiss < 0.012) return SHUT;
  const mouth = { ...SHUT };
  // An s or sh has nearly all of its energy up high.
  const hissing = Math.max(0, Math.min(1, (hiss - voiced * 0.55) / (hiss + voiced + 1e-6)));
  const fits = VOWELS.map(([, first, second, more]) => more * (energy(first * 0.75, first * 1.25) * energy(second * 0.8, second * 1.2)) ** 1.6), all = fits.reduce((sum, fit) => sum + fit, 0) || 1;
  VOWELS.forEach(([name], at) => { mouth[name] = loud * (1 - hissing) * (fits[at] / all); });
  mouth.SS = hissing * Math.min(1, Math.sqrt(hiss) * 2);
  mouth.jaw = loud * (1 - hissing) * (0.55 * mouth.aa + 0.3 * mouth.E + 0.3 * mouth.O + 0.12);
  return mouth;
}
/** Lips have weight: they open quickly and close a little slower. */
export function ease(now: Mouth, next: Mouth, seconds: number): Mouth {
  const open = 1 - Math.exp(-seconds * 26), close = 1 - Math.exp(-seconds * 15);
  return Object.fromEntries(SHAPES.map(shape => [shape, now[shape] + (next[shape] - now[shape]) * (next[shape] > now[shape] ? open : close)])) as Mouth;
}

/** Something that knows how the mouth stands now. */
export type MouthSource = { now: () => Mouth; stop: () => void };

/** Listens to one node. Nothing it does can be heard. */
export class Lips implements MouthSource {
  private readonly ear: AnalyserNode;
  private readonly tones: Uint8Array<ArrayBuffer>;
  private readonly from: AudioNode;
  constructor(from: AudioNode) {
    this.from = from;
    this.ear = from.context.createAnalyser();
    this.ear.fftSize = 1024;
    this.ear.smoothingTimeConstant = 0.35;
    this.ear.minDecibels = -85;
    this.ear.maxDecibels = -22;
    this.tones = new Uint8Array(this.ear.frequencyBinCount);
    from.connect(this.ear);
  }
  now(): Mouth { this.ear.getByteFrequencyData(this.tones); return mouthOf(this.tones, this.ear.context.sampleRate / this.ear.fftSize); }
  stop() { try { this.from.disconnect(this.ear); } catch { /* The sound was closed first. */ } }
}

const LETTERS: [RegExp, Partial<Mouth>][] = [
  [/[aàâäأإآاىعحه]/i, { aa: 0.85, jaw: 0.5 }], [/[eéèêëة]/i, { E: 0.8, jaw: 0.25 }], [/[iyïي]/i, { I: 0.8, jaw: 0.12 }], [/[oöô]/i, { O: 0.85, jaw: 0.35 }], [/[uwüو]/i, { U: 0.85, jaw: 0.15 }],
  [/[szcxشسصزثذج]/i, { SS: 0.7 }], [/[bmpمبف]/i, { PP: 0.9 }], [/[\s.,!?،؟]/, {}],
];
/** For the preview on the settings page: the mouth reads a text without a sound, so looking at somebody costs nothing. */
export class SilentLips implements MouthSource {
  private readonly text: string;
  private readonly begun = performance.now();
  private readonly done: () => void;
  constructor(text: string, done: () => void) { this.text = text; this.done = done; }
  now(): Mouth {
    const letter = this.text[Math.floor((performance.now() - this.begun) / 78)];
    if (letter === undefined) { this.done(); return SHUT; }
    return { ...SHUT, ...(LETTERS.find(([letters]) => letters.test(letter))?.[1] ?? { E: 0.25, jaw: 0.1 }) };
  }
  stop() { /* It holds nothing. */ }
}
