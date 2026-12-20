import React from 'react';
import {
  Ban,
  CalendarClock,
  Check,
  Clock,
  Layers,
  Lightbulb,
  Loader2,
  MessageSquare,
  Plus,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  Timer,
  Trash2,
  UserCheck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  gosApi,
  type FollowUpApprovalAction,
  type FollowUpAssistantSettings,
  type FollowUpForbiddenAction,
  type FollowUpResponseDelay,
  type FollowUpResponseLength,
  type FollowUpWeekday,
  type GosAssistant,
} from '../../backend/gosApi';
import { translateText, uiDirection, useUILanguage } from '../../i18n/display';
import { showToast } from '../../utils/toast';
import './follow-up-overview.css';

export type SettingsTeamMember = {
  id: string;
  name: string;
  email?: string;
  role?: string;
};

type SectionKey =
  | 'general'
  | 'availability'
  | 'human_handoff'
  | 'permissions'
  | 'messaging_safety';

type Props = {
  assistant: GosAssistant;
  saving: boolean;
  channelsConnected: Record<'instagram' | 'whatsapp' | 'messenger' | 'webchat', boolean>;
  teamMembers: SettingsTeamMember[];
  onUpdateAssistant: (patch: Partial<GosAssistant>) => Promise<boolean>;
  onAssistantReplaced: () => void;
};

const CHANNEL_KEYS = ['instagram', 'whatsapp', 'messenger', 'webchat'] as const;
type ChannelKey = (typeof CHANNEL_KEYS)[number];

const DEFAULT_SETTINGS: FollowUpAssistantSettings = {
  general: {
    language: 'Auto-detect Arabic / English',
    response_style: 'Friendly & Professional',
    response_length: 'balanced',
    first_response_delay: '5s',
    follow_up_attempts: 3,
    smart_timing: true,
    use_past_context: true,
    learn_from_conversations: true,
  },
  availability: {
    mode: '24_7',
    timezone: 'Africa/Cairo',
    working_days: ['sun', 'mon', 'tue', 'wed', 'thu'],
    start_time: '09:00',
    end_time: '18:00',
    holidays: [],
    away_message_enabled: true,
    away_message:
      'Thanks for reaching out! Our team is currently outside working hours. We will get back to you as soon as we return.',
  },
  human_handoff: {
    on_customer_request: true,
    on_unknown_question: true,
    on_complaint_or_sensitive: true,
    assignee_type: 'team',
    assignee_id: '',
    assignee_name: 'Support Team',
    assignee_email: '',
    handoff_message:
      "I've transferred your conversation to our specialist team. Someone will reply shortly.",
  },
  permissions: {
    access_crm_data: true,
    upsert_customers: true,
    qualify_and_update_stage: true,
    manage_appointments: true,
    show_products_and_links: true,
    approval_required_actions: ['offer_discount', 'process_refund', 'cancel_appointment'],
  },
  messaging_safety: {
    channels: {
      instagram: { auto_reply: true, max_follow_ups: 3, include_buttons: true },
      whatsapp: { auto_reply: true, max_follow_ups: 3, include_buttons: true },
      messenger: { auto_reply: true, max_follow_ups: 3, include_buttons: true },
      webchat: { auto_reply: true, max_follow_ups: 3, include_buttons: true },
    },
    respect_meta_windows: true,
    use_approved_wa_templates: true,
    respect_opt_out: true,
    prevent_price_hallucination: true,
    forbidden_actions: [
      'no_unauthorized_discounts',
      'no_guaranteed_delivery_dates',
      'no_legal_or_medical_advice',
      'no_competitor_criticism',
    ],
    custom_restrictions: '',
  },
};

function mergeSettingsDefaults(
  raw: Partial<FollowUpAssistantSettings> | undefined,
  assistant: GosAssistant,
): FollowUpAssistantSettings {
  const g = raw?.general;
  const a = raw?.availability;
  const h = raw?.human_handoff;
  const p = raw?.permissions;
  const m = raw?.messaging_safety;

  return {
    general: {
      language: g?.language || assistant.language || DEFAULT_SETTINGS.general.language,
      response_style: g?.response_style || assistant.tone || DEFAULT_SETTINGS.general.response_style,
      response_length: g?.response_length || DEFAULT_SETTINGS.general.response_length,
      first_response_delay: g?.first_response_delay || DEFAULT_SETTINGS.general.first_response_delay,
      follow_up_attempts:
        typeof g?.follow_up_attempts === 'number'
          ? g.follow_up_attempts
          : DEFAULT_SETTINGS.general.follow_up_attempts,
      smart_timing: typeof g?.smart_timing === 'boolean' ? g.smart_timing : DEFAULT_SETTINGS.general.smart_timing,
      use_past_context:
        typeof g?.use_past_context === 'boolean' ? g.use_past_context : DEFAULT_SETTINGS.general.use_past_context,
      learn_from_conversations:
        typeof g?.learn_from_conversations === 'boolean'
          ? g.learn_from_conversations
          : DEFAULT_SETTINGS.general.learn_from_conversations,
    },
    availability: {
      mode: a?.mode === 'custom' ? 'custom' : '24_7',
      timezone: a?.timezone || DEFAULT_SETTINGS.availability.timezone,
      working_days: Array.isArray(a?.working_days)
        ? a.working_days
        : DEFAULT_SETTINGS.availability.working_days,
      start_time: a?.start_time || DEFAULT_SETTINGS.availability.start_time,
      end_time: a?.end_time || DEFAULT_SETTINGS.availability.end_time,
      holidays: Array.isArray(a?.holidays) ? a.holidays : [],
      away_message_enabled:
        typeof a?.away_message_enabled === 'boolean'
          ? a.away_message_enabled
          : DEFAULT_SETTINGS.availability.away_message_enabled,
      away_message:
        typeof a?.away_message === 'string' ? a.away_message : DEFAULT_SETTINGS.availability.away_message,
    },
    human_handoff: {
      on_customer_request:
        typeof h?.on_customer_request === 'boolean'
          ? h.on_customer_request
          : DEFAULT_SETTINGS.human_handoff.on_customer_request,
      on_unknown_question:
        typeof h?.on_unknown_question === 'boolean'
          ? h.on_unknown_question
          : DEFAULT_SETTINGS.human_handoff.on_unknown_question,
      on_complaint_or_sensitive:
        typeof h?.on_complaint_or_sensitive === 'boolean'
          ? h.on_complaint_or_sensitive
          : DEFAULT_SETTINGS.human_handoff.on_complaint_or_sensitive,
      assignee_type: h?.assignee_type === 'member' ? 'member' : 'team',
      assignee_id: typeof h?.assignee_id === 'string' ? h.assignee_id : '',
      assignee_name:
        typeof h?.assignee_name === 'string' && h.assignee_name.trim()
          ? h.assignee_name
          : DEFAULT_SETTINGS.human_handoff.assignee_name,
      assignee_email: typeof h?.assignee_email === 'string' ? h.assignee_email : '',
      handoff_message:
        typeof h?.handoff_message === 'string'
          ? h.handoff_message
          : DEFAULT_SETTINGS.human_handoff.handoff_message,
    },
    permissions: {
      access_crm_data:
        typeof p?.access_crm_data === 'boolean'
          ? p.access_crm_data
          : DEFAULT_SETTINGS.permissions.access_crm_data,
      upsert_customers:
        typeof p?.upsert_customers === 'boolean'
          ? p.upsert_customers
          : DEFAULT_SETTINGS.permissions.upsert_customers,
      qualify_and_update_stage:
        typeof p?.qualify_and_update_stage === 'boolean'
          ? p.qualify_and_update_stage
          : DEFAULT_SETTINGS.permissions.qualify_and_update_stage,
      manage_appointments:
        typeof p?.manage_appointments === 'boolean'
          ? p.manage_appointments
          : DEFAULT_SETTINGS.permissions.manage_appointments,
      show_products_and_links:
        typeof p?.show_products_and_links === 'boolean'
          ? p.show_products_and_links
          : DEFAULT_SETTINGS.permissions.show_products_and_links,
      approval_required_actions: Array.isArray(p?.approval_required_actions)
        ? p.approval_required_actions
        : DEFAULT_SETTINGS.permissions.approval_required_actions,
    },
    messaging_safety: {
      channels: {
        instagram: {
          ...DEFAULT_SETTINGS.messaging_safety.channels.instagram,
          ...(m?.channels?.instagram ?? {}),
        },
        whatsapp: {
          ...DEFAULT_SETTINGS.messaging_safety.channels.whatsapp,
          ...(m?.channels?.whatsapp ?? {}),
        },
        messenger: {
          ...DEFAULT_SETTINGS.messaging_safety.channels.messenger,
          ...(m?.channels?.messenger ?? {}),
        },
        webchat: {
          ...DEFAULT_SETTINGS.messaging_safety.channels.webchat,
          ...(m?.channels?.webchat ?? {}),
        },
      },
      respect_meta_windows:
        typeof m?.respect_meta_windows === 'boolean'
          ? m.respect_meta_windows
          : DEFAULT_SETTINGS.messaging_safety.respect_meta_windows,
      use_approved_wa_templates:
        typeof m?.use_approved_wa_templates === 'boolean'
          ? m.use_approved_wa_templates
          : DEFAULT_SETTINGS.messaging_safety.use_approved_wa_templates,
      respect_opt_out:
        typeof m?.respect_opt_out === 'boolean'
          ? m.respect_opt_out
          : DEFAULT_SETTINGS.messaging_safety.respect_opt_out,
      prevent_price_hallucination:
        typeof m?.prevent_price_hallucination === 'boolean'
          ? m.prevent_price_hallucination
          : DEFAULT_SETTINGS.messaging_safety.prevent_price_hallucination,
      forbidden_actions: Array.isArray(m?.forbidden_actions)
        ? m.forbidden_actions
        : DEFAULT_SETTINGS.messaging_safety.forbidden_actions,
      custom_restrictions:
        typeof m?.custom_restrictions === 'string' ? m.custom_restrictions : '',
    },
  };
}

