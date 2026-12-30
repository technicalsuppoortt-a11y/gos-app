import { AlertCircle, ArrowLeft, Building2, Check, Copy, CreditCard, ExternalLink, FlaskConical, Landmark, Link2, LoaderCircle, Power, Radio, RefreshCw, ShieldAlert, ShieldCheck, Users, Webhook } from 'lucide-react';
import './stripe-connect.css';
import { GatewayBrandIcon } from '../../components/payments/GatewayBrandIcon';
import React, { useEffect, useId, useRef, useState } from 'react';
import { auth, backendError, callBackend, firebaseConfig, primaryAuth, primaryFunctions } from '../../backend/firebase';
import { registerScopedCacheClearer } from '../../backend/bootCache';
import type { PaymentScope } from '../../backend/paymentMethods';
import { translateText, useUILanguage } from '../../i18n/display';
import { finishStripeReturn, storageKey, type ReturnResult } from './stripeConnectReturn';

type Mode = 'sandbox' | 'live';
type ConfirmAction = 'enable' | 'disable' | 'disconnect' | 'useAdmin' | 'detach';
type Owner = { scope: PaymentScope; ownerId: string; partnerPayoutMode?: boolean; agencyAdmin?: string };
type Status = {
  enabled: boolean; mode: Mode; ready?: Record<Mode, boolean>; count?: number; attention?: number;
  health?: { lastEvent?: string; lastAt?: string; lastError?: string; errorAt?: string };
  agency?: boolean; adminAvailable?: boolean;
  link?: { active: boolean; shared?: boolean; name: string; account: string; charges: boolean; payouts: boolean;
    requirements: string[]; legacy?: boolean; disconnecting?: boolean };
};
const app = 'https://app.upklick.net';
const endpoint = 'https://' + (import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || 'us-central1') + '-' + firebaseConfig.projectId + '.cloudfunctions.net/stripeConnectWebhook';

const STRIPE_CONNECT_SWR_PREFIX = 'gos.stripe-connect.swr.v1:';
const STRIPE_CONNECT_SWR_TTL_MS = 15 * 60 * 1000;
const stripeConnectStatusCache = new Map<string, Status>();
const inFlightStripeConnectStatus = new Map<string, Promise<Status>>();

function isMockPaymentsTransport() {
  return typeof window !== 'undefined' && typeof (window as unknown as { __publicPayments?: unknown }).__publicPayments === 'function';
}

function stripeConnectKey(scope: PaymentScope, ownerId: string) {
  return `${scope}:${ownerId}`;
}

