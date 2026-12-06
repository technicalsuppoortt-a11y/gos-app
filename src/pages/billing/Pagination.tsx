import type { usePagination } from './usePagination';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { BookingSelect as DashboardSelect } from '../booking/BookingSelect';
import { useCopy } from './ui';

export function Pagination({
  size,
  page,
  pages,
  total,
  setPage,
  setSize,
  sizeOptions = [5, 10, 20, 50],
}: Omit<ReturnType<typeof usePagination>, 'rows'> & { sizeOptions?: readonly number[] }) {
  const c = useCopy();
  // Note: global `rtl.css` already mirrors `.lucide-chevron-*` and `.lucide-chevrons-*` via `scale: -1 1`
  // under `html[dir="rtl"]`. Using canonical directional icons avoids double-flipping in RTL.
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  const fromRow = total ? (page - 1) * size + 1 : 0;
  const toRow = Math.min(page * size, total);

  return (
    <div className="bl-pagination">
      <label className="bl-pagination-size">
        <span>{c.t('Rows per page', 'عدد الصفوف')}</span>
        <DashboardSelect
          className="bl-input"
          value={size}
          aria-label={c.t('Rows per page', 'عدد الصفوف')}
          onChange={event => setSize(Number(event.target.value))}
        >
          {sizeOptions.map(value => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </DashboardSelect>
      </label>

      <span className="bl-pagination-summary" aria-live="polite">
        {c.t('Showing', 'عرض')}{' '}
        <bdi dir="ltr">
          {c.num(fromRow)}–{c.num(toRow)}
        </bdi>{' '}
        {c.t('of', 'من أصل')} <bdi dir="ltr">{c.num(total)}</bdi>
      </span>

      <nav aria-label={c.t('Pagination', 'التنقل بين الصفحات')}>
        <button
          type="button"
          className="bl-btn icon"
          aria-label={c.t('First page', 'الصفحة الأولى')}
          disabled={page <= 1}
          onClick={() => setPage(1)}
        >
          <ChevronsLeft size={15} />
        </button>
        <button
          type="button"
          className="bl-btn icon"
          aria-label={c.t('Previous page', 'الصفحة السابقة')}
          disabled={page <= 1}
          onClick={() => setPage(Math.max(1, page - 1))}
        >
          <ChevronLeft size={15} />
        </button>
        {Array.from({ length: Math.min(5, pages) }, (_, index) => start + index).map(value => (
          <button
            type="button"
            key={value}
            aria-current={page === value ? 'page' : undefined}
            aria-label={`${c.t('Page', 'صفحة')} ${value}`}
            className={`bl-btn bl-pagination-page${page === value ? ' primary' : ''}`}
            onClick={() => setPage(value)}
          >
            {value}
          </button>
        ))}
        <button
          type="button"
          className="bl-btn icon"
          aria-label={c.t('Next page', 'الصفحة التالية')}
          disabled={page >= pages}
          onClick={() => setPage(Math.min(pages, page + 1))}
        >
          <ChevronRight size={15} />
        </button>
        <button
          type="button"
          className="bl-btn icon"
          aria-label={c.t('Last page', 'الصفحة الأخيرة')}
          disabled={page >= pages}
          onClick={() => setPage(pages)}
        >
          <ChevronsRight size={15} />
        </button>
      </nav>
    </div>
  );
}
