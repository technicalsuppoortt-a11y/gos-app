import { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { CreditCard, ShieldCheck } from 'lucide-react';
import { store, type RootState } from '../../store';
import { auth, backendError, storage, callBackend } from '../../backend/firebase';
import { isDemoAccount } from '../../backend/demoContext';
import { usePaymentMethods } from '../../backend/paymentMethods';
import { templateOrders, useTemplateOrders, type TemplateAccess } from '../../backend/templateOrders';
import { templatePrice, type TemplatePricing } from '../../backend/templatePricing';
import { useHubCopy } from './hub-copy';
import { LiveDialog } from './AdminLiveUI';
import { AssetSelect } from '../AssetControls';
import './admin-live.css';
import { TemplatePriceBadge } from './TemplatePriceControls';
import { showToast } from '../../utils/toast';

type Purchasable = TemplatePricing & { id: string; name: string; previewSource?: string };
const verificationRequests = new Map<string, Promise<{ success: boolean }>>();
function currentPurchaseIdentity() { const auth = store.getState().auth; return `${auth.user?.id}:${auth.tenant?.id}:${auth.impersonation?.user?.id || ''}`; }
export function useTemplatePurchase() {
  const c = useHubCopy();
  const identity = useSelector((s: RootState) => `${s.auth.user?.id}:${s.auth.tenant?.id}:${s.auth.impersonation?.user?.id || ''}`);
  const [pending, setPending] = useState<{ template: Purchasable; access: TemplateAccess; install: () => unknown } | null>(null);
  const lock = useRef(false);
  useEffect(() => { setPending(null); }, [identity]);
  useEffect(() => {
    const url = new URL(window.location.href), sessionId = url.searchParams.get('session_id');
    if (url.searchParams.get('templateCheckout') !== '1' || !sessionId) return;
    const key = `${identity}:${sessionId}`;
    let request = verificationRequests.get(key);
    if (!request) {
      request = callBackend<{ success: boolean }>(sessionId.startsWith('pmob_') ? 'paymobGateway' : 'stripeGateway', { operation: 'verifySession', sessionId, callbackParams: Object.fromEntries(url.searchParams) });
      verificationRequests.set(key, request);
      void request.catch(() => verificationRequests.delete(key));
    }
    let active = true;
    void request.then(result => {
      if (!active || !result.success) return;
      showToast.success(c('approved'));
      for (const key of ['templateCheckout', 'templatePayment', 'session_id', 'payment', 'provider']) url.searchParams.delete(key);
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    }).catch(cause => { if (active) showToast.error(backendError(cause)); });
    return () => { active = false; };
  }, [identity, c]);
  async function choose(template: Purchasable, install: () => unknown) {
    if (lock.current) return;
    lock.current = true;
    const initialIdentity = identity;
    try {
      if (template.previewSource === 'business_asset' || isDemoAccount && !templatePrice(template)) { await install(); return; }
      const source = template.previewSource || 'catalog';
      const access = await templateOrders('access', { templateId: template.id, source });
      if (initialIdentity !== currentPurchaseIdentity()) return;
      if (!access.unlocked) { setPending({ template, access, install }); return; }
      const installed = await install();
      if (installed === false) return;
      void templateOrders('use', { templateId: template.id, source, requestId: crypto.randomUUID() }).catch(() => {});
    } catch (cause) { showToast.error(backendError(cause)); }
    finally { lock.current = false; }
  }
  const checkout = pending ? <TemplateCheckout template={pending.template} access={pending.access} close={() => setPending(null)} onUnlocked={() => { const value = pending; setPending(null); void choose(value.template, value.install); }}/> : null;
  return { choose, checkout };
}

function TemplateCheckout({ template, access, close, onUnlocked }: { template: Purchasable; access: TemplateAccess; close: () => void; onUnlocked: () => void }) {
  const c = useHubCopy(), { orders, error: orderError } = useTemplateOrders();
  const order = orders.find(order => order.id === access.orderId);
  const scope = access.providerId === 'platform' ? 'super_admin' : 'admin';
  const { methods, loading } = usePaymentMethods({ scope, targetId: access.providerId });
  const available = methods.filter(method => method.enabled && (method.type === 'manual' || ['stripe', 'paymob'].includes(method.provider)));
  const [methodId, setMethodId] = useState(''), [reference, setReference] = useState(''), [receipt, setReceipt] = useState<File>();
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [submitted, setSubmitted] = useState(access.status === 'pending');
  const method = available.find(method => method.id === methodId) || available[0];
  const lock = useRef(false);
  const pending = order?.status === 'pending' || submitted && !order;
  const gatewayPending = pending && (order?.paymentType || access.paymentType) === 'gateway';
  const gateway = gatewayPending || method?.type === 'gateway';
  const approved = order?.status === 'approved';
  async function purchase() {
    if (lock.current || !method || !gateway && !reference.trim()) return;
    lock.current = true; setBusy(true); setError('');
    try {
      let receiptUrl = '';
      if (receipt && !gateway) {
        if (!['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(receipt.type) || receipt.size > 5 * 1024 * 1024) throw new Error(c('receipt') + ' · PNG, JPG, WebP, PDF · 5 MB');
        const uid = auth.currentUser?.uid;
        if (!uid) throw new Error(c('checkout'));
        const target = ref(storage, `billingReceipts/${uid}/${crypto.randomUUID()}-${receipt.name.replace(/[^\w.-]/g, '_')}`);
        await uploadBytes(target, receipt); receiptUrl = await getDownloadURL(target);
      }
      const result = await templateOrders('purchase', { templateId: template.id, source: template.previewSource || 'catalog', paymentMethod: method.id, reference: reference.trim(), receiptUrl });
      if (result.unlocked) onUnlocked();
      else if (result.paymentType === 'gateway') {
        const success = new URL(window.location.href), cancel = new URL(window.location.href);
        success.searchParams.set('templateCheckout', '1');
        success.searchParams.set('templatePayment', 'success');
        cancel.searchParams.set('templatePayment', 'cancelled');
        if (result.paymentProvider === 'stripe') success.searchParams.set('session_id', '{CHECKOUT_SESSION_ID}');
        const session = await callBackend<{ url: string }>(result.paymentProvider === 'stripe' ? 'stripeGateway' : 'paymobGateway', { operation: 'createCheckout', scope, ownerId: result.providerId, kind: 'template', templateOrderId: result.orderId, templateOrderAttempt: result.attempt, requestId: `${result.orderId}_${result.attempt}`, planId: template.id, planName: template.name, amount: result.price, currency: result.currency, paymentOption: 'any', successUrl: success.href.replace('%7BCHECKOUT_SESSION_ID%7D', '{CHECKOUT_SESSION_ID}'), cancelUrl: cancel.href });
        if (!session.url || !session.url.startsWith('https://')) throw new Error(c('checkout'));
        window.location.assign(session.url);
      } else setSubmitted(true);
    } catch (cause) { setError(backendError(cause)); }
    finally { setBusy(false); lock.current = false; }
  }
  return <LiveDialog title={c('checkout')} eyebrow={c('purchase')} subtitle={template.name} close={() => !busy && close()} alert={error || orderError} footer={<>
    <button className="alm-button" disabled={busy} onClick={close}>{c('cancel')}</button>
    {approved ? <button className="alm-button primary" onClick={onUnlocked}>{c('confirm')}</button> : (!pending || gatewayPending) && <button className="alm-button primary" disabled={busy || loading || !method || !gateway && !reference.trim()} onClick={() => void purchase()}><CreditCard size={16}/>{busy ? '…' : c('purchase')}</button>}
  </>}><div className="hub-checkout">
    <div className="hub-checkout-summary"><strong>{template.name}</strong><TemplatePriceBadge value={order?.status === 'pending' ? order : access}/></div>
    <p className="hub-note"><ShieldCheck size={15}/> {c(gateway ? 'gatewayNote' : 'reviewNote')}</p>
    {order && <p role="status">{c(order.status)}{order.note && ` · ${order.note}`}</p>}
    {pending && !gatewayPending ? <p role="status">{c('pending')}</p> : !approved && <>
      {!loading && !available.length ? <p role="status">{c('noMethods')}</p> : !gatewayPending && <AssetSelect label={c('payment')} value={method?.id || ''} onChange={setMethodId} options={available.map(method => ({ value: method.id, label: method.name }))}/>}
      {method && <div className="hub-checkout-summary"><span><b>{method.name}</b><p dir="ltr">{method.account}</p><p style={{ whiteSpace: 'pre-wrap' }}>{method.instructions}</p></span></div>}
      {!gateway && <><label>{c('reference')}<input autoComplete="off" maxLength={180} value={reference} onChange={e => setReference(e.target.value)}/></label>
      <label>{c('receipt')}<input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={e => setReceipt(e.target.files?.[0])}/></label></>}
    </>}
  </div></LiveDialog>;
}
