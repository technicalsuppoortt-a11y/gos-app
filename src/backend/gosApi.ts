import { auth, callBackend } from './firebase';
import { store } from '../store';
import { lastCustomerMessageAt, metaMessagingWindow } from '../../functions/meta-messaging-window.js';
import { translateText } from '../i18n/display';
import { checkGosToolPolicy } from './gosToolPolicy';
import { createGosStreamTransport, createGosTransport, GosApiError, type GosStreamHandlers } from './gosTransport';

const gosBaseUrl = (import.meta.env.VITE_GOS_API_BASE_URL || 'https://api.upklick.net').replace(/^http:\/\/localhost(?=[:/]|$)/i, 'http://127.0.0.1');
const gosTokenProvider = async (refresh?: boolean) => {
  await auth.authStateReady();
  if (!auth.currentUser) throw new Error('Sign in to connect to the Upklick API.');
  return auth.currentUser.getIdToken(refresh);
};

/** Origin of the Laravel API; pages it serves (OAuth callbacks) post messages from here. */
export const gosApiOrigin = new URL(gosBaseUrl).origin;
export const gosRequest = createGosTransport(gosBaseUrl, gosTokenProvider, fetch, checkGosToolPolicy);

const statusReads = new Map<string, { pending?: Promise<unknown>; value?: unknown; expires: number }>();
const statusCircuits = new Map<string, { failures: number; until: number; error: unknown }>();
function statusScope() { const state = store.getState().auth; return JSON.stringify([auth.currentUser?.uid, state.user?.id, state.tenant?.id, state.role, state.impersonation?.user?.id]); }
export function inboxRetryAfterMs(): number {
  return Math.max(0, (statusCircuits.get(`${statusScope()}:/inbox/conversations`)?.until || 0) - Date.now());
}
function invalidateStatusReads() { const scope = statusScope(); for (const key of statusReads.keys()) if (key.startsWith(scope + ':/ai/')) statusReads.delete(key); }
async function statusRead<T>(path: string, ttl: number | ((value: T) => number), signal?: AbortSignal, publicRead = false): Promise<T> {
  signal?.throwIfAborted();
  const scope = statusScope(), key = `${scope}:${path}`, now = Date.now();
  // Inbox polling & auth warmup share requests, but their cooldowns must not affect AI/status reads.
  const circuitKey = path === '/inbox/conversations' || path === '/auth/me' ? key : scope;
  const circuit = statusCircuits.get(circuitKey);
  let entry = statusReads.get(key);
  const inboxRead = path === '/inbox/conversations';
  if (circuit && now < circuit.until) {
    if (inboxRead && circuit.error instanceof GosApiError && circuit.error.status === 429 && entry?.value !== undefined) return entry.value as T;
    throw circuit.error;
  }
  if (!entry || !entry.pending && entry.expires <= now) {
    entry = { expires: 0, ...(inboxRead ? { value: entry?.value } : {}) }; statusReads.set(key, entry);
    const current = entry;
    current.pending = gosRequest<T>(path, { public: publicRead }).then(value => {
      current.value = value; current.expires = Date.now() + (typeof ttl === 'function' ? ttl(value) : ttl);
      if (Date.now() >= (statusCircuits.get(circuitKey)?.until || 0)) statusCircuits.delete(circuitKey);
      return value;
    }).catch(error => {
      const previous = statusCircuits.get(circuitKey), failures = Math.min(6, (previous?.failures || 0) + 1);
      if (!(error instanceof DOMException && error.name === 'AbortError')) statusCircuits.set(circuitKey, { failures, until: Date.now() + Math.max(Number(error?.details?.retryAfterMs) || 0, error?.status === 429 ? Math.min(300000, 30000 * 2 ** (failures - 1)) : Math.min(60000, 5000 * 2 ** (failures - 1))), error });
      if (inboxRead && error instanceof GosApiError && error.status === 429 && current.value !== undefined) return current.value as T;
      if (statusReads.get(key) === current) statusReads.delete(key);
      throw error;
    }).finally(() => { current.pending = undefined; });
    if (statusReads.size > 256) for (const [oldKey, old] of statusReads) if (!old.pending && old.expires <= now && !(oldKey.endsWith(':/inbox/conversations') && (statusCircuits.get(oldKey)?.until || 0) > now)) statusReads.delete(oldKey);
  }
  const promise = entry.pending || Promise.resolve(entry.value);
  if (!signal) return promise as Promise<T>;
  return new Promise<T>((resolve, reject) => {
    const cancel = () => reject(signal.reason || new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', cancel, { once: true });
    promise.then(value => { if (!signal.aborted) resolve(value as T); }, reject).finally(() => signal.removeEventListener('abort', cancel));
    if (signal.aborted) cancel();
  });
}
export const gosStreamRequest = typeof createGosStreamTransport === 'function'
  ? createGosStreamTransport(gosBaseUrl, gosTokenProvider, fetch, checkGosToolPolicy)
  : (async () => { throw new Error('Stream transport unavailable.'); });

/**
 * A file the API saved for an inbox message, or a customer's picture, loaded with the signed-in token and kept as a
 * blob URL (an <img> cannot send the Authorization header). Each file is fetched once per session.
 */
const inboxMediaCache = new Map<string, Promise<string>>();
export function inboxMediaUrl(apiPath: string): Promise<string> {
  const path = apiPath.replace(/^\/api\/v1/, '');
  if (!/^\/inbox\/conversations\/[A-Za-z0-9_-]+\/(?:messages\/[A-Za-z0-9_-]+\/media|avatar)$/.test(path)) return Promise.reject(new Error('Invalid media path.'));
  let pending = inboxMediaCache.get(path);
  if (!pending) {
    pending = (async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const response = await fetch(`${gosBaseUrl.replace(/\/$/, '')}/api/v1${path}`, { headers: { Authorization: `Bearer ${await gosTokenProvider(attempt === 1)}` } });
        if (response.status === 401 && attempt === 0) continue;
        if (!response.ok) throw new Error('This file could not be loaded.');
        return URL.createObjectURL(await response.blob());
      }
      throw new Error('This file could not be loaded.');
    })();
    pending.catch(() => inboxMediaCache.delete(path));
    inboxMediaCache.set(path, pending);
  }
  return pending;
}

