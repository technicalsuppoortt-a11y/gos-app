import { useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { useEntities } from '../../backend/workspace';
import { WorkspaceMediaPickerButton } from '../../components/media-storage/WorkspaceMediaPicker';
import type { Product } from '../../types/business';
import { useAiOpen } from './aiOpen';
import type { SlideLook } from './callStore';
import { useCopy, type Copy } from './copy';
import { blanksIn, shownFrom, type DeskSettings, type FolderItem, type ItemKind } from './desk';
import { VisitorScreen } from './VisitorScreen';

export const kindName = (kind: ItemKind, t: Copy) => ({ slide: t('Slide', 'شريحة'), image: t('Image', 'صورة'), pdf: t('PDF', 'PDF'), video: t('Video', 'فيديو'), file: t('File', 'ملف'), offer: t('Offer', 'عرض'), agreement: t('Agreement', 'اتفاق') }[kind]);

/** A slide, an offer or a file, with the customer's screen beside it. Media Storage opens on top and has forms of its own: neither its Enter nor its Escape may reach this one. */
export function ItemForm({ item, desk, deskId, currency, busy, error, onSave, onClose }: { item: FolderItem; desk: DeskSettings; deskId: string; currency: string; busy: boolean; error: string; onSave: (item: FolderItem) => void; onClose: () => void }) {
  const { t, language } = useCopy(), withAi = useAiOpen();
  const products = useEntities<Product & { archived?: boolean }>('products').filter(product => product.status === 'Published' && !product.archived);
  const [value, setValue] = useState(item);
  const set = (patch: Partial<FolderItem>) => setValue(current => ({ ...current, ...patch }));
  const offer = value.kind === 'offer', slide = value.kind === 'slide', lines = value.lines ?? [], blanks = blanksIn(value);
  const looks: [SlideLook | '', string][] = [['', t('Plain', 'بسيط')], ['cover', t('Cover', 'غلاف')], ['steps', t('Steps', 'خطوات')], ['list', t('Checklist', 'قائمة نقاط')], ['compare', t('Now and with us', 'الآن ومعنا')], ['facts', t('Facts', 'معلومات')], ['numbers', t('Big numbers', 'أرقام كبيرة')], ['prices', t('Price list', 'قائمة أسعار')], ['quote', t('Words of a customer', 'كلام عميل')]];
  // What the two halves of a line are called depends on the design.
  const [first, second] = offer ? [t('Item', 'البند'), t('Price or detail', 'السعر أو التفاصيل')] : ({ steps: [t('Step', 'الخطوة'), t('Explanation', 'الشرح')], list: [t('Point', 'النقطة'), t('Explanation', 'الشرح')], compare: [t('How it is now', 'كيف الحال الآن'), t('How it is with you', 'كيف يصبح معك')], facts: [t('What it is', 'ما هو'), t('Number or fact', 'الرقم أو المعلومة')],
    numbers: [t('Number', 'الرقم'), t('What it means', 'ماذا يعني')], prices: [t('Name of the item', 'اسم البند'), t('Price', 'السعر')], quote: [t('Name of the customer', 'اسم العميل'), t('What they bought', 'ماذا اشترى')] } as Partial<Record<SlideLook, [string, string]>>)[value.look ?? 'cover'] ?? ['', ''];
  const withLines = offer || slide && Boolean(first);
  const finish = (): FolderItem => ({ ...value, ...(slide && !withLines ? { lines: [] } : {}) });
  const choose = (id: string) => {
    const product = products.find(row => row.id === id);
    set(product ? { productId: id, url: '', title: value.title || product.name.slice(0, 120), price: !value.price || value.price.includes('[✎') ? `${Number(product.price).toLocaleString('en')} ${product.currency || currency}` : value.price } : { productId: '' });
  };
  return (
    <div className="sdk-room sdk-room-over" role="dialog" aria-modal="true" aria-label={offer ? t('Offer', 'عرض') : t('Edit', 'تعديل')} onKeyDown={event => { if (event.key === 'Escape' && !document.querySelector('.ms-modal-backdrop')) onClose(); }}>
      <form className="sdk-result-card sdk-form sdk-item" lang={language} onSubmit={event => { event.preventDefault(); if (event.target === event.currentTarget) onSave(finish()); }}>
        <div>
          <h2>{kindName(value.kind, t)}</h2>
          {blanks.length > 0 && <p className="sdk-info">{t('Replace the words in brackets: {blanks}. Nobody can show this until then.', 'اكتب بدل الكلمات بين الأقواس: {blanks}. ولا يمكن لأحد عرض هذا قبل ذلك.', { blanks: blanks.join(', ') })}</p>}
          {slide && <fieldset><legend>{t('Design', 'التصميم')}</legend><div className="sdk-choices" role="radiogroup" aria-label={t('Design', 'التصميم')}>{looks.map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={(value.look ?? '') === key} onClick={() => set({ look: key || undefined })}>{label}</button>)}</div></fieldset>}
          {offer && <label>{t('Product to pay for', 'المنتج المطلوب دفعه')}
            <select value={value.productId ?? ''} onChange={event => choose(event.target.value)}><option value="">{t('No product, use my own link', 'بدون منتج، سأستخدم رابطي')}</option>{products.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}</select>
            <small>{t('The customer gets a button that opens its checkout.', 'يظهر للعميل زر يفتح صفحة الدفع.')}</small></label>}
          <label>{t('Name', 'الاسم')}<input required autoFocus maxLength={120} dir="auto" value={value.title} onChange={event => set({ title: event.target.value })} /></label>
          <label>{value.look === 'quote' && slide ? t('What they said', 'ماذا قال') : t('Text', 'النص')}<textarea rows={3} maxLength={600} dir="auto" value={value.body} onChange={event => set({ body: event.target.value })} /></label>
          {withLines && <fieldset><legend>{offer ? t('What is included', 'ماذا يشمل العرض') : t('Lines', 'السطور')}</legend>
            {lines.map((line, at) => <div key={at} className="sdk-line">
              <input aria-label={first} placeholder={offer ? t('Setup', 'الإعداد') : first} maxLength={80} dir="auto" value={line.label} onChange={event => set({ lines: lines.map((row, index) => (index === at ? { ...row, label: event.target.value } : row)) })} />
              <input aria-label={second} placeholder={offer ? `800 ${currency}` : second} maxLength={offer ? 60 : 140} dir="auto" value={line.value} onChange={event => set({ lines: lines.map((row, index) => (index === at ? { ...row, value: event.target.value } : row)) })} />
              <button type="button" className="sdk-icon" aria-label={t('Remove {name}', 'إزالة {name}', { name: line.label })} onClick={() => set({ lines: lines.filter((_, index) => index !== at) })}><X size={16} /></button>
            </div>)}
            {lines.length < 8 && <button type="button" className="sdk-text" onClick={() => set({ lines: [...lines, { label: '', value: '' }] })}><Plus size={15} />{t('Add a line', 'أضف سطرًا')}</button>}
          </fieldset>}
          {offer && <div className="sdk-two">
            <label>{t('Total price', 'السعر الإجمالي')}<input maxLength={60} dir="auto" placeholder={`1,500 ${currency}`} value={value.price ?? ''} onChange={event => set({ price: event.target.value })} /></label>
            <label>{t('Button text', 'نص الزر')}<input maxLength={40} dir="auto" placeholder={t('Pay now', 'ادفع الآن')} value={value.button ?? ''} onChange={event => set({ button: event.target.value })} /></label>
          </div>}
          {!value.productId && (value.kind === 'slide' ? <div className="sdk-file"><label>{t('Picture (optional)', 'صورة (اختياري)')}<input type="url" dir="ltr" placeholder="https://" value={value.url} onChange={event => set({ url: event.target.value })} /></label><WorkspaceMediaPickerButton accept="image" className="sac-secondary" label={t('Media Storage', 'مكتبة الوسائط')} onSelectUrl={url => set({ url })} /></div>
            : <label>{offer ? t('Payment link', 'رابط الدفع') : t('Link', 'الرابط')}<input type="url" dir="ltr" required={!offer} placeholder="https://" value={value.url} onChange={event => set({ url: event.target.value })} /></label>)}
          {withAi && <label className="sdk-check"><input type="checkbox" checked={value.ai !== false} onChange={event => set({ ai: event.target.checked })} /><span>{t('The AI assistant may show this by itself', 'يمكن للمساعد الذكي عرض هذا بنفسه')}</span></label>}
          {withAi && value.ai !== false && <label>{t('Show it when they ask about (optional)', 'اعرضه عندما يسألون عن (اختياري)')}<input maxLength={200} dir="auto" placeholder={t('the price of a website', 'سعر الموقع')} value={value.when ?? ''} onChange={event => set({ when: event.target.value })} /><small>{t('If nothing fits what they ask, the assistant shows nothing.', 'إذا لم يوجد ما يناسب سؤالهم، فلن يعرض المساعد شيئًا.')}</small></label>}
          {error && <p className="sac-error" role="alert">{error}</p>}
          <footer><button type="submit" className="sac-primary" disabled={busy}>{busy && <Loader2 size={16} className="sac-spin" />}{t('Save', 'حفظ')}</button><button type="button" className="sac-secondary" onClick={onClose}>{t('Cancel', 'إلغاء')}</button></footer>
        </div>
        <VisitorScreen desk={desk} language={desk.language} show={shownFrom(finish(), { ...desk, items: [] }, deskId)} />
      </form>
    </div>
  );
}
