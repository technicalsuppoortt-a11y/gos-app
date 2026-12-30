import { connectRoute } from './stripe-connect.js';
import { filterProductCheckoutMethods } from './product-payment-methods.js';
import { createHash, randomUUID } from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import { isPublicProduct } from './product-reviews.js';
import { provisionCustomerPortalAccess } from './customer-portal.js';

const validId = value => typeof value === 'string' && /^[\w-]{1,150}$/.test(value);
const hash = value => createHash('sha256').update(value).digest('hex');
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const receiptLimit = 15 * 1024 * 1024;
const receiptTypes = {
  'image/png': '89504e470d0a1a0a',
  'image/jpeg': 'ffd8ff',
  'application/pdf': '255044462d',
};
const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const codeKey = value => text(value, 100).toLowerCase();

function validDiscount(discount) {
  return discount && Number.isFinite(discount.value) && discount.value > 0
    && (discount.type === 'Fixed Amount' || discount.type === 'Percentage' && discount.value <= 100);
}

export function priceCheckout(config, bump = 0, promo) {
  const e = config.experience || {};
  const selected = config.billing || 'One-time';
  const amount = config.amount ?? 0;
  const price = selected === 'Payment plan' ? e.installmentAmount ?? amount : selected === 'Subscription' ? e.recurringAmount ?? amount : e.oneTimeAmount ?? amount;
  const currency = config.currency || 'EUR', rate = (config.taxRate ?? 0) / 100;
  if (!/^[A-Z]{3}$/.test(currency)) throw new HttpsError('failed-precondition', 'Product pricing is unavailable.');
  const decimals = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
  const round = value => Number(value.toFixed(decimals));
  if (![price, bump, rate].every(value => Number.isFinite(value) && value >= 0)) throw new HttpsError('failed-precondition', 'Product pricing is unavailable.');
  const discountScope = selected === 'One-time' ? 'One-time payment' : selected;
  const discounts = (e.discounts || []).filter(d => d.enabled && validDiscount(d) && [selected, discountScope, 'All pricing options'].includes(d.appliesTo));
  if (promo) discounts.push(promo);
  const discounted = round(discounts.reduce((value, d) => Math.max(0, value - (d.type === 'Percentage' ? value * d.value / 100 : d.value)), price));
  const subtotal = round(discounted + bump);
  const included = e.taxHandling === 'Include tax in price';
  const tax = round(included ? subtotal - subtotal / (1 + rate) : subtotal * rate);
  const total = round(included ? discounted : discounted * (1 + rate));
  const bumpTotal = round(included ? bump : bump * (1 + rate));
  return { price, subtotal, discount: round(price - discounted), tax, total, bumpTotal, dueToday: round((selected === 'Subscription' && config.trialDays > 0 ? 0 : total) + bumpTotal), included, selected, currency };
}

function checkoutFields(config) {
  return (config.customCheckoutFields ?? (config.checkoutFields || '').split(',').map(label => label.trim()).filter(Boolean).map((label, index) => ({ id: 'legacy-field-' + index, label, required: false })))
    .slice(0, 30).filter(field => validId(field.id)).map(({ id, label, required }) => ({ id, label: text(label, 150), required: !!required }));
}

async function findPromo(read, root, product, discountCode, email, verifiedEmail, now) {
  if (!discountCode) return null;
  const c = product.config, coupon = c.experience?.coupon;
  const inline = coupon?.enabled && codeKey(coupon.code) === discountCode;
  const match = inline ? undefined : (await read(root.collection('discounts'))).docs.find(doc => codeKey(doc.data().code) === discountCode);
  const discount = inline ? coupon : match?.data();
  const invalid = () => { throw new HttpsError('failed-precondition', 'Invalid discount code or the discount is no longer available.'); };
  if (!validDiscount(discount)) invalid();
  const { selected, price, currency } = priceCheckout(c);
  if (!inline && (!discount.active || discount.expiry && (!Number.isFinite(Date.parse(discount.expiry)) || discount.expiry.slice(0, 10) < new Date(now).toISOString().slice(0, 10))
    || price < (discount.minimum || 0) || discount.currency && discount.currency !== currency
    || discount.applies === 'Specific Products' && !discount.productIds?.includes(product.id)
    || discount.applies === 'Payment Plans' && selected !== 'Payment plan'
    || discount.applies === 'Memberships' && selected !== 'Subscription')) invalid();
  if (inline && discount.geofenceOffer) invalid();
  const once = inline ? coupon.oncePerCustomer : discount.once;
  const limit = inline ? coupon.limitUsage && coupon.usageLimit : discount.limit;
  const key = inline ? hash(JSON.stringify([product.id, discountCode])) : match.id;
  const counterRef = inline ? root.collection('checkoutCouponUsage').doc(key) : match.ref;
  const counter = inline && limit > 0 ? (await read(counterRef)).data() : discount;
  const uses = Number(counter?.uses) || 0;
  if (limit > 0 && uses >= limit) invalid();
  if ((once || discount.customersOnly) && !emailPattern.test(email)) throw new HttpsError('invalid-argument', 'Enter your email address to apply this discount.');
  if (discount.customersOnly) {
    if (verifiedEmail !== email) throw new HttpsError('failed-precondition', 'Sign in with your verified customer email to use this discount.');
    const orders = await read(root.collection('orders').where('customerEmail', '==', email));
    if (!orders.docs.some(doc => /^(paid|completed|succeeded)$/i.test(doc.data().status || ''))) invalid();
  }
  const claimRef = once ? root.collection('checkoutCouponClaims').doc(hash(JSON.stringify([inline, key, email]))) : null;
  if (claimRef && (await read(claimRef)).exists) invalid();
  return { discount, counterRef: !inline || limit > 0 ? counterRef : null, uses, claimRef };
}

