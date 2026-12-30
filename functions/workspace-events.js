import { createHash, createHmac } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

function bookingChanges(before, after, bookingId) {
  const row = after ?? before;
  const ids = { bookingId, calendarId: row.calendarId ?? row.calendar_id, leadId: row.leadId ?? row.lead_id };
  if (!after) {
    ids.contactId = row.contactId ?? row.contact_id;
    ids.conversationId = row.conversationId ?? row.conversation_id;
  }
  const changes = [];
  if (!before) changes.push('booking.created');
  if (after?.status === 'Confirmed' && before?.status !== 'Confirmed') changes.push('booking.confirmed');
  if (before && after && before.start !== after.start && Date.parse(before.start) !== Date.parse(after.start)) {
    changes.push('booking.rescheduled');
  }
  if ((!after || after.status === 'Canceled') && before?.status !== 'Canceled') changes.push('booking.canceled');
  if (before?.automationResult == null && typeof after?.automationResult?.passed === 'boolean') {
    changes.push(after.automationResult.passed ? 'booking_answers.passed' : 'booking_answers.failed');
  }
  return changes.map(type => ({ ...ids, type }));
}

// Writers can update only one alias on a document containing both styles.
function transition(before, after, keys) {
  const key = keys.find(k => after[k] != null && after[k] !== before?.[k] && before?.[k] != null);
  const added = keys.find(k => after[k] != null && before?.[k] == null);
  const first = row => keys.map(k => row?.[k]).find(v => v != null);
  if (key) return [before[key], after[key]];
  return [first(before), added ? after[added] : first(after)];
}

function leadChanges(before, after, leadId) {
  if (!after) return [];
  const [oldStageId, stageId] = transition(before, after, ['lifecycleStage', 'lifecycle_stage', 'stage', 'stageId', 'stage_id']);
  const [, pipelineId] = transition(before, after, ['pipelineId', 'pipeline_id']);
  const [owner, nextOwner] = transition(before, after, ['owner', 'ownerId', 'owner_id']);
  const ids = { leadId, pipelineId, stageId };
  const events = [];
  if (!before) events.push({ ...ids, type: 'crm.lead_created' });
  if (before && oldStageId !== stageId) events.push({ ...ids, type: 'crm.stage_changed', oldStageId });
  const tags = row => new Set(Array.isArray(row?.tags) ? row.tags : []);
  const oldTags = tags(before);
  for (const tag of tags(after)) {
    if (typeof tag === 'string' && tag.trim() && !oldTags.has(tag)) events.push({ ...ids, type: 'crm.tag_added', tag });
  }
  if (before && owner !== nextOwner) events.push({ ...ids, type: 'crm.owner_changed' });
  if (after.blockedAutomation?.id && after.blockedAutomation.id !== before?.blockedAutomation?.id) {
    events.push({ type: 'booking_answers.failed', calendarId: after.blockedAutomation.calendarId, leadId });
  }
  return events;
}

export function workspaceEvents(collection, { before, after, id, scope, writeId, occurredAt }) {
  if (!before && !after) return [];
  const diff = { bookings: bookingChanges, leads: leadChanges }[collection];
  const origin = after?.automationOrigin;
  const changed = origin && (!isDeepStrictEqual(origin, before?.automationOrigin)
    || (after.automationWriteId && after.automationWriteId !== before?.automationWriteId));
  if (!diff) return [];
  return diff(before, after, id).map(change => {
    const suffix = change.tag ? ':' + createHash('sha256').update(change.tag).digest('hex') : '';
    const eventId = writeId + ':' + change.type + suffix;
    const event = { eventId, writeId, scope, occurredAt, ...change };
    if (changed) event.automationOrigin = { flowId: origin.flowId, runId: origin.runId, depth: origin.depth };
    return event;
  });
}

export async function forwardWorkspaceWrite(collection, event, { baseUrl, secret, post = fetch }) {
  const changes = workspaceEvents(collection, {
    before: event.data?.before.data(), after: event.data?.after.data(),
    id: event.params.id, scope: event.params.scope, writeId: event.id, occurredAt: event.time,
  });
  for (const change of changes) {
    const body = JSON.stringify(change);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac('sha256', secret).update(timestamp + '.' + body).digest('hex');
    const response = await post(baseUrl.replace(/\/+$/, '') + '/api/v1/internal/workspace-events', {
      method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/json', 'X-Workspace-Timestamp': timestamp, 'X-Workspace-Signature': signature },
    });
    if (!response.ok) throw new Error('Workspace event delivery failed (' + response.status + ')');
  }
}
