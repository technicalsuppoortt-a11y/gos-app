import { callBackend } from '../../backend/firebase';
import { browserStorage } from '../../utils/browserStorage';
import { adChoice, reportResults, type CallKeys } from './callTracking';

/** The visitor's last call in this browser. It stays after the call ends, because many people pay or book a little later. */
export const LAST_CALL = 'gos.live.last';
const KEEP_MS = 7 * 86400_000;
/** A payment by card is confirmed a little after the order. We look a few times while the page is still open. */
const LOOK_AGAIN_MS = [4_000, 15_000, 45_000, 120_000];

/** The last call this browser made to this account, or to any account. */
export function lastCall(tenantId?: string): CallKeys | null {
  try {
    const call = JSON.parse(browserStorage.getItem(LAST_CALL) ?? 'null') as (Partial<CallKeys> & { at?: number }) | null;
    return call?.callId && call.deskId && call.guest && (!tenantId || call.deskId === tenantId) && Date.now() - Number(call.at ?? 0) < KEEP_MS ? { callId: call.callId, deskId: call.deskId, guest: call.guest } : null;
  } catch { return null; }
}

/**
 * Tells the account which sales call an order or a booking came from. Matching by phone or email misses people who pay
 * with other details than the ones they gave on the call. It never gets in the way of the order itself.
 */
export function tellSalesCall(kind: 'order' | 'booking', id: string, tenantId?: string) {
  const call = lastCall(tenantId);
  if (!call) return;
  void callBackend('publicSalesCall', { operation: 'bought', deskId: call.deskId, callId: call.callId, guest: call.guest, kind, id }).then(() => { if (adChoice(call.deskId)) return follow(call, kind, id); }).catch(() => undefined);
}
async function follow(call: CallKeys, kind: 'order' | 'booking', id: string) {
  const sales = await reportResults(call);
  if (kind === 'booking' || sales.includes(id)) return;
  for (const wait of LOOK_AGAIN_MS) {
    await new Promise(done => window.setTimeout(done, wait));
    if ((await reportResults(call)).includes(id)) return;
  }
}
