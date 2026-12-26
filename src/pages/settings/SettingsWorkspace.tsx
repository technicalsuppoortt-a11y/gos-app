import { useUILanguage, localizeNode, translateText } from '../../i18n/display';
import { Suspense, useCallback, useEffect, useState } from 'react';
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
import {
  settingsTabs as tabs,
  settingsAliases as aliases,
  SUBSCRIPTION_EXEMPT_SETTINGS_SLUGS,
  RETIRED_SETTINGS_SLUGS,
} from './navigation';
import { useSubscription, isLive } from '../../backend/billing';
import { registerScopedCacheClearer } from '../../backend/bootCache';
import { isDemoAccount } from '../../backend/demoContext';
import { isDemoSessionActive } from '../../demo/mode';
import { type PersonalPreferences } from '../../backend/workspacePreferences';
import { preloadableLazy } from '../../router/preloadableLazy';
import './settings-controls.css';
import './settings.css';
import './support-team.css';
import './settings-compact.css';

const LazyMarketingTracking = preloadableLazy(() => import('../MarketingTracking').then(m => ({ default: m.MarketingTracking })));
const LazyProfilePanel = preloadableLazy(() => import('./ProfilePanel').then(m => ({ default: m.ProfilePanel })));
const LazyBillingPanel = preloadableLazy(() => import('./BillingPanel').then(m => ({ default: m.BillingPanel })));
const LazyPaymentMethodsPanel = preloadableLazy(() => import('./PaymentMethodsPanel').then(m => ({ default: m.PaymentMethodsPanel })));
const LazyIntegrationsPanel = preloadableLazy(() => import('./IntegrationsPanel').then(m => ({ default: m.IntegrationsPanel })));
const LazyTeamPanel = preloadableLazy(() => import('./SystemPanels').then(m => ({ default: m.TeamPanel })));
const LazySecurityPanel = preloadableLazy(() => import('./SystemPanels').then(m => ({ default: m.SecurityPanel })));
const LazySupportTeamPanel = preloadableLazy(() => import('./SupportTeamPanel').then(m => ({ default: m.SupportTeamPanel })));
const LazyKnowledgePanel = preloadableLazy(() => import('./KnowledgePanel').then(m => ({ default: m.KnowledgePanel })));
const LazyDomainsSettingsPanel = preloadableLazy(() => import('./DomainsSettingsPanel').then(m => ({ default: m.DomainsSettingsPanel })));
const LazyEmailProviderPage = preloadableLazy(() => import('./EmailProviderPage').then(m => ({ default: m.EmailProviderPage })));

/** Preloads a specific settings sub-panel chunk on nav hover/focus so tab switches never flash a spinner. */
export function preloadSettingsSubpage(rawSlug?: string | null): Promise<unknown> {
  const slug = rawSlug ? (aliases[rawSlug] ?? rawSlug) : 'profile';
  switch (slug) {
    case 'profile': return LazyProfilePanel.preload();
    case 'billing': return LazyBillingPanel.preload();
    case 'payment-methods': return LazyPaymentMethodsPanel.preload();
    case 'integrations': return LazyIntegrationsPanel.preload();
    case 'team': return LazyTeamPanel.preload();
    case 'security': return LazySecurityPanel.preload();
    case 'support-team': return LazySupportTeamPanel.preload();
    case 'pixel': return LazyMarketingTracking.preload();
    case 'knowledge': return LazyKnowledgePanel.preload();
    case 'domains': return LazyDomainsSettingsPanel.preload();
    case 'email': return LazyEmailProviderPage.preload();
    default: return Promise.resolve();
  }
}

const REMOTE_SETTINGS_SLUGS = new Set(['profile', 'business', 'billing', 'integrations']);

const CURRENCY_SELECT_OPTIONS = [
  { value: 'USD', label: '$ · USD (US Dollar)' },
  { value: 'EUR', label: '€ · EUR (Euro)' },
  { value: 'EGP', label: 'EGP (Egyptian Pound)' },
  { value: 'GBP', label: '£ · GBP (British Pound)' },
  { value: 'AED', label: 'AED (UAE Dirham)' },
  { value: 'SAR', label: 'SAR (Saudi Riyal)' },
];

const warmSettingsDataCache = new Map<string, SettingsData>();
const inFlightSettingsRequests = new Map<string, Promise<SettingsData>>();

registerScopedCacheClearer(() => {
  warmSettingsDataCache.clear();
  inFlightSettingsRequests.clear();
});

