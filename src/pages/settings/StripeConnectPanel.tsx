import { AlertCircle, Building2, Check, Copy, CreditCard, ExternalLink, FlaskConical, Landmark, Link2, Power, Radio, RefreshCw, ShieldAlert, ShieldCheck, Users, Webhook } from 'lucide-react';
import './stripe-connect.css';
import { GatewayBrandIcon } from '../../components/payments/GatewayBrandIcon';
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

  const ready = info?.ready?.[mode];
  const active = info?.enabled && (platform || link?.active);
  const restricted = !platform && active && (!link?.charges || link.disconnecting);
  const status = !info ? (error ? t('Unavailable','غير متاح') : t('Loading','جارٍ التحميل'))
    : restricted ? t('Action needed','يحتاج متابعة')
    : active ? (platform ? t('Enabled','مفعّل') : t('Connected','متصل'))
    : platform ? t('Disabled','متوقف') : info.enabled ? t('Not connected','غير متصل') : t('Awaiting setup','بانتظار التفعيل');
  const refresh = !platform && info?.enabled && link?.active && !link.disconnecting ? 'refresh' : 'status';
  const last = info?.health?.lastAt;
  const date = (value: string) => new Date(value).toLocaleString(ar ? 'ar-EG' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' });
  const sandbox = mode === 'sandbox';
  const warning = platform && !ready ? t('Server credentials missing','بيانات السيرفر غير مكتملة')
    : !info?.enabled && !platform ? t('Waiting for the platform owner','بانتظار تفعيل صاحب المنصة')
    : restricted ? t('Payments paused','استقبال المدفوعات متوقف') : '';
  const refreshButton = <button type="button" className="sc-btn" disabled={busy} onClick={() => void run(refresh)}>
    <RefreshCw size={15} className={busy ? 'animate-spin' : ''}/>{t('Refresh','تحديث')}
  </button>;
  const metric = (icon: React.ReactNode, label: string, value: React.ReactNode) =>
    <div className="sc-metric"><span>{icon}</span><div><small>{label}</small><strong>{value}</strong></div></div>;
  return <section className="sc-panel" dir={ar ? 'rtl' : 'ltr'} aria-label="Stripe Connect" aria-busy={busy || (!info && !error)}>
    <div className="sc-top">
      <svg className="sc-ribbon" viewBox="0 0 540 108" fill="none" preserveAspectRatio="none" aria-hidden="true">
        {Array.from({length: 32}, (_, i) =>
          <path key={i} d={`M 0 ${136 + i * 2} C 175 ${124 - i * 5}, 258 ${-90 + i * 8}, 540 ${-72 + i * 3}`} stroke="currentColor" strokeWidth=".9"/>)}
      </svg>
      <div className="sc-brand"><GatewayBrandIcon provider="stripe"/>
        <div><div className="sc-title"><h3>Stripe Connect</h3>
          <span role="status" className={'sc-tag ' + (restricted ? 'sc-warn' : active ? 'sc-good' : '')}>{status}</span>
        </div>
        <p>{platform ? t('Manage how merchants connect their Stripe accounts.','إدارة ربط حسابات التجار بالمنصة.')
          : t('Receive customer payments directly in your Stripe account.','استقبل مدفوعات عملائك مباشرة على حسابك في Stripe.')}</p></div>
      </div>
      {info && (platform ? <div className="sc-switch" role="group" aria-label={t('Environment','بيئة التشغيل')}>
        {(['sandbox','live'] as const).map(m => <button key={m} type="button" aria-pressed={mode === m}
          disabled={busy || (info.enabled && mode !== m)} onClick={() => setMode(m)}>
          {m === 'sandbox' ? <FlaskConical size={15}/> : <Radio size={15}/>}
          {m === 'sandbox' ? t('Test','اختبار') : t('Live','فعلي')}
        </button>)}
      </div> : <span className="sc-mode">{sandbox ? <FlaskConical size={16}/> : <Radio size={16}/>}{sandbox ? t('Test mode','وضع الاختبار') : t('Live mode','الوضع الفعلي')}</span>)}
    </div>
    {error && <div className="sc-notice sc-warn" role="alert"><AlertCircle size={18}/><div>{error}</div></div>}
    {info && <>
      {platform && info.mode === mode && <div className="sc-stats">
        {metric(<Users size={18}/>, t('Connected accounts','الحسابات المرتبطة'), info.count)}
        {metric(<ShieldAlert size={18}/>, t('Restricted accounts','حسابات مقيّدة'), info.attention)}
        {metric(<Webhook size={18}/>, t('Last webhook','آخر إشعار'), last ? date(last) : t('No events yet','لا توجد إشعارات بعد'))}
      </div>}
      {platform && mode === info.mode && info.health?.errorAt && <div className="sc-notice sc-warn"><AlertCircle size={18}/><div>
        {t('Last webhook error','آخر خطأ في الإشعارات')} · <bdi>{info.health.lastError}</bdi> · {date(info.health.errorAt)}
      </div></div>}
      {warning && <div className="sc-notice sc-warn"><AlertCircle size={18}/><div><strong>{warning}</strong>
        <p>{platform ? t('Configure the ' + (sandbox ? 'test' : 'live') + ' API key, OAuth client ID and webhook secret on the server, then refresh.',
          'اضبط مفتاح المنصة ومعرّف OAuth وسر توقيع الإشعارات على السيرفر لبيئة ' + (sandbox ? 'الاختبار' : 'التشغيل الفعلي') + '، ثم اضغط تحديث.')
          : !info.enabled ? t('Your platform administrator must enable Stripe Connect before you can link an account.','مسؤول المنصة لازم يفعّل Stripe Connect قبل ربط حسابك.')
          : link?.disconnecting ? t('Retry disconnecting to finish.','أعد محاولة فصل الحساب لإكمال العملية.')
          : t('Review your account in Stripe and refresh the status.','راجع بياناتك في Stripe ثم حدّث الحالة.')}</p>
        </div></div>}
      {platform ? <div className="sc-urls">
        <CopyAddress label={t('OAuth redirect URL','رابط الرجوع من Stripe')} url={app + '/stripe/connect/return'} ar={ar}/>
        <CopyAddress label={t('Webhook endpoint','رابط استقبال الإشعارات')} url={endpoint} ar={ar}/>
      </div> : info.enabled && link?.active ? <>
        <div className="sc-stats">
          {metric(<Building2 size={18}/>,link.name,<bdi>{link.account}</bdi>)}
          {metric(<CreditCard size={18}/>,t('Payments','المدفوعات'),link.charges && !link.disconnecting ? t('Enabled','مفعّلة') : t('Paused','متوقفة'))}
          {metric(<Landmark size={18}/>,t('Payouts','التحويلات البنكية'),link.payouts ? t('Enabled','مفعّلة') : t('Pending','قيد المراجعة'))}
        </div>
        {!!link.requirements.length && <p>{t('Required by Stripe','مطلوب من Stripe')} · <bdi>{link.requirements.join(', ')}</bdi></p>}
      </> : info.enabled ? <ol className="sc-steps">
        {[t('Sign in on Stripe','سجّل الدخول على Stripe'), t('Choose your account','اختار حسابك'), t('Approve access','وافق على الربط')].map((title, index) =>
          <li key={title}><span>{index + 1}</span>{title}</li>)}
      </ol> : null}
    </>}
    {(info || error) && <div className="sc-foot">
      {info && <div className="sc-hint"><ShieldCheck size={16}/><span>{platform
        ? info.enabled ? t('Disable Connect before switching modes.','أوقف الربط قبل تغيير البيئة.')
        : sandbox ? t('Test mode applies to the entire platform.','وضع الاختبار ينطبق على المنصة بالكامل.') : t('Live mode accepts real payments.','الوضع الفعلي يستقبل مدفوعات حقيقية.')
        : sandbox && info.enabled ? t('Test payments only. No live orders or credits.','دفع تجريبي فقط من غير تفعيل طلبات أو رصيد.')
        : t('Sign in on Stripe. No API keys required.','سجّل الدخول على Stripe من غير نسخ مفاتيح.')}</span></div>}
      <div className="sc-actions">
        {refreshButton}
        {info && (platform ? <button type="button" className={'sc-btn ' + (info.enabled ? 'sc-danger' : 'sc-main')}
          disabled={busy || (!info.enabled && !ready)} onClick={() => void run('configure', !info.enabled)}>
          <Power size={15}/>{info.enabled ? t('Disable Connect','إيقاف الربط') : t('Enable Connect','تفعيل الربط')}
        </button> : info.enabled && link?.active ? <>
          <button type="button" className="sc-btn sc-danger" disabled={busy} onClick={() => void run('disconnect')}>{t('Disconnect','فصل الحساب')}</button>
          <a className="sc-btn sc-main" target="_blank" rel="noreferrer" href={'https://dashboard.stripe.com/' + link.account}>
            {t('Manage account','إدارة الحساب')}<ExternalLink size={15}/></a>
        </> : <>
          {info.enabled && link && !link.legacy && <button className="sc-btn" type="button" disabled={busy} onClick={() => void run('legacy')}>{t('Restore manual setup','استعادة الإعداد اليدوي')}</button>}
          <button type="button" className="sc-btn sc-main" disabled={busy || !info.enabled} onClick={() => void run('start')}>
            <Link2 size={16}/>{t('Connect with Stripe','ربط حساب Stripe')}</button>
        </>)}
      </div>
    </div>}
  </section>;
}

function CopyAddress({ label, url, ar }: { label: string; url: string; ar: boolean }) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const timer = setTimeout(() => setState('idle'), 2500);
    return () => clearTimeout(timer);
  }, [state]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setState('copied'); }
    catch { setState('manual'); }
  };
  return <div className="sc-address">
    <div>{label}<small role="status">{state === 'copied' ? (ar ? 'تم النسخ' : 'Copied') : state === 'manual' ? (ar ? 'حدّد الرابط لنسخه' : 'Select URL to copy') : ''}</small></div>
    <div><code dir="ltr">{url}</code>
      <button type="button" onClick={copy} aria-label={(ar ? 'نسخ ' : 'Copy ') + label}>{state === 'copied' ? <Check size={16}/> : <Copy size={16}/>}</button>
    </div>
  </div>;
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
