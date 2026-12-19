import React from 'react'
import { AlertTriangle, Bot, CheckCircle2, CircleSlash, Clock, FileText, Film, Hourglass, Image as ImageIcon, LoaderCircle, PauseCircle, Pencil, Play, RefreshCw, Video, XCircle, type LucideIcon } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { showToast } from '../../utils/toast'
import { FacebookMark, InstagramMark } from '../ads/art'
import { Modal, errorText, formatNumber, formatPercent, locale } from '../ads/shared'
import { useContent } from './context'
import { fromZone, inZone } from './logic'
import type { Account, Evidence, Format, Media, Metric, MetricKey, Platform, Post, PostStatus } from './types'

/** Translates the sentence first, then puts the values in, so values are never translated. */
export const fill = (text: string, ...values: (string | number)[]) => t(text).replace(/\{(\d)\}/g, (_, i: string) => String(values[Number(i)]))

export const PLATFORM_NAME: Record<Platform, string> = { facebook: 'Facebook', instagram: 'Instagram' }
export function PlatformMark({ platform, size = 20 }: { platform: Platform; size?: number }) {
  return <span className="cn-mark" role="img" aria-label={t(PLATFORM_NAME[platform])}>{platform === 'facebook' ? <FacebookMark size={size} /> : <InstagramMark size={size} />}</span>
}

/** Initials in a circle. The server has no profile photos yet. */
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  return <span className="cn-face" style={{ width: size, height: size, fontSize: Math.round(size * .36) }} aria-hidden="true">{name.split(/\s+/).slice(0, 2).map(w => [...w][0]).join('')}</span>
}
/** Each platform once, even when a post goes to two accounts on it. */
export function PostMarks({ post, size }: { post: Post; size: number }) {
  const { accountOf } = useContent()
  return <>{[...new Set(post.targets.flatMap(x => accountOf(x.account_id)?.platform ?? []))].map(p => <PlatformMark key={p} platform={p} size={size} />)}</>
}

export const FORMATS: { value: Format; label: string; icon: LucideIcon }[] = [
  { value: 'image', label: 'Photo', icon: ImageIcon }, { value: 'reel', label: 'Reel', icon: Film },
  { value: 'video', label: 'Video', icon: Video }, { value: 'text', label: 'Text post', icon: FileText },
]
export const STATUS: Record<PostStatus, { label: string; icon: LucideIcon; tone: string }> = {
  draft: { label: 'Draft', icon: Pencil, tone: 'muted' },
  needs_approval: { label: 'Waiting for your approval', icon: Hourglass, tone: 'warn' },
  scheduled: { label: 'Scheduled', icon: Clock, tone: 'brand' },
  on_hold: { label: 'On hold', icon: PauseCircle, tone: 'warn' },
  publishing: { label: 'Publishing…', icon: LoaderCircle, tone: 'brand' },
  published: { label: 'Published', icon: CheckCircle2, tone: 'ok' },
  partial: { label: 'Partly published', icon: AlertTriangle, tone: 'warn' },
  failed: { label: 'Publishing failed', icon: XCircle, tone: 'bad' },
}
export function StatusTag({ status }: { status: PostStatus }) {
  const s = STATUS[status]
  return <span className={`ad-pill ad-pill-${s.tone} cn-status`}><s.icon size={13} aria-hidden="true" className={status === 'publishing' ? 'ad-spin' : ''} />{t(s.label)}</span>
}
export const AgentBadge = () => <span className="ad-pill ad-pill-brand cn-status"><Bot size={13} aria-hidden="true" />{t('From the agent')}</span>

export function Cover({ post, media, className = '' }: { post?: Pick<Post, 'media' | 'caption'>; media?: Media; className?: string }) {
  const m = media ?? post?.media[0]
  const src = m ? m.poster ?? (m.kind === 'image' ? m.url : '') : ''
  return (
    <span className={`cn-cover ${className} ${m ? '' : 'is-text'}`}>
      {src ? <img src={src} alt="" loading="lazy" draggable={false} /> : m?.url ? <video src={m.url} muted preload="metadata" /> : <span dir="auto">{post?.caption || <ImageIcon size={22} aria-hidden="true" />}</span>}
      {m?.kind === 'video' && <i className="cn-play" aria-hidden="true"><Play size={14} fill="currentColor" /></i>}
      {m?.duration !== undefined && <bdi className="cn-duration">{Math.floor(m.duration / 60)}:{String(m.duration % 60).padStart(2, '0')}</bdi>}
    </span>
  )
}

/** Every suggestion shows why it was made and the data behind it. */
export function Reason({ text, evidence, period }: { text: string; evidence?: Evidence[]; period?: string }) {
  return (
    <div className="cn-reason">
      <p><b>{t('Reason')}:</b> <bdi>{text}</bdi></p>
      {!!evidence?.length && (
        <details className="ad-details">
          <summary>{t('Data used')}</summary>
          <ul className="ad-kv">{evidence.map(e => <li key={e.label}><span><bdi>{e.label}</bdi></span><b><bdi>{e.value}</bdi></b></li>)}</ul>
          {period && <small className="ad-muted">{t('Period')}: <bdi>{period}</bdi></small>}
        </details>
      )}
    </div>
  )
}

