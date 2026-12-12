import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../store';
import { useUILanguage } from '../i18n/display';
import { auth, callBackend } from './firebase';
const preparations = new Map<string, Promise<unknown>>();

export function AgencyLandingSeed() {
  const user = useSelector((state: RootState) => state.auth.user);
  const language = useUILanguage();
  const uid = user?.accountType === 'agency' ? user.id : null;
  useEffect(() => {
    if (!uid || auth.currentUser?.uid !== uid) return;
    const key = `${uid}:${language}`;
    if (preparations.has(key)) return;
    const preparation = callBackend('prepareAgencyWorkspace', { language }).catch(error => {
      preparations.delete(key);
      console.warn('Could not prepare the Agency user workspace.', error);
    });
    preparations.set(key, preparation);
  }, [uid, language]);
  return null;
}
