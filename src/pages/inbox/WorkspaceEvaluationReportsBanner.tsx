import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { useSelector } from 'react-redux';
import { Award, CheckCircle2, ChevronRight, Star, X } from 'lucide-react';
import { db } from '../../backend/firebase';
import { useKeepAliveTabActive } from '../../components/layout/keepAliveActivity';
import type { ConversationEvaluationReport, EvaluationVerdict } from '../../backend/adminConversations';
import { translateText, useUILanguage } from '../../i18n/display';
import { showToast } from '../../utils/toast';
import type { RootState } from '../../store';

function verdictText(verdict: EvaluationVerdict, ar: boolean): string {
  const map: Record<EvaluationVerdict, [string, string]> = {
    excellent: ['Excellent Performance', 'أداء ممتاز'],
    good: ['Good Quality', 'جودة جيدة'],
    needs_improvement: ['Needs Improvement', 'يحتاج إلى تحسين'],
    critical: ['Action Required', 'يتطلب متابعة عاجلة'],
  };
  const pair = map[verdict] ?? map.good;
  return ar ? pair[1] : translateText(pair[0]);
}

function verdictClasses(verdict: EvaluationVerdict): string {
  if (verdict === 'excellent') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25';
  }
  if (verdict === 'good') {
    return 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-400/25';
  }
  if (verdict === 'needs_improvement') {
    return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/25';
  }
  return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25';
}

