/** Platform configuration supplements workspace permissions; it never replaces them. */
export function unavailableToolPolicy(error: unknown) {
  const code = String((error as { code?: string })?.code ?? '').replace(/^firestore\//, '');
  return ['permission-denied', 'unavailable', 'not-found'].includes(code);
}

/** Tools that stay hidden until the platform turns them on, then until the account's admin turns them on. */
export const optInTools = ['ai-sales-agent'];
export const isOptInTool = (id: string) => optInTools.includes(id);

type ToolSwitch = { enabled?: boolean; status?: string; settings?: Record<string, unknown> };
/** Who a switch covers: the platform picks admins, an admin picks accounts. The server has the same rule in functions/platform-tools.js. */
function pickedFor(tool: ToolSwitch | undefined, list: 'admins' | 'accounts', id: string) {
  const picks = tool?.settings?.[list] as Record<string, boolean> | undefined;
  return picks?.[id] ?? tool?.settings?.[`${list}Default`] !== 'off';
}
const NO_ADMIN = 'none';
const switchedOff = (tool: ToolSwitch | undefined) => !tool || tool.enabled === false || tool.status === 'Disabled';

/** Which switch decides an opt-in tool. `adminId` is empty for accounts that belong to the platform itself, `accountId` on pages that are not about one account. */
export function optInToolSource(globalTool: ToolSwitch | undefined, adminTool: ToolSwitch | undefined, adminId: string, accountId = ''): 'platform-off' | 'admin-off' | 'platform' | 'admin' {
  if (switchedOff(globalTool) || !pickedFor(globalTool, 'admins', adminId || NO_ADMIN)) return 'platform-off';
  if (!adminId || globalTool?.status === 'Maintenance') return 'platform';
  return switchedOff(adminTool) || accountId && !pickedFor(adminTool, 'accounts', accountId) ? 'admin-off' : 'admin';
}

export function toolPolicyAllows(tool: { enabled?: boolean; status?: string; accessTier?: string } | undefined, plan = '', id = '') {
  if (!tool) return !isOptInTool(id);
  if (tool.enabled === false || ['Disabled', 'Maintenance'].includes(tool.status ?? '')) return false;
  // Legacy workspaces do not all have a subscription projection. Their verified
  // membership remains authoritative until a plan is actually available.
  if (!plan || !tool.accessTier || tool.accessTier === 'all') return true;
  const tier = plan.toLowerCase();
  return tool.accessTier === 'pro_agency' && ['pro', 'agency'].includes(tier) || tool.accessTier === 'agency_only' && tier === 'agency';
}
