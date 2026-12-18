import test from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, checkDraft, fromZone, inZone, postStatus, weekStart } from '../src/pages/content/logic.ts';

const target = status => ({ account_id: status, status });
test('a post is published only when every platform confirmed it', () => {
  const of = (...s) => postStatus({ stage: 'sent', targets: s.map(target) });
  assert.equal(of('published', 'published'), 'published');
  assert.equal(of('published', 'publishing'), 'publishing');
  assert.equal(of('published', 'failed'), 'partial');
  assert.equal(of('failed'), 'failed');
  assert.equal(postStatus({ stage: 'needs_approval', targets: [target('waiting')] }), 'needs_approval');
});

test('times are read and written in the workspace time zone, in winter and summer', () => {
  for (const [date, utc] of [['2026-12-17', '2026-12-17T08:30:00.000Z'], ['2026-07-17', '2026-07-17T07:30:00.000Z']]) {
    assert.equal(fromZone(date, 10, 30, 'Africa/Cairo'), utc);
    assert.deepEqual(inZone(utc, 'Africa/Cairo'), { date, hour: 10, minute: 30 });
  }
  assert.equal(inZone('2026-12-17T23:00:00Z', 'Africa/Cairo').date, '2026-12-18');
  assert.equal(weekStart('2026-12-17'), '2026-12-14');
  assert.equal(weekStart('2026-12-20'), '2026-12-14');
  assert.equal(addMonths('2026-12-31', 1), '2027-01-01');
});

const instagram = { id: 'ig', platform: 'instagram', connection: 'connected', formats: ['image', 'reel'], capabilities: { publish: 'yes' }, limits: { caption: 20, hashtags: 1, image_types: ['image/jpeg'], video_types: ['video/mp4'] } };
const facebook = { ...instagram, id: 'fb', platform: 'facebook', formats: ['image', 'text'], limits: { caption: 500, hashtags: null, image_types: ['image/jpeg', 'image/png'], video_types: [] } };
const draft = { caption: 'Hello', hashtags: [], format: 'image', media: [{ id: 'm', kind: 'image', mime: 'image/png' }], accounts: ['ig', 'fb'], captions: {}, scheduled_at: null };
test('each account is checked against its own limits', () => {
  const both = [instagram, facebook];
  assert.deepEqual(checkDraft(draft, both).map(i => [i.section, i.account_id]), [['media', 'ig']]);
  assert.deepEqual(checkDraft({ ...draft, accounts: ['fb'] }, both), []);
  const long = { ...draft, media: [{ kind: 'image', mime: 'image/jpeg' }], caption: 'x'.repeat(30) };
  assert.deepEqual(checkDraft(long, both).map(i => i.account_id), ['ig']);
  assert.deepEqual(checkDraft({ ...long, captions: { ig: 'short' } }, both), []);
  assert.deepEqual(checkDraft({ ...draft, format: 'text', media: [] }, both).map(i => i.section), ['format']);
  assert.deepEqual(checkDraft({ ...draft, format: null, accounts: ['fb'] }, both).map(i => i.section), ['format']);
  assert.equal(checkDraft({ ...draft, accounts: [], scheduled_at: '2020-01-01T00:00:00Z' }, both).length, 2);
  const expired = { ...facebook, connection: 'expired', capabilities: { publish: 'no_permission' } };
  assert.deepEqual(checkDraft({ ...draft, accounts: ['fb'] }, [expired]).map(i => i.section), ['accounts']);
});
