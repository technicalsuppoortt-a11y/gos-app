import { Bot } from 'lucide-react';
import { useUnifiedAIStatus } from '../../backend/aiStatusStore';
import { useUILanguage } from '../../i18n/display';
import './ai-status-badge.css';

function resolveLocalizedAiPillCopy(lang: string, isActive: boolean) {
  const clean = (lang || 'en').toLowerCase();
  if (clean.startsWith('ar')) {
    const stateText = isActive ? 'فعال' : 'غير فعال';
    return {
      ai: 'الذكاء الاصطناعي',
      state: stateText,
      aria: `حالة الذكاء الاصطناعي: ${stateText}`,
    };
  }
  if (clean.startsWith('nl')) {
    const stateText = isActive ? 'Actief' : 'Inactief';
    return {
      ai: 'AI',
      state: stateText,
      aria: `AI-status: ${stateText}`,
    };
  }
  if (clean.startsWith('de')) {
    const stateText = isActive ? 'Aktiv' : 'Inaktiv';
    return {
      ai: 'KI',
      state: stateText,
      aria: `KI-Status: ${stateText}`,
    };
  }
  const stateText = isActive ? 'Active' : 'Inactive';
  return {
    ai: 'AI',
    state: stateText,
    aria: `AI Status: ${stateText}`,
  };
}

export function AIStatusBadge() {
  const uiLang = useUILanguage();
  const status = useUnifiedAIStatus();

  const isActive =
    status === 'Active' ||
    status === 'Ready' ||
    status === 'Syncing' ||
    status === 'Checking';
  const visualState = isActive ? 'active' : 'inactive';
  const copy = resolveLocalizedAiPillCopy(uiLang, isActive);

  return (
    <span
      className="topbar-ai-status"
      data-status={visualState}
      role="status"
      aria-live="polite"
      aria-label={copy.aria}
      title={copy.aria}
    >
      <Bot size={15} aria-hidden="true" />
      <i aria-hidden="true" />
      <span>
        {copy.ai} · {copy.state}
      </span>
    </span>
  );
}
