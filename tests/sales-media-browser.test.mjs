// Media Storage opened from the windows of the sales folder: the real window with its real style sheet, above the form it was
// opened from. The other browser tests use a stand-in for it. Only the account's list of files is made up here.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { db, person, startDashboard, step, switchTool, total } from './sales-desk-fixture.mjs';

await switchTool();
const sara = await person('Sara'), desk = db.doc(`salesDesks/${sara.tenantId}`), read = file => readFile(new URL(`..${file}`, import.meta.url), 'utf8');
const picture = (id, name) => ({ id, tenantId: sara.tenantId, name, mediaType: 'image', status: 'Active', active: true, url: `https://files.example.com/${id}.jpg`, fileFormat: 'JPG', fileSizeBytes: 1_100_000, fileSizeLabel: '1.1 MB', dimensions: '1200 × 1920', tags: [] });
const storage = (await read('/src/backend/mediaStorage.ts'))
  .replace('export function useWorkspaceMediaStorage() {', `const madeUp = { activeItems: ${JSON.stringify([picture('wood', 'Wood'), picture('table', 'Table')])}, items: [], loading: false, error: '' };\nexport function useWorkspaceMediaStorage() { return madeUp as any; }\nexport function realStorage() {`)
  .replace(/export async function createWorkspaceMediaFromUrl\(/, `export const createWorkspaceMediaFromUrl = async (params: any) => ({ ...${JSON.stringify(picture('linked', 'Linked'))}, url: params.url, name: params.name || 'Linked' });\nexport async function realFromUrl(`);
const site = await startDashboard('sales-media-test', { people: { sara }, owner: sara }, { '/src/components/media-storage/WorkspaceMediaPicker.tsx': await read('/src/components/media-storage/WorkspaceMediaPicker.tsx'), '/src/backend/mediaStorage.ts': storage });
const { open, shot } = site;
/** What a finger would really touch in the middle of this button. */
const onTop = button => button.evaluate(node => { const { left, top, width, height } = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(left + width / 2, top + height / 2)); });

try {
  for (const [language, words] of [['ar', { add: 'أضف شريحة', dialog: 'تعديل', library: 'مكتبة الوسائط', insert: 'إدراج', name: 'الاسم', save: 'حفظ' }], ['en', { add: 'Add a slide', dialog: 'Edit', library: 'Media Storage', insert: 'Insert', name: 'Name', save: 'Save' }]]) await step(`a picture from Media Storage lands in a slide (${language})`, async () => {
    const page = await open(`/dashboard/ai-sales-agent?as=sara&tab=folder&lang=${language}`); await page.getByRole('button', { name: words.add }).click();
    const form = page.getByRole('dialog', { name: words.dialog }); await form.getByLabel(words.name, { exact: true }).fill('Our work');
    await form.getByRole('button', { name: words.library }).click(); const card = page.locator('.ms-card').first(), insert = card.getByRole('button', { name: words.insert }); await insert.waitFor(); await page.waitForTimeout(300);
    assert.ok(await onTop(insert), 'the window stands above the form'); assert.ok(await onTop(page.locator('.ms-modal-header button').last())); await shot(page, `m1-media-${language}`);
    await insert.click(); await page.locator('.ms-modal-backdrop').waitFor({ state: 'detached' }); assert.match(await form.locator('.sdk-file input').inputValue(), /^https:\/\/files\.example\.com\/(wood|table)\.jpg$/); await shot(page, `m2-form-${language}`);
    await form.getByRole('button', { name: words.save, exact: true }).click(); await form.waitFor({ state: 'detached' }); assert.match((await desk.get()).data().items.at(-1).url, /files\.example\.com/); await page.close();
  });

  await step('its own form and Escape leave the slide as it is', async () => {
    const before = (await desk.get()).data().items.length, page = await open('/dashboard/ai-sales-agent?as=sara&tab=folder&lang=en'); await page.getByRole('button', { name: 'Add a slide' }).click();
    const form = page.getByRole('dialog', { name: 'Edit' }); await form.getByLabel('Name', { exact: true }).fill('Half written');
    await form.getByRole('button', { name: 'Media Storage' }).click(); await page.locator('.ms-card').first().waitFor(); await page.keyboard.press('Escape'); await page.locator('.ms-modal-backdrop').waitFor({ state: 'detached' }); assert.equal(await form.getByLabel('Name', { exact: true }).inputValue(), 'Half written', 'Escape closes one window, not both');
    await form.getByRole('button', { name: 'Media Storage' }).click(); await page.getByRole('button', { name: 'Add URL' }).click(); const address = page.getByPlaceholder('https://example.com/media/banner.webp'); await address.waitFor(); await page.waitForTimeout(300); assert.ok(await onTop(address), 'its second window stands above the first');
    await address.fill('https://files.example.com/linked.jpg'); await shot(page, 'm3-link-en'); await page.getByRole('button', { name: 'Save Media Link' }).click(); await page.locator('.ms-modal-backdrop').first().waitFor({ state: 'detached' });
    assert.equal(await form.locator('.sdk-file input').inputValue(), 'https://files.example.com/linked.jpg'); assert.equal((await desk.get()).data().items.length, before, 'nothing was saved behind the person\'s back'); await page.close();
  });

  await step('the same from the list itself', async () => {
    const page = await open('/dashboard/ai-sales-agent?as=sara&tab=folder&lang=en'), before = (await desk.get()).data().items.length;
    await page.getByRole('button', { name: 'Add from Media Storage' }).click(); const insert = page.locator('.ms-card').first().getByRole('button', { name: 'Insert' }); await insert.waitFor(); await page.waitForTimeout(300); assert.ok(await onTop(insert)); await insert.click();
    await page.locator('.sdk-rows li', { hasText: 'Image' }).first().waitFor(); assert.equal((await desk.get()).data().items.length, before + 1); await page.close();
  });
  assert.deepEqual(site.errors, []);
  console.log(`\n${total()} checks passed.`);
} catch (error) { await site.report(error); process.exitCode = 1; } finally { await site.close(); process.exit(); }
