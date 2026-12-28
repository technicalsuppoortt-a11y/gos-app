import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { BookOpen, Check, Download, FileText, Film, Globe, Image, LayoutTemplate, ListOrdered, Loader2, NotebookPen, RefreshCw, ScanText, Search } from 'lucide-react';
import { gosApi, type GosSource } from '../../backend/gosApi';
import { useCopy } from './copy';
import { askDesk, blanksIn, saveDesk, saveKnowledge, type AgentSettings, type DeskSettings, type FolderItem } from './desk';
import { deskError } from './deskText';
import { BLANK, plainWords, when } from './format';
import { Row, Switch } from './SettingsParts';
import { openPlaces } from './templates';
import { filesOf, knownOf } from './useFileReader';

type Guide = { name: string; texts: { id: string; title: { en: string; ar: string }; en: string; ar: string }[] };
type Found = { name: string; text: string };
type Part = 'platform' | 'files' | 'items' | 'page' | 'script' | 'base';
const MOST_TEXTS = 60, ITEM_LETTERS = 20_000;

/** One text the assistant knows, closed until somebody wants to read it. */
const Text = ({ name, text, state, onOpen, children }: { name: string; text?: string; state?: ReactNode; onOpen?: () => void; children?: ReactNode }) => (
  <details onToggle={event => { if (event.currentTarget.open) onOpen?.(); }}><summary><bdi>{name}</bdi>{state && <small>{state}</small>}</summary>{text !== undefined && <p dir="auto">{text}</p>}{children}</details>
);

