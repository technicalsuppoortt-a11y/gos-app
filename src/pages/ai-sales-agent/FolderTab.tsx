import { lazy, Suspense, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, FileSignature, FileText, Film, Image as ImageIcon, LayoutTemplate, Loader2, Package, Pencil, Plus, Presentation, Sparkles, Trash2, X } from 'lucide-react';
import type { WorkspaceMediaItem } from '../../backend/mediaStorage';
import { WorkspaceMediaPickerButton } from '../../components/media-storage/WorkspaceMediaPicker';
import { LOCALE_OPTIONS } from '../../i18n/initialLocale';
import type { Language } from '../../store/slices/uiSlice';
import { AgreementForm } from './AgreementForm';
import { exampleFrom } from './agreements';
import { AgreementSheet } from './AgreementSheet';
import { useAiOpen } from './aiOpen';
import { AnswersCard } from './AnswersCard';
import { CopyLanguage, useCopy } from './copy';
import { blanksIn, saveDesk, shownFrom, useDesk, type DeskSettings, type FolderItem, type ItemKind, type ScriptStep } from './desk';
import { deskError } from './deskText';
import { BLANK } from './format';
import { ItemForm, kindName } from './ItemForm';
import { VisitorScreen } from './VisitorScreen';

const ICONS: Record<ItemKind, typeof FileText> = { slide: Presentation, image: ImageIcon, pdf: FileText, video: Film, file: FileText, offer: Package, agreement: FileSignature };
// Only opened now and then, and its texts are long.
const TemplateGallery = lazy(() => import('./TemplateGallery').then(file => ({ default: file.TemplateGallery })));
const newId = () => crypto.randomUUID().slice(0, 12);
const move = <T,>(rows: T[], from: number, by: number) => { const next = [...rows], [row] = next.splice(from, 1); next.splice(from + by, 0, row); return next; };

function kindOf(media: WorkspaceMediaItem): ItemKind {
  if (media.mediaType === 'image') return 'image';
  if (media.mediaType === 'video') return 'video';
  return /pdf/i.test(`${media.mimeType ?? ''} ${media.fileFormat}`) || /\.pdf(\?|$)/i.test(media.url) ? 'pdf' : 'file';
}

