import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { useCopy } from './copy';
import { answeredOn, lengthOf, loadResults, MOST_CALLS, useDesk, type CallRecord, type DayNumbers, type DeskSettings } from './desk';
import { deskError, everyLostReason, money, sourceName } from './deskText';
import { clock } from './format';

type Data = Awaited<ReturnType<typeof loadResults>>;
const share = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '–');
const won = (call: CallRecord) => call.result?.outcome === 'won';
const booked = (call: CallRecord) => won(call) || call.payment?.status === 'Paid' || call.booking?.status === 'Booked';
const sum = (days: DayNumbers[], field: Exclude<keyof DayNumbers, 'date'>) => days.reduce((total, day) => total + (day[field] ?? 0), 0);

/** Groups calls and counts what came of them, best first. */
function group(calls: CallRecord[], nameOf: (call: CallRecord) => string, lengthFor = lengthOf) {
  const rows = new Map<string, { name: string; calls: number; seconds: number; sales: number; value: number }>();
  for (const call of calls) {
    const name = nameOf(call), row = rows.get(name) ?? { name, calls: 0, seconds: 0, sales: 0, value: 0 };
    row.calls += 1;
    row.seconds += lengthFor(call);
    if (won(call)) { row.sales += 1; row.value += call.result?.value ?? 0; }
    rows.set(name, row);
  }
  return [...rows.values()].sort((a, b) => b.sales - a.sales || b.calls - a.calls);
}

