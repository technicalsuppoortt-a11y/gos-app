import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { gosApi, inboxRetryAfterMs, type ApiRecord } from './gosApi';
import { GosApiError } from './gosTransport';
import { lastCustomerMessageAt } from '../../functions/meta-messaging-window.js';
import { store, type RootState } from '../store';
import { useKeepAliveTabActive } from '../components/layout/keepAliveActivity';
import type { Attachment, Conversation, HandlingHistoryItem, HandlingMode, InboxLiveAction, InboxMessageButton } from '../pages/inbox/inboxData';

const mirroredThreadFingerprints = new Map<string, string>();

function mirrorInboxThreadsToFirestore(threads: Conversation[]): void {
  try {
    if (!auth.currentUser) return;
    const authState = store.getState().auth;
    const scope = authState.tenant?.id || authState.user?.id || '';
    if (!scope || scope.includes('/')) return;

    for (const thread of threads.slice(0, 40)) {
      if (!thread.id || thread.id.startsWith('demo-') || thread.id.startsWith('crm-')) continue;
      const safeId = thread.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
      if (!safeId) continue;
      const compactMessages = (thread.messages || []).slice(-60).map(m => ({
        id: m.id,
        sender: m.sender,
        text: (m.text || '').slice(0, 4000),
        time: m.time || '',
        ...(m.status ? { status: m.status } : {}),
        ...(m.action?.type ? { actionType: m.action.type, actionLabel: m.action.label || '' } : {}),
      }));
      const fingerprint = JSON.stringify([
        scope,
        thread.name,
        thread.channel,
        thread.lastInboundAt,
        thread.preview,
        thread.time,
        thread.unread,
        thread.takenOver,
        thread.aiState,
        thread.assignee,
        compactMessages.length,
        compactMessages.at(-1)?.id,
      ]);
      const cacheKey = `${scope}:${safeId}`;
      if (mirroredThreadFingerprints.get(cacheKey) === fingerprint) continue;
      mirroredThreadFingerprints.set(cacheKey, fingerprint);

      void setDoc(
        doc(db, 'settings', `inboxMirror_${scope}`, 'conversations', safeId),
        {
          id: thread.id,
          tenantId: scope,
          name: thread.name,
          ...(thread.avatar ? { avatar: thread.avatar } : {}),
          channel: thread.source || thread.channel,
          lastInboundAt: thread.lastInboundAt ?? null,
          preview: (thread.preview || '').slice(0, 600),
          time: thread.time || '',
          unread: Number(thread.unread || 0),
          stage: thread.stage || '',
          phone: thread.phone || '',
          email: thread.email || '',
          assignee: thread.assignee || '',
          aiAutoReply: Boolean(thread.aiAutoReply),
          aiState: thread.aiState || '',
          takenOver: Boolean(thread.takenOver),
          ...(compactMessages.length > 0 ? { messages: compactMessages } : {}),
          mirroredAt: new Date().toISOString(),
        },
        { merge: true },
      ).catch(() => null);
    }
  } catch {
    /* Never disrupt Inbox rendering if Firestore mirror is unavailable */
  }
}

const MEDIA_LABEL = /^\[(Image|Video|Voice message|Document|Sticker|Media)\]$/;

/** Strips any legacy leaked AI action JSON blobs so raw JSON is never shown in the Inbox UI. */
export function stripLeakedActionJson(raw: string): string {
  if (!raw || (!raw.includes('{') && !raw.includes('```'))) return raw;
  const trimmed = raw.trim();
  // Pure JSON object containing reply
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (parsed && typeof parsed.reply === 'string' && parsed.reply.trim()) {
        return parsed.reply.trim();
      }
    } catch { /* fall through */ }
  }
  const cleaned = raw
    .replace(/```(?:json)?\s*\{[\s\S]*?"(?:action|reply|slot|calendar_id|service_name)"[\s\S]*?\}\s*```/gi, '')
    .replace(/\{[^{}]*"(?:action|reply|slot|calendar_id|service_name)"[^{}]*\}/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned || raw;
}

function normalizeAction(raw: unknown): InboxLiveAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  if (typeof a.type !== 'string' || !a.type.trim()) return null;
  return {
    type: a.type,
    label: typeof a.label === 'string' ? a.label : undefined,
    detail: typeof a.detail === 'string' ? a.detail : null,
    booking_id: typeof a.booking_id === 'string' ? a.booking_id : null,
    booking_code: typeof a.booking_code === 'string' ? a.booking_code : null,
    service_name: typeof a.service_name === 'string' ? a.service_name : null,
    date: typeof a.date === 'string' ? a.date : null,
    time: typeof a.time === 'string' ? a.time : null,
    location: typeof a.location === 'string' ? a.location : null,
    verified: Boolean(a.verified),
    lead_id: typeof a.lead_id === 'string' ? a.lead_id : null,
  };
}

