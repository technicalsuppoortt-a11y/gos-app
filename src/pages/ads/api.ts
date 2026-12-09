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
  metrics: Metrics
}

export type Structure = {
  level: Level
  currency: string
  period: { since: string; until: string }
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
  status: 'pending' | 'approved' | 'rejected' | 'executed' | 'failed' | 'blocked' | 'expired'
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
}

export type Rules = {
  mode: 'manual' | 'auto'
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
  auto_actions: ('pause_ad' | 'update_budget' | 'activate')[]
  [key: string]: unknown
}

export type AskAnswer = { run_id: number; answer: string; recommendations: Recommendation[] }
export type Pixel = { meta_id: string; name: string | null; last_fired_at: string | null }
export type Page = { id: number; meta_id: string; name: string | null; leads_subscribed?: boolean; [key: string]: unknown }

export type ActionBody = {
  action: 'set_status' | 'update_budget' | 'rename'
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
  insights: (accountId: number, period: Period, target: { level?: 'account' | Level; object_id?: string } = {}) =>
    gosRequest<Insights>(`/ads/accounts/${accountId}/insights${query({ period, level: target.level ?? 'account', object_id: target.object_id })}`),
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

  pages: () => gosRequest<{ pages: Page[] }>('/ads/pages').then(r => r.pages),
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