/** What the team can put on the customer's screen, and the lines they say. Every change is saved at once. */
export function FolderTab({ desk }: { desk: DeskSettings }) {
  const { t } = useCopy(), withAi = useAiOpen();
  const { deskId } = useDesk();
  const [editing, setEditing] = useState<FolderItem | null>(null);
  const [preview, setPreview] = useState<FolderItem | null>(null);
  /** `at` is -1 for a new step: the list can grow while the form is open. */
  const [step, setStep] = useState<{ at: number; value: ScriptStep } | null>(null);
  const [removing, setRemoving] = useState('');
  const [gallery, setGallery] = useState(false);
  /** What came from a template just now, and how many of it still need the account's own words. */
  const [added, setAdded] = useState<{ open: number; agent: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (patch: Partial<DeskSettings>) => {
    setBusy(true);
    setError('');
    try { await saveDesk(patch); return true; } catch (failure) { setError(deskError(failure, t)); return false; } finally { setBusy(false); }
  };
  const addMedia = (media: WorkspaceMediaItem) => void save({ items: [...desk.items, { id: newId(), kind: kindOf(media), title: media.name.slice(0, 120), body: '', url: media.url, ai: false }] });
  // The list can show the new row before the server's answer is here. A form that was opened in between stays open.
  const saveItem = async (item: FolderItem) => {
    const known = desk.items.some(row => row.id === item.id);
    if (await save({ items: known ? desk.items.map(row => (row.id === item.id ? item : row)) : [...desk.items, item] })) setEditing(current => (current === editing ? null : current));
  };
  const saveStep = async (event: FormEvent) => {
    event.preventDefault();
    if (step && await save({ script: step.at >= 0 ? desk.script.map((row, at) => (at === step.at ? step.value : row)) : [...desk.script, step.value] })) setStep(current => (current === step ? null : current));
  };
  const order = (at: number, count: number, name: string, onMove: (by: number) => void) => <>
    <button type="button" className="sdk-icon" disabled={busy || at === 0} aria-label={t('Move {name} up', 'انقل {name} لأعلى', { name })} onClick={() => onMove(-1)}><ArrowUp size={16} /></button>
    <button type="button" className="sdk-icon" disabled={busy || at === count - 1} aria-label={t('Move {name} down', 'انقل {name} لأسفل', { name })} onClick={() => onMove(1)}><ArrowDown size={16} /></button>
  </>;
  const remove = (id: string, name: string, action: () => void) => removing === id
    ? <button type="button" className="sdk-danger" autoFocus onBlur={() => setRemoving('')} onClick={() => { setRemoving(''); action(); }}>{t('Remove?', 'إزالة؟')}</button>
    : <button type="button" className="sdk-icon" disabled={busy} aria-label={t('Remove {name}', 'إزالة {name}', { name })} onClick={() => setRemoving(id)}><Trash2 size={16} /></button>;

  const form = { currency: desk.currency, busy, error, onSave: (item: FolderItem) => void saveItem(item), onClose: () => { setEditing(null); setError(''); } };

  return (
    <>
      {error && <p className="sac-error" role="alert">{error}</p>}
      {added && <div className="sdk-info sdk-added" role="status"><Sparkles size={18} aria-hidden="true" /><p>{[t('The template is in your folder.', 'القالب الآن في مجلدك.'), added.open > 0 && t('To finish: {count}. Open each one with Edit and fill in your own words.', 'يحتاج إلى إكمال: {count}. افتح كل واحد من زر التعديل واكتب بياناتك.', { count: added.open }), added.agent && t('The AI assistant has its first words, and it stays off until you turn it on.', 'أصبح لدى المساعد الذكي أول كلامه، ويبقى مغلقًا حتى تفعّله.')].filter(Boolean).join(' ')}</p>{added.agent && <Link className="sac-secondary" to="?tab=agent">{t('Open the AI assistant', 'افتح المساعد الذكي')}</Link>}<button type="button" className="sdk-icon" aria-label={t('Close', 'إغلاق')} onClick={() => setAdded(null)}><X size={16} /></button></div>}
      <section className="sac-card">
        <div className="sdk-section-head">
          <div><h2>{t('Sales folder', 'مجلد المبيعات')}</h2><p>{t('One press during a call puts any of these on the customer\'s screen.', 'بضغطة واحدة أثناء المكالمة يظهر أي منها على شاشة العميل.')}</p></div>
          <div className="sdk-row-actions">
            {desk.items.length > 0 && <button type="button" className="sac-secondary" onClick={() => { setAdded(null); setGallery(true); }}><LayoutTemplate size={16} />{t('Ready templates', 'قوالب جاهزة')}</button>}
            <WorkspaceMediaPickerButton accept={['image', 'video', 'file']} className="sac-secondary" label={t('Add from Media Storage', 'أضف من مكتبة الوسائط')} disabled={busy} onSelectItem={addMedia} />
            <button type="button" className="sac-secondary" onClick={() => setEditing({ id: newId(), kind: 'slide', title: '', body: '', url: '', lines: [], ai: false })}><Presentation size={16} />{t('Add a slide', 'أضف شريحة')}</button>
            <button type="button" className="sac-secondary" onClick={() => setEditing({ id: newId(), kind: 'agreement', title: '', body: '', url: '', terms: '', price: '', seller: desk.name, consumer: true, withdrawDays: 14 })}><FileSignature size={16} />{t('Add an agreement', 'أضف اتفاقًا')}</button>
            <button type="button" className="sac-primary" onClick={() => setEditing({ id: newId(), kind: 'offer', title: '', body: '', url: '', lines: [], price: '', button: '', productId: '', ai: false })}><Package size={16} />{t('Add an offer', 'أضف عرضًا')}</button>
          </div>
        </div>
        {!desk.items.length ? <div className="sdk-first"><p>{t('Nothing here yet. Start from a ready template for your kind of business, and see how it looks to a customer before you add it.', 'لا يوجد شيء بعد. ابدأ من قالب جاهز لنوع نشاطك، وشاهد كيف يراه العميل قبل أن تضيفه.')}</p><button type="button" className="sac-primary" onClick={() => setGallery(true)}><LayoutTemplate size={16} />{t('See the templates', 'شاهد القوالب')}</button></div> : <ul className="sdk-rows">{desk.items.map((item, at) => { const Icon = ICONS[item.kind], blanks = item.kind === 'agreement' ? [] : blanksIn(item); return <li key={item.id}>
          <span className="slv-file-icon"><Icon size={18} /></span>
          <div><b><bdi>{item.title.replace(BLANK, '$1')}</bdi></b>{blanks.length > 0 ? <small className="sdk-unfinished">{t('Fill in first: {blanks}', 'أكمل أولًا: {blanks}', { blanks: blanks.join(', ') })}</small> : <small>{[kindName(item.kind, t), item.price, withAi && item.kind !== 'agreement' && (item.ai === false ? t('Not for the AI', 'ليس للمساعد الذكي') : t('The AI may show it', 'يمكن للمساعد الذكي عرضه'))].filter(Boolean).join(' · ')}</small>}</div>
          <div className="sdk-row-actions">
            <button type="button" className="sdk-text" onClick={() => setPreview(item)}>{t('Preview', 'معاينة')}</button>
            <button type="button" className="sdk-icon" aria-label={t('Edit {name}', 'تعديل {name}', { name: item.title })} onClick={() => setEditing(item)}><Pencil size={16} /></button>
            {order(at, desk.items.length, item.title, by => void save({ items: move(desk.items, at, by) }))}
            {remove(item.id, item.title, () => void save({ items: desk.items.filter(row => row.id !== item.id) }))}
          </div>
        </li>; })}</ul>}
      </section>

      <section className="sac-card">
        <div className="sdk-section-head">
          <div><h2>{t('Sales script', 'نص المبيعات')}</h2><p>{t('Only your team sees this, step by step, during the call.', 'يراه فريقك فقط، خطوة بخطوة، أثناء المكالمة.')}</p></div>
          <button type="button" className="sac-secondary" onClick={() => setStep({ at: -1, value: { title: '', text: '' } })}><Plus size={16} />{t('Add a step', 'أضف خطوة')}</button>
        </div>
        {!desk.script.length && !step && <p className="sdk-none">{t('No steps yet. A good start: greet, ask what they need, show one offer, agree the next step.', 'لا توجد خطوات بعد. بداية جيدة: رحب، اسأل عما يحتاجه، اعرض عرضًا واحدًا، اتفق على الخطوة التالية.')}</p>}
        <ol className="sdk-rows">{desk.script.map((row, at) => <li key={at}>
          <span className="sdk-avatar" aria-hidden="true">{at + 1}</span>
          <div><b dir="auto">{row.title}</b><p dir="auto">{row.text}</p></div>
          <div className="sdk-row-actions">
            <button type="button" className="sdk-icon" aria-label={t('Edit {name}', 'تعديل {name}', { name: row.title })} onClick={() => setStep({ at, value: row })}><Pencil size={16} /></button>
            {order(at, desk.script.length, row.title, by => void save({ script: move(desk.script, at, by) }))}
            {remove(`step-${at}`, row.title, () => void save({ script: desk.script.filter((_, index) => index !== at) }))}
          </div>
        </li>)}</ol>
        {step && <form className="sdk-form" onSubmit={event => void saveStep(event)}>
          <label>{t('Step name', 'اسم الخطوة')}<input required autoFocus maxLength={80} dir="auto" value={step.value.title} onChange={event => setStep({ ...step, value: { ...step.value, title: event.target.value } })} /></label>
          <label>{t('What to say', 'ماذا تقول')}<textarea rows={4} maxLength={1200} dir="auto" value={step.value.text} onChange={event => setStep({ ...step, value: { ...step.value, text: event.target.value } })} /></label>
          <footer><button type="submit" className="sac-primary" disabled={busy}>{busy && <Loader2 size={16} className="sac-spin" />}{t('Save', 'حفظ')}</button><button type="button" className="sac-secondary" onClick={() => setStep(null)}>{t('Cancel', 'إلغاء')}</button></footer>
        </form>}
      </section>

      <AnswersCard desk={desk} busy={busy} save={save} />

      {editing && (editing.kind === 'agreement' ? <AgreementForm item={editing} {...form} /> : <ItemForm item={editing} desk={desk} deskId={deskId} {...form} />)}
      {gallery && <Suspense fallback={<div className="sdk-room sdk-room-over"><Loader2 size={30} className="sac-spin" aria-label={t('Loading', 'جارٍ التحميل')} /></div>}><TemplateGallery desk={desk} deskId={deskId} busy={busy} error={error} onClose={() => { setGallery(false); setError(''); }} onAdd={(patch, open) => void save(patch).then(done => { if (done) { setGallery(false); setAdded({ open, agent: Boolean(patch.agent) && !desk.agent.on }); } })} /></Suspense>}
      {preview && <div className="sdk-room sdk-room-over" role="dialog" aria-modal="true" aria-label={t('What the customer sees', 'ما يراه العميل')} onKeyDown={event => { if (event.key === 'Escape') setPreview(null); }}>
        <div className="sdk-result-card sdk-preview" data-screen={preview.kind !== 'agreement'}><button type="button" className="slv-close" autoFocus aria-label={t('Close', 'إغلاق')} onClick={() => setPreview(null)}><X size={18} /></button>{preview.kind === 'agreement' ? <AgreementPreview item={preview} desk={desk} /> : <VisitorScreen desk={desk} language={desk.language} show={shownFrom(preview, desk, deskId)} />}</div>
      </div>}
    </>
  );
}

/** The customer reads it in their own language, so it can be looked at in each one. */
function AgreementPreview({ item, desk }: { item: FolderItem; desk: DeskSettings }) {
  const { t, language } = useCopy();
  const [chosen, setChosen] = useState<Language>(language);
  return <>
    <div className="agr-languages" role="group" aria-label={t('Language', 'اللغة')}>{LOCALE_OPTIONS.map(option => <button key={option.code} type="button" lang={option.code} aria-pressed={chosen === option.code} onClick={() => setChosen(option.code)}>{option.nativeLabel}</button>)}</div>
    <CopyLanguage value={chosen}><div lang={chosen} dir={chosen === 'ar' ? 'rtl' : 'ltr'}><PreviewSheet item={item} desk={desk} /></div></CopyLanguage>
  </>;
}
function PreviewSheet({ item, desk }: { item: FolderItem; desk: DeskSettings }) {
  const { t } = useCopy();
  return <AgreementSheet agreement={exampleFrom(item, desk, t('Customer\'s name', 'اسم العميل'))} />;
}
