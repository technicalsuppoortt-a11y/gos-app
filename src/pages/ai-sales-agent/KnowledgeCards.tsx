import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { BookOpen, Check, Download, FileText, FileUp, Film, Globe, Image, LayoutTemplate, ListOrdered, Loader2, NotebookPen, RefreshCw, ScanText, Search } from 'lucide-react';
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
const MOST_TEXTS = 60, ITEM_LETTERS = 20_000, KNOWLEDGE_LETTERS = 100_000;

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
  const page = [value.opening, value.business, value.policies, value.rules].filter(text => text.trim()).length + value.questions.length, copied = desk.knowledge?.texts ?? [], lost = base.left.filter(row => row.why !== 'people');
  const [part, setPart] = useState<Part>(() => (waiting.length ? 'files' : value.platform || desk.sells ? 'platform' : 'page'));
  const parts: { key: Part; icon: typeof FileText; name: string; count: string; good: boolean; wait?: boolean }[] = [
    { key: 'platform', icon: Globe, name: t('The platform', 'المنصة'), count: !value.platform ? t('Off', 'مغلق') : guide ? t('Topics: {count}', 'المواضيع: {count}', { count: guide.texts.length }) : t('On', 'مفعّل'), good: value.platform },
    { key: 'files', icon: FileText, name: t('Sales files', 'ملفات المبيعات'), count: reading ? t('Reading a file now', 'يقرأ ملفًا الآن') : waiting.length ? t('To check: {count}', 'تحتاج مراجعتك: {count}', { count: waiting.length }) : t('{used} of {most}', '{used} من {most}', { used: known.length, most: files.length }), good: known.length > 0, wait: waiting.length > 0 },
    { key: 'items', icon: LayoutTemplate, name: t('Slides and offers', 'الشرائح والعروض'), count: t('{used} of {most}', '{used} من {most}', { used: used.length, most: shows.length }), good: used.length > 0 },
    { key: 'page', icon: NotebookPen, name: t('What you wrote here', 'ما كتبته هنا'), count: t('Texts: {count}', 'النصوص: {count}', { count: page }), good: page > 0 },
    { key: 'script', icon: ListOrdered, name: t('Sales script', 'نص المبيعات'), count: t('Steps: {count}', 'الخطوات: {count}', { count: desk.script.length }), good: desk.script.length > 0 },
    { key: 'base', icon: BookOpen, name: t('Knowledge Base', 'قاعدة المعرفة'), count: base.busy || (lost.length && !copied.length ? t('Without text: {count}', 'بلا نص: {count}', { count: lost.length }) : t('Texts: {count}', 'النصوص: {count}', { count: copied.length })), good: copied.length > 0, wait: lost.length > 0 && !copied.length },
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
    <p>{t('The AI reads new PDFs, pictures, text files and films by itself. A file costs less than one cent, a film about one to two cents a minute, up to 20 minutes. It uses a text only after you have checked it.', 'يقرأ الذكاء الاصطناعي ملفات PDF والصور والنصوص والفيديوهات الجديدة وحده. الملف يكلف أقل من سنت واحد، والفيديو من سنت إلى سنتين تقريبًا لكل دقيقة حتى 20 دقيقة. ولا يستخدم أي نص إلا بعد أن تراجعه.')}</p>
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

/** A file of the Knowledge Base, or one from this computer, whose text the assistant does not have, and why. */
type Left = { name: string; why: 'name' | 'people' | 'kind' | 'empty' | 'full'; text?: string };
// Texts that a manager gave to the assistant here. They are not in the Knowledge Base, so copying it again leaves them alone.
const OWN = 'own_', TEXT_FILE = /\.(txt|md|csv|json)$/i;
/** A name as it is compared: the Knowledge Base may put "[Category] " in front of it and may take the ending off. */
const plainName = (name: string) => name.replace(/^\[[^\]]*\]\s*/, '').replace(/(\.(txt|md|csv|json|pdf|docx|pptx))+$/i, '').trim().toLowerCase();
const ownId = (name: string) => OWN + [...plainName(name)].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) >>> 0, 7).toString(36);
/** Whether a text is a list of customers. The assistant would tell visitors what stands in it. */
const isPeople = (text: string) => [/[\w.+-]+@[\w-]+\.[\w.]+/g, /\+?\d[\d ().-]{8,}\d/g].some(kind => new Set(text.match(kind)).size >= 20);
/** The words of a text file. Excel on an Arabic computer writes the older Windows letters. */
async function wordsIn(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer()), wide = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  try { return new TextDecoder(wide, { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1256').decode(bytes); }
}

/** Copies the texts of the account's Knowledge Base, so the assistant can search them during a call. New and changed ones come along when this page opens. */
function useKnowledgeBase(desk: DeskSettings) {
  const { t } = useCopy();
  const [busy, setBusy] = useState('');
  const [missing, setMissing] = useState<Left[]>([]);
  const [error, setError] = useState('');
  const asked = useRef(false), about = desk.knowledge;
  const copy = useCallback(async (own?: GosSource[]) => {
    setError('');
    setBusy(t('Reading your Knowledge Base', 'جارٍ قراءة قاعدة المعرفة'));
    try {
      const sources = own ?? (await gosApi.sources()).sources, ready = sources.filter(source => source.status === 'ready'), had = about?.texts ?? [], given = had.filter(row => row.id.startsWith(OWN));
      const keep: string[] = [], names = new Set<string>(), left: Left[] = [], room = MOST_TEXTS - given.length;
      let news = 0;
      for (const [index, source] of ready.slice(0, room).entries()) {
        const id = idOf(source);
        // When the page opens, only what is new or has changed is read.
        if (own && isCopied(about, source)) { keep.push(id); names.add(plainName(source.name)); continue; }
        setBusy(t('Copying {at} of {count}', 'جارٍ نسخ {at} من {count}', { at: index + 1, count: Math.min(ready.length, room) }));
        const text = textOf(source) || textOf((await gosApi.source(source.id).catch(() => null))?.source);
        if (!text || isPeople(text)) { left.push({ name: source.name, why: text ? 'people' : 'name', text }); continue; }
        await saveKnowledge({ save: { id, name: source.name.slice(0, 200), text } });
        keep.push(id); names.add(plainName(source.name)); news += 1;
      }
      // A text given by hand makes way once the Knowledge Base brings its own.
      keep.push(...given.filter(row => !names.has(plainName(row.name))).map(row => row.id));
      if (!own || news || keep.length !== had.length) await saveKnowledge({ keep });
      setMissing([...left, ...ready.slice(room).map(({ name }): Left => ({ name, why: 'full' }))]);
    } catch (failure) { setError(deskError(failure, t)); } finally { setBusy(''); }
  }, [t, about]);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    // An account without a Knowledge Base, or one that does not answer now, needs no message here.
    gosApi.sources().then(({ sources }) => {
      const ready = sources.filter(source => source.status === 'ready'), ids = new Set(ready.map(idOf));
      if (ready.some(source => !isCopied(about, source)) || (about?.texts ?? []).some(row => !row.id.startsWith(OWN) && !ids.has(row.id))) void copy(sources);
    }).catch(() => undefined);
  }, [about, copy]);
  /** Gives texts to the assistant that the Knowledge Base did not. `sure`: the manager says that it is no list of customers. */
  const give = async (rows: { name: string; text: string }[], refused: Left[] = [], sure = false) => {
    setError(''); setBusy(t('Saving', 'جارٍ الحفظ'));
    try {
      const keep = new Set((about?.texts ?? []).map(row => row.id)), left = [...refused];
      for (const row of rows) {
        const text = row.text.trim().slice(0, KNOWLEDGE_LETTERS), id = ownId(row.name), why = !text ? 'empty' : !sure && isPeople(text) ? 'people' : keep.size >= MOST_TEXTS && !keep.has(id) ? 'full' : null;
        if (why) { left.push({ name: row.name, why, text }); continue; }
        await saveKnowledge({ save: { id, name: row.name.slice(0, 200), text } });
        keep.add(id);
      }
      await saveKnowledge({ keep: [...keep] });
      setMissing(all => [...all.filter(row => !left.some(other => plainName(other.name) === plainName(row.name))), ...left]);
    } catch (failure) { setError(deskError(failure, t)); } finally { setBusy(''); }
  };
  const add = async (files: File[]) => {
    const good = files.filter(file => TEXT_FILE.test(file.name)), nameOf = (file: File) => missing.find(row => plainName(row.name) === plainName(file.name))?.name ?? file.name;
    await give(await Promise.all(good.map(async file => ({ name: nameOf(file), text: await wordsIn(file) }))), files.filter(file => !good.includes(file)).map(file => ({ name: nameOf(file), why: 'kind' })));
  };
  const drop = async (id: string) => { setError(''); try { await saveKnowledge({ keep: (about?.texts ?? []).map(row => row.id).filter(other => other !== id) }); } catch (failure) { setError(deskError(failure, t)); } };
  // One row for each name, and none for what a manager has given since.
  const given = new Set((about?.texts ?? []).filter(row => row.id.startsWith(OWN)).map(row => plainName(row.name)));
  const left = [...new Map(missing.map(row => [plainName(row.name), row])).entries()].filter(([name]) => !given.has(name)).map(([, row]) => row);
  return { busy, left, error, copy, give, add, drop };
}

