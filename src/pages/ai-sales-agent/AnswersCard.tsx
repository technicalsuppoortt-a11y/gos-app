import { useEffect, useState, type FormEvent } from 'react';
import { Check, Loader2, MessageCircleQuestion, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useAiOpen } from './aiOpen';
import { answerUse, askDesk, isOld, useDesk, type AnswerUse, type DeskSettings, type TeamAnswer } from './desk';
import { deskError } from './deskText';
import { useCopy } from './copy';
import { dateText } from './format';

const today = () => new Date().toISOString();
const blank = (): TeamAnswer => ({ id: crypto.randomUUID().slice(0, 12), title: '', hint: '', fact: '', checkedAt: today() });

/** What customers often say, and a short hint for each. Where it is open the AI can write a first version, and a manager approves every row. */
export function AnswersCard({ desk, busy, save }: { desk: DeskSettings; busy: boolean; save: (patch: Partial<DeskSettings>) => Promise<boolean> }) {
  const { t, language } = useCopy(), withAi = useAiOpen();
  const { deskId } = useDesk();
  const [editing, setEditing] = useState<TeamAnswer | null>(null);
  const [removing, setRemoving] = useState('');
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const [use, setUse] = useState<Map<string, AnswerUse>>(new Map());
  useEffect(() => {
    let open = true;
    answerUse(deskId).then(counts => { if (open) setUse(counts); }).catch(() => undefined);
    return () => { open = false; };
  }, [deskId]);

  const answers = [...desk.answers].sort((a, b) => Number(Boolean(b.draft)) - Number(Boolean(a.draft)));
  const drafts = answers.filter(row => row.draft).length;
  const put = (row: TeamAnswer) => save({ answers: desk.answers.some(old => old.id === row.id) ? desk.answers.map(old => (old.id === row.id ? row : old)) : [...desk.answers, row] });
  const approve = ({ draft: _draft, ...row }: TeamAnswer) => ({ ...row, checkedAt: today() });
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (editing && await put(approve(editing))) setEditing(current => (current === editing ? null : current));
  };
  const draft = async () => {
    setWriting(true);
    setNote(null);
    try {
      const { added } = await askDesk<{ added: number }>('draftAnswers', { language });
      setNote({ bad: false, text: added ? t('{count} drafts are ready. Read each one, then approve or remove it.', '{count} مسودات جاهزة. اقرأ كل واحدة ثم وافق عليها أو أزلها.', { count: added }) : t('The AI found nothing new to add.', 'لم يجد الذكاء الاصطناعي شيئًا جديدًا يضيفه.') });
    } catch (error) { setNote({ bad: true, text: deskError(error, t) }); } finally { setWriting(false); }
  };

  return (
    <section className="sac-card">
      <div className="sdk-section-head">
        <div><h2>{t('Answers for your team', 'إجابات لفريقك')}</h2><p>{t('What customers often say, and a short hint for each. Your team finds them during a call. The customer never sees them.', 'ما يقوله العملاء كثيرًا، مع تلميح قصير لكل منها. يجدها فريقك أثناء المكالمة ولا يراها العميل أبدًا.')}</p></div>
        <div className="sdk-row-actions">
          {withAi && <button type="button" className="sac-secondary" disabled={writing || busy} onClick={() => void draft()}>{writing ? <Loader2 size={16} className="sac-spin" /> : <Sparkles size={16} />}{writing ? t('Writing…', 'جارٍ الكتابة…') : t('Draft answers with AI', 'اكتب مسودات بالذكاء الاصطناعي')}</button>}
          <button type="button" className="sac-primary" onClick={() => setEditing(blank())}><Plus size={16} />{t('Add an answer', 'أضف إجابة')}</button>
        </div>
      </div>
      {note && <p className={note.bad ? 'sac-error' : 'sdk-info'} role={note.bad ? 'alert' : 'status'}>{note.text}</p>}
      {drafts > 0 && (!note || note.bad) && <p className="sdk-info">{t('Drafts wait for you: {count}. Your team sees an answer only after you approve it.', 'مسودات في انتظارك: {count}. لا يرى فريقك الإجابة إلا بعد موافقتك.', { count: drafts })}</p>}
      {!answers.length && !editing && <p className="sdk-none">{!withAi ? t('No answers yet. Start with "It is too expensive".', 'لا توجد إجابات بعد. ابدأ بـ "السعر مرتفع".') : t('No answers yet. Start with "It is too expensive". The AI uses only your script, your sales folder and what you told the AI assistant.', 'لا توجد إجابات بعد. ابدأ بـ "السعر مرتفع". يستخدم الذكاء الاصطناعي فقط نص المبيعات ومجلد المبيعات وما كتبته للمساعد الذكي.')}</p>}
      {answers.length > 0 && <ul className="sdk-rows sdk-answers">{answers.map(row => {
        const used = use.get(row.id);
        return <li key={row.id} data-draft={row.draft}>
          <span className="slv-file-icon"><MessageCircleQuestion size={18} /></span>
          <div>
            <b dir="auto">{row.title}</b><p dir="auto">{row.hint}</p>{row.fact && <p dir="auto" className="sdk-fact">{row.fact}</p>}
            <small data-old={!row.draft && isOld(row)}>{row.draft ? t('Draft by AI', 'مسودة من الذكاء الاصطناعي') : [isOld(row) ? t('Last checked {date}. Is it still right?', 'آخر مراجعة {date}. هل ما زالت صحيحة؟', { date: dateText(row.checkedAt, language) }) : t('Checked {date}', 'رُوجعت {date}', { date: dateText(row.checkedAt, language) }), used && t('used in {calls} calls, {won} of them won', 'استُخدمت في {calls} مكالمات، نجح منها {won}', { calls: used.calls, won: used.won })].filter(Boolean).join(' · ')}</small>
          </div>
          <div className="sdk-row-actions">
            {(row.draft || isOld(row)) && <button type="button" className="sac-secondary" disabled={busy} onClick={() => { setNote(null); void put(approve(row)); }}><Check size={16} />{row.draft ? t('Approve', 'موافقة') : t('Still right', 'ما زالت صحيحة')}</button>}
            <button type="button" className="sdk-icon" aria-label={t('Edit {name}', 'تعديل {name}', { name: row.title })} onClick={() => setEditing(row)}><Pencil size={16} /></button>
            {removing === row.id ? <button type="button" className="sdk-danger" autoFocus onBlur={() => setRemoving('')} onClick={() => { setRemoving(''); void save({ answers: desk.answers.filter(old => old.id !== row.id) }); }}>{t('Remove?', 'إزالة؟')}</button>
              : <button type="button" className="sdk-icon" disabled={busy} aria-label={t('Remove {name}', 'إزالة {name}', { name: row.title })} onClick={() => setRemoving(row.id)}><Trash2 size={16} /></button>}
          </div>
        </li>;
      })}</ul>}
      {editing && <form className="sdk-form" onSubmit={event => void submit(event)}>
        <label>{t('What the customer says', 'ماذا يقول العميل')}<input required autoFocus maxLength={120} dir="auto" placeholder={t('It is too expensive', 'السعر مرتفع')} value={editing.title} onChange={event => setEditing({ ...editing, title: event.target.value })} /></label>
        <label>{t('Short hint', 'تلميح قصير')}<textarea required rows={3} maxLength={400} dir="auto" placeholder={t('Ask what they compare it with, then show what is included.', 'اسأله بماذا يقارنه، ثم اعرض ما يشمله السعر.')} value={editing.hint} onChange={event => setEditing({ ...editing, hint: event.target.value })} /></label>
        <label>{t('A fact that helps (optional)', 'معلومة مفيدة (اختياري)')}<input maxLength={300} dir="auto" placeholder={t('The setup and the first month are in the price.', 'الإعداد والشهر الأول ضمن السعر.')} value={editing.fact} onChange={event => setEditing({ ...editing, fact: event.target.value })} /></label>
        <footer><button type="submit" className="sac-primary" disabled={busy}>{busy && <Loader2 size={16} className="sac-spin" />}{editing.draft ? t('Save and approve', 'حفظ وموافقة') : t('Save', 'حفظ')}</button><button type="button" className="sac-secondary" onClick={() => setEditing(null)}>{t('Cancel', 'إلغاء')}</button></footer>
      </form>}
    </section>
  );
}