/** Everything the assistant can answer from, in one place: each part says how much there is, and opens to the very words it uses. */
export function KnowsCard({ desk, value, reading, onPlatform }: { desk: DeskSettings; value: AgentSettings; /** The file that is being read now. */ reading: string; onPlatform: (on: boolean) => void }) {
  const { t, language } = useCopy();
  const [guide, setGuide] = useState<Guide | null>(null);
  const [guideError, setGuideError] = useState('');
  const base = useKnowledgeBase(desk);
  useEffect(() => {
    let here = true;
    askDesk<Guide>('platformGuide').then(loaded => { if (here) setGuide(loaded); }, failure => { if (here) setGuideError(deskError(failure, t)); });
    return () => { here = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  }, []);

  const files = filesOf(desk), known = files.filter(item => item.ai !== false && isKnown(desk, item)), waiting = files.filter(item => item.ai !== false && knownOf(desk, item)?.draft);
  const shows = desk.items.filter(item => item.kind === 'slide' || item.kind === 'offer'), used = shows.filter(item => item.ai !== false && !blanksIn(item).length);
  const page = [value.opening, value.business, value.policies, value.rules].filter(text => text.trim()).length + value.questions.length, copied = desk.knowledge?.texts ?? [];
  const [part, setPart] = useState<Part>(() => (waiting.length ? 'files' : value.platform || desk.sells ? 'platform' : 'page'));
  const parts: { key: Part; icon: typeof FileText; name: string; count: string; good: boolean; wait?: boolean }[] = [
    { key: 'platform', icon: Globe, name: t('The platform', 'المنصة'), count: !value.platform ? t('Off', 'مغلق') : guide ? t('Topics: {count}', 'المواضيع: {count}', { count: guide.texts.length }) : t('On', 'مفعّل'), good: value.platform },
    { key: 'files', icon: FileText, name: t('Sales files', 'ملفات المبيعات'), count: reading ? t('Reading a file now', 'يقرأ ملفًا الآن') : waiting.length ? t('To check: {count}', 'تحتاج مراجعتك: {count}', { count: waiting.length }) : t('{used} of {most}', '{used} من {most}', { used: known.length, most: files.length }), good: known.length > 0, wait: waiting.length > 0 },
    { key: 'items', icon: LayoutTemplate, name: t('Slides and offers', 'الشرائح والعروض'), count: t('{used} of {most}', '{used} من {most}', { used: used.length, most: shows.length }), good: used.length > 0 },
    { key: 'page', icon: NotebookPen, name: t('What you wrote here', 'ما كتبته هنا'), count: t('Texts: {count}', 'النصوص: {count}', { count: page }), good: page > 0 },
    { key: 'script', icon: ListOrdered, name: t('Sales script', 'نص المبيعات'), count: t('Steps: {count}', 'الخطوات: {count}', { count: desk.script.length }), good: desk.script.length > 0 },
    { key: 'base', icon: BookOpen, name: t('Knowledge Base', 'قاعدة المعرفة'), count: base.busy || t('Texts: {count}', 'النصوص: {count}', { count: copied.length }), good: copied.length > 0 },
  ];

  return (
    <section className="sac-card sdk-knows">
      <h2>{t('Everything it knows', 'كل ما يعرفه')}</h2>
      <p>{t('The assistant answers only from these texts. Choose a part to read every word of it.', 'يجيب المساعد من هذه النصوص فقط. اختر جزءًا لتقرأ كل كلمة فيه.')}</p>
      <div className="sdk-knows-parts" role="group" aria-label={t('Everything it knows', 'كل ما يعرفه')}>
        {parts.map(({ key, icon: Icon, name, count, good, wait }) => <button key={key} type="button" aria-pressed={part === key} data-state={wait ? 'wait' : good ? 'good' : 'empty'} onClick={() => setPart(key)}><Icon size={18} aria-hidden="true" /><b>{name}</b><span>{count}</span></button>)}
      </div>
      <div className="sdk-knows-part">
        {part === 'platform' && <PlatformPart guide={guide} error={guideError} on={value.platform} onChange={onPlatform} />}
        {part === 'files' && <FilesPart desk={desk} reading={reading} />}
        {part === 'items' && <ItemsPart items={shows} desk={desk} />}
        {part === 'page' && <PagePart value={value} />}
        {part === 'script' && <div className="sdk-guide">{desk.script.map((step, at) => <Text key={at} name={`${at + 1}. ${step.title}`} text={step.text} />)}{!desk.script.length && <p className="sdk-none">{t('No steps yet. Add them in the Sales folder, or start from a ready template there.', 'لا توجد خطوات بعد. أضفها في مجلد المبيعات، أو ابدأ من قالب جاهز هناك.')}</p>}</div>}
        {part === 'base' && <BasePart desk={desk} base={base} />}
      </div>
      <FindIt desk={desk} value={value} language={language} />
    </section>
  );
}
const isKnown = (desk: DeskSettings, item: FolderItem) => { const row = knownOf(desk, item); return Boolean(row?.letters && !row.draft && !row.problem); };

/** For an account that sells the platform itself: its assistant then knows every tool, price and rule of it. */
function PlatformPart({ guide, error, on, onChange }: { guide: Guide | null; error: string; on: boolean; onChange: (on: boolean) => void }) {
  const { t, language } = useCopy();
  // The guide is written in two languages. The assistant itself answers in the visitor's.
  const words = language === 'ar' ? 'ar' : 'en';
  const file = guide && `data:text/markdown;charset=utf-8,${encodeURIComponent(`# ${guide.name}\n\n${guide.texts.map(row => `## ${row.title[words]}\n\n${row[words]}`).join('\n\n')}\n`)}`;
  return <>
    <Row title={t('It knows the whole platform', 'يعرف المنصة كلها')} text={t('For an account that sells this platform. It can answer about every tool, the plans and prices, payment, and what is not ready yet.', 'للحساب الذي يبيع هذه المنصة. يستطيع الإجابة عن كل أداة، والباقات والأسعار، والدفع، وما لم يجهز بعد.')}><Switch on={on} label={t('It knows the whole platform', 'يعرف المنصة كلها')} onChange={onChange} /></Row>
    {error && <p className="sac-error" role="alert">{error}</p>}
    {!guide && !error && <p className="sdk-loading" role="status"><Loader2 size={20} className="sac-spin" />{t('Loading', 'جارٍ التحميل')}</p>}
    {guide && <>
      <div className="sdk-guide" data-off={!on}>{guide.texts.map(row => <Text key={row.id} name={row.title[words]} text={row[words]} />)}</div>
      {file && <div className="sdk-row-actions"><a className="sac-secondary" download={`${guide.name}-${words}.md`} href={file}><Download size={16} />{t('Download as a file', 'نزّله كملف')}</a></div>}
    </>}
  </>;
}

/** What stands in the PDFs, pictures and films of the Sales folder. The AI reads new ones by itself; a person checks the text before it counts. */
function FilesPart({ desk, reading }: { desk: DeskSettings; reading: string }) {
  const { t } = useCopy();
  const [editing, setEditing] = useState<{ item: FolderItem; text: string; read: boolean } | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const files = filesOf(desk), closed = files.filter(item => item.ai === false);
  const run = async (id: string, action: () => Promise<void>) => { setBusy(id); setError(''); try { await action(); } catch (failure) { setError(deskError(failure, t)); } finally { setBusy(''); } };
  const read = (item: FolderItem) => run(item.id, async () => { const { text, waiting } = await askDesk<{ text: string; waiting?: boolean }>('itemText', { act: 'read', item: item.id }); if (!waiting) setEditing({ item, text, read: true }); });
  const open = (item: FolderItem) => run(item.id, async () => { const { text, draft } = await askDesk<{ text: string; draft?: boolean }>('itemText', { act: 'get', item: item.id }); setEditing({ item, text, read: Boolean(draft) }); });
  const save = () => editing && run(editing.item.id, async () => { await askDesk('itemText', { act: 'save', item: editing.item.id, text: editing.text }); setEditing(null); });
  const allow = (ids: string[]) => run(ids[0], () => saveDesk({ items: desk.items.map(item => (ids.includes(item.id) ? { ...item, ai: true } : item)) }));
  return <>
    <p>{t('The AI reads new PDFs, pictures, text files and films by itself. A file costs less than one cent, a film about one cent a minute, up to 20 minutes. It uses a text only after you have checked it.', 'يقرأ الذكاء الاصطناعي ملفات PDF والصور والنصوص والفيديوهات الجديدة وحده. الملف يكلف أقل من سنت واحد، والفيديو حوالي سنت لكل دقيقة حتى 20 دقيقة. ولا يستخدم أي نص إلا بعد أن تراجعه.')}</p>
    {!files.length && <p className="sdk-none">{t('No files yet. Add them in the Sales folder from Media Storage.', 'لا توجد ملفات بعد. أضفها في مجلد المبيعات من مكتبة الوسائط.')}</p>}
    {closed.length > 1 && <div className="sdk-row-actions"><button type="button" className="sac-secondary" disabled={Boolean(busy)} onClick={() => void allow(closed.map(item => item.id))}><Check size={16} />{t('Let the AI use all files', 'اسمح للمساعد باستخدام كل الملفات')}</button></div>}
    {files.length > 0 && <ul className="sdk-rows">{files.map(item => {
      const saved = knownOf(desk, item), old = !saved && (desk.knowledge?.items ?? []).some(row => row.id === item.id), Icon = item.kind === 'image' ? Image : item.kind === 'video' ? Film : FileText, watching = Boolean(saved?.waiting), now = reading === item.id || busy === item.id || watching;
      const good = isKnown(desk, item), state = item.ai === false ? t('The AI may not use this file yet', 'غير مسموح للمساعد باستخدام هذا الملف بعد') : reading === item.id ? t('The AI is reading it now', 'يقرؤه الذكاء الاصطناعي الآن')
        : watching ? t('The AI is watching this film. It takes a few minutes, and you can leave this page.', 'يشاهد الذكاء الاصطناعي هذا الفيديو. يستغرق ذلك بضع دقائق، ويمكنك ترك هذه الصفحة.')
        : saved?.draft && saved.heard ? t('Heard, not seen: only the spoken words are in it. Check the text, then the assistant uses it.', 'سمعه ولم يره: فيه الكلام المنطوق فقط. راجع النص ثم يستخدمه المساعد.')
        : saved?.draft ? t('Read. Check the text, then the assistant uses it.', 'تمت قراءته. راجع النص ثم يستخدمه المساعد.') : saved?.problem ? deskError({ details: { reason: saved.problem } }, t)
        : saved ? t('It knows this file. Letters: {count}', 'يعرف هذا الملف. الحروف: {count}', { count: saved.letters.toLocaleString('en-US') }) : old ? t('The file has changed. Read it again.', 'تغير الملف. اقرأه مرة أخرى.') : t('It does not know this file yet', 'لا يعرف هذا الملف بعد');
      return <li key={item.id}>
        <span className="slv-file-icon">{now ? <Loader2 size={18} className="sac-spin" /> : <Icon size={18} />}</span>
        <div><b><bdi>{item.title}</bdi></b><small data-old={!good}>{state}</small></div>
        <div className="sdk-row-actions">
          {item.ai === false ? <button type="button" className="sac-secondary" disabled={Boolean(busy)} onClick={() => void allow([item.id])}><Check size={16} />{t('Let the AI use it', 'اسمح للمساعد باستخدامه')}</button> : <>
            {!saved?.draft && !now && <button type="button" className="sac-secondary" disabled={Boolean(busy || reading)} onClick={() => void read(item)}><ScanText size={16} />{good ? t('Read it again', 'اقرأه من جديد') : t('Read with AI', 'اقرأه بالذكاء الاصطناعي')}</button>}
            <button type="button" className={saved?.draft ? 'sac-primary' : 'sdk-text'} disabled={Boolean(busy) || now} onClick={() => void open(item)}>{saved?.draft ? t('Check the text', 'راجع النص') : good ? t('See the text', 'شاهد النص') : t('Write it yourself', 'اكتبه بنفسك')}</button>
          </>}
        </div>
        {editing?.item.id === item.id && <div className="sdk-form sdk-file-text">
          {editing.read && <p className="sdk-info">{t('Check every price and date against the file, then save. The assistant says what is written here.', 'راجع كل سعر وتاريخ مع الملف ثم احفظ. يقول المساعد ما هو مكتوب هنا.')} <a href={item.url} target="_blank" rel="noopener noreferrer">{t('Open the file', 'افتح الملف')}</a></p>}
          <label>{t('What stands in the file', 'ما هو مكتوب في الملف')}<textarea rows={10} autoFocus maxLength={ITEM_LETTERS} dir="auto" value={editing.text} onChange={event => setEditing({ ...editing, text: event.target.value })} /></label>
          <footer><button type="button" className="sac-primary" disabled={Boolean(busy)} onClick={() => void save()}><Check size={16} />{editing.read ? t('It is correct, use it', 'النص صحيح، استخدمه') : t('Save this text', 'احفظ هذا النص')}</button><button type="button" className="sac-secondary" onClick={() => setEditing(null)}>{t('Cancel', 'إلغاء')}</button></footer>
        </div>}
      </li>;
    })}</ul>}
    {error && <p className="sac-error" role="alert">{error}</p>}
  </>;
}

/** The slides and offers, with the words the assistant reads on them, and one switch for each. */
function ItemsPart({ items, desk }: { items: FolderItem[]; desk: DeskSettings }) {
  const { t } = useCopy();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const allow = async (id: string, ai: boolean) => { setBusy(true); setError(''); try { await saveDesk({ items: desk.items.map(item => (item.id === id ? { ...item, ai } : item)) }); } catch (failure) { setError(deskError(failure, t)); } finally { setBusy(false); } };
  const text = (item: FolderItem) => [item.price, ...(item.lines ?? []).map(line => [line.label, line.value].filter(Boolean).join(item.look === 'compare' ? ' → ' : ': ')), item.body].filter(Boolean).join('\n');
  return <>
    {!items.length && <p className="sdk-none">{t('Nothing here yet. Add slides and offers in the Sales folder, or start from a ready template there.', 'لا يوجد شيء بعد. أضف شرائح وعروضًا في مجلد المبيعات، أو ابدأ من قالب جاهز هناك.')}</p>}
    <div className="sdk-guide">{items.map(item => {
      const blanks = blanksIn(item), name = item.title.replace(BLANK, '$1');
      return <Text key={item.id} name={name} text={text(item)} state={blanks.length ? t('Fill in first: {blanks}', 'أكمل أولًا: {blanks}', { blanks: blanks.join(', ') }) : item.ai === false ? t('The AI may not show it', 'لا يعرضه المساعد') : t('The AI may show it', 'يمكن للمساعد عرضه')}>
        <Row title={t('The AI may show it', 'يمكن للمساعد عرضه')}><Switch on={item.ai !== false} label={t('The AI may show {name}', 'يمكن للمساعد عرض {name}', { name })} onChange={on => { if (!busy) void allow(item.id, on); }} /></Row>
      </Text>;
    })}</div>
    {error && <p className="sac-error" role="alert">{error}</p>}
  </>;
}

function PagePart({ value }: { value: AgentSettings }) {
  const { t } = useCopy();
  const texts: [string, string][] = [[t('First words', 'أول كلامه'), value.opening], [t('Your business', 'نشاطك'), value.business], [t('Booking, payment and refunds', 'الحجز والدفع والاسترداد'), value.policies], [t('What it must never say or promise', 'ما لا يجب أن يقوله أو يعد به'), value.rules], ...value.questions.map(({ q, a }): [string, string] => [q || t('Question', 'سؤال'), a])];
  return <>
    <p>{t('You change these texts further down on this page. A line with an open place is left out until you fill it in.', 'تعدل هذه النصوص في أسفل هذه الصفحة. السطر الذي فيه خانة مفتوحة لا يُستخدم حتى تكملها.')}</p>
    <div className="sdk-guide">{texts.map(([name, text], at) => { const open = openPlaces(name, text); return <Text key={at} name={name.replace(BLANK, '$1')} text={text || undefined} state={!text.trim() ? t('Empty', 'فارغ') : open.length > 0 && t('Fill in first: {blanks}', 'أكمل أولًا: {blanks}', { blanks: open.join(', ') })} />; })}</div>
  </>;
}

/** Copies the texts of the account's Knowledge Base, so the assistant can search them during a call. New and changed ones come along when this page opens. */
function useKnowledgeBase(desk: DeskSettings) {
  const { t } = useCopy();
  const [busy, setBusy] = useState('');
  const [left, setLeft] = useState<string[]>([]);
  const [error, setError] = useState('');
  const asked = useRef(false), about = desk.knowledge;
  const copy = useCallback(async (own?: GosSource[]) => {
    setError('');
    setLeft([]);
    setBusy(t('Reading your Knowledge Base', 'جارٍ قراءة قاعدة المعرفة'));
    try {
      const sources = own ?? (await gosApi.sources()).sources, ready = sources.filter(source => source.status === 'ready'), keep: string[] = [], empty: string[] = [];
      for (const [index, source] of ready.slice(0, MOST_TEXTS).entries()) {
        setBusy(t('Copying {at} of {count}', 'جارٍ نسخ {at} من {count}', { at: index + 1, count: Math.min(ready.length, MOST_TEXTS) }));
        const text = textOf(source) || textOf((await gosApi.source(source.id).catch(() => null))?.source), id = idOf(source);
        if (!text) { empty.push(source.name); continue; }
        await saveKnowledge({ save: { id, name: source.name.slice(0, 200), text } });
        keep.push(id);
      }
      await saveKnowledge({ keep });
      setLeft([...empty, ...ready.slice(MOST_TEXTS).map(source => source.name)]);
    } catch (failure) { setError(deskError(failure, t)); } finally { setBusy(''); }
  }, [t]);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    // An account without a Knowledge Base, or one that does not answer now, needs no message here.
    gosApi.sources().then(({ sources }) => {
      const ready = sources.filter(source => source.status === 'ready'), ids = new Set(ready.map(idOf)), since = about?.at ?? '';
      const changed = ready.some(source => !since || (source.updated_at ?? source.created_at ?? '') > since) || (about?.texts ?? []).some(row => !ids.has(row.id));
      if (changed) void copy(sources);
    }).catch(() => undefined);
  }, [about, copy]);
  return { busy, left, error, copy };
}

