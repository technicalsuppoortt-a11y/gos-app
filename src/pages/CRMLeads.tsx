import { useCurrency } from '../context/CurrencyContext';
import { readPendingScreeningLeads } from './booking/pendingLeadSync';
import { readAppointments as readBookingAppointments } from './booking/model';
import { store } from '../store';
import { addLead } from '../store/slices/crmSlice';
import { makeLead, mergeCRMLeads, leadSourceDetail } from './crm/model';
import { isActiveWorkspaceLead, isQualifiedWorkspaceLead } from '../backend/workspaceCounts';
import { cloudStorage, useResourceServerReady } from '../backend/workspace';
import { backendError } from '../backend/firebase';
import { selectUnifiedCRMLeads } from '../store/crmSelectors';
import { CRMActionBoundary } from './crm/CRMActions';
import { useCRMActions } from './crm/useCRMActions';
import { useWorkspaceAccess } from './settings/useModuleAccess';
import { useKeepAliveTabActive } from '../components/layout/UserKeepAliveOutlet';
import { formatDisplayMessage, useUILanguage, localizeNode, translateText, uiDirection } from '../i18n/display';
import { showToast } from '../utils/toast';
import { lazy, memo, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import type { BulkMessageContact } from './campaigns/Campaigns';
import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { useSelector } from "react-redux";
import {
  Activity,
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  BarChart3,
  BookOpen,
  Clock3,
  Contact,
  Copy,
  Download,
  LayoutGrid,
  List,
  Lightbulb,
  ListChecks,
  Mail,
  Phone,
  Plus,
  Search,
  Send,
  Settings2,
  ListFilter,
  Upload,
  Users,
  Workflow,
  X,
} from "lucide-react";
import { dispatchGosCRM, bulkGosCRM, useGosCRM, exportGosCRM } from '../backend/gosCRM';
import type { RootState } from "../store";
import {
  deleteLeads,
  moveLead,
  reconcileLeads,
  updateLead,
} from "../store/slices/crmSlice";
import {
  activityTime,
  displayStage,
  owners,
} from "./crm/model";
import {
  CRMAvatar,
  FacebookMark,
  SourceBadge, TagBadge,
  LeadCard,
  OptionsMenu,
  CustomSelect,
  CustomDatePicker,
  compactActivity,
  resolveLeadContactIdentity,
} from "./crm/CRMPrimitives";
export { CRMAvatar, SourceBadge } from "./crm/CRMPrimitives";
import {
  localDateKey,
  taskStatus,
  matchesTask,
  followUpStatus,
} from "./crm/taskModel";
import { useSupportRouting } from "../backend/supportRouting";
import "./crm-leads.css";
import "./crm/crm-workspace.css";
import "./crm/crm-pipeline.css";

const tabs = [
  { path: "pipeline", label: "Pipeline", icon: LayoutGrid },
  { path: "activities", label: "Activities", icon: Lightbulb },
  { path: "tasks", label: "Tasks", icon: ListChecks },
  { path: "overview", label: "Overview", icon: BarChart3 },
  { path: "templates", label: "Templates / Pipeline Presets", icon: BookOpen },
];

const sourceGroup = (source: string) => ({ Website: 'Websites', Form: 'Forms', Service: 'Services', Services: 'Services', Checkout: 'Services', Manual: 'General' } as Record<string, string>)[source] || source || 'General';
const BulkCampaignWizard = lazy(() => import('./campaigns/Campaigns').then(module => ({ default: module.CampaignWizard })));
const CRMPipelineTemplatesTab = lazy(() => import('./crm/CRMPipelineTemplatesTab').then(module => ({ default: module.CRMPipelineTemplatesTab })));
const LeadQuickView = lazy(() => import('./crm/LeadQuickView').then(module => ({ default: module.LeadQuickView })));
const APIQADialog = lazy(() => import('./crm/APIQADialog').then(module => ({ default: module.APIQADialog })));
const AddLeadDialog = lazy(() => import('./crm/CRMDialogs').then(module => ({ default: module.AddLeadDialog })));
const Dialog = lazy(() => import('./crm/CRMDialogs').then(module => ({ default: module.Dialog })));
const ImportDialog = lazy(() => import('./crm/CRMDialogs').then(module => ({ default: module.ImportDialog })));
const SettingsDialog = lazy(() => import('./crm/CRMDialogs').then(module => ({ default: module.SettingsDialog })));

type ContactRowProps = {
  lead: import('../store/slices/crmSlice').CanonicalLead;
  stageMeta: { id: string; label: string; color: string };
  base: string;
  selected: boolean;
  showCompanyColumn: boolean;
  dateLocale: string;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
};

const ContactTableRow = memo(function ContactTableRow({
  lead,
  stageMeta,
  base,
  selected,
  showCompanyColumn,
  dateLocale,
  onOpen,
  onToggle,
}: ContactRowProps) {
  const [copied, setCopied] = useState(false);
  const identity = resolveLeadContactIdentity(lead);
  const sourceDetail = leadSourceDetail(lead);
  const companyText = lead.company && lead.company.trim() && lead.company.trim() !== '—' ? lead.company.trim() : '';

  const isRtl = uiDirection() === "rtl";
  const RowOpenArrow = isRtl ? ArrowLeft : ArrowRight;

  const handleCopyEmail = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!identity.realEmail) return;
    void navigator.clipboard?.writeText(identity.realEmail).then(() => {
      setCopied(true);
      showToast.success(translateText("Email copied"));
      window.setTimeout(() => setCopied(false), 1600);
    }).catch(() => undefined);
  };

  return (
    <tr onClick={() => onOpen(lead.id)} className={selected ? "is-selected" : ""}>
      <td className="text-center crm-checkbox-col" onClick={(e) => e.stopPropagation()}>
        <input
          type="checkbox"
          aria-label={formatDisplayMessage('Select {{0}}', lead.name)}
          checked={selected}
          onChange={() => onToggle(lead.id)}
        />
      </td>
      <td className="text-start crm-name-col">
        <Link
          to={`${base}/opportunities/${encodeURIComponent(lead.id)}`}
          onClick={e => { e.preventDefault(); onOpen(lead.id); }}
          className="crm-table-person"
        >
          <CRMAvatar lead={lead} />
          <span className="min-w-0 flex flex-col">
            <b title={lead.name} className="crm-table-person-name">{lead.name || translateText("Unnamed contact")}</b>
            {!showCompanyColumn && companyText && (
              <small className="crm-table-person-company" title={companyText}>{companyText}</small>
            )}
          </span>
        </Link>
      </td>
      <td className="text-start crm-contact-info-cell">
        {identity.realEmail ? (
          <div className="crm-contact-email-row">
            <span className="crm-contact-primary" title={identity.realEmail}>
              <Mail size={12} className="crm-contact-line-icon" aria-hidden="true" />
              <span className="crm-contact-email-text truncate" dir="ltr">
                {identity.realEmail}
              </span>
            </span>
            <button
              type="button"
              className={`crm-copy-email-btn${copied ? ' is-copied' : ''}`}
              onClick={handleCopyEmail}
              title={translateText("Copy email")}
              aria-label={translateText("Copy email")}
            >
              {copied ? <Check size={12} /> : <Copy size={12} />}
            </button>
          </div>
        ) : identity.isFacebook ? (
          <span className="crm-contact-primary is-facebook" title={identity.facebookHandle}>
            <span className="crm-contact-fb-badge"><FacebookMark size={10} /></span>
            <span className="crm-contact-email-text truncate" dir="ltr">{identity.facebookHandle}</span>
          </span>
        ) : (
          <span className="crm-contact-primary is-muted is-empty">
            <Mail size={11} className="crm-contact-line-icon is-empty" aria-hidden="true" />
            <span>{translateText("No email added")}</span>
          </span>
        )}
        <small className={`crm-contact-secondary${!lead.phone && !(identity.isFacebook && identity.realEmail) ? ' is-empty' : ''}`}>
          {lead.phone ? (
            <>
              <Phone size={11} className="crm-contact-line-icon" aria-hidden="true" />
              <span className="tabular-nums truncate" dir="ltr">{lead.phone}</span>
            </>
          ) : identity.isFacebook && identity.realEmail ? (
            <span className="crm-contact-fb-sub" title={identity.facebookHandle}>
              <FacebookMark size={10} />
              <span dir="ltr">{identity.facebookHandle}</span>
            </span>
          ) : (
            <>
              <Phone size={10} className="crm-contact-line-icon is-empty" aria-hidden="true" />
              <span>{translateText("No phone added")}</span>
            </>
          )}
        </small>
      </td>
      {showCompanyColumn && (
        <td className="text-start crm-company-cell" title={companyText || undefined}>{companyText || "—"}</td>
      )}
      <td className="text-center crm-source-cell">
        <SourceBadge source={lead.source} />{localizeNode((lead.tags || []).filter(t => /^(course|digital product|service)$/i.test(t)).map(t => <TagBadge key={t} tag={t} />))}
        {sourceDetail ? <small className="crm-source-detail" title={sourceDetail}><bdi>{sourceDetail}</bdi></small> : null}
      </td>
      <td className="text-center crm-stage-col">
        <span
          className="crm-stage-pill"
          style={{
            color: stageMeta.color,
            backgroundColor: `${stageMeta.color}16`,
            borderColor: `${stageMeta.color}36`,
          }}
        >
          <span className="crm-stage-pill-dot" style={{ backgroundColor: stageMeta.color }} aria-hidden="true" />
          {localizeNode(stageMeta.label)}
        </span>
      </td>
      <td className="text-start crm-owner-cell">
        <span className="crm-owner-pill" title={lead.owner}>{localizeNode(lead.owner)}</span>
      </td>
      <td className="text-center crm-date-cell tabular-nums" title={lead.lastActivity || undefined}>
        {localizeNode(compactActivity(lead.lastActivity))}
      </td>
      <td className="text-center crm-date-cell tabular-nums">
        {lead.createdAt
          ? new Date(lead.createdAt).toLocaleDateString(dateLocale, { month: 'short', day: 'numeric', year: 'numeric' })
          : translateText("Not recorded")}
      </td>
      <td className="text-center crm-actions-col">
        <button
          type="button"
          className="crm-row-open-btn"
          title={formatDisplayMessage('Open {{0}}', lead.name)}
          aria-label={formatDisplayMessage('Open {{0}}', lead.name)}
          onClick={(e) => {
            e.stopPropagation();
            onOpen(lead.id);
          }}
        >
          <RowOpenArrow size={14} />
        </button>
      </td>
    </tr>
  );
});

