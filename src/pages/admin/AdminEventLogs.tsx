import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, documentId, getDoc, getDocs, limit, onSnapshot, orderBy, query, startAfter, type QueryDocumentSnapshot } from 'firebase/firestore';
import { Activity, Download, RefreshCw, Search, X } from 'lucide-react';
import { useAdminManagement } from '../../backend/adminManagement';
import { backendError, primaryDb } from '../../backend/firebase';
import { decodeFirestoreValue } from '../../backend/firestoreCodec';
import { translateText as t, useUILanguage } from '../../i18n/display';
import { AdminSelect } from './AdminSelect';
import { normalizeAuditRecord, auditEventLabel } from './event-log-details';
import { downloadCSV } from './repository';
import type { LiveRecord, ManagementResource } from './live-model';

const directoryOnly: readonly ManagementResource[] = [];
const batchSize = 50;
const emptyFilters = { from: '', to: '', type: '' };
type Source = { legacy: boolean; workspaceId: string; resource: string; head: Map<string, LiveRecord>; history: Map<string, LiveRecord>; cursor?: QueryDocumentSnapshot; more: boolean; paged: boolean };
const recordOf = (doc: QueryDocumentSnapshot, workspaceId: string): LiveRecord => ({ id: doc.id, path: doc.ref.path, workspaceId, data: decodeFirestoreValue(doc.data()) });

