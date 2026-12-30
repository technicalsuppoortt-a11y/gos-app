// Adding more people who answer calls, from the first click to a ringing phone: the owner presses "Add a salesperson"
// on the AI Sales Agent page, fills in the real Team form, and each new person signs in and takes calls.
import assert from 'node:assert/strict';
import { db, eventually, person, startDashboard, step, switchTool, total } from './sales-desk-fixture.mjs';

await switchTool();
const sara = await person('Sara'), desk = db.doc(`salesDesks/${sara.tenantId}`), run = sara.tenantId.slice(-6).toLowerCase();
// The Team page opens only for an account with a running subscription.
await db.doc(`billingSubscriptions/${sara.uid}`).set({ userId: sara.uid, status: 'active', currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000).toISOString(), plan: { name: 'Pro', tools: ['ai-sales-agent'] } });
const people = { sara, omar: { uid: 'new-1', name: 'Omar Adel', email: `omar.${run}@example.com`, permissions: [] }, lina: { uid: 'new-2', name: 'Lina Samir', email: `lina.${run}@example.com`, permissions: [] } };
const site = await startDashboard('sales-team-test', { people, owner: sara }, { '/src/pages/settings/useModuleAccess.ts': undefined, '/src/backend/workspace.tsx': undefined });
const { open, shot } = site;
const page = '/dashboard/ai-sales-agent', members = () => db.collection(`settings/team_${sara.tenantId}/members`).get().then(all => all.docs.map(doc => doc.data()));

try {
  let owner, slug;
  const add = async ({ name, email }, picture) => {
    await owner.goto(`${site.origin}${page}?tab=settings&part=team&as=sara`);
    await owner.getByRole('link', { name: 'Add a salesperson' }).click();
    const form = owner.getByRole('dialog');
    await form.getByPlaceholder('e.g. Sarah Ahmed').fill(name);
    await form.locator('input[type=email]').fill(email);
    await form.locator('input[autocomplete=new-password]').fill('test-password-123');
    if (picture) await shot(owner, picture);
    assert.equal(await form.getByRole('checkbox', { name: /AI Sales Agent/ }).isChecked(), true);
    if (picture) { await form.getByRole('checkbox', { name: /AI Sales Agent/ }).scrollIntoViewIfNeeded(); await shot(owner, `${picture}-access`); }
    await form.locator('button[type=submit]').click();
    await form.waitFor({ state: 'detached' }).catch(async () => { throw new Error(`The form stayed open: ${await form.locator('[role=alert]').allInnerTexts()}`); });
    await owner.getByText(email).first().waitFor();
  };

  await step('the owner adds two salespeople, each with their own sign-in', async () => {
    owner = await open(`${page}?tab=settings&part=team&as=sara`);
    await owner.getByRole('heading', { name: 'Sales team' }).waitFor();
    await owner.getByRole('heading', { name: 'Sales team' }).scrollIntoViewIfNeeded();
    await shot(owner, 't1-sales-team-en');
    await add(people.omar, 't2-add-form-en');
    await add(people.lina);
    await shot(owner, 't3-team-list-en');
    const saved = (await members()).filter(row => row.role === 'Sales');
    assert.deepEqual(saved.map(row => row.name).sort(), ['Lina Samir', 'Omar Adel']);
    assert.ok(saved.every(row => row.permissions.includes('ai-sales-agent') && row.authUid));
    // Both stand in the sales team before they have signed in.
    await owner.goto(`${site.origin}${page}?tab=settings&part=team&as=sara`); await owner.getByRole('switch', { name: 'Calls ring for Lina Samir' }).waitFor();
    assert.equal(await owner.locator('.sdk-rows li').filter({ hasText: 'Not signed in yet' }).count(), 2); await owner.getByRole('heading', { name: 'Sales team' }).scrollIntoViewIfNeeded(); await shot(owner, 't3b-team-at-once-en');
    await owner.goto(`${site.origin}${page}?as=sara`); await owner.locator('.sdk-team li').filter({ hasText: 'Omar Adel' }).getByText('Not signed in yet').waitFor(); await shot(owner, 't3c-team-now-en');
    slug = (await desk.get()).data().slug;
  });

  await step('each of them opens the page and takes calls', async () => {
    for (const who of ['omar', 'lina']) {
      const mine = await open(`${page}?as=${who}`);
      await mine.getByRole('radio', { name: 'Available', exact: true }).click();
      await mine.getByRole('radio', { name: 'Available', checked: true }).waitFor();
      people[who].page = mine;
    }
    await owner.goto(`${site.origin}${page}?as=sara`);
    await owner.getByRole('radio', { name: 'Available', exact: true }).click();
    await owner.getByText('Available: 3').waitFor();
    await shot(owner, 't4-three-available-en');
    await owner.goto(`${site.origin}${page}?tab=settings&part=team&as=sara`);
    await owner.getByRole('switch', { name: 'Calls ring for Lina Samir' }).waitFor();
    await owner.getByRole('heading', { name: 'Sales team' }).scrollIntoViewIfNeeded();
    await shot(owner, 't5-sales-team-full-en');
    await owner.evaluate(() => window.speak('ar')); await owner.evaluate(() => { document.documentElement.dir = 'rtl'; });
    await owner.getByRole('link', { name: 'أضف موظف مبيعات' }).waitFor();
    await shot(owner, 't5-sales-team-full-ar');
  });

  await step('two visitors at once reach two different people', async () => {
    for (const name of ['Mona', 'Karim']) {
      const visitor = await open(`/live/${slug}?lang=en`);
      await visitor.getByRole('button', { name: /Start a video call/ }).click();
      people[name] = visitor;
    }
    const ringing = await eventually(async () => {
      const calls = (await desk.collection('calls').where('status', '==', 'ringing').get()).docs.map(doc => doc.data());
      return calls.length === 2 && calls;
    }, 'two ringing calls');
    assert.equal(new Set(ringing.flatMap(call => call.ringing)).size, 2);
  });
  assert.deepEqual(site.errors, []);
  console.log(`\n${total()} checks passed.`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally { await site.close(); process.exit(); }