async function buildQuote(read, db, root, data, now, verifiedEmail) {
  const product = (await read(root.collection('products').doc(data.productId))).data();
  if (!product?.config || !isPublicProduct(product)) throw new HttpsError('not-found', 'This product is not available.');
  const c = product.config, checkout = c.experience?.checkout || {};
  if (checkout.secure === false) throw new HttpsError('failed-precondition', 'Checkout is disabled for this product.');
  const bareTenantId = data.tenantId ? String(data.tenantId).replace(/^workspace-/, '') : '';
  const tenantPaymentSnap = await read(root.collection('paymentMethods').doc('config'));
  const mirrorPaymentSnap = !tenantPaymentSnap.exists && data.tenantId ? await read(db.doc(`settings/paymentMethods_user_${data.tenantId}`)) : null;
  const bareTenantPaymentSnap = !tenantPaymentSnap.exists && !mirrorPaymentSnap?.exists && bareTenantId && bareTenantId !== data.tenantId
    ? await read(db.doc(`tenants/${bareTenantId}/paymentMethods/config`))
    : null;
  const bareMirrorPaymentSnap = !tenantPaymentSnap.exists && !mirrorPaymentSnap?.exists && !bareTenantPaymentSnap?.exists && bareTenantId && bareTenantId !== data.tenantId
    ? await read(db.doc(`settings/paymentMethods_user_${bareTenantId}`))
    : null;
  const settings = tenantPaymentSnap.exists
    ? tenantPaymentSnap.data()
    : mirrorPaymentSnap?.exists
      ? mirrorPaymentSnap.data()
      : bareTenantPaymentSnap?.exists
        ? bareTenantPaymentSnap.data()
        : bareMirrorPaymentSnap?.exists
          ? bareMirrorPaymentSnap.data()
          : (await read(db.doc('settings/paymentMethods'))).data();
  const link = await connectRoute(db, { scope: 'user', ownerId: bareTenantId }, read);
  const rawMethods = link ? [
    ...(settings?.methods || []).filter(m => m.provider !== 'stripe' && m.id !== 'stripe'),
    ...(link.available ? [{ id: 'stripe', provider: 'stripe', name: link.mode === 'live' ? 'Stripe' : 'Stripe (Test)', type: 'gateway', enabled: true, status: 'Connected' }] : []),
  ] : settings?.methods || [];
  let paymobHasCard = false;
  let paymobHasWallet = false;
  if (rawMethods.some(m => m?.enabled && m.type === 'gateway' && (m.provider === 'paymob' || m.id === 'paymob'))) {
    const ownerKey = bareTenantId || data.tenantId || '';
    const candidateDocs = [
      ...(data.tenantId ? [`settings/paymobPublic_user_${data.tenantId}`] : []),
      ...(bareTenantId && bareTenantId !== data.tenantId ? [`settings/paymobPublic_user_${bareTenantId}`] : []),
      ...(ownerKey ? [`paymentGatewayConfigurations/user_${ownerKey}_paymob`, `workspaces/${ownerKey}/privateIntegrations/paymentGateway_paymob`] : []),
      'paymentGatewayConfigurations/paymob',
    ];
    for (const path of candidateDocs) {
      const snap = await read(db.doc(path));
      const d = snap?.data?.();
      if (!d) continue;
      if (typeof d.hasCard === 'boolean' || typeof d.hasWallet === 'boolean') {
        paymobHasCard = Boolean(d.hasCard);
        paymobHasWallet = Boolean(d.hasWallet);
        break;
      }
      if (d.credentials && typeof d.credentials === 'object') {
        paymobHasCard = /^\d+$/.test(String(d.credentials.cardIntegrationId ?? '').trim());
        paymobHasWallet = /^\d+$/.test(String(d.credentials.walletIntegrationId ?? '').trim());
        break;
      }
    }
  }
  const methods = rawMethods.flatMap(method => {
    if (!method?.enabled || !validId(method.id) || !text(method.name, 60)) return [];
    if (method.type === 'manual' && text(method.account, 150)) {
      return [{ id: method.id, provider: method.provider || method.id, type: 'manual', name: method.name, account: method.account, instructions: method.instructions, ...(method.provider === 'bank' ? { bankName: method.bankName || '', accountHolder: method.accountHolder || '', iban: method.iban || '' } : {}) }];
    }
    if (method.type === 'gateway' && (!method.status || method.status === 'Connected' || method.status === 'Configured')) {
      const provider = method.provider || method.id;
      if (provider === 'paymob') {
        if (paymobHasCard && paymobHasWallet) {
          return [
            { id: 'paymob_card', provider: 'paymob', paymentOption: 'card', type: 'gateway', name: 'Paymob · Cards' },
            { id: 'paymob_wallet', provider: 'paymob', paymentOption: 'wallet', type: 'gateway', name: 'Paymob · Mobile Wallets' },
          ];
        }
        if (paymobHasCard) {
          return [{ id: 'paymob_card', provider: 'paymob', paymentOption: 'card', type: 'gateway', name: 'Paymob · Cards' }];
        }
        if (paymobHasWallet) {
          return [{ id: 'paymob_wallet', provider: 'paymob', paymentOption: 'wallet', type: 'gateway', name: 'Paymob · Mobile Wallets' }];
        }
        return [{ id: method.id, provider: 'paymob', paymentOption: 'any', type: 'gateway', name: method.name }];
      }
      return [{ id: method.id, provider, type: 'gateway', name: method.name }];
    }
    return [];
  });
  const filteredMethods = filterProductCheckoutMethods(methods, c.experience);
  const addOnId = checkout.bumpEnabled && checkout.bumpProductId;
  const addOn = validId(addOnId) && addOnId !== data.productId ? (await read(root.collection('products').doc(addOnId))).data() : null;
  const bump = addOn?.status === 'Active' && addOn.config?.currency === c.currency && addOn.config?.billing === 'One-time'
    ? { id: addOnId, name: addOn.name, amount: addOn.config.amount } : null;
  if (data.bump && !bump) throw new HttpsError('failed-precondition', 'This add-on is no longer available.');
  const promo = await findPromo(read, root, { ...product, id: data.productId }, codeKey(data.discountCode), text(data.email, 254).toLowerCase(), verifiedEmail, now);
  const totals = priceCheckout(c, data.bump ? bump.amount : 0, promo?.discount);
  const fields = checkoutFields(c), requiresTerms = !!checkout.requireTerms;
  const terms = { termsUrl: text(checkout.termsUrl, 2000), privacyUrl: text(checkout.privacyUrl, 2000), termsMode: checkout.termsMode || null, privacyMode: checkout.privacyMode || null };
  const guestAllowed = checkout.guest !== false;
  const frequency = totals.selected === 'Payment plan' ? c.experience?.paymentInterval || 'Monthly' : c.frequency || 'Monthly';
  const quote = { productName: product.name || '', totals, methods: filteredMethods, bump, fields, requiresTerms, guestAllowed, terms, installments: c.installments || 3, frequency, trialDays: c.trialDays || 0 };
  return { product, promo, quote: { ...quote, revision: hash(JSON.stringify(quote)) } };
}

