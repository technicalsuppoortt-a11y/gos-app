import React from 'react'
import { Link } from 'react-router-dom'
import { useSelector } from 'react-redux'
import { BarChart3, CalendarDays, ChevronLeft, Coins, Filter, Megaphone, ShoppingCart, Target, Users } from 'lucide-react'
import { useUILanguage, translateText as t } from '../../i18n/display'
import type { RootState } from '../../store'
import { GoogleAdsLogo, HeroArt, MetaLogo, TikTokLogo } from './art'
import { adsApi, type ChannelTotals, type MarketingSummary, type PeriodQuery } from './api'
import { Legend, PairBars } from './charts'
import { ErrorNote, KpiGrid, PeriodSelect, errorText, formatMoney, formatNumber, formatPercent, formatRoas } from './shared'
import './ads.css'

const warmMarketingSummaryCache = new Map<string, MarketingSummary>()

const CARDS = [
  { key: 'content', title: 'Content management and scheduling', text: 'Schedule and publish content on all social channels from one calendar.', icon: CalendarDays, to: '/dashboard/content', main: true },
  { key: 'meta', title: 'Meta Ads', text: 'Run and improve Facebook and Instagram ads with AI and tie them to CRM results.', icon: MetaLogo, to: '/dashboard/ads' },
  { key: 'google', title: 'Google Ads', text: 'Run Search and YouTube campaigns and follow their performance.', icon: GoogleAdsLogo, soon: true },
  { key: 'tiktok', title: 'TikTok Ads', text: 'Run and improve TikTok ads.', icon: TikTokLogo, soon: true },
] as const

type Daily = { dates: string[]; current: number[]; previous: number[] }
const iso = (d: Date) => d.toISOString().slice(0, 10)

/** The same number of days, right before the period the API answered with. */
function previousPeriod(p: MarketingSummary['period']): PeriodQuery | null {
  if (typeof p === 'string') return null
  const since = new Date(`${p.since}T00:00:00Z`).getTime(), until = new Date(`${p.until}T00:00:00Z`).getTime()
  return { period: 'custom', since: iso(new Date(since - (until - since) - 864e5)), until: iso(new Date(since - 864e5)) }
}

/** Leads per day over every connected account, in this period and the one before. */
async function loadDaily(summary: MarketingSummary, query: PeriodQuery, before: PeriodQuery): Promise<Daily> {
  const p = summary.period as { since: string; until: string }
  const dates: string[] = []
  for (let d = new Date(`${p.since}T00:00:00Z`).getTime(); d <= new Date(`${p.until}T00:00:00Z`).getTime(); d += 864e5) dates.push(iso(new Date(d)))
  const start = new Date(`${before.since}T00:00:00Z`).getTime()
  const current = dates.map(() => 0), previous = dates.map(() => 0)
  const ids = summary.channels.filter(c => c.channel === 'meta').flatMap(c => c.accounts.map(a => a.account_id))
  await Promise.all(ids.map(async id => {
    const [now, old] = await Promise.all([adsApi.insights(id, query), adsApi.insights(id, before)])
    now.daily.forEach(d => { const i = dates.indexOf(d.date.slice(0, 10)); if (i >= 0) current[i] += d.results })
    old.daily.forEach(d => { const i = Math.round((new Date(`${d.date.slice(0, 10)}T00:00:00Z`).getTime() - start) / 864e5); if (i >= 0 && i < previous.length) previous[i] += d.results })
  }))
  return { dates, current, previous }
}

