// The ready templates in real Chrome windows: choosing one, filling it in, seeing it on the customer's screen, adding it,
// and the same slide on a real visitor's page during a call.
import assert from 'node:assert/strict';
import { FieldValue } from '../functions/node_modules/firebase-admin/lib/esm/firestore/index.js';
import { db, eventually, person, startDashboard, step, switchTool, total } from './sales-desk-fixture.mjs';

await switchTool();
const sara = await person('Sara'), desk = db.doc(`salesDesks/${sara.tenantId}`), saved = async () => (await desk.get()).data();
await desk.collection('state').doc('limits').set({ reps: 5, minutes: 3000 });
const site = await startDashboard('sales-templates-test', { people: { sara }, owner: sara }), { open, shot } = site;
/** The whole page in one picture. */
const tall = async (page, name) => { const { width } = page.viewportSize(); await page.setViewportSize({ width, height: 3000 }); await shot(page, name); await page.setViewportSize({ width, height: 860 }); };
const wide = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

try {
  let page, gallery, seen, caller;
  await step('an empty folder leads to the templates, and the customer\'s screen shows the first slide', async () => {
    page = await open('/dashboard/ai-sales-agent?as=sara&tab=folder');
    await page.getByText('Nothing here yet').waitFor(); await desk.set({ name: 'Nile Studio', language: 'en' }, { merge: true });
    await page.getByRole('button', { name: 'See the templates' }).click();
    gallery = page.getByRole('dialog', { name: 'Ready templates' }); seen = gallery.frameLocator('iframe');
    await gallery.getByRole('radio', { name: 'Services', checked: true }).waitFor();
    await seen.getByText('With Nile Studio.').waitFor();
    assert.equal(await seen.locator('.slv-blank').innerText(), 'Your service');
    assert.equal(await gallery.locator('iframe').evaluate(frame => frame.contentDocument.documentElement.clientWidth > 380 && getComputedStyle(frame.contentDocument.querySelector('.slv-show')).backgroundImage.includes('gradient')), true, 'it wears the real style sheets');
    await shot(page, 't1-first-en');
  });

  await step('what is typed shows at once, on a phone and on a computer', async () => {
    await gallery.getByRole('textbox', { name: 'Your service' }).fill('A new website');
    await seen.getByRole('heading', { name: 'A new website' }).waitFor(); assert.equal(await seen.locator('.slv-blank').count(), 0);
    const width = () => gallery.locator('iframe').evaluate(frame => frame.contentWindow.innerWidth); assert.ok(await width() < 400);
    await gallery.getByRole('button', { name: 'Computer' }).click(); await eventually(async () => await width() > 1200, 'the wide screen');
    const [show, face] = await gallery.locator('iframe').evaluate(frame => ['.slv-panel', '.slv-video'].map(part => frame.contentDocument.querySelector(part).getBoundingClientRect().left)); assert.ok(show < face, 'on a computer the slide stands beside the person');
    await shot(page, 't2-computer-en'); await gallery.getByRole('button', { name: 'Phone' }).click();
  });

  await step('every part can be looked at: designs, offer, script and the AI', async () => {
    const next = gallery.getByRole('button', { name: 'Next' });
    await next.click(); await seen.locator('ol.slv-points li').nth(3).waitFor(); await shot(page, 't3-steps-en');
    await next.click(); await seen.locator('table.slv-compare').waitFor(); assert.equal(await seen.locator('.slv-compare tbody tr').count(), 3); await shot(page, 't4-compare-en');
    await next.click(); await seen.getByText('On this call').waitFor(); assert.deepEqual(await seen.locator('.slv-blank').allInnerTexts(), ['Ready in', 'Price']); assert.equal(await seen.locator('.slv-open').count(), 0, 'no button without a link'); await shot(page, 't5-offer-en');
    await gallery.getByLabel('Payment or booking link').fill('nile.example/pay'); await gallery.getByText('The link must start with https.').waitFor(); assert.ok(await gallery.getByRole('button', { name: 'Add to my sales folder' }).isDisabled());
    await gallery.getByLabel('Payment or booking link').fill('https://nile.example/pay'); await seen.getByText('Order now').waitFor();
    const look = name => gallery.getByRole('button', { name, exact: false }).first().click(), list = gallery.locator('.sdk-gallery-list');
    await list.getByRole('button', { name: /^Someone who has doubts/ }).click(); await gallery.getByText('Only your team sees this').last().waitFor(); await gallery.getByText('Find the real reason').waitFor(); assert.equal(await gallery.locator('iframe').count(), 0); await shot(page, 't6-script-en');
    await look('What the AI starts with'); await seen.locator('.slv-messages p').first().waitFor(); assert.equal(await seen.locator('.slv-messages p').first().innerText(), 'Welcome to Nile Studio. What can we do for you?');
    assert.ok(await next.isDisabled()); assert.equal(await seen.getByText('{').count(), 0); await shot(page, 't6-ai-en');
  });

  await step('slides for any business: their details are asked for only when they are used', async () => {
    const list = gallery.locator('.sdk-gallery-list'), names = await list.getByRole('checkbox').evaluateAll(boxes => boxes.filter(box => box.checked).length);
    assert.equal(names, 6, 'only the own slides, one script and the AI are chosen'); assert.equal(await gallery.getByLabel('What the customer said').count(), 0);
    await list.getByRole('button', { name: /^In numbers/ }).click(); await list.getByText('Only numbers you can prove.').waitFor();
    for (const [name, text] of [['First number', '350'], ['What the first number means', 'projects finished'], ['Second number', '9'], ['What the second number means', 'years of work'], ['Third number', '4'], ['What the third number means', 'languages we speak']]) await gallery.getByRole('textbox', { name, exact: true }).fill(text);
    await seen.locator('.slv-numbers dd', { hasText: '350' }).waitFor(); assert.equal(await seen.locator('.slv-blank').count(), 0); await shot(page, 't6a-numbers-en');
    await list.getByRole('button', { name: /^Choose what fits you/ }).click(); await seen.locator('.slv-prices div').nth(2).waitFor(); await shot(page, 't6b-prices-en');
    await list.getByRole('checkbox', { name: 'Add What a customer says' }).check(); await list.getByRole('button', { name: /^What a customer says/ }).click();
    await gallery.getByLabel('What the customer said').fill('They answered every question I had, even the difficult ones, and nobody pushed me to decide.'); await gallery.getByLabel('Name of the customer').fill('Mona A.'); await gallery.getByLabel('What they bought').fill('A new website');
    await seen.getByText('and nobody pushed me to decide.').waitFor(); await seen.locator('.slv-said b', { hasText: 'Mona A.' }).waitFor(); await shot(page, 't6c-quote-en');
    await gallery.getByRole('button', { name: 'Computer' }).click(); await shot(page, 't6d-quote-wide-en'); await list.getByRole('button', { name: /^In numbers/ }).click(); await seen.locator('.slv-numbers').waitFor(); await shot(page, 't6e-numbers-wide-en'); await list.getByRole('button', { name: /^Choose what fits you/ }).click(); await seen.locator('.slv-prices').waitFor(); await shot(page, 't6f-prices-wide-en'); await gallery.getByRole('button', { name: 'Phone' }).click();
    await list.getByRole('checkbox', { name: 'Add Second call' }).check(); assert.equal(await list.getByRole('checkbox', { name: 'Add First call' }).isChecked(), false, 'one script at a time'); await tall(page, 't6g-list-en');
  });

  await step('it comes into the folder, and what is not finished says so', async () => {
    await gallery.getByRole('checkbox', { name: 'Add What changes for you' }).uncheck();
    await gallery.getByRole('button', { name: 'Add to my sales folder' }).click(); await gallery.waitFor({ state: 'detached' });
    await page.getByText('To finish: 1.').waitFor(); await page.getByText('Fill in first: Price, Ready in').waitFor(); await shot(page, 't7-folder-en');
    const { items, script, agent } = await saved();
    assert.deepEqual(items.map(item => [item.kind, item.look ?? '', item.ai]), [['slide', 'cover', true], ['slide', 'steps', true], ['offer', '', true], ['slide', 'quote', true]]); assert.ok(items[3].body.endsWith('pushed me to decide.')); assert.equal(script[0].title, 'Go back to last time'); assert.ok(!('quote' in agent.ready.values) && !('firstnumber' in agent.ready.values));
    assert.equal(items[1].lines.length, 4); assert.equal(items[2].price, '[✎ Price]'); assert.equal(items[2].url, 'https://nile.example/pay'); assert.equal(script.length, 5);
    assert.deepEqual([agent.on, agent.speech, agent.opening], [false, 'en', 'Welcome to Nile Studio. What can we do for you?']); assert.ok(agent.business.includes('A new website') && agent.policies.includes('[✎ Ways to pay]')); assert.deepEqual([agent.ready.kind, agent.ready.language, agent.ready.values.service], ['services', 'en', 'A new website']);
  });

  await step('the preview of a row and the form with the screen beside it', async () => {
    await page.getByRole('button', { name: 'Preview' }).nth(1).click(); const look = page.getByRole('dialog', { name: 'What the customer sees' });
    await look.frameLocator('iframe').getByRole('heading', { name: 'How we work' }).waitFor(); await shot(page, 't8-preview-en'); await look.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Edit A new website' }).first().click(); const form = page.getByRole('dialog', { name: 'Edit' }), beside = form.frameLocator('iframe');
    await form.getByRole('radio', { name: 'Facts' }).click(); await form.getByRole('button', { name: 'Add a line' }).click(); await form.getByLabel('What it is').fill('Ready in'); await form.getByLabel('Number or fact').fill('3 weeks');
    await beside.locator('.slv-facts dd', { hasText: '3 weeks' }).waitFor(); await shot(page, 't9-form-en');
    await form.getByRole('radio', { name: 'Cover' }).click(); assert.equal(await form.getByLabel('Number or fact').count(), 0); await form.getByRole('button', { name: 'Save', exact: true }).click(); await form.waitFor({ state: 'detached' });
    assert.deepEqual((({ look, lines }) => [look, lines])((await saved()).items[0]), ['cover', []]);
  });

  await step('on a call: an unfinished offer cannot be shown, and the slide looks the same for the visitor', async () => {
    await page.goto(`${site.origin}/dashboard/ai-sales-agent?as=sara`); await page.getByRole('radio', { name: 'Available', exact: true }).click(); await page.getByRole('radio', { name: 'Available', checked: true }).waitFor();
    const visitor = caller = await open(`/live/${(await saved()).slug}?lang=en`, { phone: true }); await visitor.getByRole('button', { name: 'Start a video call' }).click();
    await page.getByRole('button', { name: 'Answer with camera' }).click(); const room = page.getByRole('dialog', { name: /On a call with/ }); await room.getByRole('tab', { name: 'Folder' }).click();
    const offer = room.getByRole('button', { name: /A new website.*Not finished/ }); await offer.waitFor(); assert.ok(await offer.isDisabled());
    await room.getByRole('button', { name: /How we work/ }).click(); await visitor.locator('.slv-points li').nth(3).waitFor(); assert.ok(await wide(visitor)); await shot(visitor, 't10-visitor-steps-en');
    await room.getByRole('button', { name: 'Back', exact: true }).click(); await visitor.locator('.slv-show[data-look=cover]').getByRole('heading', { name: 'A new website' }).waitFor(); await shot(visitor, 't11-visitor-cover-en'); await shot(page, 't12-room-en');
    await visitor.getByRole('button', { name: 'End call' }).click(); await visitor.getByRole('alertdialog').getByRole('button', { name: 'End call' }).click();
  });

  await step('a finished offer loses its warning, and a second template keeps what is already written', async () => {
    // The result of the call is asked for first. That window has its own tests. Both sides of the call are closed: Chrome without a screen sometimes stops drawing beside a finished call, and a click waits for a drawn frame.
    await caller.context().close(); await page.context().close(); await desk.collection('reps').doc(sara.uid).set({ wrapUp: '', status: 'offline' }, { merge: true });
    const other = await open('/dashboard/ai-sales-agent?as=sara&tab=folder'); await other.getByRole('button', { name: 'Edit A new website' }).last().click();
    const form = other.getByRole('dialog', { name: 'Offer' }); await form.getByText('Nobody can show this until then').waitFor(); await form.getByLabel('Price or detail').nth(1).fill('3 weeks'); await form.getByLabel('Total price').fill('1,500 EGP');
    await form.getByRole('button', { name: 'Save', exact: true }).click(); await other.getByText('Offer · 1,500 EGP').waitFor(); assert.equal(await other.getByText('Fill in first').count(), 0);
    const before = await saved(); await other.getByRole('button', { name: 'Ready templates' }).click(); const again = other.getByRole('dialog', { name: 'Ready templates' });
    await again.getByRole('radio', { name: 'Online shop' }).click(); await again.getByText('You already have a script').waitFor(); assert.equal(await again.getByRole('checkbox', { name: 'Add First call' }).isChecked(), false);
    await again.getByRole('button', { name: 'Add to my sales folder' }).click(); await again.waitFor({ state: 'detached' }); const after = await saved();
    assert.equal(after.items.length, before.items.length + 4); assert.deepEqual(after.script, before.script); assert.deepEqual([after.agent.opening, after.agent.business], [before.agent.opening, before.agent.business]); await other.close();
  });

  await step('the AI assistant\'s page: one detail goes into every text, and own words stay', async () => {
    const tab = await open('/dashboard/ai-sales-agent?as=sara&tab=agent'), field = name => tab.getByLabel(name).inputValue();
    await tab.getByRole('radio', { name: 'Services', checked: true }).waitFor(); await tab.getByText('Still missing: Ways to pay').first().waitFor();
    assert.ok((await field('Booking, payment and refunds')).includes('Ways to pay: [✎ Ways to pay].')); await tall(tab, 't14-agent-en');
    await tab.getByRole('textbox', { name: 'Ways to pay' }).fill('Card or wallet'); assert.ok((await field('Booking, payment and refunds')).includes('Ways to pay: Card or wallet.'));
    assert.ok((await tab.locator('.sdk-question textarea').evaluateAll(rows => rows.map(row => row.value).join())).includes('Ways to pay: Card or wallet.'));
    const own = tab.getByLabel('Booking, payment and refunds'); await own.fill(`We never work on Friday.\n${await own.inputValue()}`); await tab.getByRole('textbox', { name: 'Refunds', exact: true }).fill('Within 7 days'); await tab.getByRole('textbox', { name: 'Refunds', exact: true }).blur();
    await eventually(async () => (await own.inputValue()).includes('Refunds: Within 7 days.'), 'the detail in a text that was changed'); assert.ok((await own.inputValue()).startsWith('We never work on Friday.'));
    await tab.getByRole('button', { name: 'Save the AI assistant' }).click(); await tab.getByText('Saved', { exact: true }).waitFor(); const { agent } = await saved();
    assert.equal(agent.ready.values.refund, 'Within 7 days'); assert.ok(agent.policies.includes('Card or wallet') && agent.business.includes('[✎ '));
    await tab.reload(); await tab.getByRole('textbox', { name: 'Ways to pay' }).waitFor(); assert.equal(await tab.getByRole('textbox', { name: 'Ways to pay' }).inputValue(), 'Card or wallet');
    await tab.getByRole('radio', { name: 'Clinic' }).click(); await tab.getByRole('textbox', { name: 'Treatment' }).waitFor(); assert.ok((await field('What it must never say or promise')).includes('no diagnosis')); assert.ok((await field('Booking, payment and refunds')).startsWith('We never work on Friday.'));
    await tab.getByRole('button', { name: 'Remove the ready texts' }).click(); assert.equal(await field('First words'), ''); assert.ok(await field('Booking, payment and refunds')); await tab.close();
  });

  for (const [language, heading, kind, words] of [['en', 'Ready texts for your business', 'Courses', 'What would you like to learn?'], ['ar', 'نصوص جاهزة لنشاطك', 'كورسات', ''], ['nl', 'Kant-en-klare teksten voor je bedrijf', 'Cursussen', ''], ['de', 'Fertige Texte für dein Unternehmen', 'Kurse', '']]) await step(`a new account finds the page filled in, in ${language}`, async () => {
    await desk.set({ language, agent: FieldValue.delete() }, { merge: true }); const tab = await open(`/dashboard/ai-sales-agent?as=sara&tab=agent&lang=${language}`, { phone: language === 'nl' || language === 'de' });
    await tab.getByRole('heading', { name: heading }).waitFor(); await eventually(async () => await tab.locator('.sdk-question').count() >= 11, 'the questions'); await tall(tab, `t15-agent-${language}`);
    await tab.getByRole('radio', { name: kind }).click(); await eventually(async () => (await tab.locator('form textarea').evaluateAll(rows => rows.every(row => row.value.length > 10))), 'no empty field');
    if (words) assert.ok((await tab.getByLabel('First words').inputValue()).includes(words)); assert.ok(await wide(tab), 'nothing sticks out'); assert.equal((await saved()).agent, undefined, 'nothing is saved by itself'); await tab.close();
  });

  for (const [language, title, name] of [['ar', 'قوالب جاهزة', 'كورسات'], ['nl', 'Kant-en-klare sjablonen', 'Cursussen'], ['de', 'Fertige Vorlagen', 'Kurse']]) await step(`the window in ${language}, on a phone too`, async () => {
    await desk.set({ language }, { merge: true }); const small = await open(`/dashboard/ai-sales-agent?as=sara&tab=folder&lang=${language}`, { phone: language !== 'ar' });
    await small.getByRole('button', { name: title }).click(); const box = small.getByRole('dialog', { name: title }); await box.getByRole('radio', { name }).click(); await box.frameLocator('iframe').locator('.slv-show h2').waitFor();
    assert.equal(await box.locator('iframe').evaluate(frame => frame.contentDocument.documentElement.dir), language === 'ar' ? 'rtl' : 'ltr'); assert.ok(await wide(small), 'nothing sticks out');
    assert.ok(await box.locator('form').evaluate(form => form.scrollWidth <= form.clientWidth + 1), 'nothing sticks out of the window'); await shot(small, `t13-${language}`); await small.close();
  });
  assert.deepEqual(site.errors, []);
  console.log(`\n${total()} checks passed.`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally { await site.close(); process.exit(); }
