import React from 'react'
import { BarChart3, Check, CheckCircle2, CircleAlert, MessageCircle, Minus, Plug, Plus, RefreshCw, Reply, Send, Settings2, Sparkles, Unplug, XCircle, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { translateText as t } from '../../i18n/display'
import { Modal } from '../ads/shared'
import { TikTokLogo } from '../ads/art'
import { contentApi } from './api'
import { useContent } from './context'
import { Avatar, Confirm, FORMATS, PLATFORM_NAME, PlatformMark, fill, useAction } from './ui'
import type { Account, Capability, Connection, Platform } from './types'

const CAPABILITIES: { key: Capability; label: string; icon: LucideIcon }[] = [
  { key: 'publish', label: 'Publishing and scheduling', icon: Send },
  { key: 'comments', label: 'Comments', icon: MessageCircle },
  { key: 'private_replies', label: 'Private replies to comments', icon: Reply },
  { key: 'messages', label: 'Messages', icon: Sparkles },
  { key: 'analytics', label: 'Performance reports', icon: BarChart3 },
]
const CONNECTION: Record<Connection, { label: string; tone: string; help?: string }> = {
  connected: { label: 'Connected', tone: 'ok' },
  expired: { label: 'Connection expired', tone: 'bad', help: 'Nothing is published from this account until you reconnect it.' },
  missing_permission: { label: 'Missing permission', tone: 'warn', help: 'Some features are off until you grant the missing permissions.' },
}
const LATER = [
  { name: 'TikTok', mark: <TikTokLogo size={36} /> },
  { name: 'LinkedIn', mark: <b className="cn-letter" style={{ background: '#0A66C2' }}>in</b> },
  { name: 'YouTube', mark: <b className="cn-letter" style={{ background: '#FF0000' }}>▶</b> },
  { name: 'Pinterest', mark: <b className="cn-letter" style={{ background: '#E60023' }}>P</b> },
]
const LINK = '/dashboard/settings/integrations'

export function AccountsTab() {
  const { accounts, posts, reloadAccounts } = useContent()
  const [open, setOpen] = React.useState<Platform | null>(null)
  const [leaving, setLeaving] = React.useState<Account | null>(null)
  const planned = leaving ? posts.filter(p => p.stage === 'scheduled' && p.targets.some(x => x.account_id === leaving.id)).length : 0
  return (
    <div className="cn-with-side">
      <section className="ad-card ad-stack-sm cn-main">
        <div><h2 className="ad-h-icon"><Plug size={24} aria-hidden="true" />{t('Linked accounts')}</h2><p className="ad-muted cn-sub">{t(accounts.length ? 'Open a platform to see what each account can do right now.' : 'Link your Facebook Page or Instagram account to publish from here.')}</p></div>
        <div className="cn-platforms">
          {(Object.keys(PLATFORM_NAME) as Platform[]).map(p => <PlatformCard key={p} platform={p} accounts={accounts.filter(a => a.platform === p)} onOpen={() => setOpen(p)} />)}
          {LATER.map(p => <div key={p.name} className="cn-platform is-later" aria-disabled="true"><span className="cn-platform-top"><span aria-hidden="true" className="cn-mark">{p.mark}</span><b>{p.name}</b></span><span className="ad-pill ad-pill-muted">{t('Coming soon')}</span></div>)}
        </div>
        <Link className="cn-link-more" to={LINK}><b><Plus size={22} aria-hidden="true" />{t('Link an account')}</b><span>{t('Facebook')} · {t('Instagram')}</span></Link>
      </section>
      <Health accounts={accounts} />
      {open && !leaving && (
        <Modal title={PLATFORM_NAME[open]} onClose={() => setOpen(null)} wide>
          <div className="cn-accounts">{accounts.filter(a => a.platform === open).map(a => <AccountCard key={a.id} account={a} onDisconnect={() => setLeaving(a)} />)}</div>
        </Modal>
      )}
      {leaving && (
        <Confirm title="Disconnect this account?" action="Disconnect" danger onClose={() => setLeaving(null)} onConfirm={() => contentApi.disconnect(leaving.id).then(() => { setOpen(null); reloadAccounts() })}>
          <p><b><bdi>{leaving.name}</bdi></b> · {t(PLATFORM_NAME[leaving.platform])}</p>
          <p className="ad-muted">{t('Published posts stay on the platform. You can link the account again at any time.')}</p>
          {planned > 0 && <p className="ad-note ad-note-warn">{fill('Scheduled posts that will not be published from this account: {0}', planned)}</p>}
        </Confirm>
      )}
    </div>
  )
}

function PlatformCard({ platform, accounts, onOpen }: { platform: Platform; accounts: Account[]; onOpen: () => void }) {
  const states = (Object.keys(CONNECTION) as Connection[]).map(c => ({ ...CONNECTION[c], count: accounts.filter(a => a.connection === c).length })).filter(s => s.count)
  const top = <span className="cn-platform-top"><PlatformMark platform={platform} size={40} /><b>{t(PLATFORM_NAME[platform])}</b>{accounts.length > 0 && <Settings2 size={18} aria-hidden="true" />}</span>
  if (!accounts.length) return <Link className="cn-platform" to={LINK}>{top}<span className="ad-muted">{t('No accounts linked yet')}</span><span className="ad-btn ad-btn-sm"><Plug size={15} />{t('Link an account')}</span></Link>
  return (
    <button type="button" className={`cn-platform is-${states[states.length - 1].tone}`} onClick={onOpen} aria-haspopup="dialog">
      {top}
      <span className="cn-platform-states">{states.map(s => <span key={s.label} className={`ad-pill ad-pill-${s.tone}`}>{t(s.label)}{accounts.length > 1 && ` · ${s.count}`}</span>)}</span>
      <span className="cn-platform-who"><span className="cn-faces">{accounts.slice(0, 4).map(a => <Avatar key={a.id} name={a.name} size={32} />)}</span><small>{fill('Accounts: {0}', accounts.length)}</small></span>
    </button>
  )
}

/** Adds up what the linked accounts can really do: green only when every one of them can. */
function Health({ accounts }: { accounts: Account[] }) {
  const ready = accounts.filter(a => a.connection === 'connected').length
  const all = accounts.length > 0 && ready === accounts.length
  return (
    <aside className="ad-card ad-stack-sm cn-side cn-health">
      <div className={`cn-health-top ${all ? 'is-ok' : 'is-warn'}`}>
        <div className="ad-grow"><h3>{t('Connection status')}</h3><p>{accounts.length ? fill('{0} of {1} working fully', ready, accounts.length) : t('No accounts linked yet')}</p></div>
        {all ? <CheckCircle2 size={34} aria-hidden="true" /> : <CircleAlert size={34} aria-hidden="true" />}
      </div>
      <ul>
        {CAPABILITIES.map(c => {
          const off = accounts.filter(a => a.capabilities[c.key] !== 'yes')
          const on = accounts.length - off.length
          const Icon = !on ? XCircle : off.length ? CircleAlert : CheckCircle2
          return (
            <li key={c.key}>
              <c.icon size={19} aria-hidden="true" />
              <span className="ad-grow"><b>{t(c.label)}</b>{off.length > 0 && <small>{t('Off for')}: {off.map(a => <span key={a.id} title={a.name}><PlatformMark platform={a.platform} size={14} /> <bdi>{a.name}</bdi></span>)}</small>}</span>
              <em className={!on ? 'is-bad' : off.length ? 'is-warn' : 'is-ok'}><bdi dir="ltr">{on}/{accounts.length}</bdi><Icon size={20} aria-hidden="true" /></em>
            </li>
          )
        })}
      </ul>
    </aside>
  )
}

function AccountCard({ account: a, onDisconnect }: { account: Account; onDisconnect: () => void }) {
  const { reloadAccounts } = useContent()
  const { busy, run } = useAction()
  const state = CONNECTION[a.connection]
  return (
    <article className={`ad-card cn-account is-${state.tone}`}>
      <div className="ad-row">
        <Avatar name={a.name} size={42} />
        <div className="ad-grow"><b className="cn-name"><bdi>{a.name}</bdi></b><small className="ad-muted"><bdi>{a.handle}</bdi></small></div>
        <span className={`ad-pill ad-pill-${state.tone}`}>{t(state.label)}</span>
      </div>
      <ul className="cn-can">
        {CAPABILITIES.map(c => {
          const s = a.capabilities[c.key]
          return (
            <li key={c.key} className={`is-${s}`}>
              <c.icon size={16} aria-hidden="true" /><span>{t(c.label)}</span>
              <em>{s === 'yes' ? <Check size={16} aria-hidden="true" /> : s === 'no_permission' ? <CircleAlert size={15} aria-hidden="true" /> : <Minus size={15} aria-hidden="true" />}{t(s === 'yes' ? 'Available' : s === 'no_permission' ? (a.connection === 'expired' ? 'Off until you reconnect' : 'Needs permission') : 'Not supported')}</em>
            </li>
          )
        })}
      </ul>
      <p className="ad-muted ad-small cn-formats">{t('Publishes')}: {FORMATS.filter(f => a.formats.includes(f.value)).map(f => t(f.label)).join(' · ')}</p>
      {state.help && <p className={`ad-note ad-note-${state.tone}`}>{t(state.help)}</p>}
      <div className="ad-row ad-row-between cn-foot">
        {a.connection === 'connected' ? <span /> : (
          <button type="button" className="ad-btn ad-btn-primary" disabled={busy} onClick={() => void run(() => contentApi.reconnect(a.id).then(reloadAccounts), 'The account is connected again.')}>
            <RefreshCw size={16} className={busy ? 'ad-spin' : ''} />{t('Reconnect')}
          </button>
        )}
        <button type="button" className="ad-btn ad-btn-quiet" onClick={onDisconnect}><Unplug size={16} />{t('Disconnect')}</button>
      </div>
    </article>
  )
}