async function meteredRequest<T>(request: MeteredGosRequest, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  const result = await callBackend<T>('agencyGosUsage', request, 115000);
  signal?.throwIfAborted();
  return result;
}
export type KnowledgeCategoryKey =
  | 'business_overview'
  | 'products_services'
  | 'offers_pricing'
  | 'faqs'
  | 'sales_objections'
  | 'policies_process';
export type KnowledgeOrigin = 'file' | 'note' | 'voice' | 'link' | 'website';
export type KnowledgeActivityItem = {
  id: string;
  kind: 'source_training' | 'source_added' | 'auto_learning' | 'conversation_learning';
  title: string;
  detail: string;
  tag: 'offer' | 'product' | 'faq' | 'policy' | 'voice' | 'website' | 'note' | 'document' | 'sales' | 'auto_learning';
  status: 'done' | 'in_progress';
  created_at: string;
  meta?: { count?: number } | null;
};
export type GosSource = { id: string; name: string; type: 'text' | 'file' | 'instructions' | 'url' | 'faq' | 'products'; status: string; category?: string | null; origin?: KnowledgeOrigin | null; detail?: string | null; url?: string | null; parent_id?: string | null; progress_percent?: number; chunks_done?: number; chunks_total?: number; content?: string; chunk_count?: number; item_count?: number; error?: string; path?: string | null; created_at?: string | null; updated_at?: string | null };
export type FollowUpResponseLength = 'short' | 'balanced' | 'detailed';
export type FollowUpResponseDelay = 'immediate' | '5s' | '15s' | '30s' | '60s' | '300s';
export type FollowUpWeekday = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';
export type FollowUpHoliday = { id: string; date: string; label: string };
export type FollowUpApprovalAction =
  | 'offer_discount'
  | 'process_refund'
  | 'cancel_appointment'
  | 'send_payment_link'
  | 'mark_deal_won_lost'
  | 'update_customer_price';
export type FollowUpForbiddenAction =
  | 'no_unauthorized_discounts'
  | 'no_guaranteed_delivery_dates'
  | 'no_legal_or_medical_advice'
  | 'no_competitor_criticism'
  | 'no_unverified_refunds'
  | 'no_sharing_internal_data';
export type FollowUpChannelRule = {
  auto_reply: boolean;
  max_follow_ups: number;
  include_buttons: boolean;
};
export type FollowUpAssistantSettings = {
  general: {
    language: string;
    response_style: string;
    response_length: FollowUpResponseLength;
    first_response_delay: FollowUpResponseDelay;
    follow_up_attempts: number;
    smart_timing: boolean;
    use_past_context: boolean;
    learn_from_conversations: boolean;
  };
  availability: {
    mode: '24_7' | 'custom';
    timezone: string;
    working_days: FollowUpWeekday[];
    start_time: string;
    end_time: string;
    holidays: FollowUpHoliday[];
    away_message_enabled: boolean;
    away_message: string;
  };
  human_handoff: {
    on_customer_request: boolean;
    on_unknown_question: boolean;
    on_complaint_or_sensitive: boolean;
    assignee_type: 'team' | 'member';
    assignee_id: string;
    assignee_name: string;
    assignee_email: string;
    handoff_message: string;
  };
  permissions: {
    access_crm_data: boolean;
    upsert_customers: boolean;
    qualify_and_update_stage: boolean;
    manage_appointments: boolean;
    show_products_and_links: boolean;
    approval_required_actions: FollowUpApprovalAction[];
  };
  messaging_safety: {
    channels: Record<'instagram' | 'whatsapp' | 'messenger' | 'webchat', FollowUpChannelRule>;
    respect_meta_windows: boolean;
    use_approved_wa_templates: boolean;
    respect_opt_out: boolean;
    prevent_price_hallucination: boolean;
    forbidden_actions: FollowUpForbiddenAction[];
    custom_restrictions: string;
  };
};
export type GosAssistant = {
  live_enabled: boolean;
  channels: Record<string, boolean>;
  name?: string;
  role?: string;
  language?: string;
  goal?: string;
  tone?: string;
  use_emojis?: boolean;
  bio?: string;
  working_hours?: string;
  avatar_url?: string | null;
  custom_instructions?: string;
  settings?: FollowUpAssistantSettings;
};
export type EmployeeChatAttachment = {
  name: string;
  mime: string;
  size: number;
  is_image: boolean;
  preview_url?: string | null;
};
export type EmployeeChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
  citations?: Array<{ source_id?: string; source_name?: string; excerpt?: string; score?: number }>;
  badge?: 'confirmed' | null;
  attachment?: EmployeeChatAttachment | null;
};
export type EmployeeLearningItem = {
  id: string;
  kind: 'knowledge_updated' | 'trained_from_chat' | 'learning_in_progress' | 'analyzing_conversations';
  status: 'done' | 'in_progress';
  title: string;
  detail: string;
  created_at: string;
  meta?: { count?: number; source_name?: string } | null;
};
export type EmployeeChatState = {
  assistant: GosAssistant;
  messages: EmployeeChatMessage[];
  learning_history: EmployeeLearningItem[];
};
export type GosSourceInput = { name: string; type: 'url'; url: string; category?: string; origin?: KnowledgeOrigin } | { name: string; type: Exclude<GosSource['type'], 'file' | 'url'>; content: string; category?: string; origin?: KnowledgeOrigin };
export type GosTrainingBucket = { ready?: number; limit?: number; items?: GosSource[] };
export type GosTraining = {
  files?: GosSource[] | GosTrainingBucket;
  links?: GosSource[] | GosTrainingBucket;
  embedding_percent?: number;
  embedding_percentage?: number;
  progress?: number;
  active_count?: number;
  ready_count?: number;
  total_count?: number;
  stage?: 'idle' | 'uploaded' | 'processed' | 'training' | 'testing' | 'live';
  categories?: Record<KnowledgeCategoryKey, number>;
  recent_activity?: KnowledgeActivityItem[];
};
export type PlaygroundContext = { channel?: string; city?: string; session_id?: string; source_id?: string };
export type PlaygroundCitation = { source_id?: string; source_name?: string; excerpt?: string; score?: number };
export type PlaygroundTest = { id: string; question: string; answer: string; outcome: string; citations: (PlaygroundCitation | string | unknown)[]; verdict?: string; note?: string | null; context_consistent?: boolean; channel?: string | null; city?: string | null; messages?: { role: 'user' | 'assistant'; content: string }[]; created_at?: string | null; session_id?: string; source_id?: string };
export type ApiRecord = Record<string, any>;
export type CopilotThinkingLevel = 'low' | 'medium' | 'high';
export type CopilotReplyStyle = 'friendly' | 'serious' | 'funny';
export type CopilotFormKind =
  | 'create_lead'
  | 'update_lead_stage'
  | 'create_contact'
  | 'create_appointment'
  | 'booking'
  | 'campaign'
  | 'product'
  | 'landing'
  | 'create_knowledge'
  | 'update_assistant';
