import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, MessageCircle, RefreshCw } from 'lucide-react';
import {
  useAdminConversationsData,
  type AdminConversationThread,
} from '../../backend/adminConversations';
import { setAdminFocusedWorkspaceScope } from '../../backend/aiStatusStore';
import { AdminConversationsTab } from './AdminConversationsTab';
import { AdminTransfersTab } from './AdminTransfersTab';
import { AdminSentReportsTab, SentReportsLabel } from './AdminSentReportsTab';
import { AdminConversationReviewView } from './AdminConversationReviewView';
import {
  AdminAssignConversationModal,
  AdminConversationReportModal,
  AdminReportsHistoryModal,
} from './AdminConversationReportModal';
import { AdminCustomSelect, type AdminSelectOption } from './AdminDashboardControls';
import { translateText, useUILanguage } from '../../i18n/display';
import './admin-conversations.css';

type ConversationsHubTab = 'messages' | 'transfers' | 'reports';

export const AdminConversationsHub: React.FC = () => {
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));

  const [params, setParams] = useSearchParams();
  const [reload, setReload] = useState(0);
  const [selectedThreadKey, setSelectedThreadKey] = useState('');
  const [workspaceFilter, setWorkspaceFilter] = useState('');

  // Modal states
  const [reportTarget, setReportTarget] = useState<{
    thread: AdminConversationThread;
    initialRating?: number;
  } | null>(null);
  const [historyTargetKey, setHistoryTargetKey] = useState<string>('');
  const [assignTargets, setAssignTargets] = useState<AdminConversationThread[]>([]);

  const data = useAdminConversationsData(reload);

  useEffect(() => {
    setAdminFocusedWorkspaceScope(workspaceFilter);
    return () => {
      setAdminFocusedWorkspaceScope('');
    };
  }, [workspaceFilter]);

  const rawTab = params.get('tab');
  const activeTab: ConversationsHubTab =
    rawTab === 'reports' ? 'reports' : rawTab === '1' || rawTab === 'transfers' ? 'transfers' : 'messages';

  const reviewKeyParam = params.get('review') || '';

  const reviewThread = useMemo(() => {
    if (!reviewKeyParam) return null;
    return (
      data.threads.find(
        th => th.key === reviewKeyParam || th.conversationId === reviewKeyParam,
      ) ?? null
    );
  }, [data.threads, reviewKeyParam]);

  const historyThread = useMemo(
    () => data.threads.find(th => th.key === historyTargetKey) ?? null,
    [data.threads, historyTargetKey],
  );

  const switchTab = useCallback(
    (next: ConversationsHubTab) => {
      const nextParams = new URLSearchParams(params);
      if (next !== 'messages') {
        nextParams.set('tab', next);
      } else {
        nextParams.delete('tab');
      }
      nextParams.delete('review');
      setParams(nextParams, { replace: true });
    },
    [params, setParams],
  );

  const openReviewView = useCallback(
    (thread: AdminConversationThread) => {
      const nextParams = new URLSearchParams(params);
      nextParams.set('tab', 'transfers');
      nextParams.set('review', thread.key);
      setParams(nextParams);
    },
    [params, setParams],
  );

  const closeReviewView = useCallback(() => {
    const nextParams = new URLSearchParams(params);
    nextParams.delete('review');
    nextParams.set('tab', 'transfers');
    setParams(nextParams);
  }, [params, setParams]);

  const workspaceHeaderOptions: readonly AdminSelectOption[] = [
    { value: '', label: t('All Client Workspaces', 'جميع مساحات العملاء') },
    ...data.workspaces.map(ws => ({ value: ws.id, label: ws.name })),
  ];

  const headerCount =
    activeTab === 'reports' ? data.reports.length : activeTab === 'transfers' ? data.kpis.totalTransfers : data.kpis.totalConversations;

  return (
    <div className="adm-workspace adm-conv-hub" data-module="conversations">
      {/* Top Page Header (matching conversition.jpeg & conversition2.jpeg) */}
      {!reviewThread && (
        <>
          <header className="adm-conv-page-head">
            <div className="adm-conv-title-group">
              <span className="adm-conv-title-icon" aria-hidden="true">
                <MessageCircle size={22} />
              </span>
              <h1>{t('Conversations', 'المحادثات')}</h1>
              <span className="adm-conv-total-pill">
                {data.loading && data.threads.length === 0 ? '…' : headerCount}
              </span>
            </div>

            <div className="adm-conv-head-tools">
              {data.workspaces.length > 0 && (
                <AdminCustomSelect
                  value={workspaceFilter}
                  options={workspaceHeaderOptions}
                  onChange={setWorkspaceFilter}
                  ariaLabel={t('Scope by client workspace', 'تحديد مساحة عمل العميل')}
                  size="sm"
                />
              )}

              <button
                type="button"
                className="adm-conv-refresh-btn"
                onClick={() => setReload(n => n + 1)}
                title={t('Refresh live Firebase data', 'تحديث البيانات المباشرة')}
                aria-label={t('Refresh live Firebase data', 'تحديث البيانات المباشرة')}
              >
                <RefreshCw size={14} className={data.loading ? 'adm-spin' : ''} />
                <span>{t('Refresh', 'تحديث')}</span>
              </button>
            </div>
          </header>

          {/* Conversation oversight sections */}
          <nav
            className="adm-conv-tabs"
            role="tablist"
            aria-label={t('Conversations sections', 'أقسام المحادثات')}
          >
            <button
              type="button"
              role="tab"
              id="adm-conv-tab-messages"
              aria-selected={activeTab === 'messages'}
              aria-controls="adm-conv-tabpanel"
              className={`adm-conv-tab-btn${activeTab === 'messages' ? ' is-active' : ''}`}
              onClick={() => switchTab('messages')}
            >
              <span>{t('Conversations & Messages', 'المحادثات والرسائل')}</span>
            </button>

            <button
              type="button"
              role="tab"
              id="adm-conv-tab-transfers"
              aria-selected={activeTab === 'transfers'}
              aria-controls="adm-conv-tabpanel"
              className={`adm-conv-tab-btn${activeTab === 'transfers' ? ' is-active' : ''}`}
              onClick={() => switchTab('transfers')}
            >
              <span>{t('Transfers', 'التحويلات')}</span>
              {data.kpis.totalTransfers > 0 && (
                <span className="adm-conv-tab-count">{data.kpis.totalTransfers}</span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              id="adm-conv-tab-reports"
              aria-selected={activeTab === 'reports'}
              aria-controls="adm-conv-tabpanel"
              className={`adm-conv-tab-btn${activeTab === 'reports' ? ' is-active' : ''}`}
              onClick={() => switchTab('reports')}
            >
              <span><SentReportsLabel /></span>
              <span className="adm-conv-tab-count">{data.reports.length}</span>
            </button>
          </nav>
        </>
      )}

      {/* Non-blocking Error Banner if Firebase connection fails */}
      {data.error && (
        <div className="adm-conv-error-banner" role="alert">
          <AlertCircle size={16} />
          <span>{data.error}</span>
        </div>
      )}

      {/* Main Content Area */}
      <div
        id="adm-conv-tabpanel"
        role="tabpanel"
        aria-labelledby={
          `adm-conv-tab-${activeTab}`
        }
        className="adm-conv-panel-body"
      >
        {reviewThread ? (
          <AdminConversationReviewView
            thread={reviewThread}
            adminUid={data.currentAdmin.uid}
            adminName={data.currentAdmin.name}
            onBack={closeReviewView}
            onOpenAssign={th => setAssignTargets([th])}
            onOpenEvaluate={(th, stars) =>
              setReportTarget({ thread: th, initialRating: stars })
            }
            onOpenReportsHistory={th => setHistoryTargetKey(th.key)}
          />
        ) : activeTab === 'reports' ? (
          <AdminSentReportsTab
            reports={data.reports}
            threads={data.threads}
            workspaceFilter={workspaceFilter}
            loading={data.loading}
            onOpenConversation={openReviewView}
          />
        ) : activeTab === 'messages' ? (
          <AdminConversationsTab
            threads={data.threads}
            workspaces={data.workspaces}
            loading={data.loading}
            selectedKey={selectedThreadKey}
            onSelectThread={setSelectedThreadKey}
            workspaceFilter={workspaceFilter}
            onWorkspaceFilterChange={setWorkspaceFilter}
            onOpenAssign={th => setAssignTargets([th])}
            onOpenEvaluate={(th, stars) =>
              setReportTarget({ thread: th, initialRating: stars })
            }
            onOpenReportsHistory={th => setHistoryTargetKey(th.key)}
            onOpenReviewPage={openReviewView}
          />
        ) : (
          <AdminTransfersTab
            transfers={data.transfers}
            kpis={data.kpis}
            workspaces={data.workspaces}
            assignees={data.assignees}
            loading={data.loading}
            adminUid={data.currentAdmin.uid}
            adminName={data.currentAdmin.name}
            workspaceFilter={workspaceFilter}
            onWorkspaceFilterChange={setWorkspaceFilter}
            onOpenAssign={list => setAssignTargets(list)}
            onOpenReview={openReviewView}
          />
        )}
      </div>

      {/* Structured Evaluation Report Composer Modal */}
      <AdminConversationReportModal
        open={Boolean(reportTarget)}
        thread={reportTarget?.thread ?? null}
        initialRating={reportTarget?.initialRating}
        adminUid={data.currentAdmin.uid}
        adminName={data.currentAdmin.name}
        onClose={() => setReportTarget(null)}
      />

      {/* Sent Evaluation Reports History Modal */}
      <AdminReportsHistoryModal
        open={Boolean(historyThread)}
        thread={historyThread}
        onClose={() => setHistoryTargetKey('')}
        onCreateNew={() => {
          if (historyThread) {
            setReportTarget({
              thread: historyThread,
            });
          }
        }}
      />

      {/* Single / Bulk Follow-up Assignment Modal */}
      <AdminAssignConversationModal
        open={assignTargets.length > 0}
        threads={assignTargets}
        assignees={data.assignees}
        adminUid={data.currentAdmin.uid}
        adminName={data.currentAdmin.name}
        onClose={() => setAssignTargets([])}
      />
    </div>
  );
};
