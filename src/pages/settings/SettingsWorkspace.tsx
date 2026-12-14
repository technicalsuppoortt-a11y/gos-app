import { MarketingTracking } from '../MarketingTracking';
import { useUILanguage, localizeNode, translateText } from '../../i18n/display';
import { useCallback, useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Check, ChevronRight } from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { updateTenantProfile, updateUserProfile } from '../../store/slices/authSlice';
import type { RootState } from '../../store';
import { showToast } from '../../utils/toast';
import { Card, Field, PanelHeading, Toggle } from './kit';
import { Select } from '../../components/ui/Select';
import { defaultSettings, friendlyError, settingsRequest } from './data';
import type { SettingsData } from './data';
import { ProfilePanel } from './ProfilePanel';
import { BillingPanel } from './BillingPanel';
import { PaymentMethodsPanel } from './PaymentMethodsPanel';
import { IntegrationsPanel } from './IntegrationsPanel';
import { TeamPanel, SecurityPanel } from './SystemPanels';
import { SupportTeamPanel } from './SupportTeamPanel';
import {
  settingsTabs as tabs,
  settingsAliases as aliases,
  SUBSCRIPTION_EXEMPT_SETTINGS_SLUGS,
  RETIRED_SETTINGS_SLUGS,
} from './navigation';
import { useSubscription, isLive } from '../../backend/billing';
import { isDemoAccount } from '../../backend/demoContext';
import { isDemoSessionActive } from '../../demo/mode';
import { KnowledgePanel } from './KnowledgePanel';
import { DomainsSettingsPanel } from './DomainsSettingsPanel';
import { EmailProviderPage } from './EmailProviderPage';
import { type PersonalPreferences } from '../../backend/workspacePreferences';
import './settings-controls.css';
import './settings.css';
import './support-team.css';
import './settings-compact.css';

const CURRENCY_SELECT_OPTIONS = [
  { value: 'USD', label: '$ · USD (US Dollar)' },
  { value: 'EUR', label: '€ · EUR (Euro)' },
  { value: 'EGP', label: 'EGP (Egyptian Pound)' },
  { value: 'GBP', label: '£ · GBP (British Pound)' },
  { value: 'AED', label: 'AED (UAE Dirham)' },
  { value: 'SAR', label: 'SAR (Saudi Riyal)' },
];

const warmSettingsDataCache = new Map<string, SettingsData>();

export function SettingsWorkspace() {
  const uid = useSelector((state: RootState) => state.auth.user?.id);
  const tenantId = useSelector((state: RootState) => state.auth.tenant?.id);
  return <ScopedSettings key={JSON.stringify([uid, tenantId])}/>;
}

