import React from 'react';
import { motion } from 'framer-motion';
import {
  Bot,
  Check,
  Home,
  Layers,
  Settings,
  Sparkles,
} from 'lucide-react';
import { uiDirection, useUILanguage, translateText } from '../../i18n/display';
import './follow-up-overview.css';

export type FollowUpMainTab = 'Overview' | 'AI Assistants' | 'Knowledge' | 'Settings';

export type TopBarChannelItem = {
  id: 'instagram' | 'whatsapp' | 'messenger' | 'website';
  name: string;
  enabled: boolean;
  linked: boolean;
  conversations: number;
};

type Props = {
  channels: TopBarChannelItem[];
  masterEnabled: boolean;
  busy?: boolean;
  activeTab: FollowUpMainTab;
  onSelectTab: (tab: FollowUpMainTab) => void;
  onPreloadTab?: (tab: FollowUpMainTab) => void;
  onToggleChannel: (channelId: TopBarChannelItem['id'], next: boolean) => void;
  onOpenChannelSettings: (channelId: TopBarChannelItem['id']) => void;
  onToggleMaster: (next: boolean) => void;
};

const InstagramMark = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="white" strokeWidth="1.9" />
    <circle cx="12" cy="12" r="4" fill="none" stroke="white" strokeWidth="1.9" />
    <circle cx="17.4" cy="6.8" r="1.2" fill="white" />
  </svg>
);

const WhatsAppMark = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="none"
      stroke="white"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M20 11.7a8 8 0 0 1-11.8 7L4 20l1.3-4A8 8 0 1 1 20 11.7Z"
    />
    <path
      fill="white"
      d="M16.6 14.1c-.23-.12-1.36-.67-1.57-.75-.21-.08-.36-.12-.52.12-.15.23-.6.75-.74.9-.13.15-.27.17-.5.06-.23-.12-.97-.36-1.85-1.13-.68-.61-1.14-1.36-1.28-1.59-.13-.23-.01-.36.1-.48.1-.1.23-.27.35-.41.12-.13.15-.23.23-.38.08-.15.04-.29-.02-.41-.06-.12-.52-1.26-.72-1.72-.19-.45-.38-.39-.52-.4h-.44c-.15 0-.4.06-.62.29-.21.23-.81.79-.81 1.93s.84 2.24.95 2.4c.12.15 1.65 2.51 3.99 3.51.56.24.99.39 1.33.5.56.18 1.06.15 1.46.09.45-.07 1.37-.56 1.56-1.1.2-.54.2-1 .14-1.1-.06-.09-.21-.15-.44-.27Z"
    />
  </svg>
);

const MessengerMark = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="white"
      d="M12 3.2c-5.12 0-9.2 3.77-9.2 8.68 0 2.6 1.2 4.91 3.14 6.49.16.13.25.31.26.51l.06 1.67c.02.52.56.87 1.04.66l1.87-.83c.16-.07.33-.08.5-.04.74.21 1.52.32 2.33.32 5.12 0 9.2-3.77 9.2-8.68S17.12 3.2 12 3.2Zm4.52 6.54-2.7 4.29a1.3 1.3 0 0 1-1.98.35l-1.94-1.42a.65.65 0 0 0-.78 0l-2.88 2.18c-.38.29-.89-.17-.63-.57l2.7-4.29a1.3 1.3 0 0 1 1.98-.35l1.94 1.42c.24.18.55.18.78 0l2.88-2.18c.38-.29.89.17.63.57Z"
    />
  </svg>
);

const WebsiteMark = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="9" fill="none" stroke="white" strokeWidth="1.7" />
    <path
      d="M3.5 12h17M12 3c2.2 2.4 3.3 5.4 3.3 9s-1.1 6.6-3.3 9c-2.2-2.4-3.3-5.4-3.3-9S9.8 5.4 12 3Z"
      fill="none"
      stroke="white"
      strokeWidth="1.5"
    />
  </svg>
);

const CHANNEL_ICON: Record<TopBarChannelItem['id'], React.ReactNode> = {
  instagram: <InstagramMark />,
  whatsapp: <WhatsAppMark />,
  messenger: <MessengerMark />,
  website: <WebsiteMark />,
};

const CHANNEL_CLASS: Record<TopBarChannelItem['id'], string> = {
  instagram: 'is-instagram',
  whatsapp: 'is-whatsapp',
  messenger: 'is-messenger',
  website: 'is-webchat',
};

