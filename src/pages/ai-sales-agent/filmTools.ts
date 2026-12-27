import { drawFilm, FILM_SECONDS, loadFaces, type FilmColors, type FilmWords } from './filmPictures';

/** A film for the page is short and small, so it starts quickly on a phone. */
export const MOST_SECONDS = 15, RECORD_SECONDS = 8, LEAST_SECONDS = 3;
const FILM_BITS = 1_300_000, FRAMES = 30;
export type FilmProblem = 'short' | 'unreadable' | 'unsupported' | 'busy' | 'stopped';
export type PreparedFilm = { film: File; poster: File; wide: boolean; seconds: number };
const failed = (problem: FilmProblem) => Object.assign(new Error(problem), { problem });

/** iPhones have always played mp4. Firefox can only make webm, which newer iPhones play and older ones replace with the picture. */
const filmType = () => (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function' ? '' : ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type)) ?? '');
export const canMakeFilm = () => Boolean(filmType());

const once = (target: HTMLVideoElement, name: string) => new Promise<void>((resolve, reject) => {
  const timer = window.setTimeout(() => done(() => reject(failed('unreadable'))), 20_000), good = () => done(resolve), bad = () => done(() => reject(failed('unreadable')));
  const done = (how: () => void) => { window.clearTimeout(timer); target.removeEventListener(name, good); target.removeEventListener('error', bad); how(); };
  target.addEventListener(name, good); target.addEventListener('error', bad);
});

/** Opens a film. One that a browser recorded says how long it is only after somebody jumped to its end. */
async function openFilm(video: HTMLVideoElement, url: string) {
  video.muted = true; video.playsInline = true; video.preload = 'auto';
  const ready = once(video, 'loadeddata');
  video.src = url;
  await ready;
  if (!Number.isFinite(video.duration)) { const end = once(video, 'seeked'); video.currentTime = 1e7; await end; const start = once(video, 'seeked'); video.currentTime = 0; await start; }
}
const closeFilm = (video: HTMLVideoElement, url: string) => { video.pause(); video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); };
async function lengthOf(film: Blob) {
  const video = document.createElement('video'), url = URL.createObjectURL(film);
  try { await openFilm(video, url); return video.duration; } catch { return 0; } finally { closeFilm(video, url); }
}

/**
 * Records what `paint` draws, for `seconds` of time that people see. While the page is in the background nothing is drawn, so the
 * recording waits as well.
 */
async function recordCanvas(canvas: HTMLCanvasElement, seconds: number, bits: number, paint: (at: number) => void, { progress, signal }: { progress?: (part: number) => void; signal?: AbortSignal } = {}): Promise<Blob> {
  const type = filmType();
  if (!type) throw failed('unsupported');
  paint(0);
  const stream = canvas.captureStream(FRAMES), recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bits }), parts: Blob[] = [];
  recorder.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
  const ended = new Promise<void>((resolve, reject) => { recorder.onstop = () => resolve(); recorder.onerror = () => reject(failed('unsupported')); });
  recorder.start(1000);
  try {
    await new Promise<void>((resolve, reject) => {
      let at = 0, last = performance.now(), frame = 0;
      const hidden = () => { if (document.hidden) { if (recorder.state === 'recording') recorder.pause(); } else { last = performance.now(); if (recorder.state === 'paused') recorder.resume(); } };
      const stop = (how: () => void) => { cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', hidden); how(); };
      const tick = (now: number) => {
        if (signal?.aborted) { stop(() => reject(failed('stopped'))); return; }
        at += Math.min(0.25, Math.max(0, (now - last) / 1000));
        last = now;
        paint(Math.min(at, seconds));
        progress?.(Math.min(1, at / seconds));
        if (at >= seconds) { stop(resolve); return; }
        frame = requestAnimationFrame(tick);
      };
      document.addEventListener('visibilitychange', hidden);
      frame = requestAnimationFrame(tick);
    });
  } finally {
    if (recorder.state !== 'inactive') recorder.stop();
    await ended.catch(() => undefined);
    stream.getTracks().forEach(track => track.stop());
  }
  const film = new Blob(parts, { type: type.split(';')[0] });
  // A computer that can't keep up leaves pictures out without saying so. Better to say it than to keep half a film.
  if (await lengthOf(film) < seconds * 0.8) throw failed('busy');
  return film;
}

const even = (size: number) => Math.max(2, Math.round(size / 2) * 2);
const picture = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(failed('unreadable'))), 'image/jpeg', 0.82));

/** Films what a playing video shows, without sound: a camera, or a file that somebody picked. */
export async function filmFrom(video: HTMLVideoElement, seconds: number, options: { progress?: (part: number) => void; signal?: AbortSignal } = {}): Promise<PreparedFilm> {
  const { videoWidth: width, videoHeight: height } = video;
  if (!width || !height) throw failed('unreadable');
  const scale = Math.min(1, 1280 / Math.max(width, height), 720 / Math.min(width, height)), canvas = document.createElement('canvas'), wide = width > height;
  canvas.width = even(width * scale); canvas.height = even(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw failed('unsupported');
  const paint = () => ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  paint();
  // The picture is the first moment of the film, so nothing jumps when the film begins.
  const poster = await picture(canvas), blob = await recordCanvas(canvas, seconds, FILM_BITS, paint, options), name = `live-page-film-${Date.now().toString(36)}`;
  return { film: new File([blob], `${name}.${blob.type === 'video/mp4' ? 'mp4' : 'webm'}`, { type: blob.type }), poster: new File([poster], `${name}.jpg`, { type: 'image/jpeg' }), wide, seconds: Math.round(seconds) };
}

/** Makes a small silent film out of the first seconds of a file. */
export async function filmFromFile(file: File, options: { progress?: (part: number) => void; signal?: AbortSignal } = {}): Promise<PreparedFilm> {
  if (!canMakeFilm()) throw failed('unsupported');
  const video = document.createElement('video'), url = URL.createObjectURL(file);
  try {
    await openFilm(video, url);
    const seconds = Math.min(MOST_SECONDS, video.duration);
    if (!(seconds >= LEAST_SECONDS)) throw failed('short');
    await video.play().catch(() => { throw failed('unreadable'); });
    return await filmFrom(video, seconds, options);
  } finally { closeFilm(video, url); }
}

/** The 40-second film as a file, for a website, a message or an advertisement. It takes as long as the film itself. */
export async function saveShortFilm(words: FilmWords, colors: FilmColors, shape: 'wide' | 'tall', options: { progress?: (part: number) => void; signal?: AbortSignal } = {}): Promise<Blob> {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  [canvas.width, canvas.height] = shape === 'wide' ? [1280, 720] : [864, 1080];
  if (!ctx) throw failed('unsupported');
  await Promise.all([loadFaces().catch(() => undefined), ...['500', '650', '800'].map(weight => document.fonts.load(`${weight} 40px ${words.font}`, words.scenes[0].title).catch(() => undefined))]);
  return recordCanvas(canvas, FILM_SECONDS, 3_500_000, at => drawFilm(ctx, canvas.width, canvas.height, at, words, colors), options);
}