const INITIAL_COLUMN_BATCH = 30;
const COLUMN_BATCH_STEP = 30;

type KanbanColumnProps = {
  stage: import('./crm/model').Pipeline['stages'][number];
  cards: import('../store/slices/crmSlice').CanonicalLead[];
  stageTotal: string;
  pipeline: import('./crm/model').Pipeline;
  base: string;
  isOver: boolean;
  draggedCardId: string | null;
  isViewer: boolean;
  isInitialLoading: boolean;
  getDraggedId: () => string | null;
  onDragOverStage: (stageId: import('../types/business').LeadStage) => void;
  onDragLeaveStage: () => void;
  onDropStage: (stageId: import('../types/business').LeadStage, stageLabel: string, droppedId: string) => void;
  onOpenSettings: () => void;
  onAddLead: (stageId: import('../types/business').LeadStage) => void;
  onOpenLead: (id: string) => void;
  onDragStartLead: (id: string, stageId: import('../types/business').LeadStage) => void;
  onDragEndLead: () => void;
  onMoveLead: (id: string, stage: import('../types/business').LeadStage) => void;
};

const KanbanColumn = memo(function KanbanColumn({
  stage,
  cards,
  stageTotal,
  pipeline,
  base,
  isOver,
  draggedCardId,
  isViewer,
  isInitialLoading,
  getDraggedId,
  onDragOverStage,
  onDragLeaveStage,
  onDropStage,
  onOpenSettings,
  onAddLead,
  onOpenLead,
  onDragStartLead,
  onDragEndLead,
  onMoveLead,
}: KanbanColumnProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const [visibleCount, setVisibleCount] = useState(INITIAL_COLUMN_BATCH);
  const effectiveVisibleCount = cards.length <= INITIAL_COLUMN_BATCH ? INITIAL_COLUMN_BATCH : visibleCount;
  const shownCards = useMemo(
    () => (cards.length > effectiveVisibleCount ? cards.slice(0, effectiveVisibleCount) : cards),
    [cards, effectiveVisibleCount],
  );
  const remainingCount = cards.length - shownCards.length;

  useEffect(() => {
    if (remainingCount <= 0) return;
    const root = scrollRef.current;
    const sentinel = loadMoreRef.current;
    if (!root || !sentinel || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => Math.min(cards.length, prev + COLUMN_BATCH_STEP));
        }
      },
      { root, rootMargin: '200px 0px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [remainingCount, cards.length]);

  const handleCardDragStart = useCallback(
    (id: string) => onDragStartLead(id, stage.id),
    [onDragStartLead, stage.id],
  );
  const stageActions = useMemo(
    () => (isViewer
      ? []
      : [
          { label: "Edit stage settings", onSelect: onOpenSettings },
          { label: "Add lead to stage", onSelect: () => onAddLead(stage.id) },
        ]),
    [isViewer, onOpenSettings, onAddLead, stage.id],
  );
  return (
    <section
      className={`crm-kanban-column ${isOver ? "crm-drop-active" : ""}`}
      aria-label={formatDisplayMessage('{{0}} stage', stage.label)}
      onDragOver={(e) => {
        if (isViewer) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        onDragOverStage(stage.id);
      }}
      onDragLeave={(e) => {
        if (isViewer) return;
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          onDragLeaveStage();
        }
      }}
      onDrop={(e) => {
        if (isViewer) return;
        e.preventDefault();
        const id = e.dataTransfer.getData("text/plain") || draggedCardId || getDraggedId() || "";
        onDropStage(stage.id, stage.label, id);
      }}
    >
      <div className="crm-stage-head">
        <div>
          <i style={{ background: stage.color }} />
          <b>{stage.label}</b>
          <span className="tabular-nums">{localizeNode(cards.length)}</span>
          {!isViewer && (
            <OptionsMenu
              label={`Options for ${stage.label} stage`}
              actions={stageActions}
            />
          )}
        </div>
        <small>
          <span dir="ltr" className="tabular-nums">{stageTotal}</span>
        </small>
        {!isViewer && (
          <button
            className="crm-stage-add"
            aria-label={formatDisplayMessage('Add lead to {{0}}', stage.label)}
            onClick={() => onAddLead(stage.id)}
          >
            <Plus size={12} />{translateText("Add Lead")}</button>
        )}
      </div>
      <div ref={scrollRef} className="min-h-0 overflow-y-auto crm-stage-cards">
        {isInitialLoading ? (
          <div className="crm-stage-skeleton-list" aria-hidden="true">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="crm-skeleton-card">
                <div className="crm-skeleton-row">
                  <span className="crm-skel crm-skel-avatar" />
                  <div className="crm-skeleton-lines">
                    <span className="crm-skel crm-skel-title" />
                    <span className="crm-skel crm-skel-sub" />
                  </div>
                </div>
                <span className="crm-skel crm-skel-pill" />
              </div>
            ))}
          </div>
        ) : (
          <>
            {shownCards.map((lead) => (
              <LeadCard
                key={lead.id}
                lead={lead}
                pipeline={pipeline}
                base={base}
                onOpen={onOpenLead}
                dragging={draggedCardId === lead.id}
                readOnly={isViewer}
                onDragStart={handleCardDragStart}
                onDragEnd={onDragEndLead}
                onMove={onMoveLead}
              />
            ))}
            {remainingCount > 0 && (
              <>
                <div ref={loadMoreRef} className="crm-stage-sentinel" aria-hidden="true" />
                <button
                  type="button"
                  className="crm-stage-load-more"
                  onClick={() => setVisibleCount((prev) => Math.min(cards.length, prev + COLUMN_BATCH_STEP))}
                >
                  +{remainingCount.toLocaleString()} {translateText("Show more")}
                </button>
              </>
            )}
            {localizeNode(cards.length === 0 && (
              <div className="crm-empty-stage">
                <Users size={20} />
                <span>{translateText("No leads yet")}</span>
                <small>{translateText("Drop a lead or add one above")}</small>
              </div>
            ))}
          </>
        )}
      </div>
    </section>
  );
});

