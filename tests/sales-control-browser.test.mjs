// The two control pages of the AI Sales Agent in a real browser: the super admin's and a White Label admin's.
import assert from 'node:assert/strict';
import { fakeGoogle, KEY } from './sales-agent-google.mjs';
import { fakeOpenAi, OPENAI_KEY } from './sales-agent-openai.mjs';
import { appStyles } from './app-styles.mjs';
const google = await fakeGoogle(), openai = await fakeOpenAi();
const { db, eventually, functions, person, run, start, step, total } = await import('./sales-desk-fixture.mjs');

const kept = ['settings/platformTools', 'salesDeskAdmins/platform', 'salesDeskAdmins/google', 'salesDeskAdmins/openai', 'communicationRates/sales_call', 'communicationRates/sales_call_ai'], before = await Promise.all(kept.map(async path => [path, (await db.doc(path).get()).data()]));
await Promise.all(kept.map(path => db.doc(path).delete()));
const boss = await person('Boss', { profile: { role: 'SUPER_ADMIN' } }), north = await person('North', { profile: { role: 'ADMIN', name: `North Media ${run}` } }), south = await person('South', { profile: { role: 'ADMIN', name: `South Studio ${run}` } });
const cairo = await person('Cairo', { profile: { supportParentId: north.uid, name: 'Cairo Dental' } }), giza = await person('Giza', { profile: { supportParentId: north.uid, name: 'Giza Fitness' } });
const people = Object.fromEntries(Object.entries({ boss, north, south }).map(([key, row]) => [key, row.email]));

const site = await start('sales-control-test', `
import React from 'react'; import { createRoot } from 'react-dom/client'; import { BrowserRouter } from 'react-router-dom';
import i18n, { i18nReady } from '/src/i18n/i18n.ts'; ${appStyles}
import { signIn } from '/src/backend/firebase.ts'; import { ControlPage } from '/src/pages/ai-sales-agent/ControlPage.tsx';
await i18nReady;
const search = new URLSearchParams(location.search), who = search.get('as'), lang = search.get('lang') || 'en';
await i18n.changeLanguage(lang); document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
if (search.get('dark')) document.documentElement.classList.add('dark');
await signIn(${JSON.stringify(people)}[who]);
createRoot(document.getElementById('root')).render(React.createElement(BrowserRouter, null, React.createElement('div', { style: { minHeight: '100vh', background: search.get('dark') ? '#0E0D22' : '#F8F7FC' } }, React.createElement(ControlPage, { scope: who === 'boss' ? 'platform' : 'admin' }))));
`);
const { open, shot } = site;
const works = account => account.ask('join').then(() => true, () => false);
const wide = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