function BasePart({ desk, base: { busy, left, error, copy, give, add, drop } }: { desk: DeskSettings; base: ReturnType<typeof useKnowledgeBase> }) {
  const { t, language } = useCopy();
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [writing, setWriting] = useState<{ name: string; text: string } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const copied = desk.knowledge?.texts ?? [], letters = copied.reduce((sum, row) => sum + row.letters, 0);
  const open = (id: string) => { askDesk<{ text: string }>('knowledge', { open: id }).then(({ text }) => setTexts(all => ({ ...all, [id]: text })), failure => setTexts(all => ({ ...all, [id]: deskError(failure, t) }))); };
  const why: Record<Left['why'], string> = {
    name: t('The assistant has only the name of this file', 'لدى المساعد اسم هذا الملف فقط'),
    people: t('Left out, because it looks like a list of customers', 'لم يُضف لأنه يبدو قائمة عملاء'),
    kind: t('Paste the text here. The AI can read a PDF for you in the Sales folder.', 'ألصق النص هنا. يستطيع الذكاء الاصطناعي قراءة ملف PDF في مجلد المبيعات.'),
    empty: t('There is no text in this file', 'لا يوجد نص في هذا الملف'),
    full: t('There is room for {count} texts. Remove one first.', 'يوجد مكان لعدد {count} نصًا. احذف نصًا أولًا.', { count: MOST_TEXTS }),
  };
  return <>
    <p>{t('New and changed texts of your Knowledge Base come along each time you open this page.', 'تُنسخ النصوص الجديدة والمعدلة من قاعدة المعرفة في كل مرة تفتح فيها هذه الصفحة.')}</p>
    {copied.length > 0 && <div className="sdk-guide">{copied.map(row => <Text key={row.id} name={row.name} text={texts[row.id] ?? '…'} onOpen={() => open(row.id)}>
      {row.id.startsWith(OWN) && <div className="sdk-row-actions"><button type="button" className="sdk-text" disabled={Boolean(busy)} onClick={() => void drop(row.id)}>{t('Remove it from the assistant', 'احذفه من المساعد')}</button></div>}
    </Text>)}</div>}
    {!copied.length && !left.length && !busy && <p className="sdk-none">{t('Your Knowledge Base has no texts yet.', 'لا توجد نصوص في قاعدة المعرفة بعد.')}</p>}
    {copied.length > 0 && desk.knowledge && <small>{t('Texts: {count}. Letters: {letters}. Copied {time}.', 'النصوص: {count}. الحروف: {letters}. نُسخت {time}.', { count: copied.length, letters: letters.toLocaleString('en-US'), time: when(Date.parse(desk.knowledge.at ?? ''), language) })}</small>}
    {left.length > 0 && <>
      <p className="sdk-info">{t('Your Knowledge Base passes on only the names of uploaded files. Choose the same files from your computer, or paste their text. Leave out lists of customers: the assistant could tell a visitor what is in them.', 'تعطينا قاعدة المعرفة أسماء الملفات المرفوعة فقط. اختر الملفات نفسها من جهازك أو ألصق نصها. لا تضف قوائم العملاء، فقد يخبر المساعد الزائر بما فيها.')}</p>
      <ul className="sdk-rows">{left.map(row => <li key={row.name}>
        <span className="slv-file-icon"><FileText size={18} /></span>
        <div><b><bdi>{row.name}</bdi></b><small data-old>{why[row.why]}</small></div>
        <div className="sdk-row-actions">
          {row.why === 'people' ? <button type="button" className="sdk-text" disabled={Boolean(busy)} onClick={() => void give([{ name: row.name, text: row.text ?? '' }], [], true)}>{t('It has no customer data, add it', 'لا توجد فيه بيانات عملاء، أضفه')}</button>
            : row.why !== 'full' && <button type="button" className="sdk-text" disabled={Boolean(busy)} onClick={() => setWriting({ name: row.name, text: '' })}>{t('Paste the text', 'ألصق النص')}</button>}
        </div>
        {writing?.name === row.name && <div className="sdk-form sdk-file-text">
          <label>{t('What stands in the file', 'ما هو مكتوب في الملف')}<textarea rows={10} autoFocus maxLength={KNOWLEDGE_LETTERS} dir="auto" value={writing.text} onChange={event => setWriting({ ...writing, text: event.target.value })} /></label>
          <footer><button type="button" className="sac-primary" disabled={Boolean(busy) || !writing.text.trim()} onClick={() => void give([writing]).then(() => setWriting(null))}><Check size={16} />{t('Save this text', 'احفظ هذا النص')}</button><button type="button" className="sac-secondary" onClick={() => setWriting(null)}>{t('Cancel', 'إلغاء')}</button></footer>
        </div>}
      </li>)}</ul>
    </>}
    {error && <p className="sac-error" role="alert">{error}</p>}
    <div className="sdk-row-actions">
      <input ref={picker} type="file" multiple hidden accept=".txt,.md,.csv,.json" onChange={event => { const files = [...(event.target.files ?? [])]; event.target.value = ''; if (files.length) void add(files); }} />
      <button type="button" className={left.length ? 'sac-primary' : 'sac-secondary'} disabled={Boolean(busy)} onClick={() => picker.current?.click()}><FileUp size={16} />{t('Choose text files', 'اختر ملفات نصية')}</button>
      <button type="button" className="sac-secondary" disabled={Boolean(busy)} onClick={() => void copy()}>{busy ? <Loader2 size={16} className="sac-spin" /> : <RefreshCw size={16} />}{busy || t('Copy again', 'انسخ مرة أخرى')}</button>
    </div>
  </>;
}
const textOf = (source: GosSource | null | undefined) => (source?.content ?? '').trim().slice(0, KNOWLEDGE_LETTERS);
const idOf = (source: GosSource) => source.id.replace(/[^\w-]/g, '-').slice(0, 150);
const isCopied = (about: DeskSettings['knowledge'], source: GosSource) => (about?.texts ?? []).some(row => row.id === idOf(source)) && (source.updated_at ?? source.created_at ?? '') <= (about?.at ?? '');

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
