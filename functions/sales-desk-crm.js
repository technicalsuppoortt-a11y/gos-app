/** Connects AI Sales Agent calls to the account's existing CRM. The CRM lead is the deal: there is no second customer list. */
import { createHash } from 'node:crypto';
import { logger } from 'firebase-functions';

export const SALES_PIPELINE_ID = 'ai-sales';
export const SALES_SOURCE = 'AI Sales Agent';
// The nine stages the business asked for, on the stage ids the CRM already understands.
export const SALES_STAGES = [
  { id: 'LEAD_CAPTURED', label: 'New Lead', color: '#2396ef' },
  { id: 'CONTACT_CREATED', label: 'Waiting', color: '#f59e0b' },
  { id: 'CONVERSATION', label: 'In Call', color: '#7C5CFC' },
  { id: 'QUALIFIED', label: 'Qualified', color: '#10b981' },
  { id: 'BOOKING_OFFERED', label: 'Offer Presented', color: '#ec4899' },
  { id: 'BOOKING', label: 'Payment / Booking Sent', color: '#6366f1' },
  { id: 'PAYMENT_COMPLETED', label: 'Won', color: '#22c55e' },
  { id: 'FOLLOW_UP_NEEDED', label: 'Follow-up', color: '#64748b' },
  { id: 'CLOSED_LOST', label: 'Lost / No Answer', color: '#ef4444' },
];
/** The stages in the order a sale goes through them. A step that happens by itself never moves a customer back. */
const STEPS = SALES_STAGES.slice(0, 7).map(stage => stage.id);
const RECENT_LEADS = 500;
const hash = value => createHash('sha256').update(value).digest('hex');
const lower = value => String(value ?? '').trim().toLowerCase();

/** One international form for every way a person writes the same number: 010…, +20 10…, 0020 10…. */
export function phoneKey(value, countryCode = '20') {
  const raw = String(value ?? '').trim().replace(/[٠-٩]/g, digit => '٠١٢٣٤٥٦٧٨٩'.indexOf(digit)).replace(/[۰-۹]/g, digit => '۰۱۲۳۴۵۶۷۸۹'.indexOf(digit));
  let digits = raw.replace(/\D/g, '');
  if (digits.length < 7) return '';
  if (raw.startsWith('+')) return digits;
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0')) return countryCode + digits.replace(/^0+/, '');
  if (digits.startsWith(countryCode) && digits.length >= countryCode.length + 8) return digits;
  return digits.length <= 10 ? countryCode + digits : digits;
}

/** The customer in this account who has this phone or email, or nothing. Archived customers still count. */
export async function findLead(root, { phone, email }, countryCode) {
  const leads = root.collection('leads'), key = phoneKey(phone, countryCode), mail = lower(email);
  if (key) {
    const local = key.startsWith(countryCode) ? key.slice(countryCode.length) : key;
    const forms = [...new Set([String(phone).trim(), key, `+${key}`, `00${key}`, `0${local}`, local])];
    const [byPhone, byKey] = await Promise.all([leads.where('phone', 'in', forms).limit(1).get(), leads.where('phoneKey', '==', key).limit(1).get()]);
    const found = byKey.docs[0] ?? byPhone.docs[0];
    if (found) return found;
  }
  if (mail) {
    const found = (await leads.where('email', '==', mail).limit(1).get()).docs[0];
    if (found) return found;
  }
  if (!key) return null;
  // Numbers typed with spaces or dashes don't match the forms above, so the newest customers are compared one by one.
  const recent = await leads.orderBy('createdAt', 'desc').limit(RECENT_LEADS).select('phone').get();
  return recent.docs.find(doc => phoneKey(doc.data().phone, countryCode) === key) ?? null;
}

async function ensurePipeline(tx, root) {
  const ref = root.collection('pipelines').doc(SALES_PIPELINE_ID);
  const saved = await tx.get(ref);
  return saved.exists ? null : { ref, data: { id: SALES_PIPELINE_ID, name: SALES_SOURCE, stages: SALES_STAGES, createdAt: new Date().toISOString() } };
}

const activity = (call, { type, kind = 'call', title, detail }, at) => ({ id: `sales-${call.id.slice(0, 12)}-${type}`, type: kind, title, detail, at, salesCallId: call.id });

/**
 * Links a call to its customer and records what happened. A new customer goes into the AI Sales Agent pipeline.
 * A customer the account already has keeps their own pipeline and stage, and only gains the call.
 * With `forward`, the stage only changes when it is further along than the customer already is.
 * Returns the lead id, or '' when there is nothing to identify the visitor by and nobody answered.
 */
