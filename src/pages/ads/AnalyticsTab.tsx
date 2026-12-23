import React from 'react'
import { BadgeCheck, BarChart3, CalendarCheck, ChevronLeft, ChevronRight, Coins, ExternalLink, Image as ImageIcon, Layers, LayoutGrid, Megaphone, Search, ShoppingCart, Users, X, type LucideIcon } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { GosApiError } from '../../backend/gosTransport'
import { adsApi, type Account, type AnalyticsSummary, type Breakdown, type Level, type MetricValue } from './api'
import { Legend, TrendChart } from './charts'
import { ColumnsButton, useColumns, type ColumnInfo, type ColumnPreset } from './columns'
import { EmptyState, ErrorNote, KpiGrid, SourceTag, Thumb, errorText, formatDate, formatMoney, formatNumber, formatPercent, formatRoas, useIsMobile, useThumbs, type PeriodState } from './shared'

const FUNNEL_LABEL: Record<string, string> = {
  impressions: 'Impressions', link_clicks: 'Link clicks', results: 'Results', leads: 'Leads', crm_leads: 'CRM leads', qualified_leads: 'Qualified',
  bookings: 'Bookings', attended: 'Attended', customers: 'Customers', revenue: 'Revenue',
}
const LEVELS: { value: Level; label: string; icon: LucideIcon }[] = [
  { value: 'campaign', label: 'Campaigns', icon: Layers }, { value: 'adset', label: 'Ad sets', icon: LayoutGrid }, { value: 'ad', label: 'Ads', icon: ImageIcon },
]
const SERIES: { key: string; label: string; money?: boolean }[] = [
  { key: 'results', label: 'Results' }, { key: 'crm_leads', label: 'CRM leads' }, { key: 'qualified_leads', label: 'Qualified' }, { key: 'customers', label: 'Customers' }, { key: 'revenue', label: 'Revenue', money: true },
]

