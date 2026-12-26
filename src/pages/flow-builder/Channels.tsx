import { formatDisplayMessage, translateText, useUILanguage } from '../../i18n/display';
import { useEffect, useState } from 'react'
import { useSelector } from 'react-redux'
import type { RootState } from '../../store'
import { notifyUnifiedAIStatusChanged } from '../../backend/aiStatusStore'
import { api, isChannelLinked, type Channel, type MetaPage } from './api'
import { metaConnectWindow, type MetaConfig } from './metaSdk'

export type MetaChannel = 'messenger' | 'instagram' | 'whatsapp'

const CARDS: { id: MetaChannel; title: string; icon: string; text: string; button: string }[] = [
  { id: 'messenger', title: 'Facebook Messenger', icon: 'm', text: 'Reply to messages sent to your Facebook Page.', button: 'Connect Facebook' },
  { id: 'instagram', title: 'Instagram', icon: 'ig', text: 'Reply to Instagram DMs. The account must be a professional account linked to a Facebook Page.', button: 'Connect Instagram' },
  { id: 'whatsapp', title: 'WhatsApp', icon: 'wa', text: 'Reply on your WhatsApp Business number.', button: 'Connect WhatsApp' },
]

const EMPTY_MANUAL = { external_id: '', access_token: '', app_secret: '' }

/**
 * One click per channel, like ManyChat: Meta's popup → (pick a Page) → done.
 * These are the same channels the AI replies on; live flows answer first, the AI answers the rest.
 */
/** The real channel connections (Meta popup, page picker, WhatsApp manual, disconnect). Used by Channels and Settings › Integrations. */
// Its own button, apart from Disconnect: the channel stays connected.
const DELETE_DATA_PROMPT = 'Delete every conversation, message, file and contact from {{0}}? The channel stays connected. This cannot be undone.'

