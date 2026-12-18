import React from 'react'
import { FolderOpen, Image as ImageIcon, Plus, Search, Sparkles, Video } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { formatMediaBytes } from '../../backend/mediaStorage'
import { matchesLocalizedSearch } from '../../utils/arabicSearch'
import { EmptyState, formatNumber } from '../ads/shared'
import { contentApi } from './api'
import { postStatus } from './logic'
import { useContent } from './context'
import { LibraryDialog } from './LibraryDialog'
import { AccountSelect, AgentBadge, Cover, LoadError, Loading, PostMarks, STATUS, StatusTag, fill, showDate, showTime, useLoad } from './ui'
import type { Post, PostStatus } from './types'

const FILTERS: { id: string; label: string; has: PostStatus[] }[] = [
  { id: 'all', label: 'All', has: [] },
  { id: 'approval', label: 'Approvals', has: ['needs_approval'] },
  { id: 'scheduled', label: 'Scheduled', has: ['scheduled', 'on_hold', 'publishing'] },
  { id: 'published', label: 'Published', has: ['published', 'partial'] },
  { id: 'draft', label: 'Drafts', has: ['draft'] },
  { id: 'failed', label: 'Failed posts', has: ['failed', 'partial'] },
]

export function PostsTab() {
  const { posts, accounts, compose, askAgent } = useContent()
  const [filter, setFilter] = React.useState('all')
  const [account, setAccount] = React.useState('')
  const [search, setSearch] = React.useState('')
  const inFilter = (p: Post, id: string) => id === 'all' || FILTERS.find(f => f.id === id)!.has.includes(postStatus(p))
  const shown = posts
    .filter(p => inFilter(p, filter) && (!account || p.targets.some(x => x.account_id === account)) && matchesLocalizedSearch(search, [p.caption, p.hashtags.join(' ')]))
    .sort((a, b) => (b.scheduled_at ?? '9').localeCompare(a.scheduled_at ?? '9'))
  return (
    <div className="cn-with-side">
      <section className="ad-card ad-stack-sm cn-main">
        <div className="cn-filters">
        <div className="ad-row ad-wrap" role="group" aria-label={t('Filter by status')}>
          {FILTERS.map(f => <button key={f.id} type="button" className={`ad-chip ${filter === f.id ? 'is-active' : ''}`} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{t(f.label)} <b>{formatNumber(posts.filter(p => inFilter(p, f.id)).length)}</b></button>)}
        </div>
          <label className="ad-search ad-grow"><Search size={17} aria-hidden="true" /><input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder={t('Search your content…')} aria-label={t('Search your content…')} /></label>
          <AccountSelect accounts={accounts} value={account} onChange={setAccount} />
        </div>
        {posts.length === 0 ? (
          <EmptyState title="No posts yet" text="Create your first post, or ask the agent to prepare one for you.">
            <button type="button" className="ad-btn ad-btn-primary" onClick={() => compose()}><Plus size={17} />{t('Create post')}</button>
          </EmptyState>
        ) : shown.length === 0 ? <EmptyState title="Nothing matches" text="Change the filter or the search words." /> : (
          <div className="cn-grid">{shown.map(p => <PostCard key={p.id} post={p} />)}</div>
        )}
      </section>
      <aside className="cn-side">
        <section className="ad-card ad-stack-sm cn-ask">
          <h3 className="ad-h-icon"><Sparkles size={20} aria-hidden="true" />{t('Content assistant')}</h3>
          <p className="ad-muted">{t('Ask for ideas or a ready post. You review it before anything is published.')}</p>
          <button type="button" className="ad-btn" onClick={() => askAgent(t('Suggest three post ideas for this week'))}><Sparkles size={16} />{t('Create with AI')}</button>
        </section>
        <LibraryCard />
      </aside>
    </div>
  )
}

export function PostCard({ post: p }: { post: Post }) {
  const { openPost, timeZone } = useContent()
  const status = postStatus(p)
  const failed = p.targets.filter(x => x.status === 'failed').length
  return (
    <button type="button" className="cn-post" onClick={() => openPost(p.id)} aria-label={`${p.caption} · ${t(STATUS[status].label)}`}>
      <Cover post={p} />
      <span className="cn-post-marks"><PostMarks post={p} size={24} /></span>
      <span className="cn-post-body">
        <b dir="auto">{p.caption || t('No text yet')}</b>
        <span className="ad-row ad-wrap cn-tags"><StatusTag status={status} />{p.created_by === 'agent' && <AgentBadge />}{failed > 0 && <small className="ad-danger">{fill('Failed on {0} of {1} accounts', failed, p.targets.length)}</small>}</span>
        <small className="ad-muted">{p.scheduled_at ? <>{showDate(p.scheduled_at, timeZone)} · {showTime(p.scheduled_at, timeZone)}</> : t('No date yet')}</small>
      </span>
    </button>
  )
}

function LibraryCard() {
  const { compose } = useContent()
  const { data, error, reload } = useLoad(contentApi.library)
  const [open, setOpen] = React.useState<'all' | 'image' | 'video' | null>(null)
  if (error) return <LoadError error={error} onRetry={reload} />
  const rows = [['all', 'All files', FolderOpen], ['image', 'Photos', ImageIcon], ['video', 'Videos', Video]] as const
  return (
    <section className="ad-card ad-stack-sm">
      <h3 className="ad-h-icon"><FolderOpen size={20} aria-hidden="true" />{t('Media library')}</h3>
      {!data ? <Loading rows={2} /> : (
        <>
          <ul className="cn-library">
            {rows.map(([kind, label, Icon]) => (
              <li key={kind}><button type="button" onClick={() => setOpen(kind)}><Icon size={17} aria-hidden="true" /><span>{t(label)}</span><b>{formatNumber(data.items.filter(m => kind === 'all' || m.kind === kind).length)}</b></button></li>
            ))}
          </ul>
          <div className="cn-space">
            <span>{t('Space used')}</span><b dir="ltr">{formatMediaBytes(data.used_bytes)}{data.limit_bytes ? ` / ${formatMediaBytes(data.limit_bytes)}` : ''}</b>
            {data.limit_bytes && <progress max={data.limit_bytes} value={data.used_bytes} aria-label={t('Space used')} />}
          </div>
        </>
      )}
      {open && <LibraryDialog kind={open} onClose={() => { setOpen(null); reload() }} onPick={m => { setOpen(null); compose({ media: [m], format: m.kind === 'image' ? 'image' : 'reel' }) }} />}
    </section>
  )
}
