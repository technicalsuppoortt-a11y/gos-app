import React from 'react'
import { X } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import i18n from '../../i18n/i18n'
import type { MetricValue, Period, PeriodQuery } from './api'

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
export const locale = () => (i18n.language.startsWith('ar') ? 'ar-EG-u-nu-latn' : 'en-GB')
export const formatDate = (value?: string | null) =>
  value ? new Date(value).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) : '—'
export const formatNumber = (value?: number | null, digits = 0) =>
  value === null || value === undefined ? '—' : new Intl.NumberFormat(locale(), { maximumFractionDigits: digits }).format(value)
export const formatMoney = (value: number | null | undefined, currency: string) =>
  value === null || value === undefined
    ? '—'
    : new Intl.NumberFormat(locale(), { style: 'currency', currency: currency || 'USD', maximumFractionDigits: 2 }).format(value)
export const formatPercent = (value?: number | null) => (value === null || value === undefined ? '—' : `${formatNumber(value, 2)}%`)
export const formatRoas = (value?: number | null) => (value === null || value === undefined ? '—' : `${formatNumber(value, 2)}x`)

/** A rise is good for results and ROAS, bad for spend and cost per result. */
export const changeClass = (value: number | null | undefined, goodWhenUp: boolean) =>
  value === null || value === undefined || value === 0 ? 'ad-flat' : (value > 0) === goodWhenUp ? 'ad-up' : 'ad-down'
export const changeText = (value: number | null | undefined) =>
  value === null || value === undefined ? '—' : `${value > 0 ? '+' : ''}${formatNumber(value, 1)}%`

export const PERIODS: { value: Period; label: string }[] = [
  { value: 'last_7d', label: '7 days' },
  { value: 'last_14d', label: '14 days' },
  { value: 'last_30d', label: '30 days' },
]

export type PeriodState = PeriodQuery
export const periodLabel = (p: PeriodState) =>
  p.period === 'custom' ? `${p.since ?? ''} – ${p.until ?? ''}` : t(PERIODS.find(x => x.value === p.period)?.label ?? '')

/** Where a number comes from: Meta, the CRM, or computed from both. Shown next to every figure. */
export function SourceTag({ source }: { source: MetricValue['source'] | 'meta+crm' }) {
  const label = source === 'meta' ? 'Meta' : source === 'crm' ? 'CRM' : 'Meta+CRM'
  const cls = source === 'meta' ? 'ad-src-meta' : source === 'crm' ? 'ad-src-crm' : 'ad-src-mix'
  return <span className={`ad-src ${cls}`} title={t(source === 'meta' ? 'From Meta Ads' : source === 'crm' ? 'From the CRM' : 'Computed from both')}>{label}</span>
}

export type Kpi = { label: string; value: string; change?: number | null; goodWhenUp?: boolean; source?: MetricValue['source'] | 'meta+crm'; hint?: string }

export function KpiGrid({ items }: { items: Kpi[] }) {
  return (
    <section className="ad-kpis" aria-label={t('Key numbers')}>
      {items.map(kpi => (
        <div className="ad-card ad-kpi" key={kpi.label}>
          <p className="ad-kpi-label">
            <span>{t(kpi.label)}</span>
            {kpi.source && <SourceTag source={kpi.source} />}
          </p>
          <p className="ad-kpi-value">{kpi.value}</p>
          {kpi.change !== undefined && (
            <p className={`ad-kpi-hint ${changeClass(kpi.change, kpi.goodWhenUp ?? true)}`}>
              {kpi.change === null ? t('no earlier period to compare') : `${changeText(kpi.change)} ${t('vs previous')}`}
            </p>
          )}
          {kpi.hint && <p className="ad-kpi-hint ad-flat">{kpi.hint}</p>}
        </div>
      ))}
    </section>
  )
}

export function StatusPill({ status }: { status: string | null | undefined }) {
  const s = (status ?? '').toUpperCase()
  const cls = s === 'ACTIVE' ? 'ad-pill-ok' : s.includes('PAUSED') ? 'ad-pill-muted' : s.includes('DISAPPROVED') || s.includes('ERROR') ? 'ad-pill-bad' : s.includes('REVIEW') || s.includes('LEARNING') ? 'ad-pill-warn' : 'ad-pill-muted'
  const label = s === 'ACTIVE' ? 'Active' : s.includes('PAUSED') ? 'Paused' : s === 'ARCHIVED' ? 'Archived' : s === 'DELETED' ? 'Deleted' : s.includes('REVIEW') ? 'In review' : s.includes('DISAPPROVED') ? 'Disapproved' : s || '—'
  return <span className={`ad-pill ${cls}`}>{t(label)}</span>
}

export function Modal({ title, onClose, children, wide, className = '' }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean; className?: string }) {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="ad-modal-back" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className={`ad-modal ${wide ? 'ad-modal-wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-label={t(title)}>
        <div className="ad-row ad-row-between">
          <h3>{t(title)}</h3>
          <button type="button" className="ad-icon-btn" onClick={onClose} aria-label={t('Close')}><X size={16} /></button>
        </div>
        <div className="ad-stack-sm ad-modal-body">{children}</div>
      </div>
    </div>
  )
}

export function EmptyState({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) {
  return (
    <div className="ad-card ad-empty">
      <b>{t(title)}</b>
      {text && <p className="ad-muted ad-small">{t(text)}</p>}
      {children}
    </div>
  )
}

/** Meta answers with a code when the app is not approved for something yet; say that plainly. */
export function ErrorNote({ error }: { error: string }) {
  if (!error) return null
  const permission = /permission|scope|ads_management|leads_retrieval|not approved|app review|(#10)|(#200)|reauth/i.test(error)
  return (
    <p className={`ad-note ${permission ? 'ad-note-warn' : 'ad-note-bad'}`} role="alert">
      {permission ? t('Meta has not granted this permission to the app yet (App Review pending). The rest keeps working.') + ' ' : ''}
      <span className="ad-small">{error}</span>
    </p>
  )
}

export const OBJECTIVES: { value: string; label: string; text: string }[] = [
  { value: 'OUTCOME_LEADS', label: 'Leads', text: 'Collect leads with an instant form or WhatsApp' },
  { value: 'OUTCOME_ENGAGEMENT', label: 'Messages & engagement', text: 'Conversations on WhatsApp, Messenger and Instagram, likes and video views' },
  { value: 'OUTCOME_TRAFFIC', label: 'Website traffic', text: 'More visits to your website or landing page' },
  { value: 'OUTCOME_SALES', label: 'Sales and purchases', text: 'More purchases and conversions from your catalog or site' },
  { value: 'OUTCOME_AWARENESS', label: 'Brand awareness', text: 'Reach the largest audience and build awareness' },
  { value: 'OUTCOME_APP_PROMOTION', label: 'App promotion', text: 'Installs and actions in your app' },
]
export const objectiveLabel = (v?: string | null) => (v ? t(OBJECTIVES.find(o => o.value === v)?.label ?? v) : '—')

const MOBILE_QUERY = '(max-width: 640px)'
export function useIsMobile() {
  const [mobile, setMobile] = React.useState(() => typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches)
  React.useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY)
    const on = () => setMobile(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return mobile
}

export function BottomSheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="ad-modal-back ad-sheet-back" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="ad-sheet" role="dialog" aria-modal="true" aria-label={t(title)}>
        <span className="ad-sheet-grip" aria-hidden="true" />
        <div className="ad-row ad-row-between">
          <h3>{t(title)}</h3>
          <button type="button" className="ad-icon-btn" onClick={onClose} aria-label={t('Close')}><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}
