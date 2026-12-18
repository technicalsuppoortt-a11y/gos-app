import React from 'react'
import { CalendarCheck2, CalendarDays, ChevronLeft, ChevronRight, Clock, Hourglass, Pencil, Plug } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { showToast } from '../../utils/toast'
import { formatNumber, locale, useIsMobile } from '../ads/shared'
import { contentApi } from './api'
import { addDays, addMonths, canMove, fromZone, inZone, postStatus, weekStart } from './logic'
import { useContent } from './context'
import { MoveDialog } from './PostDetails'
import { AccountSelect, Cover, PostMarks, STATUS, StatusTag, fill, showDate, showDay, showTime } from './ui'
import type { Post, PostDraft } from './types'

type View = 'day' | 'week' | 'month'

export function CalendarTab() {
  const { posts, accounts, timeZone, compose, goTo, openPost, reloadPosts } = useContent()
  const mobile = useIsMobile()
  const today = inZone(new Date(), timeZone).date
  const [view, setView] = React.useState<View>('week')
  const [focus, setFocus] = React.useState(today)
  const [account, setAccount] = React.useState('')
  const [moving, setMoving] = React.useState<{ post: Post; to: string } | null>(null)
  const dragged = React.useRef<Post | null>(null)

  const dated = posts.flatMap(p => (p.scheduled_at && (!account || p.targets.some(x => x.account_id === account)) ? [{ post: p, ...inZone(p.scheduled_at, timeZone) }] : [])).sort((a, b) => a.post.scheduled_at!.localeCompare(b.post.scheduled_at!))
  const start = weekStart(focus)
  const monthStart = addMonths(focus, 0)
  const days = view === 'day' ? [focus] : view === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(start, i)) : Array.from({ length: 42 }, (_, i) => addDays(weekStart(monthStart), i))
  const step = (by: number) => setFocus(view === 'month' ? addMonths(focus, by) : addDays(focus, view === 'week' ? by * 7 : by))
  const title = view === 'month' ? showDay(focus, { month: 'long', year: 'numeric' }) : view === 'day' ? showDay(focus, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    : `${showDay(start, { day: 'numeric', month: 'short' })} – ${showDay(addDays(start, 6), { day: 'numeric', month: 'short', year: 'numeric' })}`

  const drop = (date: string, hour?: number) => {
    const post = dragged.current
    dragged.current = null
    if (!post?.scheduled_at) return
    const now = inZone(post.scheduled_at, timeZone)
    const to = fromZone(date, hour ?? now.hour, now.minute, timeZone)
    if (to === post.scheduled_at) return
    if (Date.parse(to) <= Date.now()) showToast.error(t('Choose a time in the future.'))
    else setMoving({ post, to })
  }
  /** Every cell takes a dropped post, and a click on an empty future slot starts a new one. */
  const cell = (date: string, hour?: number) => ({
    onDragOver: (e: React.DragEvent) => { if (dragged.current) { e.preventDefault(); e.currentTarget.classList.add('is-over') } },
    onDragLeave: (e: React.DragEvent) => e.currentTarget.classList.remove('is-over'),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); e.currentTarget.classList.remove('is-over')
      // A slot holds two hours in the week: the lower half means the second one.
      const box = e.currentTarget.getBoundingClientRect()
      drop(date, hour === undefined || view !== 'week' ? hour : hour + (e.clientY > box.top + box.height / 2 ? 1 : 0)) },
  })
  const add = (date: string, hour: number): Partial<PostDraft> | null => { const at = fromZone(date, hour, 0, timeZone); return Date.parse(at) > Date.now() ? { scheduled_at: at, ...(account ? { accounts: [account] } : {}) } : null }
  const chip = (post: Post, small?: boolean) => <Chip key={post.id} post={post} small={small} onDrag={p => { dragged.current = p }} />

  const count = (f: (p: Post) => boolean) => posts.filter(f).length
  const soon = posts.filter(p => p.scheduled_at && (p.stage === 'scheduled' || p.stage === 'needs_approval') && Date.parse(p.scheduled_at) > Date.now()).sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!)).slice(0, 4)
  const ready = accounts.filter(a => a.capabilities.publish === 'yes').length
  return (
    <div className="ad-stack-sm">
      <section className="cn-stats" aria-label={t('Key numbers')}>
        <button type="button" className="ad-card" onClick={() => goTo('accounts')}><Plug size={24} aria-hidden="true" /><b>{ready} / {accounts.length}</b><span>{t('Accounts ready to publish')}</span></button>
        <button type="button" className="ad-card" onClick={() => goTo('posts')}><CalendarCheck2 size={24} aria-hidden="true" /><b>{formatNumber(count(p => ['published', 'partial'].includes(postStatus(p))))}</b><span>{t('Published')}</span></button>
        <button type="button" className="ad-card" onClick={() => goTo('posts')}><Clock size={24} aria-hidden="true" /><b>{formatNumber(count(p => p.stage === 'scheduled'))}</b><span>{t('Scheduled')}</span></button>
        <button type="button" className="ad-card" onClick={() => goTo('posts')}><Hourglass size={24} aria-hidden="true" /><b>{formatNumber(count(p => p.stage === 'needs_approval'))}</b><span>{t('Waiting for your approval')}</span></button>
        <button type="button" className="ad-card" onClick={() => goTo('posts')}><Pencil size={24} aria-hidden="true" /><b>{formatNumber(count(p => p.stage === 'draft'))}</b><span>{t('Drafts')}</span></button>
      </section>
      <div className="cn-with-side is-calendar">
        <section className="ad-card ad-stack-sm cn-main">
          <div className="cn-cal-bar">
            <h2 className="ad-h-icon"><CalendarDays size={23} aria-hidden="true" />{t('Content calendar')}</h2>
            <div className="ad-row cn-cal-nav">
              <button type="button" className="ad-icon-btn" onClick={() => step(-1)} aria-label={t('Previous')}><ChevronLeft size={18} /></button>
              <b aria-live="polite">{title}</b>
              <button type="button" className="ad-icon-btn" onClick={() => step(1)} aria-label={t('Next')}><ChevronRight size={18} /></button>
              <button type="button" className="ad-btn ad-btn-sm" disabled={focus === today} onClick={() => setFocus(today)}>{t('Today')}</button>
            </div>
            <div className="ad-row ad-wrap">
              <AccountSelect accounts={accounts} value={account} onChange={setAccount} />
              <div className="ad-seg" role="group" aria-label={t('Calendar view')}>{([['day', 'Day'], ['week', 'Week'], ['month', 'Month']] as const).map(([v, l]) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{t(l)}</button>)}</div>
            </div>
          </div>

          {view === 'month' ? (
            <div className="cn-month">
              {days.slice(0, 7).map(d => <b key={d} className="cn-dow">{showDay(d, { weekday: mobile ? 'narrow' : 'short' })}</b>)}
              {days.map(d => {
                const rows = dated.filter(x => x.date === d)
                return (
                  <div key={d} className={`cn-mday ${d === today ? 'is-today' : ''} ${d.slice(0, 7) === monthStart.slice(0, 7) ? '' : 'is-out'}`} {...cell(d)}>
                    <button type="button" className="cn-mnum" onClick={() => { setFocus(d); setView('day') }} aria-label={showDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}>{Number(d.slice(8))}{mobile && rows.length > 0 && <i>{rows.length}</i>}</button>
                    {!mobile && rows.slice(0, 2).map(x => chip(x.post, true))}
                    {!mobile && rows.length > 2 && <button type="button" className="ad-link ad-small" onClick={() => { setFocus(d); setView('day') }}>{fill('{0} more', rows.length - 2)}</button>}
                  </div>
                )
              })}
            </div>
          ) : mobile ? (
            <div className="cn-agenda">
              {days.map(d => {
                const rows = dated.filter(x => x.date === d)
                return <section key={d} className={d === today ? 'is-today' : ''}><h4>{showDay(d, { weekday: 'long', day: 'numeric', month: 'short' })}</h4>{rows.length ? rows.map(x => chip(x.post)) : <p className="ad-muted ad-small">{t('No posts on this day')}</p>}</section>
              })}
            </div>
          ) : <TimeGrid days={days} today={today} cell={cell} chip={(d, h, size) => dated.filter(x => x.date === d && x.hour >= h && x.hour < h + size).map((x, _, all) => chip(x.post, all.length > 1))} onAdd={(d, h) => { const next = add(d, h); if (next) compose(next) }} canAdd={(d, h) => !!add(d, h)} />}
          <small className="ad-muted">{t('Workspace time zone')}: <bdi>{timeZone}</bdi>{!mobile && <> · {t('Drag a post to change its time.')}</>}</small>
        </section>

        <aside className="ad-card ad-stack-sm cn-side">
          <h3 className="ad-h-icon"><Clock size={20} aria-hidden="true" />{t('Coming up')}</h3>
          {soon.length === 0 && <p className="ad-muted ad-small">{t('Nothing is scheduled yet.')}</p>}
          <ul className="cn-soon">
            {soon.map(p => (
              <li key={p.id}><button type="button" onClick={() => openPost(p.id)}><Cover post={p} /><span><b dir="auto">{p.caption}</b><StatusTag status={postStatus(p)} /></span><span className="cn-soon-marks"><PostMarks post={p} size={24} /></span><span className="cn-soon-at"><b>{showTime(p.scheduled_at!, timeZone)}</b><small className="ad-muted">{showDate(p.scheduled_at!, timeZone)}</small></span></button></li>
            ))}
          </ul>
          <button type="button" className="ad-btn" onClick={() => goTo('posts')}>{t('View all posts')}</button>
        </aside>
      </div>
      {moving && <MoveDialog post={moving.post} to={moving.to} onClose={() => setMoving(null)} onMove={at => contentApi.reschedule(moving.post.id, at).then(reloadPosts)} />}
    </div>
  )
}

