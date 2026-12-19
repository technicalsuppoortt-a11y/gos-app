import React from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCircle2,
  ChevronRight,
  FileText,
  Folder,
  Globe2,
  History,
  Layers,
  Link2,
  Loader2,
  Mic,
  MicOff,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UploadCloud,
  X,
  Zap,
} from 'lucide-react';
import {
  gosApi,
  type GosAssistant,
  type GosSource,
  type GosTraining,
  type KnowledgeActivityItem,
  type KnowledgeCategoryKey,
  type KnowledgeOrigin,
} from '../../backend/gosApi';
import { translateText, uiDirection, useUILanguage } from '../../i18n/display';
import { showToast } from '../../utils/toast';
import './follow-up-overview.css';

type Props = {
  active?: boolean;
  sources: GosSource[];
  loading: boolean;
  error: string;
  refresh: () => void;
  assistant: GosAssistant;
  saving: boolean;
  updateAssistant: (patch: Partial<GosAssistant>) => Promise<boolean>;
  assistantName: string;
  onGoToTest: () => void;
  onOpenOverview: () => void;
};

type InputModalKind = null | 'note' | 'voice' | 'link' | 'website';

const CATEGORY_ORDER: KnowledgeCategoryKey[] = [
  'business_overview',
  'faqs',
  'products_services',
  'sales_objections',
  'offers_pricing',
  'policies_process',
];

const classifyClientCategory = (source: GosSource): KnowledgeCategoryKey => {
  const explicit = (source.category || '').toLowerCase().trim();
  const match = /^\[([^\]]+)\]\s*/.exec(source.name || '');
  const label = explicit || (match ? match[1].toLowerCase().trim() : '');
  if (['offers_pricing', 'offers & pricing', 'offers', 'offer', 'pricing', 'عروض', 'أسعار'].includes(label)) return 'offers_pricing';
  if (['products_services', 'products & services', 'products', 'services', 'منتجات', 'خدمات'].includes(label)) return 'products_services';
  if (['faqs', 'faq', 'questions', 'أسئلة', 'الأسئلة الشائعة'].includes(label)) return 'faqs';
  if (['sales_objections', 'sales & objections', 'sales', 'objections', 'مبيعات', 'اعتراضات'].includes(label)) return 'sales_objections';
  if (['policies_process', 'policies & process', 'policies', 'policy', 'terms', 'سياسات', 'إجراءات'].includes(label)) return 'policies_process';
  if (source.type === 'faq') return 'faqs';
  if (source.type === 'products') return 'products_services';
  const hay = `${source.name || ''} ${source.url || ''}`.toLowerCase();
  if (/offer|price|pricing|discount|plan|package|عرض|سعر|أسعار|خصم|باقة/.test(hay)) return 'offers_pricing';
  if (/product|service|course|program|catalog|منتج|خدمة|كورس|برنامج/.test(hay)) return 'products_services';
  if (/faq|question|q&a|سؤال|أسئلة/.test(hay)) return 'faqs';
  if (/sale|objection|script|pitch|مبيعات|اعتراض/.test(hay)) return 'sales_objections';
  if (/policy|refund|return|terms|rule|instruction|سياسة|استرجاع|شروط|تعليمات/.test(hay)) return 'policies_process';
  return 'business_overview';
};

const displaySourceName = (name: string) => (name || '').replace(/^\[[^\]]+\]\s*/, '');