type MetricColumn = ColumnInfo & { source: MetricValue['source']; format?: 'money' | 'percent' | 'roas' | 'decimal' }
const COLUMNS: MetricColumn[] = [
  { key: 'spend', label: 'Spend', group: 'Performance', source: 'meta', format: 'money' },
  { key: 'results', label: 'Results', group: 'Performance', source: 'meta' },
  { key: 'leads', label: 'Leads', group: 'Performance', source: 'meta' },
  { key: 'cost_per_result', label: 'Cost per result', group: 'Performance', source: 'meta', format: 'money' },
  { key: 'crm_leads', label: 'CRM leads', group: 'CRM', source: 'crm' },
  { key: 'qualified_leads', label: 'Qualified', group: 'CRM', source: 'crm' },
  { key: 'qualified_rate', label: 'Qualified rate', group: 'CRM', source: 'derived', format: 'percent' },
  { key: 'bookings', label: 'Bookings', group: 'CRM', source: 'crm' },
  { key: 'cost_per_booking', label: 'Cost per booking', group: 'CRM', source: 'derived', format: 'money' },
  { key: 'attended', label: 'Attended', group: 'CRM', source: 'crm' },
  { key: 'customers', label: 'Customers', group: 'CRM', source: 'crm' },
  { key: 'revenue', label: 'Revenue', group: 'CRM', source: 'crm', format: 'money' },
  { key: 'actual_roas', label: 'Real ROAS', group: 'CRM', source: 'derived', format: 'roas' },
  { key: 'impressions', label: 'Impressions', group: 'Ad delivery', source: 'meta' },
  { key: 'reach', label: 'Reach', group: 'Ad delivery', source: 'meta' },
  { key: 'frequency', label: 'Frequency', group: 'Ad delivery', source: 'meta', format: 'decimal' },
  { key: 'cpm', label: 'CPM', group: 'Ad delivery', source: 'meta', format: 'money' },
  { key: 'link_clicks', label: 'Link clicks', group: 'Clicks', source: 'meta' },
  { key: 'cost_per_link_click', label: 'CPC (link)', group: 'Clicks', source: 'meta', format: 'money' },
  { key: 'link_ctr', label: 'CTR (link)', group: 'Clicks', source: 'meta', format: 'percent' },
  { key: 'clicks', label: 'Clicks (all)', group: 'Clicks', source: 'meta' },
  { key: 'ctr', label: 'CTR (all)', group: 'Clicks', source: 'meta', format: 'percent' },
  { key: 'cpc', label: 'CPC (all)', group: 'Clicks', source: 'meta', format: 'money' },
  { key: 'landing_page_views', label: 'Landing page views', group: 'Clicks', source: 'meta' },
  { key: 'cost_per_landing_page_view', label: 'Cost per landing page view', group: 'Clicks', source: 'meta', format: 'money' },
]
const COLUMN = new Map(COLUMNS.map(c => [c.key, c]))
/** No "Setup" here: this table has numbers only, budgets and end dates are in Campaigns. */
const PRESETS: ColumnPreset[] = [
  { id: 'performance', name: 'Performance', columns: ['spend', 'results', 'leads', 'qualified_leads', 'bookings', 'customers', 'actual_roas'] },
  { id: 'clicks', name: 'Performance and clicks', columns: ['spend', 'results', 'cost_per_result', 'reach', 'frequency', 'impressions', 'cpm', 'link_clicks', 'cost_per_link_click', 'link_ctr', 'clicks', 'ctr', 'cpc', 'landing_page_views', 'cost_per_landing_page_view', 'actual_roas'] },
  { id: 'engagement', name: 'Engagement', columns: ['spend', 'reach', 'impressions', 'clicks', 'ctr', 'link_clicks', 'link_ctr', 'landing_page_views'] },
  { id: 'delivery', name: 'Ad delivery', columns: ['spend', 'reach', 'frequency', 'impressions', 'cpm'] },
  { id: 'crm', name: 'CRM results', columns: ['spend', 'crm_leads', 'qualified_leads', 'qualified_rate', 'bookings', 'cost_per_booking', 'attended', 'customers', 'revenue', 'actual_roas'] },
]

const v = (m: Record<string, MetricValue> | undefined, k: string) => m?.[k]?.value ?? null

const signals = [
  ['ads_get_opportunity_score', 'Opportunity score'],
  ['ads_insights_advertiser_context', 'Account context'],
  ['ads_insights_anomaly_signal', 'Anomalies'],
  ['ads_insights_auction_ranking_benchmarks', 'Auction benchmarks'],
  ['ads_insights_industry_benchmark', 'Industry benchmark'],
  ['ads_insights_performance_trend', 'Performance trend'],
]

const parseJson = (text: string): unknown => { try { return JSON.parse(text) } catch { return null } }
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

/** Plain lines from any JSON value: nested names are indented, empty values are skipped. */
function plainLines(value: unknown, indent = ''): string[] {
  if (value === null || value === undefined || value === '') return []
  if (Array.isArray(value)) {
    return value.flatMap(item => {
      const [first, ...rest] = plainLines(item)
      return first === undefined ? [] : [`${indent}• ${first}`, ...rest.map(line => `${indent}  ${line}`)]
    })
  }
  if (!isRecord(value)) return [`${indent}${String(value)}`]
  return Object.entries(value).flatMap(([key, item]) => {
    const lines = plainLines(item, item && typeof item === 'object' ? `${indent}  ` : '')
    if (!lines.length) return []
    const name = key.replaceAll('_', ' ')
    return item && typeof item === 'object' ? [`${indent}${name}:`, ...lines] : [`${indent}${name}: ${lines[0]}`]
  })
}