const TIMEZONES = [
  'Africa/Cairo',
  'Asia/Riyadh',
  'Asia/Dubai',
  'Asia/Kuwait',
  'Asia/Amman',
  'Asia/Qatar',
  'Europe/London',
  'Europe/Amsterdam',
  'Europe/Berlin',
  'America/New_York',
  'America/Los_Angeles',
  'UTC',
];

const WEEKDAYS: Array<{ key: FollowUpWeekday; en: string; ar: string }> = [
  { key: 'sun', en: 'Sun', ar: 'الأحد' },
  { key: 'mon', en: 'Mon', ar: 'الاثنين' },
  { key: 'tue', en: 'Tue', ar: 'الثلاثاء' },
  { key: 'wed', en: 'Wed', ar: 'الأربعاء' },
  { key: 'thu', en: 'Thu', ar: 'الخميس' },
  { key: 'fri', en: 'Fri', ar: 'الجمعة' },
  { key: 'sat', en: 'Sat', ar: 'السبت' },
];

const TEAM_PRESETS = [
  { value: 'Support Team', en: 'Support Team', ar: 'فريق الدعم' },
  { value: 'Sales Team', en: 'Sales Team', ar: 'فريق المبيعات' },
  { value: 'Customer Success', en: 'Customer Success', ar: 'نجاح العملاء' },
  { value: 'Operations Team', en: 'Operations Team', ar: 'فريق العمليات' },
];

const APPROVAL_OPTIONS: Array<{ key: FollowUpApprovalAction; en: string; ar: string; descEn: string; descAr: string }> = [
  {
    key: 'offer_discount',
    en: 'Offer Discounts',
    ar: 'تقديم خصومات',
    descEn: 'Custom promo codes or percentage discounts',
    descAr: 'أكواد الخصم أو نسب التخفيض الخاصة',
  },
  {
    key: 'process_refund',
    en: 'Process Refunds',
    ar: 'استرداد المدفوعات',
    descEn: 'Approve or promise returns and refunds',
    descAr: 'الموافقة على الاسترجاع أو الوعد به',
  },
  {
    key: 'cancel_appointment',
    en: 'Cancel Appointments',
    ar: 'إلغاء المواعيد',
    descEn: 'Cancel already confirmed calendar bookings',
    descAr: 'إلغاء الحجوزات المؤكدة على التقويم',
  },
  {
    key: 'send_payment_link',
    en: 'Send Payment Links',
    ar: 'إرسال روابط الدفع',
    descEn: 'Share direct checkout or invoice URLs',
    descAr: 'مشاركة روابط الدفع أو الفواتير مباشرة',
  },
  {
    key: 'mark_deal_won_lost',
    en: 'Mark Deal Won / Lost',
    ar: 'إغلاق الصفقة (فوز / خسارة)',
    descEn: 'Finalize CRM deal status permanently',
    descAr: 'تغيير حالة الصفقة نهائياً في الـCRM',
  },
  {
    key: 'update_customer_price',
    en: 'Update Quoted Price',
    ar: 'تعديل السعر المعروض',
    descEn: 'Override catalog or package pricing',
    descAr: 'تعديل الأسعار المعتمدة في الكتالوج',
  },
];

