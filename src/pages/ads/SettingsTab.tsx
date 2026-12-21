import React from 'react'
import { Bell, Link2, RefreshCw, Unlink } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { showToast } from '../../utils/toast'
import { adsApi, connectWithMeta, type Account, type AdsRole, type Alert, type NotificationPrefs, type RolesInfo, type Connection, type DailyReport, type Features, type Page, type Pixel } from './api'
import { ConnectPanel } from './Connect'
import { ErrorNote, errorText, formatDate } from './shared'

const SECTIONS = ['Connection and permissions', 'Ad accounts', 'Pages and pixel', 'Sync', 'Alerts and daily reports', 'Notifications', 'Team and roles', 'Add a connection'] as const
type Section = typeof SECTIONS[number]

export function SettingsTab({ account, accounts, onAccountsChanged }: { account: Account; accounts: Account[]; onAccountsChanged: () => void }) {
  const [section, setSection] = React.useState<Section>('Connection and permissions')
  return (
    <div className="ad-settings">
      <nav className="ad-settings-nav" aria-label={t('Settings sections')}>
        {SECTIONS.map(s => <button key={s} type="button" className={section === s ? 'is-active' : ''} aria-current={section === s ? 'page' : undefined} onClick={() => setSection(s)}>{t(s)}</button>)}
      </nav>
      <div className="ad-stack">
        {section === 'Connection and permissions' && <Connections onChanged={onAccountsChanged} />}
        {section === 'Ad accounts' && <Accounts accounts={accounts} onChanged={onAccountsChanged} />}
        {section === 'Pages and pixel' && <PagesPixels account={account} />}
        {section === 'Sync' && <SyncPanel account={account} onChanged={onAccountsChanged} />}
        {section === 'Alerts and daily reports' && <AlertsPanel account={account} />}
        {section === 'Notifications' && <NotificationsPanel />}
        {section === 'Team and roles' && <RolesPanel />}
        {section === 'Add a connection' && <ConnectPanel onLinked={onAccountsChanged} />}
      </div>
    </div>
  )
}

function Connections({ onChanged }: { onChanged: () => void }) {
  const [list, setList] = React.useState<Connection[] | null>(null)
  const [features, setFeatures] = React.useState<Record<number, Features | string>>({})
  const [error, setError] = React.useState('')
  const load = React.useCallback(() => adsApi.connections().then(cs => {
    setList(cs)
    cs.forEach(c => adsApi.features(c.id).then(f => setFeatures(x => ({ ...x, [c.id]: f }))).catch(e => setFeatures(x => ({ ...x, [c.id]: errorText(e) }))))
  }).catch(e => { setList([]); setError(errorText(e)) }), [])
  React.useEffect(() => { void load() }, [load])

  const reconnect = async (id: number) => {
    try { await connectWithMeta(id); showToast.success(t('Meta is connected.')); void load(); onChanged() } catch (e) { setError(errorText(e)) }
  }
  const disconnect = async (id: number) => {
    if (!window.confirm(t('Disconnect this Meta business? Its ad accounts stop syncing.'))) return
    try { await adsApi.disconnect(id); void load(); onChanged() } catch (e) { setError(errorText(e)) }
  }

  return (
    <section className="ad-card ad-stack-sm">
      <h3>{t('Connection and permissions')}</h3>
      <p className="ad-muted ad-small">{t('How Upklick is connected to your Meta Business and which permissions Meta granted.')}</p>
      <ErrorNote error={error} />
      {list === null && <p className="ad-muted">{t('Loading…')}</p>}
      {(list ?? []).map(c => {
        const f = features[c.id]
        return (
          <div key={c.id} className="ad-conn">
            <div className="ad-row ad-wrap ad-row-between">
              <div className="ad-row">
                <span className="ad-icon-badge"><Link2 size={18} /></span>
                <div>
                  <b>{c.business_name || c.business_id || `#${c.id}`}</b>
                  <span className="ad-block ad-muted ad-small">{t('Connected')} {formatDate(c.created_at)} · {t('token valid until')} {formatDate(c.token_expires_at)}</span>
                </div>
              </div>
              <span className={`ad-pill ${c.status === 'active' ? 'ad-pill-ok' : 'ad-pill-bad'}`}>{t(c.status)}</span>
            </div>
            {c.last_error && <ErrorNote error={c.last_error} />}
            {typeof f === 'string' && <ErrorNote error={f} />}
            {f && typeof f === 'object' && (
              <ul className="ad-perm-list">
                {Object.entries(f).map(([name, info]) => (
                  <li key={name}>
                    <span>{name.replace(/_/g, ' ')}</span>
                    {info.available
                      ? <span className="ad-pill ad-pill-ok">{t('Granted')}</span>
                      : <span className="ad-pill ad-pill-warn" title={info.missing_permissions.join(', ')}>{t('Missing')}: {info.missing_permissions.join(', ')}</span>}
                  </li>
                ))}
              </ul>
            )}
            <div className="ad-row ad-wrap">
              <button className="ad-btn" onClick={() => reconnect(c.id)}><RefreshCw size={15} /> {t('Reconnect / grant permissions')}</button>
              <button className="ad-btn ad-btn-quiet" onClick={() => disconnect(c.id)}><Unlink size={15} /> {t('Disconnect')}</button>
            </div>
          </div>
        )
      })}
    </section>
  )
}

