import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { backendError, primaryDb } from '../../backend/firebase';
import { WorkspaceSwitcher, type SwitchableAccount } from './SubAccountSwitcher';

let cachedAdminWorkspaces: SwitchableAccount[] | null = null;

export function PlatformAccountSwitcher({ isCollapsed }: { isCollapsed?: boolean }) {
  const [source, setSource] = useState<{ accounts: SwitchableAccount[]; message: string }>(() =>
    cachedAdminWorkspaces
      ? { accounts: cachedAdminWorkspaces, message: '' }
      : { accounts: [], message: 'Loading workspaces…' }
  );
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    return onSnapshot(
      query(collection(primaryDb, 'users'), where('role', '==', 'ADMIN')),
      snapshot => {
        const accounts = snapshot.docs.flatMap(row => {
          const {
            role,
            status,
            tenantId,
            name,
            email,
            contactEmail,
            activatedUid,
            deletedAt,
            accountType,
          } = row.data();
          const workspaceId =
            typeof tenantId === 'string' && tenantId ? tenantId : role === 'ADMIN' ? row.id : '';
          // Strictly restrict Super Admin workspace switching to active Admin accounts only
          // (exclude non-admin USER accounts and Agency user sub-accounts).
          if (
            role !== 'ADMIN' ||
            accountType === 'agency' ||
            !/^(active|activated)$/i.test(status) ||
            !workspaceId ||
            activatedUid ||
            deletedAt
          ) {
            return [];
          }
          const address =
            typeof email === 'string' ? email : typeof contactEmail === 'string' ? contactEmail : '';
          return [
            {
              id: row.id,
              name: typeof name === 'string' ? name : address,
              email: address,
              tenantId: workspaceId,
              role: 'ADMIN',
              status: 'Active',
            } satisfies SwitchableAccount,
          ];
        });
        accounts.sort((a, b) => a.name.localeCompare(b.name));
        cachedAdminWorkspaces = accounts;
        setSource({ accounts, message: '' });
      },
      cause => setSource({ accounts: cachedAdminWorkspaces ?? [], message: backendError(cause) })
    );
  }, [open]);

  return (
    <WorkspaceSwitcher
      platform
      isCollapsed={isCollapsed}
      liveInvites={source.accounts}
      sourceMessage={source.message}
      onOpenChange={setOpen}
    />
  );
}
