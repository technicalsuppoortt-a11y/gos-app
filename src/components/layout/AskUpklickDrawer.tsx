import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coins,
  Copy,
  CreditCard,
  FileText,
  Film,
  History,
  Image as ImageIcon,
  Layers,
  LoaderCircle,
  Mic,
  Paperclip,
  Plus,
  Search,
  Send,
  Share2,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { billing } from '../../backend/billing';
import { useCredits } from '../../backend/credits';
import { backendError, callBackend, primaryDb } from '../../backend/firebase';
import { gosApi, type CopilotResponse } from '../../backend/gosApi';
import {
  copilotAttachmentAction,
  creditRule,
  type CopilotAttachmentKind,
  type CreditAction,
  type CreditSettings,
} from '../../../functions/credit-actions.js';
import { translateText, useUILanguage } from '../../i18n/display';
import { useCurrency } from '../../context/CurrencyContext';
import { isPlatformTeamRole } from '../../router/platformAccess';
import type { RootState } from '../../store';
import { AdminCustomSelect } from '../../pages/admin/AdminDashboardControls';
import { useAdminOverviewData } from '../../pages/admin/useAdminOverviewData';
import { safeDate } from '../../utils/safeDate';
import { showToast } from '../../utils/toast';
import {
  AskUpklickResponse,
  AskUpklickThinkingCard,
  markMessageAlreadyStreamed,
  stripMarkdownForPlainText,
} from './AskUpklickResponse';
import './ask-upklick-drawer.css';

interface AskUpklickDrawerProps {
  open: boolean;
  onClose: () => void;
}

type TaskPresetId = 'ai_usage' | 'subscriptions' | 'templates' | 'report_30d' | 'custom';
type MessageRating = 'up' | 'down' | null;
type HistoryFilterTab = 'all' | 'reports' | 'attachments' | 'helpful';

interface ChatAttachment {
  kind: CopilotAttachmentKind;
  name: string;
  mimeType: string;
  sizeBytes: number;
  previewUrl?: string;
  textExcerpt?: string;
  audioBase64?: string;
  audioFormat?: string;
  durationSec?: number;
}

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
  sentAtIso: string;
  attachment?: ChatAttachment | null;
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
  sentAtIso: string;
  receivedAtIso: string;
  creditsDeducted: number;
  remainingCredits: number | null;
  deepResearch?: boolean;
  rating?: MessageRating;
  streamed?: boolean;
  attachment?: Omit<ChatAttachment, 'audioBase64' | 'textExcerpt'> | null;
}

interface SavedAskThread {
  id: string;
  title: string;
  scope: string;
  scopeLabel: string;
  createdAtIso: string;
  updatedAtIso: string;
  totalCredits: number;
  hasReport: boolean;
  hasAttachment: boolean;
  exchanges: CompletedExchange[];
}