function BasePart({ desk, base: { busy, left, error, copy } }: { desk: DeskSettings; base: ReturnType<typeof useKnowledgeBase> }) {
  const { t, language } = useCopy();
  const [texts, setTexts] = useState<Record<string, string>>({});
  const copied = desk.knowledge?.texts ?? [], letters = copied.reduce((sum, row) => sum + row.letters, 0);
  const open = (id: string) => { if (texts[id] === undefined) askDesk<{ text: string }>('knowledge', { open: id }).then(({ text }) => setTexts(all => ({ ...all, [id]: text })), failure => setTexts(all => ({ ...all, [id]: deskError(failure, t) }))); };
  return <>
    <p>{t('New and changed texts of your Knowledge Base come along each time you open this page.', 'تُنسخ النصوص الجديدة والمعدلة من قاعدة المعرفة في كل مرة تفتح فيها هذه الصفحة.')}</p>
    {copied.length > 0 && <div className="sdk-guide">{copied.map(row => <Text key={row.id} name={row.name} text={texts[row.id] ?? '…'} onOpen={() => open(row.id)} />)}</div>}
    {!copied.length && !busy && <p className="sdk-none">{t('Your Knowledge Base has no texts yet.', 'لا توجد نصوص في قاعدة المعرفة بعد.')}</p>}
    {copied.length > 0 && desk.knowledge && <small>{t('Texts: {count}. Letters: {letters}. Copied {time}.', 'النصوص: {count}. الحروف: {letters}. نُسخت {time}.', { count: copied.length, letters: letters.toLocaleString('en-US'), time: when(Date.parse(desk.knowledge.at ?? ''), language) })}</small>}
    {left.length > 0 && <p className="sdk-info">{t('No text could be read from these: {names}. Paste what matters into "Your business".', 'لم يُقرأ نص من هذه: {names}. ألصق المهم منها في "نشاطك".', { names: left.join(', ') })}</p>}
    {error && <p className="sac-error" role="alert">{error}</p>}
    <div className="sdk-row-actions"><button type="button" className="sac-secondary" disabled={Boolean(busy)} onClick={() => void copy()}>{busy ? <Loader2 size={16} className="sac-spin" /> : <RefreshCw size={16} />}{busy || t('Copy again', 'انسخ مرة أخرى')}</button></div>
  </>;
}
const textOf = (source: GosSource | null | undefined) => (source?.content ?? '').trim().slice(0, 100_000);
const idOf = (source: GosSource) => source.id.replace(/[^\w-]/g, '-').slice(0, 150);

