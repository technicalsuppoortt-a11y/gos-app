import { useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { CreditCard, ShieldCheck, UploadCloud, Lock, Wallet, CheckCircle2, FileText, Trash2, Landmark } from 'lucide-react';
import { store, type RootState } from '../../store';
import { auth, backendError, storage, callBackend } from '../../backend/firebase';
import { isDemoAccount } from '../../backend/demoContext';
import { manualBrandLogos, usePaymentMethods } from '../../backend/paymentMethods';
import { BankTransferDetails } from '../../components/payments/BankTransferDetails';
import { templateOrders, templateOrderFor, useTemplateOrders, type TemplateAccess } from '../../backend/templateOrders';
import { templatePrice, type TemplatePricing } from '../../backend/templatePricing';
import { useHubCopy } from './hub-copy';
import { Modal, Spinner } from '../billing/ui';
import { useCommunicationWallet, convertMoney, WALLET_CURRENCY } from '../../backend/billing';
import { GatewayBrandIcon } from '../../components/payments/GatewayBrandIcon';
import { expandPaymobCheckoutOptions, readPaymobPublicConfig, type PaymobPublicConfig } from '../../backend/paymobService';
import './template-checkout.css';
import { TemplatePriceBadge } from './TemplatePriceControls';
import { showToast } from '../../utils/toast';

type Purchasable = TemplatePricing & { id: string; name: string; previewSource?: string };
const verificationRequests = new Map<string, Promise<{ success: boolean }>>();
function currentPurchaseIdentity() { const auth = store.getState().auth; return `${auth.user?.id}:${auth.tenant?.id}:${auth.impersonation?.user?.id || ''}`; }
export function useTemplatePurchase() {
  const c = useHubCopy();
  const { orders } = useTemplateOrders();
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
  return { choose, checkout, orderFor: (template: Purchasable) => templateOrderFor(orders, template) };
}

function TemplateCheckout({ template, access, close, onUnlocked }: { template: Purchasable; access: TemplateAccess; close: () => void; onUnlocked: () => void }) {
  const c = useHubCopy(), { orders, error: orderError } = useTemplateOrders();
  const order = orders.find(order => order.id === access.orderId);
  const scope = access.providerId === 'platform' ? 'super_admin' : 'admin';
  const { methods, loading } = usePaymentMethods({ scope, targetId: access.providerId });
  const uid = useSelector((s: RootState) => s.auth.user?.id || null);
  const { data: wallet } = useCommunicationWallet(uid);
  const [paymob, setPaymob] = useState<PaymobPublicConfig | null>(null);
  useEffect(() => {
    let active = true;
    void readPaymobPublicConfig(scope, access.providerId).then(value => { if (active) setPaymob(value); }).catch(() => {});
    return () => { active = false; };
  }, [scope, access.providerId]);
  const available = useMemo(() => methods.filter(method => method.enabled && (method.type === 'manual' || ['stripe', 'paymob'].includes(method.provider))).flatMap(method => method.provider === 'paymob' ? expandPaymobCheckoutOptions(method.name, paymob).map(option => ({ ...method, choiceId: `${method.id}:${option.paymentOption}`, paymentOption: option.paymentOption, name: option.name })) : [{ ...method, choiceId: method.id, paymentOption: 'any' as const }]), [methods, paymob]);
  const [methodId, setMethodId] = useState(''), [reference, setReference] = useState(''), [receipt, setReceipt] = useState<File>();
  const [buyerNote, setBuyerNote] = useState(''), [paymentSource, setPaymentSource] = useState<'direct' | 'wallet'>('direct');
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false), [receiptPreview, setReceiptPreview] = useState('');
  useEffect(() => () => { if (receiptPreview) URL.revokeObjectURL(receiptPreview); }, [receiptPreview]);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [submitted, setSubmitted] = useState(access.status === 'pending');
  const method = available.find(method => method.choiceId === methodId) || available[0];
  const lock = useRef(false);
  const pending = order?.status === 'pending' || submitted && !order;
  const gatewayPending = pending && (order?.paymentType || access.paymentType) === 'gateway';
  const gateway = gatewayPending || method?.type === 'gateway';
  const approved = order?.status === 'approved';
  const walletCurrency = wallet?.currency || WALLET_CURRENCY;
  const walletBalance = Math.max(0, (wallet?.balance || 0) - (wallet?.held || 0));
  const walletCharge = convertMoney(access.price || 0, access.currency || 'USD', walletCurrency);
  const walletPayment = paymentSource === 'wallet' && !pending;
  const canPayWallet = wallet?.providerId === access.providerId && walletBalance >= walletCharge && walletCharge > 0;
  const autoUnlocked = useRef(false);
  useEffect(() => {
    if (approved && !autoUnlocked.current) { autoUnlocked.current = true; onUnlocked(); }
  }, [approved, onUnlocked]);
  function selectReceipt(file?: File) {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(file.type) || file.size > 15 * 1024 * 1024) { setError(c('receiptHint')); return; }
    setError(''); setReceipt(file); setReceiptPreview(file.type.startsWith('image/') ? URL.createObjectURL(file) : '');
  }
  async function purchase() {
    if (lock.current || (walletPayment ? !canPayWallet : !method || !gateway && (!reference.trim() || !receipt))) return;
    lock.current = true; setBusy(true); setError('');
    try {
      let receiptUrl = '';
      if (receipt && !gateway && !walletPayment) {
        if (!['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(receipt.type) || receipt.size > 15 * 1024 * 1024) throw new Error(c('receiptHint'));
        const uid = auth.currentUser?.uid;
        if (!uid) throw new Error(c('checkout'));
        const target = ref(storage, `billingReceipts/${uid}/${crypto.randomUUID()}-${receipt.name.replace(/[^\w.-]/g, '_')}`);
        await uploadBytes(target, receipt); receiptUrl = await getDownloadURL(target);
      }
      const result = await templateOrders('purchase', { templateId: template.id, source: template.previewSource || 'catalog', paymentMethod: walletPayment ? 'wallet' : method!.id, reference: reference.trim(), receiptUrl, buyerNote });
      if (result.unlocked) onUnlocked();
      else if (result.paymentType === 'gateway') {
        const success = new URL(window.location.href), cancel = new URL(window.location.href);
        success.searchParams.set('templateCheckout', '1');
        success.searchParams.set('templatePayment', 'success');
        cancel.searchParams.set('templatePayment', 'cancelled');
        if (result.paymentProvider === 'stripe') success.searchParams.set('session_id', '{CHECKOUT_SESSION_ID}');
        const session = await callBackend<{ url: string }>(result.paymentProvider === 'stripe' ? 'stripeGateway' : 'paymobGateway', { operation: 'createCheckout', scope, ownerId: result.providerId, kind: 'template', templateOrderId: result.orderId, templateOrderAttempt: result.attempt, requestId: `${result.orderId}_${result.attempt}`, planId: template.id, planName: template.name, amount: result.price, currency: result.currency, paymentOption: method?.paymentOption || 'any', successUrl: success.href.replace('%7BCHECKOUT_SESSION_ID%7D', '{CHECKOUT_SESSION_ID}'), cancelUrl: cancel.href });
        if (!session.url || !session.url.startsWith('https://')) throw new Error(c('checkout'));
        window.location.assign(session.url);
      } else setSubmitted(true);
    } catch (cause) { setError(backendError(cause)); }
    finally { setBusy(false); lock.current = false; }
  }
  return <Modal wide title={c('checkout')} icon={<Lock size={18}/>} subtitle={template.name} onClose={() => !busy && close()} footer={<div className="template-checkout-footer">
    <button type="button" className="bl-btn" disabled={busy} onClick={close}>{c('cancel')}</button>
    {approved ? <button type="button" className="bl-btn primary" onClick={onUnlocked}><CheckCircle2 size={16}/>{c('confirm')}</button> : (!pending || gatewayPending) && <button type="button" className="bl-btn primary" disabled={busy || (walletPayment ? !canPayWallet : loading || !method || !gateway && (!reference.trim() || !receipt))} onClick={() => void purchase()}>{busy ? <Spinner/> : <ShieldCheck size={16}/>} {c(walletPayment ? 'wallet' : gateway ? 'payNow' : 'submitReceipt')}</button>}
  </div>}>
    {(error || orderError) && <p className="template-checkout-error" role="alert">{error || orderError}</p>}
    <div className="bl-checkout-grid template-checkout">
      <div className="bl-checkout-col">
        <section className="template-checkout-panel">
          <small>{c('orderSummary')}</small><h3>{template.name}</h3>
          <div className="template-checkout-total"><strong>{c('total')}</strong><TemplatePriceBadge value={pending ? order || access : access}/></div>
          <p className="template-checkout-note"><ShieldCheck size={16}/>{c(walletPayment ? 'walletNote' : gateway ? 'gatewayNote' : 'reviewNote')}</p>
        </section>
        {pending && !gatewayPending ? <section className="template-checkout-panel" role="status"><span className="bl-pill amber">{c('underReview')}</span><h3>{c('submittedReview')}</h3>{order?.receiptUrl && <a className="bl-btn" href={order.receiptUrl} target="_blank" rel="noopener noreferrer"><FileText size={15}/>{c('receipt')}</a>}</section> : approved ? <section className="template-checkout-panel" role="status"><CheckCircle2 size={28}/><h3>{c('approved')}</h3></section> : !gatewayPending && <>
          {!gateway && !walletPayment && <>
            <div className="template-checkout-receipt-heading"><strong>{c('receipt')}</strong><span className="bl-pill amber">{c('required')}</span></div>
            <input ref={fileInput} type="file" hidden accept="image/png,image/jpeg,image/webp,application/pdf" onChange={event => { selectReceipt(event.target.files?.[0]); event.target.value = ''; }}/>
            {!receipt ? <button type="button" className={`bl-receipt-dropzone${dragging ? ' dragging' : ''}`} disabled={busy} onClick={() => fileInput.current?.click()} onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); if (!busy) selectReceipt(event.dataTransfer.files[0]); }}>
              <span className="bl-receipt-drop-icon"><UploadCloud size={22}/></span><span className="bl-receipt-drop-title">{c('receiptDrop')}</span><span className="bl-receipt-drop-hint">{c('receiptHint')}</span>
            </button> : <div className="template-checkout-panel">
              {receiptPreview ? <img className="template-checkout-receipt-image" src={receiptPreview} alt={c('receipt')}/> : <FileText size={32}/>}
              <div className="template-checkout-receipt-heading"><span className="template-checkout-file">{receipt.name}</span><button type="button" className="bl-btn icon" aria-label={c('removeReceipt')} disabled={busy} onClick={() => { setReceipt(undefined); setReceiptPreview(''); }}><Trash2 size={16}/></button></div>
            </div>}
          </>}
          <label className="bl-field"><span>{c('buyerNote')}</span><textarea className="bl-input" maxLength={1000} disabled={busy} value={buyerNote} onChange={event => setBuyerNote(event.target.value)}/></label>
        </>}
        {order?.note && <p className="template-checkout-note">{order.note}</p>}
      </div>
      <div className="bl-checkout-col">
        {pending ? <section className="template-checkout-panel" role="status"><span className={`bl-pill ${gatewayPending ? 'blue' : 'amber'}`}>{c(gatewayPending ? 'awaitingPayment' : 'underReview')}</span><p>{c(gatewayPending ? 'gatewayNote' : 'submittedReview')}</p><strong>{order?.paymentMethod}</strong></section> : !approved && <>
          <strong>{c('payment')}</strong>
          <div className="template-checkout-sources">
            <button type="button" className={`bl-checkout-method-card${walletPayment ? ' active' : ''}`} aria-pressed={walletPayment} disabled={busy || !wallet} onClick={() => setPaymentSource('wallet')}><Wallet size={18}/><span>{c('wallet')}<small>{c('availableBalance')}: {walletBalance.toFixed(2)} {walletCurrency}</small></span></button>
            <button type="button" className={`bl-checkout-method-card${!walletPayment ? ' active' : ''}`} aria-pressed={!walletPayment} disabled={busy} onClick={() => setPaymentSource('direct')}><CreditCard size={18}/>{c('payNow')}</button>
          </div>
          {walletPayment ? <section className="template-checkout-panel"><span className="bl-pill green">{c('instant')}</span><p>{walletCharge.toFixed(2)} {walletCurrency}</p>{!canPayWallet && <p role="status">{c('insufficientWallet')}</p>}</section> : <>
            {loading ? <Spinner/> : !available.length ? <p role="status">{c('noMethods')}</p> : <div className="bl-checkout-col" role="group" aria-label={c('payment')}>
              {available.map(item => <button type="button" key={item.choiceId} className={`bl-checkout-method-card${method?.choiceId === item.choiceId ? ' active' : ''}`} aria-pressed={method?.choiceId === item.choiceId} disabled={busy} onClick={() => setMethodId(item.choiceId)}>
                <span className="template-checkout-method-info">{item.type === 'gateway' ? <GatewayBrandIcon provider={item.provider}/> : <span className="bl-brand-frame">{manualBrandLogos[item.provider] ? <img className="bl-brand-logo" src={manualBrandLogos[item.provider]} alt=""/> : <Landmark size={18}/>}</span>}<span><strong>{item.name}</strong>{item.account && <small dir="ltr">{item.account}</small>}</span></span><span className={`bl-pill ${item.type === 'manual' ? '' : 'green'}`}>{c(item.type === 'manual' ? 'manual' : 'instant')}</span>
              </button>)}
            </div>}
            {method?.type === 'manual' && <section className="template-checkout-panel"><strong>{method.name}</strong><BankTransferDetails method={method} /><p dir="ltr" className="template-checkout-account">{method.account}</p><p className="template-checkout-instructions">{method.instructions}</p><label className="bl-field"><span>{c('reference')}</span><input className="bl-input" required autoComplete="off" maxLength={180} disabled={busy} value={reference} onChange={event => setReference(event.target.value)}/></label></section>}
          </>}
        </>}
      </div>
    </div>
  </Modal>;
}
