// The faces of the AI assistant without a browser: mouth shapes from sound, the 3D people and their files, and what may be saved.
import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { agentDefaults, cleanAgent, shownFace } from '../functions/sales-desk-agent.js';

const source = file => readFile(new URL(`../src/pages/ai-sales-agent/${file}`, import.meta.url), 'utf8');
const load = async (file, change = text => text) => {
  const { outputText } = ts.transpileModule(change(await source(file)), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
};
const { mouthOf, ease, SHUT } = await load('lips.ts');

/** The strength of each tone, for a sound with these peaks. */
const tones = (...peaks) => Array.from({ length: 512 }, (_, at) => Math.min(255, peaks.reduce((sum, [middle, wide, loud]) => sum + loud * Math.exp(-(((at * 46.9 - middle) / wide) ** 2)), 0)));
const strongest = ({ jaw, ...mouth }) => Object.entries(mouth).sort((one, other) => other[1] - one[1])[0][0];

test('each vowel and a hissing sound give their own mouth, and silence shuts it', () => {
  assert.deepEqual(mouthOf(tones(), 46.9), SHUT); assert.deepEqual(mouthOf(tones([500, 300, 8]), 46.9), SHUT, 'a little noise is not speech');
  for (const [mouth, first, second] of [['aa', 780, 1300], ['E', 520, 1900], ['I', 320, 2400], ['U', 330, 760]]) assert.equal(strongest(mouthOf(tones([first, 90, 230], [second, 120, 190]), 46.9)), mouth, mouth);
  assert.equal(strongest(mouthOf(tones([6500, 1500, 200]), 46.9)), 'SS');
  assert.ok(mouthOf(tones([780, 120, 240], [1300, 150, 220]), 46.9).jaw > mouthOf(tones([320, 120, 240], [2400, 150, 220]), 46.9).jaw, 'the jaw drops further for "ah" than for "ee"');
  const loud = mouthOf(tones([780, 120, 240], [1300, 150, 220]), 46.9), quiet = mouthOf(tones([780, 120, 90], [1300, 150, 80]), 46.9); assert.ok(loud.aa > quiet.aa * 1.4, 'louder is wider');
});
test('lips open quickly, close a little slower, and never jump', () => {
  const wide = { ...SHUT, aa: 1 }, opened = ease(SHUT, wide, 1 / 30).aa, closed = 1 - ease(wide, SHUT, 1 / 30).aa; assert.ok(opened > closed && opened < 0.75 && closed > 0.2);
});

test('every 3D person has a small file, a picture, a name in two languages, and the licence is there', async () => {
  const folder = new URL('../src/assets/sales-avatars/', import.meta.url), files = new Set(await readdir(folder));
  const { AVATARS } = await load('avatars.ts', text => text.replace(/import\.meta\.glob(<string>)?\([^;]*\);/g, '({});'));
  assert.equal(AVATARS.length, 31); assert.equal(new Set(AVATARS.map(({ id }) => id)).size, 31); assert.ok(AVATARS.filter(({ woman }) => woman).length >= 12 && AVATARS.filter(({ woman }) => !woman).length >= 12);
  for (const { id, name, arabic } of AVATARS) { assert.ok(name && /[\u0600-\u06ff]/.test(arabic), id); for (const [file, most] of [[`${id}.glb`, 450_000], [`${id}.webp`, 40_000]]) { assert.ok(files.has(file), file); assert.ok((await stat(new URL(file, folder))).size < most, `${file} is too large`); } }
  assert.equal(files.size, 63); assert.match(await readFile(new URL('LICENSE.txt', folder), 'utf8'), /MIT/);
});

test('every realistic person has five small pictures and is known to the server', async () => {
  const folder = new URL('../src/assets/sales-people/', import.meta.url), text = await source('realPeople.ts'), ids = [...text.matchAll(/id: '([a-z]+)'/g)].map(([, id]) => id), known = /PEOPLE = \[([^\]]*)\]/.exec(await readFile(new URL('../functions/sales-desk-agent.js', import.meta.url), 'utf8'))[1].match(/[a-z]+/g);
  assert.deepEqual(ids, ['salma']); assert.deepEqual(known, ids); for (const id of ids) for (const part of ['base', 'open', 'round', 'wide', 'blink']) assert.ok((await stat(new URL(`${id}-${part}.webp`, folder))).size < 80_000, `${id} ${part}`);
});

test('only a complete face can be switched on, and visitors get no more than they need', () => {
  const agent = { ...agentDefaults, on: true, name: 'Noor', business: 'Courses' }, face = row => cleanAgent({ ...agent, face: row }).face, secure = 'https://firebasestorage.googleapis.com/v0/b/x/o/face.webp?alt=media&token=1';
  assert.deepEqual(agentDefaults.face, { on: false, kind: '3d', id: '', url: '' }); assert.deepEqual(face({ on: true, kind: '3d', id: 'noor', url: '' }), { on: true, kind: '3d', id: 'noor', url: '' });
  assert.equal(face(undefined).on, false, 'a page that was open before the faces existed can still save');
  for (const wrong of [{ on: true, kind: '3d', id: '', url: '' }, { on: true, kind: '3d', id: '../x', url: '' }, { on: true, kind: 'photo', id: '', url: '' }, { on: true, kind: 'photo', id: '', url: 'javascript:alert(1)' }, { on: true, kind: 'made', id: 'a', url: '' }, { on: true, kind: 'made', id: 'a', url: '', parts: { base: secure } }, { on: 'yes', kind: '3d', id: 'noor', url: '' }, { on: true, kind: 'film', id: 'noor', url: '' }]) assert.throws(() => face(wrong), JSON.stringify(wrong));
  const parts = Object.fromEntries(['base', 'open', 'round', 'wide', 'blink'].map(part => [part, secure])); assert.deepEqual(shownFace(face({ on: true, kind: 'made', id: 'abc', url: '', parts })), { face: { kind: 'made', id: 'abc', parts } });
  assert.deepEqual(shownFace(face({ on: true, kind: 'made', id: 'salma', url: '' })), { face: { kind: 'made', id: 'salma' } }, 'one of the platform is known by name');
  assert.deepEqual(shownFace(face({ on: false, kind: '3d', id: 'noor', url: '' })), {}); assert.deepEqual(shownFace(face({ on: true, kind: 'photo', id: '', url: secure })), { face: { kind: 'photo', url: secure } });
});

test('text files are read in every way Notepad saves them', async () => {
  const text = await source('KnowledgeBase.tsx'), { lettersOf } = await load('KnowledgeBase.tsx', () => text.slice(text.indexOf('export function lettersOf'), text.indexOf('const wordsIn')));
  const words = 'المهام: Tasks 1\r\nالدفع بالتقسيط', wide = Buffer.from(words, 'utf16le'), swapped = Buffer.from(wide).swap16();
  for (const [name, bytes] of Object.entries({ plain: Buffer.from(words), marked: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(words)]), 'UTF-16 LE': Buffer.concat([Buffer.from([0xff, 0xfe]), wide]), 'UTF-16 BE': Buffer.concat([Buffer.from([0xfe, 0xff]), swapped]) })) assert.equal(lettersOf(new Uint8Array(bytes)).replace(/^\ufeff/, ''), words, name);
  assert.equal(lettersOf(new Uint8Array()), '');
});
