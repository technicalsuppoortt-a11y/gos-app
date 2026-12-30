import { callBackend } from '../../backend/firebase'
import { gosRequest } from '../../backend/gosApi'
import { GosApiError } from '../../backend/gosTransport'
import { registerScopedCacheClearer } from '../../backend/bootCache'
import { store } from '../../store'
import type { Flow, Graph, LibraryFile } from './types'
import type { MetaConfig } from './metaSdk'
import { graphValidationError } from './graphValidation'
import { translateText } from '../../i18n/display'

export type FlowListItem = Pick<Flow, 'id' | 'name' | 'status' | 'has_unpublished_changes' | 'updated_at'>
type FlowStatsMap = Record<string, { sent: number; clicked: number; completed: number; message?: boolean }>

const FLOWS_SWR_PREFIX = 'gos.automation.flows.v1:'
const CHANNELS_SWR_PREFIX = 'gos.ai.channels.v1:'
const SWR_TTL_MS = 10 * 60 * 1000
const STATS_FRESH_TTL_MS = 15 * 1000
const AUTOMATION_TIMEOUT_MS = 15 * 1000

const warmFlowsCache = new Map<string, { rows: FlowListItem[]; ts: number }>()
const inFlightFlows = new Map<string, Promise<FlowListItem[]>>()
const warmChannelsCache = new Map<string, { channels: Channel[]; ts: number }>()
const inFlightChannels = new Map<string, Promise<Channel[]>>()
const warmStatsCache = new Map<string, { stats: FlowStatsMap; ts: number }>()
const inFlightStats = new Map<string, Promise<FlowStatsMap>>()

registerScopedCacheClearer(() => {
  warmFlowsCache.clear()
  inFlightFlows.clear()
  warmChannelsCache.clear()
  inFlightChannels.clear()
  warmStatsCache.clear()
  inFlightStats.clear()
})

function currentScopeKey(): string {
  const auth = store.getState().auth
  const uid = auth.user?.id ?? ''
  const tenantId = auth.tenant?.id ?? ''
  return uid && tenantId ? `${uid}:${tenantId}` : ''
}

export function readWarmFlows(scopeKey = currentScopeKey()): FlowListItem[] | null {
  if (!scopeKey || scopeKey === ':') return null
  const mem = warmFlowsCache.get(scopeKey)
  if (mem && Date.now() - mem.ts <= SWR_TTL_MS) return mem.rows
  try {
    if (typeof sessionStorage === 'undefined') return null
    const raw = sessionStorage.getItem(`${FLOWS_SWR_PREFIX}${scopeKey}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { rows?: FlowListItem[]; ts?: number }
    if (!parsed || typeof parsed.ts !== 'number' || Date.now() - parsed.ts > SWR_TTL_MS) return null
    if (!Array.isArray(parsed.rows)) return null
    warmFlowsCache.set(scopeKey, { rows: parsed.rows, ts: parsed.ts })
    return parsed.rows
  } catch {
    return null
  }
}

export function writeWarmFlows(scopeKey: string, rows: FlowListItem[]): void {
  if (!scopeKey || scopeKey === ':') return
  const ts = Date.now()
  warmFlowsCache.set(scopeKey, { rows, ts })
  try {
    if (typeof sessionStorage === 'undefined') return
    sessionStorage.setItem(`${FLOWS_SWR_PREFIX}${scopeKey}`, JSON.stringify({ rows, ts }))
  } catch {
    /* ignore storage quota errors */
  }
}

function invalidateWarmFlows(scopeKey = currentScopeKey()) {
  if (!scopeKey) return
  warmFlowsCache.delete(scopeKey)
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(`${FLOWS_SWR_PREFIX}${scopeKey}`)
  } catch { /* noop */ }
}

export function readWarmChannels(scopeKey = currentScopeKey()): Channel[] | null {
  if (!scopeKey || scopeKey === ':') return null
  const mem = warmChannelsCache.get(scopeKey)
  if (mem && Date.now() - mem.ts <= SWR_TTL_MS) return mem.channels
  try {
    if (typeof sessionStorage === 'undefined') return null
    const raw = sessionStorage.getItem(`${CHANNELS_SWR_PREFIX}${scopeKey}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { channels?: Channel[]; ts?: number }
    if (!parsed || typeof parsed.ts !== 'number' || Date.now() - parsed.ts > SWR_TTL_MS) return null
    if (!Array.isArray(parsed.channels)) return null
    warmChannelsCache.set(scopeKey, { channels: parsed.channels, ts: parsed.ts })
    return parsed.channels
  } catch {
    return null
  }
}

function writeWarmChannels(scopeKey: string, channels: Channel[]): void {
  if (!scopeKey || scopeKey === ':') return
  const ts = Date.now()
  warmChannelsCache.set(scopeKey, { channels, ts })
  try {
    if (typeof sessionStorage === 'undefined') return
    sessionStorage.setItem(`${CHANNELS_SWR_PREFIX}${scopeKey}`, JSON.stringify({ channels, ts }))
  } catch {
    /* ignore storage quota errors */
  }
}

function invalidateWarmChannels(scopeKey = currentScopeKey()) {
  if (!scopeKey) return
  warmChannelsCache.delete(scopeKey)
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(`${CHANNELS_SWR_PREFIX}${scopeKey}`)
  } catch { /* noop */ }
}

