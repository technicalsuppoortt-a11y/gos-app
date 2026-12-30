// Who is on the pages now, the quiet button "Someone is free now", and a chat between two people who write different languages, in real Chrome windows.
import assert from 'node:assert/strict';
import { db, eventually, person, start, startDashboard, step, switchTool, total } from './sales-desk-fixture.mjs';
import { fakeOpenAi, OPENAI_KEY } from './sales-agent-openai.mjs';
import { forgetVoice } from '../functions/sales-desk-voice.js';
import { appStylesLater } from './app-styles.mjs';

const openai = await fakeOpenAi(), kept = ['salesDeskAdmins/platform', 'salesDeskAdmins/openai', 'salesDeskAdmins/google'], before = await Promise.all(kept.map(async path => [path, (await db.doc(path).get()).data()]));
await db.doc('salesDeskAdmins/platform').set({ translations: true }, { merge: true }); await db.doc('salesDeskAdmins/openai').set({ key: OPENAI_KEY, ending: OPENAI_KEY.slice(-4) }); await db.doc('salesDeskAdmins/google').delete(); forgetVoice();
await switchTool();
const omar = await person('Omar'), sara = await person('Sara', { scope: omar.tenantId }), desk = db.doc(`salesDesks/${omar.tenantId}`), slug = `~${omar.tenantId}`;
await omar.ask('join', { name: 'Omar' }); await omar.ask('saveRep', { uid: omar.uid, receiving: false }); await sara.ask('join', { name: 'Sara' });
const office = await startDashboard('sales-visitors-desk-test', { people: { omar, sara }, owner: omar }), dashboard = '/dashboard/ai-sales-agent';

const styles = { backgroundColor: '#fff', padding: '24', textAlign: 'Left', typography: '', customCss: '', visibility: 'Visible', animation: 'None' };
const text = title => ({ id: 'h', type: 'Heading', content: { title, headingTag: 'H1' }, styles }), form = { id: 'ask', type: 'Form', content: { title: 'Ask for a price', customFields: JSON.stringify([{ id: 'full', label: 'Full name', type: 'text', required: true }]), button: 'Send', formLayout: '' }, styles };
const asset = { id: 'landing', kind: 'funnel', name: 'Spring offer', image: '', settings: { color: '#6544e8', navigation: '' }, document: { theme: { font: 'Manrope' }, funnel: { pagesFlow: ['home', 'pay'], status: 'Published' }, steps: [], pages: [
  { id: 'home', name: 'Prices', path: '/start', showHeader: false, showFooter: false, sections: [text('Websites from 1,500 EGP'), form] },
  { id: 'pay', name: 'Last step', path: '/last', stepType: 'Checkout', showHeader: false, showFooter: false, sections: [text('Pay here')] },
] } };
const site = await start('sales-visitors-test', `
import React from 'react'; import { createRoot } from 'react-dom/client'; import { Provider } from 'react-redux'; import { configureStore } from '@reduxjs/toolkit';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
if (location.pathname.startsWith('/plain-site')) {
  document.title = 'Shoes and more'; document.body.innerHTML = '<h1 style="font:700 30px system-ui;padding:24px">Another website</h1><input aria-label="Search" style="margin:24px">';
  const script = document.createElement('script'); script.src = '/live-button.js'; Object.assign(script.dataset, { desk: '${slug}', server: location.origin + '/' }); document.body.append(script);
} else {
  const { i18nReady } = await import('/src/i18n/i18n.ts'); ${appStylesLater} const { PublishedPage } = await import('/src/pages/PublishedPage.tsx'); const { LivePage } = await import('/src/pages/ai-sales-agent/LivePage.tsx');
  await i18nReady; const h = React.createElement, asset = ${JSON.stringify(asset)}, page = asset.document.pages.find(row => row.path === location.pathname), lang = new URLSearchParams(location.search).get('lang') || 'en';
  const store = configureStore({ reducer: (state = { auth: { user: null, tenant: null }, ui: { language: lang } }) => state });
  createRoot(document.getElementById('root')).render(h(Provider, { store }, h(BrowserRouter, null, h(Routes, null, h(Route, { path: '/live/:slug', element: h(LivePage) }), h(Route, { path: '*', element: page
    ? h(PublishedPage, { asset, pageId: page.id, language: lang, capture: { tenantId: '${omar.tenantId}', captureToken: '${'a'.repeat(43)}', endpoint: location.origin + '/captureAssetLead' }, analytics: null }) : h('p', null, 'Other page') })))));
}`);
/** A visitor on a page, with the server at its own address and a clock the test can move. */
async function visit(path, { init, ...options } = {}) {
  const page = await site.open('/nothing', { phone: true, ...options }), told = [], busy = new Set();
  page.on('request', request => { if (new URL(request.url()).pathname === '/publicSalesCall') { told.push(request.postDataJSON().data); busy.add(request); } });
  for (const over of ['requestfinished', 'requestfailed']) page.on(over, request => busy.delete(request));
  await page.clock.install(); if (init) await page.addInitScript(init);
  await page.goto(site.origin + path);
  const said = (more, title) => eventually(() => told.find(data => data.operation === 'here' && Object.entries(more).every(([name, value]) => data[name] === value)), title);
  return Object.assign(page, { told, said, wait: async ms => { await page.locator('h1').first().waitFor(); await new Promise(done => setTimeout(done, 100)); for (let left = ms; left > 0; left -= 5000) { await page.clock.runFor(Math.min(left, 5000)); await new Promise(done => setTimeout(done, 40)); await eventually(() => !busy.size, 'an answer'); await new Promise(done => setTimeout(done, 20)); } } });
}
const on = (status = 'available') => desk.collection('reps').doc(sara.uid).set({ status, lastSeen: new Date(), wrapUp: '' }, { merge: true });
const rows = async () => (await desk.collection('visitors').get()).docs.map(row => row.data());
const count = async name => (await desk.collection('days').get()).docs.reduce((sum, row) => sum + (row.data()[name] ?? 0), 0);
const quiet = (page, words = 'Someone is free now') => page.getByRole('complementary', { name: words });
const narrow = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