export function ResultsTab({ desk }: { desk: DeskSettings }) {
  const { t, language } = useCopy();
  const { deskId, calls: open } = useDesk();
  const [count, setCount] = useState(30);
  const [asked, setAsked] = useState(0);
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    setBusy(true);
    setError('');
    loadResults(deskId, desk.timezone, count).then(next => { if (current) setData(next); }).catch(failure => { if (current) setError(deskError(failure, t)); }).finally(() => { if (current) setBusy(false); });
    return () => { current = false; };
  }, [deskId, desk.timezone, count, asked, t]);

  const view = useMemo(() => {
    if (!data) return null;
    const answered = data.calls.filter(call => call.answeredAt), lost = data.calls.filter(call => call.result?.outcome === 'lost');
    const reasons = everyLostReason(t).map(([key, name]) => ({ name, count: lost.filter(call => (call.result?.lostReason || 'Other') === key).length })).filter(row => row.count).sort((a, b) => b.count - a.count);
    const sales = answered.filter(won), kinds = { people: t('A person', 'شخص'), agent: t('The AI alone', 'المساعد الذكي وحده'), both: t('The AI, then a person', 'المساعد الذكي ثم شخص') };
    return {
      answered: data.days.reduce((total, day) => total + answeredOn(day), 0), byPeople: sum(data.days, 'answered'), missed: sum(data.days, 'missed'), presses: sum(data.days, 'presses'), waited: sum(data.days, 'waited'), seconds: sum(data.days, 'seconds') + sum(data.days, 'ai_seconds'),
      byAgent: sum(data.days, 'ai_answered'), handed: sum(data.days, 'ai_handed'),
      kinds: group(answered, call => kinds[!call.agent ? 'people' : call.repUid ? 'both' : 'agent']),
      blocked: sum(data.days, 'video_blocked'), connected: sum(data.days, 'video_connected'),
      quiet: { shown: sum(data.days, 'nudge_shown'), pressed: sum(data.days, 'nudge_pressed'), closed: sum(data.days, 'nudge_closed') },
      looks: { lively: { opened: sum(data.days, 'views_lively'), pressed: sum(data.days, 'presses_lively') }, quiet: { opened: sum(data.days, 'views_quiet'), pressed: sum(data.days, 'presses_quiet') } },
      views: sum(data.days, 'views'), booked: answered.filter(booked).length,
      sales: sales.length, value: sales.reduce((total, call) => total + (call.result?.value ?? 0), 0), talks: answered.length,
      reasons, team: group(answered.filter(call => call.repUid), call => call.repName || '–', call => call.seconds ?? 0), sources: group(data.calls, call => sourceName(call.source, t)).slice(0, 8),
    };
  }, [data, t]);

  const tile = (label: string, value: ReactNode, hint?: string) => <div className="sdk-tile"><span>{label}</span><b>{value}</b>{hint && <small>{hint}</small>}</div>;
  const live = open.filter(call => call.status === 'live' || call.status === 'ai').length;
  return (
    <>
      <div className="sdk-range">
        <div role="group" aria-label={t('Period', 'الفترة')}>{[1, 7, 30, 90].map(days => <button key={days} type="button" aria-pressed={count === days} onClick={() => setCount(days)}>{days === 1 ? t('Today', 'اليوم') : t('{count} days', '{count} يومًا', { count: days }).replace('7 يومًا', '7 أيام')}</button>)}</div>
        <button type="button" className="sdk-icon" aria-label={t('Refresh', 'تحديث')} disabled={busy} onClick={() => setAsked(value => value + 1)}>{busy ? <Loader2 size={17} className="sac-spin" /> : <RefreshCw size={17} />}</button>
      </div>
      {error && <p className="sac-error" role="alert">{error}</p>}
      {view && data && <>
        <div className="sdk-tiles">
          {tile(t('Live now', 'مباشر الآن'), live, t('Waiting: {count}', 'في الانتظار: {count}', { count: open.length - live }))}
          {tile(t('Calls', 'المكالمات'), view.answered + view.missed, t('Answered: {count} ({share})', 'تم الرد: {count} ({share})', { count: view.answered, share: share(view.answered, view.answered + view.missed) }))}
          {tile(t('Average wait', 'متوسط الانتظار'), <span dir="ltr">{view.byPeople ? clock(view.waited / view.byPeople) : '–'}</span>, t('Before a salesperson answers', 'قبل رد موظف المبيعات'))}
          {tile(t('Average call', 'متوسط المكالمة'), <span dir="ltr">{view.answered ? clock(view.seconds / view.answered) : '–'}</span>)}
          {tile(t('Sales', 'المبيعات'), view.sales, t('{share} of answered calls', '{share} من المكالمات المردود عليها', { share: share(view.sales, view.talks) }))}
          {tile(t('Sold', 'قيمة المبيعات'), <bdi>{money(view.value, desk.currency)}</bdi>)}
          {view.byAgent > 0 && tile(t('Answered by the AI', 'رد عليها المساعد الذكي'), view.byAgent, t('A person joined {count}', 'انضم شخص إلى {count}', { count: view.handed }))}
          {tile(t('Could not connect', 'تعذر الاتصال'), share(view.blocked, view.blocked + view.connected), t('Video blocked by the network: {count}', 'فيديو منعته الشبكة: {count}', { count: view.blocked }))}
        </div>
        <Steps view={view} />
        {(desk.page.lively && desk.page.compare || view.looks.quiet.opened > 0) && <Looks looks={view.looks} />}
        {count > 1 && <CallsChart days={data.days} language={language} />}
        {view.byAgent > 0 && <Table title={t('The AI and your team', 'المساعد الذكي وفريقك')} first={t('Who talked to them', 'من تحدث معهم')} rows={view.kinds} currency={desk.currency} length />}
        <div className="sdk-columns">
          <Table title={t('Team', 'الفريق')} first={t('Salesperson', 'موظف المبيعات')} rows={view.team} currency={desk.currency} length />
          <Table title={t('Where calls come from', 'مصادر المكالمات')} first={t('Source', 'المصدر')} rows={view.sources} currency={desk.currency} />
          <section className="sac-card"><h2>{t('Why people say no', 'لماذا يرفض العملاء')}</h2>
            {!view.reasons.length ? <p className="sdk-none">{t('No reasons saved in this period.', 'لا توجد أسباب مسجلة في هذه الفترة.')}</p> : <ul className="sdk-bars">{view.reasons.map(row => <li key={row.name}><span>{row.name}</span><i><b style={{ inlineSize: `${(row.count / view.reasons[0].count) * 100}%` }} /></i><em>{row.count}</em></li>)}</ul>}
          </section>
        </div>
        {data.calls.length === MOST_CALLS && <p className="sdk-info">{t('Team, sources and sales use the latest {count} calls of this period.', 'الفريق والمصادر والمبيعات محسوبة من أحدث {count} مكالمة في هذه الفترة.', { count: MOST_CALLS.toLocaleString('en') })}</p>}
      </>}
    </>
  );
}

