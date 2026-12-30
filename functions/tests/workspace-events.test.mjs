import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { draftToGraph } from '../ai-flow-draft.js';
import { forwardWorkspaceWrite, workspaceEvents } from '../workspace-events.js';

const meta = { scope: 'workspace-u', id: 'doc', writeId: 'w', occurredAt: '2030-01-01T10:00:00Z' };
const diff = (collection, before, after) => workspaceEvents(collection, { ...meta, before, after });
const types = (...args) => diff(...args).map(event => event.type);
const booking = { status: 'Confirmed', calendarId: 'c', start: meta.occurredAt, automationResult: { passed: true } };

test('booking transitions include initial confirmation, first evaluation and deletion', () => {
  assert.deepEqual(types('bookings', null, booking), ['booking.created', 'booking.confirmed', 'booking_answers.passed']);
  const pending = { ...booking, status: 'Pending', automationResult: null };
  assert.deepEqual(types('bookings', null, pending), ['booking.created']);
  assert.deepEqual(types('bookings', pending, { ...booking, automationResult: { passed: false } }), ['booking.confirmed', 'booking_answers.failed']);
  assert.deepEqual(types('bookings', booking, { ...booking, start: '2030-01-02T10:00:00Z' }), ['booking.rescheduled']);
  assert.deepEqual(types('bookings', booking, { ...booking, start: '2030-01-01T10:00:00.000Z', automationResult: { passed: false } }), []);
  const canceled = { ...booking, status: 'Canceled' };
  assert.deepEqual(types('bookings', booking, canceled), ['booking.canceled']);
  assert.deepEqual(types('bookings', booking, null), ['booking.canceled']);
  assert.deepEqual(types('bookings', canceled, null), []);
  const [deleted] = diff('bookings', { ...booking, conversation_id: 'thread', contactId: 'person', email: 'hidden', whatsapp: 'hidden' }, null);
  assert.equal(deleted.conversationId, 'thread');
  assert.equal(deleted.contactId, 'person');
  assert.ok(!JSON.stringify(deleted).includes('hidden'));
});

test('only newly blocked automation emits an answer event', () => {
  const row = { type: 'booking.pending_screening', resourceId: 'l' };
  assert.deepEqual(types('events', null, row), []);
  row.automationCalendarId = 'c';
  assert.deepEqual(types('events', null, row), []);
  assert.deepEqual(types('events', row, row), []);
  const lead = { blockedAutomation: { calendarId: 'c', id: 'unique' } };
  assert.deepEqual(types('leads', {}, lead), ['booking_answers.failed']);
  assert.deepEqual(types('leads', lead, lead), []);
  const [retry] = diff('leads', lead, { blockedAutomation: { calendarId: 'c', id: 'new' } });
  assert.equal(retry.type, 'booking_answers.failed');
  assert.equal(retry.calendarId, 'c');
  assert.equal(retry.leadId, meta.id);
});

test('lead aliases, unique added tags, privacy and changed origin', () => {
  const before = { lifecycle_stage: 'a', pipeline_id: 'p', tags: ['old'], owner: 'private' };
  const automationOrigin = { flowId: 'f', runId: 1, depth: 1 };
  const after = { lifecycleStage: 'b', stage: 'b', pipelineId: 'p', tags: ['old', 'x', 'x', 'y'], owner: 'private2',
    email: 'private', phone: 'private', name: 'private', automationOrigin };
  assert.deepEqual(types('leads', null, { ...before, tags: [] }), ['crm.lead_created']);
  assert.deepEqual(types('leads', before, null), []);
  const events = diff('leads', before, after);
  assert.deepEqual(events.map(e => e.type), ['crm.stage_changed', 'crm.tag_added', 'crm.tag_added', 'crm.owner_changed']);
  assert.equal(new Set(events.map(e => e.eventId)).size, 4);
  assert.equal(events[0].oldStageId, 'a');
  assert.equal(events[0].stageId, 'b');
  assert.equal(events[0].pipelineId, 'p');
  assert.deepEqual(events[0].automationOrigin, automationOrigin);
  assert.ok(!JSON.stringify(events).includes('private'));
  assert.deepEqual(diff('leads', before, after), events);
  assert.deepEqual(types('leads', after, { ...after, lifecycle_stage: 'b' }), []);
  assert.deepEqual(types('leads', before, { ...before, lifecycleStage: 'b' }), ['crm.stage_changed']);
  assert.deepEqual(types('leads', after, { ...after, lifecycle_stage: 'c' }), ['crm.stage_changed']);
  const [changed] = diff('leads', after, { ...after, stage: 'c' });
  assert.equal(changed.stageId, 'c');
  assert.equal(changed.automationOrigin, undefined);
  const [second] = diff('leads', { ...after, automationWriteId: 'a' }, { ...after, automationWriteId: 'b', stage: 'c' });
  assert.deepEqual(second.automationOrigin, automationOrigin);
});

test('ignored writes do no IO and delivery signs the exact bytes and propagates failure', async () => {
  const event = { params: meta, id: 'w', time: meta.occurredAt, data: { before: { data: () => booking }, after: { data: () => booking } } };
  let calls = 0;
  const deps = { baseUrl: 'https://example.invalid/', secret: 's', post: async (url, { headers, body }) => {
    calls++;
    assert.equal(url, 'https://example.invalid/api/v1/internal/workspace-events');
    assert.equal(headers['X-Workspace-Signature'], createHmac('sha256', 's').update(headers['X-Workspace-Timestamp'] + '.' + body).digest('hex'));
    return { ok: false, status: 503 };
  } };
  await forwardWorkspaceWrite('bookings', event, deps);
  assert.equal(calls, 0);
  event.data.after.data = () => null;
  await assert.rejects(forwardWorkspaceWrite('bookings', event, deps), /503/);
  assert.equal(calls, 1);
});

test('draft conversion preserves event triggers', () => {
  for (const trigger of [{ type: 'crm', event: 'lead_created' }, { type: 'booking', event: 'confirmed' }, { type: 'booking_answers', result: 'passed' }]) {
    assert.deepEqual(draftToGraph({ trigger }).triggers, [trigger]);
  }
});
