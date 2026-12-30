// A small stand-in for Google's voice service, so the AI Sales Agent can be tested without a key, a cost or the internet.
// It answers the three things the app uses: checking a key, giving out a pass, and the live connection itself.
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

export const KEY = 'test-key-that-only-works-here-1234';
const RATE = 24_000;

/** Reads the frames a browser sends. Messages here are short enough to arrive whole or in simple continuations. */
function reader(onText, onClose) {
  let kept = Buffer.alloc(0), text = [];
  return chunk => {
    kept = Buffer.concat([kept, chunk]);
    for (;;) {
      if (kept.length < 2) return;
      const code = kept[0] & 15, last = Boolean(kept[0] & 128);
      let size = kept[1] & 127, at = 2;
      if (size === 126) { if (kept.length < 4) return; size = kept.readUInt16BE(2); at = 4; } else if (size === 127) { if (kept.length < 10) return; size = Number(kept.readBigUInt64BE(2)); at = 10; }
      if (kept.length < at + 4 + size) return;
      const mask = kept.subarray(at, at + 4), body = Buffer.from(kept.subarray(at + 4, at + 4 + size));
      for (let index = 0; index < body.length; index += 1) body[index] ^= mask[index % 4];
      kept = kept.subarray(at + 4 + size);
      if (code === 8) return onClose();
      if (code > 2) continue;
      text.push(body);
      if (last) { onText(Buffer.concat(text).toString()); text = []; }
    }
  };
}
function frame(code, body) {
  const head = body.length < 126 ? Buffer.from([128 | code, body.length]) : body.length < 65536 ? Buffer.from([128 | code, 126, body.length >> 8, body.length & 255]) : Buffer.concat([Buffer.from([128 | code, 127]), (size => { const eight = Buffer.alloc(8); eight.writeBigUInt64BE(BigInt(size)); return eight; })(body.length)]);
  return Buffer.concat([head, body]);
}
/** A quiet tone, so a test can tell that the assistant's voice is really playing. */
function tone(milliseconds) {
  const samples = Buffer.alloc(Math.round(RATE * milliseconds / 1000) * 2);
  for (let at = 0; at < samples.length / 2; at += 1) samples.writeInt16LE(Math.round(9000 * Math.sin(at / RATE * 440 * 2 * Math.PI)), at * 2);
  return samples.toString('base64');
}
/** Vowels after each other with short pauses, for a mouth that has something to follow: a buzz with the two strong tones of each vowel. */
function vowels(milliseconds, from) {
  const rows = [[780, 1300], [330, 760], [320, 2400], [480, 900]], count = Math.round(RATE * milliseconds / 1000), samples = Buffer.alloc(count * 2);
  for (let at = 0; at < count; at += 1) {
    const time = (from + at / RATE * 1000) / 180, [first, second] = rows[Math.floor(time) % rows.length], loud = Math.sin(Math.PI * (time % 1)) ** 0.5; let value = 0;
    for (let tone = 1; tone < 20; tone += 1) value += Math.sin(at / RATE * 150 * tone * 2 * Math.PI) * [first, second].reduce((sum, middle) => sum + Math.exp(-(((tone * 150 - middle) / 160) ** 2)), 0);
    samples.writeInt16LE(Math.max(-32000, Math.min(32000, Math.round(value * loud * 5200))), at * 2);
  }
  return samples.toString('base64');
}

