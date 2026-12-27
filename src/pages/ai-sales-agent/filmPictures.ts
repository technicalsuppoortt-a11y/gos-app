/**
 * The 40-second film that shows how a call works. Every picture is drawn from the time alone, so the page can play it
 * and jump in it, the settings page can save it as a video file, and both look the same in every language and colour.
 */
import frames from '../../assets/live-page/frames.webp';
import { FACE, HEADSET, PERSON, PERSON_COLORS } from './person';

export const FILM_SECONDS = 40;
/** When each of the five scenes begins. */
export const SCENES = [0, 8, 15.5, 23.5, 32.5];
/** The picture that stands there before anyone presses play. */
export const STILL_AT = 29.5;
export type FilmWords = {
  rtl: boolean; font: string; brand: string; /** The assistant answers first, so no person may be seen answering. */ ai: boolean;
  scenes: { title: string; text: string }[];
  questions: string[]; form: string[]; days: string[]; button: string; send: string; ringing: string; camera: string; sound: string;
  ask: string; reply: string; offer: string; lines: string[]; pay: string; choices: string[];
};
export type FilmColors = { accent: string; deep: string; pale: string };
type Paint = CanvasRenderingContext2D;

const NIGHT = '#13102F', INK = '#14163A', GREY = '#E7E4F3', MID = '#C9C4E2', SOFT = '#D9D4F5', WHITE = '#FFFFFF', GREEN = '#22C55E', AMBER = '#FFB347';
const between = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
/** How far a movement is that starts at `from` and takes `length` seconds: 0 to 1, slowing down at the end. */
const go = (time: number, from: number, length = 0.6) => 1 - (1 - between((time - from) / length)) ** 3;
/** The same with a small bounce, for things that pop up. */
const pop = (time: number, from: number, length = 0.55) => { const at = between((time - from) / length); return at === 0 ? 0 : at === 1 ? 1 : 1 + 2.2 * (at - 1) ** 3 + 1.2 * (at - 1) ** 2; };
const mix = (from: number, to: number, at: number) => from + (to - from) * at;

function box(ctx: Paint, x: number, y: number, width: number, height: number, radius: number, fill: string | CanvasGradient, shadow = 0) {
  ctx.save();
  if (shadow) { ctx.shadowColor = 'rgba(6,5,30,.42)'; ctx.shadowBlur = shadow * ctx.getTransform().a; ctx.shadowOffsetY = shadow * 0.45 * ctx.getTransform().a; }
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fill();
  ctx.restore();
}
function circle(ctx: Paint, x: number, y: number, radius: number, fill: string) { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(x, y, Math.max(0, radius), 0, Math.PI * 2); ctx.fill(); }
function draw(ctx: Paint, path: string, color: string, width: number) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(new Path2D(path)); }
/** Grows and fades in around its own middle. */
function appear(ctx: Paint, x: number, y: number, size: number, alpha: number, action: () => void) {
  if (alpha <= 0 || size <= 0) return;
  ctx.save();
  ctx.globalAlpha *= between(alpha);
  ctx.translate(x, y); ctx.scale(size, size); ctx.translate(-x, -y);
  action();
  ctx.restore();
}

const spares: HTMLCanvasElement[] = [];
let deep = 0;
/** Fades many shapes as one picture, so nothing shines through what lies on top of it. */
function together(ctx: Paint, alpha: number, action: (paint: Paint) => void) {
  if (alpha <= 0) return;
  const { width, height } = ctx.canvas, spare = alpha < 1 ? (spares[deep] ??= document.createElement('canvas')) : null, paint = spare?.getContext('2d');
  if (!spare || !paint) { action(ctx); return; }
  if (spare.width !== width || spare.height !== height) { spare.width = width; spare.height = height; } else { paint.setTransform(1, 0, 0, 1, 0, 0); paint.clearRect(0, 0, width, height); }
  paint.setTransform(ctx.getTransform());
  deep += 1; paint.save(); action(paint); paint.restore(); deep -= 1;
  ctx.save(); ctx.globalAlpha *= alpha; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(spare, 0, 0); ctx.restore();
}

