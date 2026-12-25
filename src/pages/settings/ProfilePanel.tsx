import { currencyOptions } from '../../utils/currency';
import { logoutFirebase } from '../../backend/session';
import { showToast as authToast, showToast } from '../../utils/toast';
import { useUILanguage, translateText, localizeNode } from '../../i18n/display';
import { normalizeLocale } from '../../i18n/initialLocale';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { useBlocker, useNavigate } from 'react-router-dom';
import { CalendarDays, Camera, Check, Clock3, Globe2, Mail, Megaphone, Moon, Phone, Trash2, UserRound } from 'lucide-react';
import { LinkedinLogo, YoutubeLogo } from '@phosphor-icons/react';
import { InstagramIcon, FacebookIcon } from '../inbox/ChannelIcons';
import portrait from '../../assets/inbox/mohamed.jpg';
import type { RootState } from '../../store';
import { Badge, Card, Field, Modal, Toggle } from './kit';
import { Select } from '../../components/ui/Select';
import { TimezoneSelect } from '../../components/ui/TimezoneSelect';
import { friendlyError, settingsApiEnabled, settingsRequest } from './data';
import type { Profile, SettingsData } from './data';
import { PanelHeading } from './kit';
import { ChangePasswordCard } from './ChangePasswordCard';
import { SidebarSurfaceControls } from '../../components/common/SidebarSurfaceControls';
import { inheritWorkspacePreferences, preferenceDefaults, useWorkspacePreferences, uploadProfilePhoto, type PersonalPreferences } from '../../backend/workspacePreferences';

