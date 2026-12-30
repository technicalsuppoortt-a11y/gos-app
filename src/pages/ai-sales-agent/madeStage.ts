import type { MadeParts } from './AgentFace';
import type { FaceStage, Mood } from './faceStage';
import { ease, SHUT, type Mouth, type MouthSource } from './lips';

/**
 * Moves a face that exists only as five pictures: the same invented person with the mouth shut, open, round and wide, and
 * with closed eyes. The pictures are never the same around the mouth only, so this compares them, finds where the mouth
 * and the eyes are, and lays just that part, with soft edges, over the first picture.
 */
type Patch = { picture: HTMLCanvasElement; x: number; y: number };
type Spot = { x: number; y: number; width: number; height: number };
const SMALL = 96, SIZE = 768, PICTURE_MS = 1000 / 30, BANDS = 64;

const picture = (url: string) => new Promise<HTMLImageElement>((done, failed) => { const image = new Image(); image.crossOrigin = 'anonymous'; image.onload = () => done(image); image.onerror = () => failed(new Error('No picture')); image.src = url; });
const sheet = (width: number, height = width) => Object.assign(document.createElement('canvas'), { width, height });
function pixels(image: CanvasImageSource) { const small = sheet(SMALL).getContext('2d', { willReadFrequently: true })!; small.drawImage(image, 0, 0, SMALL, SMALL); return small.getImageData(0, 0, SMALL, SMALL).data; }

/** Where two pictures of the same face differ most, between two heights. Everything from 0 to 1. */
export function spotOf(one: ArrayLike<number>, other: ArrayLike<number>, size: number, from: number, to: number): Spot | null {
  const change = (x: number, y: number) => { const at = (y * size + x) * 4; return Math.abs(one[at] - other[at]) + Math.abs(one[at + 1] - other[at + 1]) + Math.abs(one[at + 2] - other[at + 2]); };
  const top = Math.round(from * size), bottom = Math.round(to * size), left = Math.round(0.22 * size), right = Math.round(0.78 * size);
  let most = 0;
  for (let y = top; y < bottom; y += 1) for (let x = left; x < right; x += 1) most = Math.max(most, change(x, y));
  if (most < 40) return null;
  // The middle between the outer edges, so both corners of a smile are inside even when one side changes more.
  const across: number[] = [], down: number[] = [];
  for (let y = top; y < bottom; y += 1) for (let x = left; x < right; x += 1) if (change(x, y) > most * 0.3) { across.push(x); down.push(y); }
  across.sort((a, b) => a - b); down.sort((a, b) => a - b);
  const edges = (all: number[]) => [all[Math.floor((all.length - 1) * 0.03)], all[Math.ceil((all.length - 1) * 0.97)] + 1];
  const [x1, x2] = edges(across), [y1, y2] = edges(down);
  return { x: (x1 + x2) / 2 / size, y: (y1 + y2) / 2 / size, width: Math.min(0.56, (x2 - x1) / size * 1.75 + 0.04), height: Math.min(0.4, (y2 - y1) / size * 1.75 + 0.04) };
}

/** One part of a picture, with edges that fade out. */
function patchOf(image: HTMLImageElement, spot: Spot): Patch {
  const width = Math.round(spot.width * SIZE), height = Math.round(spot.height * SIZE), x = Math.round(spot.x * SIZE - width / 2), y = Math.round(spot.y * SIZE - height / 2);
  const cut = sheet(width, height), draw = cut.getContext('2d')!;
  draw.save();
  draw.scale(1, height / width);
  const soft = draw.createRadialGradient(width / 2, width / 2, width * 0.3, width / 2, width / 2, width / 2);
  soft.addColorStop(0, '#000'); soft.addColorStop(1, '#0000');
  draw.fillStyle = soft; draw.fillRect(0, 0, width, width);
  draw.restore();
  draw.globalCompositeOperation = 'source-in';
  draw.drawImage(image, -x, -y, SIZE, SIZE);
  return { picture: cut, x, y };
}

export class MadeStage implements FaceStage {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  /** The face without any movement of the head, put together first and then drawn once. */
  private readonly face = sheet(SIZE);
  private base: HTMLImageElement | null = null;
  private patches: Partial<Record<Exclude<keyof MadeParts, 'base'>, Patch>> = {};
  private lips: MouthSource | null = null;
  private mouth: Mouth = SHUT;
  private mood: Mood = 'listening';
  private frame = 0;
  private last = 0;
  private blinkAt = 1.5;
  /** Just below the chin, from 0 to 1. Everything above moves with the head; the shoulders stay. */
  private neck = 0.68;
  /** How much the person is talking, slower than the lips. */
  private life = 0;
  private closed = false;
  private readonly sizes = new ResizeObserver(() => this.fit());
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(canvas: HTMLCanvasElement) { this.canvas = canvas; this.ctx = canvas.getContext('2d')!; }

