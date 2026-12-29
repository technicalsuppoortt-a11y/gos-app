import { useEffect, useState } from 'react';
import { Check, Loader2, Play, Sparkles } from 'lucide-react';
import { useCopy } from './copy';
import { askSuggestions, type DeskSettings, type Suggestion, type Suggestions } from './desk';
import { deskError } from './deskText';
import { when } from './format';
import { RecordingView } from './RecordingView';

/** What the team answered on recorded calls, proposed for the assistant. Each answer waits here until a manager takes it over, in their own words if they like. */
export function SuggestedAnswers({ desk, full, onUsed }: { desk: DeskSettings; /** There is no room for another question. */ full: boolean; onUsed: (row: { q: string; a: string }) => void }) {
  const { t, language } = useCopy();
  const [data, setData] = useState<Suggestions | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [news, setNews] = useState('');
  const [open, setOpen] = useState<Suggestion | null>(null);
  useEffect(() => {
    let here = true;
    askSuggestions('list').then(loaded => { if (here) setData(loaded); }, failure => { if (here) setError(deskError(failure, t)); });
    return () => { here = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  }, []);

  const run = async (name: string, work: () => Promise<void>) => { setBusy(name); setError(''); setNews(''); try { await work(); } catch (failure) { setError(deskError(failure, t)); } setBusy(''); };
  const change = (id: string, patch: Partial<Suggestion>) => setData(current => current && { ...current, rows: current.rows.map(row => (row.id === id ? { ...row, ...patch } : row)) });
  const leave = (id: string) => setData(current => current && { ...current, rows: current.rows.filter(row => row.id !== id) });
  const find = () => run('find', async () => {
    const next = await askSuggestions('find', { language });
    // What somebody is changing at this moment stays the way it is.
    setData(current => ({ ...next, rows: next.rows.map(row => current?.rows.find(one => one.id === row.id) ?? row) }));
    setNews(next.found ? t('Calls read: {calls}. New answers: {count}.', 'المكالمات التي قرأها: {calls}. إجابات جديدة: {count}.', { calls: next.looked ?? 0, count: next.found }) : t('Calls read: {calls}. Nothing new was found in them.', 'المكالمات التي قرأها: {calls}. لم يجد فيها شيئًا جديدًا.', { calls: next.looked ?? 0 }));
  });
  const use = (row: Suggestion) => run(row.id, async () => { const { q, a } = await askSuggestions<{ q: string; a: string }>('use', { id: row.id, q: row.q, a: row.a }); onUsed({ q, a }); leave(row.id); setNews(t('Added to Questions and doubts. The assistant uses it from now on.', 'أُضيفت إلى الأسئلة والاعتراضات. سيستخدمها المساعد من الآن.')); });
  const drop = (row: Suggestion) => run(row.id, async () => { await askSuggestions('drop', { id: row.id }); leave(row.id); });

  const rows = data?.rows ?? [], texts = desk.recording.on && desk.recording.text;
  return (
    <section className="sac-card sdk-suggested" aria-busy={busy === 'find'}>
      <div className="sdk-section-head">
        <div>
          <h2>{t('Suggested from your calls', 'اقتراحات من مكالماتك')}</h2>
          <p>{t('The AI reads the text of your recorded calls and suggests what your team answered. The assistant uses an answer only after you press "Use it".', 'يقرأ الذكاء الاصطناعي نص مكالماتك المسجلة ويقترح ما أجاب به فريقك. لا يستخدم المساعد أي إجابة إلا بعد أن تضغط «استخدمها».')}</p>
        </div>
        <button type="button" className="sac-secondary" disabled={!data?.allowed || !data.calls || Boolean(busy)} onClick={() => void find()}>{busy === 'find' ? <Loader2 size={16} className="sac-spin" /> : <Sparkles size={16} />}{t('Look for new answers', 'ابحث عن إجابات جديدة')}</button>
      </div>
      {error && <p className="sac-error" role="alert">{error}</p>}
      <p className="sdk-suggested-news" role="status">{busy === 'find' ? t('The AI is reading the calls. This can take a minute.', 'الذكاء الاصطناعي يقرأ المكالمات. قد يستغرق ذلك دقيقة.') : news && <><Check size={16} />{news}</>}</p>
      {rows.map(row => (
        <div key={row.id} className="sdk-suggestion">
          <label>{t('A customer asks or says', 'العميل يسأل أو يقول')}<input maxLength={300} dir="auto" value={row.q} onChange={event => change(row.id, { q: event.target.value })} /></label>
          <label>{t('The answer', 'الإجابة')}<textarea rows={3} maxLength={1000} dir="auto" value={row.a} onChange={event => change(row.id, { a: event.target.value })} /></label>
          <small>{t('From a call with {name}, {time}', 'من مكالمة مع {name}، {time}', { name: `\u2068${row.by || t('your team', 'فريقك')}\u2069`, time: when(row.at, language) })}</small>
          <div className="sdk-row-actions">
            <button type="button" className="sac-primary" disabled={Boolean(busy) || full || !row.q.trim() || !row.a.trim()} onClick={() => void use(row)}>{busy === row.id ? <Loader2 size={16} className="sac-spin" /> : <Check size={16} />}{t('Use it', 'استخدمها')}</button>
            <button type="button" className="sac-secondary" disabled={Boolean(busy)} onClick={() => void drop(row)}>{t('No, do not suggest it again', 'لا، لا تقترحها مرة أخرى')}</button>
            {row.callId && <button type="button" className="sdk-text" onClick={() => setOpen(row)}><Play size={15} />{t('Hear it in the call', 'اسمعها في المكالمة')}</button>}
          </div>
        </div>
      ))}
      {rows.length > 0 && full && <p className="sdk-info">{t('The assistant can have up to 40 questions. Remove one first.', 'يمكن للمساعد أن يحمل 40 سؤالًا كحد أقصى. احذف سؤالًا أولًا.')}</p>}
      {data && !rows.length && busy !== 'find' && !news && <p className="sdk-none">{!data.allowed ? t('The platform has switched off the text of calls, so the AI cannot read them.', 'أوقفت المنصة كتابة نص المكالمات، لذلك لا يستطيع الذكاء الاصطناعي قراءتها.')
        : data.calls ? t('Recorded calls it has not read yet: {count}', 'مكالمات مسجلة لم يقرأها بعد: {count}', { count: data.calls })
        : texts ? t('There are no new recorded calls with a text.', 'لا توجد مكالمات مسجلة جديدة لها نص.')
        : t('First switch on recording and the text of calls in Settings, under Recording and listening.', 'شغّل أولًا تسجيل المكالمات وكتابة نصها من الإعدادات، في «التسجيل والاستماع».')}</p>}
      {open && <RecordingView key={open.id} callId={open.callId} line={open.line} canManage={false} onClose={() => setOpen(null)} />}
    </section>
  );
}
