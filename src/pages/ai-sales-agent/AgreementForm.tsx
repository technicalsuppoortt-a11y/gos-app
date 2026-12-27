import { useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { BLANKS } from './agreements';
import { useCopy } from './copy';
import type { FolderItem } from './desk';

/** Writing an agreement for the sales folder. The same text serves every customer; the blanks are filled in during the call. */
export function AgreementForm({ item, currency, busy, error, onSave, onClose }: { item: FolderItem; currency: string; busy: boolean; error: string; onSave: (item: FolderItem) => void; onClose: () => void }) {
  const { t, language } = useCopy();
  const [value, setValue] = useState(item);
  const words = useRef<HTMLTextAreaElement>(null);
  const set = (patch: Partial<FolderItem>) => setValue(current => ({ ...current, ...patch }));
  const terms = value.terms ?? '';
  const names = { name: t('Customer\'s name', 'اسم العميل'), price: t('Price', 'السعر'), date: t('Date', 'التاريخ'), company: t('Your company', 'شركتك') };
  const insert = (blank: typeof BLANKS[number]) => {
    const box = words.current, from = box?.selectionStart ?? terms.length, to = box?.selectionEnd ?? from, text = `{${blank}}`;
    set({ terms: (terms.slice(0, from) + text + terms.slice(to)).slice(0, 10_000) });
    requestAnimationFrame(() => { box?.focus(); box?.setSelectionRange(from + text.length, from + text.length); });
  };
  const example = t('This agreement is between {company} and {name}, on {date}.\n\n1. What you get\n[Write what is included]\n\n2. Price and payment\nThe price is {price}. [Write when and how they pay]\n\n3. Start and length\n[Write when it starts and how long it lasts]\n\n4. Stopping\n[Write how each side can end it]',
    'هذا الاتفاق بين {company} و{name} بتاريخ {date}.\n\n1. ماذا يشمل الاتفاق\n[اكتب ما يشمله]\n\n2. السعر والدفع\nالسعر هو {price}. [اكتب موعد وطريقة الدفع]\n\n3. البداية والمدة\n[اكتب موعد البداية ومدة الاتفاق]\n\n4. إنهاء الاتفاق\n[اكتب كيف يمكن لكل طرف إنهاؤه]');
  return (
    <div className="sdk-room sdk-room-over" role="dialog" aria-modal="true" aria-label={t('Agreement', 'اتفاق')} onKeyDown={event => { if (event.key === 'Escape') onClose(); }}>
      <form className="sdk-result-card sdk-form agr-edit" lang={language} onSubmit={event => { event.preventDefault(); onSave(value); }}>
        <h2>{t('Agreement', 'اتفاق')}</h2>
        <label>{t('Name', 'الاسم')}<input required autoFocus maxLength={120} dir="auto" value={value.title} onChange={event => set({ title: event.target.value })} /></label>
        <label>{t('Your company: name, address and email', 'شركتك: الاسم والعنوان والبريد الإلكتروني')}<textarea required rows={3} maxLength={300} dir="auto" value={value.seller ?? ''} onChange={event => set({ seller: event.target.value })} /><small>{t('Put the company\'s full name on the first line.', 'اكتب اسم الشركة الكامل في السطر الأول.')}</small></label>
        <div className="agr-write">
          <label>{t('Text of the agreement', 'نص الاتفاق')}<textarea ref={words} required rows={10} maxLength={10_000} dir="auto" value={terms} onChange={event => set({ terms: event.target.value })} /></label>
          {terms ? <div className="agr-blanks" role="group" aria-label={t('Fill in by itself', 'يُملأ تلقائيًا')}><span>{t('Fill in by itself:', 'يُملأ تلقائيًا:')}</span>{BLANKS.map(blank => <button key={blank} type="button" onClick={() => insert(blank)}>{names[blank]}</button>)}</div>
            : <button type="button" className="sdk-text" onClick={() => set({ terms: example })}>{t('Start from an example', 'ابدأ من مثال')}</button>}
          {/\[[^\]]+\]/.test(terms) && <p className="sdk-info">{t('Replace the parts between [ ] with your own words.', 'استبدل الأجزاء بين [ ] بكلماتك.')}</p>}
        </div>
        <label>{t('Price (you can change it on the call)', 'السعر (يمكنك تغييره في المكالمة)')}<input maxLength={60} dir="auto" placeholder={`1,500 ${currency}`} value={value.price ?? ''} onChange={event => set({ price: event.target.value })} /></label>
        <label className="agr-tick"><input type="checkbox" checked={Boolean(value.consumer)} onChange={event => set({ consumer: event.target.checked })} /><span>{t('The customer is a private person', 'العميل فرد وليس شركة')}<small>{t('They get a button to withdraw, as the law in the EU asks. Turn it off for business customers.', 'يظهر له زر للانسحاب كما يطلب القانون في الاتحاد الأوروبي. أوقفه مع العملاء من الشركات.')}</small></span></label>
        {value.consumer && <label>{t('Days to withdraw after signing', 'أيام الانسحاب بعد التوقيع')}<input type="number" min={14} max={365} required value={value.withdrawDays ?? 14} onChange={event => set({ withdrawDays: Number(event.target.value) })} /><small>{t('At least 14. For goods that arrive later, add the days of delivery.', '14 يومًا على الأقل. وللبضائع التي تصل لاحقًا، أضف أيام التوصيل.')}</small></label>}
        <p className="sdk-info">{t('Ask a lawyer to check this text before you use it with customers.', 'اطلب من محامٍ مراجعة هذا النص قبل استخدامه مع العملاء.')}</p>
        {error && <p className="sac-error" role="alert">{error}</p>}
        <footer><button type="submit" className="sac-primary" disabled={busy}>{busy && <Loader2 size={16} className="sac-spin" />}{t('Save', 'حفظ')}</button><button type="button" className="sac-secondary" onClick={onClose}>{t('Cancel', 'إلغاء')}</button></footer>
      </form>
    </div>
  );
}
