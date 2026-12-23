import React from 'react'
import { useSearchParams } from 'react-router-dom'
import { BarChart3, Layers, Users, RefreshCw, Settings, Sparkles, Zap } from 'lucide-react'
import { useUILanguage, translateText as t } from '../../i18n/display'
import { adsApi, type Account } from './api'
import { MetaLogo } from './art'
import { AgentTab } from './AgentTab'
import { LeadsTab } from './LeadsTab'
import { AnalyticsTab } from './AnalyticsTab'
import { CampaignsTab } from './CampaignsTab'
import { ConnectPanel } from './Connect'
import { RulesTab } from './RulesTab'
import { SettingsTab } from './SettingsTab'
import { ErrorNote, PeriodSelect, errorText, type PeriodState } from './shared'
import './ads.css'

const TABS = [
  { id: 'campaigns', icon: Layers, label: 'Campaigns', subtitle: 'Run your Meta campaigns and improve their results with AI' },
  { id: 'leads', icon: Users, label: 'Leads', subtitle: 'Review leads from your Facebook Pages' },
  { id: 'analytics', icon: BarChart3, label: 'Analytics', subtitle: 'Analyse your campaigns and ads and tie them to real results in the CRM' },
  { id: 'agent', icon: Sparkles, label: 'Marketing agent', subtitle: 'Your AI media buyer to create and improve your ad campaigns' },
  { id: 'rules', icon: Zap, label: 'Rules and automation', subtitle: 'Decide how the agent makes decisions, its limits and when it steps in' },
  { id: 'settings', icon: Settings, label: 'Settings', subtitle: 'Connection, accounts, permissions and tying results to the CRM' },
] as const
type TabId = typeof TABS[number]['id']

export function AdsManager() {
  useUILanguage()
  const [params, setParams] = useSearchParams()
  const tab = (TABS.some(x => x.id === params.get('tab')) ? params.get('tab') : 'campaigns') as TabId
  const tabsRef = React.useRef<HTMLDivElement>(null)
  const setTab = (id: TabId) => setParams(p => { p.set('tab', id); return p }, { replace: true })
  const [accounts, setAccounts] = React.useState<Account[] | null>(null)
  React.useEffect(() => { tabsRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [tab, accounts])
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

  // The agent and rules screens only need the account picker when there is more than one to pick from.
  const showBar = tab !== 'settings' && ((tab !== 'agent' && tab !== 'rules') || (accounts ?? []).filter(a => a.enabled).length > 1)
  const pickPeriod = (value: PeriodState['period']) => setPeriod(value === 'custom'
    ? { period: 'custom', since: new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10) }
    : { period: value })

  const sync = async () => {
    if (!account) return
    setSyncing(true)
    try { await adsApi.syncNow(account.id); await loadAccounts() } catch (e) { setError(errorText(e)) } finally { setSyncing(false) }
  }

  return (
    <div className={`ad-root ad-page ad-page-${tab}`}>
      <div className="ad-stack">
        <header className="ad-head">
          <div className="ad-head-title">
            <span className="ad-head-mark" aria-hidden="true">{tab === 'campaigns' ? <MetaLogo size={58} /> : <meta.icon size={40} strokeWidth={1.7} />}</span>
            <div>
              <h1>{t(tab === 'campaigns' ? 'Ads management' : meta.label)}</h1>
              <p>{t(meta.subtitle)}</p>
            </div>
          </div>
          {accounts !== null && accounts.length > 0 && (
            <div ref={tabsRef} className="ad-tabs ad-tabs-main" role="tablist" aria-label={t('Ads sections')}>
              {TABS.map(x => (
                <button key={x.id} type="button" role="tab" className="ad-tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)}><x.icon size={18} aria-hidden="true" />{t(x.label)}</button>
              ))}
            </div>
          )}
        </header>

        <ErrorNote error={error} />
        {accounts === null && <p className="ad-muted">{t('Loading…')}</p>}
        {accounts !== null && accounts.length === 0 && !error && <ConnectPanel onLinked={() => void loadAccounts()} />}

        {account && accounts && (
          <>
            {showBar && (
              <div className="ad-accountbar">
                <div className="ad-row ad-wrap">
                  <label className="ad-select ad-select-account">
                    <MetaLogo size={26} /><span className="ad-muted ad-hide-sm">{t('Ad account')}:</span>
                    <select value={account.id} onChange={e => setAccountId(Number(e.target.value))}>
                      {accounts.filter(a => a.enabled || a.id === account.id).map(a => <option key={a.id} value={a.id}>{a.name || a.meta_id} (ID: {a.meta_id.replace(/^act_/, '')})</option>)}
                    </select>
                  </label>
                  <span className={`ad-pill ad-pill-lg ${account.account_status === 1 ? 'ad-pill-ok' : 'ad-pill-warn'}`}>{t(account.account_status === 1 ? 'Active' : 'Not active')}</span>
                </div>
                {tab !== 'agent' && tab !== 'rules' && (
                  <div className="ad-row ad-wrap">
                    {period.period === 'custom' && (
                      <>
                        <input className="ad-input" type="date" aria-label={t('From')} value={period.since} max={period.until} onChange={e => e.target.value && setPeriod(p => ({ ...p, since: e.target.value }))} />
                        <input className="ad-input" type="date" aria-label={t('To')} value={period.until} min={period.since} onChange={e => e.target.value && setPeriod(p => ({ ...p, until: e.target.value }))} />
                      </>
                    )}
                    <PeriodSelect value={period.period} onChange={pickPeriod} custom />
                    <button className="ad-icon-btn ad-icon-btn-lg" onClick={sync} disabled={syncing} aria-label={t('Sync now')} title={t('Sync now')}><RefreshCw size={17} className={syncing ? 'ad-spin' : ''} /></button>
                  </div>
                )}
              </div>
            )}
            {tab === 'campaigns' && <CampaignsTab account={account} period={period} onAskAgent={askAgent} />}
            {tab === 'leads' && <LeadsTab account={account} />}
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