export async function recordInCrm(db, tenantId, call, { stage, forward = false, event, value, rep, extra = {}, countryCode, now }) {
  const root = db.doc(`tenants/${tenantId}`);
  const visitor = call.visitor ?? {}, at = new Date(now).toISOString();
  // Someone who sent a form just before the call is already in the CRM. The call belongs to that record.
  const known = call.formLead ? { id: call.formLead } : visitor.phone || visitor.email ? await findLead(root, visitor, countryCode) : null;
  const key = phoneKey(visitor.phone, countryCode) || lower(visitor.email);
  const ownId = hash(`sales/${tenantId}/${call.id}`).slice(0, 32);
  const leadId = known?.id ?? (key ? hash(`sales/${tenantId}/${key}`).slice(0, 32) : call.leadId || ownId);
  const leadRef = root.collection('leads').doc(leadId), contactRef = root.collection('contacts').doc(leadId);
  // The visitor gave their number after the call had already started, and we know that number.
  const replaced = call.leadId && call.leadId !== leadId && call.leadId === ownId ? root.collection('leads').doc(ownId) : null;
  return db.runTransaction(async tx => {
    const [leadDoc, contactDoc, pipeline, oldDoc] = await Promise.all([tx.get(leadRef), tx.get(contactRef), ensurePipeline(tx, root), replaced ? tx.get(replaced) : null]);
    const lead = leadDoc.data(), old = oldDoc?.data();
    const line = activity(call, event, at);
    const past = [...(old?.activities ?? []), ...(lead?.activities ?? [])].filter(item => item.id !== line.id);
    const name = visitor.name || lead?.name || old?.name || visitor.phone || visitor.email || 'Website visitor';
    if (pipeline) tx.set(pipeline.ref, pipeline.data);
    // The salesperson who answered becomes the owner, unless the customer already has one.
    const owned = !rep || lead?.assignedTo || lead?.owner && lead.owner !== 'Unassigned';
    const shared = {
      ...extra, ...(owned ? {} : { owner: rep.name, assignedTo: rep.uid, assignedAgentName: rep.name }),
      ...(visitor.phone && !lead?.phone ? { phone: visitor.phone } : {}), ...(visitor.phone ? { phoneKey: phoneKey(visitor.phone, countryCode) } : {}),
      ...(visitor.email && !lead?.email ? { email: lower(visitor.email) } : {}),
      ...(value ? { value, currency: event.currency } : {}),
      salesCallId: call.id, activities: [line, ...past].slice(0, 200), lastActivity: at, updatedAt: at,
    };
    if (lead) {
      const ours = lead.pipelineId === SALES_PIPELINE_ID;
      tx.set(leadRef, {
        ...shared,
        ...(visitor.name && (!lead.name || lead.name === 'Website visitor') ? { name: visitor.name } : {}),
        ...(ours && stage && (!forward || STEPS.indexOf(stage) > STEPS.indexOf(lead.stage)) ? { stage, lifecycleStage: stage } : {}),
      }, { merge: true });
    } else {
      const source = call.source ?? {};
      tx.set(leadRef, {
        id: leadId, name, email: lower(visitor.email), phone: visitor.phone ?? '', company: '', source: SALES_SOURCE,
        sourceAssetName: source.title || source.page || '', ...(source.assetId ? { sourceAssetId: source.assetId } : {}),
        ...(source.utm_source ? { utmSource: source.utm_source } : {}), ...(source.utm_campaign ? { campaign: source.utm_campaign } : {}),
        ...(Object.keys(source).length ? { attribution: source } : {}),
        pipelineId: SALES_PIPELINE_ID, stage: stage ?? 'LEAD_CAPTURED', lifecycleStage: stage ?? 'LEAD_CAPTURED',
        owner: 'Unassigned', value: 0, interest: '', avatar: name.slice(0, 2).toUpperCase(), color: 'lilac',
        bookingStatus: 'Not Scheduled', qualificationStatus: 'Pending', followUpState: 'NEW',
        hasWhatsAppConsent: false, hasMessagingConsent: false, hasEmailConsent: false, tags: [], notes: old?.notes ?? [],
        createdAt: old?.createdAt ?? at, ...shared,
      });
      tx.set(root.collection('events').doc(`capture-${leadId}`), { id: `capture-${leadId}`, type: 'lead.captured', resource: 'salesCalls', resourceId: call.id, leadId, source: SALES_SOURCE, actorId: 'visitor', preview: false, createdAt: at });
    }
    if (!contactDoc.exists) {
      tx.set(contactRef, { id: leadId, leadId, name, email: lower(visitor.email) || lead?.email || '', phone: visitor.phone || lead?.phone || '', company: '', source: lead?.source ?? SALES_SOURCE, status: 'Active', createdAt: at, updatedAt: at });
    } else if (visitor.phone || visitor.email || visitor.name) {
      const saved = contactDoc.data();
      tx.set(contactRef, { ...(!saved.phone && visitor.phone ? { phone: visitor.phone } : {}), ...(!saved.email && visitor.email ? { email: lower(visitor.email) } : {}), ...(visitor.name && saved.name === 'Website visitor' ? { name: visitor.name } : {}), updatedAt: at }, { merge: true });
    }
    if (replaced && old) {
      tx.delete(replaced);
      tx.delete(root.collection('contacts').doc(ownId));
    }
    return leadId;
  });
}

/** Records as they are saved, with every time as a plain number. */
export const fromStore = row => Object.fromEntries(Object.entries(row ?? {}).map(([key, value]) => [key, typeof value?.toMillis === 'function' ? value.toMillis() : value]));
export const callFrom = doc => ({ ...fromStore(doc.data()), id: doc.id });

/** The CRM is updated after the call itself is safe. A CRM problem never breaks a call; the next step on the call tries again. */
export async function syncCrm(db, tenantId, desk, call, now, details) {
  try {
    const leadId = await recordInCrm(db, tenantId, call, { countryCode: desk.countryCode, now, ...details, event: { currency: desk.currency, ...details.event } });
    // Orders and bookings are matched to their call by these.
    const contactKeys = [phoneKey(call.visitor?.phone, desk.countryCode), call.visitor?.email?.toLowerCase()].filter(Boolean);
    if (leadId !== call.leadId || contactKeys.join() !== (call.contactKeys ?? []).join()) await db.doc(`salesDesks/${tenantId}/calls/${call.id}`).set({ leadId, contactKeys }, { merge: true });
    Object.assign(call, { leadId, contactKeys });
    return leadId;
  } catch (error) {
    logger.error('AI Sales Agent could not update the CRM.', { tenantId, callId: call.id, problem: error.message });
    return call.leadId ?? '';
  }
}