/** Text that wraps, and gets smaller when it still does not fit. Gives back how high it became. */
type TextStyle = { size: number; weight?: number; color?: string; align?: 'start' | 'center' | 'end'; width: number; lines?: number; leading?: number };
function write(ctx: Paint, words: FilmWords, text: string, x: number, y: number, { size, weight = 600, color = INK, align = 'start', width, lines: most = 1, leading = 1.24 }: TextStyle): number {
  let letters = size, rows: string[] = [];
  for (; letters > size * 0.55; letters *= 0.94) {
    ctx.font = `${weight} ${letters}px ${words.font}`;
    rows = [''];
    for (const word of text.split(' ')) { const longer = `${rows[rows.length - 1]} ${word}`.trim(); if (!rows[rows.length - 1] || ctx.measureText(longer).width <= width) rows[rows.length - 1] = longer; else rows.push(word); }
    if (rows.length <= most && rows.every(row => ctx.measureText(row).width <= width)) break;
  }
  ctx.fillStyle = color;
  ctx.direction = words.rtl ? 'rtl' : 'ltr';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = align === 'center' ? 'center' : (align === 'start') === words.rtl ? 'right' : 'left';
  rows.forEach((row, at) => ctx.fillText(row, x, y + letters * (0.8 + at * leading)));
  return rows.length * letters * leading;
}

function person(ctx: Paint, x: number, y: number, size: number, time: number, colors: FilmColors, talks: boolean) {
  const { hair, skin, shade, collar, dark, light, set, lips, blush } = PERSON_COLORS, fills = { hair, skin, shade, collar, dark, light, jacket: colors.accent };
  const nod = Math.sin(time * 1.7) * 0.022 + Math.sin(time * 0.9) * 0.014, blink = time % 3.6 > 3.46 ? 0.1 : 1;
  ctx.save();
  ctx.translate(x, y); ctx.scale(size / 400, size / 400);
  const head = (action: () => void) => { ctx.save(); ctx.translate(200, 320); ctx.rotate(nod); ctx.translate(-200, -320); action(); ctx.restore(); };
  const shapes = (of?: 'head') => PERSON.filter(shape => shape.of === of);
  const paint = (rows: typeof PERSON) => rows.forEach(shape => { ctx.fillStyle = fills[shape.part]; ctx.fill(new Path2D(shape.path)); });
  head(() => paint(shapes('head').slice(0, 1)));
  paint(shapes());
  head(() => {
    paint(shapes('head').slice(1));
    ctx.save(); ctx.globalAlpha *= 0.24; FACE.cheeks.forEach(spot => circle(ctx, spot.x, spot.y, 11, blush)); ctx.restore();
    FACE.eyes.forEach(eye => { ctx.fillStyle = set; ctx.beginPath(); ctx.ellipse(eye.x, eye.y, 5.4, 7 * blink, 0, 0, Math.PI * 2); ctx.fill(); });
    FACE.brows.forEach(brow => draw(ctx, brow, hair, 4.5));
    draw(ctx, FACE.nose, shade, 4);
    const open = talks ? 0.55 + 0.6 * Math.abs(Math.sin(time * 6.1) * Math.cos(time * 2.3)) : 0.6;
    ctx.save(); ctx.translate(200, 252); ctx.scale(1, open); ctx.translate(-200, -252);
    ctx.fillStyle = lips; ctx.fill(new Path2D('M178 250C188 256 212 256 222 250C220 272 180 272 178 250Z'));
    ctx.fillStyle = light; ctx.fill(new Path2D('M184 253C192 256 208 256 216 253L213 258C206 260 194 260 187 258Z'));
    ctx.restore();
    draw(ctx, HEADSET.band, set, 10);
    box(ctx, HEADSET.cup.x, HEADSET.cup.y, HEADSET.cup.width, HEADSET.cup.height, HEADSET.cup.radius, set);
    draw(ctx, HEADSET.arm, set, 5);
    circle(ctx, HEADSET.tip.x, HEADSET.tip.y, HEADSET.tip.radius, set);
  });
  ctx.restore();
}

const TICK = 'M-7 0L-2 6L8 -6', CAMERA = 'M-9 -6H4V6H-9ZM4 -2L10 -6V6L4 2', MIC = 'M-4 -9H4V2H-4ZM-8 -1C-8 9 8 9 8 -1M0 7V11';
function icon(ctx: Paint, path: string, x: number, y: number, size: number, color: string) { ctx.save(); ctx.translate(x, y); ctx.scale(size, size); draw(ctx, path, color, 2.4); ctx.restore(); }

