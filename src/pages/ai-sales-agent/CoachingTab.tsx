import { useEffect, useMemo, useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import { useCopy } from './copy';
import { loadCoaching, type CoachRow, type DeskSettings } from './desk';
import { deskError, outcomeName } from './deskText';
import { clock, when } from './format';
import { RecordingView, TalkBar } from './RecordingView';

const PERIODS = [7, 30, 90], FEW = 6;
type Quote = { callId: string; line: number; text: string; about?: string; repName: string; name: string; at: number };

/** One person's recorded calls, added up. */
function add(rows: CoachRow[]) {
  const sum = (value: (row: CoachRow) => number) => rows.reduce((total, row) => total + value(row), 0), written = rows.filter(row => row.text === 'done');
  return {
    calls: rows.length, seconds: sum(row => row.seconds), us: sum(row => row.talk.us), them: sum(row => row.talk.them), longest: Math.max(0, ...rows.map(row => row.talk.longest)),
    written: written.length, questions: written.reduce((total, row) => total + row.questions.length, 0), objections: written.reduce((total, row) => total + row.objections.length, 0),
  };
}

/** What happened on the recorded calls: who talked, what was asked, what held customers back. No marks and no ranking. */
export function CoachingTab({ desk, canManage }: { desk: DeskSettings; canManage: boolean }) {
  const { t, language } = useCopy();
  const [days, setDays] = useState(30);
  const [data, setData] = useState<{ all: boolean; rows: CoachRow[] } | null>(null);
  const [person, setPerson] = useState('');
  const [error, setError] = useState('');
  const [open, setOpen] = useState<{ callId: string; line?: number } | null>(null);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let on = true;
    setError('');
    loadCoaching(days).then(next => { if (on) setData(next); }).catch(failure => { if (on) setError(deskError(failure, t)); });
    return () => { on = false; };
  }, [days, again, t]);

  const people = useMemo(() => { const found = new Map<string, CoachRow[]>(); data?.rows.forEach(row => found.set(row.repUid, [...(found.get(row.repUid) ?? []), row])); return [...found].map(([uid, rows]) => ({ uid, name: rows[0].repName, rows })).sort((a, b) => a.name.localeCompare(b.name)); }, [data]);
  const rows = data?.rows.filter(row => !person || row.repUid === person) ?? [];
  const quotes = (key: 'questions' | 'objections'): Quote[] => rows.flatMap(row => row[key].map(item => ({ ...item, callId: row.callId, repName: row.repName, name: row.name, at: row.at })));
  const doubts = quotes('objections'), questions = quotes('questions'), withText = rows.some(row => row.text === 'done');

  return (
    <div className="sdk-coach-page">
      <div className="sdk-section-head">
        <div><h2>{t('Coaching', 'التدريب')}</h2><p>{t('What happened on recorded calls, to talk about together. There is no score for anyone.', 'ما حدث في المكالمات المسجلة، لمناقشته معًا. لا توجد درجات لأي شخص.')}</p></div>
        <div className="sdk-row-actions">
          {people.length > 1 && <select aria-label={t('Salesperson', 'موظف المبيعات')} value={person} onChange={event => setPerson(event.target.value)}><option value="">{t('Everyone', 'الجميع')}</option>{people.map(row => <option key={row.uid} value={row.uid}>{row.name}</option>)}</select>}
          <select aria-label={t('Period', 'الفترة')} value={days} onChange={event => { setData(null); setDays(Number(event.target.value)); }}>{PERIODS.map(count => <option key={count} value={count}>{t('Last {count} days', 'آخر {count} يومًا', { count })}</option>)}</select>
        </div>
      </div>
      {error && <p className="sac-error" role="alert">{error}</p>}
      {!data && !error && <p className="sdk-loading" role="status"><Loader2 size={22} className="sac-spin" />{t('Loading', 'جارٍ التحميل')}</p>}
      {data && !rows.length && <section className="sac-card"><p>{desk.recording.on ? desk.recording.ask ? t('No recorded calls in this period. A call is only recorded when the visitor says yes.', 'لا توجد مكالمات مسجلة في هذه الفترة. لا تُسجل المكالمة إلا إذا وافق الزائر.') : t('No recorded calls in this period.', 'لا توجد مكالمات مسجلة في هذه الفترة.') : canManage ? t('Recording is off. You can switch it on in Settings, under Recording and listening.', 'التسجيل متوقف. يمكنك تشغيله من الإعدادات، في التسجيل والاستماع.') : t('Recording is off.', 'التسجيل متوقف.')}</p></section>}
      {rows.length > 0 && <>
        <div className="sdk-people-cards">{people.filter(row => !person || row.uid === person).map(row => { const all = add(row.rows); return (
          <section key={row.uid} className="sac-card">
            <h3><bdi>{row.name}</bdi></h3>
            <TalkBar us={all.us} them={all.them} name={row.name} />
            <dl>
              <div><dt>{t('Recorded calls', 'مكالمات مسجلة')}</dt><dd>{all.calls}</dd></div>
              <div><dt>{t('Longest talk without a pause', 'أطول كلام متواصل')}</dt><dd dir="ltr">{clock(all.longest)}</dd></div>
              {all.written > 0 && <div><dt>{t('Questions asked in a call', 'الأسئلة في المكالمة الواحدة')}</dt><dd>{Math.round((all.questions / all.written) * 10) / 10}</dd></div>}
              {all.written > 0 && <div><dt>{t('Doubts customers had', 'اعتراضات العملاء')}</dt><dd>{all.objections}</dd></div>}
            </dl>
          </section>
        ); })}</div>
        {withText && <div className="sdk-quote-lists">
          <Quotes key={`doubts ${person} ${days}`} title={t('What held customers back', 'ما جعل العملاء يترددون')} none={t('No doubts were heard.', 'لم تُسمع أي اعتراضات.')} rows={doubts} onOpen={setOpen} />
          <Quotes key={`questions ${person} ${days}`} title={t('Questions your team asked', 'أسئلة طرحها فريقك')} none={t('No questions were heard.', 'لم تُسمع أي أسئلة.')} rows={questions} onOpen={setOpen} />
        </div>}
        <section className="sac-card">
          <h2>{t('Recorded calls', 'مكالمات مسجلة')}</h2>
          <div className="sac-table-wrap"><table className="sac-table sdk-calls">
            <thead><tr><th>{t('Customer', 'العميل')}</th><th>{t('Salesperson', 'موظف المبيعات')}</th><th>{t('Salesperson talked', 'نسبة كلام الموظف')}</th><th>{t('Length', 'المدة')}</th><th>{t('Result', 'النتيجة')}</th><th>{t('Time', 'الوقت')}</th><th><span className="sdk-hidden">{t('Listen', 'استمع')}</span></th></tr></thead>
            <tbody>{rows.map(row => <tr key={row.callId}>
              <td><bdi>{row.name || t('New visitor', 'زائر جديد')}</bdi></td><td><bdi>{row.repName}</bdi></td>
              <td dir="ltr">{row.talk.us + row.talk.them > 0 ? `${Math.round((row.talk.us / (row.talk.us + row.talk.them)) * 100)}%` : ''}</td><td dir="ltr">{clock(row.seconds)}</td>
              <td>{row.outcome ? outcomeName(row.outcome, t) : ''}</td><td>{when(row.at, language)}</td>
              <td><button type="button" className="sdk-text" onClick={() => setOpen({ callId: row.callId })}><Play size={15} />{t('Listen', 'استمع')}</button></td>
            </tr>)}</tbody>
          </table></div>
        </section>
      </>}
      {open && <RecordingView key={`${open.callId} ${open.line ?? ''}`} callId={open.callId} line={open.line} canManage={canManage} onClose={() => { setOpen(null); setAgain(value => value + 1); }} />}
    </div>
  );
}

function Quotes({ title, none, rows, onOpen }: { title: string; none: string; rows: Quote[]; onOpen: (place: { callId: string; line: number }) => void }) {
  const { t } = useCopy(), [all, setAll] = useState(false);
  return (
    <section className="sac-card">
      <h2>{title}</h2>
      {!rows.length && <p>{none}</p>}
      <ul className="sdk-quotes">{(all ? rows : rows.slice(0, FEW)).map(row => <li key={`${row.callId} ${row.line}`}><button type="button" onClick={() => onOpen(row)} aria-label={t('Hear it: {text}', 'استمع إليها: {text}', { text: row.text })}><Play size={14} aria-hidden="true" /><span>{row.about && <b dir="auto">{row.about}</b>}<q dir="auto">{row.text}</q><small><bdi>{row.repName}</bdi> · <bdi>{row.name || t('New visitor', 'زائر جديد')}</bdi></small></span></button></li>)}</ul>
      {rows.length > FEW && !all && <button type="button" className="sac-secondary sdk-more" onClick={() => setAll(true)}>{t('Show all {count}', 'عرض الكل ({count})', { count: rows.length })}</button>}
    </section>
  );
}