/** Bounded live heads, with older history fetched only on explicit demand. */
export function AdminEventLogs() {
  const language = useUILanguage();
  const [attempt, setAttempt] = useState(0);
  const directory = useAdminManagement(directoryOnly, false, false, attempt);
  const workspaceIds = Object.keys(directory.tenants).sort().join('|');
  const sources = useRef<Source[]>([]);
  const generation = useRef(0);
  const [records, setRecords] = useState<LiveRecord[]>([]);
  const [pending, setPending] = useState(false);
  const [olderBusy, setOlderBusy] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [draft, setDraft] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const publish = () => {
    setRecords([...new Map(sources.current.flatMap(source => [...new Map([...source.history, ...source.head])])).values()]);
    setHasMore(sources.current.some(source => source.more));
  };
  useEffect(() => {
    const timer = window.setTimeout(() => { setTerm(search.trim().toLocaleLowerCase()); setPage(1); }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    const version = ++generation.current;
    let active = true;
    let frame = 0;
    let remaining = 0;
    const schedule = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (active) publish(); }); };
    sources.current = workspaceIds ? workspaceIds.split('|').flatMap(workspaceId => ['auditLogs', 'events'].flatMap(resource => [false, true].map(legacy => ({ workspaceId, resource, legacy, head: new Map(), history: new Map(), more: false, paged: false })))) : [];
    remaining = sources.current.length;
    queueMicrotask(() => {
      if (!active) return;
      setRecords([]); setErrors({}); setHasMore(false); setOlderBusy(false); setPending(remaining > 0);
    });
    const stops = sources.current.map(source => {
      const address = `${source.workspaceId}/${source.resource}${source.legacy ? '/legacy' : ''}`;
      let first = true;
      const settled = () => { if (first) { first = false; remaining--; setPending(remaining > 0); } };
      return onSnapshot(query(collection(primaryDb, 'tenants', source.workspaceId, source.resource), orderBy(source.legacy ? documentId() : 'createdAt', 'desc'), limit(batchSize)), snapshot => {
        if (!active) return;
        const next = new Map(snapshot.docs.filter(doc => !source.legacy || doc.data().createdAt == null).map(doc => [doc.ref.path, recordOf(doc, source.workspaceId)]));
        // A row leaving a limited live query may be an eviction or a deletion.
        for (const [path, previous] of source.head) if (!next.has(path)) {
          source.history.set(path, previous);
          const removed = snapshot.docChanges().find(change => change.type === 'removed' && change.doc.ref.path === path);
          if (removed) void getDoc(removed.doc.ref).then(doc => {
            if (!active || generation.current !== version) return;
            if (!doc.exists()) source.history.delete(path);
            schedule();
          }).catch(() => { /* Keep the previously accessible row until refresh. */ });
        }
        source.head = next;
        if (!source.paged) { source.cursor = snapshot.docs.at(-1); source.more = snapshot.size === batchSize; }
        setErrors(previous => { if (!(address in previous)) return previous; const nextErrors = { ...previous }; delete nextErrors[address]; return nextErrors; });
        settled(); schedule();
      }, error => {
        if (!active) return;
        source.head.clear(); source.history.clear(); source.more = false;
        setErrors(previous => ({ ...previous, [address]: backendError(error) }));
        settled(); schedule();
      });
    });
    return () => { active = false; generation.current = version + 1; stops.forEach(stop => stop()); if (frame) cancelAnimationFrame(frame); };
  }, [workspaceIds, attempt]);

  async function loadOlder() {
    if (olderBusy) return;
    const version = generation.current;
    setOlderBusy(true);
    await Promise.all(sources.current.filter(source => source.more && source.cursor).map(async source => {
      const address = `${source.workspaceId}/${source.resource}${source.legacy ? '/legacy' : ''}`;
      try {
        const result = await getDocs(query(collection(primaryDb, 'tenants', source.workspaceId, source.resource), orderBy(source.legacy ? documentId() : 'createdAt', 'desc'), startAfter(source.cursor!), limit(batchSize)));
        if (generation.current !== version) return;
        result.docs.filter(doc => !source.legacy || doc.data().createdAt == null).forEach(doc => source.history.set(doc.ref.path, recordOf(doc, source.workspaceId)));
        source.cursor = result.docs.at(-1) || source.cursor;
        source.paged = true; source.more = result.size === batchSize;
        setErrors(previous => { const next = { ...previous }; delete next[address]; return next; });
      } catch (error) { if (generation.current === version) setErrors(previous => ({ ...previous, [address]: backendError(error) })); }
    }));
    if (generation.current === version) { publish(); setOlderBusy(false); }
  }
  const entries = useMemo(() => {
    // Normalized copy depends on the active display language.
    void language;
    return records.map(record => {
    const workspace = String(directory.tenants[record.workspaceId]?.name || record.workspaceId);
    const normalized = normalizeAuditRecord(record, workspace, directory.users);
    return { ...normalized, id: record.path, search: `${normalized.label} ${normalized.type} ${normalized.scope} ${normalized.details} ${workspace} ${record.workspaceId}`.toLocaleLowerCase() };
  }).sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
  }, [records, directory.tenants, directory.users, language]);
  const types = useMemo(() => [...new Set(entries.map(entry => entry.type))].sort(), [entries]);
  const visible = useMemo(() => {
    const from = filters.from ? new Date(filters.from + 'T00:00:00').getTime() : -Infinity;
    const to = filters.to ? new Date(filters.to + 'T23:59:59.999').getTime() : Infinity;
    return entries.filter(entry => (!term || entry.search.includes(term)) && (!filters.type || entry.type === filters.type) && ((!filters.from && !filters.to) || (Date.parse(entry.at) >= from && Date.parse(entry.at) <= to)));
  }, [entries, filters, term]);
  const pages = Math.max(1, Math.ceil(visible.length / size));
  const current = Math.min(page, pages);
  const dates = useMemo(() => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }), [language]);
  const loading = pending || directory.loading;
  return <div className="adm-workspace" data-event-log>
    <div className="adm-event-tools"><div className="adm-actions">
      <button type="button" onClick={() => setAttempt(value => value + 1)} disabled={loading || olderBusy}><RefreshCw size={14}/>{t('Refresh')}</button>
      <button type="button" disabled={!visible.length || search.trim().toLocaleLowerCase() !== term} onClick={() => downloadCSV(visible.map(entry => ({ id: entry.id, name: entry.label, tenant: entry.scope, status: entry.type, [t('Time')]: entry.at, [t('Event')]: entry.label, [t('Scope')]: entry.scope, [t('Details')]: entry.details })), 'event-logs.csv')}><Download size={14}/>{t('Export CSV')}</button>
    </div></div>
    {(directory.error || Object.keys(errors).length > 0 || Object.keys(directory.sourceErrors).length > 0) && <div className="adm-notice" role="alert">{directory.error || t('Some event sources are unavailable.')}<details><summary>{t('Unavailable sources')}</summary>{Object.entries({ ...directory.sourceErrors, ...errors }).map(([key, value]) => <p key={key}>{key}: {value}</p>)}</details></div>}
    <section className="adm-panel adm-event-panel"><div className="adm-panel-heading"><div><h2>{t('Event Logs')}</h2><p>{t('An audit trail of workspace actions, with time, event, scope and details.')}</p></div><span className="adm-badge neutral">{visible.length} {t('records')}</span></div>
      <div className="adm-event-search-row"><label className="adm-event-search"><Search size={18} aria-hidden="true"/><input type="search" value={search} aria-label={t('Search event logs')} placeholder={t('Search events, scope, details or actor…')} onChange={event => setSearch(event.target.value)}/>{search && <button type="button" aria-label={t('Clear search')} onClick={() => { setSearch(''); setTerm(''); setPage(1); }}><X size={16}/></button>}</label></div>
      <form className="adm-event-filters" onSubmit={event => { event.preventDefault(); setFilters(draft); setPage(1); }}>
        <label>{t('From Date')}<input type="date" value={draft.from} max={draft.to || undefined} onChange={event => setDraft({ ...draft, from: event.target.value })}/></label>
        <label>{t('To Date')}<input type="date" value={draft.to} min={draft.from || undefined} onChange={event => setDraft({ ...draft, to: event.target.value })}/></label>
        <label>{t('Event Type')}<AdminSelect label={t('Event Type')} value={draft.type} options={[{ value: '', label: t('All events') }, ...types.map(value => ({ value, label: auditEventLabel(value) }))]} onChange={type => setDraft({ ...draft, type })}/></label>
        <button type="button" onClick={() => { setDraft(emptyFilters); setFilters(emptyFilters); setSearch(''); setTerm(''); setPage(1); }}>{t('Clear Filters')}</button><button type="submit" className="adm-primary">{t('Apply Filters')}</button>
      </form>
      <p className="adm-event-coverage" role="status">{loading ? t('Loading…') : hasMore ? t('Search and CSV cover loaded records. Load older records to expand history.') : t('All accessible history loaded.')}</p>
      <div className="adm-table-wrap"><table><thead><tr>{['Time', 'Event', 'Scope', 'Details'].map(label => <th key={label}>{t(label)}</th>)}</tr></thead><tbody>{visible.slice((current - 1) * size, current * size).map(entry => <tr key={entry.id}><td><time dateTime={entry.at || undefined}>{entry.at ? dates.format(new Date(entry.at)) : '—'}</time></td><td><span className="adm-event-badge" title={entry.type}><Activity size={16}/>{entry.label}</span></td><td><span className="adm-badge neutral">{entry.scope}</span></td><td dir="auto">{entry.details}</td></tr>)}</tbody></table></div>
      {!visible.length && <div className="adm-empty">{loading ? t('Loading…') : t('No matching records.')}</div>}
      <div className="adm-pagination"><span>{visible.length ? (current - 1) * size + 1 : 0}–{Math.min(current * size, visible.length)} / {visible.length}</span><AdminSelect label={t('Rows per page')} value={String(size)} options={[10, 20, 50].map(value => ({ value: String(value), label: String(value) }))} onChange={value => { setSize(Number(value)); setPage(1); }}/><span>{current} / {pages}</span><div><button type="button" disabled={current === 1} onClick={() => setPage(current - 1)}>{t('Previous')}</button><button type="button" disabled={current === pages} onClick={() => setPage(current + 1)}>{t('Next')}</button></div>{hasMore && <button type="button" disabled={olderBusy || pending} onClick={() => void loadOlder()}>{t(olderBusy ? 'Loading…' : 'Load older records')}</button>}</div>
    </section>
  </div>;
}
