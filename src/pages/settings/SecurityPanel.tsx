import { useUILanguage, translateText, localizeNode } from '../../i18n/display';
import { useCallback, useEffect, useState } from 'react';
import { Clock3, Copy, Download, KeyRound, Monitor, ShieldCheck } from 'lucide-react';
import { Badge, Card, Field, Modal, PanelHeading, Toggle } from './kit';
import { friendlyError, safeExternalUrl, settingsApiEnabled, settingsRequest } from './data';
import { readSecurity, saveLocal } from './localState';
import type { SecurityState, Session } from './localState';
import { ChangePasswordCard } from './ChangePasswordCard';
import { QrCodeSvg } from '../../components/common/QrCodeSvg';
import { callBackend } from '../../backend/firebase';
import { showToast } from '../../utils/toast';

type LiveSecurityState = SecurityState & { backupCodesRemaining?: number };

type EnrollmentStep =
  | { mode: 'enable'; step: 'scan'; secret: string; otpauthUri: string; accountName: string }
  | { mode: 'enable'; step: 'backup'; backupCodes: string[] }
  | { mode: 'disable'; step: 'confirm' };

export function SecurityPanel() {
  useUILanguage();
  const [security, setSecurity] = useState<LiveSecurityState>(() =>
    settingsApiEnabled ? { sessions: [], history: [], mfa: false, backupCodesRemaining: 0 } : readSecurity(),
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [enrollment, setEnrollment] = useState<EnrollmentStep | null>(null);
  const [code, setCode] = useState('');
  const [revoke, setRevoke] = useState<Session | null>(null);

  const closeEnrollment = useCallback(() => {
    setEnrollment(null);
    setCode('');
    setError('');
  }, []);
  const closeRevoke = useCallback(() => setRevoke(null), []);

  const load = useCallback(async () => {
    if (!settingsApiEnabled) return;
    try {
      setSecurity(await settingsRequest<LiveSecurityState>('/security'));
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  function persist(next: LiveSecurityState) {
    saveLocal('security', next);
    setSecurity(next);
  }

  async function action(path: string, body?: unknown) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await settingsRequest<{ url?: string; message?: string }>(path, body ?? {});
      if (result?.url) window.location.assign(safeExternalUrl(result.url));
      else {
        setMessage(result?.message ?? 'Security settings updated.');
        await load();
      }
      return true;
    } catch (e) {
      setError(friendlyError(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function startMfaToggle(nextEnabled: boolean) {
    setError('');
    setMessage('');
    setCode('');

    if (!settingsApiEnabled) {
      persist({ ...security, mfa: nextEnabled });
      setMessage(`Demo two-factor authentication ${nextEnabled ? 'enabled' : 'disabled'}.`);
      return;
    }

    if (!nextEnabled) {
      setEnrollment({ mode: 'disable', step: 'confirm' });
      return;
    }

    setBusy(true);
    try {
      const res = await callBackend<{ secret: string; otpauthUri: string; accountName: string }>('mfaService', {
        operation: 'beginEnrollment',
      });
      setEnrollment({
        mode: 'enable',
        step: 'scan',
        secret: res.secret,
        otpauthUri: res.otpauthUri,
        accountName: res.accountName,
      });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmEnable(e: React.FormEvent) {
    e.preventDefault();
    const cleanCode = code.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setError(translateText('Enter the 6-digit code from your authenticator app.'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await callBackend<{ enabled: boolean; backupCodes: string[]; backupCodesRemaining: number }>('mfaService', {
        operation: 'confirmEnrollment',
        code: cleanCode,
      });
      setSecurity(prev => ({ ...prev, mfa: true, backupCodesRemaining: res.backupCodesRemaining }));
      setMessage(translateText('Two-factor authentication is now enabled. Save your backup codes safely.'));
      setEnrollment({ mode: 'enable', step: 'backup', backupCodes: res.backupCodes || [] });
      setCode('');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDisable(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) {
      setError(translateText('Enter your 6-digit authenticator code or a backup code.'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await callBackend('mfaService', { operation: 'disable', code: code.trim() });
      setSecurity(prev => ({ ...prev, mfa: false, backupCodesRemaining: 0 }));
      setMessage(translateText('Two-factor authentication has been disabled.'));
      closeEnrollment();
      await load();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      showToast.success(translateText(label));
    } catch {
      showToast.error(translateText('Could not copy to clipboard.'));
    }
  }

  function downloadBackupCodes(codes: string[]) {
    const content = [
      'UpKlick Two-Factor Authentication Backup Codes',
      'Keep these single-use recovery codes in a safe place.',
      '',
      ...codes,
      '',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'upklick-2fa-backup-codes.txt';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  return (
    <>
      <PanelHeading title={translateText('Security')} description={translateText('Protect your account and review sign-in activity.')} />
      {localizeNode(!settingsApiEnabled && <p className="st-note">{translateText('Local security demo · sessions and 2FA are simulated. These controls do not change your authentication account.')}</p>)}
      {localizeNode(error && !enrollment && !revoke && <p className="st-error" role="alert">{localizeNode(error)}</p>)}
      {localizeNode(message && <p className="st-success" role="status">{localizeNode(message)}</p>)}
      <ChangePasswordCard />
      <Card title={translateText('Two-factor authentication')} description={translateText('Verify an authenticator code before enabling 2FA.')}>
        <div className="st-row">
          <span className="st-service-icon purple"><ShieldCheck size={24} /></span>
          <div>
            <b>{localizeNode(security.mfa ? 'Enabled' : 'Not enabled')}</b>
            <p>
              {localizeNode(
                security.mfa
                  ? `Authenticator app active${security.backupCodesRemaining ? ` · ${security.backupCodesRemaining} backup codes remaining` : ''}.`
                  : 'Use Google Authenticator, Authy, or 1Password with a QR code and backup codes.',
              )}
            </p>
          </div>
          <Toggle label="Two-factor authentication" checked={security.mfa} disabled={busy} onChange={next => void startMfaToggle(next)} />
        </div>
      </Card>
      <Card title={translateText('Active sessions')} description={settingsApiEnabled ? 'Devices signed in to your account.' : 'Sample devices for testing session management.'}>
        {localizeNode(security.sessions.map(session => (
          <div className="st-row" key={session.id}>
            <Monitor size={22} />
            <div><b>{localizeNode(session.device)}</b><p>{localizeNode(session.lastActive)}</p></div>
            {localizeNode(session.current ? <Badge>{translateText('Current')}</Badge> : <button disabled={busy} className="st-danger" onClick={() => { setError(''); setRevoke(session); }}>{translateText('Revoke')}</button>)}
          </div>
        )))}
        {localizeNode(!security.sessions.length && <p className="st-note">{translateText('No sessions found.')}</p>)}
      </Card>
      <Card title={translateText('Login history')} description="Recent sign-ins and security changes.">
        {localizeNode(security.history.slice(0, 15).map((entry, index) => (
          <div className="st-row" key={index}><Clock3 size={17} /><span>{localizeNode(entry)}</span></div>
        )))}
        {localizeNode(!security.history.length && <p className="st-note">{translateText('No login history available.')}</p>)}
      </Card>
      {localizeNode(settingsApiEnabled && (
        <Card title={translateText('API access')} description="Manage API keys in your secure workspace portal.">
          <button className="st-secondary" disabled={busy} onClick={() => void action('/security/api-keys/portal')}>{translateText('Manage API Keys')}</button>
        </Card>
      ))}

      {enrollment && enrollment.mode === 'enable' && enrollment.step === 'scan' && (
        <Modal title={translateText('Set up two-factor authentication')} close={closeEnrollment}>
          <form onSubmit={e => void handleConfirmEnable(e)}>
            <div className="st-qr-preview" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
              <QrCodeSvg value={enrollment.otpauthUri} size={196} label={translateText('Two-factor authenticator QR code')} />
              <p className="st-note" style={{ margin: 0, textAlign: 'center' }}>
                {translateText('Scan this QR code with Google Authenticator, Authy, or another TOTP app.')}
              </p>
            </div>
            <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--st-border, rgba(148,163,184,0.35))', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ minWidth: 0 }}>
                <small style={{ display: 'block', opacity: 0.7 }}>{translateText('Manual setup key')}</small>
                <code style={{ fontSize: 12, wordBreak: 'break-all', fontWeight: 600 }}>{enrollment.secret}</code>
              </div>
              <button type="button" className="st-secondary" onClick={() => void copyText(enrollment.secret, 'Setup key copied')}>
                <Copy size={14} /> {translateText('Copy')}
              </button>
            </div>
            <div style={{ marginTop: 14 }}>
              <Field label={translateText('Verification code')}>
                <input
                  required
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  autoComplete="one-time-code"
                  value={code}
                  onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={translateText('6-digit code')}
                />
              </Field>
            </div>
            {localizeNode(error && <p className="st-error" role="alert">{localizeNode(error)}</p>)}
            <div className="st-modal-actions">
              <button type="button" className="st-secondary" disabled={busy} onClick={closeEnrollment}>{translateText('Cancel')}</button>
              <button className="st-primary" disabled={busy || code.length !== 6}>
                {translateText(busy ? 'Verifying…' : 'Verify & enable')}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {enrollment && enrollment.mode === 'enable' && enrollment.step === 'backup' && (
        <Modal title={translateText('Save your backup codes')} close={closeEnrollment}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p className="st-note" style={{ margin: 0 }}>
              <KeyRound size={14} style={{ display: 'inline', verticalAlign: 'middle', marginInlineEnd: 6 }} />
              {translateText('Store these single-use recovery codes somewhere safe. Each code can be used once if you lose access to your authenticator app.')}
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              {enrollment.backupCodes.map(item => (
                <code
                  key={item}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: '1px solid var(--st-border, rgba(148,163,184,0.35))',
                    textAlign: 'center',
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                    fontSize: 13,
                  }}
                >
                  {item}
                </code>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="st-secondary" onClick={() => void copyText(enrollment.backupCodes.join('\n'), 'Backup codes copied')}>
                <Copy size={14} /> {translateText('Copy all')}
              </button>
              <button type="button" className="st-secondary" onClick={() => downloadBackupCodes(enrollment.backupCodes)}>
                <Download size={14} /> {translateText('Download .txt')}
              </button>
            </div>
            <div className="st-modal-actions">
              <button type="button" className="st-primary" onClick={() => { closeEnrollment(); void load(); }}>
                {translateText('Done')}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {enrollment && enrollment.mode === 'disable' && (
        <Modal title={translateText('Disable two-factor authentication')} close={closeEnrollment}>
          <form onSubmit={e => void handleConfirmDisable(e)}>
            <p className="st-note">{translateText('Enter a current 6-digit code from your authenticator app or one of your backup codes to turn off 2FA.')}</p>
            <Field label={translateText('Authenticator or backup code')}>
              <input
                required
                autoComplete="one-time-code"
                value={code}
                onChange={e => setCode(e.target.value)}
                placeholder={translateText('123456 or XXXX-XXXX')}
              />
            </Field>
            {localizeNode(error && <p className="st-error" role="alert">{localizeNode(error)}</p>)}
            <div className="st-modal-actions">
              <button type="button" className="st-secondary" disabled={busy} onClick={closeEnrollment}>{translateText('Cancel')}</button>
              <button className="st-danger" disabled={busy || !code.trim()}>
                {translateText(busy ? 'Disabling…' : 'Verify & disable')}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {localizeNode(revoke && (
        <Modal title={translateText('Revoke session')} close={closeRevoke}>
          <p>{translateText('Sign out ')}{localizeNode(revoke.device)}?</p>
          {localizeNode(error && <p className="st-error" role="alert">{localizeNode(error)}</p>)}
          <div className="st-modal-actions">
            <button className="st-secondary" disabled={busy} onClick={closeRevoke}>{translateText('Cancel')}</button>
            <button className="st-danger" disabled={busy} onClick={async () => {
              setBusy(true); setError('');
              try {
                if (settingsApiEnabled) { await settingsRequest(`/security/sessions/${encodeURIComponent(revoke.id)}`, undefined, 'DELETE'); await load(); }
                else persist({ ...security, sessions: security.sessions.filter(session => session.id !== revoke.id), history: [`${new Date().toLocaleString('en-GB')} · Demo session revoked · ${revoke.device}`, ...security.history] });
                setMessage(settingsApiEnabled ? 'Session revoked.' : 'Demo session revoked.');
                closeRevoke();
              } catch (e) { setError(friendlyError(e)); } finally { setBusy(false); }
            }}>{localizeNode(busy ? 'Revoking…' : 'Revoke session')}</button>
          </div>
        </Modal>
      ))}
    </>
  );
}