try {
  const platform = await open('/super?as=boss');
  await step('the super admin turns it on for one admin first', async () => {
    await platform.getByRole('heading', { name: 'Off for everyone' }).waitFor();
    // Choosing first means nobody gets it by accident.
    await platform.getByRole('radio', { name: 'Only accounts I choose' }).click();
    await platform.getByRole('radio', { name: 'Only accounts I choose', checked: true }).waitFor();
    await platform.getByRole('heading', { name: 'Off for everyone' }).waitFor();
    await platform.getByRole('switch', { name: 'Turn on AI Sales Agent' }).click();
    await platform.getByRole('heading', { name: 'On for the accounts you choose' }).waitFor();
    const find = platform.getByRole('searchbox'); if (await find.count()) await find.fill(run);
    await platform.getByRole('switch', { name: `AI Sales Agent for North Media ${run}` }).click();
    await platform.getByRole('switch', { name: `AI Sales Agent for North Media ${run}`, checked: true }).waitFor();
    assert.equal(await platform.getByRole('switch', { name: `AI Sales Agent for South Studio ${run}` }).getAttribute('aria-checked'), 'false');
  });
  const admin = await open('/admin?as=north');
  await step('that admin turns it on for their accounts, and leaves one out', async () => {
    const other = await open('/admin?as=south'); await other.getByText('The platform has not turned this tool on for you yet.').waitFor(); await other.close();
    await admin.getByRole('heading', { name: 'Off for everyone' }).waitFor(); assert.equal(await works(cairo), false);
    assert.equal(await admin.getByLabel('Longest call, in minutes').count(), 0, 'platform settings are not shown to an admin');
    await admin.getByRole('switch', { name: 'Turn on AI Sales Agent' }).click(); await admin.getByRole('heading', { name: 'On for everyone' }).waitFor();
    assert.deepEqual([await works(cairo), await works(giza)], [true, true]);
    await admin.getByRole('switch', { name: 'AI Sales Agent for Giza Fitness' }).click(); await admin.getByRole('switch', { name: 'AI Sales Agent for Giza Fitness', checked: false }).waitFor();
    assert.deepEqual([await works(cairo), await works(giza)], [true, false]);
  });
  await step('limits save when leaving the box, and a wrong number goes back', async () => {
    const minutes = admin.getByLabel('Minutes a month for Cairo Dental'), people = admin.getByLabel('Salespeople for Cairo Dental');
    await minutes.fill('3000'); await minutes.press('Enter'); await admin.getByText('Saved').waitFor();
    await people.fill('5'); await people.blur(); await eventually(async () => (await db.doc(`salesDesks/${cairo.tenantId}/state/limits`).get()).data()?.reps === 5, 'the limit is saved');
    assert.deepEqual(await db.doc(`salesDesks/${cairo.tenantId}/state/limits`).get().then(doc => [doc.data().reps, doc.data().minutes]), [5, 3000]);
    await people.fill('0'); await people.blur(); assert.equal(await people.evaluate(input => input.validity.rangeUnderflow), true); await people.press('Escape'); assert.equal(await people.inputValue(), '5');
    await minutes.fill(''); await minutes.blur(); await eventually(async () => (await db.doc(`salesDesks/${cairo.tenantId}/state/limits`).get()).data()?.minutes === null, 'an empty box removes the limit');
    await minutes.fill('3000'); await minutes.blur(); await eventually(async () => (await db.doc(`salesDesks/${cairo.tenantId}/state/limits`).get()).data()?.minutes === 3000, 'the limit is back');
    await platform.getByLabel('Longest call, in minutes').fill('60'); await platform.getByLabel('Price of a minute, in EUR').click(); await eventually(async () => (await db.doc('salesDeskAdmins/platform').get()).data()?.longestCall === 60, 'longest call');
    await platform.getByLabel('Price of a minute, in EUR').fill('0.05'); await platform.getByLabel('Price of a minute, in EUR').press('Enter'); await platform.getByText("Each started minute is taken from the account's Communication Wallet.", { exact: false }).waitFor();
    assert.equal((await db.doc('communicationRates/sales_call').get()).data().customer_charge, 0.05);
  });
  await step('the super admin decides whether accounts may record video and learn from films', async () => {
    for (const [name, field] of [['Accounts may record calls with video', 'video'], ['Let the AI assistant learn from films', 'films']]) {
      const button = platform.getByRole('switch', { name }), saved = async () => (await db.doc('salesDeskAdmins/platform').get()).data()?.[field]; assert.equal(await button.getAttribute('aria-checked'), 'true', 'on at first');
      await button.click(); await eventually(async () => await saved() === false, `${name} is off`); await platform.getByRole('switch', { name, checked: false }).waitFor(); await button.scrollIntoViewIfNeeded(); await shot(platform, `e8-${field}`);
      await button.click(); await eventually(async () => await saved() === true, `${name} is on`); assert.equal(await admin.getByRole('switch', { name }).count(), 0, 'an admin does not decide this');
    }
  });
  await step('the super admin turns on the AI voice with a Google key, which is checked and never shown again', async () => {
    const card = platform.locator('.sdk-ai'); await card.getByText('Needs a key').waitFor(); assert.equal(await platform.getByRole('columnheader', { name: 'AI minutes a month' }).count(), 0);
    const field = card.getByLabel('Google key', { exact: true }), check = card.getByRole('button', { name: 'Check and save' });
    await field.fill('short'); await check.click(); await platform.getByText('This does not look like a key for this voice.', { exact: false }).waitFor();
    await field.fill('a-key-that-google-does-not-know-0000'); await check.click(); await platform.getByText('This key was not accepted.', { exact: false }).waitFor(); assert.equal((await db.doc('salesDeskAdmins/google').get()).exists, false);
    await field.fill(KEY); await check.click(); await card.getByText('Google key ending in 1234').waitFor(); await card.getByText('Ready with Google').waitFor();
    assert.ok(!(await platform.content()).includes(KEY)); assert.equal(await field.count(), 0);
    await card.getByLabel('Price of an AI minute, in EUR').fill('0.1'); await card.getByLabel('Price of an AI minute, in EUR').press('Enter'); await eventually(async () => (await db.doc('communicationRates/sales_call_ai').get()).data()?.customer_charge === 0.1, 'the price of an AI minute');
    await card.getByLabel('AI minutes a month for each account').fill('200'); await card.getByLabel('AI minutes a month for each account').press('Enter'); await eventually(async () => (await db.doc('salesDeskAdmins/platform').get()).data()?.aiMinutes === 200, 'the usual minutes');
    await card.getByLabel('Longest AI call, in minutes').fill('15'); await card.getByLabel('Longest AI call, in minutes').press('Enter'); await eventually(async () => (await db.doc('salesDeskAdmins/platform').get()).data()?.longestAi === 15, 'the longest AI call');
    const tests = platform.locator('.sac-card', { hasText: 'Trying the AI assistant' }), put = async (box, value) => { await box.fill(value); await box.press('Enter'); }, kept = async () => { const { tryMinutes, tryTimes } = (await db.doc('salesDeskAdmins/platform').get()).data(); return `${tryMinutes} ${tryTimes}`; };
    assert.equal(await tests.getByLabel('Longest test, in minutes').inputValue(), '5'); await put(tests.getByLabel('Longest test, in minutes'), '3'); await put(tests.getByLabel('Tests for each account, in total'), '10'); await eventually(async () => await kept() === '3 10', 'the length and number of tests');
    // Nobody has the AI yet. The platform opens it for one admin, and that admin for one account.
    await admin.reload(); await admin.getByText('The platform has not opened the AI for you yet.', { exact: false }).waitFor(); assert.equal(await admin.getByRole('columnheader', { name: 'AI', exact: true }).count(), 0);
    if (await platform.getByRole('searchbox').count()) await platform.getByRole('searchbox').fill(run);
    const forNorth = platform.getByRole('switch', { name: `AI for North Media ${run}`, exact: true }); assert.equal(await forNorth.getAttribute('aria-checked'), 'false'); assert.equal(await platform.getByLabel(`AI minutes a month for North Media ${run}`).count(), 0);
    await forNorth.click(); await eventually(async () => await forNorth.getAttribute('aria-checked') === 'true', 'the AI is open for this admin'); assert.equal(await platform.getByRole('switch', { name: `AI for South Studio ${run}`, exact: true }).getAttribute('aria-checked'), 'false'); await platform.getByLabel(`AI minutes a month for North Media ${run}`).waitFor();
    const forTest = platform.getByLabel(`Minutes for a test for North Media ${run}`); assert.equal(await forTest.getAttribute('placeholder'), 'Usual: 3'); await put(forTest, '2'); await eventually(async () => (await cairo.ask('join')).usage.ai.tryMinutes === 2, 'two minutes for the accounts of this admin'); await tests.scrollIntoViewIfNeeded(); await shot(platform, 'e9-tests'); const times = platform.getByLabel(`Tests in total for North Media ${run}`); assert.equal(await times.getAttribute('placeholder'), 'Usual: 10'); await put(times, '4'); await eventually(async () => (await cairo.ask('join')).usage.ai.tryTimes === 4, 'four tests for the accounts of this admin'); await forTest.scrollIntoViewIfNeeded(); await shot(platform, 'e9-tests-row');
    await admin.reload(); assert.equal(await admin.getByRole('columnheader', { name: 'Minutes for a test' }).count() + await admin.getByRole('columnheader', { name: 'Tests in total' }).count(), 0, 'an admin does not decide this'); await admin.getByText('this many tests in total, not for one day: 4. Longest test, in minutes: 2.', { exact: false }).waitFor(); await admin.getByText('The usual limit is 200 minutes a month.', { exact: false }).waitFor(); assert.equal((await cairo.ask('join')).usage.ai.stop, 'closed');
    const forCairo = admin.getByRole('switch', { name: 'AI for Cairo Dental', exact: true }); assert.equal(await forCairo.getAttribute('aria-checked'), 'false'); await forCairo.click(); await eventually(async () => await forCairo.getAttribute('aria-checked') === 'true', 'the AI is open for this account'); await admin.locator('tr', { hasText: 'Cairo Dental' }).getByText('0 of 4').waitFor(); await forCairo.scrollIntoViewIfNeeded(); await shot(admin, 'e9-admin-sees-tests'); const arabic = await open('/admin?as=north&lang=ar'); await arabic.getByText('0 من 4').waitFor(); await shot(arabic, 'e9-admin-sees-tests-ar'); await arabic.close();
    assert.notEqual((await cairo.ask('join')).usage.ai.stop, 'closed'); assert.equal((await db.doc(`salesDesks/${giza.tenantId}/state/limits`).get()).data()?.ai, undefined, 'the other account stays closed'); await admin.locator('tr', { hasText: 'Giza Fitness' }).getByText('Not open').first().waitFor();
    assert.equal(await admin.locator('.sdk-ai').count(), 0, 'an admin does not see the key or the price');
    const own = admin.getByLabel('AI minutes a month for Cairo Dental'); assert.equal(await own.getAttribute('placeholder'), 'Usual: 200'); await own.fill('0'); await own.press('Enter'); await eventually(async () => (await db.doc(`salesDesks/${cairo.tenantId}/state/limits`).get()).data()?.aiMinutes === 0, 'no AI minutes for this account');
    await card.getByRole('button', { name: 'Remove', exact: true }).click(); await shot(platform, 'e9-remove-key'); await card.getByRole('button', { name: 'Keep it' }).click(); await card.getByText('Google key ending in 1234').waitFor();
  });
  await step('the super admin adds an OpenAI key and changes the voice. Until the key is saved nothing changes, and going back is one press', async () => {
    const card = platform.locator('.sdk-ai'), choice = name => card.getByRole('radio', { name, exact: true }), saved = async () => (await db.doc('salesDeskAdmins/platform').get()).data()?.voice;
    await choice('OpenAI').click(); const field = card.getByLabel('OpenAI key', { exact: true }); await field.waitFor(); await card.getByText('Ready with Google').waitFor(); assert.equal(await saved(), undefined); assert.equal(await card.getByRole('link', { name: 'Get a key from OpenAI' }).getAttribute('href'), 'https://platform.openai.com/api-keys');
    await card.getByText('could read what an account wrote', { exact: false }).waitFor(); await shot(platform, 'f1-openai-key');
    await card.getByRole('button', { name: 'Cancel' }).click(); await card.getByText('Google key ending in 1234').waitFor(); await choice('OpenAI').click();
    await field.fill(KEY); await card.getByRole('button', { name: 'Check and save' }).click(); await platform.getByText('This does not look like a key for this voice.', { exact: false }).waitFor();
    await field.fill(OPENAI_KEY); await card.getByRole('button', { name: 'Check and save' }).click(); await card.getByText('OpenAI key ending in WXYZ').waitFor(); await card.getByText('Ready with OpenAI').waitFor(); assert.equal(await saved(), 'openai'); assert.ok(!(await platform.content()).includes(OPENAI_KEY)); await shot(platform, 'f2-openai-ready');
    await choice('Google').click(); await card.getByText('Ready with Google').waitFor(); assert.equal(await saved(), 'google'); await card.getByText('Google key ending in 1234').waitFor(); assert.equal(await card.getByText('could read what an account wrote', { exact: false }).count(), 0);
    await platform.reload(); await card.getByText('Ready with Google').waitFor(); await choice('OpenAI').click(); await card.getByText('Ready with OpenAI').waitFor();
  });
  await step('both see a call that is live now, without the visitor’s name', async () => {
    await db.doc(`communicationWallets/${cairo.uid}`).set({ id: cairo.uid, currency: 'EUR', balance: 5, held: 0 });
    const { Timestamp } = await import('./sales-desk-fixture.mjs'), key = letter => letter.repeat(40), ask = (operation, data) => functions.publicSalesCall.run({ data: { operation, slug: `~${cairo.tenantId}`, device: key('a'), guest: key('b'), ...data }, rawRequest: { ip: '10.1.1.1' } });
    await db.doc(`salesDesks/${cairo.tenantId}/reps/${cairo.uid}`).update({ status: 'available', lastSeen: Timestamp.now() });
    const { callId } = await ask('start', { visitor: { name: 'Mona Adel' } }); await cairo.ask('accept', { callId });
    await db.doc(`salesDesks/${cairo.tenantId}/months/${new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7)}`).set({ seconds: 75_000 });
    for (const page of [platform, admin]) { await page.reload(); await page.getByText('Cairo Dental with a visitor').first().waitFor(); assert.equal(await page.getByText('Mona Adel').count(), 0); }
    if (await platform.getByRole('searchbox').count()) await platform.getByRole('searchbox').fill(run);
    await shot(platform, 'e1-super-en'); await shot(admin, 'e2-admin-en');
  });
  await step('Arabic, Dutch, German, a phone and the dark theme', async () => {
    for (const [path, options, name] of [['/super?as=boss&lang=ar', {}, 'e3-super-ar'], ['/admin?as=north&lang=ar', { phone: true }, 'e4-admin-phone-ar'], ['/admin?as=north&dark=1', {}, 'e5-admin-dark'], ['/super?as=boss', { phone: true }, 'e6-super-phone'], ['/admin?as=north&lang=de', { phone: true }, 'e7-admin-phone-de'], ['/super?as=boss&lang=nl', {}, 'e8-super-nl']]) {
      const page = await open(path, options); await page.getByRole('table').waitFor(); assert.ok(await wide(page) <= 0, `${name} does not scroll sideways`);
      if (await page.getByRole('searchbox').count()) await page.getByRole('searchbox').fill(run);
      if (path.includes('lang=de')) await page.getByRole('heading', { name: 'Konten' }).waitFor(); if (path.includes('lang=nl')) await page.getByRole('heading', { name: 'Beheerders' }).waitFor();
      await shot(page, name); if (name === 'e4-admin-phone-ar') { await page.getByRole('table').scrollIntoViewIfNeeded(); await page.mouse.wheel(0, 900); await shot(page, `${name}-2`); } await page.close();
    }
  });
  await step('removing the key stops the assistant everywhere', async () => {
    const card = platform.locator('.sdk-ai'); await card.getByRole('button', { name: 'Remove', exact: true }).click(); await card.getByRole('button', { name: 'Remove the key' }).click(); await card.getByText('Needs a key').waitFor();
    assert.ok(!(await db.doc('salesDeskAdmins/openai').get()).data()?.key); assert.ok((await db.doc('salesDeskAdmins/google').get()).data()?.key, 'the other key stays'); await platform.reload(); await platform.getByText('Needs a key').waitFor(); await admin.reload(); await admin.getByRole('table').waitFor(); assert.equal(await admin.getByRole('columnheader', { name: 'AI minutes a month' }).count(), 0);
  });
  await step('turning it off asks first, then closes the page visitors open', async () => {
    await platform.getByRole('switch', { name: 'Turn on AI Sales Agent' }).click();
    await platform.getByRole('button', { name: 'Keep it on' }).click(); assert.equal(await works(cairo), true);
    await platform.getByRole('switch', { name: 'Turn on AI Sales Agent' }).click(); await platform.getByRole('button', { name: 'Turn it off' }).click();
    await platform.getByRole('heading', { name: 'Off for everyone' }).waitFor(); assert.equal(await works(cairo), false);
    await admin.reload(); await admin.getByText('The platform has not turned this tool on for you yet.').waitFor();
  });
  assert.deepEqual(site.errors, []);
  console.log(`\n${total()} checks passed.`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally {
  await Promise.all(before.map(([path, data]) => (data ? db.doc(path).set(data) : db.doc(path).delete())));
  await site.close(); await google.close(); await openai.close();
}
process.exit(process.exitCode ?? 0);
