import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  Eye,
  Filter,
  MoreHorizontal,
  Search,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  ADMIN_SOCIAL_CHANNELS,
  updateAdminTransfersStatus,
  type AdminAssigneeOption,
  type AdminConversationThread,
  type AdminEventKind,
  type AdminTransferStatus,
} from '../../backend/adminConversations';
import { AdminChannelIcon, type AdminSocialChannelId } from '../inbox/ChannelIcons';
import { AdminCustomSelect, type AdminSelectOption } from './AdminDashboardControls';
import { adminChannelLabel } from './AdminConversationReportModal';
import { translateText, useUILanguage } from '../../i18n/display';
import { safeDate } from '../../utils/safeDate';
import { showToast } from '../../utils/toast';
import { backendError } from '../../backend/firebase';

export function transferStatusLabel(status: AdminTransferStatus, ar: boolean): string {
  const map: Record<AdminTransferStatus, [string, string]> = {
    transferred: ['Transferred for follow-up', 'محوّلة للمتابعة'],
    under_review: ['Under review', 'قيد المراجعة'],
    awaiting_reply: ['Awaiting reply', 'بانتظار الرد'],
    closed: ['Closed', 'مغلقة'],
  };
  const pair = map[status] ?? map.transferred;
  return ar ? pair[1] : translateText(pair[0]);
}

export function formatRelativeActivity(iso: string, ar: boolean, uiLang: string): string {
  const parsed = safeDate(iso);
  if (!parsed) return '—';
  const diffSec = Math.max(0, Math.round((Date.now() - parsed.getTime()) / 1000));
  if (diffSec < 60) return ar ? 'الآن' : translateText('Just now');
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) {
    if (ar) {
      if (mins === 1) return 'منذ دقيقة';
      if (mins === 2) return 'منذ دقيقتين';
      if (mins >= 3 && mins <= 10) return `منذ ${mins} دقائق`;
      return `منذ ${mins} دقيقة`;
    }
    if (uiLang.startsWith('nl')) return `${mins} min geleden`;
    if (uiLang.startsWith('de')) return `vor ${mins} Min.`;
    return `${mins} min ago`;
  }
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    if (ar) {
      if (hours === 1) return 'منذ ساعة';
      if (hours === 2) return 'منذ ساعتين';
      if (hours >= 3 && hours <= 10) return `منذ ${hours} ساعات`;
      return `منذ ${hours} ساعة`;
    }
    if (uiLang.startsWith('nl')) return `${hours} uur geleden`;
    if (uiLang.startsWith('de')) return `vor ${hours} Std.`;
    return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  }
  const days = Math.floor(hours / 24);
  if (days <= 30) {
    if (ar) {
      if (days === 1) return 'منذ يوم';
      if (days === 2) return 'منذ يومين';
      if (days >= 3 && days <= 10) return `منذ ${days} أيام`;
      return `منذ ${days} يوماً`;
    }
    if (uiLang.startsWith('nl')) return `${days}d geleden`;
    if (uiLang.startsWith('de')) return `vor ${days} T.`;
    return days === 1 ? '1 day ago' : `${days} days ago`;
  }
  const locale = ar ? 'ar-EG-u-nu-latn' : uiLang.startsWith('nl') ? 'nl-NL' : uiLang.startsWith('de') ? 'de-DE' : 'en-US';
  return parsed.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' });
}

export const TransferStatusBadge: React.FC<{
  status: AdminTransferStatus;
  ar: boolean;
}> = ({ status, ar }) => {
  return (
    <span className={`adm-tr-status-pill is-${status}`}>
      {status === 'transferred' && <Check size={12} strokeWidth={2.5} />}
      {status === 'under_review' && <Clock size={12} strokeWidth={2.2} />}
      {status === 'awaiting_reply' && <MoreHorizontal size={13} strokeWidth={2.4} />}
      {status === 'closed' && <X size={12} strokeWidth={2.5} />}
      <span>{transferStatusLabel(status, ar)}</span>
    </span>
  );
};