function normalizeButtons(raw: unknown): InboxMessageButton[] {
  if (!Array.isArray(raw)) return [];
  const out: InboxMessageButton[] = [];
  for (const item of raw.slice(0, 3)) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Record<string, unknown>;
    const title = typeof b.title === 'string' ? b.title.trim() : '';
    if (!title) continue;
    out.push({
      id: typeof b.id === 'string' && b.id.trim() ? b.id.trim() : `btn-${out.length + 1}`,
      title,
      kind: b.kind === 'url' ? 'url' : 'reply',
      url: typeof b.url === 'string' && b.url.trim() ? b.url.trim() : null,
    });
  }
  return out;
}

function mediaAttachment(message: ApiRecord): Attachment {
  const mime = String(message.media.mime || '');
  return {
    id: `${message.id}-media`,
    name: MEDIA_LABEL.test(message.body || '') || !message.body ? (mime.split('/')[0] || 'file') : String(message.body).slice(0, 60),
    size: Number(message.media.size) || 0,
    url: '',
    isImage: mime.startsWith('image/'),
    remote: String(message.media.url),
    mime,
  };
}

export function normalizeConversation(row: ApiRecord, messages: ApiRecord[] = row.messages ?? []): Conversation {
  const name = row.customer_name || row.name || 'Customer';
  const aiState = String(row.ai_state || row.status || 'paused');
  const aiPaused = Boolean(row.ai_paused);
  const rawMode = String(row.handling_mode || '');
  const handlingMode: HandlingMode =
    rawMode === 'ai_handling' || rawMode === 'human_handling' || rawMode === 'ai_paused'
      ? rawMode
      : aiState === 'human_takeover' || aiState === 'handoff'
        ? 'human_handling'
        : aiPaused || aiState === 'opted_out'
          ? 'ai_paused'
          : 'ai_handling';
  const handlingHistory: HandlingHistoryItem[] = Array.isArray(row.handling_history)
    ? row.handling_history
        .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object'))
        .map(h => ({
          id: String(h.id || `${row.id}-${h.created_at || Math.random()}`),
          action: String(h.action || 'ai_started'),
          from_mode: h.from_mode === 'ai_handling' || h.from_mode === 'human_handling' || h.from_mode === 'ai_paused' ? h.from_mode : null,
          to_mode: h.to_mode === 'ai_handling' || h.to_mode === 'human_handling' || h.to_mode === 'ai_paused' ? h.to_mode : handlingMode,
          actor_type: h.actor_type === 'human' || h.actor_type === 'ai' || h.actor_type === 'system' ? h.actor_type : undefined,
          actor_uid: typeof h.actor_uid === 'string' ? h.actor_uid : null,
          actor_name: typeof h.actor_name === 'string' ? h.actor_name : null,
          reason: typeof h.reason === 'string' ? h.reason : null,
          created_at: String(h.created_at || row.updated_at || new Date().toISOString()),
        }))
    : [];
  const rawPreview = row.last_message?.body || row.last_message_body || (typeof row.last_message === 'string' ? row.last_message : '') || messages.at(-1)?.body || '';
  return {
    id: row.id, name, initials: name.split(/\s+/).slice(0, 2).map((v: string) => v[0]).join(''),
    lastInboundAt: lastCustomerMessageAt(row, messages),
    humanAgent: row.human_agent === true,
    ...(typeof row.avatar_url === 'string' && row.avatar_url.startsWith('https://') ? { avatar: row.avatar_url } : {}),
    ...(typeof row.avatar_path === 'string' ? { avatarPath: row.avatar_path } : {}),
    channel: ['instagram', /* 'facebook', */ 'whatsapp', 'messenger', 'webchat', 'email'].includes(row.channel) ? row.channel : 'webchat',
    preview: stripLeakedActionJson(String(rawPreview)),
    time: row.updated_at || row.created_at || '', unread: row.unread_count ?? 0,
    tags: [], stage: row.stage || '', source: row.channel || '', phone: row.phone || '', email: row.email || '',
    location: '', assignee: row.assignee || '',
    aiState,
    handlingMode,
    handlingVersion: typeof row.handling_version === 'number' ? row.handling_version : 1,
    handledByUid: typeof row.handled_by_uid === 'string' ? row.handled_by_uid : null,
    handledByName: typeof row.handled_by_name === 'string' ? row.handled_by_name : null,
    takenOverAt: typeof row.taken_over_at === 'string' ? row.taken_over_at : null,
    handlingHistory,
    assistantName: typeof row.assistant_name === 'string' && row.assistant_name.trim() ? row.assistant_name.trim() : undefined,
    lastAction: normalizeAction(row.last_action),
    aiAutoReply: handlingMode === 'ai_handling',
    takenOver: handlingMode === 'human_handling',
    followUp: handlingMode === 'ai_handling', followUpRules: [true, true, true], starred: false, activity: [],
    messages: messages.map(message => ({
      id: message.id,
      // A media label such as "[Image]" only stands in for the file; hide it once the file is there.
      text: message.media?.url && MEDIA_LABEL.test(message.body || '') ? '' : stripLeakedActionJson(String(message.body || '')),
      ...(message.media?.url ? { attachments: [mediaAttachment(message)] } : {}),
      time: message.created_at || '',
      sender: ['agent', 'owner'].includes(String(message.actor || '')) ? 'agent' : message.role === 'assistant' || ['ai', 'assistant'].includes(message.sender) || ['ai', 'assistant'].includes(message.sender_type) || message.direction === 'outbound' ? 'ai' : 'customer',
      actorName: typeof message.actor_name === 'string' && message.actor_name.trim() ? message.actor_name.trim() : undefined,
      citationsCount: Array.isArray(message.citations) ? message.citations.length : 0,
      action: normalizeAction(message.action),
      buttons: normalizeButtons(message.buttons),
      ...(message.reactions && (message.reactions.customer || message.reactions.agent)
        ? { reactions: { customer: typeof message.reactions.customer === 'string' ? message.reactions.customer : null, agent: typeof message.reactions.agent === 'string' ? message.reactions.agent : null } }
        : {}),
      ...(message.delivery_status === 'failed'
        ? { status: 'failed' as const, error: message.delivery_error || 'Meta rejected this reply.' }
        : message.delivery_status === 'unknown'
          ? { status: 'unconfirmed' as const, error: message.delivery_error || 'Meta did not confirm this message.' }
          : {}),
    })),
  };
}
const INBOX_SWR_TTL_MS = 15 * 60 * 1000;
const warmInboxConversationsCache = new Map<string, { conversations: Conversation[]; ts: number }>();
const warmConversationDetailCache = new Map<string, Conversation>();
const inFlightInboxPrefetch = new Map<string, Promise<void>>();

