// A small stand-in for OpenAI's voice service, so the AI Sales Agent can be tested without a key, a cost or the internet.
// It answers the three things our server asks: trying a key, connecting a browser, and hanging up. In browser tests the
// other end of the connection is a second page, so the sound and the text channel are real.
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

export const OPENAI_KEY = 'sk-test-only-works-here-0123456789abWXYZ';
const wait = ms => new Promise(done => setTimeout(done, ms));

/** What OpenAI refuses, as far as our setup could get it wrong. */
function problemWith(session) {
  if (session?.type !== 'realtime' || !session.model?.startsWith('gpt-realtime')) return 'model';
  const { input, output } = session.audio ?? {};
  if (!['alloy', 'ash', 'ballad', 'coral', 'echo', 'sage', 'shimmer', 'verse', 'marin', 'cedar'].includes(output?.voice)) return 'voice';
  if (!input?.transcription?.model || !Array.isArray(input.transcription.languages) || input.turn_detection?.type !== 'server_vad') return 'input';
  const plain = row => typeof row.type === 'string' && row.type === row.type.toLowerCase() && Object.values(row.properties ?? {}).every(plain);
  if (!session.tools.every(tool => tool.type === 'function' && tool.name && tool.parameters?.type === 'object' && plain(tool.parameters) && Object.keys(tool).every(key => ['type', 'name', 'description', 'parameters'].includes(key)))) return 'tools';
  return '';
}

/** The far end of the connection, in a page: it hears the microphone, and speaks as a quiet tone. */
const FAR_END = () => {
  window.lines = {};
  window.answer = async (id, offer) => {
    const peer = new RTCPeerConnection(), sound = new AudioContext(), voice = sound.createGain(), out = sound.createMediaStreamDestination(), tone = sound.createOscillator();
    void sound.resume();
    voice.gain.value = 0; tone.connect(voice).connect(out); tone.start(); peer.addTrack(out.stream.getAudioTracks()[0], out.stream);
    const line = window.lines[id] = { peer, voice, sound, channel: null, loud: 0 };
    peer.ondatachannel = ({ channel }) => { line.channel = channel; channel.onmessage = event => window.fromApp(id, event.data); channel.onopen = () => window.fromApp(id, '{"type":"open"}'); channel.onclose = () => window.fromApp(id, '{"type":"closed"}'); };
    peer.ontrack = ({ streams: [stream] }) => {
      const player = new Audio(); player.muted = true; player.srcObject = stream; void player.play(); line.player = player;
      const meter = sound.createAnalyser(), data = new Uint8Array(meter.fftSize); sound.createMediaStreamSource(stream).connect(meter);
      line.timer = setInterval(() => { meter.getByteTimeDomainData(data); for (const value of data) line.loud = Math.max(line.loud, Math.abs(value - 128)); }, 50);
    };
    await peer.setRemoteDescription({ type: 'offer', sdp: offer }); await peer.setLocalDescription();
    if (peer.iceGatheringState !== 'complete') await new Promise(done => { peer.onicecandidate = event => { if (!event.candidate) done(); }; });
    return peer.localDescription.sdp;
  };
  window.hangUp = id => { const line = window.lines[id]; clearInterval(line.timer); line.peer.close(); void line.sound.close(); };
};

