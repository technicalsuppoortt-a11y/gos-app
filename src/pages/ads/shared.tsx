import React from 'react'
import { ArrowDown, ArrowUp, CalendarDays, Image as ImageIcon, Megaphone, MessageCircle, MousePointer2, ShoppingCart, Smartphone, Users, X, type LucideIcon } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import i18n from '../../i18n/i18n'
import { adsApi, type Account, type MetricValue, type Period, type PeriodQuery } from './api'

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
export const locale = () => (i18n.language.startsWith('ar') ? 'ar-EG-u-nu-latn' : i18n.language.startsWith('de') ? 'de-DE' : i18n.language.startsWith('nl') ? 'nl-NL' : 'en-GB')
export const formatDate = (value?: string | null) =>
  value ? new Date(value).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) : '—'
/** A calendar day in the ad account's own time zone, as Meta shows it. */
export const formatDay = (value?: string | null, timeZone?: string | null) => {
  if (!value) return '—'
  const show = (zone?: string) => new Date(value).toLocaleDateString(locale(), { dateStyle: 'medium', timeZone: zone })
  try { return show(timeZone || undefined) } catch { return show() }
}
export const formatTime = (value?: string | null) => (value ? new Date(value).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : '')
export const formatAgo = (value?: string | null) => {
  if (!value) return '—'
  const minutes = Math.round((new Date(value).getTime() - Date.now()) / 6e4)
  const f = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' })
  return Math.abs(minutes) < 60 ? f.format(minutes, 'minute') : Math.abs(minutes) < 1440 ? f.format(Math.round(minutes / 60), 'hour') : f.format(Math.round(minutes / 1440), 'day')
}
export const formatNumber = (value?: number | null, digits = 0) =>
  value === null || value === undefined ? '—' : new Intl.NumberFormat(locale(), { maximumFractionDigits: digits }).format(value)
export const formatMoney = (value: number | null | undefined, currency: string) =>
  value === null || value === undefined ? '—' : `${currency || 'USD'} ${formatNumber(value, 2)}`
export const formatPercent = (value?: number | null) => (value === null || value === undefined ? '—' : `${formatNumber(value, 2)}%`)
export const formatRoas = (value?: number | null) => (value === null || value === undefined ? '—' : `${formatNumber(value, 2)}x`)

/** A rise is good for results and ROAS, bad for spend and cost per result. */
export const changeClass = (value: number | null | undefined, goodWhenUp: boolean) =>
  value === null || value === undefined || value === 0 ? 'ad-flat' : (value > 0) === goodWhenUp ? 'ad-up' : 'ad-down'
export const changeText = (value: number | null | undefined) =>
  value === null || value === undefined ? '—' : `${value > 0 ? '+' : ''}${formatNumber(value, 1)}%`

export const PERIODS: { value: Period; label: string; long: string }[] = [
  { value: 'last_7d', label: '7 days', long: 'Last 7 days' },
  { value: 'last_14d', label: '14 days', long: 'Last 14 days' },
  { value: 'last_30d', label: '30 days', long: 'Last 30 days' },
]

export type PeriodState = PeriodQuery
export function PeriodSelect({ value, onChange, custom }: { value: PeriodState['period']; onChange: (v: PeriodState['period']) => void; custom?: boolean }) {
  return (
    <label className="ad-select">
      <CalendarDays size={18} aria-hidden="true" />
      <select aria-label={t('Period')} value={value} onChange={e => onChange(e.target.value as PeriodState['period'])}>
        {PERIODS.map(p => <option key={p.value} value={p.value}>{t(p.long)}</option>)}
        {custom && <option value="custom">{t('Custom')}</option>}
      </select>
    </label>
  )
}
export const periodLabel = (p: PeriodState) =>
  p.period === 'custom' ? `${p.since ?? ''} – ${p.until ?? ''}` : t(PERIODS.find(x => x.value === p.period)?.label ?? '')

/** Where a number comes from: Meta, the CRM, or computed from both. Shown next to every figure. */
export function SourceTag({ source }: { source: MetricValue['source'] | 'meta+crm' }) {
  const label = source === 'meta' ? 'Meta' : source === 'crm' ? 'CRM' : 'Meta+CRM'
  const cls = source === 'meta' ? 'ad-src-meta' : source === 'crm' ? 'ad-src-crm' : 'ad-src-mix'
  return <span className={`ad-src ${cls}`} title={t(source === 'meta' ? 'From Meta Ads' : source === 'crm' ? 'From the CRM' : 'Computed from both')}>{label}</span>
}

export type Kpi = { label: string; value: string; icon?: LucideIcon; tone?: 'ok'; change?: number | null; goodWhenUp?: boolean; source?: MetricValue['source'] | 'meta+crm'; hint?: string; alert?: boolean }

const sourceText = (s: NonNullable<Kpi['source']>) => t(s === 'meta' ? 'From Meta Ads' : s === 'crm' ? 'From the CRM' : 'Computed from both')

