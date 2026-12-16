import React from 'react'
import { ArrowLeft, Bot, ExternalLink, MessageCircle, Search, Send, Sparkles, UserRound, Zap } from 'lucide-react'
import { Link } from 'react-router-dom'
import { translateText as t } from '../../i18n/display'
import { matchesLocalizedSearch } from '../../utils/arabicSearch'
import { EmptyState, formatAgo, formatNumber, useIsMobile } from '../ads/shared'
import { contentApi } from './api'
import { useContent } from './context'
import { AccountSelect, Avatar, Cover, LoadError, Loading, PlatformMark, fill, showDate, showTime, useAction, useLoad } from './ui'
import type { Comment, Reply } from './types'

const SOURCE = { person: { label: 'From your team', icon: UserRound }, agent: { label: 'From the agent', icon: Bot }, automation: { label: 'From an automation rule', icon: Zap } }
const needsReply = (c: Comment) => !c.replies.some(r => r.status !== 'failed')

export function CommentsTab() {
  const { accounts, goTo } = useContent()
  const mobile = useIsMobile()
  const { data, setData, error, reload } = useLoad(contentApi.comments)
  const [filter, setFilter] = React.useState<'all' | 'open' | 'done'>('all')
  const [account, setAccount] = React.useState('')
  const [search, setSearch] = React.useState('')
  const [picked, setPicked] = React.useState('')
  if (error) return <LoadError error={error} onRetry={reload} />
  if (!data) return <Loading rows={4} />
  const of = (f: typeof filter) => data.filter(c => f === 'all' || needsReply(c) === (f === 'open'))
  const shown = of(filter).filter(c => (!account || c.account_id === account) && matchesLocalizedSearch(search, [c.author, c.text]))
  // The newest comment is open from the start, except on a phone, where the list comes first.
  const active = shown.find(c => c.id === picked) ?? (mobile ? undefined : shown[0])
  const blocked = accounts.filter(a => a.capabilities.comments !== 'yes')
  return (
    <div className={`cn-comments ${active ? 'has-active' : ''}`}>
      {active ? <Thread key={active.id} comment={active} onBack={() => setPicked('')} onChange={c => setData(data.map(x => (x.id === c.id ? c : x)))} /> : <section className="ad-card cn-pick-one"><MessageCircle size={40} aria-hidden="true" /><b>{t('Choose a comment to read and reply')}</b></section>}
      <section className="ad-card ad-stack-sm cn-inbox">
        <div className="cn-inbox-find">
          <label className="ad-search"><Search size={17} aria-hidden="true" /><input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder={t('Search comments…')} aria-label={t('Search comments…')} /></label>
          <AccountSelect accounts={accounts} value={account} onChange={setAccount} />
        </div>
        <div className="ad-row ad-wrap" role="group" aria-label={t('Filter comments')}>
          {([['all', 'All'], ['open', 'Needs a reply'], ['done', 'Answered']] as const).map(([id, label]) => <button key={id} type="button" className={`ad-chip ${filter === id ? 'is-active' : ''}`} aria-pressed={filter === id} onClick={() => setFilter(id)}>{t(label)} <b>{formatNumber(of(id).length)}</b></button>)}
        </div>
        {blocked.length > 0 && (
          <p className="ad-note ad-note-warn cn-blocked">
            <span className="ad-grow">{t('Comments do not arrive from')}: {blocked.map((a, i) => <React.Fragment key={a.id}>{i > 0 && ' · '}<PlatformMark platform={a.platform} size={15} /> <bdi>{a.name}</bdi></React.Fragment>)}</span>
            <button type="button" className="ad-link" onClick={() => goTo('accounts')}>{t('Accounts')}</button>
          </p>
        )}
        {shown.length === 0 && <EmptyState title={data.length ? 'Nothing matches' : 'No comments yet'} text={data.length ? 'Change the filter or the search words.' : 'New comments on your posts will show up here.'} />}
        <ul className="cn-list">
          {shown.map(c => {
            const a = accounts.find(x => x.id === c.account_id)
            return (
              <li key={c.id}>
                <button type="button" aria-current={c.id === active?.id} onClick={() => setPicked(c.id)}>
                  {a && <PlatformMark platform={a.platform} size={24} />}<Avatar name={c.author} size={42} />
                  <span className="ad-grow"><b><bdi>{c.author}</bdi></b><span dir="auto">{c.text}</span></span>
                  <span className="cn-list-end"><small className="ad-muted">{formatAgo(c.at)}</small>{needsReply(c) && <i className="cn-dot" role="img" aria-label={t('Needs a reply')} />}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>
      <Rules />
    </div>
  )
}

function Thread({ comment: c, onBack, onChange }: { comment: Comment; onBack: () => void; onChange: (c: Comment) => void }) {
  const { accountOf, posts, openPost, timeZone } = useContent()
  const account = accountOf(c.account_id)
  const post = posts.find(p => p.id === c.post_id)
  const [text, setText] = React.useState('')
  const [isPrivate, setPrivate] = React.useState(false)
  const { busy, run } = useAction()
  const can = account?.capabilities[isPrivate ? 'private_replies' : 'comments'] === 'yes'
  const send = () => { if (text.trim() && !busy && can) void run(() => contentApi.reply(c.id, text.trim(), isPrivate).then(onChange)).then(ok => { if (ok) setText('') }) }
  return (
    <section className="ad-card ad-stack-sm cn-thread">
      <header className="ad-row">
        <button type="button" className="ad-icon-btn cn-back" onClick={onBack} aria-label={t('Back to the comments')}><ArrowLeft size={17} /></button>
        <Avatar name={c.author} size={46} />{account && <PlatformMark platform={account.platform} size={24} />}
        <div className="ad-grow"><b className="cn-name"><bdi>{c.author}</bdi></b><small className="ad-muted"><bdi>{c.handle}</bdi></small></div>
      </header>
      {post && <button type="button" className="cn-on-post" onClick={() => openPost(post.id)}><Cover post={post} /><span><small className="ad-muted">{t('Commented on the post')}</small><b dir="auto">{post.caption}</b></span></button>}
      <div className="cn-talk" aria-live="polite">
        <div className="cn-said"><p dir="auto">{c.text}</p><small>{showDate(c.at, timeZone)} · {showTime(c.at, timeZone)}</small></div>
        {c.replies.map(r => <ReplyBubble key={r.id} reply={r} />)}
      </div>
      {c.suggestion && (
        <div className="cn-suggest">
          <b><Sparkles size={16} aria-hidden="true" />{t('Suggested reply')}</b><p dir="auto">{c.suggestion.text}</p>
          <small className="ad-muted">{t('Reason')}: <bdi>{c.suggestion.reason}</bdi></small>
          <button type="button" className="ad-btn ad-btn-sm" onClick={() => setText(c.suggestion!.text)}>{t('Use this reply')}</button>
        </div>
      )}
      <div className="cn-reply">
      <div className="ad-seg" role="group" aria-label={t('Who sees the reply')}>
        <button type="button" aria-pressed={!isPrivate} onClick={() => setPrivate(false)}>{t('Public reply')}</button>
        <button type="button" aria-pressed={isPrivate} onClick={() => setPrivate(true)}>{t('Private message')}</button>
      </div>
      {can ? (
        <form className="ad-composer cn-write" onSubmit={e => { e.preventDefault(); send() }}>
          <textarea rows={2} value={text} onChange={e => setText(e.target.value)} placeholder={t(isPrivate ? 'Write a private message…' : 'Write your reply…')} aria-label={t(isPrivate ? 'Private message' : 'Public reply')} dir="auto" />
          <button type="submit" className="ad-btn ad-btn-primary" disabled={busy || !text.trim()} aria-label={t('Send')}><Send size={18} /></button>
        </form>
      ) : <p className="ad-note ad-note-warn">{t('This account cannot send this kind of reply right now.')}</p>}
      </div>
    </section>
  )
}

function ReplyBubble({ reply: r }: { reply: Reply }) {
  const { timeZone } = useContent()
  const s = SOURCE[r.source]
  return (
    <div className={`cn-said is-reply ${r.status === 'failed' ? 'is-failed' : ''}`}>
      <span className="cn-source"><s.icon size={14} aria-hidden="true" />{t(s.label)}{r.rule && <>: <bdi>{r.rule}</bdi></>}{r.private && ` · ${t('Private message')}`}</span>
      <p dir="auto">{r.text}</p><small>{showDate(r.at, timeZone)} · {showTime(r.at, timeZone)}{r.status === 'failed' && ` · ${t('Not sent')}`}</small>
    </div>
  )
}

function Rules() {
  const { accountOf } = useContent()
  const { data, error, reload } = useLoad(contentApi.replyRules)
  return (
    <aside className="ad-card ad-stack-sm cn-rules">
      <h3 className="ad-h-icon"><Zap size={20} aria-hidden="true" />{t('Automatic replies')}</h3>
      <p className="ad-muted ad-small">{t('These are the same rules as in Automation, so a comment never gets two automatic replies.')}</p>
      {error ? <LoadError error={error} onRetry={reload} /> : !data ? <Loading rows={2} /> : data.length === 0 ? <p className="ad-muted">{t('No rules yet.')}</p> : (
        <ul>
          {data.map(r => (
            <li key={r.id}>
              <div className="ad-row ad-row-between"><b><bdi>{r.name}</bdi></b><span className={`ad-pill ${r.enabled ? 'ad-pill-ok' : 'ad-pill-muted'}`}>{t(r.enabled ? 'Running' : 'Stopped')}</span></div>
              <small>{t('When the comment has')}: <bdi>{r.trigger}</bdi></small>
              <small className="ad-row">{r.account_ids.map(id => { const a = accountOf(id); return a && <PlatformMark key={id} platform={a.platform} size={16} /> })}<span className="ad-muted">{r.replies === null ? t('Not available') : fill('Replies sent: {0}', formatNumber(r.replies))}</span></small>
            </li>
          ))}
        </ul>
      )}
      <Link className="ad-btn" to="/dashboard/automation"><ExternalLink size={16} />{t('Edit the rules in Automation')}</Link>
    </aside>
  )
}