function ScopedSettings() {
  useUILanguage();
  const auth = useSelector((s: RootState) => s.auth);
  return <SettingsWorkspaceView key={`${auth.tenant?.id ?? 'demo'}:${auth.user?.id ?? 'demo'}`}/>;
}
function SettingsWorkspaceView() {
  useUILanguage();
  const dispatch = useDispatch();
  const location = useLocation();
  const user = useSelector((state: RootState) => state.auth.user);
  const tenant = useSelector((state: RootState) => state.auth.tenant);
  const role = useSelector((state: RootState) => state.auth.role);
  const impersonation = useSelector((state: RootState) => state.auth.impersonation);
  const isAgency = user?.accountType === 'agency';
  const subOwnerId = user?.ownerId || (tenant?.id ? tenant.id.replace(/^workspace-/, '') : null) || user?.id || null;
  const { data: sub, loading: subLoading } = useSubscription(isAgency ? null : subOwnerId);
  const isSubscriptionLocked =
    !isAgency &&
    !impersonation &&
    !user?.isTeamMember &&
    !(isDemoAccount || isDemoSessionActive()) &&
    role === 'USER' &&
    !subLoading &&
    !isLive(sub);

  const settingsScopeKey = `${tenant?.id ?? 'demo'}:${user?.id ?? 'demo'}`;
  const warmSettings = warmSettingsDataCache.get(settingsScopeKey);
  const [data, setData] = useState<SettingsData>(() => warmSettings ?? defaultSettings());
  const [loading, setLoading] = useState<boolean>(() => !warmSettings);
  const [error, setError] = useState('');
  const segment = location.pathname.split('/').filter(Boolean).at(-1);
  const active = tabs.find(t => t.slug === (aliases[segment ?? ''] ?? segment)) ?? tabs[0];
  const isSlugLockedBySubscription =
    isSubscriptionLocked && !SUBSCRIPTION_EXEMPT_SETTINGS_SLUGS.has(active.slug);
  const agencyUid = user?.accountType === 'agency' && active.slug === 'billing' ? user.id : null;
  const needsRemoteSettings = active.slug !== 'domains' && active.slug !== 'email';
  const refresh = useCallback(async () => {
    setError('');
    try {
      const loaded = await settingsRequest<SettingsData>('/settings');
      warmSettingsDataCache.set(settingsScopeKey, loaded);
      setData(loaded);
      if (loaded.profile?.photo && !user?.avatar) {
        dispatch(updateUserProfile({ avatar: loaded.profile.photo }));
      }
    } catch (e) { setError(friendlyError(e)); } finally { setLoading(false); }
  }, [dispatch, settingsScopeKey, user?.avatar]);
  useEffect(() => {
    if (isSlugLockedBySubscription) return;
    if (needsRemoteSettings) void refresh();
  }, [refresh, needsRemoteSettings, isSlugLockedBySubscription]);
  async function save(next: SettingsData, personalPreferences?: PersonalPreferences, emailChangeRequested = false) {
    const result = await settingsRequest<{ profile: SettingsData['profile']; business?: SettingsData['business'] }>('/settings', {
      profile: next.profile,
      business: next.business,
      payment: next.payment,
      personalPreferences,
      emailChangeRequested,
    }, 'PATCH');
    const savedProfile = {
      ...next.profile,
      ...result.profile,
      email: result.profile?.email?.trim() || next.profile.email,
    };
    const savedBusiness = result.business ? { ...next.business, ...result.business } : next.business;
    const nextSaved = { ...next, profile: savedProfile, business: savedBusiness };
    warmSettingsDataCache.set(settingsScopeKey, nextSaved);
    setData(nextSaved);
    dispatch(
      updateUserProfile({
        name: savedProfile.name,
        ...(savedProfile.email ? { email: savedProfile.email } : {}),
        avatar: savedProfile.photo ?? '',
      })
    );
    if (savedBusiness?.name) {
      dispatch(updateTenantProfile({ name: savedBusiness.name }));
    }
    showToast.success(translateText('Changes saved'));
  }
  if (isSlugLockedBySubscription) {
    return <Navigate to="/dashboard/settings/billing?tab=plans" replace />;
  }
  if (segment === 'general' || segment === 'business-assets' || segment === 'tools' || RETIRED_SETTINGS_SLUGS.has(segment ?? '')) return <Navigate to="/dashboard/settings/profile" replace />;
  const retiredBillingPath = /^\/dashboard\/settings\/billing\/(?:payment-methods|payments)\/?$/.test(location.pathname);
  const billingQuery = new URLSearchParams(location.search);
  if (retiredBillingPath || (active.slug === 'billing' && billingQuery.get('tab') === 'payment-methods')) {
    billingQuery.set('tab', 'overview');
    return <Navigate to={{ pathname: '/dashboard/settings/billing', search: billingQuery.toString(), hash: location.hash }} replace/>;
  }
  if (active.slug === 'domains') return <DomainsSettingsPanel/>;
  if (active.slug === 'email') return <EmailProviderPage/>;
  if (active.slug === 'payment-methods') return <PaymentMethodsPanel scope="user"/>;
  if (active.slug === 'billing' && segment !== 'billing') {
    const query = new URLSearchParams(location.search);
    if (!query.has('tab')) {
      if (segment && ['wallet', 'billing-wallet', 'billing-and-wallet'].includes(segment)) query.set('tab', 'wallet');
      if (segment && ['plans', 'plans-pricing', 'plans-and-pricing', 'pricing'].includes(segment)) query.set('tab', 'plans');
    }
    return <Navigate to={{ pathname: '/dashboard/settings/billing', search: query.toString(), hash: location.hash }} replace/>;
  }
  return <div className="st-workspace w-full">
    <div className="st-layout w-full">
      <div className={`st-content st-${active.slug} w-full`} key={active.slug}>
        {active.slug === 'support-team' ? <SupportTeamPanel/> : active.slug === 'billing' ? <BillingPanel data={data} integrations={loading || error ? undefined : data.integrations} refresh={refresh} saveLocal={save} agencyUid={agencyUid}/> : localizeNode(loading ? <div className="st-loading" role="status" aria-label={translateText("Loading settings")}><div/><div/><div/></div> : error ? <Card title={translateText("Settings could not be loaded")} className="w-full"><p className="st-error" role="alert">{localizeNode(error)}</p><button className="st-primary" onClick={() => void refresh()}>{translateText("Try again")}</button></Card> : <>
          {active.slug === 'pixel' && <MarketingTracking/>}
          {active.slug === 'domains' && <DomainsSettingsPanel/>}
          {localizeNode(active.slug === 'profile' && <ProfilePanel data={data} save={save}/>)}
          {localizeNode(active.slug === 'integrations' && <IntegrationsPanel data={data} refresh={refresh}/>)}
          {localizeNode(active.slug === 'business' && <BusinessPanel data={data} save={save}/>)}
          {localizeNode(active.slug === 'team' && <TeamPanel/>)}
          {localizeNode(active.slug === 'security' && <SecurityPanel/>)}
          {localizeNode(active.slug === 'knowledge' && <KnowledgePanel/>)}
        </>)}
      </div>
    </div>
  </div>;
}

