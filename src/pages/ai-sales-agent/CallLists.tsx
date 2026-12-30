import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, Phone } from 'lucide-react';
import { useCopy, type Copy } from './copy';
import { countCalls, lengthOf, MOST_CALLS, watchCallBacks, watchCallPage, watchRecentCalls, type CallPageEnd, type CallRecord } from './desk';
import { callState, deskError, sourceName, visitorName, whoAnswered } from './deskText';
import { clock, whatsAppLink, when } from './format';
import { finder, Pager, SearchBox, usePages, useRows } from './Pager';
import { RecordingButton } from './RecordingView';

/** What a person may type to find a call: the customer, their phone, who answered, the page and the result. */
const fieldsOf = (call: CallRecord, t: Copy) => [visitorName(call, t), call.visitor.phone, call.visitor.email, whoAnswered(call, t), call.repName, sourceName(call.source, t), callState(call, t).text, call.result?.note, call.details?.message];

/** Everybody who waits for a call back, a few at a time. The newest is first, because a fresh lead still remembers why they called. */
export function CallBacksCard({ deskId, countryCode, onEdit }: { deskId: string; countryCode: string; onEdit: (call: CallRecord) => void }) {
  const { t, language } = useCopy();
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [search, setSearch] = useState('');
  const [size, setSize] = useRows('back', 5);
  useEffect(() => watchCallBacks(deskId, setCalls), [deskId]);
  const fits = finder(search), found = calls.filter(call => fits(fieldsOf(call, t))), { page, setPage, shown } = usePages(found, size), name = t('Call these people back', 'عاود الاتصال بهؤلاء');
  if (!calls.length) return null;
  return <section className="sac-card sdk-list" data-list="back">
    <header><h2>{name} <small>({calls.length.toLocaleString('en-US')})</small></h2><SearchBox value={search} label={t('Search by name, phone or page', 'ابحث بالاسم أو الهاتف أو الصفحة')} onChange={next => { setSearch(next); setPage(0); }} /></header>
    {!found.length && <p className="sdk-none">{t('Nothing found. Try a shorter word.', 'لا توجد نتائج. جرّب كلمة أقصر.')}</p>}
    <ul className="sdk-rows">{shown.map(call => <li key={call.id}>
      <div><b><bdi>{visitorName(call, t)}</bdi></b><small>{[when(call.createdAt, language), sourceName(call.source, t), call.agent && whoAnswered(call, t)].filter(Boolean).join(' · ')}</small>{(call.details?.message || call.result?.note) && <p dir="auto">{call.details?.message || call.result?.note}</p>}</div>
      <div className="sdk-row-actions">
        {call.visitor.phone && <a className="sac-secondary" href={`tel:${call.visitor.phone}`}><Phone size={15} /><bdi dir="ltr">{call.visitor.phone}</bdi></a>}
        {call.visitor.phone && <a className="sac-secondary" href={whatsAppLink(call.visitor.phone, countryCode)} target="_blank" rel="noreferrer"><MessageCircle size={15} />WhatsApp</a>}
        {!call.visitor.phone && call.visitor.email && <a className="sac-secondary" href={`mailto:${call.visitor.email}`}><bdi dir="ltr">{call.visitor.email}</bdi></a>}
        <button type="button" className="sac-primary" onClick={() => onEdit(call)}>{t('Save result', 'سجّل النتيجة')}</button>
      </div>
    </li>)}</ul>
    <Pager name={name} page={page} size={size} total={found.length} onPage={setPage} onSize={setSize} />
  </section>;
}