export type CopilotFormMeta = {
  pipelines?: Array<{ id: string; name: string; stages: Array<{ id: string; label: string }> }>;
  calendars?: Array<{ id: string; name: string; duration: number; location: string }>;
  leads?: Array<{ id: string; name: string; stage: string; pipelineId: string; phone?: string; email?: string }>;
  products?: Array<{ id: string; name: string; price?: string; type?: string; description?: string }>;
  currency?: string;
};
export type CopilotAssetSummary = {
  assetId: string;
  name: string;
  assetKind: 'funnel' | 'website';
  funnelType: string;
  templateStyle?: string;
  templateName?: string;
  generationMode?: 'bespoke' | 'template' | string;
  themeSkin?: string;
  motionStyle?: string;
  referenceSiteDomain?: string;
  aiSynthesizedPagesCount?: number;
  designStyle?: string;
  visualArchetype?: string;
  heroLayout?: string;
  navigationMode?: string;
  logoSvg?: string;
  logoUrl?: string;
  ecosystemLinks?: {
    createdProductsCount?: number;
    linkedProductsCount?: number;
    linkedCalendarName?: string;
    createdCalendar?: boolean;
    crmPipelineName?: string;
    whatsappNumber?: string;
    orderingMethod?: string;
  };
  palette?: string[];
  qualityScore?: number;
  learnedPatternsCount?: number;
  refinementCount?: number;
  language: 'ar' | 'en';
  currency?: string;
  accentColor: string;
  headline: string;
  stepsCount: number;
  totalSections: number;
  firstPageId?: string;
  steps: Array<{ id: string; name: string; category: string; sectionCount: number }>;
};
export type CopilotForm = {
  id: string;
  kind: CopilotFormKind;
  status: 'pending' | 'submitting' | 'completed' | 'failed';
  values: Record<string, string>;
  meta?: CopilotFormMeta;
  resultNote?: string;
  resultHref?: string;
  resultHrefLabel?: string;
  resultSummary?: CopilotAssetSummary | null;
};
export type CopilotHistoryMessage = { id?: string; role: 'user' | 'assistant'; text: string; transcript?: string };
export type CopilotWorkspaceFacts = {
  tenantId?: string;
  workspaceName?: string;
  leads?: number;
  products?: number;
  funnels?: number;
  websites?: number;
  forms?: number;
  bookings?: number;
  calendars?: number;
};
export type CopilotInput = { text: string; conversationId?: string; webSearch?: boolean; deepResearch?: boolean; thinkingLevel?: CopilotThinkingLevel; replyStyle?: CopilotReplyStyle; useEmojis?: boolean; uiLanguage?: string; isNewConversation?: boolean; history?: CopilotHistoryMessage[]; attachmentKind?: 'image' | 'document' | 'video' | 'audio'; includeCreditSummary?: boolean; workspaceId?: string; workspaceFacts?: CopilotWorkspaceFacts };
export type CopilotResponse = { text?: string; grounded?: boolean; followUps?: string[]; conversationId?: string; leads?: ApiRecord[]; href?: string; hrefLabel?: string; form?: CopilotForm | null; draft?: ApiRecord | null; conversation?: ApiRecord; creditsDeducted?: number; remainingCredits?: number | null };
export type CopilotActionInput = { kind: CopilotFormKind; values: Record<string, string>; conversationId?: string; formId?: string; record?: ApiRecord; requestId?: string; uiLanguage?: string; replyStyle?: CopilotReplyStyle; useEmojis?: boolean };
export type TrackId = 'bookings' | 'products' | 'funnels' | 'meta' | 'copilot' | 'webchat';
export type FollowUpOverviewChannel = {
  channel: 'instagram' | 'whatsapp' | 'messenger' | 'webchat';
  enabled: boolean;
  connected: boolean;
  linked: boolean;
  external_id?: string | null;
  name?: string | null;
  conversations: number;
};
export type FollowUpOverviewTopic = {
  key: 'pricing' | 'products' | 'booking' | 'general' | 'support';
  count: number;
  percent: number;
};
export type FollowUpOverviewInsight = {
  id: string;
  kind: 'sales_change' | 'leads_change' | 'activity_summary' | 'top_topic' | 'response_time_delta' | 'response_time_avg' | 'satisfaction_rate' | 'response_rate';
  tone: 'positive' | 'neutral' | 'amber' | 'violet';
  params: Record<string, string | number | null | undefined>;
};
export type FollowUpOverviewRecentConversation = {
  id: string;
  channel: string;
  customer_name: string;
  avatar_url?: string | null;
  preview: string;
  updated_at: string;
  tag: 'sale' | 'appointment' | 'lead' | 'handoff' | 'interested' | 'question';
  phone?: string | null;
  email?: string | null;
  ai_paused?: boolean;
};
export type FollowUpOverviewData = {
  days: 7 | 14 | 30;
  live_enabled: boolean;
  master_enabled: boolean;
  ready_sources: number;
  channels: FollowUpOverviewChannel[];
  kpis: {
    conversations: number;
    conversations_delta: number | null;
    leads: number;
    leads_delta: number | null;
    appointments: number;
    appointments_delta: number | null;
    sales: number;
    sales_delta: number | null;
    sales_revenue: number;
    currency: string;
    response_rate: number | null;
    avg_response_time_seconds: number | null;
    prev_avg_response_time_seconds: number | null;
    response_time_improvement_percent: number | null;
    satisfaction_rate: number | null;
  };
  trend: Array<{ date: string; count: number }>;
  outcomes: {
    total: number;
    leads: { count: number; percent: number };
    appointments: { count: number; percent: number };
    sales: { count: number; percent: number };
    other: { count: number; percent: number };
  };
  top_topics: FollowUpOverviewTopic[];
  insights: FollowUpOverviewInsight[];
  recent_conversations: FollowUpOverviewRecentConversation[];
};
export type TrackChannelMode = 'auto' | 'whatsapp' | 'email' | 'meta_dm';
export type TrackConfig = {
  enabled: boolean;
  channel: TrackChannelMode;
  whatsapp_template: string;
  whatsapp_language: string;
};
export type LeadTrackingSettings = {
  enabled: boolean;
  business_name: string;
  reply_to_email: string;
  default_language: 'auto' | 'ar' | 'en';
  tone: string;
  max_attempts: number;
  first_delay_minutes: number;
  second_delay_hours: number;
  third_delay_hours: number;
  booking_reminder_24h: boolean;
  booking_reminder_1h: boolean;
  tracks: Record<TrackId, TrackConfig>;
  updated_at?: string;
};
export type TrackedLeadHistoryEntry = {
  id: string;
  at: string;
  kind: string;
  channel: string;
  status: 'sent' | 'failed';
  excerpt: string;
  error?: string | null;
};
export type TrackedLead = {
  id: string;
  primary_lead_id: string;
  linked_lead_ids: string[];
  name: string;
  email: string;
  email_normalized: string | null;
  phone: string;
  phone_normalized: string | null;
  primary_track: TrackId;
  tracks: TrackId[];
  sources: string[];
  stage: string;
  booking_status: string;
  appointment_at: string | null;
  appointment_service: string | null;
  appointment_location: string | null;
  product_name: string | null;
  order_status: string | null;
  value: number;
  currency: string;
  interest: string;
  meta_channel: string | null;
  meta_thread_id: string | null;
  last_inbound_at: string | null;
  status: 'scheduled' | 'active' | 'reminded' | 'replied' | 'converted' | 'paused' | 'completed' | 'unreachable';
  attempts: number;
  next_action_kind: string;
  next_follow_up_at: string | null;
  reminder_24h_sent_at: string | null;
  reminder_1h_sent_at: string | null;
  last_contacted_at: string | null;
  last_channel: string | null;
  last_message_excerpt: string | null;
  last_error: string | null;
  history: TrackedLeadHistoryEntry[];
  created_at: string;
  updated_at: string;
};
export type LeadTrackingOverview = {
  settings: LeadTrackingSettings;
  channels: {
    email: { provider: string; mode: string; configured: boolean; from_address: string; region: string; smtp_host: string };
    whatsapp: { connected: boolean; name?: string | null };
    instagram: { connected: boolean; name?: string | null };
    messenger: { connected: boolean; name?: string | null };
    whatsapp_templates: Array<{ name: string; language: string; category: string }>;
  };
  summary: {
    total_tracked: number;
    scheduled: number;
    contacted: number;
    reminded: number;
    replied: number;
    converted: number;
    paused: number;
  };
  track_stats: Record<TrackId, { total: number; scheduled: number; contacted: number; replied: number; converted: number }>;
  leads: TrackedLead[];
};
type InboxSimulationInput = { channel: string; external_thread_id: string; external_message_id: string; customer_name: string; phone?: string; body: string };
type FileSourceInput = { type: 'file'; name: string; file: { name: string; mime: string; data: string } };
type MeteredGosRequest =
  | { action: 'copilot'; payload: CopilotInput }
  | { action: 'playground' | 'inboxSmartReply'; payload: PlaygroundContext & { question: string } }
  | { action: 'inboxSimulation'; payload: InboxSimulationInput }
  | { action: 'source'; payload: GosSourceInput | FileSourceInput }
  | { action: 'liveEnable'; payload: Omit<Partial<GosAssistant>, 'live_enabled'> & { live_enabled: true } };
