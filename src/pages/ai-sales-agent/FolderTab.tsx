import { useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, FileSignature, FileText, Film, Image as ImageIcon, Loader2, Package, Pencil, Plus, Presentation, Trash2, X } from 'lucide-react';
import { useEntities } from '../../backend/workspace';
import type { WorkspaceMediaItem } from '../../backend/mediaStorage';
import { WorkspaceMediaPickerButton } from '../../components/media-storage/WorkspaceMediaPicker';
import type { Product } from '../../types/business';
import { LOCALE_OPTIONS } from '../../i18n/initialLocale';
import type { Language } from '../../store/slices/uiSlice';
import { AgreementForm } from './AgreementForm';
import { exampleFrom } from './agreements';
import { AgreementSheet } from './AgreementSheet';
import { AnswersCard } from './AnswersCard';
import { CopyLanguage, useCopy, type Copy } from './copy';
import { saveDesk, shownFrom, useDesk, type DeskSettings, type FolderItem, type ItemKind, type ScriptStep } from './desk';
import { deskError } from './deskText';
import { SharedView } from './SharedView';

const ICONS: Record<ItemKind, typeof FileText> = { slide: Presentation, image: ImageIcon, pdf: FileText, video: Film, file: FileText, offer: Package, agreement: FileSignature };
const kindName = (kind: ItemKind, t: Copy) => ({ slide: t('Slide', 'شريحة'), image: t('Image', 'صورة'), pdf: t('PDF', 'PDF'), video: t('Video', 'فيديو'), file: t('File', 'ملف'), offer: t('Offer', 'عرض'), agreement: t('Agreement', 'اتفاق') }[kind]);
const newId = () => crypto.randomUUID().slice(0, 12);
const move = <T,>(rows: T[], from: number, by: number) => { const next = [...rows], [row] = next.splice(from, 1); next.splice(from + by, 0, row); return next; };

function kindOf(media: WorkspaceMediaItem): ItemKind {
  if (media.mediaType === 'image') return 'image';
  if (media.mediaType === 'video') return 'video';
  return /pdf/i.test(`${media.mimeType ?? ''} ${media.fileFormat}`) || /\.pdf(\?|$)/i.test(media.url) ? 'pdf' : 'file';
}