  /** `source`: the addresses of the five pictures, as JSON. */
  async load(source: string) {
    const parts = JSON.parse(source) as MadeParts, [base, open, round, wide, blink] = await Promise.all([parts.base, parts.open, parts.round, parts.wide, parts.blink].map(picture));
    if (this.closed) return;
    const flat = pixels(base), mouth = spotOf(flat, pixels(open), SMALL, 0.42, 0.95), eyes = spotOf(flat, pixels(blink), SMALL, 0.18, 0.62);
    this.base = base;
    if (mouth) { this.neck = Math.min(0.78, mouth.y + 0.1); mouth.width = Math.max(0.36, mouth.width); mouth.height = Math.max(0.28, mouth.height); }
    // One place for all three mouths, so they never jump.
    if (mouth) this.patches = { open: patchOf(open, mouth), round: patchOf(round, mouth), wide: patchOf(wide, mouth) };
    if (eyes) this.patches.blink = patchOf(blink, eyes);
    this.sizes.observe(this.canvas);
    this.fit();
    this.draw(0);
    this.frame = requestAnimationFrame(this.tick);
  }
  follow(lips: MouthSource | null) { this.lips?.stop(); this.lips = lips; }
  be(mood: Mood) { this.mood = mood; }
  film(): MediaStream | null { try { return this.canvas.captureStream(12); } catch { return null; } }
  close() { this.closed = true; cancelAnimationFrame(this.frame); this.sizes.disconnect(); this.lips?.stop(); }

  private fit() {
    const dots = Math.min(2, window.devicePixelRatio || 1), { clientWidth: width, clientHeight: height } = this.canvas;
    if (width && height) Object.assign(this.canvas, { width: Math.round(width * dots), height: Math.round(height * dots) });
  }
  private readonly tick = (now: number) => {
    if (this.closed) return;
    this.frame = requestAnimationFrame(this.tick);
    if (document.hidden || now - this.last < PICTURE_MS) return;
    const passed = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.draw(passed);
  };
  private lay(name: keyof MadeStage['patches'], much: number) {
    const patch = this.patches[name], face = this.face.getContext('2d')!;
    if (!patch || much < 0.02) return;
    face.globalAlpha = Math.min(1, much);
    face.drawImage(patch.picture, patch.x, patch.y);
    face.globalAlpha = 1;
  }
  private draw(passed: number) {
    if (!this.base) return;
    const { ctx, canvas } = this, time = this.last / 1000, face = this.face.getContext('2d')!;
    this.mouth = ease(this.mouth, this.lips?.now() ?? SHUT, passed);
    face.drawImage(this.base, 0, 0, SIZE, SIZE);
    const { aa, E, I, O, U, SS } = this.mouth;
    // The strongest mouth goes on last, so it is the one that is seen.
    const mouths: ['open' | 'round' | 'wide', number][] = [['open', aa * 1.5], ['round', (O + U) * 1.5], ['wide', (E + I) * 1.3 + SS * 0.9]];
    mouths.sort((one, other) => one[1] - other[1]);
    // A real voice is a little of every shape at once. The strongest one takes it all, so there are never two mouths.
    mouths[2][1] = Math.min(1, mouths[0][1] + mouths[1][1] + mouths[2][1]);
    for (const [name, much] of mouths) this.lay(name, much);
    if (time > this.blinkAt + 0.18) this.blinkAt = time + 2 + Math.random() * 3.4;
    this.lay('blink', Math.max(0, 1.4 - Math.abs(time - this.blinkAt - 0.09) / 0.065));
    const sway = this.calm ? 0 : this.mood === 'speaking' ? 1.4 : 1, { width, height } = canvas, wide = width > height * 1.15, side = (wide ? height : Math.max(width, height)) * 1.055;
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(1 + Math.sin(time * 1.4) * 0.0018 * sway, 1 + Math.sin(time * 1.4) * 0.0018 * sway);
    // The head leans and nods a little on shoulders that stay, and more while it talks. The picture is laid down in thin
    // bands for that, each one moved a bit more than the one below it.
    this.life += (Math.min(1, aa + E + I + O + U + SS) - this.life) * (1 - Math.exp(-passed * 3));
    const lean = (Math.sin(time * 0.53) * 0.006 + Math.sin(time * 1.27) * 0.006 * this.life) * side * sway, nod = (Math.sin(time * 0.81) * 0.002 + Math.sin(time * 2.3) * 0.005 * this.life) * side * sway;
    const free = (y: number) => { const from = Math.max(0, Math.min(1, (this.neck + 0.2 - y) / 0.2)); return from * from * (3 - 2 * from); };
    for (let band = 0; band < BANDS; band += 1) {
      const y = band / BANDS, next = (band + 1) / BANDS, top = y * side + nod * free(y), height = next * side + nod * free(next) - top;
      ctx.drawImage(this.face, 0, y * SIZE, SIZE, SIZE / BANDS, -side / 2 + lean * free(y) * (1 + Math.max(0, this.neck - y)), top - side / 2, side, height + (band < BANDS - 1 ? 0.7 : 0));
    }
    ctx.restore();
    // In a wide room the whole head stays in the picture, and its two sides fade into the room.
    if (!wide) return;
    const from = (width - height) / 2 / width, soft = ctx.createLinearGradient(0, 0, width, 0);
    for (const [at, dots] of [[from + 0.005, '#0000'], [from + 0.14, '#000'], [0.86 - from, '#000'], [0.995 - from, '#0000']] as const) soft.addColorStop(at, dots);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = soft; ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';
  }
}
