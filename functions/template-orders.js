import { createHash } from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import { convertMoney, round4, WALLET_CURRENCY, EXCHANGE_RATES } from './billing-engine.js';

const currencies = ['USD', 'EUR', 'GBP', 'EGP', 'SAR', 'AED'];
const fail = (code, message) => { throw new HttpsError(code, message); };
const id = value => typeof value === 'string' && /^[\w-]{1,180}$/.test(value) ? value : fail('invalid-argument', 'Invalid reference.');
const hash = value => createHash('sha256').update(value).digest('hex');
const entitlementPath = (buyerId, source, templateId) => `templateEntitlements/${hash(`${buyerId}:${source}:${templateId}`)}`;
const priceOf = value => value?.pricingType === 'paid' ? Number(value.price) : 0;
const parentOf = user => user.role === 'ADMIN' ? user.uid : String(user.supportParentId || (user.accountType === 'agency' ? user.billingOwnerId || user.createdBy || user.ownerId : '') || '');
const platform = user => ['SUPER_ADMIN', 'PLATFORM_ADMIN'].includes(user.role);
const pricing = value => {
  const price = priceOf(value), currency = value?.currency || 'USD';
  if (!Number.isFinite(price) || price < 0 || price > 1000000 || value?.pricingType === 'paid' && price < 0.01 || !currencies.includes(currency)) fail('invalid-argument', 'Invalid template price or currency.');
  return { pricingType: price ? 'paid' : 'free', price: Math.round(price * 100) / 100, currency };
};

