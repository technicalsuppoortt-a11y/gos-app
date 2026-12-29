// The Business Builder plan of Joe Academy inside Launch Brand: read with the ticket, matched and filled in.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { readBusinessPlan, saveBusinessPlan } from '../functions/launch-brand-plan.js';

const root = path.resolve(import.meta.dirname, '../launch-brand/src/modules/brand-engine');
function load(file) {
  if (file.endsWith('.json')) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', source)(id => load(id.startsWith('@/modules/brand-engine/') ? path.join(root, id.slice('@/modules/brand-engine/'.length)) : path.resolve(path.dirname(file), id)), mod, mod.exports);
  return mod.exports;
}
const { parseBusinessPlan, matchSpecialization, planFields, marketingSections, sectionText } = load(path.join(root, 'data/businessPlan.ts'));
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'configuration/discoverySeed.json'), 'utf8'));

const plan = (discovery = {}, brand = {}) => ({
  schema: 1, planId: 'student_1', version: 2, example: false, language: 'en',
  discovery: {
    niche: 'Dental clinics', subNiche: 'Dental clinics that lose enquiries after closing time', subNicheText: '', market: 'SA', marketName: { ar: 'السعودية', en: 'Saudi Arabia' }, salesLanguage: 'ar_en', salesCurrency: 'SAR',
    business: 'Follow-up for dental clinics', audience: 'Clinic owners', problem: 'Late answers', outcome: 'Every enquiry answered', ...discovery,
  },
  brand: {
    name: 'ChairPath', tagline: { main: 'No enquiry lost', second: '' }, description: 'Follow-up service', audience: 'Clinic owners', keywords: ['dental', 'follow-up'],
    colors: { primary: '#0F4C5C', secondary: '#E36414', accent: '#FB8B24' }, fonts: { heading: 'Inter', body: 'Inter' }, ...brand,
  },
  pages: { platform: [{ id: 6, title: { ar: 'ر', en: 'Journey' }, blocks: [] }] },
});

const decode = fields => Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value.stringValue ?? Number(value.integerValue)]));
const stored = (json, extra = {}) => ({ ok: true, status: 200, json: async () => ({ fields: { schema: { integerValue: '1' }, version: { integerValue: '2' }, json: { stringValue: json }, ...extra } }) });
const request = (answer, profile = { businessBuilder: { planId: 'student_1', handedOverVersion: 2 } }) => {
  const calls = [];
  return readBusinessPlan({ base: 'https://source.test/documents', bearer: 'student-token', profile, decode, fetchImpl: async (url, options) => { calls.push([url, options.headers.Authorization]); if (answer instanceof Error) throw answer; return answer; } }).then(result => ({ result, calls }));
};

test('the plan is read with the sign-in of the student, and only after they pressed Continue', async () => {
  const json = JSON.stringify(plan()), { result, calls } = await request(stored(json));
  assert.deepEqual(result, { planId: 'student_1', version: 2, json });
  assert.deepEqual(calls, [['https://source.test/documents/businessPlans/student_1/extras/launchBrand', 'Bearer student-token']]);
  for (const profile of [{}, null, { businessBuilder: { planId: 'student_1' } }, { businessBuilder: { planId: '../users/other', handedOverVersion: 2 } }]) {
    const other = await request(stored(json), profile);
    assert.equal(other.result, null); assert.equal(other.calls.length, 0);
  }
});

test('a plan that cannot be read never stops Launch Brand from opening', async () => {
  const json = JSON.stringify(plan()), warn = console.warn; console.warn = () => {};
  try {
    for (const answer of [new Error('offline'), { ok: false, status: 403 }, stored('{broken'), stored(JSON.stringify({ ...plan(), planId: 'other_1' })), stored(json, { schema: { integerValue: '9' } }), stored(`"${'x'.repeat(720_001)}"`)])
      assert.equal((await request(answer)).result, null);
  } finally { console.warn = warn; }
});

test('the server keeps one copy for each student, and a student without a plan gets none', async () => {
  const saved = [], profileRef = { collection: name => ({ doc: id => ({ set: async value => saved.push([name, id, value]) }) }) };
  assert.equal(await saveBusinessPlan(profileRef, null, 5), false);
  assert.equal(await saveBusinessPlan(profileRef, { planId: 'student_1', version: 2, json: '{}' }, 5), true);
  assert.deepEqual(saved, [['businessPlan', 'current', { planId: 'student_1', version: 2, json: '{}', receivedAt: 5 }]]);
});

test('a saved plan of an unknown format is not used', () => {
  assert.equal(parseBusinessPlan(JSON.stringify(plan())).planId, 'student_1');
  for (const value of [undefined, null, '', '{broken', '{}', JSON.stringify({ ...plan(), schema: 2 }), JSON.stringify({ ...plan(), version: 0 })]) assert.equal(parseBusinessPlan(value), null);
});

test('the closest specialization is found in English and Arabic, and none is chosen when nothing fits', () => {
  const chosen = discovery => { const match = matchSpecialization(plan(discovery), catalog); return match && catalog.subNiches.find(item => item.id === match.subNicheId).nameEn; };
  assert.equal(chosen(), 'Dental Clinics');
  assert.equal(chosen({ niche: 'العيادات', subNiche: 'عيادات الأسنان اللي بتضيع منها رسايل بعد مواعيد العمل' }), 'Dental Clinics');
  assert.equal(chosen({ niche: 'Astronomy', subNiche: 'Planetarium operators' }), null);
  assert.equal(matchSpecialization(plan(), null), null);
});

