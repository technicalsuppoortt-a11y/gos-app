/**
 * The voice of the AI salesperson: Google's Gemini Live model, paid by use on the platform's own Google key.
 * The visitor's browser talks to Google directly. It only ever gets a pass that works once, for one call, with the
 * assistant's instructions already sealed inside, so nobody can read them, change them, or use the key for anything else.
 */
import { logger } from 'firebase-functions';
import { refuse } from './sales-desk-settings.js';

export const MODEL = 'gemini-4-live';
/** Where the key is kept. Database rules close this record to every browser, the super admin's included. */
const KEY = 'salesDeskAdmins/google';
// Tests put their own small server here.
const base = () => process.env.SALES_AI_BASE || 'https://generativelanguage.googleapis.com';

let known = null;
export const forgetKey = () => { known = null; };
async function savedKey(db, now) {
  if (known && now >= known.at && now - known.at < 30_000) return known;
  const saved = (await db.doc(KEY).get()).data() ?? {};
  known = { at: now, key: saved.key ?? '', ending: saved.ending ?? '' };
  return known;
}
export const voiceReady = async (db, now) => Boolean((await savedKey(db, now)).key);
export const keyEnding = async db => (await db.doc(KEY).get()).data()?.ending ?? '';

async function google(path, key, body) {
  const response = await fetch(`${base()}/v1beta/${path}`, {
    method: body ? 'POST' : 'GET', headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10_000), ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const answer = await response.json().catch(() => ({}));
  // Google's message can name the project behind the key, so it goes to the log and not to the page.
  if (!response.ok) throw Object.assign(new Error(`Google answered ${response.status}: ${String(answer.error?.message ?? '').slice(0, 300)}`), { status: response.status });
  return answer;
}

/** Saves the key after Google accepts it for this model. An empty key removes it, and with it every AI call. */
export async function saveKey(db, value, { uid, now }) {
  const key = typeof value === 'string' ? value.trim() : null;
  if (key === null || key && !/^[\w.-]{20,200}$/.test(key)) throw refuse('invalid-argument', 'key', 'This does not look like a Google key.');
  if (key) {
    try { await google(`models/${MODEL}`, key); } catch (error) {
      logger.warn('AI Sales Agent: a Google key was not accepted.', { message: error.message });
      throw error.status ? refuse('invalid-argument', 'key-refused', 'Google did not accept this key.') : refuse('unavailable', 'google', 'Google did not answer. Try again.');
    }
  }
  await db.doc(KEY).set({ key, ending: key.slice(-4), setAt: new Date(now).toISOString(), setBy: uid });
  forgetKey();
}

/** The address the visitor's browser opens. It works for one connection, started within a minute, until `until`. */
export async function voicePass(db, { setup, until, now }) {
  const { key } = await savedKey(db, now);
  if (!key) throw refuse('failed-precondition', 'voice-off', 'The AI voice is not set up.');
  let pass;
  try {
    pass = await google('auth_tokens', key, { uses: 1, newSessionExpireTime: new Date(now + 60_000).toISOString(), expireTime: new Date(until).toISOString(), bidiGenerateContentSetup: setup });
  } catch (error) {
    logger.error('AI Sales Agent could not start the AI voice.', { message: error.message });
    throw refuse('unavailable', 'voice', 'The AI voice did not answer.');
  }
  return `${base().replace(/^http/, 'ws')}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(pass.name)}`;
}

/** Everything Google needs to know for one call. */
export function voiceSetup({ instructions, tools, voice }) {
  // Every answer is priced on everything the model still remembers, so it forgets the oldest words of a long call.
  // Its instructions are always kept. They count here too, at about two and a half letters for a token.
  const kept = Math.ceil(instructions.length / 2.5);
  return {
    model: `models/${MODEL}`,
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
    systemInstruction: { parts: [{ text: instructions }] },
    tools: [{ functionDeclarations: tools }],
    // People stop to think in the middle of a sentence, so the assistant waits a little before it answers.
    realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: 700, prefixPaddingMs: 200 } },
    inputAudioTranscription: {}, outputAudioTranscription: {},
    contextWindowCompression: { triggerTokens: String(kept + 14_000), slidingWindow: { targetTokens: String(kept + 6_000) } },
  };
}
