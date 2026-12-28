import { eventLabel, parseTimestampMs, resourceLabel, useBusinessMetrics, type BusinessEvent, type VerifiedTransaction } from '../../backend/metrics';
import { withUniqueListIds } from '../../utils/listKeys';
import { useEntities, useWorkspaceResourcesReady } from '../../backend/workspace';
import { preloadUserRoute, warmUserDashboardRoutes } from '../../router/userPreload';
import { preloadableLazy } from '../../router/preloadableLazy';
import type { Asset } from '../asset-model';
import type { Product } from '../commerce/model';
import type { Conversation } from '../inbox/inboxData';
import { formatDisplayMessage, useUILanguage, localizeNode, translateText, uiDirection } from '../../i18n/display';
import React from "react";
import { useNavigate } from "react-router-dom";
import { useReducedMotion } from "framer-motion";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
} from "lucide-react";
import "./home-dashboard.css";
import "./home-compact.css";
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { usePhoenixBrand } from '../../backend/phoenixBrand';
import { useWorkspaceAccess } from '../settings/useModuleAccess';

const LazyRevenueOverviewCard = preloadableLazy(() =>
  import('./RevenueOverviewCard').then(module => ({ default: module.RevenueOverviewCard })),
);

export function preloadHomeDashboardChunks() {
  return LazyRevenueOverviewCard.preload();
}

/* ------------------------------------------------------------------ */
/* Design tokens                                                       */
/* ------------------------------------------------------------------ */
const CARD =
  "rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/10 dark:bg-[#13172b] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_8px_20px_-14px_rgba(3,5,16,0.7)]";
const H = "text-slate-900 dark:text-white";
const MUTED = "text-slate-600 dark:text-slate-400";

const VIOLET_TONE = {
  soft: "bg-[#f3efff] dark:bg-purple-500/15",
  text: "text-[#7C3AED] dark:text-purple-300",
  stroke: "var(--ws-accent, #7C3AED)",
  tile: "bg-[#f5f2ff] border-[#EDE9FE] hover:border-[#A78BFA] dark:bg-purple-500/10 dark:border-purple-500/25",
};

type Tone =
  | "purple"
  | "green"
  | "blue"
  | "orange"
  | "sky"
  | "indigo"
  | "slate"
  | "rose";
const TONES: Record<
  Tone,
  { soft: string; text: string; stroke: string; tile: string }
> = {
  purple: VIOLET_TONE,
  green: VIOLET_TONE,
  blue: VIOLET_TONE,
  orange: VIOLET_TONE,
  sky: VIOLET_TONE,
  indigo: VIOLET_TONE,
  rose: VIOLET_TONE,
  slate: {
    soft: "bg-slate-100 dark:bg-white/10",
    text: "text-slate-500 dark:text-slate-300",
    stroke: "#64748B",
    tile: "bg-slate-50 border-slate-200/70 hover:border-slate-300 dark:bg-white/5 dark:border-white/10",
  },
};

