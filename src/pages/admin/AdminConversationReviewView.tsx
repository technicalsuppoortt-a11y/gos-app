import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Bot,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  FileText,
  Mail,
  MessageSquareOff,
  Phone,
  Save,
  Star,
  UserCheck,
  UserPlus,
  Zap,
} from 'lucide-react';
import {
  saveAdminReviewNotes,
  updateAdminTransfersStatus,
  type AdminConversationThread,
  type AdminTransferStatus,
} from '../../backend/adminConversations';
import { AdminChannelIcon } from '../inbox/ChannelIcons';
import { AdminCustomSelect, type AdminSelectOption } from './AdminDashboardControls';
import {
  AdminReadOnlyMessageStream,
  avatarToneClass,
  resolveLocaleCode,
  stageDisplayLabel,
} from './AdminConversationsTab';
import { adminChannelLabel, verdictLabel } from './AdminConversationReportModal';
import { TransferStatusBadge, transferStatusLabel } from './AdminTransfersTab';
import { translateText, useUILanguage } from '../../i18n/display';
import { safeDate } from '../../utils/safeDate';
import { showToast } from '../../utils/toast';
import { backendError } from '../../backend/firebase';

interface AdminConversationReviewViewProps {
  thread: AdminConversationThread;
  adminUid: string;
  adminName: string;
  onBack: () => void;
  onOpenAssign: (thread: AdminConversationThread) => void;
  onOpenEvaluate: (thread: AdminConversationThread, initialStars?: number) => void;
  onOpenReportsHistory: (thread: AdminConversationThread) => void;
}

