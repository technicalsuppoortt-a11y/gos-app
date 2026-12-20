import { useEffect, useMemo, useState } from 'react';
import { callBackend } from './firebase';
import { usePaymentMethods, type PaymentMethod } from './paymentMethods';

type Availability = { managed: boolean; available: boolean; mode?: string };

export function useStripeBillingMethods(scope: 'super_admin' | 'admin', ownerId: string) {
  const base = usePaymentMethods({ scope, targetId: scope === 'super_admin' ? 'platform' : ownerId });
  const [result, setResult] = useState<Availability & { ownerId: string }>();
  useEffect(() => {
    if (scope !== 'admin' || !ownerId) return;
    let active = true;
    void callBackend<Availability>('stripeConnect', { action: 'availability', scope, ownerId })
      .then(data => { if (active) setResult({ ...data, ownerId }); })
      .catch(() => { if (active) setResult({ managed: false, available: false, ownerId }); });
    return () => { active = false; };
  }, [scope, ownerId]);
  const methods = useMemo<PaymentMethod[]>(() => {
    if (scope !== 'admin' || !result?.managed || result.ownerId !== ownerId) return base.methods;
    const list = base.methods.filter(m => m.provider !== 'stripe');
    if (result.available) list.push({ id: 'stripe', provider: 'stripe', type: 'gateway', enabled: true,
      name: result.mode === 'live' ? 'Stripe' : 'Stripe (Test)', status: 'Connected', account: '', instructions: '' });
    return list;
  }, [scope, ownerId, result, base.methods]);
  return { ...base, methods, loading: base.loading || (scope === 'admin' && !!ownerId && result?.ownerId !== ownerId) };
}