const MAX_THREADS_STORED = 25;

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatMessageTime(iso: string, uiLang: string): string {
  const d = safeDate(iso);
  if (!d) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const locale = uiLang.startsWith('ar')
    ? 'ar-EG-u-nu-latn'
    : uiLang.startsWith('nl')
      ? 'nl-NL'
      : uiLang.startsWith('de')
        ? 'de-DE'
        : 'en-US';
  if (sameDay) {
    return d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleString(locale, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getWorkspaceInitials(name: string): string {
  const clean = (name || 'WS').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

function classifyFileKind(file: File): CopilotAttachmentKind | null {
  const mime = (file.type || '').toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) {
    return 'image';
  }
  if (mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'm4v'].includes(ext)) {
    return 'video';
  }
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a'].includes(ext)) {
    return 'audio';
  }
  if (
    [
      'pdf',
      'doc',
      'docx',
      'csv',
      'txt',
      'md',
      'json',
      'xlsx',
      'xls',
      'tsv',
      'html',
    ].includes(ext) ||
    mime.includes('pdf') ||
    mime.includes('text') ||
    mime.includes('json') ||
    mime.includes('csv') ||
    mime.includes('document') ||
    mime.includes('spreadsheet')
  ) {
    return 'document';
  }
  return null;
}

function sanitizeThreadsForStorage(threads: SavedAskThread[]): SavedAskThread[] {
  return threads.slice(0, MAX_THREADS_STORED).map(th => ({
    ...th,
    exchanges: th.exchanges.slice(-16).map(ex => ({
      ...ex,
      responseText: ex.responseText.slice(0, 6000),
      streamed: true,
      attachment: ex.attachment
        ? {
            kind: ex.attachment.kind,
            name: ex.attachment.name,
            mimeType: ex.attachment.mimeType,
            sizeBytes: ex.attachment.sizeBytes,
            durationSec: ex.attachment.durationSec,
            previewUrl:
              ex.attachment.previewUrl && ex.attachment.previewUrl.startsWith('data:image/') && ex.attachment.previewUrl.length < 32000
                ? ex.attachment.previewUrl
                : undefined,
          }
        : null,
    })),
  }));
}

export const AskUpklickDrawer: React.FC<AskUpklickDrawerProps> = ({ open, onClose }) => {
  const uiLanguage = useUILanguage();
  const ar = uiLanguage.startsWith('ar');
  const { formatPrice } = useCurrency();
  const role = useSelector((s: RootState) => s.auth.role);
  const authUser = useSelector((s: RootState) => s.auth.user);
  const uid = authUser?.id || '';
  const superAdmin = isPlatformTeamRole(role);
  const creditsBalance = useCredits();

  const [scope, setScope] = useState<string>('all');
  const [scopeOpen, setScopeOpen] = useState(false);
  const [scopeQuery, setScopeQuery] = useState('');
  const [scopeFocusIdx, setScopeFocusIdx] = useState(-1);
  const [histScopeOpen, setHistScopeOpen] = useState(false);

  const [input, setInput] = useState('');
  const [deepReportMode, setDeepReportMode] = useState(false);
  const [draftAttachment, setDraftAttachment] = useState<ChatAttachment | null>(null);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);

  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const [currentThreadId, setCurrentThreadId] = useState<string>(() => crypto.randomUUID());
  const [pendingTask, setPendingTask] = useState<PendingTask | null>(null);
  const [exchanges, setExchanges] = useState<CompletedExchange[]>([]);
  const [newlyGeneratedIds, setNewlyGeneratedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [showHistory, setShowHistory] = useState(false);
  const [savedThreads, setSavedThreads] = useState<SavedAskThread[]>([]);
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyScopeFilter, setHistoryScopeFilter] = useState<string>('all_scopes');
  const [historyTab, setHistoryTab] = useState<HistoryFilterTab>('all');

  const [executing, setExecuting] = useState(false);
  const [creditSettings, setCreditSettings] = useState<CreditSettings | null>(null);

  const bodyRef = useRef<HTMLDivElement>(null);
  const scopeWrapRef = useRef<HTMLDivElement>(null);
  const scopeSearchRef = useRef<HTMLInputElement>(null);
  const attachWrapRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordCanceledRef = useRef(false);

  const overview = useAdminOverviewData({
    enabled: open,
    workspaceScope: scope,
    ar,
    uiLang: uiLanguage,
  });

  const localStorageKey = uid ? `gos.admin-ask-threads.v1:${uid}` : 'gos.admin-ask-threads.v1:anon';

  // Hydrate & live-sync previous chats from real Firestore workspaceState (+ localStorage cache)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(localStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((t: SavedAskThread) =>
            t.exchanges?.forEach(ex => markMessageAlreadyStreamed(ex.id)),
          );
          setSavedThreads(parsed);
        }
      }
    } catch {
      /* ignore localStorage parse errors */
    }

    if (!uid) return;
    const stateKey = `gos.admin-ask-threads.v1:${uid}`;
    const stateDocRef = doc(
      primaryDb,
      'tenants',
      `workspace-${uid}`,
      'workspaceState',
      encodeURIComponent(stateKey),
    );
    const stop = onSnapshot(
      stateDocRef,
      snap => {
        if (!snap.exists()) return;
        const data = snap.data() as { value?: { threads?: SavedAskThread[] } } | undefined;
        const remoteThreads = data?.value?.threads;
        if (Array.isArray(remoteThreads)) {
          remoteThreads.forEach(t =>
            t.exchanges?.forEach(ex => markMessageAlreadyStreamed(ex.id)),
          );
          setSavedThreads(remoteThreads);
          try {
            localStorage.setItem(localStorageKey, JSON.stringify(remoteThreads));
          } catch {
            /* ignore */
          }
        }
      },
      () => {
        /* fallback gracefully to localStorage if offline */
      },
    );
    return () => stop();
  }, [uid, localStorageKey]);

  const persistThreadList = (nextThreads: SavedAskThread[]) => {
    const clean = sanitizeThreadsForStorage(nextThreads);
    setSavedThreads(clean);
    try {
      localStorage.setItem(localStorageKey, JSON.stringify(clean));
    } catch {
      /* ignore */
    }
    if (!uid) return;
    const stateKey = `gos.admin-ask-threads.v1:${uid}`;
    const stateDocRef = doc(
      primaryDb,
      'tenants',
      `workspace-${uid}`,
      'workspaceState',
      encodeURIComponent(stateKey),
    );
    void setDoc(stateDocRef, {
      key: stateKey,
      value: { threads: clean },
      updatedAt: new Date().toISOString(),
      updatedBy: uid,
    }).catch(() => undefined);
  };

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

  // Close transient popovers on outside click & Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (
          e.defaultPrevented ||
          histScopeOpen ||
          document.querySelector('.adm-cselect-popup[data-state="open"]')
        ) {
          return;
        }
        if (scopeOpen) {
          setScopeOpen(false);
          return;
        }
        if (attachMenuOpen) {
          setAttachMenuOpen(false);
          return;
        }
        if (showHistory) {
          setShowHistory(false);
          return;
        }
        onClose();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (scopeOpen && scopeWrapRef.current && !scopeWrapRef.current.contains(target)) {
        setScopeOpen(false);
      }
      if (attachMenuOpen && attachWrapRef.current && !attachWrapRef.current.contains(target)) {
        setAttachMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open, scopeOpen, histScopeOpen, attachMenuOpen, showHistory, onClose]);

  useEffect(() => {
    if (scopeOpen) {
      setScopeFocusIdx(-1);
      window.setTimeout(() => scopeSearchRef.current?.focus(), 20);
    } else {
      setScopeQuery('');
      setScopeFocusIdx(-1);
    }
  }, [scopeOpen]);

  // Voice recording duration ticker
  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => setRecordSeconds(s => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [recording]);

  // Clean up mic stream on unmount/close
  useEffect(() => {
    if (open) return;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      recordCanceledRef.current = true;
      mediaRecorderRef.current.stop();
    }
    mediaStreamRef.current?.getTracks().forEach(t => t.stop());
    setRecording(false);
    setScopeOpen(false);
    setAttachMenuOpen(false);
  }, [open]);

  useEffect(() => {
    if (!showHistory && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [pendingTask, exchanges.length, executing, showHistory]);

  // Build clean, disambiguated workspace options for the custom scope dropdown
  const clientWorkspaces = useMemo(() => {
    const entries = Object.entries(overview.tenants || {});
    const nameCounts = new Map<string, number>();
    entries.forEach(([, data]) => {
      const nm = String(data?.name || '').trim().toLowerCase();
      if (nm) nameCounts.set(nm, (nameCounts.get(nm) || 0) + 1);
    });

    return entries
      .map(([tid, data]) => {
        const rawName = String(data?.name || tid).trim();
        const isDuplicate = (nameCounts.get(rawName.toLowerCase()) || 0) > 1;
        const shortCode = tid.replace(/^workspace-/, '').slice(0, 5);
        return {
          id: tid,
          name: rawName,
          initials: getWorkspaceInitials(rawName),
          hint: isDuplicate ? `#${shortCode}` : '',
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [overview.tenants]);

  const filteredClientWorkspaces = useMemo(() => {
    const q = scopeQuery.trim().toLowerCase();
    if (!q) return clientWorkspaces;
    return clientWorkspaces.filter(
      ws => ws.name.toLowerCase().includes(q) || ws.id.toLowerCase().includes(q),
    );
  }, [clientWorkspaces, scopeQuery]);

  const navigableScopeIds = useMemo(() => {
    const hasFilter = Boolean(scopeQuery.trim());
    const topIds = hasFilter ? [] : ['all', 'self'];
    return [...topIds, ...filteredClientWorkspaces.map(w => w.id)];
  }, [scopeQuery, filteredClientWorkspaces]);

  const historyScopeOptions = useMemo(
    () => [
      {
        value: 'all_scopes',
        label: translateText('All scopes'),
        icon: <Layers size={11} />,
      },
      {
        value: 'all',
        label: translateText('All client accounts'),
        sublabel: `(${clientWorkspaces.length})`,
        icon: <Layers size={11} />,
      },
      {
        value: 'self',
        label: translateText('This account'),
        icon: <Building2 size={11} />,
      },
      ...clientWorkspaces.map(ws => ({
        value: ws.id,
        label: ws.name,
        sublabel: ws.hint || undefined,
        icon: ws.initials,
      })),
    ],
    [clientWorkspaces, uiLanguage],
  );

  const scopeLabel = useMemo(() => {
    if (scope === 'all') return translateText('All client accounts');
    if (scope === 'self') return translateText('This account');
    const match = clientWorkspaces.find(w => w.id === scope);
    if (match) return match.hint ? `${match.name} (${match.hint})` : match.name;
    return String(overview.tenants[scope]?.name || scope);
  }, [scope, clientWorkspaces, overview.tenants, uiLanguage]);

  const resolveCost = (action: CreditAction) => creditRule(action, creditSettings?.rules).weight;

  const resolveAttachmentCost = (kind?: CopilotAttachmentKind | null) => {
    const action = copilotAttachmentAction(kind || undefined);
    return action ? resolveCost(action) : 0;
  };

  const attachmentTypeLabel = (kind: CopilotAttachmentKind): string => {
    if (kind === 'image') return translateText('Image');
    if (kind === 'video') return translateText('Video');
    if (kind === 'audio') return translateText('Voice note');
    return translateText('Document');
  };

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

  const filteredHistoryThreads = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return savedThreads.filter(thread => {
      if (historyScopeFilter !== 'all_scopes' && thread.scope !== historyScopeFilter) {
        return false;
      }
      if (historyTab === 'reports' && !thread.hasReport) return false;
      if (historyTab === 'attachments' && !thread.hasAttachment) return false;
      if (historyTab === 'helpful' && !thread.exchanges.some(e => e.rating === 'up')) return false;
      if (!q) return true;
      if (thread.title.toLowerCase().includes(q) || thread.scopeLabel.toLowerCase().includes(q)) {
        return true;
      }
      return thread.exchanges.some(
        ex =>
          ex.userPrompt.toLowerCase().includes(q) ||
          ex.responseText.toLowerCase().includes(q),
      );
    });
  }, [savedThreads, historyQuery, historyScopeFilter, historyTab]);

  if (!open) return null;

  // Clean focus hygiene handlers
  const handleOpenScopeDropdown = () => {
    setAttachMenuOpen(false);
    setScopeOpen(prev => !prev);
  };

  const handleSelectScope = (nextScope: string) => {
    setScope(nextScope);
    setScopeOpen(false);
    setScopeQuery('');
  };

  const handleComposerFocus = () => {
    if (scopeOpen) setScopeOpen(false);
    if (attachMenuOpen) setAttachMenuOpen(false);
  };

  const syncExchangesToThreadHistory = (nextExchanges: CompletedExchange[], threadId = currentThreadId) => {
    if (nextExchanges.length === 0) return;
    const first = nextExchanges[0];
    const nowIso = new Date().toISOString();
    const totalCredits = nextExchanges.reduce((sum, item) => sum + (item.creditsDeducted || 0), 0);
    const existing = savedThreads.find(t => t.id === threadId);

    const updatedThread: SavedAskThread = {
      id: threadId,
      title: first.userPrompt.slice(0, 72) || first.taskTitle,
      scope,
      scopeLabel,
      createdAtIso: existing?.createdAtIso || first.sentAtIso || nowIso,
      updatedAtIso: nowIso,
      totalCredits,
      hasReport: nextExchanges.some(e => Boolean(e.deepResearch)),
      hasAttachment: nextExchanges.some(e => Boolean(e.attachment)),
      exchanges: nextExchanges,
    };

    const others = savedThreads.filter(t => t.id !== threadId);
    persistThreadList([updatedThread, ...others]);
  };

  const handleStartNewChat = () => {
    if (executing) return;
    if (exchanges.length > 0) {
      syncExchangesToThreadHistory(exchanges, currentThreadId);
    }
    setCurrentThreadId(crypto.randomUUID());
    setPendingTask(null);
    setExchanges([]);
    setDraftAttachment(null);
    setInput('');
    setShowHistory(false);
    setScopeOpen(false);
    setAttachMenuOpen(false);
  };

  const handleOpenSavedThread = (thread: SavedAskThread) => {
    if (executing) return;
    thread.exchanges.forEach(ex => markMessageAlreadyStreamed(ex.id));
    setCurrentThreadId(thread.id);
    setScope(thread.scope || 'all');
    setExchanges(thread.exchanges.map(ex => ({ ...ex, streamed: true })));
    setPendingTask(null);
    setShowHistory(false);
    setScopeOpen(false);
  };

  const handleDeleteThread = (threadId: string) => {
    const next = savedThreads.filter(t => t.id !== threadId);
    persistThreadList(next);
    if (threadId === currentThreadId) {
      setCurrentThreadId(crypto.randomUUID());
      setExchanges([]);
      setPendingTask(null);
    }
  };

  const handleFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setAttachMenuOpen(false);
    if (!file) return;

    const kind = classifyFileKind(file);
    if (!kind) {
      showToast.warning(translateText('Unsupported file type. Attach an image, document, or video.'));
      return;
    }

    const maxMb = kind === 'image' ? 10 : kind === 'document' ? 20 : 25;
    if (file.size > maxMb * 1024 * 1024) {
      showToast.warning(`${translateText('File exceeds maximum size')} (${maxMb} MB).`);
      return;
    }

    let previewUrl: string | undefined;
    let textExcerpt: string | undefined;

    if (kind === 'image') {
      previewUrl = await new Promise<string | undefined>(resolve => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
        reader.onerror = () => resolve(undefined);
        reader.readAsDataURL(file);
      });
    } else if (kind === 'video' || kind === 'audio') {
      previewUrl = URL.createObjectURL(file);
    } else if (kind === 'document') {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      if (['txt', 'csv', 'md', 'json', 'tsv', 'html'].includes(ext) && file.size <= 2 * 1024 * 1024) {
        try {
          const rawText = await file.text();
          textExcerpt = rawText.slice(0, 3200);
        } catch {
          /* ignore */
        }
      }
    }

    setDraftAttachment({
      kind,
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
      previewUrl,
      textExcerpt,
    });
  };

  const triggerFilePicker = (accept: string) => {
    setAttachMenuOpen(false);
    if (!fileInputRef.current) return;
    fileInputRef.current.accept = accept;
    fileInputRef.current.click();
  };

  const startVoiceRecording = async () => {
    if (executing || recording) return;
    setScopeOpen(false);
    setAttachMenuOpen(false);

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast.warning(translateText('Microphone recording is not supported in this browser.'));
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      recordCanceledRef.current = false;

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      const startedAt = Date.now();
      recorder.ondataavailable = ev => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        mediaStreamRef.current = null;
        setRecording(false);
        if (recordCanceledRef.current) {
          audioChunksRef.current = [];
          return;
        }
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (!blob.size) return;

        const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        const previewUrl = URL.createObjectURL(blob);
        const format = mimeType.includes('mp4') ? 'mp4' : mimeType.includes('ogg') ? 'ogg' : 'webm';

        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
          setDraftAttachment({
            kind: 'audio',
            name: `${translateText('Voice note')} (${formatDuration(durationSec)})`,
            mimeType,
            sizeBytes: blob.size,
            previewUrl,
            audioBase64: base64,
            audioFormat: format,
            durationSec,
          });
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      setRecordSeconds(0);
      setRecording(true);
      recorder.start();
    } catch {
      showToast.warning(translateText('Microphone permission denied or unavailable.'));
    }
  };

  const stopVoiceRecording = (cancel = false) => {
    recordCanceledRef.current = cancel;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      mediaStreamRef.current?.getTracks().forEach(t => t.stop());
      setRecording(false);
    }
  };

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

  const buildGroundedPrompt = (task: PendingTask, voiceTranscript?: string) => {
    const topTplSummary = overview.topTemplates.length
      ? overview.topTemplates.map(t => `${t.name} (${t.usageCount})`).join(', ')
      : 'None deployed yet';
    const sourcesSummary = overview.leadSources.length
      ? overview.leadSources.map(s => `${s.labelEn}: ${s.count} (${s.percent}%)`).join(', ')
      : 'No leads recorded yet';
    const healthSummary = overview.healthItems.length
      ? overview.healthItems.map(h => `${h.name}: ${h.status}`).join(', ')
      : 'Health check pending';

    const attachmentContext: string[] = [];
    if (task.attachment) {
      attachmentContext.push(
        `Attached Media (${task.attachment.kind.toUpperCase()}): "${task.attachment.name}" (${task.attachment.mimeType}, ${formatFileSize(task.attachment.sizeBytes)})`,
      );
      if (task.attachment.textExcerpt) {
        attachmentContext.push(`Attached Document Excerpt:\n${task.attachment.textExcerpt}`);
      }
      if (voiceTranscript) {
        attachmentContext.push(`Transcribed Voice Note:\n${voiceTranscript}`);
      }
    }

    return [
      task.userPrompt,
      ...(attachmentContext.length ? ['', ...attachmentContext] : []),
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
      `Format your response cleanly with a short executive summary, numbered metric insights, and a concise actionable recommendations section in language "${uiLanguage}". Base every number strictly on the real metrics above.`,
    ].join('\n');
  };

  const buildLiveDataSummaryFallback = (task: PendingTask): string => {
    if (ar) {
      return [
        `إليك ملخص تنفيذي مباشر من بيانات الحساب الحالية (${scopeLabel}):`,
        `1. **إجمالي العملاء**: ${overview.totalClientAccounts} حساب (${overview.activeClientAccounts} حساب نشط).`,
        `2. **الاشتراكات النشطة**: ${overview.activeSubscriptions.length}، مع ${overview.expiringSoonSubscriptions.length} ستنتهي خلال 7 أيام و${overview.overdueSubscriptions.length} منتهية.`,
        `3. **الإيرادات الشهرية المتكررة (MRR)**: ${formatPrice(overview.mrrUsd, 'USD')}، وإيرادات آخر 30 يوماً ${formatPrice(overview.revenueUsdCurr30, 'USD')}.`,
        `4. **إجمالي العملاء المحتملين**: ${overview.totalLeads} (آخر 30 يوماً: ${overview.leadsCurr30}) بمعدل تحويل ${overview.conversionRate}%.`,
        `5. **استهلاك الذكاء الاصطناعي والقوالب**: ${overview.totalAiTokens.toLocaleString('en-US')} رمز، و${overview.templatesTotalCount} قالب في المكتبة.`,
        ...(task.attachment ? [`6. **المرفق المرسل**: ${task.attachment.name} (${attachmentTypeLabel(task.attachment.kind)}).`] : []),
        '',
        '### نصائح عملية:',
        '- **متابعة التجديدات القريبة**: راجع الاشتراكات المنتهية أو التي ستنتهي خلال 7 أيام للحفاظ على الإيرادات المتكررة.',
        '- **تعزيز قنوات التحويل**: ركز على أعلى مصادر العملاء المحتملين أداءً لرفع معدل التحويل.',
      ].join('\n');
    }
    return [
      `${translateText('Executive summary from live workspace data')} (${scopeLabel}):`,
      `1. **${translateText('Client accounts')}**: ${overview.totalClientAccounts} (${translateText('Active')}: ${overview.activeClientAccounts}).`,
      `2. **${translateText('Active subscriptions')}**: ${overview.activeSubscriptions.length} · ${translateText('Expiring in 7 days')}: ${overview.expiringSoonSubscriptions.length}.`,
      `3. **${translateText('Recurring Revenue (MRR)')}**: ${formatPrice(overview.mrrUsd, 'USD')} · 30d: ${formatPrice(overview.revenueUsdCurr30, 'USD')}.`,
      `4. **${translateText('Total leads')}**: ${overview.totalLeads} (${translateText('Last 30 days')}: ${overview.leadsCurr30}) · ${translateText('Conversion rate')}: ${overview.conversionRate}%.`,
      `5. **${translateText('AI tokens consumed')}**: ${overview.totalAiTokens.toLocaleString('en-US')} · ${translateText('Catalog templates')}: ${overview.templatesTotalCount}.`,
      ...(task.attachment ? [`6. **${translateText('Attachment')}**: ${task.attachment.name} (${attachmentTypeLabel(task.attachment.kind)}).`] : []),
      '',
      `### ${translateText('Actionable Recommendations')}:`,
      `- **${translateText('Retention focus')}**: ${translateText('Review expiring and overdue subscriptions to protect recurring revenue.')}`,
      `- **${translateText('Lead conversion')}**: ${translateText('Prioritize active pipeline deals from your highest-converting channels.')}`,
    ].join('\n');
  };

  const handleSelectPreset = (preset: (typeof presets)[number]) => {
    if (executing) return;
    setScopeOpen(false);
    setAttachMenuOpen(false);
    setShowHistory(false);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const attached = draftAttachment;
    setDraftAttachment(null);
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
      sentAtIso: new Date().toISOString(),
      attachment: attached,
    });
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if ((!trimmed && !draftAttachment) || executing) return;

    setScopeOpen(false);
    setAttachMenuOpen(false);
    setShowHistory(false);

    const effectivePrompt =
      trimmed ||
      (draftAttachment?.kind === 'audio'
        ? translateText('Analyze this voice note with live workspace context.')
        : `${translateText('Analyze attached')} ${attachmentTypeLabel(draftAttachment!.kind).toLowerCase()}: ${draftAttachment!.name}`);

    const wantsReport =
      deepReportMode || /(report|تقرير|30|شامل|تحليل عميق|deep|rapport|bericht)/i.test(effectivePrompt);

    const attached = draftAttachment;
    setInput('');
    setDraftAttachment(null);

    setPendingTask({
      id: 'custom',
      taskTitle: wantsReport
        ? translateText('Generate performance report')
        : attached
          ? `${translateText('Multimodal analysis')} · ${attachmentTypeLabel(attached.kind)}`
          : translateText('Workspace AI inquiry'),
      userPrompt: effectivePrompt,
      introText: translateText('I can process your request using live workspace records and generate an actionable response.'),
      periodLabel: wantsReport ? translateText('Last 30 days') : scopeLabel,
      creditAction: wantsReport ? 'copilot_deep_research' : 'copilot_chat',
      deepResearch: wantsReport,
      jumpHref: '/admin/analytics',
      jumpLabel: translateText('Open Operational Analytics'),
      sentAtIso: new Date().toISOString(),
      attachment: attached,
    });
  };

  const confirmAndRunTask = async () => {
    if (!pendingTask || executing) return;
    const activeTask = pendingTask;
    const baseCost = resolveCost(activeTask.creditAction);
    const attCost = resolveAttachmentCost(activeTask.attachment?.kind);
    const expectedTotalCost = superAdmin ? 0 : baseCost + attCost;

    setExecuting(true);
    const snapshot = buildMetricsSnapshotForTask(activeTask.id);

    try {
      let voiceTranscript = '';
      if (activeTask.attachment?.kind === 'audio' && activeTask.attachment.audioBase64) {
        try {
          const tr = await gosApi.transcribeCopilotAudio({
            audio: activeTask.attachment.audioBase64,
            format: activeTask.attachment.audioFormat || 'webm',
            language: uiLanguage,
          });
          voiceTranscript = String(tr?.transcript || '').trim();
        } catch {
          /* continue with metadata if transcription service is unreachable */
        }
      }

      const groundedPrompt = buildGroundedPrompt(activeTask, voiceTranscript);
      const historyPayload = exchanges.slice(-6).flatMap(ex => [
        { role: 'user' as const, text: ex.userPrompt },
        { role: 'assistant' as const, text: stripMarkdownForPlainText(ex.responseText) },
      ]);

      let answer: CopilotResponse & { creditsDeducted?: number; remainingCredits?: number | null };
      if (superAdmin) {
        answer = await gosApi.copilot({
          text: groundedPrompt,
          deepResearch: activeTask.deepResearch,
          thinkingLevel: activeTask.deepResearch ? 'high' : 'medium',
          uiLanguage,
          isNewConversation: exchanges.length === 0,
          history: historyPayload,
        });
      } else {
        answer = await callBackend<
          CopilotResponse & { creditsDeducted?: number; remainingCredits?: number | null }
        >(
          'agencyGosUsage',
          {
            action: 'copilot',
            payload: {
              text: groundedPrompt,
              deepResearch: activeTask.deepResearch,
              thinkingLevel: activeTask.deepResearch ? 'high' : 'medium',
              uiLanguage,
              history: historyPayload,
              ...(activeTask.attachment ? { attachmentKind: activeTask.attachment.kind } : {}),
              includeCreditSummary: true,
            },
          },
          115000,
        );
      }

      const cleanText = String(answer?.text || '').trim() || buildLiveDataSummaryFallback(activeTask);
      const deducted =
        typeof answer?.creditsDeducted === 'number' ? answer.creditsDeducted : expectedTotalCost;
      const remaining =
        typeof answer?.remainingCredits === 'number'
          ? answer.remainingCredits
          : creditsBalance !== null
            ? Math.max(0, creditsBalance - deducted)
            : null;

      const exchangeId = crypto.randomUUID();
      const newExchange: CompletedExchange = {
        id: exchangeId,
        userPrompt: voiceTranscript
          ? `${activeTask.userPrompt}\n“${voiceTranscript}”`
          : activeTask.userPrompt,
        taskTitle: activeTask.taskTitle,
        responseText: cleanText,
        jumpHref: activeTask.jumpHref,
        jumpLabel: activeTask.jumpLabel,
        metricsSnapshot: snapshot,
        sentAtIso: activeTask.sentAtIso,
        receivedAtIso: new Date().toISOString(),
        creditsDeducted: deducted,
        remainingCredits: superAdmin ? null : remaining,
        deepResearch: activeTask.deepResearch,
        rating: null,
        streamed: false,
        attachment: activeTask.attachment
          ? {
              kind: activeTask.attachment.kind,
              name: activeTask.attachment.name,
              mimeType: activeTask.attachment.mimeType,
              sizeBytes: activeTask.attachment.sizeBytes,
              previewUrl: activeTask.attachment.previewUrl,
              durationSec: activeTask.attachment.durationSec,
            }
          : null,
      };

      setNewlyGeneratedIds(prev => ({ ...prev, [exchangeId]: true }));
      const nextList = [...exchanges, newExchange];
      setExchanges(nextList);
      setPendingTask(null);
      syncExchangesToThreadHistory(nextList);
    } catch (err) {
      const msg = backendError(err);
      const exchangeId = crypto.randomUUID();
      const fallbackExchange: CompletedExchange = {
        id: exchangeId,
        userPrompt: activeTask.userPrompt,
        taskTitle: activeTask.taskTitle,
        responseText: buildLiveDataSummaryFallback(activeTask),
        apiNote: msg,
        jumpHref: /credit|رصيد|exhausted/i.test(msg) ? '/admin/plans?area=mine' : activeTask.jumpHref,
        jumpLabel: /credit|رصيد|exhausted/i.test(msg)
          ? translateText('Manage Plans & Credits')
          : activeTask.jumpLabel,
        metricsSnapshot: snapshot,
        sentAtIso: activeTask.sentAtIso,
        receivedAtIso: new Date().toISOString(),
        creditsDeducted: 0,
        remainingCredits: superAdmin ? null : creditsBalance,
        deepResearch: activeTask.deepResearch,
        rating: null,
        streamed: false,
        attachment: activeTask.attachment
          ? {
              kind: activeTask.attachment.kind,
              name: activeTask.attachment.name,
              mimeType: activeTask.attachment.mimeType,
              sizeBytes: activeTask.attachment.sizeBytes,
              previewUrl: activeTask.attachment.previewUrl,
              durationSec: activeTask.attachment.durationSec,
            }
          : null,
      };

      setNewlyGeneratedIds(prev => ({ ...prev, [exchangeId]: true }));
      const nextList = [...exchanges, fallbackExchange];
      setExchanges(nextList);
      setPendingTask(null);
      syncExchangesToThreadHistory(nextList);
    } finally {
      setExecuting(false);
    }
  };

  const handleRateExchange = (exchangeId: string, vote: 'up' | 'down') => {
    const nextList = exchanges.map(ex => {
      if (ex.id !== exchangeId) return ex;
      const nextVote: MessageRating = ex.rating === vote ? null : vote;
      return { ...ex, rating: nextVote };
    });
    setExchanges(nextList);
    syncExchangesToThreadHistory(nextList);
  };

  const formatShareableReportText = (item: CompletedExchange): string => {
    const plainBody = stripMarkdownForPlainText(item.responseText);
    const metricsLines = item.metricsSnapshot.map(m => `• ${m.label}: ${m.value}`).join('\n');
    return `${item.taskTitle} (${scopeLabel})\n\n${plainBody}\n\n${metricsLines}`;
  };

  const handleCopyExchange = async (item: CompletedExchange) => {
    const textToCopy = formatShareableReportText(item);
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId(curr => (curr === item.id ? null : curr)), 2000);
      showToast.success(translateText('Response copied to clipboard'));
    } catch {
      showToast.info(translateText('Unable to access clipboard'));
    }
  };

  const handleShareExchange = async (item: CompletedExchange) => {
    const shareText = formatShareableReportText(item);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Upklick — ${item.taskTitle}`,
          text: shareText,
        });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(shareText);
      showToast.success(translateText('Share summary copied to clipboard'));
    } catch {
      const blob = new Blob([shareText], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `upklick-report-${item.id.slice(0, 6)}.txt`;
      a.click();
      URL.revokeObjectURL(url);
      showToast.success(translateText('Report exported'));
    }
  };

  const renderAttachmentChip = (
    att: Omit<ChatAttachment, 'audioBase64' | 'textExcerpt'>,
    showAudioPlayer = true,
  ) => (
    <div className="auk-msg-attachment">
      {att.kind === 'image' && att.previewUrl ? (
        <img src={att.previewUrl} alt={att.name} className="auk-msg-attachment-thumb" />
      ) : (
        <span className="auk-msg-attachment-icon" aria-hidden="true">
          {att.kind === 'video' ? (
            <Film size={14} />
          ) : att.kind === 'audio' ? (
            <Mic size={14} />
          ) : att.kind === 'image' ? (
            <ImageIcon size={14} />
          ) : (
            <FileText size={14} />
          )}
        </span>
      )}
      <div className="auk-msg-attachment-meta">
        <strong title={att.name}>{att.name}</strong>
        <span>
          {attachmentTypeLabel(att.kind)} · {formatFileSize(att.sizeBytes)}
        </span>
        {showAudioPlayer && att.kind === 'audio' && att.previewUrl && (
          <audio controls src={att.previewUrl} className="auk-audio-player" preload="metadata" />
        )}
      </div>
    </div>
  );

  const hasConversation = Boolean(pendingTask || exchanges.length > 0);
  const pendingBaseCost = pendingTask ? resolveCost(pendingTask.creditAction) : 0;
  const pendingAttachmentCost = pendingTask ? resolveAttachmentCost(pendingTask.attachment?.kind) : 0;
  const currentTotalCost = pendingBaseCost + pendingAttachmentCost;
  const insufficientCredits =
    !superAdmin && creditsBalance !== null && pendingTask !== null && creditsBalance < currentTotalCost;

  const composerEstimatedCost =
    resolveCost(deepReportMode ? 'copilot_deep_research' : 'copilot_chat') +
    resolveAttachmentCost(draftAttachment?.kind);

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
          <div className="auk-header-glow" aria-hidden="true" />
          <div className="auk-header-top">
            <div className="auk-brand">
              <span className="auk-ai-badge" aria-hidden="true">
                AI
                <Sparkles size={10} />
              </span>
              <div className="auk-brand-copy">
                <h2>{translateText('Ask Upklick')}</h2>
                <p>{translateText('Your smart assistant to get tasks done across your account')}</p>
              </div>
            </div>

            <div className="auk-header-actions">
              <button
                type="button"
                className="auk-icon-btn"
                title={translateText('New chat')}
                aria-label={translateText('New chat')}
                disabled={executing}
                onClick={handleStartNewChat}
              >
                <Plus size={14} />
              </button>
              <button
                type="button"
                className={`auk-icon-btn${showHistory ? ' is-active' : ''}`}
                title={translateText('Previous chats')}
                aria-label={translateText('Previous chats')}
                onClick={() => {
                  setScopeOpen(false);
                  setAttachMenuOpen(false);
                  setShowHistory(v => !v);
                }}
              >
                <History size={14} />
                {savedThreads.length > 0 && (
                  <span className="auk-icon-badge">{savedThreads.length}</span>
                )}
              </button>
              <button
                type="button"
                className="auk-icon-btn"
                title={translateText('Close')}
                aria-label={translateText('Close')}
                onClick={onClose}
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Refined Custom Searchable Scope Selector + Live Balance Chip */}
          <div className="auk-scope-bar">
            <div
              className="auk-scope-dropdown"
              ref={scopeWrapRef}
              onKeyDown={e => {
                if (!scopeOpen) {
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    setAttachMenuOpen(false);
                    setScopeOpen(true);
                  }
                  return;
                }
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setScopeFocusIdx(prev =>
                    navigableScopeIds.length > 0 ? (prev + 1) % navigableScopeIds.length : -1,
                  );
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setScopeFocusIdx(prev =>
                    navigableScopeIds.length > 0
                      ? prev <= 0
                        ? navigableScopeIds.length - 1
                        : prev - 1
                      : -1,
                  );
                } else if (
                  e.key === 'Enter' &&
                  scopeFocusIdx >= 0 &&
                  scopeFocusIdx < navigableScopeIds.length
                ) {
                  e.preventDefault();
                  handleSelectScope(navigableScopeIds[scopeFocusIdx]);
                }
              }}
            >
              <button
                type="button"
                className={`auk-scope-trigger${scopeOpen ? ' is-open' : ''}`}
                aria-haspopup="listbox"
                aria-expanded={scopeOpen}
                aria-label={translateText('Workspace scope')}
                onClick={handleOpenScopeDropdown}
              >
                <span className="auk-scope-trigger-main">
                  <Layers size={13} />
                  <span className="auk-scope-trigger-label">{scopeLabel}</span>
                </span>
                <ChevronDown size={13} className="auk-scope-trigger-chevron" />
              </button>

              {scopeOpen && (
                <div className="auk-scope-popover" role="listbox" aria-label={translateText('Workspace scope')}>
                  <div className="auk-scope-search">
                    <Search size={12} />
                    <input
                      ref={scopeSearchRef}
                      type="text"
                      value={scopeQuery}
                      onChange={e => {
                        setScopeQuery(e.target.value);
                        setScopeFocusIdx(0);
                      }}
                      placeholder={translateText('Search client accounts...')}
                      aria-label={translateText('Search client accounts...')}
                    />
                    {scopeQuery && (
                      <button
                        type="button"
                        className="auk-scope-clear"
                        aria-label={translateText('Clear')}
                        onClick={() => setScopeQuery('')}
                      >
                        <X size={11} />
                      </button>
                    )}
                  </div>

                  <div className="auk-scope-list">
                    {!scopeQuery.trim() && (
                      <>
                        <button
                          type="button"
                          role="option"
                          aria-selected={scope === 'all'}
                          className={`auk-scope-option${scope === 'all' ? ' is-selected' : ''}${navigableScopeIds[scopeFocusIdx] === 'all' ? ' is-focused' : ''}`}
                          onMouseEnter={() => setScopeFocusIdx(navigableScopeIds.indexOf('all'))}
                          onClick={() => handleSelectScope('all')}
                        >
                          <span className="auk-scope-opt-main">
                            <span className="auk-scope-opt-avatar">
                              <Layers size={12} />
                            </span>
                            <span className="auk-scope-opt-copy">
                              <span className="auk-scope-opt-name">
                                {translateText('All client accounts')}
                              </span>
                              <span className="auk-scope-opt-hint">
                                ({clientWorkspaces.length})
                              </span>
                            </span>
                          </span>
                          {scope === 'all' && <Check size={13} />}
                        </button>

                        <button
                          type="button"
                          role="option"
                          aria-selected={scope === 'self'}
                          className={`auk-scope-option${scope === 'self' ? ' is-selected' : ''}${navigableScopeIds[scopeFocusIdx] === 'self' ? ' is-focused' : ''}`}
                          onMouseEnter={() => setScopeFocusIdx(navigableScopeIds.indexOf('self'))}
                          onClick={() => handleSelectScope('self')}
                        >
                          <span className="auk-scope-opt-main">
                            <span className="auk-scope-opt-avatar">
                              <Building2 size={12} />
                            </span>
                            <span className="auk-scope-opt-copy">
                              <span className="auk-scope-opt-name">
                                {translateText('This account')}
                              </span>
                            </span>
                          </span>
                          {scope === 'self' && <Check size={13} />}
                        </button>
                      </>
                    )}

                    {filteredClientWorkspaces.length > 0 ? (
                      <>
                        <div className="auk-scope-section-label">
                          {translateText('Client accounts')}
                        </div>
                        {filteredClientWorkspaces.map(ws => {
                          const selected = scope === ws.id;
                          const focused = navigableScopeIds[scopeFocusIdx] === ws.id;
                          return (
                            <button
                              key={ws.id}
                              type="button"
                              role="option"
                              aria-selected={selected}
                              className={`auk-scope-option${selected ? ' is-selected' : ''}${focused ? ' is-focused' : ''}`}
                              onMouseEnter={() => setScopeFocusIdx(navigableScopeIds.indexOf(ws.id))}
                              onClick={() => handleSelectScope(ws.id)}
                            >
                              <span className="auk-scope-opt-main">
                                <span className="auk-scope-opt-avatar">{ws.initials}</span>
                                <span className="auk-scope-opt-copy">
                                  <span className="auk-scope-opt-name">{ws.name}</span>
                                  {ws.hint && (
                                    <span className="auk-scope-opt-hint" dir="ltr">
                                      {ws.hint}
                                    </span>
                                  )}
                                </span>
                              </span>
                              {selected && <Check size={13} />}
                            </button>
                          );
                        })}
                      </>
                    ) : (
                      <div className="auk-scope-empty">
                        {translateText('No matching client accounts')}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <span className="auk-balance-chip" title={translateText('Admin balance')}>
              <Coins size={11} />
              <span>
                {superAdmin
                  ? translateText('Unlimited')
                  : creditsBalance !== null
                    ? `${creditsBalance.toLocaleString('en-US')}`
                    : '—'}
              </span>
            </span>
          </div>
        </header>

        <div className="auk-body" ref={bodyRef}>
          {showHistory ? (
            /* All Previous Chats View with Professional Search & Filters */
            <div className="auk-history-view">
              <div className="auk-history-head">
                <strong>{translateText('Previous chats')}</strong>
                <button
                  type="button"
                  className="auk-new-chat-pill"
                  onClick={handleStartNewChat}
                >
                  <Plus size={12} />
                  <span>{translateText('New chat')}</span>
                </button>
              </div>

              <div className="auk-history-filters">
                <div className="auk-hist-search">
                  <Search size={12} />
                  <input
                    type="text"
                    value={historyQuery}
                    onChange={e => setHistoryQuery(e.target.value)}
                    placeholder={translateText('Search previous chats...')}
                    aria-label={translateText('Search previous chats...')}
                  />
                  {historyQuery && (
                    <button
                      type="button"
                      className="auk-scope-clear"
                      aria-label={translateText('Clear')}
                      onClick={() => setHistoryQuery('')}
                    >
                      <X size={11} />
                    </button>
                  )}
                </div>

                <div className="auk-hist-filter-row">
                  <AdminCustomSelect
                    size="xs"
                    fullWidth
                    ariaLabel={translateText('Filter by scope')}
                    value={historyScopeFilter}
                    options={historyScopeOptions}
                    onChange={setHistoryScopeFilter}
                    onOpenChange={setHistScopeOpen}
                  />
                </div>

                <div className="auk-hist-chips" role="tablist" aria-label={translateText('Filter conversations')}>
                  {(
                    [
                      { id: 'all', label: translateText('All') },
                      { id: 'reports', label: translateText('Reports') },
                      { id: 'attachments', label: translateText('Attachments') },
                      { id: 'helpful', label: translateText('Helpful') },
                    ] as const
                  ).map(tab => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={historyTab === tab.id}
                      className={`auk-hist-chip${historyTab === tab.id ? ' is-active' : ''}`}
                      onClick={() => setHistoryTab(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredHistoryThreads.length > 0 ? (
                <div className="auk-thread-list">
                  {filteredHistoryThreads.map(thread => {
                    const lastEx = thread.exchanges[thread.exchanges.length - 1];
                    return (
                      <div
                        key={thread.id}
                        className={`auk-thread-card${thread.id === currentThreadId && exchanges.length > 0 ? ' is-current' : ''}`}
                      >
                        <button
                          type="button"
                          className="auk-thread-open-btn"
                          onClick={() => handleOpenSavedThread(thread)}
                        >
                          <strong className="auk-thread-title">{thread.title}</strong>
                          {lastEx && (
                            <span className="auk-thread-snippet">
                              {stripMarkdownForPlainText(lastEx.responseText).slice(0, 95)}
                            </span>
                          )}
                          <span className="auk-thread-meta">
                            <span className="auk-thread-scope-tag">{thread.scopeLabel}</span>
                            <span>
                              {thread.exchanges.length} {translateText('messages')}
                            </span>
                            {thread.totalCredits > 0 && (
                              <span>
                                {thread.totalCredits} {translateText('credits')}
                              </span>
                            )}
                            <span>{formatMessageTime(thread.updatedAtIso, uiLanguage)}</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          className="auk-thread-del-btn"
                          title={translateText('Delete conversation')}
                          aria-label={translateText('Delete conversation')}
                          onClick={() => handleDeleteThread(thread.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="auk-scope-empty">
                  {savedThreads.length === 0
                    ? translateText('No previous conversations yet.')
                    : translateText('No conversations match your current filter.')}
                </div>
              )}
            </div>
          ) : !hasConversation ? (
            /* Compact Welcome & Quick Prompt Cards */
            <>
              <div className="auk-welcome">
                <div className="auk-welcome-orb" aria-hidden="true">
                  <Sparkles size={19} />
                </div>
                <h3>{translateText('Hi, what would you like to review?')}</h3>
                <p>{translateText('Use AI to get quick analytics and actionable answers inside Upklick.')}</p>
              </div>

              <div className="auk-prompt-list">
                {presets.map(preset => {
                  const Icon = preset.icon;
                  const presetCredits = resolveCost(preset.creditAction);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className="auk-prompt-card"
                      onClick={() => handleSelectPreset(preset)}
                    >
                      <span className="auk-prompt-icon" aria-hidden="true">
                        <Icon size={16} />
                      </span>
                      <span className="auk-prompt-copy">
                        <span className="auk-prompt-top-row">
                          <strong>{preset.title}</strong>
                          <span className="auk-prompt-cost-tag">
                            {presetCredits} {translateText('credits')}
                          </span>
                        </span>
                        <span>{preset.description}</span>
                      </span>
                      <ChevronRight size={14} className="auk-prompt-arrow" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            /* Active Executive Conversation Stream */
            <>
              <div className="auk-thread-topbar">
                <div className="auk-scope-pill">
                  <Layers size={11} />
                  <span>
                    {translateText('Scope')}: {scopeLabel}
                  </span>
                </div>
              </div>

              {exchanges.map(item => {
                const animateThisOnce = Boolean(newlyGeneratedIds[item.id]) && !item.streamed;
                return (
                  <React.Fragment key={item.id}>
                    <div className="auk-user-msg-group">
                      <div className="auk-user-bubble">
                        {item.attachment && renderAttachmentChip(item.attachment)}
                        <span>{item.userPrompt}</span>
                      </div>
                      <span className="auk-msg-timestamp">
                        <Clock size={9} />
                        <span>
                          {translateText('Sent')} {formatMessageTime(item.sentAtIso, uiLanguage)}
                        </span>
                      </span>
                    </div>

                    <div className="auk-assistant-card">
                      <div className="auk-assistant-head">
                        <div className="auk-assistant-intro">
                          <Sparkles size={14} />
                          <strong>{item.taskTitle}</strong>
                        </div>
                        <span
                          className="auk-credit-deducted-badge"
                          title={translateText('Credits deducted for this response')}
                        >
                          <Coins size={10} />
                          <span>
                            {superAdmin
                              ? `0 ${translateText('credits')}`
                              : `-${item.creditsDeducted} ${translateText('credits')}${
                                  item.remainingCredits !== null
                                    ? ` · ${item.remainingCredits} ${translateText('left')}`
                                    : ''
                                }`}
                          </span>
                        </span>
                      </div>

                      {item.apiNote && (
                        <div className="auk-error-note" role="status">
                          <AlertCircle size={13} className="shrink-0 mt-0.5" />
                          <span>{item.apiNote}</span>
                        </div>
                      )}

                      <AskUpklickResponse
                        messageId={item.id}
                        text={item.responseText}
                        animateOnce={animateThisOnce}
                        onAnimationComplete={doneId => {
                          setExchanges(curr =>
                            curr.map(ex => (ex.id === doneId ? { ...ex, streamed: true } : ex)),
                          );
                        }}
                      />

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
                          <ArrowUpRight size={12} />
                        </Link>
                      )}

                      {/* Receive Timestamp + Rating + Copy + Share */}
                      <div className="auk-msg-footer">
                        <span className="auk-msg-timestamp">
                          <Clock size={9} />
                          <span>
                            {translateText('Received')} {formatMessageTime(item.receivedAtIso, uiLanguage)}
                          </span>
                        </span>

                        <div className="auk-msg-actions">
                          <button
                            type="button"
                            className={`auk-msg-action-btn${item.rating === 'up' ? ' is-rated-up' : ''}`}
                            title={translateText('Helpful response')}
                            aria-label={translateText('Helpful response')}
                            aria-pressed={item.rating === 'up'}
                            onClick={() => handleRateExchange(item.id, 'up')}
                          >
                            <ThumbsUp size={12} />
                          </button>
                          <button
                            type="button"
                            className={`auk-msg-action-btn${item.rating === 'down' ? ' is-rated-down' : ''}`}
                            title={translateText('Needs improvement')}
                            aria-label={translateText('Needs improvement')}
                            aria-pressed={item.rating === 'down'}
                            onClick={() => handleRateExchange(item.id, 'down')}
                          >
                            <ThumbsDown size={12} />
                          </button>

                          <span className="auk-msg-action-divider" aria-hidden="true" />

                          <button
                            type="button"
                            className={`auk-msg-action-btn${copiedId === item.id ? ' is-copied' : ''}`}
                            title={translateText('Copy response')}
                            aria-label={translateText('Copy response')}
                            onClick={() => void handleCopyExchange(item)}
                          >
                            {copiedId === item.id ? <Check size={12} /> : <Copy size={12} />}
                          </button>
                          <button
                            type="button"
                            className="auk-msg-action-btn"
                            title={translateText('Share response')}
                            aria-label={translateText('Share response')}
                            onClick={() => void handleShareExchange(item)}
                          >
                            <Share2 size={12} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}

              {pendingTask && (
                <>
                  <div className="auk-user-msg-group">
                    <div className="auk-user-bubble">
                      {pendingTask.attachment && renderAttachmentChip(pendingTask.attachment)}
                      <span>{pendingTask.userPrompt}</span>
                    </div>
                    <span className="auk-msg-timestamp">
                      <Clock size={9} />
                      <span>
                        {translateText('Sent')} {formatMessageTime(pendingTask.sentAtIso, uiLanguage)}
                      </span>
                    </span>
                  </div>

                  {executing ? (
                    <AskUpklickThinkingCard isDeepReport={pendingTask.deepResearch} />
                  ) : (
                    <div className="auk-assistant-card">
                      <div className="auk-assistant-intro">
                        <Sparkles size={14} />
                        <span>{pendingTask.introText}</span>
                      </div>

                      <div className="auk-task-preview">
                        <div className="auk-task-preview-head">
                          <strong>{translateText('Paid Task Preview')}</strong>
                          <span className="auk-task-preview-badge-icon" aria-hidden="true">
                            <Layers size={12} />
                          </span>
                        </div>

                        <div className="auk-task-rows">
                          <div className="auk-task-row">
                            <span>{translateText('Task')}</span>
                            <b>{pendingTask.taskTitle}</b>
                          </div>
                          <div className="auk-task-row">
                            <span>{translateText('Analysis type')}</span>
                            <b>
                              {pendingTask.deepResearch
                                ? `${translateText('Deep report')} (${pendingBaseCost} ${translateText('credits')})`
                                : `${translateText('Standard Q&A')} (${pendingBaseCost} ${translateText('credits')})`}
                            </b>
                          </div>
                          {pendingTask.attachment && (
                            <div className="auk-task-row">
                              <span>
                                {translateText('Attachment')} ({attachmentTypeLabel(pendingTask.attachment.kind)})
                              </span>
                              <b>
                                +{pendingAttachmentCost} {translateText('credits')}
                              </b>
                            </div>
                          )}
                          <div className="auk-task-row">
                            <span>{translateText('Scope')}</span>
                            <b>{pendingTask.periodLabel}</b>
                          </div>
                          <div className="auk-task-row">
                            <span>{translateText('Cost')}</span>
                            <span className="auk-cost-pill">
                              {superAdmin
                                ? `0 ${translateText('credits')}`
                                : `${currentTotalCost} ${translateText('credits')}`}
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
                            <AlertCircle size={14} className="shrink-0 mt-0.5" />
                            <span>
                              {translateText('Insufficient credits for this AI task.')}{' '}
                              <Link
                                to="/admin/plans?area=mine"
                                onClick={onClose}
                                style={{ textDecoration: 'underline', fontWeight: 700 }}
                              >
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
                                <LoaderCircle size={14} className="adm-spin" />
                                <span>{translateText('Generating report…')}</span>
                              </>
                            ) : (
                              <>
                                <Sparkles size={14} />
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
                            {ar ? <ChevronRight size={13} /> : <ChevronLeft size={13} />}
                            <span>{translateText('Back')}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>

        {/* Rich Composer Footer: Analysis Mode Switch, Attachment Preview, Voice Recorder & Input */}
        <footer className="auk-footer" ref={attachWrapRef}>
          <input
            ref={fileInputRef}
            type="file"
            hidden
            onChange={e => void handleFileChosen(e)}
          />

          {attachMenuOpen && (
            <div className="auk-attach-menu" role="menu" aria-label={translateText('Attach media')}>
              <button
                type="button"
                role="menuitem"
                className="auk-attach-opt"
                onClick={() => triggerFilePicker('image/*')}
              >
                <span className="auk-attach-opt-left">
                  <ImageIcon size={13} />
                  <span>{translateText('Attach image')}</span>
                </span>
                <span className="auk-attach-opt-weight">
                  +{resolveAttachmentCost('image')} {translateText('credits')}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                className="auk-attach-opt"
                onClick={() => triggerFilePicker('.pdf,.doc,.docx,.csv,.txt,.md,.json,.xlsx,.xls')}
              >
                <span className="auk-attach-opt-left">
                  <FileText size={13} />
                  <span>{translateText('Attach document')}</span>
                </span>
                <span className="auk-attach-opt-weight">
                  +{resolveAttachmentCost('document')} {translateText('credits')}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                className="auk-attach-opt"
                onClick={() => triggerFilePicker('video/mp4,video/webm,video/quicktime,video/*')}
              >
                <span className="auk-attach-opt-left">
                  <Film size={13} />
                  <span>{translateText('Attach video')}</span>
                </span>
                <span className="auk-attach-opt-weight">
                  +{resolveAttachmentCost('video')} {translateText('credits')}
                </span>
              </button>
            </div>
          )}

          {/* Analysis Mode & Live Credit Weight Indicator */}
          <div className="auk-composer-meta-row">
            <div className="auk-mode-switch" role="group" aria-label={translateText('Analysis type')}>
              <button
                type="button"
                className={`auk-mode-pill${!deepReportMode ? ' is-active' : ''}`}
                onClick={() => setDeepReportMode(false)}
              >
                <span>{translateText('Standard Q&A')}</span>
              </button>
              <button
                type="button"
                className={`auk-mode-pill${deepReportMode ? ' is-active' : ''}`}
                onClick={() => setDeepReportMode(true)}
              >
                <Sparkles size={10} />
                <span>{translateText('Deep report')}</span>
              </button>
            </div>

            <span className="auk-live-cost-hint">
              {superAdmin
                ? `0 ${translateText('credits')}`
                : `${composerEstimatedCost} ${translateText('credits')}`}
            </span>
          </div>

          {/* Pre-Send Attachment Preview */}
          {draftAttachment && (
            <div className="auk-composer-attachment">
              <div className="auk-composer-att-main">
                {renderAttachmentChip(draftAttachment, true)}
              </div>
              <span className="auk-composer-att-cost">
                +{resolveAttachmentCost(draftAttachment.kind)} {translateText('credits')}
              </span>
              <button
                type="button"
                className="auk-composer-att-remove"
                title={translateText('Remove attachment')}
                aria-label={translateText('Remove attachment')}
                onClick={() => setDraftAttachment(null)}
              >
                <X size={13} />
              </button>
            </div>
          )}

          {recording ? (
            <div className="auk-voice-bar" role="status" aria-live="polite">
              <div className="auk-voice-status">
                <span className="auk-voice-dot" aria-hidden="true" />
                <span>{translateText('Recording voice…')}</span>
                <span dir="ltr">{formatDuration(recordSeconds)}</span>
              </div>
              <div className="auk-voice-actions">
                <button
                  type="button"
                  className="auk-voice-btn"
                  onClick={() => stopVoiceRecording(true)}
                >
                  {translateText('Cancel')}
                </button>
                <button
                  type="button"
                  className="auk-voice-btn is-stop"
                  onClick={() => stopVoiceRecording(false)}
                >
                  <Square size={10} />
                  <span>{translateText('Attach')}</span>
                </button>
              </div>
            </div>
          ) : (
            <form
              className="auk-input-form"
              onSubmit={handleCustomSubmit}
              onFocusCapture={handleComposerFocus}
            >
              <button
                type="button"
                className={`auk-tool-btn${attachMenuOpen ? ' is-active' : ''}`}
                title={translateText('Attach media')}
                aria-label={translateText('Attach media')}
                disabled={executing}
                onClick={() => {
                  setScopeOpen(false);
                  setAttachMenuOpen(v => !v);
                }}
              >
                <Paperclip size={14} />
              </button>

              <button
                type="button"
                className="auk-tool-btn"
                title={translateText('Record voice message')}
                aria-label={translateText('Record voice message')}
                disabled={executing}
                onClick={() => void startVoiceRecording()}
              >
                <Mic size={14} />
              </button>

              <input
                type="text"
                value={input}
                onFocus={handleComposerFocus}
                onClick={handleComposerFocus}
                onChange={e => setInput(e.target.value)}
                placeholder={translateText('Write your question or request...')}
                aria-label={translateText('Write your question or request...')}
                disabled={executing}
              />

              <button
                type="submit"
                className="auk-send-btn"
                disabled={(!input.trim() && !draftAttachment) || executing}
                aria-label={translateText('Send')}
                title={translateText('Send')}
              >
                <Send size={14} />
              </button>
            </form>
          )}
        </footer>
      </aside>
    </>
  );
};
