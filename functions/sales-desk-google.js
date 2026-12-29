/**
 * Google's Gemini Live model as the assistant's voice, paid by use on the platform's own Google key.
 * The visitor's browser talks to Google directly. It only ever gets a pass that works once, for one call, with the
 * assistant's instructions already sealed inside, so nobody can read them, change them, or use the key for anything else.
 */
export const MODEL = 'gemini-4-live';
const WRITER = 'gemini-3.8-flash';
// Tests put their own small server here.
const base = () => process.env.SALES_AI_BASE || 'https://generativelanguage.googleapis.com';

async function google(path, key, body, wait = 10_000) {
  const response = await fetch(`${base()}/v1beta/${path}`, {
    method: body ? 'POST' : 'GET', headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(wait), ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const answer = await response.json().catch(() => ({}));
  // Google's message can name the project behind the key, so it goes to the log and not to the page.
  if (!response.ok) throw Object.assign(new Error(`Google answered ${response.status}: ${String(answer.error?.message ?? '').slice(0, 300)}`), { refused: response.status < 500 });
  return answer;
}

export const looksRight = key => /^[\w.-]{20,200}$/.test(key) && !key.startsWith('sk-');
/** Google accepts the key, and it may use this model. */
export const tryKey = key => google(`models/${MODEL}`, key);

/** The address the visitor's browser opens. It works for one connection, started within a minute, until `until`: then Google itself stops the assistant. */
export async function open(key, { setup, until, now }) {
  const pass = await google('auth_tokens', key, { uses: 1, newSessionExpireTime: new Date(now + 60_000).toISOString(), expireTime: new Date(until).toISOString(), bidiGenerateContentSetup: setup });
  return { url: `${base().replace(/^http/, 'ws')}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(pass.name)}` };
}

/** A written answer in a fixed shape. */
export async function write(key, { instructions, input, schema, file, film, wait = 45_000 }) {
  const answer = await google(`models/${WRITER}:generateContent`, key, {
    systemInstruction: { parts: [{ text: instructions }] }, contents: [{ role: 'user', parts: [...(film ? [{ fileData: { fileUri: film.uri, ...(film.type ? { mimeType: film.type } : {}) }, videoMetadata: { endOffset: `${film.minutes * 60}s` } }] : []), { text: input }, ...(file ? [{ inlineData: { mimeType: file.type, data: file.data } }] : [])] }],
    generationConfig: { responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema } } },
  }, wait);
  const [first] = answer.candidates ?? [];
  if (first?.finishReason !== 'STOP') throw new Error(`Google stopped early: ${first?.finishReason ?? answer.promptFeedback?.blockReason ?? 'no answer'}`);
  return first.content.parts.filter(part => !part.thought).map(part => part.text ?? '').join('');
}

const PIECE = 8 * 1024 * 1024;
/** Lends Google a film in pieces, so the server never holds all of it. Google itself forgets it after two days; `forget` does so at once. */
export async function upload(key, { type, size, part }) {
  const send = async (address, headers, body) => {
    const answer = await fetch(address, { method: 'POST', headers: { 'x-goog-api-key': key, ...headers }, body, signal: AbortSignal.timeout(90_000) });
    if (!answer.ok) throw new Error(`Google answered ${answer.status} to a film`);
    return answer;
  };
  const place = (await send(`${base()}/upload/v1beta/files`, { 'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start', 'X-Goog-Upload-Header-Content-Length': String(size), 'X-Goog-Upload-Header-Content-Type': type, 'Content-Type': 'application/json' }, JSON.stringify({ file: { display_name: 'film' } }))).headers.get('x-goog-upload-url');
  let file;
  for (let from = 0; from < size; from += PIECE) {
    const to = Math.min(size, from + PIECE), answer = await send(place, { 'X-Goog-Upload-Offset': String(from), 'X-Goog-Upload-Command': to === size ? 'upload, finalize' : 'upload' }, await part(from, to));
    if (to === size) ({ file } = await answer.json());
  }
  for (let tries = 0; file.state === 'PROCESSING' && tries < 40; tries += 1) { await new Promise(done => setTimeout(done, Number(process.env.SALES_AI_PATIENCE) || 4000)); file = await google(file.name, key); }
  if (file.state && file.state !== 'ACTIVE') { await forget(key, file.name); throw new Error(`Google could not open a film: ${file.state}`); }
  return { uri: file.uri, name: file.name, type };
}
export const forget = (key, name) => fetch(`${base()}/v1beta/${name}`, { method: 'DELETE', headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(10_000) }).catch(() => undefined);

/** Everything Google needs to know for one call. */
export function setup({ instructions, tools, agent }) {
  // Every answer is priced on everything the model still remembers, so it forgets the oldest words of a long call.
  // Its instructions are always kept. They count here too, at about two and a half letters for a token.
  const kept = Math.ceil(instructions.length / 2.5);
  return {
    model: `models/${MODEL}`,
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: agent.voice } } } },
    systemInstruction: { parts: [{ text: instructions }] },
    tools: [{ functionDeclarations: tools }],
    // People stop to think in the middle of a sentence, so the assistant waits a little before it answers.
    realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: 700, prefixPaddingMs: 200 } },
    inputAudioTranscription: {}, outputAudioTranscription: {},
    contextWindowCompression: { triggerTokens: String(kept + 14_000), slidingWindow: { targetTokens: String(kept + 6_000) } },
  };
}
