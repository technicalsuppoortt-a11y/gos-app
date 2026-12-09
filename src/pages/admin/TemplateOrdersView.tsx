import { useMemo, useRef, useState } from 'react';
import { Download, Search, ShieldCheck } from 'lucide-react';
import { templateOrders, useTemplateOrders, type TemplateOrder } from '../../backend/templateOrders';
import { backendError } from '../../backend/firebase';
import { useUILanguage } from '../../i18n/display';
import { useHubCopy } from './hub-copy';
import { AdminSelect } from './AdminSelect';
import { LiveDialog } from './AdminLiveUI';
import { TemplatePriceBadge } from './TemplatePriceControls';
import { downloadCSV } from './repository';

export function TemplateOrdersView() {
  const c = useHubCopy(), language = useUILanguage(), live = useTemplateOrders(true);
  const [search, setSearch] = useState(''), [status, setStatus] = useState(''), [page, setPage] = useState(1);
  const [decision, setDecision] = useState<{ order: TemplateOrder; status: 'approved' | 'rejected' | 'refunded' }>();
  const [note, setNote] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), lock = useRef(false);
  const rows = useMemo(() => live.orders.filter(order => (!status || order.status === status) && [order.templateName, order.buyerEmail, order.id, order.reference].join(' ').toLowerCase().includes(search.toLowerCase())).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [live.orders, status, search]);
  const pages = Math.max(1, Math.ceil(rows.length / 15)), current = Math.min(page, pages);
  async function submit() {
    if (!decision || lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { await templateOrders('decision', { orderId: decision.order.id, decision: decision.status, note }); setDecision(undefined); }
    catch (cause) { setError(backendError(cause)); }
    finally { setBusy(false); lock.current = false; }
  }
  return <section className="alm-panel hub-orders"><header className="alm-panel-head"><h2>{c('orders')} · {rows.length.toLocaleString(language)}</h2><button className="alm-button" onClick={() => downloadCSV(rows.map(row => ({ id: row.id, name: row.templateName, tenant: row.providerId, customer: row.buyerEmail, amount: String(row.price || 0), currency: row.currency || 'USD', status: row.status, date: row.createdAt })), 'template-orders.csv')}><Download size={15}/>{c('exportOrders')}</button></header>
    <div className="hub-kpis">{(['all','pending','approved','refunded'] as const).map(status => <div key={status}><small>{c(status)}</small><strong>{live.loading ? '…' : live.orders.filter(order => status === 'all' || order.status === status).length.toLocaleString(language)}</strong></div>)}</div>
    <div className="alm-filters"><label className="alm-search"><Search size={16}/><input aria-label={c('search')} placeholder={c('search')} value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}/></label><AdminSelect label={c('status')} value={status} onChange={value => { setStatus(value); setPage(1); }} options={[{ value: '', label: c('all') }, ...(['pending', 'approved', 'rejected', 'refunded'] as const).map(value => ({ value, label: c(value) }))]}/></div>
    {live.error && <div className="hub-access-state" role="status"><ShieldCheck size={26}/><h3>{c('noOrders')}</h3></div>}{live.loading && <div className="hub-skeleton-grid" role="status" aria-label={c('loading')}>{[0,1,2].map(value => <div key={value} className="hub-skeleton"/>)}</div>}
    <div className="hub-order-table" hidden={!!live.error || live.loading}><table><thead><tr><th>{c('templates')}</th><th>{c('customer')}</th><th>{c('price')}</th><th>{c('payment')}</th><th>{c('date')}</th><th>{c('status')}</th><th>{c('confirm')}</th></tr></thead><tbody>
      {rows.slice((current - 1) * 15, current * 15).map(order => <tr key={order.id}><td><b>{order.templateName}</b><small>{order.id}</small></td><td>{order.buyerEmail || order.buyerId}</td><td><TemplatePriceBadge value={order}/></td><td>{order.paymentMethod}<small>{order.reference}</small>{order.buyerNote && <small>{c('buyerNote')}: {order.buyerNote}</small>}{order.receiptUrl && <a href={order.receiptUrl} target="_blank" rel="noopener noreferrer">{c('receipt')}</a>}</td><td>{new Date(order.createdAt).toLocaleString(language)}</td><td>{c(order.status === 'pending' ? order.paymentType === 'gateway' ? 'awaitingPayment' : 'underReview' : order.status)}{order.note && <small>{order.note}</small>}</td><td><div className="hub-actions">{(order.status === 'pending' ? order.paymentType === 'gateway' ? ['rejected'] as const : ['approved', 'rejected'] as const : order.status === 'approved' ? ['refunded'] as const : []).map(status => <button key={status} className="alm-button" onClick={() => { setDecision({ order, status }); setNote(''); setError(''); }}>{c(status === 'approved' ? 'approve' : status === 'rejected' ? 'reject' : 'revoke')}</button>)}</div></td></tr>)}
    </tbody></table>{!live.loading && !rows.length && <p className="alm-empty">{c('noOrders')}</p>}</div>
    <footer className="alm-pagination"><button className="alm-button" disabled={current <= 1} aria-label={c('previous')} onClick={() => setPage(current - 1)}>‹</button><span>{current} / {pages}</span><button className="alm-button" disabled={current >= pages} aria-label={c('next')} onClick={() => setPage(current + 1)}>›</button></footer>
    {decision && <LiveDialog title={c('confirm')} subtitle={decision.order.templateName} alert={error} close={() => !busy && setDecision(undefined)} footer={<><button className="alm-button" disabled={busy} onClick={() => setDecision(undefined)}>{c('cancel')}</button><button className="alm-button primary" disabled={busy} onClick={() => void submit()}>{c('confirm')}</button></>}><div className="hub-checkout">{decision.status === 'refunded' && <p>{c('refundNote')}</p>}<label>{c('reason')}<textarea maxLength={1000} value={note} onChange={e => setNote(e.target.value)}/></label></div></LiveDialog>}
  </section>;
}
