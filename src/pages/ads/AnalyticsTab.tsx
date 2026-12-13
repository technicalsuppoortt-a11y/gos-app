import React from 'react'
import { ExternalLink, Search, X } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { adsApi, type Account, type AnalyticsSummary, type Breakdown, type Level, type MetricValue } from './api'
import { EmptyState, ErrorNote, KpiGrid, SourceTag, errorText, formatDate, formatMoney, formatNumber, formatPercent, formatRoas, useIsMobile, type PeriodState } from './shared'

const FUNNEL_LABEL: Record<string, string> = {
  impressions: 'Impressions', link_clicks: 'Link clicks', results: 'Results', crm_leads: 'CRM leads', qualified_leads: 'Qualified',
  bookings: 'Bookings', attended: 'Attended', customers: 'Customers', revenue: 'Revenue',
}
const SERIES: { key: string; label: string }[] = [
  { key: 'crm_leads', label: 'CRM leads' }, { key: 'results', label: 'Results' }, { key: 'spend', label: 'Spend' },
  { key: 'qualified_leads', label: 'Qualified' }, { key: 'customers', label: 'Customers' }, { key: 'revenue', label: 'Revenue' },
]
const MONEY = new Set(['spend', 'revenue', 'cost_per_result', 'cost_per_crm_lead', 'cost_per_qualified_lead', 'cost_per_booking', 'cost_per_customer', 'cpc', 'cpm', 'purchase_value'])

const v = (m: Record<string, MetricValue> | undefined, k: string) => m?.[k]?.value ?? null

