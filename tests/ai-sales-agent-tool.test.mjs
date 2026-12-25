import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { checkPlatformTool } from '../functions/platform-tools.js';
import { offerableTools, entitledTools, TOOL_IDS } from '../functions/billing-engine.js';

const source = ts.transpileModule(fs.readFileSync(new URL('../src/backend/toolPolicy.ts', import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext } }).outputText;
const { optInToolSource, toolPolicyAllows } = await import(`data:text/javascript,${encodeURIComponent(source)}`);
const on = { enabled: true, status: 'Active' }, off = { enabled: false, status: 'Disabled' }, maintenance = { enabled: true, status: 'Maintenance' };

test('the menu shows AI Sales Agent only after both switches are on', () => {
  assert.equal(optInToolSource(undefined, undefined, 'admin'), 'platform-off', 'nobody has touched it');
  assert.equal(optInToolSource(undefined, on, 'admin'), 'platform-off', 'an admin cannot turn it on before the platform');
  assert.equal(optInToolSource(off, on, 'admin'), 'platform-off', 'the platform can turn it off for everyone');
  assert.equal(optInToolSource(on, undefined, 'admin'), 'admin-off', 'the admin has not turned it on yet');
  assert.equal(optInToolSource(on, off, 'admin'), 'admin-off');
  assert.equal(optInToolSource(on, on, 'admin'), 'admin');
  assert.equal(optInToolSource(on, undefined, ''), 'platform', 'accounts without an admin follow the platform');
  assert.equal(optInToolSource(maintenance, on, 'admin'), 'platform');
});
test('each level can pick who gets it, or leave someone out', async () => {
  const only = (list, picks) => ({ ...on, settings: { [`${list}Default`]: 'off', [list]: picks } }), but = (list, picks) => ({ ...on, settings: { [list]: picks } });
  const check = (platform, admin, owner = { supportParentId: 'a' }) => checkPlatformTool({ doc: path => ({ get: async () => ({ data: () => ({ 'tenants/t': { ownerId: 'x', ...owner }, 'settings/platformTools': { tools: { 'ai-sales-agent': platform } }, 'settings/platformTools_admin_a': { tools: { 'ai-sales-agent': admin } } })[path] }) }) }, 't', 'ai-sales-agent').then(() => true, () => false);
  for (const [platform, admin, expected] of [
    [only('admins', {}), on, false], [only('admins', { a: true }), on, true], [but('admins', { a: false }), on, false], [but('admins', { b: false }), on, true],
    [on, only('accounts', {}), false], [on, only('accounts', { t: true }), true], [on, but('accounts', { t: false }), false], [only('admins', { a: true }), but('accounts', { t: false }), false],
  ]) {
    assert.equal(await check(platform, admin), expected, JSON.stringify([platform, admin]));
    assert.equal(['admin', 'platform'].includes(optInToolSource(platform, admin, 'a', 't')), expected, 'the menu agrees with the server');
  }
  assert.equal(await check(only('admins', {}), on, {}), false, 'accounts with no admin are picked together');
  assert.equal(await check(only('admins', { none: true }), on, {}), true);
  assert.equal(optInToolSource(only('admins', { none: true }), undefined, '', 't'), 'platform');
  assert.equal(optInToolSource(on, but('accounts', { t: false }), 'a'), 'admin', "the admin's own pages stay open");
});
test('a missing record hides AI Sales Agent but leaves the older tools as they were', () => {
  assert.equal(toolPolicyAllows(undefined, '', 'ai-sales-agent'), false);
  assert.equal(toolPolicyAllows(undefined, '', 'crm-pipeline'), true);
});
test('the server applies the same two switches', async () => {
  const check = (records, permission = 'ai-sales-agent') => checkPlatformTool({ doc: path => ({ get: async () => ({ data: () => records[path] }) }) }, 'workspace', permission);
  const tools = value => ({ tools: { 'ai-sales-agent': value } });
  const client = { 'tenants/workspace': { ownerId: 'client', supportParentId: 'admin' } }, direct = { 'tenants/workspace': { ownerId: 'client' } };
  await assert.rejects(check(client));
  await assert.rejects(check({ ...client, 'settings/platformTools': tools(on) }));
  await assert.rejects(check({ ...client, 'settings/platformTools_admin_admin': tools(on) }));
  await assert.rejects(check({ ...client, 'settings/platformTools': tools(on), 'settings/platformTools_admin_admin': tools(off) }));
  await check({ ...client, 'settings/platformTools': tools(on), 'settings/platformTools_admin_admin': tools(on) });
  await check({ ...direct, 'settings/platformTools': tools(on) });
  await check(client, 'crm');
});
test('admins with an older subscription can offer AI Sales Agent in their plans', () => {
  const sub = { status: 'active', plan: { tools: ['crm-pipeline'] } };
  assert.ok(TOOL_IDS.includes('ai-sales-agent'));
  assert.deepEqual(entitledTools(sub), ['crm-pipeline']);
  assert.deepEqual(offerableTools(sub), ['crm-pipeline', 'ai-sales-agent']);
  assert.deepEqual(offerableTools({ ...sub, status: 'expired' }), []);
});
