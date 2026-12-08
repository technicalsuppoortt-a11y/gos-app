import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { doc, onSnapshot } from 'firebase/firestore';
import { Mail, Plug, Settings2, ShieldCheck, Webhook, X } from 'lucide-react';
import type { RootState } from '../../store';
import { backendError, primaryDb } from '../../backend/firebase';
import { useTrackingConfig } from '../../backend/marketingTracking';
import { translateText, useUILanguage } from '../../i18n/display';
import { showToast } from '../../utils/toast';
import { WorkspaceBrandSettings } from './WorkspaceBrandSettings';
import { ChangePasswordCard } from '../settings/ChangePasswordCard';
import { DomainsPage } from '../../app/admin/DomainsPage';
import { AdminGeneral } from './AdminGeneral';
import { AdminOperations } from './AdminOperations';
import { AdminEventLogs } from './AdminEventLogs';
import { Channels, useMetaChannels } from '../flow-builder/Channels';
import { useCurrentAdminAccess } from '../onboarding/adminPermissionsAndLinks';
import './admin-settings.css';

export function AdminSettings() {
  const [params, setParams] = useSearchParams();
  const rawView = params.get('view') || 'workspace';
  const { canAccessAdmin } = useCurrentAdminAccess();
  const orderedViews = ['workspace', 'security', 'integrations', 'domains', 'transactions', 'events'] as const;
  const view = canAccessAdmin(`admin-settings:${rawView}`)
    ? rawView
    : (orderedViews.find(v => canAccessAdmin(`admin-settings:${v}`)) ?? 'workspace');
  useEffect(() => {
    if (view !== rawView && canAccessAdmin(`admin-settings:${view}`)) {
      setParams({ view }, { replace: true });
    }
  }, [view, rawView, canAccessAdmin, setParams]);
  const { user, role, tenant } = useSelector((s: RootState) => s.auth);
  const sessionKey = `${user?.id || ''}:${role}:${tenant?.id || ''}`;
  return <div className="adm-settings-unified">
    {view === 'security' ? <Security/> : view === 'integrations' ? <Connections key={sessionKey}/> : view === 'domains' ? <DomainsPage scope="admin"/> : view === 'transactions' ? <AdminOperations moduleId="transactions"/> : view === 'events' ? <AdminEventLogs key={sessionKey}/> : <WorkspaceBrandSettings workspaceOnly/>}
  </div>;
}

function Security() {
  useUILanguage();
  return <div className="adm-settings-security">
    <ChangePasswordCard adminLayout/>
    <aside className="adm-panel adm-password-guide">
      <ShieldCheck size={64} aria-hidden="true"/>
      <h2>{translateText('Keep your account secure')}</h2>
      <p>{translateText('Use a strong, unique password to protect your workspace and business data.')}</p>
      <hr/>
      <h3>{translateText('Password requirements')}</h3>
      <ul>{['At least 8 characters', 'One uppercase letter (A–Z)', 'One lowercase letter (a–z)', 'One number (0–9)', 'One special character (!@#$%)'].map(rule => <li key={rule}>{translateText(rule)}</li>)}</ul>
    </aside>
  </div>;
}

