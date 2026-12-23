import { gosApiOrigin, gosRequest } from '../../backend/gosApi'

/**
 * AI Meta Ads Manager on the Laravel API (ai-follow-up, app/Ads).
 * Every path here is under /api/v1/ads and is scoped to the signed-in workspace
 * by the API itself; no Meta token ever reaches the browser.
 */

export type ConnectStatus = { configured: boolean; redirect_uri: string | null; uses_business_login: boolean }

export type Connection = {
  id: number
  business_id: string | null
  business_name: string | null
  token_type: string
  token_expires_at: string | null
  status: string
  last_error: string | null
  created_at: string | null
}

export type Business = { id: string; name: string }
export type AvailableAccount = { id: string; name?: string | null; currency?: string | null; account_status?: number | null }

export type Account = {
  id: number
  meta_id: string
  name: string
  currency: string
  timezone: string | null
  account_status: number | null
  enabled: boolean
  spend_cap: number | null
  synced_at: string | null
  insights_synced_at: string | null
  throttled_until: string | null
  connection_status: string | null
}

export type Metrics = {
  impressions: number
  reach: number | null
  frequency: number | null
  clicks: number
  link_clicks: number
  spend: number
  leads: number
  purchases: number
  purchase_value: number
  results: number
  ctr: number | null
  cpc: number | null
  cpm: number | null
  cost_per_result: number | null
  conversion_rate: number | null
  roas: number | null
  /** Absent on an API older than the extra columns. */
  landing_page_views?: number | null
  cost_per_landing_page_view?: number | null
  cost_per_link_click?: number | null
  link_ctr?: number | null
  days: number
}

export type Level = 'campaign' | 'adset' | 'ad'
export type Period = 'last_7d' | 'last_14d' | 'last_30d'

export type StructureRow = {
  id: string
  name: string
  status: string | null
  effective_status: string | null
  campaign_id: string | null
  ad_set_id: string | null
  daily_budget: number | null
  lifetime_budget: number | null
  creative: Record<string, unknown> | null
  objective?: string | null
  optimization_goal?: string | null
  targeting?: Record<string, unknown> | null
  learning_stage?: string | null
  ends_at?: string | null
  /** Such as "7d_click_1d_view", or "mixed" when a campaign's ad sets differ. */
  attribution_setting?: string | null
  metrics: Metrics
}

export type Structure = {
  level: Level
  currency: string
  period: { since: string; until: string }
  pagination?: { page: number; per_page: number; total: number; pages: number }
  rows: StructureRow[]
}

export type Insights = {
  currency: string
  period: { since: string; until: string }
  comparison: { current: Metrics; previous: Metrics; change: Record<string, number | null> }
  daily: ({ date: string } & Metrics)[]
}

export type Recommendation = {
  id: number
  ad_account_id: number
  action: string
  target_level: string
  target_meta_id: string
  params: Record<string, any> | null
  reason: string
  evidence: Record<string, any> | null
  guardrail_violations: string[] | Record<string, any> | null
  status: 'pending' | 'approved' | 'executing' | 'rejected' | 'executed' | 'failed' | 'blocked' | 'expired'
  proposal?: string | null
  observation?: string | null
  expected_impact?: string | null
  confidence?: 'low' | 'medium' | 'high' | null
  needs_approval?: boolean
  outcome?: Record<string, any> | null
  decided_by: string | null
  decided_at: string | null
  created_at: string | null
}

export type ExecutionLog = {
  id: number
  ad_account_id: number
  recommendation_id: number | null
  source: 'user' | 'approval' | 'auto'
  actor: string | null
  action: string
  target_level: string
  target_meta_id: string | null
  params: Record<string, any> | null
  before: Record<string, any> | null
  after: Record<string, any> | null
  status: 'pending' | 'succeeded' | 'failed'
  error: string | null
  created_at: string | null
  revert_of_id?: number | null
  reverted_by_id?: number | null
  reverted_at?: string | null
}