/** Flow Builder calls go to the same Laravel API (ai-follow-up) as the rest of AI Follow-Up, signed in with Firebase. */
export class ApiError extends Error {
  errors: string[]
  status?: number
  constructor(message: string, errors: string[] = [], status?: number) {
    super(message)
    this.errors = errors
    this.status = status
  }
}

export function isChannelLinked(ch?: Partial<Channel> | null): boolean {
  return Boolean(
    ch &&
    ch.status === 'connected' &&
    (ch.external_id || ch.name || (Array.isArray(ch.pages) && ch.pages.length > 0))
  )
}

async function call<T>(method: string, path: string, body?: unknown, timeoutMs?: number): Promise<T> {
  try {
    return await gosRequest<T>(path, { method, body, ...(timeoutMs !== undefined ? { timeoutMs } : {}) })
  } catch (e) {
    if (e instanceof ApiError) throw e
    if (e instanceof GosApiError) throw new ApiError(e.message, [], e.status)
    if (e instanceof Error && e.message) throw new ApiError(e.message)
    throw new ApiError('The Upklick API could not be reached.')
  }
}

export type SimState = {
  messages: { text?: string; buttons?: { id?: string; title: string; type: string; url?: string }[]; file?: { kind: string; name: string; url: string; caption?: string } }[]
  run: { step_results?: { node_id: string; ok: boolean; reason: string | null }[]; state: string; node_id: string | null; waiting_for: string | null; wake_at: string | null } | null
  contact: { tags: string[]; fields: Record<string, string> } | null
}

export type SimEvent = { type: string; calendarId?: string; pipelineId?: string; stageId?: string; tag?: string }

export type ConversationContact = { id: string; first_name: string; tags: string[]; fields: Record<string, string> }

export type ChannelPage = { id: string; external_id: string; name: string | null }
export type Channel = { channel: string; status: 'connected' | 'idle'; enabled: boolean; external_id: string | null; name: string | null; method: string; pages?: ChannelPage[] }
export type MetaPage = { id: string; name: string; instagram: { id: string; username: string } | null }

function fetchChannelsDeduplicated(): Promise<Channel[]> {
  const scopeKey = currentScopeKey()
  if (scopeKey) {
    const existing = inFlightChannels.get(scopeKey)
    if (existing) return existing
  }
  const pending = call<{ channels: Channel[] | Record<string, boolean> }>('GET', '/ai/channels', undefined, AUTOMATION_TIMEOUT_MS)
    .then(r => {
      const normalized = Array.isArray(r.channels)
        ? r.channels
        : Object.entries(r.channels).map(([channel, enabled]): Channel => ({ channel, status: enabled ? 'connected' : 'idle', enabled, external_id: null, name: null, method: 'manual' }))
      if (scopeKey && currentScopeKey() === scopeKey) writeWarmChannels(scopeKey, normalized)
      return normalized
    })
    .finally(() => {
      if (scopeKey && inFlightChannels.get(scopeKey) === pending) inFlightChannels.delete(scopeKey)
    })
  if (scopeKey) inFlightChannels.set(scopeKey, pending)
  return pending
}

