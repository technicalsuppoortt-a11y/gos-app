/**
 * The voice of the AI salesperson. Two companies can give it: Google and OpenAI. The super admin chooses one for the
 * whole platform and saves its key here, on the server. The assistant knows and does the same with either of them.
 */
import { createHash } from 'node:crypto';
import { logger } from 'firebase-functions';
import { needAi } from './sales-desk-ai-access.js';
import * as google from './sales-desk-google.js';
import * as openai from './sales-desk-openai.js';
import { refuse } from './sales-desk-text.js';

const VOICES = { google, openai };
export const VOICE_NAMES = Object.keys(VOICES);
/** The choice stands with the platform's other AI settings. Each key has its own record, closed to every browser by the database rules. */
const CHOICE = 'salesDeskAdmins/platform', keyRecord = name => `salesDeskAdmins/${name}`;

async function read(db) {
  const [platform, ...rows] = (await db.getAll(db.doc(CHOICE), ...VOICE_NAMES.map(name => db.doc(keyRecord(name))))).map(doc => doc.data() ?? {});
  return { voice: VOICE_NAMES.includes(platform.voice) ? platform.voice : 'google', saved: Object.fromEntries(VOICE_NAMES.map((name, index) => [name, rows[index]])) };
}
let known = null;
export const forgetVoice = () => { known = null; };
async function current(db, now) {
  if (!known || now < known.at || now - known.at >= 30_000) known = { at: now, ...await read(db) };
  return known;
}

/** Which voice is chosen, and whether it can take a call. */
export async function voiceState(db, now) {
  const { voice, saved } = await current(db, now);
  return { voice, ready: Boolean(saved[voice].key) };
}
/** For the control pages: the chosen voice and the last four letters of each key. */
export async function voiceKeys(db) {
  const { voice, saved } = await read(db);
  return { voice, keys: Object.fromEntries(VOICE_NAMES.map(name => [name, saved[name].key ? saved[name].ending ?? '' : ''])) };
}

/** Changes the voice, its key, or both. A key is saved only after the company accepts it. An empty key removes it. */
export async function saveVoice(db, { voice: name, key: value }, { uid, now }) {
  const { voice, saved } = await read(db), chosen = name ?? voice;
  if (!VOICE_NAMES.includes(chosen)) throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
  const stamp = { setAt: new Date(now).toISOString(), setBy: uid };
  if (value === undefined) { if (!saved[chosen].key) throw refuse('failed-precondition', 'key', 'Save a key for this voice first.'); } else {
    const key = typeof value === 'string' ? value.trim() : null;
    if (key === null || key && !VOICES[chosen].looksRight(key)) throw refuse('invalid-argument', 'key', 'This does not look like a key for this voice.');
    if (key) {
      try { await VOICES[chosen].tryKey(key); } catch (error) {
        logger.warn('AI Sales Agent: a voice key was not accepted.', { voice: chosen, problem: error.message });
        throw error.refused ? refuse('invalid-argument', 'key-refused', 'This key was not accepted.') : refuse('unavailable', 'voice', 'The AI voice did not answer.');
      }
    }
    await db.doc(keyRecord(chosen)).set({ key, ending: key.slice(-4), ...stamp });
  }
  if (chosen !== voice && value !== '') await db.doc(CHOICE).set({ voice: chosen }, { merge: true });
  forgetVoice();
}

/**
 * Opens the voice for one browser. The answer goes to that browser: an address (Google) or the other half of a direct
 * connection (OpenAI). That second kind starts with an `offer` from the browser; without one, only the name goes back,
 * and the browser asks again. `line` stays on the server and is what `closeVoice` needs.
 */
export async function openVoice(db, { tenantId, instructions, tools, agent, offer, who, until, now }) {
  await needAi(db, tenantId);
  const { voice, saved } = await current(db, now), { key } = saved[voice];
  if (!key) throw refuse('failed-precondition', 'voice-off', 'The AI voice is not set up.');
  try {
    const { line, ...way } = await VOICES[voice].open(key, { setup: VOICES[voice].setup({ instructions, tools, agent }), offer, who, until, now });
    return { way: { voice, ...way }, line: line ? `${voice}:${line}` : '' };
  } catch (error) {
    logger.error('AI Sales Agent could not start the AI voice.', { voice, problem: error.message });
    throw refuse('unavailable', 'voice', 'The AI voice did not answer.');
  }
}
/** Whether this browser has to come back with an offer first. */
export async function needsOffer(db, offer, now) {
  const { voice } = await voiceState(db, now);
  if (!VOICES[voice].OFFER) return null;
  if (offer === undefined) return { voice };
  if (typeof offer !== 'string' || !offer.startsWith('v=0') || offer.length > 20_000) throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
  return null;
}

