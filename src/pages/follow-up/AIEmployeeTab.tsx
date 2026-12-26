import React from 'react';
import { createPortal } from 'react-dom';
import { useSelector } from 'react-redux';
import {
  BarChart3,
  CalendarCheck,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  Globe2,
  Layers,
  Loader2,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Paperclip,
  Pencil,
  Send,
  SlidersHorizontal,
  SquarePen,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  gosApi,
  type EmployeeChatMessage,
  type EmployeeLearningItem,
  type FollowUpOverviewData,
  type GosAssistant,
} from '../../backend/gosApi';
import { translateText, uiDirection, useUILanguage } from '../../i18n/display';
import type { RootState } from '../../store';
import { showToast } from '../../utils/toast';
import './follow-up-overview.css';

const warmEmployeeChatCache = new Map<
  string,
  { messages: EmployeeChatMessage[]; learning_history: EmployeeLearningItem[] }
>();

const OPTION_AR_LABELS: Record<string, string> = {
  'Sales & Support': 'المبيعات والدعم',
  'Sales Assistant': 'مساعد مبيعات',
  'Customer Support': 'دعم العملاء',
  'Appointment Booking': 'حجز المواعيد',
  'Lead Qualification': 'تأهيل العملاء',
  'Helpful business assistant': 'مساعد أعمال ذكي',
  'Arabic & English': 'العربية والإنجليزية',
  'Auto-detect Arabic / English': 'تلقائي (عربي / إنجليزي)',
  Arabic: 'العربية',
  English: 'الإنجليزية',
  Dutch: 'الهولندية',
  German: 'الألمانية',
  'Friendly & Professional': 'ودي واحترافي',
  'Friendly and professional': 'ودي واحترافي',
  Friendly: 'ودي',
  'Formal & Concise': 'رسمي ومختصر',
  'Warm & Consultative': 'دافئ واستشاري',
  'Energetic & Sales-focused': 'حماسي وبيعي',
  '24/7': '24/7 (طوال اليوم)',
  '9 AM – 5 PM': '9 ص – 5 م',
  '9 AM – 9 PM': '9 ص – 9 م',
  '10 AM – 10 PM': '10 ص – 10 م',
  'Weekdays only': 'أيام العمل فقط',
  Appointments: 'حجز المواعيد',
  'Lead qualification': 'تأهيل العملاء',
  'Sales & conversions': 'المبيعات والتحويلات',
  'Customer support': 'دعم العملاء',
  'Product support': 'دعم المنتجات',
  'Customer retention': 'الاحتفاظ بالعملاء',
};

const localizeOption = (value: string, isAr: boolean): string =>
  isAr ? OPTION_AR_LABELS[value] ?? translateText(value) : translateText(value);

type Props = {
  assistant: GosAssistant;
  overview: FollowUpOverviewData;
  activeChannelCount: number;
  userInitials: string;
  onUpdateAssistant: (patch: Partial<GosAssistant>) => Promise<boolean>;
  onAssistantReplaced: () => void;
  onOpenOverview: () => void;
};

const ROLE_OPTIONS = [
  'Sales & Support',
  'Sales Assistant',
  'Customer Support',
  'Appointment Booking',
  'Lead Qualification',
];

const LANGUAGE_OPTIONS = [
  'Arabic & English',
  'Auto-detect Arabic / English',
  'Arabic',
  'English',
  'Dutch',
  'German',
];

const TONE_OPTIONS = [
  'Friendly & Professional',
  'Friendly',
  'Formal & Concise',
  'Warm & Consultative',
  'Energetic & Sales-focused',
];

const WORKING_HOURS_OPTIONS = [
  '24/7',
  '9 AM – 5 PM',
  '9 AM – 9 PM',
  '10 AM – 10 PM',
  'Weekdays only',
];

