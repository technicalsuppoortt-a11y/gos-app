// An admin switched to one of their accounts. An agency user is their own second account, so the whole AI Sales Agent
// opens and calls ring. In a normal account they only look.
import assert from 'node:assert/strict';
const { db, eventually, person, startDashboard, step, switchTool, total } = await import('./sales-desk-fixture.mjs');
await switchTool();
const sara = await person('Sara');
await sara.ask('join', { name: 'Sara' }); await sara.ask('saveSettings', { settings: { language: 'en', name: 'Nile Academy' } });
const site = await startDashboard('sales-agent-switch-test', { people: { sara }, owner: sara }), { open, shot } = site;
const path = '/dashboard/ai-sales-agent?as=sara&switched=', looking = 'You are looking at this account as an admin.';
try {
  await step('after a switch to an agency user every tab opens, and the calls can be answered', async () => {
    const page = await open(`${path}agency`); await page.getByRole('radio', { name: 'Available' }).or(page.getByRole('button', { name: 'Available', exact: true })).first().click();
    await eventually(async () => (await db.doc(`salesDesks/${sara.tenantId}/reps/${sara.uid}`).get()).data()?.status === 'available', 'available'); assert.equal(await page.getByText(looking, { exact: false }).count(), 0); await shot(page, 'w1-agency');
    const tab = name => page.locator('.sdk-nav').getByText(name, { exact: true }).click(); await tab('Settings'); await page.getByRole('button', { name: 'Save settings' }).waitFor(); await tab('Sales folder'); await page.getByRole('heading').first().waitFor(); await tab('Calls');
    const { slug } = (await db.doc(`salesDesks/${sara.tenantId}`).get()).data(), guest = await open(`/live/${slug}?lang=en`, { phone: true }); await guest.getByRole('button', { name: 'Start a video call' }).first().click();
    await page.getByRole('button', { name: /^Answer/ }).first().waitFor({ timeout: 20_000 }); await shot(page, 'w2-rings'); await page.getByRole('button', { name: /^Answer/ }).first().click();
    await eventually(async () => (await db.collection(`salesDesks/${sara.tenantId}/calls`).get()).docs.some(call => call.data().status === 'live' && call.data().repUid === sara.uid), 'the call is live', 15_000); await guest.close();
    const arabic = await open(`${path}agency&lang=ar`); await arabic.getByText('متاح', { exact: true }).first().waitFor(); await shot(arabic, 'w3-agency-ar');
  });
  await step('in a normal account the admin only looks', async () => { const page = await open(`${path}user`); await page.getByText(looking, { exact: false }).waitFor(); assert.equal(await page.getByRole('button', { name: 'Available', exact: true }).count(), 0); });
  await step('the same for a super admin', async () => { const page = await open(`${path}agency&by=SUPER_ADMIN`); await page.getByText('The switch to this account', { exact: false }).or(page.getByText(looking, { exact: false })).waitFor(); });
  await step('a switch that did not sign in says so', async () => { const page = await open(`${path}agency&half=1`); await page.getByText('The switch to this account is not complete.', { exact: false }).waitFor(); await shot(page, 'w4-half'); });
  assert.deepEqual(site.errors, []);
  console.log(`ok all ${total()} steps`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally { await site.close(); }
process.exit();
