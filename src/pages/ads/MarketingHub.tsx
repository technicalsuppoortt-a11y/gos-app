import React from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, Megaphone, Music2, Search } from 'lucide-react'
import { useUILanguage, translateText as t } from '../../i18n/display'
import { adsApi, type Account, type AnalyticsSummary } from './api'
import { ErrorNote, KpiGrid, errorText, formatMoney, formatNumber, formatPercent, formatRoas } from './shared'
import './ads.css'

const CARDS = [
  { key: 'content', title: 'Content management and scheduling', text: 'Schedule and publish content on all social channels from one calendar.', icon: CalendarDays, to: '/dashboard/content', tag: 'Most used' },
  { key: 'meta', title: 'Meta Ads', text: 'Run and improve Facebook and Instagram ads with AI and tie them to CRM results.', icon: Megaphone, to: '/dashboard/ads' },
  { key: 'google', title: 'Google Ads', text: 'Run Search and YouTube campaigns and follow their performance.', icon: Search, soon: true },
  { key: 'tiktok', title: 'TikTok Ads', text: 'Run and improve TikTok ads.', icon: Music2, soon: true },
] as const

export function MarketingHub() {
  useUILanguage()
  const [accounts, setAccounts] = React.useState<Account[] | null>(null)
  const [summaries, setSummaries] = React.useState<AnalyticsSummary[] | null>(null)
  const [error, setError] = React.useState('')

  React.useEffect(() => {
    adsApi.accounts().then(async list => {
      setAccounts(list)
      const enabled = list.filter(a => a.enabled)
      const results = await Promise.allSettled(enabled.map(a => adsApi.analytics(a.id, { period: 'last_7d' })))
      setSummaries(results.flatMap(r => (r.status === 'fulfilled' ? [r.value] : [])))
      const failed = results.find(r => r.status === 'rejected') as PromiseRejectedResult | undefined
      if (failed) setError(errorText(failed.reason))
    }).catch(e => { setAccounts([]); setSummaries([]); setError(errorText(e)) })
  }, [])

  // Totals only add up within one currency; with mixed currencies show the first account's.
  const currency = summaries?.[0]?.currency ?? 'USD'
  const same = (summaries ?? []).filter(s => s.currency === currency)
  const sum = (k: string, prev = false) => same.reduce((a, s) => a + Number((prev ? s.previous : s.metrics)[k]?.value ?? 0), 0)
  const change = (k: string) => { const p = sum(k, true); return p > 0 ? Math.round(((sum(k) - p) / p) * 1000) / 10 : null }
  const spend = sum('spend'), revenue = sum('revenue'), leads = sum('results'), clicks = sum('link_clicks')
  const connected = (accounts ?? []).some(a => a.enabled)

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
            <span className="ad-muted ad-small">{t('Currently: Meta only')} · {t('Last 7 days')}</span>
          </div>
          <ErrorNote error={error} />
          {summaries === null && <p className="ad-muted">{t('Loading…')}</p>}
          {summaries && !connected && <p className="ad-muted">{t('Connect Meta Ads to see your marketing numbers here.')}</p>}
          {summaries && connected && (
            <KpiGrid items={[
              { label: 'Revenue', value: formatMoney(revenue, currency), change: change('revenue'), source: 'crm' },
              { label: 'Leads', value: formatNumber(leads), change: change('results'), source: 'meta' },
              { label: 'Conversion rate', value: formatPercent(clicks > 0 ? Math.round((leads / clicks) * 10000) / 100 : null), source: 'meta' },
              { label: 'Ad spend', value: formatMoney(spend, currency), change: change('spend'), goodWhenUp: false, source: 'meta' },
              { label: 'ROAS', value: formatRoas(spend > 0 && revenue > 0 ? Math.round((revenue / spend) * 100) / 100 : null), source: 'derived' },
            ]} />
          )}
        </section>
      </div>
    </div>
  )
}