/** Shows which texts the assistant would find for a question. It costs nothing, because no AI is asked. */
function FindIt({ desk, value, language }: { desk: DeskSettings; value: AgentSettings; language: string }) {
  const { t } = useCopy();
  const [question, setQuestion] = useState('');
  const [found, setFound] = useState<Found[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const find = async (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setBusy(true); setError('');
    try {
      const { reply } = await askDesk<{ reply: { found?: Found[] } }>('tryAgent', { agent: value, act: 'look_up', args: { question } });
      // These it always has in mind, so it does not look them up.
      const asked = [...new Set(plainWords(question).split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 2))];
      const lines = [[t('Your business', 'نشاطك'), value.business], [t('Booking, payment and refunds', 'الحجز والدفع والاسترداد'), value.policies], ...desk.script.map(step => [step.title, step.text])].flatMap(([name, text]) => text.split('\n').filter(line => !openPlaces(line).length).map(line => ({ name, text: line, hits: asked.filter(word => plainWords(line).includes(word)).length })));
      const most = Math.max(1, ...lines.map(line => line.hits));
      setFound([...lines.filter(line => line.hits === most).slice(0, 2), ...(reply.found ?? [])]);
    } catch (failure) { setFound(null); setError(deskError(failure, t)); } finally { setBusy(false); }
  };
  return (
    <form className="sdk-find" onSubmit={event => void find(event)}>
      <label htmlFor="sdk-find">{t('Would it find the answer?', 'هل سيجد الإجابة؟')}</label>
      <div><input id="sdk-find" type="search" required maxLength={300} dir={question ? 'auto' : language === 'ar' ? 'rtl' : 'ltr'} placeholder={t('How much does it cost?', 'كم السعر؟')} value={question} onChange={event => { setQuestion(event.target.value); setFound(null); }} /><button type="submit" className="sac-secondary" disabled={busy}>{busy ? <Loader2 size={16} className="sac-spin" /> : <Search size={16} />}{t('Search', 'ابحث')}</button></div>
      {error && <p className="sac-error" role="alert">{error}</p>}
      {found && <div role="status">{found.length ? <ul>{found.map((row, at) => <li key={at}><b><bdi>{row.name}</bdi></b><p dir="auto">{row.text}</p></li>)}</ul> : <p className="sdk-info">{t('It finds nothing about this. It would say so and offer to call a person. Write the answer under "Questions and doubts".', 'لا يجد شيئًا عن هذا. سيقول ذلك ويعرض طلب شخص. اكتب الإجابة في «الأسئلة والاعتراضات».')}</p>}</div>}
    </form>
  );
}
