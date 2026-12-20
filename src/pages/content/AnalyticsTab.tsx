import React from 'react'
import { ArrowDown, ArrowUp, CalendarDays, Clock, Eye, Film, Heart, Info, LineChart, Lightbulb, Percent, PieChart, Radio, Sparkles, Trophy, Users, type LucideIcon } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { TrendChart } from '../ads/charts'
import { changeClass, changeText, formatNumber } from '../ads/shared'
import { contentApi } from './api'
import { useContent } from './context'
import { AccountSelect, Cover, LoadError, Loading, PLATFORM_NAME, PlatformMark, Reason, fill, metricText, missingText, showDay, useLoad } from './ui'
import type { Analytics, Days, Metric, MetricKey, Platform } from './types'

const METRICS: { key: MetricKey; label: string; icon: LucideIcon; hint?: string }[] = [
  { key: 'followers', label: 'New followers', icon: Users },
  { key: 'engagement', label: 'Engagement', icon: Heart },
  { key: 'reach', label: 'Reach', icon: Radio, hint: 'Added up over the accounts, so one person may be counted more than once.' },
  { key: 'views', label: 'Views', icon: Eye },
  { key: 'engagement_rate', label: 'Engagement rate', icon: Percent, hint: 'Engagement divided by views.' },
]
const INSIGHT_ICONS = [Clock, Film, CalendarDays]

export function AnalyticsTab() {
  const { accounts, posts, accountOf, openPost, askAgent, goTo } = useContent()
  const [days, setDays] = React.useState<Days>(30)
  const [account, setAccount] = React.useState('')
  const { data, error, reload } = useLoad(() => contentApi.analytics(days, account || undefined), [days, account])
  const noNumbers = data?.daily.every(d => d.views === null)
  const picker = (
    <div className="ad-card cn-period">
      <label className="ad-select"><CalendarDays size={17} aria-hidden="true" /><select aria-label={t('Period')} value={days} onChange={e => setDays(Number(e.target.value) as Days)}>{([7, 30, 90] as const).map(d => <option key={d} value={d}>{fill('Last {0} days', d)}</option>)}</select></label>
      <AccountSelect accounts={accounts} value={account} onChange={setAccount} />
    </div>
  )
  if (!data) return <div className="ad-stack-sm"><div className="cn-kpis">{picker}</div>{error ? <LoadError error={error} onRetry={reload} /> : <Loading rows={4} />}</div>
  return (
    <div className="cn-with-side cn-analytics">
      <div className="ad-stack-sm cn-main">
        <section className="cn-kpis" aria-label={t('Key numbers')}>{METRICS.map(m => <Kpi key={m.key} id={m.key} label={m.label} icon={m.icon} hint={m.hint} metric={data.totals[m.key]} />)}{picker}</section>
        {error && <LoadError error={error} onRetry={reload} />}
        <div className="cn-two">
          <section className="ad-card ad-stack-sm">
            <h3 className="ad-h-icon"><Trophy size={20} aria-hidden="true" />{t('Best posts')}</h3>
            {data.top.length === 0 && <p className="ad-muted">{t('No published posts in this period.')}</p>}
            <ol className="cn-top">
              {data.top.slice(0, 3).map((x, i) => {
                const p = posts.find(y => y.id === x.post_id), a = accountOf(x.account_id)
                const shown = p ?? x.outside
                if (!shown) return null
                const row = <><i aria-hidden="true">{i + 1}</i><Cover post={shown} /><b dir="auto">{shown.caption}</b>{a && <PlatformMark platform={a.platform} size={22} />}<Cell label="Views" metric={x.views} /><Cell label="Engagement" metric={x.engagement} /></>
                return <li key={x.post_id + x.account_id}>{p ? <button type="button" onClick={() => openPost(p.id)}>{row}</button> : <a href={x.outside?.link} target="_blank" rel="noreferrer" title={t('Open on the platform')}>{row}</a>}</li>
              })}
            </ol>
            <button type="button" className="ad-btn ad-btn-sm cn-more" onClick={() => goTo('posts')}>{t('View all posts')}</button>
          </section>
          <section className="ad-card ad-stack-sm">
            <div className="ad-row ad-row-between ad-wrap"><h3 className="ad-h-icon"><LineChart size={20} aria-hidden="true" />{t('Views over time')}</h3><small className="ad-muted">{showDay(data.since, { day: 'numeric', month: 'short' })} – {showDay(data.until, { day: 'numeric', month: 'short', year: 'numeric' })}</small></div>
            {noNumbers ? <p className="ad-muted ad-center cn-nothing">{t('Not available')} · {missingText(data.totals.views)}</p> : <TrendChart dates={data.daily.map(d => d.date)} series={[{ key: 'views', label: t('Views'), tone: 'strong', values: data.daily.map(d => d.views), format: v => formatNumber(v) }]} height={150} />}
            {!noNumbers && data.daily.some(d => d.views === null) && <small className="ad-muted">{t('Days still being counted are left out, not shown as zero.')}</small>}
          </section>
        </div>
        <div className="cn-two">
          <section className="ad-card ad-stack-sm">
            <h3 className="ad-h-icon"><Lightbulb size={20} aria-hidden="true" />{t('What stands out')}</h3>
            {data.insights.length === 0 && <p className="ad-muted">{t('Needs more posts to tell')}</p>}
            <ul className="cn-insights">{data.insights.map((x, i) => { const Icon = INSIGHT_ICONS[i % 3]; return <li key={x.title}><Icon size={21} aria-hidden="true" /><small>{t(x.title)}</small><b className={x.value ? '' : 'ad-muted'}>{t(x.value ?? 'Not available')}</b><small className="ad-muted">{t(x.text)}</small></li> })}</ul>
          </section>
          <ByPlatform rows={data.accounts.filter(r => !account || r.account_id === account)} />
        </div>
      </div>
      <aside className="ad-card ad-stack-sm cn-side">
        <h3 className="ad-h-icon"><Sparkles size={20} aria-hidden="true" />{t('Recommendations')}</h3>
        {data.recommendations.length === 0 && <p className="ad-muted ad-small">{t('There is not enough data for a recommendation yet.')}</p>}
        {data.recommendations.map(r => (
          <article key={r.id} className="ad-rec"><b dir="auto">{r.title}</b><p dir="auto">{r.text}</p><Reason text={r.reason} evidence={r.evidence} period={r.period} /><button type="button" className="ad-btn ad-btn-sm" onClick={() => askAgent(r.prompt)}><Sparkles size={14} />{t('Prepare it with the agent')}</button></article>
        ))}
      </aside>
    </div>
  )
}