/** One written answer in the given shape, from the same company and key as the voice, or from the other one when only that has a key. */
const writerOf = ({ voice, saved }) => [voice, ...VOICE_NAMES].find(company => saved[company].key) ?? '';
/** Whose AI writes, or nothing when the platform has no key. */
export const writerName = async (db, now) => writerOf(await current(db, now));
export async function askAi(db, { tenantId, now, ...ask }) {
  await needAi(db, tenantId);
  const known = await current(db, now), { saved } = known, from = writerOf(known);
  if (!from) throw refuse('failed-precondition', 'ai-off', 'The platform has no AI key yet.');
  try { return JSON.parse(await VOICES[from].write(saved[from].key, ask)); } catch (error) {
    logger.error('AI Sales Agent got no written answer from the AI.', { company: from, problem: error.message });
    throw refuse('unavailable', 'ai', 'The AI did not answer.');
  }
}

/** Ends a voice from our side, so it stops even when the visitor's browser would keep it. */
export async function closeVoice(db, line, now) {
  const [name, id] = String(line ?? '').split(':');
  if (!id || !VOICES[name]?.close) return;
  // A line that is closed already is fine too.
  try { await VOICES[name].close((await current(db, now)).saved[name].key, id); } catch (error) { logger.warn('AI Sales Agent could not close an AI voice.', { voice: name, problem: error.message }); }
}

/** Whose AI takes a film: Google's when there is a key, because it sees the picture too. */
export const watcherOf = async (db, now) => { const { saved } = await current(db, now); return saved.google.key ? 'google' : saved.openai.key ? 'openai' : ''; };
/** `youtube`: the address of a public film. `file`: its kind, its size and a way to get a part of it. `heard`: only the sound was used. */
export async function watchFilm(db, { tenantId, now, youtube, file, minutes, languages, keywords, ...ask }) {
  await needAi(db, tenantId);
  const { saved } = await current(db, now);
  if (!saved.google.key) return { text: await openai.transcribe(saved.openai.key, { sound: await file.part(0, file.size), type: file.type, languages, keywords, wait: 240_000 }), heard: true };
  const film = youtube ? { uri: youtube } : await google.upload(saved.google.key, file);
  try { return { text: String(JSON.parse(await google.write(saved.google.key, { ...ask, film: { ...film, minutes }, wait: 280_000 })).text ?? '') }; } finally { if (film.name) await google.forget(saved.google.key, film.name); }
}

/** A picture always comes from OpenAI, also when the voice is Google's. `who`: the account, as a code that says nothing about it. The caller has looked at its AI switch. */
export async function drawPicture(db, { now, who, ...ask }) {
  const { saved } = await current(db, now);
  if (!saved.openai.key) throw refuse('failed-precondition', 'ai-off', 'The platform has no AI key yet.');
  return openai.draw(saved.openai.key, { ...ask, who: createHash('sha256').update(who).digest('hex') });
}

/** Text from sound comes from OpenAI only, also when the voice is Google's. */
export const writerReady = async (db, now) => Boolean((await current(db, now)).saved.openai.key);
/** `writeText` looks at the account's AI switch once for the whole call, not for each of its many pieces. */
export async function transcribe(db, { now, ...piece }) {
  const { key } = (await current(db, now)).saved.openai;
  if (!key) throw new Error('There is no OpenAI key any more.');
  // Many short pieces go out together, so one that is refused for a moment gets another chance.
  for (let attempt = 0; ; attempt += 1) {
    try { return await openai.transcribe(key, piece); } catch (error) { if (attempt === 2 || error.refused) throw error; await new Promise(done => setTimeout(done, 1500 * (attempt + 1))); }
  }
}