export const FollowUpTopBar: React.FC<Props> = React.memo(({
  channels,
  masterEnabled,
  busy = false,
  activeTab,
  onSelectTab,
  onPreloadTab,
  onToggleChannel,
  onOpenChannelSettings,
  onToggleMaster,
}) => {
  const lang = useUILanguage();
  const isAr = lang.startsWith('ar');
  const dir = uiDirection();
  const t = React.useCallback((en: string, ar: string) => (isAr ? ar : translateText(en)), [isAr, lang]);

  const tabItems: Array<{ key: FollowUpMainTab; label: string; icon: React.ElementType }> = [
    { key: 'Overview', label: t('Overview', 'نظرة عامة'), icon: Home },
    { key: 'AI Assistants', label: t('AI Employee', 'الموظف الذكي'), icon: Bot },
    { key: 'Knowledge', label: t('Knowledge & Training', 'المعرفة والتدريب'), icon: Layers },
    { key: 'Settings', label: t('Settings', 'الإعدادات'), icon: Settings },
  ];

  return (
    <div dir={dir} className="fu-topbar-group flex flex-none flex-col gap-2.5 w-full min-w-0">
      <header className="fu-header">
        <div className="fu-title-row">
          <span className="fu-title-icon" aria-hidden="true">
            <Sparkles size={24} strokeWidth={2.2} />
          </span>
          <h1>{t('AI Follow-Up', 'المتابعة الذكية AI')}</h1>
        </div>
        <p>
          {t(
            'Your AI team member that talks to leads, answers questions, and turns conversations into customers.',
            'مساعدك الذكي الذي يرد على العملاء المحتملين، يجيب عن أسئلتهم، ويحول المحادثات إلى عملاء فعليين.',
          )}
        </p>
      </header>

      <div className="fu-controls-grid" role="region" aria-label={t('Connected channels and master control', 'القنوات المتصلة والتحكم الرئيسي')}>
        {channels.map(ch => {
          const isConnected = masterEnabled && ch.enabled && ch.linked;
          const statusClass = isConnected ? '' : !ch.linked ? 'is-unlinked' : 'is-paused';
          const statusLabel = isConnected
            ? t('Connected', 'متصل')
            : !ch.linked
              ? t('Not linked', 'غير مربوط')
              : t('Paused', 'متوقف');

          const displayName =
            ch.id === 'website'
              ? t('Website Chat', 'شات الموقع')
              : ch.id === 'whatsapp'
                ? t('WhatsApp', 'واتساب')
                : ch.id === 'instagram'
                  ? t('Instagram', 'إنستجرام')
                  : t('Messenger', 'ماسنجر');

          return (
            <article
              key={ch.id}
              className={`fu-channel-card ${ch.enabled ? '' : 'is-off'}`}
              onClick={() => onOpenChannelSettings(ch.id)}
              role="button"
              tabIndex={0}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenChannelSettings(ch.id);
                }
              }}
              aria-label={`${displayName} — ${t('open channel settings', 'فتح إعدادات القناة')}`}
            >
              <span className={`fu-channel-icon ${CHANNEL_CLASS[ch.id]}`} aria-hidden="true">
                {CHANNEL_ICON[ch.id]}
              </span>
              <div className="fu-channel-body">
                <div className="fu-channel-head">
                  <b className="fu-channel-name">{displayName}</b>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={ch.enabled}
                    aria-label={`${ch.enabled ? t('Pause', 'إيقاف') : t('Enable', 'تفعيل')} ${displayName}`}
                    disabled={busy}
                    className={`fu-switch ${ch.enabled ? 'is-on' : ''}`}
                    onClick={e => {
                      e.stopPropagation();
                      onToggleChannel(ch.id, !ch.enabled);
                    }}
                  >
                    <span className="fu-switch-thumb" />
                  </button>
                </div>
                <span className={`fu-channel-pill ${statusClass}`}>
                  {isConnected ? (
                    <Check size={11} strokeWidth={3} aria-hidden="true" />
                  ) : (
                    <span className="fu-channel-pill-dot" aria-hidden="true" />
                  )}
                  <span>{statusLabel}</span>
                </span>
              </div>
            </article>
          );
        })}

        <div className={`fu-master-card ${masterEnabled ? 'is-on' : ''}`}>
          <div className="fu-master-copy">
            <b>{t('Follow-Up', 'المتابعة التلقائية')}</b>
            <span>{t('Turn all channels on or off', 'تشغيل أو إيقاف جميع القنوات')}</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={masterEnabled}
            aria-label={masterEnabled ? t('Turn off Follow-Up on all channels', 'إيقاف المتابعة على جميع القنوات') : t('Turn on Follow-Up on all channels', 'تفعيل المتابعة على جميع القنوات')}
            disabled={busy}
            className={`fu-switch is-lg ${masterEnabled ? 'is-on' : ''}`}
            onClick={() => onToggleMaster(!masterEnabled)}
          >
            <span className="fu-switch-thumb" />
          </button>
        </div>
      </div>

      <nav className="fu-tabs-bar" aria-label={t('AI Follow-Up sections', 'أقسام المتابعة الذكية')}>
        {tabItems.map(item => {
          const Icon = item.icon;
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              className={`fu-tab-btn ${active ? 'is-active' : ''}`}
              onClick={() => onSelectTab(item.key)}
              onMouseEnter={() => onPreloadTab?.(item.key)}
              onFocus={() => onPreloadTab?.(item.key)}
            >
              <Icon size={16} strokeWidth={active ? 2.3 : 1.9} />
              <span>{item.label}</span>
              {active && (
                <motion.span
                  layoutId="fuActiveTabIndicator"
                  className="fu-tab-indicator"
                  transition={{ type: 'spring', bounce: 0.2, duration: 0.45 }}
                />
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
});
