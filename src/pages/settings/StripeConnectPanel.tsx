import { useEffect, useState } from 'react';
import { auth, backendError, callBackend, firebaseConfig } from '../../backend/firebase';
import type { PaymentScope } from '../../backend/paymentMethods';
import { useUILanguage } from '../../i18n/display';

type Mode = 'sandbox' | 'live';
type Owner = { scope: PaymentScope; ownerId: string };
type Status = {
  enabled: boolean; mode: Mode; ready?: Record<Mode, boolean>; count?: number; attention?: number;
  health?: { lastEvent?: string; lastAt?: string; lastError?: string; errorAt?: string };
  link?: { active: boolean; name: string; account: string; charges: boolean; payouts: boolean;
    requirements: string[]; legacy?: boolean; disconnecting?: boolean };
};
const storageKey = 'upklick.stripe.connect';
const app = 'https://app.upklick.net';
const endpoint = 'https://' + (import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || 'us-central1') + '-' + firebaseConfig.projectId + '.cloudfunctions.net/stripeConnectWebhook';

export function StripeConnectPanel({ scope, ownerId, onManaged }: Owner & { onManaged: (managed: boolean) => void }) {
  const ar = useUILanguage().startsWith('ar');
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const platform = scope === 'super_admin';
  const [info, setInfo] = useState<Status>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<Mode>('sandbox');
  const link = info?.link;

  useEffect(() => {
    let active = true;
    void callBackend<Status>('stripeConnect', { scope, ownerId, action: 'status' }).then(result => {
      if (!active) return;
      setInfo(result);
      setMode(result.mode);
      onManaged(!platform && result.enabled && !result.link?.legacy);
    }).catch(err => { if (active) setError(backendError(err)); });
    return () => { active = false; };
  }, [scope, ownerId, platform, onManaged]);

  async function run(action: string, enabled?: boolean) {
    if (action === 'disconnect' && !window.confirm(t('Disconnect Stripe and stop new card payments?', 'فصل Stripe وإيقاف مدفوعات البطاقات الجديدة؟'))) return;
    if (action === 'configure' && !window.confirm(enabled
      ? t('Enable Stripe Connect in ' + mode + ' for this platform?', 'تفعيل Stripe Connect للمنصة بوضع ' + mode + '؟')
      : t('Disable Connect? Saved legacy gateways may resume.', 'إيقاف Connect؟ قد تعود بوابات الدفع القديمة للعمل.'))) return;
    setBusy(true);
    setError('');
    try {
      if (action === 'start') {
        if (location.origin !== app) throw new Error(t('Open Payment Methods on app.upklick.net to connect.', 'افتح طرق الدفع على app.upklick.net للربط.'));
        const result = await callBackend<{ state: string; url: string }>('stripeConnect', { action, scope, ownerId });
        sessionStorage.setItem(storageKey, JSON.stringify({ scope, ownerId, state: result.state, back: location.href }));
        location.assign(result.url);
        return;
      }
      const result = await callBackend<Status>('stripeConnect', { scope, ownerId, action, mode, enabled });
      setInfo(result);
      setMode(result.mode);
      onManaged(!platform && result.enabled && !result.link?.legacy);
    } catch (err) { setError(backendError(err)); }
    finally { setBusy(false); }
  }

  if (!platform && !info?.enabled && !error) return null;
  const button = (action: string, label: string, primary = false) =>
    <button type="button" className={primary ? 'st-primary small' : 'st-secondary small'} disabled={busy} onClick={() => void run(action)}>{label}</button>;
  return <section className="pm-section" dir={ar ? 'rtl' : 'ltr'}>
    <h3>{platform ? 'Stripe Connect Settings' : 'Stripe Connect'} {info && <small> · {info.mode === 'live' ? 'Live' : t('Test mode', 'وضع الاختبار')}</small>}</h3>
    {error && <p className="st-error" role="alert">{error}</p>}
    {platform && info && <>
      <p className="pm-description">{info.enabled ? t('Enabled','مفعّل') : t('Disabled','متوقف')} · {t('Accounts','الحسابات')} {info.count} · {t('Payments restricted','الدفع مقيد')} {info.attention}</p>
      <label>{t('Environment','البيئة')} <select disabled={busy || info.enabled} value={mode} onChange={e => setMode(e.target.value as Mode)}>
        <option value="sandbox">Test</option><option value="live">Live</option>
      </select></label>
      <p className="st-note">{info.ready?.[mode] ? t('Server credentials configured','بيانات السيرفر مضافة') : t('Server credentials missing','بيانات السيرفر غير مكتملة')}</p>
      <p style={{ overflowWrap: 'anywhere' }}>OAuth redirect · <code>{app}/stripe/connect/return</code><br/>Webhook · <code>{endpoint}</code></p>
      <p className="st-note">{t('Last event','آخر إشعار')} · {info.health?.lastEvent || '—'} {info.health?.lastAt}</p>
      {info.health?.lastError && <p role="status">{t('Last error','آخر خطأ')} · {info.health.lastError} {info.health.errorAt}</p>}
      <button type="button" className="st-primary small" disabled={busy || (!info.enabled && !info.ready?.[mode])} onClick={() => void run('configure', !info.enabled)}>
        {info.enabled ? t('Disable Connect','إيقاف الربط') : t('Enable Connect','تفعيل الربط')}
      </button> {button('status', t('Refresh','تحديث'))}
    </>}
    {!platform && info?.enabled && <>
      <p className="pm-description">{t('Receive customer payments in your own Stripe account.','استقبل مدفوعات عملائك على حسابك في Stripe.')}</p>
      {info.mode === 'sandbox' && <p className="st-note">{t('Test payments only. No live fulfillment.','مدفوعات تجريبية فقط بدون تفعيل الطلبات الحقيقية.')}</p>}
      {link?.active ? <>
        <strong>{link.name} · {link.account}</strong>
        <p>{t('Payments','المدفوعات')} · {link.charges && !link.disconnecting ? t('Enabled','مفعّلة') : t('Paused','متوقفة')} — {t('Payouts','التحويلات البنكية')} · {link.payouts ? t('Enabled','مفعّلة') : t('Pending','قيد المراجعة')}</p>
        {!!link.requirements.length && <p>{t('Complete these details in Stripe','استكمل البيانات دي في Stripe')} · {link.requirements.join(', ')}</p>}
        <div style={{ display:'flex', gap:10, flexWrap:'wrap', alignItems:'center' }}>
          <a target="_blank" rel="noreferrer" href={'https://dashboard.stripe.com/' + link.account}>{t('Manage account','إدارة الحساب')}</a>
          {button('refresh', t('Refresh status','تحديث الحالة'))}
          {button('disconnect', t('Disconnect','فصل الحساب'))}
        </div>
      </> : <>
        {button('start', t('Connect with Stripe','ربط حساب Stripe'), true)}
        {link && !link.legacy && button('legacy', t('Restore manual setup','استعادة الإعداد اليدوي'))}
      </>}
    </>}
    {error && button('status', t('Retry','إعادة المحاولة'))}
  </section>;
}

