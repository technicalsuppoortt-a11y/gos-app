import { useMemo, useState } from 'react';
import { Coins, History, RotateCcw, Search, SlidersHorizontal, Users, Wallet } from 'lucide-react';
import { useInvoices, useLedger, useWallet, type BillingPlan, type BillingSubscription } from '../../backend/billing';
import { BookingSelect as DashboardSelect } from '../booking/BookingSelect';
import { LedgerTable } from './ProviderPanels';
import { Empty, Spinner, Stat, useCopy } from './ui';

export function AICreditsPanel({ ownerId, isPlatform }: {
  ownerId: string; isPlatform: boolean; plans?: BillingPlan[]; subscribers?: BillingSubscription[];
  allowedTools?: string[] | null; locked?: boolean;
}) {
  const c = useCopy();
  const [search, setSearch] = useState('');
  const [type, setType] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [filters, setFilters] = useState(false);
  const { data: wallet, loading: walletLoading, error: walletError } = useWallet(isPlatform ? null : ownerId);
  const { data: entries, loading, error } = useLedger(ownerId);
  const { data: invoices, loading: invoicesLoading, error: invoicesError } = useInvoices('subscriberId', isPlatform ? null : ownerId);
  const aiEntries = useMemo(() => entries.filter(entry => entry.bucket !== 'email'), [entries]);
  // Paid invoice line credits already include quantity. Never count trials or manual grants as purchases.
  const purchased = invoices.filter(invoice => invoice.status === 'paid' && invoice.type !== 'wallet_topup')
    .reduce((sum, invoice) => sum + (invoice.items || []).reduce((credits, item) => credits + Math.max(0, item.credits ?? 0), 0), 0);
  const allocated = aiEntries.reduce((sum, entry) => sum + (entry.type === 'transfer_out' ? Math.max(0, -entry.amount) : 0), 0);
  const filtered = useMemo(() => aiEntries.filter(entry => {
    if (type !== 'all' && entry.type !== type) return false;
    const day = entry.createdAt.slice(0, 10);
    if ((from && day < from) || (to && day > to)) return false;
    return `${entry.description} ${entry.refId || ''} ${entry.counterpartyId || ''}`.toLowerCase().includes(search.trim().toLowerCase());
  }), [aiEntries, type, from, to, search]);
  const hasFilters = Boolean(search.trim() || type !== 'all' || from || to);
  const historyKey = [search, type, from, to].join('|');

  return <section className="bl-ai-credits" role="tabpanel" aria-labelledby="bl-tab-ai-credits">
    {(error || walletError || invoicesError) && <div className="bl-banner danger" role="alert">{error || walletError || invoicesError}</div>}
    <div className="bl-stats bl-credit-stats" aria-busy={loading || walletLoading || invoicesLoading}>
      <Stat icon={<Coins size={20} />} tone="violet" label={c.t('Total purchased credits', 'إجمالي الرصيد المشترى')} value={invoicesLoading ? <Spinner /> : isPlatform ? '—' : c.num(purchased)} hint={c.t('Paid plans and credit purchases', 'الباقات المدفوعة وعمليات شراء الرصيد')} />
      <Stat icon={<Users size={20} />} label={c.t('Credits allocated to sub-accounts', 'الرصيد المخصص للحسابات الفرعية')} value={loading ? <Spinner /> : c.num(allocated)} hint={c.t('Total credits sent to clients', 'إجمالي الرصيد المرسل للعملاء')} />
      <Stat icon={<Wallet size={20} />} tone="green" label={c.t('Remaining credits', 'الرصيد المتبقي لديك')} value={walletLoading ? <Spinner /> : isPlatform ? '—' : c.num(wallet?.balance ?? 0)} hint={isPlatform ? c.t('Platform issuer', 'جهة إصدار المنصة') : c.t('Available AI credits', 'رصيد الذكاء الاصطناعي المتاح')} />
    </div>
    <div className="bl-card">
      <header className="bl-card-head">
        <div>
          <h2>
            <History size={17} />
            {c.t('Credit Log', 'سجل الكريديت')}
            {!loading && <span className="bl-count">{c.num(filtered.length)}</span>}
          </h2>
          <p>{c.t('Track plan credit grants, client allocations, top-ups, and AI credit usage.', 'سجل تفصيلي لعمليات شراء الرصيد، التخصيص للعملاء، واستهلاك الذكاء الاصطناعي.')}</p>
        </div>
      </header>
      <div className="bl-card-body bl-credit-filters">
        <label className="bl-search"><Search size={16} /><input className="bl-input" aria-label={c.t('Search credit history', 'بحث في سجل الكريديت')} placeholder={c.t('Search credit history…', 'ابحث في سجل الكريديت…')} value={search} onChange={event => setSearch(event.target.value)} /></label>
        <DashboardSelect className="bl-input" aria-label={c.t('Type', 'النوع')} value={type} onChange={event => setType(event.target.value)}>
          <option value="all">{c.t('All types', 'كل الأنواع')}</option>
          <option value="topup">{c.t('Top-up', 'شراء رصيد')}</option>
          <option value="transfer_out">{c.t('Sent to client', 'تخصيص')}</option>
          <option value="grant">{c.t('Plan credits', 'رصيد الباقة')}</option>
          <option value="usage">{c.t('Usage', 'استهلاك')}</option>
          <option value="refund">{c.t('Refund', 'استرداد')}</option>
          <option value="adjustment">{c.t('Adjustment', 'تعديل')}</option>
          <option value="expire">{c.t('Expired', 'منتهي')}</option>
          <option value="lock">{c.t('Locked', 'مقفل')}</option>
          <option value="unlock">{c.t('Unlocked', 'مفتوح')}</option>
        </DashboardSelect>
        <button className={`bl-btn${filters || from || to ? ' success' : ''}`} type="button" aria-expanded={filters} aria-controls="bl-credit-date-filters" onClick={() => setFilters(value => !value)}><SlidersHorizontal size={15} />{c.t('Filters', 'تصفية')}</button>
        {hasFilters && <button className="bl-btn ghost" type="button" onClick={() => { setSearch(''); setType('all'); setFrom(''); setTo(''); }}><RotateCcw size={14} />{c.t('Reset', 'إعادة ضبط')}</button>}
        {filters && <div id="bl-credit-date-filters" className="bl-credit-dates">
          <label className="bl-field"><span>{c.t('From Date', 'من تاريخ')}</span><input aria-label={c.t('From Date', 'من تاريخ')} className="bl-input" type="date" value={from} max={to || undefined} onChange={event => setFrom(event.target.value)} /></label>
          <label className="bl-field"><span>{c.t('To Date', 'إلى تاريخ')}</span><input aria-label={c.t('To Date', 'إلى تاريخ')} className="bl-input" type="date" value={to} min={from || undefined} onChange={event => setTo(event.target.value)} /></label>
        </div>}
      </div>
      {loading ? <div className="bl-loading" role="status"><Spinner />{c.t('Loading credit history…', 'جارٍ تحميل سجل الكريديت…')}</div> : filtered.length ? <LedgerTable key={historyKey} entries={filtered} paginated /> : <Empty icon={<History size={22} />} title={c.t('No credit activity yet', 'لا توجد حركات رصيد بعد')} text={c.t('Adjust your filters or purchase credits to see activity here.', 'عدّل الفلاتر أو اشترِ رصيدًا لعرض الحركات هنا.')} />}
    </div>
  </section>;
}