export function MarketingHub() {
  useUILanguage()
  const [period, setPeriod] = React.useState<PeriodQuery['period']>('last_7d')
  const scopeKey = useSelector((s: RootState) => `${s.auth.user?.id ?? ''}:${s.auth.tenant?.id ?? ''}`) + `:${period}`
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
      .summary({ period })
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
            data: { period, channels: [], totals_by_currency: {} },
          })
        }
        setError(errorText(e))
      })
    return () => {
      active = false
    }
  }, [scopeKey, period])

  const [before, setBefore] = React.useState<MarketingSummary | null>(null)
  const [daily, setDaily] = React.useState<Daily | null>(null)
  React.useEffect(() => {
    setBefore(null)
    setDaily(null)
    const prev = summary && previousPeriod(summary.period)
    if (!summary || !prev) return
    let live = true
    adsApi.summary(prev).then(r => { if (live) setBefore(r) }).catch(() => undefined)
    loadDaily(summary, { period }, prev).then(r => { if (live) setDaily(r) }).catch(() => undefined)
    return () => { live = false }
  }, [summary, period])

  // Money is never added across currencies: one row of numbers per currency, as the API returns it.
  const totals = Object.entries(summary?.totals_by_currency ?? {})
  const channelsWithData = (summary?.channels ?? []).filter(c => c.accounts.length > 0).map(c => c.channel)
  const connected = (summary?.channels ?? []).some(c => c.channel === 'meta' && c.accounts.length > 0)
  const num = (m: ChannelTotals | undefined, key: string) => m?.[key] ?? null
  const conversion = (m: ChannelTotals | undefined) => { const leads = num(m, 'leads') || num(m, 'results'); return leads && num(m, 'customers') !== null ? (num(m, 'customers')! / leads) * 100 : null }
  const change = (now: number | null, old: number | null) => (now !== null && old ? ((now - old) / old) * 100 : undefined)

  return (
    <div className="ad-root ad-page ad-page-hub">
      <div className="ad-stack">
        <header className="ad-hero">
          <HeroArt />
          <span className="ad-hero-icon" aria-hidden="true"><Megaphone size={40} strokeWidth={1.7} /></span>
          <div><h1>{t('Marketing')}</h1><p>{t('Run all your marketing from one place: content, ads and performance.')}</p></div>
        </header>

        <div className="ad-channel-grid">
          {CARDS.map(c => {
            const Icon = c.icon
            const soon = 'soon' in c && c.soon
            const body = (
              <>
                <span className="ad-channel-icon" aria-hidden="true"><Icon size={48} {...(c.key === 'content' ? { strokeWidth: 1.5 } : {})} /></span>
                <span className="ad-channel-text"><b>{t(c.title)}</b><span className="ad-muted">{t(c.text)}</span>
                  {soon && <span className="ad-pill ad-pill-muted">{t('Coming soon')}</span>}
                  {c.key === 'meta' && summary && <span className={`ad-pill ${connected ? 'ad-pill-ok' : 'ad-pill-muted'}`}>{t(connected ? 'Connected' : 'Not connected')}</span>}</span>
                {!soon && <span className="ad-channel-go" aria-hidden="true"><ChevronLeft size={20} className="ad-flip-rtl" /></span>}
              </>
            )
            const cls = `ad-card ad-channel ${soon ? 'is-soon' : ''} ${'main' in c ? 'is-main' : ''}`
            return soon ? <div key={c.key} className={cls} aria-disabled="true">{body}</div> : <Link key={c.key} className={cls} to={'to' in c ? c.to : '/dashboard'}>{body}</Link>
          })}
        </div>

        <section className="ad-card ad-stack-sm ad-hub-perf">
          <div className="ad-row ad-row-between ad-wrap">
            <h2 className="ad-h-icon"><BarChart3 size={28} aria-hidden="true" />{t('Marketing performance (all channels)')}</h2>
            <div className="ad-row ad-wrap">
              <span className="ad-muted ad-small">{channelsWithData.length ? channelsWithData.map(c => (c === 'meta' ? 'Meta' : c)).join(' · ') : t('Currently: Meta only')}</span>
              <PeriodSelect value={period} onChange={setPeriod} />
            </div>
          </div>
          <ErrorNote error={error} />
          {summary === null && <p className="ad-muted">{t('Loading…')}</p>}
          {summary && !connected && !error && <p className="ad-muted">{t('Connect Meta Ads to see your marketing numbers here.')}</p>}
          {totals.map(([cur, m]) => {
            const old = before?.totals_by_currency[cur]
            const roas = (x: ChannelTotals | undefined) => num(x, 'actual_roas') ?? num(x, 'roas')
            return (
              <div key={cur} className="ad-stack-sm ad-hub-total">
                {totals.length > 1 && <p className="ad-muted ad-small">{t('Accounts in')} {cur}</p>}
                <KpiGrid boxed items={[
                  { label: 'Revenue', icon: ShoppingCart, value: formatMoney(num(m, 'revenue'), cur), change: change(num(m, 'revenue'), num(old, 'revenue')), source: 'crm' },
                  { label: 'Leads', icon: Users, value: formatNumber(num(m, 'leads') ?? num(m, 'results')), change: change(num(m, 'leads') ?? num(m, 'results'), num(old, 'leads') ?? num(old, 'results')), source: 'meta' },
                  { label: 'Conversion rate', icon: Filter, value: formatPercent(conversion(m)), change: change(conversion(m), conversion(old)), source: 'derived' },
                  { label: 'Ad spend', icon: Coins, value: formatMoney(num(m, 'spend'), cur), change: change(num(m, 'spend'), num(old, 'spend')), goodWhenUp: false, source: 'meta' },
                  { label: 'ROAS', icon: Target, value: formatRoas(roas(m)), change: change(roas(m), roas(old)), source: 'derived' },
                ]} />
              </div>
            )
          })}
          {connected && daily && (
            <div className="ad-box ad-stack-sm ad-hub-chart">
              <b>{t('Leads per day')}</b>
              <PairBars dates={daily.dates} current={daily.current} previous={daily.previous} format={v => formatNumber(v)} />
              <Legend items={[{ label: t('Current period'), tone: 'strong' }, { label: t('Previous period'), tone: 'soft' }]} />
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