function currentInboxScope(): string {
  const state = store.getState().auth;
  return JSON.stringify([state.user?.id, state.tenant?.id, state.role, state.impersonation?.user?.id]);
}

function inboxSwrKey(scope: string): string {
  return `gos.inbox.swr.v1:${scope}`;
}

function mergeConversationWithCachedDetail(scope: string, conv: Conversation): Conversation {
  const cached = warmConversationDetailCache.get(`${scope}:${conv.id}`);
  if (!cached) return conv;
  if (conv.messages.length > 0) {
    warmConversationDetailCache.set(`${scope}:${conv.id}`, conv);
    return conv;
  }
  return {
    ...conv,
    messages: cached.messages,
    ...(cached.handlingHistory.length > conv.handlingHistory.length ? { handlingHistory: cached.handlingHistory } : {}),
    ...(cached.lastInboundAt && !conv.lastInboundAt ? { lastInboundAt: cached.lastInboundAt } : {}),
  };
}

function readWarmInbox(scope: string): Conversation[] | undefined {
  const mem = warmInboxConversationsCache.get(scope);
  if (mem) return mem.conversations;
  try {
    if (typeof sessionStorage === 'undefined') return undefined;
    const raw = sessionStorage.getItem(inboxSwrKey(scope));
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { ts?: number; conversations?: Conversation[] };
    if (!parsed || typeof parsed.ts !== 'number' || Date.now() - parsed.ts > INBOX_SWR_TTL_MS) return undefined;
    if (!Array.isArray(parsed.conversations)) return undefined;
    warmInboxConversationsCache.set(scope, { conversations: parsed.conversations, ts: parsed.ts });
    for (const conv of parsed.conversations) {
      if (conv?.id && Array.isArray(conv.messages) && conv.messages.length > 0) {
        warmConversationDetailCache.set(`${scope}:${conv.id}`, conv);
      }
    }
    return parsed.conversations;
  } catch {
    return undefined;
  }
}

