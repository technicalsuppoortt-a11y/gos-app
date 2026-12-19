/** The contract between the content screens and the server. The screens never assume what a platform can do:
 *  every account says it itself, so a new platform only needs a new account, not a new screen. */

export type Platform = 'facebook' | 'instagram'
export type Format = 'image' | 'video' | 'reel' | 'text'
export type MetricKey = 'views' | 'reach' | 'engagement' | 'engagement_rate' | 'followers'

/** `value: null` is never shown as zero; the reason tells the client why it is missing. */
export type Metric = { value: number | null; change?: number | null; reason?: 'unsupported' | 'no_permission' | 'not_ready' | 'no_posts' }

export type Connection = 'connected' | 'expired' | 'missing_permission'
export type Capability = 'publish' | 'delete' | 'comments' | 'private_replies' | 'messages' | 'analytics'
export type Account = {
  id: string
  platform: Platform
  name: string
  handle: string
  connection: Connection
  formats: Format[]
  capabilities: Record<Capability, 'yes' | 'no_permission' | 'unsupported'>
  limits: { caption: number; hashtags: number | null; image_types: string[]; video_types: string[] }
}

export type Media = { id: string; name: string; kind: 'image' | 'video'; mime: string; size: number; duration?: number; url: string; poster?: string }
export type Library = { items: Media[]; used_bytes: number; limit_bytes: number | null; max_file_bytes: number }

export type TargetStatus = 'waiting' | 'publishing' | 'published' | 'failed'
export type Target = {
  account_id: string
  caption?: string
  status: TargetStatus
  error?: { message: string; retryable: boolean }
  link?: string
  /** Set only when the platform confirmed the post. */
  published_at?: string
  metrics?: Partial<Record<MetricKey, Metric>>
}
export type Stage = 'draft' | 'needs_approval' | 'scheduled' | 'on_hold' | 'sent'
export type PostStatus = 'draft' | 'needs_approval' | 'scheduled' | 'on_hold' | 'publishing' | 'published' | 'partial' | 'failed'
export type Evidence = { label: string; value: string }
export type Post = {
  id: string
  caption: string
  hashtags: string[]
  /** Empty only in a draft whose type was not chosen yet. */
  format: Format | null
  media: Media[]
  targets: Target[]
  stage: Stage
  scheduled_at: string | null
  created_by: 'person' | 'agent'
  /** Why the agent suggests it and what it looked at. */
  reason?: string
  evidence?: Evidence[]
}
export type PostDraft = { id?: string; caption: string; hashtags: string[]; format: Format | null; media: Media[]; accounts: string[]; captions: Record<string, string>; scheduled_at: string | null }

export type Recommendation = { id: string; title: string; text: string; reason: string; period: string; evidence: Evidence[]; prompt: string }

export type Reply = { id: string; text: string; source: 'person' | 'agent' | 'automation'; rule?: string; private: boolean; status: 'sending' | 'sent' | 'failed'; at: string }
export type Comment = { id: string; account_id: string; post_id: string; author: string; handle: string; text: string; at: string; replies: Reply[]; suggestion?: { text: string; reason: string } }
/** The same rules Automation runs. This section shows them; they are edited there. */
export type ReplyRule = { id: string; name: string; trigger: string; enabled: boolean; account_ids: string[]; replies: number | null }

export type AgentMode = 'manual' | 'assisted' | 'automatic'
export type AgentPermission = 'write' | 'schedule' | 'publish' | 'reply'
export type AgentState = { mode: AgentMode; paused: boolean; permissions: Record<AgentPermission, boolean> }
export type AgentMessage = { id: string; role: 'user' | 'agent'; text: string; at: string; post_id?: string }
export type AgentLog = { id: string; at: string; action: string; detail: string; by: 'agent' | 'person'; status: 'done' | 'failed' }

export type OutsidePost = { caption: string; media: Media[]; link?: string }

export type Days = 7 | 30 | 90
export type Analytics = {
  since: string
  until: string
  totals: Record<MetricKey, Metric>
  daily: { date: string; views: number | null }[]
  accounts: { account_id: string; views: Metric }[]
  /** `outside` is set for a post published on the platform itself: it is not in the posts list, so it carries what is shown. */
  top: { post_id: string; account_id: string; views: Metric; engagement: Metric; outside?: OutsidePost }[]
  insights: { title: string; value: string | null; text: string }[]
  recommendations: Recommendation[]
}

export type ContentApi = {
  workspace(): Promise<{ timezone: string }>
  accounts(): Promise<Account[]>
  reconnect(accountId: string): Promise<Account>
  disconnect(accountId: string): Promise<void>
  posts(): Promise<Post[]>
  savePost(draft: PostDraft, as: 'draft' | 'schedule' | 'now'): Promise<Post>
  reschedule(postId: string, at: string): Promise<Post>
  decide(postId: string, decision: 'approve' | 'reject', at?: string): Promise<Post>
  retry(postId: string, accountId: string): Promise<Post>
  /** `published` is needed once a post is out: delete its copies on the platforms too, or keep them there. */
  deletePost(postId: string, published?: 'delete' | 'keep'): Promise<void>
  library(): Promise<Library>
  upload(file: File): Promise<Media>
  writeCaption(prompt: string): Promise<{ caption: string; hashtags: string[] }>
  comments(): Promise<Comment[]>
  reply(commentId: string, text: string, isPrivate: boolean): Promise<Comment>
  replyRules(): Promise<ReplyRule[]>
  agent(): Promise<AgentState>
  /** `holdScheduled` also takes the scheduled posts off the schedule until the client puts them back. */
  setAgent(next: AgentState, holdScheduled?: boolean): Promise<AgentState>
  messages(): Promise<AgentMessage[]>
  ask(text: string): Promise<AgentMessage[]>
  agentLog(): Promise<AgentLog[]>
  analytics(days: Days, accountId?: string): Promise<Analytics>
}
