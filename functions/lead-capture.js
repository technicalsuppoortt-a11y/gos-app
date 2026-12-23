import { resolveCRMRoute } from './crm-routing.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';

const validId = value => typeof value === 'string' && /^[\w-]{1,150}$/.test(value);
const hash = value => createHash('sha256').update(value).digest('hex');

export function captureForms(document) {
  const forms = [];
  const visit = (items, page) => {
    for (const item of items ?? []) {
      const isPopupForm =
        item.type === 'Popup' ||
        item.content?.popupEnabled === true ||
        item.content?.popupEnabled === 'true' ||
        item.content?.popupMode === 'form' ||
        item.content?.action === 'popup';
      if ((['Form', 'Contact Form'].includes(item.type) && !item.content?.publishedFormUrl) || isPopupForm) {
        const elementRoute = item.content?.crmPipelineId || item.content?.crmStageId
          ? { pipelineId: item.content.crmPipelineId || 'main', ...(item.content.crmStageId ? { stageId: item.content.crmStageId } : {}) }
          : page.crmRouting?.pipelineId || page.crmRouting?.stageId
            ? { pipelineId: page.crmRouting.pipelineId || 'main', ...(page.crmRouting.stageId ? { stageId: page.crmRouting.stageId } : {}) }
            : undefined;
        forms.push({
          pageId: page.id,
          formId: item.id,
          step: page.name,
          ...(item.content?.customFields ? { fieldSchema: item.content.customFields } : {}),
          ...(elementRoute ? { crmRouting: elementRoute } : {}),
        });
      }
      for (const column of item.children ?? []) {
        let children = Array.isArray(column?.gosNestedArrayV1) ? column.gosNestedArrayV1 : column;
        if (typeof column?.gosNestedArrayV1 === 'string') { try { children = JSON.parse(column.gosNestedArrayV1); } catch { children = []; } }
        if (Array.isArray(children)) visit(children, page);
      }
    }
  };
  for (const page of document?.pages ?? []) visit(page.sections, page);
  return forms;
}

function text(value, max, field) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > max) throw new HttpsError('invalid-argument', `Check the ${field} field and try again.`);
  return value.trim();
}

/** Public callers use the capability embedded in the deployed site. Authenticated
 * previews are resolved through workspace membership, never a caller-supplied tenant. */
