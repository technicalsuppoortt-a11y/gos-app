import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { CheckCircle2, Landmark, Loader2, Pencil, Plus, Power, Trash2 } from 'lucide-react';
import { paymentProviders, usePaymentMethods, type PaymentMethod, type GatewayConfiguration, type PaymentScope } from '../../backend/paymentMethods';
import { registerScopedCacheClearer } from '../../backend/bootCache';
import { preloadableLazy } from '../../router/preloadableLazy';
import { StripeConnectPanel } from './StripeConnectPanel';
import type { GatewayProvider } from '../../../functions/payment-gateway-model.js';
import type { RootState } from '../../store';
import { translateText as t, useUILanguage } from '../../i18n/display';
import { Card, PanelHeading, Badge } from './kit';
import { useWorkspaceAccess } from './useModuleAccess';
import { showToast } from '../../utils/toast';
import './settings.css';
import './payment-methods.css';
import { GatewayBrandIcon } from '../../components/payments/GatewayBrandIcon';
import { BankTransferDetails } from '../../components/payments/BankTransferDetails';

const LazyPaymentMethodConfigModal = preloadableLazy(() =>
  import('./PaymentMethodConfigModal').then(m => ({ default: m.PaymentMethodConfigModal })),
);

const manualProviders = paymentProviders.filter(([, , type]) => type === 'manual');

const gateways = [
  { ids: ['stripe'], name: 'Stripe', description: 'International payments via Visa & Mastercard', comingSoon: false },
  { ids: ['paddle'], name: 'Paddle', description: 'Subscriptions and global payments', comingSoon: true },
  { ids: ['fawry', 'kashier'], name: 'Fawry / Kashier', description: 'Local Egyptian payments and cards', comingSoon: true },
  { ids: ['paymob'], name: 'Paymob', description: 'Cards and mobile wallets in Egypt and the Middle East', comingSoon: false },
];
const comingSoonProviders = new Set(gateways.filter(gateway => gateway.comingSoon).flatMap(gateway => gateway.ids));
const brandAssets: Record<string, string> = { vodafone: 'vodafone.svg', instapay: 'instapay.png', etisalat: 'etisalat.ico', orange: 'orange.svg', stc: 'stc.svg' };
const ManualIcon = React.memo(function ManualIcon({ provider }: { provider: string }) {
  return provider === 'bank'
    ? <Landmark size={24}/>
    : <span className={`pm-brand-frame ${provider}`}><img className="pm-brand-logo" src={`/payment-brands/${brandAssets[provider]}`} alt="" aria-hidden="true"/></span>;
});

const gatewayConfigCache = new Map<string, GatewayConfiguration>();
registerScopedCacheClearer(() => {
  gatewayConfigCache.clear();
});

function isMockPaymentsTransport() {
  return typeof window !== 'undefined' && typeof (window as any).__publicPayments === 'function';
}
function defaultGatewayConfiguration(provider: GatewayProvider): GatewayConfiguration {
  return {
    mode: 'sandbox',
    region: provider === 'paytabs' ? 'SAU' : 'EGY',
    fields: {},
    configuredSecrets: {},
    gatewayRevision: 0,
  };
}

export interface AffiliatePayoutMethodsAdapter {
  ownerId: string;
  methods: PaymentMethod[];
  loading?: boolean;
  error?: string;
  save: (next: PaymentMethod[]) => Promise<void>;
}

export interface PaymentMethodsPanelProps {
  scope?: PaymentScope;
  mode?: 'standard' | 'affiliate-payout';
  affiliateAdapter?: AffiliatePayoutMethodsAdapter;
}

