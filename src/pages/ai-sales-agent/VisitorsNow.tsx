import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useCopy } from './copy';
import { watchVisitors, type PageVisitor } from './desk';

const SILENT_MS = 100_000;

/** The pages people are on right now. No names and no history: only the page and how long it has been open. */
export function VisitorsNow({ deskId, on, onSwitch }: { deskId: string; /** The account shows them. */ on: boolean; /** For a manager: opens the setting. */ onSwitch?: () => void }) {
  const { t } = useCopy();
  const [rows, setRows] = useState<PageVisitor[] | null>(null);
  const [now, setNow] = useState(Date.now);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (on) return watchVisitors(deskId, setRows); setRows(null); }, [deskId, on]);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 5000); return () => window.clearInterval(timer); }, []);
  if (on ? !rows : !onSwitch) return null;
  const here = (rows ?? []).filter(row => now - row.seen < SILENT_MS).sort((a, b) => a.since - b.since), title = t('On your pages now', 'على صفحاتك الآن');
  const long = (since: number) => { const minutes = Math.floor(Math.max(0, now - since) / 60_000); return minutes < 1 ? t('Under a minute', 'أقل من دقيقة') : t('{count} min', '{count} د', { count: minutes }); };
  const close = () => { setOpen(false); opener.current?.focus(); };
  return (
    <section className="sac-card sdk-glance sdk-here">
      <Laptop people={here.length} />
      <div>
        <h2>{title}</h2>
        {!on ? <p>{t('See which of your pages people have open at this moment.', 'اعرف أي صفحة من صفحاتك مفتوحة عند الناس في هذه اللحظة.')}</p>
          : <p className="sdk-here-count" role="status" data-on={here.length > 0}><i aria-hidden="true" />{here.length ? t('People looking now: {count}', 'يتصفحون الآن: {count}', { count: here.length }) : t('Nobody at this moment', 'لا أحد في هذه اللحظة')}</p>}
        {!on ? <button type="button" className="sac-secondary" onClick={onSwitch}>{t('Turn it on in Settings', 'فعّلها من الإعدادات')}</button>
          : here.length > 0 && <button ref={opener} type="button" className="sac-secondary" aria-haspopup="dialog" onClick={() => setOpen(true)}>{t('Show the pages', 'اعرض الصفحات')}</button>}
      </div>
      {open && <div className="sdk-room sdk-room-over" role="dialog" aria-modal="true" aria-label={title} onKeyDown={event => { if (event.key === 'Escape') close(); }} onClick={event => { if (event.target === event.currentTarget) close(); }}>
        <div className="sdk-result-card">
          <header className="sdk-team-head"><h2>{title} <small>({here.length})</small></h2><button type="button" className="sdk-icon" autoFocus aria-label={t('Close', 'إغلاق')} onClick={close}><X size={17} /></button></header>
          {!here.length && <p>{t('Nobody at this moment', 'لا أحد في هذه اللحظة')}</p>}
          <ul className="sdk-rows">{here.map(row => <li key={row.id}>
            <div><b><bdi>{row.title || row.page}</bdi></b><small><bdi dir="ltr">{row.page}</bdi></small></div>
            <span className="sdk-here-time">{long(row.since)}</span>
          </li>)}</ul>
        </div>
      </div>}
    </section>
  );
}

const PLACES = [[190, 116, 1.75], [118, 124, 1.3], [262, 124, 1.3]] as const;
/** A laptop with as many people on its screen as there are on the pages, three at most. The words next to it say the number. */
const Laptop = ({ people }: { people: number }) => (
  <svg className="sdk-laptop" viewBox="0 0 380 206" width="138" aria-hidden="true" data-on={people > 0}>
    <defs><linearGradient id="sdk-laptop-screen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--sac-violet)" /><stop offset="1" stopColor="var(--sac-night)" /></linearGradient></defs>
    <rect x="52" y="8" width="276" height="170" rx="14" fill="var(--sac-night)" /><rect x="62" y="18" width="256" height="150" rx="7" fill="url(#sdk-laptop-screen)" />
    {PLACES.map(([x, y, size], at) => <g key={x} transform={`translate(${x} ${y}) scale(${size})`} fill={at ? 'var(--sac-lilac)' : 'var(--sac-white)'} opacity={at < Math.min(people, 3) ? 1 : 0.22}><circle cy="-15" r="9" /><path d="M-17 14c0-12 7-18 17-18s17 6 17 18z" /></g>)}
    {people > 0 && <><circle className="sdk-laptop-ring" cx="294" cy="42" r="14" fill="none" stroke="#22C55E" strokeWidth="3" /><circle cx="294" cy="42" r="8" fill="#22C55E" /></>}
    <path d="M22 180h336c0 12-9 20-22 20H44c-13 0-22-8-22-20z" fill="var(--sac-lilac)" /><rect x="160" y="180" width="60" height="6" rx="3" fill="var(--sac-violet)" opacity=".45" />
  </svg>
);
