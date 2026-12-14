import React from 'react'
import { Link } from 'react-router-dom'
import { useSelector } from 'react-redux'
import { CalendarDays, Megaphone, Music2, Search } from 'lucide-react'
import { useUILanguage, translateText as t } from '../../i18n/display'
import type { RootState } from '../../store'
import { adsApi, type MarketingSummary } from './api'
import { ErrorNote, KpiGrid, errorText, formatMoney, formatNumber, formatPercent, formatRoas } from './shared'
import './ads.css'

const warmMarketingSummaryCache = new Map<string, MarketingSummary>()

const CARDS = [
  { key: 'content', title: 'Content management and scheduling', text: 'Schedule and publish content on all social channels from one calendar.', icon: CalendarDays, to: '/dashboard/content', tag: 'Most used' },
  { key: 'meta', title: 'Meta Ads', text: 'Run and improve Facebook and Instagram ads with AI and tie them to CRM results.', icon: Megaphone, to: '/dashboard/ads' },
  { key: 'google', title: 'Google Ads', text: 'Run Search and YouTube campaigns and follow their performance.', icon: Search, soon: true },
  { key: 'tiktok', title: 'TikTok Ads', text: 'Run and improve TikTok ads.', icon: Music2, soon: true },
] as const

export function MarketingHub() {
  useUILanguage()
  const scopeKey = useSelector((s: RootState) => `${s.auth.user?.id ?? ''}:${s.auth.tenant?.id ?? ''}`)
  const [summaryState, setSummaryState] = React.useState<{ scope: string; data: MarketingSummary | null }>(() => ({
    scope: scopeKey,
    data: warmMarketingSummaryCache.get(scopeKey) ?? null,
  }))
  const [error, setError] = React.useState('')
  const summary =
    summaryState.scope === scopeKey
      ? summaryState.data
      : warmMarketingSummaryCache.get(scopeKey) ?? null

  React.useEffect(() => {
    let active = true
    const cached = warmMarketingSummaryCache.get(scopeKey)
    adsApi
      .summary({ period: 'last_7d' })
      .then(res => {
        if (!active) return
        warmMarketingSummaryCache.set(scopeKey, res)
        setSummaryState({ scope: scopeKey, data: res })
        setError('')
      })
      .catch(e => {
        if (!active) return
        if (!cached) {
          setSummaryState({
            scope: scopeKey,
            data: { period: 'last_7d', channels: [], totals_by_currency: {} },
          })
        }
        setError(errorText(e))
      })
    return () => {
      active = false
    }
  }, [scopeKey])

  // Money is never added across currencies: one row of numbers per currency, as the API returns it.
  const totals = Object.entries(summary?.totals_by_currency ?? {})
  const channelsWithData = (summary?.channels ?? []).filter(c => c.accounts.length > 0).map(c => c.channel)
  const connected = (summary?.channels ?? []).some(c => c.channel === 'meta' && c.accounts.length > 0)
  const n = (v: number | null | undefined) => (v === undefined ? null : v)

  return (
    <div className="ad-root">
      <div className="ad-stack">
        <header className="ad-head">
          <div className="ad-head-title">
            <span className="ad-icon-badge" aria-hidden="true"><Megaphone size={20} /></span>
            <div><h1>{t('Marketing')}</h1><p>{t('Run all your marketing from one place: content, ads and performance.')}</p></div>
          </div>
        </header>

        <div className="ad-channel-grid">
          {CARDS.map(c => {
            const Icon = c.icon
            const soon = 'soon' in c && c.soon
            return (
              <article key={c.key} className={`ad-card ad-channel ${soon ? 'is-soon' : ''}`}>
                <div className="ad-row ad-row-between">
                  <span className="ad-icon-badge" aria-hidden="true"><Icon size={20} /></span>
                  {soon && <span className="ad-pill ad-pill-muted">{t('Coming soon')}</span>}
                  {c.key === 'meta' && <span className={`ad-pill ${connected ? 'ad-pill-ok' : 'ad-pill-muted'}`}>{t(connected ? 'Connected' : 'Not connected')}</span>}
                  {'tag' in c && c.tag && <span className="ad-pill ad-pill-ok">{t(c.tag)}</span>}
                </div>
                <h3>{t(c.title)}</h3>
                <p className="ad-muted ad-small">{t(c.text)}</p>
                {soon ? <span className="ad-btn" aria-disabled="true">{t('Available later')}</span> : <Link className="ad-btn ad-btn-primary" to={'to' in c ? c.to : '/dashboard'}>{t('Open')}</Link>}
              </article>
            )
          })}
        </div>

        <section className="ad-stack-sm">
          <div className="ad-row ad-row-between ad-wrap">
            <h2>{t('Marketing performance (all channels)')}</h2>
            <span className="ad-muted ad-small">{channelsWithData.length ? channelsWithData.map(c => (c === 'meta' ? 'Meta' : c)).join(' · ') : t('Currently: Meta only')} · {t('Last 7 days')}</span>
          </div>
          <ErrorNote error={error} />
          {summary === null && <p className="ad-muted">{t('Loading…')}</p>}
          {summary && !connected && !error && <p className="ad-muted">{t('Connect Meta Ads to see your marketing numbers here.')}</p>}
          {totals.map(([cur, m]) => (
            <div key={cur} className="ad-stack-sm">
              {totals.length > 1 && <p className="ad-muted ad-small">{t('Accounts in')} {cur}</p>}
              <KpiGrid items={[
                { label: 'Revenue', value: formatMoney(n(m.revenue), cur), source: 'crm' },
                { label: 'Leads', value: formatNumber(n(m.leads ?? m.results)), source: 'meta' },
                { label: 'Qualified', value: formatNumber(n(m.qualified_leads)), source: 'crm' },
                { label: 'Customers', value: formatNumber(n(m.customers)), source: 'crm' },
                { label: 'Ad spend', value: formatMoney(n(m.spend), cur), source: 'meta' },
                { label: 'CTR', value: formatPercent(n(m.ctr)), source: 'meta' },
                { label: 'ROAS', value: formatRoas(n(m.actual_roas ?? m.roas)), source: 'derived' },
              ]} />
            </div>
          ))}
        </section>
      </div>
    </div>
  )
}
