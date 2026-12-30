// "Talk now" after a form: a published page with a real form, the offer that follows it, and a call that already
// knows what they wrote. One customer in the CRM, not two.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { calls, db, eventually, functions, person, start, startDashboard, step, switchTool, Timestamp, total } from './sales-desk-fixture.mjs';
import { captureForms } from '../functions/lead-capture.js';
import { appStyles } from './app-styles.mjs';

await switchTool();
const sara = await person('Sara'), tenant = db.doc(`tenants/${sara.tenantId}`), desk = db.doc(`salesDesks/${sara.tenantId}`), rep = desk.collection('reps').doc(sara.uid);
await sara.ask('join', { name: 'Sara' });
const token = 'a'.repeat(43), styles = { backgroundColor: '#fff', padding: '24', textAlign: 'Left', typography: '', customCss: '', visibility: 'Visible', animation: 'None' };
const fields = [{ id: 'full', label: 'Full name', type: 'text', required: true }, { id: 'tel', label: 'Phone', type: 'tel', required: true }, { id: 'budget', label: 'Monthly budget', type: 'text' }, { id: 'need', label: 'What do you need?', type: 'textarea' }];
const form = (id, more) => ({ id, type: 'Form', content: { title: 'Ask for a price', customFields: JSON.stringify(fields), button: 'Send', successMessage: 'We got it', ...more }, styles });
const asset = { id: 'landing', kind: 'funnel', name: 'Spring offer', image: '', settings: { color: '#6544e8', navigation: '' }, document: { theme: { font: 'Manrope' }, funnel: { pagesFlow: ['home', 'thanks'], status: 'Published' }, steps: [], pages: [
  { id: 'home', name: 'Prices', path: '/start', showHeader: false, showFooter: false, sections: [form('ask', { formLayout: '' })] }, { id: 'next', name: 'Next', path: '/next', sections: [form('go', { formLayout: 'flooring-sheet', nextPage: 'thanks' })] },
  { id: 'thanks', name: 'Thanks', path: '/thanks', sections: [{ id: 'h', type: 'Heading', content: { title: 'See you soon', headingTag: 'H1' }, styles }] },
] } };
await tenant.collection('assets').doc('landing').set({ name: asset.name, kind: 'funnel', document: JSON.parse(JSON.stringify(asset.document)) });
await tenant.collection('hosting').doc('landing').set({ captureTokenHash: createHash('sha256').update(token).digest('hex'), captureForms: captureForms(asset.document) });
const send = async (more = {}) => (await functions.captureAssetLead.run({ data: { tenantId: sara.tenantId, captureToken: token, assetId: 'landing', pageId: 'home', formId: 'ask', requestId: crypto.randomUUID(), name: 'Mona', phone: '01001234567', email: '', message: 'A website', customFields: { full: 'Mona', tel: '01001234567', budget: '5,000', need: 'A website' }, ...more }, rawRequest: { ip: `10.7.${Math.floor(Math.random() * 250)}.9` } })).leadId;
const key = () => Buffer.from(crypto.getRandomValues(new Uint8Array(20))).toString('hex');
const ask = (operation, data = {}) => functions.publicSalesCall.run({ data: { operation, slug: `~${sara.tenantId}`, device: key(), guest: key(), ...data }, rawRequest: { ip: `10.8.${Math.floor(Math.random() * 250)}.7` } });
const on = (status = 'available', ago = 0) => rep.set({ status, lastSeen: Timestamp.fromMillis(Date.now() - ago), wrapUp: '' }, { merge: true });
const leads = async () => (await tenant.collection('leads').get()).docs.map(doc => ({ id: doc.id, ...doc.data() }));
let site, office;
try {
  await step('the form fills the call, and the customer stays one customer', async () => {
    // Somebody with this number is in the CRM already, from last year.
    await tenant.collection('leads').doc('older').set({ name: 'Mona old', phone: '+201001234567', createdAt: '2025-01-01T00:00:00.000Z', activities: [] });
    await on(); await sara.ask('saveSettings', { settings: { contact: 'required' } });
    const lead = await send(), { callId } = await ask('start', { form: lead, visitor: {} }), call = (await desk.collection('calls').doc(callId).get()).data();
    assert.deepEqual([call.visitor.name, call.visitor.phone, call.leadId], ['Mona', '01001234567', lead]);
    assert.deepEqual(call.form, { title: 'Spring offer', answers: [{ label: 'Monthly budget', value: '5,000' }, { label: 'What do you need?', value: 'A website' }] });
    const shared = JSON.stringify((await db.doc(`salesCalls/${callId}`).get()).data()); assert.equal(/Mona|01001234567|website/.test(shared), false);
    await sara.ask('accept', { callId }); await sara.ask('finish', { callId }); await sara.ask('result', { callId, result: { outcome: 'qualified', note: 'Wants a shop' } });
    const all = await leads(); assert.deepEqual(all.map(row => row.id).sort(), [lead, 'older'].sort());
    const mine = all.find(row => row.id === lead); assert.ok(mine.activities.some(row => row.title === 'Sales call: interested') && mine.activities.some(row => row.title === 'Form submitted')); assert.equal(mine.qualificationStatus, 'Qualified');
    assert.deepEqual(all.find(row => row.id === 'older').activities, []);
  });
  await step('an old form, another account\'s form or a made-up one brings nothing along', async () => {
    const old = await send(); await tenant.collection('leads').doc(old).update({ createdAt: new Date(Date.now() - 25 * 3600_000).toISOString() });
    for (const id of [old, 'f'.repeat(32), 'older', '../leads', { a: 1 }]) await assert.rejects(ask('start', { form: id, visitor: {} }), error => error.details.reason === 'contact', String(id));
    const other = await person('Rival'); await other.ask('join', { name: 'Rival' });
    await assert.rejects(functions.publicSalesCall.run({ data: { operation: 'start', slug: `~${sara.tenantId}`, device: key(), guest: key(), visitor: {}, form: createHash('sha256').update('x').digest('hex').slice(0, 32) }, rawRequest: { ip: '10.1.1.1' } }), error => error.details.reason === 'contact');
    await sara.ask('saveSettings', { settings: { contact: 'optional' } });
    const short = await send({ phone: '12', customFields: { full: 'Ali', tel: '12' }, name: 'Ali' }), { callId } = await ask('start', { form: short, visitor: {} }), call = (await desk.collection('calls').doc(callId).get()).data();
    assert.deepEqual([call.visitor.name, call.visitor.phone], ['Ali', ''], 'a number that is too short does not stop the call'); await sara.ask('accept', { callId }); await sara.ask('finish', { callId }); await sara.ask('result', { callId, skip: true });
  });
  site = await start('sales-form-test', `
import React from 'react'; import { createRoot } from 'react-dom/client'; import { Provider } from 'react-redux'; import { configureStore } from '@reduxjs/toolkit';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { i18nReady } from '/src/i18n/i18n.ts'; ${appStyles}
import { PublishedPage } from '/src/pages/PublishedPage.tsx'; import { LivePage } from '/src/pages/ai-sales-agent/LivePage.tsx';
await i18nReady; const h = React.createElement, asset = ${JSON.stringify(asset)}, page = asset.document.pages.find(row => row.path === location.pathname);
const store = configureStore({ reducer: (state = { auth: { user: null, tenant: null }, ui: { language: 'en' } }) => state });
createRoot(document.getElementById('root')).render(h(Provider, { store }, h(BrowserRouter, null, h(Routes, null, h(Route, { path: '/live/:slug', element: h(LivePage) }), h(Route, { path: '*', element: page
  ? h(PublishedPage, { asset, pageId: page.id, language: new URLSearchParams(location.search).get('lang') || 'en', capture: { tenantId: '${sara.tenantId}', captureToken: '${token}', endpoint: '' }, analytics: null }) : h('p', null, 'Other page') }))))); `);
  const fill = async (page, name, phone = '01009998877') => { await page.locator('[name=full]').fill(name); await page.locator('[name=tel]').fill(phone); await page.locator('[name=budget]').fill('9,000'); await page.locator('[name=need]').fill('أريد متجرًا'); await page.getByRole('button', { name: 'Send' }).click(); };
  const offer = page => page.locator('.talk-after');
  await step('nothing changes on a page until the account switches it on', async () => {
    await on(); const page = await site.open('/start'); await fill(page, 'Nobody'); await page.getByText('We got it').waitFor();
    await eventually(async () => calls.some(call => call.operation === 'open'), 'the page asked'); await new Promise(done => setTimeout(done, 400));
    assert.equal(await offer(page).count(), 0); await page.close();
  });
  await step('the switch in Settings, then the offer in the page\'s own language', async () => {
    office = await startDashboard('sales-form-desk-test', { people: { sara }, owner: sara });
    const settings = await office.open('/dashboard/ai-sales-agent?as=sara&tab=settings'); await settings.getByRole('switch', { name: 'Offer a call after a form' }).click(); await settings.getByRole('button', { name: 'Save settings' }).click(); await settings.getByText('Saved', { exact: true }).waitFor(); await settings.close();
    assert.equal((await desk.get()).data().afterForm, true);
    await desk.set({ fallbacks: [{ kind: 'details', on: true }, { kind: 'booking', on: true, slug: 'intro' }, { kind: 'video', on: false, url: '' }] }, { merge: true }); await on();
    for (const [lang, words] of [['ar', 'شكرًا لك. هل تريد التحدث معنا الآن؟'], ['de', 'Danke. Möchtest du jetzt mit uns sprechen?'], ['nl', 'Bedankt. Wil je ons nu spreken?']]) {
      await on(); const page = await site.open(`/start?lang=${lang}`, { phone: true }); await fill(page, 'Zeyad'); await page.getByRole('heading', { name: words }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (lang !== 'nl') await site.shot(page, `c1-after-form-${lang}`); await page.close();
    }
  });
  await step('nobody free: only the calendar. No calendar either: nothing', async () => {
    await on('offline'); let page = await site.open('/start'); await fill(page, 'Late'); await page.getByRole('heading', { name: 'Thank you. Would you like to pick a time to talk?' }).waitFor();
    assert.deepEqual(await offer(page).getByRole('link').allInnerTexts(), ['Pick a time']); assert.ok((await offer(page).getByRole('link').getAttribute('href')).endsWith('/book/intro')); await page.close();
    await desk.set({ fallbacks: [{ kind: 'details', on: true }, { kind: 'booking', on: false, slug: '' }, { kind: 'video', on: false, url: '' }] }, { merge: true }); const before = calls.length;
    page = await site.open('/start'); await fill(page, 'Later'); await eventually(async () => calls.slice(before).some(call => call.operation === 'open'), 'asked'); await new Promise(done => setTimeout(done, 400)); assert.equal(await offer(page).count(), 0); await page.close();
  });
  await step('one press calls, on the next page too, and the salesperson reads the answers first', async () => {
    await on(); const page = await site.open('/next'); await fill(page, 'Huda', '01112223334'); await page.waitForURL('**/thanks'); await page.getByRole('heading', { name: 'See you soon' }).waitFor();
    const seller = await office.open('/dashboard/ai-sales-agent?as=sara'); await seller.getByRole('radio', { name: 'Available', exact: true }).click(); await site.shot(page, 'c2-after-form-next-en');
    const talk = offer(page).getByRole('link', { name: 'Write to us' }), address = await talk.getAttribute('href'); assert.equal(/Huda|0111/.test(decodeURIComponent(address)), false, 'nothing personal in the address');
    await talk.click(); await seller.getByRole('heading', { name: 'Huda' }).waitFor(); assert.equal(/form=|join=/.test(page.url()), false, 'a reload does not call again');
    await seller.getByRole('button', { name: 'Answer with camera' }).click(); const room = seller.getByRole('dialog', { name: 'On a call with Huda' }); await room.getByText('What they wrote in “Spring offer”').waitFor(); await room.getByText('أريد متجرًا').waitFor();
    assert.equal(await room.getByRole('textbox', { name: 'Phone' }).inputValue(), '01112223334'); await office.shot(seller, 'c3-form-in-call-en');
    const same = (await leads()).filter(row => row.phone === '01112223334'); assert.equal(same.length, 1); assert.equal(same[0].name, 'Huda');
    await seller.getByRole('button', { name: 'End the call' }).click(); await seller.getByRole('button', { name: 'End call', exact: true }).click(); await page.getByText('Thank you for talking to Sara').waitFor();
    await sara.ask('result', { callId: (await desk.collection('calls').where('visitor.name', '==', 'Huda').get()).docs[0].id, skip: true }); await on();
    await page.goto(`${site.origin}/thanks`); await page.getByRole('heading', { name: 'See you soon' }).waitFor(); await new Promise(done => setTimeout(done, 500)); assert.equal(await offer(page).count(), 0, 'they already chose');
    await page.goto(`${site.origin}/next`); await fill(page, 'Adel', '01001112233'); await page.waitForURL('**/thanks'); await offer(page).waitFor(); await offer(page).getByRole('button', { name: 'Not now' }).click(); await page.reload(); await page.getByRole('heading', { name: 'See you soon' }).waitFor(); await new Promise(done => setTimeout(done, 500)); assert.equal(await offer(page).count(), 0);
    assert.deepEqual([...site.errors, ...office.errors], []);
  });
  console.log(`${total()} form checks passed`);
} catch (error) { process.exitCode = 1; await site?.report(error); await office?.report(error); } finally { await site?.close(); await office?.close(); }
process.exit();
