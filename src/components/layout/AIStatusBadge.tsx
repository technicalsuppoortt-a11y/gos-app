import { Bot } from 'lucide-react';
import { useUnifiedAIStatus, type UnifiedAIStatus } from '../../backend/aiStatusStore';
import { translateText as t, useUILanguage } from '../../i18n/display';
import './ai-status-badge.css';

const AR_STATUS_LABELS: Record<UnifiedAIStatus, string> = {
  Checking: 'جاري التحقق',
  Active: 'نشط',
  Ready: 'جاهز',
  Syncing: 'جاري المزامنة',
  Disabled: 'معطّل',
  Error: 'خطأ',
};

export function AIStatusBadge() {
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const status = useUnifiedAIStatus();

  const localizedAi = ar ? 'الذكاء الاصطناعي' : t('AI');
  const localizedStatus = ar ? AR_STATUS_LABELS[status] : t(status);
  const label = ar
    ? `حالة الذكاء الاصطناعي: ${localizedStatus}`
    : `${t('AI Status')}: ${localizedStatus}`;

  return (
    <span
      className="topbar-ai-status"
      data-status={status.toLowerCase()}
      role="status"
      aria-live="polite"
      aria-label={label}
      title={label}
    >
      <Bot size={15} aria-hidden="true" />
      <i aria-hidden="true" />
      <span>
        {localizedAi} · {localizedStatus}
      </span>
    </span>
  );
}