function fetchSettingsDeduplicated(scopeKey: string): Promise<SettingsData> {
  const existing = inFlightSettingsRequests.get(scopeKey);
  if (existing) return existing;
  const req = settingsRequest<SettingsData>('/settings')
    .then(loaded => {
      warmSettingsDataCache.set(scopeKey, loaded);
      return loaded;
    })
    .finally(() => {
      if (inFlightSettingsRequests.get(scopeKey) === req) {
        inFlightSettingsRequests.delete(scopeKey);
      }
    });
  inFlightSettingsRequests.set(scopeKey, req);
  return req;
}

function SettingsPanelFallback() {
  useUILanguage();
  return (
    <div className="st-loading" role="status" aria-label={translateText('Loading settings')}>
      <div />
      <div />
      <div />
    </div>
  );
}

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
  const navigate = useNavigate();
  const user = useSelector((state: RootState) => state.auth.user);
  const tenant = useSelector((state: RootState) => state.auth.tenant);
  const role = useSelector((state: RootState) => state.auth.role);
  const impersonation = useSelector((state: RootState) => state.auth.impersonation);
  const isAgency = String(user?.accountType ?? '').toLowerCase() === 'agency';
  const subOwnerId =
    user?.ownerId ||
    user?.id ||
    (tenant?.id?.startsWith('workspace-') ? tenant.id.slice('workspace-'.length) : null);
  const { data: sub, loading: subLoading, error: subError } = useSubscription(isAgency ? null : subOwnerId);
  const isSubscriptionLocked =
    !isAgency &&
    !impersonation &&
    !user?.isTeamMember &&
    !(isDemoAccount || isDemoSessionActive()) &&
    role === 'USER' &&
    !subLoading &&
    !subError &&
    !isLive(sub);

  const settingsScopeKey = `${tenant?.id ?? 'demo'}:${user?.id ?? 'demo'}`;
  const warmSettings = warmSettingsDataCache.get(settingsScopeKey);
  const [data, setData] = useState<SettingsData>(() => {
    if (warmSettings) return warmSettings;
    const base = defaultSettings();
    return {
      ...base,
      profile: {
        ...base.profile,
        name: user?.name || base.profile.name,
        email: user?.email || base.profile.email,
        photo: user?.avatar || base.profile.photo,
      },
      business: {
        ...base.business,
        name: tenant?.name || base.business.name,
        email: user?.email || base.business.email,
      },
    };
  });
  const segment = location.pathname.split('/').filter(Boolean).at(-1);
  const active = tabs.find(t => t.slug === (aliases[segment ?? ''] ?? segment)) ?? tabs[0];
  const needsRemoteSettings = REMOTE_SETTINGS_SLUGS.has(active.slug);
  const [loading, setLoading] = useState<boolean>(() => needsRemoteSettings && !warmSettings);
  const [error, setError] = useState('');
  const isSlugLockedBySubscription =
    isSubscriptionLocked && !SUBSCRIPTION_EXEMPT_SETTINGS_SLUGS.has(active.slug);
  const agencyUid = isAgency && active.slug === 'billing' ? user?.id ?? null : null;

  const refresh = useCallback(async () => {
    setError('');
    if (!warmSettingsDataCache.has(settingsScopeKey)) {
      setLoading(true);
    }
    const fallbackTimer = window.setTimeout(() => {
      setLoading(false);
    }, 5000);
    try {
      const loaded = await fetchSettingsDeduplicated(settingsScopeKey);
      setData(loaded);
      if (loaded.profile?.photo && !user?.avatar) {
        dispatch(updateUserProfile({ avatar: loaded.profile.photo }));
      }
    } catch (e) { setError(friendlyError(e)); } finally {
      window.clearTimeout(fallbackTimer);
      setLoading(false);
    }
  }, [dispatch, settingsScopeKey, user?.avatar]);

  useEffect(() => {
    if (isSlugLockedBySubscription) {
      setLoading(false);
      return;
    }
    if (needsRemoteSettings) void refresh();
    else setLoading(false);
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
  const mobileSettingsNav = (
    <nav
      className="st-mobile-tabs md:hidden flex items-center gap-1.5 overflow-x-auto pb-2 mb-3 border-b border-slate-200/80 dark:border-white/10"
      aria-label={translateText('Settings sections')}
    >
      {tabs
        .filter(t => !isSubscriptionLocked || SUBSCRIPTION_EXEMPT_SETTINGS_SLUGS.has(t.slug))
        .map(t => {
          const isCurrent = t.slug === active.slug;
          return (
            <button
              key={t.slug}
              type="button"
              onMouseEnter={() => { void preloadSettingsSubpage(t.slug); }}
              onFocus={() => { void preloadSettingsSubpage(t.slug); }}
              onClick={() => navigate(`/dashboard/settings/${t.slug}`)}
              aria-current={isCurrent ? 'page' : undefined}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                isCurrent
                  ? 'bg-[#7C3AED] text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 dark:bg-white/5 dark:text-slate-300 dark:border-white/10'
              }`}
            >
              <t.icon size={13} />
              <span>{translateText(t.name)}</span>
            </button>
          );
        })}
    </nav>
  );
  if (active.slug === 'domains') return <div className="st-workspace w-full">{mobileSettingsNav}<Suspense fallback={<SettingsPanelFallback/>}><LazyDomainsSettingsPanel/></Suspense></div>;
  if (active.slug === 'email') return <div className="st-workspace w-full">{mobileSettingsNav}<Suspense fallback={<SettingsPanelFallback/>}><LazyEmailProviderPage/></Suspense></div>;
  if (active.slug === 'payment-methods') return <div className="st-workspace w-full">{mobileSettingsNav}<Suspense fallback={<SettingsPanelFallback/>}><LazyPaymentMethodsPanel scope="user"/></Suspense></div>;
  if (active.slug === 'billing' && segment !== 'billing') {
    const query = new URLSearchParams(location.search);
    if (!query.has('tab')) {
      if (segment && ['wallet', 'billing-wallet', 'billing-and-wallet'].includes(segment)) query.set('tab', 'wallet');
      if (segment && ['plans', 'plans-pricing', 'plans-and-pricing', 'pricing'].includes(segment)) query.set('tab', 'plans');
    }
    return <Navigate to={{ pathname: '/dashboard/settings/billing', search: query.toString(), hash: location.hash }} replace/>;
  }
  return <div className="st-workspace w-full">
    {mobileSettingsNav}
    <div className="st-layout w-full">
      <div className={`st-content st-${active.slug} w-full`} key={active.slug}>
        {isSlugLockedBySubscription ? (
          <Card title={translateText('Subscription required to access this feature.')} className="w-full">
            <p className="text-sm text-slate-600 dark:text-slate-300 mb-3">
              {translateText('Activate or upgrade your workspace plan to configure this section.')}
            </p>
            <button
              type="button"
              className="st-primary"
              onClick={() => navigate('/dashboard/settings/billing?tab=plans')}
            >
              {translateText('Plans & Billing')}
            </button>
          </Card>
        ) : active.slug === 'support-team' ? (
          <Suspense fallback={<SettingsPanelFallback/>}><LazySupportTeamPanel/></Suspense>
        ) : active.slug === 'team' ? (
          <Suspense fallback={<SettingsPanelFallback/>}><LazyTeamPanel/></Suspense>
        ) : active.slug === 'security' ? (
          <Suspense fallback={<SettingsPanelFallback/>}><LazySecurityPanel/></Suspense>
        ) : active.slug === 'pixel' ? (
          <Suspense fallback={<SettingsPanelFallback/>}><LazyMarketingTracking/></Suspense>
        ) : active.slug === 'knowledge' ? (
          <Suspense fallback={<SettingsPanelFallback/>}><LazyKnowledgePanel/></Suspense>
        ) : active.slug === 'billing' ? (
          <Suspense fallback={<SettingsPanelFallback/>}><LazyBillingPanel data={data} integrations={loading || error ? undefined : data.integrations} refresh={refresh} saveLocal={save} agencyUid={agencyUid}/></Suspense>
        ) : localizeNode(loading ? <SettingsPanelFallback/> : error ? <Card title={translateText("Settings could not be loaded")} className="w-full"><p className="st-error" role="alert">{localizeNode(error)}</p><button className="st-primary" onClick={() => void refresh()}>{translateText("Try again")}</button></Card> : <Suspense fallback={<SettingsPanelFallback/>}>
          {localizeNode(active.slug === 'profile' && <LazyProfilePanel data={data} save={save}/>)}
          {localizeNode(active.slug === 'integrations' && <LazyIntegrationsPanel data={data} refresh={refresh}/>)}
          {localizeNode(active.slug === 'business' && <BusinessPanel data={data} save={save}/>)}
        </Suspense>)}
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
