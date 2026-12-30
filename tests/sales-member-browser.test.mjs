// The whole app, with nothing replaced but the connection to Firebase: an account under an admin who was picked for the
// tool, and a team member with the permission. The member must get the page in the menu, as the owner does.
import assert from 'node:assert/strict';
import { db, person, run, start, step, total } from './sales-desk-fixture.mjs';
import { appStylesLater } from './app-styles.mjs';

const admin = await person('Admin', { profile: { role: 'ADMIN' } }), owner = await person('Mona', { profile: { supportParentId: admin.uid } });
const picked = admins => db.doc('settings/platformTools').set({ tools: { 'ai-sales-agent': { enabled: true, status: 'Active', settings: { admins, adminsDefault: 'off' } } }, revision: 1 });
const offered = enabled => db.doc(`settings/platformTools_admin_${admin.uid}`).set({ tools: { 'ai-sales-agent': { enabled, status: enabled ? 'Active' : 'Disabled', settings: {} } }, revision: 1 });
await picked({ [admin.uid]: true }); await offered(true);
await db.doc(`billingSubscriptions/${owner.uid}`).set({ userId: owner.uid, status: 'active', currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000).toISOString(), plan: { name: 'Pro', tools: ['ai-sales-agent', 'crm-pipeline'] } });

const site = await start('sales-member-test', `
import React from 'react'; import { createRoot } from 'react-dom/client';
import { auth, signIn } from '/src/backend/firebase.ts';
await auth.authStateReady();
const who = new URLSearchParams(location.search).get('as');
if (who && auth.currentUser?.email !== who) await signIn(who);
const [{ default: App }, { i18nReady }] = await Promise.all([import('/src/App.tsx'), import('/src/i18n/i18n.ts')]); ${appStylesLater}
await i18nReady; createRoot(document.getElementById('root')).render(React.createElement(App));
`);
const { open, shot } = site;
const member = { name: 'Gasser', email: `gasser-${run}@example.com` };
const menu = page => page.getByRole('link', { name: 'AI Sales Agent' });

try {
  let boss, seller;
  await step('the owner opens the page and adds a salesperson on the Team page', async () => {
    boss = await open(`/dashboard/ai-sales-agent?as=${owner.email}`);
    await boss.getByRole('radio', { name: 'Available', exact: true }).waitFor({ timeout: 45_000 });
    await shot(boss, 'm1-owner-en');
    await boss.goto(`${site.origin}/dashboard/settings/team?addSales=1`);
    const form = boss.getByRole('dialog');
    await form.getByPlaceholder('e.g. Sarah Ahmed').fill(member.name, { timeout: 30_000 });
    await form.locator('input[type=email]').fill(member.email); await form.locator('input[autocomplete=new-password]').fill('test-password-123');
    await form.locator('button[type=submit]').click(); await form.waitFor({ state: 'detached' });
  });

  await step('the salesperson finds the page in the menu, takes calls, and the owner sees them', async () => {
    seller = await open(`/dashboard?as=${member.email}`);
    await menu(seller).click({ timeout: 45_000 });
    await seller.getByRole('radio', { name: 'Available', exact: true }).click();
    await seller.getByRole('radio', { name: 'Available', checked: true }).waitFor();
    await shot(seller, 'm2-member-en');
    await boss.goto(`${site.origin}/dashboard/ai-sales-agent`);
    await boss.getByText('Available: 1').waitFor({ timeout: 30_000 });
    await shot(boss, 'm3-owner-team-en');
  });

  await step('a member who was added before this, when the admin was not written down, gets the page too', async () => {
    const uid = (await db.collection(`settings/team_${owner.tenantId}/members`).get()).docs.find(doc => doc.data().email === member.email).id;
    for (const path of [`settings/team_${owner.tenantId}/members/${uid}`, `settings/teamMemberUid_${uid}`, `settings/teamMember_${member.email}`]) { const { workspaceAdminId, ...before } = (await db.doc(path).get()).data(); assert.equal(workspaceAdminId, admin.uid, path); await db.doc(path).set(before); }
    const again = await open(`/dashboard?as=${member.email}`);
    await menu(again).waitFor({ timeout: 45_000 });
    seller = again;
  });

  await step('when the admin switches the tool off, it leaves the menu of both', async () => {
    await offered(false);
    await menu(boss).waitFor({ state: 'hidden' }); await menu(seller).waitFor({ state: 'hidden' });
    await offered(true); await menu(seller).waitFor();
    await picked({}); await menu(seller).waitFor({ state: 'hidden' }); await menu(boss).waitFor({ state: 'hidden' });
  });
  console.log(`\n${total()} checks passed.`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally { await site.close(); process.exit(); }
