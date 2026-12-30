import { useState } from 'react';
import { Search } from 'lucide-react';
import { useCopy } from './copy';
import { plainWords } from './format';

const SIZES = [5, 10, 20];
/** How many rows one person likes to see in one list. Kept in this browser. */
export function useRows(list: string, first: number) {
  const key = `gos.sales.rows.${list}`;
  const [size, setSize] = useState(() => { try { const kept = Number(localStorage.getItem(key)); return SIZES.includes(kept) ? kept : first; } catch { return first; } });
  return [size, (next: number) => { setSize(next); try { localStorage.setItem(key, String(next)); } catch { /* A private window forgets it. */ } }] as const;
}

/** The part of a list that is on the screen. A list that got shorter never leaves an empty page behind. */
export function usePages<Item>(rows: Item[], size: number) {
  const [asked, setPage] = useState(0), page = Math.min(asked, Math.max(0, Math.ceil(rows.length / size) - 1));
  return { page, setPage, shown: rows.slice(page * size, (page + 1) * size) };
}

/** Under a list: how many rows, which ones these are, and the way back and on. */
export function Pager({ name, page, size, total, onPage, onSize }: { /** The list, for screen readers. */ name: string; page: number; size: number; total: number; onPage: (page: number) => void; onSize: (size: number) => void }) {
  const { t } = useCopy();
  if (total <= SIZES[0] && !page) return null;
  const from = page * size + 1, to = Math.min(total, (page + 1) * size);
  return <nav className="sdk-pager" aria-label={name}>
    <label>{t('Rows', 'عدد الصفوف')}<select value={size} onChange={event => { onSize(Number(event.target.value)); onPage(0); }}>{SIZES.map(count => <option key={count}>{count}</option>)}</select></label>
    <span role="status">{t('{from} to {to} of {total}', '{from} إلى {to} من {total}', { from, to, total: total.toLocaleString('en-US') })}</span>
    <div><button type="button" disabled={page === 0} onClick={() => onPage(page - 1)}>{t('Previous', 'السابق')}</button><button type="button" disabled={to >= total} onClick={() => onPage(page + 1)}>{t('Next', 'التالي')}</button></div>
  </nav>;
}

export function SearchBox({ value, label, onChange }: { value: string; label: string; onChange: (value: string) => void }) {
  return <label className="sdk-search"><Search size={16} aria-hidden="true" /><input type="search" dir="auto" maxLength={80} placeholder={label} aria-label={label} value={value} onChange={event => onChange(event.target.value)} /></label>;
}

const digitsIn = (text: string) => text.replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/\D/g, '');
/** Every word has to be somewhere in the row. A phone number is found however it is written: with spaces, a plus, or a zero in front. */
export function finder(search: string) {
  const words = plainWords(search).split(' ').filter(Boolean), digits = digitsIn(search).replace(/^0+/, '');
  const isNumber = digits.length >= 3 && /^[\d٠-٩\s().+-]+$/.test(search.trim());
  return (fields: (string | undefined)[]) => {
    if (!words.length) return true;
    if (isNumber && fields.some(field => field && digitsIn(field).includes(digits))) return true;
    const text = plainWords(fields.filter(Boolean).join(' '));
    return words.every(word => text.includes(word));
  };
}