function receiptFile(receipt) {
  const type = typeof receipt?.type === 'string' && Object.hasOwn(receiptTypes, receipt.type) ? receipt.type : '';
  const name = text(receipt?.name, 180);
  if (!type || !name || typeof receipt?.data !== 'string' || receipt.data.length > Math.ceil(receiptLimit / 3) * 4) throw new HttpsError('invalid-argument', 'Upload a PNG, JPG or PDF receipt up to 15 MB.');
  const content = Buffer.from(receipt.data, 'base64');
  if (!content.length || content.length > receiptLimit || !content.subarray(0, 8).toString('hex').startsWith(receiptTypes[type])) throw new HttpsError('invalid-argument', 'Upload a valid PNG, JPG or PDF receipt.');
  return { type, name, content };
}

export async function productCheckoutRequest(request, { db, workspace, bucket, fulfillPaidCheckout, portal, sendDecisionEmail, now = Date.now }) {
  const data = request.data || {};
  if (data.action === 'notify_decision') return notifyCheckoutDecision(request, { workspace, sendDecisionEmail });
  if (['sync_portal_access', 'syncPortalAccess'].includes(data.action)) return syncPortalAccess(request, { db, workspace, portal, sendDecisionEmail });
  if (['review', 'receipt'].includes(data.action)) return reviewCheckout(request, { db, workspace, bucket, fulfillPaidCheckout, sendDecisionEmail, now });
  if (!validId(data.tenantId) || !validId(data.productId)) throw new HttpsError('invalid-argument', 'Choose a valid product.');
  const root = db.doc(`tenants/${data.tenantId}`);
  const at = now();
  const authEmail = text(request.auth?.token?.email, 254).toLowerCase();
  const verifiedEmail = request.auth?.token?.email_verified === true ? authEmail : '';
  if (data.action === 'quote') return (await buildQuote(ref => ref.get(), db, root, data, at, verifiedEmail)).quote;
  if (data.action === 'orderStatus') {
    const orderId = text(data.orderId, 150);
    if (!validId(orderId)) throw new HttpsError('invalid-argument', 'Invalid order reference.');
    const [orderSnap, reqSnap] = await Promise.all([
      root.collection('orders').doc(orderId).get(),
      root.collection('checkoutRequests').doc(orderId).get(),
    ]);
    const order = orderSnap.exists ? orderSnap.data() : null;
    const reqDoc = reqSnap.exists ? reqSnap.data() : null;
    const src = order || reqDoc;
    if (!src) throw new HttpsError('not-found', 'Order not found.');
    const rawStatus = String(order?.status || reqDoc?.status || 'Pending').trim();
    const isPaid = /^(paid|completed|succeeded|approved)$/i.test(rawStatus);
    const isRejected = /^(rejected|canceled|cancelled|failed|refunded)$/i.test(rawStatus);
    const pid = text(src.productId || data.productId, 150);
    const purchaseId = pid ? `${root.id}_${pid}`.replace(/[^a-zA-Z0-9_-]/g, '_') : '';
    return {
      orderId,
      status: isPaid ? 'paid' : isRejected ? 'rejected' : 'pending',
      rawStatus,
      productName: text(src.productName, 180),
      amount: Number(src.amount ?? src.total ?? 0),
      currency: text(src.currency, 10) || 'USD',
      method: text(src.method, 80),
      verified: isPaid,
      portalPath: isPaid && purchaseId ? `/portal/${purchaseId}` : '',
      loginPortalPath: isPaid && purchaseId ? `/auth/login?portal=1&redirect=${encodeURIComponent(`/portal/${purchaseId}`)}` : '',
    };
  }
  if (data.action !== 'submit' || !/^[a-f0-9-]{36}$/i.test(data.submissionId || '')) throw new HttpsError('invalid-argument', 'Invalid checkout request.');
  const customer = { name: text(data.name, 150), email: text(data.email, 254).toLowerCase(), phone: text(data.phone, 50) };
  if (!customer.name || !emailPattern.test(customer.email)) throw new HttpsError('invalid-argument', 'Enter your name and email address.');
  const id = hash(JSON.stringify([data.productId, data.submissionId]));
  const ref = root.collection('checkoutRequests').doc(id);
  const existing = (await ref.get()).data();
  if (existing) {
    if (existing.status === 'Approved' && existing.customerEmail === customer.email) await fulfillPaidCheckout?.(root, id);
    return { id };
  }
  const findQuoteMethod = (list, methodId) => {
    const exact = list.find(item => item.id === methodId);
    if (exact) return exact;
    if (methodId === 'paymob') return list.find(item => item.provider === 'paymob');
    if (methodId === 'paymob_card' || methodId === 'paymob_wallet') {
      return list.find(item => item.provider === 'paymob' && item.paymentOption === 'any');
    }
    return undefined;
  };
  const checkQuote = ({ quote }) => {
    if (data.revision !== quote.revision) throw new HttpsError('aborted', 'Checkout details changed. Review the latest total and payment instructions.');
    if (!quote.guestAllowed && customer.email !== authEmail) throw new HttpsError('failed-precondition', 'Sign in with the email address used at checkout.');
    const method = quote.totals.dueToday > 0 ? findQuoteMethod(quote.methods, data.methodId) : undefined;
    if (quote.totals.dueToday > 0 && !method) {
      throw new HttpsError(
        'failed-precondition',
        quote.methods.length === 0
          ? 'Online checkout is temporarily unavailable for this offer. Please contact the seller or try again later.'
          : 'Choose an available payment method.',
      );
    }
    if (method?.provider === 'paymob' && method?.paymentOption === 'wallet' && customer.phone.replace(/\D/g, '').length < 8) {
      throw new HttpsError('invalid-argument', 'Enter a valid mobile wallet phone number.');
    }
    if (quote.requiresTerms && data.acceptedTerms !== true) throw new HttpsError('invalid-argument', 'Accept the terms and privacy policy to continue.');
    const fields = quote.fields.map(field => ({ label: field.label, value: text(data.fields?.[field.id], 500), required: field.required }));
    if (fields.some(field => field.required && !field.value)) throw new HttpsError('invalid-argument', 'Complete the required checkout fields.');
    return { method, fields: fields.map(({ label, value }) => ({ label, value })).filter(field => field.value) };
  };
  const initial = await buildQuote(ref => ref.get(), db, root, data, at, verifiedEmail);
  if (initial.product?.config?.experience?.checkout?.requirePhone && customer.phone.replace(/\D/g, '').length < 5) {
    throw new HttpsError('invalid-argument', 'Enter your name, email address and phone number.');
  }
  checkQuote(initial);
  const limitRef = root.collection('checkoutSubmissionLimits').doc(hash(String(request.rawRequest?.ip || customer.email)));
  const currentLimit = (await limitRef.get()).data();
  if (currentLimit && at - currentLimit.at < 60000 && currentLimit.count >= 8) throw new HttpsError('resource-exhausted', 'Too many submissions. Please wait a minute and try again.');
  const contactQuery = root.collection('contacts').where('email', '==', customer.email).limit(1);
  const initialMethod = initial.quote.totals.dueToday > 0 ? findQuoteMethod(initial.quote.methods, data.methodId) : null;
  const receipt = initial.quote.totals.dueToday > 0 && initialMethod?.type !== 'gateway' ? receiptFile(data.receipt) : null;
  const attachment = receipt && { name: receipt.name, type: receipt.type, path: `checkoutReceipts/${root.id}/${id}/${randomUUID()}` };
  const object = attachment ? bucket.file(attachment.path) : null;
  if (object) await object.save(receipt.content, { resumable: false, contentType: receipt.type, preconditionOpts: { ifGenerationMatch: 0 } });
  // A concurrent retry can commit first. Each invocation owns its own upload,
  // so only the losing upload is removed.
  const removeUnusedReceipt = () => object?.delete({ ignoreNotFound: true }).catch(error => console.error('Could not remove unused checkout receipt', id, error));
  const committed = await db.runTransaction(async tx => {
    if ((await tx.get(ref)).exists) return false;
    const leadId = 'lead-order-' + hash(customer.email).slice(0, 24);
    const leadRef = root.collection('leads').doc(leadId);
    const [limit, contacts, existingLeadSnap] = await Promise.all([tx.get(limitRef), tx.get(contactQuery), tx.get(leadRef)]);
    const previous = limit.data();
    const sameWindow = previous && at - previous.at < 60000;
    if (sameWindow && previous.count >= 8) throw new HttpsError('resource-exhausted', 'Too many submissions. Please wait a minute and try again.');
    const { product, quote, promo } = await buildQuote(ref => tx.get(ref), db, root, data, at, verifiedEmail);
    const { method, fields } = checkQuote({ quote });
    const contactRef = contacts.docs[0]?.ref || root.collection('contacts').doc(hash(customer.email));
    const createdAt = new Date(at).toISOString();
    const primaryAmount = quote.totals.selected === 'Subscription' && quote.trialDays > 0 ? 0 : quote.totals.total;
    const items = [{ productId: data.productId, productName: product.name, amount: primaryAmount, quantity: 1 }];
    if (data.bump && quote.bump) items.push({ productId: quote.bump.id, productName: quote.bump.name, amount: quote.totals.bumpTotal, quantity: 1 });
    const isFreeInstant = quote.totals.dueToday === 0 && product.config.delivery !== 'After approval';
    const ownerId = root.id.replace(/^workspace-/, '');
    const record = {
      id, orderId: id, tenantId: root.id, workspaceId: root.id, ownerId,
      source: data.source === 'Funnel checkout' ? 'Funnel checkout' : 'Product checkout', productId: data.productId, productName: product.name, items, contactId: contactRef.id,
      customerName: customer.name, customerEmail: customer.email, customerPhone: customer.phone,
      currency: quote.totals.currency, amount: quote.totals.dueToday, total: quote.totals.dueToday,
      discountCode: text(data.discountCode, 100), discount: quote.totals.discount,
      method: method?.name || 'No payment due', createdAt, status: isFreeInstant ? 'Paid' : 'Pending',
    };
    if (!contacts.docs.length) tx.set(contactRef, { id: contactRef.id, ...customer, status: 'Active', source: 'Checkout', createdAt }, { merge: true });
    tx.set(ref, {
      ...record, status: isFreeInstant ? 'Approved' : 'Pending', fields, totals: quote.totals, receipt: attachment, note: text(data.note, 1000),
      transferAccount: method?.account || '',
      couponCounter: promo?.counterRef?.path || '', couponClaim: promo?.claimRef?.path || '',
    });
    tx.set(root.collection('orders').doc(id), record);
    if (method) tx.set(root.collection('transactions').doc(id), record);
    const prevLead = existingLeadSnap.data();
    const rawProdType = String(product.type || '').trim().toLowerCase();
    const prodTypeLabel = rawProdType.includes('course')
      ? 'Course'
      : rawProdType.includes('service') || rawProdType.includes('booking') || rawProdType.includes('consult')
        ? 'Service'
        : 'Digital Product';
    const prevAttached = Array.isArray(prevLead?.attachedProducts) ? prevLead.attachedProducts : [];
    const nextAttached = prevAttached.some(item => item?.productId === data.productId)
      ? prevAttached
      : [...prevAttached, { productId: data.productId, productName: product.name, productType: prodTypeLabel, attachedAt: createdAt }];
    const prevActivities = Array.isArray(prevLead?.activities) ? prevLead.activities : [];
    const nextActivities = prevActivities.some(item => item?.id === `act-checkout-${id}`)
      ? prevActivities
      : [{ id: `act-checkout-${id}`, type: 'payment', title: isFreeInstant ? `${prodTypeLabel} enrolled` : 'Order submitted', detail: `${prodTypeLabel}: ${product.name} · ${quote.totals.currency} ${Number(quote.totals.dueToday).toFixed(2)}`, at: createdAt }, ...prevActivities];
    const prevTags = Array.isArray(prevLead?.tags)
      ? prevLead.tags.filter(t => !/^checkout$/i.test(String(t || '').trim()))
      : [];
    tx.set(leadRef, {
      ...(prevLead || { id: leadId, owner: 'Unassigned', company: '', notes: [], createdAt }),
      id: leadId,
      name: customer.name || prevLead?.name || customer.email,
      email: customer.email,
      phone: customer.phone || prevLead?.phone || '',
      source: (!prevLead?.source || /^(checkout|service|services)$/i.test(String(prevLead.source))) ? 'Services' : prevLead.source,
      pipelineId: prevLead?.pipelineId || product.config?.crmRouting?.pipelineId || 'main',
      stage: isFreeInstant ? (product.config?.crmRouting?.stageId || 'PAYMENT_COMPLETED') : (prevLead?.stage || 'CONTACT_CREATED'),
      lifecycleStage: isFreeInstant ? (product.config?.crmRouting?.stageId || 'PAYMENT_COMPLETED') : (prevLead?.lifecycleStage || 'CONTACT_CREATED'),
      value: Math.max(Number(prevLead?.value || 0), Number(quote.totals.total || quote.totals.dueToday || 0)),
      currency: quote.totals.currency || prevLead?.currency || 'USD',
      interest: prevLead?.interest || `${prodTypeLabel}: ${product.name}`,
      orderId: id,
      qualificationStatus: isFreeInstant ? 'Qualified' : (prevLead?.qualificationStatus || 'Pending'),
      followUpState: isFreeInstant ? 'CUSTOMER' : (prevLead?.followUpState || 'CONTACTED'),
      tags: [...new Set([prodTypeLabel, product.name, ...(isFreeInstant ? ['Customer'] : []), ...prevTags])],
      attachedProducts: nextAttached,
      activities: nextActivities,
      lastActivity: createdAt,
    }, { merge: true });
    if (promo?.counterRef) tx.set(promo.counterRef, { uses: promo.uses + 1 }, { merge: true });
    if (promo?.claimRef) tx.set(promo.claimRef, { requestId: id });
    tx.set(limitRef, { at: sameWindow ? previous.at : at, count: sameWindow ? previous.count + 1 : 1 });
    if (!isFreeInstant && product.config.automations?.confirmation) queueRequestEmail(tx, root, record, 'checkoutSubmitted', createdAt);
    return true;
  }).catch(async error => {
    // Callable validation errors abort the transaction. Leave the attachment
    // intact on an ambiguous infrastructure failure that may have committed.
    if (error instanceof HttpsError) await removeUnusedReceipt();
    throw error;
  });
  if (!committed) await removeUnusedReceipt();
  if (fulfillPaidCheckout && (await ref.get()).data()?.status === 'Approved') await fulfillPaidCheckout(root, id);
  return { id };
}

