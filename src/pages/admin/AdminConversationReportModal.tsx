import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Send,
  Sparkles,
  Star,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  assignAdminConversations,
  sendConversationEvaluationReport,
  type AdminAssigneeOption,
  type AdminConversationThread,
  type ConversationEvaluationCriteria,
  type ConversationEvaluationReport,
  type EvaluationVerdict,
} from '../../backend/adminConversations';
import { AdminChannelIcon } from '../inbox/ChannelIcons';
import { translateText, useUILanguage } from '../../i18n/display';
import { showToast } from '../../utils/toast';
import { backendError } from '../../backend/firebase';

export function adminChannelLabel(channel: string, ar: boolean): string {
  const clean = String(channel || '').trim().toLowerCase();
  const map: Record<string, [string, string]> = {
    messenger: ['Messenger', 'ماسنجر'],
    instagram: ['Instagram', 'إنستغرام'],
    whatsapp: ['WhatsApp', 'واتساب'],
    webchat: ['Website Chat', 'دردشة الموقع'],
    telegram: ['Telegram', 'تيليجرام'],
  };
  const pair = map[clean] ?? ['Website Chat', 'دردشة الموقع'];
  return ar ? pair[1] : translateText(pair[0]);
}

export function verdictLabel(verdict: EvaluationVerdict, ar: boolean): string {
  const map: Record<EvaluationVerdict, [string, string]> = {
    excellent: ['Excellent Performance', 'أداء ممتاز'],
    good: ['Good Quality', 'جودة جيدة'],
    needs_improvement: ['Needs Improvement', 'يحتاج إلى تحسين'],
    critical: ['Urgent Attention Required', 'يتطلب متابعة عاجلة'],
  };
  const pair = map[verdict] ?? map.good;
  return ar ? pair[1] : translateText(pair[0]);
}

function autoVerdictFromScore(score: number): EvaluationVerdict {
  if (score >= 4.5) return 'excellent';
  if (score >= 3.5) return 'good';
  if (score >= 2.5) return 'needs_improvement';
  return 'critical';
}

interface ReportComposerModalProps {
  open: boolean;
  thread: AdminConversationThread | null;
  initialRating?: number;
  adminUid: string;
  adminName: string;
  onClose: () => void;
  onSent?: (report: ConversationEvaluationReport) => void;
}