export type Mode = 'analysis_only' | 'approval_required' | 'autonomous'
export type ActionKind = 'pause_ad' | 'pause_adset' | 'pause_campaign' | 'activate' | 'update_budget' | 'update_settings' | 'audience_edit' | 'duplicate' | 'create' | 'add_rule'
export type AutomationRule = {
  id?: string
  name: string
  kind: 'scale' | 'increase' | 'decrease' | 'stop_loss' | 'crm_quality'
  level: Level
  metric: string
  operator: '>' | '>=' | '<' | '<='
  threshold: number
  window_days?: number
  min_spend?: number
  min_results?: number
  change_percent?: number | null
  enabled?: boolean
  source?: 'user' | 'ai'
}
export type Rules = {
  mode: Mode
  kill_switch?: boolean
  risk_level?: 'low' | 'medium' | 'high'
  monthly_budget_cap?: number | null
  max_cost_per_result?: number | null
  allow_audience_edits?: boolean
  allow_pause_campaigns?: boolean
  always_require_approval?: ActionKind[]
  automation_rules?: AutomationRule[]
  crm_quality?: { min_qualified_rate?: number; min_leads?: number; budget_cut_percent?: number; window_days?: number } | null
  max_budget_increase_percent: number
  max_budget_decrease_percent: number
  max_daily_budget: number | null
  min_spend_before_pause: number | null
  target_cost_per_result: number | null
  min_results_for_decision: number
  min_impressions_for_decision: number
  cooldown_hours: number
  learning_phase_days: number
  allow_create_campaigns: boolean
  auto_actions: ActionKind[]
  [key: string]: unknown
}

export type AskAnswer = { run_id: number; answer: string; recommendations: Recommendation[] }
export type Pixel = { meta_id: string; name: string | null; last_fired_at: string | null }
export type Page = { id: number; meta_id: string; name: string | null; leads_subscribed_at: string | null; [key: string]: unknown }
export type AdLead = {
  id: number
  meta_id: string
  page_meta_id: string
  form_meta_id: string | null
  ad_meta_id: string | null
  ad_set_meta_id: string | null
  campaign_meta_id: string | null
  platform: string | null
  is_organic: boolean
  fields: Record<string, string>
  meta_created_at: string | null
}

export type MetricValue = { value: number | null; source: 'meta' | 'crm' | 'derived' }
export type AnalyticsSummary = {
  level: string
  object_id: string | null
  currency: string
  period: { since: string; until: string }
  previous_period: { since: string; until: string }
  metrics: Record<string, MetricValue>
  previous: Record<string, MetricValue>
  change_percent: Record<string, number | null>
  funnel: ({ step: string } & MetricValue)[]
  series: { sources: Record<string, string>; days: ({ date: string } & Record<string, number>)[] }
  attribution: { model: string; crm_cohort: string }
  data: { insights_synced_at: string | null; crm_synced_at: string | null }
}
export type Breakdown = { level: string; currency: string; period: { since: string; until: string }; rows: { id: string; name: string | null; metrics: Record<string, MetricValue> }[] }
export type PeriodQuery = { period: Period | 'custom'; since?: string; until?: string }

export type Conversation = { id: number; ad_account_id: number; title: string | null; created_by: string | null; last_message_at: string | null; created_at: string | null }
export type ChatMessage = {
  id: number; conversation_id: number; role: 'user' | 'assistant' | 'event'; content: string; author: string | null
  media_ids: number[] | null; recommendation_ids: number[] | null; draft_ids: number[] | null; created_at: string | null
}
export type Media = { id: number; kind: 'image' | 'video'; original_name: string; mime: string; size: number; analysis: { summary?: string } | null; created_at: string | null }
export type Draft = { id: number; ad_account_id: number; kind: 'copy' | 'blueprint'; title: string | null; status: 'draft' | 'publishing' | 'published' | 'failed'; payload: Record<string, any>; result: Record<string, any> | null; created_at: string | null; updated_at: string | null }
export type Blueprint = { campaign: Record<string, any>; ad_set: Record<string, any>; ad: Record<string, any> & { creative: Record<string, any> } }
export type BlueprintCheck = { ready: boolean; missing: { field: string; message: string }[]; permissions: { required: string[]; missing: string[] }; warnings: string[] }
export type BulkResult = { results: { target_id: string; ok: boolean; status?: string; error?: string; message?: string }[]; succeeded: number; failed: number }
export type Alert = { id: number; ad_account_id: number | null; severity: 'info' | 'warning' | 'critical'; title: string; body?: string | null; data: Record<string, any> | null; read_at: string | null; created_at: string | null }
export type DailyReport = { id: number; ad_account_id: number; date: string; status: 'ok' | 'warning' | 'failed'; report: Record<string, any> | null }
export type Features = Record<string, { available: boolean; missing_permissions: string[] }>

export type ActionBody = {
  action: 'set_status' | 'update_budget' | 'rename' | 'update_settings' | 'duplicate'
  level: Level
  target_id: string
  params: Record<string, unknown>
}

