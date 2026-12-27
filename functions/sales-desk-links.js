/** Connects an order or a booking to the sales call it came from. */
import { Timestamp } from 'firebase-admin/firestore';
import { callFrom, phoneKey, syncCrm } from './sales-desk-crm.js';
import { followBooking } from './sales-desk-meetings.js';
import { deskFrom } from './sales-desk-settings.js';

/** How long after a call a payment or booking by the same person still counts as its result. */
const LINK_DAYS = 30;
const PAID = /^(paid|approved|completed|succeeded)$/i, RETURNED = /refund|chargeback|revoke/i, REFUSED = /reject|cancel|fail/i;
const clean = value => String(value ?? '').trim().toLowerCase();
const number = value => { const amount = Number(String(value ?? '').replace(/[^\d.-]/g, '')); return Number.isFinite(amount) ? amount : 0; };

/** The states a call list shows for a payment. */
export function paymentStatus(status) {
  if (PAID.test(status ?? '')) return 'Paid';
  if (RETURNED.test(status ?? '')) return 'Refunded';
  return REFUSED.test(status ?? '') ? 'Rejected' : 'Pending';
}

/** The call this came from: the one named by the browser that made it, or else their last call with the same phone or email. */
async function findCall(root, desk, id, { email, phone, at }) {
  const named = (await root.collection('links').doc(id).get()).data()?.callId;
  if (named) return (await root.collection('calls').doc(named).get());
  const keys = [phoneKey(phone, desk.countryCode), clean(email)].filter(Boolean);
  if (!keys.length) return null;
  const found = (await root.collection('calls').where('contactKeys', 'array-contains-any', keys).limit(30).get()).docs
    .filter(doc => { const from = doc.data().createdAt?.toMillis?.() ?? 0; return from <= at && at - from < LINK_DAYS * 86400_000; })
    .sort((a, b) => b.data().createdAt.toMillis() - a.data().createdAt.toMillis());
  // A call that somebody answered explains a sale better than a later one that nobody did.
  return found.find(doc => doc.data().answeredAt) ?? found[0] ?? null;
}

/** Someone who gave no details on the call is known by the ones on the order. Details given on the call are never mixed with a payer's. */
const withContact = (call, { name, phone, email }) => (call.visitor?.phone || call.visitor?.email ? call
  : { ...call, visitor: { ...call.visitor, name: call.visitor?.name || String(name ?? '').slice(0, 120), phone: String(phone ?? '').slice(0, 40), email: clean(email) } });

/** Runs each time an order changes. Saving the same change twice gives the same result. */
export async function linkOrder(db, { tenantId, orderId, order, now = Date.now() }) {
  if (!order) return '';
  const root = db.doc(`salesDesks/${tenantId}`), deskDoc = await root.get();
  if (!deskDoc.exists) return '';
  const desk = deskFrom(deskDoc.data()), at = Date.parse(order.createdAt) || now;
  const doc = await findCall(root, desk, `order-${orderId}`, { email: order.customerEmail, phone: order.customerPhone, at });
  if (!doc?.exists) return '';
  const status = paymentStatus(order.status), name = String(order.productName ?? order.items?.[0]?.productName ?? '').slice(0, 200);
  const row = { amount: number(order.total ?? order.amount), currency: String(order.currency || desk.currency).slice(0, 8), status, name, at: new Date(at).toISOString() };
  const call = await db.runTransaction(async tx => {
    const saved = callFrom(await tx.get(doc.ref));
    if (JSON.stringify(saved.orders?.[orderId]) === JSON.stringify(row)) return null;
    const orders = { ...saved.orders, [orderId]: row }, rows = Object.values(orders);
    const best = rows.filter(item => item.status === 'Paid'), counted = best.length ? best : [row];
    const payment = { amount: counted.reduce((sum, item) => sum + item.amount, 0), currency: counted[0].currency, status: best.length ? 'Paid' : status, name: counted.map(item => item.name).filter(Boolean).join(', ').slice(0, 300) };
    // Money in is a sale, whatever was noted before it arrived.
    const result = status !== 'Paid' || saved.result?.outcome === 'won' && saved.result.value > 0 ? saved.result
      : { note: '', nextStep: '', nextAt: '', ...saved.result, outcome: 'won', lostReason: '', value: payment.amount };
    const patch = { orders, payment, ...(result ? { result } : {}), ...(status === 'Paid' && !saved.paidAt ? { paidAt: Timestamp.fromMillis(now) } : {}), ...(status === 'Paid' && saved.callBack === 'open' ? { callBack: 'done' } : {}) };
    tx.set(doc.ref, patch, { merge: true });
    return { ...saved, ...patch };
  });
  if (!call) return doc.id;
  await syncCrm(db, tenantId, desk, withContact(call, { name: order.customerName, phone: order.customerPhone, email: order.customerEmail }), now, {
    ...(status === 'Paid' ? { stage: 'PAYMENT_COMPLETED', value: call.payment.amount } : status === 'Pending' ? { stage: 'BOOKING', forward: true } : {}),
    event: { kind: 'payment', type: `order-${orderId.slice(0, 20)}`, title: { Paid: 'Paid after a sales call', Pending: 'Order sent after a sales call', Refunded: 'Refunded', Rejected: 'Payment not accepted' }[status], detail: `${name} · ${row.amount} ${row.currency}`, currency: row.currency },
  });
  return doc.id;
}

