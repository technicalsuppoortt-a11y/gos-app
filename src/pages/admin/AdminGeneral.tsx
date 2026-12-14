import { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { doc, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import { auth, backendError, primaryDb } from '../../backend/firebase';
import { useUILanguage, translateText } from '../../i18n/display';
import type { RootState } from '../../store';

const defaults = { name: 'Upklick', supportEmail: '', logoUrl: '/upclick-logo.svg', primaryColor: '#7C3AED', timezone: 'Africa/Cairo', smtpHost: '', smtpPort: 587, senderEmail: '', smtpSecretReference: '' };
export function AdminGeneral({ embedded = false, onCancel, onSaved, onBusyChange }: { embedded?: boolean; onCancel?: () => void; onSaved?: () => void; onBusyChange?: (busy: boolean) => void } = {}) {
  const ar = useUILanguage().startsWith('ar');
  const { user, role } = useSelector((s: RootState) => s.auth);
  const uid = user?.id || '';
  const docId = role === 'SUPER_ADMIN' ? 'adminGeneral' : uid ? `adminGeneral_${uid}` : '';
  const [draft, setDraft] = useState(defaults), [revision, setRevision] = useState(0);
  const [baseline, setBaseline] = useState(defaults);
  const dirty = (Object.keys(defaults) as Array<keyof typeof defaults>).some(key => draft[key] !== baseline[key]);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(''), [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!docId) { setLoading(false); return; }
    setLoading(true);
    dirtyRef.current = false;
    setDraft(defaults); setBaseline(defaults); setSaved(false); setError('');
    return onSnapshot(doc(primaryDb, 'settings', docId), snap => {
      if (!dirtyRef.current) {
        const next = { ...defaults, ...snap.data()?.values };
        setDraft(next); setBaseline(next); setRevision(snap.data()?.revision ?? 0);
      }
      setLoading(false);
    }, e => { setLoading(false); setError(backendError(e)); });
  }, [docId]);
  async function save() {
    if (!docId || loading || busy || !dirty) return;
    setBusy(true); onBusyChange?.(true); setError(''); setSaved(false);
    try {
      Intl.DateTimeFormat('en', { timeZone: draft.timezone });
      if (draft.logoUrl && !draft.logoUrl.startsWith('/') && !draft.logoUrl.startsWith('https://')) throw new Error('Use a local path or HTTPS URL for the logo.');
      await runTransaction(primaryDb, async tx => {
        const target = doc(primaryDb, 'settings', docId);
        if (((await tx.get(target)).data()?.revision ?? 0) !== revision) throw new Error('Settings changed in another session. Reload before saving.');
        tx.set(target, { values: draft, revision: revision + 1, updatedAt: serverTimestamp(), updatedBy: auth.currentUser?.uid || uid });
      });
      setRevision(revision + 1); setBaseline(draft); setSaved(true); onSaved?.();
    } catch (e) { setError(backendError(e)); } finally { setBusy(false); onBusyChange?.(false); }
  }
  const fields = [['smtpHost', 'SMTP host', 'خادم SMTP'], ['smtpPort', 'SMTP port', 'منفذ SMTP'], ['senderEmail', 'Sender email', 'بريد المرسل'], ['smtpSecretReference', 'SMTP secret reference', 'مرجع سر SMTP']] as const;
  return <div className="adm-workspace">
    {!embedded && <div className="adm-page-head"><div><h1>{ar ? 'الإعدادات العامة' : translateText('Platform email')}</h1><p>{ar ? 'هوية المنصة والعلامة التجارية وإعدادات البريد.' : translateText('Server-managed SMTP configuration.')}</p></div></div>}
    <form className={`adm-panel${embedded ? ' adm-email-form' : ''}`} aria-busy={loading || busy} onSubmit={e => { e.preventDefault(); void save(); }}>
      <fieldset disabled={loading || busy || !docId} style={embedded ? undefined : { border: 0, padding: 24 }}>
        <div className={embedded ? 'adm-email-fields' : 'adm-form adm-cms-fields'}>
          {fields.map(([key, en, arabic]) => <label key={key}>{ar ? arabic : translateText(en)}
            <input dir={embedded ? 'ltr' : undefined} type={key.endsWith('Email') ? 'email' : key === 'smtpPort' ? 'number' : 'text'} required={key === 'smtpHost'} min={1} max={65535} maxLength={500} value={draft[key]} onChange={e => { setSaved(false); setDraft({ ...draft, [key]: key === 'smtpPort' ? Number(e.target.value) : e.target.value }); }}/>
          </label>)}
        </div>
        <p style={{ color: 'var(--adm-muted)' }}>{ar ? 'استخدم مرجع السر المحفوظ في الخادم لبيانات SMTP.' : translateText('Use a server-managed secret reference for SMTP credentials.')}</p>
        {embedded && loading && <p role="status">{translateText('Loading…')}</p>}
        {error && <p role="alert">{error}</p>}
        {saved && <p role="status">{ar ? 'تم الحفظ.' : translateText('Settings saved.')}</p>}
        <div className={embedded ? 'adm-dialog-actions' : undefined}>
          {onCancel && <button type="button" disabled={busy} onClick={onCancel}>{translateText('Cancel')}</button>}
          <button type="submit" className="adm-primary" disabled={!dirty || loading || busy || !docId}>{busy ? (ar ? 'جار الحفظ…' : translateText('Saving…')) : (ar ? 'حفظ التغييرات' : translateText('Save changes'))}</button>
        </div>
      </fieldset>
    </form>
  </div>;
}