const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') search.set(key, String(value))
  const text = search.toString()
  return text ? `?${text}` : ''
}

/** Each change carries its own key, so a double click cannot run twice on Meta. */
export const idempotencyKey = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

export type RevertPreview = { revertible: boolean; reason: string | null; action: { action: string; level: string; target_id: string; params: Record<string, any> } | null; skipped: string[] }
export type LeadForm = { id: string; name: string; status: string; locale: string | null; leads_count: number | null; created_time: string | null }
export type PagePost = { id: string; message: string | null; picture: string | null; permalink: string | null; created_at: string | null; is_video: boolean; can_promote: boolean }
export type PostComment = { id: string; author: string | null; message: string | null; created_at: string | null }
export type ImpactWindow = { since: string; until: string } & Record<string, any>
export type ImpactAction = {
  execution_id: number; date: string; source: 'approval' | 'auto'; action: string; level: string; target_id: string | null; params: Record<string, any> | null
  recommendation_id: number | null; reverted: boolean; days_in_effect: number; before_7d: Record<string, any> | null; after: Record<string, any> | null; spend_saved: number | null; extra_spend: number | null
}
export type AgentImpact = {
  totals: { agent_actions: number; auto_executed: number; approved: number; estimated_spend_saved: number; estimated_extra_spend: number }
  series: { date: string; spend: number | null; results: number | null; cost_per_result: number | null; agent_actions: number }[]
  before_after: { first_action_date: string; before: ImpactWindow; after: ImpactWindow } | null
  actions: ImpactAction[]
  definitions?: Record<string, string> | string[] | string
  currency?: string
}
export type ChannelTotals = Record<string, number | null>
export type MarketingSummary = {
  period: { since: string; until: string } | string
  channels: { channel: string; accounts: { account_id: number; name: string; currency: string; metrics: ChannelTotals }[]; totals_by_currency: Record<string, ChannelTotals> }[]
  totals_by_currency: Record<string, ChannelTotals>
}
export type AdsRole = 'admin' | 'manager' | 'analyst' | 'viewer'
export type RolesInfo = {
  my_role: AdsRole; abilities: Record<AdsRole, string[]>; roles_enabled: boolean
  members: { firebase_uid: string; name: string | null; email: string | null; ads_role: AdsRole | null; assigned: boolean }[]
}
export type NotificationPrefs = { types: Record<string, { in_app: boolean; email: boolean }>; available?: { types: string[]; channels: string[] } }

