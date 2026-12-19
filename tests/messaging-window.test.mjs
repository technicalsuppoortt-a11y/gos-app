import assert from 'node:assert/strict';
import test from 'node:test';
import { metaMessagingWindow } from '../functions/meta-messaging-window.js';

const HOUR = 3_600_000;
const now = Date.parse('2026-12-19T12:00:00Z');
const wrote = hours => new Date(now - hours * HOUR).toISOString();

test('a person can reply for 7 days only where Human Agent is approved', () => {
  assert.equal(metaMessagingWindow('messenger', wrote(2), now, true).state, 'open');
  const late = metaMessagingWindow('instagram', wrote(25), now, true);
  assert.deepEqual([late.allowed, late.state, late.expiresAt], [true, 'human_agent', now + 143 * HOUR]);
  assert.equal(metaMessagingWindow('messenger', wrote(168), now, true).state, 'closed');
  assert.equal(metaMessagingWindow('messenger', wrote(25), now).state, 'closed');
  assert.equal(metaMessagingWindow('messenger', null, now, true).allowed, false);
});