const FORBIDDEN_OPTIONS: Array<{ key: FollowUpForbiddenAction; en: string; ar: string }> = [
  { key: 'no_unauthorized_discounts', en: 'No unauthorized discounts', ar: 'منع تقديم خصومات غير مصرح بها' },
  { key: 'no_guaranteed_delivery_dates', en: 'No unconfirmed delivery dates', ar: 'منع ضمان مواعيد تسليم غير مؤكدة' },
  { key: 'no_legal_or_medical_advice', en: 'No legal or medical advice', ar: 'منع تقديم استشارات قانونية أو طبية' },
  { key: 'no_competitor_criticism', en: 'No criticizing competitors', ar: 'منع انتقاد المنافسين' },
  { key: 'no_unverified_refunds', en: 'No unverified refund promises', ar: 'منع الوعد باسترداد مالي غير مؤكد' },
  { key: 'no_sharing_internal_data', en: 'No sharing internal data', ar: 'منع مشاركة البيانات الداخلية' },
];

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}> = ({ checked, onChange, label, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    className={`fu-switch ${checked ? 'is-on' : ''}`}
    onClick={() => onChange(!checked)}
  >
    <span className="fu-switch-thumb" />
  </button>
);

export const FollowUpSettingsTab: React.FC<Props> = ({
  assistant,
  saving,
  channelsConnected,
  teamMembers,
  onUpdateAssistant,
  onAssistantReplaced,
}) => {
  const lang = useUILanguage();
  const isAr = lang.startsWith('ar');
  const dir = uiDirection();
  const t = React.useCallback((en: string, ar: string) => (isAr ? ar : translateText(en)), [isAr, lang]);

  const rawName = (assistant.name || '').trim();
  const employeeName = !rawName || rawName === 'GOS Assistant' ? 'Upklick' : rawName;

  const baseline = React.useMemo(
    () => mergeSettingsDefaults(assistant.settings, assistant),
    [assistant],
  );
  const [section, setSection] = React.useState<SectionKey>('general');
  const [draft, setDraft] = React.useState<FollowUpAssistantSettings>(baseline);
  const [resetConfirm, setResetConfirm] = React.useState(false);
  const [resetting, setResetting] = React.useState(false);
  const [localSaving, setLocalSaving] = React.useState(false);
  const [holidayDate, setHolidayDate] = React.useState('');
  const [holidayLabel, setHolidayLabel] = React.useState('');

  // Keep draft synchronized when server returns updated settings.
  const baselineJson = React.useMemo(() => JSON.stringify(baseline), [baseline]);
  React.useEffect(() => {
    setDraft(baseline);
  }, [baselineJson]);

  const isDirty = React.useMemo(
    () => JSON.stringify(draft) !== baselineJson,
    [draft, baselineJson],
  );

  const busy = saving || localSaving || resetting;

  const handleSave = async () => {
    setLocalSaving(true);
    try {
      const ok = await onUpdateAssistant({
        settings: draft,
        language: draft.general.language,
        tone: draft.general.response_style,
        working_hours:
          draft.availability.mode === '24_7'
            ? '24/7'
            : `${draft.availability.start_time} – ${draft.availability.end_time}`,
      });
      if (ok) {
        showToast.success(t('Settings saved successfully.', 'تم حفظ الإعدادات بنجاح.'));
      }
    } finally {
      setLocalSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    try {
      const result = await gosApi.resetAssistantSettings();
      const next = mergeSettingsDefaults(result.assistant?.settings, result.assistant ?? assistant);
      setDraft(next);
      setResetConfirm(false);
      onAssistantReplaced();
      showToast.success(t('Settings reset to default.', 'تم إعادة الإعدادات للوضع الافتراضي.'));
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : t('Could not reset settings.', 'تعذّر إعادة ضبط الإعدادات.'));
    } finally {
      setResetting(false);
    }
  };

  const toggleWeekday = (day: FollowUpWeekday) => {
    setDraft(prev => {
      const exists = prev.availability.working_days.includes(day);
      const nextDays = exists
        ? prev.availability.working_days.filter(d => d !== day)
        : [...prev.availability.working_days, day];
      return {
        ...prev,
        availability: { ...prev.availability, working_days: nextDays },
      };
    });
  };

  const addHoliday = () => {
    const cleanDate = holidayDate.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      showToast.error(t('Choose a valid holiday date.', 'اختر تاريخ إجازة صحيحاً.'));
      return;
    }
    if (draft.availability.holidays.some(h => h.date === cleanDate)) {
      showToast.error(t('This date is already added.', 'هذا التاريخ مضاف بالفعل.'));
      return;
    }
    const cleanLabel = holidayLabel.trim() || t('Holiday', 'إجازة رسمية');
    setDraft(prev => ({
      ...prev,
      availability: {
        ...prev.availability,
        holidays: [
          ...prev.availability.holidays,
          { id: `hol-${Date.now()}`, date: cleanDate, label: cleanLabel },
        ].sort((a, b) => a.date.localeCompare(b.date)),
      },
    }));
    setHolidayDate('');
    setHolidayLabel('');
  };

  const removeHoliday = (id: string) => {
    setDraft(prev => ({
      ...prev,
      availability: {
        ...prev.availability,
        holidays: prev.availability.holidays.filter(h => h.id !== id),
      },
    }));
  };

  const toggleApprovalAction = (key: FollowUpApprovalAction) => {
    setDraft(prev => {
      const exists = prev.permissions.approval_required_actions.includes(key);
      const next = exists
        ? prev.permissions.approval_required_actions.filter(item => item !== key)
        : [...prev.permissions.approval_required_actions, key];
      return {
        ...prev,
        permissions: { ...prev.permissions, approval_required_actions: next },
      };
    });
  };

  const toggleForbiddenAction = (key: FollowUpForbiddenAction) => {
    setDraft(prev => {
      const exists = prev.messaging_safety.forbidden_actions.includes(key);
      const next = exists
        ? prev.messaging_safety.forbidden_actions.filter(item => item !== key)
        : [...prev.messaging_safety.forbidden_actions, key];
      return {
        ...prev,
        messaging_safety: { ...prev.messaging_safety, forbidden_actions: next },
      };
    });
  };

  const updateChannelRule = <K extends keyof FollowUpAssistantSettings['messaging_safety']['channels']['whatsapp']>(
    ch: ChannelKey,
    field: K,
    value: FollowUpAssistantSettings['messaging_safety']['channels']['whatsapp'][K],
  ) => {
    setDraft(prev => ({
      ...prev,
      messaging_safety: {
        ...prev.messaging_safety,
        channels: {
          ...prev.messaging_safety.channels,
          [ch]: { ...prev.messaging_safety.channels[ch], [field]: value },
        },
      },
    }));
  };

  const navItems: Array<{
    key: SectionKey;
    label: string;
    title: string;
    subtitle: string;
    icon: React.ElementType;
  }> = [
    {
      key: 'general',
      label: t('General', 'عام'),
      title: t('General Settings', 'الإعدادات العامة'),
      subtitle: t(
        `Set the core behavior and style of ${employeeName} across all channels.`,
        `تحكم في السلوك الأساسي وأسلوب ردود ${employeeName} عبر جميع القنوات.`,
      ),
      icon: Settings,
    },
    {
      key: 'availability',
      label: t('Availability', 'أوقات العمل'),
      title: t('Availability & Hours', 'أوقات العمل والتوافر'),
      subtitle: t(
        `Configure when ${employeeName} replies automatically and what to send after hours.`,
        `حدد أوقات عمل ${employeeName} وأيام الإجازات ورسالة خارج أوقات العمل.`,
      ),
      icon: CalendarClock,
    },
    {
      key: 'human_handoff',
      label: t('Human Handoff', 'التحويل لموظف بشري'),
      title: t('Human Handoff Rules', 'قواعد التحويل لموظف بشري'),
      subtitle: t(
        'Decide when conversations escalate to your team and who receives them.',
        'حدد متى تُحوّل المحادثة إلى فريقك البشري ومن المسؤول عن استلامها.',
      ),
      icon: Users,
    },
    {
      key: 'permissions',
      label: t('Permissions & Actions', 'الصلاحيات والإجراءات'),
      title: t('Permissions & Actions', 'الصلاحيات والإجراءات'),
      subtitle: t(
        `Control what ${employeeName} can access, update, and what needs human approval.`,
        `تحكم في صلاحيات ${employeeName} مع الـCRM والحجوزات والإجراءات التي تحتاج موافقة بشرية.`,
      ),
      icon: Zap,
    },
    {
      key: 'messaging_safety',
      label: t('Messaging & Safety', 'الرسائل والأمان'),
      title: t('Messaging & Safety', 'الرسائل والأمان'),
      subtitle: t(
        'Manage per-channel rules, Meta compliance, consent, and AI safety limits.',
        'إعدادات الرسائل لكل قناة واحترام سياسات Meta ومنع المعلومات غير المؤكدة.',
      ),
      icon: ShieldCheck,
    },
  ];

  const activeMeta = navItems.find(item => item.key === section) || navItems[0];
  const ActiveIcon = activeMeta.icon;

  return (
    <div dir={dir} className="fu-set-layout">
      {/* Left Navigation Sidebar */}
      <aside className="fu-card fu-set-sidebar">
        <div className="fu-set-sidebar-head">
          <span className="fu-set-head-icon" aria-hidden="true">
            <Settings size={20} strokeWidth={2} />
          </span>
          <div>
            <h2>{t('Settings', 'الإعدادات')}</h2>
            <p>
              {t(
                'Control how your AI Follow-Up works across your business.',
                'تحكم في طريقة عمل المتابعة الذكية عبر نشاطك التجاري.',
              )}
            </p>
          </div>
        </div>

        <nav className="fu-set-nav" aria-label={t('Settings sections', 'أقسام الإعدادات')}>
          {navItems.map(item => {
            const Icon = item.icon;
            const active = section === item.key;
            return (
              <button
                key={item.key}
                type="button"
                className={`fu-set-nav-btn ${active ? 'is-active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => setSection(item.key)}
              >
                <Icon size={17} strokeWidth={active ? 2.2 : 1.9} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content Panel */}
      <section className="fu-card fu-set-main">
        <header className="fu-set-header">
          <div className="fu-set-header-copy">
            <span className="fu-set-header-icon" aria-hidden="true">
              <ActiveIcon size={21} strokeWidth={2} />
            </span>
            <div>
              <h3>{activeMeta.title}</h3>
              <p>{activeMeta.subtitle}</p>
            </div>
          </div>

          <div className="fu-set-header-actions">
            {resetConfirm ? (
              <div className="fu-set-confirm-reset">
                <span>{t('Reset all settings?', 'إعادة ضبط الكل؟')}</span>
                <button
                  type="button"
                  className="fu-set-btn-danger"
                  disabled={busy}
                  onClick={() => void handleReset()}
                >
                  {resetting ? <Loader2 size={13} className="fu-spin" /> : <Check size={13} />}
                  {t('Confirm', 'تأكيد')}
                </button>
                <button
                  type="button"
                  className="fu-set-btn-ghost"
                  disabled={busy}
                  onClick={() => setResetConfirm(false)}
                >
                  <X size={13} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="fu-set-btn-outline"
                disabled={busy}
                onClick={() => setResetConfirm(true)}
              >
                <RotateCcw size={14} />
                <span>{t('Reset to Default', 'إعادة للافتراضي')}</span>
              </button>
            )}
            <button
              type="button"
              className={`fu-set-btn-primary ${isDirty ? 'is-dirty' : ''}`}
              disabled={busy}
              onClick={() => void handleSave()}
            >
              {localSaving || saving ? (
                <Loader2 size={14} className="fu-spin" />
              ) : (
                <Save size={14} />
              )}
              <span>
                {isDirty ? t('Save Changes *', 'حفظ التغييرات *') : t('Save Changes', 'حفظ التغييرات')}
              </span>
            </button>
          </div>
        </header>

        <div className="fu-set-body">
          {/* 1. General */}
          {section === 'general' && (
            <>
              <div className="fu-set-row-card">
                <div className="fu-set-row-lead">
                  <span className="fu-set-row-icon" aria-hidden="true">
                    <MessageSquare size={18} />
                  </span>
                  <div>
                    <b>{t('Response Behavior', 'أسلوب وطريقة الرد')}</b>
                    <span>
                      {t(
                        `Control how ${employeeName} responds to your customers.`,
                        `حدد لغة وطول ونبرة ردود ${employeeName} مع العملاء.`,
                      )}
                    </span>
                  </div>
                </div>
                <div className="fu-set-fields-grid is-3">
                  <label className="fu-set-field">
                    <span>{t('Response Style', 'أسلوب التواصل')}</span>
                    <select
                      value={draft.general.response_style}
                      onChange={e =>
                        setDraft(prev => ({
                          ...prev,
                          general: { ...prev.general, response_style: e.target.value },
                        }))
                      }
                    >
                      <option value="Friendly & Professional">{t('Friendly & Professional', 'ودي واحترافي')}</option>
                      <option value="Friendly">{t('Friendly', 'ودي')}</option>
                      <option value="Formal & Concise">{t('Formal', 'رسمي ومختصر')}</option>
                      <option value="Warm & Consultative">{t('Warm & Consultative', 'دافئ واستشاري')}</option>
                      <option value="Energetic & Sales-focused">{t('Sales-focused', 'حماسي وبيعي')}</option>
                    </select>
                  </label>

                  <label className="fu-set-field">
                    <span>{t('Response Length', 'طول الرد')}</span>
                    <select
                      value={draft.general.response_length}
                      onChange={e =>
                        setDraft(prev => ({
                          ...prev,
                          general: {
                            ...prev.general,
                            response_length: e.target.value as FollowUpResponseLength,
                          },
                        }))
                      }
                    >
                      <option value="short">{t('Short (1–2 lines)', 'قصير (سطر أو سطرين)')}</option>
                      <option value="balanced">{t('Balanced', 'متوازن')}</option>
                      <option value="detailed">{t('Detailed', 'مفصّل')}</option>
                    </select>
                  </label>

                  <label className="fu-set-field">
                    <span>{t('Language', 'لغة الرد')}</span>
                    <select
                      value={draft.general.language}
                      onChange={e =>
                        setDraft(prev => ({
                          ...prev,
                          general: { ...prev.general, language: e.target.value },
                        }))
                      }
                    >
                      <option value="Auto-detect Arabic / English">
                        {t('Auto-detect (AR / EN)', 'تلقائي (عربي / إنجليزي)')}
                      </option>
                      <option value="Arabic & English">{t('Arabic & English', 'عربي وإنجليزي')}</option>
                      <option value="Arabic">{t('Arabic only', 'العربية فقط')}</option>
                      <option value="English">{t('English only', 'الإنجليزية فقط')}</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="fu-set-row-card">
                <div className="fu-set-row-lead">
                  <span className="fu-set-row-icon" aria-hidden="true">
                    <Timer size={18} />
                  </span>
                  <div>
                    <b>{t('Response Timing', 'سرعة وتوقيت الاستجابة')}</b>
                    <span>
                      {t(
                        `Set how quickly ${employeeName} replies and how often it follows up.`,
                        `حدد سرعة أول رد وعدد محاولات المتابعة التلقائية.`,
                      )}
                    </span>
                  </div>
                </div>
                <div className="fu-set-fields-grid is-timing">
                  <label className="fu-set-field">
                    <span>{t('First Response Delay', 'سرعة الاستجابة الأولى')}</span>
                    <select
                      value={draft.general.first_response_delay}
                      onChange={e =>
                        setDraft(prev => ({
                          ...prev,
                          general: {
                            ...prev.general,
                            first_response_delay: e.target.value as FollowUpResponseDelay,
                          },
                        }))
                      }
                    >
                      <option value="immediate">{t('Immediate', 'فوري')}</option>
                      <option value="5s">{t('5 seconds', '5 ثوانٍ')}</option>
                      <option value="15s">{t('15 seconds', '15 ثانية')}</option>
                      <option value="30s">{t('30 seconds', '30 ثانية')}</option>
                      <option value="60s">{t('1 minute', 'دقيقة واحدة')}</option>
                      <option value="300s">{t('5 minutes', '5 دقائق')}</option>
                    </select>
                  </label>

                  <label className="fu-set-field">
                    <span>{t('Follow-up Attempts', 'عدد محاولات المتابعة')}</span>
                    <select
                      value={String(draft.general.follow_up_attempts)}
                      onChange={e =>
                        setDraft(prev => ({
                          ...prev,
                          general: {
                            ...prev.general,
                            follow_up_attempts: Number(e.target.value),
                          },
                        }))
                      }
                    >
                      {[0, 1, 2, 3, 4, 5, 6, 8, 10].map(n => (
                        <option key={n} value={String(n)}>
                          {n === 0
                            ? t('Disabled', 'معطّل')
                            : isAr
                              ? `${n} ${n === 1 ? 'مرة' : 'مرات'}`
                              : `${n} ${n === 1 ? 'time' : 'times'}`}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="fu-set-inline-toggle">
                    <ToggleSwitch
                      checked={draft.general.smart_timing}
                      onChange={next =>
                        setDraft(prev => ({
                          ...prev,
                          general: { ...prev.general, smart_timing: next },
                        }))
                      }
                      label={t('Use Smart Timing', 'توقيت ذكي تلقائي')}
                    />
                    <div>
                      <b>{t('Use Smart Timing', 'توقيت ذكي')}</b>
                      <span>
                        {t(
                          'Automatically adjust timing based on the conversation.',
                          'تعديل توقيت الرد تلقائياً حسب سياق المحادثة.',
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="fu-set-row-card">
                <div className="fu-set-row-lead">
                  <span className="fu-set-row-icon" aria-hidden="true">
                    <Layers size={18} />
                  </span>
                  <div>
                    <b>{t('Memory & Context', 'الذاكرة وسياق المحادثات')}</b>
                    <span>
                      {t(
                        `Help ${employeeName} give more relevant and personalized responses.`,
                        `ساعد ${employeeName} على تقديم ردود أكثر دقة اعتماداً على المحادثات السابقة.`,
                      )}
                    </span>
                  </div>
                </div>
                <div className="fu-set-toggles-pair">
                  <div className="fu-set-inline-toggle">
                    <ToggleSwitch
                      checked={draft.general.use_past_context}
                      onChange={next =>
                        setDraft(prev => ({
                          ...prev,
                          general: { ...prev.general, use_past_context: next },
                        }))
                      }
                      label={t('Remember customer details', 'استخدام سياق المحادثات السابقة')}
                    />
                    <div>
                      <b>{t('Remember customer details', 'استخدام سياق المحادثات السابقة')}</b>
                      <span>
                        {t(
                          'Use past conversations and customer info.',
                          'الاعتماد على الرسائل السابقة وتفاصيل العميل.',
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="fu-set-inline-toggle">
                    <ToggleSwitch
                      checked={draft.general.learn_from_conversations}
                      onChange={next =>
                        setDraft(prev => ({
                          ...prev,
                          general: { ...prev.general, learn_from_conversations: next },
                        }))
                      }
                      label={t('Learn from new information', 'التعلّم من المعلومات الجديدة')}
                    />
                    <div>
                      <b>{t('Learn from new information', 'التعلّم من المعلومات الجديدة')}</b>
                      <span>
                        {t(
                          'Suggest new knowledge based on conversations.',
                          'اقتراح معارف جديدة بناءً على محادثات العملاء.',
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="fu-set-tip">
                <span className="fu-set-tip-icon" aria-hidden="true">
                  <Lightbulb size={18} />
                </span>
                <div>
                  <b>{t('Tip', 'نصيحة')}</b>
                  <p>
                    {t(
                      `These settings control ${employeeName}'s behavior across all connected channels (Instagram, WhatsApp, Messenger, and Website Chat).`,
                      `تتحكم هذه الإعدادات في سلوك ${employeeName} عبر جميع القنوات المتصلة (إنستجرام، واتساب، ماسنجر، وشات الموقع).`,
                    )}
                  </p>
                </div>
              </div>
            </>
          )}

          {/* 2. Availability */}
          {section === 'availability' && (
            <>
              <div className="fu-set-row-card is-stacked">
                <div className="fu-set-row-lead">
                  <span className="fu-set-row-icon" aria-hidden="true">
                    <Clock size={18} />
                  </span>
                  <div>
                    <b>{t('Operating Schedule', 'نظام التشغيل')}</b>
                    <span>
                      {t(
                        'Run 24/7 or limit auto-replies to specific business hours.',
                        'شغّل المساعد على مدار الساعة أو حدد ساعات عمل معينة.',
                      )}
                    </span>
                  </div>
                </div>
                <div className="fu-set-avail-top">
                  <div className="fu-set-segmented" role="radiogroup" aria-label={t('Schedule mode', 'وضع العمل')}>
                    <button
                      type="button"
                      className={draft.availability.mode === '24_7' ? 'is-active' : ''}
                      onClick={() =>
                        setDraft(prev => ({
                          ...prev,
                          availability: { ...prev.availability, mode: '24_7' },
                        }))
                      }
                    >
                      {t('24/7 Always On', 'يعمل 24/7 دائماً')}
                    </button>
                    <button
                      type="button"
                      className={draft.availability.mode === 'custom' ? 'is-active' : ''}
                      onClick={() =>
                        setDraft(prev => ({
                          ...prev,
                          availability: { ...prev.availability, mode: 'custom' },
                        }))
                      }
                    >
                      {t('Custom Working Hours', 'ساعات عمل محددة')}
                    </button>
                  </div>
                  <label className="fu-set-field">
                    <span>{t('Timezone', 'المنطقة الزمنية')}</span>
                    <select
                      value={draft.availability.timezone}
                      onChange={e =>
                        setDraft(prev => ({
                          ...prev,
                          availability: { ...prev.availability, timezone: e.target.value },
                        }))
                      }
                    >
                      {TIMEZONES.map(tz => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              <div className={`fu-set-row-card is-stacked ${draft.availability.mode === '24_7' ? 'is-muted' : ''}`}>
                <div className="fu-set-row-lead">
                  <span className="fu-set-row-icon" aria-hidden="true">
                    <CalendarClock size={18} />
                  </span>
                  <div>
                    <b>{t('Working Days & Hours', 'أيام وساعات العمل')}</b>
                    <span>
                      {t(
                        'Select active working days and daily start/end times.',
                        'اختر أيام العمل الرسمية ووقت البداية والنهاية.',
                      )}
                    </span>
                  </div>
                </div>

                <div className="fu-set-weekdays">
                  {WEEKDAYS.map(day => {
                    const active = draft.availability.working_days.includes(day.key);
                    return (
                      <button
                        key={day.key}
                        type="button"
                        disabled={draft.availability.mode === '24_7'}
                        className={`fu-set-day-pill ${active ? 'is-active' : ''}`}
                        onClick={() => toggleWeekday(day.key)}
                      >
                        {isAr ? day.ar : day.en}
                      </button>
                    );
                  })}
                </div>

                <div className="fu-set-fields-grid is-2">
                  <label className="fu-set-field">
                    <span>{t('Start Time', 'وقت البدء')}</span>
                    <input
                      type="time"
                      disabled={draft.availability.mode === '24_7'}
                      value={draft.availability.start_time}
                      onChange={e =>
                        setDraft(prev => ({
                          ...prev,
                          availability: { ...prev.availability, start_time: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="fu-set-field">
                    <span>{t('End Time', 'وقت الانتهاء')}</span>
                    <input
                      type="time"
                      disabled={draft.availability.mode === '24_7'}
                      value={draft.availability.end_time}
                      onChange={e =>
                        setDraft(prev => ({
                          ...prev,
                          availability: { ...prev.availability, end_time: e.target.value },
                        }))
                      }
                    />
                  </label>
                </div>
              </div>

              <div className="fu-set-row-card is-stacked">
                <div className="fu-set-row-lead">
                  <span className="fu-set-row-icon" aria-hidden="true">
                    <Ban size={18} />
                  </span>
                  <div>
                    <b>{t('Holidays & Days Off', 'الإجازات والعطلات الرسمية')}</b>
                    <span>
                      {t(
                        'Add specific dates when AI replies should pause and send the away message.',
                        'أضف تواريخ الإجازات لإيقاف الرد التلقائي وإرسال رسالة خارج أوقات العمل.',
                      )}
                    </span>
                  </div>
                </div>
                <div className="fu-set-holiday-form">
                  <input
                    type="date"
                    value={holidayDate}
                    onChange={e => setHolidayDate(e.target.value)}
                    aria-label={t('Holiday date', 'تاريخ الإجازة')}
                  />
                  <input
                    type="text"
                    value={holidayLabel}
                    onChange={e => setHolidayLabel(e.target.value)}
                    placeholder={t('Holiday name (e.g. Eid Break)', 'اسم الإجازة (مثال: عطلة العيد)')}
                  />
                  <button type="button" className="fu-set-btn-outline" onClick={addHoliday}>
                    <Plus size={14} />
                    <span>{t('Add', 'إضافة')}</span>
                  </button>
                </div>
                {draft.availability.holidays.length > 0 && (
                  <div className="fu-set-chips">
                    {draft.availability.holidays.map(hol => (
                      <span key={hol.id} className="fu-set-chip">
                        <b>{hol.date}</b>
                        <span>{hol.label}</span>
                        <button
                          type="button"
                          onClick={() => removeHoliday(hol.id)}
                          aria-label={t('Remove holiday', 'حذف الإجازة')}
                        >
                          <Trash2 size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="fu-set-row-card is-stacked">
                <div className="fu-set-split-head">
                  <div className="fu-set-row-lead">
                    <span className="fu-set-row-icon" aria-hidden="true">
                      <MessageSquare size={18} />
                    </span>
                    <div>
                      <b>{t('Out-of-Hours Message', 'رسالة خارج أوقات العمل')}</b>
                      <span>
                        {t(
                          'Sent once per conversation when a customer messages outside working hours.',
                          'تُرسل تلقائياً عندما يراسلك عميل خارج أوقات العمل الرسمية.',
                        )}
                      </span>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={draft.availability.away_message_enabled}
                    onChange={next =>
                      setDraft(prev => ({
                        ...prev,
                        availability: { ...prev.availability, away_message_enabled: next },
                      }))
                    }
                    label={t('Enable out-of-hours message', 'تفعيل رسالة خارج أوقات العمل')}
                  />
                </div>
                <textarea
                  className="fu-set-textarea"
                  rows={3}
                  disabled={!draft.availability.away_message_enabled}
                  value={draft.availability.away_message}
                  onChange={e =>
                    setDraft(prev => ({
                      ...prev,
                      availability: { ...prev.availability, away_message: e.target.value },
                    }))
                  }
                  placeholder={t(
                    'Write your after-hours reply...',
                    'اكتب رسالة الرد خارج أوقات العمل...',
                  )}
                />
              </div>

              <div className="fu-set-tip">
                <span className="fu-set-tip-icon" aria-hidden="true">
                  <Lightbulb size={18} />
                </span>
                <div>
                  <b>{t('Tip', 'نصيحة')}</b>
                  <p>
                    {t(
                      'When Custom Working Hours is enabled, out-of-hours replies are sent at most once every 6 hours per conversation to avoid spamming customers.',
                      'عند تفعيل ساعات العمل المحددة، تُرسل رسالة خارج أوقات العمل مرة واحدة كحد أقصى كل 6 ساعات لكل محادثة.',
                    )}
                  </p>
                </div>
              </div>
            </>
          )}

          {/* 3. Human Handoff */}
          {section === 'human_handoff' && (
            <>
              <div className="fu-set-row-card is-stacked">
                <div className="fu-set-row-lead">
                  <span className="fu-set-row-icon" aria-hidden="true">
                    <UserCheck size={18} />
                  </span>
                  <div>
                    <b>{t('Escalation Triggers', 'حالات التحويل لموظف بشري')}</b>
                    <span>
                      {t(
                        'Automatically pause AI and notify your team in these situations.',
                        'إيقاف الرد الآلي وتحويل المحادثة للفريق البشري في الحالات التالية.',
                      )}
                    </span>
                  </div>
                </div>
                <div className="fu-set-switch-list">
                  <div className="fu-set-switch-item">
                    <div>
                      <b>{t('When customer asks for a human', 'عند طلب العميل التحدث مع إنسان')}</b>
                      <span>
                        {t(
                          'Detects phrases like "talk to an agent", "real person", or "موظف بشري".',
                          'يكتشف طلبات العميل مثل "أريد التحدث مع موظف" أو "تحويل للدعم".',
                        )}
                      </span>
                    </div>
                    <ToggleSwitch
                      checked={draft.human_handoff.on_customer_request}
                      onChange={next =>
                        setDraft(prev => ({
                          ...prev,
                          human_handoff: { ...prev.human_handoff, on_customer_request: next },
                        }))
                      }
                      label={t('Handoff on customer request', 'التحويل عند طلب العميل')}
                    />
                  </div>
                  <div className="fu-set-switch-item">
                    <div>
                      <b>{t('When question is unclear or unanswered', 'عند عدم فهم السؤال أو عدم وجود إجابة')}</b>
                      <span>
                        {t(
                          'Hands off if the answer is not grounded in your knowledge base.',
                          'يحوّل المحادثة إذا لم تتوفر الإجابة في قاعدة المعرفة.',
                        )}
                      </span>
                    </div>
                    <ToggleSwitch
                      checked={draft.human_handoff.on_unknown_question}
                      onChange={next =>
                        setDraft(prev => ({
                          ...prev,
                          human_handoff: { ...prev.human_handoff, on_unknown_question: next },
                        }))
                      }
                      label={t('Handoff on unknown question', 'التحويل عند عدم وجود إجابة')}
                    />
                  </div>
                  <div className="fu-set-switch-item">
                    <div>
                      <b>{t('On complaint or sensitive issue', 'عند وجود شكوى أو مشكلة حساسة')}</b>
                      <span>
                        {t(
                          'Escalates refunds, legal disputes, angry messages, or critical complaints.',
                          'يحوّل الشكاوى الحرجة وطلبات الاسترجاع والمشكلات الحساسة فوراً.',
                        )}
                      </span>
                    </div>
                    <ToggleSwitch
                      checked={draft.human_handoff.on_complaint_or_sensitive}
                      onChange={next =>
                        setDraft(prev => ({
                          ...prev,
                          human_handoff: { ...prev.human_handoff, on_complaint_or_sensitive: next },
                        }))
                      }
                      label={t('Handoff on complaint or sensitive issue', 'التحويل عند وجود شكوى')}
                    />
                  </div>
                </div>
              </div>

              <div className="fu-set-row-card is-stacked">
                <div className="fu-set-row-lead">
                  <span className="fu-set-row-icon" aria-hidden="true">
                    <Users size={18} />
                  </span>
                  <div>
                    <b>{t('Responsible Team or Person', 'الشخص أو الفريق المسؤول')}</b>
                    <span>
                      {t(
                        'Assign escalated conversations to a team queue or specific teammate.',
                        'اختر الفريق أو الموظف المسؤول عن استلام المحادثات المحوّلة.',
                      )}
                    </span>
                  </div>
                </div>

                <div className="fu-set-segmented is-compact">
                  <button
                    type="button"
                    className={draft.human_handoff.assignee_type === 'team' ? 'is-active' : ''}
                    onClick={() =>
                      setDraft(prev => ({
                        ...prev,
                        human_handoff: {
                          ...prev.human_handoff,
                          assignee_type: 'team',
                          assignee_id: '',
                          assignee_name: TEAM_PRESETS[0].value,
                        },
                      }))
                    }
                  >
                    {t('Team Queue', 'فريق')}
                  </button>
                  <button
                    type="button"
                    className={draft.human_handoff.assignee_type === 'member' ? 'is-active' : ''}
                    onClick={() => {
                      const first = teamMembers[0];
                      setDraft(prev => ({
                        ...prev,
                        human_handoff: {
                          ...prev.human_handoff,
                          assignee_type: 'member',
                          assignee_id: first?.id || '',
                          assignee_name: first?.name || prev.human_handoff.assignee_name,
                          assignee_email: first?.email || prev.human_handoff.assignee_email,
                        },
                      }));
                    }}
                  >
                    {t('Specific Person', 'شخص محدد')}
                  </button>
                </div>

                <div className="fu-set-fields-grid is-2">
                  {draft.human_handoff.assignee_type === 'team' ? (
                    <label className="fu-set-field">
                      <span>{t('Assigned Team', 'الفريق المسؤول')}</span>
                      <select
                        value={
                          TEAM_PRESETS.some(tp => tp.value === draft.human_handoff.assignee_name)
                            ? draft.human_handoff.assignee_name
                            : TEAM_PRESETS[0].value
                        }
                        onChange={e =>
                          setDraft(prev => ({
                            ...prev,
                            human_handoff: {
                              ...prev.human_handoff,
                              assignee_name: e.target.value,
                            },
                          }))
                        }
                      >
                        {TEAM_PRESETS.map(tp => (
                          <option key={tp.value} value={tp.value}>
                            {isAr ? tp.ar : tp.en}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : teamMembers.length > 0 ? (
                    <label className="fu-set-field">
                      <span>{t('Assigned Teammate', 'الموظف المسؤول')}</span>
                      <select
                        value={draft.human_handoff.assignee_id || teamMembers[0].id}
                        onChange={e => {
                          const picked = teamMembers.find(m => m.id === e.target.value);
                          setDraft(prev => ({
                            ...prev,
                            human_handoff: {
                              ...prev.human_handoff,
                              assignee_id: picked?.id || '',
                              assignee_name: picked?.name || '',
                              assignee_email: picked?.email || prev.human_handoff.assignee_email,
                            },
                          }));
                        }}
                      >
                        {teamMembers.map(member => (
                          <option key={member.id} value={member.id}>
                            {member.name}
                            {member.role ? ` — ${translateText(member.role)}` : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <label className="fu-set-field">
                      <span>{t('Assignee Name', 'اسم الموظف')}</span>
                      <input
                        type="text"
                        value={draft.human_handoff.assignee_name}
                        onChange={e =>
                          setDraft(prev => ({
                            ...prev,
                            human_handoff: { ...prev.human_handoff, assignee_name: e.target.value },
                          }))
                        }
                        placeholder={t('e.g. Sara Ali', 'مثال: سارة علي')}
                      />
                    </label>
                  )}

                  <label className="fu-set-field">
                    <span>{t('Notification Email (optional)', 'بريد الإشعارات (اختياري)')}</span>
                    <input
                      type="email"
                      value={draft.human_handoff.assignee_email}
                      onChange={e =>
                        setDraft(prev => ({
                          ...prev,
                          human_handoff: { ...prev.human_handoff, assignee_email: e.target.value },
                        }))
                      }
                      placeholder="team@yourcompany.com"
                    />
                  </label>
                </div>
              </div>

              <div className="fu-set-row-card is-stacked">
                <div className="fu-set-row-lead">
                  <span className="fu-set-row-icon" aria-hidden="true">
                    <MessageSquare size={18} />
                  </span>
                  <div>
                    <b>{t('Handoff Message', 'رسالة التحويل للعميل')}</b>
                    <span>
                      {t(
                        'Message sent once when transferring the conversation to your team.',
                        'الرسالة التي تصل للعميل عند تحويل المحادثة إلى الفريق البشري.',
                      )}
                    </span>
                  </div>
                </div>
                <textarea
                  className="fu-set-textarea"
                  rows={2}
                  value={draft.human_handoff.handoff_message}
                  onChange={e =>
                    setDraft(prev => ({
                      ...prev,
                      human_handoff: { ...prev.human_handoff, handoff_message: e.target.value },
                    }))
                  }
                />
              </div>

              <div className="fu-set-tip">
                <span className="fu-set-tip-icon" aria-hidden="true">
                  <Lightbulb size={18} />
                </span>
                <div>
                  <b>{t('Tip', 'نصيحة')}</b>
                  <p>
                    {t(
                      'Once handed off, AI automatically pauses on that thread so your team can reply cleanly without duplicate answers.',
                      'بمجرد تحويل المحادثة يتوقف الرد الآلي عليها تلقائياً حتى يتمكن فريقك من الرد بدون تداخل.',
                    )}
                  </p>
                </div>
              </div>
            </>
          )}

          {/* 4. Permissions & Actions */}
          {section === 'permissions' && (
            <>
              <div className="fu-set-row-card is-stacked">
                <div className="fu-set-row-lead">
                  <span className="fu-set-row-icon" aria-hidden="true">
                    <Zap size={18} />
                  </span>
                  <div>
                    <b>{t('AI Capabilities & CRM Permissions', 'صلاحيات الموظف الذكي والـCRM')}</b>
                    <span>
                      {t(
                        `Choose which workspace tools and actions ${employeeName} can use autonomously.`,
                        `حدد ما يمكن لـ ${employeeName} الوصول إليه وتنفيذه تلقائياً.`,
                      )}
                    </span>
                  </div>
                </div>
                <div className="fu-set-switch-list">
                  {[
                    {
                      key: 'access_crm_data' as const,
                      title: t('Access customer & CRM data', 'الوصول إلى بيانات العملاء والـCRM'),
                      desc: t(
                        'Read live workspace calendars, bookings, and customer profiles during replies.',
                        'قراءة بيانات التقويم والحجوزات وسجلات العملاء أثناء المحادثة.',
                      ),
                    },
                    {
                      key: 'upsert_customers' as const,
                      title: t('Add & update customer records', 'إضافة وتحديث بيانات العملاء'),
                      desc: t(
                        'Save customer names, phones, emails, and notes into your CRM.',
                        'حفظ أسماء العملاء وأرقام الهواتف والبريد الإلكتروني في الـCRM.',
                      ),
                    },
                    {
                      key: 'qualify_and_update_stage' as const,
                      title: t('Qualify leads & update sales stages', 'تأهيل العملاء وتحديث مراحل البيع'),
                      desc: t(
                        'Automatically advance qualified leads through your pipeline stages.',
                        'نقل العملاء المؤهلين تلقائياً بين مراحل خط المبيعات.',
                      ),
                    },
                    {
                      key: 'manage_appointments' as const,
                      title: t('Check, book & reschedule appointments', 'فحص المواعيد وحجزها وتعديلها'),
                      desc: t(
                        'Verify open calendar slots and create real confirmed bookings.',
                        'التحقق من الأوقات المتاحة وإنشاء وتعديل الحجوزات الفعلية.',
                      ),
                    },
                    {
                      key: 'show_products_and_links' as const,
                      title: t('Show products, prices & send links', 'عرض المنتجات والأسعار وإرسال روابطها'),
                      desc: t(
                        'Share verified catalog prices and checkout/booking URLs from your knowledge.',
                        'عرض الأسعار المعتمدة وإرسال روابط المنتجات والحجز الموثّقة.',
                      ),
                    },
                  ].map(item => (
                    <div className="fu-set-switch-item" key={item.key}>
                      <div>
                        <b>{item.title}</b>
                        <span>{item.desc}</span>
                      </div>
                      <ToggleSwitch
                        checked={draft.permissions[item.key]}
                        onChange={next =>
                          setDraft(prev => ({
                            ...prev,
                            permissions: { ...prev.permissions, [item.key]: next },
                          }))
                        }
                        label={item.title}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="fu-set-row-card is-stacked">
                <div className="fu-set-row-lead">
                  <span className="fu-set-row-icon" aria-hidden="true">
                    <ShieldCheck size={18} />
                  </span>
                  <div>
                    <b>{t('Actions Requiring Human Approval', 'الإجراءات التي تحتاج موافقة بشرية')}</b>
                    <span>
                      {t(
                        `${employeeName} will never finalize these actions on its own and will ask your team to approve first.`,
                        `لن ينفذ ${employeeName} هذه الإجراءات بمفرده وسيطلب موافقة فريقك أولاً.`,
                      )}
                    </span>
                  </div>
                </div>
                <div className="fu-set-check-grid">
                  {APPROVAL_OPTIONS.map(opt => {
                    const checked = draft.permissions.approval_required_actions.includes(opt.key);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        className={`fu-set-check-card ${checked ? 'is-active' : ''}`}
                        aria-pressed={checked}
                        onClick={() => toggleApprovalAction(opt.key)}
                      >
                        <span className={`fu-set-checkbox ${checked ? 'is-checked' : ''}`} aria-hidden="true">
                          {checked && <Check size={12} strokeWidth={3} />}
                        </span>
                        <div className="fu-set-check-copy">
                          <b>{isAr ? opt.ar : opt.en}</b>
                          <span>{isAr ? opt.descAr : opt.descEn}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="fu-set-tip">
                <span className="fu-set-tip-icon" aria-hidden="true">
                  <Lightbulb size={18} />
                </span>
                <div>
                  <b>{t('Tip', 'نصيحة')}</b>
                  <p>
                    {t(
                      'Permissions are enforced both in the AI prompt and on the server before any CRM or booking write executes.',
                      'تُطبّق هذه الصلاحيات فعلياً على مستوى السيرفر قبل تنفيذ أي تعديل في الـCRM أو التقويم.',
                    )}
                  </p>
                </div>
              </div>
            </>
          )}

          {/* 5. Messaging & Safety */}
          {section === 'messaging_safety' && (
            <>
              <div className="fu-set-row-card is-stacked">
                <div className="fu-set-row-lead">
                  <span className="fu-set-row-icon" aria-hidden="true">
                    <MessageSquare size={18} />
                  </span>
                  <div>
                    <b>{t('Per-Channel Messaging Settings', 'إعدادات الرسائل لكل قناة')}</b>
                    <span>
                      {t(
                        'Tune auto-reply behavior, follow-up limits, and quick buttons per channel.',
                        'تحكم في الرد التلقائي وحد المتابعة والأزرار التفاعلية لكل قناة.',
                      )}
                    </span>
                  </div>
                </div>
                <div className="fu-set-channel-grid">
                  {CHANNEL_KEYS.map(ch => {
                    const rule = draft.messaging_safety.channels[ch];
                    const linked = channelsConnected[ch];
                    const label =
                      ch === 'instagram'
                        ? t('Instagram', 'إنستجرام')
                        : ch === 'whatsapp'
                          ? t('WhatsApp', 'واتساب')
                          : ch === 'messenger'
                            ? t('Messenger', 'ماسنجر')
                            : t('Website Chat', 'شات الموقع');
                    return (
                      <div key={ch} className="fu-set-channel-card">
                        <div className="fu-set-channel-head">
                          <b>{label}</b>
                          <span className={`fu-set-conn-pill ${linked ? 'is-on' : ''}`}>
                            {linked ? t('Connected', 'متصل') : t('Paused', 'متوقف')}
                          </span>
                        </div>
                        <div className="fu-set-channel-row">
                          <span>{t('Auto-reply', 'الرد التلقائي')}</span>
                          <ToggleSwitch
                            checked={rule.auto_reply}
                            onChange={next => updateChannelRule(ch, 'auto_reply', next)}
                            label={`${label} ${t('Auto-reply', 'الرد التلقائي')}`}
                          />
                        </div>
                        <div className="fu-set-channel-row">
                          <span>{t('Quick reply buttons', 'أزرار الرد السريع')}</span>
                          <ToggleSwitch
                            checked={rule.include_buttons}
                            onChange={next => updateChannelRule(ch, 'include_buttons', next)}
                            label={`${label} ${t('Quick reply buttons', 'أزرار الرد السريع')}`}
                          />
                        </div>
                        <label className="fu-set-field is-compact">
                          <span>{t('Max follow-ups', 'أقصى عدد متابعات')}</span>
                          <select
                            value={String(rule.max_follow_ups)}
                            onChange={e =>
                              updateChannelRule(ch, 'max_follow_ups', Number(e.target.value))
                            }
                          >
                            {[0, 1, 2, 3, 4, 5, 6, 8, 10].map(n => (
                              <option key={n} value={String(n)}>
                                {n === 0 ? t('None', 'بدون') : String(n)}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="fu-set-row-card is-stacked">
                <div className="fu-set-row-lead">
                  <span className="fu-set-row-icon" aria-hidden="true">
                    <ShieldCheck size={18} />
                  </span>
                  <div>
                    <b>{t('Meta Compliance & Customer Consent', 'سياسات Meta وموافقة العميل')}</b>
                    <span>
                      {t(
                        'Protect your connected accounts and honor every customer opt-out request.',
                        'احمِ حساباتك المتصلة والتزم بنافذة الـ24 ساعة وطلبات إيقاف الرسائل.',
                      )}
                    </span>
                  </div>
                </div>
                <div className="fu-set-switch-list">
                  <div className="fu-set-switch-item">
                    <div>
                      <b>{t('Respect Meta limits & 24-hour windows', 'احترام قيود Meta ونوافذ المراسلة')}</b>
                      <span>
                        {t(
                          'Blocks free-text sends outside the verified 24-hour messaging window.',
                          'يمنع إرسال رسائل حرة خارج نافذة الـ24 ساعة المعتمدة من Meta.',
                        )}
                      </span>
                    </div>
                    <ToggleSwitch
                      checked={draft.messaging_safety.respect_meta_windows}
                      onChange={next =>
                        setDraft(prev => ({
                          ...prev,
                          messaging_safety: { ...prev.messaging_safety, respect_meta_windows: next },
                        }))
                      }
                      label={t('Respect Meta windows', 'احترام نوافذ Meta')}
                    />
                  </div>
                  <div className="fu-set-switch-item">
                    <div>
                      <b>{t('Use approved WhatsApp templates', 'استخدام قوالب WhatsApp المعتمدة')}</b>
                      <span>
                        {t(
                          'Require Meta-approved templates for outbound re-engagement.',
                          'يتطلب قوالب واتساب معتمدة لإعادة التواصل خارج النافذة الزمنية.',
                        )}
                      </span>
                    </div>
                    <ToggleSwitch
                      checked={draft.messaging_safety.use_approved_wa_templates}
                      onChange={next =>
                        setDraft(prev => ({
                          ...prev,
                          messaging_safety: {
                            ...prev.messaging_safety,
                            use_approved_wa_templates: next,
                          },
                        }))
                      }
                      label={t('Use approved WhatsApp templates', 'استخدام قوالب WhatsApp المعتمدة')}
                    />
                  </div>
                  <div className="fu-set-switch-item">
                    <div>
                      <b>{t('Respect opt-in & STOP requests', 'احترام موافقة العميل وطلبات إيقاف الرسائل')}</b>
                      <span>
                        {t(
                          'Automatically stops AI when a customer replies STOP / إيقاف until they opt back in.',
                          'يوقف الرد التلقائي فوراً عند إرسال "إيقاف" أو STOP حتى يعيد العميل التفعيل.',
                        )}
                      </span>
                    </div>
                    <ToggleSwitch
                      checked={draft.messaging_safety.respect_opt_out}
                      onChange={next =>
                        setDraft(prev => ({
                          ...prev,
                          messaging_safety: { ...prev.messaging_safety, respect_opt_out: next },
                        }))
                      }
                      label={t('Respect opt-out requests', 'احترام طلبات إيقاف الرسائل')}
                    />
                  </div>
                </div>
              </div>

              <div className="fu-set-row-card is-stacked">
                <div className="fu-set-split-head">
                  <div className="fu-set-row-lead">
                    <span className="fu-set-row-icon" aria-hidden="true">
                      <Ban size={18} />
                    </span>
                    <div>
                      <b>{t('Safety Limits & Forbidden Promises', 'حدود الأمان والتصرفات الممنوعة')}</b>
                      <span>
                        {t(
                          'Prevent invented prices and define what the AI must never say or promise.',
                          'منع اختراع الأسعار أو المعلومات غير الموجودة وتحديد الوعود الممنوعة.',
                        )}
                      </span>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={draft.messaging_safety.prevent_price_hallucination}
                    onChange={next =>
                      setDraft(prev => ({
                        ...prev,
                        messaging_safety: {
                          ...prev.messaging_safety,
                          prevent_price_hallucination: next,
                        },
                      }))
                    }
                    label={t('Prevent invented prices', 'منع اختراع الأسعار')}
                  />
                </div>

                <div className="fu-set-check-grid is-dense">
                  {FORBIDDEN_OPTIONS.map(opt => {
                    const checked = draft.messaging_safety.forbidden_actions.includes(opt.key);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        className={`fu-set-check-card is-compact ${checked ? 'is-danger-active' : ''}`}
                        aria-pressed={checked}
                        onClick={() => toggleForbiddenAction(opt.key)}
                      >
                        <span className={`fu-set-checkbox ${checked ? 'is-danger-checked' : ''}`} aria-hidden="true">
                          {checked && <Check size={12} strokeWidth={3} />}
                        </span>
                        <div className="fu-set-check-copy">
                          <b>{isAr ? opt.ar : opt.en}</b>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <label className="fu-set-field">
                  <span>{t('Custom Restrictions & Forbidden Promises', 'قيود وتصرفات ممنوعة إضافية')}</span>
                  <textarea
                    className="fu-set-textarea"
                    rows={3}
                    value={draft.messaging_safety.custom_restrictions}
                    onChange={e =>
                      setDraft(prev => ({
                        ...prev,
                        messaging_safety: {
                          ...prev.messaging_safety,
                          custom_restrictions: e.target.value,
                        },
                      }))
                    }
                    placeholder={t(
                      'e.g. Never promise same-day delivery outside Cairo. Never mention competitor names.',
                      'مثال: لا تعد بالتوصيل في نفس اليوم خارج القاهرة. لا تذكر أسماء المنافسين.',
                    )}
                  />
                </label>
              </div>

              <div className="fu-set-tip">
                <span className="fu-set-tip-icon" aria-hidden="true">
                  <Lightbulb size={18} />
                </span>
                <div>
                  <b>{t('Tip', 'نصيحة')}</b>
                  <p>
                    {t(
                      'Safety rules and opt-out protection are enforced automatically before every AI response to keep your brand and Meta accounts safe.',
                      'تُطبّق قواعد الأمان وطلبات إيقاف الرسائل تلقائياً قبل كل رد لحماية علامتك التجارية وحسابات Meta.',
                    )}
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
};

export default FollowUpSettingsTab;