/** How many people go on at each step, so the owner sees where they are lost. */
function Steps({ view }: { view: { quiet: { shown: number; pressed: number; closed: number }; views: number; presses: number; answered: number; booked: number } }) {
  const { t } = useCopy();
  const steps: [string, number][] = [
    [t('Opened the page', 'فتحوا الصفحة'), view.views], [t('Pressed the button', 'ضغطوا على الزر'), view.presses],
    [t('Got into a call', 'دخلوا المكالمة'), view.answered], [t('Booked or bought', 'حجزوا أو اشتروا'), view.booked],
  ];
  const most = Math.max(...steps.map(([, count]) => count));
  return (
    <section className="sac-card"><h2>{t('From the page to the sale', 'من الصفحة إلى البيع')}</h2>
      {!most ? <p className="sdk-none">{t('Nobody opened your page in this period.', 'لم يفتح أحد صفحتك في هذه الفترة.')}</p> : <>
        <p>{t('Each percentage compares a step with the one before it.', 'كل نسبة تقارن الخطوة بالخطوة التي قبلها.')}</p>
        <ol className="sdk-bars sdk-steps">{steps.map(([name, count], at) => { const before = at ? steps[at - 1][1] : 0; return <li key={name}><span>{name}</span><i><b style={{ inlineSize: `${(count / most) * 100}%` }} /></i><em>{count}</em><small>{at ? share(Math.min(count, before), before) : ''}</small></li>; })}</ol>
      </>}
      {view.quiet.shown > 0 && <p className="sdk-hint">{t('Quiet button: shown {shown} times, pressed {pressed} ({share}), closed {closed}.', 'الزر الهادئ: ظهر {shown} مرة، وضُغط {pressed} ({share})، وأُغلق {closed}.', { ...view.quiet, share: share(Math.min(view.quiet.pressed, view.quiet.shown), view.quiet.shown) })}</p>}
    </section>
  );
}

type Seen = { opened: number; pressed: number };
/** How sure we are that two shares really differ: the usual test for two proportions. Above 1.96, chance alone does this less than once in 20. */
const difference = (one: Seen, two: Seen) => { const all = (one.pressed + two.pressed) / (one.opened + two.opened), spread = Math.sqrt(all * (1 - all) * (1 / one.opened + 1 / two.opened)); return spread ? (one.pressed / one.opened - two.pressed / two.opened) / spread : 0; };
const ENOUGH = 100;

/** The page with movement beside the quiet one. */
function Looks({ looks }: { looks: { lively: Seen; quiet: Seen } }) {
  const { t } = useCopy(), rows: [string, Seen][] = [[t('Page with movement', 'صفحة متحركة'), looks.lively], [t('Quiet page', 'الصفحة الهادئة'), looks.quiet]];
  const rate = ({ opened, pressed }: Seen) => (opened ? Math.min(1, pressed / opened) : 0), most = Math.max(...rows.map(([, seen]) => rate(seen)));
  const few = Math.min(looks.lively.opened, looks.quiet.opened) < ENOUGH, by = few ? 0 : difference(looks.lively, looks.quiet);
  return (
    <section className="sac-card"><h2>{t('Which page brings more calls', 'أي صفحة تجلب مكالمات أكثر')}</h2>
      <ul className="sdk-bars sdk-looks">{rows.map(([name, seen]) => <li key={name}><span>{name}</span><i><b style={{ inlineSize: `${most ? (rate(seen) / most) * 100 : 0}%` }} /></i><em>{seen.opened ? `${(rate(seen) * 100).toFixed(1)}%` : '–'}</em><small>{t('{pressed} of {opened} pressed the button', '{pressed} من {opened} ضغطوا على الزر', seen)}</small></li>)}</ul>
      <p className="sdk-hint">{few ? t('Too early to tell. Wait until each page was opened {count} times.', 'من المبكر الحكم. انتظر حتى تُفتح كل صفحة {count} مرة.', { count: ENOUGH })
        : Math.abs(by) < 1.96 ? t('No clear difference yet. What you see may be chance.', 'لا يوجد فرق واضح حتى الآن. قد يكون ما تراه مصادفة.')
        : by > 0 ? t('The page with movement brings more calls. This is most likely not chance.', 'الصفحة المتحركة تجلب مكالمات أكثر، والأغلب أن هذا ليس مصادفة.') : t('The quiet page brings more calls. This is most likely not chance.', 'الصفحة الهادئة تجلب مكالمات أكثر، والأغلب أن هذا ليس مصادفة.')}</p>
    </section>
  );
}