function Chip({ post, small, onDrag }: { post: Post; small?: boolean; onDrag: (p: Post | null) => void }) {
  const { openPost, timeZone } = useContent()
  const status = postStatus(post)
  const Icon = STATUS[status].icon
  return (
    <button type="button" className={`cn-chip is-${STATUS[status].tone} ${small ? 'is-small' : ''}`} draggable={canMove(post)} onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', post.id); onDrag(post) }} onDragEnd={() => onDrag(null)} onClick={() => openPost(post.id)} title={`${post.caption} · ${t(STATUS[status].label)}`}>
      <span className="cn-chip-top"><Icon size={13} aria-label={t(STATUS[status].label)} /><time>{showTime(post.scheduled_at!, timeZone)}</time><PostMarks post={post} size={16} /></span>
      {!small && <Cover post={post} />}
      <span className="cn-chip-text" dir="auto">{post.caption}</span>
    </button>
  )
}

type Cell = (date: string, hour?: number) => React.HTMLAttributes<HTMLDivElement>
function TimeGrid({ days, today, cell, chip, onAdd, canAdd }: { days: string[]; today: string; cell: Cell; chip: (date: string, hour: number, size: number) => React.ReactNode[]; onAdd: (date: string, hour: number) => void; canAdd: (date: string, hour: number) => boolean }) {
  const box = React.useRef<HTMLDivElement>(null)
  // Start at the working day; the earlier hours are one scroll away.
  React.useEffect(() => {
    const row = box.current?.querySelector<HTMLElement>('[data-hour="8"]')
    if (box.current && row) box.current.scrollTop = row.offsetTop - 52
  }, [days.length])
  const size = days.length === 1 ? 1 : 2
  const hours = Array.from({ length: 24 / size }, (_, i) => i * size)
  const hourText = (h: number) => new Date(Date.UTC(2026, 0, 1, h)).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })
  return (
    <div className={`cn-week ${days.length === 1 ? 'is-day' : ''}`} ref={box} tabIndex={0} role="group" aria-label={t('Content calendar')}>
      <div className="cn-week-head"><span />{days.map(d => <div key={d} className={d === today ? 'is-today' : ''}><small>{showDay(d, { weekday: 'long' })}</small><b>{Number(d.slice(8))}</b></div>)}</div>
      {hours.map(h => (
        <div key={h} className="cn-hour" data-hour={h}>
          <time>{hourText(h)}</time>
          {days.map(d => {
            const chips = chip(d, h, size), free = !chips.length && canAdd(d, h)
            return <div key={d} className={`cn-slot ${d === today ? 'is-today' : ''}`} {...cell(d, h)}>{chips}{free && <button type="button" className="cn-add" tabIndex={-1} onClick={() => onAdd(d, h)} aria-label={`${t('Create post')} ${d} ${hourText(h)}`}>+</button>}</div>
          })}
        </div>
      ))}
    </div>
  )
}
