import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';
import { useAgencyBilling } from './billing';
import type { RootState } from '../store';

export function useCredits() {
  const { tenant, user } = useSelector((state: RootState) => state.auth);
  const isAgency = user?.accountType === 'agency';
  const shared = useAgencyBilling(isAgency ? (user?.id ?? null) : null);
  const scope = `${tenant?.id ?? ''}:${user?.id ?? ''}`;
  const [value, setValue] = useState<{ scope: string; balance: number | null }>({ scope: '', balance: null });
  // Billing-engine wallet (plans & subscriptions). When present it is the authoritative credit balance.
  const [wallet, setWallet] = useState<{ scope: string; balance: number | null }>({ scope: '', balance: null });

  useEffect(() => {
    if (isAgency || !tenant?.id || !user?.id) return;
    const key = `gos-settings-v1:${tenant.id}:${user.id}`;
    return onSnapshot(doc(db, 'tenants', tenant.id, 'workspaceState', encodeURIComponent(key)), snapshot => {
      const balance = snapshot.data()?.value?.balance;
      setValue({ scope, balance: typeof balance === 'number' && Number.isFinite(balance) && balance >= 0 ? balance : null });
    }, () => setValue({ scope, balance: null }));
  }, [isAgency, tenant?.id, user?.id, scope]);

  useEffect(() => {
    if (isAgency || !user?.id) return;
    return onSnapshot(doc(db, 'billingWallets', user.id), snapshot => {
      const balance = snapshot.exists() ? snapshot.data()?.balance : undefined;
      setWallet({ scope, balance: typeof balance === 'number' && Number.isFinite(balance) ? balance : null });
    }, () => setWallet({ scope, balance: null }));
  }, [isAgency, user?.id, scope]);

  if (isAgency) {
    return typeof shared.data?.credits === 'number' && Number.isFinite(shared.data.credits) ? shared.data.credits : null;
  }
  if (wallet.scope === scope && wallet.balance !== null) return wallet.balance;
  return value.scope === scope ? value.balance : null;
}
