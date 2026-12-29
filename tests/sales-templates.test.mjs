// The ready templates of the sales folder: every text fits in the server's own fields, the four languages have the same shape,
// and nothing that is still open can reach a customer or the AI assistant.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { agentDefaults, cleanAgent, instructions, shownItem, actAs } from '../functions/sales-desk-agent.js';
import { cleanSettings, deskFrom } from '../functions/sales-desk-settings.js';
import { finishedAgent, isFinished } from '../functions/sales-desk-text.js';

const load = async file => {
  const { outputText } = ts.transpileModule(await readFile(new URL(`../src/pages/ai-sales-agent/${file}.ts`, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
};
const { itemsFrom, itemsOf, blanksOf, scriptFrom, agentFrom, agentBlanks, startOf, withReady, fillPlace, isBlankAgent, spokenOf, BLANK_LETTERS } = await load('templates');
const languages = ['en', 'ar', 'nl', 'de'], all = Object.fromEntries(await Promise.all(languages.map(async language => [language, (await load(`templates/${language}`)).default])));
const longest = (set, texts) => Object.fromEntries([...agentBlanks(texts, set), ...texts.extraBlanks].map(blank => [blank.key, 'م'.repeat(300)]));
const withIds = items => items.map((item, at) => ({ ...item, id: `item-${at}`, ai: true }));
const each = run => languages.forEach(language => all[language].sets.forEach(set => run(set, all[language], `${language} ${set.key}`)));

test('the four languages have the same sets, slides, places to fill in and questions', () => {
  const parts = items => items.map(item => [item.kind, item.look ?? '', item.lines?.length ?? 0, Boolean(item.note), [...JSON.stringify(item).matchAll(/\{(\w+)\}/g)].map(found => found[1]).sort()]);
  const shape = texts => ({ scripts: texts.scripts.map(script => [script.steps.length, script.steps.map(([, text]) => text.includes('{ask}'))]), extras: parts(texts.extras), extraBlanks: texts.extraBlanks.map(blank => [blank.key, blank.letters]), questions: texts.questions.length, rules: texts.rules.length, business: texts.business.length, policies: texts.policies.length, blanks: texts.blanks.map(blank => blank.key), sets: texts.sets.map(set => ({
    key: set.key, blanks: set.blanks.map(blank => blank.key), items: parts(set.items),
    business: set.agent.business.length, policies: set.agent.policies.length, rules: set.agent.rules.length, questions: set.agent.questions.length })) });
  for (const language of languages) assert.deepEqual(shape(all[language]), shape(all.en), language);
  assert.deepEqual([all.en.sets.length, all.en.extras.length, all.en.scripts.length], [14, 13, 4]);
  for (const language of languages) assert.equal(new Set(all[language].sets.map(set => set.ask)).size, 14, language);
});

test('the server accepts every template, empty and with the longest words filled in', () => {
  each((set, texts, name) => {
    for (const values of [{}, longest(set, texts)]) {
      const items = withIds(itemsFrom(texts, set, values, 'https://example.com/pay')), agent = withReady(agentDefaults, null, agentFrom(texts, set, values), { kind: set.key, language: 'en', values: Object.fromEntries(agentBlanks(texts, set).filter(blank => values[blank.key]).map(blank => [blank.key, values[blank.key].slice(0, BLANK_LETTERS)])) });
      const saved = cleanSettings({ items, script: texts.scripts.flatMap((_, at) => scriptFrom(texts, set, at)), agent });
      assert.deepEqual(saved.items.map(({ look, lines }) => [look, lines ?? []]), items.map(({ look, lines }) => [look, lines ?? []]), name);
      assert.deepEqual(saved.items.map(item => [item.title, item.body]), items.map(item => [item.title, item.body]), name); assert.equal(saved.script.length, 20, name); assert.ok(!/\{\w+\}/.test(JSON.stringify(saved.script)), name);
      assert.ok(agent.questions.length >= 11 && ['opening', 'business', 'policies', 'rules'].every(field => agent[field]), name);
      assert.deepEqual(cleanAgent({ ...agent, on: true, name: 'Nour' }).ready, agent.ready, name);
    }
  });
});

test('every place in a template has a field, and every field is used', () => {
  each((set, texts, name) => {
    const used = (...parts) => new Set([...JSON.stringify(parts).matchAll(/\{(\w+)\}/g)].map(found => found[1])), items = used(set.items, set.agent.opening, set.agent.business);
    assert.deepEqual([...items].sort(), set.blanks.map(blank => blank.key).sort(), name);
    assert.deepEqual([...used(set.items, set.agent, texts.business, texts.policies, texts.questions)].sort(), agentBlanks(texts, set).map(blank => blank.key).sort(), name);
    assert.equal(new Set(agentBlanks(texts, set).map(blank => blank.label)).size, agentBlanks(texts, set).length, name);
    const fields = [...agentBlanks(texts, set), ...texts.extraBlanks];
    for (const blank of fields) assert.ok(blank.example.replace('{currency}', 'EGP').length <= (blank.letters ?? BLANK_LETTERS), `${name}: ${blank.example}`);
    assert.equal(new Set(fields.map(blank => blank.key)).size, fields.length, name); assert.equal(new Set(fields.map(blank => blank.label)).size, fields.length, name);
    assert.deepEqual(blanksOf(texts, set, itemsOf(texts, set)).map(blank => blank.key).sort(), [...used(set.items, texts.extras)].sort(), name); assert.ok(texts.extraBlanks.every(blank => used(texts.extras).has(blank.key)), name);
  });
});

test('an open place holds the item back, and the assistant never reads one aloud', () => {
  each((set, texts, name) => {
    const items = withIds(itemsFrom(texts, set, { business: 'Nile' }, '')), start = agentFrom(texts, set, { business: 'Nile' });
    assert.ok(!/[{}]/.test(JSON.stringify(Object.values(start).flat()).replace(/\{"q"|"\}/g, '')), name); assert.ok(start.business.includes('✎') && start.policies.includes('✎'), name);
    assert.ok(start.opening.includes('Nile'), name); assert.ok(!JSON.stringify(spokenOf(start)).includes('✎') && spokenOf(start).questions.length >= 6, name);
    const desk = deskFrom({ name: 'Nile', items, agent: { ...agentDefaults, name: 'Nour', ...start } }), offer = items.find(item => item.kind === 'offer');
    assert.equal(isFinished(offer), false, name);
    const told = instructions(desk, { visitor: {} }, Date.now());
    assert.ok(!told.includes('✎'), name); assert.ok(told.includes(texts.policies[0]) && told.includes(texts.questions[0][1]), name);
    const known = finishedAgent(desk.agent); assert.ok(known.business && known.policies && known.questions.length < start.questions.length, name);
    assert.equal(actAs(desk, 'desk-1', {}, 'show_item', { id: offer.id }).reply.ok, false, name);
    const done = { ...desk, items: withIds(itemsFrom(texts, set, longest(set, texts), 'https://example.com/pay')) };
    assert.equal(actAs(done, 'desk-1', {}, 'show_item', { id: offer.id }).reply.ok, true, name);
    assert.equal(shownItem(done, 'desk-1', done.items[1]).look, set.items[1].look, name);
  });
});

const ready = (kind, language, values) => ({ kind, language, values });
const put = (agent, to) => withReady(agent, agent.ready ? startOf(all[agent.ready.language], agent.ready) : null, to && startOf(all[to.language], to), to);
test('a template never changes what the account wrote itself', () => {
  const start = startOf(all.en, ready('services', 'en', { business: 'Nile' }));
  const own = { ...agentDefaults, on: true, name: 'Nour', speech: 'ar-SA', business: 'We sell tea.', questions: [{ q: 'It is expensive', a: 'Our own answer' }] };
  const next = put(own, ready('services', 'en', { business: 'Nile' }));
  assert.deepEqual([next.on, next.name, next.speech, next.business, next.opening, next.policies], [true, 'Nour', 'ar-SA', 'We sell tea.', start.opening, start.policies]);
  assert.equal(next.questions[0].a, 'Our own answer'); assert.equal(new Set(next.questions.map(row => row.q)).size, next.questions.length);
  const gone = put(next, null);
  assert.deepEqual([gone.business, gone.opening, gone.policies, gone.rules, gone.questions, gone.ready], ['We sell tea.', '', '', '', own.questions, null]);
});

test('a new detail goes into every ready text, and a text that somebody changed keeps its words', () => {
  let agent = put(agentDefaults, ready('services', 'nl', { business: 'Nile' }));
  assert.equal(agent.speech, 'nl'); assert.equal(isBlankAgent(agent), false);
  const count = agent.questions.length;
  agent = { ...agent, policies: `Onze eigen regel.\n${agent.policies}`, rules: '', questions: agent.questions.slice(1) };
  agent = put(agent, ready('services', 'nl', { business: 'Nile', price: '4' })); agent = put(agent, ready('services', 'nl', { business: 'Nile', price: '450 EUR', pay: 'iDEAL' }));
  assert.ok(agent.business.includes('450 EUR'), agent.business); assert.equal(agent.rules, ''); assert.equal(agent.questions.length, count - 1);
  assert.ok(agent.policies.startsWith('Onze eigen regel.') && agent.policies.includes('[✎ Manieren om te betalen]'));
  agent = fillPlace(agent, 'Manieren om te betalen', 'iDEAL');
  assert.ok(agent.policies.includes('Manieren om te betalen: iDEAL.')); assert.ok(agent.questions.some(row => row.a.includes('iDEAL')));
  const other = put(agent, ready('shop', 'de', { business: 'Nile' }));
  assert.equal(other.speech, 'de'); assert.ok(other.policies.startsWith('Onze eigen regel.')); assert.ok(other.rules); assert.ok(!other.business.includes('450 EUR'));
  assert.equal(other.questions.length, startOf(all.de, other.ready).questions.length);
});

test('the server keeps the details, and refuses anything else in their place', () => {
  assert.equal('ready' in cleanAgent(agentDefaults), false); assert.equal(cleanAgent({ ...agentDefaults, ready: null }).ready, null);
  assert.deepEqual(cleanAgent({ ...agentDefaults, ready: ready('shop', 'ar', { price: ' 5 ', business: '' }) }).ready, ready('shop', 'ar', { price: '5' }));
  for (const wrong of ['shop', 0, {}, ready('bank', 'en', {}), ready('shop', 'fr', {}), ready('shop', 'en', []), ready('shop', 'en', { 'a.b': 'x' }), ready('shop', 'en', { price: 'x'.repeat(41) }), ready('shop', 'en', { price: 5 })])
    assert.throws(() => cleanAgent({ ...agentDefaults, ready: wrong }), JSON.stringify(wrong));
});
