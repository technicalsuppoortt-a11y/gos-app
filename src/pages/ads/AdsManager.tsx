import React from 'react'
import {
  AlertTriangle, Bot, CheckCircle2, ChevronRight, Coins, Link2,
  Megaphone, Pause, Play, Plus, RefreshCw, Send, Settings, ShieldCheck, Trash2, X,
} from 'lucide-react'
import { useUILanguage, translateText as t } from '../../i18n/display'
import i18n from '../../i18n/i18n'
import { showToast } from '../../utils/toast'
import {
  adsApi, connectWithMeta,
  type Account, type AvailableAccount, type Business, type Connection, type ExecutionLog,
  type Insights, type Level, type Metrics, type Period, type Recommendation, type Rules, type Structure, type StructureRow,
} from './api'
import './ads.css'

const SECTIONS = ['Overview', 'Campaigns', 'Recommendations', 'AI Manager', 'Rules', 'Activity'] as const
type Section = typeof SECTIONS[number]

const PERIODS: { value: Period; label: string }[] = [
  { value: 'last_7d', label: 'Last 7 days' },
  { value: 'last_14d', label: 'Last 14 days' },
  { value: 'last_30d', label: 'Last 30 days' },
]
const LEVELS: { value: Level; label: string }[] = [
  { value: 'campaign', label: 'Campaigns' },
  { value: 'adset', label: 'Ad sets' },
  { value: 'ad', label: 'Ads' },
]
const ACTION_LABEL: Record<string, string> = {
  set_status: 'Status change', update_budget: 'Budget change', rename: 'Rename',
  pause_ad: 'Pause', activate: 'Activate', create_campaign: 'New campaign',
  create_ad_set: 'New ad set', create_ad: 'New ad', create_creative: 'New creative',
  create_message_campaign: 'New message campaign', send_message: 'Paid message',
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
const locale = () => (i18n.language.startsWith('ar') ? 'ar-EG-u-nu-latn' : 'en-GB')
const formatDate = (value?: string | null) =>
  value ? new Date(value).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) : '—'
const formatNumber = (value?: number | null) =>
  value === null || value === undefined ? '—' : new Intl.NumberFormat(locale()).format(value)
const formatMoney = (value: number | null | undefined, currency: string) =>
  value === null || value === undefined
    ? '—'
    : new Intl.NumberFormat(locale(), { style: 'currency', currency: currency || 'USD', maximumFractionDigits: 2 }).format(value)
const formatPercent = (value?: number | null) => (value === null || value === undefined ? '—' : `${value}%`)
/** A rise is good for results and ROAS, bad for spend and cost per result. */
const changeClass = (value: number | null | undefined, goodWhenUp: boolean) =>
  value === null || value === undefined || value === 0 ? 'ad-flat' : (value > 0) === goodWhenUp ? 'ad-up' : 'ad-down'
const changeHint = (value: number | null | undefined) =>
  value === null || value === undefined ? t('no earlier period to compare') : `${value > 0 ? '+' : ''}${value}% ${t('vs previous')}`

/* ------------------------------------------------------- shared furniture */

function PageHead({ title, subtitle, children }: { title: string; subtitle: string; children?: React.ReactNode }) {
  return (
    <header className="ad-head">
      <div className="ad-head-title">
        <span className="ad-icon-badge" aria-hidden="true"><Megaphone size={20} /></span>
        <div>
          <h1>{t(title)}</h1>
          <p>{t(subtitle)}</p>
        </div>
      </div>
      {children && <div className="ad-row ad-wrap">{children}</div>}
    </header>
  )
}

function Tabs({ value, onChange }: { value: Section; onChange: (next: Section) => void }) {
  return (
    <div className="ad-tabs" role="tablist" aria-label={t('Ads sections')}>
      {SECTIONS.map(tab => (
        <button key={tab} type="button" role="tab" className="ad-tab" aria-selected={value === tab} onClick={() => onChange(tab)}>
          {t(tab)}
        </button>
      ))}
    </div>
  )
}

type Kpi = { label: string; value: string; hint: string; tone?: 'up' | 'down' | 'flat' }

function KpiGrid({ items }: { items: Kpi[] }) {
  return (
    <section className="ad-kpis" aria-label={t('Key numbers')}>
      {items.map(kpi => (
        <div className="ad-card ad-kpi" key={kpi.label}>
          <p className="ad-kpi-label">{kpi.label}</p>
          <p className="ad-kpi-value">{kpi.value}</p>
          <p className={`ad-kpi-hint ad-${kpi.tone ?? 'flat'}`}>{kpi.hint}</p>
        </div>
      ))}
    </section>
  )
}

/* ------------------------------------------------------------------ page */