const MiniRobot: React.FC<{ size?: number }> = ({ size = 48 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="fu-emp-shell" x1="10%" y1="5%" x2="90%" y2="100%">
        <stop stopColor="#ffffff" />
        <stop offset="0.6" stopColor="#eef2ff" />
        <stop offset="1" stopColor="#cbd5e1" />
      </linearGradient>
      <linearGradient id="fu-emp-face" x1="10%" y1="0" x2="90%" y2="100%">
        <stop stopColor="#1e293b" />
        <stop offset="1" stopColor="#0f172a" />
      </linearGradient>
    </defs>
    <path d="M32 6v6" stroke="#94a3b8" strokeWidth="3" strokeLinecap="round" />
    <circle cx="32" cy="5.5" r="3" fill="#7c3aed" />
    <rect x="6" y="26" width="6" height="14" rx="3" fill="#cbd5e1" />
    <rect x="52" y="26" width="6" height="14" rx="3" fill="#cbd5e1" />
    <rect x="10" y="14" width="44" height="39" rx="15" fill="url(#fu-emp-shell)" stroke="#e2e8f0" />
    <rect x="15" y="21" width="34" height="24" rx="9" fill="url(#fu-emp-face)" />
    <ellipse cx="24" cy="32" rx="3.4" ry="4" fill="#67e8f9" />
    <ellipse cx="40" cy="32" rx="3.4" ry="4" fill="#67e8f9" />
    <circle cx="25" cy="31" r="1.1" fill="#ffffff" />
    <circle cx="41" cy="31" r="1.1" fill="#ffffff" />
    <path d="M25 39.5c3.5 2.5 10.5 2.5 14 0" stroke="#94a3b8" strokeWidth="1.8" strokeLinecap="round" fill="none" />
  </svg>
);

const EmployeeAvatar: React.FC<{ url?: string | null; name: string; size?: number; className?: string }> = ({
  url,
  name,
  size = 76,
  className = '',
}) => {
  if (url) {
    return (
      <img
        src={url}
        alt={name}
        className={`fu-emp-avatar-img ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className={`fu-emp-avatar-robot ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <MiniRobot size={Math.round(size * 0.8)} />
    </span>
  );
};

const formatChatTime = (iso: string, isAr: boolean): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', { hour: 'numeric', minute: '2-digit' });
};

const formatLearningTime = (iso: string, isAr: boolean): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const locale = isAr ? 'ar-EG' : 'en-US';
  const timeStr = d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return isAr ? `اليوم، ${timeStr}` : `Today, ${timeStr}`;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === y.getFullYear() &&
    d.getMonth() === y.getMonth() &&
    d.getDate() === y.getDate();
  if (isYesterday) return isAr ? `أمس، ${timeStr}` : `Yesterday, ${timeStr}`;
  return `${d.toLocaleDateString(locale, { month: 'short', day: 'numeric' })}, ${timeStr}`;
};

const DeltaPill: React.FC<{ value: number | null }> = ({ value }) => {
  if (value === null || !Number.isFinite(value)) return null;
  if (value > 0) {
    return (
      <span className="fu-delta-pill">
        <TrendingUp size={9.5} strokeWidth={2.5} />+{value}%
      </span>
    );
  }
  if (value < 0) {
    return (
      <span className="fu-delta-pill is-negative">
        <TrendingDown size={9.5} strokeWidth={2.5} />{value}%
      </span>
    );
  }
  return <span className="fu-delta-pill is-flat">0%</span>;
};

export const AIEmployeeTab: React.FC<Props> = ({
  assistant,
  overview,
  activeChannelCount,
  userInitials,
  onUpdateAssistant,
  onAssistantReplaced,
  onOpenOverview,
}) => {
  const lang = useUILanguage();
  const isAr = lang.startsWith('ar');
  const dir = uiDirection();
  const t = React.useCallback((en: string, ar: string) => (isAr ? ar : translateText(en)), [isAr, lang]);

  const rawAssistantName = (assistant.name || '').trim();
  const employeeName = !rawAssistantName || rawAssistantName === 'GOS Assistant' ? 'Upklick' : rawAssistantName;
  const employeeRole = assistant.role || 'Sales & Support';
  const employeeLanguage = assistant.language || 'Arabic & English';
  const employeeTone = assistant.tone || 'Friendly & Professional';
  const employeeHours = assistant.working_hours || '24/7';
  const defaultBio = t(
    'Your AI sales & support employee. It talks to leads, answers questions, books appointments, and helps turn conversations into customers.',
    'موظف المبيعات والدعم الذكي الخاص بك. يتحدث مع العملاء المحتملين، يجيب عن الأسئلة، يحجز المواعيد، ويحول المحادثات إلى عملاء فعليين.',
  );
  const employeeBio = (assistant.bio || '').trim() || defaultBio;

  // Profile / avatar state
  const avatarInputRef = React.useRef<HTMLInputElement>(null);
  const [avatarBusy, setAvatarBusy] = React.useState(false);
  const [savingField, setSavingField] = React.useState<string | null>(null);
  const [bioEditing, setBioEditing] = React.useState(false);
  const [bioDraft, setBioDraft] = React.useState(assistant.bio || '');
  const [editOpen, setEditOpen] = React.useState(false);
  const [editForm, setEditForm] = React.useState({
    name: employeeName,
    role: employeeRole,
    language: employeeLanguage,
    tone: employeeTone,
    working_hours: employeeHours,
    goal: assistant.goal || 'Appointments',
    bio: assistant.bio || '',
    custom_instructions: assistant.custom_instructions || '',
    use_emojis: assistant.use_emojis !== false,
  });
  const [editSaving, setEditSaving] = React.useState(false);

  // Employee Chat state (warm-cached per auth scope to prevent spinner flash on tab switch)
  const chatScopeKey = useSelector((s: RootState) => `${s.auth.user?.id ?? ''}:${s.auth.tenant?.id ?? ''}`);
  const initialChatCache = warmEmployeeChatCache.get(chatScopeKey);
  const [messages, setMessages] = React.useState<EmployeeChatMessage[]>(() => initialChatCache?.messages ?? []);
  const [learningHistory, setLearningHistory] = React.useState<EmployeeLearningItem[]>(() => initialChatCache?.learning_history ?? []);
  const [chatLoading, setChatLoading] = React.useState(() => !initialChatCache);
  const [sending, setSending] = React.useState(false);
  const [clearing, setClearing] = React.useState(false);
  const [draft, setDraft] = React.useState('');
  const [pendingFile, setPendingFile] = React.useState<File | null>(null);
  const [pendingPreview, setPendingPreview] = React.useState<string | null>(null);
  const [fullscreen, setFullscreen] = React.useState(false);
  const [historyOpen, setHistoryOpen] = React.useState(false);

  // Voice recording state
  const [recording, setRecording] = React.useState(false);
  const [transcribing, setTranscribing] = React.useState(false);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const chatScrollRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    setBioDraft(assistant.bio || '');
  }, [assistant.bio]);

  React.useEffect(() => {
    const controller = new AbortController();
    const warm = warmEmployeeChatCache.get(chatScopeKey);
    if (warm) {
      setMessages(warm.messages);
      setLearningHistory(warm.learning_history);
      setChatLoading(false);
    } else {
      setChatLoading(true);
    }
    gosApi
      .employeeChat(controller.signal)
      .then(data => {
        if (controller.signal.aborted) return;
        const nextMsgs = Array.isArray(data.messages) ? data.messages : [];
        const nextHistory = Array.isArray(data.learning_history) ? data.learning_history : [];
        warmEmployeeChatCache.set(chatScopeKey, { messages: nextMsgs, learning_history: nextHistory });
        setMessages(nextMsgs);
        setLearningHistory(nextHistory);
      })
      .catch(() => {
        // Leave empty ready state if route is not yet deployed.
      })
      .finally(() => {
        if (!controller.signal.aborted) setChatLoading(false);
      });
    return () => controller.abort();
  }, [chatScopeKey]);

  React.useEffect(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length, sending, fullscreen]);

  React.useEffect(() => {
    if (!pendingFile || !pendingFile.type.startsWith('image/')) {
      setPendingPreview(null);
      return;
    }
    const url = URL.createObjectURL(pendingFile);
    setPendingPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingFile]);

  React.useEffect(() => {
    return () => {
      recorderRef.current?.stop();
      streamRef.current?.getTracks().forEach(tr => tr.stop());
    };
  }, []);

  const openEditModal = () => {
    setEditForm({
      name: employeeName,
      role: assistant.role || 'Sales & Support',
      language: assistant.language || 'Arabic & English',
      tone: assistant.tone || 'Friendly & Professional',
      working_hours: assistant.working_hours || '24/7',
      goal: assistant.goal || 'Appointments',
      bio: assistant.bio || '',
      custom_instructions: assistant.custom_instructions || '',
      use_emojis: assistant.use_emojis !== false,
    });
    setEditOpen(true);
  };

  const handleQuickPatch = async (field: string, patch: Partial<GosAssistant>) => {
    setSavingField(field);
    const ok = await onUpdateAssistant(patch);
    setSavingField(null);
    if (ok) {
      showToast.success(t('Employee settings updated.', 'تم تحديث بيانات الموظف بنجاح.'));
    }
  };

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) {
      showToast.error(t('Choose a PNG, JPG, or WebP image.', 'اختر صورة بصيغة PNG أو JPG أو WebP.'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast.error(t('Image must be 5 MB or smaller.', 'يجب ألا يتجاوز حجم الصورة 5 ميجابايت.'));
      return;
    }
    setAvatarBusy(true);
    try {
      await gosApi.uploadAssistantAvatar(file);
      onAssistantReplaced();
      showToast.success(t('Profile photo updated.', 'تم تحديث صورة الموظف الذكي.'));
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : t('Could not upload image.', 'تعذّر رفع الصورة.'));
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarBusy(true);
    try {
      await gosApi.deleteAssistantAvatar();
      onAssistantReplaced();
      showToast.success(t('Profile photo removed.', 'تم حذف الصورة.'));
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : t('Could not remove image.', 'تعذّر حذف الصورة.'));
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleSaveBio = async () => {
    setBioEditing(false);
    if (bioDraft.trim() === (assistant.bio || '').trim()) return;
    await handleQuickPatch('bio', { bio: bioDraft.trim() });
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editForm.name.trim()) {
      showToast.error(t('Enter a name for your AI employee.', 'أدخل اسماً للموظف الذكي.'));
      return;
    }
    setEditSaving(true);
    const ok = await onUpdateAssistant({
      name: editForm.name.trim(),
      role: editForm.role.trim() || 'Sales & Support',
      language: editForm.language,
      tone: editForm.tone,
      working_hours: editForm.working_hours,
      goal: editForm.goal,
      bio: editForm.bio.trim(),
      custom_instructions: editForm.custom_instructions.trim(),
      use_emojis: editForm.use_emojis,
    });
    setEditSaving(false);
    if (ok) {
      setEditOpen(false);
      showToast.success(t('AI employee details saved.', 'تم حفظ تفاصيل الموظف الذكي.'));
    }
  };

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? draft).trim();
    if ((!text && !pendingFile) || sending) return;
    const fileToSend = pendingFile;
    if (!overrideText) setDraft('');
    setPendingFile(null);
    setSending(true);
    try {
      const res = await gosApi.sendEmployeeChat(text, fileToSend);
      const nextMsgs = Array.isArray(res.messages) ? res.messages : [];
      const nextHistory = Array.isArray(res.learning_history) ? res.learning_history : [];
      warmEmployeeChatCache.set(chatScopeKey, { messages: nextMsgs, learning_history: nextHistory });
      setMessages(nextMsgs);
      setLearningHistory(nextHistory);
      if (res.assistant?.custom_instructions !== assistant.custom_instructions) {
        onAssistantReplaced();
      }
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : t('Could not send message.', 'تعذّر إرسال الرسالة.'));
      if (!overrideText && text) setDraft(text);
    } finally {
      setSending(false);
    }
  };

  const handleClearChat = async () => {
    if (clearing || messages.length === 0) return;
    setClearing(true);
    try {
      const res = await gosApi.clearEmployeeChat();
      const nextHistory = Array.isArray(res.learning_history) ? res.learning_history : learningHistory;
      warmEmployeeChatCache.set(chatScopeKey, { messages: [], learning_history: nextHistory });
      setMessages([]);
      if (Array.isArray(res.learning_history)) {
        setLearningHistory(res.learning_history);
      }
      showToast.success(t('Chat cleared.', 'تم مسح المحادثة.'));
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : t('Could not clear chat.', 'تعذّر مسح المحادثة.'));
    } finally {
      setClearing(false);
    }
  };

  const toggleRecording = async () => {
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    if (transcribing || sending) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast.error(t('Voice recording is unavailable in this browser.', 'التسجيل الصوتي غير مدعوم في هذا المتصفح.'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find(mt => MediaRecorder.isTypeSupported(mt));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks: BlobPart[] = [];
      recorderRef.current = recorder;

      recorder.ondataavailable = ev => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach(tr => tr.stop());
        streamRef.current = null;
        recorderRef.current = null;
        setRecording(false);
        const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
        if (blob.size < 200) return;
        setTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const s = typeof reader.result === 'string' ? reader.result : '';
              resolve(s.includes(',') ? s.split(',')[1] : s);
            };
            reader.onerror = () => reject(new Error('Could not read audio'));
            reader.readAsDataURL(blob);
          });
          const ext = mimeType?.includes('mp4') ? 'mp4' : mimeType?.includes('ogg') ? 'ogg' : 'webm';
          const out = await gosApi.transcribeCopilotAudio({
            audio: base64,
            format: ext,
            language: isAr ? 'ar' : 'en',
          });
          if (out.transcript?.trim()) {
            setDraft(prev => (prev ? `${prev} ${out.transcript.trim()}` : out.transcript.trim()));
          }
        } catch (err) {
          showToast.error(err instanceof Error ? err.message : t('Could not transcribe voice note.', 'تعذّر تحويل الصوت إلى نص.'));
        } finally {
          setTranscribing(false);
        }
      };
      recorder.start();
      setRecording(true);
    } catch {
      showToast.error(t('Microphone permission denied.', 'تم رفض إذن الميكروفون.'));
    }
  };

  const localizedLearningTitle = (item: EmployeeLearningItem) => {
    if (item.kind === 'knowledge_updated') return t('Knowledge updated', 'تم تحديث المعرفة');
    if (item.kind === 'trained_from_chat') return t('Trained from conversation', 'تم التدريب من المحادثة');
    return t('Learning in progress', 'جارٍ التعلم والتحليل');
  };

  const localizedLearningDetail = (item: EmployeeLearningItem) => {
    if (item.kind === 'analyzing_conversations') {
      const n = Number(item.meta?.count ?? 0);
      return isAr ? `تحليل ${n} محادثات جديدة` : `Analyzing ${n} new conversations`;
    }
    return item.detail;
  };

  const roleOpts = Array.from(new Set([employeeRole, ...ROLE_OPTIONS]));
  const langOpts = Array.from(new Set([employeeLanguage, ...LANGUAGE_OPTIONS]));
  const toneOpts = Array.from(new Set([employeeTone, ...TONE_OPTIONS]));
  const hourOpts = Array.from(new Set([employeeHours, ...WORKING_HOURS_OPTIONS]));

  const starterChips = [
    t('Can you tell me about our current offer?', 'هل يمكنك إخباري عن العرض الحالي؟'),
    t('Remember: Offer 20% off annual plans', 'تذكر: خصم 20% على الباقة السنوية'),
    t('How do I book an appointment?', 'كيف يمكنني حجز موعد؟'),
  ];

  const chatCardInner = (
    <section className={`fu-card fu-emp-chat-card ${fullscreen ? 'is-fullscreen' : ''}`}>
      <header className="fu-emp-chat-head">
        <div className="fu-emp-chat-title-wrap">
          <MessageSquare size={18} strokeWidth={2.2} className="fu-emp-chat-icon" />
          <div>
            <h2>{isAr ? `تحدث مع ${employeeName}` : `Talk to ${employeeName}`}</h2>
            <p>
              {t(
                'Have a conversation, test responses, or give new instructions.',
                'تحدث معه، اختبر ردوده، أو أعطه تعليمات جديدة مباشرة.',
              )}
            </p>
          </div>
        </div>
        <div className="fu-emp-chat-head-actions">
          <button
            type="button"
            className="fu-emp-clear-btn"
            disabled={clearing || messages.length === 0}
            onClick={() => void handleClearChat()}
          >
            <Trash2 size={13} />
            <span>{t('Clear Chat', 'مسح المحادثة')}</span>
          </button>
          <button
            type="button"
            className="fu-emp-expand-btn"
            aria-label={fullscreen ? t('Exit fullscreen', 'إغلاق ملء الشاشة') : t('Expand chat', 'توسيع المحادثة')}
            onClick={() => setFullscreen(v => !v)}
          >
            {fullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </div>
      </header>

      <div className="fu-emp-chat-messages" ref={chatScrollRef}>
        {chatLoading ? (
          <div className="fu-emp-chat-empty">
            <Loader2 size={22} className="animate-spin text-violet-500" />
            <span>{t('Loading conversation…', 'جارٍ تحميل المحادثة…')}</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="fu-emp-chat-empty">
            <EmployeeAvatar url={assistant.avatar_url} name={employeeName} size={62} />
            <b>{isAr ? `مرحباً! أنا ${employeeName}` : `Hi! I'm ${employeeName}`}</b>
            <span>
              {t(
                'Ask a real customer question to verify my answers, or write "Remember: ..." to teach me a new rule.',
                'اسألني سؤالاً حقيقياً للتأكد من ردودي، أو اكتب «تذكر: ...» لتعليمي قاعدة جديدة فوراً.',
              )}
            </span>
            <div className="fu-emp-starter-chips">
              {starterChips.map(chip => (
                <button key={chip} type="button" onClick={() => void handleSend(chip)}>
                  {chip}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map(msg => {
            const isUser = msg.role === 'user';
            return (
              <div key={msg.id} className={`fu-emp-msg-row ${isUser ? 'is-user' : 'is-bot'}`}>
                {!isUser && (
                  <EmployeeAvatar
                    url={assistant.avatar_url}
                    name={employeeName}
                    size={30}
                    className="fu-emp-msg-avatar"
                  />
                )}
                <div className="fu-emp-msg-col">
                  <div className={`fu-emp-bubble ${isUser ? 'is-user' : 'is-bot'}`}>
                    {msg.attachment && (
                      <div className="fu-emp-msg-attachment">
                        {msg.attachment.is_image && msg.attachment.preview_url ? (
                          <img src={msg.attachment.preview_url} alt={msg.attachment.name} />
                        ) : (
                          <span className="fu-emp-file-chip">
                            <FileText size={13} />
                            <span>{msg.attachment.name}</span>
                          </span>
                        )}
                      </div>
                    )}
                    <div className="fu-emp-bubble-text">
                      {!isUser && msg.badge === 'confirmed' && (
                        <CheckCircle2 size={15} className="fu-emp-confirm-icon" aria-hidden="true" />
                      )}
                      <span>{msg.content}</span>
                    </div>
                  </div>
                  <time className="fu-emp-msg-time">{formatChatTime(msg.created_at, isAr)}</time>
                </div>
                {isUser && <span className="fu-emp-user-avatar" aria-hidden="true">{userInitials}</span>}
              </div>
            );
          })
        )}

        {sending && (
          <div className="fu-emp-msg-row is-bot">
            <EmployeeAvatar url={assistant.avatar_url} name={employeeName} size={30} className="fu-emp-msg-avatar" />
            <div className="fu-emp-msg-col">
              <div className="fu-emp-bubble is-bot fu-emp-typing">
                <span />
                <span />
                <span />
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="fu-emp-composer-wrap">
        {pendingFile && (
          <div className="fu-emp-pending-file">
            {pendingPreview ? (
              <img src={pendingPreview} alt={pendingFile.name} />
            ) : (
              <FileText size={14} />
            )}
            <span className="truncate">{pendingFile.name}</span>
            <button type="button" onClick={() => setPendingFile(null)} aria-label={t('Remove attachment', 'إزالة المرفق')}>
              <X size={13} />
            </button>
          </div>
        )}
        <form
          className="fu-emp-composer"
          onSubmit={e => {
            e.preventDefault();
            void handleSend();
          }}
        >
          <input
            type="text"
            value={draft}
            disabled={sending}
            onChange={e => setDraft(e.target.value)}
            placeholder={
              recording
                ? t('Listening… click mic to stop', 'جارٍ التسجيل… اضغط الميكروفون للإيقاف')
                : transcribing
                  ? t('Transcribing voice note…', 'جارٍ تحويل الصوت إلى نص…')
                  : isAr
                    ? `اكتب رسالة إلى ${employeeName}...`
                    : `Type a message to ${employeeName}...`
            }
          />
          <input
            ref={fileInputRef}
            type="file"
            hidden
            accept=".jpg,.jpeg,.png,.webp,.pdf,.txt,.md,.csv,.docx,.json"
            onChange={e => {
              const f = e.target.files?.[0];
              if (f) {
                if (f.size > 10 * 1024 * 1024) {
                  showToast.error(t('Attachment must be 10 MB or smaller.', 'يجب ألا يتجاوز حجم المرفق 10 ميجابايت.'));
                } else {
                  setPendingFile(f);
                }
              }
              e.target.value = '';
            }}
          />
          <button
            type="button"
            className={`fu-emp-tool-btn ${recording ? 'is-recording' : ''}`}
            disabled={transcribing || sending}
            onClick={() => void toggleRecording()}
            aria-label={recording ? t('Stop recording', 'إيقاف التسجيل') : t('Record voice message', 'تسجيل رسالة صوتية')}
          >
            {transcribing ? (
              <Loader2 size={16} className="animate-spin" />
            ) : recording ? (
              <MicOff size={16} />
            ) : (
              <Mic size={16} />
            )}
          </button>
          <button
            type="button"
            className="fu-emp-tool-btn"
            disabled={sending}
            onClick={() => fileInputRef.current?.click()}
            aria-label={t('Attach file or image', 'إرفاق ملف أو صورة')}
          >
            <Paperclip size={16} />
          </button>
          <button
            type="submit"
            className="fu-emp-send-btn"
            disabled={sending || (!draft.trim() && !pendingFile)}
            aria-label={t('Send message', 'إرسال الرسالة')}
          >
            {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          </button>
        </form>
      </div>
    </section>
  );

  return (
    <div dir={dir} className="fu-emp-grid">
      {/* Column 1: AI Employee Profile Card */}
      <section className="fu-card fu-emp-profile-card">
        <div className="fu-emp-profile-top">
          <div className="fu-emp-avatar-wrap">
            <EmployeeAvatar url={assistant.avatar_url} name={employeeName} size={78} />
            <input
              ref={avatarInputRef}
              type="file"
              hidden
              accept="image/png,image/jpeg,image/webp"
              onChange={e => {
                void handleAvatarUpload(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className="fu-emp-camera-btn"
              disabled={avatarBusy}
              onClick={() => avatarInputRef.current?.click()}
              aria-label={t('Upload employee photo', 'رفع صورة الموظف الذكي')}
              title={t('Upload photo', 'رفع صورة')}
            >
              {avatarBusy ? <Loader2 size={12} className="animate-spin" /> : <Camera size={12} />}
            </button>
          </div>

          <div className="fu-emp-identity">
            <div className="fu-emp-name-row">
              <h2>{employeeName}</h2>
            </div>
            <span className="fu-emp-role-pill">{t('AI Employee', 'موظف ذكاء اصطناعي')}</span>
            <span className={`fu-emp-status ${assistant.live_enabled && activeChannelCount > 0 ? 'is-active' : 'is-paused'}`}>
              <i />
              {assistant.live_enabled && activeChannelCount > 0 ? t('Active', 'نشط') : t('Paused', 'متوقف')}
            </span>
            <small className="fu-emp-channels-note">
              {isAr
                ? `يعمل على ${activeChannelCount} ${activeChannelCount === 1 ? 'قناة' : 'قنوات'}`
                : `Working on ${activeChannelCount} ${activeChannelCount === 1 ? 'channel' : 'channels'}`}
            </small>
          </div>
        </div>

        <div className="fu-emp-bio-wrap">
          {bioEditing ? (
            <div className="fu-emp-bio-edit">
              <textarea
                rows={3}
                value={bioDraft}
                maxLength={500}
                autoFocus
                onChange={e => setBioDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Escape') {
                    setBioDraft(assistant.bio || '');
                    setBioEditing(false);
                  }
                }}
                placeholder={defaultBio}
              />
              <div className="fu-emp-bio-actions">
                <button type="button" onClick={() => setBioEditing(false)}>{t('Cancel', 'إلغاء')}</button>
                <button type="button" className="is-save" onClick={() => void handleSaveBio()}>{t('Save', 'حفظ')}</button>
              </div>
            </div>
          ) : (
            <div className="fu-emp-bio-row">
              <p>{employeeBio}</p>
              <button
                type="button"
                className="fu-emp-bio-pencil"
                onClick={() => {
                  setBioDraft(assistant.bio || '');
                  setBioEditing(true);
                }}
                aria-label={t('Edit description', 'تعديل الوصف')}
              >
                <Pencil size={13} />
              </button>
            </div>
          )}
        </div>

        <div className="fu-emp-config-list">
          <label className="fu-emp-config-row">
            <span className="fu-emp-config-label">
              <Users size={15} />
              <span>{t('Role', 'الدور الوظيفي')}</span>
            </span>
            <select
              value={employeeRole}
              disabled={savingField === 'role'}
              onChange={e => void handleQuickPatch('role', { role: e.target.value })}
            >
              {roleOpts.map(opt => (
                <option key={opt} value={opt}>{localizeOption(opt, isAr)}</option>
              ))}
            </select>
          </label>

          <label className="fu-emp-config-row">
            <span className="fu-emp-config-label">
              <Globe2 size={15} />
              <span>{t('Language', 'اللغة')}</span>
            </span>
            <select
              value={employeeLanguage}
              disabled={savingField === 'language'}
              onChange={e => void handleQuickPatch('language', { language: e.target.value })}
            >
              {langOpts.map(opt => (
                <option key={opt} value={opt}>{localizeOption(opt, isAr)}</option>
              ))}
            </select>
          </label>

          <label className="fu-emp-config-row">
            <span className="fu-emp-config-label">
              <SlidersHorizontal size={15} />
              <span>{t('Tone of Voice', 'أسلوب الرد')}</span>
            </span>
            <select
              value={employeeTone}
              disabled={savingField === 'tone'}
              onChange={e => void handleQuickPatch('tone', { tone: e.target.value })}
            >
              {toneOpts.map(opt => (
                <option key={opt} value={opt}>{localizeOption(opt, isAr)}</option>
              ))}
            </select>
          </label>

          <label className="fu-emp-config-row">
            <span className="fu-emp-config-label">
              <Clock size={15} />
              <span>{t('Working Hours', 'ساعات العمل')}</span>
            </span>
            <select
              value={employeeHours}
              disabled={savingField === 'working_hours'}
              onChange={e => void handleQuickPatch('working_hours', { working_hours: e.target.value })}
            >
              {hourOpts.map(opt => (
                <option key={opt} value={opt}>{localizeOption(opt, isAr)}</option>
              ))}
            </select>
          </label>
        </div>

        <button type="button" className="fu-emp-edit-btn" onClick={openEditModal}>
          <SquarePen size={15} />
          <span>{t('Edit Employee Details', 'تعديل بيانات الموظف')}</span>
        </button>
      </section>

      {/* Column 2: Talk to Employee Interactive Chat */}
      {fullscreen
        ? createPortal(
            <div dir={dir} className="fu-emp-fullscreen-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setFullscreen(false); }}>
              {chatCardInner}
            </div>,
            document.body,
          )
        : chatCardInner}

      {/* Column 3: Performance (2x2) + Development & Learning */}
      <div className="fu-emp-right-rail">
        <section className="fu-card fu-emp-perf-card">
          <div className="fu-card-head">
            <button type="button" className="fu-emp-perf-head-btn" onClick={onOpenOverview}>
              <BarChart3 size={17} strokeWidth={2.2} />
              <b>{t('Performance', 'الأداء')}</b>
              <span>({isAr ? `بيانات مساحة العمل · نشاط ${overview.days} أيام` : `Workspace · ${overview.days}d activity`})</span>
            </button>
            <button
              type="button"
              className="fu-emp-perf-arrow"
              onClick={onOpenOverview}
              aria-label={t('Open full overview', 'عرض نظرة عامة كاملة')}
            >
              <ChevronRight size={16} style={isAr ? { transform: 'scaleX(-1)' } : undefined} />
            </button>
          </div>

          <div className="fu-emp-kpi-2x2">
            <div className="fu-emp-mini-kpi">
              <span className="fu-kpi-icon is-violet"><MessageSquare size={17} /></span>
              <div>
                <b>{overview.kpis.conversations.toLocaleString(isAr ? 'ar-EG' : 'en-US')}</b>
                <span className="fu-emp-mini-sub">
                  <span>{t('Conversations', 'المحادثات')}</span>
                  <DeltaPill value={overview.kpis.conversations_delta} />
                </span>
              </div>
            </div>

            <div className="fu-emp-mini-kpi">
              <span className="fu-kpi-icon is-purple"><Users size={17} /></span>
              <div>
                <b>{overview.kpis.leads.toLocaleString(isAr ? 'ar-EG' : 'en-US')}</b>
                <span className="fu-emp-mini-sub">
                  <span>{t('Leads', 'عملاء محتملون')}</span>
                  <DeltaPill value={overview.kpis.leads_delta} />
                </span>
              </div>
            </div>

            <div className="fu-emp-mini-kpi">
              <span className="fu-kpi-icon is-green"><CalendarCheck size={17} /></span>
              <div>
                <b>{overview.kpis.appointments.toLocaleString(isAr ? 'ar-EG' : 'en-US')}</b>
                <span className="fu-emp-mini-sub">
                  <span>{t('Appointments', 'المواعيد')}</span>
                  <DeltaPill value={overview.kpis.appointments_delta} />
                </span>
              </div>
            </div>

            <div className="fu-emp-mini-kpi">
              <span className="fu-kpi-icon is-violet"><Layers size={17} /></span>
              <div>
                <b>{overview.kpis.sales.toLocaleString(isAr ? 'ar-EG' : 'en-US')}</b>
                <span className="fu-emp-mini-sub">
                  <span>{t('Sales', 'المبيعات')}</span>
                  <DeltaPill value={overview.kpis.sales_delta} />
                </span>
              </div>
            </div>
          </div>
        </section>

        <section className="fu-card fu-emp-learning-card">
          <div className="fu-card-head">
            <h2 className="fu-card-title">
              <Layers size={17} strokeWidth={2.2} />
              <span>{t('Development & Learning', 'التطوير والتعلم')}</span>
            </h2>
            <button type="button" className="fu-view-all" onClick={() => setHistoryOpen(true)}>
              {t('View History', 'عرض السجل')}
            </button>
          </div>

          <div className="fu-emp-learning-list">
            {learningHistory.length === 0 ? (
              <div className="fu-recent-empty">
                <Layers size={20} />
                <span>{t('No learning updates yet. Train knowledge or send "Remember: ..." in chat.', 'لا توجد تحديثات تعلم بعد. أضف معرفة أو اكتب «تذكر: ...» في المحادثة.')}</span>
              </div>
            ) : (
              learningHistory.slice(0, 3).map(item => {
                const isProgress = item.status === 'in_progress';
                return (
                  <div key={item.id} className="fu-emp-learning-row">
                    <span className={`fu-emp-learning-icon ${isProgress ? 'is-progress' : 'is-done'}`} aria-hidden="true">
                      {isProgress ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={15} />}
                    </span>
                    <div className="fu-emp-learning-copy">
                      <b>{localizedLearningTitle(item)}</b>
                      <span>{localizedLearningDetail(item)}</span>
                    </div>
                    {isProgress ? (
                      <span className="fu-emp-progress-pill">{t('In Progress', 'جارٍ الآن')}</span>
                    ) : (
                      <time>{formatLearningTime(item.created_at, isAr)}</time>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Edit Employee Details Modal */}
      {editOpen &&
        createPortal(
          <div dir={dir} className="fu-emp-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setEditOpen(false); }}>
            <form className="fu-emp-modal" onSubmit={handleEditSubmit} onMouseDown={e => e.stopPropagation()}>
              <div className="fu-emp-modal-head">
                <div>
                  <h3>{t('Edit AI Employee Details', 'تعديل بيانات الموظف الذكي')}</h3>
                  <p>{t('Customize name, photo, tone, working hours, and live instructions.', 'خصص الاسم والصورة وأسلوب الرد وساعات العمل والتعليمات.')}</p>
                </div>
                <button type="button" className="fu-emp-modal-close" onClick={() => setEditOpen(false)} aria-label={t('Close', 'إغلاق')}>
                  <X size={18} />
                </button>
              </div>

              <div className="fu-emp-modal-body">
                <div className="fu-emp-modal-avatar-row">
                  <EmployeeAvatar url={assistant.avatar_url} name={editForm.name} size={62} />
                  <div className="fu-emp-modal-avatar-actions">
                    <button type="button" disabled={avatarBusy} onClick={() => avatarInputRef.current?.click()}>
                      <Camera size={14} />
                      <span>{t('Change Photo', 'تغيير الصورة')}</span>
                    </button>
                    {assistant.avatar_url && (
                      <button type="button" className="is-danger" disabled={avatarBusy} onClick={() => void handleRemoveAvatar()}>
                        <Trash2 size={14} />
                        <span>{t('Remove', 'حذف')}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="fu-emp-modal-grid">
                  <label>
                    <span>{t('Employee Name', 'اسم الموظف')}</span>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={editForm.name}
                      onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))}
                      placeholder="Upklick"
                    />
                  </label>
                  <label>
                    <span>{t('Role', 'الدور الوظيفي')}</span>
                    <input
                      type="text"
                      maxLength={160}
                      value={editForm.role}
                      onChange={e => setEditForm(f => ({ ...f, role: e.target.value }))}
                    />
                  </label>
                  <label>
                    <span>{t('Language', 'اللغة')}</span>
                    <select value={editForm.language} onChange={e => setEditForm(f => ({ ...f, language: e.target.value }))}>
                      {langOpts.map(opt => <option key={opt} value={opt}>{localizeOption(opt, isAr)}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>{t('Tone of Voice', 'أسلوب الرد')}</span>
                    <select value={editForm.tone} onChange={e => setEditForm(f => ({ ...f, tone: e.target.value }))}>
                      {toneOpts.map(opt => <option key={opt} value={opt}>{localizeOption(opt, isAr)}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>{t('Working Hours', 'ساعات العمل')}</span>
                    <select value={editForm.working_hours} onChange={e => setEditForm(f => ({ ...f, working_hours: e.target.value }))}>
                      {hourOpts.map(opt => <option key={opt} value={opt}>{localizeOption(opt, isAr)}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>{t('Primary Goal', 'الهدف الأساسي')}</span>
                    <select value={editForm.goal} onChange={e => setEditForm(f => ({ ...f, goal: e.target.value }))}>
                      {['Appointments', 'Lead qualification', 'Sales & conversions', 'Customer support'].map(opt => (
                        <option key={opt} value={opt}>{localizeOption(opt, isAr)}</option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="fu-emp-modal-field">
                  <span>{t('Short Bio', 'نبذة عن الموظف')}</span>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={editForm.bio}
                    onChange={e => setEditForm(f => ({ ...f, bio: e.target.value }))}
                    placeholder={defaultBio}
                  />
                </label>

                <label className="fu-emp-modal-field">
                  <span>{t('Custom Instructions (applied to every customer reply)', 'تعليمات خاصة (تُطبق على كل رد للعملاء)')}</span>
                  <textarea
                    rows={3}
                    maxLength={4000}
                    value={editForm.custom_instructions}
                    onChange={e => setEditForm(f => ({ ...f, custom_instructions: e.target.value }))}
                    placeholder={t('e.g. Always greet warmly and mention our 20% annual discount.', 'مثال: رحب بالعميل دائماً واذكر خصم 20% على الاشتراك السنوي.')}
                  />
                </label>

                <label className="fu-emp-modal-check">
                  <input
                    type="checkbox"
                    checked={editForm.use_emojis}
                    onChange={e => setEditForm(f => ({ ...f, use_emojis: e.target.checked }))}
                  />
                  <span>{t('Allow tasteful emojis in replies', 'السماح باستخدام إيموجي خفيف في الردود')}</span>
                </label>
              </div>

              <div className="fu-emp-modal-foot">
                <button type="button" className="fu-emp-btn-ghost" onClick={() => setEditOpen(false)}>
                  {t('Cancel', 'إلغاء')}
                </button>
                <button type="submit" className="fu-emp-btn-primary" disabled={editSaving}>
                  {editSaving ? <Loader2 size={14} className="animate-spin" /> : null}
                  <span>{t('Save Changes', 'حفظ التغييرات')}</span>
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}

      {/* Learning History Modal */}
      {historyOpen &&
        createPortal(
          <div dir={dir} className="fu-emp-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setHistoryOpen(false); }}>
            <div className="fu-emp-modal" onMouseDown={e => e.stopPropagation()}>
              <div className="fu-emp-modal-head">
                <div>
                  <h3>{t('Development & Learning History', 'سجل التطوير والتعلم')}</h3>
                  <p>{t('Knowledge updates, rules learned from chat, and active analysis.', 'تحديثات المعرفة، القواعد المتعلمة من المحادثة، والتحليل الجاري.')}</p>
                </div>
                <button type="button" className="fu-emp-modal-close" onClick={() => setHistoryOpen(false)} aria-label={t('Close', 'إغلاق')}>
                  <X size={18} />
                </button>
              </div>
              <div className="fu-emp-modal-body fu-emp-history-list">
                {learningHistory.length === 0 ? (
                  <p className="text-center text-sm text-slate-500 py-8">
                    {t('No learning activity recorded yet.', 'لا يوجد سجل تعلم حتى الآن.')}
                  </p>
                ) : (
                  learningHistory.map(item => {
                    const isProgress = item.status === 'in_progress';
                    return (
                      <div key={item.id} className="fu-emp-learning-row">
                        <span className={`fu-emp-learning-icon ${isProgress ? 'is-progress' : 'is-done'}`} aria-hidden="true">
                          {isProgress ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={15} />}
                        </span>
                        <div className="fu-emp-learning-copy">
                          <b>{localizedLearningTitle(item)}</b>
                          <span>{localizedLearningDetail(item)}</span>
                        </div>
                        {isProgress ? (
                          <span className="fu-emp-progress-pill">{t('In Progress', 'جارٍ الآن')}</span>
                        ) : (
                          <time>{formatLearningTime(item.created_at, isAr)}</time>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};
