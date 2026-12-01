import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Bot,
  Building2,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  Eye,
  MessageSquareOff,
  MessagesSquare,
  MoreVertical,
  Search,
  SlidersHorizontal,
  Star,
  UserCheck,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';
import {
  ADMIN_SOCIAL_CHANNELS,
  type AdminConversationMessage,
  type AdminConversationThread,
} from '../../backend/adminConversations';
import { AdminChannelIcon, type AdminSocialChannelId } from '../inbox/ChannelIcons';
import { AdminCustomSelect, type AdminSelectOption } from './AdminDashboardControls';
import { adminChannelLabel, verdictLabel } from './AdminConversationReportModal';
import { translateText, useUILanguage } from '../../i18n/display';
import { safeDate } from '../../utils/safeDate';
import { showToast } from '../../utils/toast';

const AVATAR_TONES = [
  'tone-violet',
  'tone-indigo',
  'tone-emerald',
  'tone-amber',
  'tone-rose',
  'tone-sky',
] as const;

export function avatarToneClass(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

export function resolveLocaleCode(uiLang: string): string {
  if (uiLang.startsWith('ar')) return 'ar-EG-u-nu-latn';
  if (uiLang.startsWith('nl')) return 'nl-NL';
  if (uiLang.startsWith('de')) return 'de-DE';
  return 'en-US';
}

export function formatListTimestamp(iso: string, ar: boolean, uiLang: string): string {
  const dt = safeDate(iso);
  if (!dt) return '';
  const locale = resolveLocaleCode(uiLang);
  const now = new Date();
  const sameDay =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    dt.getFullYear() === yesterday.getFullYear() &&
    dt.getMonth() === yesterday.getMonth() &&
    dt.getDate() === yesterday.getDate();

  const timeStr = dt.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (sameDay) return timeStr;
  if (isYesterday) {
    const yLabel = ar ? 'أمس' : translateText('Yesterday');
    return `${yLabel} ${timeStr}`;
  }
  return dt.toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
  });
}