function Table({ title, first, rows, currency, length }: { title: string; first: string; rows: ReturnType<typeof group>; currency: string; length?: boolean }) {
  const { t } = useCopy();
  return (
    <section className="sac-card"><h2>{title}</h2>
      {!rows.length ? <p className="sdk-none">{t('No calls in this period.', 'لا توجد مكالمات في هذه الفترة.')}</p> : <div className="sac-table-wrap"><table className="sac-table sdk-numbers">
        <thead><tr><th>{first}</th><th>{t('Calls', 'المكالمات')}</th>{length && <th>{t('Average', 'المتوسط')}</th>}<th>{t('Sales', 'المبيعات')}</th><th>{t('Rate', 'النسبة')}</th><th>{t('Sold', 'قيمة المبيعات')}</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.name}><td><bdi>{row.name}</bdi></td><td>{row.calls}</td>{length && <td>{clock(row.seconds / row.calls)}</td>}<td>{row.sales}</td><td>{share(row.sales, row.calls)}</td><td><bdi>{money(row.value, currency)}</bdi></td></tr>)}</tbody>
      </table></div>}
    </section>
  );
}

/** Answered and missed calls for each day. The same numbers are in a table for anyone who cannot use the chart. */
function CallsChart({ days, language }: { days: DayNumbers[]; language: string }) {
  const { t } = useCopy();
  const [at, setAt] = useState(-1);
  const top = Math.max(...days.map(day => answeredOn(day) + (day.missed ?? 0)));
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2500, 5000].find(size => size * 4 >= top) ?? Math.ceil(top / 4), most = step * 4;
  const name = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString(language === 'ar' ? 'ar-EG-u-nu-latn' : language === 'en' ? 'en-GB' : language, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const every = Math.ceil(days.length / 7), day = days[at];
  return (
    <section className="sac-card">
      <div className="sdk-section-head"><h2>{t('Calls each day', 'المكالمات كل يوم')}</h2>
        <ul className="sdk-legend"><li data-kind="answered">{t('Answered', 'تم الرد')}</li><li data-kind="missed">{t('Missed', 'فائتة')}</li></ul></div>
      {!top ? <p className="sdk-none">{t('No calls in this period.', 'لا توجد مكالمات في هذه الفترة.')}</p> : <>
        <div className="sdk-chart" onPointerLeave={() => setAt(-1)}>
          <div className="sdk-axis" aria-hidden="true">{[4, 3, 2, 1, 0].map(line => <span key={line}>{line * step}</span>)}</div>
          <div className="sdk-plot">
            <div className="sdk-days">{days.map((row, index) => <button key={row.date} type="button" tabIndex={-1} data-on={index === at} aria-label={`${name(row.date)}: ${t('Answered', 'تم الرد')} ${answeredOn(row)}, ${t('Missed', 'فائتة')} ${row.missed ?? 0}`} onPointerEnter={() => setAt(index)} onClick={() => setAt(index)}>
              {Boolean(row.missed) && <i data-kind="missed" style={{ blockSize: `${((row.missed ?? 0) / most) * 100}%` }} />}
              {Boolean(answeredOn(row)) && <i data-kind="answered" style={{ blockSize: `${(answeredOn(row) / most) * 100}%` }} />}
            </button>)}</div>
            {day && <div className="sdk-tip" role="status" style={{ insetInlineStart: `${Math.min(82, Math.max(2, ((at + 0.5) / days.length) * 100 - 8))}%` }}><b>{name(day.date)}</b><span data-kind="answered">{t('Answered', 'تم الرد')}<em>{answeredOn(day)}</em></span><span data-kind="missed">{t('Missed', 'فائتة')}<em>{day.missed ?? 0}</em></span></div>}
          </div>
          <div className="sdk-dates" aria-hidden="true">{days.map((row, index) => <span key={row.date}>{index % every === 0 ? name(row.date) : ''}</span>)}</div>
        </div>
        <details className="sdk-as-table"><summary>{t('Show as a table', 'عرض كجدول')}</summary><div className="sac-table-wrap"><table className="sac-table sdk-numbers"><thead><tr><th>{t('Day', 'اليوم')}</th><th>{t('Answered', 'تم الرد')}</th><th>{t('Missed', 'فائتة')}</th></tr></thead><tbody>{days.filter(row => answeredOn(row) || row.missed).reverse().map(row => <tr key={row.date}><td>{name(row.date)}</td><td>{answeredOn(row)}</td><td>{row.missed ?? 0}</td></tr>)}</tbody></table></div></details>
      </>}
    </section>
  );
}
