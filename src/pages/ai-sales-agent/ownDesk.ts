import { auth as firebase } from '../../backend/firebase';
import type { AuthState } from '../../types/auth';

/**
 * Whether this person works in the open account as its own team does: calls ring for them and every tab opens.
 * An agency user is the admin's own second account, so an admin who switched to it counts. In any other account an
 * admin is only looking. The switch must have signed in as that account; the database refuses everything else.
 */
export const ownDesk = ({ impersonation, user }: Pick<AuthState, 'impersonation' | 'user'>) => !impersonation
  || impersonation.role === 'ADMIN' && user?.accountType === 'agency' && firebase.currentUser?.uid === user.id;
