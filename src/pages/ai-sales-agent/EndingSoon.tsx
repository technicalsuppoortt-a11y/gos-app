import { useEffect, useState } from 'react';
import { AlarmClock, X } from 'lucide-react';
import { useCopy } from './copy';
import { clock } from './format';
import { serverNow } from './serverClock';
import { every } from './steady';
import { chime } from './tone';

/** Everybody in a call is reminded twice before it reaches its longest time: this many seconds before the end. */
const FIRST = 5 * 60, LAST = 60, SHOWN_MS = 20_000;
export type Ending = { last: boolean; left: number; open: boolean; close: () => void };

/** Null until the first reminder. It opens with a soft sound, steps aside after 20 seconds on the screen, and comes back once for the last minute. `on`: they are in the call now. */
export function useEndingSoon(endsAt: number | undefined, on: boolean): Ending | null {
  const [left, setLeft] = useState(Infinity), [open, setOpen] = useState(false);
  useEffect(() => {
    if (!on || !endsAt) return;
    const look = () => setLeft(Math.max(0, Math.round((endsAt - serverNow()) / 1000)));
    look();
    const stop = every(1000, look);
    return () => { stop(); setLeft(Infinity); };
  }, [on, endsAt]);
  const mark = left <= LAST ? LAST : left <= FIRST ? FIRST : 0;
  useEffect(() => {
    if (!mark) return;
    chime();
    setOpen(true);
    let timer = 0;
    // Somebody who is on another tab hears it, and still finds it here when they come back.
    const count = () => { window.clearTimeout(timer); if (!document.hidden) timer = window.setTimeout(() => setOpen(false), SHOWN_MS); };
    count();
    document.addEventListener('visibilitychange', count);
    return () => { document.removeEventListener('visibilitychange', count); window.clearTimeout(timer); setOpen(false); };
  }, [mark]);
  return mark ? { last: mark === LAST, left, open, close: () => setOpen(false) } : null;
}

/** The reminder itself, on top of whatever they are looking at. `tip`: one more line, for the team. */
export function EndingSoon({ ending, tip }: { ending: Ending | null; tip?: string }) {
  const { t } = useCopy();
  if (!ending?.open) return null;
  return (
    <div className="slv-ending" data-last={ending.last}>
      <AlarmClock size={22} aria-hidden="true" />
      <p role="alert"><b>{ending.last ? t('This call ends within a minute.', 'تنتهي هذه المكالمة خلال دقيقة.') : t('This call ends within 5 minutes.', 'تنتهي هذه المكالمة خلال 5 دقائق.')}</b>{tip && <small>{tip}</small>}</p>
      <span dir="ltr" aria-hidden="true">{clock(ending.left)}</span>
      <button type="button" aria-label={t('Close', 'إغلاق')} onClick={ending.close}><X size={18} /></button>
    </div>
  );
}

/** What stays in the bar at the top after the reminder: the time that is left. */
export function TimeLeft({ ending }: { ending: Ending | null }) {
  const { t } = useCopy();
  if (!ending || ending.open) return null;
  const time = clock(ending.left);
  return <span className="slv-left" data-last={ending.last} role="timer" aria-label={t('Time left: {time}', 'الوقت المتبقي: {time}', { time })}><AlarmClock size={14} aria-hidden="true" /><bdi dir="ltr">{time}</bdi></span>;
}