/** What the team can put on the customer's screen, and the lines they say. Every change is saved at once. */
export function FolderTab({ desk }: { desk: DeskSettings }) {
  const { t } = useCopy();
  const { deskId } = useDesk();
  const [editing, setEditing] = useState<FolderItem | null>(null);
  const [preview, setPreview] = useState<FolderItem | null>(null);
  /** `at` is -1 for a new step: the list can grow while the form is open. */
  const [step, setStep] = useState<{ at: number; value: ScriptStep } | null>(null);
  const [removing, setRemoving] = useState('');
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

  const Form = editing?.kind === 'agreement' ? AgreementForm : ItemForm;

  return (
    <>
      {error && <p className="sac-error" role="alert">{error}</p>}
      <section className="sac-card">
        <div className="sdk-section-head">
          <div><h2>{t('Sales folder', 'مجلد المبيعات')}</h2><p>{t('One press during a call puts any of these on the customer\'s screen.', 'بضغطة واحدة أثناء المكالمة يظهر أي منها على شاشة العميل.')}</p></div>
          <div className="sdk-row-actions">
            <WorkspaceMediaPickerButton accept={['image', 'video', 'file']} className="sac-secondary" label={t('Add from Media Storage', 'أضف من مكتبة الوسائط')} disabled={busy} onSelectItem={addMedia} />
            <button type="button" className="sac-secondary" onClick={() => setEditing({ id: newId(), kind: 'slide', title: '', body: '', url: '', ai: false })}><Presentation size={16} />{t('Add a slide', 'أضف شريحة')}</button>
            <button type="button" className="sac-secondary" onClick={() => setEditing({ id: newId(), kind: 'agreement', title: '', body: '', url: '', terms: '', price: '', seller: desk.name, consumer: true, withdrawDays: 14 })}><FileSignature size={16} />{t('Add an agreement', 'أضف اتفاقًا')}</button>
            <button type="button" className="sac-primary" onClick={() => setEditing({ id: newId(), kind: 'offer', title: '', body: '', url: '', lines: [], price: '', button: '', productId: '', ai: false })}><Package size={16} />{t('Add an offer', 'أضف عرضًا')}</button>
          </div>
        </div>
        {!desk.items.length ? <p className="sdk-none">{t('Nothing here yet. Start with your price list or your best offer.', 'لا يوجد شيء بعد. ابدأ بقائمة الأسعار أو أفضل عرض لديك.')}</p> : <ul className="sdk-rows">{desk.items.map((item, at) => { const Icon = ICONS[item.kind]; return <li key={item.id}>
          <span className="slv-file-icon"><Icon size={18} /></span>
          <div><b><bdi>{item.title}</bdi></b><small>{[kindName(item.kind, t), item.price, item.kind !== 'agreement' && (item.ai === false ? t('Not for the AI', 'ليس للمساعد الذكي') : t('The AI may show it', 'يمكن للمساعد الذكي عرضه'))].filter(Boolean).join(' · ')}</small></div>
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

      {editing && <Form item={editing} currency={desk.currency} busy={busy} error={error} onSave={item => void saveItem(item)} onClose={() => { setEditing(null); setError(''); }} />}
      {preview && <div className="sdk-room sdk-room-over" role="dialog" aria-modal="true" aria-label={t('What the customer sees', 'ما يراه العميل')} onKeyDown={event => { if (event.key === 'Escape') setPreview(null); }}>
        <div className="sdk-result-card sdk-preview"><button type="button" className="slv-close" autoFocus aria-label={t('Close', 'إغلاق')} onClick={() => setPreview(null)}><X size={18} /></button>{preview.kind === 'agreement' ? <AgreementPreview item={preview} desk={desk} /> : <SharedView show={shownFrom(preview, desk, deskId)} screen={null} hostName="" />}</div>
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

function ItemForm({ item, currency, busy, error, onSave, onClose }: { item: FolderItem; currency: string; busy: boolean; error: string; onSave: (item: FolderItem) => void; onClose: () => void }) {
  const { t, language } = useCopy();
  const products = useEntities<Product & { archived?: boolean }>('products').filter(product => product.status === 'Published' && !product.archived);
  const [value, setValue] = useState(item);
  const set = (patch: Partial<FolderItem>) => setValue(current => ({ ...current, ...patch }));
  const offer = value.kind === 'offer', lines = value.lines ?? [];
  const choose = (id: string) => {
    const product = products.find(row => row.id === id);
    set(product ? { productId: id, url: '', title: value.title || product.name.slice(0, 120), price: value.price || `${Number(product.price).toLocaleString('en')} ${product.currency || currency}` } : { productId: '' });
  };
  return (
    <div className="sdk-room sdk-room-over" role="dialog" aria-modal="true" aria-label={offer ? t('Offer', 'عرض') : t('Edit', 'تعديل')} onKeyDown={event => { if (event.key === 'Escape') onClose(); }}>
      <form className="sdk-result-card sdk-form" lang={language} onSubmit={event => { event.preventDefault(); onSave(value); }}>
        <h2>{kindName(value.kind, t)}</h2>
        {offer && <label>{t('Product to pay for', 'المنتج المطلوب دفعه')}
          <select value={value.productId ?? ''} onChange={event => choose(event.target.value)}><option value="">{t('No product, use my own link', 'بدون منتج، سأستخدم رابطي')}</option>{products.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}</select>
          <small>{t('The customer gets a button that opens its checkout.', 'يظهر للعميل زر يفتح صفحة الدفع.')}</small></label>}
        <label>{t('Name', 'الاسم')}<input required autoFocus maxLength={120} dir="auto" value={value.title} onChange={event => set({ title: event.target.value })} /></label>
        <label>{t('Text', 'النص')}<textarea rows={3} maxLength={600} dir="auto" value={value.body} onChange={event => set({ body: event.target.value })} /></label>
        {offer && <>
          <fieldset><legend>{t('What is included', 'ماذا يشمل العرض')}</legend>
            {lines.map((line, at) => <div key={at} className="sdk-line">
              <input aria-label={t('Item', 'البند')} placeholder={t('Setup', 'الإعداد')} maxLength={80} dir="auto" value={line.label} onChange={event => set({ lines: lines.map((row, index) => (index === at ? { ...row, label: event.target.value } : row)) })} />
              <input aria-label={t('Price or detail', 'السعر أو التفاصيل')} placeholder={`800 ${currency}`} maxLength={60} dir="auto" value={line.value} onChange={event => set({ lines: lines.map((row, index) => (index === at ? { ...row, value: event.target.value } : row)) })} />
              <button type="button" className="sdk-icon" aria-label={t('Remove {name}', 'إزالة {name}', { name: line.label })} onClick={() => set({ lines: lines.filter((_, index) => index !== at) })}><X size={16} /></button>
            </div>)}
            {lines.length < 8 && <button type="button" className="sdk-text" onClick={() => set({ lines: [...lines, { label: '', value: '' }] })}><Plus size={15} />{t('Add a line', 'أضف سطرًا')}</button>}
          </fieldset>
          <div className="sdk-two">
            <label>{t('Total price', 'السعر الإجمالي')}<input maxLength={60} dir="auto" placeholder={`1,500 ${currency}`} value={value.price ?? ''} onChange={event => set({ price: event.target.value })} /></label>
            <label>{t('Button text', 'نص الزر')}<input maxLength={40} dir="auto" placeholder={t('Pay now', 'ادفع الآن')} value={value.button ?? ''} onChange={event => set({ button: event.target.value })} /></label>
          </div>
        </>}
        {!value.productId && (value.kind === 'slide' ? <div className="sdk-file"><label>{t('Picture (optional)', 'صورة (اختياري)')}<input type="url" dir="ltr" placeholder="https://" value={value.url} onChange={event => set({ url: event.target.value })} /></label><WorkspaceMediaPickerButton accept="image" className="sac-secondary" label={t('Media Storage', 'مكتبة الوسائط')} onSelectUrl={url => set({ url })} /></div>
          : <label>{offer ? t('Payment link', 'رابط الدفع') : t('Link', 'الرابط')}<input type="url" dir="ltr" required={!offer} placeholder="https://" value={value.url} onChange={event => set({ url: event.target.value })} /></label>)}
        <label className="sdk-check"><input type="checkbox" checked={value.ai !== false} onChange={event => set({ ai: event.target.checked })} /><span>{t('The AI assistant may show this by itself', 'يمكن للمساعد الذكي عرض هذا بنفسه')}</span></label>
        {value.ai !== false && <label>{t('Show it when they ask about (optional)', 'اعرضه عندما يسألون عن (اختياري)')}<input maxLength={200} dir="auto" placeholder={t('the price of a website', 'سعر الموقع')} value={value.when ?? ''} onChange={event => set({ when: event.target.value })} /><small>{t('If nothing fits what they ask, the assistant shows nothing.', 'إذا لم يوجد ما يناسب سؤالهم، فلن يعرض المساعد شيئًا.')}</small></label>}
        {error && <p className="sac-error" role="alert">{error}</p>}
        <footer><button type="submit" className="sac-primary" disabled={busy}>{busy && <Loader2 size={16} className="sac-spin" />}{t('Save', 'حفظ')}</button><button type="button" className="sac-secondary" onClick={onClose}>{t('Cancel', 'إلغاء')}</button></footer>
      </form>
    </div>
  );
}
