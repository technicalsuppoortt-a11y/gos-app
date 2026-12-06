import { translateText } from '../../i18n/display';
import type { Directory, LiveRecord } from './live-model';
import { dateValue } from './operations-model';

type Data = Record<string, unknown>;
const object = (value: unknown): Data => value && typeof value === 'object' && !Array.isArray(value) ? value as Data : {};
function text(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value !== 'string') return '';
  const clean = value.trim();
  return /^(?:[-–—]|null|undefined|\[object Object\])$/i.test(clean) ? '' : clean;
}
const firstText = (...values: unknown[]) => values.map(text).find(Boolean) || '';

function summary(value: unknown, depth = 0): string {
  if (depth > 3) return '';
  if (typeof value === 'string') {
    const clean = text(value);
    if (clean.startsWith('[') || clean.startsWith('{')) {
      try { return summary(JSON.parse(clean), depth + 1); } catch { /* Keep a plain-text message. */ }
    }
    return clean;
  }
  if (Array.isArray(value)) return value.map(item => summary(item, depth + 1)).filter(Boolean).slice(0, 5).join(' · ');
  const data = object(value);
  for (const key of ['message', 'description', 'summary', 'reason', 'text', 'details']) {
    const result = summary(data[key], depth + 1);
    if (result) return result;
  }
  return '';
}

const eventLabels: Record<string, string> = {
  'workspace.updated': 'Workspace updated',
  'settings.updated': 'Settings updated',
  'booking.saved': 'Booking saved',
  'booking.cancelled': 'Booking cancelled',
  'copilot.responded': 'Assistant response received',
  'copilot.draft_created': 'Assistant draft created',
};
export function auditEventLabel(type: string): string {
  const readable = type.replace(/[._-]+/g, ' ').trim();
  return translateText(eventLabels[type] || (readable ? readable[0].toUpperCase() + readable.slice(1) : 'Event recorded'));
}

function scopeLabel(value: string): string {
  const resource = value.replace(/^entity:/, '');
  const labels: Record<string, string> = {
    leads: 'Leads', contacts: 'Contacts', assets: 'Assets', pipelines: 'Pipelines',
    calendars: 'Calendars', bookings: 'Bookings', products: 'Products', orders: 'Orders',
    transactions: 'Transactions', conversations: 'Conversations', messages: 'Messages',
    integrations: 'Integrations', settings: 'Settings', workspace: 'Workspace',
  };
  return translateText(labels[resource] || resource);
}

/** Read existing audit formats without changing source documents or exposing arbitrary payload values. */
export function normalizeAuditRecord(record: LiveRecord, workspaceName: string, users: Directory) {
  const data = record.data;
  const containers = [data, object(data.details), object(data.metadata), object(data.payload), object(data.context)];
  const field = (...keys: string[]) => firstText(...containers.flatMap(item => keys.map(key => item[key])));
  const type = field('type', 'event', 'action', 'name') || 'event.recorded';
  const label = auditEventLabel(type);
  const resource = field('scope', 'resource', 'entityType', 'collection');
  const scope = scopeLabel(resource || workspaceName || 'Workspace');
  const actor = object(data.actor ?? object(data.metadata).actor ?? object(data.payload).actor);
  const actorId = firstText(actor.id, actor.uid, field('actorId', 'userId', 'updatedBy', 'createdBy'));
  const actorUser = users[actorId] || {};
  const actorName = firstText(actor.name, actor.displayName, actor.email, field('actorName'), actorUser.name, actorUser.displayName, actorUser.email, data.actor, actorId);
  const target = object(data.target ?? object(data.metadata).target ?? object(data.payload).target);
  const targetName = firstText(field('targetName', 'entityName', 'recordName'), target.name, target.title);
  const entityId = firstText(field('entityId', 'targetId', 'recordId'), target.id);
  const explicit = containers.map(item => summary(item.details) || summary(item.message) || summary(item.description) || summary(item.reason) || summary(item.summary)).find(Boolean);
  const facts: string[] = [];
  if (targetName || entityId) facts.push(`${translateText('Target')}: ${[targetName, entityId && entityId !== targetName ? entityId : ''].filter(Boolean).join(' · ')}`);
  const action = field('action');
  if (action && action !== type) facts.push(`${translateText('Action')}: ${auditEventLabel(action)}`);
  // Field names provide a useful change summary; never dump secret/token-bearing payloads.
  const sensitive = /password|secret|token|credential|authorization|api.?key/i;
  const changes = containers.flatMap(item => {
    const fields = item.changedFields ?? item.updatedFields ?? item.changes;
    return Array.isArray(fields) ? fields.map(text) : Object.keys(object(fields));
  }).filter(key => key && !sensitive.test(key));
  if (changes.length) facts.push(`${translateText('Changed fields')}: ${[...new Set(changes)].slice(0, 8).join(', ')}`);
  if (actorName) facts.push(`${translateText('Actor')}: ${actorName}`);
  if (workspaceName && workspaceName !== scope) facts.push(`${translateText('Workspace')}: ${workspaceName}`);
  const fallback = `${type === 'workspace.updated' ? translateText('Changes saved') : label} · ${scope}`;
  const details = [explicit || fallback, ...facts].join(' · ');
  const at = containers.flatMap(item => ['createdAt', 'at', 'timestamp', 'time', 'updatedAt', 'created_at'].map(key => item[key])).map(dateValue).find(Boolean) || '';
  return { type, label, scope, details, at };
}