export const adsApi = {
  connectStatus: () => gosRequest<ConnectStatus>('/ads/connect/status'),
  connections: () => gosRequest<{ connections: Connection[] }>('/ads/connections').then(r => r.connections),
  loginUrl: (origin: string, connectionId?: number) =>
    gosRequest<{ url: string }>('/ads/connect/login-url', { method: 'POST', body: { origin, connection_id: connectionId ?? null } }).then(r => r.url),
  businesses: (connectionId: number) =>
    gosRequest<{ businesses: Business[] }>(`/ads/connections/${connectionId}/businesses`).then(r => r.businesses),
  availableAccounts: (connectionId: number, businessId?: string) =>
    gosRequest<{ ad_accounts: AvailableAccount[] }>(`/ads/connections/${connectionId}/ad-accounts${query({ business_id: businessId })}`).then(r => r.ad_accounts),
  linkAccounts: (connectionId: number, accountIds: string[], businessId?: string) =>
    gosRequest<{ accounts: { id: number; meta_id: string; name: string }[] }>(`/ads/connections/${connectionId}/ad-accounts`, {
      method: 'POST', body: { account_ids: accountIds, business_id: businessId ?? null },
    }).then(r => r.accounts),
  disconnect: (connectionId: number) => gosRequest(`/ads/connections/${connectionId}`, { method: 'DELETE' }),

  accounts: () => gosRequest<{ accounts: Account[] }>('/ads/accounts').then(r => r.accounts),
  setAccountEnabled: (accountId: number, enabled: boolean) =>
    gosRequest<{ account: Account }>(`/ads/accounts/${accountId}`, { method: 'PATCH', body: { enabled } }).then(r => r.account),
  syncNow: (accountId: number) =>
    gosRequest<{ synced_at: string | null; insights_synced_at: string | null }>(`/ads/accounts/${accountId}/sync`, { method: 'POST', body: {} }),

  structure: (accountId: number, level: Level, period: Period, filters: { campaign_id?: string; ad_set_id?: string } = {}) =>
    gosRequest<Structure>(`/ads/accounts/${accountId}/structure${query({ level, period, ...filters })}`),
  insights: (accountId: number, period: PeriodQuery, target: { level?: 'account' | Level; object_id?: string } = {}) =>
    gosRequest<Insights>(`/ads/accounts/${accountId}/insights${query({ ...period, level: target.level ?? 'account', object_id: target.object_id })}`),
  pixels: (accountId: number) => gosRequest<{ pixels: Pixel[] }>(`/ads/accounts/${accountId}/pixels`).then(r => r.pixels),

  act: (accountId: number, body: ActionBody) =>
    gosRequest<{ execution: ExecutionLog }>(`/ads/accounts/${accountId}/actions`, {
      method: 'POST', body: { ...body, idempotency_key: idempotencyKey() },
    }).then(r => r.execution),

  rules: (accountId: number) => gosRequest<{ rules: Rules }>(`/ads/accounts/${accountId}/rules`).then(r => r.rules),
  saveRules: (accountId: number, rules: Partial<Rules>) =>
    gosRequest<{ rules: Rules }>(`/ads/accounts/${accountId}/rules`, { method: 'PUT', body: rules }).then(r => r.rules),

  ask: (accountId: number, message: string, history: { role: 'user' | 'assistant'; content: string }[] = []) =>
    gosRequest<AskAnswer>(`/ads/accounts/${accountId}/ai`, { method: 'POST', body: { message, history: history.slice(-20) } }),

  recommendations: (filters: { status?: string; account_id?: number } = {}) =>
    gosRequest<{ recommendations: Recommendation[] }>(`/ads/recommendations${query(filters)}`).then(r => r.recommendations),
  decide: (recommendationId: number, decision: 'approve' | 'reject') =>
    gosRequest<{ recommendation: Recommendation }>(`/ads/recommendations/${recommendationId}/decision`, { method: 'POST', body: { decision } }).then(r => r.recommendation),

  logs: (accountId?: number) =>
    gosRequest<{ logs: ExecutionLog[] }>(`/ads/logs${query({ account_id: accountId })}`).then(r => r.logs),

  killSwitch: (accountId: number, enabled: boolean) =>
    gosRequest<{ rules: Rules }>(`/ads/accounts/${accountId}/kill-switch`, { method: 'POST', body: { enabled } }).then(r => r.rules),
  decideWithParams: (recommendationId: number, decision: 'approve' | 'reject', params?: Record<string, unknown>) =>
    gosRequest<{ recommendation: Recommendation }>(`/ads/recommendations/${recommendationId}/decision`, { method: 'POST', body: { decision, ...(params ? { params } : {}) } }).then(r => r.recommendation),

  bulk: (accountId: number, body: { action: 'set_status' | 'update_budget' | 'update_settings' | 'duplicate'; level: Level; target_ids: string[]; params?: Record<string, unknown> }) =>
    gosRequest<BulkResult>(`/ads/accounts/${accountId}/actions/bulk`, { method: 'POST', body: { ...body, idempotency_key: idempotencyKey() } }),
  structurePage: (accountId: number, level: Level, q: PeriodQuery, f: { q?: string; status?: string; objective?: string; sort?: string; direction?: 'asc' | 'desc'; page?: number; per_page?: number; campaign_id?: string; ad_set_id?: string } = {}) =>
    gosRequest<Structure>(`/ads/accounts/${accountId}/structure${query({ level, ...q, ...f })}`),
  validateBlueprint: (accountId: number, bp: Blueprint) =>
    gosRequest<{ check: BlueprintCheck }>(`/ads/accounts/${accountId}/blueprints/validate`, { method: 'POST', body: bp }).then(r => r.check),
  publishBlueprint: (accountId: number, bp: Blueprint) =>
    gosRequest<{ draft: Draft }>(`/ads/accounts/${accountId}/blueprints/publish`, { method: 'POST', body: { ...bp, idempotency_key: idempotencyKey() } }).then(r => r.draft),
  drafts: (accountId: number, kind?: 'copy' | 'blueprint') =>
    gosRequest<{ drafts: Draft[] }>(`/ads/accounts/${accountId}/drafts${query({ kind })}`).then(r => r.drafts),
  saveDraft: (draftId: number, payload: Record<string, unknown>, title?: string) =>
    gosRequest<{ draft: Draft }>(`/ads/drafts/${draftId}`, { method: 'PUT', body: { payload, ...(title ? { title } : {}) } }).then(r => r.draft),
  deleteDraft: (draftId: number) => gosRequest(`/ads/drafts/${draftId}`, { method: 'DELETE' }),
  publishDraft: (draftId: number) => gosRequest<{ draft: Draft }>(`/ads/drafts/${draftId}/publish`, { method: 'POST', body: { idempotency_key: idempotencyKey() } }).then(r => r.draft),
  createDraft: (accountId: number, payload: Record<string, unknown>, title?: string, kind: 'blueprint' | 'copy' = 'blueprint') =>
    gosRequest<{ draft: Draft }>(`/ads/accounts/${accountId}/drafts`, { method: 'POST', body: { payload, kind, ...(title ? { title } : {}) } }).then(r => r.draft),
  revertPreview: (logId: number) => gosRequest<{ revert: RevertPreview }>(`/ads/logs/${logId}/revert`).then(r => r.revert),
  revert: (logId: number, force = false) => gosRequest<{ undo: ExecutionLog; original: ExecutionLog }>(`/ads/logs/${logId}/revert`, { method: 'POST', body: { force } }),
  agentImpact: (accountId: number, q: PeriodQuery) => gosRequest<{ impact: AgentImpact }>(`/ads/accounts/${accountId}/agent-impact${query(q)}`).then(r => r.impact),
  pagePosts: (pageId: number, after?: string) =>
    gosRequest<{ posts: PagePost[]; after: string | null }>(`/ads/pages/${pageId}/posts${after ? `?after=${encodeURIComponent(after)}` : ''}`),
  postComments: (pageId: number, postId: string) =>
    gosRequest<{ comments: PostComment[]; after: string | null }>(`/ads/pages/${pageId}/posts/${encodeURIComponent(postId)}/comments`),
  leadForms: (pageId: number) => gosRequest<{ forms: LeadForm[] }>(`/ads/pages/${pageId}/lead-forms`).then(r => r.forms),
  summary: (q: PeriodQuery) => gosRequest<{ summary: MarketingSummary }>(`/ads/summary${query(q)}`).then(r => r.summary),
  roles: () => gosRequest<RolesInfo>('/ads/settings/roles'),
  setRole: (uid: string, role: AdsRole | null) => gosRequest<{ firebase_uid: string; ads_role: AdsRole | null }>(`/ads/settings/roles/${encodeURIComponent(uid)}`, { method: 'PUT', body: { role } }),
  notifications: () => gosRequest<NotificationPrefs>('/ads/settings/notifications'),
  saveNotifications: (types: NotificationPrefs['types']) => gosRequest<NotificationPrefs>('/ads/settings/notifications', { method: 'PUT', body: { types } }),

  analytics: (accountId: number, q: PeriodQuery, target: { level?: 'account' | Level | 'creative'; object_id?: string } = {}) =>
    gosRequest<AnalyticsSummary>(`/ads/accounts/${accountId}/analytics${query({ ...q, level: target.level ?? 'account', object_id: target.object_id })}`),
  breakdown: (accountId: number, q: PeriodQuery, level: Level) =>
    gosRequest<Breakdown>(`/ads/accounts/${accountId}/analytics/breakdown${query({ ...q, level })}`),

  conversations: (accountId: number) => gosRequest<{ conversations: Conversation[] }>(`/ads/accounts/${accountId}/conversations`).then(r => r.conversations),
  createConversation: (accountId: number, title?: string) =>
    gosRequest<{ conversation: Conversation }>(`/ads/accounts/${accountId}/conversations`, { method: 'POST', body: { title: title ?? null } }).then(r => r.conversation),
  conversation: (id: number) => gosRequest<{ conversation: Conversation; messages: ChatMessage[]; recommendations: Recommendation[] }>(`/ads/conversations/${id}`),
  deleteConversation: (id: number) => gosRequest(`/ads/conversations/${id}`, { method: 'DELETE' }),
  sendMessage: (id: number, message: string, mediaIds: number[] = []) =>
    gosRequest<{ messages: ChatMessage[]; recommendations: Recommendation[]; drafts: Draft[] }>(`/ads/conversations/${id}/messages`, { method: 'POST', body: { message, media_ids: mediaIds } }),
  decideInChat: (id: number, recommendationId: number, decision: 'approve' | 'reject', params?: Record<string, unknown>) =>
    gosRequest<{ recommendation: Recommendation; message: ChatMessage }>(`/ads/conversations/${id}/recommendations/${recommendationId}/decision`, { method: 'POST', body: { decision, ...(params ? { params } : {}) } }),
  media: (accountId: number) => gosRequest<{ media: Media[] }>(`/ads/accounts/${accountId}/media`).then(r => r.media),
  uploadMedia: (accountId: number, file: File) => {
    const form = new FormData()
    form.append('file', file)
    return gosRequest<{ media: Media }>(`/ads/accounts/${accountId}/media`, { method: 'POST', body: form }).then(r => r.media)
  },
  deleteMedia: (id: number) => gosRequest(`/ads/media/${id}`, { method: 'DELETE' }),

  reports: (accountId: number) => gosRequest<{ reports: DailyReport[] }>(`/ads/accounts/${accountId}/reports`).then(r => r.reports),
  alerts: () => gosRequest<{ alerts: Alert[]; unread: number }>('/ads/alerts'),
  readAlert: (id: number) => gosRequest(`/ads/alerts/${id}/read`, { method: 'POST', body: {} }),
  features: (connectionId: number) => gosRequest<{ features: Features }>(`/ads/connections/${connectionId}/features`).then(r => r.features),

  pages: () => gosRequest<{ pages: Page[] }>('/ads/pages').then(r => r.pages),
  subscribeLeads: (pageId: number) =>
    gosRequest<{ page: Page }>(`/ads/pages/${pageId}/leads/subscription`, { method: 'POST', body: {} }).then(r => r.page),
  unsubscribeLeads: (pageId: number) =>
    gosRequest<{ page: Page }>(`/ads/pages/${pageId}/leads/subscription`, { method: 'DELETE' }).then(r => r.page),
  importLeads: (pageId: number, days = 90) =>
    gosRequest<{ imported: number }>(`/ads/pages/${pageId}/leads/import`, { method: 'POST', body: { days } }).then(r => r.imported),
  leads: (filters: { page_id?: string; form_id?: string; campaign_id?: string; page?: number } = {}) =>
    gosRequest<{ leads: AdLead[]; page: number; last_page: number; total: number }>(`/ads/leads${query(filters)}`),
  metaSignal: (accountId: number, tool: string) =>
    gosRequest<{ signal: { tool: string; text: string } }>(`/ads/accounts/${accountId}/meta-signals/${tool}`).then(r => r.signal),
  syncPages: (connectionId: number) => gosRequest(`/ads/connections/${connectionId}/pages/sync`, { method: 'POST', body: {} }),
}

