// The salesperson's side of the AI Sales Agent in real Chrome windows: the page, the ringing on other pages, the call
// room and the result, with a real visitor's page on the other end.
import assert from 'node:assert/strict';
import { db, eventually, functions, person, startDashboard, step, switchTool, total } from './sales-desk-fixture.mjs';
import { forgetLimits } from '../functions/sales-desk-limits.js';

await switchTool();
const sara = await person('Sara'), omar = await person('Omar', { scope: sara.tenantId });
const desk = db.doc(`salesDesks/${sara.tenantId}`), leads = db.collection(`tenants/${sara.tenantId}/leads`);
const people = { sara, omar }, limits = desk.collection('state').doc('limits');
await limits.set({ reps: 5, minutes: 3000 });

const site = await startDashboard('sales-desk-test', { people, owner: sara });
const { open, playing, shot } = site;
const callsWith = status => desk.collection('calls').where('status', '==', status).get().then(all => all.docs);
const oneCall = status => eventually(async () => (await callsWith(status))[0], `a ${status} call`);
const saved = async id => (await desk.collection('calls').doc(id).get()).data();
const dashboard = '/dashboard/ai-sales-agent';
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

try {
  let rep, visitor, slug, callId;
  await step('opening the page adds the person to the team, not taking calls yet', async () => {
    rep = await open(`${dashboard}?as=sara`);
    await rep.getByRole('heading', { name: 'No one is waiting' }).waitFor();
    await rep.getByRole('radio', { name: 'Off', exact: true, checked: true }).waitFor();
    slug = (await desk.get()).data().slug;
    assert.equal(await rep.getByRole('textbox', { name: 'Your call link' }).inputValue(), `${site.origin}/live/${slug}`);
    await rep.getByRole('radio', { name: 'Available', exact: true }).click();
    await rep.getByRole('radio', { name: 'Available', checked: true }).waitFor();
    await rep.getByText('Available: 1').waitFor();
    await shot(rep, 'd1-desk-en');
  });

  await step('a manager fills the sales folder and the script', async () => {
    await rep.getByRole('button', { name: 'Sales folder' }).click();
    await rep.getByRole('button', { name: 'Add a slide' }).click();
    await rep.getByLabel('Name').fill('Every visitor meets your team');
    await rep.getByLabel('Text').fill('They press one button and you are on their screen.');
    await rep.getByRole('button', { name: 'Save', exact: true }).click();
    await rep.getByText('Slide', { exact: true }).waitFor();
    await rep.getByRole('button', { name: 'Add from Media Storage' }).click();
    await rep.getByText('Price list.pdf').waitFor();
    await rep.getByRole('button', { name: 'Add an offer' }).click();
    assert.equal(await rep.getByRole('option', { name: 'Draft product' }).count(), 0);
    await rep.getByLabel('Product to pay for').selectOption({ label: 'Sales course' });
    await rep.getByRole('button', { name: 'Add a line' }).click();
    await rep.getByLabel('Item').fill('Setup'); await rep.getByLabel('Price or detail').fill('Free');
    await rep.getByLabel('Button text').fill('Pay now');
    await shot(rep, 'd2-offer-form-en');
    await rep.getByRole('button', { name: 'Save', exact: true }).click();
    await rep.getByText('Offer · 1,500 EGP').waitFor();
    await rep.getByRole('button', { name: 'Add a step' }).click();
    await rep.getByLabel('Step name').fill('Greet them');
    await rep.getByLabel('What to say').fill('Hi, I am Sara. What made you press the button today?');
    await rep.getByRole('button', { name: 'Save', exact: true }).click();
    await rep.getByText('What made you press the button today?').waitFor();
    await rep.getByRole('button', { name: 'Add a step' }).click();
    await rep.getByLabel('Step name').fill('Show the offer');
    await rep.getByRole('button', { name: 'Save', exact: true }).click();
    await eventually(async () => (await desk.get()).data().script.length === 2, 'two script steps');
    await shot(rep, 'd3-folder-en');
    const items = (await desk.get()).data().items;
    assert.deepEqual(items.map(item => [item.kind, item.productId ?? '']), [['slide', ''], ['pdf', ''], ['offer', 'course-1']]);
  });

  await step('settings are saved, and a mistake is explained', async () => {
    await rep.getByRole('button', { name: 'Settings', exact: true }).click(); const part = name => rep.getByRole('tab', { name, exact: true }).click(); await part('If nobody can answer');
    await rep.getByRole('switch', { name: 'Pick a time' }).click();
    await rep.getByRole('button', { name: 'Save settings' }).click();
    await rep.getByText('Choose a booking calendar first.').waitFor();
    await rep.getByLabel('Calendar').selectOption({ label: 'Intro call' });
    const plan = rep.locator('section').filter({ has: rep.getByRole('heading', { name: 'Your plan' }) }).last();
    await part('Your plan'); await plan.getByText('1 of 5').waitFor(); await plan.getByText('0 of 3,000').waitFor();
    await part('The page visitors open'); await rep.getByLabel('Big line').fill('Talk to a real person now');
    await rep.getByLabel('First language').selectOption('en');
    await rep.getByRole('button', { name: 'Save settings' }).click();
    await rep.getByText('Saved', { exact: true }).waitFor();
    const { fallbacks, headline, items } = (await desk.get()).data();
    assert.deepEqual(fallbacks.find(row => row.kind === 'booking'), { kind: 'booking', on: true, slug: 'intro-call' });
    assert.equal(headline, 'Talk to a real person now'); assert.equal(items.length, 3);
    await shot(rep, 'd4-settings-en');
  });

  await step('a visitor calls and it rings on any page of the dashboard, with the name and the source', async () => {
    await rep.getByRole('link', { name: 'Go to CRM' }).click();
    visitor = await open(`/live/${slug}?utm_source=facebook&utm_campaign=winter&title=Pricing`, { phone: true });
    await visitor.getByRole('button', { name: /Start a video call/ }).click();
    const alert = rep.getByRole('alertdialog', { name: 'Incoming call' });
    await alert.getByText('From: Pricing · facebook · winter').waitFor();
    await visitor.getByLabel('Your name').fill('Ahmed Hassan'); await visitor.getByLabel('Phone number').fill('0100 555 0102'); await visitor.getByRole('button', { name: 'Save' }).click();
    await alert.getByRole('heading', { name: 'Ahmed Hassan' }).waitFor();
    await eventually(async () => (await rep.title()).includes('Ahmed Hassan'), 'the name in the browser tab');
    await shot(rep, 'd5-alert-en');
  });

  await step('answering opens the room, and both see each other', async () => {
    await rep.getByRole('button', { name: 'Answer with camera' }).click();
    await playing(rep, '.sdk-people .sdk-face-video');
    await playing(visitor, '.slv-remote');
    callId = (await oneCall('live')).id;
    await eventually(async () => (await saved(callId)).video === 'connected', 'the video result');
    await rep.getByText('What made you press the button today?').waitFor();
    await shot(rep, 'd6-room-en');
  });

  await step('a slide, a PDF and an offer with its payment button reach the visitor', async () => {
    const ahead = await rep.evaluate(async () => {
      const { shownFrom, pictureAhead, slidesOf } = await import('/src/pages/ai-sales-agent/desk.ts'), items = ['a', 'b', 'c'].map(id => ({ id, kind: id === 'b' ? 'offer' : 'slide', title: id, url: `https://files.example.com/${id}.png` })), desk = { items };
      return [pictureAhead(slidesOf(desk), 0).ahead, ...items.map(item => shownFrom(item, desk, 'desk').ahead)];
    });
    assert.deepEqual(ahead, ['https://files.example.com/a.png', 'https://files.example.com/c.png', undefined, undefined], 'the next slide is on its way before it is shown');
    await rep.getByRole('button', { name: 'Show slides' }).click();
    await visitor.getByRole('heading', { name: 'Every visitor meets your team' }).waitFor();
    await rep.getByRole('tab', { name: 'Folder' }).click();
    await rep.getByRole('button', { name: /Sales course/ }).click();
    const pay = visitor.getByRole('link', { name: 'Pay now' });
    await pay.waitFor();
    assert.match(await pay.getAttribute('href'), /\/product-preview\/product-course-1\?workspace=workspace-.*&view=checkout$/);
    await shot(rep, 'd7-room-offer-en');
    await rep.getByRole('button', { name: 'Share the folder' }).click();
    await visitor.getByRole('link', { name: /Price list/ }).waitFor();
    await rep.getByRole('button', { name: 'Send the calendar' }).click();
    assert.match(await visitor.locator('.slv-booking iframe').getAttribute('src'), /^\/book\/intro-call\?in=call/);
    await rep.getByRole('button', { name: 'Send another link' }).click();
    await rep.getByLabel('Link', { exact: true }).fill('http://not-safe.example.com');
    await rep.getByRole('button', { name: 'Show it to them' }).click();
    await rep.getByText('The link must start with https.').waitFor();
    await rep.getByRole('button', { name: 'Close' }).click();
    await rep.getByRole('button', { name: 'Hide it' }).click();
    await rep.getByText('They see only you').waitFor();
  });

  await step('the salesperson shares their screen, then stops', async () => {
    await rep.getByRole('button', { name: 'Share my screen' }).click();
    await playing(visitor, '.slv-screen');
    await playing(rep, '.sdk-board .slv-screen');
    await shot(rep, 'd8-room-screen-en');
    await rep.getByRole('button', { name: 'Stop sharing' }).click();
    await visitor.locator('.slv-screen').waitFor({ state: 'detached' });
  });

  await step('an order sent during the call shows up in the room, whatever name was used', async () => {
    const orders = db.collection(`tenants/${sara.tenantId}/orders`);
    await orders.doc('order-1').set({ status: 'Pending', customerEmail: 'someone.else@example.com', total: 1500, currency: 'EGP', productName: 'Sales course', createdAt: new Date().toISOString() });
    // What the checkout page does after an order, in the visitor's own browser.
    await visitor.evaluate(async () => { const { tellSalesCall } = await import('/src/pages/ai-sales-agent/saleLink.ts'); tellSalesCall('order', 'order-1'); });
    await rep.getByText('They sent an order. Check the payment.').waitFor();
    await orders.doc('order-1').update({ status: 'Paid' });
    await functions.linkOrderToSalesCall.run({ params: { tenantId: sara.tenantId, orderId: 'order-1' }, data: { after: await orders.doc('order-1').get() } });
    await rep.getByText('Paid 1,500 EGP').waitFor();
    const lead = (await leads.doc((await saved(callId)).leadId).get()).data();
    assert.equal(lead.stage, 'PAYMENT_COMPLETED'); assert.equal(lead.pipelineId, 'ai-sales');
  });

  await step('chat works both ways, and new messages are counted', async () => {
    await visitor.getByRole('button', { name: /^(Chat|Open the chat)/ }).click();
    await visitor.getByRole('textbox', { name: 'Write a message' }).fill('How much is it?'); await visitor.keyboard.press('Enter');
    await rep.getByRole('button', { name: 'Chat, 1 new' }).click();
    await rep.getByText('How much is it?').waitFor();
    await rep.getByRole('textbox', { name: 'Write a message' }).fill('1,500 EGP'); await rep.keyboard.press('Enter');
    await visitor.getByText('1,500 EGP').waitFor();
  });

  await step('the call goes on while the salesperson opens another page, and after a reload', async () => {
    await rep.getByRole('button', { name: 'Back to the call desk' }).click();
    await playing(rep, '.sdk-mini-video');
    await rep.getByRole('link', { name: 'Go to calls' }).click();
    await rep.getByText('With Ahmed Hassan').waitFor();
    await shot(rep, 'd9-mini-en');
    await rep.getByRole('button', { name: /Return to the call with/ }).click();
    await rep.getByRole('heading', { name: 'Greet them' }).or(rep.getByRole('tab', { name: 'Script' })).first().waitFor();
    rep.once('dialog', dialog => dialog.accept());
    await rep.reload();
    await rep.getByRole('button', { name: 'Return to the call' }).click();
    await playing(rep, '.sdk-people .sdk-face-video');
    await playing(visitor, '.slv-remote');
  });

  await step('changing the language keeps the call, and German fits on a computer and a phone', async () => {
    await rep.evaluate(() => window.speak('de'));
    await rep.getByRole('button', { name: 'Zurück zur Anrufzentrale' }).waitFor();
    await playing(rep, '.sdk-people .sdk-face-video');
    await shot(rep, 'd18-room-de');
    await rep.setViewportSize({ width: 390, height: 844 });
    assert.equal(await fits(rep), true);
    await shot(rep, 'd18-room-phone-de');
    await rep.setViewportSize({ width: 1360, height: 860 });
    await rep.evaluate(() => window.speak('en'));
    await rep.getByRole('button', { name: 'Back to the call desk' }).waitFor();
  });

  await step('ending asks first, then for the result, which reaches the customer record', async () => {
    await rep.getByRole('tab', { name: 'Customer' }).click();
    await rep.getByLabel('Email').fill('ahmed@example.com');
    await rep.getByLabel('Notes').fill('Wants to start next week');
    await rep.getByRole('button', { name: 'End the call' }).click();
    await rep.getByRole('button', { name: 'End call', exact: true }).click();
    await visitor.getByRole('heading', { name: 'Thank you for talking to Sara' }).waitFor();
    await rep.getByRole('heading', { name: 'How did it go?' }).waitFor();
    assert.equal((await desk.collection('reps').doc(sara.uid).get()).data().wrapUp, callId);
    // The payment has already answered these two.
    await rep.getByRole('radio', { name: 'Sale', checked: true }).waitFor();
    assert.equal(await rep.getByLabel('Amount (EGP)').inputValue(), '1500');
    await rep.getByLabel('Amount (EGP)').fill('١٥٠٠');
    await shot(rep, 'd10-result-en');
    await rep.getByRole('button', { name: 'Save', exact: true }).click();
    await rep.getByRole('heading', { name: 'How did it go?' }).waitFor({ state: 'detached' });
    const call = await saved(callId);
    assert.equal(call.result.outcome, 'won'); assert.equal(call.result.value, 1500); assert.equal(call.result.note, 'Wants to start next week');
    const lead = (await leads.doc(call.leadId).get()).data();
    assert.equal(lead.email, 'ahmed@example.com'); assert.equal(lead.name, 'Ahmed Hassan');
    assert.equal((await desk.collection('reps').doc(sara.uid).get()).data().wrapUp, '');
    await visitor.context().close();
  });

  let other;
  await step('in turns, passing a call rings the next person, in Arabic', async () => {
    other = await open(`${dashboard}?as=omar&lang=ar`);
    await other.getByRole('radio', { name: 'متاح', exact: true }).click();
    assert.equal(await other.getByRole('button', { name: 'الإعدادات' }).count(), 0);
    await other.getByText('متاح', { exact: true }).first().waitFor();
    // Sara is next in line, then Omar.
    await Promise.all([desk.collection('reps').doc(sara.uid).update({ turn: 0 }), desk.collection('reps').doc(omar.uid).update({ turn: 5000 })]);
    visitor = await open(`/live/${slug}?lang=ar`, { phone: true });
    await visitor.getByRole('button', { name: /ابدأ مكالمة فيديو/ }).click();
    await rep.getByRole('button', { name: 'Pass to the next person' }).click();
    await other.getByRole('region', { name: 'مكالمة واردة' }).waitFor();
    await shot(other, 'd11-incoming-ar');
    await other.getByRole('button', { name: 'رد بالكاميرا' }).click();
    await playing(other, '.sdk-people .sdk-face-video');
    await other.getByRole('tab', { name: 'المجلد' }).click();
    await other.getByRole('button', { name: /Sales course/ }).click();
    await shot(other, 'd12-room-ar');
    await other.setViewportSize({ width: 390, height: 844 });
    await shot(other, 'd12-room-phone-ar');
    await other.setViewportSize({ width: 1360, height: 860 });
    // The visitor hangs up this time.
    await visitor.getByRole('button', { name: 'إنهاء المكالمة' }).click();
    await visitor.getByRole('alertdialog').getByRole('button', { name: 'إنهاء المكالمة' }).click();
    await other.getByText('أنهى الزائر المكالمة.').waitFor();
    await other.getByRole('button', { name: 'تخطَّ الآن' }).click();
    await visitor.context().close();
    await other.getByRole('radio', { name: 'غير متاح' }).click();
    await other.setViewportSize({ width: 390, height: 844 });
    await shot(other, 'd12-desk-phone-ar');
    assert.equal(await other.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  });

  await step('when the network blocks video, both are told, chat still works, and it is counted', async () => {
    const blocked = await open(`/live/${slug}?lang=en`, { phone: true, network: false });
    await blocked.getByRole('button', { name: /Start a video call/ }).click();
    await rep.getByRole('button', { name: 'Answer with camera' }).click();
    await rep.getByRole('status').filter({ hasText: 'Video blocked. Use the chat.' }).waitFor({ timeout: 45_000 });
    await blocked.getByRole('textbox', { name: 'Write a message' }).fill('I can only write'); await blocked.keyboard.press('Enter');
    await rep.getByRole('button', { name: 'Chat, 1 new' }).click();
    await rep.getByText('I can only write').waitFor();
    await shot(blocked, 'd13-blocked-en');
    const id = (await oneCall('live')).id;
    await eventually(async () => (await saved(id)).video === 'blocked', 'the blocked result');
    await rep.getByRole('button', { name: 'End the call' }).click();
    await rep.getByRole('button', { name: 'End call', exact: true }).click();
    await rep.getByRole('button', { name: 'Skip for now' }).click();
    await blocked.context().close();
  });

  await step('a missed visitor who leaves a number shows under call back until someone saves a result', async () => {
    await rep.getByRole('radio', { name: 'Off', exact: true }).click();
    const missed = await open(`/live/${slug}?lang=en`, { phone: true });
    await missed.getByRole('heading', { name: 'We are not here at the moment' }).waitFor();
    await missed.getByLabel('Your name').fill('Mona Adel'); await missed.getByLabel('Phone number').fill('0100 555 0103');
    await missed.getByRole('button', { name: /call me|contact me/i }).click();
    const row = rep.locator('.sdk-rows li').filter({ hasText: 'Mona Adel' });
    assert.equal(await row.getByRole('link', { name: /WhatsApp/ }).getAttribute('href'), 'https://wa.me/201005550103');
    await shot(rep, 'd14-callback-en');
    await row.getByRole('button', { name: 'Save result' }).click();
    await rep.getByRole('button', { name: 'Save', exact: true }).click();
    await rep.getByText('Choose how the call went.').waitFor();
    await rep.getByRole('radio', { name: 'Follow up' }).click();
    await rep.getByRole('button', { name: 'Save', exact: true }).click();
    await row.waitFor({ state: 'detached' });
    await missed.context().close();
  });

  await step('the results page adds everything up, in both languages', async () => {
    // Older days, so the chart has something to show.
    const batch = db.batch();
    for (let day = 1; day < 26; day += 1) { const date = new Date(Date.now() - day * 86400_000).toISOString().slice(0, 10); batch.set(desk.collection('days').doc(date), { date, presses: 12, answered: (day * 7) % 11, missed: day % 4, waited: 40, seconds: 900, video_connected: 5, video_blocked: day % 3 ? 0 : 1 }); }
    await batch.commit();
    await rep.getByRole('button', { name: 'Results' }).click();
    const team = rep.locator('section').filter({ has: rep.getByRole('heading', { name: 'Team' }) }).last();
    await team.getByRole('row', { name: /Sara/ }).getByText('1,500 EGP').waitFor();
    await rep.getByRole('row', { name: /Pricing · facebook · winter/ }).waitFor();
    await rep.locator('.sdk-days button').nth(20).hover();
    await rep.locator('.sdk-tip').waitFor();
    await shot(rep, 'd15-results-en');
    // Money and team numbers are for managers.
    assert.equal(await other.getByRole('button', { name: 'النتائج' }).count(), 0);
    const arabic = await open(`${dashboard}?as=sara&lang=ar&tab=results`);
    await arabic.getByRole('heading', { name: 'المكالمات كل يوم' }).waitFor();
    await shot(arabic, 'd16-results-ar');
    await arabic.setViewportSize({ width: 390, height: 844 });
    assert.equal(await arabic.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await shot(arabic, 'd16-results-phone-ar');
    await arabic.context().close();
  });

  await step('every tab fits on a phone in Dutch and German', async () => {
    for (const [lang, tabs] of [['de', ['Anrufe', 'Ergebnisse', 'Verkaufsordner', 'Einstellungen', 'Verbindungstest']], ['nl', ['Gesprekken', 'Resultaten', 'Verkoopmap', 'Instellingen', 'Verbindingstest']]]) {
      const page = await open(`${dashboard}?as=sara&lang=${lang}`, { phone: true });
      for (const [at, name] of tabs.entries()) {
        await page.getByRole('button', { name, exact: true }).click();
        await page.locator('.sac-card').first().waitFor();
        assert.equal(await fits(page), true, `${lang} ${name}`);
        await shot(page, `d19-${lang}-${at}`);
      }
      await page.context().close();
    }
  });

  await step('with the month used up, the team is told and visitors get the other ways', async () => {
    await limits.set({ reps: 5, minutes: 1 }); forgetLimits();
    const page = await open(`${dashboard}?as=sara`);
    await page.getByText("This month's minutes are used up", { exact: false }).waitFor();
    await page.getByRole('radio', { name: 'Available', exact: true }).click();
    await page.getByRole('radio', { name: 'Available', checked: true }).waitFor();
    await shot(page, 'd20-used-up');
    const guest = await open(`/live/${slug}`, { phone: true });
    await guest.getByRole('heading', { name: /^(Our team is away right now|We are not here at the moment)$/ }).waitFor();
    assert.equal(await guest.getByRole('button', { name: /Start a video call/ }).count(), 0);
    await guest.context().close(); await page.context().close();
    await limits.set({ reps: 5, minutes: 3000 }); forgetLimits();
  });

  await step('the customer page lists the calls, with the result, the payment and the chat', async () => {
    const lead = (await saved(callId)).leadId;
    const page = await open(`/lead/${lead}?as=sara`);
    await page.getByRole('heading', { name: 'Video calls' }).waitFor();
    await page.getByText('Wants to start next week').waitFor();
    await page.getByText('Sales course · 1,500 EGP').waitFor();
    await page.getByText('Read the chat').click();
    await page.getByText('How much is it?').waitFor();
    await shot(page, 'd17-lead-en');
    await page.context().close();
  });

  assert.deepEqual(site.errors, []);
  console.log(`\n${total()} checks passed.`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally { await site.close(); process.exit(); }
