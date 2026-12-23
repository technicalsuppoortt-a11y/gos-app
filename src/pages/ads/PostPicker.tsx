import React from 'react'
import { ExternalLink, Image as ImageIcon, MessageCircle, Video } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { adsApi, type PagePost, type PostComment } from './api'
import { ErrorNote, errorText, formatDate } from './shared'

/** Lists the Page's own posts to run one as an ad, with what visitors wrote under the chosen one. */
export function PostPicker({ pageId, value, videoOnly, onLoaded, onPick }: { pageId?: number; value: string; videoOnly: boolean; onLoaded: (posts: PagePost[]) => void; onPick: (post: PagePost) => void }) {
  const [posts, setPosts] = React.useState<PagePost[] | null>(null)
  const [after, setAfter] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')

  React.useEffect(() => {
    if (!pageId) return
    let live = true
    adsApi.pagePosts(pageId)
      .then(r => { if (live) { setPosts(r.posts); setAfter(r.after) } })
      .catch(e => { if (live) { setPosts([]); setError(errorText(e)) } })
    return () => { live = false }
  }, [pageId])

  React.useEffect(() => { if (posts?.length) onLoaded(posts) }, [posts, onLoaded])

  const more = async () => {
    if (!pageId || !after) return
    setBusy(true)
    setError('')
    try {
      const r = await adsApi.pagePosts(pageId, after)
      setPosts(list => [...(list ?? []), ...r.posts])
      setAfter(r.after)
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  if (!pageId) return <p className="ad-muted ad-small">{t('Choose a page first')}</p>
  const shown = (posts ?? []).filter(p => !videoOnly || p.is_video)

  return (
    <div className="ad-stack-sm">
      {posts === null && <p className="ad-muted ad-small">{t('Loading…')}</p>}
      {posts !== null && !error && shown.length === 0 && <p className="ad-muted ad-small">{t(videoOnly ? 'No video posts found on this page.' : 'No posts on this page yet.')}</p>}
      {shown.length > 0 && (
        <div className="ad-posts" role="radiogroup" aria-label={t('Page posts')}>
          {shown.map(p => (
            <button key={p.id} type="button" role="radio" aria-checked={value === p.id} disabled={!p.can_promote} className="ad-post" onClick={() => onPick(p)}>
              {p.picture ? <img src={p.picture} alt="" loading="lazy" /> : <span className="ad-post-empty">{p.is_video ? <Video size={22} /> : <ImageIcon size={22} />}</span>}
              <span className="ad-post-text" dir="auto">{p.message || t('Post without text')}</span>
              <small className="ad-muted">{p.can_promote ? formatDate(p.created_at) : t('Meta does not allow this post as an ad')}</small>
            </button>
          ))}
        </div>
      )}
      {after && <button type="button" className="ad-btn ad-btn-quiet" onClick={() => void more()} disabled={busy}>{t(busy ? 'Loading…' : 'Show more')}</button>}
      <ErrorNote error={error} />
      {value && <PostComments key={value} pageId={pageId} postId={value} permalink={shown.find(p => p.id === value)?.permalink} />}
    </div>
  )
}

function PostComments({ pageId, postId, permalink }: { pageId: number; postId: string; permalink?: string | null }) {
  const [comments, setComments] = React.useState<PostComment[] | null>(null)
  const [error, setError] = React.useState('')

  React.useEffect(() => {
    let live = true
    adsApi.postComments(pageId, postId)
      .then(r => { if (live) setComments(r.comments) })
      .catch(e => { if (live) { setComments([]); setError(errorText(e)) } })
    return () => { live = false }
  }, [pageId, postId])

  return (
    <section className="ad-post-comments" aria-label={t('Comments on this post')}>
      <div className="ad-row ad-row-between">
        <b className="ad-row"><MessageCircle size={16} /> {t('Comments on this post')}</b>
        {permalink && <a className="ad-row ad-small" href={permalink} target="_blank" rel="noreferrer">{t('View on Facebook')} <ExternalLink size={13} /></a>}
      </div>
      {comments === null && <p className="ad-muted ad-small">{t('Loading…')}</p>}
      {comments?.length === 0 && !error && <p className="ad-muted ad-small">{t('No comments yet')}</p>}
      {!!comments?.length && (
        <ul>
          {comments.map(c => <li key={c.id}><b dir="auto">{c.author ?? t('Facebook user')}</b> <small className="ad-muted">{formatDate(c.created_at)}</small><p dir="auto">{c.message || t('Comment without text')}</p></li>)}
        </ul>
      )}
      <ErrorNote error={error} />
    </section>
  )
}