/** Starts the stand-in and points the server code at it. `usePage` gives it a browser page for the far end. */
export async function fakeOpenAi() {
  const sessions = [], byId = new Map();
  const openai = { sessions, checks: 0, hungUp: [], written: [], writes: null, heard: [], hears: null, drawn: [], draws: null, down: false, page: null };
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks), refuse = (status, message, code) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { message, code } })); };
    if (openai.down) return refuse(503, 'Down for a test');
    if (req.headers.authorization !== `Bearer ${OPENAI_KEY}`) return refuse(401, 'Incorrect API key provided. Project secret-project-name.', 'invalid_api_key');
    if (req.method !== 'POST') return refuse(404, 'Not here');
    if (req.url === '/v1/realtime/client_secrets') {
      const problem = problemWith(JSON.parse(body).session);
      if (problem) return refuse(400, `Invalid ${problem}`);
      openai.checks += 1; res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ value: 'ek_test' }));
    }
    if (req.url === '/v1/responses') {
      const asked = JSON.parse(body); openai.written.push(asked);
      if (asked.store !== false || asked.text?.format?.type !== 'json_schema' || asked.text.format.strict !== true || !asked.model || 'temperature' in asked) return refuse(400, 'Invalid request');
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(openai.writes ? { status: 'completed', output: [{ type: 'reasoning', summary: [] }, { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(typeof openai.writes === 'function' ? openai.writes(asked) : openai.writes) }] }] } : { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: [] }));
    }
    // Pictures: `draws` gives the picture for a request, as base64. A description with "famous" in it is refused, the way real ones are.
    if (['/v1/images/generations', '/v1/images/edits'].includes(req.url)) {
      const asked = JSON.parse(body), changes = req.url.endsWith('edits');
      if (!/^gpt-image-/.test(asked.model) || asked.size !== '1024x1024' || asked.output_format !== 'webp' || !asked.safety_identifier || changes !== /^data:image\/webp;base64,.+/.test(asked.images?.[0]?.image_url ?? '')) return refuse(400, 'Invalid request');
      if (/\bfamous singer\b/.test(asked.prompt)) return refuse(400, 'Your request was rejected by the safety system.', 'moderation_blocked');
      openai.drawn.push(asked); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ created: 1, data: [{ b64_json: await openai.draws(asked) }] }));
    }
    // Text from sound. A test can send "say:some words" as the sound, or decide itself what was heard.
    if (req.url === '/v1/audio/transcriptions') {
      const form = await new Response(body, { headers: { 'content-type': req.headers['content-type'] } }).formData(), file = form.get('file');
      if (form.get('model') !== 'gpt-transcribe' || !file?.size || !/\.(webm|mp4|ogg)$/.test(file.name) || [...form.keys()].some(name => !['model', 'file', 'languages[]', 'keywords[]'].includes(name)) || form.getAll('keywords[]').some(word => /[<>\r\n]/.test(word))) return refuse(400, 'Invalid request');
      const words = /^say:(.*)$/s.exec(await file.text())?.[1], piece = { name: file.name, size: file.size, languages: form.getAll('languages[]'), keywords: form.getAll('keywords[]') };
      openai.heard.push(piece);
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ text: words ?? openai.hears?.(piece, openai.heard.length) ?? 'Hello there' }));
    }
    const over = /^\/v1\/realtime\/calls\/(rtc_[\w-]+)\/hangup$/.exec(req.url);
    if (over) { openai.hungUp.push(over[1]); await byId.get(over[1])?.drop(); res.writeHead(200); return res.end(); }
    if (req.url !== '/v1/realtime/calls') return refuse(404, 'Not here');
    const form = await new Response(body, { headers: { 'content-type': req.headers['content-type'] } }).formData(), offer = form.get('sdp'), setup = JSON.parse(form.get('session')), problem = problemWith(setup);
    if (problem || !offer.startsWith('v=0')) return refuse(400, `Invalid ${problem || 'offer'}`);
    const id = `rtc_${randomUUID()}`, session = connect(id, setup, req.headers['openai-safety-identifier']);
    const answer = openai.page ? await openai.page.evaluate(([name, sdp]) => window.answer(name, sdp), [id, offer]) : 'v=0\r\nanswer';
    res.writeHead(201, { 'content-type': 'application/sdp', location: `/v1/realtime/calls/${id}` }); res.end(answer);
    sessions.push(session);
  });

  function connect(id, setup, who) {
    const waiting = new Map();
    let number = 0, active = false;
    const next = kind => `${kind}_${++number}`;
    const session = {
      id, setup, who, instructions: setup.instructions, texts: [], notes: [], asked: 0, clashes: 0, sent: [], open: false,
      send: message => openai.page.evaluate(([name, text]) => { window.lines[name].channel.send(text); }, [id, JSON.stringify(message)]),
      /** From now on it has no answers, the way it is without credit. */
      broken: false,
      loud: () => openai.page.evaluate(name => window.lines[name].loud, id),
      voice: on => openai.page.evaluate(([name, value]) => { const line = window.lines[name]; line.voice.gain.value = value; }, [id, on ? 0.3 : 0]),
      /** The assistant answers: its words, its voice, and what it wants done. */
      async speak(text, milliseconds = 400, calls = []) {
        const item = next('item');
        await session.send({ type: 'response.created', response: { id: next('resp') } }); active = true;
        if (text) {
          await session.voice(true); await session.send({ type: 'output_audio_buffer.started' });
          for (const word of text.split(/(?<= )/)) await session.send({ type: 'response.output_audio_transcript.delta', item_id: item, delta: word });
          await session.send({ type: 'response.output_audio_transcript.done', item_id: item, transcript: text });
        }
        active = false;
        await session.send({ type: 'response.done', response: { status: 'completed', output: [...(text ? [{ id: item, type: 'message', role: 'assistant', status: 'completed' }] : []), ...calls] } });
        if (text && milliseconds) setTimeout(() => void session.quiet().catch(() => undefined), milliseconds);
      },
      async quiet(kind = 'stopped') { await session.voice(false); await session.send({ type: `output_audio_buffer.${kind}` }); },
      /** The visitor says something. The written words come later, like the real ones. */
      async hear(text, { interrupts = false, late = 0 } = {}) {
        const item = next('item');
        await session.send({ type: 'input_audio_buffer.speech_started', item_id: item });
        if (interrupts) await session.quiet('cleared');
        await session.send({ type: 'input_audio_buffer.speech_stopped', item_id: item }); await session.send({ type: 'input_audio_buffer.committed', item_id: item });
        const write = () => session.send(text ? { type: 'conversation.item.input_audio_transcription.completed', item_id: item, transcript: text } : { type: 'conversation.item.input_audio_transcription.failed', item_id: item });
        if (late) return async () => { await wait(late); await write(); };
        await write();
      },
      /** The assistant does something, and this gives back what it was told, and whether it was asked to go on. */
      async act(name, args = {}, says = '') {
        const call = randomUUID().slice(0, 8), before = session.asked;
        const told = new Promise((done, fail) => { const timer = setTimeout(() => fail(new Error(`No answer for ${name}`)), 8000); waiting.set(call, output => { clearTimeout(timer); done(JSON.parse(output)); }); });
        await session.speak(says, says ? 300 : 0, [{ id: next('item'), type: 'function_call', status: 'completed', call_id: call, name, arguments: JSON.stringify(args) }]);
        const answer = await told; await wait(150);
        return { ...answer, goesOn: session.asked > before };
      },
      drop: async () => { if (openai.page && session.open) { session.open = false; await openai.page.evaluate(name => window.hangUp(name), id).catch(() => undefined); } },
      async receive(message) {
        if (message.type === 'open') { session.open = true; return; }
        if (message.type === 'closed') { session.open = false; return; }
        session.sent.push(message.type);
        if (message.type === 'conversation.item.create') {
          const { item } = message;
          if (item.type === 'function_call_output') { waiting.get(item.call_id)?.(item.output); waiting.delete(item.call_id); } else (item.role === 'system' ? session.notes : session.texts).push(item.content[0].text);
        }
        if (message.type === 'response.create') {
          if (active) { session.clashes += 1; await session.send({ type: 'error', error: { type: 'invalid_request_error', code: 'conversation_already_has_active_response', event_id: message.event_id } }); return; }
          session.asked += 1; active = true; await session.send({ type: 'response.created', response: { id: next('resp') } }); active = false; await session.send({ type: 'response.done', response: session.broken ? { status: 'failed', status_details: { type: 'failed', error: { code: 'insufficient_quota' } }, output: [] } : { status: 'completed', output: [] } });
        }
        if (message.type === 'output_audio_buffer.clear') await session.quiet('cleared');
      },
    };
    byId.set(id, session);
    return session;
  }

  await new Promise(done => server.listen(0, '127.0.0.1', done));
  process.env.SALES_OPENAI_BASE = `http://127.0.0.1:${server.address().port}`;
  return Object.assign(openai, {
    last: () => sessions.at(-1),
    async usePage(page) { await page.exposeFunction('fromApp', (id, raw) => byId.get(id).receive(JSON.parse(raw))); await page.evaluate(FAR_END); openai.page = page; },
    close: () => new Promise(done => { server.closeAllConnections(); server.close(done); }),
  });
}