async function notifyCheckoutDecision(request, { workspace, sendDecisionEmail }) {
  const { root } = await workspace(request, 'products');
  const data = request.data || {};
  const decision = data.decision;
  const email = text(data.email, 254).toLowerCase();
  if (!['approve', 'reject'].includes(decision) || !emailPattern.test(email)) {
    throw new HttpsError('invalid-argument', 'Valid recipient email and decision are required.');
  }
  const sent = await sendDecisionEmail?.({
    root,
    decision,
    id: text(data.requestId || data.id, 180) || randomUUID(),
    email,
    customerName: text(data.customerName, 150),
    productId: text(data.productId, 150),
    productName: text(data.productName, 180) || 'Purchased Product',
    reviewNote: text(data.note || data.reviewNote, 1000),
    portalUrl: text(data.portalUrl, 2000),
    loginUrl: text(data.loginUrl, 2000),
    initialPassword: text(data.initialPassword, 64) || '12345678',
  });
  return { ok: true, emailSent: Boolean(sent) };
}

async function syncPortalAccess(request, { db, workspace, portal, sendDecisionEmail }) {
  const { root: primaryRoot, user, canConfirmLegacyCheckout } = await workspace(request, 'products');
  const { requestId } = request.data;
  if (typeof requestId !== 'string' || !/^[\w-]{1,310}$/.test(requestId)) {
    throw new HttpsError('invalid-argument', 'Invalid checkout request.');
  }
  let root = primaryRoot;
  let requestRef = root.collection('checkoutRequests').doc(requestId);
  let canonical = (await requestRef.get()).data();
  let legacyRef = db.doc(`settings/checkoutRequests_${root.id}/items/${requestId}`);
  let legacy = canonical ? undefined : (await legacyRef.get()).data();
  if (!canonical && !legacy && canConfirmLegacyCheckout && user?.uid && (root.id === user.uid || root.id === `workspace-${user.uid}`)) {
    const altScope = root.id === user.uid ? `workspace-${user.uid}` : user.uid;
    const altRoot = db.doc(`tenants/${altScope}`);
    const altCanonical = (await altRoot.collection('checkoutRequests').doc(requestId).get()).data();
    const altLegacyRef = db.doc(`settings/checkoutRequests_${altScope}/items/${requestId}`);
    const altLegacy = altCanonical ? undefined : (await altLegacyRef.get()).data();
    if (altCanonical || altLegacy) {
      root = altRoot;
      requestRef = altRoot.collection('checkoutRequests').doc(requestId);
      canonical = altCanonical;
      legacyRef = altLegacyRef;
      legacy = altLegacy;
    }
  }
  const checkout = canonical || legacy;
  if (!checkout) throw new HttpsError('not-found', 'Checkout request not found.');
  if (!/^(approved|paid)$/i.test(checkout.status || '')) {
    throw new HttpsError('failed-precondition', 'Only approved checkout requests can be synced.');
  }

  const orderId = checkout.orderId || checkout.order_id || requestId;
  const orderRefs = ['orders', 'transactions'].map(collection => root.collection(collection).doc(requestId));
  if (orderId !== requestId && typeof orderId === 'string' && /^[\w-]{1,310}$/.test(orderId)) {
    orderRefs.push(...['orders', 'transactions'].map(collection => root.collection(collection).doc(orderId)));
  }
  const orders = await Promise.all(orderRefs.map(async ref => ({ ref, record: (await ref.get()).data() })));
  // The old settings mirror is client-writable. Only tenant-owned records can authorize delivery.
  const paidStatus = /^(paid|completed|succeeded)$/i;
  const found = orders.find(({ record }) => paidStatus.test(record?.status || ''));
  const legacyConfirmation = !canonical && !found && canConfirmLegacyCheckout;
  if ((!canonical && !found && !legacyConfirmation) || orders.some(({ record }) => /refund|revoke|chargeback|reject|cancel/i.test(record?.status || ''))) {
    console.warn('Portal sync rejected: unconfirmed or reversed checkout', { requestId, tenantId: root.id });
    throw new HttpsError('failed-precondition', 'A verified approved checkout or paid order is required.');
  }
  const confirmationRef = root.collection('commerceReceipts').doc(`legacy-portal-${hash(requestId)}`);
  const source = found?.ref || (legacyConfirmation ? confirmationRef : requestRef);
  const order = found?.record || checkout;
  const approvedCheckoutSource = !found;
  if (approvedCheckoutSource && !canonical && orders.some(({ record }) => record)) {
    throw new HttpsError('failed-precondition', 'A verified approved checkout or paid order is required.');
  }
  const items = Array.isArray(order.items) ? order.items : [];
  let productIds = [...new Set([order.productId || order.product_id || order.product?.id, ...items.map(item => item?.productId || item?.product_id)].filter(Boolean))];
  let catalogProductName = productIds.length === 0 && items.length <= 1
    ? order.productName || order.product_name || order.product?.name || items[0]?.productName || items[0]?.product_name
    : '';
  if (typeof catalogProductName === 'string' && catalogProductName.trim()) {
    const matches = await root.collection('products').where('name', '==', catalogProductName).limit(2).get();
    if (matches.docs.length === 1) productIds.push(matches.docs[0].ref.id);
  }
  if (!productIds.length || !productIds.every(validId)) throw new HttpsError('failed-precondition', 'The checkout product is unavailable.');
  let products = await Promise.all(productIds.map(async id => ({ ...(await root.collection('products').doc(id).get()).data(), id })));
  if (products.some(product => !product.config) && productIds.length === 1 && items.length <= 1) {
    const fallbackName = order.productName || order.product_name || order.product?.name || items[0]?.productName || items[0]?.product_name;
    if (typeof fallbackName === 'string' && fallbackName.trim()) {
      const matches = await root.collection('products').where('name', '==', fallbackName).limit(2).get();
      if (matches.docs.length === 1 && matches.docs[0].data()?.config) {
        catalogProductName = fallbackName;
        productIds = [matches.docs[0].ref.id];
        products = [{ ...matches.docs[0].data(), id: matches.docs[0].ref.id }];
      }
    }
  }
  if (products.some(product => !product.config)) throw new HttpsError('failed-precondition', 'The checkout product is unavailable.');
  if (legacyConfirmation) {
    const customerEmail = text(order.customerEmail || order.customer_email || order.email || order.customer?.email, 254).toLowerCase();
    if (!emailPattern.test(customerEmail)) throw new HttpsError('failed-precondition', 'The checkout customer email is unavailable.');
    const confirmation = {
      orderId: requestId, status: 'Approved', customerEmail,
      customerName: text(order.customerName || order.customer?.name, 150),
      items: products.map(product => {
        const item = items.find(item => (item?.productId || item?.product_id) === product.id);
        return { productId: product.id, amount: Number(item?.amount ?? order.amount ?? order.total ?? order.totals?.dueToday ?? 0) || 0 };
      }),
      currency: text(order.currency || order.totals?.currency, 8),
      confirmedBy: user.uid, confirmedAt: new Date().toISOString(),
    };
    await db.runTransaction(async tx => {
      const [prior, latest, tenantRequest] = await Promise.all([tx.get(confirmationRef), tx.get(legacyRef), tx.get(requestRef)]);
      if (tenantRequest.exists || JSON.stringify(latest.data()) !== JSON.stringify(legacy)) {
        throw new HttpsError('aborted', 'The checkout changed. Refresh and try again.');
      }
      if (!prior.exists) tx.set(confirmationRef, confirmation);
      else if (prior.data().customerEmail !== customerEmail || JSON.stringify(prior.data().items) !== JSON.stringify(confirmation.items)) {
        throw new HttpsError('failed-precondition', 'The legacy checkout differs from its previous confirmation.');
      }
    });
    Object.assign(order, confirmation);
  }
  const results = await Promise.all(products.map(product => provisionCustomerPortalAccess({
    ...portal, db, tenantId: root.id, order: { ...order, id: source.id }, product,
    sourcePath: source.path, approvedCheckoutSource, relatedPaymentRefs: orderRefs, catalogProductName,
  })));
  if (!results.every(Boolean)) throw new HttpsError('failed-precondition', 'Customer portal access could not be synced.');
  if (sendDecisionEmail) {
    const cleanEmail = text(order.customerEmail || order.customer_email || order.email || order.customer?.email, 254).toLowerCase();
    for (const product of products) {
      await sendDecisionEmail({
        root,
        decision: 'approve',
        id: source.id,
        email: cleanEmail,
        customerName: text(order.customerName || order.customer?.name, 150),
        productId: product.id,
        productName: product.name || order.productName || 'Purchased Product',
      }).catch(() => null);
    }
  }
  return { ok: true };
}