test('the specialization that the plan names wins, and a word about running a business is no match on its own', () => {
  const chosen = discovery => matchSpecialization(plan(discovery), catalog)?.subNicheId ?? null, laser = { niche: 'Skin clinics', subNiche: 'Laser hair removal centres' };
  assert.equal(chosen(laser), null);
  for (const item of catalog.subNiches) assert.deepEqual(matchSpecialization(plan({ ...laser, specialization: item.id }), catalog), { nicheId: item.nicheId, subNicheId: item.id });
  assert.equal(chosen({ specialization: 'not-in-the-list' }), 'dental-clinics', 'an unknown id falls back to the words of the plan');
  const closed = { ...catalog, subNiches: catalog.subNiches.map(item => (item.id === 'aesthetic-beauty-clinics' ? { ...item, status: 'archived' } : item)) };
  assert.equal(matchSpecialization(plan({ ...laser, specialization: 'aesthetic-beauty-clinics' }), closed), null, 'an archived specialization is never chosen');
  assert.equal(chosen({ niche: 'Nutrition centres', subNiche: 'Weight management centres' }), null);
  assert.equal(chosen({ niche: 'Marketing agencies', subNiche: 'Ad management agencies' }) === 'property-management', false);
  assert.equal(chosen({ niche: 'Property', subNiche: 'Property management companies' }), 'property-management');
});

test('the marketing stage gets the seven marketing parts in their order, and each can be copied as text', () => {
  const section = (id, blocks = []) => ({ id, title: { ar: 'ج', en: `Part ${id}` }, blocks });
  const full = { ...plan(), pages: { platform: [section(6), section(8), section(11)], website: [section(9), section(10)], marketing: [12, 13, 14, 15, 17].map(id => section(id)) } };
  assert.deepEqual(marketingSections(full).map(item => item.id), [12, 15, 13, 10, 11, 14, 17]);
  assert.deepEqual(marketingSections({ ...plan(), pages: {} }), []);
  assert.equal(sectionText(section(12, [
    { type: 'h', text: 'Hooks' }, { type: 'list', ordered: true, items: [{ text: 'One' }, { text: 'Two' }] }, { type: 'facts', items: [{ label: 'Goal', value: '' }] },
    { type: 'table', head: ['Day', 'Topic'], rows: [[{ text: '1' }, { text: 'Leak' }]], marked: -1 }, { type: 'message', label: 'Hello', meta: '', main: 'أهلا', second: 'Hi' },
  ])), 'Hooks\n\n1. One\n2. Two\n\nGoal: –\n\nDay | Topic\n1 | Leak\n\nHello\nأهلا\nHi');
});

test('every field of the workspace is filled from the plan, and what the plan lacks stays as it was', () => {
  const fields = planFields(plan(), catalog);
  assert.deepEqual([fields.name, fields.tagline, fields.description, fields.audience, fields.keywords], ['ChairPath', 'No enquiry lost', 'Follow-up for dental clinics', 'Clinic owners', ['dental', 'follow-up']]);
  assert.deepEqual(fields.coreColors, { primary: '#0F4C5C', secondary: '#E36414', buttonBackground: '#FB8B24' });
  assert.deepEqual([fields.draft.profile.market, fields.draft.profile.language, fields.draft.profile.defaultLanguage, fields.draft.profile.currency, fields.draft.profile.selling], ['SA', 'both', 'en', 'SAR', 'b2b']);
  assert.equal(fields.draft.selection.source, 'manual'); assert.equal(fields.matched, true);

  const before = { ...fields.draft, profile: { ...fields.draft.profile, interests: ['health'] } };
  const poor = planFields(plan({ niche: '', subNiche: 'Planetarium operators', market: 'other', marketName: { ar: 'قطر', en: 'Qatar' }, salesCurrency: null }, { colors: { primary: 'red' }, fonts: { heading: 'Unknown', body: 'Unknown' } }), catalog, before);
  assert.deepEqual([poor.coreColors, poor.typography, poor.matched], [undefined, undefined, false]);
  assert.deepEqual([poor.draft.profile.market, poor.draft.profile.customMarket, poor.draft.profile.currency, poor.draft.profile.interests], ['custom', 'Qatar', 'SAR', ['health']]);
  assert.deepEqual(poor.draft.selection, before.selection);
});

test('step 1 marks the interest that belongs to the specialization, and keeps the ones the student chose', () => {
  const interests = JSON.parse(fs.readFileSync(path.join(root, 'configuration/discoveryQuestionnaire.json'), 'utf8')).interests.map(item => item.id);
  const filled = (specialization, before) => planFields(plan({ specialization }), catalog, before).draft;
  for (const item of catalog.subNiches) { const [interest, ...more] = filled(item.id).profile.interests; assert.ok(interests.includes(interest) && !more.length, item.id); }
  const first = filled('dental-clinics'), own = { ...first, profile: { ...first.profile, interests: ['health', 'travel'] } };
  assert.deepEqual([first.profile.interests, filled('aesthetic-beauty-clinics', first).profile.interests, filled('career-coaching', own).profile.interests], [['health'], ['beauty'], ['health', 'travel']]);
});

test('the publishing script copies every file that phoenix.js needs', () => {
  const repo = path.resolve(import.meta.dirname, '..'), copied = fs.readFileSync(path.join(repo, 'scripts/deploy-launch-brand.mjs'), 'utf8').match(/for \(const name of (\[.+?\])\)/)[1];
  const names = JSON.parse(copied.replaceAll("'", '"'));
  for (const name of names.filter(item => item.endsWith('.js'))) for (const [, needed] of fs.readFileSync(path.join(repo, 'functions', name), 'utf8').matchAll(/from '\.\/([^']+)'/g)) assert.ok(names.includes(needed), `${name} needs ${needed}`);
});
