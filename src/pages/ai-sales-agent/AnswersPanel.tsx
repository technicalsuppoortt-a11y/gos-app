import { useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { useCopy } from './copy';
import { askDesk, isOld, type TeamAnswer } from './desk';
import { dateText, plainWords } from './format';

/** The team's answers during a call: search, and one press opens one. Only the salesperson sees this. */
export function AnswersPanel({ callId, answers }: { callId: string; answers: TeamAnswer[] }) {
  const { t, language } = useCopy();
  const [asked, setAsked] = useState('');
  const [open, setOpen] = useState('');
  const counted = useRef(new Set<string>());
  const rows = useMemo(() => {
    const words = plainWords(asked).split(' ').filter(Boolean);
    return answers.map(row => ({ row, title: plainWords(row.title), all: plainWords(`${row.title} ${row.hint} ${row.fact}`) }))
      .filter(({ all }) => words.every(word => all.includes(word)))
      .sort((a, b) => Number(words.some(word => b.title.includes(word))) - Number(words.some(word => a.title.includes(word)))).map(({ row }) => row);
  }, [answers, asked]);
  const press = (id: string) => {
    setOpen(current => (current === id ? '' : id));
    if (open === id || counted.current.has(id)) return;
    counted.current.add(id);
    void askDesk('usedAnswer', { callId, id }).catch(() => counted.current.delete(id));
  };
  return (
    <div className="sdk-find">
      <label><Search size={16} aria-hidden="true" /><input type="search" dir="auto" aria-label={t('Search the answers', 'ابحث في الإجابات')} placeholder={t('What did they say?', 'ماذا قال العميل؟')} value={asked} onChange={event => setAsked(event.target.value)} /></label>
      {!rows.length && <p className="sdk-none">{t('No answer about this yet.', 'لا توجد إجابة عن هذا بعد.')}</p>}
      <ul>{rows.map(row => <li key={row.id}>
        <button type="button" aria-expanded={open === row.id} onClick={() => press(row.id)}><b dir="auto">{row.title}</b><ChevronDown size={16} /></button>
        {open === row.id && <div><p dir="auto">{row.hint}</p>{row.fact && <p dir="auto" className="sdk-fact">{row.fact}</p>}{isOld(row) && <small>{t('Last checked {date}. Make sure before you promise anything.', 'آخر مراجعة {date}. تأكد قبل أن تعد بشيء.', { date: dateText(row.checkedAt, language) })}</small>}</div>}
      </li>)}</ul>
      <small>{t('Only you see this.', 'أنت فقط ترى هذا.')}</small>
    </div>
  );
}