/* ------------------------------------------------------------------ */
/* Solid (filled) icon set — bold glyphs for dashboard cards           */
/* `--icon-cut` is the knock-out colour used for inner details.        */
/* ------------------------------------------------------------------ */
type IconProps = { size?: number; className?: string };
const CUT = "var(--icon-cut,#fff)";
function solid(children: React.ReactNode) {
  return React.memo(function SolidIcon({ size = 20, className = "" }: IconProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="currentColor"
        className={className}
        aria-hidden="true"
      >
        {children}
      </svg>
    );
  });
}
const IcUsers = solid(
  <>
    <circle cx="9" cy="7.5" r="4" />
    <path d="M1.8 20.2C1.8 16.2 5 13 9 13s7.2 3.2 7.2 7.2V21H1.8z" />
    <circle cx="17" cy="8.5" r="3" opacity=".7" />
    <path
      d="M17.6 13.2c-.8 0-1.5.1-2.2.4 1.5 1.5 2.4 3.6 2.5 5.9V21h4.3v-1.2c0-3.6-2-6.6-4.6-6.6z"
      opacity=".7"
    />
  </>,
);
const IcUserCheck = solid(
  <>
    <circle cx="9.5" cy="7.5" r="4" />
    <path d="M2.5 21v-.8C2.5 16.2 5.6 13 9.5 13c1.6 0 3 .5 4.2 1.4L11.6 21z" />
    <path
      d="m14.5 18 2.2 2.2L21.5 15.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>,
);
const IcUserPlus = solid(
  <>
    <circle cx="9" cy="7.5" r="4" />
    <path d="M2 21v-.8C2 16.2 5.1 13 9 13s7 3.2 7 7.2v.8z" />
    <path
      d="M19.5 7.5v6M16.5 10.5h6"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
    />
  </>,
);
const IcEuro = solid(
  <>
    <circle cx="12" cy="12" r="10" />
    <path
      d="M15.6 8.4a4.6 4.6 0 1 0 0 7.2M6.8 10.6h6.4M6.8 13.4h6.4"
      fill="none"
      stroke={CUT}
      strokeWidth="2"
      strokeLinecap="round"
    />
  </>,
);
/** Heavy € glyph (no container) for round badges. */
const IcEuroGlyph = solid(
  <path
    d="M17.5 6.2a7 7 0 1 0 0 11.6M4.5 10.2h9.5M4.5 13.8h9.5"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.9"
    strokeLinecap="round"
  />,
);
const IcFunnel = solid(
  <path d="M3 4.6A1.6 1.6 0 0 1 4.6 3h14.8A1.6 1.6 0 0 1 21 4.6c0 .4-.16.8-.44 1.1L14.2 12.6v6.2a1 1 0 0 1-.55.9l-3 1.6a1 1 0 0 1-1.45-.9v-7.8L3.44 5.7A1.6 1.6 0 0 1 3 4.6z" />,
);
const IcWebsite = solid(
  <>
    <rect x="2.5" y="3" width="19" height="18" rx="3" />
    <path d="M2.5 9h19M9.5 9v12" fill="none" stroke={CUT} strokeWidth="1.9" />
    <circle cx="6" cy="6" r="1" fill={CUT} />
    <circle cx="9" cy="6" r="1" fill={CUT} />
  </>,
);
const IcBag = solid(
  <>
    <path
      d="M8.3 8V6.7a3.7 3.7 0 0 1 7.4 0V8"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <path d="M4.8 7.5h14.4a1 1 0 0 1 1 .93l.86 11.4A2 2 0 0 1 19.06 22H4.94a2 2 0 0 1-2-2.17l.86-11.4a1 1 0 0 1 1-.93z" />
    <circle cx="8.6" cy="11" r="1.1" fill={CUT} />
    <circle cx="15.4" cy="11" r="1.1" fill={CUT} />
  </>,
);
const IcBagPlus = solid(
  <>
    <path
      d="M8.3 8V6.7a3.7 3.7 0 0 1 7.4 0V8"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <path d="M4.8 7.5h14.4a1 1 0 0 1 1 .93l.86 11.4A2 2 0 0 1 19.06 22H4.94a2 2 0 0 1-2-2.17l.86-11.4a1 1 0 0 1 1-.93z" />
    <path
      d="M12 11.6v6.2M8.9 14.7h6.2"
      fill="none"
      stroke={CUT}
      strokeWidth="2.1"
      strokeLinecap="round"
    />
  </>,
);
const IcSend = solid(
  <>
    <path d="M21.5 2.5a1 1 0 0 0-1.05-.23L3.3 8.5a1 1 0 0 0-.07 1.86l7.1 3.3 3.3 7.1a1 1 0 0 0 1.86-.07l6.24-17.15a1 1 0 0 0-.23-1.04z" />
    <path
      d="M10.6 13.4 20.6 3.4"
      fill="none"
      stroke={CUT}
      strokeWidth="1.7"
      strokeLinecap="round"
    />
  </>,
);
const IcCalendar = solid(
  <>
    <path
      d="M8 2.5v3.5M16 2.5v3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
    />
    <rect x="3" y="4.5" width="18" height="17" rx="3" />
    <path d="M3 10h18" fill="none" stroke={CUT} strokeWidth="1.7" />
    <g fill={CUT}>
      <circle cx="8" cy="14" r="1.2" />
      <circle cx="12" cy="14" r="1.2" />
      <circle cx="16" cy="14" r="1.2" />
      <circle cx="8" cy="17.6" r="1.2" />
      <circle cx="12" cy="17.6" r="1.2" />
    </g>
  </>,
);
const IcCalendarPlus = solid(
  <>
    <path
      d="M8 2.5v3.5M16 2.5v3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
    />
    <rect x="3" y="4.5" width="18" height="17" rx="3" />
    <path d="M3 10h18" fill="none" stroke={CUT} strokeWidth="1.7" />
    <path
      d="M12 12.6v5.8M9.1 15.5h5.8"
      fill="none"
      stroke={CUT}
      strokeWidth="2.1"
      strokeLinecap="round"
    />
  </>,
);
const IcEllipsis = solid(
  <>
    <circle cx="5" cy="12" r="2.3" />
    <circle cx="12" cy="12" r="2.3" />
    <circle cx="19" cy="12" r="2.3" />
  </>,
);
const IcWorkflow = solid(
  <>
    <rect x="2.5" y="2.5" width="9" height="9" rx="2.5" />
    <rect x="12.5" y="12.5" width="9" height="9" rx="2.5" />
    <path
      d="M7 11.5v2.5a3 3 0 0 0 3 3h2.5M17 12.5V10a3 3 0 0 0-3-3h-2.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
  </>,
);
const IcTarget = solid(
  <>
    <circle
      cx="12"
      cy="12"
      r="9"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
    />
    <circle cx="12" cy="12" r="5" />
    <circle cx="12" cy="12" r="1.8" fill={CUT} />
  </>,
);
const IcZap = solid(
  <path d="M13.4 2.2a.6.6 0 0 1 1 .55L13 10h6.4a.6.6 0 0 1 .47.97l-9.3 10.83a.6.6 0 0 1-1.04-.53L11 14H4.6a.6.6 0 0 1-.47-.97z" />,
);
const IcWallet = solid(
  <>
    <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4H17a1 1 0 0 1 1 1v2h1a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6.5A2.5 2.5 0 0 1 4 18.5z" />
    <circle cx="16.5" cy="14" r="1.5" fill={CUT} />
  </>,
);
const IcGlobe = solid(
  <>
    <circle cx="12" cy="12" r="10" />
    <path
      d="M2.5 12h19M12 2.2c2.6 2.7 3.9 6 3.9 9.8s-1.3 7.1-3.9 9.8M12 2.2C9.4 4.9 8.1 8.2 8.1 12s1.3 7.1 3.9 9.8"
      fill="none"
      stroke={CUT}
      strokeWidth="1.5"
    />
  </>,
);

/* ------------------------------------------------------------------ */
/* Static navigation & action descriptors                              */
/* ------------------------------------------------------------------ */
type IconC = React.ComponentType<IconProps>;

const QUICK_ACTIONS: { label: string; module: string; icon: IconC; tone: Tone; to: string }[] =
  [
    {
      label: "Create Funnel",
      module: "funnels",
      icon: IcFunnel,
      tone: "purple",
      to: "/dashboard/funnels/new",
    },
    {
      label: "Create Website",
      module: "funnels",
      icon: IcWebsite,
      tone: "purple",
      to: "/dashboard/websites?action=new",
    },
    {
      label: "Add Product",
      module: "products",
      icon: IcBagPlus,
      tone: "purple",
      to: "/dashboard/products-payments/products/new",
    },
    {
      label: "New Campaign",
      module: "follow-up",
      icon: IcSend,
      tone: "purple",
      to: "/dashboard/automation?tab=campaigns&action=new",
    },
    {
      label: "Add Contact",
      module: "contacts",
      icon: IcUserPlus,
      tone: "purple",
      to: "/dashboard/contacts?action=new",
    },
    {
      label: "Book Appointment",
      module: "booking",
      icon: IcCalendarPlus,
      tone: "purple",
      to: "/dashboard/booking/appointments/new?returnTo=bookings",
    },
  ];

const TOOLS: {
  name: string;
  meta: string;
  icon: IconC;
  tone: Tone;
  to: string;
  module: string;
}[] = [
  {
    name: "Funnels",
    meta: "Open workspace",
    icon: IcFunnel,
    tone: "purple",
    to: "/dashboard/funnels",
    module: "funnels",
  },
  {
    name: "Websites",
    meta: "Open workspace",
    icon: IcWebsite,
    tone: "purple",
    to: "/dashboard/websites",
    module: "funnels",
  },
  {
    name: "CRM & Leads",
    meta: "Open workspace",
    icon: IcUsers,
    tone: "purple",
    to: "/dashboard/crm",
    module: "crm",
  },
  {
    name: "Calendars",
    meta: "Open workspace",
    icon: IcCalendar,
    tone: "purple",
    to: "/dashboard/booking",
    module: "booking",
  },
  {
    name: "Products",
    meta: "Open workspace",
    icon: IcBag,
    tone: "purple",
    to: "/dashboard/products",
    module: "products",
  },
  {
    name: "Automations",
    meta: "Open workspace",
    icon: IcWorkflow,
    tone: "purple",
    to: "/dashboard/follow-up",
    module: "follow-up",
  },
];