const formatActivityTime = (iso: string, isAr: boolean): string => {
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

const TrainingRobotMini: React.FC = () => (
  <svg width="46" height="46" viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="fu-kt-rob" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop stopColor="#ffffff" />
        <stop offset="1" stopColor="#dbeafe" />
      </linearGradient>
    </defs>
    <path d="M32 7v5" stroke="#8b5cf6" strokeWidth="3" strokeLinecap="round" />
    <circle cx="32" cy="6" r="3" fill="#7c3aed" />
    <rect x="7" y="25" width="5" height="13" rx="2.5" fill="#c4b5fd" />
    <rect x="52" y="25" width="5" height="13" rx="2.5" fill="#c4b5fd" />
    <rect x="11" y="14" width="42" height="37" rx="14" fill="url(#fu-kt-rob)" stroke="#cbd5e1" />
    <rect x="16" y="21" width="32" height="22" rx="8" fill="#1e1b4b" />
    <ellipse cx="25" cy="31" rx="3" ry="3.6" fill="#67e8f9" />
    <ellipse cx="39" cy="31" rx="3" ry="3.6" fill="#67e8f9" />
    <path d="M26 38c3 2 9 2 12 0" stroke="#94a3b8" strokeWidth="1.6" strokeLinecap="round" fill="none" />
  </svg>
);

export const KnowledgeTrainingTab: React.FC<Props> = ({
  active = true,
  sources,
  loading,
  error,
  refresh,
  assistant,
  saving,
  updateAssistant,
  assistantName,
  onGoToTest,
}) => {
  const lang = useUILanguage();
  const isAr = lang.startsWith('ar');
  const dir = uiDirection();
  const t = React.useCallback((en: string, ar: string) => (isAr ? ar : translateText(en)), [isAr, lang]);

  const rawName = (assistantName || '').trim();
  const aiName = !rawName || rawName === 'GOS Assistant' ? 'Upklick' : rawName;

  const [training, setTraining] = React.useState<GosTraining | null>(null);
  const [trainingTick, setTrainingTick] = React.useState(0);
  const [uploading, setUploading] = React.useState(false);
  const [dragging, setDragging] = React.useState(false);
  const [smoothPct, setSmoothPct] = React.useState(0);
  const [deletingId, setDeletingId] = React.useState('');
  const [clearingAll, setClearingAll] = React.useState(false);
  const [confirmClear, setConfirmClear] = React.useState(false);

  // Modals
  const [inputModal, setInputModal] = React.useState<InputModalKind>(null);
  const [modalCategory, setModalCategory] = React.useState<KnowledgeCategoryKey>('business_overview');
  const [modalTitle, setModalTitle] = React.useState('');
  const [modalContent, setModalContent] = React.useState('');
  const [modalUrl, setModalUrl] = React.useState('');
  const [submittingModal, setSubmittingModal] = React.useState(false);

  // Library & Activity modals
  const [libraryOpen, setLibraryOpen] = React.useState(false);
  const [libraryFilter, setLibraryFilter] = React.useState<'all' | KnowledgeCategoryKey>('all');
  const [librarySearch, setLibrarySearch] = React.useState('');
  const [activityOpen, setActivityOpen] = React.useState(false);

  // Voice recording inside modal
  const [recording, setRecording] = React.useState(false);
  const [transcribing, setTranscribing] = React.useState(false);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const categoryMeta: Record<KnowledgeCategoryKey, { label: string }> = {
    business_overview: { label: t('Business Overview', 'نبذة عن النشاط') },
    products_services: { label: t('Products & Services', 'المنتجات والخدمات') },
    offers_pricing: { label: t('Offers & Pricing', 'العروض والأسعار') },
    faqs: { label: t('FAQs', 'الأسئلة الشائعة') },
    sales_objections: { label: t('Sales & Objections', 'المبيعات والاعتراضات') },
    policies_process: { label: t('Policies & Process', 'السياسات والإجراءات') },
  };

  const hasActiveSources = React.useMemo(
    () => sources.some(s => ['queued', 'processing', 'indexing'].includes(s.status)),
    [sources],
  );

  // Poll /ai/training cleanly only when tab is active or an upload is in flight
  React.useEffect(() => {
    if (!active && !uploading) return undefined;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const loadTraining = async () => {
      try {
        const res = await gosApi.training(controller.signal);
        if (controller.signal.aborted) return;
        const payload: GosTraining = (res as GosTraining & { training?: GosTraining }).training ?? res;
        setTraining(payload);
        const stillActive = (payload.active_count ?? 0) > 0 || hasActiveSources || uploading;
        if (stillActive && (active || uploading)) {
          timer = setTimeout(() => void loadTraining(), 2500);
        }
      } catch {
        // Fallback gracefully to client-derived stats from `sources`.
      }
    };

    void loadTraining();
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [active, hasActiveSources, uploading, sources.length, trainingTick]);

  React.useEffect(() => {
    return () => {
      recorderRef.current?.stop();
      streamRef.current?.getTracks().forEach(tr => tr.stop());
    };
  }, []);

  // Compute live counts, progress & active step (1..5)
  const localCategories = React.useMemo(() => {
    const counts: Record<KnowledgeCategoryKey, number> = {
      business_overview: 0,
      products_services: 0,
      offers_pricing: 0,
      faqs: 0,
      sales_objections: 0,
      policies_process: 0,
    };
    sources.forEach(s => {
      counts[classifyClientCategory(s)]++;
    });
    return counts;
  }, [sources]);

  const categories = training?.categories ?? localCategories;
  const totalItems = training?.total_count ?? sources.length;
  const readyItems = training?.ready_count ?? sources.filter(s => s.status === 'ready').length;
  const activeItems = (training?.active_count ?? sources.filter(s => ['queued', 'processing', 'indexing'].includes(s.status)).length) + (uploading ? 1 : 0);

  const serverPercent = React.useMemo(() => {
    if (typeof training?.embedding_percent === 'number' && Number.isFinite(training.embedding_percent)) {
      return Math.max(0, Math.min(100, Math.round(training.embedding_percent)));
    }
    if (sources.length === 0) return 0;
    const sum = sources.reduce((acc, s) => acc + (s.status === 'ready' ? 100 : Math.max(0, Math.min(99, s.progress_percent || 0))), 0);
    return Math.round(sum / sources.length);
  }, [training?.embedding_percent, sources]);

  // Smooth live animation while training/uploading
  React.useEffect(() => {
    if (!uploading && activeItems === 0) {
      setSmoothPct(readyItems > 0 ? 100 : serverPercent);
      return undefined;
    }
    const id = setInterval(() => {
      setSmoothPct(curr => {
        const ceiling = activeItems > 0 ? Math.max(serverPercent, 88) : 100;
        if (curr >= ceiling) return curr;
        const step = curr < 35 ? 4 : curr < 72 ? 2 : 1;
        return Math.min(ceiling, curr + step);
      });
    }, 180);
    return () => clearInterval(id);
  }, [uploading, activeItems, readyItems, serverPercent]);

  const displayPercent = uploading || activeItems > 0 ? Math.max(12, smoothPct) : (readyItems > 0 ? 100 : 0);

  // Active stage index: 0=Uploaded, 1=Processed, 2=Training, 3=Testing, 4=Live
  const railIndex = React.useMemo(() => {
    if (totalItems === 0 && !uploading) return 0;
    if (uploading) return 0;
    if (activeItems > 0) return displayPercent < 25 ? 1 : 2;
    if (readyItems > 0) return assistant.live_enabled ? 4 : 3;
    return 0;
  }, [totalItems, uploading, activeItems, displayPercent, readyItems, assistant.live_enabled]);

  // Top 5-step banner active step (1..5)
  const activeStep = React.useMemo(() => {
    if (totalItems === 0 && !uploading) return 1;
    if (uploading) return 1;
    if (activeItems > 0) return displayPercent < 30 ? 2 : 3;
    if (readyItems > 0) return assistant.live_enabled ? 5 : 4;
    return 1;
  }, [totalItems, uploading, activeItems, displayPercent, readyItems, assistant.live_enabled]);

  // Activity feed fallback from sources if API hasn't returned recent_activity yet
  const activityItems = React.useMemo<KnowledgeActivityItem[]>(() => {
    if (Array.isArray(training?.recent_activity) && training.recent_activity.length > 0) {
      return training.recent_activity;
    }
    return [...sources]
      .sort((a, b) => String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || '')))
      .slice(0, 12)
      .map(s => {
        const cat = classifyClientCategory(s);
        const isActive = ['queued', 'processing', 'indexing'].includes(s.status);
        const tag: KnowledgeActivityItem['tag'] =
          s.origin === 'voice'
            ? 'voice'
            : s.origin === 'website' || s.origin === 'link' || s.type === 'url'
              ? 'website'
              : cat === 'offers_pricing'
                ? 'offer'
                : cat === 'products_services'
                  ? 'product'
                  : cat === 'faqs'
                    ? 'faq'
                    : cat === 'policies_process'
                      ? 'policy'
                      : cat === 'sales_objections'
                        ? 'sales'
                        : s.type === 'text'
                          ? 'note'
                          : 'document';
        return {
          id: s.id,
          kind: isActive ? 'source_training' : 'source_added',
          title: displaySourceName(s.name),
          detail: s.detail || s.status,
          tag,
          status: isActive ? 'in_progress' : 'done',
          created_at: s.updated_at || s.created_at || new Date().toISOString(),
        };
      });
  }, [training?.recent_activity, sources]);

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const valid: File[] = [];
    for (const file of Array.from(fileList)) {
      if (!/\.(pdf|docx|csv|md|txt|json|pptx)$/i.test(file.name)) {
        showToast.error(`${file.name}: ${t('Supported formats: PDF, DOCX, CSV, TXT, JSON, PPTX.', 'الصيغ المدعومة: PDF, DOCX, CSV, TXT, JSON, PPTX.')}`);
        continue;
      }
      if (!file.size || file.size > 20 * 1024 * 1024) {
        showToast.error(`${file.name}: ${t('Max file size is 20 MB.', 'الحد الأقصى لحجم الملف 20 ميجابايت.')}`);
        continue;
      }
      valid.push(file);
    }
    if (valid.length === 0) return;

    setUploading(true);
    setSmoothPct(12);
    let okCount = 0;
    for (const file of valid) {
      const form = new FormData();
      form.append('name', file.name.replace(/\.[^.]+$/, ''));
      form.append('type', 'file');
      form.append('origin', 'file');
      form.append('category', modalCategory);
      form.append('file', file);
      try {
        await gosApi.uploadSource(form);
        okCount++;
      } catch (e) {
        showToast.error(e instanceof Error ? e.message : t('Upload failed.', 'فشل رفع الملف.'));
      }
    }
    setUploading(false);
    if (okCount > 0) {
      showToast.success(
        isAr ? `تم رفع ${okCount} ملف وجارٍ التدريب الآن.` : `${okCount} file(s) uploaded — training started.`,
      );
      setTrainingTick(v => v + 1);
      refresh();
    }
  };

  const openInputModal = (kind: Exclude<InputModalKind, null>, cat: KnowledgeCategoryKey = 'business_overview') => {
    setModalCategory(cat);
    setModalTitle('');
    setModalContent('');
    setModalUrl('');
    setInputModal(kind);
  };

  const handleSubmitInputModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputModal || submittingModal) return;

    setSubmittingModal(true);
    try {
      const origin: KnowledgeOrigin = inputModal;
      if (inputModal === 'note' || inputModal === 'voice') {
        if (!modalContent.trim()) {
          showToast.error(t('Add content before saving.', 'أضف المحتوى قبل الحفظ.'));
          return;
        }
        await gosApi.uploadSource({
          name: modalTitle.trim() || (inputModal === 'voice' ? t('Voice Knowledge Note', 'ملاحظة صوتية') : t('Business Note', 'ملاحظة عمل')),
          type: 'text',
          category: modalCategory,
          origin,
          content: modalContent.trim(),
        });
      } else {
        const raw = modalUrl.trim();
        if (!raw) {
          showToast.error(t('Enter a valid URL.', 'أدخل رابطاً صحيحاً.'));
          return;
        }
        const normalized = /^https?:\/\//i.test(raw) ? raw.replace(/^http:\/\//i, 'https://') : `https://${raw}`;
        await gosApi.uploadSource({
          name: modalTitle.trim() || normalized.replace(/^https?:\/\//, '').slice(0, 80),
          type: 'url',
          category: modalCategory,
          origin,
          url: normalized,
        });
      }
      setInputModal(null);
      setSmoothPct(18);
      showToast.success(t('Added to knowledge — training in progress.', 'تمت الإضافة للمعرفة — جارٍ التدريب الآن.'));
      setTrainingTick(v => v + 1);
      refresh();
    } catch (err) {
      showToast.error(err instanceof Error ? err.message : t('Could not add knowledge source.', 'تعذّر إضافة مصدر المعرفة.'));
    } finally {
      setSubmittingModal(false);
    }
  };

  const toggleVoiceRecording = async () => {
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    if (transcribing) return;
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
      recorder.ondataavailable = ev => { if (ev.data.size > 0) chunks.push(ev.data); };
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
          const out = await gosApi.transcribeCopilotAudio({ audio: base64, format: ext, language: isAr ? 'ar' : 'en' });
          if (out.transcript?.trim()) {
            setModalContent(prev => (prev ? `${prev}\n${out.transcript.trim()}` : out.transcript.trim()));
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

  const handleDeleteSource = async (id: string) => {
    setDeletingId(id);
    try {
      await gosApi.deleteSource(id);
      showToast.success(t('Source removed.', 'تم حذف المصدر.'));
      setTrainingTick(v => v + 1);
      refresh();
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : t('Could not delete source.', 'تعذّر حذف المصدر.'));
    } finally {
      setDeletingId('');
    }
  };

  const handleClearAll = async () => {
    setClearingAll(true);
    try {
      await gosApi.clearSources();
      setConfirmClear(false);
      showToast.success(t('Knowledge library cleared.', 'تم مسح مكتبة المعرفة.'));
      setTrainingTick(v => v + 1);
      refresh();
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : t('Could not clear library.', 'تعذّر مسح المكتبة.'));
    } finally {
      setClearingAll(false);
    }
  };

  const handleStepClick = (stepNum: number) => {
    if (stepNum === 1) {
      fileInputRef.current?.click();
    } else if (stepNum === 2) {
      setLibraryFilter('all');
      setLibraryOpen(true);
    } else if (stepNum === 3) {
      setTrainingTick(v => v + 1);
      refresh();
      showToast.success(t('Training status refreshed.', 'تم تحديث حالة التدريب.'));
    } else if (stepNum === 4) {
      onGoToTest();
    } else if (stepNum === 5) {
      if (readyItems === 0) {
        showToast.error(t('Add and train at least one ready knowledge source first.', 'أضف ودرّب مصدر معرفة واحداً على الأقل أولاً.'));
        return;
      }
      if (!assistant.live_enabled) {
        void updateAssistant({ live_enabled: true }).then(ok => {
          if (ok) showToast.success(t(`${aiName} is now live!`, `أصبح ${aiName} نشطاً للرد الآن!`));
        });
      } else {
        showToast.success(t(`${aiName} is already live and answering customers.`, `${aiName} نشط ويعمل للرد على العملاء بالفعل.`));
      }
    }
  };

  const statusLabel = (status: string): string => {
    switch (status) {
      case 'ready':
        return t('Ready', 'جاهز');
      case 'queued':
        return t('Queued', 'في الانتظار');
      case 'processing':
        return t('Processing', 'جارٍ المعالجة');
      case 'indexing':
        return t('Indexing', 'جارٍ الفهرسة');
      case 'failed':
        return t('Failed', 'فشل');
      default:
        return translateText(status);
    }
  };

  const topSteps = [
    { num: 1, title: t('Add Knowledge', 'إضافة المعرفة'), desc: t('Upload or write your business info', 'ارفع أو اكتب معلومات نشاطك') },
    { num: 2, title: t('Process & Organize', 'معالجة وتنظيم'), desc: t('Analyze & structure the content', 'تحليل وهيكلة المحتوى') },
    { num: 3, title: isAr ? `تدريب ${aiName}` : `Train ${aiName}`, desc: isAr ? `أضف للمعرفة ودع ${aiName} يتعلم` : `Add to knowledge & let ${aiName} learn` },
    { num: 4, title: t('Test & Refine', 'اختبار وتحسين'), desc: t('Try real questions & improve', 'جرّب أسئلة حقيقية وحسّن الردود') },
    { num: 5, title: t('Go Live', 'التفعيل المباشر'), desc: t('Publish the update & start using it', 'انشر التحديث وابدأ الاستخدام') },
  ];

  const railNodes = [
    t('Uploaded', 'تم الرفع'),
    t('Processed', 'تمت المعالجة'),
    t('Training', 'جارٍ التدريب'),
    t('Testing', 'الاختبار'),
    t('Live', 'مباشر'),
  ];

  const checklistStages = [
    { label: t('Analyzing content', 'تحليل المحتوى'), threshold: 10 },
    { label: t('Extracting key information', 'استخراج المعلومات الأساسية'), threshold: 35 },
    { label: t('Generating Q&A and examples', 'توليد الأسئلة والأمثلة'), threshold: 60 },
    { label: t('Updating knowledge base', 'تحديث قاعدة المعرفة'), threshold: 82 },
    { label: t('Preparing for testing', 'التجهيز للاختبار'), threshold: 96 },
  ];

  const tagLabel = (tag: KnowledgeActivityItem['tag']) => {
    switch (tag) {
      case 'offer': return t('Offer', 'عرض');
      case 'product': return t('Product', 'منتج');
      case 'faq': return t('FAQ', 'سؤال شائع');
      case 'policy': return t('Policy', 'سياسة');
      case 'voice': return t('Voice', 'صوت');
      case 'website': return t('Website', 'موقع');
      case 'note': return t('Note', 'ملاحظة');
      case 'sales': return t('Sales', 'مبيعات');
      case 'auto_learning': return t('Auto Learning', 'تعلم تلقائي');
      default: return t('Document', 'مستند');
    }
  };

  const localizedActivityTitle = (item: KnowledgeActivityItem) => {
    if (item.kind === 'conversation_learning') {
      const n = Number(item.meta?.count ?? item.detail ?? 0);
      return isAr ? `التعلم من المحادثات (${n} عناصر)` : `Training from conversation (${n} items)`;
    }
    return item.title;
  };

  const filteredSources = sources.filter(s => {
    const matchCat = libraryFilter === 'all' || classifyClientCategory(s) === libraryFilter;
    const matchQ = !librarySearch.trim() || s.name.toLowerCase().includes(librarySearch.trim().toLowerCase());
    return matchCat && matchQ;
  });

  const statusHeadline =
    activeItems > 0 || uploading
      ? t('Training in Progress', 'جارٍ التدريب الآن')
      : readyItems > 0 && assistant.live_enabled
        ? t('Live & Ready', 'جاهز ويعمل مباشرة')
        : readyItems > 0
          ? t('Training Complete', 'اكتمل التدريب بنجاح')
          : t('Ready to Learn', 'جاهز لاستقبال المعرفة');

  const statusSub =
    activeItems > 0 || uploading
      ? (isAr ? `يتعلم ${aiName} من ${activeItems} عناصر جديدة...` : `${aiName} is learning from ${activeItems} new ${activeItems === 1 ? 'item' : 'items'}...`)
      : readyItems > 0
        ? (isAr ? `لدى ${aiName} عدد ${readyItems} مصادر معرفة جاهزة.` : `${aiName} has ${readyItems} ready knowledge ${readyItems === 1 ? 'source' : 'sources'}.`)
        : (isAr ? `ارفع ملفات أو أضف ملاحظة لبدء تدريب ${aiName}.` : `Upload files or add a note to start training ${aiName}.`);

  return (
    <div dir={dir} className="fu-kt-root">
      {error && (
        <div className="fu-error-banner" role="alert">
          <span>{error}</span>
          <button type="button" onClick={refresh} disabled={loading}>{t('Retry', 'إعادة المحاولة')}</button>
        </div>
      )}

      {/* Top 5-Step Dynamic Stepper Banner */}
      <nav className="fu-kt-stepper" aria-label={t('Knowledge training steps', 'خطوات تدريب المعرفة')}>
        {topSteps.map((step, idx) => {
          const isActive = activeStep === step.num;
          const isDone = activeStep > step.num || (step.num === 5 && assistant.live_enabled && readyItems > 0);
          return (
            <React.Fragment key={step.num}>
              <button
                type="button"
                className={`fu-kt-step ${isActive ? 'is-active' : ''} ${isDone ? 'is-done' : ''}`}
                disabled={saving && step.num === 5}
                onClick={() => handleStepClick(step.num)}
              >
                <span className="fu-kt-step-num">
                  {isDone && !isActive ? <Check size={13} strokeWidth={3} /> : step.num}
                </span>
                <span className="fu-kt-step-copy">
                  <b>{step.title}</b>
                  <small>{step.desc}</small>
                </span>
              </button>
              {idx < topSteps.length - 1 && (
                <ChevronRight size={14} className="fu-kt-step-arrow" aria-hidden="true" />
              )}
            </React.Fragment>
          );
        })}
      </nav>

      {/* Main Fixed 2x2 Grid */}
      <div className="fu-kt-main-grid">
        {/* Upper Left: Add Knowledge */}
        <section className="fu-card fu-kt-add-card">
          <div className="fu-card-head">
            <div className="fu-kt-card-heading">
              <span className="fu-kt-head-icon"><Upload size={17} strokeWidth={2.2} /></span>
              <div>
                <h2>{t('Add Knowledge', 'إضافة المعرفة')}</h2>
                <p>{t('Add your business information from multiple sources.', 'أضف معلومات نشاطك من مصادر متعددة.')}</p>
              </div>
            </div>
          </div>

          <div
            className={`fu-kt-dropzone ${dragging ? 'is-dragging' : ''}`}
            onDragOver={e => { e.preventDefault(); setDragging(true); }}
            onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
            onDrop={e => { e.preventDefault(); setDragging(false); void handleFilesSelected(e.dataTransfer.files); }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInputRef.current?.click(); } }}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              hidden
              accept=".pdf,.docx,.csv,.md,.txt,.json,.pptx"
              onChange={e => {
                if (e.target.files) void handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
            />
            <span className="fu-kt-cloud-icon" aria-hidden="true">
              <UploadCloud size={30} strokeWidth={1.8} />
            </span>
            <b>{t('Drop files here', 'اسحب وأفلت الملفات هنا')}</b>
            <span className="fu-kt-drop-sub">{t('or click to browse', 'أو اضغط لاختيار الملفات')}</span>
            <button
              type="button"
              className="fu-kt-choose-btn"
              disabled={uploading}
              onClick={e => { e.stopPropagation(); fileInputRef.current?.click(); }}
            >
              {uploading ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} strokeWidth={2.6} />}
              <span>{uploading ? t('Uploading…', 'جارٍ الرفع…') : t('Choose Files', 'اختيار الملفات')}</span>
            </button>
            <div className="fu-kt-formats">
              {['PDF', 'DOCX', 'CSV', 'TXT', 'JSON', 'PPTX'].map(ext => (
                <span key={ext}>{ext}</span>
              ))}
              <small>{t('(Up to 20 MB per file)', '(حتى 20 ميجابايت لكل ملف)')}</small>
            </div>
          </div>

          <div className="fu-kt-quick-row">
            <button type="button" className="fu-kt-quick-btn" onClick={() => openInputModal('note')}>
              <Pencil size={14} />
              <span>{t('Write Note', 'كتابة ملاحظة')}</span>
            </button>
            <button type="button" className="fu-kt-quick-btn" onClick={() => openInputModal('voice')}>
              <Mic size={14} />
              <span>{t('Voice to Text', 'صوت إلى نص')}</span>
            </button>
            <button type="button" className="fu-kt-quick-btn" onClick={() => openInputModal('link')}>
              <Link2 size={14} />
              <span>{t('Add Link', 'إضافة رابط')}</span>
            </button>
            <button type="button" className="fu-kt-quick-btn" onClick={() => openInputModal('website')}>
              <Globe2 size={14} />
              <span>{t('From Website', 'من موقع إلكتروني')}</span>
            </button>
          </div>
        </section>

        {/* Upper Right: Live Training Progress */}
        <section className="fu-card fu-kt-progress-card">
          <div className="fu-card-head">
            <div className="fu-kt-card-heading">
              <span className="fu-kt-head-icon"><Zap size={17} strokeWidth={2.2} /></span>
              <div>
                <h2>{t('Training Progress', 'تقدم التدريب')}</h2>
                <p>{t('Track how your knowledge is processed and trained.', 'تابع معالجة وتدريب المعرفة لحظة بلحظة.')}</p>
              </div>
            </div>
          </div>

          {/* 5-node linear rail */}
          <div className="fu-kt-rail">
            <div className="fu-kt-rail-line">
              <i style={{ width: `${(railIndex / (railNodes.length - 1)) * 100}%` }} />
            </div>
            {railNodes.map((label, idx) => {
              const done = idx < railIndex;
              const active = idx === railIndex;
              return (
                <div key={label} className={`fu-kt-rail-node ${done ? 'is-done' : ''} ${active ? 'is-active' : ''}`}>
                  <span className="fu-kt-rail-dot" />
                  <small>{label}</small>
                </div>
              );
            })}
          </div>

          {/* Inner Training Status Box */}
          <div className="fu-kt-status-box">
            <div className="fu-kt-status-main">
              <div className="fu-kt-status-top">
                <TrainingRobotMini />
                <div>
                  <h3>{statusHeadline}</h3>
                  <p>{statusSub}</p>
                </div>
              </div>

              <div className="fu-kt-bar-row">
                <div className="fu-kt-bar-track" role="progressbar" aria-valuenow={displayPercent} aria-valuemin={0} aria-valuemax={100}>
                  <i style={{ width: `${displayPercent}%` }} />
                </div>
                <b>{displayPercent}%</b>
              </div>

              <ul className="fu-kt-checklist">
                {checklistStages.map((stage, i) => {
                  const prevThresh = i === 0 ? 0 : checklistStages[i - 1].threshold;
                  const done = displayPercent >= stage.threshold && (activeItems === 0 || displayPercent === 100 || i < checklistStages.length - 1);
                  const active = !done && (activeItems > 0 || uploading) && displayPercent >= prevThresh;
                  return (
                    <li key={stage.label} className={done ? 'is-done' : active ? 'is-active' : ''}>
                      <span className="fu-kt-check-icon">
                        {done ? (
                          <CheckCircle2 size={14} />
                        ) : active ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <span className="fu-kt-check-empty" />
                        )}
                      </span>
                      <span>{stage.label}</span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="fu-kt-status-art" aria-hidden="true">
              <div className="fu-kt-art-card is-back" />
              <div className="fu-kt-art-card is-front">
                <i /><i /><i />
                <Sparkles size={14} className="fu-kt-art-spark" />
              </div>
            </div>
          </div>
        </section>

        {/* Lower Left: Knowledge Library (6 folders) */}
        <section className="fu-card fu-kt-library-card">
          <div className="fu-card-head">
            <div className="fu-kt-card-heading">
              <span className="fu-kt-head-icon"><Layers size={17} strokeWidth={2.2} /></span>
              <div>
                <div className="fu-kt-title-inline">
                  <h2>{t('Knowledge Library', 'مكتبة المعرفة')}</h2>
                  <span className="fu-kt-count-pill">
                    {isAr ? `${totalItems} عنصر` : `${totalItems} ${totalItems === 1 ? 'item' : 'items'}`}
                  </span>
                </div>
                <p>{isAr ? `كل المعرفة التي يستخدمها ${aiName} للرد على عملائك.` : `All the knowledge ${aiName} uses to answer your customers.`}</p>
              </div>
            </div>
            <button type="button" className="fu-view-all" onClick={() => { setLibraryFilter('all'); setLibraryOpen(true); }}>
              <span>{t('View All', 'عرض الكل')}</span>
              <ChevronRight size={13} style={isAr ? { transform: 'scaleX(-1)' } : undefined} />
            </button>
          </div>

          <div className="fu-kt-folders-grid">
            {CATEGORY_ORDER.map(catKey => {
              const count = categories[catKey] ?? 0;
              return (
                <button
                  key={catKey}
                  type="button"
                  className="fu-kt-folder-card"
                  onClick={() => { setLibraryFilter(catKey); setLibraryOpen(true); }}
                >
                  <Folder size={17} className="fu-kt-folder-icon" />
                  <b className="fu-kt-folder-name">{categoryMeta[catKey].label}</b>
                  <span className="fu-kt-folder-count">
                    ({isAr ? `${count} عنصر` : `${count} ${count === 1 ? 'item' : 'items'}`})
                  </span>
                  <MoreVertical size={14} className="fu-kt-folder-more" />
                </button>
              );
            })}
          </div>
        </section>

        {/* Lower Right: Recent Training Activity */}
        <section className="fu-card fu-kt-activity-card">
          <div className="fu-card-head">
            <div className="fu-kt-card-heading">
              <span className="fu-kt-head-icon"><History size={17} strokeWidth={2.2} /></span>
              <div>
                <h2>{t('Recent Training Activity', 'آخر أنشطة التدريب')}</h2>
              </div>
            </div>
            <button type="button" className="fu-view-all" onClick={() => setActivityOpen(true)}>
              <span>{t('View All', 'عرض الكل')}</span>
              <ChevronRight size={13} style={isAr ? { transform: 'scaleX(-1)' } : undefined} />
            </button>
          </div>

          <div className="fu-kt-activity-list">
            {activityItems.length === 0 ? (
              <div className="fu-recent-empty">
                <History size={20} />
                <span>{t('No training activity yet. Upload a file or write a note above.', 'لا توجد أنشطة تدريب بعد. ارفع ملفاً أو اكتب ملاحظة أعلاه.')}</span>
              </div>
            ) : (
              activityItems.slice(0, 3).map(item => {
                const isProgress = item.status === 'in_progress';
                return (
                  <div key={item.id} className="fu-kt-activity-row">
                    <span className={`fu-emp-learning-icon ${isProgress ? 'is-progress' : 'is-done'}`} aria-hidden="true">
                      {isProgress ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={15} />}
                    </span>
                    <b className="fu-kt-activity-title" title={localizedActivityTitle(item)}>
                      {localizedActivityTitle(item)}
                    </b>
                    <span className={`fu-kt-tag is-${item.tag}`}>{tagLabel(item.tag)}</span>
                    <time>{formatActivityTime(item.created_at, isAr)}</time>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Input Modals: Note / Voice / Link / Website */}
      {inputModal &&
        createPortal(
          <div dir={dir} className="fu-kt-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setInputModal(null); }}>
            <form className="fu-emp-modal" onSubmit={handleSubmitInputModal} onMouseDown={e => e.stopPropagation()}>
              <div className="fu-emp-modal-head">
                <div>
                  <h3>
                    {inputModal === 'note' && t('Write Knowledge Note', 'كتابة ملاحظة معرفية')}
                    {inputModal === 'voice' && t('Voice to Text Knowledge', 'إضافة معرفة بالصوت')}
                    {inputModal === 'link' && t('Add Link Source', 'إضافة رابط للمعرفة')}
                    {inputModal === 'website' && t('Import From Website', 'استيراد من موقع إلكتروني')}
                  </h3>
                  <p>{t('Choose a category and submit to start training immediately.', 'اختر التصنيف وأرسل لبدء التدريب فوراً.')}</p>
                </div>
                <button type="button" className="fu-emp-modal-close" onClick={() => setInputModal(null)} aria-label={t('Close', 'إغلاق')}>
                  <X size={18} />
                </button>
              </div>

              <div className="fu-emp-modal-body">
                <div className="fu-emp-modal-grid">
                  <label>
                    <span>{t('Category', 'التصنيف')}</span>
                    <select value={modalCategory} onChange={e => setModalCategory(e.target.value as KnowledgeCategoryKey)}>
                      {CATEGORY_ORDER.map(key => (
                        <option key={key} value={key}>{categoryMeta[key].label}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>{t('Title', 'العنوان')}</span>
                    <input
                      type="text"
                      maxLength={120}
                      value={modalTitle}
                      onChange={e => setModalTitle(e.target.value)}
                      placeholder={
                        inputModal === 'note'
                          ? t('e.g. Summer 20% discount', 'مثال: خصم الصيف 20%')
                          : inputModal === 'voice'
                            ? t('e.g. Return policy note', 'مثال: سياسة الاسترجاع')
                            : t('e.g. Pricing page', 'مثال: صفحة الأسعار')
                      }
                    />
                  </label>
                </div>

                {inputModal === 'voice' && (
                  <div className="fu-kt-voice-box">
                    <button
                      type="button"
                      className={`fu-kt-voice-btn ${recording ? 'is-recording' : ''}`}
                      disabled={transcribing}
                      onClick={() => void toggleVoiceRecording()}
                    >
                      {transcribing ? (
                        <Loader2 size={18} className="animate-spin" />
                      ) : recording ? (
                        <MicOff size={18} />
                      ) : (
                        <Mic size={18} />
                      )}
                      <span>
                        {transcribing
                          ? t('Transcribing voice note…', 'جارٍ تحويل الصوت إلى نص…')
                          : recording
                            ? t('Stop Recording', 'إيقاف التسجيل')
                            : t('Start Voice Recording', 'بدء التسجيل الصوتي')}
                      </span>
                    </button>
                    <small>{t('Speak in Arabic or English — transcript appears below so you can review it before training.', 'تحدث بالعربية أو الإنجليزية — سيظهر النص أدناه لمراجعته قبل التدريب.')}</small>
                  </div>
                )}

                {(inputModal === 'note' || inputModal === 'voice') && (
                  <label className="fu-emp-modal-field">
                    <span>{t('Knowledge Content', 'محتوى المعرفة')}</span>
                    <textarea
                      rows={5}
                      required
                      maxLength={100000}
                      value={modalContent}
                      onChange={e => setModalContent(e.target.value)}
                      placeholder={t('Write clear facts, prices, FAQs, or instructions…', 'اكتب المعلومات الواضحة أو الأسعار أو الأسئلة الشائعة…')}
                    />
                  </label>
                )}

                {(inputModal === 'link' || inputModal === 'website') && (
                  <label className="fu-emp-modal-field">
                    <span>{inputModal === 'website' ? t('Website URL', 'رابط الموقع الإلكتروني') : t('Page / Resource Link', 'رابط الصفحة')}</span>
                    <input
                      type="text"
                      required
                      dir="ltr"
                      value={modalUrl}
                      onChange={e => setModalUrl(e.target.value)}
                      placeholder={inputModal === 'website' ? 'https://your-business.com' : 'https://your-business.com/pricing'}
                    />
                  </label>
                )}
              </div>

              <div className="fu-emp-modal-foot">
                <button type="button" className="fu-emp-btn-ghost" onClick={() => setInputModal(null)}>
                  {t('Cancel', 'إلغاء')}
                </button>
                <button type="submit" className="fu-emp-btn-primary" disabled={submittingModal}>
                  {submittingModal ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                  <span>{t('Save & Train', 'حفظ وبدء التدريب')}</span>
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}

      {/* Knowledge Library Modal */}
      {libraryOpen &&
        createPortal(
          <div dir={dir} className="fu-kt-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setLibraryOpen(false); }}>
            <div className="fu-emp-modal fu-kt-modal-wide" onMouseDown={e => e.stopPropagation()}>
              <div className="fu-emp-modal-head">
                <div>
                  <h3>{t('Knowledge Library', 'مكتبة المعرفة')} ({filteredSources.length})</h3>
                  <p>{t('Browse, filter, add, or remove trained sources.', 'تصفح أو فلتر أو أضف أو احذف مصادر المعرفة المدربة.')}</p>
                </div>
                <button type="button" className="fu-emp-modal-close" onClick={() => setLibraryOpen(false)} aria-label={t('Close', 'إغلاق')}>
                  <X size={18} />
                </button>
              </div>
              <div className="fu-emp-modal-body">
                <div className="fu-kt-lib-toolbar">
                  <div className="fu-kt-search-wrap">
                    <Search size={14} />
                    <input
                      type="search"
                      value={librarySearch}
                      onChange={e => setLibrarySearch(e.target.value)}
                      placeholder={t('Search knowledge…', 'بحث في المعرفة…')}
                    />
                  </div>
                  <select value={libraryFilter} onChange={e => setLibraryFilter(e.target.value as 'all' | KnowledgeCategoryKey)}>
                    <option value="all">{t('All categories', 'كل التصنيفات')}</option>
                    {CATEGORY_ORDER.map(key => (
                      <option key={key} value={key}>{categoryMeta[key].label}</option>
                    ))}
                  </select>
                  <button type="button" className="fu-emp-btn-primary" onClick={() => { setLibraryOpen(false); openInputModal('note', libraryFilter === 'all' ? 'business_overview' : libraryFilter); }}>
                    <Plus size={14} />
                    <span>{t('Add Note', 'إضافة')}</span>
                  </button>
                </div>

                {filteredSources.length === 0 ? (
                  <div className="fu-recent-empty">
                    <FileText size={22} />
                    <span>{t('No sources found in this category.', 'لا توجد مصادر في هذا التصنيف.')}</span>
                  </div>
                ) : (
                  <div className="fu-kt-lib-list">
                    {filteredSources.map(src => {
                      const isReady = src.status === 'ready';
                      const isFailed = src.status === 'failed';
                      return (
                        <div key={src.id} className="fu-kt-lib-item">
                          <span className="fu-kt-lib-icon">
                            {src.type === 'url' ? <Globe2 size={15} /> : src.origin === 'voice' ? <Mic size={15} /> : <FileText size={15} />}
                          </span>
                          <div className="fu-kt-lib-copy">
                            <b>{displaySourceName(src.name)}</b>
                            <small>
                              {categoryMeta[classifyClientCategory(src)].label} · {src.chunk_count || 0} {t('chunks', 'جزء')}
                            </small>
                            {src.error && <small className="text-rose-500">{src.error}</small>}
                          </div>
                          <span className={`fu-kt-status-chip ${isReady ? 'is-ready' : isFailed ? 'is-failed' : 'is-pending'}`}>
                            {statusLabel(src.status)}
                          </span>
                          <button
                            type="button"
                            className="fu-kt-del-btn"
                            disabled={deletingId === src.id}
                            onClick={() => void handleDeleteSource(src.id)}
                            aria-label={t('Delete source', 'حذف المصدر')}
                          >
                            {deletingId === src.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              {sources.length > 0 && (
                <div className="fu-emp-modal-foot">
                  {confirmClear ? (
                    <>
                      <span className="text-xs text-rose-500 me-auto self-center">
                        {t('Delete all sources permanently?', 'حذف جميع المصادر نهائياً؟')}
                      </span>
                      <button type="button" className="fu-emp-btn-ghost" onClick={() => setConfirmClear(false)}>{t('Cancel', 'إلغاء')}</button>
                      <button type="button" className="fu-emp-btn-primary" style={{ background: '#e11d48' }} disabled={clearingAll} onClick={() => void handleClearAll()}>
                        {clearingAll ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                        <span>{t('Confirm Delete All', 'تأكيد الحذف')}</span>
                      </button>
                    </>
                  ) : (
                    <button type="button" className="fu-emp-btn-ghost" style={{ color: '#e11d48', marginInlineEnd: 'auto' }} onClick={() => setConfirmClear(true)}>
                      {t('Clear All Knowledge', 'مسح كل المعرفة')}
                    </button>
                  )}
                  <button type="button" className="fu-emp-btn-ghost" onClick={() => setLibraryOpen(false)}>{t('Close', 'إغلاق')}</button>
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}

      {/* Full Training Activity History Modal */}
      {activityOpen &&
        createPortal(
          <div dir={dir} className="fu-kt-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setActivityOpen(false); }}>
            <div className="fu-emp-modal" onMouseDown={e => e.stopPropagation()}>
              <div className="fu-emp-modal-head">
                <div>
                  <h3>{t('All Training Activity', 'كل أنشطة التدريب')}</h3>
                  <p>{t('Complete log of uploads, voice notes, websites, and auto learning.', 'السجل الكامل للملفات والملاحظات الصوتية والمواقع والتعلم التلقائي.')}</p>
                </div>
                <button type="button" className="fu-emp-modal-close" onClick={() => setActivityOpen(false)} aria-label={t('Close', 'إغلاق')}>
                  <X size={18} />
                </button>
              </div>
              <div className="fu-emp-modal-body fu-emp-history-list">
                {activityItems.length === 0 ? (
                  <div className="fu-recent-empty">
                    <History size={22} />
                    <span>{t('No activity recorded yet.', 'لا توجد أنشطة مسجلة بعد.')}</span>
                  </div>
                ) : (
                  activityItems.map(item => {
                    const isProgress = item.status === 'in_progress';
                    return (
                      <div key={item.id} className="fu-kt-activity-row">
                        <span className={`fu-emp-learning-icon ${isProgress ? 'is-progress' : 'is-done'}`} aria-hidden="true">
                          {isProgress ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={15} />}
                        </span>
                        <b className="fu-kt-activity-title">{localizedActivityTitle(item)}</b>
                        <span className={`fu-kt-tag is-${item.tag}`}>{tagLabel(item.tag)}</span>
                        <time>{formatActivityTime(item.created_at, isAr)}</time>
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