/** Meta answers with JSON text, usually {result: "..."}; show what a person can read. */
function signalText(text: string) {
  const data = parseJson(text)
  if (!isRecord(data)) return text
  const { client_conversation_id: _id, result, opportunity_score: score, recommendations, ...rest } = data
  const lines = typeof result === 'string' ? [result] : plainLines(result)
  if (typeof score === 'number') lines.push(`${t('Opportunity score')}: ${formatNumber(score)}/100`)
  if (Array.isArray(recommendations)) lines.push(...(recommendations.length ? plainLines(recommendations) : [t('No recommendations from Meta right now.')]))
  lines.push(...plainLines(rest))
  return lines.join('\n') || text
}

/** Meta's tool errors are JSON written for software, so they are never shown as they are. */
function signalError(e: unknown) {
  const data = parseJson(errorText(e))
  if (!isRecord(data)) return errorText(e)
  return t(data.error_category === 'TOOL_UNAVAILABLE' ? 'This signal is not available for this ad account.' : 'Meta could not load this signal. Try again later.')
}

function MetaSignals({ accountId }: { accountId: number }) {
  // The API checks the permission on this account's own Meta connection, so its answer decides.
  const [noAccess, setNoAccess] = React.useState(false)
  const [tool, setTool] = React.useState('')
  const [text, setText] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')

  const load = async (value: string) => {
    setTool(value)
    setBusy(true)
    setText('')
    setError('')
    try { setText(signalText((await adsApi.metaSignal(accountId, value)).text)) }
    catch (e) {
      if (e instanceof GosApiError && e.code === 'ads_missing_permission') setNoAccess(true)
      else setError(signalError(e))
      setTool('')
    }
    finally { setBusy(false) }
  }

  if (noAccess) return <p className="ad-signals ad-muted">{t('Grant Meta signals access by reconnecting Meta in Settings.')}</p>
  return (
    <section className="ad-card ad-stack-sm ad-signals">
      <div className="ad-row ad-row-between ad-wrap">
        <h3>{t('Signals from Meta')}</h3>
        <label className="ad-select">
          <select aria-label={t('Signals from Meta')} value={tool} disabled={busy} onChange={e => void load(e.target.value)}>
            <option value="" disabled>{t('Select a signal')}</option>
            {signals.map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
          </select>
        </label>
      </div>
      <ErrorNote error={error} />
      {busy && <p className="ad-muted">{t('Loading…')}</p>}
      {text && <div className="ad-box ad-signal-text" dir="auto" tabIndex={0}>{text}</div>}
    </section>
  )
}

export function AnalyticsTab({ account, period }: { account: Account; period: PeriodState }) {
  const mobile = useIsMobile()
  const control = useColumns('analytics', COLUMNS, PRESETS)
  const columns = control.columns.flatMap(k => COLUMN.get(k) ?? [])
  const [summary, setSummary] = React.useState<AnalyticsSummary | null>(null)
  const [level, setLevel] = React.useState<Level>('campaign')
  const [breakdown, setBreakdown] = React.useState<Breakdown | null>(null)
  const [series, setSeries] = React.useState('results')
  const [q, setQ] = React.useState('')
  const [detail, setDetail] = React.useState<{ id: string; name: string | null } | null>(null)
  const [picked, setPicked] = React.useState('')
  const thumbs = useThumbs(account)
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
  const cell = (metrics: Record<string, MetricValue>, c: MetricColumn) => {
    const x = v(metrics, c.key)
    return c.format === 'money' ? formatMoney(x, cur) : c.format === 'percent' ? formatPercent(x) : c.format === 'roas' ? formatRoas(x) : formatNumber(x, c.format === 'decimal' ? 2 : 0)
  }
  const ch = summary?.change_percent ?? {}
  const kpi = (label: string, icon: LucideIcon, key: string, money = false, goodWhenUp = true, fmt?: (x: number | null) => string) => ({
    label, icon, value: fmt ? fmt(v(m, key)) : money ? formatMoney(v(m, key), cur) : formatNumber(v(m, key)),
    change: summary ? ch[key] ?? null : undefined, goodWhenUp, source: (m?.[key]?.source ?? 'meta') as MetricValue['source'],
    hint: summary ? `${t('vs')} ${fmt ? fmt(v(summary.previous, key)) : money ? formatMoney(v(summary.previous, key), cur) : formatNumber(v(summary.previous, key))}` : undefined,
  })

  const rows = (breakdown?.rows ?? []).filter(r => !q || (r.name ?? '').toLowerCase().includes(q.toLowerCase()) || r.id.includes(q))
  const at = Math.max(0, rows.findIndex(r => r.id === picked))
  const row = rows[at]
  const line = SERIES.find(x => x.key === series)!
  const days = summary?.series.days ?? []

  return (
    <div className="ad-stack">
      <MetaSignals key={account.id} accountId={account.id} />
      <ErrorNote error={error} />

      <KpiGrid items={[
        kpi('Spend', Megaphone, 'spend', true, false),
        kpi('Leads', Users, 'leads'),
        { ...kpi('Bookings', CalendarCheck, 'bookings'), tone: 'ok' },
        kpi('Qualified', BadgeCheck, 'qualified_leads'),
        kpi('Customers', ShoppingCart, 'customers'),
        kpi('Revenue', Coins, 'revenue', true),
        kpi('Real ROAS', BarChart3, 'actual_roas', false, true, formatRoas),
      ]} />

      <div className="ad-analytics-top">
        <section className="ad-card ad-stack-sm" aria-label={t('Performance over time')}>
          <div className="ad-row ad-row-between ad-wrap">
            <h3>{t('Performance over time')}</h3>
            <div className="ad-row ad-wrap">
              <Legend items={[{ label: t(line.label), tone: 'strong' }, { label: t('Spend'), tone: 'soft' }]} />
              <label className="ad-select ad-select-sm"><select value={series} onChange={e => setSeries(e.target.value)} aria-label={t('Metric')}>{SERIES.map(x => <option key={x.key} value={x.key}>{t(x.label)}</option>)}</select></label>
            </div>
          </div>
          {summary ? (
            <TrendChart height={230} dates={days.map(d => d.date)} series={[
              { key: series, label: t(line.label), tone: 'strong', values: days.map(d => (d[series] == null ? null : Number(d[series]))), format: x => (line.money ? formatMoney(x, cur) : formatNumber(x)) },
              { key: 'spend', label: t('Spend'), tone: 'soft', values: days.map(d => Number(d.spend ?? 0)), format: x => formatMoney(x, cur) },
            ]} />
          ) : <p className="ad-muted">{t('Loading…')}</p>}
        </section>

        <section className="ad-card ad-stack-sm" aria-label={t('Conversion funnel')}>
          <h3>{t('Conversion funnel')}</h3>
          {summary ? <Funnel steps={[{ step: 'leads', ...summary.metrics.leads }, ...summary.funnel]} /> : <p className="ad-muted">{t('Loading…')}</p>}
        </section>
      </div>

      <div className="ad-analytics-bottom">
      <section className="ad-card ad-stack-sm">
        <div className="ad-row ad-wrap ad-row-between">
          <div className="ad-tabs ad-tabs-sm" role="tablist" aria-label={t('Level')}>
            {LEVELS.map(l => <button key={l.value} role="tab" type="button" className="ad-tab" aria-selected={level === l.value} onClick={() => { setLevel(l.value); setPicked('') }}><l.icon size={17} aria-hidden="true" />{t(l.label)}</button>)}
          </div>
          <div className="ad-row ad-wrap">
            <label className="ad-search"><Search size={17} aria-hidden="true" /><input value={q} onChange={e => setQ(e.target.value)} placeholder={t('Search…')} aria-label={t('Search')} /></label>
            <ColumnsButton control={control} />
          </div>
        </div>
        {breakdown === null && <p className="ad-muted">{t('Loading…')}</p>}
        {breakdown && breakdown.rows.length === 0 && <EmptyState title="No data for this period" text="Sync with Meta and the CRM, or pick a longer period." />}
        {breakdown && breakdown.rows.length > 0 && mobile && (
          <ul className="ad-mcards">
            {rows.map(r => (
              <li key={r.id} className="ad-card ad-mcard">
                <div className="ad-mcard-head">
                  <div className="ad-mcard-title"><button type="button" className="ad-link" onClick={() => setDetail({ id: r.id, name: r.name })}>{r.name ?? r.id}</button></div>
                </div>
                <dl className="ad-mcard-metrics ad-mcard-cols">
                  {columns.map(c => <div key={c.key}><dt>{t(c.label)}</dt><dd>{cell(r.metrics, c)}</dd><SourceTag source={c.source} /></div>)}
                </dl>
              </li>
            ))}
          </ul>
        )}
        {breakdown && breakdown.rows.length > 0 && !mobile && (
          <div className="ad-table-wrap ad-table-scroll">
            <table className="ad-table">
              <thead>
                <tr>
                  <th className="ad-name-fixed">{t(LEVELS.find(l => l.value === level)!.label)}</th>
                  {columns.map(c => (
                    <th key={c.key} className="ad-end" title={t(c.source === 'meta' ? 'From Meta Ads' : c.source === 'crm' ? 'From the CRM' : 'Computed from both')}>{t(c.label)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id} className={`is-clickable ${row?.id === r.id ? 'is-selected' : ''}`} onClick={() => setPicked(r.id)}>
                    <td className="ad-name-fixed"><div className="ad-namecell"><Thumb src={thumbs[r.id]} /><div><button type="button" className="ad-link" aria-pressed={row?.id === r.id}><bdi title={r.name ?? r.id}>{r.name ?? r.id}</bdi></button><span className="ad-block ad-muted ad-small">ID: {r.id}</span></div></div></td>
                    {columns.map(c => <td key={c.key} className="ad-end">{cell(r.metrics, c)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="ad-muted ad-small ad-source-note" title={t('CRM sales and revenue are credited to an ad through the lead id / ad id in the lead source.')}>
          {t('Model')}: {summary?.attribution.model ?? '—'} · {t('Meta sync')}: <bdi>{formatDate(summary?.data.insights_synced_at)}</bdi> · {t('CRM sync')}: <bdi>{formatDate(summary?.data.crm_synced_at)}</bdi>
          {' · '}{t('CRM sales and revenue are credited to an ad through the lead id / ad id in the lead source.')}
        </p>
      </section>

      {row && !mobile && (
        <section className="ad-card ad-stack-sm ad-adcard" aria-label={t('Ad details')}>
          <div className="ad-row ad-row-between">
            <h3>{t(level === 'ad' ? 'Ad details' : level === 'adset' ? 'Ad set details' : 'Campaign details')}</h3>
            <div className="ad-row">
              <button type="button" className="ad-dots" aria-label={t('Previous')} disabled={at === 0} onClick={() => setPicked(rows[at - 1].id)}><ChevronRight size={18} className="ad-flip-rtl" /></button>
              <button type="button" className="ad-dots" aria-label={t('Next')} disabled={at === rows.length - 1} onClick={() => setPicked(rows[at + 1].id)}><ChevronLeft size={18} className="ad-flip-rtl" /></button>
            </div>
          </div>
          <div className="ad-box">
            <div className="ad-adcard-head">
              <Thumb src={thumbs[row.id]} large />
              <div><b><bdi>{row.name ?? row.id}</bdi></b><button type="button" className="ad-link ad-small" onClick={() => setDetail({ id: row.id, name: row.name })}><ExternalLink size={14} /> {t('All the numbers')}</button></div>
            </div>
            <dl className="ad-adcard-nums">
              {([['Spend', formatMoney(v(row.metrics, 'spend'), cur)], ['Results', formatNumber(v(row.metrics, 'results'))], ['Cost per result', formatMoney(v(row.metrics, 'cost_per_result'), cur)], ['CTR', formatPercent(v(row.metrics, 'ctr'))], ['ROAS', formatRoas(v(row.metrics, 'actual_roas'))]] as const).map(([l, x]) => <div key={l}><dt>{t(l)}</dt><dd><bdi>{x}</bdi></dd></div>)}
            </dl>
          </div>
          <ul className="ad-box ad-steps-bars">
            {([['Leads', 'leads', Users], ['Qualified', 'qualified_leads', BadgeCheck], ['Bookings', 'bookings', CalendarCheck], ['Customers', 'customers', ShoppingCart]] as const).map(([l, k, Icon], i) => {
              const pct = Math.min(100, (Number(v(row.metrics, k) ?? 0) / Math.max(1, Number(v(row.metrics, 'leads') ?? 0))) * 100)
              return <li key={k}><Icon size={18} aria-hidden="true" /><span>{t(l)}</span><b>{formatNumber(v(row.metrics, k))}</b><i className="ad-funnel-bar"><i style={{ width: `${pct}%`, opacity: 1 - i * 0.2 }} /></i><small>{formatNumber(pct)}%</small></li>
            })}
          </ul>
        </section>
      )}
      </div>

      {detail && <DetailPanel account={account} period={period} level={level} item={detail} onClose={() => setDetail(null)} />}
    </div>
  )
}

function Funnel({ steps }: { steps: ({ step: string } & MetricValue)[] }) {
  const shown = ['leads', 'qualified_leads', 'bookings', 'customers'].flatMap(k => steps.filter(x => x.step === k))
  const top = Number(shown[0]?.value ?? 0) || 1
  let worst: { from: string; to: string; drop: number } | null = null
  for (let i = 1; i < shown.length; i++) {
    const a = Number(shown[i - 1].value ?? 0), b = Number(shown[i].value ?? 0)
    if (a > 0 && (!worst || 100 - (b / a) * 100 > worst.drop)) worst = { from: shown[i - 1].step, to: shown[i].step, drop: 100 - (b / a) * 100 }
  }
  return (
    <>
      <div className="ad-funnel">
        <svg viewBox="0 0 200 168" aria-hidden="true">{shown.map((x, i) => { const a = 98 - i * 22, b = a - 16; return <path key={x.step} d={`M${100 - a},${i * 42 + 2} H${100 + a} L${100 + b},${i * 42 + 37} H${100 - b} Z`} className="ad-funnel-slice" style={{ opacity: 1 - i * 0.22 }} /> })}</svg>
        <ul>{shown.map(x => <li key={x.step}><span>{t(FUNNEL_LABEL[x.step])}</span><b>{formatNumber(x.value)}</b><small>{formatNumber((Number(x.value ?? 0) / top) * 100)}%</small></li>)}</ul>
      </div>
      {worst && worst.drop > 0 && <p className="ad-note ad-note-warn"><span>{t('Biggest drop')}: {t(FUNNEL_LABEL[worst.from])} ← {t(FUNNEL_LABEL[worst.to])} (<bdi dir="ltr">{formatPercent(Math.round(worst.drop))}</bdi>)</span></p>}
    </>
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
            {row('Results', 'results')}{row('Leads', 'leads')}{row('CRM leads', 'crm_leads')}{row('Qualified', 'qualified_leads')}{row('Qualified rate', 'qualified_rate', 'pct')}
            {row('Bookings', 'bookings')}{row('Cost per booking', 'cost_per_booking', 'money')}{row('Customers', 'customers')}{row('Revenue', 'revenue', 'money')}{row('Real ROAS', 'actual_roas', 'roas')}
          </ul>
          <b>{t('CRM leads')}</b>
          <TrendChart height={160} dates={data.series.days.map(d => d.date)} series={[{ key: 'crm_leads', label: t('CRM leads'), tone: 'strong', values: data.series.days.map(d => Number(d.crm_leads ?? 0)), format: x => formatNumber(x) }]} />
        </>
      )}
    </aside>
  )
}
