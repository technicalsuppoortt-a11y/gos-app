import React from 'react'
import { AlertTriangle, CheckCircle2, Link2, Plus, RefreshCw } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { showToast } from '../../utils/toast'
import { adsApi, connectWithMeta, type AvailableAccount, type Business, type Connection } from './api'
import { errorText } from './shared'

export function ConnectPanel({ onLinked }: { onLinked: () => void }) {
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
