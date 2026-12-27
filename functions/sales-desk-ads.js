/** The account's own ad and statistics numbers on its call page, and what a visitor did that they may count. */
import { normalizeTrackingConfig } from './marketing-tracking-model.js';

const cache = new Map();
/** The ids this account saved on its Marketing Tracking page, or nothing when it switched them off. */
export async function trackingOf(db, tenantId, now) {
  const cached = cache.get(tenantId);
  if (cached && now - cached.at < 30_000 && now >= cached.at) return cached.ids;
  let ids;
  try {
    const { enabled, metaId, googleId } = normalizeTrackingConfig((await db.doc(`tenants/${tenantId}/preferences/marketingTracking`).get()).data() ?? {});
    if (enabled && (metaId || googleId)) ids = { ...(metaId ? { meta: metaId } : {}), ...(googleId ? { google: googleId } : {}) };
  } catch { /* An old record that cannot be read counts as no ids. */ }
  cache.set(tenantId, { at: now, ids });
  return ids;
}

/** What came out of one call, without a name or any other personal detail. Money counts once it is really in. */
export const resultsOf = call => ({
  talked: Boolean(call.answeredAt),
  ...(call.booking?.status === 'Booked' ? { booking: call.booking.id } : {}),
  sales: Object.entries(call.orders ?? {}).filter(([, order]) => order.status === 'Paid' && order.amount > 0).map(([id, { amount, currency }]) => ({ id, amount, currency })),
});