export const WorkspaceEvaluationReportsBanner: React.FC<{
  activeConversationId: string;
  onSelectConversation?: (convId: string) => void;
}> = ({ activeConversationId, onSelectConversation }) => {
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));
  const locale = ar ? 'ar-EG-u-nu-latn' : uiLang.startsWith('nl') ? 'nl-NL' : uiLang.startsWith('de') ? 'de-DE' : 'en-US';

  const isTabActive = useKeepAliveTabActive();
  const { user, tenant } = useSelector((s: RootState) => s.auth);
  const scope = tenant?.id || user?.id || '';
  const readerId = user?.id || 'owner';

  const [params, setParams] = useSearchParams();
  const requestedReportId = params.get('reportId') || '';

  const [reports, setReports] = useState<ConversationEvaluationReport[]>([]);
  const [openModalReportId, setOpenModalReportId] = useState<string>('');
  const [acknowledging, setAcknowledging] = useState(false);

  useEffect(() => {
    if (!scope || !isTabActive) {
      if (!scope) setReports([]);
      return;
    }
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    let deferTimer: ReturnType<typeof setTimeout> | null = null;
    let deferIdle: number | null = null;
    let commitTimer: ReturnType<typeof setTimeout> | null = null;
    let lastSignature = '';

    const attach = () => {
      if (cancelled) return;
      try {
        unsubscribe = onSnapshot(
          collection(db, 'settings', `conversationReports_${scope}`, 'items'),
          snap => {
            if (cancelled) return;
            const list: ConversationEvaluationReport[] = [];
            for (const docSnap of snap.docs) {
              const raw = docSnap.data() as Partial<ConversationEvaluationReport>;
              if (!raw || !raw.conversationId) continue;
              list.push({
                id: raw.id || docSnap.id,
                tenantId: raw.tenantId || scope,
                workspaceName: String(raw.workspaceName || ''),
                conversationId: String(raw.conversationId),
                leadId: raw.leadId,
                customerName: String(raw.customerName || 'Customer'),
                channel: (raw.channel as ConversationEvaluationReport['channel']) || 'webchat',
                overallRating: Number(raw.overallRating || 5),
                criteria: {
                  responseSpeed: Number(raw.criteria?.responseSpeed || 5),
                  communicationTone: Number(raw.criteria?.communicationTone || 5),
                  accuracyResolution: Number(raw.criteria?.accuracyResolution || 5),
                  followUpConversion: Number(raw.criteria?.followUpConversion || 5),
                },
                verdict:
                  raw.verdict === 'excellent' ||
                  raw.verdict === 'good' ||
                  raw.verdict === 'needs_improvement' ||
                  raw.verdict === 'critical'
                    ? raw.verdict
                    : 'good',
                title: String(raw.title || ''),
                executiveSummary: String(raw.executiveSummary || ''),
                strengths: String(raw.strengths || ''),
                improvements: String(raw.improvements || ''),
                recommendations: String(raw.recommendations || ''),
                createdByUid: String(raw.createdByUid || ''),
                createdByName: String(raw.createdByName || 'Platform Admin'),
                createdAt: String(raw.createdAt || new Date().toISOString()),
                acknowledgedBy: Array.isArray(raw.acknowledgedBy) ? raw.acknowledgedBy : [],
                acknowledgedAt: raw.acknowledgedAt,
              });
            }
            list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
            const signature = JSON.stringify(list);
            if (signature === lastSignature) return;
            lastSignature = signature;
            if (commitTimer !== null) clearTimeout(commitTimer);
            commitTimer = setTimeout(() => {
              commitTimer = null;
              if (!cancelled) setReports(list);
            }, 80);
          },
          () => {
            if (!cancelled) setReports([]);
          },
        );
      } catch {
        if (!cancelled) setReports([]);
      }
    };

    // Defer non-blocking evaluation banner listener so it never contends with initial paint
    // or fires Firestore activity while Inbox is detached in Keep-Alive (e.g. on /dashboard/crm).
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      deferIdle = window.requestIdleCallback(() => {
        deferIdle = null;
        attach();
      }, { timeout: 600 });
    } else {
      deferTimer = setTimeout(() => {
        deferTimer = null;
        attach();
      }, 400);
    }

    return () => {
      cancelled = true;
      if (deferTimer !== null) clearTimeout(deferTimer);
      if (deferIdle !== null && typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(deferIdle);
      }
      if (commitTimer !== null) clearTimeout(commitTimer);
      unsubscribe?.();
      unsubscribe = null;
    };
  }, [scope, isTabActive]);

  // Auto-open report modal when deep-linked from NotificationCenter (`?reportId=...`)
  useEffect(() => {
    if (!requestedReportId || !reports.length) return;
    const found = reports.find(r => r.id === requestedReportId);
    if (found) {
      setOpenModalReportId(found.id);
      if (found.conversationId && onSelectConversation) {
        onSelectConversation(found.conversationId);
      }
      const next = new URLSearchParams(params);
      next.delete('reportId');
      setParams(next, { replace: true });
    }
  }, [requestedReportId, reports, onSelectConversation, params, setParams]);

  const threadReports = useMemo(
    () =>
      activeConversationId
        ? reports.filter(r => r.conversationId === activeConversationId)
        : [],
    [reports, activeConversationId],
  );

  const unreadWorkspaceReports = useMemo(
    () => reports.filter(r => !r.acknowledgedBy.includes(readerId) && !r.acknowledgedAt),
    [reports, readerId],
  );

  const bannerReport = threadReports[0] ?? unreadWorkspaceReports[0] ?? null;
  const activeModalReport = useMemo(
    () => reports.find(r => r.id === openModalReportId) ?? null,
    [reports, openModalReportId],
  );

  const handleAcknowledge = async (rpt: ConversationEvaluationReport) => {
    if (!scope) return;
    setAcknowledging(true);
    try {
      const nextAck = [...new Set([...(rpt.acknowledgedBy || []), readerId])];
      await setDoc(
        doc(db, 'settings', `conversationReports_${scope}`, 'items', rpt.id),
        {
          acknowledgedBy: nextAck,
          acknowledgedAt: new Date().toISOString(),
        },
        { merge: true },
      );
      showToast.success(
        t('Evaluation report marked as reviewed.', 'تم تأكيد الاطلاع على تقرير التقييم.'),
      );
    } catch {
      /* ignore */
    } finally {
      setAcknowledging(false);
    }
  };

  if (!bannerReport && !activeModalReport) return null;

  const isCurrentThreadBanner =
    bannerReport && bannerReport.conversationId === activeConversationId;
  const isAck =
    bannerReport &&
    (bannerReport.acknowledgedBy.includes(readerId) || Boolean(bannerReport.acknowledgedAt));

  return (
    <>
      {bannerReport && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-violet-200/80 bg-violet-50/75 px-4 py-2 text-[12px] text-slate-800 dark:border-violet-400/20 dark:bg-violet-500/10 dark:text-slate-100">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white">
              <Award size={13} />
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
              <Star size={11} fill="currentColor" />
              {bannerReport.overallRating.toFixed(1)}
            </span>
            <span className="truncate font-semibold" dir="auto">
              {isCurrentThreadBanner
                ? bannerReport.title || t('Admin Conversation Evaluation Report', 'تقرير تقييم المحادثة من الإدارة')
                : `${t('New Admin Evaluation Report:', 'تقرير تقييم جديد من الإدارة:')} ${bannerReport.customerName}`}
            </span>
            {!isAck && (
              <span className="rounded-full bg-violet-600 px-2 py-0.5 text-[10px] font-bold text-white">
                {t('New', 'جديد')}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              if (!isCurrentThreadBanner && onSelectConversation) {
                onSelectConversation(bannerReport.conversationId);
              }
              setOpenModalReportId(bannerReport.id);
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-violet-700"
          >
            <span>{t('View Full Report', 'عرض التقرير الكامل')}</span>
            <ChevronRight size={13} className="rtl:rotate-180" />
          </button>
        </div>
      )}

      {activeModalReport &&
        createPortal(
          <div
            className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
            dir={ar ? 'rtl' : 'ltr'}
            onMouseDown={e => {
              if (e.target === e.currentTarget) setOpenModalReportId('');
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={t('Admin Conversation Evaluation Report', 'تقرير تقييم المحادثة من الإدارة')}
              className="max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl dark:border-white/10 dark:bg-[#14182e] dark:text-slate-100"
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-white/10">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                    <Award size={20} />
                  </span>
                  <div>
                    <h3 className="text-[16px] font-bold" dir="auto">
                      {activeModalReport.title ||
                        t('Conversation Quality Evaluation Report', 'تقرير تقييم جودة المحادثة')}
                    </h3>
                    <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">
                      {activeModalReport.customerName} ·{' '}
                      {new Date(activeModalReport.createdAt).toLocaleString(locale, {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenModalReportId('')}
                  aria-label={t('Close', 'إغلاق')}
                  className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10"
                >
                  <X size={17} />
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3 dark:bg-white/[0.04]">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[11.5px] font-semibold ${verdictClasses(activeModalReport.verdict)}`}
                  >
                    {verdictText(activeModalReport.verdict, ar)}
                  </span>
                  <span className="text-[12px] text-slate-500 dark:text-slate-400">
                    {t('Evaluated by:', 'بواسطة:')} <b>{activeModalReport.createdByName}</b>
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-xl bg-amber-100 px-3 py-1 text-[14px] font-extrabold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                  <Star size={15} fill="currentColor" />
                  <span>{activeModalReport.overallRating.toFixed(1)} / 5.0</span>
                </div>
              </div>

              {/* 4 Criteria Breakdown */}
              <div className="mt-4 grid grid-cols-2 gap-2.5 text-[12px]">
                {[
                  [t('Response Speed', 'سرعة الاستجابة'), activeModalReport.criteria.responseSpeed],
                  [t('Communication Tone', 'احترافية التواصل'), activeModalReport.criteria.communicationTone],
                  [t('Accuracy & Resolution', 'دقة المعلومات والحل'), activeModalReport.criteria.accuracyResolution],
                  [t('Follow-up & Conversion', 'كفاءة المتابعة'), activeModalReport.criteria.followUpConversion],
                ].map(([label, score]) => (
                  <div
                    key={String(label)}
                    className="rounded-xl border border-slate-100 p-2.5 dark:border-white/10"
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span>{label}</span>
                      <span className="text-violet-600 dark:text-violet-300">{score}/5</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                      <div
                        className="h-full rounded-full bg-violet-600"
                        style={{ width: `${Math.min(100, Number(score) * 20)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 space-y-3 text-[13px] leading-relaxed">
                {activeModalReport.executiveSummary && (
                  <div className="rounded-xl border border-slate-100 p-3 dark:border-white/10">
                    <strong className="block text-[11.5px] text-slate-500 dark:text-slate-400">
                      {t('Executive Summary', 'الملخص التنفيذي')}
                    </strong>
                    <p className="mt-1" dir="auto">{activeModalReport.executiveSummary}</p>
                  </div>
                )}

                {activeModalReport.strengths && (
                  <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3 dark:border-emerald-400/20 dark:bg-emerald-500/5">
                    <strong className="block text-[11.5px] text-emerald-700 dark:text-emerald-300">
                      {t('Key Strengths', 'نقاط القوة')}
                    </strong>
                    <p className="mt-1" dir="auto">{activeModalReport.strengths}</p>
                  </div>
                )}

                {activeModalReport.improvements && (
                  <div className="rounded-xl border border-amber-100 bg-amber-50/40 p-3 dark:border-amber-400/20 dark:bg-amber-500/5">
                    <strong className="block text-[11.5px] text-amber-700 dark:text-amber-300">
                      {t('Areas for Improvement', 'فرص التحسين')}
                    </strong>
                    <p className="mt-1" dir="auto">{activeModalReport.improvements}</p>
                  </div>
                )}

                {activeModalReport.recommendations && (
                  <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-3 dark:border-violet-400/25 dark:bg-violet-500/10">
                    <strong className="block text-[11.5px] text-violet-700 dark:text-violet-300">
                      {t('Actionable Recommendations', 'التوصيات والخطوات المقترحة')}
                    </strong>
                    <p className="mt-1" dir="auto">{activeModalReport.recommendations}</p>
                  </div>
                )}
              </div>

              <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-100 pt-4 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setOpenModalReportId('')}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 text-[12.5px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
                >
                  {t('Close', 'إغلاق')}
                </button>

                {activeModalReport.acknowledgedBy.includes(readerId) ||
                Boolean(activeModalReport.acknowledgedAt) ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2 text-[12.5px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <CheckCircle2 size={15} />
                    {t('Reviewed & Acknowledged', 'تم تأكيد الاطلاع')}
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={acknowledging}
                    onClick={() => void handleAcknowledge(activeModalReport)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-violet-700 disabled:opacity-60"
                  >
                    <CheckCircle2 size={15} />
                    {acknowledging
                      ? t('Confirming...', 'جاري التأكيد...')
                      : t('Mark as Reviewed', 'تأكيد الاطلاع على التقرير')}
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};
