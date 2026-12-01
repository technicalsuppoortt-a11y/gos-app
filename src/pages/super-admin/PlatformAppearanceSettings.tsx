import { useState, type FormEvent } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { backendError } from '../../backend/firebase';
import { savePlatformAppearance } from '../../backend/landingGovernance';
import { preferenceDefaults, useWorkspacePreferences, type WorkspacePreferences } from '../../backend/workspacePreferences';
import { LOCALE_OPTIONS } from '../../i18n/initialLocale';
import { translateText as t } from '../../i18n/display';
import { AdminCustomSelect as AdminDropdown } from '../admin/AdminDashboardControls';
import { Globe, Image, SlidersHorizontal } from 'lucide-react';
import { PlatformThemePicker } from './PlatformThemePicker';
import './platform-appearance.css';

export function PlatformAppearanceSettings() {
  const allowed = useSelector((s: RootState) => s.auth.role === 'SUPER_ADMIN' && !s.auth.impersonation);
  const { publicValues } = useWorkspacePreferences();
  const [draft, setDraft] = useState<WorkspacePreferences | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const values = draft ?? publicValues ?? preferenceDefaults;
  const edit = <K extends keyof WorkspacePreferences>(key: K, value: WorkspacePreferences[K]) => {
    setDraft({ ...values, [key]: value }); setNotice(''); setError('');
  };
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !draft) return;
    setBusy(true); setNotice(''); setError('');
    try { await savePlatformAppearance(draft); setDraft(null); setNotice('Platform appearance saved.'); }
    catch (cause) { setError(backendError(cause)); }
    finally { setBusy(false); }
  }
  async function upload(file?: File) {
    if (!file) return;
    setError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || !file.size || file.size > 250 * 1024) {
      setError('Choose a PNG, JPEG or WebP logo up to 250 KB.'); return;
    }
    setBusy(true);
    try {
      const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Could not read the logo.'));
        reader.readAsDataURL(file);
      });
      edit('logoUrl', url);
    } catch (cause) { setError(backendError(cause)); }
    finally { setBusy(false); }
  }
  if (!allowed) return null;
  return <form className="saw-settings platform-appearance" onSubmit={save}>
    <section className="saw-panel">
      <div className="platform-appearance-heading"><div><h2>{t('Platform appearance')}</h2><p>{t('Manage the platform brand and public landing page defaults.')}</p></div><SlidersHorizontal size={20} aria-hidden="true"/></div>
      {notice && <p className="saw-notice" role="status">{t(notice)}</p>}
      {error && <p className="saw-warning" role="alert">{t(error)}</p>}
      <fieldset disabled={busy}>
        <section className="platform-appearance-section"><h3><Image size={17}/>{t('Brand identity')}</h3>
          <div className="saw-form-grid"><label>{t('Brand name')}<input required maxLength={180} value={values.name} onChange={e => edit('name', e.target.value)}/></label></div>
          <div className="platform-logo-fields"><div className="platform-logo-preview"><img src={values.logoUrl} alt={values.name}/></div>
            <label className="platform-logo-upload">{t('Platform logo')}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }}/><small>{t('PNG, JPEG or WebP up to 250 KB.')}</small></label>
          </div>
        </section>
        <section className="platform-appearance-section"><h3><Globe size={17}/>{t('Language & appearance defaults')}</h3>
          <div className="saw-form-grid">
            <label>{t('Default language')}<AdminDropdown fullWidth disabled={busy} ariaLabel={t('Default language')} value={values.language} options={LOCALE_OPTIONS.map(locale => ({ value: locale.code, label: t(locale.englishLabel) }))} onChange={value => edit('language', value as WorkspacePreferences['language'])}/></label>
            <label>{t('Default appearance mode')}<AdminDropdown fullWidth disabled={busy} ariaLabel={t('Default appearance mode')} value={values.mode === 'dark' ? 'dark' : 'light'} options={[{ value: 'light', label: t('Light') }, { value: 'dark', label: t('Dark') }]} onChange={value => edit('mode', value as 'dark' | 'light')}/></label>
          </div>
        </section>
        <div className="platform-appearance-section"><PlatformThemePicker value={values.theme} mode={values.mode === 'dark' ? 'dark' : 'light'} name={values.name} disabled={busy} onChange={value => edit('theme', value)}/></div>
      </fieldset>
      <div className="saw-actions platform-appearance-footer"><button type="button" disabled={busy || !draft} onClick={() => { setDraft(null); setError(''); }}>{t('Discard changes')}</button><button type="submit" className="saw-primary" disabled={busy || !draft}>{t(busy ? 'Saving…' : 'Save appearance')}</button></div>
    </section>
  </form>;
}