/**
 * Opens Meta's Business Login in a popup and resolves once the callback page
 * posts its answer back to this origin (see AdsConnectController::callback).
 */
export function connectWithMeta(connectionId?: number): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const origin = window.location.origin
    Promise.all([adsApi.loginUrl(origin, connectionId), adsApi.connections().catch(() => [] as Connection[])]).then(([url, before]) => {
      const known = new Set(before.map(c => c.id))
      const popup = window.open(url, 'meta-ads-connect', 'width=620,height=760,menubar=no,toolbar=no')
      if (!popup) {
        reject(new Error('Allow pop-ups for this site to connect Meta.'))
        return
      }
      let settled = false
      const finish = (fn: () => void) => {
        if (settled) return
        settled = true
        window.removeEventListener('message', onMessage)
        clearInterval(watch)
        fn()
      }
      // The callback page is served by the API, so its messages come from the API's origin.
      const onMessage = (event: MessageEvent) => {
        if (event.origin !== gosApiOrigin || event.data?.type !== 'meta-ads-connect') return
        finish(() => (event.data.ok && event.data.connection_id
          ? resolve(Number(event.data.connection_id))
          : reject(new Error(String(event.data.error || 'Meta did not complete the connection.')))))
      }
      window.addEventListener('message', onMessage)
      // Meta's pages can cut the popup off from this window, so the message may never arrive:
      // when the popup closes, ask the API whether a new connection was saved.
      const watch = setInterval(() => {
        if (!popup.closed || settled) return
        clearInterval(watch)
        adsApi.connections().then(after => {
          const added = after.filter(c => !known.has(c.id)).sort((a, b) => b.id - a.id)[0]
          finish(() => (added
            ? resolve(added.id)
            : reject(new Error('The Meta window was closed before it finished.'))))
        }).catch(() => finish(() => reject(new Error('The Meta window was closed before it finished.'))))
      }, 700)
    }).catch(reject)
  })
}
