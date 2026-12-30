// The salesperson's and the manager's side of the AI assistant in real Chrome windows: setting it up, trying it, giving it the
// Knowledge Base, taking over its call, and comparing it with the team. Google and the Knowledge Base service are stand-ins.
import assert from 'node:assert/strict';
import { fakeGoogle, KEY } from './sales-agent-google.mjs';
const google = await fakeGoogle();
const { db, eventually, person, startDashboard, step, switchTool, Timestamp, total } = await import('./sales-desk-fixture.mjs');
await switchTool();
const keyRef = db.doc('salesDeskAdmins/google'), keyBefore = (await keyRef.get()).data();
await keyRef.set({ key: KEY, ending: KEY.slice(-4) });
// The text of calls comes from OpenAI, so that key has to be there. Nothing in this test goes to it.
const others = ['salesDeskAdmins/openai', 'salesDeskAdmins/platform'].map(path => db.doc(path)), othersBefore = await Promise.all(others.map(async ref => (await ref.get()).data()));
await others[0].set({ key: 'sk-test-nothing-goes-there', ending: 'here' }); await others[1].set({ voice: 'google', transcripts: true }, { merge: true });
const sara = await person('Sara'), omar = await person('Omar', { scope: sara.tenantId });
await sara.ask('join', { name: 'Sara' });
await sara.ask('saveSettings', { settings: { language: 'en', name: 'Nile Academy', items: [{ id: 'plan', kind: 'offer', title: 'Excel course', price: '900 EGP', body: 'Six weeks with a certificate', productId: 'excel-1', button: 'Pay now', lines: [{ label: 'Length', value: '6 weeks' }] }] } });
const desk = db.doc(`salesDesks/${sara.tenantId}`), { slug } = (await desk.get()).data();
const site = await startDashboard('sales-agent-desk-test', { people: { sara, omar }, owner: sara }, {
  '/src/backend/gosApi.ts': `
    const rows = [{ id: 'faq/1', name: 'Course questions', type: 'faq', status: 'ready' }, { id: 'pic', name: 'Poster.png', type: 'file', status: 'ready' }, { id: 'kb7', name: '[General] KB_07_Bookings.txt', type: 'file', status: 'ready' }, { id: 'kb6', name: 'KB_06_Roles_Privacy_and_Multi_Tenancy.txt.txt', type: 'file', status: 'ready' }, { id: 'new', name: 'Still loading', type: 'url', status: 'processing' }];
    export const gosApi = { sources: async () => ({ sources: rows }), source: async id => ({ source: { ...rows.find(row => row.id === id), content: id === 'faq/1' ? 'Refunds: you can ask for your money back within 14 days.' : '' } }), deleteSource: async id => { rows.splice(rows.findIndex(row => row.id === id), 1); (window.deleted ??= []).push(id); return {}; } };`,
});
const { open, playing, shot } = site, dashboard = '/dashboard/ai-sales-agent';
const latest = async () => { const [row] = (await desk.collection('calls').orderBy('createdAt', 'desc').limit(1).get()).docs; return { id: row.id, ...row.data() }; };
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const visit = async () => {
  const before = google.last(), page = await open(`/live/${slug}?title=Pricing`, { phone: true });
  await page.getByRole('button', { name: /Talk to Nour now/ }).click();
  await eventually(() => google.last() !== before && google.last()?.texts.length, 'the assistant');
  return [page, google.last()];
};

