import { gosRequest } from '../../backend/gosApi'
import { GosApiError } from '../../backend/gosTransport'
import i18n from '../../i18n/i18n'
import type { AgentLog, AgentMessage, Analytics, ContentApi, Days, Library, Metric, MetricKey, PostDraft, Recommendation } from './types'
import {
  MB, SERVER_MODE, engagement, metric, names, num, outsidePost, sum, tag, toAccount, toAgent, toComment, toMedia, toPost,
  type ApiAccount, type ApiAnalytics, type ApiComment, type ApiMedia, type ApiPost, type ApiRecommendation, type ApiRules,
} from './map'

/**
 * The content screens on the Laravel API (ai-follow-up, /api/v1/content). The screens keep their own contract
 * (types.ts); map.ts turns the server's answers into it, so the screens did not change when the server came.
 */

const LANGUAGES = ['en', 'ar', 'de', 'nl']
const language = () => { const code = (i18n.resolvedLanguage || i18n.language || 'en').slice(0, 2); return LANGUAGES.includes(code) ? code : 'en' }

/** Turns the server's field errors into one readable message, naming each account. */
async function call<T>(path: string, options?: Parameters<typeof gosRequest>[1]): Promise<T> {
  try {
    return await gosRequest<T>(path, options)
  } catch (error) {
    if (error instanceof GosApiError && error.details) {
      const lines = Object.entries(error.details).flatMap(([field, messages]) => {
        const account = /^accounts\.(\d+)$/.exec(field)?.[1]
        const list = Array.isArray(messages) ? messages.map(String) : [String(messages)]
        return list.map(m => account ? `${names.get(account) ?? 'Account'}: ${m}` : m)
      })
      if (lines.length) throw new GosApiError(lines.join('\n'), error.status, error.code, error.details)
    }
    throw error
  }
}

async function onePost(id: string): Promise<ApiPost> {
  return (await call<{ post: ApiPost }>(`/content/posts/${num(id)}`)).post
}

/** Every target sent again with a new time: PATCH replaces the whole list. */
async function moveTo(id: string, at: string): Promise<ApiPost> {
  const post = await onePost(id)
  return (await call<{ post: ApiPost }>(`/content/posts/${num(id)}`, {
    method: 'PATCH',
    body: { targets: post.targets.map(t => ({ account_id: t.account.id, text: t.text, hashtags: t.hashtags, scheduled_at: at })) },
  })).post
}

const act = (id: string, action: string, accountIds?: string[]) =>
  call<{ post: ApiPost }>(`/content/posts/${num(id)}/${action}`, { method: 'POST', body: accountIds ? { account_ids: accountIds.map(num) } : {} }).then(r => toPost(r.post))

/** The chat lives for this visit: the server answers each question with the history sent to it. */
let conversation: AgentMessage[] = []

/** True when the server answered that it has no content API yet (it was not deployed). */
let missing = false
export const contentNotDeployed = () => missing

/* ---------------------------------------------------------------- the API */