export function formatBubbleTime(iso: string, uiLang: string): string {
  const dt = safeDate(iso);
  if (!dt) return '';
  return dt.toLocaleTimeString(resolveLocaleCode(uiLang), {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDayDivider(iso: string, ar: boolean, uiLang: string): string {
  const dt = safeDate(iso);
  if (!dt) return ar ? 'اليوم' : translateText('Today');
  const now = new Date();
  if (
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate()
  ) {
    return ar ? 'اليوم' : translateText('Today');
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    dt.getFullYear() === yesterday.getFullYear() &&
    dt.getMonth() === yesterday.getMonth() &&
    dt.getDate() === yesterday.getDate()
  ) {
    return ar ? 'أمس' : translateText('Yesterday');
  }
  return dt.toLocaleDateString(resolveLocaleCode(uiLang), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function stageDisplayLabel(raw: string, ar: boolean): string {
  const clean = String(raw || '').trim();
  if (!clean || clean.toLowerCase() === 'lead' || clean === 'LEAD_CAPTURED' || clean.toLowerCase() === 'new lead') {
    return ar ? 'عميل محتمل' : translateText('Potential Lead');
  }
  const map: Record<string, [string, string]> = {
    interested: ['Interested Lead', 'عميل مهتم'],
    qualified: ['Qualified Lead', 'عميل مؤهل'],
    booking: ['Booking Stage', 'مرحلة حجز'],
    booked: ['Booked', 'حجز مؤكد'],
    customer: ['Active Customer', 'عميل فعلي'],
    active_customer: ['Active Customer', 'عميل فعلي'],
    payment_completed: ['Paid Customer', 'عميل دافع'],
    contacted: ['Contacted', 'تم التواصل'],
    human_handoff: ['Human Follow-up', 'متابعة بشرية'],
    open: ['Active Thread', 'محادثة نشطة'],
    closed: ['Closed', 'مغلقة'],
    resolved: ['Resolved', 'تم الحل'],
  };
  const found = map[clean.toLowerCase()];
  if (found) return ar ? found[1] : translateText(found[0]);
  return clean;
}

export const AdminReadOnlyMessageStream: React.FC<{
  thread: AdminConversationThread;
}> = ({ thread }) => {
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [thread.key, thread.messages.length]);

  const groupedItems = useMemo(() => {
    const items: Array<
      | { kind: 'divider'; id: string; label: string }
      | { kind: 'message'; message: AdminConversationMessage }
    > = [];
    let lastDayKey = '';

    for (const msg of thread.messages) {
      const dt = safeDate(msg.timestampIso);
      const dayKey = dt
        ? `${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}`
        : 'today';
      if (dayKey !== lastDayKey) {
        lastDayKey = dayKey;
        items.push({
          kind: 'divider',
          id: `div_${dayKey}_${items.length}`,
          label: formatDayDivider(msg.timestampIso, ar, uiLang),
        });
      }
      items.push({ kind: 'message', message: msg });
    }
    return items;
  }, [thread.messages, ar, uiLang]);

  return (
    <div ref={scrollRef} className="adm-conv-stream" role="log" aria-live="polite">
      {groupedItems.length === 0 ? (
        <div className="adm-conv-stream-empty">
          <span className="adm-conv-stream-empty-icon">
            <MessagesSquare size={24} />
          </span>
          <h4>{t('No Stored Message Bubbles Yet', 'لا توجد فقاعات رسائل مسجّلة بعد')}</h4>
          <p>
            {t(
              'Conversation metadata and routing state are synced live from Firebase. Messages appear here automatically as the workspace exchanges replies.',
              'تمت مزامنة بيانات المحادثة وحالة التوجيه مباشرة من Firebase. ستظهر الرسائل النصية هنا تلقائياً فور تبادلها داخل مساحة العميل.',
            )}
          </p>
        </div>
      ) : (
        groupedItems.map(entry => {
          if (entry.kind === 'divider') {
            return (
              <div key={entry.id} className="adm-conv-day-divider">
                <span>{entry.label}</span>
              </div>
            );
          }

          const { message } = entry;
          if (message.sender === 'system') {
            const isTakeover = message.eventKind === 'takeover';
            return (
              <div
                key={message.id}
                className={`adm-conv-system-pill${isTakeover ? ' is-takeover' : ''}`}
              >
                <Zap size={13} />
                <span>
                  {isTakeover
                    ? t('Take over conversation', 'تولي المحادثة يدوياً')
                    : t('Conversation Handoff', 'تحويل المحادثة للمتابعة')}
                  {message.actorLabel ? ` · ${message.actorLabel}` : ''}
                </span>
                {message.timestampIso && (
                  <time>{formatBubbleTime(message.timestampIso, uiLang)}</time>
                )}
              </div>
            );
          }

          const isOutbound = message.sender === 'ai' || message.sender === 'agent';
          const timeText = formatBubbleTime(message.timestampIso, uiLang);

          return (
            <div
              key={message.id}
              className={`adm-conv-msg-row ${isOutbound ? 'is-outbound' : 'is-inbound'}`}
            >
              <div className={`adm-conv-bubble ${isOutbound ? 'is-outbound' : 'is-inbound'}`}>
                {isOutbound && (
                  <span className="adm-conv-sender-chip">
                    {message.sender === 'ai' ? (
                      <>
                        <Bot size={11} />
                        {t('AI Assistant', 'المساعد الذكي')}
                      </>
                    ) : (
                      <>
                        <UserCheck size={11} />
                        {thread.assigneeName || t('Team Member', 'فريق المتابعة')}
                      </>
                    )}
                  </span>
                )}
                <p dir="auto">{message.text}</p>
              </div>
              <div className="adm-conv-msg-meta">
                {isOutbound && (
                  <CheckCheck
                    size={14}
                    className={`adm-conv-ticks${message.status === 'failed' ? ' is-failed' : ''}`}
                    aria-hidden="true"
                  />
                )}
                {timeText && <time>{timeText}</time>}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
};

interface AdminConversationsTabProps {
  threads: AdminConversationThread[];
  workspaces: { id: string; name: string }[];
  loading: boolean;
  selectedKey: string;
  onSelectThread: (key: string) => void;
  workspaceFilter: string;
  onWorkspaceFilterChange: (wsId: string) => void;
  onOpenAssign: (thread: AdminConversationThread) => void;
  onOpenEvaluate: (thread: AdminConversationThread, initialStars?: number) => void;
  onOpenReportsHistory: (thread: AdminConversationThread) => void;
  onOpenReviewPage: (thread: AdminConversationThread) => void;
}

type SortMode = 'newest' | 'oldest' | 'unread' | 'takeover' | 'unevaluated';

export const AdminConversationsTab: React.FC<AdminConversationsTabProps> = ({
  threads,
  workspaces,
  loading,
  selectedKey,
  onSelectThread,
  workspaceFilter,
  onWorkspaceFilterChange,
  onOpenAssign,
  onOpenEvaluate,
  onOpenReportsHistory,
  onOpenReviewPage,
}) => {
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));

  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<AdminSocialChannelId | 'all'>('all');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [evalFilter, setEvalFilter] = useState<'all' | 'evaluated' | 'unevaluated'>('all');
  const [onlyTakeover, setOnlyTakeover] = useState(false);
  const [filterPopoverOpen, setFilterPopoverOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [hoverStars, setHoverStars] = useState(0);

  const filterWrapRef = useRef<HTMLDivElement>(null);
  const moreWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (filterPopoverOpen && filterWrapRef.current && !filterWrapRef.current.contains(target)) {
        setFilterPopoverOpen(false);
      }
      if (moreMenuOpen && moreWrapRef.current && !moreWrapRef.current.contains(target)) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [filterPopoverOpen, moreMenuOpen]);

  const sortOptions: readonly AdminSelectOption[] = useMemo(
    () => [
      { value: 'newest', label: t('Newest first', 'الأحدث أولاً') },
      { value: 'oldest', label: t('Oldest first', 'الأقدم أولاً') },
      { value: 'unread', label: t('Unread first', 'غير المقروءة أولاً') },
      { value: 'takeover', label: t('Takeovers first', 'تولي المحادثة أولاً') },
      { value: 'unevaluated', label: t('Needs evaluation', 'غير المقيّمة أولاً') },
    ],
    [ar, uiLang],
  );

  const workspaceOptions: readonly AdminSelectOption[] = useMemo(
    () => [
      { value: '', label: t('All Client Workspaces', 'جميع مساحات العملاء') },
      ...workspaces.map(ws => ({ value: ws.id, label: ws.name })),
    ],
    [workspaces, ar, uiLang],
  );

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = threads.filter(item => {
      if (workspaceFilter && item.workspaceId !== workspaceFilter) return false;
      if (channelFilter !== 'all' && item.channel !== channelFilter) return false;
      if (onlyTakeover && !item.hasTakeoverEvent) return false;
      if (evalFilter === 'evaluated' && item.reports.length === 0) return false;
      if (evalFilter === 'unevaluated' && item.reports.length > 0) return false;
      if (q) {
        const haystack = [
          item.customerName,
          item.workspaceName,
          item.preview,
          item.phone,
          item.email,
          item.assigneeName,
          item.conversationId,
          adminChannelLabel(item.channel, ar),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const copy = [...list];
    copy.sort((a, b) => {
      const ta = safeDate(a.updatedAt)?.getTime() ?? 0;
      const tb = safeDate(b.updatedAt)?.getTime() ?? 0;
      if (sortMode === 'oldest') return ta - tb;
      if (sortMode === 'unread') {
        if (b.unread !== a.unread) return b.unread - a.unread;
        return tb - ta;
      }
      if (sortMode === 'takeover') {
        if (Number(b.hasTakeoverEvent) !== Number(a.hasTakeoverEvent)) {
          return Number(b.hasTakeoverEvent) - Number(a.hasTakeoverEvent);
        }
        return tb - ta;
      }
      if (sortMode === 'unevaluated') {
        const aUn = a.reports.length === 0 ? 1 : 0;
        const bUn = b.reports.length === 0 ? 1 : 0;
        if (bUn !== aUn) return bUn - aUn;
        return tb - ta;
      }
      return tb - ta;
    });
    return copy;
  }, [threads, workspaceFilter, channelFilter, onlyTakeover, evalFilter, search, sortMode, ar]);

  const activeThread = useMemo(
    () =>
      filteredThreads.find(item => item.key === selectedKey) ??
      filteredThreads[0] ??
      null,
    [filteredThreads, selectedKey],
  );

  useEffect(() => {
    if (activeThread && activeThread.key !== selectedKey) {
      onSelectThread(activeThread.key);
    }
  }, [activeThread?.key, selectedKey, onSelectThread]);

  const activeExtraFiltersCount =
    (workspaceFilter ? 1 : 0) +
    (evalFilter !== 'all' ? 1 : 0) +
    (onlyTakeover ? 1 : 0);

  const exportTranscript = (th: AdminConversationThread) => {
    const lines = [
      `UpKlick Admin Conversation Inspection Transcript`,
      `Workspace: ${th.workspaceName}`,
      `Lead / Customer: ${th.customerName}`,
      `Channel: ${adminChannelLabel(th.channel, false)}`,
      `Assignee: ${th.assigneeName || 'Unassigned'}`,
      `Takeover Active: ${th.takenOver ? 'Yes' : 'No'}`,
      `----------------------------------------`,
      ...th.messages.map(
        m =>
          `[${m.timestampIso || '—'}] ${m.sender.toUpperCase()}: ${m.text}`,
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `conversation-${th.conversationId.slice(0, 12)}.txt`;
    link.click();
    URL.revokeObjectURL(url);
    showToast.success(t('Conversation transcript exported.', 'تم تصدير سجل المحادثة بنجاح.'));
  };

  return (
    <div className={`adm-conv-split${mobileDetailOpen ? ' is-mobile-detail' : ''}`}>
      {/* Master List Pane (Right in RTL, Left in LTR — matching conversition.jpeg) */}
      <aside className="adm-conv-list-card" aria-label={t('Conversations list', 'قائمة المحادثات')}>
        <div className="adm-conv-list-top">
          {/* Search Input */}
          <label className="adm-conv-search">
            <Search size={15} />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={t('Search conversations...', 'ابحث في المحادثات...')}
              aria-label={t('Search conversations', 'ابحث في المحادثات')}
            />
            {search && (
              <button
                type="button"
                className="adm-conv-clear-btn"
                aria-label={t('Clear search', 'مسح البحث')}
                onClick={() => setSearch('')}
              >
                <X size={13} />
              </button>
            )}
          </label>

          {/* Channel Filter Icons Bar: All + Messenger, Instagram, WhatsApp, Website Chat, Telegram */}
          <div
            className="adm-conv-channel-bar"
            role="tablist"
            aria-label={t('Filter by social channel', 'تصفية حسب القناة')}
          >
            <button
              type="button"
              role="tab"
              aria-selected={channelFilter === 'all'}
              className={`adm-conv-ch-all${channelFilter === 'all' ? ' is-active' : ''}`}
              onClick={() => setChannelFilter('all')}
            >
              {t('All', 'الكل')}
            </button>
            {ADMIN_SOCIAL_CHANNELS.map(ch => {
              const active = channelFilter === ch;
              const label = adminChannelLabel(ch, ar);
              return (
                <button
                  key={ch}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={label}
                  title={label}
                  className={`adm-conv-ch-icon-btn${active ? ' is-active' : ''}`}
                  onClick={() => setChannelFilter(active ? 'all' : ch)}
                >
                  <AdminChannelIcon channel={ch} size={18} />
                </button>
              );
            })}
          </div>

          {/* Sort & Filter Controls Row */}
          <div className="adm-conv-sort-row">
            <AdminCustomSelect
              value={sortMode}
              options={sortOptions}
              onChange={val => setSortMode((val as SortMode) || 'newest')}
              ariaLabel={t('Sort conversations', 'ترتيب المحادثات')}
              size="xs"
            />

            <div className="adm-conv-filter-anchor" ref={filterWrapRef}>
              <button
                type="button"
                className={`adm-conv-filter-btn${activeExtraFiltersCount > 0 ? ' is-active' : ''}`}
                aria-label={t('Advanced filters', 'تصفية متقدمة')}
                aria-expanded={filterPopoverOpen}
                onClick={() => setFilterPopoverOpen(v => !v)}
              >
                <SlidersHorizontal size={15} />
                {activeExtraFiltersCount > 0 && (
                  <span className="adm-conv-filter-dot">{activeExtraFiltersCount}</span>
                )}
              </button>

              {filterPopoverOpen && (
                <div className="adm-conv-popover is-filter">
                  <div className="adm-conv-popover-head">
                    <strong>{t('Filter Conversations', 'تصفية المحادثات')}</strong>
                    {activeExtraFiltersCount > 0 && (
                      <button
                        type="button"
                        className="adm-conv-link-btn"
                        onClick={() => {
                          onWorkspaceFilterChange('');
                          setEvalFilter('all');
                          setOnlyTakeover(false);
                        }}
                      >
                        {t('Reset', 'إعادة ضبط')}
                      </button>
                    )}
                  </div>

                  <div className="adm-conv-popover-field">
                    <span>{t('Client Workspace', 'مساحة عمل العميل')}</span>
                    <AdminCustomSelect
                      value={workspaceFilter}
                      options={workspaceOptions}
                      onChange={onWorkspaceFilterChange}
                      ariaLabel={t('Client Workspace', 'مساحة عمل العميل')}
                      size="xs"
                      fullWidth
                    />
                  </div>

                  <div className="adm-conv-popover-field">
                    <span>{t('Evaluation Status', 'حالة التقييم')}</span>
                    <div className="adm-conv-seg">
                      {(
                        [
                          ['all', t('All', 'الكل')],
                          ['evaluated', t('Evaluated', 'مقيّمة')],
                          ['unevaluated', t('Unevaluated', 'غير مقيّمة')],
                        ] as const
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          className={evalFilter === val ? 'is-active' : ''}
                          onClick={() => setEvalFilter(val)}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="adm-conv-check-row">
                    <input
                      type="checkbox"
                      checked={onlyTakeover}
                      onChange={e => setOnlyTakeover(e.target.checked)}
                    />
                    <span>{t('Take over conversation only', 'المحادثات المتولاة يدوياً فقط')}</span>
                  </label>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Thread Items List */}
        <div className="adm-conv-list-scroll" role="listbox" aria-label={t('Threads', 'المحادثات')}>
          {loading && threads.length === 0 ? (
            <div className="adm-conv-skeleton-list" role="status" aria-label={t('Loading conversations...', 'جاري تحميل المحادثات...')}>
              {[1, 2, 3, 4, 5].map(idx => (
                <div key={idx} className="adm-conv-skeleton-item">
                  <span className="adm-conv-sk-circle" />
                  <div className="adm-conv-sk-lines">
                    <span className="adm-conv-sk-line is-w60" />
                    <span className="adm-conv-sk-line is-w90" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredThreads.length === 0 ? (
            <div className="adm-conv-list-empty">
              <MessagesSquare size={26} />
              <strong>{t('No matching conversations', 'لا توجد محادثات مطابقة')}</strong>
              <p>
                {threads.length === 0
                  ? t(
                      'Live client workspace conversations will appear here automatically.',
                      'ستظهر المحادثات المباشرة الخاصة بمساحات عمل عملائك هنا تلقائياً.',
                    )
                  : t(
                      'Try adjusting your search query or channel filters.',
                      'جرّب تعديل كلمة البحث أو فلاتر القنوات المختارة.',
                    )}
              </p>
            </div>
          ) : (
            filteredThreads.map(item => {
              const selected = activeThread?.key === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={`adm-conv-thread-item${selected ? ' is-selected' : ''}`}
                  onClick={() => {
                    onSelectThread(item.key);
                    setMobileDetailOpen(true);
                  }}
                >
                  <div className="adm-conv-avatar-wrap">
                    {item.avatar ? (
                      <img src={item.avatar} alt="" className="adm-conv-avatar" />
                    ) : (
                      <span className={`adm-conv-avatar ${avatarToneClass(item.customerName)}`}>
                        {item.initials}
                      </span>
                    )}
                    <span className="adm-conv-avatar-ch" aria-hidden="true">
                      <AdminChannelIcon channel={item.channel} size={15} />
                    </span>
                  </div>

                  <div className="adm-conv-item-body">
                    <div className="adm-conv-item-row1">
                      <strong className="adm-conv-item-name" dir="auto">
                        {item.customerName}
                      </strong>
                      <time className="adm-conv-item-time">
                        {formatListTimestamp(item.updatedAt, ar, uiLang)}
                      </time>
                    </div>

                    <div className="adm-conv-item-ws-row">
                      <span className="adm-conv-ws-tag" dir="auto">
                        <Building2 size={10} />
                        {item.workspaceName}
                      </span>
                      {item.hasTakeoverEvent && (
                        <span className="adm-conv-takeover-micro">
                          {t('Take over', 'تولي')}
                        </span>
                      )}
                    </div>

                    <div className="adm-conv-item-row2">
                      <span className="adm-conv-item-preview" dir="auto">
                        {item.preview}
                      </span>
                      <span className="adm-conv-item-badges">
                        {item.latestReport && (
                          <span
                            className="adm-conv-rating-mini"
                            title={t('Admin Evaluation Score', 'تقييم الإدارة')}
                          >
                            <Star size={10} fill="currentColor" />
                            {item.latestReport.overallRating.toFixed(1)}
                          </span>
                        )}
                        {item.unread > 0 && (
                          <span className="adm-conv-unread-pill">
                            {item.unread > 99 ? '99+' : item.unread}
                          </span>
                        )}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Read-Only Thread Inspection & Evaluation Pane */}
      <section className="adm-conv-thread-card" aria-label={t('Conversation inspection', 'معاينة وتقييم المحادثة')}>
        {!activeThread ? (
          <div className="adm-conv-thread-placeholder">
            <span className="adm-conv-placeholder-icon">
              <MessagesSquare size={28} />
            </span>
            <h3>{t('Select a Conversation to Inspect', 'اختر محادثة للمعاينة والتقييم')}</h3>
            <p>
              {t(
                'Review client-to-lead threads in read-only supervision mode and send structured evaluation reports.',
                'استعرض محادثات مساحات عمل العملاء مع عملائهم المحتملين في وضع الإشراف وأرسل تقارير تقييم احترافية.',
              )}
            </p>
          </div>
        ) : (
          <>
            {/* Thread Header (matching conversition.jpeg) */}
            <header className="adm-conv-thread-head">
              <div className="adm-conv-thread-identity">
                <button
                  type="button"
                  className="adm-conv-mobile-back"
                  aria-label={t('Back to list', 'العودة للقائمة')}
                  onClick={() => setMobileDetailOpen(false)}
                >
                  {ar ? <ArrowRight size={16} /> : <ArrowLeft size={16} />}
                </button>

                {activeThread.avatar ? (
                  <img src={activeThread.avatar} alt="" className="adm-conv-avatar is-lg" />
                ) : (
                  <span className={`adm-conv-avatar is-lg ${avatarToneClass(activeThread.customerName)}`}>
                    {activeThread.initials}
                  </span>
                )}

                <div className="adm-conv-identity-copy">
                  <div className="adm-conv-identity-title">
                    <h2 dir="auto">{activeThread.customerName}</h2>
                    <AdminChannelIcon channel={activeThread.channel} size={16} />
                    {activeThread.hasTakeoverEvent && (
                      <span className="adm-conv-head-pill is-takeover">
                        <Zap size={11} />
                        {t('Take over conversation', 'تولي المحادثة')}
                      </span>
                    )}
                  </div>
                  <p className="adm-conv-identity-sub">
                    <span>{adminChannelLabel(activeThread.channel, ar)}</span>
                    <i>·</i>
                    <span>{stageDisplayLabel(activeThread.stage, ar)}</span>
                    <i>·</i>
                    <span dir="auto">{activeThread.workspaceName}</span>
                    {activeThread.assigneeName && (
                      <>
                        <i>·</i>
                        <span className="adm-conv-assignee-inline" dir="auto">
                          {t('Assigned:', 'مُعيّن:')} {activeThread.assigneeName}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="adm-conv-thread-actions">
                {/* Assign Action (`تعيين` matching conversition.jpeg) */}
                <button
                  type="button"
                  className="adm-conv-action-btn"
                  onClick={() => onOpenAssign(activeThread)}
                >
                  <UserPlus size={15} />
                  <span>{t('Assign', 'تعيين')}</span>
                </button>

                {/* Evaluate & Send Report Action */}
                <button
                  type="button"
                  className="adm-conv-action-btn is-accent"
                  onClick={() => onOpenEvaluate(activeThread)}
                >
                  <ClipboardCheck size={15} />
                  <span>{t('Evaluate & Report', 'تقييم وتقرير')}</span>
                </button>

                {/* More Menu (`⋮` in conversition.jpeg) */}
                <div className="adm-conv-menu-anchor" ref={moreWrapRef}>
                  <button
                    type="button"
                    className="adm-conv-icon-btn"
                    aria-label={t('More options', 'خيارات إضافية')}
                    onClick={() => setMoreMenuOpen(v => !v)}
                  >
                    <MoreVertical size={16} />
                  </button>
                  {moreMenuOpen && (
                    <div className="adm-conv-popover is-menu">
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onOpenReviewPage(activeThread);
                        }}
                      >
                        <Eye size={14} />
                        {t('Open Full Review Page', 'فتح صفحة المراجعة الكاملة')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onOpenReportsHistory(activeThread);
                        }}
                      >
                        <Award size={14} />
                        {t('Reports Sent to User', 'تقارير التقييم المرسلة للمستخدم')} (
                        {activeThread.reports.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(activeThread.conversationId);
                          showToast.success(t('Conversation ID copied.', 'تم نسخ معرّف المحادثة.'));
                          setMoreMenuOpen(false);
                        }}
                      >
                        <Copy size={14} />
                        {t('Copy Reference ID', 'نسخ الرقم المرجعي')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          exportTranscript(activeThread);
                        }}
                      >
                        <Download size={14} />
                        {t('Export Transcript', 'تصدير نص المحادثة')}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </header>

            {/* Latest Evaluation Report Banner (when evaluated) */}
            {activeThread.latestReport && (
              <div className="adm-conv-eval-strip">
                <div className="adm-conv-eval-strip-main">
                  <span className="adm-conv-eval-badge">
                    <Star size={12} fill="currentColor" />
                    {activeThread.latestReport.overallRating.toFixed(1)}
                  </span>
                  <span className={`adm-conv-verdict-pill is-${activeThread.latestReport.verdict}`}>
                    {verdictLabel(activeThread.latestReport.verdict, ar)}
                  </span>
                  <span className="adm-conv-eval-strip-title" dir="auto">
                    {activeThread.latestReport.title}
                  </span>
                  {(activeThread.latestReport.acknowledgedBy.length > 0 ||
                    Boolean(activeThread.latestReport.acknowledgedAt)) && (
                    <span className="adm-conv-eval-ack">
                      <CheckCircle2 size={12} />
                      {t('Seen by user', 'اطّلع عليه المستخدم')}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="adm-conv-eval-history-btn"
                  onClick={() => onOpenReportsHistory(activeThread)}
                >
                  {t('View Reports', 'عرض التقارير')} ({activeThread.reports.length})
                </button>
              </div>
            )}

            {/* Read-Only Chronological Message Bubbles */}
            <AdminReadOnlyMessageStream thread={activeThread} />

            {/* Read-Only Inspection & Evaluation Footer (NO chat input box!) */}
            <footer className="adm-conv-readonly-foot">
              <div className="adm-conv-readonly-notice">
                <span className="adm-conv-readonly-icon">
                  <MessageSquareOff size={15} />
                </span>
                <div>
                  <strong>
                    {t(
                      'Read-only inspection view',
                      'وضع المعاينة والإشراف فقط (للقراءة فقط)',
                    )}
                  </strong>
                  <span>
                    {t(
                      'Live thread between the user workspace and their lead. Evaluate quality and send structured reports to the user below.',
                      'هذه المحادثة بين مساحة عمل المستخدم وعميله المحتمل. يمكنك تقييم الجودة وإرسال تقرير مهني للمستخدم.',
                    )}
                  </span>
                </div>
              </div>

              <div className="adm-conv-quick-eval">
                <div
                  className="adm-conv-quick-stars"
                  role="group"
                  aria-label={t('Quick star evaluation', 'تقييم سريع بالنجوم')}
                  onMouseLeave={() => setHoverStars(0)}
                >
                  {[1, 2, 3, 4, 5].map(star => {
                    const currentScore =
                      hoverStars || Math.round(activeThread.latestReport?.overallRating ?? 0);
                    const lit = star <= currentScore;
                    return (
                      <button
                        key={star}
                        type="button"
                        className={`adm-conv-qstar${lit ? ' is-lit' : ''}`}
                        aria-label={`${t('Rate', 'تقييم')} ${star}/5`}
                        title={`${t('Evaluate with', 'تقييم بـ')} ${star} ${t('stars', 'نجوم')}`}
                        onMouseEnter={() => setHoverStars(star)}
                        onClick={() => onOpenEvaluate(activeThread, star)}
                      >
                        <Star size={16} fill={lit ? 'currentColor' : 'none'} />
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  className="adm-conv-btn-primary is-compact"
                  onClick={() => onOpenEvaluate(activeThread)}
                >
                  <Award size={14} />
                  <span>{t('Send Report to User', 'إرسال التقرير إلى المستخدم')}</span>
                </button>
              </div>
            </footer>
          </>
        )}
      </section>
    </div>
  );
};
