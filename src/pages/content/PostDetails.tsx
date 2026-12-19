import React from 'react'
import { CalendarClock, Check, ExternalLink, Pencil, RefreshCw, Trash2, X } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { contentApi } from './api'
import { canMove, postStatus } from './logic'
import { useContent } from './context'
import { Modal } from '../ads/shared'
import { AgentBadge, Confirm, Cover, DateTimeFields, PlatformMark, Reason, StatusTag, metricText, missingText, showDate, showTime, useAction } from './ui'
import type { Post, Target } from './types'

const TARGET: Record<Target['status'], [string, string]> = { waiting: ['Waiting for its time', 'muted'], publishing: ['Waiting for the platform to confirm', 'brand'], published: ['Confirmed by the platform', 'ok'], failed: ['Publishing failed', 'bad'] }

/** Asks for a new time; also used when an approval comes after the planned time has passed. */
export function MoveDialog({ post, to, title = 'Change the time?', onClose, onMove }: { post: Post; to?: string; title?: string; onClose: () => void; onMove: (at: string) => Promise<unknown> }) {
  const { timeZone } = useContent()
  const [at, setAt] = React.useState<string | null>(to ?? post.scheduled_at)
  const past = !at || Date.parse(at) <= Date.now()
  return (
    <Confirm title={title} action="Save the time" disabled={past} onClose={onClose} onConfirm={() => onMove(at!)}>
      <p dir="auto"><b>{post.caption}</b></p>
      {post.scheduled_at && <p className="ad-muted">{t('Current time')}: {showDate(post.scheduled_at, timeZone, true)} · {showTime(post.scheduled_at, timeZone)}</p>}
      <DateTimeFields value={at} timeZone={timeZone} onChange={setAt} />
      {past && <p className="ad-note ad-note-warn" role="alert">{t('Choose a time in the future.')}</p>}
    </Confirm>
  )
}

/** Deleting a post that is already out: on the platforms too, or only here. */
function DeletePublished({ post: p, onClose, onDeleted }: { post: Post; onClose: () => void; onDeleted: () => void }) {
  const { accountOf, reloadPosts } = useContent()
  const live = p.targets.filter(x => x.status === 'published')
  const refused = live.map(x => accountOf(x.account_id)).filter(a => a && a.capabilities.delete !== 'yes')
  const [how, setHow] = React.useState<'delete' | 'keep'>(refused.length ? 'keep' : 'delete')
  // Some accounts may be done when a later one is refused, so the list is read again either way.
  const remove = () => contentApi.deletePost(p.id, how).then(onDeleted).finally(reloadPosts)
  const options = [
    ['delete', 'Delete from the platforms too', 'It disappears from every account it was published on, with its likes and comments.'],
    ['keep', 'Remove from Upklick only', 'The post stays live on the platforms.'],
  ] as const
  return (
    <Confirm title="Delete this post?" action="Delete" danger onClose={onClose} onConfirm={remove}>
      {p.caption && <p dir="auto"><b>{p.caption}</b></p>}
      <ul className="cn-targets">{live.map(x => { const a = accountOf(x.account_id); return <li key={x.account_id}><div className="ad-row">{a && <PlatformMark platform={a.platform} size={24} />}<b><bdi>{a?.name ?? t('Disconnected account')}</bdi></b></div></li> })}</ul>
      <div className="ad-opts" role="radiogroup" aria-label={t('What to delete')}>
        {options.map(([value, title, text]) => <button key={value} type="button" role="radio" aria-checked={how === value} disabled={value === 'delete' && refused.length > 0} className={`ad-opt ${how === value ? 'is-active' : ''}`} onClick={() => setHow(value)}><i className="ad-radio" /><span><b>{t(title)}</b><small>{t(text)}</small></span></button>)}
      </div>
      {refused.length > 0 && <p className="ad-note ad-note-warn">{t('These accounts do not allow deleting from here. Delete the post on the platform itself.')} <bdi>{refused.map(a => a!.name).join(' · ')}</bdi></p>}
      <p className="ad-muted">{t('This cannot be undone.')}</p>
    </Confirm>
  )
}

