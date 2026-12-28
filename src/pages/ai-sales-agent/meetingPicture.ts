/**
 * The picture of a recorded call: what the visitor has in front of them, with the people beside it. It is drawn in the
 * salesperson's browser from the call itself, so nobody has to choose a window, and nothing else of their screen is in it.
 */
import type { Shown } from './callStore';
import { fit, paintCard, round, write, type Box, type CardWords, type Paint } from './meetingCard';
import { every } from './steady';

export type Person = { who: 'us' | 'team' | 'them'; name: string; /** Missing: their camera is off, or their picture is not recorded. */ stream?: MediaStream | null };
export type Scene = { show: Shown; screen: MediaStream | null; people: Person[]; words: CardWords };
export type ImageSource = (url: string) => Promise<Blob>;

const WIDTH = 1600, HEIGHT = 900, SIDE = 320, GAP = 16, PER_SECOND = 10, MOST_PICTURES = 8;

/** Shows one camera or screen without a place on the page. Such a player goes on while the page is behind another window. */
class Eye {
  readonly track: MediaStreamTrack;
  private readonly video = document.createElement('video');
  constructor(track: MediaStreamTrack) {
    this.track = track;
    this.video.muted = this.video.playsInline = true;
    this.video.srcObject = new MediaStream([track]);
    void this.video.play().catch(() => undefined);
  }
  /** False while nothing has arrived yet. */
  draw(ctx: Paint, box: Box, cover: boolean) {
    const { videoWidth: width, videoHeight: height, readyState } = this.video;
    if (readyState < 2 || !width) return false;
    fit(ctx, this.video, { width, height }, box, cover);
    return true;
  }
  close() { this.video.pause(); this.video.srcObject = null; }
}

export class MeetingPicture {
  readonly track: MediaStreamTrack;
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: Paint;
  /** What only changes when something else is shown is drawn once and kept. */
  private readonly card = document.createElement('canvas');
  private cardOf = '';
  private readonly eyes = new Map<string, Eye>();
  private readonly pictures = new Map<string, ImageBitmap | null>();
  private readonly fetchImage: ImageSource;
  private scene: Scene;
  private readonly stop: () => void;

  constructor(scene: Scene, fetchImage: ImageSource) {
    this.scene = scene;
    this.fetchImage = fetchImage;
    for (const canvas of [this.canvas, this.card]) { canvas.width = WIDTH; canvas.height = HEIGHT; }
    this.ctx = this.canvas.getContext('2d', { alpha: false })!;
    this.put(scene);
    this.draw();
    [this.track] = this.canvas.captureStream(PER_SECOND).getVideoTracks();
    this.stop = every(1000 / PER_SECOND, () => this.draw());
  }

  put(scene: Scene) {
    this.scene = scene;
    this.look('screen', scene.show.screen ? scene.screen : null);
    scene.people.forEach((person, at) => this.look(`person-${at}`, person.stream));
    for (const name of this.eyes.keys()) if (name.startsWith('person-') && Number(name.slice(7)) >= scene.people.length) this.look(name, null);
    const { kind, url } = scene.show;
    if ((kind === 'slide' || kind === 'image') && url && !this.pictures.has(url)) this.load(url);
  }

  private look(name: string, stream: MediaStream | null | undefined) {
    const track = stream?.getVideoTracks().find(item => item.readyState === 'live'), old = this.eyes.get(name);
    if (old?.track === track) return;
    old?.close();
    this.eyes.delete(name);
    if (track) this.eyes.set(name, new Eye(track));
  }

  private load(url: string) {
    this.pictures.set(url, null);
    if (this.pictures.size > MOST_PICTURES) { const [oldest] = this.pictures.keys(); this.pictures.get(oldest)?.close(); this.pictures.delete(oldest); }
    // Without the picture its name and text are still there.
    void this.fetchImage(url).then(blob => createImageBitmap(blob)).then(picture => { if (this.pictures.has(url)) { this.pictures.set(url, picture); this.cardOf = ''; } else picture.close(); }).catch(() => undefined);
  }

  private draw() {
    const { ctx, scene } = this, { show, people, words } = scene, shown = Boolean(show.screen || show.kind);
    ctx.fillStyle = '#0E1033';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (!shown) return this.faces(people, { x: GAP, y: GAP, width: WIDTH - GAP * 2, height: HEIGHT - GAP * 2 }, false);
    const stage = { x: GAP, y: GAP, width: WIDTH - SIDE - GAP * 3, height: HEIGHT - GAP * 2 };
    if (show.screen) { round(ctx, stage, 20, '#05061C'); this.eyes.get('screen')?.draw(ctx, stage, false); } else {
      const key = JSON.stringify([show, words]);
      if (this.cardOf !== key) {
        this.cardOf = key;
        const card = this.card.getContext('2d')!, picture = show.url ? this.pictures.get(show.url) : null;
        card.clearRect(0, 0, WIDTH, HEIGHT);
        paintCard(card, stage, show, picture ? { source: picture, width: picture.width, height: picture.height } : null, words);
      }
      ctx.drawImage(this.card, 0, 0);
    }
    this.faces(people, { x: WIDTH - SIDE - GAP, y: GAP, width: SIDE, height: HEIGHT - GAP * 2 }, true);
  }

  private faces(people: Person[], space: Box, under: boolean) {
    const { ctx } = this, count = Math.max(1, people.length), wide = under ? space.width : (space.width - GAP * (count - 1)) / count, high = under ? Math.min(wide * 0.75, (space.height - GAP * (count - 1)) / count) : Math.min(space.height, wide * 0.9);
    people.forEach((person, at) => {
      const box = { x: under ? space.x : space.x + at * (wide + GAP), y: under ? space.y + at * (high + GAP) : space.y + (space.height - high) / 2, width: wide, height: high }, size = under ? 19 : 26, letter = under ? 84 : 150;
      ctx.save();
      ctx.beginPath(); ctx.roundRect(box.x, box.y, box.width, box.height, 20); ctx.clip();
      ctx.fillStyle = '#241F4A'; ctx.fillRect(box.x, box.y, box.width, box.height);
      if (!this.eyes.get(`person-${at}`)?.draw(ctx, box, true)) {
        const spot = { x: box.x + (box.width - letter) / 2, y: box.y + (box.height - letter) / 2, width: letter, height: letter };
        round(ctx, spot, letter / 2, '#FFFFFF24');
        write(ctx, this.scene.words.font, [...person.name][0]?.toUpperCase() ?? '', spot.x, spot.y + letter / 2 - letter * 0.42 * 0.71, letter, { size: letter * 0.42, weight: 800, color: '#FFFFFF', align: 'center' });
      }
      // Their name, on a dark strip that is as long as the name.
      ctx.font = `700 ${size}px ${this.scene.words.font}`;
      const strip = Math.min(box.width - 24, ctx.measureText(person.name).width + size * 1.4);
      round(ctx, { x: box.x + 12, y: box.y + box.height - size * 1.9 - 12, width: strip, height: size * 1.9 }, size, '#0E1033CC');
      write(ctx, this.scene.words.font, person.name, box.x + 12 + size * 0.7, box.y + box.height - 12 - size * 1.9 / 2 - size * 0.71, strip - size * 1.4 + 2, { size, weight: 700, color: '#FFFFFF', rows: 1 });
      ctx.restore();
    });
  }

  close() {
    this.stop();
    this.track.stop();
    this.eyes.forEach(eye => eye.close());
    this.eyes.clear();
    this.pictures.forEach(picture => picture?.close());
    this.pictures.clear();
  }
}
