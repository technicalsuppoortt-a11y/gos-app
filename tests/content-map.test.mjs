import test from 'node:test';
import assert from 'node:assert/strict';
import { outsidePost, stageOf, toAccount, toAgent, toComment, toPost, SERVER_MODE } from '../src/pages/content/map.ts';
import { postStatus } from '../src/pages/content/logic.ts';

const target = (id, status, extra = {}) => ({
  id, account: { id, platform: 'facebook', name: `Page ${id}`, status: 'connected' }, text: null, hashtags: ['sale'], status,
  scheduled_at: '2026-12-20T16:00:00+00:00', platform_post_id: null, permalink: null, published_at: null, error: null, ...extra,
});
const post = (targets, extra = {}) => ({ id: 9, type: 'post', text: 'Hi', status: 'draft', source: 'client', media: [], targets, ...extra });

test('an account says what it can do, and an unknown permission does not block it', () => {
  const ok = { available: true, reason: null, missing_permissions: [] };
  const base = { id: 1, platform: 'instagram', name: 'Shop', external_id: '901', status: 'connected' };
  const a = toAccount({ ...base, capabilities: { publish: { ...ok, available: null }, comments: ok, analytics: ok } });
  assert.equal(a.id, '1');
  assert.equal(a.connection, 'connected');
  assert.equal(a.capabilities.publish, 'yes');
  const missing = toAccount({ ...base, capabilities: { publish: { available: false, reason: 'missing_permission', missing_permissions: ['x'] }, comments: ok, analytics: ok } });
  assert.equal(missing.connection, 'missing_permission');
  assert.equal(toAccount({ ...base, status: 'reconnect_required', capabilities: { publish: ok, comments: ok, analytics: ok } }).connection, 'expired');
});

test("a post's stage and each account's status come from the server's targets", () => {
  assert.equal(stageOf(['draft', 'draft']), 'draft');
  assert.equal(stageOf(['needs_approval', 'scheduled']), 'needs_approval');
  assert.equal(stageOf(['scheduled', 'paused']), 'scheduled');
  assert.equal(stageOf(['paused']), 'on_hold');
  assert.equal(stageOf(['published', 'scheduled']), 'sent');

  const p = toPost(post([target(1, 'published', { platform_post_id: '101_5', permalink: 'https://fb/1' }), target(2, 'failed', { error: { code: 'x', message: 'Refused' } }), target(3, 'needs_check')]));
  assert.equal(p.id, '9');
  assert.deepEqual(p.hashtags, ['#sale']);
  assert.equal(p.format, 'text');
  assert.equal(p.targets[0].link, 'https://fb/1');
  assert.deepEqual(p.targets[1].error, { message: 'Refused', retryable: true });
  assert.equal(p.targets[2].status, 'failed', 'A post waiting for a check is shown with its own message, not as sending forever.');
  assert.equal(postStatus(p), 'partial');
  assert.equal(toPost(post([target(1, 'scheduled')], { type: 'reel', media: [{ id: 4, kind: 'video', name: 'a.mp4', mime: 'video/mp4', size: 1, duration_ms: 12500, url: 'u' }] })).format, 'reel');
});

test('comments find their account and post, also for a Facebook video', () => {
  toAccount({ id: 1, platform: 'facebook', name: 'Shop', external_id: '101', status: 'connected', capabilities: {} });
  toPost(post([target(1, 'published', { platform_post_id: 'v77' })], { id: 12 }));
  const c = toComment({ id: 'c1', channel: 'messenger', post_id: '101_555', video_id: 'v77', route_key: 'messenger:101', from: { id: 'u', name: 'Sara', is_page: false }, message: 'Nice', status: 'open', created_at: '2026-12-01T10:00:00+00:00' });
  assert.equal(c.account_id, '1');
  assert.equal(c.post_id, '12');
  assert.equal(c.author, 'Sara');
});

test('agent modes go to the server and back unchanged', () => {
  for (const mode of ['manual', 'assisted', 'automatic']) assert.equal(toAgent({ mode: SERVER_MODE[mode], paused: false, timezone: 'UTC' }).mode, mode);
  assert.equal(toAgent({ mode: 'off', paused: false, timezone: 'UTC' }).paused, true);
});

test('a post published on the platform itself carries its picture and link to the analytics', () => {
  const row = { post_id: 5, account_id: 1, published_at: null, metrics: {}, source: 'platform', text: 'By phone', preview_url: 'https://cdn/a.jpg', permalink: 'https://ig/p/1' };
  const p = outsidePost(row);
  assert.deepEqual([p.caption, p.link, p.media[0].url], ['By phone', 'https://ig/p/1', 'https://cdn/a.jpg']);
  assert.deepEqual(outsidePost({ ...row, preview_url: null }).media, []);
  assert.equal(outsidePost({ ...row, source: 'client' }), undefined);
});