let warmInboxWriteTimer: ReturnType<typeof setTimeout> | null = null;
let warmInboxWriteIdle: number | null = null;
let pendingWarmInboxWrite: { scope: string; conversations: Conversation[]; ts: number } | null = null;

function flushWarmInboxStorage(): void {
  const payload = pendingWarmInboxWrite;
  pendingWarmInboxWrite = null;
  if (!payload) return;
  try {
    if (typeof sessionStorage === 'undefined') return;
    const compact = payload.conversations.slice(0, 40).map(conv => ({
      ...conv,
      messages: (conv.messages || []).slice(-30),
    }));
    const serialized = JSON.stringify({ ts: payload.ts, conversations: compact });
    if (serialized.length <= 220_000) {
      sessionStorage.setItem(inboxSwrKey(payload.scope), serialized);
    }
  } catch {
    // Ignore storage quota errors safely.
  }
}

function writeWarmInbox(scope: string, conversations: Conversation[]): void {
  const ts = Date.now();
  warmInboxConversationsCache.set(scope, { conversations, ts });
  for (const conv of conversations) {
    if (conv?.id && Array.isArray(conv.messages) && conv.messages.length > 0) {
      warmConversationDetailCache.set(`${scope}:${conv.id}`, conv);
    }
  }
  pendingWarmInboxWrite = { scope, conversations, ts };
  if (warmInboxWriteTimer !== null || warmInboxWriteIdle !== null) return;
  warmInboxWriteTimer = setTimeout(() => {
    warmInboxWriteTimer = null;
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      warmInboxWriteIdle = window.requestIdleCallback(() => {
        warmInboxWriteIdle = null;
        flushWarmInboxStorage();
      }, { timeout: 3000 });
    } else {
      flushWarmInboxStorage();
    }
  }, 1500);
}

function conversationsSignature(list: Conversation[]): string {
  return list
    .map(c => {
      const lastMsg = c.messages?.at(-1);
      return [
        c.id,
        c.name,
        c.channel,
        c.time,
        c.preview,
        c.unread,
        c.aiState,
        c.handlingMode,
        c.handlingVersion ?? 0,
        c.handlingHistory?.length ?? 0,
        c.takenOver ? 1 : 0,
        c.assignee,
        c.messages?.length ?? 0,
        lastMsg?.id ?? '',
        lastMsg?.status ?? '',
      ].join('\u001f');
    })
    .join('\u001e');
}

function scheduleIdleMirror(threads: Conversation[]): void {
  const run = () => mirrorInboxThreadsToFirestore(threads);
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 4000 });
  } else {
    setTimeout(run, 250);
  }
}

/** Shares already-fetched Inbox summaries (e.g. from SupportRoutingWatcher) with the Inbox view. */
export function seedWarmInboxConversations(conversations: Conversation[], explicitScope?: string): void {
  const scope = explicitScope || currentInboxScope();
  if (!scope || !Array.isArray(conversations)) return;
  const merged = conversations.map(conv => mergeConversationWithCachedDetail(scope, conv));
  writeWarmInbox(scope, merged);
}

/** Prefetches Inbox threads (and the top thread's messages) on sidebar hover or dashboard idle. */
export function prefetchGosInbox(): Promise<void> {
  if (import.meta.env.VITE_LOCAL_DEMO === 'true') return Promise.resolve();
  const authState = store.getState().auth;
  if (!authState.token || !authState.user?.id || !authState.tenant?.id) return Promise.resolve();
  if (inboxRetryAfterMs() > 0) return Promise.resolve();
  const scope = currentInboxScope();
  const cached = warmInboxConversationsCache.get(scope);
  if (cached && Date.now() - cached.ts < 15_000) return Promise.resolve();
  const existing = inFlightInboxPrefetch.get(scope);
  if (existing) return existing;

  const pending = gosApi
    .conversations()
    .then(async result => {
      if (currentInboxScope() !== scope || !Array.isArray(result.conversations)) return;
      const list = result.conversations.map(row =>
        mergeConversationWithCachedDetail(scope, normalizeConversation(row)),
      );
      writeWarmInbox(scope, list);
      const topId = list[0]?.id;
      if (topId && !topId.startsWith('crm-') && !inboxRetryAfterMs() && !warmConversationDetailCache.has(`${scope}:${topId}`)) {
        try {
          const detail = await gosApi.conversation(topId);
          if (currentInboxScope() !== scope || !detail?.conversation) return;
          const hydrated = normalizeConversation(detail.conversation, detail.messages);
          warmConversationDetailCache.set(`${scope}:${hydrated.id}`, hydrated);
          const latest = warmInboxConversationsCache.get(scope)?.conversations ?? list;
          writeWarmInbox(
            scope,
            latest.map(item => (item.id === hydrated.id ? hydrated : item)),
          );
        } catch {
          // Best-effort detail warmup.
        }
      }
    })
    .catch(() => {})
    .finally(() => {
      if (inFlightInboxPrefetch.get(scope) === pending) inFlightInboxPrefetch.delete(scope);
    });

  inFlightInboxPrefetch.set(scope, pending);
  return pending;
}

