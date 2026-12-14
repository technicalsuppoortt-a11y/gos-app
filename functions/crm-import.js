import { randomUUID } from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import { resolveCRMRoute } from './crm-routing.js';

const MAX_BATCH_CONTACTS = 200;
const FIRESTORE_IN_LIMIT = 30;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanText(value, max) {
  if (value === undefined || value === null) return '';
  return String(value).trim().slice(0, max);
}

function cleanTags(value) {
  if (Array.isArray(value)) {
    return [...new Set(value.map(v => cleanText(v, 80)).filter(Boolean))].slice(0, 30);
  }
  if (typeof value === 'string') {
    return [...new Set(value.split(/[;,]/).map(v => cleanText(v, 80)).filter(Boolean))].slice(0, 30);
  }
  return [];
}

function cleanNotes(value) {
  if (Array.isArray(value)) {
    return value.map(v => cleanText(v, 5000)).filter(Boolean).slice(0, 20);
  }
  const single = cleanText(value, 5000);
  return single ? [single] : [];
}

/**
 * Imports a batch of CRM contacts into the tenant's Firestore `leads` collection.
 * Used as a reliable backend path/fallback when external CRM API calls are unreachable.
 */
export async function importCrmContactsRequest(request, { db, workspace, now = () => new Date().toISOString() }) {
  const { root } = await workspace(request, 'crm');
  const input = request.data ?? {};
  const pipelineId = typeof input.pipelineId === 'string' && /^[\w-]{1,150}$/.test(input.pipelineId) ? input.pipelineId : 'main';
  const duplicates = input.duplicates === 'update' ? 'update' : 'skip';

  if (!Array.isArray(input.contacts) || input.contacts.length === 0) {
    throw new HttpsError('invalid-argument', 'Provide at least one contact to import.');
  }
  if (input.contacts.length > MAX_BATCH_CONTACTS) {
    throw new HttpsError('invalid-argument', `Import at most ${MAX_BATCH_CONTACTS} contacts per batch.`);
  }

  const normalized = [];
  for (const raw of input.contacts) {
    if (!raw || typeof raw !== 'object') continue;
    const name = cleanText(raw.name, 150);
    const email = cleanText(raw.email, 254).toLowerCase();
    const phone = cleanText(raw.phone, 60);
    if (!name || !email || !EMAIL_REGEX.test(email)) continue;

    const valueNum = Number(raw.value);
    normalized.push({
      name,
      email,
      phone,
      company: cleanText(raw.company, 150),
      source: cleanText(raw.source, 80) || 'CSV Import',
      owner: cleanText(raw.owner, 120) || 'Unassigned',
      value: Number.isFinite(valueNum) && valueNum >= 0 ? valueNum : 0,
      tags: cleanTags(raw.tags),
      notes: cleanNotes(raw.notes),
    });
  }

  if (normalized.length === 0) {
    return { import: { added: 0, updated: 0, skipped: input.contacts.length }, leads: [] };
  }

  const route = await resolveCRMRoute({ get: ref => ref.get() }, root, { pipelineId });
  const targetPipelineId = pipelineId !== 'main' && route.pipelineId === 'main' ? pipelineId : route.pipelineId;
  const leadsRef = root.collection('leads');
  const uniqueEmails = [...new Set(normalized.map(c => c.email))];
  const existingByEmail = new Map();

  for (let i = 0; i < uniqueEmails.length; i += FIRESTORE_IN_LIMIT) {
    const slice = uniqueEmails.slice(i, i + FIRESTORE_IN_LIMIT);
    const snap = await leadsRef.where('email', 'in', slice).get();
    for (const doc of snap.docs) {
      const data = doc.data() ?? {};
      const docPipeline = typeof data.pipelineId === 'string' && data.pipelineId ? data.pipelineId : 'main';
      if (docPipeline !== targetPipelineId) continue;
      const key = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
      if (key && !existingByEmail.has(key)) {
        existingByEmail.set(key, { id: doc.id, data });
      }
    }
  }

  const timestamp = now();
  const batch = db.batch();
  const savedLeads = [];
  const seenInBatch = new Set();
  let added = 0;
  let updated = 0;
  let skipped = input.contacts.length - normalized.length;

  for (const contact of normalized) {
    const existing = existingByEmail.get(contact.email);
    if (existing) {
      if (duplicates === 'skip') {
        skipped += 1;
        continue;
      }
      const prev = existing.data;
      const mergedTags = [...new Set([...(Array.isArray(prev.tags) ? prev.tags : []), ...contact.tags])];
      const mergedNotes = [...new Set([...(Array.isArray(prev.notes) ? prev.notes : []), ...contact.notes])];
      const patch = {
        pipelineId: targetPipelineId,
        ...(contact.name ? { name: contact.name } : {}),
        ...(contact.phone ? { phone: contact.phone } : {}),
        ...(contact.company ? { company: contact.company } : {}),
        ...(contact.source ? { source: contact.source } : {}),
        ...(contact.owner && contact.owner !== 'Unassigned' ? { owner: contact.owner } : {}),
        ...(contact.value > 0 ? { value: contact.value } : {}),
        ...(mergedTags.length ? { tags: mergedTags } : {}),
        ...(mergedNotes.length ? { notes: mergedNotes } : {}),
        lastActivity: timestamp,
      };
      batch.set(leadsRef.doc(existing.id), patch, { merge: true });
      savedLeads.push({ ...prev, ...patch, id: existing.id });
      updated += 1;
      continue;
    }

    if (seenInBatch.has(contact.email)) {
      skipped += 1;
      continue;
    }
    seenInBatch.add(contact.email);

    const id = randomUUID();
    const record = {
      id,
      name: contact.name,
      email: contact.email,
      phone: contact.phone,
      company: contact.company,
      source: contact.source,
      owner: contact.owner,
      value: contact.value,
      pipelineId: targetPipelineId,
      stage: route.stage,
      lifecycleStage: route.lifecycleStage,
      qualificationStatus: 'Pending',
      bookingStatus: 'Not Scheduled',
      followUpState: 'NEW',
      hasWhatsAppConsent: false,
      hasMessagingConsent: false,
      hasEmailConsent: false,
      tags: contact.tags,
      notes: contact.notes,
      lastActivity: timestamp,
      createdAt: timestamp,
      activities: [
        {
          id: randomUUID(),
          type: 'capture',
          title: 'Lead imported',
          detail: 'Imported from CSV',
          at: timestamp,
        },
      ],
    };
    batch.set(leadsRef.doc(id), record);
    savedLeads.push(record);
    added += 1;
  }

  if (added > 0 || updated > 0) {
    await batch.commit();
  }

  return { import: { added, updated, skipped }, leads: savedLeads };
}
