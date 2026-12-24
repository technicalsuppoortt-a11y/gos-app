import { HttpsError } from 'firebase-functions/v2/https';

export const permissionTools = { copilot: 'ai-copilot', funnels: 'funnel-builder', forms: 'funnel-builder', crm: 'crm-pipeline', inbox: 'unified-inbox', 'inbox.send': 'unified-inbox', booking: 'booking-engine', products: 'products-payments', 'follow-up': 'ai-followup', analytics: 'analytics-bi', domains: 'custom-domains', integrations: 'webhooks-api', 'email-sms': 'email-sms', portal: 'client-portal', 'ai-sales-agent': 'ai-sales-agent' };
// These tools stay off until the platform turns them on, then until the account's admin turns them on.
export const optInTools = ['ai-sales-agent'];
const refuse = notice => { throw new HttpsError('failed-precondition', notice || 'This tool is unavailable for this workspace. Contact your administrator.'); };
const offTool = { enabled: false, status: 'Disabled' };
export function toolAvailable(tool, plan = '') {
  if (!tool) return true;
  if (tool.enabled === false || ['Disabled', 'Maintenance'].includes(tool.status ?? '')) return false;
  if (!plan || !tool.accessTier) return true;
  return tool.accessTier === 'all' || tool.accessTier === 'pro_agency' && ['pro', 'agency'].includes(plan.toLowerCase()) || tool.accessTier === 'agency_only' && plan.toLowerCase() === 'agency';
}
/**
 * An opt-in tool can be on for everyone below, or only for the ones picked: `list` holds the picks by id, and
 * `<list>Default` says what happens to the rest. The platform picks admins; an admin picks accounts.
 */
export const pickedFor = (tool, list, id) => tool?.settings?.[list]?.[id] ?? tool?.settings?.[`${list}Default`] !== 'off';
/** Accounts with no admin above them are picked together, under this name. */
export const NO_ADMIN = 'none';

/** The admin that an account belongs to, from the account itself or else from its owner's profile. */
export function accountAdmin(tenant, owner) {
  const own = tenant.supportParentId || tenant.billingOwnerId;
  if (own || !owner) return own || '';
  return ['ADMIN', 'SUPER_ADMIN', 'admin', 'super_admin'].includes(String(owner.role || '')) ? owner.id : owner.supportParentId || owner.billingOwnerId || owner.ownerId || '';
}

/** Refuses when the tool is off for this account. Returns the admin the account belongs to, or an empty string. */
export async function checkPlatformTool(db, tenantId, permission) {
  const id = permissionTools[permission];
  if (!id) return '';
  const [globalDoc, tenantSnap] = await Promise.all([
    db.doc('settings/platformTools').get(),
    db.doc(`tenants/${tenantId}`).get(),
  ]);
  const tenant = tenantSnap.data() ?? {};
  const plan = typeof tenant.plan === 'string' ? tenant.plan : tenant.planId ?? tenant.subscription?.plan ?? '';
  const optIn = optInTools.includes(id);
  const globalTool = globalDoc.data()?.tools?.[id] ?? (optIn ? offTool : undefined);
  if (globalTool && !toolAvailable(globalTool, String(plan))) refuse(globalTool.maintenanceNotice);
  const ownerId = tenant.ownerId && typeof tenant.ownerId === 'string' && !tenant.ownerId.includes('/') ? tenant.ownerId : '';
  const known = tenant.supportParentId || tenant.billingOwnerId || !ownerId;
  const ownerProfile = known ? null : (await db.doc(`users/${ownerId}`).get().catch(() => null))?.data();
  const adminOwnerId = accountAdmin(tenant, ownerProfile ? { ...ownerProfile, id: ownerId } : null);
  const hasAdmin = Boolean(adminOwnerId) && typeof adminOwnerId === 'string' && !adminOwnerId.includes('/');
  if (optIn && !pickedFor(globalTool, 'admins', hasAdmin ? adminOwnerId : NO_ADMIN)) refuse();
  if (hasAdmin) {
    const adminToolDoc = await db.doc(`settings/platformTools_admin_${adminOwnerId}`).get().catch(() => null);
    const adminTool = adminToolDoc?.data()?.tools?.[id] ?? (optIn ? offTool : undefined);
    if (adminTool && !toolAvailable(adminTool, String(plan))) refuse(adminTool.maintenanceNotice);
    if (optIn && !pickedFor(adminTool, 'accounts', tenantId)) refuse();
  }
  return hasAdmin ? adminOwnerId : '';
}
