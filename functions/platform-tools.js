import { HttpsError } from 'firebase-functions/v2/https';

export const permissionTools = { copilot: 'ai-copilot', funnels: 'funnel-builder', forms: 'funnel-builder', crm: 'crm-pipeline', inbox: 'unified-inbox', 'inbox.send': 'unified-inbox', booking: 'booking-engine', products: 'products-payments', 'follow-up': 'ai-followup', analytics: 'analytics-bi', domains: 'custom-domains', integrations: 'webhooks-api', 'email-sms': 'email-sms', portal: 'client-portal' };
export function toolAvailable(tool, plan = '') {
  if (!tool) return true;
  if (tool.enabled === false || ['Disabled', 'Maintenance'].includes(tool.status ?? '')) return false;
  if (!plan || !tool.accessTier) return true;
  return tool.accessTier === 'all' || tool.accessTier === 'pro_agency' && ['pro', 'agency'].includes(plan.toLowerCase()) || tool.accessTier === 'agency_only' && plan.toLowerCase() === 'agency';
}
export async function checkPlatformTool(db, tenantId, permission) {
  const id = permissionTools[permission];
  if (!id) return;
  const [globalDoc, tenantSnap] = await Promise.all([
    db.doc('settings/platformTools').get(),
    db.doc(`tenants/${tenantId}`).get(),
  ]);
  const tenant = tenantSnap.data() ?? {};
  const plan = typeof tenant.plan === 'string' ? tenant.plan : tenant.planId ?? tenant.subscription?.plan ?? '';
  const globalTool = globalDoc.data()?.tools?.[id];
  if (globalTool && !toolAvailable(globalTool, String(plan))) {
    throw new HttpsError('failed-precondition', globalTool.maintenanceNotice || 'This tool is unavailable for this workspace. Contact your administrator.');
  }
  const adminOwnerId = tenant.supportParentId || tenant.billingOwnerId || tenant.ownerId || tenant.ownerUid || '';
  if (adminOwnerId && typeof adminOwnerId === 'string' && !adminOwnerId.includes('/')) {
    const adminToolDoc = await db.doc(`settings/platformTools_admin_${adminOwnerId}`).get().catch(() => null);
    const adminTool = adminToolDoc?.data()?.tools?.[id];
    if (adminTool && !toolAvailable(adminTool, String(plan))) {
      throw new HttpsError('failed-precondition', adminTool.maintenanceNotice || 'This tool is unavailable for this workspace. Contact your administrator.');
    }
  }
}