export function PostDetails({ post: p, onClose }: { post: Post; onClose: () => void }) {
  const { accountOf, timeZone, reloadPosts, reloadAccounts, compose, goTo } = useContent()
  const { busy, run } = useAction()
  const [ask, setAsk] = React.useState<'move' | 'approve' | 'delete' | null>(null)
  const status = postStatus(p)
  const late = !p.scheduled_at || Date.parse(p.scheduled_at) <= Date.now()
  const approve = (at?: string) => contentApi.decide(p.id, 'approve', at).then(reloadPosts)
  const edit = () => { onClose(); compose({ id: p.id, caption: p.caption, hashtags: p.hashtags, format: p.format, media: p.media, accounts: p.targets.map(x => x.account_id), captions: Object.fromEntries(p.targets.flatMap(x => (x.caption === undefined ? [] : [[x.account_id, x.caption]]))), scheduled_at: p.scheduled_at }) }
  if (ask === 'move' || ask === 'approve') return <MoveDialog post={p} title={ask === 'approve' ? 'The planned time has passed. Choose a new one.' : undefined} onClose={() => setAsk(null)} onMove={at => (ask === 'approve' ? approve(at) : contentApi.reschedule(p.id, at).then(reloadPosts))} />
  if (ask === 'delete' && (status === 'published' || status === 'partial')) return <DeletePublished post={p} onClose={() => setAsk(null)} onDeleted={onClose} />
  if (ask === 'delete') return <Confirm title="Delete this post?" action="Delete" danger onClose={() => setAsk(null)} onConfirm={() => contentApi.deletePost(p.id).then(() => { reloadPosts(); onClose() })}><p dir="auto"><b>{p.caption}</b></p><p className="ad-muted">{t('It is removed from here and cannot be restored.')}</p></Confirm>
  return (
    <Modal title="Post details" onClose={onClose} wide>
      <div className="cn-details">
        <Cover post={p} className="is-tall" />
        <div className="ad-stack-sm">
          <div className="ad-row ad-wrap"><StatusTag status={status} />{p.created_by === 'agent' && <AgentBadge />}</div>
          <p className="cn-caption" dir="auto">{p.caption}{p.hashtags.length > 0 && <><br /><span>{p.hashtags.join(' ')}</span></>}</p>
          <p className="ad-row ad-muted"><CalendarClock size={17} aria-hidden="true" />{p.scheduled_at ? <>{showDate(p.scheduled_at, timeZone, true)} · {showTime(p.scheduled_at, timeZone)} <small>(<bdi>{timeZone}</bdi>)</small></> : t('No date yet')}</p>
          {p.reason && <Reason text={p.reason} evidence={p.evidence} />}
          <ul className="cn-targets">
            {p.targets.map(x => {
              const a = accountOf(x.account_id)
              const [label, tone] = p.stage === 'draft' ? ['Not scheduled', 'muted'] : p.stage === 'needs_approval' ? ['Waiting for your approval', 'warn'] : p.stage === 'on_hold' ? ['On hold', 'warn'] : TARGET[x.status]
              return (
                <li key={x.account_id}>
                  <div className="ad-row ad-wrap">
                    {a && <PlatformMark platform={a.platform} size={24} />}<b className="ad-grow"><bdi>{a?.name ?? t('Disconnected account')}</bdi></b>
                    <span className={`ad-pill ad-pill-${tone}`}>{t(label)}</span>
                  </div>
                  {x.published_at && <small className="ad-muted">{showDate(x.published_at, timeZone)} · {showTime(x.published_at, timeZone)}</small>}
                  {x.metrics && <dl className="cn-mini">{(['views', 'engagement'] as const).map(k => { const m = x.metrics?.[k]; return m && <div key={k}><dt>{t(k === 'views' ? 'Views' : 'Engagement')}</dt><dd title={missingText(m)}>{metricText(m, k)}{m.value === null && <small>{missingText(m)}</small>}</dd></div> })}</dl>}
                  {x.link && <a className="ad-link" href={x.link} target="_blank" rel="noreferrer"><ExternalLink size={14} />{t('Open on the platform')}</a>}
                  {x.error && (
                    <div className="ad-note ad-note-bad">
                      <span className="ad-grow">{t(x.error.message)}</span>
                      {a && a.capabilities.publish !== 'yes'
                        ? <button type="button" className="ad-btn ad-btn-sm" disabled={busy} onClick={() => void run(() => contentApi.reconnect(a.id).then(reloadAccounts), 'The account is connected again.')}>{t('Reconnect')}</button>
                        : a && x.error.retryable && <button type="button" className="ad-btn ad-btn-sm" disabled={busy} onClick={() => void run(() => contentApi.retry(p.id, x.account_id).then(reloadPosts))}><RefreshCw size={14} />{t('Try again')}</button>}
                      {!a && <button type="button" className="ad-btn ad-btn-sm" onClick={() => { onClose(); goTo('accounts') }}>{t('Accounts')}</button>}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          <div className="ad-row ad-wrap cn-actions">
            {p.stage === 'needs_approval' && (
              <>
                <button type="button" className="ad-btn ad-btn-primary" disabled={busy} onClick={() => (late ? setAsk('approve') : void run(() => approve(), 'Approved. It will be published at its time.'))}><Check size={17} />{t('Approve and schedule')}</button>
                <button type="button" className="ad-btn" disabled={busy} onClick={() => void run(() => contentApi.decide(p.id, 'reject').then(reloadPosts), 'Declined. It is kept as a draft.')}><X size={17} />{t('Decline')}</button>
              </>
            )}
            {p.stage === 'on_hold' && <button type="button" className="ad-btn ad-btn-primary" disabled={busy} onClick={() => (late ? setAsk('move') : void run(() => contentApi.reschedule(p.id, p.scheduled_at!).then(reloadPosts), 'The post is back on the schedule.'))}>{t('Put back on the schedule')}</button>}
            {p.stage !== 'sent' && <button type="button" className="ad-btn" onClick={edit}><Pencil size={16} />{t('Edit')}</button>}
            {canMove(p) && <button type="button" className="ad-btn" onClick={() => setAsk('move')}><CalendarClock size={16} />{t('Change time')}</button>}
            {status !== 'publishing' && <button type="button" className="ad-btn ad-btn-quiet" onClick={() => setAsk('delete')}><Trash2 size={16} />{t('Delete')}</button>}
          </div>
        </div>
      </div>
    </Modal>
  )
}
