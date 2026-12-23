import type {
  Account, AgentMode, AgentState, Capability, Comment, Format, Media, Metric, OutsidePost, Post, Reply, Stage, Target,
} from './types'

/** The server's answers turned into the screens' contract (types.ts). No requests here, so tests can load it. */

/* ---------------------------------------------------------------- server shapes */

export type Availability = { available: boolean | null; reason: string | null; missing_permissions: string[] }
export type ApiAccount = {
  id: number; platform: string; name: string; status: 'connected' | 'reconnect_required' | 'disconnected'; external_id: string
  capabilities: Record<'publish' | 'comments' | 'analytics', Availability> & { delete?: Availability }
}
export type ApiMedia = { id: number; kind: 'image' | 'video'; name: string; mime: string; size: number; duration_ms: number | null; url: string }
export type ApiTarget = {
  id: number; account: { id: number; platform: string; name: string; status: string }; text: string | null; hashtags: string[] | null
  status: string; scheduled_at: string | null; platform_post_id: string | null; permalink: string | null; published_at: string | null
  error: { code: string; message: string } | null
}
export type ApiPost = { id: number; type: 'post' | 'reel' | 'story'; text: string | null; status: string; source: string; media: ApiMedia[]; targets: ApiTarget[] }
export type ApiComment = {
  id: string; channel: string; post_id: string | null; video_id?: string | null; route_key?: string | null; from: { id: string | null; name: string | null; is_page: boolean }
  message: string; status: string; created_at: string | null; replies?: ApiComment[]; dm?: unknown
}
export type ApiRules = { mode: 'off' | 'suggest' | 'approve' | 'auto'; paused: boolean; timezone: string }
export type ApiRecommendation = { id: number; status: string; title: string; reason: string; data: { text?: string; scheduled_at?: string }; post_id: number | null; decided_by: string | null; decided_at: string | null; created_at: string | null }
export type Numbers = Record<'reach' | 'views' | 'reactions' | 'comments' | 'shares' | 'saves', number | null>
export type ApiAnalytics = { totals: Numbers; posts: { post_id: number; account_id: number; published_at: string | null; metrics: Numbers; source?: string; text?: string; preview_url?: string | null; permalink?: string | null }[] }

/* ---------------------------------------------------------------- helpers */