export function PaymentMethodsPanel({
  scope,
  mode = 'standard',
  affiliateAdapter,
}: PaymentMethodsPanelProps = {}) {
  useUILanguage();
  const isAffiliatePayout = mode === 'affiliate-payout';
  const access = useWorkspaceAccess();
  const isRestrictedRole = !isAffiliatePayout && (access.isViewer || !access.canAccess('settings:payment-methods'));
  const source = usePaymentMethods(
    isAffiliatePayout ? { scope: 'admin', skip: true } : scope ? { scope, skip: isRestrictedRole } : { skip: isRestrictedRole },
  );
  const methods = isAffiliatePayout ? (affiliateAdapter?.methods ?? []) : source.methods;
  const loading = isAffiliatePayout ? Boolean(affiliateAdapter?.loading) : source.loading;
  const error = isAffiliatePayout ? (affiliateAdapter?.error ?? '') : source.error;
  const save = isAffiliatePayout && affiliateAdapter ? affiliateAdapter.save : source.save;
  const admin = isAffiliatePayout ? true : source.canManage;
  const authUserId = useSelector((state: RootState) => state.auth.user?.id);
  const agencyAdmin = useSelector(({ auth }: RootState) =>
    auth.user?.accountType === 'agency' && auth.impersonation?.role === 'ADMIN' ? auth.impersonation.user.id : undefined);
  const userId = isAffiliatePayout ? (affiliateAdapter?.ownerId || authUserId) : authUserId;
  const [draft, setDraft] = useState<PaymentMethod | null>(null);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [gateway, setGateway] = useState<GatewayConfiguration | null>(null);
  const [credentials, setCredentials] = useState<Record<string, string>>({});
  const [gatewayLoading, setGatewayLoading] = useState(false);
  const dirtyFieldsRef = useRef<Set<string>>(new Set());

  const close = useCallback(() => {
    if (!busy) {
      dirtyFieldsRef.current.clear();
      setDraft(null);
      setCredentials({});
      setGateway(null);
    }
  }, [busy]);

  const gatewayProvider = !isAffiliatePayout && draft?.type === 'gateway' ? draft.provider as GatewayProvider : null;
  const { getGateway } = source;
  const gatewayCacheKey = useCallback((provider: GatewayProvider) => `${source.scope}:${source.tenantId}:${provider}`, [source.scope, source.tenantId]);

  const prefetchConfigModal = useCallback((providerId?: string) => {
    void LazyPaymentMethodConfigModal.preload();
    if (!providerId || isAffiliatePayout || !admin || loading || isMockPaymentsTransport() || comingSoonProviders.has(providerId)) return;
    const spec = paymentProviders.find(([key]) => key === providerId);
    if (!spec || spec[2] !== 'gateway') return;
    const gProvider = providerId as GatewayProvider;
    const key = gatewayCacheKey(gProvider);
    if (gatewayConfigCache.has(key)) return;
    void getGateway(gProvider).then(cfg => {
      if (!isMockPaymentsTransport()) gatewayConfigCache.set(key, cfg);
    }).catch(() => {});
  }, [isAffiliatePayout, admin, loading, gatewayCacheKey, getGateway]);

  useEffect(() => {
    if (isAffiliatePayout || !gatewayProvider) return;
    let active = true;
    void getGateway(gatewayProvider).then(config => {
      if (!active) return;
      if (!isMockPaymentsTransport()) gatewayConfigCache.set(gatewayCacheKey(gatewayProvider), config);
      setGateway(config);
      setCredentials(prev => {
        const dirty = dirtyFieldsRef.current;
        const merged: Record<string, string> = { ...config.fields, mode: config.mode, region: config.region };
        dirty.forEach(k => {
          if (prev[k] !== undefined) merged[k] = prev[k];
        });
        return merged;
      });
    }).catch(err => { if (active) setFailure(err instanceof Error ? err.message : 'Could not load gateway configuration.'); })
      .finally(() => { if (active) setGatewayLoading(false); });
    return () => { active = false; };
  }, [isAffiliatePayout, gatewayProvider, getGateway, gatewayCacheKey]);

  const [managed, setManaged] = useState(false);
  const hideLegacyStripeCard = isAffiliatePayout || managed || source.scope === 'admin' || source.scope === 'super_admin';
  const hideLegacyStripeRow = isAffiliatePayout ? managed : hideLegacyStripeCard;

  const added = useMemo(
    () => (hideLegacyStripeRow ? methods.filter(m => m.provider !== 'stripe') : methods),
    [hideLegacyStripeRow, methods],
  );
  const enabledCount = useMemo(
    () => added.filter(method => method.enabled).length,
    [added],
  );
  const visibleGateways = useMemo(
    () => gateways.filter(gw => !hideLegacyStripeCard || !gw.ids.includes('stripe')),
    [hideLegacyStripeCard],
  );
  const configuredProviderSet = useMemo(
    () => new Set(methods.map(method => method.provider)),
    [methods],
  );

  const disabled = busy || loading || !admin || !!error || isRestrictedRole;
  if (isRestrictedRole) {
    return (
      <div className="st-panel">
        <PanelHeading
          title={t('Payment Methods')}
          description={t('Payment gateway and transfer settings are restricted to workspace owners and administrators.')}
        />
        <Card title={t('Restricted access')} description={t('Your current role does not have permission to view or modify payment methods.')}>
          <p className="st-note">{t('Ask your workspace owner to manage payment gateways or grant explicit access if needed.')}</p>
        </Card>
      </div>
    );
  }

  function configure(id: string) {
    const provider = paymentProviders.find(([key]) => key === id);
    if (!provider || disabled || comingSoonProviders.has(id)) return;
    void LazyPaymentMethodConfigModal.preload();
    dirtyFieldsRef.current.clear();
    setSelected(id);
    setFailure('');
    if (!isAffiliatePayout && provider[2] === 'gateway') {
      const gProvider = id as GatewayProvider;
      const cached = !isMockPaymentsTransport() ? gatewayConfigCache.get(gatewayCacheKey(gProvider)) : undefined;
      const seed = cached ?? defaultGatewayConfiguration(gProvider);
      setGateway(seed);
      setCredentials({ ...seed.fields, mode: seed.mode, region: seed.region });
      setGatewayLoading(!cached);
    } else {
      setGateway(null);
      setCredentials({});
      setGatewayLoading(false);
    }
    const method: PaymentMethod = methods.find(item => item.provider === id) ?? { id, provider: id, name: provider[1], type: provider[2], account: '', instructions: '', enabled: true, status: 'Configured' };
    setDraft(id === 'bank' ? { ...method, bankName: method.bankName ?? '', accountHolder: method.accountHolder ?? '', iban: method.iban ?? (/^[A-Z]{2}\d{2}[A-Z0-9\s]+$/i.test(method.account) ? method.account : '') } : method);
  }

  async function persist(next: PaymentMethod[]) {
    if (busy) return;
    setBusy(true);
    setFailure('');
    try {
      await save(next);
      setDraft(null);
      setSelected('');
      showToast.success('Payment methods saved');
    } catch (err) {
      setFailure(err instanceof Error ? err.message : 'Could not save payment methods.');
    } finally {
      setBusy(false);
    }
  }

  return <div className={`st-workspace pm-methods${isAffiliatePayout ? ' aff-pm-panel' : ''}`}>
    <PanelHeading title={t('Payment Methods')} description={t("Accept payments through manual transfers or payment gateways. Methods are synchronized across products and checkout.")}/>
    {(error || failure) && <div className="st-error" role="alert">{error || failure}{error && !isAffiliatePayout && <button className="st-link" onClick={source.refresh}>{t('Try again')}</button>}</div>}
    {loading && (
      <div className="pm-loading-card" role="status" aria-live="polite">
        <div className="pm-loading-spinner" aria-hidden="true">
          <Loader2 size={16} className="animate-spin" />
        </div>
        <div className="pm-loading-copy">
          <b>{t('Loading payment methods…')}</b>
          <span>{t('Syncing configured manual transfer wallets and payment gateways')}</span>
        </div>
        <span className="pm-loading-pill">{t('Cloud Sync')}</span>
      </div>
    )}
    {!loading && !admin && <p className="st-note">{t('Contact your administrator to configure payment methods.')}</p>}
    {admin && userId && <StripeConnectPanel key={(isAffiliatePayout ? 'affiliate:' : source.scope) + userId + (agencyAdmin ?? '')} scope={isAffiliatePayout ? 'admin' : source.scope} ownerId={userId} agencyAdmin={!isAffiliatePayout && source.scope === 'user' ? agencyAdmin : undefined} partnerPayoutMode={isAffiliatePayout} onManaged={setManaged}/>}
    <section aria-labelledby="pm-active-title" className="pm-section">
      <h3 id="pm-active-title">{t('Active Methods')}</h3>
      <p className="pm-description">{t('Payment methods currently available to your customers at checkout.')}{added.length > 0 && ` · ${enabledCount}/${added.length} ${t('enabled')}`}</p>
      <Card className="pm-manual-container">
        <div className="pm-added-list">
          {added.map(method => {
            const soon = comingSoonProviders.has(method.provider);
            return <div className="pm-added-row" key={method.id}>
              <span className="st-service-icon purple">{method.type === 'gateway' ? <GatewayBrandIcon provider={method.provider}/> : <ManualIcon provider={method.provider}/>}</span>
              <div className="pm-account"><b>{t(method.name)}</b><span>{method.account}</span><BankTransferDetails method={method} />{method.instructions && <small>{method.instructions}</small>}{method.type === 'gateway' && <small>{t(soon ? 'Coming Soon' : isAffiliatePayout ? 'Configured' : method.status === 'Connected' ? 'Connected · verified with provider' : 'Configured · verification pending')}</small>}</div>
              <Badge tone={method.enabled ? 'green' : 'neutral'}>{t(method.enabled ? 'Enabled' : 'Disabled')}</Badge>
              {admin && <div className="pm-row-actions"><button type="button" className="st-icon-button" title={t(method.enabled ? `Disable ${method.name}` : `Enable ${method.name}`)} aria-label={t(method.enabled ? `Disable ${method.name}` : `Enable ${method.name}`)} disabled={disabled} onClick={() => void persist(methods.map(item => item.id === method.id ? { ...item, enabled: !item.enabled } : item))}><Power size={14}/></button>{!soon && <button type="button" className="st-icon-button" aria-label={t(`Edit ${method.name}`)} disabled={disabled} onMouseEnter={() => prefetchConfigModal(method.provider)} onFocus={() => prefetchConfigModal(method.provider)} onClick={() => configure(method.provider)}><Pencil size={14}/></button>}<button type="button" className="st-icon-button" aria-label={t(`Remove ${method.name}`)} disabled={disabled} onClick={() => void persist(methods.filter(item => item.id !== method.id))}><Trash2 size={14}/></button></div>}
            </div>;
          })}
          {!added.length && !loading && <p className="st-note">{t('No payment methods added yet. Connect a gateway or add a transfer method below.')}</p>}
        </div>
      </Card>
    </section>
    <section aria-labelledby="pm-gateway-title" className="pm-section">
      <h3 id="pm-gateway-title">{t('Professional Payment Gateways')}</h3>
      <p className="pm-description">{t('Connect a payment gateway for local or international card payments.')}</p>
      <div className="pm-gateway-grid">{visibleGateways.map(gw => {
        const configured = methods.filter(method => gw.ids.includes(method.provider));
        const connected = configured.some(method => method.enabled && method.status === 'Connected');
        const targetProvider = configured[0]?.provider ?? gw.ids[0];
        return <Card key={gw.name} className="pm-gateway-card">
          <div className="pm-gateway-heading"><span className="pm-gateway-brands">{gw.ids.map(provider => <GatewayBrandIcon key={provider} provider={provider}/>)}</span><b>{gw.name}</b>{gw.comingSoon ? <Badge tone="purple">{t('Coming Soon')}</Badge> : <Badge tone={connected ? 'green' : configured.length ? 'orange' : 'neutral'}>{t(connected ? 'Connected' : configured.length ? 'Configured' : 'Disconnected')}</Badge>}</div>
          <p className="st-note">{t(gw.description)}</p>
          {!gw.comingSoon && configured.length > 0 && <small className="pm-gateway-accounts">{configured.map(method => `${method.name} · ${t(method.status)}`).join(' / ')}</small>}
          {admin && (gw.comingSoon
            ? <button type="button" className="st-secondary small" disabled aria-disabled="true">{t('Coming Soon')}</button>
            : <button type="button" className="st-secondary small" disabled={disabled} onMouseEnter={() => prefetchConfigModal(targetProvider)} onFocus={() => prefetchConfigModal(targetProvider)} onClick={() => configure(targetProvider)}>{t(configured.length ? 'Manage Account' : 'Configure Account')}</button>)}
        </Card>;
      })}</div>
    </section>
    <section aria-labelledby="pm-manual-title" className="pm-section">
      <h3 id="pm-manual-title">{t('Manual Transfer Methods')}</h3>
      <p className="pm-description">{t('Configure wallet or bank transfer details for your customers.')}</p>
      <Card className="pm-manual-container">
        <h4>{t('Select a method to add its details:')}</h4>
        <div className="pm-manual-options">
          {manualProviders.map(([id, name]) => <button key={id} type="button" className={`pm-manual-choice${selected === id ? ' selected' : ''}`} aria-pressed={selected === id} disabled={disabled} onMouseEnter={() => prefetchConfigModal()} onFocus={() => prefetchConfigModal()} onClick={() => configure(id)}>
            <ManualIcon provider={id}/><span>{t(name)}</span>{configuredProviderSet.has(id) && <CheckCircle2 className="pm-added-mark" size={13}/>}
          </button>)}
        </div>
        {admin && <button type="button" className="st-secondary small pm-add-transfer" disabled={disabled} onMouseEnter={() => prefetchConfigModal()} onFocus={() => prefetchConfigModal()} onClick={() => configure(manualProviders.find(([id]) => !configuredProviderSet.has(id))?.[0] ?? 'bank')}><Plus size={13}/>{t('Add a transfer method')}</button>}
      </Card>
    </section>
    {draft && (
      <Suspense fallback={null}>
        <LazyPaymentMethodConfigModal
          draft={draft}
          setDraft={setDraft}
          methods={methods}
          isAffiliatePayout={isAffiliatePayout}
          scope={source.scope}
          tenantId={source.tenantId}
          userId={userId}
          gatewayProvider={gatewayProvider}
          gateway={gateway}
          gatewayLoading={gatewayLoading}
          credentials={credentials}
          setCredentials={setCredentials}
          dirtyFieldsRef={dirtyFieldsRef}
          busy={busy}
          setBusy={setBusy}
          failure={failure}
          setFailure={setFailure}
          onConfigureProvider={configure}
          onPersistManual={persist}
          onSaveGateway={source.saveGateway}
          onSetGatewayStatus={source.setGatewayStatus}
          onInvalidateGatewayCache={provider => {
            if (!isMockPaymentsTransport()) gatewayConfigCache.delete(gatewayCacheKey(provider));
          }}
          onGatewaySaved={() => {
            dirtyFieldsRef.current.clear();
            setDraft(null);
            setCredentials({});
            setGateway(null);
            setSelected('');
          }}
          onClose={close}
        />
      </Suspense>
    )}
  </div>;
}
