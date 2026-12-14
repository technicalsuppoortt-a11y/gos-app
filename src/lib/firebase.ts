import { auth, db, firebaseConfig } from '../backend/firebase';

export async function gosFirebase() {
  if (!firebaseConfig.projectId) throw new Error('Unexpected platform configuration.');
  return { auth, db };
}