type ConnectionId = 'email' | 'meta' | 'webhooks';
function Connections() {
  useUILanguage();
  const { user, role } = useSelector((s: RootState) => s.auth);
  const [email, setEmail] = useState<boolean | null>(null);
  const [emailError, setEmailError] = useState('');
  const tracking = useTrackingConfig(true);
  const [modal, setModal] = useState<ConnectionId | ''>('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!user?.id) return;
    return onSnapshot(doc(primaryDb, 'settings', role === 'SUPER_ADMIN' ? 'adminGeneral' : `adminGeneral_${user.id}`), snap => {
      const values = snap.data()?.values;
      setEmail(Boolean(values?.smtpHost && values?.senderEmail && values?.smtpSecretReference));
      setEmailError('');
    }, e => setEmailError(backendError(e)));
  }, [user?.id, role]);
  const items = [
    { id: 'email' as const, name: 'Email', description: 'Connect your business email for customer notifications and automated messages.', Icon: Mail, configured: !emailError && email === true, status: emailError ? 'Unavailable' : email === null ? 'Loading…' : email ? 'Configured' : 'Not configured' },
    { id: 'meta' as const, name: 'Meta', description: 'Manage Facebook, Instagram and WhatsApp messages in one place.', Icon: Plug, configured: false, status: '' },
    { id: 'webhooks' as const, name: 'Webhooks', description: 'Configure the endpoint used by your existing event integration.', Icon: Webhook, configured: !tracking.error && !!tracking.config.webhookUrl, status: tracking.error ? 'Unavailable' : tracking.loading ? 'Loading…' : tracking.config.webhookUrl ? 'Configured' : 'Not configured' },
  ];
  const close = () => { if (!busy) setModal(''); };
  return <div className="adm-settings-connections">
    {items.map(({ id, name, description, Icon, configured, status }) => <section className="adm-panel adm-connection-row" key={id}>
      <span className="adm-connection-icon" aria-hidden="true"><Icon size={32}/></span>
      <div className="adm-connection-copy"><h2>{translateText(name)}</h2><p>{translateText(description)}</p></div>
      <div className="adm-connection-actions">
        {id === 'meta' ? <MetaStatus key={modal}/> : <span className={`adm-badge adm-connection-status ${configured ? 'success' : 'neutral'}`} title={id === 'email' ? emailError || undefined : tracking.error || undefined} role="status">{translateText(status)}</span>}
        <button type="button" className="adm-primary adm-configure-button" aria-label={`${translateText('Configure')} · ${translateText(name)}`} aria-haspopup="dialog" onClick={() => { setModal(id); setError(''); setBusy(false); setUrl(tracking.config.webhookUrl); }}><Settings2 size={17} aria-hidden="true"/>{translateText('Configure')}</button>
      </div>
    </section>)}
    {modal && <IntegrationDialog title={translateText(items.find(item => item.id === modal)?.name || '')} wide={modal === 'meta'} busy={busy} close={close}>
      <div className="adm-settings-modal">
        {modal === 'email' ? <AdminGeneral embedded onBusyChange={setBusy} onCancel={close} onSaved={() => { showToast.success(translateText('Settings saved.')); setModal(''); }}/>
          : modal === 'meta' ? <><Channels onBusyChange={setBusy}/><div className="adm-dialog-actions"><button type="button" disabled={busy} onClick={close}>{translateText('Close')}</button></div></>
            : <form className="adm-webhook-form" aria-busy={busy} onSubmit={async event => {
              event.preventDefault();
              if (busy || tracking.loading || !tracking.canManage || tracking.error) return;
              setBusy(true); setError('');
              try {
                const endpoint = url.trim();
                if (endpoint) {
                  let valid = false;
                  try { valid = new URL(endpoint).protocol === 'https:'; } catch { /* Display a localized validation message. */ }
                  if (!valid) throw new Error(translateText('Use an HTTPS URL.'));
                }
                await tracking.save({ ...tracking.config, webhookUrl: endpoint });
                showToast.success(translateText('Settings saved.'));
                setModal('');
              } catch (e) { setError(backendError(e)); } finally { setBusy(false); }
            }}>
              <label>{translateText('Endpoint URL')}<input type="url" dir="ltr" value={url} onChange={event => setUrl(event.target.value)} disabled={busy || tracking.loading} placeholder="https://"/></label>
              <p>{translateText('Server-side webhook delivery and consent management must be connected separately. No API secrets are stored here.')}</p>
              {tracking.loading && <p role="status">{translateText('Loading…')}</p>}
              {(error || tracking.error) && <p role="alert">{error || tracking.error}</p>}
              <div className="adm-dialog-actions">
                <button type="button" disabled={busy} onClick={close}>{translateText('Cancel')}</button>
                <button type="submit" className="adm-primary" disabled={busy || tracking.loading || !tracking.canManage || !!tracking.error}>{translateText(busy ? 'Saving…' : 'Save changes')}</button>
              </div>
            </form>}
      </div>
    </IntegrationDialog>}
  </div>;
}

function MetaStatus() {
  const meta = useMetaChannels();
  const connected = meta.channels?.some(channel => channel.status === 'connected' && channel.enabled);
  return <span role="status" className={`adm-badge adm-connection-status ${connected && !meta.error ? 'success' : 'neutral'}`} title={meta.error || undefined}>{translateText(meta.error ? 'Unavailable' : meta.channels === null ? 'Loading…' : connected ? 'Connected' : 'Not connected')}</span>;
}

function IntegrationDialog({ title, children, close, busy, wide }: { title: string; children: ReactNode; close: () => void; busy: boolean; wide: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog?.showModal();
    return () => { dialog?.close(); document.body.style.overflow = overflow; previous?.focus(); };
  }, []);
  return <dialog ref={ref} className="adm-integration-dialog" data-wide={wide || undefined} aria-labelledby={titleId} aria-modal="true" onCancel={event => { event.preventDefault(); if (!busy) close(); }} onClick={event => {
    if (event.target !== event.currentTarget || busy) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
  }}>
    <header className="adm-integration-heading"><h2 id={titleId}>{title}</h2><button type="button" disabled={busy} onClick={close} aria-label={translateText('Close dialog')}><X size={18}/></button></header>
    {children}
  </dialog>;
}