export function AnalyticsTab({ account, period }: { account: Account; period: PeriodState }) {
  const mobile = useIsMobile()
  const [summary, setSummary] = React.useState<AnalyticsSummary | null>(null)
  const [level, setLevel] = React.useState<Level>('ad')
  const [breakdown, setBreakdown] = React.useState<Breakdown | null>(null)
  const [series, setSeries] = React.useState('crm_leads')
  const [q, setQ] = React.useState('')
  const [detail, setDetail] = React.useState<{ id: string; name: string | null } | null>(null)
  const [error, setError] = React.useState('')

  React.useEffect(() => {
    setError('')
    setSummary(null)
    adsApi.analytics(account.id, period).then(setSummary).catch(e => setError(errorText(e)))
  }, [account.id, period])
  React.useEffect(() => {
    setBreakdown(null)
    adsApi.breakdown(account.id, period, level).then(setBreakdown).catch(e => setError(errorText(e)))
  }, [account.id, period, level])

  const cur = summary?.currency ?? account.currency
  const m = summary?.metrics
  const ch = summary?.change_percent ?? {}
  const kpi = (label: string, key: string, money = false, goodWhenUp = true, fmt?: (x: number | null) => string) => ({
    label, value: fmt ? fmt(v(m, key)) : money ? formatMoney(v(m, key), cur) : formatNumber(v(m, key)),
    change: summary ? ch[key] ?? null : undefined, goodWhenUp, source: (m?.[key]?.source ?? 'meta') as MetricValue['source'],
    hint: summary ? `${t('vs')} ${fmt ? fmt(v(summary.previous, key)) : money ? formatMoney(v(summary.previous, key), cur) : formatNumber(v(summary.previous, key))}` : undefined,
  })

  return (
    <div className="ad-stack">
      <div className="ad-card ad-row ad-wrap ad-small">
        <b>{t('Number source')}:</b>
        <span className="ad-row"><SourceTag source="meta" /> {t('From Meta Ads')}</span>
        <span className="ad-row"><SourceTag source="crm" /> {t('From the CRM (leads, bookings, real sales)')}</span>
        <span className="ad-row"><SourceTag source="derived" /> {t('Computed from both')}</span>
        {summary && <span className="ad-muted">· {summary.period.since} – {summary.period.until} {t('compared with')} {summary.previous_period.since} – {summary.previous_period.until}</span>}
      </div>

      <ErrorNote error={error} />

      <KpiGrid items={[
        kpi('Spend', 'spend', true, false),
        kpi('Leads', 'results'),
        kpi('Qualified', 'qualified_leads'),
        kpi('Bookings', 'bookings'),
        kpi('Customers', 'customers'),
        kpi('Revenue', 'revenue', true),
        kpi('Real ROAS', 'actual_roas', false, true, formatRoas),
      ]} />

      <div className="ad-two-col">
        <section className="ad-card ad-stack-sm" aria-label={t('Performance over time')}>
          <div className="ad-row ad-row-between ad-wrap">
            <h3>{t('Performance over time')}</h3>
            <select className="ad-input" value={series} onChange={e => setSeries(e.target.value)} aria-label={t('Metric')}>
              {SERIES.map(s => <option key={s.key} value={s.key}>{t(s.label)}</option>)}
            </select>
          </div>
          {summary ? <LineChart days={summary.series.days} k={series} source={summary.series.sources[series] ?? 'meta'} money={MONEY.has(series)} currency={cur} /> : <p className="ad-muted">{t('Loading…')}</p>}
        </section>

        <section className="ad-card ad-stack-sm" aria-label={t('Conversion funnel')}>
          <h3>{t('Conversion funnel')}</h3>
          {summary ? <Funnel steps={summary.funnel} currency={cur} /> : <p className="ad-muted">{t('Loading…')}</p>}
        </section>
      </div>

      <section className="ad-card ad-stack-sm">
        <div className="ad-row ad-wrap ad-row-between">
          <div className="ad-tabs ad-tabs-sm" role="tablist">
            {(['campaign', 'adset', 'ad'] as Level[]).map(l => (
              <button key={l} role="tab" type="button" className="ad-tab" aria-selected={level === l} onClick={() => setLevel(l)}>
                {t(l === 'campaign' ? 'Campaigns' : l === 'adset' ? 'Ad sets' : 'Ads')}
              </button>
            ))}
          </div>
          <label className="ad-search"><Search size={15} aria-hidden="true" /><input value={q} onChange={e => setQ(e.target.value)} placeholder={t('Search…')} aria-label={t('Search')} /></label>
        </div>
        {breakdown === null && <p className="ad-muted">{t('Loading…')}</p>}
        {breakdown && breakdown.rows.length === 0 && <EmptyState title="No data for this period" text="Sync with Meta and the CRM, or pick a longer period." />}
        {breakdown && breakdown.rows.length > 0 && mobile && (
          <ul className="ad-mcards">
            {breakdown.rows.filter(r => !q || (r.name ?? '').toLowerCase().includes(q.toLowerCase()) || r.id.includes(q)).map(r => (
              <li key={r.id} className="ad-card ad-mcard">
                <div className="ad-mcard-head">
                  <div className="ad-mcard-title"><button type="button" className="ad-link" onClick={() => setDetail({ id: r.id, name: r.name })}>{r.name ?? r.id}</button></div>
                  <b>{formatRoas(v(r.metrics, 'actual_roas'))}</b>
                </div>
                <dl className="ad-mcard-metrics ad-mcard-metrics-5">
                  {([['Spend', 'spend', 'meta', true], ['Leads', 'results', 'meta', false], ['Qualified', 'qualified_leads', 'crm', false], ['Bookings', 'bookings', 'crm', false], ['Customers', 'customers', 'crm', false]] as const).map(([l, k, s, m]) => (
                    <div key={k}><dt>{t(l)}</dt><dd>{m ? formatMoney(v(r.metrics, k), cur) : formatNumber(v(r.metrics, k))}</dd><SourceTag source={s} /></div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        )}
        {breakdown && breakdown.rows.length > 0 && !mobile && (
          <div className="ad-table-wrap">
            <table className="ad-table">
              <thead>
                <tr>
                  <th>{t('Name')}</th>
                  {([['Spend', 'meta'], ['Leads', 'meta'], ['Qualified', 'crm'], ['Bookings', 'crm'], ['Customers', 'crm'], ['Cost per booking', 'derived'], ['ROAS', 'derived']] as const).map(([l, s]) => (
                    <th key={l} className="ad-end">{t(l)} <SourceTag source={s} /></th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {breakdown.rows.filter(r => !q || (r.name ?? '').toLowerCase().includes(q.toLowerCase()) || r.id.includes(q)).map(r => (
                  <tr key={r.id}>
                    <td><button type="button" className="ad-link" onClick={() => setDetail({ id: r.id, name: r.name })}>{r.name ?? r.id}</button><span className="ad-block ad-muted ad-small">ID: {r.id}</span></td>
                    <td className="ad-end">{formatMoney(v(r.metrics, 'spend'), cur)}</td>
                    <td className="ad-end">{formatNumber(v(r.metrics, 'results'))}</td>
                    <td className="ad-end">{formatNumber(v(r.metrics, 'qualified_leads'))}</td>
                    <td className="ad-end">{formatNumber(v(r.metrics, 'bookings'))}</td>
                    <td className="ad-end">{formatNumber(v(r.metrics, 'customers'))}</td>
                    <td className="ad-end">{formatMoney(v(r.metrics, 'cost_per_booking'), cur)}</td>
                    <td className="ad-end">{formatRoas(v(r.metrics, 'actual_roas'))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="ad-muted ad-small">
          {t('CRM sales and revenue are credited to an ad through the lead id / ad id in the lead source.')} {t('Model')}: {summary?.attribution.model ?? '—'}
          {' · '}{t('Meta sync')}: {formatDate(summary?.data.insights_synced_at)} · {t('CRM sync')}: {formatDate(summary?.data.crm_synced_at)}
        </p>
      </section>

      {detail && <DetailPanel account={account} period={period} level={level} item={detail} onClose={() => setDetail(null)} />}
    </div>
  )
}

function LineChart({ days, k, source, money, currency }: { days: ({ date: string } & Record<string, number>)[]; k: string; source: string; money: boolean; currency: string }) {
  if (!days.length) return <p className="ad-muted">{t('No data for this period')}</p>
  const W = 600, H = 180, P = 8
  const vals = days.map(d => Number(d[k] ?? 0))
  const max = Math.max(1, ...vals)
  const x = (i: number) => P + (i * (W - 2 * P)) / Math.max(1, days.length - 1)
  const y = (val: number) => H - P - (val / max) * (H - 2 * P)
  const path = vals.map((val, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(val).toFixed(1)}`).join(' ')
  const total = vals.reduce((a, b) => a + b, 0)
  return (
    <div>
      <p className="ad-row ad-small"><SourceTag source={source as MetricValue['source']} /> <b>{money ? formatMoney(total, currency) : formatNumber(total)}</b> <span className="ad-muted">{t('in the period')}</span></p>
      <svg viewBox={`0 0 ${W} ${H}`} className="ad-line" role="img" aria-label={t('Daily values')}>
        <path d={`${path} L${x(days.length - 1)},${H - P} L${x(0)},${H - P} Z`} className="ad-line-area" />
        <path d={path} className="ad-line-stroke" />
        {vals.map((val, i) => <circle key={i} cx={x(i)} cy={y(val)} r={3} className="ad-line-dot"><title>{`${days[i].date}: ${money ? formatMoney(val, currency) : formatNumber(val)}`}</title></circle>)}
      </svg>
      <div dir="ltr" className="ad-row ad-row-between ad-muted ad-small"><span>{days[0].date}</span><span>{days[days.length - 1].date}</span></div>
    </div>
  )
}

function Funnel({ steps, currency }: { steps: ({ step: string } & MetricValue)[]; currency: string }) {
  const shown = steps.filter(s => !['revenue', 'impressions', 'link_clicks'].includes(s.step))
  const top = Number(shown.find(s => s.step === 'results')?.value ?? shown[0]?.value ?? 0) || 1
  let worst: { from: string; to: string; drop: number } | null = null
  for (let i = 1; i < shown.length; i++) {
    const a = Number(shown[i - 1].value ?? 0), b = Number(shown[i].value ?? 0)
    if (a > 0) {
      const drop = 100 - (b / a) * 100
      if (!worst || drop > worst.drop) worst = { from: shown[i - 1].step, to: shown[i].step, drop }
    }
  }
  const revenue = steps.find(s => s.step === 'revenue')
  return (
    <div className="ad-stack-sm">
      {shown.map(s => {
        const pct = Math.min(100, (Number(s.value ?? 0) / top) * 100)
        return (
          <div key={s.step} className="ad-funnel-row">
            <span className="ad-funnel-label">{t(FUNNEL_LABEL[s.step] ?? s.step)} <SourceTag source={s.source} /></span>
            <span className="ad-funnel-bar"><span style={{ width: `${pct}%` }} /></span>
            <b>{formatNumber(s.value)} <small className="ad-muted">{formatPercent(pct)}</small></b>
          </div>
        )
      })}
      {revenue && <p className="ad-row ad-small">{t('Revenue')} <SourceTag source={revenue.source} /> <b>{formatMoney(revenue.value, currency)}</b></p>}
      {worst && worst.drop > 0 && <p className="ad-note ad-note-warn">{t('Biggest drop')}: {t(FUNNEL_LABEL[worst.from])} → {t(FUNNEL_LABEL[worst.to])} ({formatPercent(worst.drop)})</p>}
    </div>
  )
}

function DetailPanel({ account, period, level, item, onClose }: { account: Account; period: PeriodState; level: Level; item: { id: string; name: string | null }; onClose: () => void }) {
  const [data, setData] = React.useState<AnalyticsSummary | null>(null)
  const [error, setError] = React.useState('')
  React.useEffect(() => {
    adsApi.analytics(account.id, period, { level, object_id: item.id }).then(setData).catch(e => setError(errorText(e)))
  }, [account.id, period, level, item.id])
  const cur = data?.currency ?? account.currency
  const row = (label: string, key: string, kind: 'money' | 'num' | 'pct' | 'roas' = 'num') => {
    const val = v(data?.metrics, key)
    const text = kind === 'money' ? formatMoney(val, cur) : kind === 'pct' ? formatPercent(val) : kind === 'roas' ? formatRoas(val) : formatNumber(val)
    return <li key={key}><span>{t(label)} {data?.metrics[key] && <SourceTag source={data.metrics[key].source} />}</span><b>{text}</b></li>
  }
  const act = account.meta_id.replace(/^act_/, '')
  return (
    <aside className="ad-drawer" role="dialog" aria-label={t('Ad details')}>
      <div className="ad-row ad-row-between">
        <h3>{item.name ?? item.id}</h3>
        <button className="ad-icon-btn" onClick={onClose} aria-label={t('Close')}><X size={16} /></button>
      </div>
      <p className="ad-muted ad-small">ID: {item.id}</p>
      <a className="ad-link" href={`https://adsmanager.facebook.com/adsmanager/manage/${level === 'campaign' ? 'campaigns' : level === 'adset' ? 'adsets' : 'ads'}?act=${act}&selected_${level === 'adset' ? 'adset' : level}_ids=${item.id}`} target="_blank" rel="noreferrer">
        <ExternalLink size={14} /> {t('Open in Meta Ads Manager')}
      </a>
      <ErrorNote error={error} />
      {!data && !error && <p className="ad-muted">{t('Loading…')}</p>}
      {data && (
        <>
          <ul className="ad-kv ad-kv-1">
            {row('Spend', 'spend', 'money')}{row('Impressions', 'impressions')}{row('CTR', 'ctr', 'pct')}{row('Cost per result', 'cost_per_result', 'money')}
            {row('Leads', 'results')}{row('CRM leads', 'crm_leads')}{row('Qualified', 'qualified_leads')}{row('Qualified rate', 'qualified_rate', 'pct')}
            {row('Bookings', 'bookings')}{row('Cost per booking', 'cost_per_booking', 'money')}{row('Customers', 'customers')}{row('Revenue', 'revenue', 'money')}{row('Real ROAS', 'actual_roas', 'roas')}
          </ul>
          <LineChart days={data.series.days} k="crm_leads" source="crm" money={false} currency={cur} />
        </>
      )}
    </aside>
  )
}