export function KpiGrid({ items, boxed }: { items: Kpi[]; boxed?: boolean }) {
  return (
    <section className={`ad-kpis ${items.length > 5 ? 'is-dense' : ''} ${boxed ? 'is-boxed' : ''}`} style={{ '--n': items.length } as React.CSSProperties} aria-label={t('Key numbers')}>
      {items.map(kpi => {
        const Icon = kpi.icon
        return (
          <div className="ad-card ad-kpi" key={kpi.label} title={[kpi.source && sourceText(kpi.source), kpi.change != null && t('vs previous'), kpi.hint].filter(Boolean).join(' · ') || undefined}>
            {Icon && <span className={`ad-kpi-icon ${kpi.tone === 'ok' ? 'is-ok' : ''}`} aria-hidden="true"><Icon /></span>}
            <div className="ad-kpi-body">
              <p className="ad-kpi-label">{t(kpi.label)}</p>
              <p className="ad-kpi-value"><bdi>{kpi.value}</bdi></p>
              {kpi.change !== undefined && kpi.change !== null && (
                <p className={`ad-kpi-hint ${changeClass(kpi.change, kpi.goodWhenUp ?? true)}`}>
                  {kpi.change !== 0 && (kpi.change > 0 ? <ArrowUp size={14} aria-hidden="true" /> : <ArrowDown size={14} aria-hidden="true" />)}
                  <bdi dir="ltr">{changeText(kpi.change)}</bdi><span className="ad-sr-only">{t('vs previous')}</span>
                </p>
              )}
              {kpi.change === null && <p className="ad-kpi-hint ad-flat">{t('no earlier period to compare')}</p>}
              {kpi.hint && kpi.change === undefined && <p className={`ad-kpi-hint ${kpi.alert ? 'ad-down' : 'ad-flat'}`}>{kpi.hint}</p>}
            </div>
          </div>
        )
      })}
    </section>
  )
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className="ad-switch" onClick={() => onChange(!checked)} />
}

export const objectiveIcon = (v?: string | null): LucideIcon => {
  const s = v ?? ''
  if (s.includes('LEAD')) return Users
  if (s.includes('ENGAGEMENT') || s.includes('CONVERSATION')) return MessageCircle
  if (s.includes('SALES') || s.includes('VALUE')) return ShoppingCart
  if (s.includes('TRAFFIC') || s.includes('CLICK') || s.includes('LANDING')) return MousePointer2
  return s.includes('APP') ? Smartphone : Megaphone
}

/** Creative pictures by ad, ad set and campaign id. Meta only has them on ads, so the others borrow their top ad's. */
export function useThumbs(account: Account) {
  const [map, setMap] = React.useState<Record<string, string>>({})
  React.useEffect(() => {
    let live = true
    setMap({})
    adsApi.structurePage(account.id, 'ad', { period: 'last_30d' }, { sort: 'spend', direction: 'desc', per_page: 100 }).then(r => {
      const next: Record<string, string> = {}
      for (const row of r.rows) {
        const url = row.creative?.thumbnail_url
        if (typeof url === 'string') for (const id of [row.id, row.ad_set_id, row.campaign_id]) if (id && !next[id]) next[id] = url
      }
      if (live) setMap(next)
    }).catch(() => undefined)
    return () => { live = false }
  }, [account.id])
  return map
}

export function Thumb({ src, icon: Icon = ImageIcon, large }: { src?: string; icon?: LucideIcon; large?: boolean }) {
  const [failed, setFailed] = React.useState('')
  return (
    <span className={`ad-thumb ${large ? 'is-large' : ''}`} aria-hidden="true">
      {src && failed !== src ? <img src={src} alt="" loading="lazy" onError={() => setFailed(src)} /> : <Icon size={large ? 30 : 18} />}
    </span>
  )
}

export function StatusPill({ status }: { status: string | null | undefined }) {
  const s = (status ?? '').toUpperCase()
  const cls = s === 'ACTIVE' ? 'ad-pill-ok' : s.includes('PAUSED') ? 'ad-pill-muted' : s.includes('DISAPPROVED') || s.includes('ERROR') ? 'ad-pill-bad' : s.includes('REVIEW') || s.includes('LEARNING') ? 'ad-pill-warn' : 'ad-pill-muted'
  const label = s === 'ACTIVE' ? 'Active' : s.includes('PAUSED') ? 'Paused' : s === 'ARCHIVED' ? 'Archived' : s === 'DELETED' ? 'Deleted' : s.includes('REVIEW') ? 'In review' : s.includes('DISAPPROVED') ? 'Disapproved' : s || '—'
  return <span className={`ad-pill ${cls}`}>{t(label)}</span>
}

export function Modal({ title, onClose, children, wide, className = '' }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean; className?: string }) {
  const box = React.useRef<HTMLDivElement>(null)
  // The keyboard starts inside the dialog, stays there, and goes back to the opening button afterwards.
  React.useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    if (!box.current?.contains(before)) box.current?.focus()
    return () => before?.focus?.()
  }, [])
  const keepFocus = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || !box.current) return
    const all = [...box.current.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex="0"]')].filter(x => !x.matches(':disabled') && x.tabIndex >= 0 && x.getClientRects().length > 0)
    const edge = e.shiftKey ? all[0] : all[all.length - 1]
    if (document.activeElement !== edge && !(e.shiftKey && document.activeElement === box.current)) return
    e.preventDefault();
    (e.shiftKey ? all[all.length - 1] : all[0])?.focus()
  }
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="ad-modal-back" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={box} tabIndex={-1} onKeyDown={keepFocus} className={`ad-modal ${wide ? 'ad-modal-wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-label={t(title)}>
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
