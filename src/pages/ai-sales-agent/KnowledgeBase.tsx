import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, FileUp, Loader2, RefreshCw, Trash2, Undo2 } from 'lucide-react';
import { gosApi, type GosSource } from '../../backend/gosApi';
import { useCopy } from './copy';
import { askDesk, saveKnowledge, type DeskSettings } from './desk';
import { deskError } from './deskText';
import { when } from './format';
import { Icon3D } from './Icon3D';
import { Pager, usePages, useRows } from './Pager';
import { Switch } from './SettingsParts';

const MOST_TEXTS = 60, KNOWLEDGE_LETTERS = 100_000;
/** A file of the Knowledge Base, or one from this computer, whose text the assistant does not have, and why. */
type Left = { name: string; /** Its place in the Knowledge Base. */ id?: string; why: 'name' | 'people' | 'kind' | 'empty' | 'full'; text?: string; /** How big the chosen file is. */ bytes?: number };
type Named = { id: string; name: string };
// Texts that a manager gave to the assistant here. They are not in the Knowledge Base, so copying it again leaves them alone.
const OWN = 'own_', TEXT_FILE = /\.(txt|md|csv|json)$/i;
/** A name as it is compared: the Knowledge Base may put "[Category] " in front of it and may take the ending off. */
const plainName = (name: string) => name.replace(/^\[[^\]]*\]\s*/, '').replace(/(\.(txt|md|csv|json|pdf|docx|pptx))+$/i, '').trim().toLowerCase();
const ownId = (name: string) => OWN + [...plainName(name)].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) >>> 0, 7).toString(36);
/** Whether a text is a list of customers. The assistant would tell visitors what stands in it. */
const isPeople = (text: string) => [/[\w.+-]+@[\w-]+\.[\w.]+/g, /\+?\d[\d ().-]{8,}\d/g].some(kind => new Set(text.match(kind)).size >= 20);
const textOf = (source: GosSource | null | undefined) => (source?.content ?? '').trim().slice(0, KNOWLEDGE_LETTERS);
const idOf = (source: GosSource) => source.id.replace(/[^\w-]/g, '-').slice(0, 150);
const isCopied = (about: DeskSettings['knowledge'], source: GosSource) => (about?.texts ?? []).some(row => row.id === idOf(source)) && (source.updated_at ?? source.created_at ?? '') <= (about?.at ?? '');