function queueRequestEmail(tx, root, record, kind, createdAt, extra = {}) {
  tx.set(root.collection('commerceDeliveries').doc(`${record.orderId}-${kind}`), {
    kind,
    email: record.customerEmail,
    customerName: record.customerName || '',
    productId: record.productId,
    productName: record.productName || '',
    orderId: record.orderId,
    ...extra,
    status: 'queued',
    createdAt,
  });
}

async function reviewCheckout(request, { db, workspace, bucket, fulfillPaidCheckout, sendDecisionEmail, now }) {
  const { user, root: primaryRoot, canConfirmLegacyCheckout } = await workspace(request, 'products');
  const { id, action, decision } = request.data;
  if (typeof id !== 'string' || !/^[\w-]{8,310}$/.test(id)) throw new HttpsError('invalid-argument', 'Invalid checkout request.');
  if (action === 'receipt') {
    if (!/^[a-f0-9]{64}$/.test(id)) throw new HttpsError('not-found', 'No receipt was submitted.');
    const receipt = (await primaryRoot.collection('checkoutRequests').doc(id).get()).data()?.receipt;
    if (!receipt?.path?.startsWith(`checkoutReceipts/${primaryRoot.id}/${id}/`)) throw new HttpsError('not-found', 'No receipt was submitted.');
    const [url] = await bucket.file(receipt.path).getSignedUrl({ action: 'read', expires: now() + 5 * 60000, version: 'v4', responseDisposition: 'inline', responseType: receipt.type });
    return { url };
  }
  const reviewNote = text(request.data.note, 1000);
  if (!['approve', 'reject'].includes(decision) || decision === 'reject' && !reviewNote) throw new HttpsError('invalid-argument', 'Enter a reason to reject this request.');
  const status = decision === 'approve' ? 'Approved' : 'Rejected';
  let root = primaryRoot;
  let ref = root.collection('checkoutRequests').doc(id);
  let mirrorRef = null;
  if (!(await ref.get()).exists && canConfirmLegacyCheckout) {
    const candidateScopes = [root.id];
    if (user?.uid && (root.id === user.uid || root.id === `workspace-${user.uid}`)) {
      candidateScopes.push(root.id === user.uid ? `workspace-${user.uid}` : user.uid);
    }
    for (const scope of candidateScopes) {
      const candidateRoot = db.doc(`tenants/${scope}`);
      const candidateRef = candidateRoot.collection('checkoutRequests').doc(id);
      if ((await candidateRef.get()).exists) {
        root = candidateRoot;
        ref = candidateRef;
        break;
      }
      const candidateMirror = db.doc(`settings/checkoutRequests_${scope}/items/${id}`);
      if ((await candidateMirror.get()).exists) {
        root = candidateRoot;
        ref = candidateRef;
        mirrorRef = candidateMirror;
        break;
      }
    }
  }
  let reviewedRecord = null;
  let reviewedProductName = '';
  const result = await db.runTransaction(async tx => {
    const canonicalSnap = await tx.get(ref);
    const mirrorSnap = !canonicalSnap.exists && mirrorRef ? await tx.get(mirrorRef) : null;
    const record = canonicalSnap.data() || mirrorSnap?.data();
    if (!record) throw new HttpsError('not-found', 'Checkout request not found.');
    if (record.status === status) return { status };
    if (record.status && record.status !== 'Pending') throw new HttpsError('failed-precondition', 'This request has already been reviewed.');
    const counterRef = decision === 'reject' && record.couponCounter ? db.doc(record.couponCounter) : null;
    const counter = counterRef ? await tx.get(counterRef) : null;
    const product = record.productId ? (await tx.get(root.collection('products').doc(record.productId))).data() : null;
    const buyerEmail = String(record.customerEmail || '').trim().toLowerCase();
    const leadId = buyerEmail ? 'lead-order-' + hash(buyerEmail).slice(0, 24) : '';
    const leadRef = leadId ? root.collection('leads').doc(leadId) : null;
    const existingLeadSnap = leadRef ? await tx.get(leadRef) : null;
    const decidedAt = new Date(now()).toISOString();
    const review = { status, reviewNote, rejectionReason: decision === 'reject' ? reviewNote : '', decidedAt, decidedBy: user.uid };
    if (canonicalSnap.exists) tx.update(ref, review);
    else tx.set(ref, { ...record, id, orderId: record.orderId || id, tenantId: root.id, workspaceId: root.id, ...review });
    if (mirrorRef) tx.set(mirrorRef, review, { merge: true });
    const payment = { ...review, status: decision === 'approve' ? 'Paid' : 'Rejected' };
    tx.set(root.collection('orders').doc(id), { ...record, orderId: record.orderId || id, ...payment }, { merge: true });
    if ((record.amount ?? record.totals?.dueToday ?? 0) > 0) tx.set(root.collection('transactions').doc(id), { ...record, orderId: record.orderId || id, ...payment }, { merge: true });
    const prodName = record.productName || product?.name || 'Product';
    reviewedRecord = { ...record, orderId: record.orderId || id, customerEmail: buyerEmail };
    reviewedProductName = prodName;
    if (decision === 'approve' && leadRef) {
      const prevLead = existingLeadSnap?.data();
      const targetStage = product?.config?.crmRouting?.stageId || 'PAYMENT_COMPLETED';
      const crmTag = product?.config?.automations?.crmTag;
      const rawProdType = String(product?.type || '').trim().toLowerCase();
      const prodTypeLabel = rawProdType.includes('course')
        ? 'Course'
        : rawProdType.includes('service') || rawProdType.includes('booking') || rawProdType.includes('consult')
          ? 'Service'
          : 'Digital Product';
      const prevTags = Array.isArray(prevLead?.tags)
        ? prevLead.tags.filter(t => !/^checkout$/i.test(String(t || '').trim()))
        : [];
      const prevAttached = Array.isArray(prevLead?.attachedProducts) ? prevLead.attachedProducts : [];
      const nextAttached = prevAttached.some(item => item?.productId === record.productId)
        ? prevAttached
        : [...prevAttached, { productId: record.productId, productName: prodName, productType: prodTypeLabel, attachedAt: decidedAt }];
      const prevActivities = Array.isArray(prevLead?.activities) ? prevLead.activities : [];
      const nextActivities = prevActivities.some(item => item?.id === `act-paid-${id}`)
        ? prevActivities
        : [{ id: `act-paid-${id}`, type: 'payment', title: 'Payment approved', detail: `${prodTypeLabel}: ${prodName} · ${record.currency || 'USD'} ${Number(record.amount || 0).toFixed(2)}`, at: decidedAt }, ...prevActivities];
      tx.set(leadRef, {
        ...(prevLead || { id: leadId, owner: 'Unassigned', company: '', notes: [], createdAt: record.createdAt || decidedAt }),
        id: leadId,
        name: record.customerName || prevLead?.name || buyerEmail,
        email: buyerEmail,
        phone: record.customerPhone || prevLead?.phone || '',
        source: (!prevLead?.source || /^(checkout|service|services)$/i.test(String(prevLead.source))) ? 'Services' : prevLead.source,
        pipelineId: product?.config?.crmRouting?.pipelineId || prevLead?.pipelineId || 'main',
        stage: targetStage,
        lifecycleStage: targetStage,
        value: Math.max(Number(prevLead?.value || 0), Number(record.amount ?? record.total ?? 0)),
        currency: record.currency || prevLead?.currency || 'USD',
        interest: prevLead?.interest || `${prodTypeLabel}: ${prodName}`,
        orderId: id,
        qualificationStatus: 'Qualified',
        followUpState: 'CUSTOMER',
        tags: [...new Set([prodTypeLabel, prodName, 'Customer', ...(crmTag ? [crmTag] : []), ...prevTags])],
        attachedProducts: nextAttached,
        activities: nextActivities,
        lastActivity: decidedAt,
      }, { merge: true });
    }
    if (counter?.exists) tx.update(counterRef, { uses: Math.max(0, (Number(counter.data().uses) || 0) - 1) });
    if (decision === 'reject' && record.couponClaim) tx.delete(db.doc(record.couponClaim));
    if (decision === 'reject' && buyerEmail) {
      queueRequestEmail(tx, root, { ...record, orderId: id, customerEmail: buyerEmail, productName: prodName }, 'checkoutRejected', decidedAt, {
        reviewNote,
        orderStatus: 'Rejected',
      });
    }
    return { status };
  });
  if (result.status === 'Approved') {
    await fulfillPaidCheckout?.(root, id);
    if (sendDecisionEmail && reviewedRecord?.customerEmail) {
      await sendDecisionEmail({
        root,
        decision: 'approve',
        id,
        email: reviewedRecord.customerEmail,
        customerName: reviewedRecord.customerName || '',
        productId: reviewedRecord.productId || '',
        productName: reviewedProductName || 'Purchased Product',
      }).catch(() => null);
    }
  } else if (result.status === 'Rejected' && sendDecisionEmail && reviewedRecord?.customerEmail) {
    await sendDecisionEmail({
      root,
      decision: 'reject',
      id,
      email: reviewedRecord.customerEmail,
      customerName: reviewedRecord.customerName || '',
      productId: reviewedRecord.productId || '',
      productName: reviewedProductName || 'Purchased Product',
      reviewNote,
    }).catch(() => null);
  }
  return result;
}