export const httpApi: ContentApi = {
  async workspace() {
    const rules = await call<{ rules: ApiRules }>('/content/agent/rules').catch(() => null)
    const browser = Intl.DateTimeFormat().resolvedOptions().timeZone
    return { timezone: rules && rules.rules.timezone !== 'UTC' ? rules.rules.timezone : browser }
  },

  async accounts() {
    try {
      const accounts = (await call<{ accounts: ApiAccount[] }>('/content/accounts')).accounts.map(toAccount)
      missing = false
      return accounts
    } catch (error) {
      missing = error instanceof GosApiError && error.status === 404
      throw error
    }
  },
  async reconnect(accountId) {
    // Connecting happens on the Integrations page; here the permissions are read again from Meta.
    const account = (await call<{ accounts: ApiAccount[] }>('/content/accounts/refresh', { method: 'POST', body: {} })).accounts.map(toAccount).find(a => a.id === accountId)
    if (!account || account.connection === 'expired') throw new Error('Connect the account again from the Integrations page, then come back.')
    return account
  },
  async disconnect() {
    // The Page also carries the Inbox and Automation, so it is disconnected where all of them are shown.
    throw new Error('Disconnect the account from the Integrations page: it is also used by the Inbox and Automation.')
  },

  async posts() {
    const remote = (await call<{ posts: ApiPost[] }>('/content/posts?per_page=100')).posts.map(toPost)
    try {
      const raw = window.localStorage.getItem('gos.content.local-drafts.v1')
      const localDrafts = raw ? (JSON.parse(raw) as import('./types').Post[]) : []
      if (Array.isArray(localDrafts) && localDrafts.length) {
        const remoteIds = new Set(remote.map(p => p.id))
        const missing = localDrafts.filter(d => d && d.id && !remoteIds.has(d.id))
        if (missing.length) return [...missing, ...remote]
      }
    } catch { /* ignore storage errors */ }
    return remote
  },
  async savePost(draft: PostDraft, as) {
    const when = as === 'now' ? new Date().toISOString() : draft.scheduled_at
    const hashtags = draft.hashtags.map(tag).filter(Boolean)
    const body = {
      type: draft.format === 'reel' ? 'reel' : 'post',
      text: draft.caption,
      media_ids: draft.format === 'text' ? [] : draft.media.map(m => num(m.id)),
      targets: draft.accounts.map(id => ({ account_id: num(id), text: draft.captions[id] ?? null, hashtags: hashtags.length ? hashtags : null, scheduled_at: when })),
    }
    const saved = (await call<{ post: ApiPost }>(draft.id ? `/content/posts/${num(draft.id)}` : '/content/posts', { method: draft.id ? 'PATCH' : 'POST', body })).post
    if (as === 'draft') {
      const mapped = { ...toPost(saved), stage: 'draft' as const }
      try {
        const raw = window.localStorage.getItem('gos.content.local-drafts.v1')
        const prev = raw ? (JSON.parse(raw) as import('./types').Post[]) : []
        const next = [mapped, ...(Array.isArray(prev) ? prev.filter(p => p.id !== mapped.id) : [])].slice(0, 50)
        window.localStorage.setItem('gos.content.local-drafts.v1', JSON.stringify(next))
      } catch { /* ignore storage errors */ }
      return mapped
    }
    try {
      const raw = window.localStorage.getItem('gos.content.local-drafts.v1')
      if (raw) {
        const prev = JSON.parse(raw) as import('./types').Post[]
        if (Array.isArray(prev)) {
          window.localStorage.setItem('gos.content.local-drafts.v1', JSON.stringify(prev.filter(p => p.id !== String(saved.id))))
        }
      }
    } catch { /* ignore */ }
    return act(String(saved.id), as === 'now' ? 'publish_now' : 'schedule')
  },
  async reschedule(postId, at) {
    return toPost(await moveTo(postId, at))
  },
  async decide(postId, decision, at) {
    if (decision === 'reject') return act(postId, 'cancel')
    if (at) await moveTo(postId, at)
    return act(postId, 'approve')
  },
  retry: (postId, accountId) => act(postId, 'retry', [accountId]),
  async deletePost(postId, published) {
    await call(`/content/posts/${num(postId)}${published ? `?published=${published}` : ''}`, { method: 'DELETE' })
    try {
      const raw = window.localStorage.getItem('gos.content.local-drafts.v1')
      if (raw) {
        const prev = JSON.parse(raw) as import('./types').Post[]
        if (Array.isArray(prev)) {
          window.localStorage.setItem('gos.content.local-drafts.v1', JSON.stringify(prev.filter(p => p.id !== String(postId))))
        }
      }
    } catch { /* ignore storage errors */ }
  },

  async library() {
    const r = await call<{ media: ApiMedia[]; usage: { used_bytes: number; quota_bytes: number | null }; limits: { image: { max_bytes: number }; video: { max_bytes: number }; server_upload_max_bytes: number } }>('/content/media?per_page=100')
    const largest = Math.max(r.limits.image.max_bytes, r.limits.video.max_bytes)
    const library: Library = { items: r.media.map(toMedia), used_bytes: r.usage.used_bytes, limit_bytes: r.usage.quota_bytes, max_file_bytes: Math.min(largest, r.limits.server_upload_max_bytes || 100 * MB) }
    return library
  },
  async upload(file) {
    const form = new FormData()
    form.append('file', file)
    return toMedia((await call<{ media: ApiMedia }>('/content/media', { method: 'POST', body: form })).media)
  },
  async writeCaption(prompt) {
    const r = await call<{ drafts: Record<string, { text: string; hashtags: string[] }> }>('/content/writer', { method: 'POST', body: { brief: prompt, platforms: ['instagram'], language: language() } })
    const draft = r.drafts.instagram
    return { caption: draft.text, hashtags: draft.hashtags.map(h => `#${h}`) }
  },

  async comments() {
    const r = await call<{ comments: ApiComment[] }>('/content/comments?per_page=100')
    return r.comments.map(toComment)
  },
  async reply(commentId, text, isPrivate) {
    const id = encodeURIComponent(commentId)
    await call(`/inbox/comments/${id}/${isPrivate ? 'private-reply' : 'replies'}`, { method: 'POST', body: { message: text } })
    return toComment((await call<{ comment: ApiComment }>(`/inbox/comments/${id}`)).comment)
  },
  // Reply rules are Automation's; this section has no rules of its own to list yet.
  replyRules: async () => [],

  async agent() {
    return toAgent((await call<{ rules: ApiRules }>('/content/agent/rules')).rules)
  },
  async setAgent(next, holdScheduled) {
    const rules = (await call<{ rules: ApiRules }>('/content/agent/rules', { method: 'PUT', body: { mode: SERVER_MODE[next.mode], paused: next.paused } })).rules
    if (holdScheduled) {
      const posts = (await call<{ posts: ApiPost[] }>('/content/posts?per_page=100')).posts
      for (const p of posts.filter(p => p.source === 'agent' && p.targets.some(t => t.status === 'scheduled'))) await act(String(p.id), 'pause')
    }
    return toAgent(rules)
  },
  messages: async () => conversation,
  async ask(text) {
    const now = () => new Date().toISOString()
    conversation = [...conversation, { id: `u${conversation.length}`, role: 'user', text, at: now() }]
    const history = conversation.map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text })).slice(-20)
    const r = await call<{ reply: string }>('/content/agent/chat', { method: 'POST', body: { messages: history } })
    conversation = [...conversation, { id: `a${conversation.length}`, role: 'agent', text: r.reply, at: now() }]
    return conversation
  },
  async agentLog() {
    const r = await call<{ recommendations: ApiRecommendation[] }>('/content/agent/recommendations')
    const action: Record<string, string> = { pending: 'Suggested a post', accepted: 'Suggestion accepted', dismissed: 'Suggestion dismissed', applied: 'Planned a post' }
    return r.recommendations.map((x): AgentLog => ({
      id: String(x.id), at: x.decided_at ?? x.created_at ?? '', action: action[x.status] ?? x.status, detail: x.title,
      by: x.decided_by && x.decided_by !== 'content-agent' ? 'person' : 'agent', status: 'done',
    }))
  },

  async analytics(days: Days, accountId?: string) {
    const until = new Date(), since = new Date(until.getTime() - (days - 1) * 864e5)
    const query = new URLSearchParams({ from: since.toISOString().slice(0, 10), to: until.toISOString().slice(0, 10), ...(accountId ? { account_id: String(num(accountId)) } : {}) })
    const [r, recs] = await Promise.all([
      call<ApiAnalytics>(`/content/analytics?${query}`),
      call<{ recommendations: ApiRecommendation[] }>('/content/agent/recommendations?status=pending').catch(() => ({ recommendations: [] })),
    ])
    const reach = r.totals.reach, eng = engagement(r.totals)
    const missing: Metric['reason'] = r.posts.length ? 'not_ready' : 'no_posts'
    const totals: Record<MetricKey, Metric> = {
      views: metric(r.totals.views, missing), reach: metric(reach, missing), engagement: metric(eng, missing),
      engagement_rate: metric(reach && eng !== null ? Math.round((eng / reach) * 1000) / 10 : null, missing),
      followers: { value: null, reason: 'unsupported' },
    }
    const daily = new Map<string, number | null>()
    for (let d = 0; d < days; d++) daily.set(new Date(since.getTime() + d * 864e5).toISOString().slice(0, 10), null)
    const perAccount = new Map<string, number | null>()
    for (const p of r.posts) {
      const day = p.published_at?.slice(0, 10)
      if (day && daily.has(day) && p.metrics.views !== null) daily.set(day, (daily.get(day) ?? 0) + p.metrics.views)
      const key = String(p.account_id)
      perAccount.set(key, sum(perAccount.get(key) ?? null, p.metrics.views))
    }
    const top = [...r.posts].sort((a, b) => (b.metrics.views ?? -1) - (a.metrics.views ?? -1)).slice(0, 5)
    const recommendations: Recommendation[] = recs.recommendations.map(x => ({
      id: String(x.id), title: x.title, text: x.data.text ?? '', reason: x.reason, period: `${days}`, evidence: [], prompt: x.title,
    }))
    const result: Analytics = {
      since: since.toISOString().slice(0, 10), until: until.toISOString().slice(0, 10), totals,
      daily: [...daily].map(([date, views]) => ({ date, views })),
      accounts: [...perAccount].map(([account_id, views]) => ({ account_id, views: metric(views) })),
      top: top.map(p => ({ post_id: String(p.post_id), account_id: String(p.account_id), views: metric(p.metrics.views), engagement: metric(engagement(p.metrics)), outside: outsidePost(p) })),
      insights: [], recommendations,
    }
    return result
  },
}