export async function templateOrdersRequest(request, { actor, db }) {
  const account = await actor(request), data = request.data || {};
  const user = { ...account, role: String(account.role || '').toUpperCase() };
  if (!['USER', 'ADMIN', 'SUPER_ADMIN', 'PLATFORM_ADMIN', 'OWNER'].includes(user.role)) fail('permission-denied', 'This account cannot purchase or manage templates.');
  if (data.operation === 'decision') {
    const orderId = id(data.orderId), decision = data.decision;
    if (!['approved', 'rejected', 'refunded'].includes(decision)) fail('invalid-argument', 'Invalid decision.');
    return db.runTransaction(async tx => {
      const ref = db.doc(`templateOrders/${orderId}`), snap = await tx.get(ref), order = snap.data();
      if (!order || !(platform(user) && order.providerId === 'platform' || user.role === 'ADMIN' && order.providerId === user.uid)) fail('permission-denied', 'This order belongs to another provider.');
      if (order.status === decision) return { orderId, status: decision };
      if (decision === 'approved' && (order.paymentType || 'manual') !== 'manual') fail('failed-precondition', 'Instant payments unlock only after server-verified payment.');
      if (!(order.status === 'pending' && ['approved', 'rejected'].includes(decision) || order.status === 'approved' && decision === 'refunded')) fail('failed-precondition', 'The order status has changed.');
      const entitlementRef = db.doc(entitlementPath(order.buyerId, order.source, order.templateId));
      const entitlement = (await tx.get(entitlementRef)).data();
      const note = String(data.note || '').trim().slice(0, 1000), now = new Date().toISOString();
      tx.update(ref, { status: decision, note, reviewedBy: user.uid, reviewedAt: now });
      const grants = { ...(entitlement?.grants || {}), [orderId]: decision === 'approved' };
      if (decision === 'approved' || decision === 'refunded') tx.set(entitlementRef, { buyerId: order.buyerId, templateId: order.templateId, source: order.source, grants, active: Object.values(grants).some(Boolean), updatedAt: now });
      tx.set(db.collection('templateOrderAudit').doc(), { orderId, providerId: order.providerId, actorId: user.uid, from: order.status, to: decision, note, createdAt: now });
      return { orderId, status: decision };
    });
  }
  const templateId = id(data.templateId), source = data.source;
  if (!['catalog', 'admin'].includes(source)) fail('invalid-argument', 'Invalid template source.');
  return db.runTransaction(async tx => {
    const templateRef = db.doc(`${source === 'admin' ? 'adminTemplates' : 'templateCatalog'}/${templateId}`);
    const snap = await tx.get(templateRef), template = snap.data();
    if (!template) fail('not-found', 'Template unavailable.');
    const parent = parentOf(user);
    if (source === 'admin' && template.ownerUid !== parent && template.ownerUid !== user.uid && !platform(user)) fail('permission-denied', 'Template belongs to another agency.');
    const settingsRef = parent ? db.doc(`adminTemplateSettings/${id(parent)}`) : null;
    const settings = settingsRef ? (await tx.get(settingsRef)).data() || {} : {};
    if (data.operation === 'pricing') {
      if (user.role !== 'ADMIN' || source !== 'catalog' || !settingsRef) fail('permission-denied', 'Only an admin can set pricing for their users.');
      if (data.adminId !== undefined && data.adminId !== user.uid) fail('permission-denied', 'Pricing belongs to the authenticated admin only.');
      const value = pricing(data);
      tx.set(settingsRef, { pricing: { ...settings.pricing, [templateId]: value } }, { merge: true });
      return { ...value, adminId: user.uid, templateId };
    }
    const providerId = source === 'admin' ? template.ownerUid : parent && settings.pricing?.[templateId] ? parent : 'platform';
    const value = pricing(source === 'catalog' && parent && settings.pricing?.[templateId] ? settings.pricing[templateId] : template);
    const owner = user.uid === providerId || platform(user) || user.role === 'ADMIN' && source === 'catalog';
    if (!owner && (template.active === false || template.status === 'Draft' || source === 'catalog' && settings.hiddenGeneral?.includes(templateId))) fail('failed-precondition', 'Template unavailable.');
    const orderId = hash(`${user.uid}:${providerId}:${source}:${templateId}`), orderRef = db.doc(`templateOrders/${orderId}`);
    const order = (await tx.get(orderRef)).data();
    const entitlement = (await tx.get(db.doc(entitlementPath(user.uid, source, templateId)))).data();
    // Grants are tied to the provider-specific order; another admin's purchase cannot unlock this price.
    const unlocked = owner || !value.price || entitlement?.grants?.[orderId] === true || order?.status === 'approved';
    if (data.operation === 'access') return { ...value, providerId, orderId, unlocked, status: order?.status || '', paymentType: order?.paymentType || '', paymentProvider: order?.paymentProvider || '', attempt: order?.attempt || 0 };
    if (data.operation === 'use') {
      if (!unlocked) fail('permission-denied', 'Purchase this template before using it.');
      const eventId = hash(`${user.uid}:${id(data.requestId)}`), eventRef = db.doc(`templateUsageEvents/${eventId}`), event = await tx.get(eventRef);
      if (!event.exists) {
        tx.set(eventRef, { templateId, source, providerId: parent || providerId, buyerId: user.uid, createdAt: new Date().toISOString() });
        tx.update(templateRef, { popularity: FieldValue.increment(1) });
      }
      return { unlocked: true };
    }
    if (data.operation !== 'purchase') fail('invalid-argument', 'Invalid operation.');
    if (unlocked) return { ...value, providerId, orderId, unlocked: true };
    if (order?.status === 'pending') return { ...pricing(order), providerId, orderId, unlocked: false, status: 'pending', paymentType: order.paymentType || 'manual', paymentProvider: order.paymentProvider || '', attempt: order.attempt };
    const buyerNote = String(data.buyerNote || '').trim().slice(0, 1000);
    if (data.paymentMethod === 'wallet') {
      const walletRef = db.doc(`communicationWallets/${user.uid}`), wallet = (await tx.get(walletRef)).data();
      const currency = wallet?.currency || WALLET_CURRENCY;
      if (!wallet || wallet.ownerId !== user.uid || wallet.providerId !== providerId || !EXCHANGE_RATES[currency]) fail('failed-precondition', 'Wallet unavailable.');
      const charge = convertMoney(value.price, value.currency, currency), balance = Number(wallet.balance), held = Number(wallet.held || 0);
      if (!Number.isFinite(balance) || !Number.isFinite(held) || charge <= 0 || round4(balance - held) < charge) fail('failed-precondition', 'Insufficient wallet balance.');
      const now = new Date().toISOString(), nextBalance = round4(balance - charge), attempt = (order?.attempt || 0) + 1;
      tx.update(walletRef, { balance: nextBalance, lifetimeSpent: round4((Number(wallet.lifetimeSpent) || 0) + charge), lowBalance: round4(nextBalance - held) < (wallet.lowBalanceThreshold || 0), updatedAt: now });
      const ledgerId = `template_${orderId}_${attempt}`;
      tx.set(db.doc(`communicationLedger/${ledgerId}`), { id: ledgerId, wallet_id: user.uid, subscriber_id: user.uid, tenant_id: wallet.providerId, business_id: null, channel: null, provider: null, provider_account_id: null, provider_event_id: null, message_id: null, category: null, quantity: 0, unit_cost: 0, provider_cost: 0, customer_charge: 0, margin: 0, currency, recipient_country: null, status: 'confirmed', direction: 'debit', amount: -charge, balance_after: nextBalance, actor_id: user.uid, created_at: now, updated_at: now, usage_type: 'template_purchase', description: `Template · ${template.name}`, counterparty_id: providerId, ref_type: 'template_order', ref_id: orderId, payment_method: 'From Wallet' });
      tx.set(orderRef, { id: orderId, templateId, source, templateName: template.name, buyerId: user.uid, buyerEmail: user.email || '', providerId, ...value, status: 'approved', paymentMethod: 'From Wallet', paymentType: 'wallet', paymentProvider: 'wallet', reference: '', receiptUrl: '', buyerNote, walletCharged: charge, walletCurrency: currency, createdAt: now, reviewedAt: now, reviewedBy: 'wallet-instant', attempt });
      tx.set(db.doc(entitlementPath(user.uid, source, templateId)), { buyerId: user.uid, templateId, source, grants: { ...(entitlement?.grants || {}), [orderId]: true }, active: true, updatedAt: now });
      tx.set(db.collection('templateOrderAudit').doc(), { orderId, providerId, actorId: user.uid, from: order?.status || '', to: 'approved', createdAt: now });
      return { ...value, providerId, orderId, unlocked: true, status: 'approved', paymentType: 'wallet' };
    }
    const provider = providerId === 'platform' ? null : (await tx.get(db.doc(`users/${providerId}`))).data();
    const tenantId = provider?.tenantId || providerId;
    const methodPaths = providerId === 'platform' ? ['settings/paymentMethods', 'settings/paymentMethods_super_admin'] : [`tenants/${id(tenantId)}/paymentMethods/config`, `tenants/${id(providerId)}/paymentMethods/config`, `settings/paymentMethods_admin_${id(providerId)}`];
    const configs = await Promise.all(methodPaths.map(path => tx.get(db.doc(path))));
    const methods = configs.find(snap => Array.isArray(snap.data()?.methods))?.data()?.methods || [];
    const method = methods.find(method => method.id === data.paymentMethod && method.enabled && (method.type === 'manual' || method.type === 'gateway' && ['stripe', 'paymob'].includes(method.provider)));
    if (!method) fail('failed-precondition', 'Choose an enabled payment method.');
    const reference = String(data.reference || '').trim();
    if (method.type === 'manual' && (!reference || reference.length > 180)) fail('invalid-argument', 'Provide a payment reference.');
    const receiptUrl = String(data.receiptUrl || '');
    if (method.type === 'manual' && !receiptUrl) fail('invalid-argument', 'Upload a payment receipt.');
    if (receiptUrl && (!receiptUrl.startsWith('https://firebasestorage.googleapis.com/') || !decodeURIComponent(receiptUrl).includes(`/billingReceipts/${user.uid}/`))) fail('invalid-argument', 'Invalid receipt.');
    const now = new Date().toISOString();
    tx.set(orderRef, { id: orderId, templateId, source, templateName: template.name, buyerId: user.uid, buyerEmail: user.email || '', providerId, ...value, status: 'pending', paymentMethod: method.name, paymentType: method.type, paymentProvider: method.provider, reference, receiptUrl, buyerNote, createdAt: now, attempt: (order?.attempt || 0) + 1 });
    if (method.type === 'manual') {
      const notificationId = `template_${orderId}_${(order?.attempt || 0) + 1}`;
      tx.set(db.doc(`templateOrderNotifications/${notificationId}`), { id: notificationId, providerId, tenantId: providerId, type: 'system', category: 'System', recipientIds: providerId === 'platform' ? ['owner'] : [providerId], recipientEmails: [], titleEn: 'Template payment awaiting review', titleAr: 'دفعة قالب بانتظار المراجعة', titleNl: 'Sjabloonbetaling wacht op beoordeling', titleDe: 'Vorlagenzahlung wartet auf Prüfung', detailEn: `${user.email || user.uid} · ${template.name}`, detailAr: `${user.email || user.uid} · ${template.name}`, deepLink: '/admin/templates?library=orders', readBy: [], createdAt: now });
    }
    tx.set(db.collection('templateOrderAudit').doc(), { orderId, providerId, actorId: user.uid, from: order?.status || '', to: 'pending', createdAt: now });
    return { ...value, providerId, orderId, unlocked: false, status: 'pending', paymentType: method.type, paymentProvider: method.provider, attempt: (order?.attempt || 0) + 1 };
  });
}

