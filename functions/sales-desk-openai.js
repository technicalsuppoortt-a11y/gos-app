/**
 * OpenAI's Realtime model as the assistant's voice, paid by use on the platform's own OpenAI key.
 * The visitor's browser and OpenAI are connected directly, but this server makes the introduction, so the key never
 * leaves it. OpenAI tells the browser how the call is set up. A technical visitor could read the assistant's
 * instructions there, so nothing secret may ever stand in them.
 */
export const MODEL = 'gpt-realtime-2.1-mini';
const WRITER = 'gpt-6-luna';
/** The connection starts with an offer from the browser. */
export const OFFER = true;
/** The voices an account chooses from have Google's names. These are the ones closest to them here. */
const VOICES = { Kore: 'marin', Aoede: 'coral', Leda: 'shimmer', Sulafat: 'sage', Puck: 'verse', Charon: 'cedar', Orus: 'ash', Achird: 'echo' };
// Tests put their own small server here.
const base = () => process.env.SALES_OPENAI_BASE || 'https://api.openai.com';

async function openai(path, key, body, { headers = {}, wait = 10_000 } = {}) {
  const response = await fetch(`${base()}/v1/${path}`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, ...headers }, signal: AbortSignal.timeout(wait), body });
  const answer = await response.text();
  if (response.ok) return { response, answer };
  let message = answer, code = '';
  try { ({ message, code } = JSON.parse(answer).error); } catch { /* It was not the usual kind of answer. */ }
  // The message can name the project behind the key, so it goes to the log and not to the page.
  throw Object.assign(new Error(`OpenAI answered ${response.status}: ${String(message).slice(0, 300)}`), { refused: [401, 403, 404].includes(response.status), blocked: code === 'moderation_blocked' });
}

export const looksRight = key => /^sk-[\w-]{20,300}$/.test(key);
/** Prepares a call that never starts, which is free. So this checks the key, the model and the whole setup together. */
export const tryKey = key => openai('realtime/client_secrets', key, JSON.stringify({
  expires_after: { anchor: 'created_at', seconds: 10 },
  session: setup({ instructions: 'Say hello.', tools: [{ name: 'end_call', description: 'Ends the call.' }], agent: { voice: 'Kore', speech: 'en' } }),
}), { headers: { 'Content-Type': 'application/json' } });

/** Answers the browser's offer. From then on the two are connected, until one of them or `close` ends it. */
export async function open(key, { setup: session, offer, who }) {
  const body = new FormData();
  body.set('sdp', offer);
  body.set('session', JSON.stringify(session));
  // `who` is a random number of this visitor's browser. OpenAI can then block one visitor who misuses it, instead of everyone.
  const { response, answer } = await openai('realtime/calls', key, body, { headers: { 'OpenAI-Safety-Identifier': who } });
  return { answer, line: response.headers.get('location')?.split('/').pop() ?? '' };
}
export const close = (key, id) => openai(`realtime/calls/${encodeURIComponent(id)}/hangup`, key, undefined, { wait: 4000 });

/** A written answer in a fixed shape. OpenAI does not keep it. */
export async function write(key, { name, instructions, input, schema, file, wait = 45_000 }) {
  const address = file && `data:${file.type};base64,${file.data}`, shown = file && (file.type === 'application/pdf' ? { type: 'input_file', filename: 'file.pdf', file_data: address } : { type: 'input_image', image_url: address, detail: 'high' });
  const { answer } = await openai('responses', key, JSON.stringify({
    model: WRITER, instructions, input: shown ? [{ role: 'user', content: [{ type: 'input_text', text: input }, shown] }] : input, store: false, reasoning: { effort: 'low' }, max_output_tokens: 8000, text: { format: { type: 'json_schema', name, schema, strict: true } },
  }), { headers: { 'Content-Type': 'application/json' }, wait });
  const { status, output = [], incomplete_details: why } = JSON.parse(answer), part = output.find(row => row.type === 'message')?.content?.[0];
  if (status !== 'completed' || part?.type !== 'output_text') throw new Error(`OpenAI stopped early: ${why?.reason ?? part?.type ?? status}`);
  return part.text;
}

/** Draws one square picture. With `first` it changes that picture instead of making a new one; the stronger model keeps the rest of it the same. */
export async function draw(key, { prompt, first, who, wait = 55_000 }) {
  const { answer } = await openai(first ? 'images/edits' : 'images/generations', key, JSON.stringify({
    model: first ? 'gpt-image-2.6-sunburst' : 'gpt-image-2.6-flare', prompt, ...(first ? { images: [{ image_url: `data:image/webp;base64,${first.toString('base64')}` }] } : {}),
    size: '1024x1024', quality: 'medium', background: 'opaque', output_format: 'webp', output_compression: 85, n: 1, safety_identifier: who,
  }), { headers: { 'Content-Type': 'application/json' }, wait });
  const picture = JSON.parse(answer).data?.[0]?.b64_json;
  if (!picture) throw new Error('OpenAI sent no picture.');
  return Buffer.from(picture, 'base64');
}

/** The words in one short piece of sound. OpenAI's older models for this stop on 26 February 2027; this one replaces them. */
export async function transcribe(key, { sound, type, languages, keywords, wait = 60_000 }) {
  const body = new FormData();
  body.set('model', 'gpt-transcribe');
  body.set('file', new Blob([sound], { type }), `turn.${type.split('/')[1]}`);
  for (const language of languages) body.append('languages[]', language);
  for (const word of keywords) body.append('keywords[]', word);
  return String(JSON.parse((await openai('audio/transcriptions', key, body, { wait })).answer).text ?? '');
}

/** Our tools are written the way Google wants them. The same tool here has small letters and always says what it takes. */
const schema = ({ type, properties, ...rest }) => ({ ...rest, type: type.toLowerCase(), ...(properties ? { properties: Object.fromEntries(Object.entries(properties).map(([name, value]) => [name, schema(value)])) } : {}) });
const asFunction = ({ name, description, parameters }) => ({ type: 'function', name, description, parameters: parameters ? schema(parameters) : { type: 'object', properties: {} } });

/** Everything OpenAI needs to know for one call. */
export function setup({ instructions, tools, agent }) {
  return {
    type: 'realtime', model: MODEL, instructions, output_modalities: ['audio'], tools: tools.map(asFunction), tool_choice: 'auto',
    audio: {
      input: {
        transcription: { model: 'gpt-transcribe', languages: [...new Set([agent.speech.slice(0, 2), 'ar', 'en'])] },
        // People stop to think in the middle of a sentence, so the assistant waits a little before it answers.
        turn_detection: { type: 'server_vad', silence_duration_ms: 700, prefix_padding_ms: 300, create_response: true, interrupt_response: true },
      },
      output: { voice: VOICES[agent.voice] },
    },
    // Every answer is priced on everything the model still remembers, so it forgets the oldest words of a long call. Its instructions are always kept.
    truncation: { type: 'retention_ratio', retention_ratio: 0.5, token_limits: { post_instructions: 12_000 } },
  };
}