// Reuse the same promise across React StrictMode effect replays. OAuth codes are single-use.
let completion: Promise<string> | undefined;
async function finish() {
  const params = new URLSearchParams(location.search);
  history.replaceState(null, '', location.pathname);
  const saved = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
  if (!saved?.state || params.get('state') !== saved.state || new URL(saved.back).origin !== location.origin)
    throw new Error('Invalid connection. Return to Payment Methods and start again.');
  sessionStorage.removeItem(storageKey);
  if (params.get('error') === 'access_denied') return saved.back;
  await auth.authStateReady();
  await callBackend('stripeConnect', { action: 'finish', scope: saved.scope, ownerId: saved.ownerId,
    state: saved.state, code: params.get('code') });
  return saved.back;
}
export function StripeConnectReturn() {
  const [error, setError] = useState('');
  const ar = useUILanguage().startsWith('ar');
  useEffect(() => {
    completion ||= finish();
    void completion.then(back => location.replace(back)).catch(err => setError(backendError(err)));
  }, []);
  return <main style={{ maxWidth: 560, margin: '12vh auto', padding: 24 }} dir={ar ? 'rtl' : 'ltr'}>
    <h1>Stripe Connect</h1>
    {error ? <><p role="alert">{error}</p><a href="/">{ar ? 'العودة إلى Upklick' : 'Return to Upklick'}</a></> :
      <p role="status">{ar ? 'جارٍ تأكيد الربط مع Stripe…' : 'Confirming your Stripe connection…'}</p>}
  </main>;
}
