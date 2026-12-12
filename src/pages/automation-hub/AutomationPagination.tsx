import { Select } from '../../components/ui/Select'
import { uiDirection, useUILanguage } from '../../i18n/display'
import { automationCopy } from './copy'
import './automationControls.css'

export function AutomationPagination({ total, page, pageSize, onPageChange, onPageSizeChange }: {
  total: number
  page: number
  pageSize: number
  onPageChange: (page: number) => void
  onPageSizeChange: (size: number) => void
}) {
  const language = useUILanguage()
  const text = (key: Parameters<typeof automationCopy>[0]) => automationCopy(key, language)
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const current = Math.min(Math.max(1, page), pages)
  const number = (n: number) => n.toLocaleString(language)
  const start = Math.max(1, Math.min(current - 1, pages - 2))
  const visible = new Set([1, pages, ...Array.from({ length: Math.min(3, pages) }, (_, i) => start + i)])
  const numbers = [...visible].filter(n => n <= pages).sort((a, b) => a - b)
  const direction = uiDirection()
  const previousPoint = direction === 'rtl' ? 'right' : 'left'
  const nextPoint = direction === 'rtl' ? 'left' : 'right'

  return <div className="au-pagination" dir={direction}>
    <div className="au-page-summary">
      <span className="au-page-range" role="status" aria-live="polite" aria-atomic="true">
        {text('results')}: <bdi dir="ltr"><b>{number(total ? (current - 1) * pageSize + 1 : 0)}–{number(Math.min(current * pageSize, total))}</b> / {number(total)}</bdi>
      </span>
      <div className="au-page-size">
        <span aria-hidden="true">{text('rows')}</span>
        <Select className="au-select au-size-select" aria-label={text('rows')} value={String(pageSize)} onChange={value => onPageSizeChange(Number(value))}
          options={[5, 10, 20, 50].map(n => ({ value: String(n), label: number(n) }))} />
      </div>
    </div>
    <nav className="au-page-nav" dir={direction} style={{ flexDirection: 'row' }} aria-label={text('pagination')}>
      <button type="button" className="au-page-step" aria-label={text('previous')} disabled={current === 1} onClick={() => onPageChange(Math.max(1, current - 1))}><span className="au-page-chevron" data-point={previousPoint} aria-hidden="true" /><span className="au-page-step-label">{text('previous')}</span></button>
      {numbers.map((n, index) => <span className="au-page-item" key={n}>
        {index > 0 && n - numbers[index - 1] > 1 && <span className="au-page-gap" aria-hidden="true">…</span>}
        <button type="button" className="au-page-number" aria-label={`${text('page')} ${number(n)}`} aria-current={current === n ? 'page' : undefined} onClick={() => onPageChange(n)}>{number(n)}</button>
      </span>)}
      <button type="button" className="au-page-step" aria-label={text('next')} disabled={current === pages} onClick={() => onPageChange(Math.min(pages, current + 1))}><span className="au-page-step-label">{text('next')}</span><span className="au-page-chevron" data-point={nextPoint} aria-hidden="true" /></button>
    </nav>
  </div>
}