export async function captureAssetLeadRequest(request, { db, workspace, now = () => Date.now() }) {
  const input = request.data ?? {};
  const { assetId, pageId, formId, requestId } = input;
  if (![assetId, pageId, formId, requestId].every(validId)) throw new HttpsError('invalid-argument', 'Choose a valid page and form.');
  const name = text(input.name, 150, 'name'), email = text(input.email, 254, 'email').toLowerCase();
  const message = text(input.message, 5000, 'message'), phone = text(input.phone, 60, 'phone');
  if (!name && !email && !phone && !message) throw new HttpsError('invalid-argument', 'Enter your contact details before submitting.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpsError('invalid-argument', 'Enter a valid email address.');
  const customFields = {};
  if (input.customFields && (typeof input.customFields !== 'object' || Array.isArray(input.customFields) || Object.keys(input.customFields).length > 60)) throw new HttpsError('invalid-argument', 'Too many form fields.');
  for (const [key, value] of Object.entries(input.customFields ?? {})) {
    if (!/^[\w-]{1,150}$/.test(key)) throw new HttpsError('invalid-argument', 'Invalid form field.');
    customFields[key] = text(value, 5000, key);
  }
  const preview = input.preview === true;
  let root, actorId = 'visitor';
  if (preview) {
    const scope = await workspace(request, 'funnels');
    root = scope.root;
    actorId = scope.user.uid;
  } else {
    if (!validId(input.tenantId)) throw new HttpsError('permission-denied', 'This form is not available. Refresh the page and try again.');
    if (input.captureToken !== undefined && input.captureToken !== '' && (typeof input.captureToken !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(input.captureToken))) {
      throw new HttpsError('permission-denied', 'This form is not available. Refresh the page and try again.');
    }
    root = db.doc(`tenants/${input.tenantId}`);
  }
  const leadId = hash(`${assetId}/${requestId}`).slice(0, 32);
  const leadRef = root.collection('leads').doc(leadId);
  const contactRef = root.collection('contacts').doc(leadId);
  const eventRef = root.collection('events').doc(`capture-${leadId}`);
  const stateRef = root.collection('hosting').doc(assetId);
  const assetRef = root.collection('assets').doc(assetId);
  const pubSiteRef = db.collection('published_sites').doc(assetId);
  const rateRef = root.collection('captureLimits').doc(hash(`${assetId}/${request.rawRequest?.ip ?? actorId}`));
  const fingerprint = hash(JSON.stringify([pageId, formId, name, email, message, phone, preview, ...(Object.keys(customFields).length ? [customFields] : [])]));
  return db.runTransaction(async tx => {
    const [state, asset, pubSite, existing, limit] = await Promise.all([
      tx.get(stateRef),
      tx.get(assetRef),
      tx.get(pubSiteRef),
      tx.get(leadRef),
      tx.get(rateRef),
    ]);
    if (!asset.exists || asset.data().archived) throw new HttpsError('not-found', 'This form is no longer available.');
    let verifiedViaPublishedSite = false;
    if (!preview) {
      const expected = state.data()?.captureTokenHash;
      if (typeof expected === 'string' && expected.length > 0 && typeof input.captureToken === 'string' && input.captureToken.length > 0) {
        const actual = hash(input.captureToken);
        if (expected.length !== actual.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(actual))) {
          throw new HttpsError('permission-denied', 'This form has changed. Refresh the page and try again.');
        }
      } else if (pubSite.exists && pubSite.data().tenantId === input.tenantId && pubSite.data().funnel?.status === 'Published') {
        const pubToken = pubSite.data()?.capture?.captureToken;
        if (typeof pubToken === 'string' && pubToken.length > 0 && typeof input.captureToken === 'string' && input.captureToken.length > 0) {
          const pubExpected = Buffer.from(hash(pubToken));
          const pubActual = Buffer.from(hash(input.captureToken));
          if (pubExpected.length !== pubActual.length || !timingSafeEqual(pubExpected, pubActual)) {
            throw new HttpsError('permission-denied', 'This form has changed. Refresh the page and try again.');
          }
        }
        verifiedViaPublishedSite = true;
      } else {
        throw new HttpsError('permission-denied', 'This form has changed. Refresh the page and try again.');
      }
    }
    const docForms = captureForms(asset.data().document);
    const allowed = preview || verifiedViaPublishedSite ? docForms : state.data()?.captureForms ?? [];
    const form = allowed.find(item => item.pageId === pageId && item.formId === formId)
      ?? (verifiedViaPublishedSite ? docForms.find(item => item.formId === formId) : undefined);
    if (!form) throw new HttpsError('not-found', 'This form is no longer available.');
    let schema = [];
    try { schema = JSON.parse(form.fieldSchema || '[]'); } catch { throw new HttpsError('failed-precondition', 'Republish this form to receive submissions.'); }
    if (!Array.isArray(schema) || schema.length > 60) throw new HttpsError('failed-precondition', 'Check the form field configuration.');
    const labels = {};
    for (const field of schema) {
      const value = customFields[field.id] || '';
      labels[field.id] = String(field.label || field.id);
      if (field.required && !value.trim()) throw new HttpsError('invalid-argument', `Please answer: ${field.label}`);
      if (field.type === 'email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new HttpsError('invalid-argument', `Enter a valid email for ${field.label}.`);
      if (field.type === 'select' && value && !field.options?.some(option => option.trim() === value)) throw new HttpsError('invalid-argument', `Choose a valid option for ${field.label}.`);
    }

    if (existing.exists) {
      if (existing.data().captureFingerprint !== fingerprint) throw new HttpsError('already-exists', 'This submission has already been processed.');
      return { accepted: true, leadId };
    }
    const timestamp = now(), previous = limit.data();
    const recent = previous && timestamp - previous.windowStart < 60000;
    if (recent && previous.count >= 20) throw new HttpsError('resource-exhausted', 'Too many submissions. Please wait a minute and try again.');
    const configuredRoute = form.crmRouting ?? (preview || verifiedViaPublishedSite ? asset.data().crmRouting : state.data()?.crmRouting);
    const routing = await resolveCRMRoute(tx, root, configuredRoute);
    const createdAt = new Date(timestamp).toISOString();
    const source = asset.data().formAsset ? 'Forms' : asset.data().kind === 'funnel' ? 'Funnel' : 'Website';
    const resolvedName = name || email || phone || 'Website visitor';
    tx.set(rateRef, { windowStart: recent ? previous.windowStart : timestamp, count: recent ? previous.count + 1 : 1 });
    tx.set(leadRef, {
      id: leadId, sourceAssetId: assetId, sourcePageId: pageId, sourceFormId: formId,
      sourceAssetName: String(asset.data().name || '').slice(0, 160), sourceStep: String(form.step || '').slice(0, 160),
      name: resolvedName, email, message, phone, source, preview,
      ...routing, customFields, customFieldLabels: labels,
      owner: 'Unassigned', company: '', value: 0, interest: message, avatar: (resolvedName || 'V').slice(0, 2).toUpperCase(), color: 'lilac',
      bookingStatus: 'Not Scheduled', qualificationStatus: 'Pending', followUpState: 'NEW',
      hasWhatsAppConsent: false, hasMessagingConsent: false, hasEmailConsent: false,
      tags: preview ? ['Preview'] : [], notes: message ? [message] : [],
      activities: [{ id: `capture-${leadId}`, type: 'capture', title: 'Form submitted', detail: `${asset.data().name} · ${form.step}`, at: createdAt }],
      createdAt, lastActivity: createdAt, captureFingerprint: fingerprint,
    });
    tx.set(contactRef, {
      id: leadId,
      leadId,
      sourceAssetId: assetId,
      name: resolvedName,
      email,
      phone,
      company: '',
      source,
      status: 'Active',
      createdAt,
      updatedAt: createdAt,
    }, { merge: true });
    tx.set(eventRef, { id: eventRef.id, type: 'lead.captured', resource: 'assets', resourceId: assetId, sourceAssetId: assetId, leadId, pageId, formId, step: form.step, source, actorId, preview, device: ['desktop', 'tablet', 'mobile'].includes(input.device) ? input.device : 'desktop', createdAt });
    return { accepted: true, leadId };
  });
}