export async function linkBooking(db, { tenantId, bookingId, booking, now = Date.now() }) {
  const callId = await bookingOnCall(db, { tenantId, bookingId, booking, now });
  const call = callId ? (await db.doc(`salesDesks/${tenantId}/calls/${callId}`).get()).data() : undefined;
  await followBooking(db, { tenantId, bookingId, booking, call, now });
  return callId;
}

async function bookingOnCall(db, { tenantId, bookingId, booking, now }) {
  if (!booking) return '';
  const root = db.doc(`salesDesks/${tenantId}`), deskDoc = await root.get();
  if (!deskDoc.exists) return '';
  const desk = deskFrom(deskDoc.data());
  const doc = await findCall(root, desk, `booking-${bookingId}`, { email: booking.email, phone: booking.whatsapp ?? booking.phone, at: Date.parse(booking.createdAt) || now });
  if (!doc?.exists) return '';
  const row = { id: bookingId, startsAt: String(booking.start ?? '').slice(0, 40), name: String(booking.serviceName ?? '').slice(0, 150), status: booking.status === 'Canceled' ? 'Canceled' : 'Booked' };
  const call = await db.runTransaction(async tx => {
    const saved = callFrom(await tx.get(doc.ref));
    // An older booking of the same person never replaces the one already here.
    if (JSON.stringify(saved.booking) === JSON.stringify(row) || saved.booking && saved.booking.id !== bookingId && row.status === 'Canceled') return null;
    const patch = { booking: row, ...(row.status === 'Booked' && saved.callBack === 'open' ? { callBack: 'done' } : {}) };
    tx.set(doc.ref, patch, { merge: true });
    return { ...saved, ...patch };
  });
  if (!call) return doc.id;
  await syncCrm(db, tenantId, desk, withContact(call, { name: booking.name, phone: booking.whatsapp ?? booking.phone, email: booking.email }), now, {
    ...(row.status === 'Booked' ? { stage: 'BOOKING', forward: true, extra: { bookingStatus: 'Booked', bookingId } } : {}),
    event: { kind: 'appointment', type: `booking-${bookingId.slice(0, 20)}`, title: row.status === 'Booked' ? 'Booked after a sales call' : 'Booking cancelled', detail: [row.name, row.startsAt.slice(0, 16).replace('T', ' ')].filter(Boolean).join(' · ') },
  });
  return doc.id;
}

/** For a call the visitor's own browser named. People often pay with other details than the ones they gave on the call. */
export async function linkSale(db, { tenantId, callId, kind, id, now = Date.now() }) {
  const record = (await db.doc(`tenants/${tenantId}/${kind === 'order' ? 'orders' : 'bookings'}/${id}`).get()).data();
  if (!record) return '';
  await db.doc(`salesDesks/${tenantId}/links/${kind}-${id}`).set({ callId, createdAt: new Date(now).toISOString() });
  return kind === 'order' ? linkOrder(db, { tenantId, orderId: id, order: record, now }) : linkBooking(db, { tenantId, bookingId: id, booking: record, now });
}
