import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { store } from '../store';
import { toolPolicyAllows, unavailableToolPolicy } from './toolPolicy';

/** Enforce Firebase operational policy before an existing external API mutation. */
export async function checkGosToolPolicy(path: string, method = 'GET') {
  if (method === 'GET') return;
  const toolId = path.startsWith('/crm/') ? 'crm-pipeline' : path.startsWith('/inbox/') ? 'unified-inbox' : path.startsWith('/ai/copilot') ? 'ai-copilot' : path.startsWith('/ai/') || path.startsWith('/flows') ? 'ai-followup' : '';
  if (!toolId) return;
  await auth.authStateReady();
  if (!auth.currentUser) throw new Error('Sign in to continue.');
  let config;
  try {
    const globalSnap = await getDoc(doc(db, 'settings', 'platformTools'));
    const globalConfig = globalSnap.data()?.tools?.[toolId];
    config = globalConfig;
    const profileSnap = await getDoc(doc(db, 'users', auth.currentUser.uid)).catch(() => null);
    const profileData = profileSnap?.data();
    const adminOwnerId = String(
      profileData?.billingOwnerId ||
        profileData?.supportParentId ||
        (!profileData?.isTeamMember ? profileData?.ownerId : '') ||
        '',
    ).trim();
    if (
      adminOwnerId &&
      !adminOwnerId.includes('/') &&
      !(
        globalConfig &&
        (globalConfig.enabled === false ||
          /^(disabled|maintenance)$/i.test(String(globalConfig.status || '').trim()))
      )
    ) {
      const adminSnap = await getDoc(
        doc(db, 'settings', `platformTools_admin_${adminOwnerId}`),
      ).catch(() => null);
      const adminConfig = adminSnap?.data()?.tools?.[toolId];
      if (adminConfig) {
        config = { ...(globalConfig ?? {}), ...adminConfig };
      }
    }
    if (!config) return;
    if (!toolPolicyAllows({ ...config, accessTier: 'all' })) throw new Error(config.maintenanceNotice || 'This tool is currently unavailable. Contact your administrator.');
    if (config.accessTier && config.accessTier !== 'all') {
      const resolvedTenantId =
        (typeof profileData?.tenantId === 'string' && profileData.tenantId.trim()) ||
        store.getState().auth.tenant?.id ||
        '';
      if (resolvedTenantId) {
        const tenant = (await getDoc(doc(db, 'tenants', resolvedTenantId))).data();
        const plan = String(typeof tenant?.plan === 'string' ? tenant.plan : tenant?.planId ?? tenant?.subscription?.plan ?? '').toLowerCase();
        if (!toolPolicyAllows(config, plan)) throw new Error('This tool is unavailable on your workspace plan.');
      }
    }
  }
  catch (error) {
    // The external API still authenticates the caller and enforces its own
    // tenant permissions. An optional policy rollout must not disable it.
    if (unavailableToolPolicy(error)) return;
    throw error;
  }
}