try {
  let boss, rep;
  await step('with both switches off a page asks once and then keeps silent', async () => {
    await on(); const page = await visit('/start'); await page.getByRole('heading', { name: 'Websites from 1,500 EGP' }).waitFor(); await page.wait(3000); await page.said({ slug }, 'the question');
    await page.wait(120_000); assert.equal(page.told.length, 1); assert.equal(await quiet(page).count(), 0); assert.equal((await rows()).length, 0);
    await page.reload(); await page.wait(60_000); assert.equal(page.told.length, 1, 'the next page of this visit does not ask again'); await page.close();
  });
  await step('a manager switches both on, for the pages they choose', async () => {
    boss = await office.open(`${dashboard}?as=omar&tab=settings&part=visitors`); rep = await office.open(`${dashboard}?as=sara`); assert.equal(await rep.getByText('On your pages now').count(), 0);
    await boss.getByRole('switch', { name: 'Show who is on your pages now' }).click(); await boss.getByRole('switch', { name: 'Quiet button "Someone is free now"' }).click();
    await boss.getByLabel('Only on these pages, one address on each line').fill('/start\n\n/plain-site '); await boss.getByRole('heading', { name: 'Visitors on your pages' }).scrollIntoViewIfNeeded(); await office.shot(boss, 'f1-settings-en');
    await boss.getByRole('button', { name: 'Save settings' }).click(); await boss.getByText('Saved', { exact: true }).waitFor();
    const { visitors, nudge } = (await desk.get()).data(); assert.deepEqual([visitors, nudge], [{ on: true }, { on: true, pages: ['/start', '/plain-site'] }]);
    await rep.getByRole('heading', { name: 'On your pages now' }).waitFor(); await rep.getByText('Nobody at this moment').waitFor();
  });
  await step('the team sees which page is open, and it goes away when the page is closed', async () => {
    const page = await visit('/start?email=mona@example.com'), other = await visit('/last'); await page.wait(3000); await other.wait(3000);
    await rep.getByText('People looking now: 2').waitFor(); await rep.locator('.sdk-here').scrollIntoViewIfNeeded(); await office.shot(rep, 'f2-visitors-card-en'); await rep.getByRole('button', { name: 'Show the pages' }).click(); const host = new URL(site.origin).host; await rep.getByText(`${host}/start`, { exact: true }).waitFor(); await rep.getByText('Prices', { exact: true }).waitFor(); await rep.getByText('Last step', { exact: true }).waitFor();
    assert.equal((await rep.locator('.sdk-here').innerText()).includes('mona'), false); await office.shot(rep, 'f2-visitors-en'); await rep.getByRole('dialog', { name: 'On your pages now' }).getByRole('button', { name: 'Close' }).click();
    await other.goto('about:blank'); await rep.getByText('People looking now: 1').waitFor(); await other.close();
    await page.goto('about:blank'); await rep.getByText('Nobody at this moment').waitFor(); await page.close();
  });
  await step('after half a minute the button comes, once a visit, and never while they type or pay', async () => {
    const page = await visit('/start'); await page.wait(25_000); assert.equal(await quiet(page).count(), 0, 'not in the first half minute');
    await page.locator('[name=full]').click(); await page.wait(30_000); assert.equal(await quiet(page).count(), 0, 'not while they fill in the form');
    await page.locator('[name=full]').blur(); await page.wait(10_000); await quiet(page).waitFor(); await page.said({ did: 'shown' }, 'the count'); assert.ok(await narrow(page)); await site.shot(page, 'f3-quiet-en');
    const link = new URL(await quiet(page).getByRole('link', { name: 'Talk to us' }).getAttribute('href')); assert.equal(decodeURIComponent(link.pathname), `/live/${slug}`); assert.equal(link.searchParams.get('title'), 'Prices');
    await quiet(page).getByRole('button', { name: 'Close' }).click(); assert.equal(await quiet(page).count(), 0); await page.said({ did: 'closed' }, 'the count'); await page.wait(90_000); assert.equal(await quiet(page).count(), 0);
    await page.goto(`${site.origin}/start`); await page.wait(60_000); assert.equal(await quiet(page).count(), 0, 'not again in this visit'); await page.close();
    const paying = await visit('/last'); await paying.wait(90_000); assert.equal(await quiet(paying).count(), 0); assert.equal(paying.told.some(data => data.ask), false); await paying.close();
  });
  await step('nobody free: no button. Free later: it comes. Free no more: it goes', async () => {
    await on('break'); const page = await visit('/start'); await page.wait(40_000); await page.said({ ask: true }, 'the question'); assert.equal(await quiet(page).count(), 0);
    await on(); await page.wait(50_000); await quiet(page).waitFor(); await on('break'); await page.wait(50_000); await quiet(page).waitFor({ state: 'detached' }); await page.close(); await on();
  });
  await step('pressing it opens the call page, and the numbers are on the Results page', async () => {
    const page = await visit('/start'); await page.wait(35_000); await quiet(page).getByRole('link', { name: 'Talk to us' }).click(); await page.waitForURL('**/live/**'); await eventually(async () => await count('nudge_pressed') === 1, 'the press'); await page.close();
    assert.deepEqual([await count('nudge_shown'), await count('nudge_closed')], [3, 1]);
    const results = await office.open(`${dashboard}?as=omar&tab=results`); await results.getByText('Quiet button: shown 3 times, pressed 1 (33%), closed 1.').waitFor(); await office.shot(results, 'f4-results-en'); await results.close();
  });
  await step('the same button on another website, with the copied code', async () => {
    const page = await visit('/plain-site', { phone: false }), bubble = page.getByRole('link', { name: 'Someone is free now' }); await page.getByRole('link', { name: 'Talk to us now' }).waitFor(); await page.wait(3000);
    const list = rep.getByRole('button', { name: 'Show the pages' }); if (await list.isVisible()) await list.click(); await rep.getByText('Shoes and more').waitFor(); await rep.keyboard.press('Escape'); await page.getByLabel('Search').click(); await page.wait(35_000); assert.equal(await bubble.count(), 0); await page.getByLabel('Search').blur(); await page.wait(10_000); await bubble.waitFor();
    const [low, high] = [await page.getByRole('link', { name: 'Talk to us now' }).boundingBox(), await bubble.boundingBox()]; assert.ok(high.y + high.height <= low.y, 'they do not cover each other'); await site.shot(page, 'f5-other-website');
    await page.getByRole('button', { name: 'Close' }).click(); assert.equal(await bubble.count(), 0); await page.said({ did: 'closed' }, 'the count'); await page.close();
    const phone = await visit('/plain-site'); await phone.wait(35_000); await phone.getByRole('link', { name: 'Someone is free now' }).waitFor(); assert.ok(await narrow(phone)); await phone.close();
  });
  await step('someone whose browser asks not to be followed stays out of the list, and still gets the button', async () => {
    const page = await visit('/start', { init: () => Object.defineProperty(Navigator.prototype, 'doNotTrack', { get: () => '1' }) }); await page.wait(3000); const first = await page.said({ unseen: true }, 'the question'); assert.equal('title' in first, false);
    assert.equal((await rows()).filter(row => row.title === 'Prices').length, 0); await page.wait(35_000); await quiet(page).waitFor(); await page.close();
  });
  await step('Arabic, Dutch and German', async () => {
    for (const [lang, words, talk] of [['ar', 'يوجد شخص متاح الآن', 'تحدث معنا'], ['nl', 'Er is nu iemand vrij', 'Praat met ons'], ['de', 'Gerade ist jemand frei', 'Sprich mit uns']]) {
      const page = await visit(`/start?lang=${lang}`); await page.wait(35_000); await quiet(page, words).getByRole('link', { name: talk }).waitFor(); assert.ok(await narrow(page)); await site.shot(page, `f6-quiet-${lang}`); await page.close();
    }
  });

  // ── The chat in two languages ─────────────────────────────────────────
  /** Chrome's own translator, as it is on a computer. `ready`: what it says about a pair. */
  const chrome = ready => `window.asked = []; window.Translator = { availability: async pair => { window.asked.push(pair); return ${JSON.stringify(ready)}; }, create: async ({ sourceLanguage, targetLanguage, monitor }) => {
    window.made = (window.made ?? 0) + 1; const listeners = []; monitor?.({ addEventListener: (type, listen) => listeners.push(listen) });
    if (${JSON.stringify(ready)} !== 'available') for (const loaded of [0.4, 1]) { await new Promise(done => setTimeout(done, 350)); listeners.forEach(listen => listen({ loaded })); }
    const words = { 'بكام الموقع لو 5 صفحات؟': 'How much is the website with 5 pages?', 'It costs 1,500 EGP for 5 pages': 'تكلفته 1500 جنيه مقابل 5 صفحات', 'I can do it for 1,200 EGP': 'أقدر أعملها بـ 2,100 جنيه' };
    return { translate: async text => words[text] ?? targetLanguage + ': ' + text }; } };`;
  const none = 'Object.defineProperty(window, "Translator", { value: undefined, configurable: true });';
  const call = async (lang, script, options = {}) => {
    await rep.goto(`${office.origin}${dashboard}?as=sara`); await rep.getByRole('radio', { name: 'Available', exact: true }).or(rep.getByText('You are taking calls')).first().waitFor(); if (await rep.getByRole('radio', { name: 'Available', exact: true }).count()) await rep.getByRole('radio', { name: 'Available', exact: true }).click(); await rep.getByText('You are taking calls').waitFor();
    const page = await office.open('/live/nobody-here', { phone: true, ...options }); await page.addInitScript(script); await page.goto(`${office.origin}/live/${encodeURIComponent(slug)}?lang=${lang}`); return page;
  };
  const answer = async page => { await page.locator('.slv-cta').click(); await rep.getByRole('button', { name: 'Answer with camera' }).click(); await office.playing(page, '.slv-remote'); };
  const write = async (page, label, words) => { const box = page.getByRole('textbox', { name: label }); if (!await box.count()) await page.getByRole('button', { name: /^(Chat|المحادثة|Text)$/ }).click(); await box.fill(words); await page.keyboard.press('Enter'); };
  const finish = async page => { await rep.getByRole('button', { name: 'End the call' }).click(); await rep.getByRole('button', { name: 'End call', exact: true }).click(); await rep.getByRole('button', { name: 'Skip' }).click(); await page.close(); };
  let visitor;
  await step('Chrome on a computer translates on the device after one press, the original stays under it', async () => {
    await rep.addInitScript(chrome('downloadable')); visitor = await call('ar', chrome('available'), { phone: false }); await answer(visitor);
    await write(visitor, 'اكتب رسالة', 'بكام الموقع لو 5 صفحات؟'); if (!await rep.getByRole('log').count()) await rep.getByRole('button', { name: /Chat/ }).first().click();
    await rep.getByText('Read this in your language. Your browser translates it on this device.').waitFor(); assert.equal(await rep.evaluate(() => window.made), undefined, 'nothing is fetched before the press');
    await rep.getByRole('button', { name: 'Translate', exact: true }).click(); await rep.getByText(/Getting the language ready/).waitFor(); await rep.getByText('How much is the website with 5 pages?').waitFor(); await rep.getByRole('log').getByText('بكام الموقع لو 5 صفحات؟').waitFor(); await rep.getByText('Translated on this device. Check prices in the original.').waitFor();
    assert.deepEqual(await rep.evaluate(() => window.asked[0]), { sourceLanguage: 'ar', targetLanguage: 'en' });
    await write(rep, 'Write a message', 'It costs 1,500 EGP for 5 pages'); await visitor.getByText('تكلفته 1,500 جنيه مقابل 5 صفحات').waitFor(); await visitor.getByRole('log').getByText('It costs 1,500 EGP for 5 pages').waitFor(); await office.shot(rep, 'f7-chat-device-rep'); await office.shot(visitor, 'f8-chat-device-visitor-ar');
    await write(rep, 'Write a message', 'I can do it for 1,200 EGP'); await visitor.getByText('لم تُترجم لأن رقمًا أو رابطًا قد يتغير.').waitFor(); assert.equal(await visitor.getByText('2,100').count(), 0, 'a changed price is never shown');
    await rep.getByRole('button', { name: 'Original only' }).click(); await rep.getByText('How much is the website with 5 pages?').waitFor({ state: 'detached' }); await rep.getByText('Showing only the original').waitFor(); await rep.getByRole('button', { name: 'Translate', exact: true }).click(); await rep.getByText('How much is the website with 5 pages?').waitFor();
    assert.equal(openai.written.length, 0, 'the platform\'s AI was not asked'); await finish(visitor);
  });
  await step('on a phone the platform\'s AI does it, when both said yes, and the page says so before the call', async () => {
    await boss.goto(`${office.origin}${dashboard}?as=omar&tab=settings&part=chat`); await boss.getByRole('switch', { name: 'Translate on phones and other browsers too' }).click(); await boss.getByRole('heading', { name: 'Chat in two languages' }).scrollIntoViewIfNeeded(); await office.shot(boss, 'f9-settings-translate');
    await boss.getByRole('button', { name: 'Save settings' }).click(); await boss.getByText('Saved', { exact: true }).waitFor(); assert.deepEqual((await desk.get()).data().translate, { on: true });
    openai.writes = asked => ({ text: { 'Wat kost het voor 3 pagina\'s?': 'How much does it cost for 3 pages?', 'It costs 1,500 EUR for 3 pages': 'Het kost 1.500 EUR voor 3 pagina\'s' }[asked.input] ?? 'x' });
    await rep.addInitScript(none); visitor = await call('nl', none); await visitor.getByText(/OpenAI/).first().waitFor(); await office.shot(visitor, 'f10-page-nl'); await answer(visitor);
    await visitor.locator('.slv-controls button[aria-label="Chat"], .slv-controls button').filter({ has: visitor.locator('.lucide-message-circle') }).first().click(); const box = visitor.locator('.slv-chat input'); await box.fill('Wat kost het voor 3 pagina\'s?'); await visitor.keyboard.press('Enter');
    if (!await rep.getByRole('log').count()) await rep.getByRole('button', { name: /Chat/ }).first().click();
    await rep.getByText('Read this in your language. OpenAI translates the messages.').waitFor(); assert.equal(openai.written.length, 0, 'nothing is sent before the press'); await rep.getByRole('button', { name: 'Translate', exact: true }).click();
    await rep.getByText('How much does it cost for 3 pages?').waitFor(); await rep.getByText('Translated by OpenAI. Check prices in the original.').waitFor();
    await write(rep, 'Write a message', 'It costs 1,500 EUR for 3 pages'); await visitor.locator('.slv-translate button').click(); await visitor.getByText('Het kost 1,500 EUR voor 3 pagina\'s').waitFor(); await office.shot(visitor, 'f11-chat-ai-visitor-nl'); await office.shot(rep, 'f12-chat-ai-rep');
    assert.ok(await narrow(visitor)); assert.equal(openai.written.length, 2); await finish(visitor);
  });
  await step('the same language on both sides: nothing is offered', async () => {
    visitor = await call('en', none); await answer(visitor); await write(visitor, 'Write a message', 'Hello, how much is a website with a shop?'); if (!await rep.getByRole('log').count()) await rep.getByRole('button', { name: /Chat/ }).first().click();
    await rep.getByRole('log').getByText('Hello, how much is a website with a shop?').waitFor(); await write(rep, 'Write a message', 'ok'); await new Promise(done => setTimeout(done, 700)); assert.equal(await rep.locator('.slv-translate').count() + await visitor.locator('.slv-translate').count(), 0); await finish(visitor);
  });

  // ── What the AI assistant may show ────────────────────────────────────
  await step('a manager decides for each item whether the AI may show it, and when', async () => {
    await boss.goto(`${office.origin}${dashboard}?as=omar&tab=folder`); await boss.getByRole('button', { name: 'Add a slide' }).click(); const dialog = boss.getByRole('dialog'); await dialog.getByLabel('Name').fill('Our three packages'); const may = dialog.getByRole('checkbox', { name: 'The AI assistant may show this by itself' });
    assert.equal(await may.isChecked(), false, 'a new one is not for the AI until someone says so'); assert.equal(await dialog.getByLabel(/Show it when they ask about/).count(), 0); await dialog.getByRole('button', { name: 'Save' }).click(); await boss.getByText('Not for the AI').waitFor();
    await boss.getByRole('button', { name: 'Edit Our three packages' }).click(); await may.check(); await dialog.getByLabel(/Show it when they ask about/).fill('the price of a website'); const size = await may.boundingBox(); assert.ok(size.width <= 24, `the box is ${size.width} wide`); await office.shot(boss, 'f13-approve-en');
    await dialog.getByRole('button', { name: 'Save' }).click(); await boss.getByText('The AI may show it').waitFor(); const [item] = (await desk.get()).data().items; assert.deepEqual([item.ai, item.when], [true, 'the price of a website']);
  });
  await step('every new screen in four languages, on a phone and in the dark', async () => {
    const crowd = desk.collection('visitors'); for (let at = 0; at < 11; at += 1) await crowd.doc(`made-${at}`).set({ page: `shop.example.com/${['prices', 'courses/excel', 'about'][at % 3]}`, title: ['أسعار تصميم المواقع', 'Excel course', 'Über uns'][at % 3], since: new Date(Date.now() - at * 150_000), seen: new Date(Date.now() + 60_000) });
    for (const [lang, phone, dark] of [['ar', false, false], ['ar', true, true], ['nl', true, false], ['de', true, false], ['de', false, true]]) for (const [tab, target] of [['desk', '.sdk-here'], ['settings', '.sac-card:has(textarea[placeholder="/prices"])'], ['folder', '.sdk-rows']]) {
      const page = await office.open(`${dashboard}?as=omar&lang=${lang}&tab=${tab}&part=visitors`, { phone }); if (dark) await page.evaluate(() => document.documentElement.classList.add('dark'));
      await page.locator(target).first().waitFor(); await page.locator(target).first().scrollIntoViewIfNeeded(); await office.shot(page, `f14-${tab}-${lang}${phone ? '-phone' : ''}${dark ? '-dark' : ''}`);
      assert.ok(await narrow(page), `${tab} ${lang} is wider than the screen`); if (tab === 'desk') { await page.locator('.sdk-here .sac-secondary').click(); await page.locator('[role=dialog] .sdk-rows li').nth(10).waitFor(); await office.shot(page, `f14-pages-${lang}${phone ? '-phone' : ''}${dark ? '-dark' : ''}`); assert.ok(await narrow(page), `the list in ${lang} is wider than the screen`); } await page.close();
    }
  });
  assert.deepEqual([...site.errors, ...office.errors], []);
  console.log(`${total()} passed`);
} catch (error) { process.exitCode = 1; await site.report(error); await office.report(error); } finally {
  for (const [path, data] of before) await (data ? db.doc(path).set(data) : db.doc(path).delete());
  await Promise.all([site.close(), office.close()]); await openai.close?.(); process.exit();
}
