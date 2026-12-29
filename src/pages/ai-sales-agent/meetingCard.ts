/** Draws what the visitor has in front of them, for the film of a call. The page itself draws it in SharedView. */
import type { Shown } from './callStore';
import { BLANK } from './format';

export type Paint = CanvasRenderingContext2D;
export type Box = { x: number; y: number; width: number; height: number };
export type CardWords = { font: string; now: string; withUs: string; onThisCall: string; folder: string; film: string; file: string; link: string; agreement: string };
type Style = { size: number; weight?: number; color?: string; align?: 'start' | 'center' | 'end'; rows?: number };

const INK = '#0E1033', TEXT = '#52587A', ACCENT = '#6D28D9', SOFT = '#F4F1FF', LINE = '#EBE9F5', PAD = 48, TICK = 'M-7 0L-2 6L8 -6';
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
/** A text runs the way its first letter does, like dir="auto" on the page. */
const runsRight = (text: string) => RTL.test(/\p{L}/u.exec(text)?.[0] ?? '');
const plain = (text: string | undefined) => (text ?? '').replace(BLANK, '…').trim();

export function round(ctx: Paint, { x, y, width, height }: Box, radius: number, fill: string) { ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, width, height, radius); ctx.fill(); }

/** Writes a text that wraps, and gives back how high it became. `rows`: the rest is cut off with three dots. */
export function write(ctx: Paint, font: string, text: string, x: number, y: number, width: number, { size, weight = 500, color = INK, align = 'start', rows: most = 40 }: Style, rtl = runsRight(text)) {
  ctx.font = `${weight} ${size}px ${font}`;
  const rows: string[] = [], fits = (row: string) => ctx.measureText(row).width <= width;
  for (const line of text.split('\n')) {
    let row = '';
    for (const word of line.split(/\s+/)) {
      if (!row || fits(`${row} ${word}`)) row = row ? `${row} ${word}` : word; else { rows.push(row); row = word; }
      // One endless word, such as an address, is broken where it reaches the edge.
      while (!fits(row) && row.length > 1) { let end = row.length - 1; while (end > 1 && !fits(row.slice(0, end))) end -= 1; rows.push(row.slice(0, end)); row = row.slice(end); }
    }
    rows.push(row);
  }
  if (rows.length > most) { rows.length = most; let last = rows[most - 1]; while (last && !fits(`${last}…`)) last = last.slice(0, -1); rows[most - 1] = `${last}…`; }
  const leading = size * 1.42;
  ctx.fillStyle = color;
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textBaseline = 'middle';
  ctx.textAlign = align === 'center' ? 'center' : (align === 'start') === rtl ? 'right' : 'left';
  const at = align === 'center' ? x + width / 2 : (align === 'start') === rtl ? x + width : x;
  rows.forEach((row, index) => ctx.fillText(row, at, y + (index + 0.5) * leading));
  return rows.length * leading;
}

/** Fits a picture into a box. `cover` fills the box and cuts off the edges. */
export function fit(ctx: Paint, picture: CanvasImageSource, size: { width: number; height: number }, box: Box, cover = false) {
  if (!size.width || !size.height) return;
  const scale = (cover ? Math.max : Math.min)(box.width / size.width, box.height / size.height), width = size.width * scale, height = size.height * scale;
  ctx.drawImage(picture, box.x + (box.width - width) / 2, box.y + (box.height - height) / 2, width, height);
}

