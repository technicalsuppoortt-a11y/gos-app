import { useEffect, useState } from 'react';
import { useCopy } from './copy';
import { watchVisitors, type PageVisitor } from './desk';

const SHOWN = 8, SILENT_MS = 100_000;

/** The pages people are on right now. No names and no history: only the page and how long it has been open. */
export function VisitorsNow({ deskId }: { deskId: string }) {
  const { t } = useCopy();
  const [rows, setRows] = useState<PageVisitor[] | null>(null);
  const [now, setNow] = useState(Date.now);
  const [all, setAll] = useState(false);
  useEffect(() => watchVisitors(deskId, setRows), [deskId]);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 5000); return () => window.clearInterval(timer); }, []);
  if (!rows) return null;
  const here = rows.filter(row => now - row.seen < SILENT_MS).sort((a, b) => a.since - b.since), shown = all ? here : here.slice(0, SHOWN);
  const long = (since: number) => { const minutes = Math.floor(Math.max(0, now - since) / 60_000); return minutes < 1 ? t('Under a minute', 'أقل من دقيقة') : t('{count} min', '{count} د', { count: minutes }); };
  return (
    <section className="sac-card sdk-here">
      <header className="sdk-team-head"><h2>{t('On your pages now', 'على صفحاتك الآن')}</h2><span data-on={here.length > 0}><i aria-hidden="true" />{t('People: {count}', 'الأشخاص: {count}', { count: here.length })}</span></header>
      {!here.length ? <p>{t('Nobody is on your pages at this moment.', 'لا يوجد أحد على صفحاتك في هذه اللحظة.')}</p> : <ul className="sdk-rows">{shown.map(row => <li key={row.id}>
        <div><b><bdi>{row.title || row.page}</bdi></b><small><bdi dir="ltr">{row.page}</bdi></small></div>
        <span className="sdk-here-time">{long(row.since)}</span>
      </li>)}</ul>}
      {here.length > shown.length && <button type="button" className="sac-secondary sdk-more" onClick={() => setAll(true)}>{t('And {count} more', 'و{count} آخرون', { count: here.length - shown.length })}</button>}
    </section>
  );
}