export const AdminConversationReportModal: React.FC<ReportComposerModalProps> = ({
  open,
  thread,
  initialRating,
  adminUid,
  adminName,
  onClose,
  onSent,
}) => {
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));

  const [criteria, setCriteria] = useState<ConversationEvaluationCriteria>({
    responseSpeed: 4,
    communicationTone: 4,
    accuracyResolution: 4,
    followUpConversion: 4,
  });
  const [hoveredStars, setHoveredStars] = useState<
    Partial<Record<keyof ConversationEvaluationCriteria, number>>
  >({});
  const [verdictOverride, setVerdictOverride] = useState<EvaluationVerdict | null>(null);
  const [title, setTitle] = useState('');
  const [executiveSummary, setExecutiveSummary] = useState('');
  const [strengths, setStrengths] = useState('');
  const [improvements, setImprovements] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const prevSessionKeyRef = useRef<string>('');

  useEffect(() => {
    if (!open || !thread) {
      prevSessionKeyRef.current = '';
      return;
    }
    const sessionKey = `${thread.key}::${initialRating ?? 'auto'}`;
    if (prevSessionKeyRef.current === sessionKey) return;
    prevSessionKeyRef.current = sessionKey;

    if (typeof initialRating === 'number' && initialRating >= 1 && initialRating <= 5) {
      const clamped = Math.min(5, Math.max(1, Math.round(initialRating)));
      setCriteria({
        responseSpeed: clamped,
        communicationTone: clamped,
        accuracyResolution: clamped,
        followUpConversion: clamped,
      });
    } else if (thread.latestReport?.criteria) {
      setCriteria({
        responseSpeed: Math.min(5, Math.max(1, Math.round(thread.latestReport.criteria.responseSpeed))),
        communicationTone: Math.min(5, Math.max(1, Math.round(thread.latestReport.criteria.communicationTone))),
        accuracyResolution: Math.min(5, Math.max(1, Math.round(thread.latestReport.criteria.accuracyResolution))),
        followUpConversion: Math.min(5, Math.max(1, Math.round(thread.latestReport.criteria.followUpConversion))),
      });
    } else {
      setCriteria({
        responseSpeed: 4,
        communicationTone: 4,
        accuracyResolution: 4,
        followUpConversion: 4,
      });
    }

    setHoveredStars({});
    setVerdictOverride(null);
    setTitle(
      ar
        ? `تقرير تقييم جودة المحادثة — ${thread.customerName}`
        : `${translateText('Conversation Quality Report')} — ${thread.customerName}`,
    );
    setExecutiveSummary('');
    setStrengths('');
    setImprovements('');
    setRecommendations('');
  }, [open, thread, initialRating, ar]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, submitting, onClose]);

  const effectiveCriteria: ConversationEvaluationCriteria = useMemo(
    () => ({
      responseSpeed: hoveredStars.responseSpeed ?? criteria.responseSpeed,
      communicationTone: hoveredStars.communicationTone ?? criteria.communicationTone,
      accuracyResolution: hoveredStars.accuracyResolution ?? criteria.accuracyResolution,
      followUpConversion: hoveredStars.followUpConversion ?? criteria.followUpConversion,
    }),
    [criteria, hoveredStars],
  );

  const committedAverage = useMemo(() => {
    const sum =
      criteria.responseSpeed +
      criteria.communicationTone +
      criteria.accuracyResolution +
      criteria.followUpConversion;
    return Math.round((sum / 4) * 10) / 10;
  }, [criteria]);

  const displayAverage = useMemo(() => {
    const sum =
      effectiveCriteria.responseSpeed +
      effectiveCriteria.communicationTone +
      effectiveCriteria.accuracyResolution +
      effectiveCriteria.followUpConversion;
    return Math.round((sum / 4) * 10) / 10;
  }, [effectiveCriteria]);

  const activeVerdict = verdictOverride ?? autoVerdictFromScore(displayAverage);

  if (!open || !thread) return null;

  const recipientUserLabel =
    thread.assigneeName || thread.workspaceOwnerName || thread.workspaceName;

  const setCriterionScore = (key: keyof ConversationEvaluationCriteria, star: number) => {
    const validStar = Math.min(5, Math.max(1, Math.round(star)));
    setCriteria(prev => ({
      ...prev,
      [key]: validStar,
    }));
    setHoveredStars(prev => {
      if (!(key in prev)) return prev;
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
    // Allow automatic verdict recalculation when stars are adjusted manually
    setVerdictOverride(null);
  };

  const applyQuickTemplate = (preset: 'praise' | 'coaching' | 'followup') => {
    setHoveredStars({});
    if (preset === 'praise') {
      setCriteria({
        responseSpeed: 5,
        communicationTone: 5,
        accuracyResolution: 5,
        followUpConversion: 5,
      });
      setVerdictOverride('excellent');
      setExecutiveSummary(
        t(
          'Exemplary handling of the inquiry with fast response and clear value communication.',
          'تعامل احترافي وممتاز مع الاستفسار مع سرعة في الاستجابة ووضوح في تقديم القيمة.',
        ),
      );
      setStrengths(
        t(
          'Prompt greeting, accurate service details, and professional tone throughout the thread.',
          'ترحيب سريع، دقة في توضيح تفاصيل الخدمة، وأسلوب تواصل مهني ولبق طوال المحادثة.',
        ),
      );
      setImprovements(
        t(
          'Maintain this standard and document key replies in the workspace templates.',
          'الحفاظ على هذا المستوى وتوثيق الردود الناجحة ضمن قوالب الردود السريعة في مساحة المستخدم.',
        ),
      );
      setRecommendations(
        t(
          'Proceed with final confirmation and schedule a follow-up check.',
          'المتابعة لتأكيد الخطوة النهائية وجدولة رسالة متابعة لاحقة.',
        ),
      );
    } else if (preset === 'coaching') {
      setCriteria({
        responseSpeed: 3,
        communicationTone: 4,
        accuracyResolution: 3,
        followUpConversion: 3,
      });
      setVerdictOverride('needs_improvement');
      setExecutiveSummary(
        t(
          'Polite engagement overall, while response timing and qualification depth need refinement.',
          'تُظهر المحادثة تواصلاً مهذباً، لكن سرعة الرد وعمق تأهيل الاحتياج يحتاجان إلى تطوير.',
        ),
      );
      setStrengths(
        t(
          'Polite tone and willingness to assist.',
          'أسلوب لبق وحرص واضح على تقديم المساعدة.',
        ),
      );
      setImprovements(
        t(
          'Shorter wait time between messages and clearer answers to package questions.',
          'تقليل وقت الانتظار بين الرسائل وتقديم إجابات أكثر تحديداً حول الباقات والأسعار.',
        ),
      );
      setRecommendations(
        t(
          'Update AI Knowledge Base FAQs and send a structured follow-up offer within 2 hours.',
          'تحديث الأسئلة الشائعة في قاعدة المعرفة وإرسال عرض متابعة واضح خلال ساعتين.',
        ),
      );
    } else {
      setCriteria({
        responseSpeed: 2,
        communicationTone: 3,
        accuracyResolution: 3,
        followUpConversion: 2,
      });
      setVerdictOverride('critical');
      setExecutiveSummary(
        t(
          'High-intent thread requires immediate human follow-up by the assigned user after takeover.',
          'محادثة ذات اهتمام عالٍ تتطلب متابعة فورية من المستخدم المسؤول بعد تولي المحادثة.',
        ),
      );
      setStrengths(
        t(
          'Initial inquiry intent was captured accurately.',
          'تم التقاط موضوع الاستفسار الأولي بشكل واضح.',
        ),
      );
      setImprovements(
        t(
          'Follow-up stalled after conversation takeover without a clear next step.',
          'توقفت المتابعة بعد تولي المحادثة دون توجيه خطوة تالية واضحة.',
        ),
      );
      setRecommendations(
        t(
          'Assign an active on-shift agent immediately and send a direct booking/action link.',
          'تكليف الموظف المناوب فوراً وإرسال رابط مباشر لإتمام الحجز أو الإجراء المطلوب.',
        ),
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      showToast.error(t('Please enter a report title.', 'يرجى إدخال عنوان التقرير.'));
      return;
    }
    if (!executiveSummary.trim() && !recommendations.trim() && !strengths.trim()) {
      showToast.error(
        t(
          'Please add evaluation summary or actionable recommendations before sending.',
          'يرجى كتابة ملخص التقييم أو التوصيات المهنية قبل الإرسال.',
        ),
      );
      return;
    }
    setSubmitting(true);
    try {
      const finalVerdict = verdictOverride ?? autoVerdictFromScore(committedAverage);
      const sent = await sendConversationEvaluationReport({
        thread,
        criteria,
        overallRating: committedAverage,
        verdict: finalVerdict,
        title,
        executiveSummary,
        strengths,
        improvements,
        recommendations,
        adminUid,
        adminName,
      });
      showToast.success(
        t(
          `Evaluation report sent to user (${recipientUserLabel}).`,
          `تم إرسال تقرير التقييم إلى المستخدم (${recipientUserLabel}) بنجاح.`,
        ),
      );
      onSent?.(sent);
      onClose();
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const criteriaRows: {
    key: keyof ConversationEvaluationCriteria;
    labelEn: string;
    labelAr: string;
  }[] = [
    { key: 'responseSpeed', labelEn: 'Response Speed & SLA', labelAr: 'سرعة الاستجابة والالتزام بالوقت' },
    { key: 'communicationTone', labelEn: 'Professional Tone & Clarity', labelAr: 'احترافية التواصل ووضوح الأسلوب' },
    { key: 'accuracyResolution', labelEn: 'Information Accuracy & Resolution', labelAr: 'دقة المعلومات ومعالجة الاستفسار' },
    { key: 'followUpConversion', labelEn: 'Follow-up & Conversion Effectiveness', labelAr: 'كفاءة المتابعة وتحويل العميل' },
  ];

  const verdictOptions: EvaluationVerdict[] = ['excellent', 'good', 'needs_improvement', 'critical'];

  return createPortal(
    <div
      className="adm-conv-modal-scrim"
      dir={ar ? 'rtl' : 'ltr'}
      onMouseDown={e => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        className="adm-conv-modal adm-conv-report-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('Conversation Quality Evaluation & Report', 'تقييم جودة المحادثة وإرسال تقرير')}
      >
        <header className="adm-conv-modal-head">
          <div className="adm-conv-modal-title-group">
            <span className="adm-conv-modal-icon">
              <ClipboardCheck size={19} />
            </span>
            <div>
              <h2>{t('Conversation Quality Evaluation', 'تقييم جودة المحادثة وإرسال تقرير')}</h2>
              <p>
                {t(
                  "Saved in Firebase and delivered immediately as an official notification and report to the user's workspace.",
                  'يُحفظ التقرير في Firebase ويُرسل فوراً كإشعار وتقرير رسمي إلى مساحة عمل المستخدم.',
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="adm-conv-icon-btn"
            aria-label={t('Close', 'إغلاق')}
            disabled={submitting}
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="adm-conv-modal-body">
          {/* Context & Recipient User Strip */}
          <div className="adm-conv-report-context">
            <div className="adm-conv-report-context-main">
              <span className="adm-conv-avatar is-sm">{thread.initials}</span>
              <div>
                <strong dir="auto">{thread.customerName}</strong>
                <span>
                  <AdminChannelIcon channel={thread.channel} size={13} />
                  {adminChannelLabel(thread.channel, ar)} ·{' '}
                  <UserCheck size={12} />
                  {t('Recipient User:', 'المستخدم المستلم:')}{' '}
                  <b dir="auto">{recipientUserLabel}</b>
                </span>
              </div>
            </div>
            <div
              className="adm-conv-score-pill"
              aria-live="polite"
              title={t('Overall Evaluation Score', 'متوسط التقييم الإجمالي')}
            >
              <b>{displayAverage.toFixed(1)}</b>
              <span>/ 5.0</span>
              <Star size={14} fill="currentColor" aria-hidden="true" />
            </div>
          </div>

          {/* Smart Presets */}
          <div className="adm-conv-preset-bar">
            <span className="adm-conv-preset-label">
              <Sparkles size={13} />
              {t('Quick structured templates:', 'قوالب تقييم احترافية سريعة:')}
            </span>
            <div className="adm-conv-preset-btns">
              <button type="button" onClick={() => applyQuickTemplate('praise')}>
                {t('Commend Excellence', 'إشادة بأداء ممتاز')}
              </button>
              <button type="button" onClick={() => applyQuickTemplate('coaching')}>
                {t('Quality Coaching', 'توجيه وتحسين الأداء')}
              </button>
              <button type="button" onClick={() => applyQuickTemplate('followup')}>
                {t('Urgent Follow-up Alert', 'تنبيه متابعة عاجلة')}
              </button>
            </div>
          </div>

          {/* 4-Criteria Interactive 1..5 Star Matrix */}
          <div className="adm-conv-criteria-grid">
            {criteriaRows.map(row => {
              const selectedVal = criteria[row.key];
              const displayVal = effectiveCriteria[row.key];
              return (
                <div key={row.key} className="adm-conv-criteria-card">
                  <div className="adm-conv-criteria-top">
                    <span>{t(row.labelEn, row.labelAr)}</span>
                    <b>{displayVal}/5</b>
                  </div>
                  <div
                    className="adm-conv-stars-row"
                    role="radiogroup"
                    aria-label={t(row.labelEn, row.labelAr)}
                    onMouseLeave={() =>
                      setHoveredStars(prev => {
                        if (!(row.key in prev)) return prev;
                        const copy = { ...prev };
                        delete copy[row.key];
                        return copy;
                      })
                    }
                  >
                    {[1, 2, 3, 4, 5].map(star => {
                      const isLit = star <= displayVal;
                      const isChecked = star === selectedVal;
                      return (
                        <button
                          key={star}
                          type="button"
                          role="radio"
                          aria-checked={isChecked}
                          aria-label={`${star} / 5`}
                          title={`${star} / 5`}
                          className={`adm-conv-star-btn${isLit ? ' is-lit' : ''}`}
                          onMouseEnter={() =>
                            setHoveredStars(prev => ({
                              ...prev,
                              [row.key]: star,
                            }))
                          }
                          onFocus={() =>
                            setHoveredStars(prev => ({
                              ...prev,
                              [row.key]: star,
                            }))
                          }
                          onBlur={() =>
                            setHoveredStars(prev => {
                              if (!(row.key in prev)) return prev;
                              const copy = { ...prev };
                              delete copy[row.key];
                              return copy;
                            })
                          }
                          onKeyDown={e => {
                            const incKeys = ar ? ['ArrowLeft', 'ArrowUp'] : ['ArrowRight', 'ArrowUp'];
                            const decKeys = ar ? ['ArrowRight', 'ArrowDown'] : ['ArrowLeft', 'ArrowDown'];
                            if (incKeys.includes(e.key)) {
                              e.preventDefault();
                              setCriterionScore(row.key, Math.min(5, selectedVal + 1));
                            } else if (decKeys.includes(e.key)) {
                              e.preventDefault();
                              setCriterionScore(row.key, Math.max(1, selectedVal - 1));
                            }
                          }}
                          onClick={e => {
                            e.preventDefault();
                            e.stopPropagation();
                            setCriterionScore(row.key, star);
                          }}
                        >
                          <Star
                            size={19}
                            fill={isLit ? 'currentColor' : 'none'}
                            style={{ pointerEvents: 'none' }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Verdict Pills */}
          <div className="adm-conv-field">
            <label>{t('Overall Verdict', 'التصنيف العام للتقييم')}</label>
            <div className="adm-conv-verdict-row">
              {verdictOptions.map(v => (
                <button
                  key={v}
                  type="button"
                  className={`adm-conv-verdict-chip is-${v}${activeVerdict === v ? ' is-selected' : ''}`}
                  onClick={() => setVerdictOverride(v)}
                >
                  {activeVerdict === v && <Check size={13} />}
                  {verdictLabel(v, ar)}
                </button>
              ))}
            </div>
          </div>

          {/* Report Title */}
          <div className="adm-conv-field">
            <label htmlFor="adm-rpt-title">{t('Report Title', 'عنوان التقرير')}</label>
            <input
              id="adm-rpt-title"
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder={t(
                'e.g. Weekly Conversation Quality Audit',
                'مثال: تقرير مراجعة جودة المحادثة والمتابعة',
              )}
              required
            />
          </div>

          {/* Executive Summary */}
          <div className="adm-conv-field">
            <label htmlFor="adm-rpt-summary">{t('Executive Summary', 'الملخص التنفيذي للتقييم')}</label>
            <textarea
              id="adm-rpt-summary"
              rows={2}
              value={executiveSummary}
              onChange={e => setExecutiveSummary(e.target.value)}
              placeholder={t(
                'Concise overview of how the user/agent handled this conversation...',
                'ملخص مهني موجز حول أداء المستخدم أو موظف المتابعة في إدارة هذه المحادثة...',
              )}
            />
          </div>

          {/* Two-column Strengths & Improvements */}
          <div className="adm-conv-two-col">
            <div className="adm-conv-field">
              <label htmlFor="adm-rpt-strengths">{t('Key Strengths', 'نقاط القوة المرصودة')}</label>
              <textarea
                id="adm-rpt-strengths"
                rows={3}
                value={strengths}
                onChange={e => setStrengths(e.target.value)}
                placeholder={t(
                  'What the user or AI assistant did well...',
                  'الجوانب الإيجابية في ردود المستخدم أو المساعد الذكي...',
                )}
              />
            </div>
            <div className="adm-conv-field">
              <label htmlFor="adm-rpt-improve">{t('Areas for Improvement', 'فرص التحسين والتطوير')}</label>
              <textarea
                id="adm-rpt-improve"
                rows={3}
                value={improvements}
                onChange={e => setImprovements(e.target.value)}
                placeholder={t(
                  'Gaps in response speed, tone, or qualification...',
                  'الملاحظات التي تحتاج إلى تحسين في السرعة أو أسلوب المتابعة...',
                )}
              />
            </div>
          </div>

          {/* Actionable Recommendations */}
          <div className="adm-conv-field">
            <label htmlFor="adm-rpt-recs">
              {t('Actionable Recommendations for User', 'التوصيات والخطوات العملية المقترحة للمستخدم')}
            </label>
            <textarea
              id="adm-rpt-recs"
              rows={2}
              value={recommendations}
              onChange={e => setRecommendations(e.target.value)}
              placeholder={t(
                'Clear next steps for the user or assigned workspace agent...',
                'خطوات عملية واضحة يوصى بتنفيذها من قِبل المستخدم أو موظف المتابعة...',
              )}
            />
          </div>

          <footer className="adm-conv-modal-foot">
            <button
              type="button"
              className="adm-conv-btn-secondary"
              disabled={submitting}
              onClick={onClose}
            >
              {t('Cancel', 'إلغاء')}
            </button>
            <button type="submit" className="adm-conv-btn-primary" disabled={submitting}>
              <Send size={14} />
              {submitting
                ? t('Sending Report...', 'جاري إرسال التقرير...')
                : t('Send Report to User', 'إرسال التقرير إلى المستخدم')}
            </button>
          </footer>
        </form>
      </div>
    </div>,
    document.body,
  );
};

interface ReportsHistoryModalProps {
  open: boolean;
  thread: AdminConversationThread | null;
  onClose: () => void;
  onCreateNew: () => void;
}

export const AdminReportsHistoryModal: React.FC<ReportsHistoryModalProps> = ({
  open,
  thread,
  onClose,
  onCreateNew,
}) => {
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));
  const locale = ar ? 'ar-EG-u-nu-latn' : uiLang.startsWith('nl') ? 'nl-NL' : uiLang.startsWith('de') ? 'de-DE' : 'en-US';

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !thread) return null;

  return createPortal(
    <div
      className="adm-conv-modal-scrim"
      dir={ar ? 'rtl' : 'ltr'}
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="adm-conv-modal adm-conv-report-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('Sent Evaluation Reports', 'سجل تقارير التقييم المرسلة')}
      >
        <header className="adm-conv-modal-head">
          <div className="adm-conv-modal-title-group">
            <span className="adm-conv-modal-icon">
              <Award size={19} />
            </span>
            <div>
              <h2>{t('Reports Sent to User', 'تقارير التقييم المرسلة إلى المستخدم')}</h2>
              <p>
                {thread.customerName} · {thread.assigneeName || thread.workspaceOwnerName || thread.workspaceName}
              </p>
            </div>
          </div>
          <button type="button" className="adm-conv-icon-btn" aria-label={t('Close', 'إغلاق')} onClick={onClose}>
            <X size={17} />
          </button>
        </header>

        <div className="adm-conv-modal-body">
          {thread.reports.length === 0 ? (
            <div className="adm-conv-empty-inline">
              <Award size={28} />
              <p>{t('No evaluation reports sent to the user for this conversation yet.', 'لم يتم إرسال أي تقارير تقييم إلى المستخدم لهذه المحادثة بعد.')}</p>
            </div>
          ) : (
            <div className="adm-conv-reports-stack">
              {thread.reports.map(rpt => {
                const acknowledged = rpt.acknowledgedBy.length > 0 || Boolean(rpt.acknowledgedAt);
                const formattedDate = new Date(rpt.createdAt).toLocaleString(locale, {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                });
                return (
                  <article key={rpt.id} className="adm-conv-sent-report-card">
                    <div className="adm-conv-sent-report-top">
                      <div>
                        <strong dir="auto">{rpt.title || t('Conversation Evaluation Report', 'تقرير تقييم المحادثة')}</strong>
                        <small>
                          {formattedDate} · {t('By', 'بواسطة')} {rpt.createdByName}
                          {rpt.targetUserName ? ` · ${t('To:', 'إلى:')} ${rpt.targetUserName}` : ''}
                        </small>
                      </div>
                      <div className="adm-conv-sent-report-badges">
                        <span className={`adm-conv-verdict-pill is-${rpt.verdict}`}>
                          {verdictLabel(rpt.verdict, ar)}
                        </span>
                        <span className="adm-conv-score-pill is-sm">
                          <Star size={13} fill="currentColor" />
                          <b>{rpt.overallRating.toFixed(1)}</b>
                        </span>
                      </div>
                    </div>

                    <div className="adm-conv-sent-criteria-strip">
                      <span>{t('Speed', 'السرعة')}: <b>{rpt.criteria.responseSpeed}/5</b></span>
                      <span>{t('Tone', 'الأسلوب')}: <b>{rpt.criteria.communicationTone}/5</b></span>
                      <span>{t('Accuracy', 'الدقة')}: <b>{rpt.criteria.accuracyResolution}/5</b></span>
                      <span>{t('Follow-up', 'المتابعة')}: <b>{rpt.criteria.followUpConversion}/5</b></span>
                    </div>

                    {rpt.executiveSummary && (
                      <p className="adm-conv-sent-section">
                        <b>{t('Summary:', 'الملخص:')}</b> <span dir="auto">{rpt.executiveSummary}</span>
                      </p>
                    )}
                    {rpt.strengths && (
                      <p className="adm-conv-sent-section">
                        <b>{t('Strengths:', 'نقاط القوة:')}</b> <span dir="auto">{rpt.strengths}</span>
                      </p>
                    )}
                    {rpt.improvements && (
                      <p className="adm-conv-sent-section">
                        <b>{t('Improvements:', 'نقاط التحسين:')}</b> <span dir="auto">{rpt.improvements}</span>
                      </p>
                    )}
                    {rpt.recommendations && (
                      <p className="adm-conv-sent-section">
                        <b>{t('Recommendations:', 'التوصيات:')}</b> <span dir="auto">{rpt.recommendations}</span>
                      </p>
                    )}

                    <div className="adm-conv-sent-delivery-foot">
                      {acknowledged ? (
                        <span className="adm-conv-ack-badge is-ack">
                          <CheckCircle2 size={13} />
                          {t('Reviewed by workspace user', 'تم الاطلاع عليه من قِبل المستخدم')}
                        </span>
                      ) : (
                        <span className="adm-conv-ack-badge">
                          <Check size={13} />
                          {t('Delivered to user inbox & notifications', 'تم التسليم إلى إشعارات وصندوق رسائل المستخدم')}
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <footer className="adm-conv-modal-foot">
            <button type="button" className="adm-conv-btn-secondary" onClick={onClose}>
              {t('Close', 'إغلاق')}
            </button>
            <button
              type="button"
              className="adm-conv-btn-primary"
              onClick={() => {
                onClose();
                onCreateNew();
              }}
            >
              <ClipboardCheck size={14} />
              {t('New Evaluation Report', 'إرسال تقرير تقييم جديد')}
            </button>
          </footer>
        </div>
      </div>
    </div>,
    document.body,
  );
};

interface AssignModalProps {
  open: boolean;
  threads: AdminConversationThread[];
  assignees: AdminAssigneeOption[];
  adminUid: string;
  adminName: string;
  onClose: () => void;
  onAssigned?: () => void;
}

export const AdminAssignConversationModal: React.FC<AssignModalProps> = ({
  open,
  threads,
  assignees,
  adminUid,
  adminName,
  onClose,
  onAssigned,
}) => {
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const t = (en: string, arabic: string) => (ar ? arabic : translateText(en));

  const defaultTeams: AdminAssigneeOption[] = useMemo(
    () => [
      {
        id: 'team_sales',
        name: ar ? 'فريق المبيعات' : translateText('Sales Team'),
        role: ar ? 'مجموعة متابعة' : translateText('Follow-up Group'),
        isTeamGroup: true,
      },
      {
        id: 'team_customer_care',
        name: ar ? 'فريق خدمة العملاء' : translateText('Customer Service Team'),
        role: ar ? 'مجموعة متابعة' : translateText('Follow-up Group'),
        isTeamGroup: true,
      },
      {
        id: 'team_support',
        name: ar ? 'فريق الدعم' : translateText('Support Team'),
        role: ar ? 'مجموعة متابعة' : translateText('Follow-up Group'),
        isTeamGroup: true,
      },
    ],
    [ar],
  );

  const scopedAssignees = useMemo(() => {
    const wsSet = new Set(threads.map(th => th.workspaceId));
    const matchingMembers = assignees.filter(a => !a.workspaceId || wsSet.has(a.workspaceId));
    const seen = new Set<string>();
    const combined: AdminAssigneeOption[] = [];
    for (const item of [...defaultTeams, ...matchingMembers]) {
      const key = item.name.trim().toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(item);
    }
    return combined;
  }, [assignees, defaultTeams, threads]);

  const [selectedId, setSelectedId] = useState<string>('');
  const [customName, setCustomName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const currentAssignee = threads.length === 1 ? threads[0].assigneeName : '';
    const match = scopedAssignees.find(
      a => a.name.toLowerCase() === currentAssignee.toLowerCase(),
    );
    setSelectedId(match?.id || scopedAssignees[0]?.id || 'team_sales');
    setCustomName('');
  }, [open, threads, scopedAssignees]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, saving, onClose]);

  if (!open || threads.length === 0) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = scopedAssignees.find(a => a.id === selectedId);
    const finalName = customName.trim() || chosen?.name || '';
    if (!finalName) return;

    setSaving(true);
    try {
      await assignAdminConversations({
        threads,
        assignee: customName.trim()
          ? { id: `custom_${Date.now()}`, name: customName.trim(), role: 'Support' }
          : {
              id: chosen?.id || 'team_sales',
              name: finalName,
              role: chosen?.role || 'Support',
              email: chosen?.email,
            },
        adminUid,
        adminName,
      });
      showToast.success(
        threads.length === 1
          ? t(`Assigned to ${finalName}.`, `تم تعيين المحادثة إلى "${finalName}".`)
          : t(
              `Assigned ${threads.length} conversations to ${finalName}.`,
              `تم تعيين ${threads.length} محادثات للمتابعة إلى "${finalName}".`,
            ),
      );
      onAssigned?.();
      onClose();
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="adm-conv-modal-scrim"
      dir={ar ? 'rtl' : 'ltr'}
      onMouseDown={e => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        className="adm-conv-modal adm-conv-assign-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('Assign for Follow-up', 'تعيين للمتابعة')}
      >
        <header className="adm-conv-modal-head">
          <div className="adm-conv-modal-title-group">
            <span className="adm-conv-modal-icon">
              <UserPlus size={18} />
            </span>
            <div>
              <h2>{t('Assign for Follow-up', 'تعيين المحادثة للمتابعة')}</h2>
              <p>
                {threads.length === 1
                  ? `${threads[0].customerName} · ${threads[0].workspaceName}`
                  : t(
                      `${threads.length} selected conversations`,
                      `تم تحديد ${threads.length} محادثات للتوجيه`,
                    )}
              </p>
            </div>
          </div>
          <button type="button" className="adm-conv-icon-btn" aria-label={t('Close', 'إغلاق')} onClick={onClose}>
            <X size={17} />
          </button>
        </header>

        <form onSubmit={handleConfirm} className="adm-conv-modal-body">
          <div className="adm-conv-assignee-list" role="radiogroup" aria-label={t('Choose assignee', 'اختر مسؤول المتابعة')}>
            {scopedAssignees.map(opt => {
              const active = !customName.trim() && selectedId === opt.id;
              return (
                <button
                  key={`${opt.workspaceId || 'global'}_${opt.id}_${opt.name}`}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`adm-conv-assignee-option${active ? ' is-selected' : ''}`}
                  onClick={() => {
                    setSelectedId(opt.id);
                    setCustomName('');
                  }}
                >
                  <span className="adm-conv-assignee-avatar">
                    <Users size={15} />
                  </span>
                  <span className="adm-conv-assignee-copy">
                    <strong dir="auto">{opt.name}</strong>
                    <small>{opt.role}</small>
                  </span>
                  {active && <Check size={15} className="adm-conv-assignee-check" />}
                </button>
              );
            })}
          </div>

          <div className="adm-conv-field">
            <label htmlFor="adm-custom-assignee">
              {t('Or enter custom team / specialist name', 'أو أدخل اسم فريق / موظف مخصص')}
            </label>
            <input
              id="adm-custom-assignee"
              type="text"
              value={customName}
              onChange={e => setCustomName(e.target.value)}
              placeholder={t('e.g. Enterprise Onboarding Desk', 'مثال: فريق متابعة كبار العملاء')}
            />
          </div>

          <footer className="adm-conv-modal-foot">
            <button type="button" className="adm-conv-btn-secondary" disabled={saving} onClick={onClose}>
              {t('Cancel', 'إلغاء')}
            </button>
            <button type="submit" className="adm-conv-btn-primary" disabled={saving}>
              <UserPlus size={14} />
              {saving ? t('Assigning...', 'جاري التعيين...') : t('Confirm Assignment', 'تأكيد التعيين')}
            </button>
          </footer>
        </form>
      </div>
    </div>,
    document.body,
  );
};