function fetchFlowsDeduplicated(): Promise<FlowListItem[]> {
  const scopeKey = currentScopeKey()
  if (scopeKey) {
    const existing = inFlightFlows.get(scopeKey)
    if (existing) return existing
  }
  const pending = call<FlowListItem[]>('GET', '/flows', undefined, AUTOMATION_TIMEOUT_MS)
    .then(rows => {
      const normalized = Array.isArray(rows) ? rows : []
      if (scopeKey && currentScopeKey() === scopeKey) writeWarmFlows(scopeKey, normalized)
      return normalized
    })
    .finally(() => {
      if (scopeKey && inFlightFlows.get(scopeKey) === pending) inFlightFlows.delete(scopeKey)
    })
  if (scopeKey) inFlightFlows.set(scopeKey, pending)
  return pending
}

function fetchFlowStatsDeduplicated(flowId: string): Promise<FlowStatsMap> {
  const scopeKey = currentScopeKey()
  const key = scopeKey ? `${scopeKey}:${flowId}` : flowId
  const cached = warmStatsCache.get(key)
  if (cached && Date.now() - cached.ts < STATS_FRESH_TTL_MS) {
    return Promise.resolve(cached.stats)
  }
  const existing = inFlightStats.get(key)
  if (existing) return existing
  const pending = call<FlowStatsMap>('GET', `/flows/${encodeURIComponent(flowId)}/stats`, undefined, AUTOMATION_TIMEOUT_MS)
    .then(stats => {
      if (!scopeKey || currentScopeKey() === scopeKey) {
        warmStatsCache.set(key, { stats, ts: Date.now() })
      }
      return stats
    })
    .finally(() => {
      if (inFlightStats.get(key) === pending) inFlightStats.delete(key)
    })
  inFlightStats.set(key, pending)
  return pending
}

export function prefetchFlows(): Promise<void> {
  const scopeKey = currentScopeKey()
  if (!scopeKey) return Promise.resolve()
  const cached = warmFlowsCache.get(scopeKey)
  if (cached && Date.now() - cached.ts < 30_000) return Promise.resolve()
  return fetchFlowsDeduplicated().then(() => undefined, () => undefined)
}

export function prefetchChannels(): Promise<void> {
  const scopeKey = currentScopeKey()
  if (!scopeKey) return Promise.resolve()
  const cached = warmChannelsCache.get(scopeKey)
  if (cached && Date.now() - cached.ts < 30_000) return Promise.resolve()
  return fetchChannelsDeduplicated().then(() => undefined, () => undefined)
}

