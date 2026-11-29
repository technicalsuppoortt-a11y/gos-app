import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Layers,
  LoaderCircle,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { billing } from '../../backend/billing';
import { useCredits } from '../../backend/credits';
import { backendError, callBackend } from '../../backend/firebase';
import { gosApi, type CopilotResponse } from '../../backend/gosApi';
import { creditRule, type CreditAction, type CreditSettings } from '../../../functions/credit-actions.js';
import { translateText, useUILanguage } from '../../i18n/display';
import { useCurrency } from '../../context/CurrencyContext';
import { isPlatformTeamRole } from '../../router/platformAccess';
import type { RootState } from '../../store';
import { useAdminOverviewData } from '../../pages/admin/useAdminOverviewData';
import './ask-upklick-drawer.css';

interface AskUpklickDrawerProps {
  open: boolean;
  onClose: () => void;
}

type TaskPresetId = 'ai_usage' | 'subscriptions' | 'templates' | 'report_30d' | 'custom';

interface PendingTask {
  id: TaskPresetId;
  taskTitle: string;
  userPrompt: string;
  introText: string;
  periodLabel: string;
  creditAction: CreditAction;
  deepResearch: boolean;
  jumpHref: string;
  jumpLabel: string;
}

interface CompletedExchange {
  id: string;
  userPrompt: string;
  taskTitle: string;
  responseText: string;
  apiNote?: string;
  jumpHref?: string;
  jumpLabel?: string;
  metricsSnapshot: Array<{ label: string; value: string }>;
}