try {
  let rep, visitor, session, callId;
  await step('a manager sets the assistant up, and is told what is missing', async () => {
    rep = await open(`${dashboard}?as=sara`);
    await rep.getByRole('button', { name: 'AI assistant', exact: true }).click();
    await rep.getByText('0 of 100').waitFor();
    // The page opens with ready texts (sales-templates-browser.test.mjs). This account writes its own.
    await rep.getByRole('button', { name: 'Remove the ready texts' }).click();
    assert.equal(await rep.getByRole('button', { name: 'Start a test' }).isDisabled(), true);
    await rep.getByRole('switch', { name: 'AI assistant' }).click();
    await rep.getByRole('button', { name: 'Save the AI assistant' }).click();
    assert.equal((await desk.get()).data().agent?.on ?? false, false, 'it cannot go live without a name and a description');
    await rep.getByLabel('Its name').fill('Nour'); await rep.getByLabel('Voice').selectOption({ label: 'Woman, warm' }); await rep.getByLabel('Language and dialect').selectOption('ar-EG'); await rep.getByLabel('Way of speaking').selectOption({ label: 'Formal and polite' });
    await rep.getByLabel('Your business').fill('We teach Excel to beginners. The course takes six weeks, online, in the evening.');
    await rep.getByLabel('Booking, payment and refunds').fill('Money back within 14 days.');
    await rep.getByLabel('What it must never say or promise').fill('No discounts.');
    await rep.getByRole('button', { name: 'Add a question' }).click();
    await rep.getByLabel('Question 1', { exact: true }).fill('It is expensive'); await rep.getByLabel('Answer 1').fill('You can pay in three parts.');
    await rep.getByLabel('The deal is worth more than').fill('5000');
    await rep.getByRole('button', { name: 'Save the AI assistant' }).click(); await rep.getByText('Saved', { exact: true }).waitFor();
    const { agent } = (await desk.get()).data();
    assert.deepEqual([agent.on, agent.first, agent.name, agent.voice, agent.handoff.above, agent.questions.length, agent.style, agent.policies], [true, false, 'Nour', 'Sulafat', 5000, 1, 'formal', 'Money back within 14 days.']);
    await shot(rep, 'g1-settings-en');
  });

  await step('they talk to it before customers do, with words that are not saved yet', async () => {
    await rep.getByLabel('What it must never say or promise').fill('No discounts. Never talk about politics.');
    await rep.getByRole('button', { name: 'Start a test' }).click();
    session = await eventually(() => google.last(), 'a connection'); await eventually(() => session.texts.length, 'the first word');
    for (const text of ['Never talk about politics.', 'polite, respectful, precise', 'Money back within 14 days.']) assert.ok(session.instructions.includes(text), text); assert.equal(session.setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Sulafat');
    session.speak('Hello, I am Nour. What would you like to learn?', 600);
    await rep.getByText('Hello, I am Nour.', { exact: false }).waitFor();
    await rep.getByLabel('Write a message').fill('How long is it?'); await rep.keyboard.press('Enter'); await eventually(() => session.texts.includes('How long is it?'), 'the written question');
    await session.act('show_item', { id: 'plan' }); await rep.getByRole('heading', { name: 'Excel course' }).waitFor();
    await session.act('save_customer', { name: 'Test Person' }); await session.act('update_notes', { need: 'Excel for work', budget: '900 EGP' });
    await session.act('call_person', { reason: 'They asked for a person' }); await rep.getByText('On a real call your team rings now.', { exact: false }).waitFor();
    await rep.getByText('Excel for work').waitFor(); await shot(rep, 'g2-try-en');
    await rep.getByRole('button', { name: 'End the test' }).click(); await eventually(() => !session.open, 'the end of the test');
    assert.equal((await desk.collection('calls').get()).size, 0, 'a test leaves no call'); assert.ok(!(await desk.get()).data().agent.rules.includes('politics'));
  });

  await step('one card shows everything it knows. A new file is read by itself, and used after somebody checked its text', async () => {
    const { items = [] } = (await desk.get()).data(), url = 'https://firebasestorage.googleapis.com/v0/b/demo/o/prices.pdf?alt=media'; await desk.set({ items: [...items, { id: 'prices', kind: 'pdf', title: 'Prices.pdf', body: '', url, ai: true }] }, { merge: true });
    const card = rep.locator('.sdk-knows'), part = name => card.getByRole('button', { name }).first().click();
    await part(/^The platform/); await rep.getByText('Free trial', { exact: true }).click(); await rep.getByText('A new Admin account gets a free trial of 14 days', { exact: false }).waitFor();
    assert.equal(await rep.getByRole('link', { name: 'Download as a file' }).getAttribute('download'), 'UpKlick-en.md'); const business = rep.getByLabel('Your business'), written = await business.inputValue(), test = rep.getByRole('button', { name: 'Start a test' }); await business.fill(''); assert.equal(await test.isDisabled(), true, 'an assistant that knows nothing');
    await rep.getByRole('switch', { name: 'It knows the whole platform' }).click(); assert.equal(await test.isEnabled(), true, 'the platform is enough to talk about'); await business.fill(written); await rep.getByRole('button', { name: 'Save the AI assistant' }).click(); await eventually(async () => (await desk.get()).data().agent.platform === true, 'the switch is saved');
    await part(/^Sales files/); const row = rep.locator('.sdk-rows li').filter({ hasText: 'Prices.pdf' }); await row.getByText('Only files from your Media Storage can be read.', { exact: false }).waitFor(); await shot(rep, 'g3-files-en');
    await row.getByRole('button', { name: 'Write it yourself' }).click(); await row.getByLabel('What stands in the file').fill('The evening course costs 900 EGP.'); await row.getByRole('button', { name: 'Save this text' }).click(); await row.getByText('It knows this file. Letters: 33').waitFor(); await shot(rep, 'g3-knows-en');
    await part(/^What you wrote here/); await card.getByText('Booking, payment and refunds').click(); await card.getByText('Money back within 14 days.', { exact: false }).first().waitFor();
    await card.getByLabel('Would it find the answer?').fill('How much is the evening course?'); await card.getByRole('button', { name: 'Search' }).click(); await card.getByRole('status').getByText('The evening course costs 900 EGP.').waitFor(); await shot(rep, 'g3-find-en');
    await part(/^The platform/); await rep.getByRole('switch', { name: 'It knows the whole platform' }).click(); await rep.getByRole('button', { name: 'Save the AI assistant' }).click(); await eventually(async () => (await desk.get()).data().agent.platform === false, 'off again'); await desk.set({ items }, { merge: true });
  });

  await step('a film is watched in the background, and the list says so', async () => {
    const { items = [], knowledge = {} } = (await desk.get()).data(), url = 'https://firebasestorage.googleapis.com/v0/b/demo/o/tour.mp4?alt=media', state = row => desk.set({ items: [...items, { id: 'tour', kind: 'video', title: 'Course tour.mp4', body: '', url, ai: true }], knowledge: { ...knowledge, items: [{ id: 'tour', url, letters: 0, at: new Date().toISOString(), ...row }] } }, { merge: true });
    await state({ waiting: true }); await rep.locator('.sdk-knows').getByRole('button', { name: /^Sales files/ }).first().click(); const row = rep.locator('.sdk-rows li').filter({ hasText: 'Course tour.mp4' }); await row.getByText('The AI is watching this film.', { exact: false }).waitFor(); await shot(rep, 'g3-film-watching-en');
    await state({ draft: true, heard: true, letters: 240 }); await row.getByText('Heard, not seen:', { exact: false }).waitFor(); await rep.getByText('To check: 1').waitFor(); await shot(rep, 'g3-film-heard-en');
    await state({ problem: 'film-size' }); await row.getByText('This film is larger than 500 MB.', { exact: false }).waitFor(); await desk.set({ items, knowledge: { items: [] } }, { merge: true });
  });

  await step('the AI suggests what the team answered on recorded calls, and a manager takes it over', async () => {
    const id = 'c'.repeat(40), startedAt = Timestamp.fromMillis(Date.now() - 3600_000), lines = [['them', 'Do I get a certificate?'], ['us', 'Yes, after the last test.'], ['them', 'And can I join from my phone?'], ['us', 'Yes, but a computer is better.']].map(([who, text], at) => ({ who, text, at: at * 1000, to: at * 1000 + 900, take: 0 }));
    await desk.collection('calls').doc(id).set({ status: 'ended', repUid: sara.uid, repName: 'Sara', visitor: { name: 'Mona' }, startedAt }); await desk.collection('recordings').doc(id).set({ status: 'ready', text: 'done', repUid: sara.uid, repName: 'Sara', startedAt, tidyAt: Timestamp.fromMillis(Date.now() + 86400_000), talk: { us: 2, them: 2, longest: 1 }, takes: [{ at: 0, seconds: 4, parts: 1, type: 'audio/webm' }], turns: [], lines, questions: [], objections: [], summary: 'Mona asked about the certificate.', next: '' });
    await rep.reload(); await rep.getByRole('button', { name: 'AI assistant', exact: true }).click(); const card = rep.locator('.sdk-suggested'); await card.getByText('Recorded calls it has not read yet: 1').waitFor(); await shot(rep, 'g4-suggest-empty-en');
    google.writes = { found: [{ call: 0, line: 0, question: 'Do I get a certificate?', answer: 'Yes, after the last test.' }, { call: 0, line: 2, question: 'Can I join from my phone?', answer: 'Yes, but a computer is better.' }] };
    await card.getByRole('button', { name: 'Look for new answers' }).click(); await card.getByText('Calls read: 1. New answers: 2.').waitFor(); await shot(rep, 'g4-suggest-en');
    await card.getByRole('button', { name: 'Hear it in the call' }).first().click(); await rep.getByRole('dialog', { name: 'Recording of a call' }).getByText('And can I join from my phone?').waitFor(); await rep.keyboard.press('Escape');
    const rows = card.locator('.sdk-suggestion'), number = await rep.locator('.sdk-question').count(); await rows.first().getByLabel('The answer').fill('Yes, a certified one, after the last test.'); await rows.first().getByRole('button', { name: 'Use it', exact: true }).click(); await card.getByText('Added to Questions and doubts.', { exact: false }).waitFor();
    assert.equal(await rep.getByLabel(`Answer ${number + 1}`).inputValue(), 'Yes, a certified one, after the last test.'); assert.equal((await desk.get()).data().agent.questions.at(-1).a, 'Yes, a certified one, after the last test.');
    await rep.getByRole('button', { name: 'Save the AI assistant' }).click(); await rep.getByText('Saved', { exact: true }).waitFor(); assert.equal((await desk.get()).data().agent.questions.length, number + 1, 'saving the form keeps it');
    await rows.getByRole('button', { name: 'No, do not suggest it again' }).click(); await eventually(async () => await rows.count() === 0, 'nothing waits'); assert.equal(await card.getByRole('button', { name: 'Look for new answers' }).isDisabled(), true); google.writes = null;
    // One is left for the pictures in the other languages.
    await desk.collection('suggestions').doc('ab'.repeat(8)).set({ q: 'هل أحصل على شهادة؟', a: 'نعم، بعد الاختبار الأخير.', callId: id, line: 0, by: 'Sara', calledAt: startedAt.toMillis(), at: Date.now(), order: 0, state: 'new' });
  });

  await step('the Knowledge Base comes along by itself, and the assistant finds the answer in it', async () => {
    await rep.locator('.sdk-knows').getByRole('button', { name: /^Knowledge Base/ }).click(); await rep.locator('.sdk-texts > li', { hasText: 'Course questions' }).getByRole('button', { name: 'See the text' }).click(); await rep.locator('.sdk-knows .sdk-preview', { hasText: '14 days' }).waitFor(); await rep.getByRole('button', { name: 'Copy again' }).click(); await rep.getByText('passes on only the names of uploaded files', { exact: false }).waitFor();
    assert.deepEqual((await desk.collection('knowledge').where('name', '!=', 'Prices.pdf').get()).docs.map(doc => doc.id), ['faq-1']);
  });

  await step('files that the Knowledge Base holds only by name are given by hand, and a list of customers stays out', async () => {
    const card = rep.locator('.sdk-knows'), rows = card.locator('.sdk-rows:not(.sdk-texts) > li'), given = card.locator('.sdk-texts > li'), texts = async () => (await desk.get()).data().knowledge.texts.map(row => row.name).sort();
    const tile = card.getByRole('button', { name: /^Knowledge Base/ }); await tile.getByText('Texts: 1').waitFor();
    const { texts: before } = (await desk.get()).data().knowledge; await desk.set({ knowledge: { texts: [] } }, { merge: true }); await tile.getByText('Without text: 3').waitFor(); await desk.set({ knowledge: { texts: before } }, { merge: true }); await tile.getByText('Texts: 1').waitFor();
    assert.deepEqual(await rows.locator('div > b:first-child').allInnerTexts(), ['Poster.png', '[General] KB_07_Bookings.txt', 'KB_06_Roles_Privacy_and_Multi_Tenancy.txt.txt']); await shot(rep, 'g5-names-only-en');
    const file = (name, text) => ({ name, mimeType: 'text/plain', buffer: Buffer.isBuffer(text) ? text : Buffer.from(text) });
    await card.locator('input[type=file]').setInputFiles([
      file('KB_07_Bookings.txt.txt', 'Move an appointment: up to 24 hours before it starts.'), file('people.csv', Array.from({ length: 25 }, (_, at) => `Guest ${at},guest${at}@example.com`).join('\n')), file('Guide.pdf', '%PDF'),
      // "سعر" as Excel writes it on an Arabic computer.
      file('prices.csv', Buffer.from([0xd3, 0xda, 0xd1, 0x2c, 0x39, 0x30, 0x30])),
      // Nothing in it, only empty lines, and two bytes for each letter without the mark that says so.
      file('Tasks.txt', ''), file('Lines.txt', ' \r\n\r\n'), file('Hours.txt', Buffer.from('Open from 9 to 5. مفتوح', 'utf16le')),
    ]);
    await rows.filter({ hasText: 'people.csv' }).getByText('Left out, because it looks like a list of customers').waitFor(); await rows.filter({ hasText: 'Guide.pdf' }).getByText('in the Sales folder', { exact: false }).waitFor();
    await eventually(async () => await rows.filter({ hasText: 'KB_07' }).count() === 0, 'the file has its text'); assert.deepEqual(await texts(), ['Course questions', 'Hours.txt', '[General] KB_07_Bookings.txt', 'prices.csv']);
    assert.equal((await desk.collection('knowledge').where('name', '==', 'Hours.txt').get()).docs[0].data().text, 'Open from 9 to 5. مفتوح');
    await rows.filter({ hasText: 'Tasks.txt' }).getByText('This file is empty: 0 bytes.', { exact: false }).waitFor(); await rows.filter({ hasText: 'Lines.txt' }).getByText('Its size is 5 B.', { exact: false }).waitFor(); await rows.filter({ hasText: 'Tasks.txt' }).evaluate(row => row.scrollIntoView({ block: 'center' })); await shot(rep, 'g6-empty-file-en');
    for (const name of ['Tasks.txt', 'Lines.txt']) { await rows.filter({ hasText: name }).getByRole('button', { name: `Delete ${name}` }).click(); await rows.getByRole('button', { name: 'Delete', exact: true }).click(); await eventually(async () => await rows.filter({ hasText: name }).count() === 0, 'the empty file goes'); }
    assert.equal((await desk.collection('knowledge').where('name', '==', 'prices.csv').get()).docs[0].data().text, 'سعر,900');
    await rows.filter({ hasText: 'Poster.png' }).getByRole('button', { name: 'Paste the text' }).click(); await card.getByLabel('What stands in the file').fill('Open day on 5 May.'); await card.getByRole('button', { name: 'Save this text' }).click(); await eventually(async () => (await texts()).length === 5, 'the pasted text');
    await card.getByRole('button', { name: 'Copy again' }).click(); await eventually(async () => await card.getByRole('button', { name: 'Copy again' }).isEnabled(), 'the copy'); assert.equal((await texts()).length, 5, 'copying again leaves them alone'); await shot(rep, 'g6-given-en');
    for (const name of ['prices.csv', 'Hours.txt']) { await given.getByRole('button', { name: `Delete ${name}` }).click(); await given.getByRole('button', { name: 'Delete', exact: true }).click(); await eventually(async () => !(await texts()).includes(name), 'it is gone'); }
  });

  await step('a text can be switched off, taken away from the assistant only, or deleted from the Knowledge Base', async () => {
    const card = rep.locator('.sdk-knows'), given = card.locator('.sdk-texts > li'), saved = async () => (await desk.get()).data().knowledge, find = async question => { await card.getByLabel('Would it find the answer?').fill(question); await card.getByRole('button', { name: 'Search', exact: true }).click(); await card.locator('.sdk-find [role=status]').waitFor(); return card.locator('.sdk-find [role=status]').innerText(); };
    assert.ok((await find('refund money back')).includes('you can ask for your money back')); await given.getByRole('switch', { name: 'The assistant uses Course questions' }).click(); await given.getByText('Off: the assistant does not use it').waitFor(); assert.equal((await saved()).texts.find(row => row.name === 'Course questions').off, true);
    assert.ok(!(await find('refund money back')).includes('you can ask for your money back'), 'the assistant does not find it'); await shot(rep, 'g7-switched-off-en'); await card.getByRole('button', { name: 'Copy again' }).click(); await eventually(async () => await card.getByRole('button', { name: 'Copy again' }).isEnabled(), 'the copy'); assert.equal((await saved()).texts.find(row => row.name === 'Course questions').off, true, 'a new copy does not switch it on');
    await given.getByRole('switch', { name: 'The assistant uses Course questions' }).click(); await eventually(async () => !(await saved()).texts.some(row => row.off), 'on again'); assert.ok((await find('refund money back')).includes('you can ask for your money back'));
    await given.getByRole('button', { name: 'Delete Course questions' }).click(); await shot(rep, 'g8-delete-en'); await given.getByRole('button', { name: 'Only from the assistant' }).click(); await card.getByText('Taken away from the assistant: 1').waitFor(); await eventually(async () => !(await saved()).texts.some(row => row.name === 'Course questions'), 'the text goes'); assert.deepEqual(await rep.evaluate(() => window.deleted ?? []), []);
    await card.getByRole('button', { name: 'Copy again' }).click(); await eventually(async () => await card.getByRole('button', { name: 'Copy again' }).isEnabled(), 'the copy'); assert.ok(!(await saved()).texts.some(row => row.name === 'Course questions'), 'it does not come back by itself');
    await card.getByText('Taken away from the assistant: 1').click(); await card.getByRole('button', { name: 'Bring it back' }).click(); await eventually(async () => (await saved()).texts.some(row => row.name === 'Course questions'), 'it is back'); assert.deepEqual((await saved()).skip, []);
    const roles = card.locator('.sdk-rows:not(.sdk-texts) > li').filter({ hasText: 'KB_06_Roles' }); await roles.getByRole('button', { name: /^Delete KB_06/ }).click(); await roles.getByRole('button', { name: 'From the Knowledge Base too' }).click(); await eventually(async () => await roles.count() === 0, 'the file goes'); assert.equal((await rep.evaluate(() => window.deleted)).length, 1);
  });

  await step('a visitor hears what stands in the Knowledge Base', async () => {
    [visitor, session] = await visit(); callId = (await latest()).id;
    const answer = await session.act('look_up', { question: 'refund money back' }); assert.ok(JSON.stringify(answer).includes('you can ask for your money back'), JSON.stringify(answer));
    const given = await session.act('look_up', { question: 'Can I move my appointment?' }); assert.ok(JSON.stringify(given).includes('24 hours'), JSON.stringify(given));
    await shot(rep, 'g3-knowledge-en');
  });

  await step('the team sees who is talking to the assistant, and what it has learned', async () => {
    session.speak('Hello, I am Nour.', 200); session.hear('Hi, I need Excel for my job.'); await session.act('show_item', { id: 'plan' });
    await session.act('save_customer', { name: 'Mona Adel', phone: '01012345678' }); await session.act('update_notes', { need: 'Excel for her job', budget: 'About 1,000 EGP', objections: 'Worried about the time', interest: 'high' });
    await rep.getByRole('button', { name: 'Calls', exact: true }).click();
    const row = rep.getByRole('listitem').filter({ hasText: 'Mona Adel' }).first(); await row.waitFor(); await rep.getByRole('heading', { name: 'With the AI now' }).waitFor(); await row.getByText('Worried about the time').waitFor();
    await rep.getByRole('button', { name: 'Join with camera' }).waitFor(); await shot(rep, 'g4-desk-en');
  });

  await step('the assistant calls a person: it rings on any page with the summary', async () => {
    await rep.getByRole('radio', { name: 'Available', exact: true }).click(); await rep.getByRole('radio', { name: 'Available', checked: true }).waitFor();
    await rep.getByRole('link', { name: 'Go to CRM' }).click(); await rep.getByRole('heading', { name: 'Another page' }).waitFor();
    assert.equal((await session.act('call_person', { reason: 'Wants to agree on the payment' })).ok, true);
    const alert = rep.getByRole('alertdialog', { name: 'Incoming call' }); await alert.getByText('Nour (AI) asks you to join').waitFor(); await alert.getByText('Wants to agree on the payment').waitFor(); await alert.getByText('Excel for her job').waitFor();
    await visitor.getByText('Asking a person to join', { exact: false }).waitFor(); await shot(rep, 'g5-ringing-en');
    await rep.getByRole('button', { name: 'Join with camera' }).click();
  });

  await step('the salesperson joins the same call: the assistant leaves, and its notes and the offer are there', async () => {
    await playing(visitor, '.slv-remote'); await eventually(() => !session.open, 'the assistant is gone');
    await rep.getByRole('tab', { name: 'Customer', selected: true }).waitFor(); await rep.getByText('What Nour (AI) learned').waitFor(); await rep.getByText('Already shown').waitFor();
    assert.equal(await rep.getByLabel('Name', { exact: true }).inputValue(), 'Mona Adel'); assert.equal(await rep.getByLabel('Phone', { exact: true }).inputValue(), '01012345678');
    await rep.getByText('They see this').waitFor(); await rep.getByRole('heading', { name: 'Excel course' }).waitFor(); await visitor.getByRole('heading', { name: 'Excel course' }).waitFor();
    await eventually(() => rep.evaluate(() => { const video = document.querySelector('.sdk-people .sdk-face-video'); return video?.srcObject?.getAudioTracks().length === 1 && !video.paused; }), 'the visitor’s sound');
    await rep.getByText('Read what they said').click(); await rep.getByText('Hi, I need Excel for my job.').waitFor(); await shot(rep, 'g6-room-en');
    await rep.getByRole('button', { name: 'Hide it' }).click(); await rep.getByText('Their camera is off').waitFor(); await visitor.getByRole('heading', { name: 'Excel course' }).waitFor({ state: 'detached' }); await shot(rep, 'g7-room-sound-only');
    await rep.getByRole('button', { name: 'Back to the call desk' }).click(); await rep.getByRole('button', { name: /Return to the call with Mona Adel/ }).click();
  });

  await step('the result is saved once for the whole call, with both names and the full length', async () => {
    await rep.getByRole('button', { name: 'End the call' }).click(); await rep.getByRole('button', { name: 'End call', exact: true }).click();
    await rep.getByRole('heading', { name: 'How did it go?' }).waitFor(); await shot(rep, 'g8-result-en');
    await rep.getByRole('radio', { name: 'Sale', exact: true }).click(); await rep.getByLabel('Amount (EGP)').fill('900'); await rep.getByRole('button', { name: 'Save', exact: true }).click();
    await eventually(async () => (await latest()).result?.outcome === 'won', 'the result'); const call = await latest();
    assert.equal(call.id, callId); assert.ok(call.aiSeconds >= 1 && call.seconds >= 1); await visitor.context().close();
    await rep.getByRole('link', { name: 'Go to calls' }).click(); const row = rep.getByRole('row', { name: /Mona Adel/ }); await row.getByText('Nour (AI), then Sara').waitFor(); await row.getByText('Sale', { exact: true }).waitFor();
    const page = await open(`/lead/${call.leadId}?as=sara`); await page.getByText('With Nour (AI), then Sara').waitFor(); await page.getByText('Excel for her job').waitFor(); await page.getByText('Read what they said').click(); await page.getByText('Hi, I need Excel for my job.').waitFor(); await shot(page, 'g9-lead-en'); await page.context().close();
  });

  await step('a call the assistant finished alone has its own result, and waits for a call back', async () => {
    await rep.getByRole('radio', { name: 'Off', exact: true }).click(); await rep.getByRole('radio', { name: 'Off', exact: true, checked: true }).waitFor();
    [visitor, session] = await visit(); await session.act('save_customer', { name: 'Karim Said', phone: '01098765432' });
    await session.act('call_person', { reason: 'Wants a group price' }); await session.act('end_call', { result: 'follow-up', summary: 'Wants a price for ten people.', next_step: 'Send a group price' });
    await visitor.getByRole('heading', { name: 'Thank you for talking to Nour' }).waitFor(); await visitor.context().close();
    const card = rep.locator('section').filter({ has: rep.getByRole('heading', { name: 'Call these people back' }) }).last(); await card.getByText('Karim Said').waitFor(); await card.getByText('Wants a price for ten people.').waitFor(); await shot(rep, 'g10-call-back-en');
    await card.getByRole('button', { name: 'Save result' }).click(); assert.equal(await rep.getByLabel('Next step').inputValue(), 'Send a group price'); await rep.getByRole('button', { name: 'Close' }).click();
  });

  await step('the results compare the assistant with the team', async () => {
    // A call with a person only, so all three kinds are there.
    await desk.collection('calls').add({ status: 'ended', reason: 'rep', visitor: { name: 'Ali' }, source: {}, repUid: omar.uid, repName: 'Omar', ringing: [], tried: [], leadId: '', createdAt: new Date(Date.now() - 86400_000), answeredAt: new Date(Date.now() - 86400_000), endedAt: new Date(), seconds: 300, result: { outcome: 'lost', value: 0, note: '', lostReason: 'Price', nextStep: '', nextAt: '' } });
    await rep.getByRole('button', { name: 'Results' }).click();
    const table = rep.locator('section').filter({ has: rep.getByRole('heading', { name: 'The AI and your team' }) }).last(); await table.waitFor();
    await table.getByRole('row', { name: /The AI, then a person 1 .* 1 100% 900 EGP/ }).waitFor(); await table.getByRole('row', { name: /The AI alone 1 .* 0 0% 0 EGP/ }).waitFor(); await table.getByRole('row', { name: /A person 1 5:00 0 0% 0 EGP/ }).waitFor();
    const tile = name => rep.locator('.sdk-tile').filter({ hasText: name }).locator('b'); assert.equal(await tile('Answered by the AI').innerText(), '2'); assert.equal(await tile('Answered: 2 (100%)').innerText(), '2');
    const steps = rep.locator('.sdk-steps li'); assert.deepEqual((await steps.allInnerTexts()).slice(2).map(text => text.replace(/\s+/g, ' ').trim()), ['Got into a call 2 100%', 'Booked or bought 1 50%']);
    await rep.getByRole('button', { name: 'Today', exact: true }).click(); await rep.getByRole('heading', { name: 'Calls each day' }).waitFor({ state: 'detached' }); await table.getByRole('row', { name: /A person 1/ }).waitFor({ state: 'detached' }); assert.equal(await tile('Answered: 2 (100%)').innerText(), '2'); await shot(rep, 'g11-results-today-en'); await rep.getByRole('button', { name: '30 days' }).click(); await table.getByRole('row', { name: /A person 1/ }).waitFor();
    await rep.getByText('A person joined 1').waitFor(); await shot(rep, 'g11-results-en');
  });

  await step('without the platform’s key everything can be prepared, and the test waits', async () => {
    await keyRef.delete(); const page = await open(`${dashboard}?as=sara`, {}); await page.getByRole('button', { name: 'AI assistant', exact: true }).click();
    // The server remembers the key for a short time.
    if (await page.getByText('The platform has not turned on the AI voice yet.', { exact: false }).count()) assert.equal(await page.getByRole('button', { name: 'Start a test' }).isDisabled(), true);
    await keyRef.set({ key: KEY, ending: KEY.slice(-4) }); await page.context().close();
  });

  await step('Arabic, Dutch, German, a phone and the dark theme', async () => {
    for (const [lang, name, phone, dark] of [['ar', 'المساعد الذكي', false, false], ['ar', 'المساعد الذكي', true, false], ['de', 'KI-Assistent', true, false], ['nl', 'AI-assistent', true, false], ['en', 'AI assistant', false, true]]) {
      const page = await open(`${dashboard}?as=sara&lang=${lang}`, { phone }); await page.getByRole('button', { name, exact: true }).waitFor(); if (dark) await page.evaluate(() => { document.documentElement.classList.add('dark'); document.querySelector('#root>div').style.background = '#0E0D22'; });
      await page.getByRole('button', { name, exact: true }).click(); await page.locator('.sdk-try').waitFor(); assert.equal(await fits(page), true, `${lang} fits`);
      await shot(page, `g12-${lang}${phone ? '-phone' : ''}${dark ? '-dark' : ''}`);
      // A file that is still without a text shows on every visit.
      await page.locator('.sdk-knows-parts button').last().click(); await page.locator('.sdk-knows .sdk-rows > li').first().waitFor(); assert.equal(await fits(page), true, `${lang} fits with the files`); await page.locator('.sdk-knows-part').scrollIntoViewIfNeeded(); await shot(page, `g14-files-${lang}${phone ? '-phone' : ''}${dark ? '-dark' : ''}`);
      await page.locator('.sdk-suggestion').waitFor(); await page.locator('.sdk-suggested').scrollIntoViewIfNeeded(); await shot(page, `g13-suggest-${lang}${phone ? '-phone' : ''}${dark ? '-dark' : ''}`);
      if (phone && lang === 'ar') { await page.locator('.sdk-try').scrollIntoViewIfNeeded(); await shot(page, 'g12-ar-phone-try'); }
      await page.context().close();
    }
    const other = await open(`${dashboard}?as=omar`); await other.getByRole('button', { name: 'Calls', exact: true }).waitFor(); assert.equal(await other.getByRole('button', { name: 'AI assistant', exact: true }).count(), 0, 'only managers set it up'); await other.context().close();
  });

  assert.deepEqual(site.errors, []);
  console.log(`${total()} checks passed`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally {
  await (keyBefore ? keyRef.set(keyBefore) : keyRef.delete()); await Promise.all(others.map((ref, at) => (othersBefore[at] ? ref.set(othersBefore[at]) : ref.delete()))); await site.close(); await google.close();
}
process.exit(process.exitCode ?? 0);
