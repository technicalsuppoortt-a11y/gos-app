import { AutomationLoading } from './AutomationLoading'
import { useCloudState, useEntities, useWorkspaceResourcesReady, waitForWorkspaceResource } from '../backend/workspace';
import { useBusinessMetrics } from '../backend/metrics';
import { callBackend, backendError } from '../backend/firebase';
import { cloudStorage } from '../backend/workspace';
import { useWorkspaceAccess } from './settings/useModuleAccess';
import { formatDisplayMessage, useUILanguage, translateText, localizeNode } from '../i18n/display';
import React from "react";
import { gosApi, type FollowUpOverviewData, type FollowUpOverviewRecentConversation, type GosSourceInput } from '../backend/gosApi';
import { registerScopedCacheClearer } from '../backend/bootCache';
import { preloadableLazy } from '../router/preloadableLazy';
import { store } from '../store';
import { useGosAI } from '../backend/useGosAI';
import { publishAssistantToUnifiedAIStore } from '../backend/aiStatusStore';
import { useGosInbox } from '../backend/useGosInbox';
import { useSupportRouting } from '../backend/supportRouting';
import { isSupportMemberRole } from './settings/localState';
import { makeLead } from './crm/model';
import { useAgentConfiguration } from '../backend/useAgentConfiguration';
import { api as channelApi, isChannelLinked, readWarmChannels, type Channel as LiveChannel, type MetaPage } from './flow-builder/api';
import { metaConnectWindow } from './flow-builder/metaSdk';
import { createPortal } from "react-dom";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { showToast } from "../utils/toast";
import {
  Activity,
  Archive,
  LayoutDashboard,
  Calendar,
  Pencil,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bot,
  BookMarked,
  HandCoins,
  ScanText,
  HelpCircle,
  Package,
  Shield,
  MessageSquare,
  MessageSquareMore,
  Repeat,
  UserCheck,
  CalendarDays,
  ChevronDown,
  Clock,
  CreditCard,
  Globe2,
  Inbox,
  Mail,
  Plus,
  Search,
  Send,
  Settings,
  Settings2,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  X,
  Zap,
  Star,
  Link2,
  FileText,
  BookOpen,
  Webhook,
  MoreHorizontal,
  Trash2,
  PencilLine,
  Save,
  Timer,
  BellRing,
  Workflow,
  Megaphone,
  LayoutGrid,
  RefreshCw, Layers, CheckCircle2,
} from "lucide-react";
import { BarsCard, KpiRow, SectionHead, SubTabs, TopList } from "./automation-hub/SectionKit";

const SECTION_LABEL: Partial<Record<string, string>> = { "Flow Builder": "Automation Flows", Automations: "Follow-Up", Campaign: "WhatsApp", Templates: "WhatsApp", Email: "Email Marketing", SMS: "SMS", "Track Leads": "Track Leads", "Settings & Analysis": "Settings & Analysis" };
import {
  FOLLOW_UP_LIFECYCLE,
  addLeadActivity,
  setLeadConsent,
  setLeadFollowUpState,
  type CanonicalLead,
  type FollowUpLifecycleState,
  type MessagingChannel,
} from "../store/slices/crmSlice";
import type { RootState, AppDispatch } from "../store";
import "./ai-followup.css";
import { MenuSelect, WorkflowActionField, WorkflowMessageField, WorkflowTimeline, WorkflowTriggerFields } from './follow-up-workflow-fields';
import { WORKFLOWS_KEY, type SequenceStep, type Workflow as SavedWorkflow } from './follow-up-workflow';
import { FollowUpTopBar, type FollowUpMainTab, type TopBarChannelItem } from './follow-up/FollowUpTopBar';
import { FollowUpOverview } from './follow-up/FollowUpOverview';
import { useKeepAliveTabActive } from '../components/layout/UserKeepAliveOutlet';

const OVERVIEW_SWR_PREFIX = 'gos.followup.overview.v1:';
const OVERVIEW_SWR_TTL_MS = 10 * 60 * 1000;
const OVERVIEW_FRESH_SKIP_MS = 20_000;
const FOLLOW_UP_KPI_RESOURCES = ['leads', 'bookings', 'transactions', 'conversations'] as const;
const FOLLOW_UP_METRICS_FILTER = { days: 30, excludeSaves: true } as const;
const warmOverviewCache = new Map<string, { data: FollowUpOverviewData; ts: number }>();
const inFlightOverview = new Map<string, Promise<FollowUpOverviewData>>();

registerScopedCacheClearer(() => {
  warmOverviewCache.clear();
  inFlightOverview.clear();
});

function readWarmOverview(scopeKey: string): FollowUpOverviewData | null {
  if (!scopeKey || scopeKey.startsWith(':') || scopeKey.includes('::')) return null;
  const mem = warmOverviewCache.get(scopeKey);
  if (mem && Date.now() - mem.ts <= OVERVIEW_SWR_TTL_MS) return mem.data;
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(`${OVERVIEW_SWR_PREFIX}${scopeKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { data?: FollowUpOverviewData; ts?: number };
    if (!parsed || typeof parsed.ts !== 'number' || Date.now() - parsed.ts > OVERVIEW_SWR_TTL_MS) return null;
    if (!parsed.data || !parsed.data.kpis) return null;
    warmOverviewCache.set(scopeKey, { data: parsed.data, ts: parsed.ts });
    return parsed.data;
  } catch {
    return null;
  }
}

function writeWarmOverview(scopeKey: string, data: FollowUpOverviewData): void {
  if (!scopeKey || scopeKey.startsWith(':') || scopeKey.includes('::')) return;
  const ts = Date.now();
  warmOverviewCache.set(scopeKey, { data, ts });
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.setItem(`${OVERVIEW_SWR_PREFIX}${scopeKey}`, JSON.stringify({ data, ts }));
  } catch {
    /* ignore storage quota errors */
  }
}

function fetchOverviewDeduplicated(scopeKey: string, days: 7 | 14 | 30, refresh = false): Promise<FollowUpOverviewData> {
  if (!refresh) {
    const existing = inFlightOverview.get(scopeKey);
    if (existing) return existing;
  }
  const pending = gosApi
    .followUpOverview(days, refresh)
    .then(data => {
      writeWarmOverview(scopeKey, data);
      return data;
    })
    .finally(() => {
      if (inFlightOverview.get(scopeKey) === pending) inFlightOverview.delete(scopeKey);
    });
  if (!refresh) inFlightOverview.set(scopeKey, pending);
  return pending;
}

/** Prefetches Follow-Up overview metrics into the scoped SWR cache during idle/hover. */
export function prefetchFollowUpOverview(days: 7 | 14 | 30 = 7): Promise<void> {
  const auth = store.getState().auth;
  if (!auth.token || !auth.user?.id || !auth.tenant?.id) return Promise.resolve();
  const scopeKey = `${auth.user.id}:${auth.tenant.id}:${days}`;
  const mem = warmOverviewCache.get(scopeKey);
  if (mem && Date.now() - mem.ts < 30_000) return Promise.resolve();
  return fetchOverviewDeduplicated(scopeKey, days, false).then(() => undefined, () => undefined);
}

// Secondary sub-tabs & editors are lazy-loaded so the Overview tab renders with minimal parse cost.
const AIEmployeeTab = preloadableLazy(() => import('./follow-up/AIEmployeeTab').then(module => ({ default: module.AIEmployeeTab })));
const KnowledgeTrainingTab = preloadableLazy(() => import('./follow-up/KnowledgeTrainingTab').then(module => ({ default: module.KnowledgeTrainingTab })));
const FollowUpSettingsTab = preloadableLazy(() => import('./follow-up/FollowUpSettingsTab').then(module => ({ default: module.FollowUpSettingsTab })));
const LeadTrackingPanel = preloadableLazy(() => import('./LeadTrackingPanel').then(module => ({ default: module.LeadTrackingPanel })));
const GosPlayground = preloadableLazy(() => import('./GosPlayground').then(module => ({ default: module.GosPlayground })));
const KnowledgeWorkflow = preloadableLazy(() => import('./KnowledgeWorkflow').then(module => ({ default: module.KnowledgeWorkflow })));

// Loaded only when the tab opens, so React Flow stays out of the main bundle.
const FlowBuilderTab = preloadableLazy(() => import("./flow-builder/FlowBuilder").then(module => ({ default: module.FlowBuilderTab })));
const CampaignsTab = preloadableLazy(() => import("./campaigns/Campaigns").then(module => ({ default: module.CampaignsTab })));
const AutomationHub = preloadableLazy(() => import("./automation-hub/AutomationHub").then(module => ({ default: module.AutomationHub })));
const ChannelSoon = preloadableLazy(() => import("./automation-hub/ChannelSoon").then(module => ({ default: module.ChannelSoon })));
const WaTemplatesTab = preloadableLazy(() => import("./templates/WaTemplates").then(module => ({ default: module.WaTemplatesTab })));

export function preloadAutomationHub() {
  return AutomationHub.preload();
}

export function preloadFollowUpTab(target: FollowUpMainTab) {
  if (target === 'AI Assistants') return AIEmployeeTab.preload();
  if (target === 'Knowledge') return KnowledgeTrainingTab.preload();
  if (target === 'Settings') return FollowUpSettingsTab.preload();
  return Promise.resolve();
}

type Props = { notify?: (message: string) => void; section?: "follow-up" | "automation" };
type Tab =
  | "Overview"
  | "Track Leads"
  | "Conversations"
  | "AI Assistants"
  | "Knowledge"
  | "Automations"
  | "Flow Builder"
  | "Templates"
  | "Analytics"
  | "Settings"
  | "Campaign"
  | "Email"
  | "SMS"
  | "Settings & Analysis";
type Channel = {
  id: string;
  name: string;
  icon: React.ElementType;
  className: string;
  conversations: string;
};
type FollowUpConversation = {
  leadId: string;
  displayName: string;
  channel: MessagingChannel | "website";
  excerpt: string;
  time: string;
  state: FollowUpLifecycleState;
};
type KnowledgeSource = {
  id: string;
  name: string;
  type: "url" | "file" | "text" | "products" | "faq" | "instructions";
  detail: string;
  content?: string;
  status?: string;
};
type TemplateItem = {
  id: string;
  title: string;
  description: string;
  iconKey: string;
  custom?: boolean;
  category?: string;
  prompt?: string;
  variables?: string;
};
type FollowUpSettings = {
  responseDelay: string;
  tone: string;
  maxAttempts: number;
  autoEscalation: boolean;
};
const readLocal = <T,>(key: string, fallback: T): T => {
  try {
    if (typeof cloudStorage === 'undefined') return fallback;
    const raw = cloudStorage.getItem(key);
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (value === null || typeof value !== typeof fallback || (Array.isArray(fallback) !== Array.isArray(value))) return fallback;
    if (Array.isArray(value)) {
      const strings = (item: Record<string, unknown>, keys: string[]) => keys.every(field => typeof item[field] === 'string');
      const valid = value.filter(item => {
        if (!item || typeof item !== 'object' || typeof item.id !== 'string') return false;
        if (key === WORKFLOWS_KEY) return strings(item, ['name', 'description', 'trigger', 'from', 'to', 'actionType']) && typeof item.active === 'boolean' && Array.isArray(item.sequenceSteps) && item.sequenceSteps.every((step: unknown) => !!step && typeof step === 'object' && strings(step as Record<string, unknown>, ['id', 'delay', 'unit', 'action']));
        if (key === TEMPLATES_KEY) return strings(item, ['title', 'description', 'iconKey']);
        return strings(item, ['name', 'type', 'detail']);
      });
      return (value.length && !valid.length ? fallback : valid) as T;
    }
    if (typeof fallback === 'object' && fallback !== null) {
      const merged = { ...fallback } as Record<string, unknown>;
      for (const [field, expected] of Object.entries(fallback)) {
        const saved = (value as Record<string, unknown>)[field];
        if (typeof saved === typeof expected) merged[field] = saved;
      }
      return merged as T;
    }
    return value as T;
  } catch {
    return fallback;
  }
};
const writeLocal = (key: string, value: unknown) => {
  try {
    if (typeof cloudStorage !== 'undefined') cloudStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Keep the current session usable when storage is unavailable. */
  }
};
const KNOWLEDGE_KEY = "gos.ai-followup.knowledge.v1";
const TEMPLATES_KEY = "gos.ai-followup.templates.v1";
const SETTINGS_KEY = "gos.ai-followup.settings.v1";
const InstagramBrand = ({ size = 18 }: { size?: number }) => { useUILanguage(); return ((
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <rect
      x="3.5"
      y="3.5"
      width="17"
      height="17"
      rx="5"
      fill="none"
      stroke="white"
      strokeWidth="1.8"
    />
    <circle
      cx="12"
      cy="12"
      r="4"
      fill="none"
      stroke="white"
      strokeWidth="1.8"
    />
    <circle cx="17.4" cy="6.8" r="1.1" fill="white" />
  </svg>
)); };
const FacebookBrand = ({ size = 18 }: { size?: number }) => { useUILanguage(); return ((
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="white"
      d="M13.9 21v-8.1h2.72l.4-3.16H13.9V7.72c0-.91.25-1.53 1.57-1.53h1.67V3.36c-.29-.04-1.28-.12-2.43-.12-2.4 0-4.04 1.47-4.04 4.17v2.32H7.95v3.16h2.72V21h3.23Z"
    />
  </svg>
)); };
const WhatsAppBrand = ({ size = 18 }: { size?: number }) => { useUILanguage(); return ((
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="none"
      stroke="white"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M20 11.7a8 8 0 0 1-11.8 7L4 20l1.3-4A8 8 0 1 1 20 11.7Z"
    />
    <path
      fill="white"
      d="M16.6 14.1c-.23-.12-1.36-.67-1.57-.75-.21-.08-.36-.12-.52.12-.15.23-.6.75-.74.9-.13.15-.27.17-.5.06-.23-.12-.97-.36-1.85-1.13-.68-.61-1.14-1.36-1.28-1.59-.13-.23-.01-.36.1-.48.1-.1.23-.27.35-.41.12-.13.15-.23.23-.38.08-.15.04-.29-.02-.41-.06-.12-.52-1.26-.72-1.72-.19-.45-.38-.39-.52-.4h-.44c-.15 0-.4.06-.62.29-.21.23-.81.79-.81 1.93s.84 2.24.95 2.4c.12.15 1.65 2.51 3.99 3.51.56.24.99.39 1.33.5.56.18 1.06.15 1.46.09.45-.07 1.37-.56 1.56-1.1.2-.54.2-1 .14-1.1-.06-.09-.21-.15-.44-.27Z"
    />
  </svg>
)); };
const MessengerBrand = ({ size = 18 }: { size?: number }) => { useUILanguage(); return ((
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="white"
      d="M12 3.2c-5.12 0-9.2 3.77-9.2 8.68 0 2.6 1.2 4.91 3.14 6.49.16.13.25.31.26.51l.06 1.67c.02.52.56.87 1.04.66l1.87-.83c.16-.07.33-.08.5-.04.74.21 1.52.32 2.33.32 5.12 0 9.2-3.77 9.2-8.68S17.12 3.2 12 3.2Zm4.52 6.54-2.7 4.29a1.3 1.3 0 0 1-1.98.35l-1.94-1.42a.65.65 0 0 0-.78 0l-2.88 2.18c-.38.29-.89-.17-.63-.57l2.7-4.29a1.3 1.3 0 0 1 1.98-.35l1.94 1.42c.24.18.55.18.78 0l2.88-2.18c.38-.29.89.17.63.57Z"
    />
  </svg>
)); };
const WebsiteChatBrand = ({ size = 18 }: { size?: number }) => { useUILanguage(); return ((
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <circle
      cx="12"
      cy="12"
      r="9"
      fill="none"
      stroke="white"
      strokeWidth="1.5"
    />
    <path
      d="M3.5 12h17M12 3c2.2 2.4 3.3 5.4 3.3 9s-1.1 6.6-3.3 9c-2.2-2.4-3.3-5.4-3.3-9S9.8 5.4 12 3Z"
      fill="none"
      stroke="white"
      strokeWidth="1.35"
    />
  </svg>
)); };
const AssistantRobot = () => { useUILanguage(); return ((
  <svg
    className="af-robot-render"
    viewBox="0 0 64 64"
    role="img"
    aria-label={translateText("Upklick assistant robot")}
  >
    <defs>
      <linearGradient id="af-robot-shell" x1="10%" y1="8%" x2="90%" y2="100%">
        <stop stopColor="#fff" />
        <stop offset=".55" stopColor="#e8edf4" />
        <stop offset="1" stopColor="#bbc6d5" />
      </linearGradient>
      <linearGradient id="af-robot-face" x1="10%" y1="0" x2="90%" y2="100%">
        <stop stopColor="#30425d" />
        <stop offset="1" stopColor="#111d31" />
      </linearGradient>
      <linearGradient id="af-robot-glint" x1="0" y1="0" x2="1" y2="1">
        <stop stopColor="#fff" stopOpacity=".9" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
      </linearGradient>
    </defs>
    <path d="M32 7v5" stroke="#93a3b8" strokeWidth="3" strokeLinecap="round" />
    <circle cx="32" cy="6" r="3" fill="#A78BFA" />
    <rect
      x="8"
      y="18"
      width="48"
      height="37"
      rx="15"
      fill="#bdc8d7"
      opacity=".45"
    />
    <rect
      x="10"
      y="15"
      width="44"
      height="39"
      rx="14"
      fill="url(#af-robot-shell)"
      stroke="#d5dde8"
    />
    <rect
      x="15"
      y="22"
      width="34"
      height="24"
      rx="9"
      fill="url(#af-robot-face)"
    />
    <path
      d="M18 25c6-4 18-4 25 0"
      stroke="url(#af-robot-glint)"
      strokeWidth="2"
      fill="none"
      opacity=".6"
    />
    <ellipse cx="24" cy="33" rx="3.2" ry="4" fill="#74d8ff" />
    <ellipse cx="40" cy="33" rx="3.2" ry="4" fill="#74d8ff" />
    <circle cx="25" cy="32" r="1" fill="white" />
    <circle cx="41" cy="32" r="1" fill="white" />
    <path
      d="M26 40c3 2 9 2 12 0"
      stroke="#92a8c3"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
    <rect x="5" y="27" width="5" height="13" rx="2.5" fill="#d9e0e9" />
    <rect x="54" y="27" width="5" height="13" rx="2.5" fill="#d9e0e9" />
  </svg>
)); };
const tabs: Tab[] = [
  "Overview",
  "Track Leads",
  "AI Assistants",
  "Knowledge",
  "Automations",
  "Flow Builder",
  "Templates",
  "Analytics",
  "Settings",
];
const tabIcons: Record<Tab, React.ElementType | null> = {
  Overview: null,
  "Track Leads": Target,
  Conversations: MessageSquareMore,
  "AI Assistants": UserCheck,
  Knowledge: Archive,
  Automations: Repeat,
  "Flow Builder": Workflow,
  Templates: BookMarked,
  Analytics: BarChart3,
  Settings: Settings,
  Campaign: Megaphone,
  Email: null,
  SMS: null,
  "Settings & Analysis": BarChart3,
};
// Automation & Campaign page: same screens, grouped under its own tabs.
const automationTabs: Tab[] = ["Overview", "Flow Builder", "Track Leads", "Campaign", "Automations", "Templates", "Settings & Analysis"];
const automationTabMeta: Partial<Record<Tab, { label: string; icon: React.ElementType; bg: string; fg: string }>> = {
  Overview: { label: "Overview", icon: LayoutDashboard, bg: "#EDE9FE", fg: "#7C3AED" },
  "Flow Builder": { label: "Automation", icon: Zap, bg: "#FFEDD5", fg: "#EA580C" },
  "Track Leads": { label: "Track Leads", icon: Target, bg: "#F3E8FF", fg: "#7C3AED" },
  Campaign: { label: "Campaign", icon: Megaphone, bg: "#FCE7F3", fg: "#DB2777" },
  Automations: { label: "Follow Up", icon: Send, bg: "#DCFCE7", fg: "#16A34A" },
  Templates: { label: "Templates", icon: LayoutGrid, bg: "#EDE9FE", fg: "#7C3AED" },
  "Settings & Analysis": { label: "Settings & Analysis", icon: BarChart3, bg: "#DBEAFE", fg: "#2563EB" },
};
const channelDefinitions: Channel[] = [
  {
    id: "instagram",
    name: "Instagram",
    icon: InstagramBrand,
    className: "af-instagram",
    conversations: "1,234 conversations",
  },
  /* Facebook channel integration disabled:
  {
    id: "facebook",
    name: "Facebook",
    icon: FacebookBrand,
    className: "af-facebook",
    conversations: "856 conversations",
  },
  */
  {
    id: "whatsapp",
    name: "WhatsApp",
    icon: WhatsAppBrand,
    className: "af-whatsapp",
    conversations: "642 conversations",
  },
  {
    id: "messenger",
    name: "Messenger",
    icon: MessengerBrand,
    className: "af-messenger",
    conversations: "421 conversations",
  },
  {
    id: "website",
    name: "Website Chat",
    icon: WebsiteChatBrand,
    className: "af-web",
    conversations: "318 conversations",
  },
];
export const defaultWorkflows: SavedWorkflow[] = [];
const defaultTemplates: TemplateItem[] = [];
const defaultKnowledge: KnowledgeSource[] = [];
const conversationRecords: FollowUpConversation[] = [];
const stateTone = (state: FollowUpLifecycleState) =>
  ({
    NEW: "blue",
    CONTACTED: "blue",
    CONVERSING: "violet",
    QUALIFYING: "violet",
    QUALIFIED: "mint",
    BOOKING_OFFERED: "orange",
    BOOKED: "mint",
    PRE_MEETING_REMINDER: "blue",
    POST_MEETING: "mint",
    NO_SHOW: "orange",
    CUSTOMER: "slate",
    NURTURE_REACTIVATION: "pink",
    HUMAN_HANDOFF: "orange",
    STOPPED_INELIGIBLE: "slate",
  })[state];
const stateLabel = (state: FollowUpLifecycleState) =>
  FOLLOW_UP_LIFECYCLE.find((item) => item.state === state)?.label ?? state;
const knowledgeIconFor = (type: KnowledgeSource["type"]): React.ElementType =>
  ({
    url: Link2,
    file: FileText,
    text: ScanText,
    products: Package,
    faq: HelpCircle,
    instructions: BookOpen,
  })[type];
const templateIconFor = (key: string): React.ElementType =>
  ({
    help: HelpCircle,
    calendar: Calendar,
    package: Package,
    shield: Shield,
    mail: Mail,
    plus: Plus,
    zap: Zap,
    book: BookOpen,
  })[key] ?? Sparkles;
const workflowIconFor = (action: string): React.ElementType =>
  action.toLowerCase().includes("calendar")
    ? Calendar
    : action.toLowerCase().includes("wait") ||
        action.toLowerCase().includes("delay")
      ? Clock
      : action.toLowerCase().includes("webhook") ||
          action.toLowerCase().includes("crm")
        ? Webhook
        : action.toLowerCase().includes("whatsapp") ||
            action.toLowerCase().includes("instagram")
          ? Send
          : Mail;

const ChannelMark = ({ channel }: { channel: string }) => {
  useUILanguage();
  const Brand =
    channel === "instagram"
      ? InstagramBrand
      : channel === "facebook"
        ? FacebookBrand
        : channel === "whatsapp"
          ? WhatsAppBrand
          : channel === "messenger"
            ? MessengerBrand
            : channel === "website"
              ? WebsiteChatBrand
              : Mail;
  return (
    <span
      className={`af-channel-mark ${channel === "whatsapp" ? "af-whatsapp" : channel === "facebook" ? "af-facebook" : channel === "messenger" ? "af-messenger" : channel === "website" ? "af-web" : channel === "email" ? "af-email" : "af-instagram"}`}
    >
      <Brand size={17} />
    </span>
  );
};
const Avatar = ({
  lead,
  small = false,
  channel,
  altName,
}: {
  lead: CanonicalLead;
  small?: boolean;
  channel?: string;
  altName?: string;
}) => { useUILanguage(); return ((
  <span className="af-avatar-wrap">
    <img
      src={`https://i.pravatar.cc/150?u=${lead.id}`}
      alt={altName ?? lead.name}
      className={`af-avatar ${small ? "af-avatar-small" : ""}`}
      style={{ objectFit: "cover" }}
    />
    {localizeNode(channel && (
      <span className="af-avatar-badge">
        <ChannelMark channel={channel} />
      </span>
    ))}
  </span>
)); };
const StateBadge = ({ state }: { state: FollowUpLifecycleState }) => {
  useUILanguage();
  const group =
    state === "NEW"
      ? "new"
      : ["CONTACTED", "CONVERSING", "QUALIFYING", "QUALIFIED"].includes(state)
        ? "interested"
        : ["BOOKING_OFFERED", "BOOKED", "PRE_MEETING_REMINDER"].includes(state)
          ? "booking"
          : state === "HUMAN_HANDOFF"
            ? "question"
            : stateTone(state);
  const label =
    group === "new"
      ? "New Lead"
      : group === "interested"
        ? "Interested"
        : group === "booking"
          ? "Booking"
          : group === "question"
            ? "Question"
            : stateLabel(state);
  return <span className={`af-state af-state-${group}`}>{localizeNode(label)}</span>;
};
const Modal = ({
  title,
  subtitle,
  children,
  close,
  width,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  close: () => void;
  width?: string;
}) => {
  useUILanguage();
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [close]);

  return createPortal(
    <div
      className="af-modal-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'grid',
        placeItems: 'center',
        padding: '20px',
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        className="af-modal"
        style={width ? { width, maxWidth: '95vw', position: 'relative', zIndex: 100000 } : { position: 'relative', zIndex: 100000 }}
        role="dialog"
        aria-modal="true"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="af-modal-head">
          <div>
            <h3>{localizeNode(title)}</h3>
            {subtitle && <p>{localizeNode(subtitle)}</p>}
          </div>
          <button className="af-icon-button" onClick={close} aria-label={translateText("Close")}>
            <X size={18} />
          </button>
        </div>
        {localizeNode(children)}
      </div>
    </div>,
    document.body
  );
};