/** All calls, one page at a time, so the browser never loads more than it shows. A search looks through the newest thousand. */
export function RecentCallsCard({ deskId, uid, canManage, onEdit }: { deskId: string; uid: string; canManage: boolean; onEdit: (call: CallRecord) => void }) {
  const { t, language } = useCopy();
  const [size, setSize] = useRows('calls', 10);
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => { const timer = window.setTimeout(() => setSearch(typed.trim()), 300); return () => window.clearTimeout(timer); }, [typed]);
  const [asked, setAsked] = useState(false); // The first search loads the newest calls once. They stay for the next one.
  useEffect(() => { if (search) setAsked(true); }, [search]);
  const [newest, setNewest] = useState<CallRecord[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { if (asked) return watchRecentCalls(deskId, MOST_CALLS, setNewest, failure => setError(deskError(failure, t))); }, [asked, deskId, t]);

  // Where each page starts: after the last call of the page before it.
  const [page, setPage] = useState(0), starts = useRef<(CallPageEnd | null)[]>([null]);
  const [rows, setRows] = useState<CallRecord[] | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  useEffect(() => watchCallPage(deskId, size, starts.current[page] ?? null, (calls, end) => { setRows(calls); starts.current[page + 1] = end; }, failure => setError(deskError(failure, t))), [deskId, size, page, t]);
  // Counted again when a new call arrives. That costs one read, however many calls there are.
  const first = page === 0 ? rows?.[0]?.id : undefined;
  useEffect(() => { let open = true; if (first) countCalls(deskId).then(count => { if (open) setTotal(count); }, () => undefined); return () => { open = false; }; }, [deskId, first]);
  const turn = (next: number) => { if (next === 0) starts.current = [null]; setPage(next); };

  const fits = finder(search), found = search && newest ? newest.filter(call => fits(fieldsOf(call, t))) : [], hits = usePages(found, size);
  const shown = search ? newest && hits.shown : rows, name = t('Recent calls', 'المكالمات الأخيرة'), most = MOST_CALLS.toLocaleString('en-US');
  return <section className="sac-card sdk-list" data-list="calls">
    <header><h2>{name} {total !== null && total > 0 && <small>({total.toLocaleString('en-US')})</small>}</h2>{Boolean(rows?.length || page || typed) && <SearchBox value={typed} label={t('Search by name, phone, salesperson or result', 'ابحث بالاسم أو الهاتف أو الموظف أو النتيجة')} onChange={next => { setTyped(next); hits.setPage(0); }} />}</header>
    {error && <p className="sac-error" role="alert">{error}</p>}
    {!search && !page && rows && !rows.length && <p>{t('Your first call will show here. Put the call link in an ad or on a page to start.', 'ستظهر أول مكالمة هنا. ضع رابط المكالمة في إعلان أو صفحة للبدء.')}</p>}
    {search && newest && !found.length && <p className="sdk-none">{t('Nothing found. Try a shorter word.', 'لا توجد نتائج. جرّب كلمة أقصر.')}</p>}
    {shown && shown.length > 0 && <div className="sac-table-wrap">
      <table className="sac-table sdk-calls">
        <thead><tr><th>{t('Customer', 'العميل')}</th><th>{t('Came from', 'المصدر')}</th><th>{t('Answered by', 'رد عليها')}</th><th>{t('Length', 'المدة')}</th><th>{t('Result', 'النتيجة')}</th><th>{t('Time', 'الوقت')}</th><th><span className="sdk-hidden">{t('Edit', 'تعديل')}</span></th></tr></thead>
        <tbody>{shown.map(call => { const result = callState(call, t); return <tr key={call.id}>
          <td>{call.leadId ? <Link to={`/dashboard/contacts/${call.leadId}`}><bdi>{visitorName(call, t)}</bdi></Link> : <bdi>{visitorName(call, t)}</bdi>}</td>
          <td className="sdk-source" title={sourceName(call.source, t)}><bdi>{sourceName(call.source, t)}</bdi></td>
          <td><bdi>{whoAnswered(call, t)}</bdi></td>
          <td dir="ltr">{lengthOf(call) ? clock(lengthOf(call)) : ''}</td>
          <td><span className="sdk-pill" data-tone={result.tone}>{result.text}</span></td>
          <td>{when(call.createdAt, language)}</td>
          <td><RecordingButton call={call} canManage={canManage} uid={uid} />{(call.status === 'ended' || call.status === 'missed') && (canManage || !call.repUid || call.repUid === uid) && <button type="button" className="sdk-text" onClick={() => onEdit(call)}>{call.result ? t('Edit', 'تعديل') : t('Add result', 'أضف النتيجة')}</button>}</td>
        </tr>; })}</tbody>
      </table>
    </div>}
    {search ? <Pager name={name} page={hits.page} size={size} total={found.length} onPage={hits.setPage} onSize={setSize} />
      : <Pager name={name} page={page} size={size} total={total ?? 0} onPage={turn} onSize={next => { turn(0); setSize(next); }} />}
    {search && newest?.length === MOST_CALLS && <small>{t('The search covers the newest {count} calls.', 'يشمل البحث أحدث {count} مكالمة.', { count: most })}</small>}
  </section>;
}