export function useMetaChannels() {
  const tenantId = useSelector((s: RootState) => s.auth.tenant?.id ?? '')
  const uid = useSelector((s: RootState) => s.auth.user?.id ?? '')
  const scopeKey = `${tenantId}:${uid}`
  const [channels, setChannels] = useState<Channel[] | null>(null)
  const [config, setConfig] = useState<MetaConfig | null>(null)
  const [picking, setPicking] = useState<{ channel: 'messenger' | 'instagram'; pages: MetaPage[] } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [manual, setManual] = useState<typeof EMPTY_MANUAL | null>(null)

  useEffect(() => {
    let active = true
    setChannels(null)
    setError(null)
    setPicking(null)
    setManual(null)
    api.channels().then(list => { if (active) setChannels(list) }).catch(e => { if (active) { setChannels([]); setError(e.message) } })
    api.metaConfig().then(cfg => { if (active) setConfig(cfg) }).catch(e => { if (active) setError(e.message) })
    return () => { active = false }
  }, [scopeKey])

  const refreshChannels = () =>
    api.channels().then(list => {
      setChannels(list)
      notifyUnifiedAIStatusChanged(true)
      return list
    })

  const update = (c?: Channel) => {
    if (!c) {
      refreshChannels().catch(e => setError(e.message))
      return
    }
    setChannels(list => {
      if (!list || list.length === 0) return [c]
      return list.some(x => x.channel === c.channel)
        ? list.map(x => (x.channel === c.channel ? c : x))
        : [...list, c]
    })
    notifyUnifiedAIStatusChanged(true)
    api.channels().then(setChannels).catch(() => {})
  }
  const run = async (key: string, task: () => Promise<void>) => {
    setBusy(key); setError(null)
    try { await task() } catch (e) { setError((e as Error).message) }
    setBusy(null)
  }

  const connect = (channel: MetaChannel, viaPage = false) => run(channel, async () => {
    if (viaPage ? !config?.instagram_page : !config?.channels[channel]) throw new Error('This channel is not available yet. Please contact your provider.')
    const popup = window.open('about:blank', 'meta-connect', 'width=640,height=760')
    if (!popup) throw new Error('Your browser blocked the Facebook window. Allow popups, then try again.')
    let claim: string
    try {
      claim = await metaConnectWindow(popup, await api.metaLoginUrl(channel, viaPage ? 'page' : 'default'))
    } catch (e) {
      popup.close()
      throw e
    }
    const result = await api.metaClaim(claim)
    if (result.channel) { update(result.channel); return }
    if (channel === 'whatsapp') {
      const latest = await refreshChannels().catch(() => [] as Channel[])
      const wa = latest.find(x => x.channel === 'whatsapp')
      if (!wa || !isChannelLinked(wa)) {
        throw new Error('Meta finished without a WhatsApp Business number. Complete number selection in Meta or use manual WhatsApp setup.')
      }
      return
    }
    const all = result.pages ?? []
    const pages = channel === 'instagram' ? all.filter(p => p.instagram) : all
    // The person already chose these Pages in Meta's window, so connect every one of them.
    // The picker only shows up to explain why nothing could be connected.
    if (pages.length === 0) { setPicking({ channel, pages }); return }
    update(await api.metaConnectPages(channel, pages.map(p => p.id)))
    setPicking(null)
  })

  const disconnectPage = (c: Channel, pageId: string, name: string) => {
    if (!confirm(formatDisplayMessage('Disconnect {{0}}? Automations and the AI will stop replying there.', name))) return
    run(pageId, async () => update(await api.disconnectPage(c.channel, pageId)))
  }

  const connectManual = (e: React.FormEvent) => {
    e.preventDefault()
    if (!manual) return
    run('whatsapp', async () => {
      update(await api.whatsappManual(manual))
      setManual(null)
    })
  }

  const pick = (page: MetaPage) => picking && run(page.id, async () => {
    update(await api.metaConnect(picking.channel, page.id))
    setPicking(null)
  })

  const disconnect = (c: Channel, title: string) => {
    const name = c.name ?? translateText(title)
    if (!confirm(formatDisplayMessage('Disconnect {{0}}? Automations and the AI will stop replying there.', name))) return
    run(c.channel, async () => update(await api.disconnect(c.channel)))
  }

  const [deleted, setDeleted] = useState<string | null>(null)
  const deleteData = (c: Channel, title: string) => {
    const name = c.name ?? translateText(title)
    if (!confirm(formatDisplayMessage(DELETE_DATA_PROMPT, name))) return
    setDeleted(null)
    run(`delete:${c.channel}`, async () => { await api.deleteChannelData(c.channel); setDeleted(c.channel) })
  }

  return { channels, config, picking, setPicking, busy, error, manual, setManual, connect, connectManual, pick, disconnect, disconnectPage, deleteData, deleted }
}