/** A finger tip that comes down, presses and goes away. `at`: the moment of the press. */
function press(ctx: Paint, x: number, y: number, time: number, at: number) {
  const near = go(time, at - 0.9, 0.9), gone = between((time - at - 0.35) / 0.5), wave = between((time - at) / 0.8);
  if (time < at - 0.9 || gone >= 1) return;
  if (wave > 0) { ctx.save(); ctx.globalAlpha *= (1 - wave) * 0.7; ctx.strokeStyle = AMBER; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, y, 16 + wave * 62, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
  ctx.save(); ctx.globalAlpha *= near * (1 - gone);
  const down = Math.abs(time - at) < 0.12 ? 0.82 : 1;
  circle(ctx, x, y + (1 - near) * 110, 20 * down, 'rgba(255,179,71,.45)'); circle(ctx, x, y + (1 - near) * 110, 12 * down, AMBER);
  ctx.restore();
}

const PHONE = { x: -132, y: -272, width: 264, height: 544 };
/** The phone stays through the whole film; only what is on its screen changes. Drawn around 0, 0. */
function phone(ctx: Paint, screen: () => void) {
  const { x, y, width, height } = PHONE;
  box(ctx, x - 9, y - 9, width + 18, height + 18, 46, '#05061C', 60);
  ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.roundRect(x - 8.5, y - 8.5, width + 17, height + 17, 45); ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, width, height, 37); ctx.clip();
  screen();
  ctx.restore();
  box(ctx, -38, y + 11, 76, 20, 10, '#05061C');
}
function shopPage(ctx: Paint, words: FilmWords, colors: FilmColors, time: number) {
  const { x, y, width, height } = PHONE, side = words.rtl ? 1 : -1, edge = side * (width / 2 - 20);
  ctx.fillStyle = WHITE; ctx.fillRect(x, y, width, height);
  write(ctx, words, words.brand, edge, y + 48, { size: 17, weight: 800, width: 170 });
  [0, 1, 2].forEach(row => box(ctx, -edge - 9, y + 51 + row * 6, 18, 2.6, 2, INK));
  const light = ctx.createLinearGradient(x, y + 84, x + width, y + 264); light.addColorStop(0, colors.pale); light.addColorStop(1, colors.accent);
  box(ctx, x + 16, y + 82, width - 32, 178, 18, light);
  ctx.save(); ctx.beginPath(); ctx.roundRect(x + 16, y + 82, width - 32, 178, 18); ctx.clip();
  circle(ctx, x + 70, y + 236, 62 + Math.sin(time) * 3, 'rgba(255,255,255,.25)'); circle(ctx, x + 176, y + 130, 34, 'rgba(255,255,255,.35)');
  box(ctx, x + 92, y + 136, 96, 96, 20, WHITE, 18); icon(ctx, 'M-9 -4H9L7 10H-7ZM-5 -4C-5 -12 5 -12 5 -4', x + 140, y + 184, 2.6, colors.accent);
  ctx.restore();
  const bar = (row: number, long: number, color = GREY, high = 11) => box(ctx, words.rtl ? edge - long : edge, y + 282 + row, long, high, 6, color);
  bar(0, 176, INK, 15); bar(28, 214); bar(48, 190); bar(68, 132);
  box(ctx, x + 20, y + 396, width - 40, 58, 16, colors.accent);
  write(ctx, words, words.button, 0, y + 414, { size: 18, weight: 800, color: WHITE, align: 'center', width: width - 70 });
  bar(192, 224, '#F1EFFA', 46);
}
function formPage(ctx: Paint, words: FilmWords, colors: FilmColors, time: number) {
  const { x, y, width, height } = PHONE, edge = (words.rtl ? 1 : -1) * (width / 2 - 22), sent = between((time - 3.1) / 0.4);
  ctx.fillStyle = '#F7F6FC'; ctx.fillRect(x, y, width, height);
  words.form.forEach((name, at) => {
    const top = y + 58 + at * 82, typed = go(time, 0.5 + at * 0.75, 0.7) * [128, 164, 98][at];
    write(ctx, words, name, edge, top, { size: 14.5, weight: 650, color: '#5B5F80', width: width - 44 });
    box(ctx, x + 20, top + 23, width - 40, 42, 11, WHITE); ctx.strokeStyle = MID; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.roundRect(x + 20, top + 23, width - 40, 42, 11); ctx.stroke();
    if (typed > 6) box(ctx, words.rtl ? edge - 10 - typed : edge + 10, top + 39, typed, 10, 5, INK);
  });
  box(ctx, x + 20, y + 322, width - 40, 50, 13, sent ? MID : colors.accent);
  if (sent) icon(ctx, TICK, 0, y + 347, 1.5, WHITE); else write(ctx, words, words.send, 0, y + 337, { size: 16.5, weight: 800, color: WHITE, align: 'center', width: 190 });
  press(ctx, 40, y + 350, time, 3);
}
function startPage(ctx: Paint, words: FilmWords, colors: FilmColors, time: number) {
  const { x, y, width, height } = PHONE, ring = go(time, 2.6, 0.5);
  if (ring < 1) shopPage(ctx, words, colors, time);
  const glow = (time * 0.9) % 1;
  if (ring < 1) { ctx.save(); ctx.globalAlpha *= (1 - glow) * 0.5; box(ctx, x + 20 - glow * 10, y + 396 - glow * 12, width - 40 + glow * 20, 58 + glow * 24, 16 + glow * 8, colors.accent); ctx.restore(); box(ctx, x + 20, y + 396, width - 40, 58, 16, colors.accent); write(ctx, words, words.button, 0, y + 414, { size: 18, weight: 800, color: WHITE, align: 'center', width: width - 70 }); }
  press(ctx, 46, y + 432, time, 2.4);
  if (ring <= 0) return;
  // The button grows until it is the call.
  ctx.save(); ctx.beginPath(); ctx.roundRect(mix(x + 20, x, ring), mix(y + 396, y, ring), mix(width - 40, width, ring), mix(58, height, ring), mix(16, 0, ring)); ctx.clip();
  const night = ctx.createLinearGradient(0, y, 0, y + height); night.addColorStop(0, colors.deep); night.addColorStop(1, NIGHT); ctx.fillStyle = night; ctx.fillRect(x, y, width, height);
  for (const part of [0, 1, 2]) { const at = (time * 0.55 + part / 3) % 1; ctx.save(); ctx.globalAlpha *= 1 - at; ctx.strokeStyle = GREEN; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, y + 214, 52 + at * 62, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
  circle(ctx, 0, y + 214, 52, WHITE); write(ctx, words, [...words.brand][0] ?? '', 0, y + 190, { size: 48, weight: 800, color: colors.deep, align: 'center', width: 90 });
  write(ctx, words, words.ringing, 0, y + 346, { size: 18, weight: 700, color: WHITE, align: 'center', width: width - 48, lines: 2 });
  circle(ctx, -34, y + 458, 25, 'rgba(255,255,255,.18)'); icon(ctx, CAMERA, -34, y + 458, 1.1, WHITE); circle(ctx, 34, y + 458, 25, 'rgba(255,255,255,.18)'); icon(ctx, MIC, 34, y + 457, 1.05, WHITE);
  ctx.restore();
}
/** 36 small pictures of the woman who talks in the page's own film, in six rows. Until they are there, or without them, the drawn salesperson talks. */
const FACES = { across: 6, count: 36, width: 240, height: 495, perSecond: 9 };
let faces: HTMLImageElement | null = null;
export async function loadFaces() {
  if (faces) return;
  const sheet = new Image();
  sheet.src = frames;
  await sheet.decode();
  faces = sheet;
}
function callPage(ctx: Paint, words: FilmWords, colors: FilmColors, time: number) {
  const { x, y, width, height } = PHONE;
  if (words.ai) {
    const night = ctx.createLinearGradient(x, y, x + width, y + height); night.addColorStop(0, colors.deep); night.addColorStop(1, NIGHT); ctx.fillStyle = night; ctx.fillRect(x, y, width, height);
    for (const part of [0, 1, 2]) { const at = (time * 0.4 + part / 3) % 1; ctx.save(); ctx.globalAlpha *= (1 - at) * 0.7; ctx.strokeStyle = colors.pale; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, -50, 56 + at * 80, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
    box(ctx, -48, -98, 96, 96, 24, colors.accent, 40); write(ctx, words, 'AI', 0, -76, { size: 44, weight: 800, color: WHITE, align: 'center', width: 80 });
    callKeys(ctx);
    return;
  }
  if (faces) {
    // Forward and back again, so the end meets the beginning.
    const round = Math.floor(time * FACES.perSecond) % (FACES.count * 2 - 2), at = round < FACES.count ? round : FACES.count * 2 - 2 - round;
    ctx.drawImage(faces, (at % FACES.across) * FACES.width, Math.floor(at / FACES.across) * FACES.height, FACES.width, FACES.height, x, y, width, height);
    callKeys(ctx);
    return;
  }
  const wall = ctx.createLinearGradient(x, y, x + width, y + height); wall.addColorStop(0, '#4B3A93'); wall.addColorStop(1, '#2A1F5E'); ctx.fillStyle = wall; ctx.fillRect(x, y, width, height);
  box(ctx, x + 22, y + 56, 66, 84, 8, 'rgba(255,255,255,.14)'); box(ctx, x + 176, y + 70, 70, 8, 4, 'rgba(255,255,255,.2)'); box(ctx, x + 190, y + 44, 12, 26, 3, AMBER); box(ctx, x + 206, y + 38, 12, 32, 3, WHITE); box(ctx, x + 222, y + 48, 12, 22, 3, '#6EE7A8');
  person(ctx, x - 60, y + 64, 384, time, colors, true);
  callKeys(ctx);
}
function callKeys(ctx: Paint) {
  const { x, y, width, height } = PHONE;
  const shade = ctx.createLinearGradient(0, y + height - 150, 0, y + height); shade.addColorStop(0, 'rgba(14,16,51,0)'); shade.addColorStop(1, 'rgba(14,16,51,.8)'); ctx.fillStyle = shade; ctx.fillRect(x, y + height - 150, width, 150);
  circle(ctx, x + 26, y + 26, 5, GREEN);
  [[CAMERA, 'rgba(255,255,255,.92)', INK], [MIC, 'rgba(255,255,255,.92)', INK], ['M-9 3C-5 -3 5 -3 9 3', '#D92D20', WHITE]].forEach(([path, back, front], at) => { circle(ctx, (at - 1) * 60, y + height - 50, 23, back); icon(ctx, path, (at - 1) * 60, y + height - 50, 1.05, front); });
}

function bubble(ctx: Paint, words: FilmWords, text: string, x: number, y: number, width: number, time: number, from: number, style: { fill: string; color: string }) {
  appear(ctx, x + width / 2, y + 24, pop(time, from), go(time, from, 0.2), () => {
    ctx.font = `650 17px ${words.font}`;
    const rows = Math.min(2, Math.ceil(ctx.measureText(text).width / (width - 34)));
    box(ctx, x, y, width, 24 + rows * 22, 18, style.fill, 26);
    write(ctx, words, text, words.rtl ? x + width - 17 : x + 17, y + 13, { size: 17, weight: 650, color: style.color, width: width - 34, lines: 2 });
  });
}

/** What stands around the phone in each scene. `u`: seconds since the scene began. The sheet is 620 × 620 around 0, 0. */
function art(ctx: Paint, words: FilmWords, colors: FilmColors, scene: number, u: number) {
  const out = words.rtl ? -1 : 1, place = (x: number, width: number) => (out === 1 ? x : -x - width);
  if (scene === 0) {
    phone(ctx, () => shopPage(ctx, words, colors, u));
    words.questions.forEach((text, at) => bubble(ctx, words, text, place([92, -292, 70][at], 212), [-196, -44, 116][at], 212, u, 1.4 + at * 1.35, { fill: at === 1 ? AMBER : WHITE, color: INK }));
  } else if (scene === 1) {
    const dull = go(u, 4, 1.4);
    phone(ctx, () => { formPage(ctx, words, colors, u); if (dull > 0) { ctx.fillStyle = `rgba(120,118,150,${dull * 0.42})`; ctx.fillRect(PHONE.x, PHONE.y, PHONE.width, PHONE.height); } });
    words.days.forEach((day, at) => {
      const start = 3.8 + at * 1.05, x = place(76 + at * 18, 186), y = -170 + at * 92;
      appear(ctx, x + 93, y + 58, pop(u, start), go(u, start, 0.2), () => {
        ctx.save(); ctx.translate(x + 93, y + 58); ctx.rotate(out * (at - 1) * 0.045); ctx.translate(-x - 93, -y - 58);
        box(ctx, x, y, 186, 116, 18, WHITE, 28); box(ctx, x, y, 186, 34, 18, colors.accent); ctx.fillStyle = colors.accent; ctx.fillRect(x, y + 18, 186, 16);
        write(ctx, words, day, x + 93, y + 56, { size: 25, weight: 800, align: 'center', width: 160 });
        ctx.restore();
      });
    });
  } else if (scene === 2) {
    phone(ctx, () => startPage(ctx, words, colors, u));
    [[CAMERA, words.camera], [MIC, words.sound]].forEach(([path, text], at) => {
      const x = place(at ? -286 : 88, 196), y = at ? -28 : -132, start = 4 + at * 0.7;
      appear(ctx, x + 98, y + 32, pop(u, start), go(u, start, 0.2), () => {
        box(ctx, x, y, 196, 64, 32, WHITE, 26);
        circle(ctx, words.rtl ? x + 196 - 32 : x + 32, y + 32, 21, at ? colors.accent : GREEN); icon(ctx, path, words.rtl ? x + 196 - 32 : x + 32, y + 32, 1, WHITE);
        write(ctx, words, text, words.rtl ? x + 196 - 64 : x + 64, y + 22, { size: 16.5, weight: 700, width: 116, lines: 1 });
      });
    });
  } else if (scene === 3) {
    phone(ctx, () => callPage(ctx, words, colors, u));
    bubble(ctx, words, words.ask, place(-296, 204), -206, 204, u, 1, { fill: WHITE, color: INK });
    bubble(ctx, words, words.reply, place(-306, 214), -116, 214, u, 2.5, { fill: colors.accent, color: WHITE });
    const x = place(62, 238), y = -36, lift = pop(u, 4, 0.7);
    appear(ctx, x + 119, y + 110, 0.6 + lift * 0.4, go(u, 4, 0.25), () => {
      box(ctx, x, y + (1 - lift) * 50, 238, 226, 24, WHITE, 44);
      const edge = words.rtl ? x + 218 : x + 20;
      write(ctx, words, words.offer, edge, y + 20, { size: 20, weight: 800, width: 198 });
      words.lines.forEach((line, at) => { const seen = go(u, 4.7 + at * 0.45, 0.4); ctx.save(); ctx.globalAlpha *= seen; circle(ctx, words.rtl ? edge - 10 : edge + 10, y + 72 + at * 32, 10, '#DCFCE7'); icon(ctx, TICK, words.rtl ? edge - 10 : edge + 10, y + 72 + at * 32, 0.62, '#15803D'); write(ctx, words, line, words.rtl ? edge - 30 : edge + 30, y + 63 + at * 32, { size: 16, weight: 600, width: 168 }); ctx.restore(); });
      box(ctx, x + 18, y + 164, 202, 46, 13, colors.accent);
      write(ctx, words, words.pay, x + 119, y + 177, { size: 17, weight: 800, color: WHITE, align: 'center', width: 180 });
    });
  } else {
    const end = go(u, 4.4, 0.6), last = go(u, 4.75, 0.7);
    together(ctx, 1 - end, ctx => {
      ctx.scale(1 - end * 0.25, 1 - end * 0.25);
      phone(ctx, () => callPage(ctx, words, colors, u + 9));
      words.choices.forEach((text, at) => {
        const start = 0.6 + at * 0.6, x = place([58, -300, 74][at], 226), y = [-178, -44, 92][at];
        appear(ctx, x + 113, y + 34, pop(u, start), go(u, start, 0.2), () => {
          box(ctx, x, y, 226, 68, 22, WHITE, 28);
          const spot = words.rtl ? x + 226 - 34 : x + 34; ctx.strokeStyle = colors.accent; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(spot, y + 34, 13, 0, Math.PI * 2); ctx.stroke();
          write(ctx, words, text, words.rtl ? x + 226 - 60 : x + 60, y + 24, { size: 17.5, weight: 700, width: 152 });
        });
      });
    });
    appear(ctx, 0, 0, 0.9 + last * 0.1, last, () => {
      for (const part of [0, 1, 2]) { const at = (u * 0.32 + part / 3) % 1; ctx.save(); ctx.globalAlpha *= (1 - at) * 0.5; ctx.strokeStyle = colors.pale; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 120 + at * 180, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
      box(ctx, -215, -52, 430, 104, 30, colors.accent, 50);
      write(ctx, words, words.button, 0, -15, { size: 31, weight: 800, color: WHITE, align: 'center', width: 380 });
      press(ctx, 118, 26, u, 6.1);
    });
  }
}

/** Draws the picture at `time` seconds on a sheet of this size. A wide sheet has the words beside the art, a tall one above it. */
export function drawFilm(ctx: Paint, width: number, height: number, time: number, words: FilmWords, colors: FilmColors) {
  const now = between(time, 0, FILM_SECONDS - 0.01), tall = height > width, sheet = tall ? { width: 720, height: 900 } : { width: 1280, height: 720 };
  const scene = SCENES.findLastIndex(from => now >= from), u = now - SCENES[scene], length = (SCENES[scene + 1] ?? FILM_SECONDS + 9) - SCENES[scene], leave = between((u - length + 0.45) / 0.45);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const back = ctx.createLinearGradient(0, 0, width, height); back.addColorStop(0, NIGHT); back.addColorStop(1, colors.deep); ctx.fillStyle = back; ctx.fillRect(0, 0, width, height);
  const scale = Math.min(width / sheet.width, height / sheet.height);
  ctx.setTransform(scale, 0, 0, scale, (width - sheet.width * scale) / 2, (height - sheet.height * scale) / 2);
  const middle = tall ? { x: 360, y: 578 } : { x: words.rtl ? 380 : 900, y: 368 };
  // The light behind the phone wanders a little, so no moment stands quite still.
  const glow = ctx.createRadialGradient(middle.x + Math.sin(now * 0.4) * 40, middle.y - 40, 20, middle.x, middle.y, 460); glow.addColorStop(0, `${colors.accent}8C`); glow.addColorStop(1, `${colors.accent}00`); ctx.fillStyle = glow; ctx.fillRect(-400, -300, 2100, 1600);
  ctx.save();
  ctx.translate(middle.x, middle.y + (1 - go(u, 0, 0.7)) * 34 - leave * 26);
  ctx.scale(tall ? 1.02 : 1.06, tall ? 1.02 : 1.06);
  together(ctx, go(u, 0, 0.45) * (1 - leave), paint => art(paint, words, colors, scene, u));
  ctx.restore();
  const { title, text } = words.scenes[scene], rise = (from: number) => (1 - go(u, from, 0.6)) * 22;
  const x = tall ? 360 : words.rtl ? 1216 : 64, align = tall ? 'center' as const : 'start' as const, room = tall ? 640 : 500;
  ctx.save();
  ctx.globalAlpha = go(u, 0.1, 0.5) * (1 - leave);
  if (tall) {
    const high = write(ctx, words, title, x, 48 + rise(0.1), { size: 45, weight: 800, color: WHITE, align, width: room, lines: 2, leading: 1.16 });
    ctx.globalAlpha = go(u, 0.35, 0.5) * (1 - leave);
    write(ctx, words, text, x, 62 + high + rise(0.35), { size: 25, weight: 500, color: SOFT, align, width: room, lines: 2 });
  } else {
    circle(ctx, words.rtl ? x - 26 : x + 26, 214, 26, colors.accent); write(ctx, words, String(scene + 1), words.rtl ? x - 26 : x + 26, 200, { size: 25, weight: 800, color: WHITE, align: 'center', width: 50 });
    const high = write(ctx, words, title, x, 268 + rise(0.1), { size: 54, weight: 800, color: WHITE, align, width: room, lines: 4, leading: 1.14 });
    ctx.globalAlpha = go(u, 0.35, 0.5) * (1 - leave);
    write(ctx, words, text, x, 288 + high + rise(0.35), { size: 25, weight: 500, color: SOFT, align, width: room - 30, lines: 3, leading: 1.4 });
  }
  ctx.restore();
}