function Accounts({ accounts, onChanged }: { accounts: Account[]; onChanged: () => void }) {
  const [error, setError] = React.useState('')
  const toggle = async (a: Account) => {
    try { await adsApi.setAccountEnabled(a.id, !a.enabled); onChanged() } catch (e) { setError(errorText(e)) }
  }
  return (
    <section className="ad-card ad-stack-sm">
      <h3>{t('Ad accounts')}</h3>
      <p className="ad-muted ad-small">{t('Disabled accounts do not show in campaigns and the agent does not touch them.')}</p>
      <ErrorNote error={error} />
      <div className="ad-table-wrap">
        <table className="ad-table">
          <thead><tr><th>{t('Ad account')}</th><th>{t('Currency')}</th><th>{t('Time zone')}</th><th>{t('Status')}</th><th>{t('Managed in Upklick')}</th></tr></thead>
          <tbody>
            {accounts.map(a => (
              <tr key={a.id}>
                <td><b>{a.name}</b><span className="ad-block ad-muted ad-small">ID: {a.meta_id}</span></td>
                <td>{a.currency}</td>
                <td>{a.timezone ?? '—'}</td>
                <td><span className={`ad-pill ${a.account_status === 1 ? 'ad-pill-ok' : 'ad-pill-warn'}`}>{t(a.account_status === 1 ? 'Active' : 'Not active')}</span></td>
                <td><button type="button" role="switch" aria-checked={a.enabled} className="ad-switch" aria-label={`${t('Managed in Upklick')} ${a.name}`} onClick={() => toggle(a)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function LeadSubscription({ page, onChanged }: { page: Page; onChanged: (page: Page) => void }) {
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const subscribed = !!page.leads_subscribed_at
  const toggle = async () => {
    setBusy(true)
    setError('')
    try {
      if (subscribed) onChanged(await adsApi.unsubscribeLeads(page.id))
      else {
        onChanged(await adsApi.subscribeLeads(page.id))
        const imported = await adsApi.importLeads(page.id)
        showToast.success(t('Leads connected. Imported {count} leads from the last 90 days.').replace('{count}', String(imported)))
      }
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  return (
    <div className="ad-stack-sm">
      <div className="ad-row ad-wrap">
        <span className={`ad-pill ${subscribed ? 'ad-pill-ok' : 'ad-pill-muted'}`}>{t(subscribed ? 'Leads flow to the CRM' : 'Leads not subscribed')}</span>
        <button className="ad-btn ad-btn-sm" disabled={busy} onClick={toggle}>{t(subscribed ? 'Stop receiving leads' : 'Receive leads')}</button>
      </div>
      <ErrorNote error={error} />
    </div>
  )
}

function PagesPixels({ account }: { account: Account }) {
  const [pages, setPages] = React.useState<Page[] | null>(null)
  const [pixels, setPixels] = React.useState<Pixel[]>([])
  const [error, setError] = React.useState('')
  const [connections, setConnections] = React.useState<Connection[]>([])
  const load = React.useCallback(() => {
    adsApi.pages().then(setPages).catch(e => { setPages([]); setError(errorText(e)) })
    adsApi.pixels(account.id).then(setPixels).catch(() => undefined)
    adsApi.connections().then(setConnections).catch(() => undefined)
  }, [account.id])
  React.useEffect(() => { load() }, [load])
  const sync = async () => {
    try { for (const c of connections) await adsApi.syncPages(c.id); showToast.success(t('Pages synced.')); load() } catch (e) { setError(errorText(e)) }
  }
  return (
    <section className="ad-card ad-stack-sm">
      <div className="ad-row ad-row-between ad-wrap">
        <div><h3>{t('Pages, Instagram and pixel')}</h3><p className="ad-muted ad-small">{t('The identities used to publish ads and track conversions.')}</p></div>
        <button className="ad-btn" onClick={sync} disabled={!connections.length}><RefreshCw size={15} /> {t('Sync pages')}</button>
      </div>
      <ErrorNote error={error} />
      {pages === null && <p className="ad-muted">{t('Loading…')}</p>}
      {pages && pages.length === 0 && <p className="ad-muted ad-small">{t('No pages yet. Sync pages after connecting Meta.')}</p>}
      <ul className="ad-perm-list">
        {(pages ?? []).map(p => (
          <li key={p.id}>
            <span><b>{p.name || p.meta_id}</b> <span className="ad-muted ad-small">· {t('Facebook page')} · {p.meta_id}{p.instagram_username ? ` · IG @${String(p.instagram_username)}` : ''}</span></span>
            <LeadSubscription page={p} onChanged={updated => setPages(rows => rows && rows.map(row => row.id === updated.id ? updated : row))} />
          </li>
        ))}
        {pixels.map(p => (
          <li key={p.meta_id}>
            <span><b>{p.name || p.meta_id}</b> <span className="ad-muted ad-small">· {t('Pixel')} · {t('last event')} {formatDate(p.last_fired_at)}</span></span>
            <span className={`ad-pill ${p.last_fired_at ? 'ad-pill-ok' : 'ad-pill-muted'}`}>{t(p.last_fired_at ? 'Active' : 'No events yet')}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function SyncPanel({ account, onChanged }: { account: Account; onChanged: () => void }) {
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const syncNow = async () => {
    setBusy(true)
    setError('')
    try { await adsApi.syncNow(account.id); showToast.success(t('Synced with Meta.')); onChanged() } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  return (
    <section className="ad-card ad-stack-sm">
      <h3>{t('Sync')}</h3>
      <ul className="ad-kv ad-kv-1">
        <li><span>{t('Structure (campaigns, ad sets, ads)')}</span><b>{formatDate(account.synced_at)}</b></li>
        <li><span>{t('Insights')}</span><b>{formatDate(account.insights_synced_at)}</b></li>
        {account.throttled_until && <li><span>{t('Meta rate limit until')}</span><b>{formatDate(account.throttled_until)}</b></li>}
      </ul>
      <p className="ad-muted ad-small">{t('Campaigns made in Meta Ads Manager show up here after the next sync.')}</p>
      <ErrorNote error={error} />
      <div><button className="ad-btn ad-btn-primary" onClick={syncNow} disabled={busy}><RefreshCw size={15} className={busy ? 'ad-spin' : ''} /> {t('Sync now')}</button></div>
    </section>
  )
}

function AlertsPanel({ account }: { account: Account }) {
  const [alerts, setAlerts] = React.useState<Alert[] | null>(null)
  const [reports, setReports] = React.useState<DailyReport[]>([])
  const [error, setError] = React.useState('')
  React.useEffect(() => {
    adsApi.alerts().then(r => setAlerts(r.alerts)).catch(e => { setAlerts([]); setError(errorText(e)) })
    adsApi.reports(account.id).then(setReports).catch(() => undefined)
  }, [account.id])
  const read = async (a: Alert) => {
    await adsApi.readAlert(a.id).catch(() => undefined)
    setAlerts(l => (l ?? []).map(x => (x.id === a.id ? { ...x, read_at: new Date().toISOString() } : x)))
  }
  return (
    <div className="ad-two-col">
      <section className="ad-card ad-stack-sm">
        <h3><Bell size={16} /> {t('Alerts')}</h3>
        <ErrorNote error={error} />
        {alerts && alerts.length === 0 && <p className="ad-muted ad-small">{t('No alerts.')}</p>}
        <ul className="ad-timeline">
          {(alerts ?? []).map(a => (
            <li key={a.id} className={a.read_at ? 'ad-muted' : ''}>
              <span className={`ad-pill ${a.severity === 'critical' ? 'ad-pill-bad' : a.severity === 'warning' ? 'ad-pill-warn' : 'ad-pill-muted'}`}>{t(a.severity)}</span>
              <span className="ad-grow">{a.title}<span className="ad-block ad-small ad-muted">{formatDate(a.created_at)}</span></span>
              {!a.read_at && <button className="ad-link" onClick={() => read(a)}>{t('Mark as read')}</button>}
            </li>
          ))}
        </ul>
      </section>
      <section className="ad-card ad-stack-sm">
        <h3>{t('Daily reports')}</h3>
        {reports.length === 0 && <p className="ad-muted ad-small">{t('The daily check has not run yet for this account.')}</p>}
        <ul className="ad-timeline">
          {reports.map(r => (
            <li key={r.id}>
              <span className={`ad-pill ${r.status === 'ok' ? 'ad-pill-ok' : r.status === 'warning' ? 'ad-pill-warn' : 'ad-pill-bad'}`}>{t(r.status)}</span>
              <span className="ad-grow">{String(r.date).slice(0, 10)}<span className="ad-block ad-small ad-muted">{String(r.report?.summary ?? '')}</span></span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

const NOTIFY_LABEL: Record<string, [string, string]> = {
  daily_report: ['Daily report', 'A summary of yesterday for each ad account.'],
  approval_needed: ['Approval needed', 'The agent prepared a change that waits for your decision.'],
  token_invalid: ['Connection expired', 'Meta access stopped working and needs reconnecting.'],
  data_unreliable: ['Data problem', 'Meta or CRM data is late or incomplete, so numbers may be off.'],
  kill_switch: ['Emergency stop', 'Automatic changes were stopped or started again.'],
}

function NotificationsPanel() {
  const [prefs, setPrefs] = React.useState<NotificationPrefs | null>(null)
  const [error, setError] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => { adsApi.notifications().then(setPrefs).catch(e => setError(errorText(e))) }, [])
  const toggle = async (type: string, channel: 'in_app' | 'email', value: boolean) => {
    if (!prefs) return
    const before = prefs
    setPrefs({ ...prefs, types: { ...prefs.types, [type]: { ...prefs.types[type], [channel]: value } } })
    setBusy(true)
    setError('')
    try { const saved = await adsApi.saveNotifications({ [type]: { ...prefs.types[type], [channel]: value } }); setPrefs(p => ({ ...(p ?? before), types: saved.types })) }
    catch (e) { setPrefs(before); setError(errorText(e)) } finally { setBusy(false) }
  }
  const channels = (prefs?.available?.channels ?? ['in_app', 'email']) as ('in_app' | 'email')[]
  return (
    <section className="ad-card ad-stack-sm">
      <h3>{t('Notifications')}</h3>
      <p className="ad-muted ad-small">{t('Choose what you hear about and where. This applies to you only, not the whole team.')}</p>
      <ErrorNote error={error} />
      {!prefs && !error && <p className="ad-muted">{t('Loading…')}</p>}
      {prefs && (
        <div className="ad-table-wrap">
          <table className="ad-table ad-notify">
            <thead><tr><th>{t('Notification')}</th>{channels.map(c => <th key={c} className="ad-center">{t(c === 'in_app' ? 'In the app' : 'Email')}</th>)}</tr></thead>
            <tbody>
              {Object.keys(prefs.types).map(type => (
                <tr key={type}>
                  <td><b>{t(NOTIFY_LABEL[type]?.[0] ?? type)}</b>{NOTIFY_LABEL[type] && <span className="ad-block ad-muted ad-small ad-wrap-text">{t(NOTIFY_LABEL[type][1])}</span>}</td>
                  {channels.map(c => (
                    <td key={c} className="ad-center">
                      <button type="button" role="switch" className="ad-switch" aria-checked={!!prefs.types[type]?.[c]} disabled={busy}
                        aria-label={`${t(NOTIFY_LABEL[type]?.[0] ?? type)} · ${t(c === 'in_app' ? 'In the app' : 'Email')}`}
                        onClick={() => void toggle(type, c, !prefs.types[type]?.[c])} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="ad-muted ad-small">{t('Turning off the daily report only stops showing and emailing it to you. It is still saved.')}</p>
    </section>
  )
}

const ROLES: AdsRole[] = ['admin', 'manager', 'analyst', 'viewer']
const ROLE_LABEL: Record<AdsRole, [string, string]> = {
  admin: ['Ads admin', 'Everything, including rules, the emergency stop, connections and roles.'],
  manager: ['Campaign manager', 'Runs campaigns: chat, make changes and approve proposals.'],
  analyst: ['Analyst', 'Sees the numbers and chats with the agent. Cannot change anything.'],
  viewer: ['Viewer', 'Sees the numbers only.'],
}

function RolesPanel() {
  const [info, setInfo] = React.useState<RolesInfo | null>(null)
  const [error, setError] = React.useState('')
  const [busy, setBusy] = React.useState<string | null>(null)
  const load = React.useCallback(() => adsApi.roles().then(setInfo).catch(e => setError(errorText(e))), [])
  React.useEffect(() => { void load() }, [load])
  const canEdit = info?.my_role === 'admin'
  const change = async (uid: string, role: AdsRole | null) => {
    setBusy(uid)
    setError('')
    try { await adsApi.setRole(uid, role); showToast.success(t('Role saved.')); await load() } catch (e) { setError(errorText(e)) } finally { setBusy(null) }
  }
  return (
    <section className="ad-card ad-stack-sm">
      <h3>{t('Team and roles')}</h3>
      <p className="ad-muted ad-small">{t('Who on your team can see and change Meta Ads.')}</p>
      <ErrorNote error={error} />
      {!info && !error && <p className="ad-muted">{t('Loading…')}</p>}
      {info && (
        <>
          {!info.roles_enabled && <p className="ad-note">{t('No roles are set yet, so everyone in the workspace has full access. The first person to set roles stays an admin.')}</p>}
          <p className="ad-small">{t('Your role')}: <b>{t(ROLE_LABEL[info.my_role]?.[0] ?? info.my_role)}</b></p>
          <ul className="ad-role-list">
            {info.members.map(m => (
              <li key={m.firebase_uid}>
                <div><b>{m.name || m.email || m.firebase_uid}</b>{m.email && m.name && <span className="ad-block ad-muted ad-small">{m.email}</span>}</div>
                <label className="ad-field ad-field-inline">
                  <span className="ad-sr-only">{t('Role')}</span>
                  <select value={m.assigned && m.ads_role ? m.ads_role : ''} disabled={!canEdit || busy === m.firebase_uid}
                    onChange={e => void change(m.firebase_uid, (e.target.value || null) as AdsRole | null)}>
                    <option value="">{info.roles_enabled ? t('No access') : t('Full access (no roles yet)')}</option>
                    {ROLES.map(r => <option key={r} value={r}>{t(ROLE_LABEL[r][0])}</option>)}
                  </select>
                </label>
              </li>
            ))}
          </ul>
          {!canEdit && <p className="ad-muted ad-small">{t('Only an admin can change roles.')}</p>}
          <ul className="ad-kv">
            {ROLES.map(r => <li key={r}><span>{t(ROLE_LABEL[r][0])}</span><b className="ad-wrap-text">{t(ROLE_LABEL[r][1])}</b></li>)}
          </ul>
        </>
      )}
    </section>
  )
}