export function Channels({ onBusyChange }: { onBusyChange?: (busy: boolean) => void } = {}) {
  useUILanguage()
  const { channels, config, picking, busy, error, manual, setManual, connect, connectManual, disconnect, disconnectPage, deleteData, deleted } = useMetaChannels()
  useEffect(() => { onBusyChange?.(busy !== null) }, [busy, onBusyChange])
  return (
    <main className="fb-list-page">
      <h1>{translateText("Channels")}</h1>
      {error && <p className="fb-error" role="alert">{error}</p>}

      {CARDS.map(card => {
        const c = channels?.find(x => x.channel === card.id)
        const connected = Boolean(c && isChannelLinked(c))
        return (
          <section key={card.id} className="fb-channel" aria-labelledby={`ch-${card.id}`}>
            <div className="fb-channel-head">
              <span className="fb-channel-icon" aria-hidden="true">{card.icon}</span>
              <div>
                <h2 id={`ch-${card.id}`}>{translateText(card.title)}</h2>
                <p className="fb-muted">{translateText(card.text)}</p>
              </div>
              {connected
                ? <button type="button" className="fb-btn fb-btn-ghost" onClick={() => disconnect(c!, card.title)} disabled={busy !== null}>{busy === card.id ? translateText("Disconnecting…") : translateText("Disconnect")}</button>
                : <button type="button" className="fb-btn fb-btn-primary" onClick={() => connect(card.id)} disabled={busy !== null || channels === null}>{translateText(busy === card.id ? "Opening Meta…" : card.button)}</button>}
              {connected && (
                <button type="button" className="fb-btn fb-btn-ghost" onClick={() => deleteData(c!, card.title)} disabled={busy !== null}>{busy === `delete:${card.id}` ? translateText("Deleting…") : translateText("Delete data")}</button>
              )}
              {!connected && card.id === 'instagram' && config?.instagram_page && (
                <button type="button" className="fb-btn fb-btn-soft" onClick={() => connect('instagram', true)} disabled={busy !== null || channels === null}>{translateText("Connect through a Facebook Page")}</button>
              )}
            </div>

            {card.id === 'whatsapp' && !connected && !manual && (
              <button type="button" className="fb-btn fb-btn-ghost fb-self-start" onClick={() => setManual(EMPTY_MANUAL)}>{translateText("Use my own Meta app instead")}</button>
            )}

            {card.id === 'whatsapp' && !connected && manual && (
              <form className="fb-channel-block fb-manual" onSubmit={connectManual}>
                <h3>{translateText("Connect with your own Meta app")}</h3>
                <p className="fb-muted">{translateText("First add this webhook to your app in Meta, and subscribe to the messages field.")}</p>
                <label className="fb-field">{translateText("Callback URL")}<input readOnly value={config?.webhook_url ?? ''} /></label>
                <label className="fb-field">{translateText("Verify token")}<input readOnly value={config?.verify_token ?? ''} /></label>
                <label className="fb-field">{translateText("Phone number ID")}<input required inputMode="numeric" value={manual.external_id} onChange={e => setManual({ ...manual, external_id: e.target.value })} /></label>
                <label className="fb-field">{translateText("Permanent access token")}<input required type="password" autoComplete="off" value={manual.access_token} onChange={e => setManual({ ...manual, access_token: e.target.value })} /></label>
                <label className="fb-field">{translateText("App Secret")}<input required type="password" autoComplete="off" value={manual.app_secret} onChange={e => setManual({ ...manual, app_secret: e.target.value })} /></label>
                <div className="fb-create">
                  <button type="submit" className="fb-btn fb-btn-primary" disabled={busy !== null}>{busy === 'whatsapp' ? translateText("Connecting…") : translateText("Connect")}</button>
                  <button type="button" className="fb-btn fb-btn-ghost" onClick={() => setManual(null)}>{translateText("Cancel")}</button>
                </div>
              </form>
            )}

            {deleted === card.id && <p className="fb-muted" role="status">{translateText("Deleting this channel's data. It can take a few minutes.")}</p>}

            {connected && (
              <ul className="fb-page-list">
                {(c!.pages?.length ? c!.pages : [{ id: c!.external_id ?? '', external_id: c!.external_id ?? '', name: c!.name }]).map(page => (
                  <li key={page.id} className="fb-page-row">
                    <span className="fb-page-avatar" aria-hidden="true">{(page.name ?? card.title)[0]}</span>
                    <span dir="auto">{page.name ?? page.external_id}</span>
                    <span className="fb-badge badge-live">{translateText("CONNECTED")}</span>
                    {card.id !== 'whatsapp' && (c!.pages?.length ?? 0) > 1 && (
                      <button type="button" className="fb-btn fb-btn-ghost" onClick={() => disconnectPage(c!, page.id, page.name ?? page.external_id)} disabled={busy !== null}>{busy === page.id ? translateText("Disconnecting…") : translateText("Disconnect")}</button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {connected && card.id !== 'whatsapp' && (
              <button type="button" className="fb-btn fb-btn-soft fb-self-start" onClick={() => connect(card.id)} disabled={busy !== null}>{translateText(card.id === 'instagram' ? "Add another account" : "Add another page")}</button>
            )}

            {picking?.channel === card.id && (
              <div className="fb-channel-block">
                <h3>{card.id === 'instagram' ? translateText("Choose an Instagram account") : translateText("Choose a page")}</h3>
                {picking.pages.length === 0 && (
                  <p className="fb-muted">
                    {card.id === 'instagram'
                      ? translateText("No Instagram account found. Link a professional Instagram account to your Facebook Page, then allow it in the Meta window.")
                      : translateText("No pages found. You need to manage the page, and allow it in the Meta window.")}
                  </p>
                )}
              </div>
            )}
          </section>
        )
      })}
    </main>
  )
}
