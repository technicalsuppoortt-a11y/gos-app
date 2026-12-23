import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Mail, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { translateText, useUILanguage } from '../../i18n/display';
import { showToast } from '../../utils/toast';
import {
  EmailClient,
  type EmailCampaignSummary,
  type EmailPlatformSummary,
  type EmailProviderSettings,
  type EmailSenderIdentity,
  type SesIdentity,
} from '../../lib/email/client';
import '../domains-provider.css';

const EMPTY_SETTINGS: EmailProviderSettings = {
  enabled: true,
  mode: 'custom_domain',
  senderName: '',
  replyToEmail: '',
  verifiedSenderEmail: '',
  emailIdentityVerified: false,
  customDomain: '',
  customFromLocal: 'hello',
  customFromEmail: '',
  brandLogoUrl: '',
  footerText: '',
  domainVerified: false,
  sesIdentityVerified: false,
  dkimTokens: [],
  records: [],
};

export function EmailProviderPage({ scope = 'user' }: { scope?: 'user' | 'super_admin' }) {
  const language = useUILanguage();
  const isRTL = language.startsWith('ar');
  const theme = useSelector((state: RootState) => state.ui.theme);
  const t = useCallback((en: string) => translateText(en), [language]);
  const isSuper = scope === 'super_admin';
  const [tab, setTab] = useState(isSuper ? 'platform' : 'settings');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [settings, setSettings] = useState<EmailProviderSettings>(EMPTY_SETTINGS);
  const [identity, setIdentity] = useState<EmailSenderIdentity | null>(null);
  const [sesConfigured, setSesConfigured] = useState(false);
  const [awsConfigured, setAwsConfigured] = useState(false);
  const [creditSummary, setCreditSummary] = useState<{ emailCredits: number; workspaceCredits: number } | null>(null);
  const [autoDns, setAutoDns] = useState(true);
  const [campaigns, setCampaigns] = useState<EmailCampaignSummary[]>([]);
  const [compose, setCompose] = useState({ campaignName: '', subject: '', htmlBody: '<p>Hello {{name}},</p>', textBody: '', recipients: '' });
  const [platform, setPlatform] = useState<EmailPlatformSummary | null>(null);
  const [platformForm, setPlatformForm] = useState({ smtpHost: 'email-smtp.eu-north-1.amazonaws.com', smtpPort: '465', smtpSecure: true, smtpUser: '', smtpPassword: '', emailFrom: '', awsAccessKeyId: '', awsSecretAccessKey: '', awsRegion: 'eu-north-1' });
  const [identities, setIdentities] = useState<SesIdentity[]>([]);
  const [platformMail, setPlatformMail] = useState({ to: '', kind: 'welcome' });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (isSuper) {
        const res = await EmailClient.getPlatformConfig();
        setPlatform(res.config);
        setPlatformForm(form => ({
          ...form,
          smtpHost: res.config.smtpHost || form.smtpHost,
          smtpPort: String(res.config.smtpPort || 465),
          smtpSecure: res.config.smtpSecure !== false,
          smtpUser: res.config.smtpUser || '',
          emailFrom: res.config.emailFrom || '',
          awsRegion: res.config.awsRegion || 'eu-north-1',
          smtpPassword: '',
          awsAccessKeyId: '',
          awsSecretAccessKey: '',
        }));
      } else {
        const [settingsRes, history] = await Promise.all([EmailClient.getSettings(), EmailClient.listCampaigns()]);
        setSettings(settingsRes.settings);
        setIdentity(settingsRes.identity);
        setSesConfigured(settingsRes.sesConfigured);
        setAwsConfigured(settingsRes.awsIamConfigured);
        setCreditSummary(settingsRes.creditSummary ?? null);
        setCampaigns(history.campaigns || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Email provider could not be loaded'));
    } finally {
      setLoading(false);
    }
  }, [isSuper, t]);

  useEffect(() => { void load(); }, [load]);

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label);
    setError('');
    try {
      await action();
    } catch (err) {
      const message = err instanceof Error ? err.message : t('Request failed');
      setError(message);
      showToast.error(message);
    } finally {
      setBusy('');
    }
  }

  async function copy(value: string) {
    await navigator.clipboard.writeText(value);
    showToast.success(t('Copied'));
  }

  return (
    <div className="dp-root" data-dp-theme={theme} dir={isRTL ? 'rtl' : 'ltr'}>
      <section className="dp-hero">
        <div className="dp-hero-top">
          <div>
            <h1 className="dp-hero-title"><Mail size={22} /> {t(isSuper ? 'Email Provider' : 'Email sending')}</h1>
            <p className="dp-hero-subtitle">
              {t(isSuper
                ? 'Connect Amazon SES once for the platform. Workspaces then verify their own sender domain or address.'
                : 'Send from your own domain or a verified address. Amazon SES must be connected by a super admin before live mail is delivered.')}
            </p>
          </div>
        </div>
        <div className="dp-hero-pills">
          <span className={`dp-pill ${sesConfigured || platform?.smtpConfigured ? 'dp-pill-emerald' : 'dp-pill-amber'}`}>
            {sesConfigured || platform?.smtpConfigured ? t('SMTP connected') : t('SMTP not connected')}
          </span>
          <span className={`dp-pill ${awsConfigured || platform?.awsConfigured ? 'dp-pill-emerald' : 'dp-pill-amber'}`}>
            {awsConfigured || platform?.awsConfigured ? t('SES API connected') : t('SES API not connected')}
          </span>
          {!isSuper && identity?.fromEmail && <span className="dp-pill dp-pill-blue">{identity.displayFrom}</span>}
          {!isSuper && creditSummary && (
            <span
              className={`dp-pill ${creditSummary.emailCredits + creditSummary.workspaceCredits > 0 ? 'dp-pill-emerald' : 'dp-pill-amber'}`}
              title={creditSummary.emailCredits === 0 && creditSummary.workspaceCredits > 0 ? t('Emails draw from your workspace credits when email credits are 0.') : undefined}
            >
              {t('Email credits')}: {creditSummary.emailCredits} · {t('Workspace credits')}: {creditSummary.workspaceCredits}
              {creditSummary.emailCredits === 0 && creditSummary.workspaceCredits > 0 ? ` (${t('fallback active')})` : ''}
            </span>
          )}
        </div>
      </section>

      {error && <div className="dp-alert dp-alert-red" role="alert">{error}</div>}
      {loading && <div className="dp-card" role="status">{t('Loading email provider')}</div>}

      {!loading && (
        <>
          <div className="dp-tabs-bar">
            <div className="dp-tabs-list">
              {(isSuper ? [['platform', 'Amazon SES'], ['identities', 'Identities'], ['templates', 'Platform mail']] : [['settings', 'Sender'], ['send', 'Send'], ['history', 'History']]).map(([id, label]) => (
                <button key={id} type="button" className={`dp-tab-btn ${tab === id ? 'is-active' : ''}`} onClick={() => setTab(id)}>{t(label)}</button>
              ))}
            </div>
            <button type="button" className="dp-btn" disabled={!!busy} onClick={() => void load()}><RefreshCw size={15} /> {t('Refresh')}</button>
          </div>

          {!isSuper && tab === 'settings' && (
            <form className="dp-card" onSubmit={event => {
              event.preventDefault();
              void run('save', async () => {
                const res = await EmailClient.saveSettings(settings);
                setSettings(res.settings);
                setIdentity(res.identity);
                showToast.success(t('Sender settings saved'));
              });
            }}>
              <h2 className="dp-card-title"><ShieldCheck size={18} /> {t('Sender identity')}</h2>
              <p className="dp-card-desc">{t('Customers send from their own verified domain or mailbox. The platform address is not used as the From address.')}</p>
              <div className="dp-form-grid" style={{ marginTop: 16 }}>
                <label className="dp-label">{t('Mode')}
                  <select className="dp-select" style={{ width: '100%', marginTop: 6 }} value={settings.mode} onChange={event => setSettings(current => ({ ...current, mode: event.target.value as EmailProviderSettings['mode'] }))}>
                    <option value="custom_domain">{t('Custom domain')}</option>
                    <option value="email_identity">{t('Single verified address')}</option>
                  </select>
                </label>
                <label className="dp-label">{t('Sender name')}
                  <input className="dp-input" style={{ width: '100%', marginTop: 6 }} value={settings.senderName} onChange={event => setSettings(current => ({ ...current, senderName: event.target.value }))} />
                </label>
                <label className="dp-label">{t('Reply-to')}
                  <input className="dp-input" type="email" style={{ width: '100%', marginTop: 6 }} value={settings.replyToEmail} onChange={event => setSettings(current => ({ ...current, replyToEmail: event.target.value }))} />
                </label>
                <label className="dp-label">{t('Footer')}
                  <input className="dp-input" style={{ width: '100%', marginTop: 6 }} value={settings.footerText} onChange={event => setSettings(current => ({ ...current, footerText: event.target.value }))} />
                </label>
              </div>

              {settings.mode === 'custom_domain' ? (
                <div className="dp-form-grid" style={{ marginTop: 14 }}>
                  <label className="dp-label">{t('Domain')}
                    <input className="dp-input" style={{ width: '100%', marginTop: 6 }} placeholder="yourbrand.com" value={settings.customDomain} onChange={event => setSettings(current => ({ ...current, customDomain: event.target.value }))} />
                  </label>
                  <label className="dp-label">{t('From mailbox')}
                    <input className="dp-input" style={{ width: '100%', marginTop: 6 }} value={settings.customFromLocal} onChange={event => setSettings(current => ({ ...current, customFromLocal: event.target.value }))} />
                  </label>
                </div>
              ) : (
                <label className="dp-label" style={{ marginTop: 14 }}>{t('Address to verify')}
                  <input className="dp-input" type="email" style={{ width: '100%', marginTop: 6 }} placeholder="hello@yourbrand.com" value={settings.verifiedSenderEmail} onChange={event => setSettings(current => ({ ...current, verifiedSenderEmail: event.target.value }))} />
                </label>
              )}

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
                <button className="dp-btn dp-btn-primary" type="submit" disabled={!!busy}>{t('Save sender')}</button>
                <button className="dp-btn" type="button" disabled={!!busy || !awsConfigured} onClick={() => void run('verify', async () => {
                  const res = settings.mode === 'email_identity'
                    ? await EmailClient.verifyIdentity({ type: 'email', email: settings.verifiedSenderEmail })
                    : await EmailClient.verifyIdentity({ type: 'domain', domain: settings.customDomain, customFromLocal: settings.customFromLocal, autoConfigureDns: autoDns });
                  setSettings(res.settings);
                  setIdentity(res.identity);
                  if (res.verificationEmailSent) showToast.success(t('Amazon SES sent a verification message to that address. Open it and confirm, then verify again.'));
                  else if (res.autoConfigured) showToast.success(t('DNS records were written. Verification finishes after Amazon SES sees them.'));
                  else if (res.autoConfigureError) showToast.error(res.autoConfigureError);
                  else showToast.success(res.domainVerified || res.emailVerified ? t('Sender verified') : t('Verification started. Publish the DNS records, then check again.'));
                })}><ShieldCheck size={15} /> {t('Verify with Amazon SES')}</button>
              </div>
              {settings.mode === 'custom_domain' && (
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
                  <input type="checkbox" checked={autoDns} onChange={event => setAutoDns(event.target.checked)} />
                  <span>{t('If this domain was registered here, write the SES records at the registrar automatically.')}</span>
                </label>
              )}
              {!awsConfigured && <p className="dp-card-desc">{t('Domain and address verification needs the SES API keys. A super admin adds them under Email Provider.')}</p>}

              {settings.records.length > 0 && (
                <div className="dp-table-wrap" style={{ marginTop: 18 }}>
                  <table className="dp-table">
                    <thead><tr><th>{t('Status')}</th><th>{t('Type')}</th><th>{t('Host')}</th><th>{t('Value')}</th><th></th></tr></thead>
                    <tbody>
                      {settings.records.map(record => (
                        <tr key={record.id}>
                          <td>{record.verified ? t('Live') : t('Waiting')}</td>
                          <td>{record.type}</td>
                          <td className="dp-mono">{record.host}</td>
                          <td className="dp-mono">{record.value}</td>
                          <td><button type="button" className="dp-btn" onClick={() => void copy(`${record.host} ${record.type} ${record.value}`)}><Copy size={14} /></button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </form>
          )}

          {!isSuper && tab === 'send' && (
            <form className="dp-card" onSubmit={event => {
              event.preventDefault();
              void run('send', async () => {
                const res = await EmailClient.sendCampaign({ ...compose, recipients: compose.recipients.split(/[\s,;]+/).filter(Boolean) });
                const summary = res.simulated
                  ? t('SMTP is not connected, so this send was simulated and no message left the platform.')
                  : `${res.sent} sent, ${res.failed} failed, ${res.skipped} skipped.`;
                if (res.failed) showToast.error(summary);
                else showToast.success(summary);
                const history = await EmailClient.listCampaigns();
                setCampaigns(history.campaigns || []);
              });
            }}>
              <h2 className="dp-card-title"><Send size={18} /> {t('Send a message')}</h2>
              <div className="dp-form-grid" style={{ marginTop: 16 }}>
                <label className="dp-label">{t('Campaign name')}<input className="dp-input" style={{ width: '100%', marginTop: 6 }} value={compose.campaignName} onChange={event => setCompose(current => ({ ...current, campaignName: event.target.value }))} /></label>
                <label className="dp-label">{t('Subject')}<input className="dp-input" required style={{ width: '100%', marginTop: 6 }} value={compose.subject} onChange={event => setCompose(current => ({ ...current, subject: event.target.value }))} /></label>
              </div>
              <label className="dp-label" style={{ marginTop: 12 }}>{t('Message HTML')}
                <textarea className="dp-textarea" required rows={6} style={{ width: '100%', marginTop: 6 }} value={compose.htmlBody} onChange={event => setCompose(current => ({ ...current, htmlBody: event.target.value }))} />
              </label>
              <p className="dp-card-desc">{'{{name}}, {{email}}, {{phone}}, {{company}}, and {{unsubscribe_url}} are replaced for each recipient.'}</p>
              <label className="dp-label" style={{ marginTop: 12 }}>{t('Recipients, one per line')}
                <textarea className="dp-textarea" required rows={4} style={{ width: '100%', marginTop: 6 }} value={compose.recipients} onChange={event => setCompose(current => ({ ...current, recipients: event.target.value }))} />
              </label>
              <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                <button className="dp-btn dp-btn-primary" type="submit" disabled={!!busy}>{t('Send')}</button>
                <button className="dp-btn" type="button" disabled={!!busy} onClick={() => void run('test', async () => {
                  const res = await EmailClient.sendCampaign({ ...compose, isTest: true, recipients: compose.recipients.split(/[\s,;]+/).filter(Boolean).slice(0, 5) });
                  showToast.success(res.simulated ? t('Test was simulated because SMTP is not connected.') : t('Test sent'));
                })}>{t('Send test')}</button>
              </div>
            </form>
          )}

          {!isSuper && tab === 'history' && (
            <div className="dp-card">
              <h2 className="dp-card-title">{t('Sent campaigns')}</h2>
              {campaigns.length === 0 ? <p className="dp-card-desc">{t('No campaigns yet.')}</p> : (
                <div className="dp-table-wrap" style={{ marginTop: 12 }}>
                  <table className="dp-table">
                    <thead><tr><th>{t('Name')}</th><th>{t('From')}</th><th>{t('Result')}</th><th>{t('When')}</th><th></th></tr></thead>
                    <tbody>
                      {campaigns.map(campaign => (
                        <tr key={campaign.id}>
                          <td>{campaign.name || campaign.subject}</td>
                          <td className="dp-mono">{campaign.fromEmail}</td>
                          <td>{campaign.sent || 0} / {campaign.failed || 0} / {campaign.simulated || 0}</td>
                          <td>{campaign.createdAt ? new Date(campaign.createdAt).toLocaleString() : ''}</td>
                          <td><button type="button" className="dp-btn" disabled={!!busy} onClick={() => void run('delete', async () => {
                            await EmailClient.deleteCampaign(campaign.id);
                            setCampaigns(current => current.filter(item => item.id !== campaign.id));
                          })}>{t('Delete')}</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {isSuper && tab === 'platform' && (
            <form className="dp-card" onSubmit={event => {
              event.preventDefault();
              void run('save-platform', async () => {
                const res = await EmailClient.savePlatformConfig({ ...platformForm, smtpPort: Number(platformForm.smtpPort) });
                setPlatform(res.config);
                setPlatformForm(current => ({ ...current, smtpPassword: '', awsAccessKeyId: '', awsSecretAccessKey: '' }));
                showToast.success(t('Amazon SES settings saved'));
              });
            }}>
              <h2 className="dp-card-title"><KeyRound size={18} /> {t('Platform Amazon SES connection')}</h2>
              <p className="dp-card-desc">{t('Leave a secret blank to keep the saved value. Secrets are not shown again after they are saved.')}</p>
              <div className="dp-form-grid" style={{ marginTop: 16 }}>
                <label className="dp-label">{t('SMTP host')}<input className="dp-input dp-mono" style={{ width: '100%', marginTop: 6 }} value={platformForm.smtpHost} onChange={event => setPlatformForm(current => ({ ...current, smtpHost: event.target.value }))} /></label>
                <label className="dp-label">{t('SMTP port')}<input className="dp-input" style={{ width: '100%', marginTop: 6 }} value={platformForm.smtpPort} onChange={event => setPlatformForm(current => ({ ...current, smtpPort: event.target.value }))} /></label>
                <label className="dp-label">{t('SMTP user')}<input className="dp-input dp-mono" style={{ width: '100%', marginTop: 6 }} value={platformForm.smtpUser} onChange={event => setPlatformForm(current => ({ ...current, smtpUser: event.target.value }))} /></label>
                <label className="dp-label">{t('SMTP password')} {platform?.hasSmtpPassword && <span>({platform.maskedSmtpPassword})</span>}<input className="dp-input" type="password" autoComplete="new-password" style={{ width: '100%', marginTop: 6 }} value={platformForm.smtpPassword} onChange={event => setPlatformForm(current => ({ ...current, smtpPassword: event.target.value }))} /></label>
                <label className="dp-label">{t('Default From')}<input className="dp-input" style={{ width: '100%', marginTop: 6 }} placeholder="UpKlick <noreply@yourdomain.com>" value={platformForm.emailFrom} onChange={event => setPlatformForm(current => ({ ...current, emailFrom: event.target.value }))} /></label>
                <label className="dp-label">{t('AWS region')}<input className="dp-input" style={{ width: '100%', marginTop: 6 }} value={platformForm.awsRegion} onChange={event => setPlatformForm(current => ({ ...current, awsRegion: event.target.value }))} /></label>
                <label className="dp-label">{t('AWS access key')} {platform?.awsAccessKeyId && <span>({platform.awsAccessKeyId})</span>}<input className="dp-input" type="password" autoComplete="new-password" style={{ width: '100%', marginTop: 6 }} value={platformForm.awsAccessKeyId} onChange={event => setPlatformForm(current => ({ ...current, awsAccessKeyId: event.target.value }))} /></label>
                <label className="dp-label">{t('AWS secret key')} {platform?.hasAwsSecret && <span>({platform.maskedAwsSecret})</span>}<input className="dp-input" type="password" autoComplete="new-password" style={{ width: '100%', marginTop: 6 }} value={platformForm.awsSecretAccessKey} onChange={event => setPlatformForm(current => ({ ...current, awsSecretAccessKey: event.target.value }))} /></label>
              </div>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
                <input type="checkbox" checked={platformForm.smtpSecure} onChange={event => setPlatformForm(current => ({ ...current, smtpSecure: event.target.checked }))} />
                <span>{t('Use a secure SMTP connection')}</span>
              </label>
              <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
                <button className="dp-btn dp-btn-primary" type="submit" disabled={!!busy}>{t('Save connection')}</button>
                <button className="dp-btn" type="button" disabled={!!busy} onClick={() => void run('test', async () => {
                  const res = await EmailClient.testPlatformConfig({ ...platformForm, smtpPort: Number(platformForm.smtpPort) });
                  setIdentities(res.identities || []);
                  showToast.success(res.smtp.ok ? t('SMTP connection succeeded') : (res.smtp.error || t('SMTP was not verified')));
                  if (!res.awsOk && res.awsError) showToast.error(res.awsError);
                })}><Check size={15} /> {t('Test connection')}</button>
              </div>
            </form>
          )}

          {isSuper && tab === 'identities' && (
            <div className="dp-card">
              <div className="dp-card-header" style={{ padding: 0, border: 0 }}>
                <h2 className="dp-card-title">{t('SES identities')}</h2>
                <button type="button" className="dp-btn" disabled={!!busy} onClick={() => void run('identities', async () => {
                  const res = await EmailClient.listIdentities();
                  setIdentities(res.identities);
                })}>{t('Load from Amazon')}</button>
              </div>
              {identities.length === 0 ? <p className="dp-card-desc">{t('No identities loaded yet.')}</p> : (
                <div className="dp-table-wrap">
                  <table className="dp-table">
                    <thead><tr><th>{t('Identity')}</th><th>{t('Type')}</th><th>{t('Status')}</th></tr></thead>
                    <tbody>{identities.map(item => <tr key={item.name}><td className="dp-mono">{item.name}</td><td>{item.type}</td><td>{item.verified ? t('Verified') : item.status}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {isSuper && tab === 'templates' && (
            <form className="dp-card" onSubmit={event => {
              event.preventDefault();
              void run('platform-mail', async () => {
                const res = await EmailClient.sendPlatformEmail(platformMail);
                showToast.success(res.simulated ? t('Template was simulated because SMTP is not connected.') : t('Platform email sent'));
              });
            }}>
              <h2 className="dp-card-title">{t('Send a platform template')}</h2>
              <p className="dp-card-desc">{t('These are the verification, password reset, welcome, and trial messages. Login reset links from Firebase Auth stay on Firebase unless you send them from here.')}</p>
              <div className="dp-form-grid" style={{ marginTop: 16 }}>
                <label className="dp-label">{t('Recipient')}<input className="dp-input" type="email" required style={{ width: '100%', marginTop: 6 }} value={platformMail.to} onChange={event => setPlatformMail(current => ({ ...current, to: event.target.value }))} /></label>
                <label className="dp-label">{t('Template')}
                  <select className="dp-select" style={{ width: '100%', marginTop: 6 }} value={platformMail.kind} onChange={event => setPlatformMail(current => ({ ...current, kind: event.target.value }))}>
                    {['verification', 'reset', 'welcome', 'trial_welcome', 'trial_7', 'trial_ended', 'notification'].map(kind => <option key={kind} value={kind}>{kind}</option>)}
                  </select>
                </label>
              </div>
              <button className="dp-btn dp-btn-primary" style={{ marginTop: 16 }} type="submit" disabled={!!busy}>{t('Send template')}</button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
