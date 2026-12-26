import { BookingSelect as DashboardSelect } from '../booking/BookingSelect';
import { useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  BookOpen, Check, CheckCircle2, ChevronDown, ChevronUp, Copy,
  Eye, EyeOff, Loader2, Plug,
} from 'lucide-react';
import type { GatewayConfiguration, PaymentMethod, PaymentScope } from '../../backend/paymentMethods';
import { stripeWebhookUrl, syncStripePublicConfig, testStripeConnection } from '../../backend/stripeService';
import { paymobWebhookUrl, syncPaymobPublicConfig, testPaymobConnection } from '../../backend/paymobService';
import { gatewayFields, paytabsRegions, type GatewayProvider } from '../../../functions/payment-gateway-model.js';
import { translateText as t, useUILanguage } from '../../i18n/display';
import { Field, Modal, Toggle } from './kit';
import { showToast } from '../../utils/toast';

interface GatewayGuideInfo {
  title: string;
  url: string;
  urlText: string;
  steps: { en: string; ar: string }[];
}

const gatewayGuides: Record<string, GatewayGuideInfo> = {
  stripe: {
    title: 'Stripe API Setup Guide',
    url: 'https://dashboard.stripe.com/apikeys',
    urlText: 'Open Stripe Dashboard ↗',
    steps: [
      {
        en: 'Log in to your Stripe Dashboard and navigate to Developers > API keys.',
        ar: 'سجّل الدخول إلى لوحة Stripe ثم انتقل إلى Developers > API keys.',
      },
      {
        en: 'Copy your Publishable Key (pk_live_... / pk_test_...) and reveal & copy your Secret Key (sk_live_... / sk_test_...).',
        ar: 'انسخ المفتاح العام Publishable Key واكشف وانسخ المفتاح السري Secret Key.',
      },
      {
        en: 'To get the Webhook Secret (optional), go to Developers > Webhooks, add the Webhook endpoint shown below for the "checkout.session.completed" event, and copy the Signing Secret (whsec_...).',
        ar: 'للحصول على Webhook Secret (اختياري)، توجه إلى Developers > Webhooks، أضف رابط الويب هوك الموضح بالأسفل لحدث checkout.session.completed وانسخ Signing Secret.',
      },
      {
        en: 'Optional: add static Payment Links (https://buy.stripe.com/...) used as a fallback if a Checkout Session cannot be created.',
        ar: 'اختياري: أضف روابط دفع ثابتة (https://buy.stripe.com/...) تُستخدم كبديل إذا تعذر إنشاء جلسة الدفع.',
      },
      {
        en: 'For production: disable Test Mode in Stripe, select Live mode here and use pk_live_ / sk_live_ keys, then click "Test Connection".',
        ar: 'للتشغيل الفعلي: أوقف وضع الاختبار في Stripe واختر وضع Live هنا واستخدم مفاتيح pk_live_ / sk_live_ ثم اضغط "اختبار الاتصال".',
      },
    ],
  },
  paddle: {
    title: 'Paddle API Setup Guide',
    url: 'https://vendors.paddle.com/authentication-v2',
    urlText: 'Open Paddle Dashboard ↗',
    steps: [
      {
        en: 'Log in to Paddle Vendor Portal and open Developer Tools > Authentication.',
        ar: 'سجل الدخول إلى Paddle Vendor Portal وافتح Developer Tools > Authentication.',
      },
      {
        en: 'Generate or copy your Client-side Token and your private API Key.',
        ar: 'قم بتوليد أو نسخ Client-side Token والمفتاح السري API Key.',
      },
      {
        en: 'Go to Developer Tools > Notifications to configure webhooks and copy your Webhook Secret.',
        ar: 'انتقل إلى Notifications لتهيئة الويب هوك ونسخ الـ Webhook Secret.',
      },
    ],
  },
  paymob: {
    title: 'Paymob API Setup Guide',
    url: 'https://accept.paymob.com/portal2/en/settings',
    urlText: 'Open Paymob Dashboard ↗',
    steps: [
      {
        en: 'Log in to Paymob Portal and navigate to Settings > Account Info to copy your Public Key (egy_pk_...) and Secret Key (egy_sk_...).',
        ar: 'سجّل الدخول إلى لوحة Paymob وانتقل إلى Settings > Account Info لنسخ المفتاح العام Public Key والمفتاح السري Secret Key.',
      },
      {
        en: 'Open Developers > Payment Integrations and choose an Online Card (3DS / MIGS) or Mobile Wallet integration — do NOT use TAP ON PHONE / POS. Enter its numeric ID.',
        ar: 'افتح Developers > Payment Integrations واختر تكامل الدفع أونلاين Online Card (3DS / MIGS) أو المحافظ الإلكترونية Mobile Wallet — ولا تستخدم TAP ON PHONE / POS. أدخل الرقم التعريفي (Integration ID) الخاص به.',
      },
      {
        en: 'Paste the Webhook URL shown below into the Webhook URL (Transaction Processed Callback) field only — do NOT put it in Redirect URL (customers return automatically). Copy your HMAC Secret from Settings > Account Info.',
        ar: 'ضع رابط الـ Webhook الموضح بالأسفل في خانة Webhook URL (Transaction Processed Callback) فقط — لا تضعه في Redirect URL (يتم إرجاع العميل لصفحة المنتج تلقائياً). وانسخ مفتاح HMAC Secret من Settings > Account Info.',
      },
      {
        en: 'Select Sandbox for test keys or Live for production keys, then click "Test Connection" to verify.',
        ar: 'اختر وضع الاختبار Sandbox لمفاتيح التجربة أو Live للتشغيل الفعلي، ثم اضغط "اختبار الاتصال" للتحقق.',
      },
    ],
  },
  fawry: {
    title: 'Fawry Merchant Setup Guide',
    url: 'https://www.fawry.com',
    urlText: 'Open Fawry Portal ↗',
    steps: [
      {
        en: 'Log in to your Fawry Merchant account or refer to your merchant onboarding documentation.',
        ar: 'سجل الدخول إلى حساب تاجر فوري أو ارجع إلى مستندات التفعيل الخاصة بك.',
      },
      {
        en: 'Enter your assigned Merchant Code.',
        ar: 'أدخل كود التاجر Merchant Code المخصص لحسابك.',
      },
      {
        en: 'Copy and paste your assigned Secure Key used to generate digital signatures.',
        ar: 'انسخ وأدخل المفتاح الآمن Secure Key المستخدم في توقيع المعاملات.',
      },
    ],
  },
  kashier: {
    title: 'Kashier API Setup Guide',
    url: 'https://merchant.kashier.io',
    urlText: 'Open Kashier Portal ↗',
    steps: [
      {
        en: 'Log in to your Kashier Merchant dashboard and navigate to Integration Settings.',
        ar: 'سجل الدخول إلى لوحة كاشير وافتح إعدادات الربط Integration Settings.',
      },
      {
        en: 'Copy your Merchant ID, Payment API Key, and Secret API Key.',
        ar: 'انسخ معرف التاجر Merchant ID ومفتاح الدفع ومفتاح الأمان السري.',
      },
    ],
  },
  paypal: {
    title: 'PayPal API Setup Guide',
    url: 'https://developer.paypal.com/dashboard/applications',
    urlText: 'Open PayPal Developer ↗',
    steps: [
      {
        en: 'Log in to PayPal Developer Dashboard and select Apps & Credentials.',
        ar: 'سجل الدخول إلى PayPal Developer وافتح Apps & Credentials.',
      },
      {
        en: 'Copy your Client ID and click "Show" to reveal and copy your Client Secret.',
        ar: 'انسخ Client ID ثم اضغط Show لكشف ونسخ Client Secret.',
      },
    ],
  },
  paytabs: {
    title: 'PayTabs API Setup Guide',
    url: 'https://merchant.paytabs.com',
    urlText: 'Open PayTabs Portal ↗',
    steps: [
      {
        en: 'Log in to your PayTabs Merchant Dashboard and open Developers > Key Management.',
        ar: 'سجل الدخول إلى PayTabs وافتح Developers > Key Management.',
      },
      {
        en: 'Select your operational Region, Profile ID, and copy your Server Key.',
        ar: 'حدد المنطقة ومعرف الملف Profile ID وانسخ المفتاح Server Key.',
      },
    ],
  },
};