export const AIFollowUp: React.FC<Props> = ({ notify: notifyParent, section = "follow-up" }) => {
  const isAutomation = section === "automation";
  const isTabActive = useKeepAliveTabActive();
  const { isViewer, canWrite } = useWorkspaceAccess();
  const followUpReadOnly = isViewer || !canWrite('follow-up');
  useUILanguage();
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const metrics = useBusinessMetrics(FOLLOW_UP_METRICS_FILTER);
  const explicitDemoMode = import.meta.env.VITE_LOCAL_DEMO === 'true';
  // ?tab=flows / ?tab=channels (also where Facebook Login returns) open the Flow Builder tab.
  const query = new URLSearchParams(window.location.search);
  const initialTab = query.get("tab");
  const [tab, setTab] = React.useState<Tab>(() => {
    if (initialTab === "employee" || initialTab === "assistants") return "AI Assistants";
    if (initialTab === "track-leads" || initialTab === "tracks") return "Track Leads";
    if (initialTab === "knowledge") return "Knowledge";
    if (initialTab === "settings") return "Settings";
    if (initialTab === "campaigns") return "Campaign";
    return initialTab === "flows" || initialTab === "channels" ? "Flow Builder" : "Overview";
  });
  const [hasVisitedKnowledge, setHasVisitedKnowledge] = React.useState(() => tab === 'Knowledge');
  React.useEffect(() => {
    if (tab === 'Knowledge') setHasVisitedKnowledge(true);
  }, [tab]);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const needsLiveInbox = isTabActive && !explicitDemoMode && (tab === 'Conversations' || tab === 'Settings & Analysis' || tab === 'Analytics' || Boolean(selectedId));
  const liveGosInbox = useGosInbox(needsLiveInbox, '');
  const needsSupportRouting = isTabActive && !isAutomation && (tab === 'Conversations' || tab === 'Settings & Analysis' || Boolean(selectedId));
  const {
    members: workspaceMembers,
    getShiftStatus,
    findAssignment,
    routeRecord,
    manualAssign,
    updateMeta,
  } = useSupportRouting({ enabled: needsSupportRouting });
  const channels = React.useMemo(
    () =>
      channelDefinitions.map(channel => {
        const metricCount = metrics.conversations.filter(
          thread => thread.channel === channel.id || (channel.id === 'website' && thread.channel === 'webchat'),
        ).length;
        const liveCount = liveGosInbox.conversations.filter(
          thread => thread.channel === channel.id || (channel.id === 'website' && thread.channel === 'webchat'),
        ).length;
        return {
          ...channel,
          conversations: `${Math.max(metricCount, liveCount)} conversations`,
        };
      }),
    [metrics.conversations, liveGosInbox.conversations],
  );
  const conversationRecords = useEntities<FollowUpConversation>('conversations');
  const leads = useSelector((state: RootState) => state.crm.leads);
  const authUserName = useSelector((s: RootState) => s.auth.user?.name || '');
  const userInitials = React.useMemo(() => {
    const clean = authUserName.trim();
    if (!clean) return 'ME';
    const parts = clean.split(/\s+/).filter(Boolean);
    return parts.length >= 2 ? `${parts[0][0]}${parts[1][0]}`.toUpperCase() : clean.slice(0, 2).toUpperCase();
  }, [authUserName]);
  const [knowledgeStepRequest, setKnowledgeStepRequest] = React.useState<{ step: number; seq: number } | null>(null);
  const [overviewDays, setOverviewDays] = React.useState<7 | 14 | 30>(7);
  const [overviewRefreshSeq, setOverviewRefreshSeq] = React.useState(0);
  const workspaceScopeKey = useSelector((s: RootState) => `${s.auth.user?.id ?? ''}:${s.auth.tenant?.id ?? ''}`);
  const overviewScopeKey = `${workspaceScopeKey}:${overviewDays}`;
  const followUpWorkspaceReady = useWorkspaceResourcesReady(FOLLOW_UP_KPI_RESOURCES);
  const [overviewRemote, setOverviewRemote] = React.useState<FollowUpOverviewData | null>(() => readWarmOverview(overviewScopeKey));
  const [overviewLoading, setOverviewLoading] = React.useState<boolean>(() => !isAutomation && !readWarmOverview(overviewScopeKey) && !followUpWorkspaceReady);
  const [overviewError, setOverviewError] = React.useState('');
  const [liveChannels, setLiveChannels] = React.useState<LiveChannel[]>(() => (isAutomation ? [] : (readWarmChannels(workspaceScopeKey) ?? [])));
  const lang = useUILanguage();
  const isAr = lang.startsWith('ar');
  // The header shows "Workspace / Automation / <section>" on the Automation page.
  React.useEffect(() => {
    if (!isAutomation) return;
    window.dispatchEvent(new CustomEvent("automation-section", { detail: tab === "Overview" ? null : SECTION_LABEL[tab] ?? tab }));
  }, [isAutomation, tab]);
  React.useEffect(() => {
    if (!isAutomation) return;
    const home = () => setTab("Overview");
    window.addEventListener("automation-home", home);
    return () => { window.removeEventListener("automation-home", home); window.dispatchEvent(new CustomEvent("automation-section", { detail: null })); };
  }, [isAutomation]);
  const startCampaign = React.useRef(initialTab === "campaigns" && query.get("action") === "new");
  const [dateRange, setDateRange] = React.useState("Last 7 days");
  const [followUpTab, setFollowUpTab] = React.useState<"Overview" | "Sequences" | "Templates">("Overview");
  const [conversationChannel, setConversationChannel] = React.useState("All");
  const api = useGosAI(isTabActive && (!isAutomation || tab !== 'Overview'));
  const channelsOn: Record<string, boolean> = React.useMemo(
    () => ({ ...api.assistant.channels, website: api.assistant.channels.webchat }),
    [api.assistant.channels],
  );
  const changeChannel = async (channel: string, enabled: boolean) => {
    return api.updateAssistant({ channels: { ...api.assistant.channels, [channel === 'website' ? 'webchat' : channel]: enabled } });
  };
  const [workflows, setWorkflows] = useCloudState<SavedWorkflow[]>(WORKFLOWS_KEY, []);
  const [modal, setModal] = React.useState("");

  const assistantEnabled = api.assistant.live_enabled;
  const readySourcesCount = React.useMemo(
    () => api.sources.filter(s => s.status === 'ready' && s.type !== 'instructions').length,
    [api.sources],
  );
  const liveChannelByKey = React.useMemo(() => {
    const map = new Map<string, LiveChannel>();
    for (const c of liveChannels) {
      map.set(String(c.channel || '').toLowerCase(), c);
    }
    return map;
  }, [liveChannels]);
  const hasAnyLinkedChannel = React.useMemo(
    () => liveChannels.some(c => isChannelLinked(c)),
    [liveChannels],
  );
  const setAssistantEnabled = async (live_enabled: boolean) => {
    if (live_enabled && readySourcesCount === 0) {
      showToast.error(
        isAr
          ? 'أضف مصدر معرفة جاهز (مثل FAQ أو ملف أو موقع) قبل تفعيل الرد التلقائي.'
          : translateText('Add a ready knowledge source before turning on live replies.'),
      );
      setTab('Knowledge');
      return false;
    }
    if (live_enabled && !hasAnyLinkedChannel) {
      showToast.info(
        isAr
          ? 'تم تفعيل المساعد، ولكن لا توجد قناة تواصل مربوطة بعد. اربط قناة من الإعدادات ← التكاملات.'
          : translateText('Assistant enabled, but no messaging channel is linked yet. Connect one in Settings → Integrations.'),
      );
    }
    return api.updateAssistant({ live_enabled });
  };
  const masterFollowUpEnabled = React.useMemo(
    () =>
      Boolean(api.assistant.live_enabled) &&
      ['instagram', 'whatsapp', 'messenger', 'webchat'].some(ch => {
        if (!api.assistant.channels?.[ch]) return false;
        if (ch === 'webchat') return true;
        const live = liveChannelByKey.get(ch);
        return Boolean(live && isChannelLinked(live));
      }),
    [api.assistant.live_enabled, api.assistant.channels, liveChannelByKey],
  );

  React.useEffect(() => {
    if (!isTabActive || explicitDemoMode || isAutomation) return;
    let active = true;
    const warm = readWarmChannels(workspaceScopeKey);
    if (warm) setLiveChannels(warm);
    channelApi
      .channels()
      .then(list => {
        if (active && Array.isArray(list)) setLiveChannels(list);
      })
      .catch(() => {
        if (active && !warm) setLiveChannels([]);
      });
    return () => {
      active = false;
    };
  }, [isTabActive, explicitDemoMode, isAutomation, workspaceScopeKey, overviewRefreshSeq]);

  const lastPublishedAiSigRef = React.useRef('');
  React.useEffect(() => {
    if (!isTabActive || explicitDemoMode || isAutomation || api.loading) return;
    const st = store.getState().auth;
    const normalizedRole = String(st.role || '').toUpperCase();
    const tid = st.tenant?.id || st.user?.id || '';
    const uid = st.user?.id || '';
    if (!uid) return;
    const scope = `${normalizedRole}:${uid}:${tid}:${Boolean(st.impersonation)}:`;
    const sig = `${scope}|${Boolean(api.assistant.live_enabled)}|${JSON.stringify(api.assistant.channels)}|${api.sources.map(s => `${s.id}:${s.status}`).join(',')}|${liveChannels.map(c => `${c.channel}:${c.status}:${c.enabled}`).join(',')}`;
    if (lastPublishedAiSigRef.current === sig) return;
    lastPublishedAiSigRef.current = sig;
    publishAssistantToUnifiedAIStore(
      scope,
      api.assistant as unknown as Record<string, unknown>,
      api.sources,
      normalizedRole,
      tid,
      uid,
      liveChannels,
    );
  }, [isTabActive, explicitDemoMode, isAutomation, api.loading, api.assistant, api.sources, liveChannels]);

  React.useEffect(() => {
    if (isAutomation || explicitDemoMode) {
      setOverviewLoading(false);
      return;
    }
    if (!isTabActive) return;
    let active = true;
    const memEntry = warmOverviewCache.get(overviewScopeKey);
    const warm = readWarmOverview(overviewScopeKey);
    if (warm) {
      setOverviewRemote(warm);
      setOverviewLoading(false);
      // Skip redundant network refetch on rapid tab switches when fresh (< 20s) and not manually refreshed.
      if (overviewRefreshSeq === 0 && memEntry && Date.now() - memEntry.ts < OVERVIEW_FRESH_SKIP_MS) {
        return;
      }
    } else if (followUpWorkspaceReady) {
      // Workspace snapshot already has live KPI counts — hydrate immediately and reconcile silently.
      setOverviewLoading(false);
    } else {
      setOverviewLoading(true);
    }
    // Never allow KPI cards to hang on skeletons if the remote endpoint is slow.
    const safetyTimer = window.setTimeout(() => {
      if (active) setOverviewLoading(false);
    }, 3500);
    setOverviewError('');
    fetchOverviewDeduplicated(overviewScopeKey, overviewDays, overviewRefreshSeq > 0)
      .then(data => {
        if (!active) return;
        window.clearTimeout(safetyTimer);
        setOverviewRemote(data);
        setOverviewLoading(false);
      })
      .catch(err => {
        if (!active) return;
        window.clearTimeout(safetyTimer);
        setOverviewLoading(false);
        if (!warm) {
          // Only show banner for real server errors; fall back smoothly if route is unavailable.
          const msg = err instanceof Error ? err.message : '';
          if (msg && !/404|not found/i.test(msg)) {
            setOverviewError(msg);
          }
        }
      });
    return () => {
      active = false;
      window.clearTimeout(safetyTimer);
    };
  }, [isTabActive, isAutomation, explicitDemoMode, overviewDays, overviewScopeKey, overviewRefreshSeq, followUpWorkspaceReady]);

  const handleToggleChannelTopBar = async (channelId: TopBarChannelItem['id'], next: boolean) => {
    const apiKey = channelId === 'website' ? 'webchat' : channelId;
    if (next && channelId !== 'website') {
      const live = liveChannelByKey.get(channelId);
      if (!live || !isChannelLinked(live)) {
        showToast.error(
          isAr
            ? `قناة ${channelId} غير مربوطة بعد. اربطها من الإعدادات ← التكاملات أولاً.`
            : translateText(`Connect ${channelId === 'whatsapp' ? 'WhatsApp' : channelId === 'instagram' ? 'Instagram' : 'Messenger'} in Settings → Integrations first.`),
        );
        navigate('/dashboard/settings/integrations');
        return;
      }
    }
    const nextChannels = { ...api.assistant.channels, [apiKey]: next };
    const shouldTurnLive = next && !api.assistant.live_enabled && readySourcesCount > 0;
    const ok = await api.updateAssistant({
      channels: nextChannels,
      ...(shouldTurnLive ? { live_enabled: true } : {}),
    });
    if (ok) {
      setOverviewRefreshSeq(v => v + 1);
    }
  };

  const handleToggleMasterTopBar = async (next: boolean) => {
    if (next && readySourcesCount === 0) {
      showToast.error(
        isAr
          ? 'أضف مصدر معرفة جاهز ودرّب المساعد أولاً قبل تفعيل المتابعة التلقائية.'
          : translateText('Add and train at least one ready knowledge source before turning Follow-Up on.'),
      );
      return;
    }
    const ok = await api.updateAssistant({
      live_enabled: next,
      channels: {
        ...api.assistant.channels,
        instagram: next,
        whatsapp: next,
        messenger: next,
        webchat: next,
      },
    });
    if (ok) {
      showToast.success(
        next
          ? (isAr ? 'تم تشغيل المتابعة الذكية على جميع القنوات.' : translateText('Follow-Up is now active on all channels.'))
          : (isAr ? 'تم إيقاف المتابعة الذكية على جميع القنوات.' : translateText('Follow-Up paused on all channels.')),
      );
      setOverviewRefreshSeq(v => v + 1);
    }
  };
  const [engineEnabled, setEngineEnabled] = useCloudState('gos.ai-followup.engine-enabled.v1', false);
  const agentConfig = useAgentConfiguration(isTabActive && !isAutomation && tab !== 'Overview');
  const assistantProfile = agentConfig.profile;
  const [newAssistantName, setNewAssistantName] = React.useState(
    assistantProfile.name,
  );
  const [assistantRole, setAssistantRole] = React.useState(
    assistantProfile.role,
  );
  const [assistantStep, setAssistantStep] = React.useState(1);
  const [newWorkflowName, setNewWorkflowName] = React.useState("");
  const [editingWorkflowId, setEditingWorkflowId] = React.useState<
    string | null
  >(null);
  const [assistantGoal, setAssistantGoal] = React.useState(
    assistantProfile.goal,
  );
  const [assistantLanguage, setAssistantLanguage] = React.useState(
    assistantProfile.language,
  );
  const [assistantTone, setAssistantTone] = React.useState(
    api.assistant.tone || "Friendly",
  );
  const [assistantUseEmojis, setAssistantUseEmojis] = React.useState(
    api.assistant.use_emojis !== false,
  );
  const [workflowFrom, setWorkflowFrom] = React.useState("NEW");
  const [workflowTo, setWorkflowTo] = React.useState("CONTACTED");
  const [workflowAction, setWorkflowAction] = React.useState("Email");
  const [workflowMessage, setWorkflowMessage] = React.useState('');
  const [workflowActive, setWorkflowActive] = React.useState(false);
  const [workflowWizardStep, setWorkflowWizardStep] = React.useState(1);
  const [sequenceSteps, setSequenceSteps] = React.useState<SequenceStep[]>([
    { id: "draft-1", delay: "1", unit: "hour", action: "Email" },
    { id: "draft-2", delay: "1", unit: "day", action: "WhatsApp" },
  ]);
  const [knowledgeType, setKnowledgeType] = React.useState<
    "url" | "file" | "text" | "instructions"
  >("text");
  const [knowledgeName, setKnowledgeName] = React.useState("");
  const [knowledgeValue, setKnowledgeValue] = React.useState("");
  const [knowledgeFileName, setKnowledgeFileName] = React.useState("");
  const knowledgeItems: KnowledgeSource[] = api.sources.map(source => ({ ...source, detail: source.error || source.content?.slice(0, 90) || (source.chunk_count ? source.chunk_count + ' indexed chunks' : 'Knowledge source') }));
  const [knowledgeFile, setKnowledgeFile] = React.useState<File | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [templates] = useCloudState<TemplateItem[]>(TEMPLATES_KEY, []);
  const [savingTemplate, setSavingTemplate] = React.useState(false);
  const [templateTitle, setTemplateTitle] = React.useState("");
  const [templateCategory, setTemplateCategory] = React.useState("Follow-up");
  const [templatePrompt, setTemplatePrompt] = React.useState("");
  const [templateVariables, setTemplateVariables] =
    React.useState("{customer_name}");
  const [editingTemplateId, setEditingTemplateId] = React.useState<
    string | null
  >(null);
  const [followUpSettings, setFollowUpSettings] =
    React.useState<FollowUpSettings>(() =>
      readLocal(SETTINGS_KEY, {
        responseDelay: "5 minutes",
        tone: "Friendly and professional",
        maxAttempts: 3,
        autoEscalation: true,
      }),
    );
  const [channelPolicies, setChannelPolicies] = useCloudState<Record<string, string>>('gos.ai-followup.channel-policies.v1', {});
  const [channelPolicy, setChannelPolicy] = React.useState(
    "Require explicit opt-in",
  );
  const [channelAccount, setChannelAccount] = React.useState<LiveChannel | null>(null);
  const [channelAccountState, setChannelAccountState] = React.useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [channelAccountError, setChannelAccountError] = React.useState('');
  const [channelBusy, setChannelBusy] = React.useState(false);
  const [metaPages, setMetaPages] = React.useState<{ channel: 'messenger' | 'instagram'; pages: MetaPage[] } | null>(null);
  const [selectedChannel, setSelectedChannel] = React.useState("whatsapp");
  const apiChannelId = (channel: string) => channel === 'website' ? 'webchat' : channel;
  const metaTarget = (channel: string): 'whatsapp' | 'instagram' | 'messenger' | null =>
    channel === 'whatsapp' || channel === 'instagram' || channel === 'messenger' ? channel : null;
  React.useEffect(() => {
    if (modal !== 'channel') return;
    setChannelPolicy(channelPolicies[selectedChannel] || 'Require explicit opt-in');
    let cancel = false;
    setChannelAccount(null);
    setChannelAccountError('');
    setMetaPages(null);
    setChannelAccountState('loading');
    channelApi.channels().then(list => {
      if (cancel) return;
      setChannelAccount(list.find(item => item.channel === apiChannelId(selectedChannel)) ?? null);
      setChannelAccountState('ready');
    }).catch(error => {
      if (cancel) return;
      setChannelAccountError(error instanceof Error ? error.message : 'Could not load this channel.');
      setChannelAccountState('error');
    });
    return () => { cancel = true; };
  }, [modal, selectedChannel]);
  const connectLiveChannel = async (target: 'whatsapp' | 'instagram' | 'messenger') => {
    setChannelBusy(true);
    setChannelAccountError('');
    const popup = window.open('about:blank', 'meta-connect', 'width=640,height=760');
    if (!popup) {
      setChannelBusy(false);
      setChannelAccountError('The browser blocked the Facebook window. Allow popups, then try again.');
      return;
    }
    try {
      // Both are needed before the Facebook window can open, so ask for them at the same time.
      const [config, loginUrl] = await Promise.all([channelApi.metaConfig(), channelApi.metaLoginUrl(target).catch((error: unknown) => error)]);
      if (!config.channels[target]) throw new Error('This channel is not available yet. Add the Meta app credentials on the API first.');
      if (typeof loginUrl !== 'string') throw loginUrl instanceof Error ? loginUrl : new Error('Meta did not finish connecting.');
      const claim = await metaConnectWindow(popup, loginUrl);
      const result = await channelApi.metaClaim(claim);
      if (result.channel) {
        setChannelAccount(result.channel);
        tell('The Meta account is linked. Replies can use it now.');
        // The server already turned the channel on; this only syncs the local assistant copy, so don't wait on it.
        void changeChannel(target, true)?.catch?.(() => undefined);
        return;
      }
      if (target === 'whatsapp') throw new Error('Meta finished without a WhatsApp number. Try connecting again.');
      const pages = result.pages ?? [];
      setMetaPages({ channel: target, pages: target === 'instagram' ? pages.filter(page => page.instagram) : pages });
    } catch (error) {
      popup.close();
      setChannelAccountError(error instanceof Error ? error.message : 'Meta did not finish connecting.');
    } finally {
      setChannelBusy(false);
    }
  };
  const pickMetaPage = async (page: MetaPage) => {
    if (!metaPages) return;
    setChannelBusy(true);
    setChannelAccountError('');
    try {
      const linked = await channelApi.metaConnect(metaPages.channel, page.id);
      setChannelAccount(linked);
      setMetaPages(null);
      tell('The Meta account is linked. Replies can use it now.');
      void changeChannel(metaPages.channel, true)?.catch?.(() => undefined);
    } catch (error) {
      setChannelAccountError(error instanceof Error ? error.message : 'Could not connect that page.');
    } finally {
      setChannelBusy(false);
    }
  };
  const setReplyStatus = async (listening: boolean) => {
    const id = apiChannelId(selectedChannel);
    const linked = id === 'webchat' || Boolean(channelAccount?.external_id);
    if (listening && !linked) {
      setChannelAccountError('Connect the account before turning replies on.');
      return;
    }
    setChannelBusy(true);
    setChannelAccountError('');
    try {
      if (listening) await gosApi.updateChannel(id, true);
      const saved = await changeChannel(selectedChannel, listening);
      if (saved === false) return;
      setChannelAccount(current => current ? { ...current, enabled: listening, status: listening ? 'connected' : 'idle' } : current);
    } catch (error) {
      setChannelAccountError(error instanceof Error ? error.message : 'Could not update this channel.');
    } finally {
      setChannelBusy(false);
    }
  };
  const [messageText, setMessageText] = React.useState("");
  const [generating, setGenerating] = React.useState(false);
  const generation = React.useRef(false);
  const generationContext = React.useRef(0);
  React.useEffect(() => {
    generationContext.current++;
    return () => { generationContext.current++; };
  }, [selectedId, selectedChannel, modal]);
  const generateDraft = async (target: 'lead' | 'workflow') => {
    if (generation.current) return;
    const leadId = target === 'lead' ? selectedId : undefined;
    if (target === 'lead' && !leadId) return;
    // Step labels ("Email", "Calendar reminder") and inbox channels ("website") must be mapped to the
    // channel ids generateFollowUp accepts; unmapped values used to fail with "Choose a valid lead, channel…".
    const rawChannel = String(target === 'lead' ? selectedChannel : (modal === 'new-sequence' ? sequenceSteps[0]?.action : workflowAction) ?? '').trim().toLowerCase();
    const draftChannel = ({ email: 'email', 'e-mail': 'email', 'calendar reminder': 'email', whatsapp: 'whatsapp', instagram: 'instagram', messenger: 'messenger', facebook: 'facebook', website: 'website', sms: 'sms' } as Record<string, string>)[rawChannel];
    if (!draftChannel) {
      showToast.error(translateText('This step does not send a message, so there is no text to draft.'));
      return;
    }
    generation.current = true; setGenerating(true);
    const context = generationContext.current;
    try {
      const result = await callBackend<{ text: string }>('generateFollowUp', {
        ...(leadId ? { leadId } : {}),
        channel: draftChannel,
        language: typeof document !== 'undefined' ? document.documentElement.lang : '',
        instruction: target === 'lead' ? messageText : `Workflow: ${newWorkflowName}. From ${workflowFrom} to ${workflowTo}. ${workflowMessage}`,
      });
      if (context !== generationContext.current) return;
      if (target === 'lead') setMessageText(result.text); else setWorkflowMessage(result.text);
      showToast.success('AI draft generated. Review it before sending or activating.');
    } catch (error) { showToast.error(backendError(error)); }
    finally { generation.current = false; setGenerating(false); }
  };
  const [leadFilter, setLeadFilter] = React.useState("All states");
  const timeoutRef = React.useRef<number | undefined>(undefined);
  // selectedLead is resolved below from CRM leads + live unified conversations
  const tell = (message: string) => {
    notifyParent?.(message);
    showToast.success(message);
  };
  React.useEffect(
    () => () => {
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
    },
    [],
  );
  const leadsById = React.useMemo(() => {
    const map = new Map<string, CanonicalLead>();
    for (const lead of leads) map.set(lead.id, lead);
    return map;
  }, [leads]);
  const entityConversationRows = React.useMemo(
    () =>
      conversationRecords
        .map((item) => ({ ...item, lead: leadsById.get(item.leadId) }))
        .filter((item): item is FollowUpConversation & { lead: CanonicalLead } =>
          Boolean(item.lead),
        ),
    [conversationRecords, leadsById],
  );
  type MergedConversationRow = FollowUpConversation & {
    lead: CanonicalLead;
    conversationId?: string;
    assignedAgentName?: string;
    assignedTo?: string;
    takenOver?: boolean;
  };
  const needsConversationRows =
    Boolean(selectedId) ||
    (!isAutomation && tab !== 'Overview') ||
    (tab === 'Overview' && !overviewRemote && !isAutomation);

  const rows: MergedConversationRow[] = React.useMemo(() => {
    if (!needsConversationRows) return [];
    const merged: MergedConversationRow[] = [];
    const seenConvIds = new Set<string>();
    const seenLeadChannels = new Set<string>();

    // Index leads once in O(L) instead of running O(C * L) nested `.find()` scans.
    const leadsByEmail = new Map<string, CanonicalLead>();
    const leadsByPhone = new Map<string, CanonicalLead>();
    for (const l of leads) {
      const em = (l.email || '').trim().toLowerCase();
      if (em && !leadsByEmail.has(em)) leadsByEmail.set(em, l);
      const ph = (l.phone || '').replace(/[^\d+]/g, '');
      if (ph.length >= 6 && !leadsByPhone.has(ph)) leadsByPhone.set(ph, l);
    }

    for (const c of liveGosInbox.conversations) {
      seenConvIds.add(c.id);
      const cleanEmail = (c.email || '').trim().toLowerCase();
      const cleanPhone = (c.phone || '').replace(/[^\d+]/g, '');
      const matchedLead =
        (cleanEmail ? leadsByEmail.get(cleanEmail) : undefined) ??
        (cleanPhone.length >= 6 ? leadsByPhone.get(cleanPhone) : undefined);
      const unified = findAssignment({
        conversationId: c.id,
        leadId: matchedLead?.id,
        email: c.email,
        phone: c.phone,
      });
      const mappedChannel: FollowUpConversation['channel'] =
        c.channel === 'webchat'
          ? 'website'
          : (['instagram', 'facebook', 'whatsapp', 'messenger', 'email'].includes(c.channel)
              ? (c.channel as MessagingChannel)
              : 'website');
      const assignedName =
        unified?.assignedAgentName ||
        (matchedLead?.assignedAgentName && matchedLead.assignedAgentName !== 'Unassigned' ? matchedLead.assignedAgentName : '') ||
        (matchedLead?.owner && matchedLead.owner !== 'Unassigned' ? matchedLead.owner : '') ||
        (c.assignee && c.assignee !== 'Unassigned' ? c.assignee : '');
      const isTakenOver = typeof unified?.takenOver === 'boolean' ? unified.takenOver : Boolean(c.takenOver);
      const effectiveState: FollowUpLifecycleState = isTakenOver
        ? 'HUMAN_HANDOFF'
        : matchedLead?.followUpState || 'CONVERSING';

      const virtualOrRealLead: CanonicalLead = matchedLead
        ? {
            ...matchedLead,
            owner: assignedName || matchedLead.owner,
            assignedAgentName: assignedName || matchedLead.assignedAgentName,
            assignedTo: unified?.assignedTo || matchedLead.assignedTo,
            followUpState: effectiveState,
          }
        : {
            ...makeLead({
              id: `conv-${c.id}`,
              name: c.name || 'Visitor',
              email: c.email || '—',
              phone: c.phone || '',
              company: channelDefinitions.find(ch => ch.id === mappedChannel)?.name || c.channel,
              avatar: (c.initials || c.name || 'V').slice(0, 2).toUpperCase(),
              source: c.source || c.channel,
              value: 0,
              owner: assignedName || 'Unassigned',
              lastActivity: c.time || 'Just now',
            }),
            followUpState: effectiveState,
            assignedTo: unified?.assignedTo,
            assignedAgentName: assignedName || undefined,
            handoffTimestamp: unified?.handoffTimestamp,
            hasEmailConsent: Boolean(c.email),
            hasWhatsAppConsent: c.channel === 'whatsapp',
            hasMessagingConsent: ['instagram', 'facebook', 'messenger', 'webchat'].includes(c.channel),
            activities: [
              {
                id: `act-${c.id}`,
                type: 'message',
                title: c.preview || 'Conversation started',
                detail: `${c.channel} conversation`,
                at: c.time || 'Just now',
              },
            ],
          };

      if (matchedLead) {
        seenLeadChannels.add(`${matchedLead.id}:${mappedChannel}`);
      }
      merged.push({
        leadId: virtualOrRealLead.id,
        displayName: c.name || virtualOrRealLead.name,
        channel: mappedChannel,
        excerpt: c.preview || 'New message',
        time: c.time || 'Just now',
        state: effectiveState,
        lead: virtualOrRealLead,
        conversationId: c.id,
        assignedAgentName: assignedName || undefined,
        assignedTo: unified?.assignedTo,
        takenOver: isTakenOver,
      });
    }

    for (const item of entityConversationRows) {
      const itemId = (item as FollowUpConversation & { id?: string }).id;
      if (itemId && seenConvIds.has(itemId)) continue;
      if (seenLeadChannels.has(`${item.lead.id}:${item.channel}`)) continue;
      const unified = findAssignment({
        conversationId: itemId,
        leadId: item.lead.id,
        email: item.lead.email,
        phone: item.lead.phone,
      });
      const assignedName =
        unified?.assignedAgentName ||
        (item.lead.assignedAgentName && item.lead.assignedAgentName !== 'Unassigned' ? item.lead.assignedAgentName : '') ||
        (item.lead.owner && item.lead.owner !== 'Unassigned' ? item.lead.owner : '');
      const isTakenOver =
        typeof unified?.takenOver === 'boolean'
          ? unified.takenOver
          : item.state === 'HUMAN_HANDOFF' || item.lead.followUpState === 'HUMAN_HANDOFF';
      const effectiveState: FollowUpLifecycleState = isTakenOver ? 'HUMAN_HANDOFF' : item.state;
      merged.push({
        ...item,
        state: effectiveState,
        lead: {
          ...item.lead,
          owner: assignedName || item.lead.owner,
          assignedAgentName: assignedName || item.lead.assignedAgentName,
          assignedTo: unified?.assignedTo || item.lead.assignedTo,
          followUpState: effectiveState,
        },
        conversationId: itemId,
        assignedAgentName: assignedName || undefined,
        assignedTo: unified?.assignedTo,
        takenOver: isTakenOver,
      });
    }

    return merged;
  }, [needsConversationRows, liveGosInbox.conversations, entityConversationRows, leads, findAssignment]);

  const selectedRow = selectedId ? rows.find(r => r.lead.id === selectedId || r.conversationId === selectedId) ?? null : null;
  const selectedLead = (selectedId ? leads.find(lead => lead.id === selectedId) : null) ?? selectedRow?.lead ?? null;
  const selectedUnified = selectedLead
    ? findAssignment({
        leadId: selectedLead.id.startsWith('conv-') ? undefined : selectedLead.id,
        conversationId: selectedRow?.conversationId || (selectedLead.id.startsWith('conv-') ? selectedLead.id.slice(5) : undefined),
        email: selectedLead.email !== '—' ? selectedLead.email : undefined,
        phone: selectedLead.phone || undefined,
      })
    : undefined;
  const activeTeamOptions = React.useMemo(() => {
    const activeMembers = workspaceMembers.filter(m => m.active !== false && m.name);
    return activeMembers.map(m => {
      const isSup = !m.isOwner && m.role !== 'Owner' && isSupportMemberRole(m);
      const shift = isSup ? getShiftStatus(m) : null;
      const suffix = isSup
        ? ` · ${shift?.onShift ? translateText('On Shift') : translateText('Off Shift')}${typeof m.leadAllocationPercent === 'number' ? ` (${m.leadAllocationPercent}%)` : ''}`
        : m.isOwner || m.role === 'Owner'
          ? ` · ${translateText('Owner')}`
          : '';
      return {
        value: m.authUid || m.id,
        label: `${m.name}${suffix}`,
        member: m,
      };
    });
  }, [workspaceMembers, getShiftStatus]);

  const syncDrawerLifecycleState = (nextState: FollowUpLifecycleState): FollowUpLifecycleState => {
    if (!selectedLead) return nextState;
    const realLeadId = selectedLead.id.startsWith('conv-') ? undefined : selectedLead.id;
    const convId = selectedRow?.conversationId || (selectedLead.id.startsWith('conv-') ? selectedLead.id.slice(5) : undefined);
    if (nextState === 'HUMAN_HANDOFF') {
      void routeRecord({
        trigger: 'handoff',
        leadId: realLeadId,
        conversationId: convId,
        customerName: selectedLead.name,
        customerEmail: selectedLead.email !== '—' ? selectedLead.email : undefined,
        customerPhone: selectedLead.phone || undefined,
        channel: selectedRow?.channel || selectedChannel,
      }).then(routed => {
        if (routed?.assignedAgentName) {
          showToast.success(`${translateText('Routed to')} ${routed.assignedAgentName}`);
        }
      });
    } else if (selectedUnified?.takenOver || selectedRow?.takenOver) {
      void updateMeta({
        leadId: realLeadId,
        conversationId: convId,
        customerName: selectedLead.name,
        customerEmail: selectedLead.email !== '—' ? selectedLead.email : undefined,
        customerPhone: selectedLead.phone || undefined,
        patch: { takenOver: false, aiAutoReply: true },
      });
    }
    return nextState;
  };
  const visibleRows = rows.filter((item) => {
    const selectedChannelKey =
      conversationChannel === "Website Chat"
        ? "website"
        : conversationChannel.toLowerCase();
    const channelMatch =
      conversationChannel === "All" || item.channel === selectedChannelKey;
    const stateMatch =
      leadFilter === "All states" ||
      (leadFilter === "Needs attention"
        ? item.lead.followUpState === "HUMAN_HANDOFF" ||
          item.lead.followUpState === "NO_SHOW" ||
          item.lead.followUpState === "STOPPED_INELIGIBLE"
        : item.lead.followUpState !== "STOPPED_INELIGIBLE");
    return channelMatch && stateMatch;
  });
  const needsAttention = leads.filter((lead) =>
    ["HUMAN_HANDOFF", "NO_SHOW", "STOPPED_INELIGIBLE"].includes(
      lead.followUpState,
    ),
  ).length;
  const consentFor = (lead: CanonicalLead, channel: string) =>
    channel === "whatsapp"
      ? lead.hasWhatsAppConsent
      : channel === "email"
        ? lead.hasEmailConsent
        : ["instagram", "facebook", "messenger"].includes(channel)
          ? lead.hasMessagingConsent
          : false;
  const choosePermittedChannel = (lead: CanonicalLead, requested: string) =>
    consentFor(lead, requested)
      ? requested
      : lead.hasEmailConsent
        ? "email"
        : lead.hasWhatsAppConsent
          ? "whatsapp"
          : lead.hasMessagingConsent
            ? "instagram"
            : null;
  const queueFollowUpMessage = async (lead: CanonicalLead, requested: string) => {
    const policy = channelPolicies[requested] || 'Require explicit opt-in';
    if (policy === 'Disabled') { showToast.error('This channel is turned off by its consent policy.'); return false; }
    if (policy === 'Require explicit opt-in' && !consentFor(lead, requested)) { showToast.error('This contact has not opted in on this channel.'); return false; }
    const thread = conversationRecords.find(item => item.leadId === lead.id && item.channel === requested);
    if (!thread) { showToast.error('No conversation exists for this contact and channel.'); return false; }
    try { await callBackend('queueMessage', { conversationId: (thread as FollowUpConversation & { id: string }).id, text: messageText, requestId: crypto.randomUUID() }); showToast.info('Message queued for delivery'); return true; }
    catch (error) { showToast.error(backendError(error)); return false; }
  };
  const runWorkflow = async (flow: SavedWorkflow) => {
    try { await callBackend('startWorkflow', { workflowId: flow.id, requestId: crypto.randomUUID() }); showToast.success('Workflow run scheduled'); }
    catch (error) { showToast.error(backendError(error)); }
  };
  const addWorkflow = () => {
    if (!newWorkflowName.trim()) return;
    if (workflowActive && !workflowMessage.trim()) { showToast.error('Add the follow-up message before activating this workflow.'); return; }
    if (modal === "edit-workflow") {
      const next = workflows.map((item) =>
        item.id === editingWorkflowId
          ? {
              ...item,
              name: newWorkflowName.trim(),
              from: workflowFrom,
              to: workflowTo,
              actionType: workflowAction,
              messageText: workflowMessage.trim(),
              active: workflowActive,
              sequenceSteps,
            }
          : item,
      );
      setWorkflows(next);
      writeLocal(WORKFLOWS_KEY, next);
      setNewWorkflowName("");
      setEditingWorkflowId(null);
      setModal("");
      tell("Automation sequence updated.");
      return;
    }
    const isSequence = modal === "new-sequence";
    const next: SavedWorkflow[] = [
      ...workflows,
      {
        id: `custom-${Date.now()}`,
        name: newWorkflowName.trim(),
        description: isSequence
          ? `${sequenceSteps.length}-step follow-up sequence · ${sequenceSteps.map((step) => `${step.action} after ${step.delay} ${step.unit}`).join(" · ")}`
          : `${workflowAction} action · ${stateLabel(workflowFrom as FollowUpLifecycleState)} trigger`,
        trigger: "0 triggered",
        messageText: workflowMessage.trim(),
        active: workflowActive,
        from: workflowFrom,
        to: workflowTo,
        actionType: isSequence
          ? (sequenceSteps[0]?.action ?? workflowAction)
          : workflowAction,
        sequenceSteps: isSequence
          ? sequenceSteps
          : [
              {
                id: `step-${Date.now()}`,
                delay: "0",
                unit: "immediately",
                action: workflowAction,
              },
            ],
      },
    ];
    setWorkflows(next);
    writeLocal(WORKFLOWS_KEY, next);
    setNewWorkflowName("");
    setModal("");
    tell("Automation sequence created as a draft.");
  };
  const saveKnowledgeSource = async () => {
    if (uploading) return;
    const name = knowledgeName.trim() || knowledgeFile?.name || 'Text snippet';
    if (knowledgeType === 'file' ? !knowledgeFile : !knowledgeValue.trim()) { showToast.error('Add source content before saving.'); return; }
    if (knowledgeFile && knowledgeType === 'file' && !/\.(txt|md|csv|pdf)$/i.test(knowledgeFile.name)) { showToast.error('Choose a TXT, MD, CSV or PDF file.'); return; }
    setUploading(true);
    try {
      let body: FormData | GosSourceInput;
      if (knowledgeType === 'file' && knowledgeFile) {
        body = new FormData(); body.append('name', name); body.append('type', 'file'); body.append('file', knowledgeFile);
      } else if (knowledgeType === 'url') body = { name, type: 'url', url: knowledgeValue.trim() };
      else body = { name, type: knowledgeType === 'file' ? 'text' : knowledgeType, content: knowledgeValue.trim() };
      const result = await gosApi.createSource(body);
      showToast.success(name + ' · ' + result.source.status);
      setKnowledgeName(''); setKnowledgeValue(''); setKnowledgeFileName(''); setKnowledgeFile(null); setModal(''); api.retry();
    } catch (e) { showToast.error((e as Error).message); }
    finally { setUploading(false); }
  };
  const saveTemplate = async () => {
    if (savingTemplate) return;
    if (followUpReadOnly) {
      showToast.error(translateText("You have read-only access and cannot modify templates."));
      return;
    }
    if (!templateTitle.trim() || !templatePrompt.trim()) {
      tell("Add a template title and prompt instructions before saving.");
      return;
    }
    const item: TemplateItem = {
      id: editingTemplateId ?? `template-${Date.now()}`,
      title: templateTitle.trim(),
      description: templatePrompt.trim().replace(/\s+/g, " ").slice(0, 68),
      iconKey: "book",
      custom: true,
      category: templateCategory,
      prompt: templatePrompt.trim(),
      variables: templateVariables.trim(),
    };
    const next = editingTemplateId
      ? templates.map((template) =>
          template.id === editingTemplateId ? item : template,
        )
      : [
          ...templates.filter(
            (template) => template.id !== "custom-template-action",
          ),
          item,
          ...defaultTemplates.filter(
            (template) => template.id === "custom-template-action",
          ),
        ];
    const customPayload = next.filter((template) => template.custom);
    setSavingTemplate(true);
    try {
      const ready = await waitForWorkspaceResource('templates', 5000);
      if (!ready) {
        showToast.error(translateText("Your workspace is still loading. Please try again."));
        return;
      }
      await cloudStorage.setItem(TEMPLATES_KEY, JSON.stringify(customPayload));
      setEditingTemplateId(null);
      setTemplateTitle("");
      setTemplatePrompt("");
      setTemplateVariables("{customer_name}");
      setModal("");
      tell(`Template “${item.title}” saved.`);
    } catch (error) {
      showToast.error(backendError(error));
    } finally {
      setSavingTemplate(false);
    }
  };
  const deleteTemplate = async (id: string) => {
    if (followUpReadOnly) {
      showToast.error(translateText("You have read-only access and cannot modify templates."));
      return;
    }
    const next = templates.filter((template) => template.id !== id && template.custom);
    try {
      const ready = await waitForWorkspaceResource('templates', 5000);
      if (!ready) {
        showToast.error(translateText("Your workspace is still loading. Please try again."));
        return;
      }
      await cloudStorage.setItem(TEMPLATES_KEY, JSON.stringify(next));
      tell("Custom template deleted.");
    } catch (error) {
      showToast.error(backendError(error));
    }
  };
  const saveSettings = () => {
    writeLocal(SETTINGS_KEY, followUpSettings);
    tell("Follow-up settings saved to your workspace.");
  };
  const saveAssistant = async () => {
    if (!newAssistantName.trim() || !assistantRole.trim()) {
      tell("Enter an assistant name and role to continue.");
      return;
    }
    const next = {
      name: newAssistantName.trim(),
      role: assistantRole.trim(),
      language: assistantLanguage,
      goal: assistantGoal,
    };
    if (!await agentConfig.save(next)) return;
    if (!await api.updateAssistant({
      name: next.name,
      role: next.role,
      language: next.language,
      goal: next.goal,
      tone: assistantTone,
      use_emojis: assistantUseEmojis,
    })) return;
    if (!api.assistant.live_enabled && readySourcesCount > 0 && hasAnyLinkedChannel) {
      if (!await api.updateAssistant({ live_enabled: true })) return;
    }

    setAssistantStep(1);
    setModal("");
    tell(
      readySourcesCount > 0 && hasAnyLinkedChannel
        ? `${next.name} is active and saved to your workspace.`
        : `${next.name} is saved to your workspace. Add a ready knowledge source and link a channel before turning on live replies.`,
    );
  };
  const openTemplateEditor = (item?: TemplateItem) => {
    setEditingTemplateId(item?.custom ? item.id : null);
    setTemplateTitle(
      item?.id === "custom-template-action" ? "" : (item?.title ?? ""),
    );
    setTemplateCategory(item?.category ?? "Follow-up");
    setTemplatePrompt(item?.prompt ?? item?.description ?? "");
    setTemplateVariables(item?.variables ?? "{customer_name}");
    setModal("template");
  };
  const openWorkflowEditor = (
    flow?: SavedWorkflow,
    nextModal:
      | "new-workflow"
      | "new-sequence"
      | "edit-workflow" = "new-workflow",
  ) => {
    setEditingWorkflowId(flow?.id ?? null);
    setNewWorkflowName(flow?.name ?? "");
    setWorkflowFrom(flow?.from ?? "NEW");
    setWorkflowTo(flow?.to ?? "CONTACTED");
    setWorkflowAction(flow?.actionType ?? "Email");
    setWorkflowActive(flow?.active ?? false);
    setWorkflowMessage(flow?.messageText ?? '');
    setWorkflowWizardStep(1);
    setSequenceSteps(
      flow?.sequenceSteps?.length
        ? flow.sequenceSteps
        : nextModal === "new-sequence"
          ? [
              {
                id: `step-${Date.now()}`,
                delay: "1",
                unit: "hour",
                action: "Email",
              },
              {
                id: `step-${Date.now()}-2`,
                delay: "1",
                unit: "day",
                action: "WhatsApp",
              },
            ]
          : [
              {
                id: `step-${Date.now()}`,
                delay: "1",
                unit: "hour",
                action: "Email",
              },
            ],
    );
    setModal(nextModal);
  };

  const renderChannelCards = () => (
    <div className="af-channel-grid">
      {localizeNode(channels.map((channel) => {
        const Icon = channel.icon;
        const active = channelsOn[channel.id];
        return (
          <article className="af-channel-card" key={channel.id}>
            <span className={`af-channel-badge af-brand-${channel.id}`}>
              <Icon size={channel.id === "facebook" ? 30 : 23} />
            </span>
            <div className="af-channel-main">
              <div className="af-channel-title">
                <b>{localizeNode(channel.name)}</b>
                <button
                  className={`af-switch ${active ? "on" : ""}`}
                  type="button" role="switch" aria-checked={active}
                  aria-label={translateText(`${active ? "Disconnect" : "Connect"} ${channel.name}`)}
                  disabled={api.loading || api.saving || Boolean(api.error)} onClick={() => void changeChannel(channel.id, !active)}
                >
                  <i />
                </button>
              </div>
              <span
                className={`af-connected ${active ? "" : "af-disconnected"}`}
              >
                {localizeNode(active ? (
                  <>
                    <b aria-hidden="true">✓</b>{translateText("Connected")}</>
                ) : (
                  <>
                    <i />{translateText("Paused")}</>
                ))}
              </span>
              <small>{localizeNode(channel.conversations)}</small>
              <button
                className="af-link"
                onClick={() => {
                  setSelectedChannel(channel.id);
                  setModal("channel");
                }}
              >{translateText("Settings ")}<ArrowRight size={12} />
              </button>
            </div>
          </article>
        );
      }))}
    </div>
  );
  const renderKpis = () => (
    <div className="af-kpis">
      {localizeNode([
        {
          label: "Total Conversations",
          value: String(Math.max(metrics.conversations.length, rows.length)),
          delta: "—",
          icon: MessageSquare,
          tone: "violet",
        },
        {
          label: "New Leads",
          value: String(metrics.leads.length),
          delta: "—",
          icon: Users,
          tone: "pink",
        },
        {
          label: "Appointments Booked",
          value: String(metrics.bookings.length),
          delta: "—",
          icon: CalendarDays,
          tone: "mint",
        },
        {
          label: "Sales Generated",
          value: metrics.money(metrics.revenue),
          delta: "—",
          icon: CreditCard,
          tone: "purple",
        },
        {
          label: "Response Time",
          value: "—",
          delta: "—",
          icon: Zap,
          tone: "orange",
        },
      ].map((kpi) => (
        <div className="af-kpi" key={kpi.label}>
          <span className={`af-kpi-icon af-tone-${kpi.tone}`}>
            <kpi.icon size={18} />
          </span>
          <div>
            <span>{localizeNode(kpi.label)}</span>
            <b>{localizeNode(kpi.value)}</b>
            <small>
              <ArrowUpRight size={12} />
              {localizeNode(kpi.delta)}
              <i>{translateText(" vs. last 7 days")}</i>
            </small>
          </div>
        </div>
      )))}
    </div>
  );
  const renderConversationFeed = () => (
    <section className="af-panel af-feed-panel flex flex-col flex-1 min-h-0 h-full">
      <div className="af-panel-heading flex-none">
        <div>
          <h2>{translateText("Recent Conversations")}</h2>
        </div>
        <button
          className="af-text-action"
          onClick={() => setTab("Conversations")}
        >{translateText("View all ")}<ArrowRight size={13} />
        </button>
      </div>
      {localizeNode(leadFilter === "Needs attention" && (
        <div className="af-filter-notice">
          <Activity size={12} />
          {localizeNode(needsAttention)}{translateText(" CRM records need human attention")}<button onClick={() => setLeadFilter("All states")}>{translateText("Clear")}</button>
        </div>
      ))}
      <div
        className="af-channel-filters flex-none"
        role="group"
        aria-label={translateText("Filter conversations by channel")}
      >
        {localizeNode([
          { value: "All", label: `All (${rows.length})` },
          { value: "Instagram", label: "Instagram", channel: "instagram" },
          // { value: "Facebook", label: "Facebook", channel: "facebook" },
          { value: "WhatsApp", label: "WhatsApp", channel: "whatsapp" },
          { value: "Messenger", label: "Messenger", channel: "messenger" },
          { value: "Website Chat", label: "Website Chat", channel: "website" },
        ].map((item) => (
          <button
            type="button"
            className={
              item.value === "All"
                ? `af-channel-filter-all ${conversationChannel === item.value ? "active" : ""}`
                : `af-channel-filter-button ${conversationChannel === item.value ? "active" : ""}`
            }
            key={item.value}
            title={translateText(item.label)}
            aria-label={translateText(`Show ${item.label} conversations`)}
            aria-pressed={conversationChannel === item.value}
            onClick={() => setConversationChannel(item.value)}
          >
            {localizeNode(item.value === "All" ? (
              <>
                <Inbox size={14} />
                <span>{localizeNode(item.label)}</span>
              </>
            ) : (
              <ChannelMark channel={item.channel!} />
            ))}
          </button>
        )))}
      </div>
      <div className="af-feed-list flex-1 min-h-0 overflow-y-auto">
        {localizeNode((tab === "Conversations" ? visibleRows : visibleRows.slice(0, 8)).map((item) => (
          <button
            className="af-conversation-row"
            key={item.conversationId || item.lead.id}
            onClick={() => setSelectedId(item.lead.id)}
          >
            <Avatar
              lead={item.lead}
              channel={item.channel}
              altName={item.displayName}
            />
            <div className="af-conversation-copy">
              <b className="af-conversation-name flex items-center gap-2">
                <span className="truncate">{localizeNode(item.displayName)}</span>
                {item.assignedAgentName && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-violet-200/80 bg-violet-50/80 px-2 py-0.5 text-[10.5px] font-semibold text-violet-700 dark:border-violet-400/25 dark:bg-violet-500/15 dark:text-violet-200">
                    <UserCheck size={10} />
                    {item.assignedAgentName}
                  </span>
                )}
              </b>
              <p>{localizeNode(item.excerpt)}</p>
            </div>
            <div className="af-conversation-side">
              <time>{localizeNode(item.time)}</time>
              <StateBadge state={item.state} />
            </div>
          </button>
        )))}
        {localizeNode(visibleRows.length === 0 && (
          <div className="af-empty">
            <Search size={18} />
            <b>{translateText("No conversations found")}</b>
            <span>{translateText("Try another channel or state filter.")}</span>
          </div>
        ))}
      </div>
    </section>
  );
  const renderAssistant = () => (
    <section className="af-panel af-assistant-panel flex flex-col flex-1 min-h-0 h-full">
      <div className="af-panel-heading af-assistant-heading flex-none">
        <div>
          <h2>
            <span className="af-section-heading-icon">
              <Bot size={15} />
            </span>{translateText("AI Assistant Setup")}</h2>
        </div>
        <div className="af-assistant-status">
          <span className={masterFollowUpEnabled ? "active" : "paused"}>
            {localizeNode(masterFollowUpEnabled ? "Active" : "Paused")}
          </span>
          <button
            className={`af-switch ${assistantEnabled ? "on af-green-switch" : ""}`}
            type="button" role="switch" aria-checked={assistantEnabled} disabled={api.loading || api.saving || Boolean(api.error)}
            aria-label={
              translateText(assistantEnabled
                ? "Pause Upklick Assistant"
                : "Activate Upklick Assistant")
            }
            onClick={() => {
              void setAssistantEnabled(!assistantEnabled);
            }}
          >
            <i />
          </button>
        </div>
      </div>
      <div className="af-assistant-knowledge-row flex-1 min-h-0 overflow-y-auto">
        <div className="af-assistant-card">
          <div className="af-assistant-profile">
            <div className="af-bot-avatar">
              <AssistantRobot />
              <i />
            </div>
            <div>
              <b>{assistantProfile.name}</b>
              <span>
                {localizeNode(assistantEnabled
                  ? `${assistantProfile.role} · ready to help conversations, answer questions, book appointments, and follow up with leads.`
                  : "Assistant is paused")}
              </span>
            </div>
          </div>
          <div className="af-assistant-actions">
            <button
              className="af-button-secondary"
              onClick={() => {
                setNewAssistantName(assistantProfile.name);
                setAssistantRole(assistantProfile.role);
                setAssistantLanguage(assistantProfile.language);
                setAssistantGoal(assistantProfile.goal);
                setAssistantTone(api.assistant.tone || "Friendly");
                setAssistantUseEmojis(api.assistant.use_emojis !== false);
                setAssistantStep(2);
                setModal("edit-assistant");
              }}
            >
              <Pencil size={13} />{translateText(" Edit Assistant")}</button>
          </div>
          <div className="af-assistant-config">
            <div>
              <span className="af-attribute-icon bg-purple-50 text-purple-600">
                <Users size={15} />
              </span>
              <span className="af-attribute-copy">
                <b>{translateText("Personality")}</b>
                <small>{localizeNode(assistantProfile.role)}</small>
              </span>
            </div>
            <div>
              <span className="af-attribute-icon bg-sky-50 text-sky-600">
                <Globe2 size={15} />
              </span>
              <span className="af-attribute-copy">
                <b>{translateText("Language")}</b>
                <small>{localizeNode(assistantLanguage)}</small>
              </span>
            </div>
            <div>
              <span className="af-attribute-icon bg-fuchsia-50 text-fuchsia-600">
                <Target size={15} />
              </span>
              <span className="af-attribute-copy">
                <b>{translateText("Goal")}</b>
                <small>
                  {localizeNode(assistantGoal === "Appointments"
                    ? "Book appointments & convert leads"
                    : assistantGoal)}
                </small>
              </span>
            </div>
          </div>
        </div>
        <div className="af-knowledge-compact border border-slate-100">
          <div className="af-knowledge-head">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center flex-shrink-0">
              <Archive className="w-5 h-5" />
            </div>
            <div>
              <b>{translateText("Knowledge Base")}</b>
              <small>{localizeNode(knowledgeItems.length)}{translateText(" sources")}</small>
            </div>
          </div>
          <div className="af-knowledge-compact-list overflow-y-auto max-h-[120px]">
            {localizeNode(knowledgeItems.slice(0, 5).map((item) => {
              const SourceIcon = knowledgeIconFor(item.type);
              return (
                <div className="af-knowledge-item" key={item.id}>
                  <span className="af-knowledge-check">
                    <SourceIcon size={10} strokeWidth={2.5} />
                  </span>
                  <b>{item.name}</b>{item.status && <small className={`af-source-status af-source-${item.status}`} role="status">{translateText(item.status)}</small>}
                </div>
              );
            }))}
          </div>
          <button
            className="af-knowledge-manage"
            onClick={() => setTab("Knowledge")}
          >{translateText("Manage Knowledge ")}<ArrowRight size={13} />
          </button>
        </div>
      </div>
    </section>
  );
  // @ts-ignore
  const renderWorkflows = () => (
    <section className="af-panel af-workflows-panel">
      <div className="af-panel-heading">
        <div>
          <h3 className="text-lg font-bold text-slate-900">{translateText("Automation Workflows")}</h3>
        </div>
        <button
          className="af-text-action"
          onClick={() => setTab("Automations")}
        >{translateText("View all ")}<ArrowRight size={13} />
        </button>
      </div>
      <div className="af-workflow-list overflow-y-auto max-h-[160px]">
        {localizeNode(workflows.map((flow) => {
          const FlowIcon = workflowIconFor(flow.actionType);
          return (
            <div className="af-workflow-row" key={flow.id}>
              <span className="af-workflow-icon">
                <FlowIcon size={15} />
              </span>
              <div>
                <b>{flow.name}</b>
                <small>{localizeNode(flow.description)}</small>
              </div>
              <span
                className={`af-trigger-count ${flow.active ? "" : "inactive"}`}
              >
                {localizeNode(flow.trigger)}
              </span>
              <button
                className={`af-switch ${flow.active ? "on" : ""}`}
                type="button" role="switch" aria-checked={flow.active}
                aria-label={formatDisplayMessage(flow.active ? 'Pause {{0}}' : 'Activate {{0}}', flow.name)}
                onClick={() => {
                  const next = workflows.map((item) =>
                    item.id === flow.id
                      ? { ...item, active: !item.active }
                      : item,
                  );
                  setWorkflows(next);
                  writeLocal(WORKFLOWS_KEY, next);
                }}
              >
                <i />
              </button>
            </div>
          );
        }))}
      </div>
    </section>
  );
  const renderAnalytics = () => (
    <section className="af-panel af-performance-panel flex flex-col flex-1 min-h-0 h-full">
      <div className="af-panel-heading flex-none">
        <h2>{translateText("AI Performance")}</h2>
        <button
          className="af-select-button"
          onClick={() =>
            setDateRange(
              dateRange === "Last 7 days" ? "Last 30 days" : "Last 7 days",
            )
          }
        >
          {localizeNode(dateRange)}
          <ChevronDown size={13} />
        </button>
      </div>
      <div className="af-performance-rows flex-1 min-h-0 overflow-y-auto">
        {localizeNode([
          {
            label: "Conversations Handled",
            value: String(Math.max(metrics.conversations.length, rows.length)),
            change: "—",
            icon: ScanText,
          },
          {
            label: "Leads Generated",
            value: String(metrics.leads.length),
            change: "—",
            icon: HandCoins,
          },
          {
            label: "Appointments Booked",
            value: String(metrics.bookings.length),
            change: "—",
            icon: Calendar,
          },
          {
            label: "Sales Generated",
            value: metrics.money(metrics.revenue),
            change: "—",
            icon: Calendar,
          },
          {
            label: "Customer Satisfaction",
            value: "—",
            change: "—",
            icon: Star,
          },
        ].map((metric) => (
          <div className="af-performance-metric" key={metric.label}>
            <metric.icon
              className="af-performance-icon"
              size={15}
              strokeWidth={1.8}
            />
            <span>{localizeNode(metric.label)}</span>
            <b>{localizeNode(metric.value)}</b>
            <small className="af-trend-pill">↑ {localizeNode(metric.change)}</small>
          </div>
        )))}
      </div>
      <div className="af-perf-chart flex-1 min-h-0 w-full relative">
  <div className="af-perf-chart-plot"><svg viewBox="0 0 600 120" preserveAspectRatio="none" role="img" aria-label={translateText("Recorded operational events over time")}><polyline fill="none" stroke="#A78BFA" strokeWidth="2" points={metrics.daily.map((day,index) => (index / Math.max(1,metrics.daily.length-1) * 600) + ',' + (118 - day.events / Math.max(1,...metrics.daily.map(item => item.events)) * 110)).join(' ')}/></svg></div>
  <div className="af-perf-chart-x">{metrics.daily.filter((_,index) => index % 5 === 0).map((day,index) => <span key={day.date} style={{left: (index / 6 * 100) + '%'}}>{day.label}</span>)}</div>
 </div>
    </section>
  );
  // @ts-ignore
  const renderTemplates = () => (
    <section className="af-panel af-templates-panel">
      <div className="af-panel-heading">
        <h2>{translateText("AI Templates")}</h2>
        <button className="af-text-action" onClick={() => setTab("Templates")}>{translateText("View All ")}<ArrowRight size={13} />
        </button>
      </div>
      <div className="af-template-grid">
        {localizeNode(templates.map((item) => {
          const Icon = templateIconFor(item.iconKey);
          return (
            <button
              key={item.id}
              className="af-template-card"
              onClick={() =>
                item.id === "custom-template-action"
                  ? openTemplateEditor()
                  : openTemplateEditor(item)
              }
            >
              <span className="af-template-icon">
                <Icon size={14} strokeWidth={2} />
              </span>
              <b>{localizeNode(item.title)}</b>
              <small>{localizeNode(item.description)}</small>
            </button>
          );
        }))}
      </div>
    </section>
  );

  const renderOverview = () => (
    <div className="af-overview-grid flex-1 min-h-0 h-full">
      <div className="af-column af-column-feed flex-1 min-h-0 flex flex-col h-full">{localizeNode(renderConversationFeed())}</div>
      <div className="af-column af-column-assistant flex-1 min-h-0 flex flex-col h-full">
        {localizeNode(renderAssistant())}
      </div>
      <div className="af-column af-column-insights flex-1 min-h-0 flex flex-col h-full">
        {localizeNode(renderAnalytics())}
      </div>
    </div>
  );
  const renderConversationTab = () => (
    <section className="af-panel af-full-panel">
      <div className="af-panel-heading">
        <div>
          <h2>{translateText("Conversations")}</h2>
          <p>{translateText("Messages are shown from workspace conversations linked to CRM leads.")}</p>
        </div>
        <div className="af-inline-controls">
          <MenuSelect
            className="af-inline-select"
            value={leadFilter}
            onChange={setLeadFilter}
            options={[
              { value: "All states", label: "All states" },
              {
                value: "Needs attention",
                label: `Needs attention · ${needsAttention}`,
              },
              { value: "Automated", label: "Automated" },
            ]}
          />
          <button
            className="af-button-secondary"
            onClick={() => openWorkflowEditor(undefined, "new-sequence")}
          >
            <Plus size={14} />{translateText(" New sequence")}</button>
        </div>
      </div>
      {localizeNode(renderConversationFeed())}
    </section>
  );
  const renderKnowledgeTab = () => (
    <React.Suspense fallback={<AutomationLoading label={translateText("Loading…")} />}>
      <KnowledgeWorkflow
        sources={api.sources} loading={api.loading} error={api.error}
        refresh={api.retry} assistant={api.assistant} saving={api.saving}
        updateAssistant={api.updateAssistant}
        assistantName={assistantProfile.name} conversations={metrics.conversations}
        onTest={() => setModal('test')}
        onConnect={(channel) => { setSelectedChannel(channel || 'whatsapp'); setModal('channel'); }}
        stepRequest={knowledgeStepRequest}
      />
    </React.Suspense>
  );
  const renderTemplatesTab = () => (
    <section className="af-panel af-full-panel">
      <div className="af-panel-heading">
        <div>
          <h2>{translateText("Response Templates")}</h2>
          <p>{translateText("Create and maintain prompts for consistent, consent-aware responses.")}</p>
        </div>
        <button
          className="af-button-primary"
          onClick={() => openTemplateEditor()}
        >
          <Plus size={14} />{translateText(" Custom template")}</button>
      </div>
      <div className="af-template-grid af-template-grid-large">
        {localizeNode(templates.map((item) => {
          const Icon = templateIconFor(item.iconKey);
          return (
            <article
              key={item.id}
              className="af-template-card af-template-card-live"
            >
              <button
                type="button"
                className="af-template-card-open"
                onClick={() =>
                  item.id === "custom-template-action"
                    ? openTemplateEditor()
                    : openTemplateEditor(item)
                }
              >
                <span className="af-template-icon af-tone-violet">
                  <Icon size={16} strokeWidth={2.4} />
                </span>
                <b>{item.custom ? item.title : translateText(item.title)}</b>
                <small>{item.custom ? item.description : translateText(item.description)}</small>
                <span className="af-link">
                  {localizeNode(item.custom
                    ? "Edit template"
                    : item.id === "custom-template-action"
                      ? "Create your own"
                      : "Configure")}{localizeNode(" ")}
                  <ArrowRight size={12} />
                </span>
              </button>
              {localizeNode(item.custom && (
                <div className="af-template-actions">
                  <button
                    className="af-icon-button"
                    title={translateText("Edit template")}
                    onClick={() => openTemplateEditor(item)}
                  >
                    <PencilLine size={14} />
                  </button>
                  <button
                    className="af-icon-button"
                    title={translateText("Delete template")}
                    onClick={() => void deleteTemplate(item.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </article>
          );
        }))}
      </div>
    </section>
  );
  const renderAutomationTab = () => (
    <>
    {isAutomation && (
      <div className="ak-section">
        <SectionHead icon={<RefreshCw size={32} strokeWidth={1.8} />} title="Follow-Up" subtitle="Automate your lead and customer follow-up to get more responses and sales.">
          <button type="button" className="ak-btn" onClick={() => openWorkflowEditor(undefined, "new-sequence")}><Plus size={16} />{translateText("Create Follow-Up")}</button>
        </SectionHead>
        <SubTabs tabs={["Overview", "Sequences", "Templates"] as const} value={followUpTab} onChange={setFollowUpTab} />
        {followUpTab === "Overview" && <>
          <KpiRow items={[
            { label: "Follow-Up Sequences", value: String(workflows.length), icon: Layers },
            { label: "Active", value: String(workflows.filter(w => w.active).length), icon: CheckCircle2 },
            { label: "Total steps", value: String(workflows.reduce((n, w) => n + w.sequenceSteps.length, 0)), icon: Send },
            { label: "Conversions", value: "—", hint: translateText("Coming soon"), icon: Target },
          ]} />
          <div className="ak-row">
            <BarsCard title="Follow-Up Performance" legend={["Steps"]} empty="No follow-ups yet."
              rows={workflows.map(w => ({ label: w.name, a: w.sequenceSteps.length }))} />
            <TopList title="Active Sequences" empty="No active sequences." items={workflows.filter(w => w.active).slice(0, 5).map(w => ({ name: w.name, value: translateText("Active") }))} />
          </div>
        </>}
        {followUpTab === "Templates" && renderTemplatesTab()}
      </div>
    )}
    {(!isAutomation || followUpTab === "Sequences") &&     <section className="af-panel af-full-panel">
      <div className="af-panel-heading">
        <div>
          <h2>{translateText("Automation Workflows")}</h2>
          <p>{translateText("Create trigger-based rules or multi-step follow-up sequences. All messaging remains consent checked.")}</p>
        </div>
        <div className="af-inline-controls">
          <button
            className="af-button-secondary"
            onClick={() => openWorkflowEditor(undefined, "new-sequence")}
          >
            <Plus size={14} />{translateText(" New sequence")}</button>
          <button
            className="af-button-primary"
            onClick={() => openWorkflowEditor()}
          >
            <Plus size={14} />{translateText(" Create workflow")}</button>
        </div>
      </div>
      <div className="af-automation-table">
        {localizeNode(workflows.map((flow) => {
          const FlowIcon = workflowIconFor(flow.actionType);
          return (
            <div className="af-automation-card" key={flow.id}>
              <span className="af-workflow-icon">
                <FlowIcon size={17} />
              </span>
              <div className="af-automation-main">
                <b>{flow.name}</b>
                <small>{localizeNode(flow.description)}</small>
                <span>{translateText("Trigger: ")}{localizeNode(stateLabel(flow.from as FollowUpLifecycleState))}{localizeNode(" ")}
                  <ArrowRight size={12} />{localizeNode(" ")}
                  {localizeNode(stateLabel(flow.to as FollowUpLifecycleState))} ·{localizeNode(" ")}
                  {localizeNode(flow.sequenceSteps.length)}{translateText(" step")}{localizeNode(flow.sequenceSteps.length === 1 ? "" : "s")}
                </span>
              </div>
              <span
                className={`af-trigger-count ${flow.active ? "" : "inactive"}`}
              >
                {localizeNode(flow.trigger)}
              </span>
              <button
                className="af-button-secondary"
                onClick={() => runWorkflow(flow)}
              >
                <Send size={13} />{translateText(" Run workflow")}</button>
              <button
                className={`af-switch ${flow.active ? "on" : ""}`}
                type="button" role="switch" aria-checked={flow.active}
                aria-label={formatDisplayMessage(flow.active ? 'Pause {{0}}' : 'Activate {{0}}', flow.name)}
                onClick={() => {
                  const next = workflows.map((item) =>
                    item.id === flow.id
                      ? { ...item, active: !item.active }
                      : item,
                  );
                  setWorkflows(next);
                  writeLocal(WORKFLOWS_KEY, next);
                }}
              >
                <i />
              </button>
              <details className="af-action-menu">
                <summary aria-label={formatDisplayMessage('{{0}} actions', flow.name)}>
                  <MoreHorizontal size={16} />
                </summary>
                <div>
                  <button
                    onClick={() => openWorkflowEditor(flow, "edit-workflow")}
                  >
                    <PencilLine size={13} />{translateText(" Edit workflow")}</button>
                  <button
                    onClick={() => {
                      const next = workflows.filter(
                        (item) => item.id !== flow.id,
                      );
                      setWorkflows(next);
                      writeLocal(WORKFLOWS_KEY, next);
                      tell(`${flow.name} deleted.`);
                    }}
                  >
                    <Trash2 size={13} />{translateText(" Delete workflow")}</button>
                </div>
              </details>
            </div>
          );
        }))}
      </div>
      <div className="af-safety-note">
        <ShieldCheck size={16} />
        <span>
          <b>{translateText("Consent guard enabled.")}</b>{translateText(" WhatsApp and social messages require explicit channel consent. Missing permission blocks sends.")}</span>
      </div>
    </section>}
    </>
  );
  const renderSettingsTab = () => (
    <section className="af-panel af-full-panel">
      <div className="af-panel-heading">
        <div>
          <h2>{translateText("Follow-Up Settings")}</h2>
          <p>{translateText("Control the response pace, assistant tone, retry limits, and human escalation rules.")}</p>
        </div>
        <button
          className={`af-status-switch ${engineEnabled ? "on" : ""}`}
          type="button" role="switch" aria-checked={engineEnabled} aria-label={translateText("Follow-up engine")}
          onClick={() => {
            setEngineEnabled(!engineEnabled);
            tell(`Follow-up engine ${engineEnabled ? "paused" : "running"}.`);
          }}
        >
          <i className="bk-switch-track" aria-hidden="true" />
          {localizeNode(engineEnabled ? "Engine active" : "Engine paused")}
        </button>
      </div>
      <div className="af-settings-grid">
        <article>
          <span>
            <Timer size={17} />
          </span>
          <div>
            <b>{translateText("Response delay")}</b>
            <p>{translateText("Wait before the assistant sends its first response.")}</p>
            <MenuSelect
              value={followUpSettings.responseDelay}
              onChange={(value) =>
                setFollowUpSettings((current) => ({
                  ...current,
                  responseDelay: value,
                }))
              }
              options={[
                "Immediately",
                "1 minute",
                "5 minutes",
                "15 minutes",
                "1 hour",
              ].map((value) => ({ value, label: value }))}
            />
          </div>
        </article>
        <article>
          <span>
            <Sparkles size={17} />
          </span>
          <div>
            <b>{translateText("AI tone / personality")}</b>
            <p>{translateText("Default voice used across follow-up messages.")}</p>
            <MenuSelect
              value={followUpSettings.tone}
              onChange={(value) =>
                setFollowUpSettings((current) => ({ ...current, tone: value }))
              }
              options={[
                "Friendly and professional",
                "Warm and encouraging",
                "Concise and direct",
                "Expert and consultative",
              ].map((value) => ({ value, label: value }))}
            />
          </div>
        </article>
        <article>
          <span>
            <Repeat size={17} />
          </span>
          <div>
            <b>{translateText("Maximum follow-up attempts")}</b>
            <p>{translateText("Stop the automated sequence after this many unanswered attempts.")}</p>
            <input
              type="number"
              min={1}
              max={12}
              value={followUpSettings.maxAttempts}
              onChange={(event) =>
                setFollowUpSettings((current) => ({
                  ...current,
                  maxAttempts: Math.max(
                    1,
                    Math.min(12, Number(event.target.value) || 1),
                  ),
                }))
              }
            />
          </div>
        </article>
        <article>
          <span>
            <BellRing size={17} />
          </span>
          <div>
            <b>{translateText("Automatic escalation")}</b>
            <p>{translateText("Pause AI and request a human when the lead needs personal support.")}</p>
          </div>
          <button
            className={`af-switch ${followUpSettings.autoEscalation ? "on" : ""}`}
            type="button" role="switch" aria-checked={followUpSettings.autoEscalation}
            aria-label={translateText("Toggle automatic escalation")}
            onClick={() =>
              setFollowUpSettings((current) => ({
                ...current,
                autoEscalation: !current.autoEscalation,
              }))
            }
          >
            <i />
          </button>
        </article>
        <article className="af-consent-setting">
          <span>
            <ShieldCheck size={17} />
          </span>
          <div>
            <b>{translateText("Consent-first messaging")}</b>
            <p>{translateText("Phone capture never grants WhatsApp or promotional messaging consent.")}</p>
          </div>
          <span className="af-safe-label">{translateText("Always enforced")}</span>
        </article>
      </div>
      <div className="af-settings-save">
        <span>{translateText("Changes are saved to this workspace.")}</span>
        <button className="af-button-primary" onClick={saveSettings}>
          <Save size={14} />{translateText(" Save Settings")}</button>
      </div>
    </section>
  );
  const renderOtherTab = () => {
    if (tab === "AI Assistants")
      return (
        <section className="af-panel af-full-panel">
          <div className="af-panel-heading">
            <div>
              <h2>{translateText("AI Assistants")}</h2>
              <p>{translateText("Business-specific assistants, configured for your workspace.")}</p>
            </div>
            {/* Underlying assistant creation handler preserved */}
            {/*
            <button
              className="af-button-primary"
              onClick={() => {
                setAssistantStep(1);
                setNewAssistantName("");
                setAssistantRole("");
                setModal("create-assistant");
              }}
            >
              <Plus size={14} />{translateText(" Create AI Assistant")}</button>
            */}
          </div>
          <div className="af-assistant-wide">
            <div className="af-bot-avatar">
              <Bot size={28} />
              <i />
            </div>
            <div>
              <b>{assistantProfile.name}</b>
              <p>
                {localizeNode(assistantProfile.role)} · {localizeNode(assistantProfile.language)}
              </p>
              <div className="af-assistant-tags">
                <span>{localizeNode(assistantProfile.goal)}</span>
                <span>{localizeNode(masterFollowUpEnabled ? "Active" : "Paused")}</span>
                <span>{translateText("Knowledge base · ")}{localizeNode(knowledgeItems.length)}{translateText(" sources")}</span>
              </div>
            </div>
            <button
              className="af-button-secondary"
              onClick={() => setModal("test")}
            >
              <Sparkles size={14} />{translateText(" Test assistant")}</button>
            <button
              className="af-button-secondary"
              onClick={() => {
                setNewAssistantName(assistantProfile.name);
                setAssistantRole(assistantProfile.role);
                setAssistantLanguage(assistantProfile.language);
                setAssistantGoal(assistantProfile.goal);
                setAssistantTone(api.assistant.tone || "Friendly");
                setAssistantUseEmojis(api.assistant.use_emojis !== false);
                setAssistantStep(2);
                setModal("edit-assistant");
              }}
            >
              <Settings2 size={14} />{translateText(" Edit")}</button>
          </div>
        </section>
      );
    if (tab === "Track Leads")
      return (
        <React.Suspense fallback={<AutomationLoading label={translateText("Loading…")} />}>
          <LeadTrackingPanel
            onConnectChannel={(channel) => {
              setSelectedChannel(channel);
              setModal("channel");
            }}
          />
        </React.Suspense>
      );
    if (tab === "Knowledge") return null;
    // Automation & Campaign: Templates holds WhatsApp (Meta) templates; the AI response templates live under Follow Up.
    if (tab === "Templates" && isAutomation)
      return (
        <React.Suspense fallback={<AutomationLoading label={translateText("Loading templates…")} />}>
          <WaTemplatesTab />
        </React.Suspense>
      );
    if (tab === "Templates") return renderTemplatesTab();
    if (tab === "Automations" && isAutomation) return renderAutomationTab();
    if (tab === "Automations") return renderAutomationTab();
    if (tab === "Flow Builder")
      return (
        <React.Suspense fallback={<AutomationLoading label={translateText("Loading Flow Builder…")} />}>
          <FlowBuilderTab />
        </React.Suspense>
      );
    if (tab === "Email" || tab === "SMS")
      return (
        <React.Suspense fallback={<AutomationLoading label={translateText("Loading…")} />}>
          <ChannelSoon kind={tab === "Email" ? "email" : "sms"} />
        </React.Suspense>
      );
    if (tab === "Settings") {
      if (isAutomation) return renderSettingsTab();
      return (
        <React.Suspense fallback={<AutomationLoading label={translateText("Loading…")} />}>
          <FollowUpSettingsTab
            assistant={mergedEmployeeAssistant}
            saving={api.saving}
            channelsConnected={{
              instagram: Boolean(topBarChannels.find(c => c.id === 'instagram')?.enabled && topBarChannels.find(c => c.id === 'instagram')?.linked),
              whatsapp: Boolean(topBarChannels.find(c => c.id === 'whatsapp')?.enabled && topBarChannels.find(c => c.id === 'whatsapp')?.linked),
              messenger: Boolean(topBarChannels.find(c => c.id === 'messenger')?.enabled && topBarChannels.find(c => c.id === 'messenger')?.linked),
              webchat: Boolean(topBarChannels.find(c => c.id === 'website')?.enabled && topBarChannels.find(c => c.id === 'website')?.linked),
            }}
            teamMembers={activeTeamOptions.map(opt => ({
              id: opt.value,
              name: opt.member.name,
              email: opt.member.email,
              role: opt.member.role,
            }))}
            onUpdateAssistant={handleUpdateEmployeeAssistant}
            onAssistantReplaced={() => { api.retry(); setOverviewRefreshSeq(v => v + 1); }}
          />
        </React.Suspense>
      );
    }
    if (tab === "Campaign")
      return (
        <React.Suspense fallback={<AutomationLoading label={translateText("Loading campaigns…")} />}>
          <CampaignsTab startInEditor={startCampaign.current} onEditorOpened={() => { startCampaign.current = false; }} templates={<React.Suspense fallback={<AutomationLoading label={translateText("Loading templates…")} />}><WaTemplatesTab /></React.Suspense>} />
        </React.Suspense>
      );
    if (tab === "Settings & Analysis")
      return (
        <div className="af-analytics-page">
          {localizeNode(renderKpis())}
          {localizeNode(renderAnalytics())}
          {renderSettingsTab()}
        </div>
      );
    if (tab === "Analytics")
      return (
        <div className="af-analytics-page">
          {localizeNode(renderKpis())}
          {localizeNode(renderAnalytics())}
          <div className="af-panel af-performance-detail">
            <h2>{translateText("Lifecycle outcomes")}</h2>
            <div className="af-outcome-list">
              {localizeNode(FOLLOW_UP_LIFECYCLE.map((item) => (
                <div key={item.state}>
                  <span>{localizeNode(item.label)}</span>
                  <i>
                    <b
                      style={{
                        width: `${Math.min(100, leads.filter((lead) => lead.followUpState === item.state).length * 13 + 3)}%`,
                      }}
                    />
                  </i>
                  <strong>
                    {
                      localizeNode(leads.filter((lead) => lead.followUpState === item.state)
                        .length)
                    }
                  </strong>
                </div>
              )))}
            </div>
          </div>
        </div>
      );
    return null;
  };

  const overviewFallback = React.useMemo<FollowUpOverviewData | null>(() => {
    if (overviewRemote) return null;
    const now = new Date();
    const trend = Array.from({ length: overviewDays }, (_, i) => {
      const d = new Date(now);
      d.setDate(now.getDate() - overviewDays + i + 1);
      const key = d.toISOString().slice(0, 10);
      const dayMatch = metrics.daily.find(item => item.date === key);
      return { date: key, count: dayMatch ? dayMatch.events : 0 };
    });
    const totalConvs = Math.max(metrics.conversations.length, rows.length);
    const totalLeads = metrics.leads.length;
    const totalBookings = metrics.bookings.length;
    const totalSales = metrics.paid.length;
    const otherCount = Math.max(0, totalConvs - totalLeads - totalBookings - totalSales);
    const pct = (val: number) => (totalConvs > 0 ? Math.min(100, Math.round((val / totalConvs) * 100)) : 0);
    const recentConvs: FollowUpOverviewRecentConversation[] = rows.slice(0, 5).map(r => ({
      id: r.conversationId || r.lead.id,
      channel: r.channel === 'website' ? 'webchat' : r.channel,
      customer_name: r.displayName,
      avatar_url: null,
      preview: r.excerpt,
      updated_at: r.time,
      tag: r.takenOver || r.state === 'HUMAN_HANDOFF'
        ? 'handoff'
        : r.state === 'BOOKED' || r.state === 'BOOKING_OFFERED'
          ? 'appointment'
          : r.state === 'CUSTOMER'
            ? 'sale'
            : r.state === 'NEW'
              ? 'lead'
              : ['CONTACTED', 'CONVERSING', 'QUALIFYING', 'QUALIFIED'].includes(r.state)
                ? 'interested'
                : 'question',
      phone: r.lead.phone || null,
      email: r.lead.email && r.lead.email !== '—' ? r.lead.email : null,
      ai_paused: Boolean(r.takenOver),
    }));
    const chItems = (['instagram', 'whatsapp', 'messenger', 'webchat'] as const).map(ch => {
      const live = ch === 'webchat' ? undefined : liveChannelByKey.get(ch);
      const linked = ch === 'webchat' ? true : Boolean(live && isChannelLinked(live));
      return {
        channel: ch,
        enabled: Boolean(api.assistant.channels?.[ch]),
        linked,
        connected: linked && Boolean(api.assistant.channels?.[ch]),
        external_id: live?.external_id ?? null,
        name: live?.name ?? null,
        conversations: rows.filter(r => r.channel === (ch === 'webchat' ? 'website' : ch)).length,
      };
    });
    return {
      days: overviewDays,
      live_enabled: Boolean(api.assistant.live_enabled),
      master_enabled: masterFollowUpEnabled,
      ready_sources: readySourcesCount,
      channels: chItems,
      kpis: {
        conversations: totalConvs,
        conversations_delta: null,
        leads: totalLeads,
        leads_delta: null,
        appointments: totalBookings,
        appointments_delta: null,
        sales: totalSales,
        sales_delta: null,
        sales_revenue: metrics.revenue,
        currency: metrics.currency,
        response_rate: null,
        avg_response_time_seconds: null,
        prev_avg_response_time_seconds: null,
        response_time_improvement_percent: null,
        satisfaction_rate: null,
      },
      trend,
      outcomes: {
        total: totalConvs,
        leads: { count: Math.min(totalLeads, totalConvs), percent: pct(Math.min(totalLeads, totalConvs)) },
        appointments: { count: Math.min(totalBookings, totalConvs), percent: pct(Math.min(totalBookings, totalConvs)) },
        sales: { count: Math.min(totalSales, totalConvs), percent: pct(Math.min(totalSales, totalConvs)) },
        other: { count: otherCount, percent: pct(otherCount) },
      },
      top_topics: [
        { key: 'pricing', count: 0, percent: 0 },
        { key: 'products', count: 0, percent: 0 },
        { key: 'booking', count: 0, percent: 0 },
        { key: 'general', count: 0, percent: 0 },
        { key: 'support', count: 0, percent: 0 },
      ],
      insights: [
        { id: 'activity', kind: 'activity_summary', tone: 'positive', params: { conversations: totalConvs, leads: totalLeads, days: overviewDays } },
        { id: 'topic', kind: 'top_topic', tone: 'positive', params: { topic: 'general', percent: 0, count: 0 } },
        { id: 'response_time', kind: 'response_time_avg', tone: 'amber', params: { seconds: null } },
        { id: 'satisfaction', kind: 'response_rate', tone: 'violet', params: { percent: null } },
      ],
      recent_conversations: recentConvs,
    };
  }, [overviewRemote, overviewDays, metrics, rows, api.assistant.channels, api.assistant.live_enabled, masterFollowUpEnabled, readySourcesCount, liveChannelByKey]);

  const effectiveOverview = React.useMemo(() => {
    if (!overviewRemote) return overviewFallback!;
    const workspaceLeadsCount = metrics.leads.length;
    const workspaceBookingsCount = metrics.activeBookingsCount;
    if (
      overviewRemote.kpis.leads === workspaceLeadsCount &&
      overviewRemote.kpis.appointments === workspaceBookingsCount
    ) {
      return overviewRemote;
    }
    return {
      ...overviewRemote,
      kpis: {
        ...overviewRemote.kpis,
        leads: workspaceLeadsCount,
        appointments: workspaceBookingsCount,
      },
    };
  }, [overviewRemote, overviewFallback, metrics.leads.length, metrics.activeBookingsCount]);

  const topBarChannels: TopBarChannelItem[] = React.useMemo(() => {
    const mapId = (apiCh: string): TopBarChannelItem['id'] => (apiCh === 'webchat' ? 'website' : apiCh as TopBarChannelItem['id']);
    const remoteByCh = new Map(effectiveOverview.channels.map(c => [mapId(c.channel), c]));
    return (['instagram', 'whatsapp', 'messenger', 'website'] as const).map(chId => {
      const remote = remoteByCh.get(chId);
      const live = chId === 'website' ? undefined : liveChannelByKey.get(chId);
      const localCount = rows.filter(r => r.channel === chId).length;
      const enabled = Boolean(channelsOn[chId]);
      const linked = chId === 'website' ? true : live ? isChannelLinked(live) : false;
      return {
        id: chId,
        name: chId === 'website' ? 'Website Chat' : chId === 'whatsapp' ? 'WhatsApp' : chId === 'instagram' ? 'Instagram' : 'Messenger',
        enabled,
        linked,
        conversations: remote ? Math.max(remote.conversations, localCount) : localCount,
      };
    });
  }, [effectiveOverview.channels, channelsOn, rows, liveChannelByKey]);

  const activeMainTab: FollowUpMainTab =
    tab === 'AI Assistants' || tab === 'Knowledge' || tab === 'Settings' ? tab : 'Overview';

  const activeChannelsCount = React.useMemo(
    () => topBarChannels.filter(ch => ch.enabled && ch.linked).length,
    [topBarChannels],
  );

  const mergedEmployeeAssistant = React.useMemo(() => {
    const rawName = (api.assistant.name || '').trim();
    const resolvedName =
      !rawName || rawName === 'GOS Assistant'
        ? (assistantProfile.name && assistantProfile.name !== 'GOS Assistant' ? assistantProfile.name : 'Upklick')
        : rawName;
    return {
      ...api.assistant,
      name: resolvedName,
      role: api.assistant.role || assistantProfile.role || 'Sales & Support',
      language: api.assistant.language || assistantProfile.language || 'Arabic & English',
      goal: api.assistant.goal || assistantProfile.goal || 'Appointments',
    };
  }, [api.assistant, assistantProfile]);

  const handleUpdateEmployeeAssistant = async (patch: Partial<typeof api.assistant>) => {
    const ok = await api.updateAssistant(patch);
    if (ok && (patch.name || patch.role || patch.language || patch.goal)) {
      void agentConfig.save({
        name: patch.name ?? mergedEmployeeAssistant.name,
        role: patch.role ?? mergedEmployeeAssistant.role,
        language: patch.language ?? mergedEmployeeAssistant.language,
        goal: patch.goal ?? mergedEmployeeAssistant.goal,
      }).catch(() => undefined);
    }
    return ok;
  };

  const handleOpenRecentConversationRef = React.useRef<(conv: FollowUpOverviewRecentConversation) => void>(() => {});
  handleOpenRecentConversationRef.current = (conv: FollowUpOverviewRecentConversation) => {
    const matched = rows.find(r => r.conversationId === conv.id || r.lead.id === conv.id);
    if (matched) {
      setSelectedId(matched.lead.id);
      return;
    }
    navigate(`/dashboard/inbox?conversationId=${encodeURIComponent(conv.id)}`);
  };
  const handleOpenRecentConversation = React.useCallback((conv: FollowUpOverviewRecentConversation) => {
    handleOpenRecentConversationRef.current(conv);
  }, []);

  const handleOverviewQuickAction = React.useCallback((action: 'add-knowledge' | 'train' | 'test') => {
    if (action === 'test') {
      setModal('test');
      return;
    }
    const targetStep = action === 'add-knowledge' ? 0 : 1;
    setKnowledgeStepRequest(prev => ({ step: targetStep, seq: (prev?.seq ?? 0) + 1 }));
    setTab('Knowledge');
  }, []);

  const handleRetryOverview = React.useCallback(() => setOverviewRefreshSeq(v => v + 1), []);
  const handleViewAllConversations = React.useCallback(() => navigate('/dashboard/inbox'), [navigate]);
  const handleSelectMainTab = React.useCallback((next: FollowUpMainTab) => setTab(next), []);
  const handlePreloadMainTab = React.useCallback((target: FollowUpMainTab) => { void preloadFollowUpTab(target); }, []);
  const handleOpenChannelSettingsStable = React.useCallback((chId: TopBarChannelItem['id']) => {
    setSelectedChannel(chId);
    setModal('channel');
  }, []);
  const topBarToggleChannelRef = React.useRef(handleToggleChannelTopBar);
  topBarToggleChannelRef.current = handleToggleChannelTopBar;
  const handleToggleChannelStable = React.useCallback((chId: TopBarChannelItem['id'], next: boolean) => {
    void topBarToggleChannelRef.current(chId, next);
  }, []);
  const topBarToggleMasterRef = React.useRef(handleToggleMasterTopBar);
  topBarToggleMasterRef.current = handleToggleMasterTopBar;
  const handleToggleMasterStable = React.useCallback((next: boolean) => {
    void topBarToggleMasterRef.current(next);
  }, []);

  const isSingleViewport = !isAutomation && (tab === 'Overview' || tab === 'AI Assistants' || tab === 'Knowledge' || tab === 'Settings');

  return (
    <main className={`af-page ${isAutomation ? 'af-automation-page' : 'fu-shell'} ${isSingleViewport ? 'fu-single-viewport h-full min-h-0 overflow-hidden' : (!isAutomation || tab === 'Knowledge' || tab === 'Track Leads') ? 'af-page-knowledge min-h-full h-auto overflow-visible' : 'h-full min-h-0 overflow-hidden'} flex w-full min-w-0 flex-1 flex-col`}>
      {api.error && <div className="af-safety-note" role="alert">{api.error}<button className="af-button-secondary" onClick={api.retry}>{translateText("Retry")}</button></div>}
      {agentConfig.error && <div className="af-safety-note" role="alert">{agentConfig.error}<button className="af-button-secondary" onClick={agentConfig.retry}>{translateText("Retry assistant settings")}</button></div>}
      {!isAutomation && (
        <FollowUpTopBar
          channels={topBarChannels}
          masterEnabled={masterFollowUpEnabled}
          busy={api.loading || api.saving || Boolean(api.error)}
          activeTab={activeMainTab}
          onSelectTab={handleSelectMainTab}
          onPreloadTab={handlePreloadMainTab}
          onToggleChannel={handleToggleChannelStable}
          onOpenChannelSettings={handleOpenChannelSettingsStable}
          onToggleMaster={handleToggleMasterStable}
        />
      )}
      <div hidden={tab !== 'Knowledge'} className={`w-full ${tab === 'Knowledge' ? (!isAutomation ? 'flex-1 min-h-0 h-full overflow-hidden flex flex-col' : 'af-knowledge-tab-wrap min-h-0') : 'flex-1 min-h-0 overflow-y-auto'}`}>
        {isAutomation ? renderKnowledgeTab() : hasVisitedKnowledge ? (
          <React.Suspense fallback={<AutomationLoading label={translateText("Loading…")} />}>
            <KnowledgeTrainingTab
              active={tab === 'Knowledge'}
              sources={api.sources}
              loading={api.loading}
              error={api.error}
              refresh={() => { api.retry(); setOverviewRefreshSeq(v => v + 1); }}
              assistant={mergedEmployeeAssistant}
              saving={api.saving}
              updateAssistant={handleUpdateEmployeeAssistant}
              assistantName={mergedEmployeeAssistant.name}
              onGoToTest={() => setTab('AI Assistants')}
              onOpenOverview={() => setTab('Overview')}
            />
          </React.Suspense>
        ) : null}
      </div>
      {tab !== 'Knowledge' && (
        <div
          className={`flex-1 w-full flex flex-col ${isAutomation || isSingleViewport ? 'min-h-0 h-full overflow-hidden' : 'min-h-0'}`}
        >
          {localizeNode(tab === "Overview"
            ? isAutomation
              ? <React.Suspense fallback={<AutomationLoading label={translateText("Loading…")} />}>
                  <AutomationHub onOpen={(target, action) => { if (target === "Campaign" && action === "new") startCampaign.current = true; if (target === "Flow Builder" && action === "new") sessionStorage.setItem("fb-open-create", "1"); setTab(target); }} />
                </React.Suspense>
              : (
                <FollowUpOverview
                  days={overviewDays}
                  onDaysChange={setOverviewDays}
                  overview={effectiveOverview}
                  loading={overviewLoading && !overviewRemote && !followUpWorkspaceReady}
                  error={overviewError}
                  onRetry={handleRetryOverview}
                  onOpenConversation={handleOpenRecentConversation}
                  onViewAllConversations={handleViewAllConversations}
                  onQuickAction={handleOverviewQuickAction}
                />
              )
            : !isAutomation && tab === "AI Assistants"
              ? (
                <React.Suspense fallback={<AutomationLoading label={translateText("Loading…")} />}>
                  <AIEmployeeTab
                    assistant={mergedEmployeeAssistant}
                    overview={effectiveOverview}
                    activeChannelCount={activeChannelsCount}
                    userInitials={userInitials}
                    onUpdateAssistant={handleUpdateEmployeeAssistant}
                    onAssistantReplaced={() => { api.retry(); setOverviewRefreshSeq(v => v + 1); }}
                    onOpenOverview={() => setTab('Overview')}
                  />
                </React.Suspense>
              )
            : tab === "Conversations"
              ? renderConversationTab()
              : renderOtherTab())}
        </div>
      )}
      {selectedLead && (
        <div
          className="af-drawer-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedId(null);
          }}
        >
          <aside className="af-lead-drawer">
            <div className="af-drawer-head">
              <div>
                <span className="af-eyebrow">{translateText("CANONICAL CRM RECORD")}</span>
                <h2>{translateText("Follow-up details")}</h2>
              </div>
              <button
                className="af-icon-button"
                onClick={() => setSelectedId(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="af-lead-profile">
              <Avatar lead={selectedLead} />
              <div>
                <b>{selectedLead.name}</b>
                <span>
                  {localizeNode(selectedLead.company)} · {selectedLead.email}
                </span>
                <small>{translateText("Lead ID · ")}{localizeNode(selectedLead.id)}</small>
              </div>
            </div>
            <div className="af-drawer-status">
              <span>{translateText("Lifecycle state")}</span>
              <MenuSelect
                className="af-drawer-select"
                value={selectedLead.followUpState}
                onChange={(value) =>
                  dispatch(
                    setLeadFollowUpState({
                      id: selectedLead.id,
                      followUpState: syncDrawerLifecycleState(value as FollowUpLifecycleState),
                    }),
                  )
                }
                options={FOLLOW_UP_LIFECYCLE.map((item) => ({
                  value: item.state,
                  label: item.label,
                }))}
              />
            </div>
            <div className="my-3 space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-200">
                  {translateText('Assigned To')}
                </span>
                {(selectedUnified?.assignedAgentName || selectedLead.assignedAgentName || (selectedLead.owner && selectedLead.owner !== 'Unassigned' ? selectedLead.owner : '')) && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:bg-violet-500/20 dark:text-violet-200">
                    <UserCheck size={11} />
                    {selectedUnified?.assignedAgentName || selectedLead.assignedAgentName || selectedLead.owner}
                  </span>
                )}
              </div>
              {activeTeamOptions.length > 0 && (
                <MenuSelect
                  className="af-drawer-select"
                  value={
                    selectedUnified?.assignedTo ||
                    selectedLead.assignedTo ||
                    activeTeamOptions.find(
                      opt =>
                        opt.member.name.trim().toLowerCase() ===
                        (selectedUnified?.assignedAgentName || selectedLead.assignedAgentName || selectedLead.owner || '').trim().toLowerCase(),
                    )?.value ||
                    activeTeamOptions[0].value
                  }
                  onChange={agentId => {
                    const picked = activeTeamOptions.find(opt => opt.value === agentId)?.member;
                    if (!picked) return;
                    const realLeadId = selectedLead.id.startsWith('conv-') ? undefined : selectedLead.id;
                    const convId = selectedRow?.conversationId || (selectedLead.id.startsWith('conv-') ? selectedLead.id.slice(5) : undefined);
                    void manualAssign({
                      leadId: realLeadId,
                      conversationId: convId,
                      customerName: selectedLead.name,
                      customerEmail: selectedLead.email !== '—' ? selectedLead.email : undefined,
                      customerPhone: selectedLead.phone || undefined,
                      channel: selectedRow?.channel || selectedChannel,
                      agent: {
                        id: picked.authUid || picked.id,
                        name: picked.name,
                        email: picked.email,
                        role: picked.role,
                      },
                    }).then(() => {
                      showToast.success(`${translateText('Assigned to')} ${picked.name}`);
                    });
                  }}
                  options={activeTeamOptions.map(opt => ({ value: opt.value, label: opt.label }))}
                />
              )}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  className="af-button-primary justify-center"
                  onClick={() => {
                    const realLeadId = selectedLead.id.startsWith('conv-') ? undefined : selectedLead.id;
                    const convId = selectedRow?.conversationId || (selectedLead.id.startsWith('conv-') ? selectedLead.id.slice(5) : undefined);
                    const currentlyTakenOver = Boolean(selectedUnified?.takenOver || selectedRow?.takenOver || selectedLead.followUpState === 'HUMAN_HANDOFF');
                    if (!currentlyTakenOver) {
                      if (realLeadId) {
                        dispatch(setLeadFollowUpState({ id: realLeadId, followUpState: 'HUMAN_HANDOFF' }));
                      }
                      void routeRecord({
                        trigger: 'handoff',
                        leadId: realLeadId,
                        conversationId: convId,
                        customerName: selectedLead.name,
                        customerEmail: selectedLead.email !== '—' ? selectedLead.email : undefined,
                        customerPhone: selectedLead.phone || undefined,
                        channel: selectedRow?.channel || selectedChannel,
                      }).then(routed => {
                        showToast.success(
                          routed?.assignedAgentName
                            ? `${translateText('Routed to')} ${routed.assignedAgentName}`
                            : translateText('Conversation handed off to human support'),
                        );
                      });
                    } else {
                      if (realLeadId) {
                        dispatch(setLeadFollowUpState({ id: realLeadId, followUpState: 'CONVERSING' }));
                      }
                      void updateMeta({
                        leadId: realLeadId,
                        conversationId: convId,
                        customerName: selectedLead.name,
                        customerEmail: selectedLead.email !== '—' ? selectedLead.email : undefined,
                        customerPhone: selectedLead.phone || undefined,
                        patch: { takenOver: false, aiAutoReply: true },
                      }).then(() => {
                        showToast.success(translateText('AI is handling this conversation again.'));
                      });
                    }
                  }}
                >
                  {selectedUnified?.takenOver || selectedRow?.takenOver || selectedLead.followUpState === 'HUMAN_HANDOFF' ? (
                    <>
                      <Bot size={14} /> {translateText('Hand back to AI')}
                    </>
                  ) : (
                    <>
                      <UserCheck size={14} /> {translateText('Take over conversation')}
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="af-button-secondary justify-center"
                  onClick={() => {
                    const realLeadId = selectedLead.id.startsWith('conv-') ? undefined : selectedLead.id;
                    const convId = selectedRow?.conversationId || (selectedLead.id.startsWith('conv-') ? selectedLead.id.slice(5) : undefined);
                    const qs = new URLSearchParams();
                    if (convId) qs.set('conversationId', convId);
                    if (realLeadId) qs.set('leadId', realLeadId);
                    navigate(`/dashboard/inbox${qs.toString() ? `?${qs.toString()}` : ''}`);
                  }}
                >
                  <Inbox size={14} /> {translateText('Open in Inbox')}
                </button>
              </div>
            </div>
            <h3>{translateText("Explicit channel consent")}</h3>
            <p className="af-drawer-note">{translateText("Phone number capture is not messaging permission. Toggle only when consent has been recorded.")}</p>
            {localizeNode((
              [
                {
                  key: "hasWhatsAppConsent",
                  label: "WhatsApp promotional messages",
                },
                {
                  key: "hasMessagingConsent",
                  label: "Instagram / Facebook / Messenger",
                },
                { key: "hasEmailConsent", label: "Email follow-up" },
              ] as const
            ).map((item) => (
              <label className="af-consent-row" key={item.key}>
                <span>
                  <b>{localizeNode(item.label)}</b>
                  <small>
                    {localizeNode(selectedLead[item.key]
                      ? "Consent recorded"
                      : "No consent recorded")}
                  </small>
                </span>
                <button
                  className={`af-switch ${selectedLead[item.key] ? "on" : ""}`}
                  type="button" role="switch" aria-checked={Boolean(selectedLead[item.key])}
                  onClick={() =>
                    dispatch(
                      setLeadConsent({
                        id: selectedLead.id,
                        consent: { [item.key]: !selectedLead[item.key] },
                      }),
                    )
                  }
                  aria-label={translateText(`Toggle ${item.label}`)}
                >
                  <i />
                </button>
              </label>
            )))}
            <div className="af-message-demo">
              <label>{translateText("Message")}</label>
              <button type="button" className="af-button-secondary" disabled={generating || agentConfig.loading || Boolean(agentConfig.error)} onClick={() => void generateDraft('lead')}><Sparkles size={14}/>{generating ? translateText("Generating…") : translateText("Generate AI draft")}</button>
              <textarea
                value={messageText}
                disabled={generating}
                onChange={(event) => setMessageText(event.target.value)}
                placeholder={translateText("Write a consent-checked follow-up...")}
              />
              <MenuSelect
                className="af-channel-select"
                value={selectedChannel}
                onChange={setSelectedChannel}
                options={[
                  {
                    value: "whatsapp",
                    label: (
                      <>
                        <WhatsAppBrand size={16} />{translateText(" WhatsApp")}</>
                    ),
                  },
                  {
                    value: "instagram",
                    label: (
                      <>
                        <InstagramBrand size={16} />{translateText(" Instagram")}</>
                    ),
                  },
                  {
                    value: "messenger",
                    label: (
                      <>
                        <MessengerBrand size={16} />{translateText(" Messenger")}</>
                    ),
                  },
                  {
                    value: "email",
                    label: (
                      <>
                        <Mail size={15} />{translateText(" Email")}</>
                    ),
                  },
                ]}
              />
              <button
                className="af-button-primary"
                onClick={() => {
                  if (messageText.trim()) {
                    void queueFollowUpMessage(selectedLead, selectedChannel).then(sent => { if (sent) setMessageText(''); });
                  } else tell("Write a message before sending.");
                }}
              >
                <Send size={14} />{translateText(" Check consent & queue")}</button>
              <small>{translateText("Delivery requires a connected channel and verified consent.")}</small>
            </div>
            <div className="af-lead-activity">
              <h3>{translateText("Recent CRM activity")}</h3>
              {localizeNode(selectedLead.activities.slice(0, 5).map((activity) => (
                <div key={activity.id}>
                  <i />
                  <span>
                    <b>{localizeNode(activity.title)}</b>
                    <small>
                      {localizeNode(activity.detail)} · {localizeNode(activity.at)}
                    </small>
                  </span>
                </div>
              )))}
            </div>
            <button
              className="af-button-secondary af-open-crm"
              onClick={() =>
                navigate(
                  selectedLead.id.startsWith('conv-')
                    ? '/dashboard/crm'
                    : `/dashboard/crm?leadId=${encodeURIComponent(selectedLead.id)}`,
                )
              }
            >{translateText("Open canonical record ")}<ArrowRight size={14} />
            </button>
          </aside>
        </div>
      )}
      {localizeNode(modal && (
        <Modal
          title={
            translateText(modal === "create-assistant"
              ? "Create AI Assistant"
              : modal === "edit-assistant"
                ? "Edit AI Assistant"
                : modal === "test"
                  ? "Test AI Assistant"
                  : modal === "new-sequence"
                    ? "Build Follow-Up Sequence"
                    : modal === "new-workflow"
                      ? "Create Workflow"
                      : modal === "edit-workflow"
                        ? "Edit Workflow"
                        : modal === "knowledge-source"
                          ? "Add Knowledge Source"
                          : modal === "template"
                            ? editingTemplateId
                              ? "Edit Prompt Template"
                              : "Create Prompt Template"
                            : modal === "channel"
                              ? `${channels.find((channel) => channel.id === selectedChannel)?.name ?? "Channel"} settings`
                              : "Assistant settings")
          }
          subtitle={
            modal === "test"
              ? translateText("Test real-time grounded responses using your connected knowledge base.")
              : modal === "knowledge-source"
                ? translateText("Upload verified business documents or paste guidelines for your assistant.")
                : modal === "create-assistant" || modal === "edit-assistant"
                  ? translateText("Configure persona identity, operational rules, and conversion goals.")
                  : modal === "new-sequence" || modal === "new-workflow" || modal === "edit-workflow"
                    ? translateText("Automate lifecycle transitions and scheduled outreach.")
                    : modal === "template"
                      ? translateText("Build consistent, consent-checked messaging templates.")
                      : translateText("Manage channel connections and messaging consent policies.")
          }
          width={modal === "test" ? "min(680px, 95vw)" : undefined}
          close={() => setModal("")}
        >
          {localizeNode((modal === "create-assistant" || modal === "edit-assistant") && (
            <div className="af-modal-form">
              {localizeNode(modal === "create-assistant" && (
                <div className="af-wizard-progress">
                  <span className={assistantStep >= 1 ? "active" : ""}>{translateText("1 · Profile")}</span>
                  <i />
                  <span className={assistantStep >= 2 ? "active" : ""}>{translateText("2 · Configure")}</span>
                </div>
              ))}
              {localizeNode(modal === "edit-assistant" || assistantStep === 1 ? (
                <>
                  <label>{translateText("Assistant name")}<input
                      value={newAssistantName}
                      onChange={(event) =>
                        setNewAssistantName(event.target.value)
                      }
                      placeholder={translateText("e.g. Upklick Fitness Coach")}
                    />
                  </label>
                  <label>{translateText("Role / persona")}<input
                      value={assistantRole}
                      onChange={(event) => setAssistantRole(event.target.value)}
                      placeholder={translateText("e.g. Friendly fitness coach")}
                    />
                  </label>
                  {modal === "edit-assistant" && (
                    <>
                      <label>{translateText("Reply style")}<MenuSelect
                          value={assistantTone}
                          onChange={setAssistantTone}
                          options={[
                            { value: "Friendly", label: "Friendly" },
                            { value: "Serious", label: "Serious" },
                            { value: "Funny", label: "Funny" },
                            { value: "Friendly & Professional", label: "Friendly & Professional" },
                          ]}
                        />
                      </label>
                      <label>{translateText("Emojis")}<MenuSelect
                          value={assistantUseEmojis ? "on" : "off"}
                          onChange={(val) => setAssistantUseEmojis(val !== "off")}
                          options={[
                            { value: "on", label: "Emojis On" },
                            { value: "off", label: "No Emojis" },
                          ]}
                        />
                      </label>
                    </>
                  )}
                </>
              ) : (
                <>
                  <label>{translateText("Language")}<MenuSelect
                      value={assistantLanguage}
                      onChange={setAssistantLanguage}
                      options={[...new Set([
                        "Auto-detect contact language",
                        "Dutch",
                        "English",
                        "Arabic",
                        "German",
                        assistantLanguage,
                      ])].filter(Boolean).map((item) => ({ value: item, label: translateText(item) }))}
                    />
                  </label>
                  <label>{translateText("Primary goal")}<MenuSelect
                      value={assistantGoal}
                      onChange={setAssistantGoal}
                      options={[
                        "Appointments",
                        "Lead qualification",
                        "Product support",
                        "Customer retention",
                      ].map((item) => ({ value: item, label: item }))}
                    />
                  </label>
                  <label>{translateText("Reply style")}<MenuSelect
                      value={assistantTone}
                      onChange={setAssistantTone}
                      options={[
                        { value: "Friendly", label: "Friendly" },
                        { value: "Serious", label: "Serious" },
                        { value: "Funny", label: "Funny" },
                        { value: "Friendly & Professional", label: "Friendly & Professional" },
                      ]}
                    />
                  </label>
                  <label>{translateText("Emojis")}<MenuSelect
                      value={assistantUseEmojis ? "on" : "off"}
                      onChange={(val) => setAssistantUseEmojis(val !== "off")}
                      options={[
                        { value: "on", label: "Emojis On" },
                        { value: "off", label: "No Emojis" },
                      ]}
                    />
                  </label>
                  <div className="af-safety-note">
                    <ShieldCheck size={16} />
                    <span>{translateText("The assistant uses your ")}{localizeNode(knowledgeItems.length)}{translateText(" configured knowledge sources and respects each lead's messaging consent.")}</span>
                  </div>
                </>
              ))}
              <div className="af-modal-actions">
                {localizeNode(modal === "create-assistant" && assistantStep === 2 && (
                  <button
                    className="af-button-secondary"
                    onClick={() => setAssistantStep(1)}
                  >{translateText("Back")}</button>
                ))}
                {localizeNode(modal === "create-assistant" && assistantStep === 1 ? (
                  <button
                    className="af-button-primary"
                    disabled={!newAssistantName.trim() || !assistantRole.trim()}
                    onClick={() => setAssistantStep(2)}
                  >{translateText("Continue ")}<ArrowRight size={14} />
                  </button>
                ) : (
                  <button
                    className="af-button-primary"
                    onClick={saveAssistant}
                    disabled={!newAssistantName.trim() || !assistantRole.trim() || agentConfig.loading || agentConfig.saving || Boolean(agentConfig.error) || api.loading || api.saving || Boolean(api.error)}
                  >
                    {localizeNode(modal === "edit-assistant"
                      ? "Save changes"
                      : "Create active assistant")}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {modal === "test" && <React.Suspense fallback={<AutomationLoading label={translateText("Loading…")} />}><GosPlayground /></React.Suspense>}
          {localizeNode((modal === "new-sequence" ||
            modal === "new-workflow" ||
            modal === "edit-workflow") && (
            <div className="af-modal-form">
              {localizeNode(modal === "new-workflow" && (
                <div className="af-wizard-progress">
                  <span className={workflowWizardStep >= 1 ? "active" : ""}>{translateText("1 · Trigger")}</span>
                  <i />
                  <span className={workflowWizardStep >= 2 ? "active" : ""}>{translateText("2 · Actions")}</span>
                </div>
              ))}
              {localizeNode((modal !== "new-workflow" || workflowWizardStep === 1) && (
                <WorkflowTriggerFields name={newWorkflowName} from={workflowFrom} to={workflowTo} sequence={modal === "new-sequence"}
                  onName={setNewWorkflowName} onFrom={setWorkflowFrom} onTo={setWorkflowTo}/>
              ))}
              {localizeNode((modal === "edit-workflow" || (modal === "new-workflow" && workflowWizardStep === 2)) && (
                <WorkflowActionField value={workflowAction} onChange={setWorkflowAction}/>
              ))}
              <WorkflowMessageField value={workflowMessage} onChange={setWorkflowMessage} generate={() => void generateDraft('workflow')} generating={generating}
                disabled={agentConfig.loading || Boolean(agentConfig.error) || !['email', 'whatsapp'].includes((modal === 'new-sequence' ? sequenceSteps[0]?.action : workflowAction)?.toLowerCase())}/>
              {localizeNode((modal === "new-sequence" || modal === "edit-workflow") && (
                <WorkflowTimeline sequenceSteps={sequenceSteps} setSequenceSteps={setSequenceSteps}/>
              ))}
              {localizeNode((modal !== "new-workflow" || workflowWizardStep === 2) && (
                <>
                  <label className="af-check-row">
                    <input
                      type="checkbox"
                      checked={workflowActive}
                      onChange={(event) =>
                        setWorkflowActive(event.target.checked)
                      }
                    />{localizeNode(" ")}{translateText("Activate immediately")}</label>
                  <div className="af-safety-note">
                    <ShieldCheck size={16} />
                    <span>{translateText("Messaging actions check channel consent and connection status before they run.")}</span>
                  </div>
                </>
              ))}
              {localizeNode(modal === "new-workflow" && workflowWizardStep === 1 ? (
                <div className="af-modal-actions">
                  <button
                    className="af-button-primary"
                    disabled={!newWorkflowName.trim()}
                    onClick={() => setWorkflowWizardStep(2)}
                  >{translateText("Configure action ")}<ArrowRight size={14} />
                  </button>
                </div>
              ) : (
                <div className="af-modal-actions">
                  {localizeNode(modal === "new-workflow" && (
                    <button
                      className="af-button-secondary"
                      onClick={() => setWorkflowWizardStep(1)}
                    >{translateText("Back")}</button>
                  ))}
                  <button
                    className="af-button-primary"
                    disabled={!newWorkflowName.trim()}
                    onClick={addWorkflow}
                  >
                    {localizeNode(modal === "edit-workflow"
                      ? "Save changes"
                      : modal === "new-sequence"
                        ? "Save sequence"
                        : "Create workflow")}
                  </button>
                </div>
              ))}
            </div>
          ))}
          {localizeNode(modal === "knowledge-source" && (
            <div className="af-modal-form">
              <label>{translateText("Source type")}<MenuSelect
                  value={knowledgeType}
                  onChange={(value) => {
                    setKnowledgeType(value as "url" | "file" | "text" | "instructions");
                    setKnowledgeFile(null);
                    setKnowledgeValue("");
                    setKnowledgeFileName("");
                  }}
                  options={[
                    {
                      value: "instructions",
                      label: (
                        <>
                          <Link2 size={14} />{translateText(" Instructions")}</>
                      ),
                    },
                    {
                      value: "file",
                      label: (
                        <>
                          <FileText size={14} />{translateText(" File upload")}</>
                      ),
                    },
                    {
                      value: "text",
                      label: (
                        <>
                          <ScanText size={14} />{translateText(" Text snippet")}</>
                      ),
                    },
                  ]}
                />
              </label>
              <label>{translateText("Source name")}<input
                  value={knowledgeName}
                  onChange={(event) => setKnowledgeName(event.target.value)}
                  placeholder={translateText("e.g. Pricing and membership")}
                />
              </label>
              {localizeNode(knowledgeType === "url" && (
                <label>{translateText("Website URL")}<input
                    type="url"
                    value={knowledgeValue}
                    onChange={(event) => setKnowledgeValue(event.target.value)}
                    placeholder={translateText("https://example.com/services")}
                  />
                </label>
              ))}
              {localizeNode((knowledgeType === "text" || knowledgeType === "instructions") && (
                <label>{translateText("Text snippet")}<textarea
                    value={knowledgeValue}
                    onChange={(event) => setKnowledgeValue(event.target.value)}
                    placeholder={translateText("Paste verified business information for the assistant...")}
                  />
                </label>
              ))}
              {localizeNode(knowledgeType === "file" && (
                <label>{translateText("Choose document")}<input
                    type="file"
                    accept=".pdf,.txt,.md,.csv"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      setKnowledgeFile(file ?? null);
                      if (file) {
                        setKnowledgeFileName(
                          `${file.name} · ${Math.ceil(file.size / 1024)} KB`,
                        );
                        if (!knowledgeName)
                          setKnowledgeName(file.name.replace(/\.[^.]+$/, ""));
                      }
                    }}
                  />
                </label>
              ))}
              <div className="af-safety-note">
                <ShieldCheck size={16} />
                <span>{translateText("Only verified business content should be added. TXT, MD, CSV and PDF files are uploaded securely and indexed in the background.")}</span>
              </div>
              <button
                className="af-button-primary"
                disabled={uploading || api.loading || Boolean(api.error)}
                onClick={saveKnowledgeSource}
              >
                <Plus size={14} />{uploading ? translateText("Uploading…") : translateText(" Add to Knowledge Base")}</button>
            </div>
          ))}
          {localizeNode(modal === "template" && (
            <div className="af-modal-form">
              <label>{translateText("Template title")}<input
                  value={templateTitle}
                  onChange={(event) => setTemplateTitle(event.target.value)}
                  placeholder={translateText("e.g. Friendly appointment follow-up")}
                />
              </label>
              <label>{translateText("Category")}<MenuSelect
                  value={templateCategory}
                  onChange={setTemplateCategory}
                  options={[
                    "Follow-up",
                    "Lead qualification",
                    "Booking",
                    "Product support",
                    "Objection handling",
                  ].map((value) => ({ value, label: value }))}
                />
              </label>
              <label>{translateText("Prompt instructions")}<textarea
                  value={templatePrompt}
                  onChange={(event) => setTemplatePrompt(event.target.value)}
                  placeholder={translateText("Describe the assistant's response goal, tone, and boundaries...")}
                />
              </label>
              <label>{translateText("Variable tags")}<input
                  value={templateVariables}
                  onChange={(event) => setTemplateVariables(event.target.value)}
                  placeholder={translateText("{customer_name}, {appointment_time}")}
                />
              </label>
              <div className="af-modal-copy">{translateText("Use variable tags such as ")}<code>{"{customer_name}"}</code>{translateText(" in your prompt. Consent is checked when a message is sent.")}</div>
              <button
                type="button"
                className="af-button-primary"
                disabled={savingTemplate || followUpReadOnly}
                onClick={() => void saveTemplate()}
              >
                <Save size={14} />{localizeNode(" ")}
                {localizeNode(savingTemplate
                  ? "Saving..."
                  : editingTemplateId
                    ? "Save template changes"
                    : "Create prompt template")}
              </button>
            </div>
          ))}
          {localizeNode(modal === "channel" && (
            <div className="af-modal-form">
              <p className="af-modal-copy">{channelAccount?.external_id
                ? formatDisplayMessage('Linked account: {{0}}. Pausing keeps this account connected.', channelAccount.name || channelAccount.external_id)
                : translateText(apiChannelId(selectedChannel) === 'webchat'
                  ? 'Web chat is part of this workspace. Turn replies on when you want the assistant to answer on your site.'
                  : metaTarget(selectedChannel)
                    ? 'This channel is not linked to a Meta account. Connect it before replies can be sent or received.'
                    : 'Facebook messages use a linked Messenger page.')}</p>
              {channelAccountState === 'loading' && <p className="af-modal-copy">{translateText('Checking the live account…')}</p>}
              {channelAccountError && <p className="af-channel-error" role="alert">{channelAccountError}</p>}
              {(apiChannelId(selectedChannel) === 'webchat' || channelAccount?.external_id) && (
                <label>{translateText("Reply status")}<MenuSelect
                    value={channelsOn[selectedChannel] ? "Listening" : "Paused"}
                    onChange={(value) => void setReplyStatus(value === "Listening")}
                    options={["Listening", "Paused"].map((item) => ({
                      value: item,
                      label: item,
                    }))}
                  />
                </label>
              )}
              {metaTarget(selectedChannel) && !channelAccount?.external_id && channelAccountState === 'ready' && (
                <button type="button" className="af-button-primary" disabled={channelBusy} onClick={() => void connectLiveChannel(metaTarget(selectedChannel)!)}>
                  {channelBusy ? translateText('Opening Meta…') : translateText('Connect with Meta')}
                </button>
              )}
              {/* Facebook channel connection button disabled:
              {selectedChannel === 'facebook' && (
                <button type="button" className="af-button-secondary" disabled={channelBusy} onClick={() => void connectLiveChannel('messenger')}>
                  {translateText('Connect Messenger')}
                </button>
              )}
              */}
              {metaPages && (
                <div className="af-modal-copy">
                  <p>{translateText(metaPages.channel === 'instagram' ? 'Choose an Instagram account' : 'Choose a page')}</p>
                  {metaPages.pages.length === 0 && <p>{translateText('No pages were returned. Allow the page in the Meta window, then try again.')}</p>}
                  {metaPages.pages.map(page => (
                    <button key={page.id} type="button" className="af-button-secondary" disabled={channelBusy} onClick={() => void pickMetaPage(page)}>
                      {metaPages.channel === 'instagram' ? `@${page.instagram?.username} · ${page.name}` : page.name}
                    </button>
                  ))}
                </div>
              )}
              <label>{translateText("Consent policy")}<MenuSelect
                  value={channelPolicy}
                  onChange={setChannelPolicy}
                  options={[
                    "Require explicit opt-in",
                    "Transactional only",
                    "Disabled",
                  ].map((item) => ({ value: item, label: item }))}
                />
              </label>
              <p className="af-modal-copy">{translateText('Require explicit opt-in blocks a send until the contact has consent. Transactional only allows it. Disabled blocks this channel.')}</p>
              <button
                className="af-button-primary"
                disabled={channelBusy}
                onClick={() => {
                  setChannelPolicies(current => ({ ...current, [selectedChannel]: channelPolicy }));
                  setModal("");
                  tell("Channel preferences saved.");
                }}
              >{translateText("Save channel settings")}</button>
            </div>
          ))}
        </Modal>
      ))}{localizeNode(" ")}
    </main>
  );
};

export default AIFollowUp;