function lines(ctx: Paint, words: CardWords, show: Shown, x: number, top: number, width: number, s: number) {
  const rows = (show.lines ?? []).map(line => ({ label: plain(line.label), value: plain(line.value) })), { font } = words;
  if (!rows.length || show.look === 'cover') return 0;
  const rtl = runsRight(`${rows[0].label} ${rows[0].value}`), gap = 14 * s, half = (width - 24 * s) / 2, near = rtl ? x + half + 24 * s : x, far = rtl ? x : x + half + 24 * s;
  let y = top;
  const rule = () => { ctx.fillStyle = LINE; ctx.fillRect(x, y, width, 2 * s); y += 2 * s; };
  if (show.look === 'numbers') {
    const across = Math.min(3, rows.length), cell = width / across;
    for (let at = 0; at < rows.length; at += across) {
      const high = rows.slice(at, at + across).map((row, index) => {
        const left = rtl ? x + width - cell * (index + 1) : x + cell * index, number = write(ctx, font, row.value, left, y, cell - gap, { size: 64 * s, weight: 800, color: ACCENT, align: 'center', rows: 1 });
        return number + write(ctx, font, row.label, left, y + number, cell - gap, { size: 24 * s, color: TEXT, align: 'center' });
      });
      y += Math.max(...high) + gap * 2;
    }
    return y - top;
  }
  if (show.look === 'quote') {
    for (const row of rows) { y += write(ctx, font, row.label, x, y, width, { size: 28 * s, weight: 700 }); if (row.value) y += write(ctx, font, row.value, x, y, width, { size: 23 * s, color: TEXT }); y += gap; }
    return y - top;
  }
  if (show.look === 'list' || show.look === 'steps') {
    rows.forEach((row, index) => {
      const size = 42 * s, spot = { x: rtl ? x + width - size : x, y: y + 2 * s, width: size, height: size }, inner = rtl ? x : x + size + 18 * s, wide = width - size - 18 * s;
      round(ctx, spot, size / 2, SOFT);
      if (show.look === 'steps') write(ctx, font, String(index + 1), spot.x, spot.y + size / 2 - 24 * s * 0.71, size, { size: 24 * s, weight: 800, color: ACCENT, align: 'center' });
      else { ctx.save(); ctx.translate(spot.x + size / 2, spot.y + size / 2); ctx.scale(s * 1.3, s * 1.3); ctx.strokeStyle = ACCENT; ctx.lineWidth = 2.6; ctx.lineCap = ctx.lineJoin = 'round'; ctx.stroke(new Path2D(TICK)); ctx.restore(); }
      const label = write(ctx, font, row.label, inner, y, wide, { size: 29 * s, weight: 700 }, rtl);
      y += Math.max(size + 4 * s, label + (row.value ? write(ctx, font, row.value, inner, y + label, wide, { size: 24 * s, color: TEXT }, rtl) : 0)) + gap;
    });
    return y - top;
  }
  if (show.look === 'compare') { y += Math.max(write(ctx, font, words.now, near, y, half, { size: 23 * s, weight: 700, color: TEXT }, rtl), write(ctx, font, words.withUs, far, y, half, { size: 23 * s, weight: 700, color: ACCENT }, rtl)) + gap / 2; rule(); }
  rows.forEach((row, index) => {
    if (index) rule();
    y += gap;
    const right = show.look === 'compare' ? {} : { align: 'end' as const };
    y += Math.max(write(ctx, font, row.label, near, y, half, { size: 27 * s, weight: 600, color: show.look === 'compare' ? TEXT : INK }, rtl), write(ctx, font, row.value, far, y, half, { size: 27 * s, weight: 700, ...right }, rtl)) + gap;
  });
  return y - top;
}

type Picture = { source: CanvasImageSource; width: number; height: number };
/** One slide, offer, file or link. Long ones get smaller until everything is on it. */
export function paintCard(ctx: Paint, box: Box, show: Shown, picture: Picture | null, words: CardWords) {
  round(ctx, box, 26, '#FFFFFF');
  const x = box.x + PAD, width = box.width - PAD * 2, high = box.height - PAD * 2, title = plain(show.title), body = plain(show.body), { font } = words;
  const kind = { folder: words.folder, pdf: 'PDF', video: words.film, file: words.file, link: words.link, agreement: words.agreement }[show.kind as string];
  const content = (top: number, s: number) => {
    let y = top;
    if (kind) y += write(ctx, font, kind, x, y, width, { size: 23 * s, weight: 700, color: ACCENT }, runsRight(title || kind)) + 8 * s;
    if (picture) { const space = { x, y, width, height: show.kind === 'image' ? high - (title ? 66 * s : 0) - (body ? 60 * s : 0) : high * (body || show.lines?.length ? 0.42 : 0.7) }; fit(ctx, picture.source, picture, space); y += space.height + 18 * s; }
    if (title) y += write(ctx, font, title, x, y, width, { size: (picture ? 38 : 50) * s, weight: 800 }) + 14 * s;
    if (body) y += write(ctx, font, body, x, y, width, { size: 28 * s, color: TEXT }) + 22 * s;
    y += lines(ctx, words, show, x, y, width, s);
    if (show.kind === 'offer' && show.price) { const price = plain(show.price); y += 18 * s; y += write(ctx, font, `${words.onThisCall}: ${price}`, x, y, width, { size: 40 * s, weight: 800, color: ACCENT }, runsRight(words.onThisCall)); }
    for (const file of show.files ?? []) { round(ctx, { x, y, width, height: 62 * s }, 14 * s, SOFT); write(ctx, font, plain(file.title), x + 24 * s, y + 62 * s / 2 - 27 * s * 0.71, width - 48 * s, { size: 27 * s, weight: 600, rows: 1 }); y += 74 * s; }
    return y - top;
  };
  // Measured first with nothing let through, so it can stand in the middle.
  let s = 1, tall = 0;
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, 0, 0); ctx.clip();
  for (; ; s *= 0.93) { tall = content(0, s); if (tall <= high || s < 0.4) break; }
  ctx.restore();
  ctx.save(); ctx.beginPath(); ctx.roundRect(box.x, box.y, box.width, box.height, 26); ctx.clip();
  content(box.y + PAD + Math.max(0, (high - tall) / 2), s);
  ctx.restore();
}