export const AskUpklickDrawer: React.FC<AskUpklickDrawerProps> = ({ open, onClose }) => {
  const uiLanguage = useUILanguage();
  const ar = uiLanguage.startsWith('ar');
  const { formatPrice } = useCurrency();
  const role = useSelector((s: RootState) => s.auth.role);
  const superAdmin = isPlatformTeamRole(role);
  const creditsBalance = useCredits();

  const [scope, setScope] = useState<string>('all');
  const [input, setInput] = useState('');
  const [pendingTask, setPendingTask] = useState<PendingTask | null>(null);
  const [exchanges, setExchanges] = useState<CompletedExchange[]>([]);
  const [executing, setExecuting] = useState(false);
  const [creditSettings, setCreditSettings] = useState<CreditSettings | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const overview = useAdminOverviewData({
    enabled: open,
    workspaceScope: scope,
    ar,
    uiLang: uiLanguage,
  });

  useEffect(() => {
    if (!open) return;
    let active = true;
    billing<CreditSettings>('getCreditWeights')
      .then(settings => {
        if (active) setCreditSettings(settings);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [pendingTask, exchanges, executing]);

  const scopeLabel = useMemo(() => {
    if (scope === 'all') return translateText('All client accounts');
    if (scope === 'self') return translateText('This account');
    return String(overview.tenants[scope]?.name || scope);
  }, [scope, overview.tenants, uiLanguage]);

  const presets: Array<{
    id: Exclude<TaskPresetId, 'custom'>;
    icon: typeof BarChart3;
    title: string;
    description: string;
    userPrompt: string;
    introText: string;
    periodLabel: string;
    creditAction: CreditAction;
    deepResearch: boolean;
    jumpHref: string;
    jumpLabel: string;
  }> = useMemo(
    () => [
      {
        id: 'ai_usage',
        icon: BarChart3,
        title: translateText('Analyze AI usage'),
        description: translateText('Show me how AI features are used across client accounts and highlight key results.'),
        userPrompt: translateText('Analyze AI feature usage and token consumption across client accounts.'),
        introText: translateText('I can analyze live AI token usage, active workspaces, and assistant activity across your selected scope.'),
        periodLabel: translateText('All recorded activity'),
        creditAction: 'copilot_chat',
        deepResearch: false,
        jumpHref: '/admin/ai-usage',
        jumpLabel: translateText('Open AI Models & Usage'),
      },
      {
        id: 'subscriptions',
        icon: CreditCard,
        title: translateText('Review client subscriptions'),
        description: translateText('Give me a summary of active, expiring soon, and overdue subscriptions.'),
        userPrompt: translateText('Give me a live summary of active, expiring soon, and overdue client subscriptions.'),
        introText: translateText('I can review your live client subscriptions, upcoming renewals within 7 days, and recurring revenue.'),
        periodLabel: translateText('Live billing state'),
        creditAction: 'copilot_chat',
        deepResearch: false,
        jumpHref: '/admin/plans',
        jumpLabel: translateText('Open Plans & Subscriptions'),
      },
      {
        id: 'templates',
        icon: Layers,
        title: translateText('Analyze template performance'),
        description: translateText('Which templates are used most, and are there opportunities to improve them?'),
        userPrompt: translateText('Which templates are deployed most across workspaces, and how can we improve adoption?'),
        introText: translateText('I can evaluate your live template catalog and workspace deployments to highlight top performers and gaps.'),
        periodLabel: translateText('Live template library'),
        creditAction: 'copilot_chat',
        deepResearch: false,
        jumpHref: '/admin/templates',
        jumpLabel: translateText('Open Templates Library'),
      },
      {
        id: 'report_30d',
        icon: Sparkles,
        title: translateText('Generate 30-day performance report'),
        description: translateText('Create a complete 30-day executive report covering leads, MRR, conversions, and channels.'),
        userPrompt: translateText('I want to generate a comprehensive performance report for the last 30 days.'),
        introText: translateText('I can generate an integrated 30-day performance report covering key metrics, trends, and top-performing channels.'),
        periodLabel: translateText('Last 30 days'),
        creditAction: 'copilot_deep_research',
        deepResearch: true,
        jumpHref: '/admin/analytics',
        jumpLabel: translateText('Open Operational Analytics'),
      },
    ],
    [uiLanguage],
  );

  if (!open) return null;

  const resolveCost = (action: CreditAction) => creditRule(action, creditSettings?.rules).weight;

  const buildMetricsSnapshotForTask = (taskId: TaskPresetId): Array<{ label: string; value: string }> => {
    if (taskId === 'ai_usage') {
      return [
        { label: translateText('AI tokens consumed'), value: overview.totalAiTokens.toLocaleString('en-US') },
        { label: translateText('Client accounts'), value: overview.totalClientAccounts.toLocaleString('en-US') },
        { label: translateText('Recent conversations'), value: overview.recentConversations.length.toLocaleString('en-US') },
        { label: translateText('System checks'), value: `${overview.healthyChecks.length} / ${overview.enabledChecks.length || 0}` },
      ];
    }
    if (taskId === 'subscriptions') {
      return [
        { label: translateText('Active subscriptions'), value: overview.activeSubscriptions.length.toLocaleString('en-US') },
        { label: translateText('Expiring in 7 days'), value: overview.expiringSoonSubscriptions.length.toLocaleString('en-US') },
        { label: translateText('Expired / Overdue'), value: overview.overdueSubscriptions.length.toLocaleString('en-US') },
        { label: translateText('Recurring Revenue (MRR)'), value: formatPrice(overview.mrrUsd, 'USD') },
      ];
    }
    if (taskId === 'templates') {
      const topName = overview.topTemplates[0]?.name || '—';
      const totalDeployments = overview.topTemplates.reduce((s, item) => s + item.usageCount, 0);
      return [
        { label: translateText('Catalog templates'), value: overview.templatesTotalCount.toLocaleString('en-US') },
        { label: translateText('Recorded deployments'), value: totalDeployments.toLocaleString('en-US') },
        { label: translateText('Top template'), value: topName },
        { label: translateText('Conversion rate'), value: `${overview.conversionRate}%` },
      ];
    }
    return [
      { label: translateText('Total leads'), value: overview.totalLeads.toLocaleString('en-US') },
      { label: translateText('Active subscriptions'), value: overview.activeSubscriptions.length.toLocaleString('en-US') },
      { label: translateText('Recurring Revenue (MRR)'), value: formatPrice(overview.mrrUsd || overview.revenueUsdCurr30, 'USD') },
      { label: translateText('Conversion rate'), value: `${overview.conversionRate}%` },
    ];
  };

  const buildGroundedPrompt = (task: PendingTask) => {
    const topTplSummary = overview.topTemplates.length
      ? overview.topTemplates.map(t => `${t.name} (${t.usageCount})`).join(', ')
      : 'None deployed yet';
    const sourcesSummary = overview.leadSources.length
      ? overview.leadSources.map(s => `${s.labelEn}: ${s.count} (${s.percent}%)`).join(', ')
      : 'No leads recorded yet';
    const healthSummary = overview.healthItems.length
      ? overview.healthItems.map(h => `${h.name}: ${h.status}`).join(', ')
      : 'Health check pending';

    return [
      task.userPrompt,
      '',
      `Live Firebase Workspace Context (Scope: ${scopeLabel}, UI Language: ${uiLanguage}):`,
      `- Client accounts / workspaces: ${overview.totalClientAccounts} (active sub-accounts: ${overview.activeClientAccounts})`,
      `- Active subscriptions: ${overview.activeSubscriptions.length}, Expiring within 7 days: ${overview.expiringSoonSubscriptions.length}, Expired/overdue: ${overview.overdueSubscriptions.length}`,
      `- Monthly Recurring Revenue (MRR USD base): $${overview.mrrUsd}, Recorded 30d revenue (USD base): $${overview.revenueUsdCurr30}`,
      `- Total leads: ${overview.totalLeads} (last 30d: ${overview.leadsCurr30}), Active deals: ${overview.activeDealsCount}, Won leads: ${overview.wonLeadsTotal}, Conversion rate: ${overview.conversionRate}%`,
      `- Lead sources: ${sourcesSummary}`,
      `- AI tokens consumed: ${overview.totalAiTokens}`,
      `- Templates in library: ${overview.templatesTotalCount}, Top templates: ${topTplSummary}`,
      `- System & gateway health: ${healthSummary}`,
      '',
      `Respond concisely with actionable insights based strictly on the real metrics above in language "${uiLanguage}". Do not invent numbers.`,
    ].join('\n');
  };

  const buildLiveDataSummaryFallback = (task: PendingTask): string => {
    if (ar) {
      return [
        `ملخص مباشر من بيانات Firebase الحالية (${scopeLabel}):`,
        `• حسابات العملاء ومساحات العمل: ${overview.totalClientAccounts} (النشطة: ${overview.activeClientAccounts})`,
        `• الاشتراكات النشطة: ${overview.activeSubscriptions.length} · تنتهي خلال 7 أيام: ${overview.expiringSoonSubscriptions.length} · منتهية/متأخرة: ${overview.overdueSubscriptions.length}`,
        `• العملاء المحتملون: ${overview.totalLeads} (آخر 30 يوماً: ${overview.leadsCurr30}) · معدل التحويل: ${overview.conversionRate}%`,
        `• الإيرادات المتكررة (MRR): ${formatPrice(overview.mrrUsd, 'USD')} · إيرادات آخر 30 يوماً: ${formatPrice(overview.revenueUsdCurr30, 'USD')}`,
        `• استهلاك رموز الذكاء الاصطناعي: ${overview.totalAiTokens.toLocaleString('en-US')} · القوالب المتاحة: ${overview.templatesTotalCount}`,
      ].join('\n');
    }
    return [
      `${translateText('Live Firebase summary')} (${scopeLabel}):`,
      `• ${translateText('Client accounts')}: ${overview.totalClientAccounts} (${translateText('Active')}: ${overview.activeClientAccounts})`,
      `• ${translateText('Active subscriptions')}: ${overview.activeSubscriptions.length} · ${translateText('Expiring in 7 days')}: ${overview.expiringSoonSubscriptions.length}`,
      `• ${translateText('Total leads')}: ${overview.totalLeads} (${translateText('Last 30 days')}: ${overview.leadsCurr30}) · ${translateText('Conversion rate')}: ${overview.conversionRate}%`,
      `• ${translateText('Recurring Revenue (MRR)')}: ${formatPrice(overview.mrrUsd, 'USD')}`,
      `• ${translateText('AI tokens consumed')}: ${overview.totalAiTokens.toLocaleString('en-US')} · ${translateText('Catalog templates')}: ${overview.templatesTotalCount}`,
    ].join('\n');
  };

  const handleSelectPreset = (preset: (typeof presets)[number]) => {
    if (executing) return;
    setPendingTask({
      id: preset.id,
      taskTitle: preset.title,
      userPrompt: preset.userPrompt,
      introText: preset.introText,
      periodLabel: preset.periodLabel,
      creditAction: preset.creditAction,
      deepResearch: preset.deepResearch,
      jumpHref: preset.jumpHref,
      jumpLabel: preset.jumpLabel,
    });
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || executing) return;
    setInput('');
    const wantsReport = /(report|تقرير|30|شامل|تحليل عميق|deep)/i.test(trimmed);
    setPendingTask({
      id: 'custom',
      taskTitle: wantsReport ? translateText('Generate performance report') : translateText('Workspace AI inquiry'),
      userPrompt: trimmed,
      introText: translateText('I can process your request using live workspace records and generate an actionable response.'),
      periodLabel: wantsReport ? translateText('Last 30 days') : scopeLabel,
      creditAction: wantsReport ? 'copilot_deep_research' : 'copilot_chat',
      deepResearch: wantsReport,
      jumpHref: '/admin/analytics',
      jumpLabel: translateText('Open Operational Analytics'),
    });
  };

  const confirmAndRunTask = async () => {
    if (!pendingTask || executing) return;
    const activeTask = pendingTask;
    setExecuting(true);
    const groundedPrompt = buildGroundedPrompt(activeTask);
    const snapshot = buildMetricsSnapshotForTask(activeTask.id);
    try {
      let answer: CopilotResponse;
      if (superAdmin) {
        answer = await gosApi.copilot({
          text: groundedPrompt,
          deepResearch: activeTask.deepResearch,
          thinkingLevel: activeTask.deepResearch ? 'high' : 'medium',
          uiLanguage,
          isNewConversation: true,
        });
      } else {
        answer = await callBackend<CopilotResponse>(
          'agencyGosUsage',
          {
            action: 'copilot',
            payload: {
              text: groundedPrompt,
              deepResearch: activeTask.deepResearch,
              thinkingLevel: activeTask.deepResearch ? 'high' : 'medium',
              uiLanguage,
            },
          },
          115000,
        );
      }
      const cleanText = String(answer?.text || '').trim() || buildLiveDataSummaryFallback(activeTask);
      setExchanges(prev => [
        ...prev,
        {
          id: crypto.randomUUID(),
          userPrompt: activeTask.userPrompt,
          taskTitle: activeTask.taskTitle,
          responseText: cleanText,
          jumpHref: activeTask.jumpHref,
          jumpLabel: activeTask.jumpLabel,
          metricsSnapshot: snapshot,
        },
      ]);
      setPendingTask(null);
    } catch (err) {
      const msg = backendError(err);
      setExchanges(prev => [
        ...prev,
        {
          id: crypto.randomUUID(),
          userPrompt: activeTask.userPrompt,
          taskTitle: activeTask.taskTitle,
          responseText: buildLiveDataSummaryFallback(activeTask),
          apiNote: msg,
          jumpHref: /credit|رصيد|exhausted/i.test(msg) ? '/admin/plans?area=mine' : activeTask.jumpHref,
          jumpLabel: /credit|رصيد|exhausted/i.test(msg) ? translateText('Manage Plans & Credits') : activeTask.jumpLabel,
          metricsSnapshot: snapshot,
        },
      ]);
      setPendingTask(null);
    } finally {
      setExecuting(false);
    }
  };

  const hasConversation = Boolean(pendingTask || exchanges.length > 0);
  const currentCost = pendingTask ? resolveCost(pendingTask.creditAction) : 0;
  const insufficientCredits =
    !superAdmin && creditsBalance !== null && pendingTask !== null && creditsBalance < currentCost;

  return (
    <>
      <button
        type="button"
        className="auk-scrim"
        aria-label={translateText('Close Ask Upklick')}
        onClick={onClose}
      />
      <aside
        className="auk-drawer"
        role="complementary"
        aria-label={translateText('Ask Upklick')}
      >
        <header className="auk-header">
          <div className="auk-header-top">
            <div className="auk-brand">
              <span className="auk-ai-badge" aria-hidden="true">
                AI
                <Sparkles size={12} />
              </span>
              <div className="auk-brand-copy">
                <h2>{translateText('Ask Upklick')}</h2>
                <p>{translateText('Your smart assistant to get tasks done across your account')}</p>
              </div>
            </div>
            <div className="auk-header-actions">
              {hasConversation && (
                <button
                  type="button"
                  className="auk-icon-btn"
                  title={translateText('Start new inquiry')}
                  aria-label={translateText('Start new inquiry')}
                  disabled={executing}
                  onClick={() => {
                    setPendingTask(null);
                    setExchanges([]);
                  }}
                >
                  <RotateCcw size={14} />
                </button>
              )}
              <button
                type="button"
                className="auk-icon-btn"
                title={translateText('Close')}
                aria-label={translateText('Close')}
                onClick={onClose}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="auk-scope-bar">
            <label className="auk-scope-select-wrap">
              <Layers size={14} />
              <select
                className="auk-scope-select"
                aria-label={translateText('Workspace scope')}
                value={scope}
                onChange={e => setScope(e.target.value)}
              >
                <option value="all">{translateText('All client accounts')}</option>
                <option value="self">{translateText('This account')}</option>
                {Object.entries(overview.tenants).map(([tid, tData]) => (
                  <option key={tid} value={tid}>
                    {String(tData.name || tid)}
                  </option>
                ))}
              </select>
              <ChevronDown size={13} className="auk-scope-chevron" />
            </label>
          </div>
        </header>

        <div className="auk-body" ref={bodyRef}>
          {!hasConversation ? (
            <>
              <div className="auk-welcome">
                <div className="auk-welcome-orb" aria-hidden="true">
                  <Sparkles size={24} />
                </div>
                <h3>{translateText('Hi, what would you like to review?')}</h3>
                <p>{translateText('Use AI to get quick analytics and actionable answers inside Upklick.')}</p>
              </div>

              <div className="auk-prompt-list">
                {presets.map(preset => {
                  const Icon = preset.icon;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className="auk-prompt-card"
                      onClick={() => handleSelectPreset(preset)}
                    >
                      <span className="auk-prompt-icon" aria-hidden="true">
                        <Icon size={18} />
                      </span>
                      <span className="auk-prompt-copy">
                        <strong>{preset.title}</strong>
                        <span>{preset.description}</span>
                      </span>
                      <ChevronRight size={16} className="auk-prompt-arrow" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              <div className="auk-scope-pill">
                <Layers size={13} />
                <span>
                  {translateText('Scope')}: {scopeLabel}
                </span>
              </div>

              {exchanges.map(item => (
                <React.Fragment key={item.id}>
                  <div className="auk-user-bubble">{item.userPrompt}</div>
                  <div className="auk-assistant-card">
                    <div className="auk-assistant-intro">
                      <Sparkles size={16} />
                      <strong>{item.taskTitle}</strong>
                    </div>
                    {item.apiNote && (
                      <div className="auk-error-note" role="status">
                        <AlertCircle size={15} className="shrink-0 mt-0.5" />
                        <span>{item.apiNote}</span>
                      </div>
                    )}
                    <div className="auk-response-text">{item.responseText}</div>
                    <div className="auk-live-metrics-grid">
                      {item.metricsSnapshot.map(metric => (
                        <div key={metric.label} className="auk-live-metric-tile">
                          <span>{metric.label}</span>
                          <strong>{metric.value}</strong>
                        </div>
                      ))}
                    </div>
                    {item.jumpHref && item.jumpLabel && (
                      <Link to={item.jumpHref} className="auk-jump-link" onClick={onClose}>
                        <span>{item.jumpLabel}</span>
                        <ArrowUpRight size={13} />
                      </Link>
                    )}
                  </div>
                </React.Fragment>
              ))}

              {pendingTask && (
                <>
                  <div className="auk-user-bubble">{pendingTask.userPrompt}</div>
                  <div className="auk-assistant-card">
                    <div className="auk-assistant-intro">
                      <Sparkles size={16} />
                      <span>{pendingTask.introText}</span>
                    </div>

                    <div className="auk-task-preview">
                      <div className="auk-task-preview-head">
                        <strong>{translateText('Paid Task Preview')}</strong>
                        <span className="auk-task-preview-badge-icon" aria-hidden="true">
                          <Layers size={14} />
                        </span>
                      </div>

                      <div className="auk-task-rows">
                        <div className="auk-task-row">
                          <span>{translateText('Task')}</span>
                          <b>{pendingTask.taskTitle}</b>
                        </div>
                        <div className="auk-task-row">
                          <span>{translateText('Scope')}</span>
                          <b>{pendingTask.periodLabel}</b>
                        </div>
                        <div className="auk-task-row">
                          <span>{translateText('Cost')}</span>
                          <span className="auk-cost-pill">
                            {currentCost} {translateText('credits')}
                          </span>
                        </div>
                        <div className="auk-task-row">
                          <span>{translateText('Admin balance')}</span>
                          <b>
                            {superAdmin
                              ? translateText('Unlimited')
                              : creditsBalance !== null
                                ? `${creditsBalance.toLocaleString('en-US')} ${translateText('credits')}`
                                : '—'}
                          </b>
                        </div>
                      </div>

                      {insufficientCredits && (
                        <div className="auk-error-note" role="alert">
                          <AlertCircle size={15} className="shrink-0 mt-0.5" />
                          <span>
                            {translateText('Insufficient credits for this AI task.')}{' '}
                            <Link to="/admin/plans?area=mine" onClick={onClose} style={{ textDecoration: 'underline', fontWeight: 700 }}>
                              {translateText('Top up credits')}
                            </Link>
                          </span>
                        </div>
                      )}

                      <div className="auk-task-actions">
                        <button
                          type="button"
                          className="auk-confirm-btn"
                          disabled={executing || insufficientCredits}
                          onClick={() => void confirmAndRunTask()}
                        >
                          {executing ? (
                            <>
                              <LoaderCircle size={15} className="adm-spin" />
                              <span>{translateText('Generating report…')}</span>
                            </>
                          ) : (
                            <>
                              <Sparkles size={15} />
                              <span>{translateText('Confirm & Generate Report')}</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          className="auk-back-btn"
                          disabled={executing}
                          onClick={() => setPendingTask(null)}
                        >
                          {ar ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
                          <span>{translateText('Back')}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </div>

        <footer className="auk-footer">
          <form className="auk-input-form" onSubmit={handleCustomSubmit}>
            <Sparkles size={15} className="auk-input-sparkle" aria-hidden="true" />
            <input
              type="text"
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder={translateText('Write your question or request...')}
              aria-label={translateText('Write your question or request...')}
              disabled={executing}
            />
            <button
              type="submit"
              className="auk-send-btn"
              disabled={!input.trim() || executing}
              aria-label={translateText('Send')}
              title={translateText('Send')}
            >
              <Send size={15} />
            </button>
          </form>
        </footer>
      </aside>
    </>
  );
};
