import { doc, getDoc, setDoc } from 'firebase/firestore';
import { store } from '../store';
import { primaryAuth, primaryDb } from './firebase';
import { isDemoSessionActive } from '../demo/mode';
import { sanitizeWorkspacePreferences, type WorkspacePreferences } from './workspacePreferences';

export function canEditPlatformLanding() {
  const { role, impersonation, user } = store.getState().auth;
  return role === 'SUPER_ADMIN' && !impersonation && !!user && primaryAuth.currentUser?.uid === user.id && !isDemoSessionActive();
}

export async function requirePlatformLandingEditor() {
  if (!canEditPlatformLanding()) throw new Error('Super Admin access is required.');
  const uid = primaryAuth.currentUser!.uid;
  const profile = (await getDoc(doc(primaryDb, 'users', uid))).data();
  if (!canEditPlatformLanding() || primaryAuth.currentUser?.uid !== uid ||
      !['SUPER_ADMIN', 'super_admin'].includes(profile?.role) ||
      !['active', 'activated'].includes(String(profile?.status ?? 'Active').toLowerCase())) {
    throw new Error('Super Admin access is required.');
  }
}

export async function savePlatformAppearance(input: WorkspacePreferences) {
  await requirePlatformLandingEditor();
  const { name, logoUrl, theme, language, currency, mode, timezone } = sanitizeWorkspacePreferences(input);
  await setDoc(doc(primaryDb, 'settings', 'publicAppearance'), {
    values: { name, logoUrl, theme, language, currency, mode, timezone },
  });
}