/* ------------------------------------------------------------------ */
/* Small building blocks                                               */
/* ------------------------------------------------------------------ */
const IconTile = React.memo(function IconTile({
  icon: Icon,
  tone,
  size = "md",
}: {
  icon: IconC;
  tone: Tone;
  size?: "xs" | "sm" | "md";
}) {
  const t = TONES[tone];
  const box =
    size === "xs"
      ? "h-6 w-6 rounded-md"
      : size === "sm"
        ? "h-9 w-9 rounded-xl"
        : "h-10 w-10 rounded-xl";
  return (
    <span
      className={`grid shrink-0 place-items-center ${box} ${t.soft} ${t.text}`}
    >
      <Icon size={size === "xs" ? 13 : size === "sm" ? 16 : 20} />
    </span>
  );
});

const SectionHeader = React.memo(function SectionHeader({
  title,
  subtitle,
  action,
  onAction,
  variant = "link",
}: {
  title: string;
  subtitle?: string;
  action?: string;
  onAction?: () => void;
  variant?: "link" | "button";
}) {
  useUILanguage();
  const isRtl = uiDirection() === "rtl";
  const ActionArrow = isRtl ? ArrowLeft : ArrowRight;
  return (
    <div className="flex items-center justify-between gap-2 shrink-0">
      <div className="min-w-0 text-start">
        <h2 className={`text-[13px] font-semibold tracking-tight leading-none ${H}`}>{localizeNode(title)}</h2>
        {localizeNode(subtitle && (
          <p className={`truncate text-[10.5px] leading-tight mt-0.5 ${MUTED}`}>{localizeNode(subtitle)}</p>
        ))}
      </div>
      {localizeNode(action &&
        (variant === "button" ? (
          <button
            type="button"
            onClick={onAction}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-purple-100 bg-white px-2 py-0.5 text-[11px] font-semibold text-[#7C3AED] transition hover:border-purple-200 hover:bg-purple-50 dark:border-purple-500/30 dark:bg-transparent dark:text-purple-300 dark:hover:bg-purple-500/10"
          >
            {localizeNode(action)}
            <ActionArrow size={11} />
          </button>
        ) : (
          <button
            type="button"
            onClick={onAction}
            className="group inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[#7C3AED] transition hover:text-[#6D28D9] dark:text-purple-300 dark:hover:text-purple-200"
          >
            {localizeNode(action)}
            <ActionArrow
              size={11}
              className={`transition-transform ${isRtl ? "group-hover:-translate-x-0.5" : "group-hover:translate-x-0.5"}`}
            />
          </button>
        )))}
    </div>
  );
});

/** Smooth sparkline (Catmull-Rom → cubic Bézier) with soft gradient fill. */
const Sparkline = React.memo(function Sparkline({
  points,
  color,
  className = "",
}: {
  points: number[];
  color: string;
  className?: string;
}) {
  const id = React.useId().replace(/:/g, "");
  const w = 120,
    h = 48,
    pad = 4;
  const d = React.useMemo(() => {
    if (!points.length) return `M0,${h - pad}`;
    if (points.length === 1) return `M0,${h / 2} L${w},${h / 2}`;
    const max = Math.max(...points),
      min = Math.min(...points);
    const xy = points.map((p, i) => [
      (i / (points.length - 1)) * w,
      h - pad - ((p - min) / (max - min || 1)) * (h - pad * 2),
    ]);
    let path = `M${xy[0][0]},${xy[0][1]}`;
    for (let i = 0; i < xy.length - 1; i++) {
      const p0 = xy[i - 1] ?? xy[i],
        p1 = xy[i],
        p2 = xy[i + 1],
        p3 = xy[i + 2] ?? p2;
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      path += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
    }
    return path;
  }, [points]);
  return (
    <svg
      style={{ direction: 'ltr' }}
      viewBox={`0 0 ${w} ${h}`}
      className={className}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`spark-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L${w},${h} L0,${h} Z`} fill={`url(#spark-${id})`} />
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth="2.4"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
});

const ProgressRing = React.memo(function ProgressRing({ value }: { value: number }) {
  const r = 9,
    c = 2 * Math.PI * r;
  return (
    <span className="relative grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#efeaff] dark:bg-purple-500/20">
      <svg
        viewBox="0 0 24 24"
        className="absolute inset-0 -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx="12"
          cy="12"
          r={r}
          fill="none"
          stroke="var(--ws-accent, #7C3AED)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value / 100)}
          className="transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <IcTarget size={10} className="text-[#7C3AED] dark:text-purple-300" />
    </span>
  );
});

/** Round tinted badge used by the hero stat pills. */
const RoundBadge = React.memo(function RoundBadge({
  icon: Icon,
  className,
}: {
  icon: IconC;
  className: string;
}) {
  return (
    <span
      className={`grid h-5 w-5 shrink-0 place-items-center rounded-full ${className}`}
    >
      <Icon size={11} />
    </span>
  );
});

/* ------------------------------------------------------------------ */
/* Floating "Create New" quick-create menu (compact)                   */
/* ------------------------------------------------------------------ */
const CREATE_ITEMS: {
  label: string;
  icon: IconC;
  to: string;
  module: string;
}[] = [
  {
    label: "Funnel",
    icon: IcFunnel,
    to: "/dashboard/funnels?action=new",
    module: "funnels",
  },
  {
    label: "Website",
    icon: IcWebsite,
    to: "/dashboard/websites?action=new",
    module: "funnels",
  },
  {
    label: "Product",
    icon: IcBag,
    to: "/dashboard/products-payments/products/new",
    module: "products",
  },
  {
    label: "Campaign",
    icon: IcSend,
    to: "/dashboard/automation?tab=campaigns&action=new",
    module: "follow-up",
  },
  {
    label: "Contact",
    icon: IcUsers,
    to: "/dashboard/contacts?action=new",
    module: "contacts",
  },
];

const CreateNewMenu = React.memo(function CreateNewMenu() {
  useUILanguage();
  const navigate = useNavigate();
  const { isViewer, canWrite } = useWorkspaceAccess();
  const visibleItems = React.useMemo(
    () => (isViewer ? [] : CREATE_ITEMS.filter(item => canWrite(item.module))),
    [isViewer, canWrite],
  );
  const [open, setOpen] = React.useState(false);
  const menuRef = React.useRef<HTMLElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  if (isViewer || visibleItems.length === 0) return null;

  return (
    <nav
      ref={menuRef}
      aria-label={translateText("Create new")}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }}
      className="hero-create-menu relative shrink-0"
    >
      <button
        type="button"
        ref={triggerRef}
        id="hero-create-new"
        aria-expanded={open}
        aria-controls="hero-create-list"
        onClick={() => setOpen((o) => !o)}
        className="group inline-flex items-center justify-center gap-2 rounded-xl border border-white/90 bg-white/95 px-3.5 py-2 text-xs font-semibold text-[#18143b] shadow-[0_6px_18px_-6px_rgba(30,27,75,0.4)] backdrop-blur-sm transition-colors hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#6D28D9] dark:border-white/15 dark:bg-[#0f1428]/95 dark:text-white dark:hover:bg-[#151c36]"
      >
        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-[#7C3AED] text-white shadow-[0_2px_6px_rgba(124,58,237,0.45)]">
          <Plus size={12.5} strokeWidth={2.8} />
        </span>
        <span className="whitespace-nowrap text-[12.5px] font-bold">{translateText("Create New")}</span>
        <ChevronDown
          size={13}
          className={`shrink-0 text-slate-500 dark:text-slate-300 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>
      <div
        id="hero-create-list"
        aria-hidden={!open}
        className={`grid transition-all duration-200 ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none"}`}
      >
        <ul className="min-h-0 space-y-0.5 overflow-hidden p-1">
          {localizeNode(visibleItems.map((item) => (
            <li key={item.label}>
              <button
                type="button"
                id={`hero-create-${item.label.toLowerCase()}`}
                onClick={() => {
                  setOpen(false);
                  navigate(item.to);
                }}
                tabIndex={open ? 0 : -1}
                className="group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#7C3AED] dark:text-slate-200 dark:hover:bg-white/[0.08] dark:hover:text-white"
              >
                <span
                  className="gos-create-icon grid h-6 w-6 shrink-0 place-items-center rounded-md bg-[#f3efff] text-[#7C3AED] dark:bg-purple-500/15 dark:text-purple-300"
                >
                  <item.icon size={12} />
                </span>
                <span className="flex-1 text-[12.5px] font-medium leading-normal">{translateText(item.label)}</span>
              </button>
            </li>
          )))}
        </ul>
      </div>
    </nav>
  );
});

/* ------------------------------------------------------------------ */
/* Sections                                                            */
/* ------------------------------------------------------------------ */
const HeroBanner = React.memo(function HeroBanner({
  leadsCount,
  revenue,
  money,
  conversations,
}: {
  leadsCount: number;
  revenue: number;
  money: (amount: number) => string;
  conversations: readonly Conversation[];
}) {
  const phoenix = usePhoenixBrand();
  const language = useUILanguage();
  const userName = useSelector((state: RootState) => state.auth.user?.name || 'Mohamed');
  const statsReady = useStreamReady(HERO_RESOURCES);
  const activeCampaignsCount = React.useMemo(
    () => conversations.filter(thread => thread.aiAutoReply && !thread.takenOver).length,
    [conversations],
  );
  const pills = React.useMemo(
    () => [
      {
        key: "goal",
        node: <ProgressRing value={0} />,
        title: "—",
        sub: "monthly goal",
      },
      {
        key: "leads",
        node: (
          <RoundBadge
            icon={IcUsers}
            className="bg-[#f3efff] text-[#7C3AED] dark:bg-purple-500/20 dark:text-purple-300"
          />
        ),
        title: String(leadsCount),
        sub: "leads",
      },
      {
        key: "revenue",
        node: (
          <RoundBadge
            icon={IcEuroGlyph}
            className="bg-[#f3efff] text-[#7C3AED] dark:bg-purple-500/20 dark:text-purple-300"
          />
        ),
        title: money(revenue),
        sub: "revenue",
      },
      {
        key: "campaigns",
        node: (
          <RoundBadge
            icon={IcZap}
            className="bg-[#f3efff] text-[#7C3AED] dark:bg-purple-500/20 dark:text-purple-300"
          />
        ),
        title: String(activeCampaignsCount) + " active",
        sub: "campaigns",
      },
    ],
    [leadsCount, revenue, money, activeCampaignsCount],
  );
  return (
    <section
      aria-labelledby="dash-greeting"
      data-dashboard-section="hero"
      className="relative z-30 shrink-0 rounded-xl border border-[#e3dbff] shadow-[0_1px_3px_rgba(15,23,42,0.06)] dark:border-white/10 min-h-[62px]"
    >
      {/* Original purple mountain & forest silhouette artwork strictly at logical end behind "+ Create New" */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-xl">
        <div className="gos-hero-art-layer">
          <img
            src="/dashboard/hero-landscape.png"
            alt=""
            className="gos-hero-art-img"
          />
        </div>
        <div className="gos-hero-scrim" />
      </div>

      {/* Single compact executive horizontal row with crisp artwork separation */}
      <div className="relative z-10 flex flex-col gap-2 px-3.5 py-2 sm:px-4 lg:flex-row lg:items-center lg:justify-between">
        {/* Start: Greeting + compact subtitle */}
        <div className="min-w-0 shrink text-start">
          <h1
            id="dash-greeting"
            className="truncate text-[16px] font-extrabold leading-tight tracking-tight text-slate-900 sm:text-[17.5px] dark:text-white"
          >
            {language.startsWith('ar') ? 'صباح الخير، ' : translateText("Good morning, ")}
            <span>{userName}</span>
          </h1>
          <p className="mt-0.5 truncate text-[11px] font-medium text-slate-600 dark:text-slate-300">
            {phoenix?.brand.tagline || phoenix?.brand.description || translateText("Here’s what’s happening with your business today.")}
          </p>
        </div>

        {/* Center/End: 4 high-contrast frosted stat chips separated from the forest zone + Create New CTA over artwork */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 lg:justify-end">
          <div className="flex flex-wrap items-center gap-1.5">
            {localizeNode(pills.map((p) => (
              <div
                key={p.key}
                className="flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white/95 px-2.5 py-1 shadow-[0_1px_3px_rgba(15,23,42,0.08)] backdrop-blur-sm dark:border-white/15 dark:bg-slate-900/95"
              >
                {localizeNode(p.node)}
                <div className="leading-none text-start">
                  <span
                    dir={p.key === 'revenue' ? 'ltr' : undefined}
                    className="block whitespace-nowrap text-[11.5px] font-bold tabular-nums text-slate-900 dark:text-white"
                  >
                    {statsReady || p.key === 'goal' ? localizeNode(p.title) : <span aria-hidden="true" className={`${SKELETON_BAR} h-2.5 w-8`} />}
                  </span>
                  <span className="mt-0.5 block whitespace-nowrap text-[9.5px] font-medium text-slate-600 dark:text-slate-300">
                    {localizeNode(p.sub)}
                  </span>
                </div>
              </div>
            )))}
          </div>
          <div className="relative z-20 flex shrink-0 items-center lg:ps-3">
            <CreateNewMenu />
          </div>
        </div>
      </div>
    </section>
  );
});

const KpiRow = React.memo(function KpiRow({
  leadsCount,
  revenue,
  customers,
  activeBookingsCount,
  money,
  daily,
}: {
  leadsCount: number;
  revenue: number;
  customers: number;
  activeBookingsCount: number;
  money: (amount: number) => string;
  daily: readonly { date: string; label: string; revenue: number; events: number }[];
}) {
  const reducedMotion = useReducedMotion();
  const eventPoints = React.useMemo(() => daily.map(day => day.events), [daily]);
  const revenuePoints = React.useMemo(() => daily.map(day => day.revenue), [daily]);
  const kpis = React.useMemo(
    () => [
      { label: 'Total Leads', value: String(leadsCount), icon: IcUsers, tone: 'purple' as Tone, change: '—', points: eventPoints },
      { label: 'Verified Revenue', value: money(revenue), icon: IcEuro, tone: 'purple' as Tone, change: '—', points: revenuePoints },
      { label: 'Active Customers', value: String(customers), icon: IcUserCheck, tone: 'purple' as Tone, change: '—', points: eventPoints },
      { label: 'Bookings', value: String(activeBookingsCount), icon: IcCalendar, tone: 'purple' as Tone, change: '—', points: eventPoints },
    ],
    [leadsCount, revenue, customers, activeBookingsCount, money, eventPoints, revenuePoints],
  );
  useUILanguage();
  return (
    <section
      aria-label={translateText("Key metrics")}
      data-dashboard-section="metrics"
      className="grid grid-cols-2 lg:grid-cols-4 gap-2 shrink-0"
    >
      {/* 4 distinct cohesive KPI mini-cards (~60px tall) with snug sparklines */}
      {localizeNode(kpis.map((k) => (
        <article
          key={k.label}
          className={`${CARD} group flex items-center justify-between gap-2.5 px-3 py-2 min-w-0 transition-colors hover:border-[#7C3AED]/35 dark:hover:border-purple-400/30`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#f3efff] text-[#7C3AED] dark:bg-purple-500/15 dark:text-purple-300">
              <k.icon size={15} />
            </span>
            <div className="min-w-0 text-start">
              <span className="block truncate text-[11px] font-medium leading-tight text-slate-600 dark:text-slate-300">
                {localizeNode(k.label)}
              </span>
              <div className="mt-0.5 flex items-baseline gap-1.5 min-w-0">
                <span
                  dir="ltr"
                  className={`truncate text-[18px] font-extrabold tracking-tight leading-none tabular-nums ${H}`}
                >
                  {localizeNode(k.value)}
                </span>
                {k.change && k.change !== '—' && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-[10px] text-emerald-600 dark:text-emerald-400 leading-none tabular-nums">
                    <ArrowUp size={9} strokeWidth={2.8} />
                    {localizeNode(k.change)}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div
            dir="ltr"
            aria-hidden="true"
            className={`sparkline-wrap hidden sm:block shrink-0 h-7 w-[68px] xl:w-[80px] ${reducedMotion ? "" : "transition-transform duration-200 group-hover:scale-[1.04]"}`}
          >
            <Sparkline
              points={k.points}
              color={TONES[k.tone].stroke}
              className="sparkline pointer-events-none block h-full w-full"
            />
          </div>
        </article>
      )))}
    </section>
  );
});

const QuickActions = React.memo(function QuickActions() {
  useUILanguage();
  const navigate = useNavigate();
  const { isViewer, canWrite } = useWorkspaceAccess();
  const visibleActions = React.useMemo(
    () => (isViewer ? [] : QUICK_ACTIONS.filter(a => canWrite(a.module))),
    [isViewer, canWrite],
  );
  if (!visibleActions.length) return null;
  return (
    <section
      data-dashboard-section="quick-actions"
      aria-label={translateText("Quick Actions")}
      className="gos-quick-actions-bar shrink-0"
    >
      <div className="flex items-center gap-2 min-w-0">
        <div className="hidden sm:flex items-center gap-1.5 shrink-0 pe-2 border-e border-slate-300/70 dark:border-white/10">
          <span className="h-3 w-[3px] rounded-full bg-[#7C3AED]" aria-hidden="true" />
          <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap text-slate-700 dark:text-slate-200">
            {translateText("Quick Actions")}
          </span>
        </div>
        <div className="flex flex-1 items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {localizeNode(visibleActions.map((a) => (
            <button
              key={a.label}
              id={`quick-${a.label.toLowerCase().replace(/\s+/g, "-")}`}
              type="button"
              onPointerEnter={() => void preloadUserRoute(a.to)}
              onFocus={() => void preloadUserRoute(a.to)}
              onClick={() => React.startTransition(() => navigate(a.to))}
              className="group gos-quick-action inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-slate-700 whitespace-nowrap shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors hover:border-[#A78BFA] hover:bg-[#f6f3ff] hover:text-[#6D28D9] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]/50 dark:border-white/10 dark:bg-[#13172b] dark:text-slate-200 dark:hover:border-purple-400/45 dark:hover:bg-purple-500/15 dark:hover:text-purple-200"
            >
              <span className="gos-qa-icon grid h-4 w-4 shrink-0 place-items-center text-[#7C3AED] transition-colors group-hover:text-[#6D28D9] dark:text-purple-300 dark:group-hover:text-purple-200">
                <a.icon size={12.5} />
              </span>
              <span className="whitespace-nowrap leading-none" title={translateText(a.label)}>
                {translateText(a.label)}
              </span>
            </button>
          )))}
        </div>
      </div>
    </section>
  );
});

const ToolsGrid = React.memo(function ToolsGrid() {
  useUILanguage();
  const isRtl = uiDirection() === "rtl";
  const TileChevron = isRtl ? ChevronLeft : ChevronRight;
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();
  const { canAccess } = useWorkspaceAccess();
  const visibleTools = React.useMemo(() => TOOLS.filter(t => canAccess(t.module)), [canAccess]);
  if (visibleTools.length === 0) return null;
  return (
    <section data-dashboard-section="tools" className={`${CARD} flex flex-col px-3.5 py-2.5 shrink-0`}>
      <SectionHeader
        title={translateText("Your Tools & Products")}
      />
      {/* Compact 2×3 launcher tiles (~128px total height so Recent Activity fits cleanly) */}
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        {localizeNode(visibleTools.map((t) => (
          <button
            key={t.name}
            type="button"
            onPointerEnter={() => void preloadUserRoute(t.to)}
            onFocus={() => void preloadUserRoute(t.to)}
            onClick={() => React.startTransition(() => navigate(t.to))}
            className={`group flex items-center gap-2 rounded-lg border border-slate-200/80 bg-slate-50/85 px-2.5 py-2 text-start transition-[border-color,background-color,transform] duration-150 hover:border-[#A78BFA] hover:bg-[#f6f3ff] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]/45 dark:border-white/10 dark:bg-slate-800/50 dark:hover:border-purple-400/40 dark:hover:bg-purple-500/15 ${reducedMotion ? "" : "hover:-translate-y-0.5"}`}
          >
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-[#efeaff] text-[#7C3AED] transition-colors group-hover:bg-[#7C3AED] group-hover:text-white dark:bg-purple-500/20 dark:text-purple-300 dark:group-hover:bg-[#7C3AED] dark:group-hover:text-white">
              <t.icon size={13} />
            </span>
            <span className="min-w-0 flex-1 truncate text-[11.5px] font-semibold leading-tight text-start text-slate-800 dark:text-slate-100">
              {localizeNode(t.name)}
            </span>
            <TileChevron
              size={12}
              className={`shrink-0 text-slate-500 transition-transform group-hover:text-[#7C3AED] dark:text-slate-400 dark:group-hover:text-purple-300 ${
                isRtl ? "group-hover:-translate-x-0.5" : "group-hover:translate-x-0.5"
              }`}
            />
          </button>
        )))}
      </div>
    </section>
  );
});

function formatActivityTime(ms: number, locale: string): string {
  const date = new Date(ms || Date.now());
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

const RecentActivity = React.memo(function RecentActivity({
  events,
}: {
  events: readonly BusinessEvent[];
}) {
  const lang = useUILanguage();
  const locale = lang.startsWith("ar")
    ? "ar-EG"
    : lang.startsWith("nl")
      ? "nl-NL"
      : lang.startsWith("de")
        ? "de-DE"
        : "en-US";
  const activityRows = React.useMemo(
    () => {
      // Parse each timestamp once and only format the rows that are actually shown;
      // sorting/formatting the full event history blocked the main thread on large workspaces.
      const ranked = events
        .map(event => ({ event, ms: parseTimestampMs(event.createdAt) }))
        .sort((a, b) => b.ms - a.ms)
        .slice(0, 4);
      return withUniqueListIds(ranked.map(({ event }) => event)).map((event, index) => ({
        id: event.id,
        text: eventLabel(event.type) + ' · ' + resourceLabel(event.resource),
        time: formatActivityTime(ranked[index].ms, locale),
        icon: IcZap,
        tone: 'purple' as Tone,
      }));
    },
    [events, locale]
  );
  const navigate = useNavigate();
  const onViewAll = React.useCallback(() => navigate("/dashboard/activity"), [navigate]);
  return (
    <section data-dashboard-section="activity" className={`${CARD} flex flex-col px-3.5 py-2.5 flex-1 min-h-[125px] overflow-hidden`}>
      <SectionHeader
        title={translateText("Recent Activity")}
        action="View All"
        onAction={onViewAll}
      />
      <div className="mt-2 flex-1 min-h-0 overflow-y-auto gos-thin-scroll pe-1">
        {!activityRows.length ? (
          <p className="py-2 text-xs text-slate-600 dark:text-slate-400">
            {translateText("No activity yet. Your recent changes will appear here.")}
          </p>
        ) : (
          <ol className="relative space-y-2 ps-4 before:pointer-events-none before:absolute before:inset-y-1.5 before:start-[5px] before:w-px before:bg-slate-200 dark:before:bg-white/10">
            {activityRows.slice(0, 4).map((a, idx) => (
              <li key={a.id} className="relative flex items-center justify-between gap-2 py-0.5 min-w-0">
                <span
                  aria-hidden="true"
                  className={`absolute -start-[14px] top-1/2 -translate-y-1/2 h-2 w-2 rounded-full ring-2 ring-white dark:ring-[#13172b] ${
                    idx === 0
                      ? "bg-[#7C3AED] dark:bg-purple-400"
                      : "bg-slate-400/70 dark:bg-slate-500"
                  }`}
                />
                <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium leading-tight text-start text-slate-700 dark:text-slate-200">
                  {localizeNode(a.text)}
                </span>
                <time
                  dir="auto"
                  className="shrink-0 whitespace-nowrap text-[10.5px] font-medium text-slate-500 dark:text-slate-400 tabular-nums"
                >
                  {a.time}
                </time>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
});

const RankBadge = React.memo(function RankBadge({ n }: { n: number }) {
  return (
    <span
      className={`grid h-5 w-5 shrink-0 place-items-center rounded text-[10px] font-bold ${n === 1 ? "bg-[#efeaff] text-[#7C3AED] dark:bg-purple-500/15 dark:text-purple-300" : "text-slate-500 dark:text-slate-400"}`}
    >
      {n}
    </span>
  );
});

const DashboardThumb = React.memo(function DashboardThumb({
  src,
  alt,
  fallbackIcon: FallbackIcon,
  className,
}: {
  src?: string;
  alt: string;
  fallbackIcon: IconC;
  className: string;
}) {
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <span className={`grid place-items-center bg-[#f3efff] text-[#7C3AED] dark:bg-purple-500/15 dark:text-purple-300 ${className}`}>
        <FallbackIcon size={12} />
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`object-cover block ${className}`}
    />
  );
});

const TopPerformanceShowcase = React.memo(function TopPerformanceShowcase({
  events,
  products,
  paid,
  currency,
  money,
}: {
  events: readonly BusinessEvent[];
  products: readonly Product[];
  paid: readonly VerifiedTransaction[];
  currency: string;
  money: (amount: number) => string;
}) {
  useUILanguage();
  const navigate = useNavigate();
  const { canAccess } = useWorkspaceAccess();
  const canViewFunnels = canAccess('funnels');
  const canViewProducts = canAccess('products');
  const [activeTab, setActiveTab] = React.useState<'funnels' | 'products'>('funnels');

  const assets = useEntities<Asset>('assets');
  const funnels = React.useMemo(() => {
    const leadCounts = new Map<string, number>();
    for (const event of events) {
      if (event.type === 'lead.captured' && event.resourceId) {
        leadCounts.set(event.resourceId, (leadCounts.get(event.resourceId) ?? 0) + 1);
      }
    }
    return assets
      .filter(asset => asset.kind === 'funnel')
      .map(asset => ({
        id: asset.id,
        name: asset.name,
        leads: leadCounts.get(asset.id) ?? 0,
        conv: '—',
        trend: 0,
        img: asset.image,
      }));
  }, [assets, events]);

  const topProducts = React.useMemo(() => {
    const totals = new Map<string, { sales: number; rev: number }>();
    for (const order of paid) {
      if (!order.productId) continue;
      const entry = totals.get(order.productId) ?? { sales: 0, rev: 0 };
      entry.sales += 1;
      if (order.currency === currency && typeof order.amount === 'number') entry.rev += order.amount;
      totals.set(order.productId, entry);
    }
    return products
      .map(product => {
        const entry = totals.get(product.id) ?? { sales: 0, rev: 0 };
        return { id: product.id, name: product.name, sales: entry.sales, revenue: money(entry.rev), img: product.image ?? '' };
      })
      .sort((a, b) => b.sales - a.sales);
  }, [products, paid, currency, money]);

  const onViewAll = React.useCallback(() => {
    navigate(activeTab === 'funnels' ? "/dashboard/funnels" : "/dashboard/products");
  }, [activeTab, navigate]);
  const showViewAll = activeTab === 'funnels' ? canViewFunnels : canViewProducts;
  const isRtl = uiDirection() === "rtl";
  const ViewAllArrow = isRtl ? ArrowLeft : ArrowRight;

  return (
    <section
      data-dashboard-section={activeTab === 'funnels' ? 'funnels' : 'products'}
      className={`${CARD} flex flex-col flex-1 min-h-0 overflow-hidden px-3.5 py-2.5`}
    >
      {/* Segmented Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-100 dark:border-white/[0.07] shrink-0">
        <div
          role="tablist"
          aria-label={translateText("Top Funnels")}
          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-white/[0.06]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'funnels'}
            onClick={() => setActiveTab('funnels')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11.5px] font-semibold transition-colors ${
              activeTab === 'funnels'
                ? "bg-white text-slate-900 shadow-sm dark:bg-[#1e2340] dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            <IcFunnel size={11} className={activeTab === 'funnels' ? "text-[#7C3AED] dark:text-purple-300" : "opacity-75"} />
            <span>{translateText("Top Funnels")}</span>
            <span className="rounded bg-slate-100 px-1 py-0.5 text-[9.5px] font-bold tabular-nums text-slate-700 dark:bg-white/[0.08] dark:text-slate-300">
              {funnels.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'products'}
            onClick={() => setActiveTab('products')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11.5px] font-semibold transition-colors ${
              activeTab === 'products'
                ? "bg-white text-slate-900 shadow-sm dark:bg-[#1e2340] dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            <IcBag size={11} className={activeTab === 'products' ? "text-[#7C3AED] dark:text-purple-300" : "opacity-75"} />
            <span>{translateText("Top Products")}</span>
            <span className="rounded bg-slate-100 px-1 py-0.5 text-[9.5px] font-bold tabular-nums text-slate-700 dark:bg-white/[0.08] dark:text-slate-300">
              {topProducts.length}
            </span>
          </button>
        </div>

        {showViewAll && (
          <button
            type="button"
            onClick={onViewAll}
            className="group inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[#7C3AED] transition-colors hover:text-[#6D28D9] dark:text-purple-300"
          >
            <span>{translateText("View All")}</span>
            <ViewAllArrow
              size={11}
              className={`transition-transform ${isRtl ? "group-hover:-translate-x-0.5" : "group-hover:translate-x-0.5"}`}
            />
          </button>
        )}
      </div>

      {/* Internally scrollable compact list body so zero rows clip on shorter laptops */}
      <div className="mt-1 flex-1 min-h-0 overflow-y-auto gos-thin-scroll pe-0.5">
        {activeTab === 'funnels' ? (
          <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {!funnels.length ? (
              <li className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                {translateText("Create your first funnel to see its results here.")}
              </li>
            ) : (
              funnels.slice(0, 6).map((f, i) => {
                const up = f.trend >= 0;
                return (
                  <li
                    key={f.id || f.name}
                    className="flex items-center gap-2.5 py-1.5 transition-colors hover:bg-slate-50/90 dark:hover:bg-white/[0.03] rounded-lg px-2"
                  >
                    <RankBadge n={i + 1} />
                    <span className="relative h-8 w-8 shrink-0 overflow-hidden rounded-lg ring-1 ring-slate-200/80 dark:ring-white/10">
                      <DashboardThumb
                        src={f.img}
                        alt={formatDisplayMessage('{{0}} preview', f.name)}
                        fallbackIcon={IcFunnel}
                        className="h-full w-full"
                      />
                      <span
                        className={`absolute end-0.5 top-0.5 h-1.5 w-1.5 rounded-full ring-2 ring-white/90 ${up ? "bg-emerald-400" : "bg-amber-400"}`}
                        title={translateText(up ? "Performing well" : "Needs attention")}
                      />
                    </span>
                    <span className="flex-1 min-w-0 leading-tight text-start">
                      <span className={`block truncate text-[12px] font-semibold ${H}`}>
                        {f.name}
                      </span>
                      <span className={`block truncate text-[10.5px] mt-0.5 tabular-nums ${MUTED}`}>
                        {localizeNode(f.leads)}{translateText(" Leads")}{localizeNode(" ")}
                        <span className="mx-1 text-slate-300 dark:text-slate-600">·</span> {localizeNode(f.conv)}{localizeNode(" ")}{translateText("Conv.")}
                      </span>
                    </span>
                    <span
                      dir="ltr"
                      className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular-nums ${
                        up
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300"
                      }`}
                    >
                      {up ? <ArrowUp size={9.5} strokeWidth={2.5} /> : <ArrowDown size={9.5} strokeWidth={2.5} />}
                      {localizeNode(Math.abs(f.trend))}%
                    </span>
                  </li>
                );
              })
            )}
          </ul>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {!topProducts.length ? (
              <li className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                {translateText("Create a product to start tracking sales.")}
              </li>
            ) : (
              topProducts.slice(0, 6).map((p, i) => (
                <li
                  key={p.id || p.name}
                  className="flex items-center gap-2.5 py-1.5 transition-colors hover:bg-slate-50/90 dark:hover:bg-white/[0.03] rounded-lg px-2"
                >
                  <RankBadge n={i + 1} />
                  <DashboardThumb
                    src={p.img}
                    alt={p.name}
                    fallbackIcon={IcBag}
                    className="h-8 w-8 shrink-0 rounded-lg ring-1 ring-slate-200/80 dark:ring-white/10"
                  />
                  <span className="flex-1 min-w-0 leading-tight text-start">
                    <span className={`block truncate text-[12px] font-semibold ${H}`}>
                      {p.name}
                    </span>
                    <span className={`block truncate text-[10.5px] mt-0.5 tabular-nums ${MUTED}`}>
                      {localizeNode(p.sales)}{translateText(" sales")}
                    </span>
                  </span>
                  <span dir="ltr" className={`shrink-0 text-[12px] font-bold tabular-nums ${H}`}>
                    {localizeNode(p.revenue)}
                  </span>
                </li>
              ))
            )}
          </ul>
        )}
      </div>
    </section>
  );
});

/* ------------------------------------------------------------------ */
/* Streaming: the shell renders immediately; each card swaps its       */
/* skeleton for real content once its own collections have arrived.   */
/* ------------------------------------------------------------------ */
const STREAM_FALLBACK_MS = 8000;
function useStreamReady(resources: readonly string[]) {
  const ready = useWorkspaceResourcesReady(resources);
  const [expired, setExpired] = React.useState(false);
  React.useEffect(() => {
    if (ready) return;
    // Never trap a card behind a skeleton: an unreadable/slow collection falls back to its empty state.
    const timer = window.setTimeout(() => setExpired(true), STREAM_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [ready]);
  return ready || expired;
}

const SKELETON_BAR = "block rounded-md bg-slate-200/80 dark:bg-white/[0.08] animate-pulse motion-reduce:animate-none";

const CardSkeleton = React.memo(function CardSkeleton({ section, rows = 4, chart = false }: { section: string; rows?: number; chart?: boolean }) {
  return (
    <section
      data-dashboard-section={section}
      aria-hidden="true"
      className={`${CARD} gos-card-skeleton flex flex-col gap-2 p-3 h-full min-h-0 overflow-hidden`}
    >
      <span className={`${SKELETON_BAR} h-3 w-1/3`} />
      {chart ? (
        <div className="flex flex-1 min-h-[96px] items-end gap-1.5 pt-2">
          {[38, 62, 48, 74, 56, 88, 66, 80, 52, 70].map((height, i) => (
            <span key={i} className={`${SKELETON_BAR} flex-1`} style={{ height: `${height}%` }} />
          ))}
        </div>
      ) : (
        Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className={`${SKELETON_BAR} h-6 w-6 shrink-0`} />
            <span className={`${SKELETON_BAR} h-2.5 flex-1`} />
            <span className={`${SKELETON_BAR} h-2.5 w-10 shrink-0`} />
          </div>
        ))
      )}
    </section>
  );
});

const KpiSkeleton = React.memo(function KpiSkeleton() {
  return (
    <section aria-hidden="true" data-dashboard-section="metrics" className="grid shrink-0 grid-cols-2 gap-2 lg:grid-cols-4">
      {[0, 1, 2, 3].map(i => (
        <article key={i} className={`${CARD} gos-card-skeleton flex items-center justify-between gap-2.5 px-3 py-2 min-h-[58px]`}>
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <span className={`${SKELETON_BAR} h-8 w-8 shrink-0 rounded-lg`} />
            <div className="flex-1 space-y-1.5">
              <span className={`${SKELETON_BAR} h-2.5 w-1/2`} />
              <span className={`${SKELETON_BAR} h-4 w-2/3`} />
            </div>
          </div>
          <span className={`${SKELETON_BAR} hidden sm:block h-6 w-14 shrink-0`} />
        </article>
      ))}
    </section>
  );
});

function Streamed({ resources, fallback, children }: { resources: readonly string[]; fallback: React.ReactNode; children: React.ReactNode }) {
  return <>{useStreamReady(resources) ? children : fallback}</>;
}

const HOME_METRICS_FILTER = { days: 30, excludeSaves: true } as const;
const KPI_RESOURCES = ['leads', 'transactions', 'bookings', 'events'] as const;
const REVENUE_RESOURCES = ['transactions'] as const;
const ACTIVITY_RESOURCES = ['events'] as const;
const PERFORMANCE_RESOURCES = ['assets', 'products', 'transactions', 'events'] as const;
const HERO_RESOURCES = ['leads', 'transactions', 'conversations'] as const;

const REVENUE_FALLBACK = <CardSkeleton section="revenue" chart />;
const KPI_FALLBACK = <KpiSkeleton />;
const ACTIVITY_FALLBACK = <CardSkeleton section="activity" />;
const PERFORMANCE_FALLBACK = <CardSkeleton section="funnels" rows={4} />;

export function HomeDashboard() {
  useUILanguage();
  // Automatic save records are left out here so the figures do not depend on which screen was opened first.
  const metrics = useBusinessMetrics(HOME_METRICS_FILTER);
  // Load the other screens in the background after the figures arrive, or after 3 s at the latest.
  const figuresReady = useWorkspaceResourcesReady(KPI_RESOURCES);
  React.useEffect(() => {
    void LazyRevenueOverviewCard.preload();
  }, []);
  React.useEffect(() => {
    if (figuresReady) { warmUserDashboardRoutes(); return; }
    const timer = window.setTimeout(warmUserDashboardRoutes, 3000);
    return () => window.clearTimeout(timer);
  }, [figuresReady]);

  const hasRevenueData = React.useMemo(
    () => metrics.revenue > 0 || metrics.dailyRevenue.some(point => point.revenue > 0),
    [metrics.revenue, metrics.dailyRevenue],
  );

  return (
    <div
      className="gos-home-dashboard max-w-[1480px] mx-auto flex origin-top-left rtl:origin-top-right flex-col gap-2 font-sans w-full flex-1 min-h-0"
    >
      {/* Band 1 — Sleek Compact Hero Banner (~62-66px tall) with Logical-End Mountain/Forest Artwork */}
      <HeroBanner
        leadsCount={metrics.leads.length}
        revenue={metrics.revenue}
        money={metrics.money}
        conversations={metrics.conversations}
      />

      {/* Band 2 — 4 KPI Mini-Cards + Crisp Tactile Quick Actions (~96-102px combined) */}
      <div className="flex flex-col gap-1.5 shrink-0">
        <Streamed resources={KPI_RESOURCES} fallback={KPI_FALLBACK}>
          <KpiRow
            leadsCount={metrics.leads.length}
            revenue={metrics.revenue}
            customers={metrics.customers}
            activeBookingsCount={metrics.activeBookingsCount}
            money={metrics.money}
            daily={metrics.daily}
          />
        </Streamed>
        <QuickActions />
      </div>

      {/* Band 3 — Remaining-Height Bento Cockpit Stage */}
      <div className="gos-cockpit-bento flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5">
        {/* Main Stage (8/12 on desktop — Right in RTL / Left in LTR) */}
        <div className="lg:col-span-8 flex flex-col gap-2 min-h-0 min-w-0">
          <div
            className={
              hasRevenueData
                ? "flex-1 min-h-[145px] flex flex-col"
                : "flex-[0.82] min-h-[122px] lg:max-h-[168px] flex flex-col"
            }
          >
            <Streamed resources={REVENUE_RESOURCES} fallback={REVENUE_FALLBACK}>
              <React.Suspense fallback={REVENUE_FALLBACK}>
                <LazyRevenueOverviewCard
                  daily={metrics.dailyRevenue}
                  money={metrics.money}
                  compactMoney={metrics.compactMoney}
                />
              </React.Suspense>
            </Streamed>
          </div>

          <div className="flex-1 min-h-[140px] flex flex-col overflow-hidden">
            <Streamed resources={PERFORMANCE_RESOURCES} fallback={PERFORMANCE_FALLBACK}>
              <TopPerformanceShowcase
                events={metrics.events}
                products={metrics.products}
                paid={metrics.paid}
                currency={metrics.currency}
                money={metrics.money}
              />
            </Streamed>
          </div>
        </div>

        {/* Side Rail (4/12 on desktop — Left in RTL / Right in LTR) */}
        <aside className="lg:col-span-4 flex flex-col gap-2 min-h-0 min-w-0">
          <ToolsGrid />
          <Streamed resources={ACTIVITY_RESOURCES} fallback={ACTIVITY_FALLBACK}>
            <RecentActivity events={metrics.events} />
          </Streamed>
        </aside>
      </div>
    </div>
  );
}
