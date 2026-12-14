import React from 'react'
import { useSearchParams } from 'react-router-dom'
import { Megaphone, RefreshCw } from 'lucide-react'
import { useUILanguage, translateText as t } from '../../i18n/display'
import { adsApi, type Account } from './api'
import { AgentTab } from './AgentTab'
import { AnalyticsTab } from './AnalyticsTab'
import { CampaignsTab } from './CampaignsTab'
import { ConnectPanel } from './Connect'
import { RulesTab } from './RulesTab'
import { SettingsTab } from './SettingsTab'
import { ErrorNote, PERIODS, errorText, type PeriodState } from './shared'
import './ads.css'

const TABS = [
  { id: 'campaigns', label: 'Campaigns', subtitle: 'Run your Meta campaigns and improve their results with AI' },
  { id: 'analytics', label: 'Analytics', subtitle: 'Analyse your campaigns and ads and tie them to real results in the CRM' },
  { id: 'agent', label: 'Marketing agent', subtitle: 'Your AI media buyer to create and improve your ad campaigns' },
  { id: 'rules', label: 'Rules and automation', subtitle: 'Decide how the agent makes decisions, its limits and when it steps in' },
  { id: 'settings', label: 'Settings', subtitle: 'Connection, accounts, permissions and tying results to the CRM' },
] as const
type TabId = typeof TABS[number]['id']

export function AdsManager() {
  useUILanguage()
  const [params, setParams] = useSearchParams()
  const tab = (TABS.some(x => x.id === params.get('tab')) ? params.get('tab') : 'campaigns') as TabId
  const tabsRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => { tabsRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [tab])
  const setTab = (id: TabId) => setParams(p => { p.set('tab', id); return p }, { replace: true })
  const [accounts, setAccounts] = React.useState<Account[] | null>(null)
  const [accountId, setAccountId] = React.useState<number | null>(() => Number(localStorage.getItem('ads.account')) || null)
  const [period, setPeriod] = React.useState<PeriodState>({ period: 'last_7d' })
  const [seed, setSeed] = React.useState('')
  const [error, setError] = React.useState('')
  const [syncing, setSyncing] = React.useState(false)

  const loadAccounts = React.useCallback(() => {
    setError('')
    return adsApi.accounts().then(list => {
      setAccounts(list)
      setAccountId(current => (current && list.some(a => a.id === current) ? current : (list.find(a => a.enabled) ?? list[0])?.id ?? null))
    }).catch(e => { setAccounts([]); setError(errorText(e)) })
  }, [])
  React.useEffect(() => { void loadAccounts() }, [loadAccounts])
  React.useEffect(() => { if (accountId) localStorage.setItem('ads.account', String(accountId)) }, [accountId])

  const account = accounts?.find(a => a.id === accountId) ?? null
  const meta = TABS.find(x => x.id === tab)!
  const askAgent = React.useCallback((prompt: string) => { setSeed(prompt); setTab('agent') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const clearSeed = React.useCallback(() => setSeed(''), [])

  const sync = async () => {
    if (!account) return
    setSyncing(true)
    try { await adsApi.syncNow(account.id); await loadAccounts() } catch (e) { setError(errorText(e)) } finally { setSyncing(false) }
  }

  return (
    <div className="ad-root">
      <div className="ad-stack">
        <header className="ad-head">
          <div className="ad-head-title">
            <span className="ad-icon-badge" aria-hidden="true"><Megaphone size={20} /></span>
            <div>
              <h1>{t(tab === 'campaigns' ? 'Ads management' : meta.label)}</h1>
              <p>{t(meta.subtitle)}</p>
            </div>
          </div>
        </header>

        {accounts !== null && accounts.length > 0 && (
          <div ref={tabsRef} className="ad-tabs ad-tabs-main" role="tablist" aria-label={t('Ads sections')}>
            {TABS.map(x => (
              <button key={x.id} type="button" role="tab" className="ad-tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)}>{t(x.label)}</button>
            ))}
          </div>
        )}

        <ErrorNote error={error} />
        {accounts === null && <p className="ad-muted">{t('Loading…')}</p>}
        {accounts !== null && accounts.length === 0 && !error && <ConnectPanel onLinked={() => void loadAccounts()} />}

        {account && accounts && (
          <>
            {tab !== 'settings' && (
              <div className="ad-card ad-accountbar">
                <label className="ad-row ad-small">
                  <b>{t('Ad account')}:</b>
                  <select className="ad-input" value={account.id} onChange={e => setAccountId(Number(e.target.value))}>
                    {accounts.filter(a => a.enabled || a.id === account.id).map(a => <option key={a.id} value={a.id}>{a.name || a.meta_id} (ID: {a.meta_id.replace(/^act_/, '')})</option>)}
                  </select>
                  <span className={`ad-pill ${account.account_status === 1 ? 'ad-pill-ok' : 'ad-pill-warn'}`}>{t(account.account_status === 1 ? 'Active' : 'Not active')}</span>
                </label>
                {tab !== 'agent' && tab !== 'rules' && (
                  <div className="ad-row ad-wrap">
                    <div className="ad-seg" role="group" aria-label={t('Period')}>
                      {PERIODS.map(p => <button key={p.value} type="button" aria-pressed={period.period === p.value} onClick={() => setPeriod({ period: p.value })}>{t(p.label)}</button>)}
                      <button type="button" aria-pressed={period.period === 'custom'} onClick={() => {
                        const until = new Date().toISOString().slice(0, 10)
                        const since = new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10)
                        setPeriod(p => p.period === 'custom' ? p : { period: 'custom', since, until })
                      }}>{t('Custom')}</button>
                    </div>
                    {period.period === 'custom' && (
                      <>
                        <input className="ad-input" type="date" aria-label={t('From')} value={period.since} max={period.until} onChange={e => setPeriod(p => ({ ...p, since: e.target.value }))} />
                        <input className="ad-input" type="date" aria-label={t('To')} value={period.until} min={period.since} onChange={e => setPeriod(p => ({ ...p, until: e.target.value }))} />
                      </>
                    )}
                    <button className="ad-icon-btn" onClick={sync} disabled={syncing} aria-label={t('Sync now')} title={t('Sync now')}><RefreshCw size={15} className={syncing ? 'ad-spin' : ''} /></button>
                  </div>
                )}
              </div>
            )}
            {tab === 'campaigns' && <CampaignsTab account={account} period={period} onAskAgent={askAgent} />}
            {tab === 'analytics' && <AnalyticsTab account={account} period={period} />}
            {tab === 'agent' && <AgentTab account={account} period={period} seed={seed} onSeedUsed={clearSeed} />}
            {tab === 'rules' && <RulesTab account={account} />}
            {tab === 'settings' && <SettingsTab account={account} accounts={accounts} onAccountsChanged={() => void loadAccounts()} />}
          </>
        )}
      </div>
    </div>
  )
}
