import { callBackend } from '../../backend/firebase';
import { browserStorage } from '../../utils/browserStorage';

/** The visitor's last call in this browser. It stays after the call ends, because many people pay or book a little later. */
export const LAST_CALL = 'gos.live.last';
const KEEP_MS = 7 * 86400_000;

/**
 * Tells the account which sales call an order or a booking came from. Matching by phone or email misses people who pay
 * with other details than the ones they gave on the call. It never gets in the way of the order itself.
 */
export function tellSalesCall(kind: 'order' | 'booking', id: string, tenantId?: string) {
  try {
    const call = JSON.parse(browserStorage.getItem(LAST_CALL) ?? 'null') as { callId?: string; deskId?: string; guest?: string; at?: number } | null;
    if (!call?.callId || tenantId && call.deskId !== tenantId || Date.now() - Number(call.at ?? 0) > KEEP_MS) return;
    void callBackend('publicSalesCall', { operation: 'bought', deskId: call.deskId, callId: call.callId, guest: call.guest, kind, id }).catch(() => undefined);
  } catch { /* Nothing was kept in this browser. */ }
}