function GatewaySetupGuide({ provider }: { provider: string }) {
  const guide = gatewayGuides[provider];
  const [expanded, setExpanded] = useState(true);
  const ar = useUILanguage().startsWith('ar');

  if (!guide) return null;

  return (
    <div className="st-guide-box">
      <div className="st-guide-head" onClick={() => setExpanded(v => !v)}>
        <div className="st-guide-title">
          <BookOpen size={15} className="st-guide-icon" />
          <span>{ar ? `دليل إعداد ربط ${guide.title.split(' ')[0]}` : t(guide.title)}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <a
            href={guide.url}
            target="_blank"
            rel="noopener noreferrer"
            className="st-guide-link"
            onClick={e => e.stopPropagation()}
          >
            <span>{ar ? 'فتح لوحة التحكم ↗' : t(guide.urlText)}</span>
          </a>
          <button type="button" className="st-icon-button" style={{ width: 22, height: 22 }} aria-label={t('Toggle Guide')}>
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {expanded && (
        <ol className="st-guide-steps">
          {guide.steps.map((step, idx) => (
            <li key={idx} className="st-guide-step">
              <span className="st-guide-number">{idx + 1}</span>
              <p>{ar ? step.ar : t(step.en)}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// Display actionable messages without exposing provider responses, keys or HTTP codes.
function stripeConnectionMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  const code = String((error as { code?: string } | null)?.code ?? '');
  if (/save your stripe secret|secret key.*required|enter.*secret key/i.test(message)) {
    return 'Enter your Stripe Secret Key in the Secret Key field, then select Test Connection.';
  }
  if (/keys belong to stripe|key.*mode|mode.*key/i.test(message)) {
    return 'The Stripe key does not match the selected mode. Use a Test key for Sandbox or a Live key for Live mode.';
  }
  if (/invalid api key|api key.*(invalid|expired|revoked)|invalid.*secret|credentials|authentication/i.test(message)) {
    return 'Stripe rejected the Secret Key. Copy a valid Secret Key from your Stripe dashboard and try again.';
  }
  if (/network|failed to fetch|timeout|timed out|unavailable|deadline-exceeded/i.test(`${code} ${message}`)) {
    return 'Could not reach Stripe. Check your internet connection and try again.';
  }
  if (/unauthenticated|sign in|signed in/i.test(`${code} ${message}`)) {
    return 'Your session has expired. Sign in again, then retry the Stripe connection.';
  }
  if (/permission-denied|permission to test|not authorized/i.test(`${code} ${message}`)) {
    return 'You do not have permission to test this Stripe account. Contact your workspace administrator.';
  }
  if (/rate.limit|too many|resource-exhausted|\[429\]/i.test(`${code} ${message}`)) {
    return 'Too many connection attempts. Wait a moment, then try again.';
  }
  return 'Could not verify the Stripe connection. Check the Secret Key and selected mode, then try again.';
}

export interface PaymentMethodConfigModalProps {
  draft: PaymentMethod;
  setDraft: Dispatch<SetStateAction<PaymentMethod | null>>;
  methods: PaymentMethod[];
  isAffiliatePayout: boolean;
  scope: PaymentScope;
  tenantId: string;
  userId?: string;
  gatewayProvider: GatewayProvider | null;
  gateway: GatewayConfiguration | null;
  gatewayLoading: boolean;
  credentials: Record<string, string>;
  setCredentials: Dispatch<SetStateAction<Record<string, string>>>;
  dirtyFieldsRef: MutableRefObject<Set<string>>;
  busy: boolean;
  setBusy: Dispatch<SetStateAction<boolean>>;
  failure: string;
  setFailure: Dispatch<SetStateAction<string>>;
  onConfigureProvider: (id: string) => void;
  onPersistManual: (next: PaymentMethod[]) => Promise<void>;
  onSaveGateway: (
    provider: GatewayProvider,
    label: string,
    enabled: boolean,
    configuration: Record<string, string>,
    gatewayRevision: number,
  ) => Promise<unknown>;
  onSetGatewayStatus?: (provider: string, status: PaymentMethod['status']) => Promise<void>;
  onInvalidateGatewayCache: (provider: GatewayProvider) => void;
  onGatewaySaved: () => void;
  onClose: () => void;
}

export function PaymentMethodConfigModal({
  draft,
  setDraft,
  methods,
  isAffiliatePayout,
  scope,
  tenantId,
  userId,
  gatewayProvider,
  gateway,
  gatewayLoading,
  credentials,
  setCredentials,
  dirtyFieldsRef,
  busy,
  setBusy,
  failure,
  setFailure,
  onConfigureProvider,
  onPersistManual,
  onSaveGateway,
  onSetGatewayStatus,
  onInvalidateGatewayCache,
  onGatewaySaved,
  onClose,
}: PaymentMethodConfigModalProps) {
  const ar = useUILanguage().startsWith('ar');
  const [visibleSecrets, setVisibleSecrets] = useState<Record<string, boolean>>({});
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [webhookCopied, setWebhookCopied] = useState(false);

  const identityChanged =
    !!gatewayProvider &&
    !!gateway &&
    (credentials.mode !== gateway.mode ||
      (gatewayProvider === 'paytabs' && credentials.region !== gateway.region) ||
      gatewayFields[gatewayProvider].some(
        field =>
          !field.secret &&
          !field.link &&
          (credentials[field.key]?.trim() ?? '') !== (gateway.fields[field.key] ?? ''),
      ));

  const webhookUrl = stripeWebhookUrl(scope, tenantId);
  const paymobCallbackUrl = paymobWebhookUrl(scope, tenantId);

  function gatewayFieldPlaceholder(provider: GatewayProvider, key: string, link?: boolean) {
    if (link) return 'https://buy.stripe.com/...';
    if (provider === 'paymob') {
      if (key === 'publicKey') return credentials.mode === 'live' ? 'egy_pk_live_...' : 'egy_pk_test_...';
      if (key === 'cardIntegrationId') return '4512345';
      if (key === 'walletIntegrationId') return '4512346';
      if (key === 'integrationIds') return '4512345, 4512346';
      if (key === 'iframeId') return '845120';
    }
    return undefined;
  }

  async function runStripeTest(configuration: Record<string, string>) {
    const result = await testStripeConnection({ scope, tenantId, configuration });
    return result.ok;
  }

  async function testStripe() {
    if (!draft || gatewayProvider !== 'stripe' || testing || gatewayLoading) return;
    const secretKey = credentials.secretKey?.trim() ?? '';
    if (!secretKey && (!gateway?.configuredSecrets.secretKey || identityChanged)) {
      setTestResult({ ok: false, message: 'Enter your Stripe Secret Key in the Secret Key field, then select Test Connection.' });
      return;
    }
    if (secretKey && !/^(sk|rk)_(test|live)_[A-Za-z0-9]+$/.test(secretKey)) {
      setTestResult({ ok: false, message: 'The Secret Key format is invalid. Copy the complete Secret Key from your Stripe dashboard and try again.' });
      return;
    }
    if (secretKey && !secretKey.startsWith(`${secretKey.startsWith('rk_') ? 'rk' : 'sk'}_${credentials.mode === 'live' ? 'live' : 'test'}_`)) {
      setTestResult({ ok: false, message: 'The Stripe key does not match the selected mode. Use a Test key for Sandbox or a Live key for Live mode.' });
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      await runStripeTest({ mode: credentials.mode, secretKey: credentials.secretKey ?? '' });
      setTestResult({ ok: true, message: 'Stripe credentials verified successfully.' });
    } catch (error) {
      setTestResult({ ok: false, message: stripeConnectionMessage(error) });
    } finally {
      setTesting(false);
    }
  }

  async function runPaymobTest(configuration: Record<string, string>) {
    const result = await testPaymobConnection({ scope, tenantId, configuration });
    return result.ok;
  }

  async function testPaymob() {
    if (!draft || gatewayProvider !== 'paymob' || testing) return;
    setTesting(true);
    setTestResult(null);
    try {
      await runPaymobTest(credentials);
      setTestResult({ ok: true, message: 'Paymob credentials verified successfully.' });
    } catch (error) {
      setTestResult({ ok: false, message: error instanceof Error ? error.message : 'Paymob did not confirm these credentials.' });
    } finally {
      setTesting(false);
    }
  }

  async function persistGateway() {
    if (!draft || !gatewayProvider || !gateway || busy) return;
    setBusy(true);
    setFailure('');
    try {
      await onSaveGateway(gatewayProvider, draft.account, draft.enabled, credentials, gateway.gatewayRevision);
      onInvalidateGatewayCache(gatewayProvider);
      if (gatewayProvider === 'stripe') {
        await syncStripePublicConfig(scope, tenantId, {
          enabled: draft.enabled,
          publishableKey: credentials.publishableKey?.trim() ?? '',
          paymentLink: credentials.paymentLink?.trim() ?? '',
          paymentLinkAnnual: credentials.paymentLinkAnnual?.trim() ?? '',
          mode: credentials.mode === 'live' ? 'live' : 'sandbox',
        }, userId).catch(() => undefined);
        let verified: boolean | null = null;
        try { verified = await runStripeTest({ mode: credentials.mode, secretKey: credentials.secretKey ?? '' }); }
        catch (testError) {
          const rejectedByStripe = /(failed-precondition|permission-denied)$/.test(String((testError as { code?: string })?.code ?? ''));
          verified = rejectedByStripe || credentials.secretKey?.trim() || identityChanged ? false : null;
        }
        if (verified !== null) await onSetGatewayStatus?.('stripe', verified ? 'Connected' : 'Configured')?.catch(() => undefined);
        if (verified === false) showToast.error(t('Stripe settings saved, but the connection could not be verified. Check your keys and mode.'));
      }
      if (gatewayProvider === 'paymob') {
        await syncPaymobPublicConfig(scope, tenantId, {
          enabled: draft.enabled,
          publicKey: credentials.publicKey?.trim() ?? '',
          hasCard: /^\d+$/.test(credentials.cardIntegrationId?.trim() ?? ''),
          hasWallet: /^\d+$/.test(credentials.walletIntegrationId?.trim() ?? ''),
          mode: credentials.mode === 'live' ? 'live' : 'sandbox',
        }, userId).catch(() => undefined);
        let verified: boolean | null = null;
        try { verified = await runPaymobTest(credentials); }
        catch (testError) {
          const rejectedByPaymob = /(failed-precondition|permission-denied)$/.test(String((testError as { code?: string })?.code ?? ''));
          verified = rejectedByPaymob ? false : null;
        }
        if (verified !== null) await onSetGatewayStatus?.('paymob', verified ? 'Connected' : 'Configured')?.catch(() => undefined);
        if (verified === false) showToast.error(t('Paymob settings saved, but the connection could not be verified. Check your keys, mode and integration IDs.'));
      }
      setTestResult(null);
      onGatewaySaved();
      showToast.success('Payment methods saved');
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'Could not save payment methods.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={t(`Configure ${draft.name}`)}
      close={() => { if (!busy && !testing) onClose(); }}
      disableBackdropClose={busy || testing}
      disableEscapeClose={busy || testing}
    >
      <form
        autoComplete="off"
        onSubmit={event => {
          event.preventDefault();
          if (!isAffiliatePayout && draft.type === 'gateway') void persistGateway();
          else void onPersistManual([...methods.filter(method => method.id !== draft.id), draft]);
        }}
      >
        <fieldset disabled={busy}>
          {['fawry', 'kashier'].includes(draft.provider) && (
            <Field label={t('Provider')}>
              <DashboardSelect aria-label={t('Provider')} value={draft.provider} onChange={event => onConfigureProvider(event.target.value)}>
                <option value="fawry">{t('Fawry')}</option>
                <option value="kashier">{t('Kashier')}</option>
              </DashboardSelect>
            </Field>
          )}
          {draft.type === 'manual' || isAffiliatePayout ? (
            <>
              {draft.provider === 'bank' ? (
                <>
                  <Field label={t('Bank name')}>
                    <input required maxLength={120} pattern={'.*\\S.*'} value={draft.bankName ?? ''} onChange={event => setDraft({ ...draft, bankName: event.target.value })} />
                  </Field>
                  <Field label={t('Account holder name')}>
                    <input required maxLength={120} pattern={'.*\\S.*'} value={draft.accountHolder ?? ''} onChange={event => setDraft({ ...draft, accountHolder: event.target.value })} />
                  </Field>
                  <Field label={t('IBAN')}>
                    <input required dir="ltr" autoCapitalize="characters" spellCheck={false} maxLength={50} value={draft.iban ?? ''} onChange={event => setDraft({ ...draft, iban: event.target.value, account: event.target.value.replace(/\s/g, '').toUpperCase() })} />
                  </Field>
                </>
              ) : (
                <Field label={t('Transfer account / wallet number')}>
                  <input required maxLength={150} value={draft.account} onChange={event => setDraft({ ...draft, account: event.target.value })} />
                </Field>
              )}
              <Field label={t(isAffiliatePayout ? 'Payout instructions (optional)' : 'Customer instructions')}>
                <textarea maxLength={500} value={draft.instructions} onChange={event => setDraft({ ...draft, instructions: event.target.value })} />
              </Field>
            </>
          ) : (
            <>
              <Field label={t('Account label')}>
                <input required maxLength={150} value={draft.account} onChange={event => setDraft({ ...draft, account: event.target.value })} />
              </Field>
              {gatewayProvider && <GatewaySetupGuide provider={gatewayProvider} />}
              {(gatewayProvider === 'stripe' || gatewayProvider === 'paymob') && (
                <Field label={gatewayProvider === 'paymob' ? (ar ? 'رابط الـ Webhook (Transaction Processed Callback فقط)' : 'Webhook URL (Transaction Processed Callback only)') : t('Webhook endpoint (checkout.session.completed)')}>
                  <div className="st-password-wrap">
                    <input type="text" readOnly spellCheck={false} value={gatewayProvider === 'paymob' ? paymobCallbackUrl : webhookUrl} onFocus={event => event.currentTarget.select()} />
                    <button
                      type="button"
                      className="st-password-toggle"
                      aria-label={t(webhookCopied ? 'Copied' : 'Copy webhook URL')}
                      title={t(webhookCopied ? 'Copied' : 'Copy webhook URL')}
                      onClick={() => {
                        void navigator.clipboard?.writeText(gatewayProvider === 'paymob' ? paymobCallbackUrl : webhookUrl).then(() => {
                          setWebhookCopied(true);
                          showToast.success(t('Webhook URL copied'));
                          window.setTimeout(() => setWebhookCopied(false), 1800);
                        });
                      }}
                    >
                      {webhookCopied ? <Check size={15} /> : <Copy size={15} />}
                    </button>
                  </div>
                  {gatewayProvider === 'paymob' && (
                    <small className="st-note" style={{ display: 'block', marginTop: 6 }}>
                      {ar
                        ? 'ضع هذا الرابط في خانة Webhook URL (Processed Callback) فقط في لوحة Paymob. لا تضعه في Redirect URL — يتم إرجاع العميل لصفحة المنتج تلقائياً.'
                        : 'Paste this in Paymob Dashboard → Webhook URL (Processed Callback) only. Do not put it in Redirect URL — customers are redirected back to your product page automatically.'}
                    </small>
                  )}
                </Field>
              )}
              {gatewayLoading && (
                <p className="st-note" role="status" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Loader2 size={13} className="animate-spin" />
                  {t('Syncing saved gateway keys…')}
                </p>
              )}
              {gateway && gatewayProvider && (
                <>
                  <Field label={t('Mode')}>
                    <DashboardSelect
                      aria-label={t('Mode')}
                      value={credentials.mode}
                      onChange={event => {
                        dirtyFieldsRef.current.add('mode');
                        setCredentials({ ...credentials, mode: event.target.value });
                      }}
                    >
                      <option value="sandbox">{t('Sandbox')}</option>
                      <option value="live">{t('Live')}</option>
                    </DashboardSelect>
                  </Field>
                  {gatewayProvider === 'paytabs' && (
                    <Field label={t('PayTabs region')}>
                      <DashboardSelect
                        aria-label={t('PayTabs region')}
                        value={credentials.region}
                        onChange={event => {
                          dirtyFieldsRef.current.add('region');
                          setCredentials({ ...credentials, region: event.target.value });
                        }}
                      >
                        {paytabsRegions.map(region => (
                          <option key={region} value={region}>
                            {t(({ SAU: 'Saudi Arabia', ARE: 'United Arab Emirates', EGY: 'Egypt', OMN: 'Oman', JOR: 'Jordan', IRQ: 'Iraq', KWT: 'Kuwait', GLOBAL: 'Global' })[region] ?? region)}
                          </option>
                        ))}
                      </DashboardSelect>
                    </Field>
                  )}
                  {gatewayFields[gatewayProvider].map(field => (
                    <Field key={`${gatewayProvider}-${field.key}`} label={t(field.optional ? `${field.label} (optional)` : field.label)}>
                      {field.secret ? (
                        <div className="st-password-wrap">
                          <input
                            type={visibleSecrets[field.key] ? 'text' : 'password'}
                            autoComplete="new-password"
                            spellCheck={false}
                            required={!field.optional && (!gateway.configuredSecrets[field.key] || identityChanged)}
                            maxLength={4096}
                            value={credentials[field.key] ?? ''}
                            placeholder={field.secret && gateway.configuredSecrets[field.key] && !identityChanged ? t('Saved securely — leave blank to keep') : ''}
                            onChange={event => {
                              dirtyFieldsRef.current.add(field.key);
                              setCredentials({ ...credentials, [field.key]: event.target.value });
                            }}
                          />
                          <button
                            type="button"
                            className="st-password-toggle"
                            aria-label={visibleSecrets[field.key] ? t('Hide sensitive key') : t('Show sensitive key')}
                            title={visibleSecrets[field.key] ? t('Hide sensitive key') : t('Show sensitive key')}
                            onClick={() => setVisibleSecrets(prev => ({ ...prev, [field.key]: !prev[field.key] }))}
                          >
                            {visibleSecrets[field.key] ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                      ) : (
                        <input
                          type={field.link ? 'url' : 'text'}
                          autoComplete="off"
                          spellCheck={false}
                          required={!field.optional}
                          maxLength={4096}
                          placeholder={gatewayFieldPlaceholder(gatewayProvider, field.key, field.link)}
                          value={credentials[field.key] ?? ''}
                          onChange={event => {
                            dirtyFieldsRef.current.add(field.key);
                            setCredentials({ ...credentials, [field.key]: event.target.value });
                          }}
                        />
                      )}
                    </Field>
                  ))}
                  {(gatewayProvider === 'stripe' || gatewayProvider === 'paymob') && (
                    <div className="st-preference">
                      <span>{t(gatewayProvider === 'paymob' ? 'Verify these Paymob credentials before enabling checkout.' : 'Verify these Stripe keys before enabling checkout.')}</span>
                      <button
                        type="button"
                        className="st-secondary small"
                        disabled={testing || busy || gatewayLoading}
                        onClick={() => void (gatewayProvider === 'paymob' ? testPaymob() : testStripe())}
                      >
                        {testing ? <Loader2 size={13} className="animate-spin" /> : <Plug size={13} />}
                        {t(testing ? 'Testing…' : 'Test Connection')}
                      </button>
                    </div>
                  )}
                  {testResult &&
                    (testResult.ok ? (
                      <p className="st-success" role="status">
                        <CheckCircle2 size={15} />
                        {t(testResult.message)}
                      </p>
                    ) : (
                      <p className="st-error" role="alert">
                        {t(testResult.message)}
                      </p>
                    ))}
                  <p className="st-note">
                    {t('Secrets are stored privately and never shown again. Changing the account, mode or region requires new secrets. Checkout is enabled after the provider connection is verified.')}
                  </p>
                </>
              )}
            </>
          )}
          <div className="st-preference">
            <span>{t('Enable payment method')}</span>
            <Toggle label="Enable payment method" checked={draft.enabled} onChange={enabled => setDraft({ ...draft, enabled })} />
          </div>
          {failure && <p role="alert" className="st-error">{failure}</p>}
          <div className="st-modal-actions">
            <button type="button" className="st-secondary" disabled={busy} onClick={onClose}>{t('Cancel')}</button>
            <button className="st-primary" disabled={busy || (!isAffiliatePayout && draft.type === 'gateway' && !gateway)}>{t(busy ? 'Saving…' : 'Save Changes')}</button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
