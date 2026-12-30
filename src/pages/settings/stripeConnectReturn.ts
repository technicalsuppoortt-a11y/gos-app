type Attempt = { state: string; scope: 'admin' | 'user'; ownerId: string; back: string; agencyAdmin?: string };
type Result = 'complete' | 'cancelled' | 'expired' | 'failed' | 'session' | 'assigned' | 'unconfirmed' | 'interrupted';
export type ReturnResult = { status: Result; back: string };
export const storageKey = 'upklick.stripe.connect';

export async function finishStripeReturn(
  page: Pick<Location, 'search' | 'origin' | 'pathname'>,
  storage: Pick<Storage, 'getItem' | 'removeItem'>,
  currentUser: (attempt: Attempt) => Promise<string | undefined>,
  submit: (attempt: Attempt, code: string) => Promise<{
    enabled: boolean; link?: { active: boolean; account: string; disconnecting?: boolean };
  }>,
): Promise<ReturnResult> {
  let back = '/dashboard/settings/payment-methods';
  const params = new URLSearchParams(page.search);
  try {
    const saved: Attempt | null = JSON.parse(storage.getItem(storageKey) || 'null');
    if (typeof saved?.back === 'string') {
      const target = new URL(saved.back, page.origin);
      if (target.origin === page.origin && target.pathname !== page.pathname) back = target.href;
    }
    if (!saved?.state || saved.state !== params.get('state')) return { status: 'expired', back };
    storage.removeItem(storageKey);
    if (params.get('error') === 'access_denied') return { status: 'cancelled', back };
    const code = params.get('code');
    if (params.has('error') || !code) return { status: 'failed', back };
    const uid = await currentUser(saved);
    const expected = saved.scope === 'user' && saved.agencyAdmin ? saved.agencyAdmin : saved.ownerId.replace(/^workspace-/, '');
    if (!uid || uid !== expected) return { status: 'session', back };
    const result = await submit(saved, code);
    const confirmed = result?.enabled && result.link?.active && result.link.account && !result.link.disconnecting;
    return { status: confirmed ? 'complete' : 'unconfirmed', back };
  } catch (e) {
    const error = e as { code?: string; message?: string };
    if (error?.code === 'functions/unauthenticated') return { status: 'session', back };
    if (error?.message?.includes('Expired or invalid Stripe connection')) return { status: 'expired', back };
    if (error?.message?.includes('already assigned to another workspace')) return { status: 'assigned', back };
    if (['functions/unavailable', 'functions/deadline-exceeded'].includes(error?.code ?? '')) return { status: 'interrupted', back };
    return { status: 'failed', back };
  }
}