function Kpi({ id, label, icon: Icon, hint, metric: m }: { id: MetricKey; label: string; icon: LucideIcon; hint?: string; metric: Metric }) {
  return (
    <div className="ad-card cn-kpi">
      <span className="cn-kpi-label" title={hint && t(hint)}><Icon size={17} aria-hidden="true" />{t(label)}{hint && <><Info size={13} aria-hidden="true" /><span className="ad-sr-only">{t(hint)}</span></>}</span>
      <b className={m.value === null ? 'is-missing' : ''}><bdi>{metricText(m, id)}</bdi></b>
      {m.value === null ? <small className="ad-muted">{missingText(m)}</small>
        : m.change === null || m.change === undefined ? <small className="ad-muted">{t('no earlier period to compare')}</small>
          : <small className={changeClass(m.change, true)} title={t('vs previous')}>{m.change !== 0 && (m.change > 0 ? <ArrowUp size={13} aria-hidden="true" /> : <ArrowDown size={13} aria-hidden="true" />)}<bdi dir="ltr">{changeText(m.change)}</bdi><span className="ad-sr-only"> {t('vs previous')}</span></small>}
    </div>
  )
}

const Cell = ({ label, metric }: { label: string; metric: Metric }) => <span className="cn-cell" title={missingText(metric)}><small className="ad-muted">{t(label)}</small><b className={metric.value === null ? 'ad-muted' : ''}>{metricText(metric)}</b></span>

/** Views by platform. Accounts that send no numbers are named beside it, never drawn as zero. */
function ByPlatform({ rows }: { rows: Analytics['accounts'] }) {
  const { accountOf } = useContent()
  const known = rows.filter(r => r.views.value !== null)
  const total = known.reduce((s, r) => s + r.views.value!, 0)
  const parts = (Object.keys(PLATFORM_NAME) as Platform[]).map(platform => ({ platform, views: known.filter(r => accountOf(r.account_id)?.platform === platform).reduce((s, r) => s + r.views.value!, 0) })).filter(p => p.views > 0)
  const R = 40, ring = 2 * Math.PI * R
  return (
    <section className="ad-card ad-stack-sm">
      <h3 className="ad-h-icon"><PieChart size={20} aria-hidden="true" />{t('Views by platform')}</h3>
      <div className="cn-donut">
        {total > 0 ? (
          <svg viewBox="0 0 100 100" aria-hidden="true">
            {parts.map((p, i) => {
              const before = parts.slice(0, i).reduce((s, x) => s + x.views, 0) / total, gap = parts.length > 1 ? 1.5 : 0
              return <circle key={p.platform} className={`is-${p.platform}`} cx="50" cy="50" r={R} strokeDasharray={`${(p.views / total) * ring - gap} ${ring}`} strokeDashoffset={-before * ring} transform="rotate(-90 50 50)" />
            })}
            <text x="50" y="47">{t('Views')}</text><text x="50" y="60" className="is-total">{formatNumber(total)}</text>
          </svg>
        ) : <p className="ad-muted">{t('Not available')}</p>}
        <ul>
          {parts.map(p => <li key={p.platform}><i className={`is-${p.platform}`} /><span>{t(PLATFORM_NAME[p.platform])}</span><b>{Math.round((p.views / total) * 100)}%</b></li>)}
          {rows.filter(r => r.views.value === null).map(r => { const a = accountOf(r.account_id); return a && <li key={a.id} className="is-off"><PlatformMark platform={a.platform} size={14} /><span><bdi>{a.name}</bdi><small>{t('Not available')} · {a.connection === 'expired' ? t('Connection expired') : missingText(r.views)}</small></span></li> })}
        </ul>
      </div>
    </section>
  )
}