const id = encodeURIComponent;

async function createSource(input: GosSourceInput | FormData): Promise<{ source: GosSource }> {
  if (!(input instanceof FormData)) return meteredRequest({ action: 'source', payload: input });
  const file = input.get('file');
  if (!(file instanceof File) || !file.size || file.size > 20 * 1024 * 1024) throw new Error('Choose a knowledge file up to 20 MB.');
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result.split(',')[1]) : reject(new Error('Could not read the knowledge file.'));
    reader.onerror = () => reject(new Error('Could not read the knowledge file.'));
    reader.readAsDataURL(file);
  });
  const name = input.get('name');
  return meteredRequest({ action: 'source', payload: { type: 'file', name: typeof name === 'string' && name.trim() ? name : file.name, file: { name: file.name, mime: file.type, data } } });
}

const inFlightConversationReads = new Map<string, Promise<{ conversation: ApiRecord; messages: ApiRecord[] }>>();

export const gosApi = {
  health: (signal?: AbortSignal) => statusRead('/health', 60000, signal, true),
  me: (signal?: AbortSignal) => statusRead('/auth/me', 120000, signal),
  verify: () => gosRequest('/auth/verify', { method: 'POST', body: {} }),
  firestoreStatus: () => gosRequest('/firestore/status'),
  sources: (signal?: AbortSignal) => statusRead<{ sources: GosSource[] }>('/ai/sources', value => value.sources?.some(source => ['queued', 'processing', 'indexing'].includes(source.status)) ? 3000 : 30000, signal),
  source: (sourceId: string, signal?: AbortSignal) => gosRequest<{ source: GosSource }>(`/ai/sources/${id(sourceId)}`, { signal }),
  createSource: async (input: GosSourceInput | FormData) => {
    const res = await createSource(input);
    invalidateStatusReads();
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('gos:ai-status-changed'));
    return res;
  },
  uploadSource: async (input: GosSourceInput | FormData) => {
    const res = await gosRequest<{ source: GosSource }>('/ai/sources', { method: 'POST', body: input });
    invalidateStatusReads();
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('gos:ai-status-changed'));
    return res;
  },
  training: (signal?: AbortSignal) => gosRequest<GosTraining & { training?: GosTraining }>('/ai/training', { signal }),
  channels: (signal?: AbortSignal) => gosRequest<{ channels: Record<string, boolean | { enabled: boolean; status?: string; external_id?: string | null }> | { channel: string; enabled: boolean; status?: string; external_id?: string | null }[] }>('/ai/channels', { signal }),
  updateChannel: async (channel: string, enabled: boolean, credentials?: { external_id?: string; access_token?: string }) => {
    const res = await gosRequest<unknown>(`/ai/channels/${id(channel)}`, { method: 'PUT', body: { enabled, ...credentials } });
    invalidateStatusReads();
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('gos:ai-status-changed'));
    return res;
  },
  deleteSource: async (sourceId: string) => {
    const res = await gosRequest(`/ai/sources/${id(sourceId)}`, { method: 'DELETE' });
    invalidateStatusReads();
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('gos:ai-status-changed'));
    return res;
  },
  clearSources: async () => {
    const res = await gosRequest<{ deleted: number }>('/ai/sources', { method: 'DELETE', body: { confirm: true } });
    invalidateStatusReads();
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('gos:ai-status-changed'));
    return res;
  },
  assistant: (signal?: AbortSignal) => statusRead<{ assistant: GosAssistant }>('/ai/assistant', 30000, signal),
  updateAssistant: async (body: Partial<GosAssistant>) => {
    let result: { assistant: GosAssistant };
    if (body.live_enabled === true) {
      const liveBody = { ...body, live_enabled: true as const };
      try {
        result = await meteredRequest<{ assistant: GosAssistant }>({ action: 'liveEnable', payload: liveBody });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error ?? '');
        if (!/connected billing integration/i.test(message)) throw error;
        await callBackend('billingService', {
          operation: 'checkUsage',
          action: 'live_auto_reply',
          tool: 'ai-followup',
          idempotencyKey: crypto.randomUUID(),
        });
        result = await gosRequest<{ assistant: GosAssistant }>('/ai/assistant', { method: 'PUT', body: liveBody });
      }
    } else {
      result = await gosRequest<{ assistant: GosAssistant }>('/ai/assistant', { method: 'PUT', body });
    }
    invalidateStatusReads();
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('gos:ai-status-changed'));
    return result;
  },
  uploadAssistantAvatar: async (file: File) => {
    const form = new FormData();
    form.append('avatar', file);
    const result = await gosRequest<{ assistant: GosAssistant; avatar_url: string | null }>('/ai/assistant/avatar', { method: 'POST', body: form });
    invalidateStatusReads();
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('gos:ai-status-changed'));
    return result;
  },
  deleteAssistantAvatar: async () => {
    const result = await gosRequest<{ assistant: GosAssistant }>('/ai/assistant/avatar', { method: 'DELETE' });
    invalidateStatusReads();
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('gos:ai-status-changed'));
    return result;
  },
  resetAssistantSettings: async () => {
    const result = await gosRequest<{ assistant: GosAssistant }>('/ai/assistant/reset-settings', { method: 'POST', body: {} });
    invalidateStatusReads();
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('gos:ai-status-changed'));
    return result;
  },
  employeeChat: (signal?: AbortSignal) => gosRequest<EmployeeChatState>('/ai/employee/chat', { signal }),
  sendEmployeeChat: (message: string, file?: File | null) => {
    if (file) {
      const form = new FormData();
      if (message.trim()) form.append('message', message.trim());
      form.append('attachment', file);
      return gosRequest<EmployeeChatState & { user_message: EmployeeChatMessage; assistant_message: EmployeeChatMessage }>('/ai/employee/chat', { method: 'POST', body: form });
    }
    return gosRequest<EmployeeChatState & { user_message: EmployeeChatMessage; assistant_message: EmployeeChatMessage }>('/ai/employee/chat', { method: 'POST', body: { message } });
  },
  clearEmployeeChat: () => gosRequest<{ cleared: boolean; messages: EmployeeChatMessage[]; learning_history: EmployeeLearningItem[] }>('/ai/employee/chat', { method: 'DELETE' }),
  followUpOverview: (days: 7 | 14 | 30 = 7, refresh = false, signal?: AbortSignal) =>
    gosRequest<FollowUpOverviewData>(`/ai/follow-up/overview?days=${days}${refresh ? '&refresh=1' : ''}`, { signal, timeoutMs: 15000 }),
  leadTracking: (sync = true, signal?: AbortSignal) => gosRequest<LeadTrackingOverview>(`/ai/lead-tracking?sync=${sync ? '1' : '0'}`, { signal }),
  updateLeadTrackingSettings: (body: Record<string, any>) => gosRequest<LeadTrackingOverview>('/ai/lead-tracking/settings', { method: 'PUT', body }),
  syncLeadTracking: () => gosRequest<LeadTrackingOverview>('/ai/lead-tracking/sync', { method: 'POST', body: {} }),
  enrollTrackedLead: (body: { name?: string; phone?: string; email?: string; source?: string; interest?: string; send_now?: boolean }) => gosRequest<{ lead: TrackedLead; overview: LeadTrackingOverview }>('/ai/lead-tracking/leads', { method: 'POST', body }),
  sendTrackedLeadNow: (trackingId: string) => gosRequest<{ lead: TrackedLead | null; overview: LeadTrackingOverview }>(`/ai/lead-tracking/leads/${id(trackingId)}/send-now`, { method: 'POST', body: {} }),
  pauseTrackedLead: (trackingId: string) => gosRequest<{ lead: TrackedLead; overview: LeadTrackingOverview }>(`/ai/lead-tracking/leads/${id(trackingId)}/pause`, { method: 'POST', body: {} }),
  resumeTrackedLead: (trackingId: string) => gosRequest<{ lead: TrackedLead; overview: LeadTrackingOverview }>(`/ai/lead-tracking/leads/${id(trackingId)}/resume`, { method: 'POST', body: {} }),
  sendLeadTrackingTestEmail: (to: string) => gosRequest<{ delivery: { ok: boolean; message_id?: string | null; provider: string; error?: string | null } }>('/ai/lead-tracking/test-email', { method: 'POST', body: { to } }),
  simulateCustomer: (body: InboxSimulationInput) => gosRequest<{ outcome: string; conversation: ApiRecord; inbound?: ApiRecord; reply: ApiRecord | null; action?: { type: string; label: string; detail?: string; lead_id?: string | null } | null }>('/inbox/messages', { method: 'POST', body }),
  playground: (signal?: AbortSignal) => gosRequest<{ tests: PlaygroundTest[] }>('/ai/playground', { signal }),
  ask: (question: string, context: PlaygroundContext = {}) => meteredRequest<{ test: PlaygroundTest; session_id?: string; source_id?: string }>({ action: 'playground', payload: { question, ...context } }),
  smartReply: (question: string) => meteredRequest<{ test: PlaygroundTest }>({ action: 'inboxSmartReply', payload: { question } }),
  grade: (testId: string, verdict: string, note = '') => gosRequest<{ test: PlaygroundTest }>(`/ai/playground/${id(testId)}/grade`, { method: 'POST', body: { verdict, note } }),
  copilotConversations: (signal?: AbortSignal) => gosRequest<{ conversations: ApiRecord[] }>('/ai/copilot/conversations', { signal }),
  copilot: (body: CopilotInput, signal?: AbortSignal) => gosRequest<CopilotResponse>('/ai/copilot', { method: 'POST', body, signal, timeoutMs: 120000 }),
  copilotStream: async (body: CopilotInput, handlers: GosStreamHandlers = {}, signal?: AbortSignal): Promise<CopilotResponse> => {
    try {
      return await gosStreamRequest<CopilotResponse>('/ai/copilot/stream', body, handlers, signal);
    } catch (error) {
      if (error instanceof GosApiError && error.status === 404) {
        const res = await gosRequest<CopilotResponse>('/ai/copilot', { method: 'POST', body, signal });
        if (res.text) handlers.onDelta?.(res.text);
        return res;
      }
      throw error;
    }
  },
  submitCopilotAction: async (body: CopilotActionInput, signal?: AbortSignal) => {
    const res = await gosRequest<{ ok: boolean; kind: CopilotFormKind; formId?: string | null; recordId?: string; message: string; href?: string; hrefLabel?: string; leads?: ApiRecord[] | null; asset?: ApiRecord | null; summary?: CopilotAssetSummary | null; createdProducts?: ApiRecord[] | null; createdCalendar?: ApiRecord | null; conversation?: ApiRecord | null }>('/ai/copilot/action', { method: 'POST', body, signal, timeoutMs: 240000 });
    if (typeof window !== 'undefined' && (body.kind === 'update_assistant' || body.kind === 'create_knowledge')) {
      window.dispatchEvent(new Event('gos:ai-status-changed'));
    }
    return res;
  },
  transcribeCopilotAudio: (body: { audio: string; format: string; language?: string } | FormData, signal?: AbortSignal) => gosRequest<{ transcript: string }>('/ai/copilot/transcribe', { method: 'POST', body, signal, timeoutMs: 180000 }),
  copilotVoice: (body: { audio: string; format: string; conversationId?: string; requestId?: string; focus?: string; thinkingLevel?: CopilotThinkingLevel; replyStyle?: CopilotReplyStyle; useEmojis?: boolean; uiLanguage?: string; language?: string; isNewConversation?: boolean; history?: CopilotHistoryMessage[] }, signal?: AbortSignal) => gosRequest<ApiRecord>('/ai/copilot/voice', { method: 'POST', body, signal, timeoutMs: 180000 }),
  copilotVoiceStream: async (body: { audio: string; format: string; conversationId?: string; requestId?: string; focus?: string; thinkingLevel?: CopilotThinkingLevel; replyStyle?: CopilotReplyStyle; useEmojis?: boolean; uiLanguage?: string; language?: string; isNewConversation?: boolean; history?: CopilotHistoryMessage[] }, handlers: GosStreamHandlers = {}, signal?: AbortSignal): Promise<ApiRecord> => {
    try {
      return await gosStreamRequest<ApiRecord>('/ai/copilot/voice/stream', body, handlers, signal);
    } catch (error) {
      if (error instanceof GosApiError && error.status === 404) {
        return gosRequest<ApiRecord>('/ai/copilot/voice', { method: 'POST', body, signal });
      }
      throw error;
    }
  },
  createCopilotDraft: (body: { draft: ApiRecord; record: ApiRecord; requestId: string }) => gosRequest<{ id?: string; name?: string; kind?: string; href?: string; hrefLabel?: string }>('/ai/copilot/draft', { method: 'POST', body }),
  submitFunnelFeedback: (assetId: string, body: { rating: -1 | 0 | 1; note?: string }) =>
    gosRequest<{ ok: boolean; rating: number; lessonsCount: number }>(`/ai/copilot/funnels/${id(assetId)}/feedback`, { method: 'POST', body }),
  evolveFunnel: (assetId: string, body: { instruction: string; brief?: Record<string, string>; uiLanguage?: string }) =>
    gosRequest<{ ok: boolean; asset?: ApiRecord | null; summary?: CopilotAssetSummary | null; message: string }>(`/ai/copilot/funnels/${id(assetId)}/evolve`, { method: 'POST', body, timeoutMs: 240000 }),
  conversations: (signal?: AbortSignal) => statusRead<{ conversations: ApiRecord[] }>('/inbox/conversations', 3000, signal),
  conversation: (conversationId: string, signal?: AbortSignal) => {
    signal?.throwIfAborted();
    const key = `${statusScope()}:/inbox/conversations/${conversationId}`;
    let pending = inFlightConversationReads.get(key);
    if (!pending) {
      pending = gosRequest<{ conversation: ApiRecord; messages: ApiRecord[] }>(`/inbox/conversations/${id(conversationId)}`)
        .finally(() => {
          if (inFlightConversationReads.get(key) === pending) inFlightConversationReads.delete(key);
        });
      inFlightConversationReads.set(key, pending);
    }
    if (!signal) return pending;
    return new Promise<{ conversation: ApiRecord; messages: ApiRecord[] }>((resolve, reject) => {
      const cancel = () => reject(signal.reason || new DOMException('Aborted', 'AbortError'));
      signal.addEventListener('abort', cancel, { once: true });
      pending!.then(value => { if (!signal.aborted) resolve(value); }, reject).finally(() => signal.removeEventListener('abort', cancel));
      if (signal.aborted) cancel();
    });
  },
  // A team member's reply, sent to the customer through the connected Messenger, Instagram or WhatsApp channel.
  replyToConversation: async (conversationId: string, body: string, buttons?: Array<{ id?: string; title: string; kind?: 'reply' | 'url'; url?: string | null }>) => {
    const current = await gosRequest<{ conversation: ApiRecord; messages: ApiRecord[] }>(`/inbox/conversations/${id(conversationId)}`);
    const window = metaMessagingWindow(current.conversation.channel, lastCustomerMessageAt(current.conversation, current.messages), Date.now(), current.conversation.human_agent === true);
    if (!window.allowed) throw new Error(translateText(current.conversation.channel === 'whatsapp'
      ? 'Free-text messaging is unavailable outside a verified 24-hour window. Use an approved WhatsApp template or wait for a new customer message.'
      : current.conversation.human_agent === true
        ? 'The 7-day reply window is over. Wait for a new customer message.'
        : 'Free-text messaging is unavailable outside a verified 24-hour window. Wait for a new customer message.'));
    return gosRequest<{ conversation: ApiRecord; message: ApiRecord }>(`/inbox/conversations/${id(conversationId)}/replies`, {
      method: 'POST',
      body: buttons && buttons.length > 0 ? { body, buttons } : { body },
    });
  },
  // The team's emoji on a customer's message (null takes it off), sent through Meta like a reply.
  reactToMessage: (conversationId: string, messageId: string, emoji: string | null) =>
    gosRequest<{ message: ApiRecord }>(`/inbox/conversations/${id(conversationId)}/messages/${id(messageId)}/reaction`, { method: 'PUT', body: { emoji } }),
  setConversationAi: (conversationId: string, ai_auto_reply: boolean) => gosRequest<{ conversation: ApiRecord }>(`/inbox/conversations/${id(conversationId)}/ai`, { method: 'PATCH', body: { ai_auto_reply } }),
  setConversationHandling: (conversationId: string, handling_mode: 'ai_handling' | 'human_handling' | 'ai_paused', reason?: string) =>
    gosRequest<{ conversation: ApiRecord }>(`/inbox/conversations/${id(conversationId)}/handling`, {
      method: 'PATCH',
      body: reason ? { handling_mode, reason } : { handling_mode },
    }),
  triggerConversationAiReply: (conversationId: string) => gosRequest<{ conversation: ApiRecord; message: ApiRecord | null; outcome: string }>(`/inbox/conversations/${id(conversationId)}/ai-reply`, { method: 'POST', body: {} }),
  deleteConversation: (conversationId: string) => gosRequest<{ deleted: boolean }>(`/inbox/conversations/${id(conversationId)}`, { method: 'DELETE' }),
  inboxSummary: (signal?: AbortSignal) => gosRequest<{ conversations_today: number; needed_team: number; conversations: ApiRecord[] }>('/inbox/summary', { signal }),
  // This ingests customer messages; it is not an outbound staff-reply API.
  receiveMessage: (body: InboxSimulationInput) => meteredRequest<{ outcome: string; conversation: ApiRecord; inbound?: ApiRecord; reply: ApiRecord | null; action?: { type: string; label: string; detail?: string; lead_id?: string | null } | null }>({ action: 'inboxSimulation', payload: body }),
  pipelines: (signal?: AbortSignal) => gosRequest<{ pipelines: ApiRecord[] }>('/crm/pipelines', { signal }),
  pipeline: (pipelineId: string) => gosRequest(`/crm/pipelines/${id(pipelineId)}`),
  presets: () => gosRequest('/crm/pipelines/presets'),
  installPreset: (key: string) => gosRequest(`/crm/pipelines/presets/${id(key)}`, { method: 'POST', body: {} }),
  createPipeline: (body: ApiRecord) => gosRequest('/crm/pipelines', { method: 'POST', body }),
  updatePipeline: (pipelineId: string, body: ApiRecord) => gosRequest(`/crm/pipelines/${id(pipelineId)}`, { method: 'PUT', body }),
  leads: (pipelineId?: string, signal?: AbortSignal) => gosRequest<{ leads: ApiRecord[] }>(`/crm/leads${pipelineId ? `?pipeline_id=${id(pipelineId)}` : ''}`, { signal }),
  lead: async (leadId: string, signal?: AbortSignal): Promise<{ lead: ApiRecord | null; leads?: ApiRecord[] }> => {
    try {
      const result = await gosRequest<{ lead: ApiRecord }>('/crm/leads/' + id(leadId), { signal });
      if (!result.lead || result.lead.id !== leadId) throw new Error('The Upklick API returned a mismatched contact ID.');
      return result;
    }
    catch (error) {
      if (!(error instanceof GosApiError) || error.status !== 404 || error.code !== 'lead_not_found') throw error;
      // The CRM data layer resolves this ID from its tenant-scoped Firestore document.
      return { lead: null };
    }
  },
  createLead: (body: ApiRecord) => gosRequest('/crm/leads', { method: 'POST', body }),
  updateLead: (leadId: string, body: ApiRecord) => gosRequest(`/crm/leads/${id(leadId)}`, { method: 'PATCH', body }),
  moveLead: (leadId: string, lifecycle_stage: string) => gosRequest(`/crm/leads/${id(leadId)}/stage`, { method: 'POST', body: { lifecycle_stage } }),
  addNote: (leadId: string, note: string) => gosRequest(`/crm/leads/${id(leadId)}/notes`, { method: 'POST', body: { note } }),
  deleteLead: (leadId: string) => gosRequest(`/crm/leads/${id(leadId)}`, { method: 'DELETE' }),
  bulkLeads: (lead_ids: string[], action: 'tag' | 'owner' | 'stage' | 'delete', value?: string) => gosRequest('/crm/leads/bulk', { method: 'POST', body: { lead_ids, action, ...(value === undefined ? {} : { value }) } }),
  importLeads: (body: ApiRecord) => gosRequest('/crm/leads/import', { method: 'POST', body, retries: 2 }),
  exportLeads: (pipelineId: string) => gosRequest<string>(`/crm/leads/export?pipeline_id=${id(pipelineId)}`, { csv: true }),

  // Ask UpKlick Central AI Brain (Capabilities, 4-Layer Memory, Tasks/Approvals, Proactive Insights, External Integrations, Browser)
  uploadCopilotAttachment: (conversationId: string, file: File) => {
    const form = new FormData();
    form.append('conversationId', conversationId);
    form.append('file', file);
    return gosRequest<{ attachment: { id: string; conversation_id: string; filename: string; mime_type: string; kind: string; size_bytes: number; excerpt: string } }>('/ai/copilot/attachments', { method: 'POST', body: form, timeoutMs: 180000 });
  },
  updateCopilotConversation: (conversationId: string, body: { title?: string; pinned?: boolean }) =>
    gosRequest<{ conversation: ApiRecord }>(`/ai/copilot/conversations/${id(conversationId)}`, { method: 'PATCH', body }),
  deleteCopilotConversation: (conversationId: string) =>
    gosRequest<{ deleted: boolean }>(`/ai/copilot/conversations/${id(conversationId)}`, { method: 'DELETE' }),
  brainCapabilities: (signal?: AbortSignal) => gosRequest<ApiRecord>('/ai/brain/capabilities', { signal }),
  brainMemories: (layer?: string, signal?: AbortSignal) => gosRequest<{ memories: ApiRecord[] }>(`/ai/brain/memory${layer ? `?layer=${encodeURIComponent(layer)}` : ''}`, { signal }),
  saveBrainMemory: (body: { layer: 'business' | 'personal' | 'project' | 'operational'; key?: string; title: string; content: string; metadata?: ApiRecord }) =>
    gosRequest<{ memory: ApiRecord }>('/ai/brain/memory', { method: 'POST', body }),
  deleteBrainMemory: (memoryId: number) => gosRequest<{ deleted: boolean }>(`/ai/brain/memory/${memoryId}`, { method: 'DELETE' }),
  brainTasks: (signal?: AbortSignal) => gosRequest<{ tasks: ApiRecord[] }>('/ai/brain/tasks', { signal }),
  approveBrainTaskStep: (taskId: string, approvalId: string, note = '') =>
    gosRequest<{ task: ApiRecord }>(`/ai/brain/tasks/${id(taskId)}/approvals/${id(approvalId)}/approve`, { method: 'POST', body: { note } }),
  rejectBrainTaskStep: (taskId: string, approvalId: string, note = '') =>
    gosRequest<{ task: ApiRecord }>(`/ai/brain/tasks/${id(taskId)}/approvals/${id(approvalId)}/reject`, { method: 'POST', body: { note } }),
  pauseBrainTask: (taskId: string) => gosRequest<{ task: ApiRecord }>(`/ai/brain/tasks/${id(taskId)}/pause`, { method: 'POST', body: {} }),
  resumeBrainTask: (taskId: string) => gosRequest<{ task: ApiRecord }>(`/ai/brain/tasks/${id(taskId)}/resume`, { method: 'POST', body: {} }),
  cancelBrainTask: (taskId: string) => gosRequest<{ task: ApiRecord }>(`/ai/brain/tasks/${id(taskId)}/cancel`, { method: 'POST', body: {} }),
  brainInsights: (signal?: AbortSignal) => gosRequest<{ insights: ApiRecord[] }>('/ai/brain/insights', { signal }),
  runBrainReview: (type: 'daily' | 'weekly' = 'daily') =>
    gosRequest<{ type: string; generated: ApiRecord[]; insights: ApiRecord[] }>('/ai/brain/insights/run-review', { method: 'POST', body: { type } }),
  actOnBrainInsight: (insightId: string) =>
    gosRequest<{ insight: ApiRecord; task: ApiRecord }>(`/ai/brain/insights/${id(insightId)}/act`, { method: 'POST', body: {} }),
  dismissBrainInsight: (insightId: string) =>
    gosRequest<{ insight: ApiRecord }>(`/ai/brain/insights/${id(insightId)}/dismiss`, { method: 'POST', body: {} }),
  aiIntegrations: (signal?: AbortSignal) => gosRequest<{ integrations: ApiRecord }>('/ai/integrations', { signal }),
  startGoogleIntegration: () => gosRequest<{ url: string }>('/ai/integrations/google/start', { method: 'POST', body: {} }),
  testAiIntegration: (provider: string) => gosRequest<{ ok: boolean; status: ApiRecord }>(`/ai/integrations/${id(provider)}/test`, { method: 'POST', body: {} }),
  disconnectAiIntegration: (provider: string) => gosRequest<{ disconnected: boolean }>(`/ai/integrations/${id(provider)}`, { method: 'DELETE' }),
  brainBrowserSessions: (signal?: AbortSignal) => gosRequest<{ sessions: ApiRecord[] }>('/ai/brain/browser-sessions', { signal }),
  createBrowserSession: (body: { mode: 'cloud_browser' | 'user_computer'; target_url?: string; task_id?: string }) =>
    gosRequest<{ session: ApiRecord }>('/ai/brain/browser-sessions', { method: 'POST', body }),
  grantBrowserSession: (sessionId: string) => gosRequest<{ session: ApiRecord }>(`/ai/brain/browser-sessions/${id(sessionId)}/grant`, { method: 'POST', body: {} }),
  stopBrowserSession: (sessionId: string) => gosRequest<{ session: ApiRecord }>(`/ai/brain/browser-sessions/${id(sessionId)}/stop`, { method: 'POST', body: {} }),
  revokeBrowserSession: (sessionId: string) => gosRequest<{ session: ApiRecord }>(`/ai/brain/browser-sessions/${id(sessionId)}/revoke`, { method: 'POST', body: {} }),
};