interface AdminTransfersTabProps {
  transfers: AdminConversationThread[];
  kpis: {
    totalTransfers: number;
    transferredForFollowUp: number;
    underReview: number;
    closed: number;
    takeoverCount: number;
  };
  workspaces: { id: string; name: string }[];
  assignees: AdminAssigneeOption[];
  loading: boolean;
  adminUid: string;
  adminName: string;
  workspaceFilter: string;
  onWorkspaceFilterChange: (wsId: string) => void;
  onOpenAssign: (threads: AdminConversationThread[]) => void;
  onOpenReview: (thread: AdminConversationThread) => void;
}

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

type PageToken = number | 'ellipsis-start' | 'ellipsis-end';

function buildPaginationTokens(currentPage: number, totalPages: number): PageToken[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }
  const tokens: PageToken[] = [1];
  const windowStart = Math.max(2, currentPage - 1);
  const windowEnd = Math.min(totalPages - 1, currentPage + 1);

  if (windowStart > 2) {
    tokens.push('ellipsis-start');
  }
  for (let p = windowStart; p <= windowEnd; p += 1) {
    tokens.push(p);
  }
  if (windowEnd < totalPages - 1) {
    tokens.push('ellipsis-end');
  }
  tokens.push(totalPages);
  return tokens;
}