function readStripeConnectSwr(scope: PaymentScope, ownerId: string): Status | undefined {
  if (isMockPaymentsTransport()) return undefined;
  const key = stripeConnectKey(scope, ownerId);
  const mem = stripeConnectStatusCache.get(key);
  if (mem) return mem;
  try {
    if (typeof sessionStorage === 'undefined') return undefined;
    const raw = sessionStorage.getItem(`${STRIPE_CONNECT_SWR_PREFIX}${key}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { ts?: number; data?: Status } | null;
    if (!parsed || typeof parsed.ts !== 'number' || Date.now() - parsed.ts > STRIPE_CONNECT_SWR_TTL_MS) return undefined;
    if (!parsed.data || typeof parsed.data !== 'object') return undefined;
    stripeConnectStatusCache.set(key, parsed.data);
    return parsed.data;
  } catch {
    return undefined;
  }
}

function writeStripeConnectSwr(scope: PaymentScope, ownerId: string, data: Status) {
  if (isMockPaymentsTransport()) return;
  const key = stripeConnectKey(scope, ownerId);
  stripeConnectStatusCache.set(key, data);
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.setItem(`${STRIPE_CONNECT_SWR_PREFIX}${key}`, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    // Ignore storage quota errors safely.
  }
}

function fetchStripeConnectStatus(scope: PaymentScope, ownerId: string): Promise<Status> {
  if (isMockPaymentsTransport()) {
    return callBackend<Status>('stripeConnect', { scope, ownerId, action: 'status' });
  }
  const key = stripeConnectKey(scope, ownerId);
  const existing = inFlightStripeConnectStatus.get(key);
  if (existing) return existing;
  const req = callBackend<Status>('stripeConnect', { scope, ownerId, action: 'status' })
    .then(result => {
      writeStripeConnectSwr(scope, ownerId, result);
      return result;
    })
    .finally(() => {
      if (inFlightStripeConnectStatus.get(key) === req) {
        inFlightStripeConnectStatus.delete(key);
      }
    });
  inFlightStripeConnectStatus.set(key, req);
  return req;
}

registerScopedCacheClearer(() => {
  stripeConnectStatusCache.clear();
  inFlightStripeConnectStatus.clear();
});

const STRIPE_RIBBON_SVG = (
  <svg className="sc-ribbon" viewBox="0 0 540 108" fill="none" preserveAspectRatio="none" aria-hidden="true">
    {Array.from({ length: 32 }, (_, i) => (
      <path key={i} d={`M 0 ${136 + i * 2} C 175 ${124 - i * 5}, 258 ${-90 + i * 8}, 540 ${-72 + i * 3}`} stroke="currentColor" strokeWidth=".9" />
    ))}
  </svg>
);

export const StripeConnectPanel = React.memo(function StripeConnectPanel({ scope, ownerId, agencyAdmin, partnerPayoutMode = false, onManaged }: Owner & { onManaged: (managed: boolean) => void }) {
  const ar = useUILanguage().startsWith('ar');
  const t = (en: string, arabic: string) => ar ? arabic : translateText(en);
  const platform = !partnerPayoutMode && scope === 'super_admin';
  const [info, setInfo] = useState<Status | undefined>(() => {
    if (partnerPayoutMode) return { enabled: false, mode: 'sandbox' };
    return agencyAdmin ? undefined : readStripeConnectSwr(scope, ownerId);
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<Mode>(() => {
    if (partnerPayoutMode) return 'sandbox';
    return readStripeConnectSwr(scope, ownerId)?.mode ?? 'sandbox';
  });
  const [confirmation, setConfirmation] = useState<ConfirmAction>();
  const link = info?.link;

  useEffect(() => {
    if (partnerPayoutMode) {
      onManaged(false);
      return;
    }
    const cached = !agencyAdmin && readStripeConnectSwr(scope, ownerId);
    if (cached) {
      onManaged(!platform && cached.enabled && !cached.link?.legacy);
    }
    let active = true;
    const request = agencyAdmin
      ? callBackend<Status>('stripeConnect', { scope, ownerId, action: 'status' }, undefined, primaryFunctions)
      : fetchStripeConnectStatus(scope, ownerId);
    void request.then(result => {
      if (!active) return;
      setInfo(result);
      setMode(result.mode);
      onManaged(!platform && result.enabled && !result.link?.legacy);
    }).catch(err => { if (active) setError(backendError(err)); });
    return () => { active = false; };
  }, [scope, ownerId, agencyAdmin, platform, partnerPayoutMode, onManaged]);

  async function run(action: string, enabled?: boolean) {
    if (partnerPayoutMode) {
      setInfo({ enabled: false, mode: 'sandbox' });
      setError('');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (action === 'start') {
        if (location.origin !== app) throw new Error(t('Open Payment Methods on app.upklick.net to connect.', 'افتح طرق الدفع على app.upklick.net للربط.'));
        const result = await callBackend<{ state: string; url: string }>('stripeConnect', { action, scope, ownerId }, undefined, agencyAdmin ? primaryFunctions : undefined);
        sessionStorage.setItem(storageKey, JSON.stringify({ scope, ownerId, agencyAdmin, state: result.state, back: location.href }));
        location.assign(result.url);
        return;
      }
      const result = await callBackend<Status>('stripeConnect', { scope, ownerId, action, mode, enabled }, undefined, agencyAdmin ? primaryFunctions : undefined);
      if (!agencyAdmin) writeStripeConnectSwr(scope, ownerId, result);
      setInfo(result);
      setMode(result.mode);
      onManaged(!platform && result.enabled && !result.link?.legacy);
    } catch (err) { setError(backendError(err)); }
    finally { setBusy(false); }
  }

  const ready = info?.ready?.[mode];
  const active = info?.enabled && (platform || link?.active);
  const choose = Boolean(info?.enabled && info.agency && agencyAdmin && !link?.active && !link?.shared);
  const restricted = !platform && info?.enabled && (active || link?.shared) && (!link?.charges || link.disconnecting);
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
      {STRIPE_RIBBON_SVG}
      <div className="sc-brand"><GatewayBrandIcon provider="stripe"/>
        <div><div className="sc-title"><h3>Stripe Connect</h3>
          <span role="status" className={'sc-tag ' + (restricted ? 'sc-warn' : active ? 'sc-good' : '')}>{status}</span>
        </div>
        <p>{platform ? t('Manage how merchants connect their Stripe accounts.','إدارة ربط حسابات التجار بالمنصة.')
          : link?.shared ? t('Payments go to the admin’s Stripe account.', 'المدفوعات بتروح لحساب Stripe الخاص بالأدمن.')
          : choose ? t('Choose where this agency receives payments.', 'اختار الحساب اللي هيستقبل مدفوعات الوكالة دي.')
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
      {platform && info.enabled && info.count === 0 && <p className="sc-next" role="status">
        <Link2 size={16}/>{sandbox
          ? t('Test is enabled. Open Payment Methods in a test merchant account to connect it.', 'وضع الاختبار مفعّل. افتح طرق الدفع من حساب تاجر تجريبي واربطه بـ Stripe.')
          : t('Live is enabled. Merchants can now connect their own Stripe accounts from Payment Methods.', 'الوضع الفعلي مفعّل. كل تاجر يقدر يربط حساب Stripe من طرق الدفع.')}
      </p>}
      {platform && mode === info.mode && info.health?.errorAt && <div className="sc-notice sc-warn"><AlertCircle size={18}/><div>
        {t('Last webhook error','آخر خطأ في الإشعارات')} · <bdi>{info.health.lastError}</bdi> · {date(info.health.errorAt)}
      </div></div>}
      {warning && <div className="sc-notice sc-warn"><AlertCircle size={18}/><div><strong>{warning}</strong>
        <p>{platform ? t('Configure the ' + (sandbox ? 'test' : 'live') + ' API key, OAuth client ID and webhook secret on the server, then refresh.',
          'اضبط مفتاح المنصة ومعرّف OAuth وسر توقيع الإشعارات على السيرفر لبيئة ' + (sandbox ? 'الاختبار' : 'التشغيل الفعلي') + '، ثم اضغط تحديث.')
          : !info.enabled ? t('Your platform administrator must enable Stripe Connect before you can link an account.','مسؤول المنصة لازم يفعّل Stripe Connect قبل ربط حسابك.')
          : link?.shared ? t('Check the admin’s Stripe connection or unlink this workspace to choose another account.', 'راجع ربط الأدمن أو افصل الوكالة دي عشان تختار حساب تاني.')
          : link?.disconnecting ? t('Retry disconnecting to finish.','أعد محاولة فصل الحساب لإكمال العملية.')
          : t('Review your account in Stripe and refresh the status.','راجع بياناتك في Stripe ثم حدّث الحالة.')}</p>
        </div></div>}
      {platform ? <div className="sc-urls">
        <CopyAddress label={t('OAuth redirect URL','رابط الرجوع من Stripe')} url={app + '/stripe/connect/return'} ar={ar}/>
        <CopyAddress label={t('Webhook endpoint','رابط استقبال الإشعارات')} url={endpoint} ar={ar}/>
      </div> : info.enabled && link?.active ? <>
        <div className="sc-stats">
          {metric(<Building2 size={18}/>,link.shared ? t('Admin’s Stripe account','حساب Stripe الخاص بالأدمن') : link.name,<bdi>{link.account}</bdi>)}
          {metric(<CreditCard size={18}/>,t('Payments','المدفوعات'),link.charges && !link.disconnecting ? t('Enabled','مفعّلة') : t('Paused','متوقفة'))}
          {metric(<Landmark size={18}/>,t('Payouts','التحويلات البنكية'),link.payouts ? t('Enabled','مفعّلة') : t('Pending','قيد المراجعة'))}
        </div>
        {!!link.requirements.length && <p>{t('Required by Stripe','مطلوب من Stripe')} · <bdi>{link.requirements.join(', ')}</bdi></p>}
      </> : choose ? <div className="sc-choices">
        <button type="button" disabled={busy || !info.adminAvailable} onClick={() => setConfirmation('useAdmin')}>
          <Building2 size={20}/><strong>{t('Use admin’s Stripe account','استخدام حساب Stripe الخاص بالأدمن')}</strong>
          <span>{info.adminAvailable ? t('Send payments to the admin without signing in again.', 'المدفوعات هتروح للأدمن من غير تسجيل دخول جديد.')
            : t('First connect an admin account that can accept payments.', 'اربط حساب الأدمن وفعّل استقبال المدفوعات عليه الأول.')}</span>
        </button>
        <button type="button" disabled={busy} onClick={() => void run('start')}>
          <ExternalLink size={20}/><strong>{t('Connect another Stripe account','ربط حساب Stripe منفصل')}</strong>
          <span>{t('Sign in to Stripe and select a different account for this agency.', 'سجّل الدخول على Stripe واختار حساب خاص بالوكالة دي.')}</span>
        </button>
      </div> : info.enabled && !link?.shared ? <ol className="sc-steps">
        {[t('Sign in on Stripe','سجّل الدخول على Stripe'), t('Choose your account','اختار حسابك'), t('Approve access','وافق على الربط')].map((title, index) =>
          <li key={title}><span>{index + 1}</span>{title}</li>)}
      </ol> : null}
    </>}
    {(info || error) && <div className="sc-foot">
      {info && <div className="sc-hint"><ShieldCheck size={16}/><span>{platform
        ? info.enabled ? t('Disable Connect before switching modes.','أوقف الربط قبل تغيير البيئة.')
        : sandbox ? t('Test mode applies to the entire platform.','وضع الاختبار ينطبق على المنصة بالكامل.') : t('Live mode accepts real payments.','الوضع الفعلي يستقبل مدفوعات حقيقية.')
        : sandbox && info.enabled ? t('Test payments only. No live orders or credits.','دفع تجريبي فقط من غير تفعيل طلبات أو رصيد.')
        : choose || link?.shared ? t('Orders stay in this workspace.', 'الطلبات بتفضل منفصلة في مساحة العمل دي.')
        : t('Sign in on Stripe. No API keys required.','سجّل الدخول على Stripe من غير نسخ مفاتيح.')}</span></div>}
      <div className="sc-actions">
        {refreshButton}
        {info && (platform ? <button type="button" className={'sc-btn ' + (info.enabled ? 'sc-danger' : 'sc-main')}
          disabled={busy || (!info.enabled && !ready)} onClick={() => setConfirmation(info.enabled ? 'disable' : 'enable')}>
          <Power size={15}/>{info.enabled ? t('Disable Connect','إيقاف الربط') : t('Enable Connect','تفعيل الربط')}
        </button> : info.enabled && link?.shared ?
          <button type="button" className="sc-btn sc-danger" disabled={busy} onClick={() => setConfirmation('detach')}>{t('Unlink workspace','فصل مساحة العمل')}</button>
        : info.enabled && link?.active ? <>
          <button type="button" className="sc-btn sc-danger" disabled={busy} onClick={() => setConfirmation('disconnect')}>{t('Disconnect','فصل الحساب')}</button>
          <a className="sc-btn sc-main" target="_blank" rel="noreferrer" href={'https://dashboard.stripe.com/' + link.account}>
            {t('Manage account','إدارة الحساب')}<ExternalLink size={15}/></a>
        </> : <>
          {info.enabled && link && !link.legacy && <button className="sc-btn" type="button" disabled={busy} onClick={() => void run('legacy')}>{t('Restore manual setup','استعادة الإعداد اليدوي')}</button>}
          {!choose && <button type="button" className="sc-btn sc-main" disabled={busy || !info.enabled} onClick={() => void run('start')}>
            <Link2 size={16}/>{t('Connect with Stripe','ربط حساب Stripe')}</button>}
        </>)}
      </div>
    </div>}
    {confirmation && <StripeConnectConfirmation action={confirmation} mode={mode} ar={ar}
      onCancel={() => setConfirmation(undefined)}
      onConfirm={() => {
        setConfirmation(undefined);
        if (confirmation === 'disconnect' || confirmation === 'detach' || confirmation === 'useAdmin') void run(confirmation);
        else void run('configure', confirmation === 'enable');
      }}/>}
  </section>;
});

function StripeConnectConfirmation({ action, mode, ar, onCancel, onConfirm }: {
  action: ConfirmAction; mode: Mode; ar: boolean; onCancel: () => void; onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const id = useId();
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const test = mode === 'sandbox';
  const enabling = action === 'enable' || action === 'useAdmin';
  const copy = {
    useAdmin: {
      title: t('Use the admin’s Stripe account?', 'استخدام حساب الأدمن على Stripe؟'),
      body: t('New payments from this workspace will go directly to the admin’s Stripe account. Orders stay in this workspace.', 'المدفوعات الجديدة هتروح لحساب الأدمن على Stripe. الطلبات هتفضل في مساحة العمل دي.'),
      button: t('Use admin account', 'استخدام حساب الأدمن'),
    },
    detach: {
      title: t('Unlink this workspace?', 'فصل مساحة العمل دي؟'),
      body: t('New Stripe payments will stop here. The admin and other workspaces will stay connected.', 'مدفوعات Stripe الجديدة هتتوقف هنا بس. الأدمن وباقي الوكالات هيفضلوا متصلين.'),
      button: t('Unlink workspace', 'فصل مساحة العمل'),
    },
    enable: test ? {
      title: t('Enable Stripe Connect in Test?', 'تفعيل Stripe Connect في وضع الاختبار؟'),
      body: t('Test mode applies across the platform. Test merchants can link their accounts and try payments without moving real money.', 'وضع الاختبار ينطبق على المنصة كلها. حسابات التجار التجريبية تقدر تربط Stripe وتجرّب الدفع من غير تحويل فلوس حقيقية.'),
      button: t('Enable Test', 'تفعيل الاختبار'),
    } : {
      title: t('Enable Stripe Connect in Live?', 'تفعيل Stripe Connect في الوضع الفعلي؟'),
      body: t('Merchants can connect their live accounts. Once connected and approved by Stripe, they can accept real customer payments.', 'التجار هيقدروا يربطوا حساباتهم الفعلية. بعد الربط وموافقة Stripe، يقدروا يستقبلوا مدفوعات حقيقية من العملاء.'),
      button: t('Enable Live', 'تفعيل الوضع الفعلي'),
    },
    disable: {
      title: t('Disable Stripe Connect?', 'إيقاف Stripe Connect؟'),
      body: t('Merchants using Connect will stop receiving new payments through it. Previously configured manual Stripe gateways may resume.', 'التجار اللي بيستخدموا Connect هيتوقف عندهم استقبال مدفوعات جديدة من خلاله. إعدادات Stripe اليدوية المحفوظة ممكن ترجع تشتغل.'),
      button: t('Disable Connect', 'إيقاف الربط'),
    },
    disconnect: {
      title: t('Disconnect your Stripe account?', 'فصل حساب Stripe؟'),
      body: t('New Stripe payments for this account will stop in Upklick. You can link your account again from Payment Methods.', 'استقبال مدفوعات Stripe الجديدة للحساب ده هيتوقف في Upklick. تقدر تربط حسابك تاني من طرق الدفع.'),
      button: t('Disconnect account', 'فصل الحساب'),
    },
  }[action];
  const Icon = action === 'useAdmin' ? Building2 : enabling && test ? FlaskConical : ShieldAlert;

  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    cancel.current?.focus();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  return <dialog className="sc-dialog" ref={dialog} aria-labelledby={id + '-title'} aria-describedby={id + '-body'}
    onCancel={event => { event.preventDefault(); onCancel(); }}>
    <div className="sc-dialog-body">
      <div className={'sc-dialog-icon' + (enabling && test ? '' : ' sc-dialog-icon-warning')}><Icon size={23} aria-hidden="true"/></div>
      <h2 id={id + '-title'}>{copy.title}</h2>
      <p id={id + '-body'}>{copy.body}</p>
    </div>
    <div className="sc-dialog-actions">
      <button type="button" className="sc-btn" ref={cancel} onClick={onCancel}>{t('Cancel', 'إلغاء')}</button>
      <button type="button" className={'sc-btn ' + (enabling ? 'sc-main' : 'sc-dialog-destructive')} onClick={onConfirm}>
        {copy.button}
      </button>
    </div>
  </dialog>;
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
async function finish(): Promise<ReturnResult> {
  const { search, origin, pathname } = location;
  try {
    history.replaceState(history.state, '', pathname);
    return await finishStripeReturn({ search, origin, pathname }, sessionStorage, async ({ agencyAdmin }) => {
      const session = agencyAdmin ? primaryAuth : auth;
      await session.authStateReady();
      return session.currentUser?.uid;
    }, async ({ scope, ownerId, state, agencyAdmin }, code) => {
      const result = await callBackend<Status>('stripeConnect', { action: 'finish', scope, ownerId, state, code }, undefined, agencyAdmin ? primaryFunctions : undefined);
      if (!agencyAdmin) writeStripeConnectSwr(scope, ownerId, result);
      return result;
    });
  } catch {
    return { status: 'failed', back: '/dashboard/settings/payment-methods' };
  }
}

export function StripeConnectReturn() {
  const completion = useRef<Promise<ReturnResult> | null>(null);
  const [result, setResult] = useState<ReturnResult>();
  const ar = useUILanguage().startsWith('ar');
  const t = (en: string, arabic: string) => ar ? arabic : en;

  useEffect(() => {
    let active = true;
    completion.current ??= finish();
    void completion.current.then(next => {
      if (!active) return;
      if (next.status === 'complete') location.replace(next.back);
      else setResult(next);
    });
    return () => { active = false; };
  }, []);

  const title = {
    cancelled: t('Stripe authorization was cancelled', 'لم تتم الموافقة على ربط Stripe'),
    expired: t('Connection session missing or expired', 'جلسة الربط غير موجودة أو انتهت صلاحيتها'),
    session: t('Sign back in to your original Upklick account', 'سجّل الدخول بنفس حساب Upklick اللي بدأت منه الربط'),
    assigned: t('This Stripe account is linked to another workspace', 'حساب Stripe مربوط بمساحة عمل أخرى'),
    interrupted: t('Connection interrupted', 'انقطع الاتصال أثناء تأكيد الربط'),
    unconfirmed: t('Account connection not confirmed', 'لم يتم تأكيد ربط الحساب'),
    failed: t('Stripe connection couldn’t be completed', 'ربط حساب Stripe ما اكتملش'),
    complete: '',
  };
  return <main className="sc-return" dir={ar ? 'rtl' : 'ltr'}>
    <section className="sc-return-card" aria-labelledby="stripe-return-title">
      <header className="sc-return-header">
        <span className="sc-return-brand">Upklick</span>
        <span className="sc-return-divider" aria-hidden="true"/>
        <GatewayBrandIcon provider="stripe"/>
      </header>
      <div className="sc-return-body" role={result ? 'alert' : 'status'}>
        <span className={'sc-return-icon' + (result ? ' sc-return-icon-warning' : '')} aria-hidden="true">
          {result ? <AlertCircle size={25}/> : <LoaderCircle className="sc-return-spinner" size={25}/>}
        </span>
        <h1 id="stripe-return-title">{result ? title[result.status]
          : t('Confirming your Stripe connection', 'جارٍ تأكيد ربط حساب Stripe')}</h1>
        <p>{result?.status === 'expired'
          ? t('Start again in Payment Methods and finish in the same tab within 15 minutes.', 'ابدأ من طرق الدفع وكمّل الربط في نفس التبويب خلال ١٥ دقيقة.')
          : result?.status === 'assigned'
          ? t('Choose another Stripe account or contact support.', 'اختار حساب Stripe مختلف أو تواصل مع الدعم.')
          : result?.status === 'interrupted' || result?.status === 'unconfirmed'
          ? t('Return to Payment Methods and refresh the account status before retrying.', 'ارجع لطرق الدفع وحدّث حالة الحساب قبل إعادة المحاولة.')
          : result
          ? t('Go back to Payment Methods and select Connect with Stripe to start a new attempt.', 'ارجع لطرق الدفع واضغط «ربط حساب Stripe» عشان تبدأ محاولة جديدة.')
          : t('Keep this page open. You’ll return to Upklick when Stripe confirms the connection.', 'سيب الصفحة مفتوحة. هترجع لـ Upklick تلقائيًا لما Stripe يأكّد الربط.')}</p>
      </div>
      {result && <footer className="sc-return-footer">
        <a href={result.back} className="sc-return-link">
          <ArrowLeft size={17} aria-hidden="true"/>{t('Back to Payment Methods', 'الرجوع لطرق الدفع')}
        </a>
      </footer>}
    </section>
  </main>;
}