function BusinessPanel({ data, save }: { data: SettingsData; save: (data: SettingsData) => Promise<void> }) {
  useUILanguage();
  const [draft, setDraft] = useState(data.business), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    setDraft(data.business);
  }, [data.business]);
  const update = (key: keyof typeof draft, value: string) => setDraft(p => ({ ...p, [key]: value }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.business);
  return <div className="st-business w-full">
    <PanelHeading title={translateText("Business Settings")} description={translateText("Your business identity and defaults used across Upklick.")}/>
    <form className="st-business-form w-full" onSubmit={async e => { e.preventDefault(); setBusy(true); setError(''); try { await save({ ...data, business: draft }); } catch (e) { setError(friendlyError(e)); } finally { setBusy(false); } }}>
      <Card title={translateText("Business identity")} description="Your brand appears on customer-facing pages and communications." className="w-full">
        <div className="st-form-grid two">
          <Field label={translateText("Business name")}><input required dir="auto" style={{ unicodeBidi: 'plaintext' }} value={draft.name} onChange={e => update('name', e.target.value)}/></Field>
          <Field label={translateText("Business type")}><Select value={draft.type} onChange={value => update('type', value)} options={['Creative services', 'Consulting', 'Education', 'Retail', 'Other']} /></Field>
          <Field label={translateText("Business email")}><input type="email" required value={draft.email} onChange={e => update('email', e.target.value)}/></Field>
          <Field label={translateText("Phone number")}><input type="tel" value={draft.phone} onChange={e => update('phone', e.target.value)}/></Field>
          <Field label={translateText("Business address")} className="full-span"><input dir="auto" style={{ unicodeBidi: 'plaintext' }} value={draft.address} onChange={e => update('address', e.target.value)}/></Field>
          <Field label={translateText("Public description")} className="full-span"><textarea dir="auto" style={{ unicodeBidi: 'plaintext' }} value={draft.description} onChange={e => update('description', e.target.value)}/></Field>
        </div>
      </Card>
      {localizeNode(error && <p className="st-error" role="alert">{localizeNode(error)}</p>)}
      <div className="st-form-footer">
        <span role="status" aria-live="polite">{translateText(busy ? 'Saving…' : dirty ? 'Unsaved changes' : 'No unsaved changes')}</span>
        <div className="st-save-actions"><button type="button" className="st-secondary" disabled={!dirty || busy} onClick={() => { setDraft(data.business); setError(''); }}>{translateText('Discard changes')}</button><button disabled={busy || !dirty} className="st-primary"><Check size={15}/>{localizeNode(busy ? 'Saving…' : 'Save Changes')}</button></div>
      </div>
    </form>
  </div>;
}
export function PaymentsPanel({ data, save }: { data: SettingsData; save: (data: SettingsData) => Promise<void> }) {
  useUILanguage();
  const [draft, setDraft] = useState(data.payment), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    setDraft(data.payment);
  }, [data.payment]);
  const navigate = useNavigate();
  return <><PanelHeading title={translateText("Payment preferences")} description={translateText("Manage payment providers, payout details and receipt preferences.")}/><Card title={translateText("Connected payment provider")} description="Connect a payment provider to accept payments for products and bookings."><div className="st-row"><span className="st-provider-mark stripe">{translateText("stripe")}</span><div><b>{translateText("Stripe")}</b><p>{localizeNode(data.integrations.stripe?.status === 'Connected' ? 'Connected' : 'Not connected')}</p></div><button className="st-secondary" onClick={() => navigate('/dashboard/settings/integrations?provider=stripe')}>{translateText("Manage provider ")}<ChevronRight size={15}/></button></div></Card><form onSubmit={async e => { e.preventDefault(); setBusy(true); setError(''); try { await save({ ...data, payment: draft }); } catch (e) { setError(friendlyError(e)); } finally { setBusy(false); } }}><Card title={translateText("Payment preferences")}><div className="st-form-grid two"><Field label={translateText("Currency")}><Select value={draft.currency} onChange={value => setDraft({ ...draft, currency: value })} options={CURRENCY_SELECT_OPTIONS} /></Field><Field label={translateText("Receipt email")}><input type="email" required value={draft.receiptEmail} onChange={e => setDraft({ ...draft, receiptEmail: e.target.value })}/></Field></div><div className="st-preference"><span><b>{translateText("Send invoices & receipts")}</b><small>{translateText("Email a receipt after a verified payment.")}</small></span><Toggle label="Send invoices and receipts" checked={draft.invoices} onChange={invoices => setDraft({ ...draft, invoices })}/></div><p className="st-note">{translateText("Payout details are managed securely through your connected provider.")}</p><button type="button" className="st-secondary" onClick={() => navigate('/dashboard/settings/payment-methods')}>{translateText("Manage saved payment methods ")}<ChevronRight size={15}/></button></Card>{localizeNode(error && <p className="st-error" role="alert">{localizeNode(error)}</p>)}<div className="st-form-footer"><span/><button className="st-primary" disabled={busy}>{localizeNode(busy ? 'Saving…' : 'Save Changes')}</button></div></form></>;
}
