import { useState } from 'react';
import { Check, ChevronDown, Download, FileText, Image, Loader2, RefreshCw, ScanText } from 'lucide-react';
import { gosApi, type GosSource } from '../../backend/gosApi';
import { useCopy } from './copy';
import { askDesk, saveKnowledge, type DeskSettings, type FolderItem } from './desk';
import { deskError } from './deskText';
import { when } from './format';
import { Row, Switch } from './SettingsParts';

type Guide = { name: string; texts: { id: string; title: { en: string; ar: string }; en: string; ar: string }[] };
const MOST_TEXTS = 60, ITEM_LETTERS = 20_000;

/** For an account that sells the platform itself: its assistant then knows every tool, price and rule of it. */
export function PlatformCard({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const { t, language } = useCopy();
  const [guide, setGuide] = useState<Guide | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // The guide is written in two languages. The assistant itself answers in the visitor's.
  const words = language === 'ar' ? 'ar' : 'en';
  const show = async () => {
    if (open || guide) { setOpen(!open); return; }
    setBusy(true); setError('');
    try { setGuide(await askDesk<Guide>('platformGuide')); setOpen(true); } catch (failure) { setError(deskError(failure, t)); } finally { setBusy(false); }
  };
  const file = guide && `data:text/markdown;charset=utf-8,${encodeURIComponent(`# ${guide.name}\n\n${guide.texts.map(row => `## ${row.title[words]}\n\n${row[words]}`).join('\n\n')}\n`)}`;
  return (
    <section className="sac-card">
      <h2>{t('Everything about the platform', 'كل شيء عن المنصة')}</h2>
      <Row title={t('It knows the whole platform', 'يعرف المنصة كلها')} text={t('For an account that sells this platform. It can answer about every tool, the plans and prices, payment, and what is not ready yet.', 'للحساب الذي يبيع هذه المنصة. يجيب عن كل أداة والباقات والأسعار والدفع وما ليس جاهزًا بعد.')}><Switch on={on} label={t('It knows the whole platform', 'يعرف المنصة كلها')} onChange={onChange} /></Row>
      {error && <p className="sac-error" role="alert">{error}</p>}
      <div className="sdk-row-actions">
        <button type="button" className="sac-secondary" aria-expanded={open} disabled={busy} onClick={() => void show()}>{busy ? <Loader2 size={16} className="sac-spin" /> : <ChevronDown size={16} className="sdk-turn" />}{open ? t('Close the list', 'أغلق القائمة') : t('See what it knows', 'شاهد ما يعرفه')}</button>
        {open && file && <a className="sac-secondary" download={`${guide.name}-${words}.md`} href={file}><Download size={16} />{t('Download as a file', 'نزّله كملف')}</a>}
      </div>
      {open && guide && <div className="sdk-guide">{guide.texts.map(row => <details key={row.id}><summary dir="auto">{row.title[words]}</summary><p dir="auto">{row[words]}</p></details>)}</div>}
    </section>
  );
}

/** What stands in the PDFs and pictures of the Sales folder. The AI can read them out; a manager checks the text before it counts. */
export function FilesCard({ desk }: { desk: DeskSettings }) {
  const { t } = useCopy();
  const [editing, setEditing] = useState<{ item: FolderItem; text: string; read: boolean } | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const files = desk.items.filter(item => item.ai !== false && ['pdf', 'image', 'file', 'video'].includes(item.kind)), known = new Map((desk.knowledge?.items ?? []).map(row => [row.id, row]));
  const run = async (id: string, action: () => Promise<void>) => { setBusy(id); setError(''); try { await action(); } catch (failure) { setError(deskError(failure, t)); } finally { setBusy(''); } };
  const read = (item: FolderItem) => run(item.id, async () => { const { text } = await askDesk<{ text: string }>('itemText', { act: 'read', item: item.id }); setEditing({ item, text, read: true }); });
  const open = (item: FolderItem) => run(item.id, async () => { const { text } = await askDesk<{ text: string }>('itemText', { act: 'get', item: item.id }); setEditing({ item, text, read: false }); });
  const save = () => editing && run(editing.item.id, async () => { await askDesk('itemText', { act: 'save', item: editing.item.id, text: editing.text }); setEditing(null); });
  return (
    <section className="sac-card">
      <h2>{t('Files in your Sales folder', 'ملفات مجلد المبيعات')}</h2>
      <p>{t('The assistant can show a file, but it only knows what stands in it after you save its text here. The AI can read PDFs and pictures for you. Reading one costs the platform less than one cent.', 'يستطيع المساعد عرض الملف، لكنه لا يعرف ما فيه إلا بعد أن تحفظ نصه هنا. يمكن للذكاء الاصطناعي قراءة ملفات PDF والصور نيابة عنك. قراءة الملف تكلف المنصة أقل من سنت واحد.')}</p>
      {!files.length && <p className="sdk-none">{t('No files that the AI may show. Add them in the Sales folder and allow them for the AI.', 'لا توجد ملفات مسموح للمساعد بعرضها. أضفها في مجلد المبيعات واسمح بها للمساعد.')}</p>}
      {files.length > 0 && <ul className="sdk-rows">{files.map(item => {
        const saved = known.get(item.id), old = saved && saved.url !== item.url, Icon = item.kind === 'image' ? Image : FileText;
        return <li key={item.id}>
          <span className="slv-file-icon"><Icon size={18} /></span>
          <div><b><bdi>{item.title}</bdi></b><small data-old={!saved || old}>{!saved ? t('It does not know this file yet', 'لا يعرف هذا الملف بعد') : old ? t('The file has changed. Read it again.', 'تغير الملف. اقرأه مرة أخرى.') : t('It knows this file. Letters: {letters}', 'يعرف هذا الملف. الحروف: {letters}', { letters: saved.letters.toLocaleString('en-US') })}</small></div>
          <div className="sdk-row-actions">
            {['pdf', 'image', 'file'].includes(item.kind) && <button type="button" className="sac-secondary" disabled={Boolean(busy)} onClick={() => void read(item)}>{busy === item.id ? <Loader2 size={16} className="sac-spin" /> : <ScanText size={16} />}{busy === item.id ? t('Reading…', 'جارٍ القراءة…') : t('Read with AI', 'اقرأ بالذكاء الاصطناعي')}</button>}
            <button type="button" className="sdk-text" disabled={Boolean(busy)} onClick={() => void open(item)}>{saved && !old ? t('See the text', 'شاهد النص') : t('Write it yourself', 'اكتبه بنفسك')}</button>
          </div>
          {editing?.item.id === item.id && <div className="sdk-form sdk-file-text">
            {editing.read && <p className="sdk-info">{t('Check every price and date against the file, then save. The assistant says what is written here.', 'راجع كل سعر وتاريخ مع الملف ثم احفظ. يقول المساعد ما هو مكتوب هنا.')}</p>}
            <label>{t('What stands in the file', 'ما هو مكتوب في الملف')}<textarea rows={10} autoFocus maxLength={ITEM_LETTERS} dir="auto" value={editing.text} onChange={event => setEditing({ ...editing, text: event.target.value })} /></label>
            <footer><button type="button" className="sac-primary" disabled={Boolean(busy)} onClick={() => void save()}><Check size={16} />{t('Save this text', 'احفظ هذا النص')}</button><button type="button" className="sac-secondary" onClick={() => setEditing(null)}>{t('Cancel', 'إلغاء')}</button></footer>
          </div>}
        </li>;
      })}</ul>}
      {error && <p className="sac-error" role="alert">{error}</p>}
    </section>
  );
}

/** Copies the texts of the account's Knowledge Base, so the assistant can search them during a call. */
export function KnowledgeBaseCard({ desk }: { desk: DeskSettings }) {
  const { t, language } = useCopy();
  const [busy, setBusy] = useState('');
  const [left, setLeft] = useState<string[]>([]);
  const [error, setError] = useState('');
  const copied = desk.knowledge?.texts ?? [], letters = copied.reduce((sum, row) => sum + row.letters, 0);
  const copy = async () => {
    setError('');
    setLeft([]);
    setBusy(t('Reading your Knowledge Base', 'جارٍ قراءة قاعدة المعرفة'));
    try {
      const { sources } = await gosApi.sources(), ready = sources.filter(source => source.status === 'ready'), keep: string[] = [], empty: string[] = [];
      for (const [index, source] of ready.slice(0, MOST_TEXTS).entries()) {
        setBusy(t('Copying {at} of {count}', 'جارٍ نسخ {at} من {count}', { at: index + 1, count: Math.min(ready.length, MOST_TEXTS) }));
        const text = textOf(source) || textOf((await gosApi.source(source.id).catch(() => null))?.source), id = source.id.replace(/[^\w-]/g, '-').slice(0, 150);
        if (!text) { empty.push(source.name); continue; }
        await saveKnowledge({ save: { id, name: source.name.slice(0, 200), text } });
        keep.push(id);
      }
      await saveKnowledge({ keep });
      setLeft([...empty, ...ready.slice(MOST_TEXTS).map(source => source.name)]);
    } catch (failure) { setError(deskError(failure, t)); } finally { setBusy(''); }
  };
  return (
    <section className="sac-card">
      <h2>{t('Knowledge Base', 'قاعدة المعرفة')}</h2>
      <p>{t('It searches these texts when the answer is not on this page. Copy again after you change them.', 'يبحث في هذه النصوص عندما لا تكون الإجابة في هذه الصفحة. أعد النسخ بعد تعديلها.')}</p>
      {copied.length > 0 && <ul className="sdk-texts">{copied.map(row => <li key={row.id}><bdi>{row.name}</bdi></li>)}</ul>}
      {copied.length > 0 && desk.knowledge && <small>{t('Texts: {count}. Letters: {letters}. Copied {time}.', 'النصوص: {count}. الحروف: {letters}. نُسخت {time}.', { count: copied.length, letters: letters.toLocaleString('en-US'), time: when(Date.parse(desk.knowledge.at ?? ''), language) })}</small>}
      {left.length > 0 && <p className="sdk-info">{t('No text could be read from these: {names}. Paste what matters into "Your business".', 'لم يُقرأ نص من هذه: {names}. ألصق المهم منها في "نشاطك".', { names: left.join(', ') })}</p>}
      {error && <p className="sac-error" role="alert">{error}</p>}
      <button type="button" className="sac-secondary" disabled={Boolean(busy)} onClick={() => void copy()}>{busy ? <Loader2 size={16} className="sac-spin" /> : <RefreshCw size={16} />}{busy || (copied.length ? t('Copy again', 'انسخ مرة أخرى') : t('Copy my Knowledge Base', 'انسخ قاعدة المعرفة'))}</button>
    </section>
  );
}
const textOf = (source: GosSource | null | undefined) => (source?.content ?? '').trim().slice(0, 100_000);