/** How the letters of a text file are stored. Notepad can save two bytes for each letter, with or without the mark at the start that says so. */
export function lettersOf(bytes: Uint8Array): string {
  const marked = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : '';
  if (marked) return new TextDecoder(marked).decode(bytes);
  // In such a file every second byte of a space, a line end or a Latin letter is zero, and a normal text has no zeros at all.
  const start = bytes.subarray(0, 4000), zeros = [0, 0];
  start.forEach((byte, at) => { if (!byte) zeros[at % 2] += 1; });
  if (zeros[0] + zeros[1] > start.length * 0.04) return new TextDecoder(zeros[1] >= zeros[0] ? 'utf-16le' : 'utf-16be').decode(bytes);
  // Excel on an Arabic computer writes the older Windows letters.
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1256').decode(bytes); }
}
const wordsIn = async (file: File) => lettersOf(new Uint8Array(await file.arrayBuffer())).replace(/\0/g, '');
const sizeText = (bytes: number) => (bytes < 1000 ? `${bytes} B` : bytes < 1_000_000 ? `${(bytes / 1000).toFixed(1)} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);

/** Copies the texts of the account's Knowledge Base, so the assistant can search them during a call. New and changed ones come along when this page opens. */
export function useKnowledgeBase(desk: DeskSettings) {
  const { t } = useCopy();
  const [busy, setBusy] = useState('');
  const [missing, setMissing] = useState<Left[]>([]);
  const [error, setError] = useState('');
  /** The files of the Knowledge Base itself, so one can be deleted there too. */
  const [sources, setSources] = useState<GosSource[]>([]);
  /** What was just added, so its text can be read at once. */
  const [fresh, setFresh] = useState<Record<string, string>>({});
  const asked = useRef(false), about = desk.knowledge, skipped = about?.skip ?? [];
  const copy = useCallback(async (own?: GosSource[], back?: string) => {
    setError('');
    setBusy(t('Reading your Knowledge Base', 'جارٍ قراءة قاعدة المعرفة'));
    try {
      const all = own ?? (await gosApi.sources()).sources, away = new Set((about?.skip ?? []).map(row => row.id).filter(id => id !== back)), ready = all.filter(source => source.status === 'ready' && !away.has(idOf(source))), had = about?.texts ?? [], given = had.filter(row => row.id.startsWith(OWN));
      setSources(all);
      const keep: string[] = [], names = new Set<string>(), left: Left[] = [], room = MOST_TEXTS - given.length;
      let news = 0;
      for (const [index, source] of ready.slice(0, room).entries()) {
        const id = idOf(source);
        // When the page opens, only what is new or has changed is read.
        if (own && isCopied(about, source)) { keep.push(id); names.add(plainName(source.name)); continue; }
        setBusy(t('Copying {at} of {count}', 'جارٍ نسخ {at} من {count}', { at: index + 1, count: Math.min(ready.length, room) }));
        const text = textOf(source) || textOf((await gosApi.source(source.id).catch(() => null))?.source);
        if (!text || isPeople(text)) { left.push({ name: source.name, id, why: text ? 'people' : 'name', text }); continue; }
        await saveKnowledge({ save: { id, name: source.name.slice(0, 200), text } });
        keep.push(id); names.add(plainName(source.name)); news += 1;
      }
      // A text given by hand makes way once the Knowledge Base brings its own.
      keep.push(...given.filter(row => !names.has(plainName(row.name))).map(row => row.id));
      if (!own || news || keep.length !== had.length) await saveKnowledge({ keep });
      setMissing([...left, ...ready.slice(room).map((source): Left => ({ name: source.name, id: idOf(source), why: 'full' }))]);
    } catch (failure) { setError(deskError(failure, t)); } finally { setBusy(''); }
  }, [t, about]);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    // An account without a Knowledge Base, or one that does not answer now, needs no message here.
    gosApi.sources().then(({ sources: found }) => {
      setSources(found);
      const away = new Set((about?.skip ?? []).map(row => row.id)), ready = found.filter(source => source.status === 'ready' && !away.has(idOf(source))), ids = new Set(ready.map(idOf));
      if (ready.some(source => !isCopied(about, source)) || (about?.texts ?? []).some(row => !row.id.startsWith(OWN) && !ids.has(row.id))) void copy(found);
    }).catch(() => undefined);
  }, [about, copy]);
  /** Gives texts to the assistant that the Knowledge Base did not. `sure`: the manager says that it is no list of customers. */
  const give = async (rows: { name: string; text: string; bytes?: number }[], refused: Left[] = [], sure = false) => {
    setError(''); setBusy(t('Saving', 'جارٍ الحفظ'));
    try {
      const keep = new Set((about?.texts ?? []).map(row => row.id)), left = [...refused], added: Record<string, string> = {};
      for (const row of rows) {
        const text = row.text.trim().slice(0, KNOWLEDGE_LETTERS), id = ownId(row.name), why = !text ? 'empty' : !sure && isPeople(text) ? 'people' : keep.size >= MOST_TEXTS && !keep.has(id) ? 'full' : null;
        if (why) { left.push({ name: row.name, why, text, bytes: row.bytes }); continue; }
        await saveKnowledge({ save: { id, name: row.name.slice(0, 200), text } });
        keep.add(id); added[id] = text;
      }
      await saveKnowledge({ keep: [...keep] });
      setFresh(added);
      setMissing(all => [...all.filter(row => !left.some(other => plainName(other.name) === plainName(row.name))), ...left.map(row => ({ ...row, id: row.id ?? all.find(other => plainName(other.name) === plainName(row.name))?.id }))]);
    } catch (failure) { setError(deskError(failure, t)); } finally { setBusy(''); }
  };
  const add = async (files: File[]) => {
    const good = files.filter(file => TEXT_FILE.test(file.name)), nameOf = (file: File) => missing.find(row => plainName(row.name) === plainName(file.name))?.name ?? file.name;
    await give(await Promise.all(good.map(async file => ({ name: nameOf(file), text: await wordsIn(file), bytes: file.size }))), files.filter(file => !good.includes(file)).map(file => ({ name: nameOf(file), why: 'kind' })));
  };
  const run = async (words: string, action: () => Promise<unknown>) => { setError(''); setBusy(words); try { await action(); return true; } catch (failure) { setError(deskError(failure, t)); return false; } finally { setBusy(''); } };
  const use = (id: string, on: boolean) => run(t('Saving', 'جارٍ الحفظ'), () => saveKnowledge({ use: { id, on } }));
  /** The file of the Knowledge Base that a row stands for. */
  const sourceOf = (row: { id?: string; name: string }) => sources.find(source => idOf(source) === row.id) ?? sources.find(source => plainName(source.name) === plainName(row.name));
  /** Takes a text away from the assistant. `everywhere`: the file goes from the Knowledge Base too, which cannot be undone. */
  const remove = (row: { id?: string; name: string }, everywhere: boolean) => run(t('Deleting', 'جارٍ الحذف'), async () => {
    const source = sourceOf(row);
    if (source && everywhere) await gosApi.deleteSource(source.id);
    // Without this the next copy would bring it back.
    if (source && !everywhere) await saveKnowledge({ skip: [...skipped.filter(old => old.id !== idOf(source)), { id: idOf(source), name: source.name }] });
    const texts = about?.texts ?? [];
    if (texts.some(old => old.id === row.id)) await saveKnowledge({ keep: texts.map(old => old.id).filter(id => id !== row.id) });
    if (everywhere) setSources(all => all.filter(old => old !== source));
    setMissing(all => all.filter(old => plainName(old.name) !== plainName(row.name)));
  });
  const bringBack = (row: Named) => run(t('Saving', 'جارٍ الحفظ'), async () => { await saveKnowledge({ skip: skipped.filter(old => old.id !== row.id) }); await copy(undefined, row.id); });
  // One row for each name, and none for what a manager has given since.
  const given = new Set((about?.texts ?? []).filter(row => row.id.startsWith(OWN)).map(row => plainName(row.name)));
  const left = [...new Map(missing.map(row => [plainName(row.name), row])).entries()].filter(([name]) => !given.has(name)).map(([, row]) => row);
  return { busy, left, error, fresh, skipped, copy, give, add, use, remove, sourceOf, bringBack };
}

/** The question behind the bin: only the assistant forgets it, or the file goes for good. */
function Removing({ name, inBase, busy, onRemove, onCancel }: { name: string; /** It is a file of the Knowledge Base. */ inBase: boolean; busy: boolean; onRemove: (everywhere: boolean) => void; onCancel: () => void }) {
  const { t } = useCopy();
  return (
    <div className="sdk-form sdk-file-text sdk-removing" role="group" aria-label={t('Delete {name}?', 'حذف {name}؟', { name })}>
      <b>{t('Delete {name}?', 'حذف {name}؟', { name })}</b>
      <p>{inBase ? t('The Knowledge Base is also used by your other AI tools. A file that you delete there is gone for good.', 'تستخدم أدوات الذكاء الاصطناعي الأخرى عندك قاعدة المعرفة أيضًا. الملف الذي تحذفه منها لا يمكن استرجاعه.') : t('The assistant forgets this text. It is not kept anywhere else.', 'ينسى المساعد هذا النص. لا توجد نسخة منه في مكان آخر.')}</p>
      <footer>
        {inBase && <button type="button" className="sac-secondary" disabled={busy} onClick={() => onRemove(false)}>{t('Only from the assistant', 'من المساعد فقط')}</button>}
        <button type="button" className="sdk-danger" disabled={busy} onClick={() => onRemove(inBase)}><Trash2 size={15} />{inBase ? t('From the Knowledge Base too', 'ومن قاعدة المعرفة أيضًا') : t('Delete', 'حذف')}</button>
        <button type="button" className="sdk-text" onClick={onCancel}>{t('Cancel', 'إلغاء')}</button>
      </footer>
    </div>
  );
}

export function BasePart({ desk, base }: { desk: DeskSettings; base: ReturnType<typeof useKnowledgeBase> }) {
  const { t, language } = useCopy(), { busy, left, error, fresh, skipped, copy, give, add, use, remove, sourceOf, bringBack } = base;
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [open, setOpen] = useState('');
  const [writing, setWriting] = useState<{ name: string; text: string } | null>(null);
  const [removing, setRemoving] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const copied = desk.knowledge?.texts ?? [], letters = copied.filter(row => !row.off).reduce((sum, row) => sum + row.letters, 0);
  const [size, setSize] = useRows('texts', 10), pages = usePages(copied, size);
  // The text of a file that was just added is there to read at once.
  const [shown, setShown] = useState(fresh);
  if (shown !== fresh) { setShown(fresh); setTexts(all => ({ ...all, ...fresh })); setOpen(Object.keys(fresh)[0] ?? ''); }
  const read = (id: string) => {
    if (open === id) return setOpen('');
    setOpen(id);
    if (texts[id] === undefined) askDesk<{ text: string }>('knowledge', { open: id }).then(({ text }) => setTexts(all => ({ ...all, [id]: text })), failure => setTexts(all => ({ ...all, [id]: deskError(failure, t) })));
  };
  const why = (row: Left) => ({
    name: t('The assistant has only the name of this file', 'لدى المساعد اسم هذا الملف فقط'),
    people: t('Left out, because it looks like a list of customers', 'لم يُضف لأنه يبدو قائمة عملاء'),
    kind: t('Paste the text here. The AI can read a PDF for you in the Sales folder.', 'ألصق النص هنا. يستطيع الذكاء الاصطناعي قراءة ملف PDF في مجلد المبيعات.'),
    empty: row.bytes === 0 ? t('This file is empty: 0 bytes. Open it in the program where you wrote it, save it, and choose it again.', 'هذا الملف فارغ: حجمه 0 بايت. افتحه في البرنامج الذي كتبته فيه، واحفظه، ثم اختره مرة أخرى.')
      : t('This file has only spaces or empty lines, no letters. Its size is {size}. You can paste the text instead.', 'في هذا الملف مسافات أو أسطر فارغة فقط، بلا حروف. حجمه {size}. يمكنك لصق النص بدلًا منه.', { size: sizeText(row.bytes ?? 0) }),
    full: t('There is room for {count} texts. Remove one first.', 'يوجد مكان لعدد {count} نصًا. احذف نصًا أولًا.', { count: MOST_TEXTS }),
  })[row.why];
  const bin = (key: string, name: string) => <button type="button" className="sdk-bin" aria-label={t('Delete {name}', 'احذف {name}', { name })} title={t('Delete', 'حذف')} disabled={Boolean(busy)} onClick={() => setRemoving(removing === key ? '' : key)}><Trash2 size={17} /></button>;
  const question = (key: string, row: { id?: string; name: string }) => removing === key && <Removing name={row.name} inBase={Boolean(sourceOf(row))} busy={Boolean(busy)} onCancel={() => setRemoving('')} onRemove={everywhere => void remove(row, everywhere).then(done => { if (done) setRemoving(''); })} />;
  return <>
    <p>{t('New and changed texts of your Knowledge Base come along each time you open this page. Switch one off to keep it here without the assistant using it.', 'تُنسخ النصوص الجديدة والمعدلة من قاعدة المعرفة في كل مرة تفتح فيها هذه الصفحة. أوقف أي نص ليبقى هنا دون أن يستخدمه المساعد.')}</p>
    {copied.length > 0 && <ul className="sdk-rows sdk-texts">{pages.shown.map(row => <li key={row.id} data-off={row.off === true}>
      <Icon3D name="text" size={34} />
      <div><b><bdi>{row.name}</bdi></b><small>{row.off ? t('Off: the assistant does not use it', 'متوقف: لا يستخدمه المساعد') : t('The assistant uses it. Letters: {count}', 'يستخدمه المساعد. الحروف: {count}', { count: row.letters.toLocaleString('en-US') })}</small></div>
      <div className="sdk-row-actions">
        <button type="button" className="sdk-text" aria-expanded={open === row.id} onClick={() => read(row.id)}><ChevronDown size={15} />{open === row.id ? t('Hide the text', 'أخفِ النص') : t('See the text', 'شاهد النص')}</button>
        <Switch on={!row.off} label={t('The assistant uses {name}', 'المساعد يستخدم {name}', { name: row.name })} onChange={on => { if (!busy) void use(row.id, on); }} />
        {bin(row.id, row.name)}
      </div>
      {question(row.id, row)}
      {open === row.id && <p className="sdk-file-text sdk-preview" dir="auto" tabIndex={0}>{texts[row.id] ?? '…'}</p>}
    </li>)}</ul>}
    {copied.length > 0 && <Pager name={t('Texts of the Knowledge Base', 'نصوص قاعدة المعرفة')} page={pages.page} size={size} total={copied.length} onPage={pages.setPage} onSize={setSize} />}
    {!copied.length && !left.length && !busy && <p className="sdk-none">{t('Your Knowledge Base has no texts yet.', 'لا توجد نصوص في قاعدة المعرفة بعد.')}</p>}
    {copied.length > 0 && desk.knowledge && <small>{t('In use: {used} of {count} texts, {letters} letters. Copied {time}.', 'المستخدم: {used} من {count} نصًا، {letters} حرفًا. نُسخت {time}.', { used: copied.filter(row => !row.off).length, count: copied.length, letters: letters.toLocaleString('en-US'), time: when(Date.parse(desk.knowledge.at ?? ''), language) })}</small>}
    {left.length > 0 && <>
      <p className="sdk-info">{t('Your Knowledge Base passes on only the names of uploaded files. Choose the same files from your computer, or paste their text. Leave out lists of customers: the assistant could tell a visitor what is in them.', 'تعطينا قاعدة المعرفة أسماء الملفات المرفوعة فقط. اختر الملفات نفسها من جهازك أو ألصق نصها. لا تضف قوائم العملاء، فقد يخبر المساعد زائرًا بما فيها.')}</p>
      <ul className="sdk-rows">{left.map(row => <li key={row.name}>
        <Icon3D name="text" size={34} />
        <div><b><bdi>{row.name}</bdi></b><small data-old>{why(row)}</small></div>
        <div className="sdk-row-actions">
          {row.why === 'people' ? <button type="button" className="sdk-text" disabled={Boolean(busy)} onClick={() => void give([{ name: row.name, text: row.text ?? '' }], [], true)}>{t('It has no customer data, add it', 'لا توجد فيه بيانات عملاء، أضفه')}</button>
            : row.why !== 'full' && <button type="button" className="sdk-text" disabled={Boolean(busy)} onClick={() => setWriting({ name: row.name, text: '' })}>{t('Paste the text', 'ألصق النص')}</button>}
          {bin(`left ${row.name}`, row.name)}
        </div>
        {question(`left ${row.name}`, row)}
        {writing?.name === row.name && <div className="sdk-form sdk-file-text">
          <label>{t('What stands in the file', 'ما هو مكتوب في الملف')}<textarea rows={10} autoFocus maxLength={KNOWLEDGE_LETTERS} dir="auto" value={writing.text} onChange={event => setWriting({ ...writing, text: event.target.value })} /></label>
          <footer><button type="button" className="sac-primary" disabled={Boolean(busy) || !writing.text.trim()} onClick={() => void give([writing]).then(() => setWriting(null))}><Check size={16} />{t('Save this text', 'احفظ هذا النص')}</button><button type="button" className="sac-secondary" onClick={() => setWriting(null)}>{t('Cancel', 'إلغاء')}</button></footer>
        </div>}
      </li>)}</ul>
    </>}
    {skipped.length > 0 && <details className="sdk-skipped"><summary>{t('Taken away from the assistant: {count}', 'أُزيلت من المساعد: {count}', { count: skipped.length })}</summary><ul className="sdk-rows">{skipped.map(row => <li key={row.id}><div><b><bdi>{row.name}</bdi></b><small>{t('Still in your Knowledge Base', 'ما زال في قاعدة المعرفة')}</small></div><div className="sdk-row-actions"><button type="button" className="sdk-text" disabled={Boolean(busy)} onClick={() => void bringBack(row)}><Undo2 size={15} />{t('Bring it back', 'أعِده')}</button></div></li>)}</ul></details>}
    {error && <p className="sac-error" role="alert">{error}</p>}
    <div className="sdk-row-actions">
      <input ref={picker} type="file" multiple hidden accept=".txt,.md,.csv,.json" onChange={event => { const files = [...(event.target.files ?? [])]; event.target.value = ''; if (files.length) void add(files); }} />
      <button type="button" className={left.length ? 'sac-primary' : 'sac-secondary'} disabled={Boolean(busy)} onClick={() => picker.current?.click()}><FileUp size={16} />{t('Choose text files', 'اختر ملفات نصية')}</button>
      <button type="button" className="sac-secondary" disabled={Boolean(busy)} onClick={() => void copy()}>{busy ? <Loader2 size={16} className="sac-spin" /> : <RefreshCw size={16} />}{busy || t('Copy again', 'انسخ مرة أخرى')}</button>
    </div>
  </>;
}