/* ---- dates, always in the workspace time zone ---- */
export const showTime = (iso: string, timeZone: string) => new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', timeZone })
export const showDate = (iso: string, timeZone: string, weekday = false) => new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(weekday ? { weekday: 'long' as const } : {}), timeZone })
export const showDay = (date: string, options: Intl.DateTimeFormatOptions) => new Date(`${date}T12:00:00Z`).toLocaleDateString(locale(), { ...options, timeZone: 'UTC' })

export function DateTimeFields({ value, timeZone, onChange }: { value: string | null; timeZone: string; onChange: (iso: string) => void }) {
  const z = inZone(value ?? new Date(), timeZone)
  const time = `${String(z.hour).padStart(2, '0')}:${String(z.minute).padStart(2, '0')}`
  const set = (date: string, clock: string) => {
    if (!date || !clock) return
    const [h, m] = clock.split(':').map(Number)
    onChange(fromZone(date, h, m, timeZone))
  }
  return (
    <div className="cn-when">
      <label className="ad-field"><span>{t('Date')}</span><input type="date" value={value ? z.date : ''} min={inZone(new Date(), timeZone).date} onChange={e => set(e.target.value, value ? time : '18:00')} /></label>
      <label className="ad-field"><span>{t('Time')}</span><input type="time" value={value ? time : ''} onChange={e => set(z.date, e.target.value)} /></label>
      <small className="ad-muted">{t('Workspace time zone')}: <bdi>{timeZone}</bdi></small>
    </div>
  )
}

/* ---- numbers: a missing one says why, it never becomes zero ---- */
const MISSING: Record<NonNullable<Metric['reason']>, string> = { unsupported: 'The platform does not provide this number', no_permission: 'Missing permission', not_ready: 'Not ready on the platform yet', no_posts: 'No published posts in this period.' }
export const metricText = (m: Metric, key?: MetricKey) => (m.value === null ? t('Not available') : key === 'engagement_rate' ? formatPercent(m.value) : formatNumber(m.value))
export const missingText = (m: Metric) => (m.value === null ? t(MISSING[m.reason ?? 'not_ready']) : '')

/* ---- loading, errors and confirmation ---- */
export function useLoad<T>(load: () => Promise<T>, deps: React.DependencyList = []) {
  const [data, setData] = React.useState<T | null>(null)
  const [error, setError] = React.useState('')
  const [turn, setTurn] = React.useState(0)
  React.useEffect(() => {
    let live = true
    setError('')
    load().then(r => { if (live) setData(r) }).catch(e => { if (live) setError(errorText(e)) })
    return () => { live = false }
  }, [...deps, turn]) // eslint-disable-line react-hooks/exhaustive-deps
  const reload = React.useCallback(() => setTurn(n => n + 1), [])
  return { data, setData, error, reload }
}

export function Loading({ rows = 3 }: { rows?: number }) {
  return <div className="cn-skeleton" role="status" aria-label={t('Loading…')}>{Array.from({ length: rows }, (_, i) => <span key={i} />)}</div>
}
export function LoadError({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div className="ad-card ad-empty" role="alert">
      <CircleSlash size={28} aria-hidden="true" /><b>{t('This part could not be loaded')}</b><p className="ad-muted ad-small">{t(error)}</p>
      <button type="button" className="ad-btn" onClick={onRetry}><RefreshCw size={16} />{t('Try again')}</button>
    </div>
  )
}
/** Runs one action and says so when it fails. Resolves to whether it worked. */
export function useAction() {
  const [busy, setBusy] = React.useState(false)
  const run = async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true)
    try { await work(); if (done) showToast.success(t(done)); return true } catch (e) { showToast.error(t(errorText(e))); return false } finally { setBusy(false) }
  }
  return { busy, run }
}

export function Confirm({ title, children, action, danger, disabled, onConfirm, onClose }: { title: string; children: React.ReactNode; action: string; danger?: boolean; disabled?: boolean; onConfirm: () => Promise<unknown>; onClose: () => void }) {
  const { busy, run } = useAction()
  return (
    <Modal title={title} onClose={onClose}>
      {children}
      <div className="ad-row ad-end-row ad-wrap">
        <button type="button" className="ad-btn" onClick={onClose}>{t('Cancel')}</button>
        <button type="button" className={`ad-btn ${danger ? 'ad-btn-danger' : 'ad-btn-primary'}`} disabled={busy || disabled} onClick={() => void run(onConfirm).then(ok => { if (ok) onClose() })}>{t(action)}</button>
      </div>
    </Modal>
  )
}

export function AccountSelect({ accounts, value, onChange }: { accounts: Account[]; value: string; onChange: (id: string) => void }) {
  return (
    <label className="ad-select">
      <select aria-label={t('Choose an account')} value={value} onChange={e => onChange(e.target.value)}>
        <option value="">{t('All accounts')}</option>
        {accounts.map(a => <option key={a.id} value={a.id}>{a.name} · {t(PLATFORM_NAME[a.platform])}</option>)}
      </select>
    </label>
  )
}