/** Starts the stand-in and points the server code at it. */
export async function fakeGoogle() {
  const passes = new Map(), sessions = [];
  const google = { passes, sessions, down: false, checks: 0, written: [], writes: null, /** Films that were lent to it. */ films: [] };
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const answer = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (google.down) return answer(503, { error: { message: 'Down for a test' } });
    if (req.headers['x-goog-api-key'] !== KEY) return answer(400, { error: { message: 'API key not valid. Project secret-project-name.' } });
    if (req.method === 'GET' && req.url === '/v1beta/models/gemini-4-live') { google.checks += 1; return answer(200, { name: 'models/gemini-4-live' }); }
    if (req.method === 'POST' && req.url === '/v1beta/auth_tokens') {
      const name = `auth_tokens/${randomUUID()}`, body = JSON.parse(Buffer.concat(chunks).toString());
      passes.set(name, { ...body, left: body.uses });
      return answer(200, { name });
    }
    if (req.method === 'POST' && req.url === '/upload/v1beta/files') {
      const film = { name: `files/${randomUUID().slice(0, 8)}`, type: req.headers['x-goog-upload-header-content-type'], size: Number(req.headers['x-goog-upload-header-content-length']), bytes: 0, pieces: 0, looks: 0, gone: false };
      google.films.push(film); res.writeHead(200, { 'x-goog-upload-url': `http://${req.headers.host}/upload/${film.name}`, 'content-type': 'application/json' }); return res.end('{}');
    }
    const film = google.films.find(row => req.url === `/upload/${row.name}` || req.url === `/v1beta/${row.name}`);
    if (film) {
      const about = () => ({ name: film.name, uri: `https://google.test/${film.name}`, mimeType: film.type, state: film.looks > 1 ? 'ACTIVE' : 'PROCESSING' });
      if (req.method === 'DELETE') { film.gone = true; return answer(200, {}); }
      if (req.method === 'GET') { film.looks += 1; return answer(200, about()); }
      if (Number(req.headers['x-goog-upload-offset']) !== film.bytes) return answer(400, { error: { message: 'Wrong place' } });
      film.bytes += Buffer.concat(chunks).length; film.pieces += 1; const last = req.headers['x-goog-upload-command'] === 'upload, finalize';
      return last === (film.bytes === film.size) ? answer(200, last ? { file: about() } : {}) : answer(400, { error: { message: 'Wrong size' } });
    }
    if (req.method === 'POST' && req.url.endsWith(':generateContent')) {
      const asked = JSON.parse(Buffer.concat(chunks).toString()); google.written.push({ ...asked, model: req.url.split('/').pop().split(':')[0] });
      return answer(200, google.writes ? { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'thinking', thought: true }, { text: JSON.stringify(google.writes) }] } }] } : { promptFeedback: { blockReason: 'OTHER' } });
    }
    answer(404, {});
  });
  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url, 'http://local'), pass = passes.get(url.searchParams.get('access_token'));
    if (!url.pathname.endsWith('.v1beta.GenerativeService.BidiGenerateContentConstrained') || !pass || !pass.left || Date.now() > Date.parse(pass.newSessionExpireTime)) return socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    pass.left -= 1;
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n\r\n`);
    const waiting = new Map();
    const session = {
      setup: pass.bidiGenerateContentSetup, instructions: pass.bidiGenerateContentSetup.systemInstruction.parts[0].text, sent: null, texts: [], audio: 0, loud: 0, open: true,
      send: message => socket.write(frame(2, Buffer.from(JSON.stringify(message)))),
      /** The assistant speaks: its words and its voice, then the end of its turn. */
      speak(text, milliseconds = 400, clear = false) {
        session.send({ serverContent: { outputTranscription: { text } } });
        for (let left = milliseconds; left > 0; left -= 200) session.send({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: `audio/pcm;rate=${RATE}`, data: clear ? vowels(Math.min(200, left), milliseconds - left) : tone(Math.min(200, left)) } }] } } });
        session.send({ serverContent: { generationComplete: true } });
        session.send({ serverContent: { turnComplete: true } });
      },
      hear: text => session.send({ serverContent: { inputTranscription: { text } } }),
      interrupt: () => session.send({ serverContent: { interrupted: true } }),
      /** The assistant does something, and this gives back what it was told. */
      act: (name, args = {}) => new Promise((done, fail) => {
        const id = randomUUID().slice(0, 8), timer = setTimeout(() => fail(new Error(`No answer for ${name}`)), 8000);
        waiting.set(id, response => { clearTimeout(timer); done(response); });
        session.send({ toolCall: { functionCalls: [{ id, name, args }] } });
      }),
      goAway: () => session.send({ goAway: { timeLeft: '5s' } }),
      drop: () => { session.open = false; socket.destroy(); },
    };
    sessions.push(session);
    socket.on('error', () => undefined).on('close', () => { session.open = false; });
    socket.on('data', reader(raw => {
      const message = JSON.parse(raw);
      if (message.setup) { session.sent = message.setup; session.send({ setupComplete: {} }); }
      const audio = message.realtimeInput?.audio;
      if (audio) { const bytes = Buffer.from(audio.data, 'base64'); session.audio += bytes.length; session.type = audio.mimeType; for (let at = 0; at + 1 < bytes.length; at += 2) session.loud = Math.max(session.loud, Math.abs(bytes.readInt16LE(at))); }
      if (message.realtimeInput?.text) session.texts.push(message.realtimeInput.text);
      for (const { id, response, scheduling } of message.toolResponse?.functionResponses ?? []) { waiting.get(id)?.({ ...response, ...(scheduling ? { scheduling } : {}) }); waiting.delete(id); }
    }, () => { session.open = false; socket.end(); }));
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  process.env.SALES_AI_BASE = `http://127.0.0.1:${server.address().port}`;
  return Object.assign(google, { last: () => sessions.at(-1), close: () => new Promise(done => { server.closeAllConnections(); server.close(done); }) });
}