export function AdsManager() {
  useUILanguage()
  const [section, setSection] = React.useState<Section>('Overview')
  const [accounts, setAccounts] = React.useState<Account[] | null>(null)
  const [accountId, setAccountId] = React.useState<number | null>(null)
  const [period, setPeriod] = React.useState<Period>('last_7d')
  const [error, setError] = React.useState('')

  const loadAccounts = React.useCallback(() => {
    setError('')
    return adsApi.accounts().then(list => {
      setAccounts(list)
      setAccountId(current => (current && list.some(a => a.id === current) ? current : list[0]?.id ?? null))
      return list
    }).catch(e => {
      setAccounts([])
      setError(errorText(e))
      return [] as Account[]
    })
  }, [])
  React.useEffect(() => { void loadAccounts() }, [loadAccounts])

  const account = accounts?.find(a => a.id === accountId) ?? null

  return (
    <div className="ad-root">
      <div className="ad-stack">
        <PageHead
          title="Meta Ads Manager"
          subtitle="Your Facebook and Instagram ads, their numbers, and an AI manager that advises before it changes anything."
        >
          {accounts && accounts.length > 1 && (
            <label className="ad-field ad-field-inline">
              <span className="ad-sr-only">{t('Ad account')}</span>
              <select value={accountId ?? ''} onChange={e => setAccountId(Number(e.target.value))}>
                {accounts.map(a => <option key={a.id} value={a.id}>{a.name || a.meta_id}</option>)}
              </select>
            </label>
          )}
          {accounts !== null && accounts.length > 0 && (
            <label className="ad-field ad-field-inline">
              <span className="ad-sr-only">{t('Period')}</span>
              <select value={period} onChange={e => setPeriod(e.target.value as Period)}>
                {PERIODS.map(p => <option key={p.value} value={p.value}>{t(p.label)}</option>)}
              </select>
            </label>
          )}
        </PageHead>

        {error && <p className="ad-error">{error}</p>}

        {accounts === null && <p className="ad-muted">{t('Loading…')}</p>}

        {accounts !== null && accounts.length === 0 && !error && (
          <ConnectPanel onLinked={() => void loadAccounts()} />
        )}

        {accounts !== null && accounts.length > 0 && (
          <>
            <Tabs value={section} onChange={setSection} />
            {account && section === 'Overview' && <OverviewSection account={account} period={period} onAccountsChanged={loadAccounts} />}
            {account && section === 'Campaigns' && <CampaignsSection account={account} period={period} />}
            {section === 'Recommendations' && <RecommendationsSection accountId={accountId} />}
            {account && section === 'AI Manager' && <AiSection account={account} />}
            {account && section === 'Rules' && <RulesSection account={account} />}
            {section === 'Activity' && <ActivitySection accountId={accountId} />}
          </>
        )}
      </div>
    </div>
  )
}

/* --------------------------------------------------------------- connect */