/** Channels are the same ones the AI uses (ai-follow-up /ai/channels); flows reply on them too. */
export const api = {
  // The demo account answers with a { channel: enabled } map; the API answers with a list.
  channels: () => fetchChannelsDeduplicated(),
  metaConfig: () => call<{ meta: MetaConfig }>('GET', '/ai/channels/meta/config').then(r => r.meta),
  /** Instagram `page` connects an account linked to a Facebook Page; the default is Unified Login (business portfolio). */
  metaLoginUrl: (channel: 'messenger' | 'instagram' | 'whatsapp', method: 'default' | 'page' = 'default') => call<{ url: string }>('POST', '/ai/channels/meta/login-url', { channel, method }).then(r => r.url),
  metaClaim: (claim: string) => call<{ pages?: MetaPage[]; channel?: Channel }>('POST', '/ai/channels/meta/claim', { claim }).then(r => { invalidateWarmChannels(); return r }),
  whatsappManual: (body: { external_id: string; access_token: string; app_secret: string }) =>
    call<{ channel: Channel }>('PUT', '/ai/channels/whatsapp', { enabled: true, ...body }).then(r => { invalidateWarmChannels(); return r.channel }),
  metaConnect: (channel: 'messenger' | 'instagram', pageId: string) =>
    call<{ channel: Channel }>('POST', '/ai/channels/meta/connect', { channel, page_id: pageId }).then(r => { invalidateWarmChannels(); return r.channel }),
  metaConnectPages: (channel: 'messenger' | 'instagram', pageIds: string[]) =>
    call<{ channel: Channel }>('POST', '/ai/channels/meta/connect', { channel, page_ids: pageIds }).then(r => { invalidateWarmChannels(); return r.channel }),
  disconnectPage: (channel: string, pageId: string) =>
    call<{ channel: Channel }>('PUT', `/ai/channels/${encodeURIComponent(channel)}`, { enabled: false, page_id: pageId }).then(r => { invalidateWarmChannels(); return r.channel }),
  disconnect: (channel: string) =>
    call<{ channel: Channel }>('PUT', `/ai/channels/${encodeURIComponent(channel)}`, { enabled: false }).then(r => { invalidateWarmChannels(); return r.channel }),
  // Deletes the conversations, messages, media and contacts the channel brought in, for good. The channel stays connected.
  deleteChannelData: (channel: string) =>
    call<{ queued: boolean }>('DELETE', `/ai/channels/${encodeURIComponent(channel)}/data`),
  list: () => fetchFlowsDeduplicated(),
  create: (name: string) => call<Flow>('POST', '/flows', { name }).then(r => { invalidateWarmFlows(); return r }),
  /** "Build with AI": a draft graph from a description. Falls back to the deployed Cloud Function if the API rejects or is unavailable. */
  aiDraft: async (body: { prompt: string; channel: string; language: 'en' | 'ar' | 'nl' | 'de' }) => {
    try {
      return await call<{ name?: string; graph?: unknown }>('POST', '/flows/ai-draft', body)
    } catch (e) {
      if (e instanceof ApiError && /credit|quota|balance|insufficient credit/i.test(e.message)) throw e
      return callBackend<{ name?: string; graph?: unknown }>('generateFlowDraft', body)
    }
  },
  get: (id: string) => call<Flow>('GET', `/flows/${encodeURIComponent(id)}`),
  saveDraft: (id: string, graph: Graph, name?: string) => {
    const error = graphValidationError(graph)
    if (error) return Promise.reject(new ApiError(translateText(error)))
    return call<Flow>('PUT', `/flows/${encodeURIComponent(id)}/draft`, { graph, name }).then(r => { invalidateWarmFlows(); return r })
  },
  publish: (id: string) => call<Flow>('POST', `/flows/${encodeURIComponent(id)}/publish`, {}).then(r => { invalidateWarmFlows(); return r }),
  stop: (id: string) => call<Flow>('POST', `/flows/${encodeURIComponent(id)}/stop`, {}).then(r => { invalidateWarmFlows(); return r }),
  stats: (id: string) => fetchFlowStatsDeduplicated(id),
  simulate: (id: string, session: string, text: string, failNodes: string[] = []) => call<SimState>('POST', `/flows/${encodeURIComponent(id)}/simulator/messages`, { session, text, failNodes }),
  /** Starts the draft from a sample calendar or CRM event. Nothing is booked, saved or sent. */
  simulateEvent: (id: string, session: string, event: SimEvent, variables: Record<string, string>, failNodes: string[] = []) =>
    call<SimState>('POST', `/flows/${encodeURIComponent(id)}/simulator/events`, { session, event, variables, failNodes }),
  skipDelay: (id: string, session: string) => call<SimState>('POST', `/flows/${encodeURIComponent(id)}/simulator/skip-delay`, { session }),
  /** Sets the test contact's labels/fields, as the inbox does, and fires "contact updated" triggers. */
  simulateContact: (id: string, session: string, body: { tags?: string[]; fields?: Record<string, string>; failNodes?: string[] }) =>
    call<SimState>('POST', `/flows/${encodeURIComponent(id)}/simulator/contact`, { session, ...body }),
  files: () => call<LibraryFile[]>('GET', '/flow-files'),
  uploadFile: (file: File) => { const form = new FormData(); form.append('file', file); return call<LibraryFile>('POST', '/flow-files', form) },
  deleteFile: (id: string) => call<null>('DELETE', `/flow-files/${encodeURIComponent(id)}`),
  /** Labels and fields of the contact behind an inbox conversation. Saving can start "contact updated" automations. */
  conversationContact: (conversationId: string) => call<ConversationContact>('GET', `/inbox/conversations/${encodeURIComponent(conversationId)}/contact`),
  saveConversationContact: (conversationId: string, body: { tags?: string[]; fields?: Record<string, string | null> }) =>
    call<ConversationContact & { flows_started: string[] }>('PUT', `/inbox/conversations/${encodeURIComponent(conversationId)}/contact`, body),
}