export const AdminTransfersTab: React.FC<AdminTransfersTabProps> = ({
  transfers,
  kpis,
  workspaces,
  assignees,
  loading,
  adminUid,
  adminName,
  workspaceFilter,
  onWorkspaceFilterChange,
  onOpenAssign,
  onOpenReview,
}) => {
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));

  const [search, setSearch] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState<AdminSocialChannelId | 'all'>('all');
  const [eventKindFilter, setEventKindFilter] = useState<'all' | AdminEventKind>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [updatingBulk, setUpdatingBulk] = useState(false);
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useState(1);

  const filterWrapRef = useRef<HTMLDivElement>(null);
  const statusMenuRef = useRef<HTMLDivElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (filterOpen && filterWrapRef.current && !filterWrapRef.current.contains(target)) {
        setFilterOpen(false);
      }
      if (statusMenuOpen && statusMenuRef.current && !statusMenuRef.current.contains(target)) {
        setStatusMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [filterOpen, statusMenuOpen]);

  const assigneeOptions: readonly AdminSelectOption[] = useMemo(() => {
    const names = new Set<string>();
    for (const tr of transfers) {
      if (tr.assigneeName) names.add(tr.assigneeName);
    }
    for (const a of assignees) {
      if (a.name) names.add(a.name);
    }
    return [
      { value: '', label: t('All Follow-up Assignees', 'جميع المعينين للمتابعة') },
      ...[...names]
        .sort((a, b) => a.localeCompare(b))
        .map(name => ({ value: name, label: name })),
      { value: '__unassigned__', label: t('Unassigned', 'غير معيّن') },
    ];
  }, [transfers, assignees, ar, uiLang]);

  const workspaceOptions: readonly AdminSelectOption[] = useMemo(
    () => [
      { value: '', label: t('All Client Workspaces', 'جميع مساحات العملاء') },
      ...workspaces.map(ws => ({ value: ws.id, label: ws.name })),
    ],
    [workspaces, ar, uiLang],
  );

  const statusOptions: readonly AdminSelectOption[] = useMemo(
    () => [
      { value: '', label: t('All Statuses', 'جميع الحالات') },
      { value: 'transferred', label: t('Transferred for follow-up', 'محوّلة للمتابعة') },
      { value: 'takeover_only', label: t('Take over conversation', 'تولي المحادثة يدوياً') },
      { value: 'under_review', label: t('Under review', 'قيد المراجعة') },
      { value: 'awaiting_reply', label: t('Awaiting reply', 'بانتظار الرد') },
      { value: 'closed', label: t('Closed', 'مغلقة') },
    ],
    [ar, uiLang],
  );

  const filteredTransfers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transfers.filter(item => {
      if (workspaceFilter && item.workspaceId !== workspaceFilter) return false;
      if (assigneeFilter === '__unassigned__' && item.assigneeName) return false;
      if (
        assigneeFilter &&
        assigneeFilter !== '__unassigned__' &&
        item.assigneeName.toLowerCase() !== assigneeFilter.toLowerCase()
      ) {
        return false;
      }
      if (statusFilter === 'takeover_only') {
        if (!item.hasTakeoverEvent) return false;
      } else if (statusFilter && item.transferStatus !== statusFilter) {
        return false;
      }
      if (channelFilter !== 'all' && item.channel !== channelFilter) return false;
      if (eventKindFilter !== 'all') {
        if (eventKindFilter === 'takeover' && !item.hasTakeoverEvent) return false;
        if (eventKindFilter !== 'takeover' && item.primaryEventKind !== eventKindFilter) return false;
      }
      if (q) {
        const haystack = [
          item.customerName,
          item.preview,
          item.workspaceName,
          item.assigneeName,
          item.phone,
          item.email,
          adminChannelLabel(item.channel, ar),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    transfers,
    workspaceFilter,
    assigneeFilter,
    statusFilter,
    channelFilter,
    eventKindFilter,
    search,
    ar,
  ]);

  useEffect(() => {
    setPage(1);
  }, [workspaceFilter, assigneeFilter, statusFilter, channelFilter, eventKindFilter, search]);

  const rowsPerPageOptions: readonly AdminSelectOption[] = useMemo(
    () =>
      PAGE_SIZE_OPTIONS.map(size => ({
        value: String(size),
        label: String(size),
      })),
    [],
  );

  const totalItems = filteredTransfers.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIndex = totalItems === 0 ? 0 : (safePage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);
  const pageItems = filteredTransfers.slice(startIndex, endIndex);
  const pageTokens = useMemo(
    () => buildPaginationTokens(safePage, totalPages),
    [safePage, totalPages],
  );

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const goToPage = (targetPage: number) => {
    const clamped = Math.min(totalPages, Math.max(1, targetPage));
    setPage(clamped);
    tableScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Prune selections no longer in transfers
  useEffect(() => {
    const valid = new Set(transfers.map(tr => tr.key));
    setSelectedKeys(prev => {
      let changed = false;
      const next = new Set<string>();
      for (const k of prev) {
        if (valid.has(k)) next.add(k);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [transfers]);

  const selectedThreads = useMemo(
    () => transfers.filter(tr => selectedKeys.has(tr.key)),
    [transfers, selectedKeys],
  );

  const allPageSelected =
    pageItems.length > 0 && pageItems.every(item => selectedKeys.has(item.key));

  const toggleSelectAllPage = () => {
    setSelectedKeys(prev => {
      const next = new Set(prev);
      if (allPageSelected) {
        for (const item of pageItems) next.delete(item.key);
      } else {
        for (const item of pageItems) next.add(item.key);
      }
      return next;
    });
  };

  const toggleRow = (key: string) => {
    setSelectedKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleBulkStatusChange = async (status: AdminTransferStatus) => {
    setStatusMenuOpen(false);
    if (selectedThreads.length === 0) {
      showToast.info(
        t(
          'Select at least one conversation from the table first.',
          'يرجى تحديد محادثة واحدة على الأقل من الجدول أولاً.',
        ),
      );
      return;
    }
    setUpdatingBulk(true);
    try {
      await updateAdminTransfersStatus({
        threads: selectedThreads,
        status,
        adminUid,
        adminName,
      });
      showToast.success(
        t(
          `Updated status to "${transferStatusLabel(status, false)}" for ${selectedThreads.length} item(s).`,
          `تم تحديث الحالة إلى "${transferStatusLabel(status, true)}" لعدد ${selectedThreads.length} محادثة.`,
        ),
      );
      setSelectedKeys(new Set());
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setUpdatingBulk(false);
    }
  };

  const handleBulkAssignClick = () => {
    if (selectedThreads.length === 0) {
      showToast.info(
        t(
          'Select one or more conversations to assign for follow-up.',
          'يرجى تحديد محادثة أو أكثر من الجدول لتعيينها للمتابعة.',
        ),
      );
      return;
    }
    onOpenAssign(selectedThreads);
  };

  const extraFilterCount =
    (channelFilter !== 'all' ? 1 : 0) + (eventKindFilter !== 'all' ? 1 : 0);

  return (
    <div className="adm-tr-root">
      {/* 4 KPI Summary Cards (matching conversition2.jpeg) */}
      <div className="adm-tr-kpi-grid">
        <div className="adm-tr-kpi-card">
          <div className="adm-tr-kpi-copy">
            <span>{t('Total Transfers', 'إجمالي التحويلات')}</span>
            <strong>{loading && transfers.length === 0 ? '—' : kpis.totalTransfers}</strong>
            {kpis.takeoverCount > 0 && (
              <small className="adm-tr-kpi-sub">
                <Zap size={11} />
                {t('Take over events:', 'تولي المحادثة:')} {kpis.takeoverCount}
              </small>
            )}
          </div>
          <span className="adm-tr-kpi-icon is-violet" aria-hidden="true">
            <ArrowLeftRight size={19} />
          </span>
        </div>

        <div className="adm-tr-kpi-card">
          <div className="adm-tr-kpi-copy">
            <span>{t('Transferred for Follow-up', 'محوّلة للمتابعة')}</span>
            <strong>{loading && transfers.length === 0 ? '—' : kpis.transferredForFollowUp}</strong>
          </div>
          <span className="adm-tr-kpi-icon is-violet" aria-hidden="true">
            <Users size={19} />
          </span>
        </div>

        <div className="adm-tr-kpi-card">
          <div className="adm-tr-kpi-copy">
            <span>{t('Under Review', 'قيد المراجعة')}</span>
            <strong>{loading && transfers.length === 0 ? '—' : kpis.underReview}</strong>
          </div>
          <span className="adm-tr-kpi-icon is-amber" aria-hidden="true">
            <Clock size={19} />
          </span>
        </div>

        <div className="adm-tr-kpi-card">
          <div className="adm-tr-kpi-copy">
            <span>{t('Closed', 'مغلقة')}</span>
            <strong>{loading && transfers.length === 0 ? '—' : kpis.closed}</strong>
          </div>
          <span className="adm-tr-kpi-icon is-emerald" aria-hidden="true">
            <Check size={20} strokeWidth={2.4} />
          </span>
        </div>
      </div>

      {/* Filters, Search & Bulk Actions Bar (matching conversition2.jpeg) */}
      <div className="adm-tr-toolbar">
        <div className="adm-tr-filters-group">
          <label className="adm-conv-search is-toolbar">
            <Search size={15} />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={t('Search conversations...', 'البحث في المحادثات...')}
              aria-label={t('Search transfers', 'البحث في التحويلات')}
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

          <AdminCustomSelect
            value={assigneeFilter}
            options={assigneeOptions}
            onChange={setAssigneeFilter}
            ariaLabel={t('Filter by assignee', 'تصفية حسب المعين للمتابعة')}
            size="sm"
          />

          <AdminCustomSelect
            value={workspaceFilter}
            options={workspaceOptions}
            onChange={onWorkspaceFilterChange}
            ariaLabel={t('Filter by client workspace', 'تصفية حسب مساحة العميل')}
            size="sm"
          />

          <AdminCustomSelect
            value={statusFilter}
            options={statusOptions}
            onChange={setStatusFilter}
            ariaLabel={t('Filter by status', 'تصفية حسب الحالة')}
            size="sm"
          />

          <div className="adm-conv-filter-anchor" ref={filterWrapRef}>
            <button
              type="button"
              className={`adm-tr-filter-trigger${extraFilterCount > 0 ? ' is-active' : ''}`}
              aria-expanded={filterOpen}
              onClick={() => setFilterOpen(v => !v)}
            >
              <Filter size={14} />
              <span>{t('Filter', 'تصفية')}</span>
              {extraFilterCount > 0 && (
                <span className="adm-conv-filter-dot">{extraFilterCount}</span>
              )}
            </button>

            {filterOpen && (
              <div className="adm-conv-popover is-filter">
                <div className="adm-conv-popover-head">
                  <strong>{t('Channel & Event Type', 'القناة ونوع الحدث')}</strong>
                  {extraFilterCount > 0 && (
                    <button
                      type="button"
                      className="adm-conv-link-btn"
                      onClick={() => {
                        setChannelFilter('all');
                        setEventKindFilter('all');
                      }}
                    >
                      {t('Reset', 'إعادة ضبط')}
                    </button>
                  )}
                </div>

                <div className="adm-conv-popover-field">
                  <span>{t('Channel', 'القناة')}</span>
                  <div className="adm-tr-ch-pills">
                    <button
                      type="button"
                      className={channelFilter === 'all' ? 'is-active' : ''}
                      onClick={() => setChannelFilter('all')}
                    >
                      {t('All', 'الكل')}
                    </button>
                    {ADMIN_SOCIAL_CHANNELS.map(ch => (
                      <button
                        key={ch}
                        type="button"
                        className={channelFilter === ch ? 'is-active' : ''}
                        onClick={() => setChannelFilter(ch)}
                        title={adminChannelLabel(ch, ar)}
                      >
                        <AdminChannelIcon channel={ch} size={14} />
                        <span>{adminChannelLabel(ch, ar)}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="adm-conv-popover-field">
                  <span>{t('Event Type', 'نوع التحويل')}</span>
                  <div className="adm-conv-seg is-stack">
                    {(
                      [
                        ['all', t('All Events', 'جميع التحويلات والأحداث')],
                        ['takeover', t('Take over conversation', 'تولي المحادثة يدوياً (Take over)')],
                        ['handoff', t('AI Human Handoff', 'تحويل تلقائي من المساعد الذكي')],
                        ['manual_transfer', t('Manual Assignment', 'توجيه يدوي للمتابعة')],
                      ] as const
                    ).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        className={eventKindFilter === val ? 'is-active' : ''}
                        onClick={() => setEventKindFilter(val)}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bulk Actions Group (`تحديث الحالة ⌄` & `تعيين للمتابعة`) */}
        <div className="adm-tr-bulk-group">
          {selectedKeys.size > 0 && (
            <span className="adm-tr-selected-chip">
              {t(`${selectedKeys.size} selected`, `محدد: ${selectedKeys.size}`)}
              <button
                type="button"
                aria-label={t('Clear selection', 'إلغاء التحديد')}
                onClick={() => setSelectedKeys(new Set())}
              >
                <X size={12} />
              </button>
            </span>
          )}

          <div className="adm-conv-menu-anchor" ref={statusMenuRef}>
            <button
              type="button"
              className="adm-tr-status-dropdown-btn"
              disabled={updatingBulk}
              aria-expanded={statusMenuOpen}
              onClick={() => setStatusMenuOpen(v => !v)}
            >
              <span>{t('Update Status', 'تحديث الحالة')}</span>
              <ChevronDown size={14} />
            </button>

            {statusMenuOpen && (
              <div className="adm-conv-popover is-menu">
                {(['transferred', 'under_review', 'awaiting_reply', 'closed'] as AdminTransferStatus[]).map(
                  st => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => void handleBulkStatusChange(st)}
                    >
                      <TransferStatusBadge status={st} ar={ar} />
                    </button>
                  ),
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            className="adm-conv-btn-primary"
            onClick={handleBulkAssignClick}
          >
            <UserPlus size={15} />
            <span>{t('Assign for Follow-up', 'تعيين للمتابعة')}</span>
          </button>
        </div>
      </div>

      {/* Structured Transfers & Takeovers Table */}
      <div className="adm-tr-table-card">
        <div className="adm-tr-table-scroll" ref={tableScrollRef}>
          <table className="adm-tr-table">
            <thead>
              <tr>
                <th className="is-check">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={toggleSelectAllPage}
                    aria-label={t('Select all rows', 'تحديد كل الصفوف')}
                  />
                </th>
                <th>{t('Conversation', 'المحادثة')}</th>
                <th>{t('Assigned for Follow-up', 'مُعيّن للمتابعة')}</th>
                <th>{t('Client Workspace', 'مساحة العميل')}</th>
                <th>{t('Status', 'الحالة')}</th>
                <th>{t('Last Activity', 'آخر نشاط')}</th>
                <th className="is-action">{t('Review Action', 'إجراء المراجعة')}</th>
              </tr>
            </thead>
            <tbody>
              {loading && transfers.length === 0 ? (
                [1, 2, 3, 4, 5].map(idx => (
                  <tr key={idx} className="adm-tr-skeleton-row">
                    <td colSpan={7}>
                      <div className="adm-tr-sk-bar" />
                    </td>
                  </tr>
                ))
              ) : pageItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="adm-tr-empty-cell">
                    <div className="adm-tr-empty">
                      <ArrowLeftRight size={28} />
                      <strong>
                        {t(
                          'No handovers or Take over conversation events match this view',
                          'لا توجد تحويلات أو أحداث تولي محادثة مطابقة للفلتر الحالي',
                        )}
                      </strong>
                      <p>
                        {transfers.length === 0
                          ? t(
                              'Whenever a team member triggers "Take over conversation" or an AI thread is handed off, it appears here in real time.',
                              'عند قيام أي مستخدم بتفعيل "Take over conversation" أو تحويل محادثة للمتابعة البشرية، ستظهر هنا فوراً.',
                            )
                          : t(
                              'Clear one or more filters above to display all recorded handovers.',
                              'جرّب مسح بعض الفلاتر أعلاه لعرض كافة التحويلات المسجّلة.',
                            )}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                pageItems.map(item => {
                  const checked = selectedKeys.has(item.key);
                  return (
                    <tr
                      key={item.key}
                      className={checked ? 'is-checked' : undefined}
                    >
                      <td className="is-check">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRow(item.key)}
                          aria-label={`${t('Select', 'تحديد')} ${item.customerName}`}
                        />
                      </td>

                      <td>
                        <div className="adm-tr-conv-cell">
                          <span className="adm-tr-ch-badge">
                            <AdminChannelIcon channel={item.channel} size={28} />
                          </span>
                          <div className="adm-tr-conv-copy">
                            <div className="adm-tr-conv-title">
                              <strong dir="auto">{item.customerName}</strong>
                              {item.hasTakeoverEvent && (
                                <span
                                  className="adm-tr-takeover-tag"
                                  title={t(
                                    'Take over conversation triggered',
                                    'تم تفعيل تولي المحادثة يدوياً (Take over conversation)',
                                  )}
                                >
                                  <Zap size={10} />
                                  {t('Take over', 'تولي المحادثة')}
                                </span>
                              )}
                            </div>
                            <span className="adm-tr-conv-snippet" dir="auto">
                              {item.preview}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td>
                        <button
                          type="button"
                          className="adm-tr-assignee-cell"
                          onClick={() => onOpenAssign([item])}
                          title={t('Click to reassign', 'اضغط لتغيير التعيين')}
                        >
                          <Users size={15} />
                          <span dir="auto">
                            {item.assigneeName || t('Unassigned', 'غير معيّن')}
                          </span>
                        </button>
                      </td>

                      <td>
                        <span className="adm-tr-ws-cell" dir="auto">
                          {item.workspaceName}
                        </span>
                      </td>

                      <td>
                        <TransferStatusBadge status={item.transferStatus} ar={ar} />
                      </td>

                      <td>
                        <time className="adm-tr-time-cell">
                          {formatRelativeActivity(item.updatedAt, ar, uiLang)}
                        </time>
                      </td>

                      <td className="is-action">
                        <button
                          type="button"
                          className="adm-tr-review-btn"
                          onClick={() => onOpenReview(item)}
                        >
                          <Eye size={14} />
                          <span>{t('Review', 'مراجعة')}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table Footer Pagination & Rows-Per-Page Control */}
        <footer className="adm-tr-pagination" aria-label={t('Table pagination', 'ترقيم صفحات التحويلات')}>
          <div className="adm-tr-pagination-meta">
            <span className="adm-tr-range-text">
              {totalItems === 0
                ? ar
                  ? 'عرض 0 من أصل 0 تحويل'
                  : translateText('Showing 0 of 0 transfers')
                : ar
                  ? `عرض ${startIndex + 1} - ${endIndex} من أصل ${totalItems} تحويل`
                  : uiLang.startsWith('nl')
                    ? `Toont ${startIndex + 1} - ${endIndex} van ${totalItems} overdrachten`
                    : uiLang.startsWith('de')
                      ? `Zeige ${startIndex + 1} - ${endIndex} von ${totalItems} Übergaben`
                      : `Showing ${startIndex + 1} - ${endIndex} of ${totalItems} transfers`}
            </span>

            <div className="adm-tr-rows-per-page">
              <span>{t('Rows per page:', 'عدد الصفوف:')}</span>
              <AdminCustomSelect
                value={String(pageSize)}
                options={rowsPerPageOptions}
                onChange={val => {
                  const parsed = Number(val);
                  if (Number.isFinite(parsed) && parsed > 0) {
                    setPageSize(parsed);
                    setPage(1);
                    tableScrollRef.current?.scrollTo({ top: 0 });
                  }
                }}
                ariaLabel={t('Rows per page', 'عدد الصفوف في الصفحة')}
                size="xs"
              />
            </div>
          </div>

          <div className="adm-tr-page-btns">
            <button
              type="button"
              className="adm-tr-page-nav"
              disabled={safePage <= 1 || totalItems === 0}
              onClick={() => goToPage(1)}
              aria-label={t('First page', 'الصفحة الأولى')}
              title={t('First page', 'الصفحة الأولى')}
            >
              {ar ? <ChevronsRight size={15} /> : <ChevronsLeft size={15} />}
            </button>

            <button
              type="button"
              className="adm-tr-page-nav"
              disabled={safePage <= 1 || totalItems === 0}
              onClick={() => goToPage(safePage - 1)}
              aria-label={t('Previous page', 'الصفحة السابقة')}
              title={t('Previous page', 'الصفحة السابقة')}
            >
              {ar ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
            </button>

            <div className="adm-tr-page-numbers">
              {pageTokens.map(token => {
                if (typeof token !== 'number') {
                  return (
                    <span key={token} className="adm-tr-page-ellipsis" aria-hidden="true">
                      …
                    </span>
                  );
                }
                const isCurrent = token === safePage;
                return (
                  <button
                    key={token}
                    type="button"
                    aria-current={isCurrent ? 'page' : undefined}
                    className={`adm-tr-page-num${isCurrent ? ' is-active' : ''}`}
                    onClick={() => goToPage(token)}
                  >
                    {token}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              className="adm-tr-page-nav"
              disabled={safePage >= totalPages || totalItems === 0}
              onClick={() => goToPage(safePage + 1)}
              aria-label={t('Next page', 'الصفحة التالية')}
              title={t('Next page', 'الصفحة التالية')}
            >
              {ar ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
            </button>

            <button
              type="button"
              className="adm-tr-page-nav"
              disabled={safePage >= totalPages || totalItems === 0}
              onClick={() => goToPage(totalPages)}
              aria-label={t('Last page', 'الصفحة الأخيرة')}
              title={t('Last page', 'الصفحة الأخيرة')}
            >
              {ar ? <ChevronsLeft size={15} /> : <ChevronsRight size={15} />}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