export const AdminConversationReviewView: React.FC<AdminConversationReviewViewProps> = ({
  thread,
  adminUid,
  adminName,
  onBack,
  onOpenAssign,
  onOpenEvaluate,
  onOpenReportsHistory,
}) => {
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));
  const locale = resolveLocaleCode(uiLang);

  const [notesDraft, setNotesDraft] = useState(thread.reviewNotes || '');
  const [savingNotes, setSavingNotes] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  useEffect(() => {
    setNotesDraft(thread.reviewNotes || '');
  }, [thread.key, thread.reviewNotes]);

  const statusOptions: readonly AdminSelectOption[] = [
    { value: 'transferred', label: t('Transferred for follow-up', 'محوّلة للمتابعة') },
    { value: 'under_review', label: t('Under review', 'قيد المراجعة') },
    { value: 'awaiting_reply', label: t('Awaiting reply', 'بانتظار الرد') },
    { value: 'closed', label: t('Closed', 'مغلقة') },
  ];

  const handleStatusChange = async (nextVal: string) => {
    const nextStatus = (nextVal as AdminTransferStatus) || 'transferred';
    if (nextStatus === thread.transferStatus) return;
    setUpdatingStatus(true);
    try {
      await updateAdminTransfersStatus({
        threads: [thread],
        status: nextStatus,
        adminUid,
        adminName,
      });
      showToast.success(
        t(
          `Status updated to "${transferStatusLabel(nextStatus, false)}".`,
          `تم تحديث حالة المراجعة إلى "${transferStatusLabel(nextStatus, true)}".`,
        ),
      );
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleSaveNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingNotes(true);
    try {
      await saveAdminReviewNotes({
        workspaceId: thread.workspaceId,
        conversationId: thread.conversationId,
        reviewNotes: notesDraft,
        adminUid,
        adminName,
      });
      showToast.success(t('Admin review notes saved.', 'تم حفظ ملاحظات المراجعة بنجاح.'));
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setSavingNotes(false);
    }
  };

  const formatDateTime = (iso: string) => {
    const dt = safeDate(iso);
    if (!dt) return '—';
    return dt.toLocaleString(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="adm-rv-root">
      {/* Top Breadcrumb & Action Bar */}
      <header className="adm-rv-topbar">
        <div className="adm-rv-topbar-start">
          <button type="button" className="adm-rv-back-btn" onClick={onBack}>
            {ar ? <ArrowRight size={15} /> : <ArrowLeft size={15} />}
            <span>{t('Back to Transfers', 'العودة إلى التحويلات')}</span>
          </button>

          <div className="adm-rv-identity">
            {thread.avatar ? (
              <img src={thread.avatar} alt="" className="adm-conv-avatar is-lg" />
            ) : (
              <span className={`adm-conv-avatar is-lg ${avatarToneClass(thread.customerName)}`}>
                {thread.initials}
              </span>
            )}
            <div>
              <div className="adm-rv-title-row">
                <h2 dir="auto">{thread.customerName}</h2>
                <AdminChannelIcon channel={thread.channel} size={17} />
                <TransferStatusBadge status={thread.transferStatus} ar={ar} />
                {thread.hasTakeoverEvent && (
                  <span className="adm-conv-head-pill is-takeover">
                    <Zap size={11} />
                    {t('Take over conversation', 'تولي المحادثة يدوياً')}
                  </span>
                )}
              </div>
              <p className="adm-rv-sub">
                <span>{adminChannelLabel(thread.channel, ar)}</span>
                <i>·</i>
                <span dir="auto">{thread.workspaceName}</span>
                <i>·</i>
                <span>
                  {t('Assigned to:', 'مُعيّن للمتابعة:')}{' '}
                  <b dir="auto">{thread.assigneeName || t('Unassigned', 'غير معيّن')}</b>
                </span>
              </p>
            </div>
          </div>
        </div>

        <div className="adm-rv-topbar-actions">
          <AdminCustomSelect
            value={thread.transferStatus}
            options={statusOptions}
            onChange={val => void handleStatusChange(val)}
            ariaLabel={t('Review status', 'حالة المراجعة')}
            disabled={updatingStatus}
            size="sm"
          />

          <button
            type="button"
            className="adm-conv-action-btn"
            onClick={() => onOpenAssign(thread)}
          >
            <UserPlus size={15} />
            <span>{t('Assign for Follow-up', 'تعيين للمتابعة')}</span>
          </button>

          <button
            type="button"
            className="adm-conv-btn-primary"
            onClick={() => onOpenEvaluate(thread)}
          >
            <ClipboardCheck size={15} />
            <span>{t('Evaluate & Send Report', 'تقييم وإرسال تقرير')}</span>
          </button>
        </div>
      </header>

      {/* Main 2-Column Review Workspace */}
      <div className="adm-rv-grid">
        {/* Primary Column: Context Banner + Full Read-Only Thread */}
        <section
          className="adm-rv-chat-panel"
          aria-label={t('Full conversation history', 'سجل المحادثة الكامل')}
        >
          <div className="adm-rv-context-banner">
            <div className="adm-rv-context-item">
              <span className="adm-rv-context-icon is-takeover">
                <Zap size={15} />
              </span>
              <div>
                <strong>
                  {thread.hasTakeoverEvent
                    ? t('Take over conversation Active', 'تم تفعيل تولي المحادثة يدوياً (Take over)')
                    : t('Transferred for Human Review', 'محادثة محوّلة للمتابعة والمراجعة')}
                </strong>
                <span>
                  {thread.aiAutoReply
                    ? t('AI Auto-Reply: Active', 'الرد الآلي الذكي: نشط')
                    : t(
                        'AI Auto-Reply: Paused during human takeover',
                        'الرد الآلي الذكي: متوقف أثناء التولي البشري',
                      )}
                </span>
              </div>
            </div>

            <div className="adm-rv-context-meta">
              <span>
                <Clock size={13} />
                {t('Last activity:', 'آخر نشاط:')} {formatDateTime(thread.updatedAt)}
              </span>
            </div>
          </div>

          <AdminReadOnlyMessageStream thread={thread} />

          <footer className="adm-conv-readonly-foot">
            <div className="adm-conv-readonly-notice">
              <span className="adm-conv-readonly-icon">
                <MessageSquareOff size={15} />
              </span>
              <div>
                <strong>
                  {t('Read-only review transcript', 'سجل مراجعة للقراءة فقط')}
                </strong>
                <span>
                  {t(
                    'Direct messaging is disabled in Admin Review. Use Evaluation Reports to guide the user.',
                    'إرسال الرسائل المباشرة غير متاح في وضع مراجعة الإدارة. استخدم تقارير التقييم لتوجيه المستخدم.',
                  )}
                </span>
              </div>
            </div>
          </footer>
        </section>

        {/* Side Column: Context, Takeover Timeline, Review Notes & Sent Reports */}
        <aside className="adm-rv-side">
          {/* Card 1: Lead & Workspace Metadata */}
          <div className="adm-rv-card">
            <div className="adm-rv-card-head">
              <h3>
                <Building2 size={15} />
                {t('Context & Lead Details', 'سياق المحادثة وبيانات العميل')}
              </h3>
            </div>
            <dl className="adm-rv-meta-list">
              <div>
                <dt>{t('Client Workspace', 'مساحة العميل')}</dt>
                <dd dir="auto">{thread.workspaceName}</dd>
              </div>
              <div>
                <dt>{t('Channel', 'القناة')}</dt>
                <dd>
                  <span className="adm-rv-inline-ch">
                    <AdminChannelIcon channel={thread.channel} size={14} />
                    {adminChannelLabel(thread.channel, ar)}
                  </span>
                </dd>
              </div>
              <div>
                <dt>{t('Lead Stage', 'مرحلة العميل')}</dt>
                <dd>{stageDisplayLabel(thread.stage, ar)}</dd>
              </div>
              <div>
                <dt>{t('Assigned Specialist', 'مسؤول المتابعة')}</dt>
                <dd dir="auto">
                  <span className="adm-rv-inline-ch">
                    <UserCheck size={13} />
                    {thread.assigneeName || t('Unassigned', 'غير معيّن')}
                  </span>
                </dd>
              </div>
              <div>
                <dt>{t('Phone', 'رقم الهاتف')}</dt>
                <dd dir="ltr">
                  <span className="adm-rv-inline-ch">
                    <Phone size={12} />
                    {thread.phone || '—'}
                  </span>
                </dd>
              </div>
              <div>
                <dt>{t('Email', 'البريد الإلكتروني')}</dt>
                <dd dir="ltr">
                  <span className="adm-rv-inline-ch">
                    <Mail size={12} />
                    {thread.email || '—'}
                  </span>
                </dd>
              </div>
              <div>
                <dt>{t('Reference ID', 'معرّف السجل')}</dt>
                <dd>
                  <button
                    type="button"
                    className="adm-rv-copy-chip"
                    onClick={() => {
                      void navigator.clipboard?.writeText(thread.conversationId);
                      showToast.success(t('Reference ID copied.', 'تم نسخ المعرّف.'));
                    }}
                  >
                    <span dir="ltr">{thread.conversationId.slice(0, 16)}…</span>
                    <Copy size={11} />
                  </button>
                </dd>
              </div>
            </dl>
          </div>

          {/* Card 2: Takeover & Handover Timeline */}
          <div className="adm-rv-card">
            <div className="adm-rv-card-head">
              <h3>
                <Zap size={15} />
                {t('Takeover & Handover Log', 'سجل تولي المحادثة والتحويلات')}
              </h3>
              <span className="adm-rv-count-badge">{thread.takeoverEvents.length}</span>
            </div>

            {thread.takeoverEvents.length === 0 ? (
              <p className="adm-rv-muted-note">
                {t(
                  'Assigned manually for follow-up without an AI interruption event.',
                  'تم تعيين المحادثة للمتابعة دون تسجيل حدث إيقاف للمساعد الذكي.',
                )}
              </p>
            ) : (
              <ul className="adm-rv-timeline">
                {thread.takeoverEvents.map(ev => (
                  <li key={ev.id} className="adm-rv-timeline-item">
                    <span className={`adm-rv-timeline-dot is-${ev.kind}`} />
                    <div>
                      <strong>
                        {ev.kind === 'takeover'
                          ? t('Take over conversation', 'تولي المحادثة يدوياً (Take over)')
                          : t('Human Handoff', 'تحويل للمتابعة البشرية')}
                      </strong>
                      <p dir="auto">{ev.actorName}</p>
                      <small>{formatDateTime(ev.timestampIso)}</small>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Card 3: Admin Review Notes */}
          <form onSubmit={handleSaveNotes} className="adm-rv-card">
            <div className="adm-rv-card-head">
              <h3>
                <FileText size={15} />
                {t('Admin Review Notes', 'ملاحظات المراجعة الإدارية')}
              </h3>
            </div>
            <textarea
              className="adm-rv-notes-area"
              rows={3}
              value={notesDraft}
              onChange={e => setNotesDraft(e.target.value)}
              placeholder={t(
                'Record internal audit observations, SLA checks, or follow-up tracking notes...',
                'دوّن ملاحظات المراجعة، جودة المتابعة، أو النقاط المطلوب التحقق منها...',
              )}
            />
            <div className="adm-rv-notes-foot">
              <button
                type="submit"
                className="adm-conv-action-btn is-full"
                disabled={savingNotes}
              >
                <Save size={14} />
                <span>
                  {savingNotes
                    ? t('Saving...', 'جاري الحفظ...')
                    : t('Save Review Notes', 'حفظ ملاحظات المراجعة')}
                </span>
              </button>
            </div>
          </form>

          {/* Card 4: Evaluation Reports Sent to User */}
          <div className="adm-rv-card">
            <div className="adm-rv-card-head">
              <h3>
                <Award size={15} />
                {t('Reports Sent to User', 'التقارير المرسلة للمستخدم')}
              </h3>
              <span className="adm-rv-count-badge">{thread.reports.length}</span>
            </div>

            {thread.reports.length === 0 ? (
              <p className="adm-rv-muted-note">
                {t(
                  'No quality evaluation report has been sent to the user yet.',
                  'لم يتم إرسال تقرير تقييم مهني إلى المستخدم بعد.',
                )}
              </p>
            ) : (
              <div className="adm-rv-mini-reports">
                {thread.reports.slice(0, 2).map(rpt => {
                  const ack = rpt.acknowledgedBy.length > 0 || Boolean(rpt.acknowledgedAt);
                  return (
                    <div key={rpt.id} className="adm-rv-mini-report">
                      <div className="adm-rv-mini-report-top">
                        <strong dir="auto">{rpt.title}</strong>
                        <span className="adm-conv-score-pill is-xs">
                          <Star size={11} fill="currentColor" />
                          {rpt.overallRating.toFixed(1)}
                        </span>
                      </div>
                      <div className="adm-rv-mini-report-sub">
                        <span className={`adm-conv-verdict-pill is-${rpt.verdict}`}>
                          {verdictLabel(rpt.verdict, ar)}
                        </span>
                        {ack && (
                          <span className="adm-conv-eval-ack">
                            <CheckCircle2 size={11} />
                            {t('Seen', 'مقروء')}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
                {thread.reports.length > 0 && (
                  <button
                    type="button"
                    className="adm-conv-link-btn"
                    onClick={() => onOpenReportsHistory(thread)}
                  >
                    {t('Inspect all sent reports', 'عرض كافة التقارير المرسلة')} ({thread.reports.length})
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              className="adm-conv-btn-primary is-full"
              onClick={() => onOpenEvaluate(thread)}
            >
              <Bot size={14} style={{ display: 'none' }} aria-hidden="true" />
              <ClipboardCheck size={14} />
              <span>{t('Send Report to User', 'إرسال التقرير إلى المستخدم')}</span>
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