export const MB = 1024 * 1024
export const FORMATS: Record<string, Format[]> = { facebook: ['image', 'video', 'reel', 'text'], instagram: ['image', 'video', 'reel'] }
export const LIMITS: Record<string, Account['limits']> = {
  facebook: { caption: 63206, hashtags: null, image_types: ['image/jpeg', 'image/png', 'image/webp'], video_types: ['video/mp4', 'video/quicktime'] },
  instagram: { caption: 2200, hashtags: 30, image_types: ['image/jpeg', 'image/png', 'image/webp'], video_types: ['video/mp4', 'video/quicktime'] },
}
export const num = (id: string) => Number(id)
export const tag = (word: string) => word.replace(/^#+/, '')

/** Account names for the error that names accounts by id ("accounts.5"), filled by accounts(). */
export const names = new Map<string, string>()
/** "{channel}:{external id}" → account id, for comments. */
export const routes = new Map<string, string>()
/** Meta's post id → our post id, for comments and analytics. */
export const platformPosts = new Map<string, string>()

function capability(a: Availability | undefined): 'yes' | 'no_permission' | 'unsupported' {
  // Not known yet (null) counts as yes: the server checks again before anything goes out.
  return !a || a.available !== false ? 'yes' : 'no_permission'
}

export function toAccount(a: ApiAccount): Account {
  const id = String(a.id)
  names.set(id, a.name)
  routes.set(`${a.platform === 'instagram' ? 'instagram' : 'messenger'}:${a.external_id}`, id)
  const publish = capability(a.capabilities.publish)
  const comments = capability(a.capabilities.comments)
  const capabilities: Record<Capability, 'yes' | 'no_permission' | 'unsupported'> = {
    publish, delete: capability(a.capabilities.delete), comments, private_replies: comments, messages: comments, analytics: capability(a.capabilities.analytics),
  }
  return {
    id, platform: a.platform === 'instagram' ? 'instagram' : 'facebook', name: a.name, handle: a.name,
    connection: a.status === 'connected' ? (publish === 'yes' ? 'connected' : 'missing_permission') : 'expired',
    formats: FORMATS[a.platform] ?? [], capabilities, limits: LIMITS[a.platform] ?? LIMITS.facebook,
  }
}

export const toMedia = (m: ApiMedia): Media => ({
  id: String(m.id), name: m.name, kind: m.kind, mime: m.mime, size: m.size, url: m.url,
  ...(m.duration_ms ? { duration: Math.round(m.duration_ms / 1000) } : {}),
})

const WAITING = ['draft', 'needs_approval', 'scheduled', 'paused', 'cancelled']
export function toTarget(t: ApiTarget): Target {
  const accountId = String(t.account.id)
  if (t.status === 'published') return { account_id: accountId, caption: t.text ?? undefined, status: 'published', link: t.permalink ?? undefined, published_at: t.published_at ?? undefined }
  if (t.status === 'failed' || t.status === 'needs_check') {
    const message = t.status === 'needs_check'
      ? 'Meta did not confirm whether this went out. Check the account, then confirm, or retry to ask Meta again.'
      : t.error?.message ?? 'Publishing failed.'
    return { account_id: accountId, caption: t.text ?? undefined, status: 'failed', error: { message, retryable: true } }
  }
  return { account_id: accountId, caption: t.text ?? undefined, status: t.status === 'publishing' ? 'publishing' : 'waiting' }
}

export function stageOf(statuses: string[], fallbackStatus?: string): Stage {
  if (!statuses.length && fallbackStatus) {
    const norm = fallbackStatus.trim().toLowerCase();
    if (norm === 'draft') return 'draft';
    if (norm === 'needs_approval' || norm === 'pending_approval') return 'needs_approval';
    if (norm === 'scheduled') return 'scheduled';
    if (norm === 'paused' || norm === 'on_hold') return 'on_hold';
    if (['published', 'partial', 'sent', 'completed'].includes(norm)) return 'sent';
    return 'draft';
  }
  if (statuses.some(s => !WAITING.includes(s))) return 'sent'
  if (statuses.includes('needs_approval')) return 'needs_approval'
  if (statuses.includes('scheduled')) return 'scheduled'
  if (statuses.includes('paused')) return 'on_hold'
  return 'draft'
}

export function toPost(p: ApiPost): Post {
  const id = String(p.id)
  for (const t of p.targets) if (t.platform_post_id) platformPosts.set(t.platform_post_id, id)
  const times = p.targets.map(t => t.scheduled_at).filter((x): x is string => !!x).sort()
  const format: Format | null = p.type === 'reel' ? 'reel' : p.media.some(m => m.kind === 'video') ? 'video' : p.media.length ? 'image' : 'text'
  return {
    id, caption: p.text ?? '', hashtags: (p.targets[0]?.hashtags ?? []).map(h => `#${h}`), format,
    media: p.media.map(toMedia), targets: p.targets.map(toTarget), stage: stageOf(p.targets.map(t => t.status), p.status),
    scheduled_at: times[0] ?? null, created_by: p.source === 'agent' ? 'agent' : 'person',
  }
}

/* ---------------------------------------------------------------- agent */

export const MODE: Record<ApiRules['mode'], AgentMode> = { off: 'manual', suggest: 'manual', approve: 'assisted', auto: 'automatic' }
export const SERVER_MODE: Record<AgentMode, ApiRules['mode']> = { manual: 'suggest', assisted: 'approve', automatic: 'auto' }
export const toAgent = (r: ApiRules): AgentState => ({
  mode: MODE[r.mode], paused: r.paused || r.mode === 'off',
  permissions: { write: true, schedule: r.mode === 'approve' || r.mode === 'auto', publish: r.mode === 'auto', reply: false },
})
/* ---------------------------------------------------------------- analytics */

export const metric = (value: number | null | undefined, reason: Metric['reason'] = 'not_ready'): Metric => value === null || value === undefined ? { value: null, reason } : { value }
export const sum = (...values: (number | null)[]) => values.some(v => v !== null) ? values.reduce<number>((a, v) => a + (v ?? 0), 0) : null
export const engagement = (n: Numbers) => sum(n.reactions, n.comments, n.shares, n.saves)

/** A post published on the platform itself, with the picture Meta gives for it. */
export function outsidePost(p: ApiAnalytics['posts'][number]): OutsidePost | undefined {
  if (p.source !== 'platform') return undefined
  return {
    caption: p.text ?? '', link: p.permalink ?? undefined,
    media: p.preview_url ? [{ id: `outside-${p.post_id}`, name: '', kind: 'image', mime: 'image/jpeg', size: 0, url: p.preview_url }] : [],
  }
}

export function toComment(c: ApiComment): Comment {
  const replies: Reply[] = (c.replies ?? []).map(r => ({
    id: r.id, text: r.message, source: 'person', private: false, status: 'sent', at: r.created_at ?? '',
  }))
  return {
    id: c.id, account_id: (c.route_key && routes.get(c.route_key)) || '', post_id: (c.post_id && platformPosts.get(c.post_id)) || (c.video_id && platformPosts.get(c.video_id)) || '',
    author: c.from.name ?? '', handle: c.from.name ?? '', text: c.message, at: c.created_at ?? '', replies,
  }
}