export function CRMLeads({ notify, isContactsPage }: { notify: (message: string) => void; isContactsPage?: boolean }) {
  const isTabActive = useKeepAliveTabActive();
  const reducedMotion = useReducedMotion();
  const uiLang = useUILanguage();
  const dateLocale = uiLang.startsWith('ar')
    ? 'ar-EG-u-nu-latn'
    : uiLang.startsWith('nl')
      ? 'nl-NL'
      : uiLang.startsWith('de')
        ? 'de-DE'
        : 'en-US';
  const api = useGosCRM();
  const leadsServerReady = useResourceServerReady('leads');
  const { formatPrice, convertAmount, currency: activeCurrency } = useCurrency();
  const stageMoney = useCallback(
    (list: { value?: number; currency?: string }[]) =>
      formatPrice(
        list.reduce((sum, item) => sum + convertAmount(item.value || 0, item.currency || activeCurrency, activeCurrency), 0),
        activeCurrency,
      ),
    [formatPrice, convertAmount, activeCurrency],
  );
  const actions = useCRMActions();
  const { members: supportWorkspaceMembers, manualAssign } = useSupportRouting();
  const dispatch = useCallback((action: Parameters<typeof dispatchGosCRM>[0]) => actions.run(() => dispatchGosCRM(action)), [actions]);
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const { isViewer } = useWorkspaceAccess();
  const isContactsOnly = Boolean(isContactsPage || /^\/(?:dashboard\/)?contacts(?:\/|$)/.test(location.pathname));
  const { pipelines: storedPipelines } = useSelector((s: RootState) => s.crm);
  const rawLeads = useSelector(selectUnifiedCRMLeads);
  const [bookingSyncTick, setBookingSyncTick] = useState(0);
  useEffect(() => {
    if (!isTabActive) return;
    const onStorage = (event: StorageEvent) => {
      if (
        event.key &&
        event.key !== 'gos.booking.pending-leads.v1' &&
        event.key !== 'gos-crm-leads-v1' &&
        event.key !== 'gos.booking.appointments.v2'
      ) {
        return;
      }
      setBookingSyncTick(t => t + 1);
    };
    const onBooking = () => setBookingSyncTick(t => t + 1);
    window.addEventListener('storage', onStorage);
    window.addEventListener('gos-booking-change', onBooking);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('gos-booking-change', onBooking);
    };
  }, [isTabActive]);
  const leads = useMemo(() => {
    void bookingSyncTick;
    const entityLeads: any[] = (() => {
      try {
        const raw = cloudStorage.getItem('gos-crm-leads-v1');
        return raw ? (JSON.parse(raw) as any[]) : [];
      } catch {
        return [];
      }
    })();
    const pendingScreening = readPendingScreeningLeads();
    const pendingAppointments = readBookingAppointments()
      .filter(b => b && b.status === 'Pending' && (b.email || b.name))
      .map(b => makeLead({
        id: 'lead-booking-' + b.id,
        name: b.name || (b.email ? b.email.split('@')[0] : 'Booking Invitee'),
        email: (b.email || '').toLowerCase(),
        phone: b.whatsapp || '',
        source: 'Booking',
        interest: b.serviceName || 'Pending Appointment',
        stage: 'LEAD_CAPTURED',
        lifecycleStage: 'LEAD_CAPTURED',
        bookingId: b.id,
        bookingStatus: 'Pending Booking',
        qualificationStatus: 'Pending',
        tags: ['Booking', 'Pending Booking'],
        lastActivity: b.start || 'Just now',
      }));
    const localPending = [...pendingScreening, ...pendingAppointments];
    const baseLeads = entityLeads.length ? mergeCRMLeads(rawLeads, entityLeads) : rawLeads;
    if (!localPending.length) return baseLeads;
    return mergeCRMLeads(baseLeads, localPending);
  }, [rawLeads, bookingSyncTick]);
  useEffect(() => {
    const existingIds = new Set(store.getState().crm.leads.map(l => l.id));
    const adds = readPendingScreeningLeads().filter(item => item?.id && !existingIds.has(item.id));
    if (adds.length > 0) {
      store.dispatch(reconcileLeads({ adds }));
    }
  }, [bookingSyncTick]);
  const pipelines = useMemo(
    () =>
      storedPipelines
        .filter(p => !p.archived)
        .slice()
        .sort((a, b) => {
          if (a.id === 'main') return -1;
          if (b.id === 'main') return 1;
          const aTime = String((a as { createdAt?: string }).createdAt || '');
          const bTime = String((b as { createdAt?: string }).createdAt || '');
          if (aTime && bTime && aTime !== bTime) return aTime.localeCompare(bTime);
          return String(a.name || '').localeCompare(String(b.name || ''));
        }),
    [storedPipelines],
  );
  const pipeline = useMemo(
    () =>
      pipelines.find((p) => p.id === params.get("pipeline")) ??
      pipelines.find((p) => p.id === "main") ??
      pipelines[0],
    [pipelines, params],
  );
  const exportCSV = (rows: typeof leads) => actions.run(() => exportGosCRM(rows, pipeline.id));
  const tab = isContactsOnly
    ? "contacts"
    : (params.get("tab") ||
      (location.pathname.split("/").at(-1) === "crm"
        ? "pipeline"
        : location.pathname.split("/").at(-1)!) ||
      "pipeline");
  const base = location.pathname.startsWith("/dashboard")
    ? (isContactsOnly ? "/dashboard/contacts" : "/dashboard/crm")
    : (isContactsOnly ? "/contacts" : "/crm");
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!filtersOpen) return;
    const outside = (event: PointerEvent) => {
      if (!(event.target instanceof Element && event.target.closest('.crm-select-content')) && !filterRef.current?.contains(event.target as Node))
        setFiltersOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setFiltersOpen(false);
        filterRef.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [filtersOpen]);
  const [filters, setFilters] = useState({
    source: "",
    tag: "",
    owner: "",
    status: params.get("status") || "",
    stage: "",
  });
  const [sort, setSort] = useState("recent");
  const [listView, setListView] = useState(false);
  const [quickId, setQuickId] = useState<string | null>(null);
  const quickLead = leads.find(l => l.id === quickId);
  const [draggedMeta, setDraggedMeta] = useState<{ id: string; stageId: import('../types/business').LeadStage } | null>(null);
  const draggedLeadRef = useRef<{ id: string; stageId: import('../types/business').LeadStage } | null>(null);
  const [optimisticStages, setOptimisticStages] = useState<Record<string, import('../types/business').LeadStage>>({});
  const [moveError, setMoveError] = useState('');
  const moveSeqRef = useRef<Map<string, number>>(new Map());
  const activeLeadMapRef = useRef<Map<string, import('../store/slices/crmSlice').CanonicalLead>>(new Map());
  const [over, setOver] = useState<string | null>(null);
  const [dialog, setDialog] = useState<
    "add" | "settings" | "import" | "bulk" | "delete" | "template" | "qa" | "message" | null
  >(null);
  const [addStage, setAddStage] = useState(pipeline.stages[0].id);
  const [selected, setSelected] = useState<string[]>([]);
  const [messageContacts, setMessageContacts] = useState<BulkMessageContact[]>([]);
  const [messageBusy, setMessageBusy] = useState(false);
  const [bulkAction, setBulkAction] = useState("tag");
  const [bulkValue, setBulkValue] = useState("");
  const [contactPagination, setContactPagination] = useState({
    page: 1,
    scope: "",
  });
  const [rowsPerPage, setRowsPerPage] = useState(() => {
    if (typeof window === "undefined" || window.innerWidth < 1024) return 10;
    if (window.innerHeight < 760) return 6;
    if (window.innerHeight < 900) return 8;
    return 10;
  });
  const userPickedPageSizeRef = useRef(false);
  const contactsTableRef = useRef<HTMLDivElement>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);
  const [taskQuery, setTaskQuery] = useState("");
  const deferredTaskQuery = useDeferredValue(taskQuery);
  const contactScope = JSON.stringify([
    query,
    filters,
    sort,
    pipeline.id,
    rowsPerPage,
  ]);
  const contactPage =
    contactPagination.scope === contactScope ? contactPagination.page : 1;
  const setContactPage = (page: number) =>
    setContactPagination({ page, scope: contactScope });
  const [today, setToday] = useState(localDateKey);
  useEffect(() => {
    if (!isTabActive || isContactsOnly) return;
    const timer = window.setInterval(() => setToday(localDateKey()), 60000);
    return () => window.clearInterval(timer);
  }, [isTabActive, isContactsOnly]);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskLead, setTaskLead] = useState("");
  const [taskDue, setTaskDue] = useState("");
  const [taskFilter, setTaskFilter] = useState<
    "all" | "today" | "upcoming" | "overdue" | "completed"
  >("all");
  useEffect(() => {
    const id = params.get("leadId");
    if (id)
      navigate(`${base}/contacts/${encodeURIComponent(id)}`, { replace: true });
    if (params.get("action") === "new") {
      if (isViewer) {
        notify(translateText("Viewers have read-only access and cannot create contacts."));
      } else {
        setDialog("add");
      }
    }
  }, [params, base, navigate, isViewer, notify]);
  const effectiveLeads = useMemo(() => {
    const keys = Object.keys(optimisticStages);
    if (!keys.length) return leads;
    return leads.map((lead) => {
      const nextStage = optimisticStages[lead.id];
      return nextStage && (lead.stage !== nextStage || lead.lifecycleStage !== nextStage)
        ? { ...lead, stage: nextStage, lifecycleStage: nextStage }
        : lead;
    });
  }, [leads, optimisticStages]);
  const knownPipelineIds = useMemo(() => new Set(pipelines.map((p) => p.id)), [pipelines]);
  const pipelineLeads = useMemo(
    () =>
      isContactsOnly
        ? effectiveLeads
        : effectiveLeads.filter((l) => {
            const id = l.pipelineId ?? "main";
            // Leads without a valid pipeline (e.g. created by public bookings) belong to the first pipeline.
            return knownPipelineIds.has(id) ? id === pipeline.id : pipeline.id === pipelines[0]?.id;
          }),
    [effectiveLeads, isContactsOnly, knownPipelineIds, pipeline.id, pipelines],
  );
  const active = useMemo(() => pipelineLeads.filter((l) => isActiveWorkspaceLead(l)), [pipelineLeads]);
  useEffect(() => {
    const map = new Map<string, import('../store/slices/crmSlice').CanonicalLead>();
    for (const lead of active) map.set(lead.id, lead);
    activeLeadMapRef.current = map;
  }, [active]);
  const qualifiedCount = useMemo(
    () => active.filter((l) => isQualifiedWorkspaceLead(l)).length,
    [active],
  );
  const followUpCount = useMemo(
    () => active.filter((l) => Boolean(l.nextFollowUp || l.nextFollowUpAt)).length,
    [active],
  );
  const visible = useMemo(
    () =>
      pipelineLeads
        .filter((lead) => {
          const q = deferredQuery.trim().toLowerCase();
          return (
            (!q ||
              [
                lead.name || "",
                lead.email || "",
                lead.phone ?? "",
                lead.company || "",
                lead.bookingStatus || "",
                lead.source || "",
                leadSourceDetail(lead),
                ...(lead.tags || []),
              ].some((v) => (v || "").toLowerCase().includes(q))) &&
            (filters.status === "archived" ? lead.archived : isActiveWorkspaceLead(lead)) &&
            (!filters.source || sourceGroup(lead.source) === filters.source) &&
            (!filters.tag || (lead.tags || []).includes(filters.tag)) &&
            (!filters.owner || lead.owner === filters.owner) &&
            (!filters.stage || displayStage(lead, pipeline) === filters.stage) &&
            (filters.status !== "followup" || Boolean(lead.nextFollowUp || lead.nextFollowUpAt)) &&
            (filters.status !== "pending_booking" || lead.bookingStatus === "Pending Booking" || lead.bookingStatus === "Pending" || (lead.tags || []).some((t) => /pending.?booking/i.test(t))) &&
            (filters.status !== "qualified" || isQualifiedWorkspaceLead(lead))
          );
        })
        .sort((a, b) =>
          sort === "name"
            ? (a.name || "").localeCompare(b.name || "")
            : sort === "value"
              ? (b.value || 0) - (a.value || 0)
              : sort === "source"
                ? (a.source || "").localeCompare(b.source || "") || leadSourceDetail(a).localeCompare(leadSourceDetail(b))
                : activityTime(b.lastActivity || "") - activityTime(a.lastActivity || ""),
        ),
    [pipelineLeads, deferredQuery, filters, pipeline, sort],
  );
  const cardsByStage = useMemo(() => {
    const grouped = new Map<string, typeof visible>();
    for (const stage of pipeline.stages) grouped.set(stage.id, []);
    for (const lead of visible) {
      const stageId = displayStage(lead, pipeline);
      const bucket = grouped.get(stageId);
      if (bucket) bucket.push(lead);
    }
    return grouped;
  }, [pipeline, visible]);
  const stageTotals = useMemo(() => {
    const totals = new Map<string, string>();
    for (const stage of pipeline.stages) {
      const cards = cardsByStage.get(stage.id) ?? [];
      totals.set(stage.id, stageMoney(cards as { value?: number; currency?: string }[]));
    }
    return totals;
  }, [pipeline.stages, cardsByStage, stageMoney]);
  const contactPages = Math.max(1, Math.ceil(visible.length / rowsPerPage));
  const currentContactPage = Math.min(contactPage, contactPages);
  const contactStart = (currentContactPage - 1) * rowsPerPage;
  const pageContacts = useMemo(
    () => visible.slice(contactStart, contactStart + rowsPerPage),
    [visible, contactStart, rowsPerPage],
  );
  const filterCount = Object.values(filters).filter(Boolean).length;
  const visibleIdSet = useMemo(() => new Set(visible.map((l) => l.id)), [visible]);
  const chosen = useMemo(() => selected.filter((id) => visibleIdSet.has(id)), [selected, visibleIdSet]);
  const chosenSet = useMemo(() => new Set(chosen), [chosen]);
  useEffect(() => {
    if (!selectAllRef.current) return;
    selectAllRef.current.indeterminate = chosen.length > 0 && chosen.length < visible.length;
  }, [chosen.length, visible.length]);
  useEffect(() => {
    if (!isContactsOnly || !isTabActive) return;
    const el = contactsTableRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const syncFit = () => {
      if (userPickedPageSizeRef.current || window.innerWidth < 1024) return;
      const bodyHeight = el.clientHeight - 36;
      if (bodyHeight < 160) return;
      const maxFit = Math.floor(bodyHeight / 48);
      const next = maxFit >= 10 ? 10 : maxFit >= 8 ? 8 : maxFit >= 6 ? 6 : Math.max(4, maxFit);
      setRowsPerPage((prev) => (prev === next ? prev : next));
    };
    syncFit();
    const observer = new ResizeObserver(syncFit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isContactsOnly, isTabActive]);
  const pageSizeOptions = useMemo(
    () =>
      Array.from(new Set([rowsPerPage, 6, 8, 10, 25, 50, 100]))
        .sort((a, b) => a - b)
        .map((n) => ({ value: String(n), label: String(n) })),
    [rowsPerPage],
  );
  const stageMetaById = useMemo(
    () => new Map(pipeline.stages.map((s) => [s.id, s])),
    [pipeline.stages],
  );
  const isInitialLoading = leads.length === 0 && (api.loading || !leadsServerReady);
  const close = () => { if (!actions.busy && !messageBusy) setDialog(null); };
  const openLead = useCallback((id: string) => setQuickId(id), []);
  const getDraggedId = useCallback(() => draggedLeadRef.current?.id ?? null, []);
  const handleDragStart = useCallback((id: string, stageId: import('../types/business').LeadStage) => {
    const next = { id, stageId };
    draggedLeadRef.current = next;
    setDraggedMeta(next);
  }, []);
  const handleDragEnd = useCallback(() => {
    draggedLeadRef.current = null;
    setDraggedMeta(null);
    setOver(null);
  }, []);
  const handleDragOverStage = useCallback((stageId: import('../types/business').LeadStage) => {
    setOver(prev => (prev === stageId ? prev : stageId));
  }, []);
  const handleDragLeaveStage = useCallback(() => {
    setOver(prev => (prev === null ? prev : null));
  }, []);
  const performStageMove = useCallback(
    async (id: string, stageId: import('../types/business').LeadStage, stageLabel?: string) => {
      if (isViewer) {
        setMoveError(translateText('Viewers have read-only access and cannot modify CRM records.'));
        return;
      }
      const currentLead = activeLeadMapRef.current.get(id);
      if (!currentLead) return;
      if (displayStage(currentLead, pipeline) === stageId) return;

      setMoveError('');
      const seq = (moveSeqRef.current.get(id) ?? 0) + 1;
      moveSeqRef.current.set(id, seq);
      setOptimisticStages((prev) => (prev[id] === stageId ? prev : { ...prev, [id]: stageId }));

      try {
        await dispatchGosCRM(moveLead({ id, stage: stageId }));
        if (moveSeqRef.current.get(id) === seq) {
          setOptimisticStages((prev) => {
            if (!(id in prev)) return prev;
            const next = { ...prev };
            delete next[id];
            return next;
          });
          notify(stageLabel ? `Lead moved to ${stageLabel}.` : 'Lead stage updated.');
        }
      } catch (err) {
        if (moveSeqRef.current.get(id) === seq) {
          setOptimisticStages((prev) => {
            if (!(id in prev)) return prev;
            const next = { ...prev };
            delete next[id];
            return next;
          });
          const message = err
            ? backendError(err)
            : translateText('Unable to move lead. Please try again.');
          setMoveError(message);
        }
      }
    },
    [isViewer, notify, pipeline],
  );
  const handleDropStage = useCallback(
    (stageId: import('../types/business').LeadStage, stageLabel: string, droppedId: string) => {
      draggedLeadRef.current = null;
      setDraggedMeta(null);
      setOver(null);
      if (droppedId) {
        void performStageMove(droppedId, stageId, stageLabel);
      }
    },
    [performStageMove],
  );
  const handleOpenSettings = useCallback(() => setDialog("settings"), []);
  const handleMoveLead = useCallback(
    (id: string, stage: import('../types/business').LeadStage) => {
      void performStageMove(id, stage);
    },
    [performStageMove],
  );
  const newLead = useCallback((stage?: import('../types/business').LeadStage) => {
    setAddStage(stage ?? pipeline.stages[0].id);
    setDialog("add");
  }, [pipeline.stages]);
  const resetFilters = () => {
    setFilters({ source: "", tag: "", owner: "", stage: "", status: "" });
    setQuery("");
  };
  const toggleSelected = useCallback(
    (id: string) =>
      setSelected((prev) =>
        prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id],
      ),
    [],
  );
  const goTab = (t: string) => {
    const next = new URLSearchParams(params);
    next.set("tab", t);
    setParams(next);
  };
  const runBulk = async () => {
    await actions.run(async () => {
      const nextValue = bulkValue.trim();
      await bulkGosCRM(chosen, bulkAction as 'tag' | 'owner' | 'stage', nextValue);
      if (bulkAction === 'owner' && nextValue && nextValue !== 'Unassigned') {
        const matched = supportWorkspaceMembers.find(m => m.name.trim().toLowerCase() === nextValue.toLowerCase());
        for (const leadId of chosen) {
          const targetLead = leads.find(l => l.id === leadId);
          if (!targetLead) continue;
          void manualAssign({
            leadId: targetLead.id,
            customerName: targetLead.name,
            customerEmail: targetLead.email,
            customerPhone: targetLead.phone,
            channel: targetLead.source,
            agent: {
              id: matched?.authUid || matched?.id || nextValue,
              name: matched?.name || nextValue,
              email: matched?.email,
              role: matched?.role,
            },
          });
        }
      }
      notify(chosen.length + ' contacts updated.');
      setSelected([]);
      close();
    });
  };
  const allTasks = useMemo(
    () => active.flatMap((l) => (l.tasks ?? []).map((t) => ({ ...t, lead: l }))),
    [active],
  );
  const filteredTasks = useMemo(
    () =>
      allTasks.filter((t) =>
        matchesTask(
          t.title,
          t.lead.name,
          taskStatus(t.done, t.due, today),
          deferredTaskQuery,
          taskFilter,
        ),
      ),
    [allTasks, today, deferredTaskQuery, taskFilter],
  );
  const filteredFollowUps = useMemo(
    () =>
      active.filter(
        (l) =>
          l.nextFollowUp &&
          matchesTask(
            "Follow up with " + l.name,
            l.name,
            followUpStatus(l.nextFollowUp, l.nextFollowUpAt, today),
            deferredTaskQuery,
            taskFilter,
          ),
      ),
    [active, today, deferredTaskQuery, taskFilter],
  );
  const showCompanyColumn = useMemo(
    () => pageContacts.some(l => Boolean(l.company && l.company.trim() && l.company.trim() !== '—')),
    [pageContacts],
  );
  const filterPanel = (
    <div className="crm-filter-bar">
      {localizeNode((["source", "tag", "owner", "status", "stage"] as const).map((field) => (
        <label key={field}>
          {localizeNode(field)}
          <CustomSelect
            aria-label={translateText(`Filter by ${field}`)}
            value={filters[field]}
            onChange={(val) => setFilters({ ...filters, [field]: val })}
            options={[
              {
                value: "",
                label: `All ${field === "status" ? "active contacts" : field + "s"}`,
              },
              ...(field === "source" ? [...new Set(["Websites", "Funnel", "Forms", "Services", "Booking", "General", ...pipelineLeads.map(l => sourceGroup(l.source))])].filter(Boolean).map(value => ({ value, label: value })) : field === "stage"
                ? pipeline.stages.map((s) => ({ value: s.id, label: <bdi>{s.label}</bdi> }))
                : field === "status"
                  ? [
                      { value: "followup", label: "Needs follow-up" },
                      { value: "pending_booking", label: "Pending booking" },
                      { value: "qualified", label: "Qualified" },
                      { value: "archived", label: "Archived" },
                    ]
                  : [
                      ...new Set(
                        pipelineLeads.flatMap((l) =>
                          field === "tag" ? l.tags || [] : [l[field]],
                        ),
                      ),
                    ]
                      .filter(Boolean)
                      .sort()
                      .map((val) => ({
                        value: val as string,
                        label: <bdi>{val}</bdi>,
                      }))),
            ]}
          />
        </label>
      )))}
      <button className="crm2-btn-secondary" onClick={resetFilters}>{translateText("Clear filters")}</button>
    </div>
  );
  return (
    <CRMActionBoundary busy={actions.busy}><div className={`flex flex-col overflow-hidden crm2-page crm-workspace crm-pipeline-workspace${isContactsOnly ? ' crm-contacts-page' : ''}`}>
      {api.error && (() => {
        const displayApiError = backendError(api.error);
        const dir = /[\u0600-\u06FF]/.test(displayApiError) ? 'rtl' : 'ltr';
        return (
          <p className="crm-error crm-move-error" role="alert">
            <span dir={dir} style={{ unicodeBidi: 'isolate' }}>{displayApiError}</span>
            <button type="button" onClick={api.retry}>{translateText("Retry")}</button>
          </p>
        );
      })()}
      {moveError && (
        <p className="crm-error crm-move-error" role="alert">
          <span
            dir={/[\u0600-\u06FF]/.test(moveError) ? 'rtl' : 'ltr'}
            style={{ unicodeBidi: 'isolate' }}
          >
            {moveError}
          </span>
          <button type="button" onClick={() => setMoveError('')}>{translateText("Dismiss")}</button>
        </p>
      )}
      {api.syncing && <span className="sr-only" role="status" aria-live="polite">{translateText("Loading CRM…")}</span>}
      <header className="crm2-header">
        <div className="crm2-header-left">
          <span className="crm2-header-icon">
            {isContactsOnly ? <Contact size={20} /> : <BarChart3 size={20} />}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="crm2-header-title">{translateText(isContactsOnly ? "Contacts" : "CRM & Leads")}</h1>
              {api.syncing && (
                <span className="crm-sync-pill inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-500/25">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 dark:bg-indigo-400 animate-pulse motion-reduce:animate-none" />
                  {translateText("Syncing…")}
                </span>
              )}
            </div>
            <p className="crm2-header-sub">{translateText(isContactsOnly ? "Manage and view all your customer contacts and leads" : "Manage your leads, conversations and turn them into customers")}</p>
          </div>
        </div>
        <div className="crm2-header-right">
          <CustomSelect
            className="crm-header-pipeline-select"
            aria-label={translateText(isContactsOnly ? "Sort by Service" : "Pipeline selector")}
            icon={Workflow}
            value={pipeline.id}
            onChange={(val) => {
              setParams(previous => { const next = new URLSearchParams(previous); next.set("pipeline", val); return next; });
              resetFilters();
              setSelected([]);
            }}
            options={pipelines.map((p) => ({ value: p.id, label: <bdi>{p.name}</bdi> }))}
          />
          {!isContactsOnly && (
            <button
              className="crm2-btn-secondary"
              onClick={() => navigate("/dashboard/follow-up?tab=track-leads")}
            >
              <Workflow size={14} />{translateText("Track Leads")}</button>
          )}
          {!isContactsOnly && !isViewer && (
            <button
              className="crm2-btn-secondary"
              onClick={() => setDialog("settings")}
            >
              <Settings2 size={14} />{translateText("Pipeline Settings")}</button>
          )}
          {!isViewer && (
            <button className="crm2-btn-primary" onClick={() => newLead()}>
              <Plus size={15} />{translateText(isContactsOnly ? "Add Contact" : "Add Lead")}</button>
          )}
        </div>
      </header>
      {draggedMeta && <div className="crm-pipeline-transfer" aria-label={translateText("Move to another pipeline")}>{pipelines.filter(p => p.id !== pipeline.id).map(p => <button key={p.id} className="crm2-btn-secondary" onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }} onDrop={async e => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain') || draggedMeta.id; draggedLeadRef.current = null; setDraggedMeta(null); setOver(null); if (id && p.stages[0]) { const moved = await dispatch(updateLead({ id, changes: { pipelineId: p.id, stage: p.stages[0].id, lifecycleStage: p.stages[0].id } })); if (moved) notify('Lead moved to ' + p.name); } }}>{translateText("Move to ")}{p.name}</button>)}</div>}
      {!isContactsOnly && (
        <nav className="crm2-subnav" aria-label={translateText("CRM navigation")}>
          {localizeNode(tabs.map((t) => (
            <button
              key={t.path}
              onClick={() => goTab(t.path)}
              className={`crm2-subnav-btn ${tab === t.path ? "active" : ""}`}
              aria-current={tab === t.path ? "page" : undefined}
            >
              <t.icon size={14} />
              {localizeNode(t.label)}
            </button>
          )))}
        </nav>
      )}
      {isContactsOnly && (
        <motion.div
          className="crm-contacts-summary-strip"
          role="region"
          aria-label={translateText("Contacts")}
          initial={reducedMotion ? false : { opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          <button
            type="button"
            className={`crm-summary-pill${!filters.status && !query.trim() && filterCount === 0 ? ' is-active' : ''}`}
            onClick={resetFilters}
          >
            <span className="crm-summary-pill-dot is-violet" aria-hidden="true" />
            <span className="crm-summary-pill-label">{translateText("Total Contacts")}</span>
            <strong className="crm-summary-pill-value tabular-nums">{active.length}</strong>
          </button>
          <div className={`crm-summary-pill is-static${filterCount > 0 || query.trim() ? ' is-highlighted' : ''}`}>
            <span className="crm-summary-pill-dot is-slate" aria-hidden="true" />
            <span className="crm-summary-pill-label">{translateText("Showing")}</span>
            <strong className="crm-summary-pill-value tabular-nums">{visible.length}</strong>
          </div>
          <button
            type="button"
            className={`crm-summary-pill${filters.status === 'qualified' ? ' is-active' : ''}`}
            onClick={() => setFilters(prev => ({ ...prev, status: prev.status === 'qualified' ? '' : 'qualified' }))}
            aria-pressed={filters.status === 'qualified'}
          >
            <span className="crm-summary-pill-dot is-emerald" aria-hidden="true" />
            <span className="crm-summary-pill-label">{translateText("Qualified")}</span>
            <strong className="crm-summary-pill-value tabular-nums">{qualifiedCount}</strong>
          </button>
          <button
            type="button"
            className={`crm-summary-pill${filters.status === 'followup' ? ' is-active' : ''}`}
            onClick={() => setFilters(prev => ({ ...prev, status: prev.status === 'followup' ? '' : 'followup' }))}
            aria-pressed={filters.status === 'followup'}
          >
            <span className="crm-summary-pill-dot is-amber" aria-hidden="true" />
            <span className="crm-summary-pill-label">{translateText("Needs follow-up")}</span>
            <strong className="crm-summary-pill-value tabular-nums">{followUpCount}</strong>
          </button>
          {(filterCount > 0 || query.trim()) && (
            <button type="button" className="crm-summary-clear" onClick={resetFilters}>
              <X size={12} />
              <span>{translateText("Clear filters")}</span>
            </button>
          )}
        </motion.div>
      )}
      {(tab === "pipeline" || tab === "contacts") && (
        <div className={tab === "contacts" || listView ? "crm-contacts-card" : "contents"}>
          <div className="crm-toolbar">
            <label className="crm-search outline-none shadow-none focus-within:outline-none focus-within:shadow-none">
              <Search size={16} />
              <input
                className="border-0 outline-none focus:outline-none focus:ring-0 shadow-none focus:shadow-none focus:border-0"
                aria-label={translateText("Search contacts")}
                placeholder={translateText("Search leads, name, company...")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button
                  type="button"
                  className="crm-search-clear"
                  aria-label={translateText("Clear search")}
                  onClick={() => setQuery("")}
                >
                  <X size={13} />
                </button>
              )}
            </label>
            <div className="crm-filter-anchor" ref={filterRef}>
              <button
                className="crm-toolbar-control"
                onClick={() => setFiltersOpen(!filtersOpen)}
                aria-expanded={filtersOpen}
              >
                <ListFilter size={15} />
                <span>{translateText("Filters")}</span>
                {localizeNode(filterCount > 0 && <span className="crm-filter-count">{localizeNode(filterCount)}</span>)}
                <ChevronDown size={13} />
              </button>
              {localizeNode(filtersOpen && filterPanel)}
            </div>
            <CustomSelect
              className="crm-toolbar-sort-select"
              aria-label={translateText("Sort leads")}
              icon={ArrowDownUp}
              value={sort}
              onChange={(val) => setSort(val)}
              options={[
                { value: "recent", label: "Recent activity" },
                { value: "name", label: "Name A–Z" },
                { value: "value", label: "Highest value" },
                { value: "source", label: "Source" },
              ]}
            />
            <div className="crm-toolbar-right">
              {localizeNode(tab === "pipeline" ? (
                <>
                  <div className="crm-view-switch">
                    <button
                      onClick={() => setListView(false)}
                      className={!listView ? "active" : ""}
                      aria-pressed={!listView}
                    >
                      <LayoutGrid size={15} />{translateText("Kanban")}</button>
                    <button
                      onClick={() => setListView(true)}
                      className={listView ? "active" : ""}
                      aria-pressed={listView}
                    >
                      <List size={15} />{translateText("List")}</button>
                  </div>
                  <OptionsMenu
                    label="Pipeline options"
                    actions={[
                      {
                        label: "Export visible leads",
                        onSelect: () => exportCSV(visible),
                      },
                      {
                        label: "Pipeline settings",
                        onSelect: () => setDialog("settings"),
                      },
                      {
                        label: "Pipeline presets",
                        onSelect: () => goTab("templates"),
                      },
                    ]}
                  />
                </>
              ) : (
                <>
                  <button
                    className="crm2-btn-secondary crm-toolbar-action-btn"
                    onClick={() => setDialog("import")}
                  >
                    <Upload size={14} />{translateText("Import")}</button>
                  <button
                    className="crm2-btn-secondary crm-toolbar-action-btn"
                    onClick={() => exportCSV(visible)}
                  >
                    <Download size={14} />{translateText("Export")}</button>
                </>
              ))}
            </div>
          </div>

          {tab === "pipeline" && !listView ? (
            <div
              className={`crm-kanban${draggedMeta ? " is-dragging-lead" : ""}`}
              aria-label={translateText("CRM pipeline board")}
              style={{
                gridTemplateColumns: `repeat(${pipeline.stages.length}, minmax(268px, 1fr))`,
              }}
            >
              {pipeline.stages.map((stage) => {
                const cards = cardsByStage.get(stage.id) ?? [];
                return (
                  <KanbanColumn
                    key={stage.id}
                    stage={stage}
                    cards={cards}
                    stageTotal={stageTotals.get(stage.id) ?? ''}
                    pipeline={pipeline}
                    base={base}
                    isOver={over === stage.id}
                    draggedCardId={draggedMeta?.stageId === stage.id ? draggedMeta.id : null}
                    isViewer={isViewer}
                    isInitialLoading={isInitialLoading}
                    getDraggedId={getDraggedId}
                    onDragOverStage={handleDragOverStage}
                    onDragLeaveStage={handleDragLeaveStage}
                    onDropStage={handleDropStage}
                    onOpenSettings={handleOpenSettings}
                    onAddLead={newLead}
                    onOpenLead={openLead}
                    onDragStartLead={handleDragStart}
                    onDragEndLead={handleDragEnd}
                    onMoveLead={handleMoveLead}
                  />
                );
              })}
            </div>
          ) : (
            <>
              {chosen.length > 0 && (
                <div className="crm-bulk-bar has-selection" role="region" aria-label={translateText("Select contacts for bulk actions")}>
                  <span className="crm-bulk-count tabular-nums">
                    {localizeNode(`${chosen.length} selected`)}
                  </span>
                  <button type="button" title={translateText('Prepare a WhatsApp campaign for the selected contacts')} onClick={() => {
                    const contacts = visible.filter(lead => chosen.includes(lead.id)).map(lead => ({ id: lead.id, name: lead.name || '', phone: lead.phone || '' }));
                    if (!contacts.some(contact => contact.phone.trim())) {
                      notify(translateText('Select at least one contact with a phone number to send a bulk message.'));
                      return;
                    }
                    setMessageContacts(contacts);
                    setDialog('message');
                  }}><Send size={13} />{translateText('Bulk message')}</button>
                  <button
                    type="button"
                    onClick={() => {
                      setBulkAction("tag");
                      setBulkValue("");
                      setDialog("bulk");
                    }}
                  >{translateText("Tag")}</button>
                  <button
                    type="button"
                    onClick={() => {
                      setBulkAction("owner");
                      setBulkValue(owners[0]);
                      setDialog("bulk");
                    }}
                  >{translateText("Assign owner")}</button>
                  <button
                    type="button"
                    onClick={() => {
                      setBulkAction("stage");
                      setBulkValue(pipeline.stages[0].id);
                      setDialog("bulk");
                    }}
                  >{translateText("Move stage")}</button>
                  <button
                    type="button"
                    onClick={() =>
                      exportCSV(visible.filter((l) => chosen.includes(l.id)))
                    }
                  >{translateText("Export")}</button>
                  <button
                    type="button"
                    onClick={() => {
                      chosen.forEach((id) =>
                        dispatch(
                          updateLead({
                            id,
                            changes: {
                              archived: filters.status !== "archived",
                            },
                          }),
                        ),
                      );
                      setSelected([]);
                      notify(
                        filters.status === "archived"
                          ? "Contacts restored."
                          : "Contacts archived.",
                      );
                    }}
                  >
                    {localizeNode(filters.status === "archived" ? "Restore" : "Archive")}
                  </button>
                  <button
                    type="button"
                    className="crm-danger"
                    onClick={() => setDialog("delete")}
                  >{translateText("Delete")}</button>
                  <button
                    type="button"
                    className="crm-bulk-clear-btn"
                    onClick={() => setSelected([])}
                    title={translateText("Cancel")}
                    aria-label={translateText("Cancel")}
                  >
                    <X size={13} />
                  </button>
                </div>
              )}
              <div ref={contactsTableRef} className={`crm-contacts-table${showCompanyColumn ? ' has-company-col' : ''}`} role="region" aria-label={translateText("Contacts")} tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th scope="col" className="text-center crm-checkbox-col">
                        <input
                          ref={selectAllRef}
                          type="checkbox"
                          aria-label={translateText("Select all visible contacts")}
                          title={translateText("Select contacts for bulk actions")}
                          checked={visible.length > 0 && chosen.length === visible.length}
                          onChange={(e) =>
                            setSelected(
                              e.target.checked ? visible.map((l) => l.id) : [],
                            )
                          }
                        />
                      </th>
                      <th scope="col" className="text-start crm-name-col">{translateText("Name")}</th>
                      <th scope="col" className="text-start crm-contact-info-col">{translateText("Contact Info")}</th>
                      {showCompanyColumn && <th scope="col" className="text-start crm-company-col">{translateText("Company")}</th>}
                      <th scope="col" className="text-center crm-source-col">{translateText("Source")}</th>
                      <th scope="col" className="text-center crm-stage-col">{translateText("Stage")}</th>
                      <th scope="col" className="text-start crm-owner-col">{translateText("Owner")}</th>
                      <th scope="col" className="text-center crm-date-col">{translateText("Last Activity")}</th>
                      <th scope="col" className="text-center crm-date-col">{translateText("Created Date")}</th>
                      <th scope="col" className="text-center crm-actions-col">{translateText("Actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isInitialLoading
                      ? Array.from({ length: 6 }, (_, idx) => (
                          <tr key={`skel-${idx}`} className="crm-table-skeleton-row" aria-hidden="true">
                            <td className="text-center crm-checkbox-col"><span className="crm-skel crm-skel-box" /></td>
                            <td className="text-start">
                              <div className="crm-table-person">
                                <span className="crm-skel crm-skel-avatar" />
                                <span className="crm-skel crm-skel-name" />
                              </div>
                            </td>
                            <td className="text-start">
                              <span className="crm-skel crm-skel-email" />
                              <span className="crm-skel crm-skel-phone" />
                            </td>
                            {showCompanyColumn && <td className="text-start"><span className="crm-skel crm-skel-short" /></td>}
                            <td className="text-center"><span className="crm-skel crm-skel-pill" /></td>
                            <td className="text-center"><span className="crm-skel crm-skel-pill" /></td>
                            <td className="text-start"><span className="crm-skel crm-skel-short" /></td>
                            <td className="text-center"><span className="crm-skel crm-skel-date" /></td>
                            <td className="text-center"><span className="crm-skel crm-skel-date" /></td>
                            <td className="text-center crm-actions-col"><span className="crm-skel crm-skel-btn" /></td>
                          </tr>
                        ))
                      : pageContacts.map((lead) => {
                          const stageMeta =
                            stageMetaById.get(displayStage(lead, pipeline)) || pipeline.stages[0];
                          return (
                            <ContactTableRow
                              key={lead.id}
                              lead={lead}
                              stageMeta={stageMeta}
                              base={base}
                              selected={chosenSet.has(lead.id)}
                              showCompanyColumn={showCompanyColumn}
                              dateLocale={dateLocale}
                              onOpen={openLead}
                              onToggle={toggleSelected}
                            />
                          );
                        })}
                  </tbody>
                </table>
                {localizeNode(!isInitialLoading && !visible.length && (
                  <div className="crm-empty">
                    <span className="crm-empty-icon-wrap" aria-hidden="true">
                      {active.length === 0 ? <Users size={24} /> : <Search size={24} />}
                    </span>
                    <h3>{translateText(active.length === 0 ? "No leads yet" : "No matching contacts")}</h3>
                    <p>
                      {translateText(
                        active.length === 0
                          ? "Manage and view all your customer contacts and leads"
                          : "Try another search or clear your filters.",
                      )}
                    </p>
                    <div className="crm-empty-actions">
                      {active.length === 0 ? (
                        <>
                          {!isViewer && (
                            <button className="crm2-btn-primary" onClick={() => newLead()}>
                              <Plus size={14} />{translateText(isContactsOnly ? "Add Contact" : "Add Lead")}
                            </button>
                          )}
                          <button className="crm2-btn-secondary" onClick={() => setDialog("import")}>
                            <Upload size={14} />{translateText("Import")}
                          </button>
                        </>
                      ) : (
                        <button
                          className="crm2-btn-secondary"
                          onClick={resetFilters}
                        >{translateText("Clear filters")}</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <footer
                className="crm-pagination"
                aria-label={translateText("Contacts pagination")}
              >
                <label>{translateText("Rows per page")}<CustomSelect
                    className="crm-page-size"
                    aria-label={translateText("Contacts rows per page")}
                    value={String(rowsPerPage)}
                    onChange={(val) => {
                      userPickedPageSizeRef.current = true;
                      setRowsPerPage(Number(val));
                    }}
                    options={pageSizeOptions}
                  />
                </label>
                <span role="status" className="tabular-nums">
                  {formatDisplayMessage(
                    'Showing {{0}}–{{1}} of {{2}} contacts',
                    visible.length ? contactStart + 1 : 0,
                    Math.min(contactStart + rowsPerPage, visible.length),
                    visible.length,
                  )}
                </span>
                <div>
                  <button
                    className="crm2-btn-secondary"
                    disabled={currentContactPage === 1}
                    onClick={() => setContactPage(currentContactPage - 1)}
                  >{translateText("Previous")}</button>
                  <span className="tabular-nums">{translateText("Page ")}{localizeNode(currentContactPage)}{translateText(" of ")}{localizeNode(contactPages)}
                  </span>
                  <button
                    className="crm2-btn-secondary"
                    disabled={currentContactPage === contactPages}
                    onClick={() => setContactPage(currentContactPage + 1)}
                  >{translateText("Next")}</button>
                </div>
              </footer>
            </>
          )}
        </div>
      )}
      {tab === "templates" && (
        <Suspense fallback={null}>
          <CRMPipelineTemplatesTab
            pipelinesCount={pipelines.length}
            base={base}
            navigate={navigate}
            notify={notify}
            runAction={actions.run}
            dispatchAction={dispatch}
            dialogOpen={dialog === "template"}
            onOpenCreate={() => setDialog("template")}
            onCloseDialog={close}
          />
        </Suspense>
      )}
      {localizeNode(tab === "activities" && (
        <div className="crm-scroll-content">
          <div className="crm-section-heading">
            <div>
              <h2>{translateText("Activity feed")}</h2>
              <p>{translateText("Conversations, stage changes and notes in ")}{pipeline.name}.</p>
            </div>
          </div>
          {localizeNode(active
            .flatMap((l) => l.activities.map((a) => ({ ...a, lead: l })))
            .sort((a, b) => activityTime(b.at) - activityTime(a.at))
            .map((a) => (
              <Link
                to={`${base}/contacts/${a.lead.id}`}
                className="crm-feed-item"
                key={`${a.lead.id}-${a.id}`}
              >
                <span className="crm-feed-icon">
                  <Activity size={16} />
                </span>
                <div>
                  <b>{localizeNode(a.title)}</b>
                  <p>
                    {a.lead.name} · {a.detail}
                  </p>
                </div>
                <small>
                  {localizeNode(a.at.includes("T") ? new Date(a.at).toLocaleString('en-US') : a.at)}
                </small>
                <ArrowRight size={14} />
              </Link>
            )))}
          {localizeNode(!active.some((l) => l.activities.length) && (
            <div className="crm-empty">{translateText("No activities yet. Add a lead to get started.")}</div>
          ))}
        </div>
      ))}
      {localizeNode(tab === "tasks" && (
        <div className="crm-scroll-content">
          <div className="crm-section-heading">
            <div>
              <h2>{translateText("Tasks & follow-ups")}</h2>
              <p>{translateText("Keep the next step clear for every contact.")}</p>
            </div>
          </div>
          <form
            className="crm-task-form crm-task-quick-add"
            onSubmit={async (e) => {
              e.preventDefault();
              const lead = active.find((l) => l.id === taskLead);
              if (!lead || !taskTitle.trim() || !taskDue || actions.busy) return;
              const taskId = crypto.randomUUID();
              const saved = await dispatch(updateLead({ id: lead.id, changes: { tasks: [...(lead.tasks ?? []), { id: taskId, title: taskTitle.trim(), due: taskDue, done: false }] } }));
              // Only report success when the saved contact really contains the new task.
              const persisted = Boolean((saved as { tasks?: { id: string }[] } | undefined)?.tasks?.some(task => task.id === taskId));
              if (persisted) {
                setTaskTitle("");
                setTaskQuery("");
                setTaskFilter("all");
                notify("Task created.");
              } else if (saved !== undefined) {
                showToast.error(translateText("The task could not be saved. Please try again."));
              }
            }}
          >
            <input type="text" aria-label={translateText("Task title")} className="crm-task-title" placeholder={translateText("Task content / title")} value={taskTitle} onChange={e => setTaskTitle(e.target.value)} required/>
            <CustomSelect
              className="crm-task-contact"
              aria-label={translateText("Task contact")}
              value={taskLead}
              onChange={(val) => setTaskLead(val)}
              options={[
                { value: "", label: "Select contact" },
                ...active.map((l) => ({ value: l.id, label: <bdi>{l.name}</bdi> })),
              ]}
            />
            <CustomDatePicker
              className="crm-task-date"
              aria-label={translateText("Task due date")}
              value={taskDue}
              onChange={(val) => setTaskDue(val)}
              placeholder={translateText("Due date")}
            />
            <button
              className="crm2-btn-primary"
              disabled={
                !taskTitle.trim() ||
                !active.some((l) => l.id === taskLead) ||
                !taskDue
              }
            >
              <Plus size={14} />{translateText("Add task")}</button>
          </form>
          <label className="crm-search crm-task-search">
            <Search size={16} />
            <input
              aria-label={translateText("Search tasks")}
              placeholder={translateText("Search task title, contact or status…")}
              value={taskQuery}
              onChange={(e) => setTaskQuery(e.target.value)}
            />
          </label>
          <div className="crm-task-filters">
            {localizeNode((
              ["all", "today", "upcoming", "overdue", "completed"] as const
            ).map((f) => (
              <button
                key={f}
                className={`crm-task-pill ${taskFilter === f ? "active" : ""}`}
                onClick={() => setTaskFilter(f)}
              >
                {localizeNode(f.charAt(0).toUpperCase() + f.slice(1))}
              </button>
            )))}
          </div>
          <div className="crm-task-list">
            {localizeNode(filteredTasks.map((task) => {
              const status = taskStatus(task.done, task.due, today);
              return (
                <div
                  className={`crm-task-card ${task.done ? "done" : ""}`}
                  key={task.id}
                >
                  <label className="crm-task-checkbox">
                    <input
                      type="checkbox"
                      aria-label={formatDisplayMessage('Complete {{0}}', task.title)}
                      checked={task.done}
                      onChange={() =>
                        dispatch(
                          updateLead({
                            id: task.lead.id,
                            changes: {
                              tasks: task.lead.tasks!.map((t) =>
                                t.id === task.id ? { ...t, done: !t.done } : t,
                              ),
                            },
                          }),
                        )
                      }
                    />
                    <span className="crm-checkmark"></span>
                  </label>
                  <div className="crm-task-content">
                    <b>{task.title}</b>
                    <div className="crm-task-meta">
                      <Link
                        to={`${base}/contacts/${task.lead.id}`}
                        className="crm-task-contact-badge"
                      >
                        <CRMAvatar lead={task.lead} />
                        {task.lead.name}
                      </Link>
                      <span className={`crm-task-due-pill ${status}`}>
                        {localizeNode(task.due)}
                      </span>
                    </div>
                  </div>
                  <div className="crm-task-actions">
                    <button
                      className="crm2-btn-secondary"
                      onClick={() =>
                        dispatch(
                          updateLead({
                            id: task.lead.id,
                            changes: {
                              tasks: task.lead.tasks!.filter(
                                (t) => t.id !== task.id,
                              ),
                            },
                          }),
                        )
                      }
                    >{translateText("Delete")}</button>
                    <Link
                      className="crm2-btn-primary"
                      to={`${base}/contacts/${task.lead.id}`}
                    >
                      <ArrowRight size={14} />{translateText(" Go to Contact")}</Link>
                  </div>
                </div>
              );
            }))}
            {localizeNode(filteredFollowUps.map((l) => (
              <div className="crm-task-card" key={l.id}>
                <div className="crm-task-icon">
                  <Clock3 size={18} />
                </div>
                <div className="crm-task-content">
                  <b>{translateText("Follow up with ")}{l.name}</b>
                  <div className="crm-task-meta">
                    <Link
                      to={`${base}/contacts/${l.id}`}
                      className="crm-task-contact-badge"
                    >
                      <CRMAvatar lead={l} />
                      {l.name}
                    </Link>
                    <span
                      className={`crm-task-due-pill ${followUpStatus(l.nextFollowUp, l.nextFollowUpAt, today)}`}
                    >
                      {localizeNode(l.nextFollowUp)}
                    </span>
                  </div>
                </div>
                <div className="crm-task-actions">
                  <Link
                    className="crm2-btn-primary"
                    to={`${base}/contacts/${l.id}`}
                  >
                    <ArrowRight size={14} />{translateText(" Go to Contact")}</Link>
                </div>
              </div>
            )))}
            {localizeNode(!filteredTasks.length && !filteredFollowUps.length && (
              <div className="crm-empty">
                <Search size={24} />
                <h3>{translateText("No matching tasks")}</h3>
                <p>{translateText("Try another search or status, or create a task above.")}</p>
              </div>
            ))}
          </div>
        </div>
      ))}
      {localizeNode(tab === "overview" && (
        <div className="crm-scroll-content">
          <div className="crm-section-heading">
            <div>
              <h2>{translateText("Your pipeline at a glance")}</h2>
              <p>{translateText("Stage distribution and value from your current CRM records.")}</p>
            </div>
          </div>
          <div className="crm-overview-grid">
            {localizeNode(pipeline.stages.map((stage) => {
              const records = active.filter(
                (l) => displayStage(l, pipeline) === stage.id,
              );
              return (
                <article key={stage.id}>
                  <h3>
                    <i style={{ background: stage.color }} />
                    {stage.label}
                  </h3>
                  <b>
                    {localizeNode(records.length)}
                    <small>{translateText(" contacts")}</small>
                  </b>
                  <p>
                    <span dir="ltr">{stageMoney(records as { value?: number; currency?: string }[])}</span>{translateText(" in stage")}</p>
                  <div className="crm-progress">
                    <span
                      style={{
                        width: `${active.length ? (records.length / active.length) * 100 : 0}%`,
                        background: stage.color,
                      }}
                    />
                  </div>
                  <button
                    className="crm-link-button"
                    onClick={() => goTab("pipeline")}
                  >{translateText("View pipeline ")}<ArrowRight size={12} />
                  </button>
                </article>
              );
            }))}
          </div>
        </div>
      ))}
      {localizeNode(dialog === "add" && (
        <Suspense fallback={null}>
          <AddLeadDialog
            pipeline={pipeline}
            initialStage={addStage}
            close={close}
            created={(id) => {
              close();
              notify("Lead created.");
              openLead(id);
            }}
          />
        </Suspense>
      ))}
      {localizeNode(dialog === "settings" && (
        <Suspense fallback={null}>
          <SettingsDialog pipeline={pipeline} close={close} notify={notify} onQA={() => setDialog("qa")} />
        </Suspense>
      ))}
      {dialog === "qa" && (
        <Suspense fallback={null}>
          <APIQADialog pipelineId={pipeline.id} leadId={chosen[0] || visible[0]?.id} close={close}/>
        </Suspense>
      )}
      {dialog === 'message' && (
        <Suspense fallback={null}>
          <Dialog title={translateText('Bulk WhatsApp message')} wide close={close}>
            <div className="cp-root" style={{ padding: 20 }}>
              <Suspense fallback={<p role="status">{translateText('Loading…')}</p>}>
                <BulkCampaignWizard contacts={messageContacts} onBusyChange={setMessageBusy} onDone={() => { setMessageBusy(false); setDialog(null); }} />
              </Suspense>
            </div>
          </Dialog>
        </Suspense>
      )}
      {localizeNode(dialog === "import" && (
        <Suspense fallback={null}>
          <ImportDialog pipeline={pipeline} close={close} notify={notify} />
        </Suspense>
      ))}
      {localizeNode(dialog === "bulk" && (
        <Suspense fallback={null}>
          <Dialog
            title={translateText(`${bulkAction === "tag" ? "Tag" : bulkAction === "owner" ? "Assign owner to" : "Move"} ${chosen.length} contacts`)}
            close={close}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runBulk();
              }}
            >
              <div className="crm-dialog-content">
                <label className="crm-field">
                  {localizeNode(bulkAction === "tag"
                    ? "Tag name"
                    : bulkAction === "owner"
                      ? "Owner"
                      : "Stage")}
                  {localizeNode(bulkAction === "tag" ? (
                    <input
                      value={bulkValue}
                      onChange={(e) => setBulkValue(e.target.value)}
                      required
                    />
                  ) : (
                    <CustomSelect
                      value={bulkValue}
                      onChange={(val) => setBulkValue(val)}
                      options={
                        bulkAction === "owner"
                          ? [
                              ...new Set([
                                ...supportWorkspaceMembers.filter(m => m.active !== false && m.name).map(m => m.name),
                                ...owners,
                                ...leads.map((l) => l.owner),
                              ]),
                            ].map((o) => ({ value: o, label: <bdi>{o}</bdi> }))
                          : pipeline.stages.map((s) => ({
                              value: s.id,
                              label: <bdi>{s.label}</bdi>,
                            }))
                      }
                    />
                  ))}
                </label>
              </div>
              <div className="crm-dialog-footer">
                <button className="crm2-btn-primary" disabled={!bulkValue.trim()}>{translateText("Apply changes")}</button>
              </div>
            </form>
          </Dialog>
        </Suspense>
      ))}
      {localizeNode(dialog === "delete" && (
        <Suspense fallback={null}>
          <Dialog title={translateText("Delete selected contacts?")} close={close}>
            <div className="crm-dialog-content">
              <p>{translateText("This permanently deletes ")}{localizeNode(chosen.length)}{translateText(" contacts and their activities, notes and tasks.")}</p>
            </div>
            <div className="crm-dialog-footer">
              <button className="crm2-btn-secondary" onClick={close}>{translateText("Cancel")}</button>
              <button
                className="crm-delete-button"
                onClick={async () => {
                  if (!await dispatch(deleteLeads(chosen))) return;
                  setSelected([]);
                  close();
                  notify("Contacts deleted.");
                }}
              >{translateText("Delete contacts")}</button>
            </div>
          </Dialog>
        </Suspense>
      ))}
      {quickLead && (
        <Suspense fallback={null}>
          <LeadQuickView key={quickLead.id} lead={quickLead} busy={actions.busy} close={() => setQuickId(null)} fullRecord={() => navigate(`${base}/opportunities/${encodeURIComponent(quickLead.id)}`)} save={changes => dispatch(updateLead({ id: quickLead.id, changes }))}/>
        </Suspense>
      )}
    </div></CRMActionBoundary>
  );
}

import './records-compact.css';
