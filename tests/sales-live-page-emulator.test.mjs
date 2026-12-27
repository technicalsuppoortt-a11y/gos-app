// Run with Auth + Firestore emulators only (project demo-gos-user-dashboard). Never points at a live project.
// How the visitor's page looks: what a manager may choose, what a visitor is told, and how two versions of the page are compared.
import assert from 'node:assert/strict';
import { db, functions, person, step, switchTool, total } from './sales-desk-fixture.mjs';

const key = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), byte => byte.toString(16).padStart(2, '0')).join('');
const refused = async (action, reason) => { try { await action; } catch (error) { assert.equal(error.details?.reason ?? error.code, reason, error.message); return; } assert.fail(`expected a refusal: ${reason}`); };
await switchTool();
const omar = await person('Omar'), sara = await person('Sara', { scope: omar.tenantId }), slug = `~${omar.tenantId}`, desk = db.doc(`salesDesks/${omar.tenantId}`);
let address = 0;
const visitor = () => { const me = { device: key(), guest: key(), ip: `10.4.${Math.floor(++address / 200)}.${address % 200}` }; return { ...me, ask: (operation, data = {}) => functions.publicSalesCall.run({ data: { operation, slug, device: me.device, guest: me.guest, ...data }, rawRequest: { ip: me.ip } }) }; };
const lookNow = async () => (await visitor().ask('open', { count: false })).desk.page;
const save = page => omar.ask('saveSettings', { settings: { page } });
const days = async () => (await desk.collection('days').get()).docs[0]?.data() ?? {};
const base = { lively: true, compare: false, explainer: true, phone: true, film: { kind: 'none' } }, own = { kind: 'own', url: 'https://files.example.com/me.mp4', poster: 'https://files.example.com/me.jpg', wide: false, seconds: 8, name: ' Sara, sales ' };
let failed = false;
try {
  await omar.ask('join', { name: 'Omar' }); await sara.ask('join', { name: 'Sara' });
  await step('an account that never chose gets the page with movement, a drawing and both parts', async () => { assert.deepEqual(await lookNow(), { explainer: true, phone: true }); });
  await step('a manager switches parts off, or the movement as a whole', async () => {
    await save({ ...base, explainer: false }); assert.deepEqual(await lookNow(), { explainer: false, phone: true });
    await save({ ...base, lively: false }); assert.equal(await lookNow(), undefined);
  });
  await step('a salesperson cannot change the page', async () => { await refused(sara.ask('saveSettings', { settings: { page: base } }), 'permission-denied'); });
  await step('their own film: address, picture, length and name are checked and shown', async () => {
    await save({ ...base, film: own }); assert.deepEqual((await lookNow()).film, { ...own, name: 'Sara, sales' });
    for (const [bad, reason] of [[{ url: '' }, 'film'], [{ poster: '' }, 'film'], [{ url: 'http://files.example.com/me.mp4' }, 'film'], [{ url: 'javascript:alert(1)' }, 'film'], [{ poster: 'data:text/html,hello' }, 'film'], [{ seconds: 2 }, 'filmSeconds'], [{ seconds: 31 }, 'filmSeconds'], [{ wide: 'yes' }, 'film'], [{ kind: 'other' }, 'film'], [{ name: 'x'.repeat(61) }, 'film']]) await refused(save({ ...base, film: { ...own, ...bad } }), reason);
    assert.equal((await lookNow()).film.url, own.url, 'a refused change leaves the old one');
  });
  await step('the film that comes with the app keeps nothing of an own film', async () => { await save({ ...base, film: { ...own, kind: 'ready' } }); assert.deepEqual((await desk.get()).data().page.film, { kind: 'ready', url: '', poster: '', wide: false, seconds: 0, name: '' }); assert.equal((await lookNow()).film.kind, 'ready'); });
  await step('without a comparison nothing is counted apart', async () => { await save(base); await visitor().ask('open', { count: true }); const counted = await days(); assert.equal(counted.views, 1); assert.equal('views_lively' in counted || 'views_quiet' in counted, false); });
  await step('while they compare, about half get each page, and the same person always the same one', async () => {
    await save({ ...base, compare: true }); let quiet = 0; const people = Array.from({ length: 60 }, visitor);
    for (const one of people) { const looks = [await one.ask('open', { count: true }), await one.ask('open', { count: false })].map(answer => Boolean(answer.desk.page)); assert.equal(looks[0], looks[1]); if (!looks[0]) quiet += 1; }
    assert.ok(quiet >= 14 && quiet <= 46, `${quiet} of 60`); const counted = await days(); assert.deepEqual([counted.views_quiet, counted.views_lively, counted.views], [quiet, 60 - quiet, 61]);
  });
  await step('a press is counted for the page that person saw', async () => {
    await desk.collection('reps').doc(sara.uid).set({ status: 'available', lastSeen: new Date(), wrapUp: '' }, { merge: true });
    const seen = {}; while (!seen.lively || !seen.quiet) { const one = visitor(); seen[(await one.ask('open', { count: false })).desk.page ? 'lively' : 'quiet'] ??= one; }
    await seen.quiet.ask('start'); let counted = await days(); assert.deepEqual([counted.presses_quiet, counted.presses_lively], [1, undefined]);
    await seen.lively.ask('start'); counted = await days(); assert.deepEqual([counted.presses_quiet, counted.presses_lively, counted.presses], [1, 1, 2]);
  });
} catch (error) { failed = true; console.log(`FAIL ${error.stack?.split('\n').slice(0, 5).join('\n')}`); }
console.log(`${total()} checks passed.`); process.exit(failed ? 1 : 0);