export function useGosInbox(enabled: boolean, selectedId: string) {
  const isTabActive = useKeepAliveTabActive();
  const liveInbox = useLocation().pathname.startsWith('/dashboard/inbox');
  const liveInboxRef = useRef(liveInbox);
  useEffect(() => {
    liveInboxRef.current = liveInbox;
  }, [liveInbox]);
  const activeEnabled = enabled && isTabActive;
  const scope = useSelector((state: RootState) => JSON.stringify([state.auth.user?.id, state.auth.tenant?.id, state.auth.role, state.auth.impersonation?.user?.id]));
  const warmInitial = enabled ? readWarmInbox(scope) : undefined;
  const [snapshot, setSnapshot] = useState<{ scope: string; conversations: Conversation[] }>(() => ({
    scope,
    conversations: warmInitial ?? [],
  }));
  const [loading, setLoading] = useState(() => enabled && !warmInitial);
  const [settledOnce, setSettledOnce] = useState(() => !enabled || Boolean(warmInitial));
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const selectedIdRef = useRef(selectedId);
  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const retry = useCallback(() => {
    setLoading(true);
    setError('');
    setRevision(v => v + 1);
  }, []);

  // Stage 1: Conversation list sync & live polling (never tears down when switching selected threads).
  // Pauses cleanly when detached in keep-alive so leaving /dashboard/inbox never triggers spurious fetches.
  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      setSettledOnce(false);
      return;
    }
    if (!isTabActive) {
      return;
    }
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const warm = readWarmInbox(scope);
    if (warm) {
      setSnapshot(prev => (prev.scope === scope && prev.conversations.length > 0 ? prev : { scope, conversations: warm }));
      setSettledOnce(true);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError('');
    let running = false;
    let consecutiveErrors = 0;
    let lastLoadAt = 0;
    let lastListSignature = warm ? conversationsSignature(warm) : '';
    const isInboxActiveNow = () =>
      typeof window !== 'undefined' && window.location.pathname.startsWith('/dashboard/inbox');
    const schedule = (ms: number) => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void load();
      }, Math.max(0, ms));
    };

    const load = async () => {
      if (running || controller.signal.aborted) return;
      if (document.hidden) return;
      running = true;
      lastLoadAt = Date.now();
      try {
        // Check the shared list/cooldown before issuing any detail requests.
        const result = await gosApi.conversations(controller.signal);
        if (controller.signal.aborted) return;
        if (!Array.isArray(result.conversations)) throw new Error('The Upklick API returned an invalid conversation list.');
        consecutiveErrors = 0;
        const cooldown = inboxRetryAfterMs();
        // Stage 1A: Commit list immediately using any cached thread messages (zero waiting for detail RTT).
        const baseList = result.conversations.map(row =>
          mergeConversationWithCachedDetail(scope, normalizeConversation(row)),
        );
        const nextBaseSig = conversationsSignature(baseList);
        const baseChanged = nextBaseSig !== lastListSignature;
        if (baseChanged) {
          lastListSignature = nextBaseSig;
          writeWarmInbox(scope, baseList);
          setSnapshot(previous => {
            if (previous.scope === scope && cooldown && previous.conversations.length) return previous;
            return { scope, conversations: baseList };
          });
        }
        setSettledOnce(true);
        setLoading(false);
        setError('');

        // Stage 1B: Refresh strictly the active selected conversation without blocking initial list paint.
        const currentSelected = selectedIdRef.current;
        const target = result.conversations.find(row => row.id === currentSelected)?.id || result.conversations[0]?.id;
        const cachedTarget = target ? warmConversationDetailCache.get(`${scope}:${target}`) : undefined;
        const needsDetailRefresh = Boolean(
          target &&
          !target.startsWith('crm-') &&
          !cooldown &&
          (!cachedTarget || !cachedTarget.messages.length || baseChanged),
        );
        if (needsDetailRefresh && target) {
          try {
            const detail = await gosApi.conversation(target, controller.signal);
            if (!controller.signal.aborted && detail?.conversation) {
              const hydrated = normalizeConversation(detail.conversation, detail.messages);
              warmConversationDetailCache.set(`${scope}:${hydrated.id}`, hydrated);
              setSnapshot(prev => {
                if (prev.scope !== scope) return prev;
                const nextList = prev.conversations.map(item => (item.id === hydrated.id ? hydrated : item));
                const nextSig = conversationsSignature(nextList);
                if (nextSig === lastListSignature) return prev;
                lastListSignature = nextSig;
                writeWarmInbox(scope, nextList);
                scheduleIdleMirror(nextList);
                return { scope, conversations: nextList };
              });
            }
          } catch {
            // Keep list rendered even if detail refresh fails transiently.
          }
        } else if (!cooldown && baseChanged) {
          scheduleIdleMirror(baseList);
        }

        if (liveInboxRef.current && isInboxActiveNow()) schedule(Math.max(cooldown, 8000));
      } catch (e) {
        if (!controller.signal.aborted) {
          consecutiveErrors += 1;
          setSnapshot(previous => previous.scope === scope ? previous : { scope, conversations: [] });
          setSettledOnce(true);
          setLoading(false);
          setError(e instanceof GosApiError && e.status === 429 ? '' : (e as Error).message);
          const retryAfterMs = e instanceof GosApiError && e.status === 429
            ? Math.max(30000, Number(e.details?.retryAfterMs) || 0)
            : 0;
          const backoffMs = Math.min(60000, 5000 * Math.pow(2, Math.max(0, consecutiveErrors - 1)));
          if (liveInboxRef.current && isInboxActiveNow()) schedule(Math.max(inboxRetryAfterMs(), retryAfterMs, backoffMs));
        }
      } finally {
        running = false;
      }
    };

    const onVisible = () => {
      if (document.hidden || !isInboxActiveNow()) return;
      const elapsed = Date.now() - lastLoadAt;
      if (elapsed < 2000) return;
      schedule(Math.max(inboxRetryAfterMs(), 300));
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    void load();
    return () => {
      controller.abort();
      if (timer !== null) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [enabled, isTabActive, revision, scope]);

  // Stage 2: Instant thread switch — serves cached messages immediately and refreshes only the clicked thread.
  useEffect(() => {
    if (!activeEnabled || !selectedId || selectedId.startsWith('crm-')) return;
    if (inboxRetryAfterMs() > 0) return;
    const controller = new AbortController();
    const cached = warmConversationDetailCache.get(`${scope}:${selectedId}`);
    if (cached && cached.messages.length > 0) {
      setSnapshot(prev => {
        if (prev.scope !== scope) return prev;
        const target = prev.conversations.find(item => item.id === selectedId);
        if (!target || target.messages.length > 0) return prev;
        return {
          scope,
          conversations: prev.conversations.map(item => (item.id === selectedId ? { ...item, messages: cached.messages } : item)),
        };
      });
    }
    void gosApi
      .conversation(selectedId, controller.signal)
      .then(detail => {
        if (controller.signal.aborted || !detail?.conversation) return;
        const hydrated = normalizeConversation(detail.conversation, detail.messages);
        warmConversationDetailCache.set(`${scope}:${hydrated.id}`, hydrated);
        setSnapshot(prev => {
          if (prev.scope !== scope) return prev;
          const nextList = prev.conversations.map(item => (item.id === hydrated.id ? hydrated : item));
          if (conversationsSignature(nextList) === conversationsSignature(prev.conversations)) return prev;
          writeWarmInbox(scope, nextList);
          return { scope, conversations: nextList };
        });
      })
      .catch(() => {
        // Transient single-thread fetch failures keep cached messages visible.
      });
    return () => controller.abort();
  }, [activeEnabled, selectedId, scope]);

  const visibleConversations = enabled && snapshot.scope === scope ? snapshot.conversations : [];
  const initialLoading = enabled && (snapshot.scope !== scope || !settledOnce || (loading && visibleConversations.length === 0));
  return { conversations: visibleConversations, loading, initialLoading, error: snapshot.scope === scope ? error : '', retry };
}