function ConnectPanel({ onLinked }: { onLinked: () => void }) {
  const [status, setStatus] = React.useState<{ configured: boolean } | null>(null)
  const [connections, setConnections] = React.useState<Connection[]>([])
  const [connectionId, setConnectionId] = React.useState<number | null>(null)
  const [businesses, setBusinesses] = React.useState<Business[] | null>(null)
  const [businessId, setBusinessId] = React.useState('')
  const [available, setAvailable] = React.useState<AvailableAccount[] | null>(null)
  const [picked, setPicked] = React.useState<string[]>([])
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')

  const loadConnections = React.useCallback(() => adsApi.connections().then(list => {
    setConnections(list)
    setConnectionId(current => current ?? list[0]?.id ?? null)
    return list
  }).catch(e => { setError(errorText(e)); return [] as Connection[] }), [])

  React.useEffect(() => {
    adsApi.connectStatus().then(setStatus).catch(e => setError(errorText(e)))
    void loadConnections()
  }, [loadConnections])

  React.useEffect(() => {
    if (!connectionId) { setBusinesses(null); return }
    setBusinesses(null)
    adsApi.businesses(connectionId).then(setBusinesses).catch(e => { setBusinesses([]); setError(errorText(e)) })
  }, [connectionId])

  const loadAvailable = (business: string) => {
    if (!connectionId) return
    setBusinessId(business)
    setAvailable(null)
    setPicked([])
    adsApi.availableAccounts(connectionId, business || undefined)
      .then(setAvailable)
      .catch(e => { setAvailable([]); setError(errorText(e)) })
  }

  const connect = async () => {
    setBusy(true)
    setError('')
    try {
      const id = await connectWithMeta(connectionId ?? undefined)
      await loadConnections()
      setConnectionId(id)
      showToast.success(t('Meta is connected.'))
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  const link = async () => {
    if (!connectionId || picked.length === 0) return
    setBusy(true)
    setError('')
    try {
      const linked = await adsApi.linkAccounts(connectionId, picked, businessId || undefined)
      for (const a of linked) await adsApi.syncNow(a.id).catch(() => undefined)
      showToast.success(t('Ad accounts linked.'))
      onLinked()
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  return (
    <div className="ad-card ad-stack-sm">
      <div className="ad-row ad-wrap">
        <span className="ad-icon-badge"><Link2 size={18} /></span>
        <div className="ad-grow">
          <h3>{t('Connect your Meta ad accounts')}</h3>
          <p className="ad-muted ad-small">{t('Sign in with Meta Business, pick the business and the ad accounts you want Upklick to manage.')}</p>
        </div>
        <button className="ad-btn ad-btn-primary" onClick={connect} disabled={busy || status?.configured === false}>
          {busy ? <RefreshCw size={16} className="ad-spin" /> : <Plus size={16} />}
          {connections.length ? t('Connect another business') : t('Connect Meta')}
        </button>
      </div>

      {status?.configured === false && (
        <p className="ad-note ad-note-warn"><AlertTriangle size={15} /> {t('The Meta ads app is not configured yet. Ask your administrator to finish it in the super admin Meta Apps settings.')}</p>
      )}
      {error && <p className="ad-error">{error}</p>}

      <ol className="ad-steps">
        <li className="ad-card">
          <span className="ad-step">1</span>
          <div><b>{t('Sign in with Meta')}</b><p className="ad-muted ad-small">{t('A Meta window opens and closes itself when it is done.')}</p></div>
        </li>
        <li className="ad-card">
          <span className="ad-step">2</span>
          <div><b>{t('Pick the business')}</b><p className="ad-muted ad-small">{t('Only the businesses you already manage are listed.')}</p></div>
        </li>
        <li className="ad-card">
          <span className="ad-step">3</span>
          <div><b>{t('Choose ad accounts')}</b><p className="ad-muted ad-small">{t('We sync them at once, then every 3 hours.')}</p></div>
        </li>
      </ol>

      {connections.length > 0 && (
        <div className="ad-stack-sm">
          <div className="ad-row ad-wrap">
            <label className="ad-field">
              <span>{t('Connection')}</span>
              <select value={connectionId ?? ''} onChange={e => setConnectionId(Number(e.target.value))}>
                {connections.map(c => <option key={c.id} value={c.id}>{c.business_name || c.business_id || `#${c.id}`} — {t(c.status)}</option>)}
              </select>
            </label>
            <label className="ad-field">
              <span>{t('Business')}</span>
              <select value={businessId} onChange={e => loadAvailable(e.target.value)} disabled={businesses === null}>
                <option value="">{t('All ad accounts')}</option>
                {(businesses ?? []).map(b => <option key={b.id} value={b.id}>{b.name || b.id}</option>)}
              </select>
            </label>
            <button className="ad-btn" onClick={() => loadAvailable(businessId)} disabled={!connectionId}>
              <RefreshCw size={15} /> {t('Load ad accounts')}
            </button>
          </div>

          {available !== null && available.length === 0 && <p className="ad-muted ad-small">{t('No ad accounts came back for this choice.')}</p>}
          {available !== null && available.length > 0 && (
            <>
              <ul className="ad-pick-list">
                {available.map(a => (
                  <li key={a.id}>
                    <label className="ad-check">
                      <input
                        type="checkbox"
                        checked={picked.includes(a.id)}
                        onChange={e => setPicked(list => (e.target.checked ? [...list, a.id] : list.filter(x => x !== a.id)))}
                      />
                      <span className="ad-grow">{a.name || a.id}</span>
                      <span className="ad-muted ad-small">{a.currency || ''} · {a.id}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="ad-row">
                <button className="ad-btn ad-btn-primary" onClick={link} disabled={busy || picked.length === 0}>
                  <CheckCircle2 size={16} /> {t('Link and sync')} {picked.length ? `(${picked.length})` : ''}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/* -------------------------------------------------------------- overview */

function OverviewSection({ account, period, onAccountsChanged }: { account: Account; period: Period; onAccountsChanged: () => void }) {
  const [insights, setInsights] = React.useState<Insights | null>(null)
  const [error, setError] = React.useState('')
  const [syncing, setSyncing] = React.useState(false)
  const [showConnect, setShowConnect] = React.useState(false)

  React.useEffect(() => {
    setInsights(null)
    setError('')
    adsApi.insights(account.id, period).then(setInsights).catch(e => setError(errorText(e)))
  }, [account.id, period])

  const sync = async () => {
    setSyncing(true)
    try {
      await adsApi.syncNow(account.id)
      showToast.success(t('Synced from Meta.'))
      onAccountsChanged()
      setInsights(await adsApi.insights(account.id, period))
    } catch (e) { showToast.error(errorText(e)) } finally { setSyncing(false) }
  }

  const current = insights?.comparison.current
  const change = insights?.comparison.change ?? {}
  const currency = insights?.currency || account.currency

  return (
    <div className="ad-stack">
      <div className="ad-card ad-row ad-wrap ad-row-between">
        <div className="ad-grow">
          <h3>{account.name || account.meta_id}</h3>
          <p className="ad-muted ad-small">
            {account.meta_id} · {currency} · {t('synced')} {formatDate(account.synced_at)}
            {account.throttled_until ? ` · ${t('throttled until')} ${formatDate(account.throttled_until)}` : ''}
          </p>
        </div>
        <div className="ad-row ad-wrap">
          <span className={`ad-pill ${account.connection_status === 'active' ? 'ad-pill-ok' : 'ad-pill-warn'}`}>
            {t(account.connection_status || 'unknown')}
          </span>
          <button className="ad-btn" onClick={sync} disabled={syncing}>
            {syncing ? <RefreshCw size={15} className="ad-spin" /> : <RefreshCw size={15} />} {t('Sync now')}
          </button>
          <button className="ad-btn" onClick={() => setShowConnect(v => !v)}>
            <Plus size={15} /> {t('Add account')}
          </button>
        </div>
      </div>

      {showConnect && <ConnectPanel onLinked={() => { setShowConnect(false); onAccountsChanged() }} />}
      {error && <p className="ad-error">{error}</p>}

      <KpiGrid items={[
        { label: t('Spend'), value: formatMoney(current?.spend ?? null, currency), hint: changeHint(change.spend), tone: changeClass(change.spend, false).slice(3) as Kpi['tone'] },
        { label: t('Results'), value: formatNumber(current?.results), hint: changeHint(change.results), tone: changeClass(change.results, true).slice(3) as Kpi['tone'] },
        { label: t('Cost per result'), value: formatMoney(current?.cost_per_result ?? null, currency), hint: changeHint(change.cost_per_result), tone: changeClass(change.cost_per_result, false).slice(3) as Kpi['tone'] },
        { label: t('CTR'), value: formatPercent(current?.ctr), hint: `${formatNumber(current?.clicks)} ${t('clicks')}` },
        { label: t('Impressions'), value: formatNumber(current?.impressions), hint: `${t('CPM')} ${formatMoney(current?.cpm ?? null, currency)}` },
        { label: t('ROAS'), value: current?.roas ? `${current.roas}x` : '—', hint: `${t('Purchases')} ${formatNumber(current?.purchases)}`, tone: changeClass(change.roas, true).slice(3) as Kpi['tone'] },
      ]} />

      <div className="ad-card">
        <h3>{t('Daily spend and results')}</h3>
        {insights === null && <p className="ad-muted ad-small">{t('Loading…')}</p>}
        {insights && insights.daily.length === 0 && <p className="ad-muted ad-small">{t('No insights in this period yet. Sync the account, or wait for the next scheduled sync.')}</p>}
        {insights && insights.daily.length > 0 && <DailyChart rows={insights.daily} currency={currency} />}
      </div>
    </div>
  )
}

function DailyChart({ rows, currency }: { rows: ({ date: string } & Metrics)[]; currency: string }) {
  const maxSpend = Math.max(...rows.map(r => r.spend), 1)
  const maxResults = Math.max(...rows.map(r => r.results), 1)
  return (
    <div className="ad-chart" role="img" aria-label={t('Daily spend and results')}>
      {rows.map(row => (
        <div className="ad-chart-col" key={row.date}>
          <div className="ad-chart-bars">
            <span className="ad-bar ad-bar-spend" style={{ height: `${Math.round((row.spend / maxSpend) * 100)}%` }} title={`${row.date} · ${formatMoney(row.spend, currency)}`} />
            <span className="ad-bar ad-bar-results" style={{ height: `${Math.round((row.results / maxResults) * 100)}%` }} title={`${row.date} · ${formatNumber(row.results)} ${t('results')}`} />
          </div>
          <span className="ad-chart-label">{row.date.slice(5)}</span>
        </div>
      ))}
      <div className="ad-legend">
        <span><i className="ad-dot ad-dot-spend" /> {t('Spend')}</span>
        <span><i className="ad-dot ad-dot-results" /> {t('Results')}</span>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------- campaigns */

function CampaignsSection({ account, period }: { account: Account; period: Period }) {
  const [level, setLevel] = React.useState<Level>('campaign')
  const [structure, setStructure] = React.useState<Structure | null>(null)
  const [error, setError] = React.useState('')
  const [busyId, setBusyId] = React.useState('')
  const [editing, setEditing] = React.useState<StructureRow | null>(null)
  const [parents, setParents] = React.useState<{ campaignId?: string; adSetId?: string }>({})

  const load = React.useCallback(() => {
    setStructure(null)
    setError('')
    adsApi.structure(account.id, level, period, { campaign_id: parents.campaignId, ad_set_id: parents.adSetId })
      .then(setStructure)
      .catch(e => setError(errorText(e)))
  }, [account.id, level, period, parents.campaignId, parents.adSetId])
  React.useEffect(load, [load])

  const currency = structure?.currency || account.currency

  const toggleStatus = async (row: StructureRow) => {
    const next = row.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE'
    setBusyId(row.id)
    try {
      await adsApi.act(account.id, { action: 'set_status', level, target_id: row.id, params: { status: next } })
      showToast.success(next === 'PAUSED' ? t('Paused on Meta.') : t('Active on Meta.'))
      load()
    } catch (e) { showToast.error(errorText(e)) } finally { setBusyId('') }
  }

  const drill = (row: StructureRow) => {
    if (level === 'campaign') { setParents({ campaignId: row.id }); setLevel('adset') }
    else if (level === 'adset') { setParents(p => ({ ...p, adSetId: row.id })); setLevel('ad') }
  }

  return (
    <div className="ad-stack">
      <div className="ad-row ad-wrap ad-row-between">
        <div className="ad-row ad-wrap">
          {LEVELS.map(l => (
            <button
              key={l.value}
              className={`ad-chip${level === l.value ? ' is-active' : ''}`}
              onClick={() => { setLevel(l.value); if (l.value === 'campaign') setParents({}); if (l.value === 'adset') setParents(p => ({ campaignId: p.campaignId })) }}
            >{t(l.label)}</button>
          ))}
          {(parents.campaignId || parents.adSetId) && (
            <button className="ad-chip" onClick={() => { setParents({}); setLevel('campaign') }}>
              <X size={13} /> {t('Clear filter')}
            </button>
          )}
        </div>
        <button className="ad-btn" onClick={load}><RefreshCw size={15} /> {t('Refresh')}</button>
      </div>

      {error && <p className="ad-error">{error}</p>}
      {structure === null && !error && <p className="ad-muted">{t('Loading…')}</p>}

      {structure && structure.rows.length === 0 && (
        <div className="ad-card ad-center">
          <p className="ad-muted">{t('Nothing here yet for this account and period.')}</p>
        </div>
      )}

      {structure && structure.rows.length > 0 && (
        <div className="ad-card ad-table-wrap">
          <table className="ad-table">
            <thead>
              <tr>
                <th>{t('Name')}</th>
                <th>{t('Status')}</th>
                <th className="ad-end">{t('Daily budget')}</th>
                <th className="ad-end">{t('Spend')}</th>
                <th className="ad-end">{t('Results')}</th>
                <th className="ad-end">{t('Cost per result')}</th>
                <th className="ad-end">{t('CTR')}</th>
                <th className="ad-end">{t('ROAS')}</th>
                <th><span className="ad-sr-only">{t('Actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {structure.rows.map(row => (
                <tr key={row.id}>
                  <td>
                    <button className="ad-link" onClick={() => drill(row)} disabled={level === 'ad'}>
                      {row.name || row.id}{level !== 'ad' && <ChevronRight size={14} />}
                    </button>
                    <span className="ad-muted ad-small ad-block">{row.id}</span>
                  </td>
                  <td>
                    <span className={`ad-pill ${row.status === 'ACTIVE' ? 'ad-pill-ok' : 'ad-pill-muted'}`}>{t(row.effective_status || row.status || 'unknown')}</span>
                  </td>
                  <td className="ad-end">{formatMoney(row.daily_budget, currency)}</td>
                  <td className="ad-end">{formatMoney(row.metrics.spend, currency)}</td>
                  <td className="ad-end">{formatNumber(row.metrics.results)}</td>
                  <td className="ad-end">{formatMoney(row.metrics.cost_per_result, currency)}</td>
                  <td className="ad-end">{formatPercent(row.metrics.ctr)}</td>
                  <td className="ad-end">{row.metrics.roas ? `${row.metrics.roas}x` : '—'}</td>
                  <td>
                    <div className="ad-row">
                      <button className="ad-icon-btn" title={row.status === 'ACTIVE' ? t('Pause') : t('Activate')} onClick={() => toggleStatus(row)} disabled={busyId === row.id}>
                        {row.status === 'ACTIVE' ? <Pause size={15} /> : <Play size={15} />}
                      </button>
                      {level !== 'ad' && (
                        <button className="ad-icon-btn" title={t('Change daily budget')} onClick={() => setEditing(row)}>
                          <Coins size={15} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {structure && structure.rows.length > 0 && (
        <p className="ad-muted ad-small">{t('Pause, activate and budget changes go straight to Meta, with the account rules as the ceiling. Every one is written to Activity.')}</p>
      )}

      {editing && (
        <BudgetDialog
          row={editing}
          currency={currency}
          onClose={() => setEditing(null)}
          onSave={async value => {
            await adsApi.act(account.id, { action: 'update_budget', level, target_id: editing.id, params: { daily_budget: value } })
            setEditing(null)
            showToast.success(t('Budget updated on Meta.'))
            load()
          }}
        />
      )}
    </div>
  )
}

function BudgetDialog({ row, currency, onClose, onSave }: { row: StructureRow; currency: string; onClose: () => void; onSave: (value: number) => Promise<void> }) {
  const [value, setValue] = React.useState(String(row.daily_budget ?? ''))
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')

  const save = async () => {
    const amount = Number(value)
    if (!Number.isFinite(amount) || amount <= 0) { setError(t('Enter a daily budget above zero.')); return }
    setBusy(true)
    setError('')
    try { await onSave(amount) } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  return (
    <div className="ad-modal-back" role="dialog" aria-modal="true" aria-label={t('Change daily budget')}>
      <div className="ad-modal ad-stack-sm">
        <div className="ad-row ad-row-between">
          <h3>{t('Change daily budget')}</h3>
          <button className="ad-icon-btn" onClick={onClose} aria-label={t('Close')}><X size={16} /></button>
        </div>
        <p className="ad-muted ad-small">{row.name || row.id}</p>
        <label className="ad-field">
          <span>{t('Daily budget')} ({currency})</span>
          <input type="number" min="1" step="0.01" value={value} onChange={e => setValue(e.target.value)} />
        </label>
        <p className="ad-note"><ShieldCheck size={15} /> {t('The account rules still cap how far a budget may move in one change.')}</p>
        {error && <p className="ad-error">{error}</p>}
        <div className="ad-row">
          <button className="ad-btn ad-btn-primary" onClick={save} disabled={busy}>{t('Save on Meta')}</button>
          <button className="ad-btn" onClick={onClose}>{t('Cancel')}</button>
        </div>
      </div>
    </div>
  )
}

/* -------------------------------------------------------- recommendations */

function RecommendationsSection({ accountId }: { accountId: number | null }) {
  const [status, setStatus] = React.useState('pending')
  const [rows, setRows] = React.useState<Recommendation[] | null>(null)
  const [error, setError] = React.useState('')
  const [busyId, setBusyId] = React.useState(0)

  const load = React.useCallback(() => {
    setRows(null)
    setError('')
    adsApi.recommendations({ status: status === 'all' ? undefined : status, account_id: accountId ?? undefined })
      .then(setRows)
      .catch(e => setError(errorText(e)))
  }, [status, accountId])
  React.useEffect(load, [load])

  const decide = async (row: Recommendation, decision: 'approve' | 'reject') => {
    setBusyId(row.id)
    try {
      const updated = await adsApi.decide(row.id, decision)
      showToast.success(decision === 'approve' ? t('Approved and sent to Meta.') : t('Advice dismissed.'))
      setRows(list => (list ?? []).map(r => (r.id === updated.id ? updated : r)))
    } catch (e) { showToast.error(errorText(e)) } finally { setBusyId(0) }
  }

  return (
    <div className="ad-stack">
      <div className="ad-row ad-wrap ad-row-between">
        <div className="ad-row ad-wrap">
          {['pending', 'approved', 'executed', 'rejected', 'blocked', 'all'].map(key => (
            <button key={key} className={`ad-chip${status === key ? ' is-active' : ''}`} onClick={() => setStatus(key)}>{t(key)}</button>
          ))}
        </div>
        <button className="ad-btn" onClick={load}><RefreshCw size={15} /> {t('Refresh')}</button>
      </div>

      {error && <p className="ad-error">{error}</p>}
      {rows === null && !error && <p className="ad-muted">{t('Loading…')}</p>}
      {rows && rows.length === 0 && (
        <div className="ad-card ad-center"><p className="ad-muted">{t('No advice waiting. The daily optimization run adds new advice here.')}</p></div>
      )}

      {(rows ?? []).map(row => (
        <div className="ad-card ad-stack-sm" key={row.id}>
          <div className="ad-row ad-wrap ad-row-between">
            <div className="ad-grow">
              <h3>{t(ACTION_LABEL[row.action] ?? row.action)} · <span className="ad-muted">{t(row.target_level)} {row.target_meta_id}</span></h3>
              <p className="ad-muted ad-small">{formatDate(row.created_at)}</p>
            </div>
            <span className={`ad-pill ${row.status === 'pending' ? 'ad-pill-warn' : row.status === 'executed' || row.status === 'approved' ? 'ad-pill-ok' : 'ad-pill-muted'}`}>{t(row.status)}</span>
          </div>
          <p className="ad-reason">{row.reason}</p>
          {row.params && Object.keys(row.params).length > 0 && (
            <ul className="ad-kv">
              {Object.entries(row.params).map(([key, value]) => (
                <li key={key}><span className="ad-muted">{t(key.replace(/_/g, ' '))}</span><b>{String(value)}</b></li>
              ))}
            </ul>
          )}
          {row.evidence && Object.keys(row.evidence).length > 0 && (
            <details className="ad-details">
              <summary>{t('The numbers behind this')}</summary>
              <ul className="ad-kv">
                {Object.entries(row.evidence).map(([key, value]) => (
                  <li key={key}><span className="ad-muted">{t(key.replace(/_/g, ' '))}</span><b>{typeof value === 'object' ? JSON.stringify(value) : String(value)}</b></li>
                ))}
              </ul>
            </details>
          )}
          {Array.isArray(row.guardrail_violations) && row.guardrail_violations.length > 0 && (
            <p className="ad-note ad-note-warn"><AlertTriangle size={15} /> {row.guardrail_violations.map(v => t(String(v))).join(' · ')}</p>
          )}
          {row.status === 'pending' && (
            <div className="ad-row">
              <button className="ad-btn ad-btn-primary" onClick={() => decide(row, 'approve')} disabled={busyId === row.id}><CheckCircle2 size={16} /> {t('Approve')}</button>
              <button className="ad-btn ad-btn-quiet" onClick={() => decide(row, 'reject')} disabled={busyId === row.id}><Trash2 size={16} /> {t('Dismiss')}</button>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

/* --------------------------------------------------------------- AI chat */

function AiSection({ account }: { account: Account }) {
  const [messages, setMessages] = React.useState<{ role: 'user' | 'assistant'; content: string }[]>([])
  const [draft, setDraft] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [created, setCreated] = React.useState<Recommendation[]>([])
  const [error, setError] = React.useState('')

  const suggestions = [
    'Which campaigns waste money this week?',
    'Where should I move budget to get more results?',
    'Summarize this account for the last 7 days.',
  ]

  const send = async (text: string) => {
    const message = text.trim()
    if (!message || busy) return
    setDraft('')
    setError('')
    setBusy(true)
    const history = messages
    setMessages([...history, { role: 'user', content: message }])
    try {
      const answer = await adsApi.ask(account.id, message, history)
      setMessages(list => [...list, { role: 'assistant', content: answer.answer }])
      if (answer.recommendations.length) setCreated(list => [...answer.recommendations, ...list])
    } catch (e) {
      setError(errorText(e))
      setMessages(history)
    } finally { setBusy(false) }
  }

  return (
    <div className="ad-stack">
      <div className="ad-card ad-stack-sm">
        <div className="ad-row ad-wrap">
          <span className="ad-icon-badge"><Bot size={18} /></span>
          <div className="ad-grow">
            <h3>{t('Ask the ads manager')}</h3>
            <p className="ad-muted ad-small">{t('It reads this account’s numbers and answers. Any change it proposes lands in Recommendations for your approval.')}</p>
          </div>
        </div>

        <div className="ad-chat">
          {messages.length === 0 && (
            <div className="ad-row ad-wrap">
              {suggestions.map(s => <button key={s} className="ad-chip" onClick={() => send(s)}>{t(s)}</button>)}
            </div>
          )}
          {messages.map((m, index) => (
            <div key={index} className={`ad-bubble ${m.role === 'user' ? 'ad-bubble-user' : 'ad-bubble-ai'}`}>{m.content}</div>
          ))}
          {busy && <div className="ad-bubble ad-bubble-ai ad-muted">{t('Thinking…')}</div>}
        </div>

        {error && <p className="ad-error">{error}</p>}

        <form className="ad-row" onSubmit={e => { e.preventDefault(); void send(draft) }}>
          <input className="ad-grow ad-input" value={draft} onChange={e => setDraft(e.target.value)} placeholder={t('Ask about spend, results or budgets…')} />
          <button className="ad-btn ad-btn-primary" type="submit" disabled={busy || !draft.trim()}><Send size={16} /> {t('Ask')}</button>
        </form>
      </div>

      {created.length > 0 && (
        <div className="ad-card ad-stack-sm">
          <h3>{t('New advice from this conversation')}</h3>
          {created.map(r => (
            <p key={r.id} className="ad-reason">
              <b>{t(ACTION_LABEL[r.action] ?? r.action)}</b> · {t(r.target_level)} {r.target_meta_id} — {r.reason}
            </p>
          ))}
          <p className="ad-muted ad-small">{t('Open the Recommendations tab to approve or dismiss them.')}</p>
        </div>
      )}
    </div>
  )
}

/* ----------------------------------------------------------------- rules */

function RulesSection({ account }: { account: Account }) {
  const [rules, setRules] = React.useState<Rules | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')

  React.useEffect(() => {
    setRules(null)
    adsApi.rules(account.id).then(setRules).catch(e => setError(errorText(e)))
  }, [account.id])

  const patch = (changes: Partial<Rules>) => setRules(current => (current ? { ...current, ...changes } : current))

  const save = async () => {
    if (!rules) return
    setBusy(true)
    setError('')
    try {
      const saved = await adsApi.saveRules(account.id, {
        mode: rules.mode,
        max_budget_increase_percent: Number(rules.max_budget_increase_percent),
        max_budget_decrease_percent: Number(rules.max_budget_decrease_percent),
        max_daily_budget: rules.max_daily_budget === null ? null : Number(rules.max_daily_budget),
        min_spend_before_pause: rules.min_spend_before_pause === null ? null : Number(rules.min_spend_before_pause),
        target_cost_per_result: rules.target_cost_per_result === null ? null : Number(rules.target_cost_per_result),
        min_results_for_decision: Number(rules.min_results_for_decision),
        min_impressions_for_decision: Number(rules.min_impressions_for_decision),
        cooldown_hours: Number(rules.cooldown_hours),
        learning_phase_days: Number(rules.learning_phase_days),
        allow_create_campaigns: !!rules.allow_create_campaigns,
        auto_actions: rules.auto_actions ?? [],
      })
      setRules(saved)
      showToast.success(t('Rules saved.'))
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  if (error && !rules) return <p className="ad-error">{error}</p>
  if (!rules) return <p className="ad-muted">{t('Loading…')}</p>

  const number = (key: keyof Rules, label: string, hint?: string, nullable = false) => (
    <label className="ad-field">
      <span>{t(label)}</span>
      <input
        type="number"
        min="0"
        step="any"
        value={rules[key] === null || rules[key] === undefined ? '' : String(rules[key])}
        onChange={e => patch({ [key]: e.target.value === '' && nullable ? null : Number(e.target.value) } as Partial<Rules>)}
      />
      {hint && <small className="ad-muted">{t(hint)}</small>}
    </label>
  )

  return (
    <div className="ad-stack">
      <div className="ad-card ad-stack-sm">
        <h3>{t('How the AI manager may act')}</h3>
        <div className="ad-modes">
          <button type="button" className={`ad-mode${rules.mode === 'manual' ? ' is-active' : ''}`} aria-pressed={rules.mode === 'manual'} onClick={() => patch({ mode: 'manual' })}>
            <b>{t('Advise only — I approve')}</b>
            <span className="ad-muted ad-small">{t('Nothing reaches Meta until you press Approve.')}</span>
          </button>
          <button type="button" className={`ad-mode${rules.mode === 'auto' ? ' is-active' : ''}`} aria-pressed={rules.mode === 'auto'} onClick={() => patch({ mode: 'auto' })}>
            <b>{t('Act on its own, within these limits')}</b>
            <span className="ad-muted ad-small">{t('The daily run applies the changes you tick below.')}</span>
          </button>
        </div>
        {rules.mode === 'auto' && (
          <div className="ad-row ad-wrap">
            {(['pause_ad', 'update_budget', 'activate'] as const).map(action => (
              <label className="ad-check ad-check-inline" key={action}>
                <input
                  type="checkbox"
                  checked={(rules.auto_actions ?? []).includes(action)}
                  onChange={e => patch({ auto_actions: e.target.checked ? [...(rules.auto_actions ?? []), action] : (rules.auto_actions ?? []).filter(a => a !== action) })}
                />
                <span>{t(ACTION_LABEL[action] ?? action)}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="ad-card ad-stack-sm">
        <h3>{t('Limits')}</h3>
        <div className="ad-grid">
          {number('max_budget_increase_percent', 'Largest budget increase (%)')}
          {number('max_budget_decrease_percent', 'Largest budget decrease (%)')}
          {number('max_daily_budget', 'Daily budget ceiling', 'Empty means no ceiling.', true)}
          {number('min_spend_before_pause', 'Minimum spend before pausing', 'Empty means no minimum.', true)}
          {number('target_cost_per_result', 'Target cost per result', 'Empty means no target.', true)}
          {number('min_results_for_decision', 'Minimum results before a decision')}
          {number('min_impressions_for_decision', 'Minimum impressions before a decision')}
          {number('cooldown_hours', 'Hours between changes on the same object')}
          {number('learning_phase_days', 'Days to leave new objects alone')}
        </div>
        <label className="ad-check ad-check-inline">
          <input type="checkbox" checked={!!rules.allow_create_campaigns} onChange={e => patch({ allow_create_campaigns: e.target.checked })} />
          <span>{t('Allow it to create new campaigns')}</span>
        </label>
        {error && <p className="ad-error">{error}</p>}
        <div className="ad-row ad-wrap">
          <button className="ad-btn ad-btn-primary" onClick={save} disabled={busy}><Settings size={16} /> {t('Save rules')}</button>
          <p className="ad-muted ad-small ad-row"><ShieldCheck size={15} /> {t('These limits hold for your own changes in Campaigns too.')}</p>
        </div>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------- activity */

function ActivitySection({ accountId }: { accountId: number | null }) {
  const [logs, setLogs] = React.useState<ExecutionLog[] | null>(null)
  const [error, setError] = React.useState('')

  const load = React.useCallback(() => {
    setLogs(null)
    setError('')
    adsApi.logs(accountId ?? undefined).then(setLogs).catch(e => setError(errorText(e)))
  }, [accountId])
  React.useEffect(load, [load])

  return (
    <div className="ad-stack">
      <div className="ad-row ad-row-between">
        <h3>{t('Every change Upklick sent to Meta')}</h3>
        <button className="ad-btn" onClick={load}><RefreshCw size={15} /> {t('Refresh')}</button>
      </div>
      {error && <p className="ad-error">{error}</p>}
      {logs === null && !error && <p className="ad-muted">{t('Loading…')}</p>}
      {logs && logs.length === 0 && <div className="ad-card ad-center"><p className="ad-muted">{t('Nothing has been changed yet.')}</p></div>}
      {logs && logs.length > 0 && (
        <div className="ad-card ad-table-wrap">
          <table className="ad-table">
            <thead>
              <tr>
                <th>{t('When')}</th>
                <th>{t('Change')}</th>
                <th>{t('Target')}</th>
                <th>{t('Source')}</th>
                <th>{t('Result')}</th>
              </tr>
            </thead>
            <tbody>
              {logs.map(log => (
                <tr key={log.id}>
                  <td>{formatDate(log.created_at)}</td>
                  <td>
                    {t(ACTION_LABEL[log.action] ?? log.action)}
                    {log.params && Object.keys(log.params).length > 0 && (
                      <span className="ad-muted ad-small ad-block">{Object.entries(log.params).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(', ')}</span>
                    )}
                  </td>
                  <td>{t(log.target_level)} <span className="ad-muted ad-small">{log.target_meta_id ?? '—'}</span></td>
                  <td>{t(log.source)}</td>
                  <td>
                    <span className={`ad-pill ${log.status === 'succeeded' ? 'ad-pill-ok' : log.status === 'failed' ? 'ad-pill-bad' : 'ad-pill-warn'}`}>{t(log.status)}</span>
                    {log.error && <span className="ad-danger ad-small ad-block">{log.error}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default AdsManager