/** Gateway creation validates the server quote and the payment owner. */
export async function validateTemplateGateway(db, user, data, owner, gateway) {
  const orderId = id(data.templateOrderId), order = (await db.doc(`templateOrders/${orderId}`).get()).data();
  if (!order || order.buyerId !== user.uid || order.status !== 'pending' || order.paymentType !== 'gateway' || order.paymentProvider !== gateway || order.attempt !== Number(data.templateOrderAttempt)) fail('permission-denied', 'Invalid template payment request.');
  const provider = owner.scope === 'super_admin' ? 'platform' : owner.ownerId;
  if (provider !== order.providerId || owner.scope !== (order.providerId === 'platform' ? 'super_admin' : 'admin') || Number(data.amount) !== order.price || String(data.currency).toUpperCase() !== order.currency) fail('invalid-argument', 'The template checkout quote does not match.');
  return { templateOrderId: orderId, templateOrderAttempt: order.attempt };
}

/** Called only from a verified gateway transaction, before it queues writes. */
export async function templateGatewayWrites(db, tx, record, payment) {
  const orderId = id(record.templateOrderId), order = (await tx.get(db.doc(`templateOrders/${orderId}`))).data();
  const provider = record.ownerScope === 'super_admin' ? 'platform' : record.ownerId;
  if (!order || order.buyerId !== record.userId || order.providerId !== provider || order.paymentType !== 'gateway' || order.paymentProvider !== payment.provider || order.attempt !== record.templateOrderAttempt) fail('failed-precondition', 'Template payment no longer matches this order.');
  if (order.status === 'approved' || order.status === 'refunded') return [];
  const grantPath = entitlementPath(order.buyerId, order.source, order.templateId), entitlement = (await tx.get(db.doc(grantPath))).data();
  const grants = { ...(entitlement?.grants || {}), [orderId]: true };
  const quotedAmount = record.originalAmount ?? record.amount, quotedCurrency = record.originalCurrency ?? record.currency;
  if (Number(quotedAmount) !== order.price || String(quotedCurrency).toUpperCase() !== order.currency) fail('failed-precondition', 'Template payment amount does not match.');
  if (payment.provider === 'stripe' && (Number(payment.amountTotal) !== Math.round(order.price * 100) || payment.currency !== order.currency)) fail('failed-precondition', 'The captured amount does not match this order.');
  const now = new Date().toISOString();
  return [[`templateOrders/${orderId}`, { ...order, status: 'approved', gatewayPayment: payment, reviewedBy: `${payment.provider}-gateway`, reviewedAt: now }], [grantPath, { buyerId: order.buyerId, templateId: order.templateId, source: order.source, grants, active: true, updatedAt: now }], [`templateOrderAudit/${hash(`${orderId}:${payment.provider}:${payment.sessionId}`)}`, { orderId, providerId: order.providerId, actorId: `${payment.provider}-gateway`, from: order.status, to: 'approved', createdAt: now }]];
}