export function ProfilePanel({ data, save }: {
  data: SettingsData;
  save: (data: SettingsData, preferences: PersonalPreferences, emailChangeRequested?: boolean) => Promise<void>;
}) {
  const language = useUILanguage();
  const file = useRef<HTMLInputElement>(null), navigate = useNavigate();
  const theme = useSelector((s: RootState) => s.ui.theme);
  const { effective, values, setPreference, uid, loading, error: preferencesError } = useWorkspacePreferences();
  const [photo, setPhoto] = useState<{ file: File; preview: string } | null>(null);
  const [edits, setEdits] = useState<Partial<Profile>>({});
  const [preferences, setPreferences] = useState<PersonalPreferences>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const isDirty = !!photo || Object.keys(edits).length > 0 || Object.keys(preferences).length > 0;
  const display = <K extends keyof PersonalPreferences>(key: K) =>
    preferences[key] === null ? (values ?? preferenceDefaults)[key] : preferences[key] ?? effective[key];
  const resolvedLangCode = normalizeLocale(display('language')) ?? 'en';
  const languageDisplayMap: Record<string, string> = {
    ar: 'Arabic',
    en: 'English',
    nl: 'Dutch',
    de: 'German',
  };
  const draft: Profile = {
    ...data.profile,
    ...edits,
    language: languageDisplayMap[resolvedLangCode] ?? 'English',
    currency: display('currency'),
    timezone: display('timezone'),
    mode: display('mode'),
    dateFormat: display('dateFormat') ?? 'DD / MM / YYYY',
  };

  const closeDelete = useCallback(() => setDeleteOpen(false), []);
  const blocker = useBlocker(({ nextLocation }) => isDirty && !busy && nextLocation.pathname !== '/auth/login');
  const closeLeave = useCallback(() => { if (blocker.state === 'blocked') blocker.reset(); }, [blocker]);
  useEffect(() => { const handler = (e: BeforeUnloadEvent) => { if (isDirty) { e.preventDefault(); e.returnValue = ''; } }; window.addEventListener('beforeunload', handler); return () => window.removeEventListener('beforeunload', handler); }, [isDirty]);

  const update = <K extends keyof Profile>(key: K, value: Profile[K]) =>
    setEdits(current => ({ ...current, [key]: value }));
  const updatePreference = <K extends keyof PersonalPreferences>(key: K, value: PersonalPreferences[K]) =>
    setPreferences(current => ({ ...current, [key]: value }));
  const updateRegional = <K extends 'language' | 'currency' | 'mode' | 'sidebarSurfaceLight' | 'sidebarSurfaceDark'>(key: K, value: PersonalPreferences[K]) => {
    if (setPreference) setPreference({ [key]: value });
    else updatePreference(key, value);
  };
  const isDarkModeChecked = draft.mode === 'system' ? window.matchMedia('(prefers-color-scheme: dark)').matches : (draft.mode ?? theme) === 'dark';
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.preview); }, [photo]);
  const avatar = photo?.preview ?? draft.photo;
  const avatarView = (large = false) => avatar ? <img className={`st-avatar${large ? ' large' : ''}`} src={avatar} alt={draft.name} onError={e => { e.currentTarget.onerror = null; e.currentTarget.src = portrait; }}/>: <span className={`st-avatar st-initials${large ? ' large' : ''}`}>{draft.name.split(' ').map(x => x[0]).slice(0, 2).join('')}</span>;

  return <>
    {localizeNode(blocker.state === 'blocked' && (
      <Modal title={translateText("Leave without saving?")} close={closeLeave}>
        <p>{translateText("Your profile changes haven’t been saved.")}</p>
        <div className="st-modal-actions">
          <button className="st-secondary" onClick={closeLeave}>{translateText("Keep editing")}</button>
          <button className="st-danger" onClick={() => { blocker.proceed(); }}>{translateText("Discard changes")}</button>
        </div>
      </Modal>
    ))}
    <PanelHeading title={translateText("Profile Settings")} description={translateText("Manage your personal information and account preferences.")}/>
    <form onSubmit={async e => {
      e.preventDefault();
      setBusy(true);
      setError('');
      try {
        const uploaded = photo ? { photo: await uploadProfilePhoto(uid, photo.file) } : {};
        const emailChangedByUser =
          typeof edits.email === 'string' &&
          Boolean(edits.email.trim()) &&
          edits.email.trim().toLowerCase() !== (data.profile.email || '').trim().toLowerCase();
        await save(
          {
            ...data,
            profile: {
              ...data.profile,
              ...edits,
              email: (edits.email ?? data.profile.email).trim() || data.profile.email,
              ...uploaded,
            },
          },
          preferences,
          emailChangedByUser
        );
        setPhoto(null);
        setEdits({});
        setPreferences({});
      } catch (e) {
        setError(friendlyError(e));
      } finally {
        setBusy(false);
      }
    }}>
      <fieldset className="min-w-0" disabled={busy || loading}>
      <div className="st-profile-grid">
        <Card className="st-profile-form">
          <div className="st-section-title"><h3>{translateText("Profile Photo")}</h3><p>{translateText("This photo will be used across your account.")}</p></div>
          <div className="st-photo-row">
            <div className="st-avatar-wrap">
              {avatarView(true)}
              <button type="button" aria-label={translateText("Change profile photo")} className="st-camera" onClick={() => file.current?.click()}><Camera size={13}/></button>
            </div>
            <div>
              <div className="st-photo-actions">
                <button type="button" className="st-secondary" onClick={() => file.current?.click()}>{translateText("Change Photo")}</button>
                <button type="button" className="st-danger" onClick={() => { setPhoto(null); update('photo', ''); }}>{translateText("Remove")}</button>
              </div>
              <small>{translateText("JPG, PNG or GIF. Max 5MB.")}</small>
            </div>
            <input ref={file} type="file" hidden accept="image/jpeg,image/png,image/gif" onChange={e => {
              const image = e.target.files?.[0];
              e.target.value = '';
              if (!image) return;
              if (!['image/jpeg', 'image/png', 'image/gif'].includes(image.type) || image.size > 5 * 1024 * 1024) {
                setError('Choose a JPG, PNG or GIF image smaller than 5MB.');
                return;
              }
              setPhoto({ file: image, preview: URL.createObjectURL(image) });
              setError('');
            }}/>
          </div>

          <div className="st-section-title"><h3>{translateText("Personal Information")}</h3><p>{translateText("Update your personal details.")}</p></div>
          <div className="st-form-grid">
            <Field label={translateText("Full Name")}><input required maxLength={100} dir="auto" style={{ unicodeBidi: 'plaintext' }} autoComplete="name" value={draft.name} onChange={e => update('name', e.target.value)}/></Field>
            <Field label={translateText("Email Address")}><input type="email" required autoComplete="email" value={draft.email} onChange={e => update('email', e.target.value)}/></Field>
            <Field label={translateText("Phone Number")}><span className="st-phone-field"><span aria-label={translateText("Egypt")}>🇪🇬</span><input type="tel" autoComplete="tel" value={draft.phone} onChange={e => update('phone', e.target.value)}/></span></Field>
            <Field label={translateText("Language")}>
              <Select
                value={draft.language}
                onChange={value => updateRegional('language', normalizeLocale(value) ?? 'en')}
                options={[
                  { value: 'Arabic', label: 'AR · Arabic' },
                  { value: 'English', label: 'EN · English' },
                  { value: 'Dutch', label: 'NL · Dutch' },
                  { value: 'German', label: 'DE · Deutsch' },
                ]}
              />
            </Field>
            <Field label={translateText("Currency")}><Select value={draft.currency || 'USD'} onChange={value => updateRegional('currency', value)} options={currencyOptions(language)} /></Field>
            <Field label={translateText("Timezone")}><TimezoneSelect value={draft.timezone} onChange={value => updatePreference('timezone', value)}/></Field>
            <Field label={translateText("Date Format")}><Select value={draft.dateFormat || 'DD / MM / YYYY'} onChange={value => updatePreference('dateFormat', value)} options={['DD / MM / YYYY', 'MM / DD / YYYY', 'YYYY / MM / DD']} /></Field>
          </div>

          <div className="st-section-title st-preferences-title"><h3>{translateText("Preferences")}</h3><p>{translateText("Customize your experience.")}</p></div>
          {localizeNode([
            { name: 'Email Notifications', text: 'Receive important updates via email', icon: Mail, value: draft.emailNotifications, change: (v: boolean) => update('emailNotifications', v) },
            { name: 'Marketing Updates', text: 'Receive tips, new features and offers', icon: Megaphone, value: draft.marketing, change: (v: boolean) => update('marketing', v) },
            {
              name: 'Appearance Mode',
              text: isDarkModeChecked ? 'Dark mode' : 'Light mode',
              icon: Moon,
              value: isDarkModeChecked,
              change: (checked: boolean) => updateRegional('mode', checked ? 'dark' : 'light'),
            }
          ].map(p => (
            <div key={p.name} className="st-preference">
              <span className="st-preference-icon"><p.icon size={17}/></span>
              <span><b>{localizeNode(p.name)}</b><small>{localizeNode(p.text)}</small></span>
              <Toggle label={p.name} checked={p.value} onChange={p.change}/>
            </div>
          )))}
          <SidebarSurfaceControls
            variant="panel"
            lightValue={display('sidebarSurfaceLight') ?? 'white'}
            darkValue={display('sidebarSurfaceDark') ?? 'navy'}
            onChangeLight={value => updateRegional('sidebarSurfaceLight', value)}
            onChangeDark={value => updateRegional('sidebarSurfaceDark', value)}
            disabled={loading || busy}
          />
          <button type="button" className="st-secondary" disabled={loading || busy || !!preferencesError}
            onClick={() => {
              if (setPreference) {
                setPreferences({});
                setPreference(inheritWorkspacePreferences);
              } else setPreferences(inheritWorkspacePreferences);
            }}>{translateText("Use workspace defaults")}</button>
        </Card>

        <aside className="st-profile-summary">
          <Card title={translateText("Account Overview")} action={<Badge>{translateText("Active")}</Badge>}>
            <dl className="st-account-list">
              {[[UserRound, 'Name', draft.name], [Mail, 'Email', draft.email], [Phone, 'Phone', draft.phone || '—'], [Globe2, 'Language', translateText(draft.language)], [Clock3, 'Timezone', draft.timezone], [CalendarDays, 'Member Since', draft.memberSince || '—']].map(([Icon, label, value]) => {
                const I = Icon as typeof UserRound;
                return <div key={String(label)}><dt><I size={15}/>{translateText(String(label))}</dt><dd><bdi>{String(value)}</bdi></dd></div>;
              })}
            </dl>
          </Card>
          <Card title={translateText("Profile Preview")} description="This is how your profile appears to clients.">
            <div className="st-preview">
              {avatarView()}
              <b dir="auto">{draft.name}</b>
              <small>{draft.title}</small>
              <p dir="auto">{draft.bio}</p>
              <div className="st-socials">
                <a href="https://www.instagram.com/" target="_blank" rel="noreferrer" aria-label={translateText("Instagram")}><InstagramIcon size={18}/></a>
                <a href="https://www.facebook.com/" target="_blank" rel="noreferrer" aria-label={translateText("Facebook")}><FacebookIcon size={18}/></a>
                <a href="https://www.youtube.com/" target="_blank" rel="noreferrer" aria-label={translateText("YouTube")}><YoutubeLogo weight="fill" size={20} color="#ff0033"/></a>
                <a href="https://www.linkedin.com/" target="_blank" rel="noreferrer" aria-label={translateText("LinkedIn")}><LinkedinLogo weight="fill" size={18} color="#0a7db5"/></a>
              </div>
              <button className="st-primary" type="button" onClick={() => navigate('/dashboard/booking')}><CalendarDays size={15}/>{translateText("Book a Call")}</button>
            </div>
          </Card>
        </aside>
      </div>

      {localizeNode((error || preferencesError) && <p className="st-error" role="alert">{localizeNode(error || preferencesError)}</p>)}
      <div className="st-form-footer st-form-footer-end">
        <button className="st-primary" disabled={busy || loading}><Check size={15}/>{localizeNode(busy ? 'Saving…' : 'Save Changes')}</button>
      </div>
      </fieldset>
    </form>

    <ChangePasswordCard className="w-full" />

    <Card
      className="w-full st-danger-zone-card"
      title={translateText("Danger Zone")}
      description={translateText("Permanently delete your account and personal data. This action cannot be undone.")}
    >
      <div className="st-danger-zone-row">
        <div className="st-danger-zone-copy">
          <b>{translateText("Delete Account")}</b>
          <small>{translateText("Once deleted, your workspace access and personal profile cannot be recovered.")}</small>
        </div>
        <button
          type="button"
          className="st-danger"
          disabled={busy || loading}
          onClick={() => {
            setError('');
            setConfirmation('');
            setDeleteOpen(true);
          }}
        >
          <Trash2 size={14}/>{translateText("Delete Account")}
        </button>
      </div>
    </Card>

    {localizeNode(deleteOpen && (
      <Modal title={translateText("Delete your account?")} close={closeDelete}>
        <p>{translateText("This permanently deletes your account and personal data. This action cannot be undone.")}</p>
        <Field label={translateText("Type DELETE to confirm")}><input value={confirmation} onChange={e => setConfirmation(e.target.value)} autoComplete="off" placeholder="DELETE"/></Field>
        {localizeNode(!settingsApiEnabled && <p className="st-note">{translateText("Account deletion requires the account service to be connected. Your account will remain active.")}</p>)}
        {localizeNode(error && <p className="st-error" role="alert">{localizeNode(error)}</p>)}
        <div className="st-modal-actions">
          <button className="st-secondary" onClick={closeDelete}>{translateText("Cancel")}</button>
          <button disabled={confirmation.trim().toUpperCase() !== 'DELETE' || busy} className="st-danger" onClick={async () => {
            setBusy(true);
            try {
              await settingsRequest('/account', { confirmation: 'DELETE' }, 'DELETE');
              void logoutFirebase().catch(error => authToast.error(error.message));
              navigate('/auth/login', { replace: true });
            } catch (e) {
              setError(friendlyError(e));
            } finally {
              setBusy(false);
            }
          }}>{translateText("Delete Account")}</button>
        </div>
      </Modal>
    ))}
  </>;
}
