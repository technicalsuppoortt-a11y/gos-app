import { eventLabel, parseTimestampMs, resourceLabel, useBusinessMetrics } from '../../backend/metrics';
import { withUniqueListIds } from '../../utils/listKeys';
import { useEntities, useWorkspaceResourcesReady } from '../../backend/workspace';
import { warmUserDashboardRoutes } from '../../router/userPreload';
import type { Asset } from '../asset-model';
import { formatDisplayMessage, useUILanguage, localizeNode, translateText } from '../../i18n/display';
import React from "react";

type DashboardMetrics = ReturnType<typeof useBusinessMetrics>;
const DashboardMetricsContext = React.createContext<DashboardMetrics | null>(null);
import { useNavigate } from "react-router-dom";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Plus,
} from "lucide-react";
import "./home-dashboard.css";
import "./home-compact.css";
import "./welcome-art.css";
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { usePhoenixBrand } from '../../backend/phoenixBrand';
import { useWorkspaceAccess } from '../settings/useModuleAccess';

/* ------------------------------------------------------------------ */
/* Design tokens                                                       */
/* ------------------------------------------------------------------ */
const CARD =
  "rounded-xl border border-slate-100 bg-white shadow-sm dark:border-purple-300/[0.14] dark:bg-[#13172b] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.045),0_12px_28px_-18px_rgba(3,5,16,0.84)]";
const H = "text-slate-900 dark:text-white";
const MUTED = "text-slate-500 dark:text-slate-300";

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
  purple: {
    soft: "bg-[#efeaff] dark:bg-purple-500/20",
    text: "text-[#7C3AED] dark:text-purple-300",
    stroke: "var(--ws-accent, #7C3AED)",
    tile: "bg-[#f5f2ff] border-[#EDE9FE] hover:border-[#A78BFA] dark:bg-purple-500/10 dark:border-purple-500/25",
  },
  green: {
    soft: "bg-emerald-100/80 dark:bg-emerald-500/20",
    text: "text-emerald-500 dark:text-emerald-300",
    stroke: "#10B981",
    tile: "bg-emerald-50 border-emerald-100 hover:border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/25",
  },
  blue: {
    soft: "bg-blue-100/80 dark:bg-blue-500/20",
    text: "text-blue-600 dark:text-blue-300",
    stroke: "#3B82F6",
    tile: "bg-blue-50 border-blue-100 hover:border-blue-200 dark:bg-blue-500/10 dark:border-blue-500/25",
  },
  orange: {
    soft: "bg-orange-100/80 dark:bg-orange-500/20",
    text: "text-orange-500 dark:text-orange-300",
    stroke: "#F59E0B",
    tile: "bg-orange-50 border-orange-100 hover:border-orange-200 dark:bg-orange-500/10 dark:border-orange-500/25",
  },
  sky: {
    soft: "bg-sky-100/80 dark:bg-sky-500/20",
    text: "text-sky-500 dark:text-sky-300",
    stroke: "#0EA5E9",
    tile: "bg-sky-50 border-sky-100 hover:border-sky-200 dark:bg-sky-500/10 dark:border-sky-500/25",
  },
  indigo: {
    soft: "bg-indigo-100/80 dark:bg-indigo-500/20",
    text: "text-indigo-600 dark:text-indigo-300",
    stroke: "var(--ws-accent, #7C3AED)",
    tile: "bg-indigo-50 border-indigo-100 hover:border-indigo-200 dark:bg-indigo-500/10 dark:border-indigo-500/25",
  },
  slate: {
    soft: "bg-slate-100 dark:bg-white/10",
    text: "text-slate-500 dark:text-slate-300",
    stroke: "#64748B",
    tile: "bg-slate-50 border-slate-200/70 hover:border-slate-300 dark:bg-white/5 dark:border-white/10",
  },
  rose: {
    soft: "bg-rose-100/80 dark:bg-rose-500/20",
    text: "text-rose-500 dark:text-rose-300",
    stroke: "#F43F5E",
    tile: "bg-rose-50 border-rose-100 hover:border-rose-200 dark:bg-rose-500/10 dark:border-rose-500/25",
  },
};

/* ------------------------------------------------------------------ */
/* Solid (filled) icon set — bold glyphs for dashboard cards           */
/* `--icon-cut` is the knock-out colour used for inner details.        */
/* ------------------------------------------------------------------ */
type IconProps = { size?: number; className?: string };
const CUT = "var(--icon-cut,#fff)";
function solid(children: React.ReactNode) {
  return function SolidIcon({ size = 20, className = "" }: IconProps) {
  useUILanguage();
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="currentColor"
        className={className}
        aria-hidden="true"
      >
        {localizeNode(children)}
      </svg>
    );
  };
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
/* Mock data                                                           */
/* ------------------------------------------------------------------ */
type IconC = React.FC<IconProps>;
const KPIS: {
  label: string;
  value: string;
  change: string;
  icon: IconC;
  tone: Tone;
  points: number[];
}[] = [];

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
      tone: "blue",
      to: "/dashboard/websites?action=new",
    },
    {
      label: "Add Product",
      module: "products",
      icon: IcBagPlus,
      tone: "green",
      to: "/dashboard/products-payments/products/new",
    },
    {
      label: "New Campaign",
      module: "follow-up",
      icon: IcSend,
      tone: "orange",
      to: "/dashboard/automation?tab=campaigns&action=new",
    },
    {
      label: "Add Contact",
      module: "contacts",
      icon: IcUserPlus,
      tone: "sky",
      to: "/dashboard/contacts?action=new",
    },
    {
      label: "Book Appointment",
      module: "booking",
      icon: IcCalendarPlus,
      tone: "indigo",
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
    tone: "green",
    to: "/dashboard/booking",
    module: "booking",
  },
  {
    name: "Products",
    meta: "Open workspace",
    icon: IcBag,
    tone: "rose",
    to: "/dashboard/products",
    module: "products",
  },
  {
    name: "Automations",
    meta: "Open workspace",
    icon: IcWorkflow,
    tone: "green",
    to: "/dashboard/follow-up",
    module: "follow-up",
  },
];

const ACTIVITY: { text: string; time: string; icon: IconC; tone: Tone }[] = [];

const FUNNELS = [];

const PRODUCTS = [];

/* Daily revenue (Oct 1 → Oct 31), scaled so the period totals exactly €24,680 */
const REVENUE_DAYS: number[] = Array.from({ length: 30 }, () => 0);

const RANGES = {
  "7": { label: "Last 7 Days", growth: "9.4%", compare: "vs previous week" },
  "30": { label: "Last 30 Days", growth: "—", compare: "vs last month" },
} as const;
type RangeKey = keyof typeof RANGES;


/* ------------------------------------------------------------------ */
/* Small building blocks                                               */
/* ------------------------------------------------------------------ */
function IconTile({
  icon: Icon,
  tone,
  size = "md",
}: {
  icon: IconC;
  tone: Tone;
  size?: "xs" | "sm" | "md";
}) {
  useUILanguage();
  const t = TONES[tone];
  const box =
    size === "xs"
      ? "h-6 w-6 rounded-md"
      : size === "sm"
        ? "h-8 w-8 rounded-lg"
        : "h-10 w-10 rounded-xl";
  return (
    <span
      className={`grid shrink-0 place-items-center ${box} ${t.soft} ${t.text}`}
    >
      <Icon size={size === "xs" ? 13 : size === "sm" ? 16 : 20} />
    </span>
  );
}

function SectionHeader({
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
  return (
    <div className="flex items-center justify-between gap-2 shrink-0">
      <div className="min-w-0 text-start">
        <h2 className={`text-xs font-bold leading-none ${H}`}>{localizeNode(title)}</h2>
        {localizeNode(subtitle && (
          <p className={`truncate text-[10px] leading-tight mt-0.5 ${MUTED}`}>{localizeNode(subtitle)}</p>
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
            <ArrowRight size={11} />
          </button>
        ) : (
          <button
            type="button"
            onClick={onAction}
            className="group inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-[#7C3AED] transition hover:text-purple-700 dark:text-purple-300"
          >
            {localizeNode(action)}
            <ArrowRight
              size={11}
              className="transition-transform group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5"
            />
          </button>
        )))}
    </div>
  );
}

/** Smooth sparkline (Catmull-Rom → cubic Bézier) with soft gradient fill. */
function Sparkline({
  points,
  color,
  className = "",
}: {
  points: number[];
  color: string;
  className?: string;
}) {
  useUILanguage();
  const id = React.useId().replace(/:/g, "");
  const w = 120,
    h = 48,
    pad = 4;
  const max = Math.max(...points),
    min = Math.min(...points);
  const xy = points.map((p, i) => [
    (i / (points.length - 1)) * w,
    h - pad - ((p - min) / (max - min || 1)) * (h - pad * 2),
  ]);
  let d = `M${xy[0][0]},${xy[0][1]}`;
  for (let i = 0; i < xy.length - 1; i++) {
    const p0 = xy[i - 1] ?? xy[i],
      p1 = xy[i],
      p2 = xy[i + 1],
      p3 = xy[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
  }
  return (
    <svg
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
}

function ProgressRing({ value }: { value: number }) {
  useUILanguage();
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
}

/** Round tinted badge used by the hero stat pills. */
function RoundBadge({
  icon: Icon,
  className,
}: {
  icon: IconC;
  className: string;
}) {
  useUILanguage();
  return (
    <span
      className={`grid h-5 w-5 shrink-0 place-items-center rounded-full ${className}`}
    >
      <Icon size={11} />
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Floating "Create New" quick-create menu (compact)                   */
/* ------------------------------------------------------------------ */
const CREATE_ITEMS: {
  label: string;
  icon: IconC;
  color: string;
  to: string;
  module: string;
}[] = [
  {
    label: "Funnel",
    icon: IcFunnel,
    color: "#F2542D",
    to: "/dashboard/funnels?action=new",
    module: "funnels",
  },
  {
    label: "Website",
    icon: IcWebsite,
    color: "#13B5C8",
    to: "/dashboard/websites?action=new",
    module: "funnels",
  },
  {
    label: "Product",
    icon: IcBag,
    color: "#F59E0B",
    to: "/dashboard/products-payments/products/new",
    module: "products",
  },
  {
    label: "Campaign",
    icon: IcSend,
    color: "#3B82F6",
    to: "/dashboard/automation?tab=campaigns&action=new",
    module: "follow-up",
  },
  {
    label: "Contact",
    icon: IcUsers,
    color: "#7C3AED",
    to: "/dashboard/contacts?action=new",
    module: "contacts",
  },
];

function CreateNewMenu() {
  useUILanguage();
  const navigate = useNavigate();
  const { isViewer, canWrite } = useWorkspaceAccess();
  const visibleItems = isViewer ? [] : CREATE_ITEMS.filter(item => canWrite(item.module));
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
      className="hero-create-menu relative w-full rounded-xl border border-slate-200/90 bg-white p-1.5 text-slate-900 shadow-[0_12px_28px_-10px_rgba(15,23,42,0.18)] md:w-[154px] dark:border-white/10 dark:bg-[#0d1226] dark:text-white dark:shadow-[0_16px_32px_-12px_rgba(15,21,53,0.6)]"
    >
      <button
        type="button"
        ref={triggerRef}
        id="hero-create-new"
        aria-expanded={open}
        aria-controls="hero-create-list"
        onClick={() => setOpen((o) => !o)}
        className="group flex w-full items-center gap-2 rounded-lg p-1 text-slate-900 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 dark:text-white dark:hover:bg-white/[0.08]"
      >
        <span className="hero-create-plus grid h-5 w-5 shrink-0 place-items-center rounded-md bg-gradient-to-br from-[#4F6BFF] to-[#7C3AED] text-white shadow-[0_4px_10px_-3px_rgba(79,107,255,0.8)] transition-transform group-hover:scale-105">
          <Plus size={13} strokeWidth={3} />
        </span>
        <span className="flex-1 text-sm font-semibold leading-normal text-start">{translateText("Create New")}</span>
        <ChevronDown
          size={13}
          className={`text-slate-500 transition-transform duration-200 dark:text-slate-400 ${open ? "" : "-rotate-90 rtl:rotate-90"}`}
        />
      </button>
      <div
        id="hero-create-list"
        aria-hidden={!open}
        className={`grid transition-all duration-300 ${open ? "mt-1.5 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none"}`}
      >
        <ul className="min-h-0 space-y-1.5 p-1">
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
                className="group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start text-xs font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 focus:outline-none focus-visible:ring-1 focus-visible:ring-indigo-400 dark:text-slate-200 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <span
                  className="grid h-4 w-4 shrink-0 place-items-center rounded-[5px] text-white transition-transform group-hover:scale-110"
                  style={{
                    backgroundColor: item.color,
                    ["--icon-cut" as string]: item.color,
                  }}
                >
                  <item.icon size={10} />
                </span>
                <span className="flex-1 text-sm font-medium leading-normal">{translateText(item.label)}</span>
              </button>
            </li>
          )))}
        </ul>
      </div>
    </nav>
  );
}

/* ------------------------------------------------------------------ */
/* Sections                                                            */
/* ------------------------------------------------------------------ */
function HeroBanner() {
  const phoenix = usePhoenixBrand();
  const m = React.useContext(DashboardMetricsContext)!;
  const language = useUILanguage();
  const userName = useSelector((state: RootState) => state.auth.user?.name || 'Mohamed');
  const statsReady = useStreamReady(HERO_RESOURCES);
  const pills = [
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
          className="bg-[#efeaff] text-[#7C3AED] dark:bg-purple-500/20 dark:text-purple-300"
        />
      ),
      title: String(m.leads.length),
      sub: "leads",
    },
    {
      key: "revenue",
      node: (
        <RoundBadge
          icon={IcEuroGlyph}
          className="bg-emerald-100 text-emerald-500 dark:bg-emerald-500/20 dark:text-emerald-300"
        />
      ),
      title: m.money(m.revenue),
      sub: "revenue",
    },
    {
      key: "campaigns",
      node: (
        <RoundBadge
          icon={IcZap}
          className="text-orange-500 bg-orange-100 dark:bg-orange-500/20 dark:text-orange-300"
        />
      ),
      title: String(m.conversations.filter(thread => thread.aiAutoReply && !thread.takenOver).length) + " active",
      sub: "campaigns",
    },
  ];
  return (
    <section
      aria-labelledby="dash-greeting"
      data-dashboard-section="hero"
      className="relative z-30 shrink-0 rounded-2xl border border-[#e7e1ff] bg-[linear-gradient(100deg,#ffffff_0%,#f7f4ff_40%,#e8e0ff_100%)] rtl:bg-[linear-gradient(260deg,#ffffff_0%,#f7f4ff_40%,#e8e0ff_100%)] shadow-sm dark:border-white/10 dark:bg-[linear-gradient(100deg,#121829_0%,#17163a_45%,#241a52_100%)] rtl:dark:bg-[linear-gradient(260deg,#121829_0%,#17163a_45%,#241a52_100%)] min-h-[92px]"
    >
      {/* Landscape art and veil clipped within rounded container */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl -z-10">
        <div className="pointer-events-none absolute inset-y-0 end-0 w-full opacity-50 md:w-[65%] md:opacity-100 [mask-image:linear-gradient(to_right,transparent,black_25%)] rtl:[mask-image:linear-gradient(to_left,transparent,black_25%)]">
          <img
            src="/dashboard/hero-landscape.png"
            alt=""
            className="h-full w-full object-cover object-[center_65%] contrast-[1.08] saturate-[1.2] rtl:scale-x-[-1]"
          />
        </div>
        <div className="pointer-events-none absolute inset-y-0 start-0 w-[58%] bg-gradient-to-r rtl:bg-gradient-to-l from-white via-white/85 to-transparent dark:from-[#121829] dark:via-[#121829]/80" />
      </div>

      {/* Motivation quote badge — top area */}
      <figure className="absolute end-[180px] top-3 hidden w-[190px] rotate-[4deg] rtl:-rotate-[4deg] rounded-xl border border-white/15 bg-gradient-to-br from-[#0F172A]/95 to-[#1a1340]/95 px-3.5 py-2 text-white shadow-[0_14px_30px_-12px_rgba(43,29,99,0.7)] backdrop-blur-sm transition-transform duration-500 hover:rotate-[1deg] xl:block 2xl:end-[200px]">
        <blockquote className="text-[11px] font-semibold leading-snug tracking-tight">
          {translateText("“Big progress comes from consistent action.”")}
        </blockquote>
      </figure>

      {/* Floating Create New menu on right */}
      <div className="relative z-40 px-4 pt-2.5 sm:px-5 md:absolute md:end-4 md:top-1/2 md:-translate-y-1/2 md:p-0">
        <CreateNewMenu />
      </div>

      {/* Greeting copy and stat pills */}
      <div className="relative flex flex-col justify-center px-4 py-2.5 sm:px-5 md:min-h-[92px] md:pe-[180px] text-start">
        <h1
          id="dash-greeting"
          className="text-lg font-extrabold leading-tight tracking-tight text-[#0f1535] sm:text-xl dark:text-white"
        >
          {language.startsWith('ar') ? 'صباح الخير، ' : translateText("Good morning, ")}{userName} <span aria-hidden="true">👋</span>
        </h1>
        <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">
          {phoenix?.brand.tagline || phoenix?.brand.description || translateText("Here’s what’s happening with your business today.")}
        </p>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {localizeNode(pills.map((p) => (
            <div
              key={p.key}
              className="flex items-center gap-1.5 rounded-xl border border-white/80 bg-white/95 px-2.5 py-0.5 shadow-sm ring-1 ring-[#ece7ff] transition hover:-translate-y-0.5 hover:shadow-md dark:border-white/10 dark:bg-[#161d31]/95 dark:ring-white/5"
            >
              {localizeNode(p.node)}
              <div className="leading-tight text-start">
                <span className="block whitespace-nowrap text-[11.5px] font-bold text-slate-900 dark:text-white">
                  {statsReady || p.key === 'goal' ? localizeNode(p.title) : <span aria-hidden="true" className={`${SKELETON_BAR} my-0.5 h-3 w-10`} />}
                </span>
                <span className="block whitespace-nowrap text-[10px] text-slate-500 dark:text-slate-400">
                  {localizeNode(p.sub)}
                </span>
              </div>
            </div>
          )))}
        </div>
      </div>
    </section>
  );
}

function KpiRow() {
  const m = React.useContext(DashboardMetricsContext)!;
  const KPIS = [
    { label: 'Total Leads', value: String(m.leads.length), icon: IcUsers, tone: 'purple' as Tone, change: '—', points: m.daily.map(day => day.events) },
    { label: 'Verified Revenue', value: m.money(m.revenue), icon: IcEuro, tone: 'green' as Tone, change: '—', points: m.daily.map(day => day.revenue) },
    { label: 'Active Customers', value: String(m.customers), icon: IcUserCheck, tone: 'blue' as Tone, change: '—', points: m.daily.map(day => day.events) },
    { label: 'Bookings', value: String(m.activeBookingsCount), icon: IcCalendar, tone: 'orange' as Tone, change: '—', points: m.daily.map(day => day.events) },
  ];
  useUILanguage();
  return (
    <section
      aria-label={translateText("Key metrics")}
      data-dashboard-section="metrics"
      className="grid shrink-0 grid-cols-2 gap-2 xl:grid-cols-4"
    >
      {localizeNode(KPIS.map((k) => (
        <article
          key={k.label}
          className={`${CARD} group relative flex items-center gap-2.5 overflow-hidden px-3.5 py-2.5 min-h-[68px] transition hover:-translate-y-0.5 hover:shadow-sm`}
        >
          <IconTile icon={k.icon} tone={k.tone} size="sm" />
          <div className="flex-1 min-w-0 text-start">
            <div className={`truncate pe-[28%] text-[11px] font-medium leading-tight ${MUTED}`}>
              {localizeNode(k.label)}
            </div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span dir="ltr" className={`whitespace-nowrap text-[21px] font-extrabold tracking-tight leading-none tabular-nums ${H}`}>
                {localizeNode(k.value)}
              </span>
              <span className="inline-flex items-center gap-0.5 font-semibold text-[10px] text-emerald-600 dark:text-emerald-400 leading-none">
                <ArrowUp size={9} strokeWidth={2.8} />
                {localizeNode(k.change)}
              </span>
            </div>
          </div>
          <Sparkline
            points={k.points}
            color={TONES[k.tone].stroke}
            className="sparkline pointer-events-none absolute end-2.5 top-2 ltr:right-2.5 ltr:left-auto rtl:left-2.5 rtl:right-auto h-5 w-[25%] max-w-[74px] transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </article>
      )))}
    </section>
  );
}

function QuickActions() {
  useUILanguage();
  const navigate = useNavigate();
  const { isViewer, canWrite } = useWorkspaceAccess();
  const visibleActions = isViewer ? [] : QUICK_ACTIONS.filter(a => canWrite(a.module));
  if (!visibleActions.length) return null;
  return (
    <section
      data-dashboard-section="quick-actions"
      aria-label={translateText("Quick Actions")}
      className={`${CARD} gos-quick-actions-bar shrink-0 px-3 py-1.5`}
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="hidden sm:flex items-center gap-2 shrink-0 ps-0.5">
          <span className="gos-qa-accent" aria-hidden="true" />
          <span className={`text-[11.5px] font-bold tracking-tight whitespace-nowrap ${H}`}>
            {translateText("Quick Actions")}
          </span>
          <span className="gos-qa-divider" aria-hidden="true" />
        </div>
        <div className="grid grid-cols-2 gap-1.5 flex-1 sm:grid-cols-3 lg:grid-cols-6">
          {localizeNode(visibleActions.map((a) => {
            const t = TONES[a.tone];
            return (
              <button
                key={a.label}
                id={`quick-${a.label.toLowerCase().replace(/\s+/g, "-")}`}
                type="button"
                onClick={() => navigate(a.to)}
                className="group gos-quick-action flex items-center justify-center gap-2 rounded-xl border px-2.5 py-1 focus:outline-none"
              >
                <span className={`gos-qa-icon grid h-6 w-6 shrink-0 place-items-center rounded-lg ${t.soft} ${t.text}`}>
                  <a.icon size={12} />
                </span>
                <span className={`gos-qa-label text-[12px] font-semibold leading-snug ${H}`} title={translateText(a.label)}>
                  {translateText(a.label)}
                </span>
              </button>
            );
          }))}
        </div>
      </div>
    </section>
  );
}

function ToolsGrid() {
  useUILanguage();
  const navigate = useNavigate();
  const { canAccess } = useWorkspaceAccess();
  const visibleTools = TOOLS.filter(t => canAccess(t.module));
  if (visibleTools.length === 0) return null;
  return (
    <section data-dashboard-section="tools" className={`${CARD} flex flex-col p-3 h-full min-h-0`}>
      <SectionHeader
        title={translateText("Your Tools & Products")}
        subtitle={translateText("Access and manage all your business tools in one place.")}
      />
      <div className="grid flex-1 grid-cols-2 sm:grid-cols-3 gap-2 mt-2 auto-rows-fr min-h-0">
        {localizeNode(visibleTools.map((t) => (
          <button
            key={t.name}
            type="button"
            onClick={() => navigate(t.to)}
            className="group flex items-center gap-2 rounded-xl border border-slate-100 bg-white px-2.5 py-1.5 text-start transition hover:-translate-y-0.5 hover:border-purple-200 hover:shadow-sm dark:border-white/10 dark:bg-white/[0.02] dark:hover:border-purple-500/40 min-h-0"
          >
            <IconTile icon={t.icon} tone={t.tone} size="sm" />
            <span className="flex-1 min-w-0 text-start">
              <span className={`block truncate text-xs font-bold leading-tight ${H}`}>
                {localizeNode(t.name)}
              </span>
              <span className={`block truncate text-[10px] font-medium leading-tight mt-0.5 ${MUTED}`}>
                {localizeNode(t.meta)}
              </span>
            </span>
            <ChevronRight
              size={13}
              className="shrink-0 text-slate-400 transition group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 group-hover:text-[#7C3AED]"
            />
          </button>
        )))}
      </div>
    </section>
  );
}

function RevenueOverview() {
  const m = React.useContext(DashboardMetricsContext)!;
  const REVENUE_DAYS = m.daily.map(day => day.revenue);
  useUILanguage();
  const [range, setRange] = React.useState<RangeKey>("30");
  const [menuOpen, setMenuOpen] = React.useState(false);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const data = React.useMemo(() => {
    const days = range === "30" ? REVENUE_DAYS : REVENUE_DAYS.slice(-7);
    const offset = REVENUE_DAYS.length - days.length;
    return days.map((v, i) => ({ value: v, label: m.daily[offset + i].label }));
  }, [range, JSON.stringify(REVENUE_DAYS)]);
  // Fallback (before any interaction) is the latest date; afterwards the last hovered/focused
  // bar stays selected because `active` is intentionally never cleared on mouse leave / blur.
  const defaultActive = data.length - 1;
  const [active, setActive] = React.useState<number | null>(null);
  const activeIndex = active !== null && active < data.length ? active : defaultActive;
  const total = data.reduce((a, d) => a + d.value, 0);
  // Scale to the largest verified daily revenue, rounded up to a clean step (min 100).
  const peak = Math.max(0, ...data.map(d => d.value));
  const step = Math.pow(10, Math.max(2, Math.floor(Math.log10(Math.max(1, peak)))));
  const max = Math.max(100, Math.ceil(peak / step) * step);
  const ticks = [max, max * 0.75, max * 0.5, max * 0.25, 0].map(v => Math.round(v));
  const showLabel = (i: number) => range === "7" || i % 5 === 0;

  React.useEffect(() => {
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node))
        setMenuOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const pct = (v: number) => (v / max) * 100;
  const linePts = data
    .map((d, i) => `${((i + 0.5) / data.length) * 100},${100 - pct(d.value)}`)
    .join(" ");
  const activeDatum = activeIndex !== -1 ? data[activeIndex] : null;
  return (
    <section data-dashboard-section="revenue" className={`${CARD} flex flex-col p-3 h-full min-h-0`}>
      <div className="flex items-start justify-between gap-3 shrink-0">
        <div className="min-w-0 text-start">
          <h2 className={`text-xs font-bold leading-none ${H}`}>{translateText("Revenue Overview")}</h2>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <span
              dir="ltr"
              className={`text-lg font-extrabold tracking-tight leading-none tabular-nums ${H}`}
            >
              {localizeNode(m.money(total))}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] whitespace-nowrap">
              <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-600 dark:text-emerald-400">
                <ArrowUp size={11} strokeWidth={2.8} />
                {localizeNode(RANGES[range].growth)}
              </span>
              <span className={MUTED}>{localizeNode(RANGES[range].compare)}</span>
            </span>
          </div>
        </div>
        <div className="relative shrink-0" ref={menuRef}>
          <button
            type="button"
            id="revenue-range"
            aria-haspopup="listbox"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-medium text-slate-600 border border-slate-200 bg-white transition hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
          >
            {localizeNode(RANGES[range].label)}
            <ChevronDown
              size={12}
              className={`transition-transform ${menuOpen ? "rotate-180" : ""}`}
            />
          </button>
          {menuOpen && (
            <ul
              role="listbox"
              className="absolute end-0 z-20 mt-1 w-32 overflow-hidden rounded-lg border border-slate-100 bg-white p-0.5 shadow-lg dark:border-white/10 dark:bg-[#161d31] ltr:right-0 ltr:left-auto rtl:left-0 rtl:right-auto"
            >
              {(Object.keys(RANGES) as RangeKey[]).map((k) => (
                <li key={k}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={k === range}
                    onClick={() => {
                      setRange(k);
                      setActive(null);
                      setMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-[11px] transition hover:bg-slate-50 dark:hover:bg-white/5 ${k === range ? "font-semibold text-[#7C3AED]" : "text-slate-600 dark:text-slate-300"}`}
                  >
                    {localizeNode(RANGES[k].label)}
                    {k === range && <Check size={11} />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Chart canvas: fluidly adapts to row height without vertical overflow */}
      <div className="analytics-chart mt-1.5 flex flex-1 gap-2 [direction:ltr] min-h-[86px]">
        {/* Y axis */}
        <div className="relative w-8 shrink-0 text-[10px] font-medium text-slate-400 tabular-nums">
          <div className="absolute inset-x-0 bottom-[18px] top-1.5">
            {localizeNode(ticks.map((t, i) => (
              <span
                key={t}
                className="absolute end-0 leading-none -translate-y-1/2 text-right"
                style={{ top: `${(i / (ticks.length - 1)) * 100}%` }}
              >
                {m.compactMoney(t)}
              </span>
            )))}
          </div>
        </div>
        <div className="relative flex-1 min-w-0">
          {/* Grid */}
          <div className="pointer-events-none absolute inset-x-0 bottom-[18px] top-1.5 flex flex-col justify-between">
            {localizeNode(ticks.map((t) => (
              <div
                key={t}
                className="border-t border-dashed border-slate-100 dark:border-white/5"
              />
            )))}
          </div>
          {/* Plot */}
          <div className="absolute inset-x-0 bottom-[18px] top-1.5">
            <div className="flex h-full items-end gap-[3px]">
              {localizeNode(data.map((d, i) => (
                <button
                  key={d.label}
                  type="button"
                  aria-label={translateText(`${d.label}: ${m.money(d.value)}`)}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  className="relative flex items-end flex-1 h-full group focus:outline-none"
                >
                  <span
                    style={{ height: `${pct(d.value)}%` }}
                    className={`w-full rounded-t-[3px] bg-gradient-to-t transition-all duration-300 ${i === activeIndex ? "from-[#7C3AED] to-[#A78BFA] shadow-[0_6px_14px_-4px_rgba(109,74,255,0.6)]" : "from-[#A78BFA] to-[#EDE9FE] group-hover:from-[#A78BFA] group-hover:to-[#A78BFA] dark:from-purple-500/40 dark:to-purple-400/20"}`}
                  />
                </button>
              )))}
            </div>
            {/* Trend line */}
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
              aria-hidden="true"
            >
              <polyline
                points={linePts}
                fill="none"
                stroke="var(--ws-accent, #7C3AED)"
                strokeOpacity="0.35"
                strokeWidth="1.5"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {/* Active marker + tooltip (flips side/edge so it never leaves the card) */}
            {activeDatum && (
              <div
                className="absolute z-10 transition-all duration-200 -translate-x-1/2 pointer-events-none"
                style={{
                  left: `${((activeIndex + 0.5) / data.length) * 100}%`,
                  bottom: `${pct(activeDatum.value)}%`,
                }}
              >
                <span className="absolute left-1/2 top-0 block h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#7C3AED] shadow ring-4 ring-purple-200/60 dark:border-[#121829] dark:ring-purple-500/30" />
                <div
                  className={`absolute whitespace-nowrap rounded-lg border border-slate-100 bg-white px-2 py-1 text-center shadow-lg dark:border-white/10 dark:bg-[#1b2238] ${pct(activeDatum.value) > 55 ? "top-2.5" : "bottom-2.5"} ${activeIndex >= data.length - 3 ? "right-[-6px]" : activeIndex <= 2 ? "left-[-6px]" : "left-1/2 -translate-x-1/2"}`}
                >
                  <div className={`text-[11px] font-bold leading-4 ${H}`}>
                    {localizeNode(m.money(activeDatum.value))}
                  </div>
                  <div className="text-[10px] leading-3 text-slate-400">
                    {localizeNode(activeDatum.label)}
                  </div>
                </div>
              </div>
            )}
          </div>
          {/* X axis */}
          <div className="absolute inset-x-0 bottom-0 flex h-3.5 gap-[3px]">
            {localizeNode(data.map((d, i) => (
              <span
                key={d.label}
                className="relative flex-1 text-center text-[10px] font-medium leading-[14px] text-slate-400"
              >
                {localizeNode(showLabel(i) && (
                  <span className="absolute -translate-x-1/2 left-1/2 whitespace-nowrap">
                    {localizeNode(d.label)}
                  </span>
                ))}
              </span>
            )))}
          </div>
        </div>
      </div>
    </section>
  );
}

function RecentActivity() {
  const m = React.useContext(DashboardMetricsContext)!;
  const ACTIVITY = React.useMemo(
    () => {
      // Parse each timestamp once and only format the rows that are actually shown;
      // sorting/formatting the full event history blocked the main thread on large workspaces.
      const ranked = m.events
        .map(event => ({ event, ms: parseTimestampMs(event.createdAt) }))
        .sort((a, b) => b.ms - a.ms)
        .slice(0, 4);
      return withUniqueListIds(ranked.map(({ event }) => event)).map((event, index) => ({
        id: event.id,
        text: eventLabel(event.type) + ' · ' + resourceLabel(event.resource),
        time: new Date(ranked[index].ms || Date.now()).toLocaleString('en-US'),
        icon: IcZap,
        tone: 'purple' as Tone,
      }));
    },
    [m.events]
  );
  useUILanguage();
  const navigate = useNavigate();
  return (
    <section data-dashboard-section="activity" className={`${CARD} flex flex-col p-3 h-full min-h-0 overflow-hidden`}>
      <SectionHeader
        title={translateText("Recent Activity")}
        action="View All"
        onAction={() => navigate("/dashboard/activity")}
      />
      <ul className="mt-1.5 flex flex-1 flex-col justify-between divide-y divide-slate-100 dark:divide-white/5 min-h-0 overflow-hidden">
        {!ACTIVITY.length && <li className="py-2.5 text-xs text-slate-500">{translateText("No activity yet. Your recent changes will appear here.")}</li>}{ACTIVITY.slice(0, 4).map((a) => (
          <li key={a.id} className="flex items-center gap-2 py-1 first:pt-0 last:pb-0 min-h-0">
            <IconTile icon={a.icon} tone={a.tone} size="xs" />
            <span className={`min-w-0 flex-1 truncate text-[11px] font-medium leading-tight ${H} text-start`}>
              {localizeNode(a.text)}
            </span>
            <time className="shrink-0 whitespace-nowrap text-[10px] text-slate-400">
              {localizeNode(a.time)}
            </time>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RankBadge({ n }: { n: number }) {
  useUILanguage();
  return (
    <span
      className={`grid h-5 w-5 shrink-0 place-items-center rounded text-[10px] font-bold ${n === 1 ? "bg-[#efeaff] text-[#7C3AED] dark:bg-purple-500/15 dark:text-purple-300" : "text-slate-500 dark:text-slate-400"}`}
    >
      {localizeNode(n)}
    </span>
  );
}

function TopFunnels() {
  const assets = useEntities<Asset>('assets');
  const m = React.useContext(DashboardMetricsContext)!;
  const FUNNELS = React.useMemo(() => {
    const leadCounts = new Map<string, number>();
    for (const event of m.events) {
      if (event.type === 'lead.captured' && event.resourceId) {
        leadCounts.set(event.resourceId, (leadCounts.get(event.resourceId) ?? 0) + 1);
      }
    }
    return assets
      .filter(asset => asset.kind === 'funnel')
      .map(asset => ({
        name: asset.name,
        leads: leadCounts.get(asset.id) ?? 0,
        conv: '—',
        trend: 0,
        img: asset.image,
      }));
  }, [assets, m.events]);
  useUILanguage();
  const navigate = useNavigate();
  const { canAccess } = useWorkspaceAccess();
  const canViewFunnels = canAccess('funnels');
  return (
    <section data-dashboard-section="funnels" className={`${CARD} flex flex-col p-3 h-full min-h-0 overflow-hidden`}>
      <SectionHeader
        title={translateText("Top Funnels")}
        action={canViewFunnels ? "View All" : undefined}
        onAction={canViewFunnels ? () => navigate("/dashboard/funnels") : undefined}
      />
      <ul className="mt-1.5 flex flex-1 flex-col justify-between min-h-0 space-y-0.5 overflow-hidden">
        {!FUNNELS.length && <li className="py-2.5 text-xs text-slate-500">{translateText("Create your first funnel to see its results here.")}</li>}{FUNNELS.slice(0, 3).map((f, i) => {
          const up = f.trend >= 0;
          return (
            <li
              key={f.name}
              className="flex items-center gap-2 rounded-lg px-1.5 py-1 transition hover:bg-slate-50 dark:hover:bg-white/5"
            >
              <RankBadge n={i + 1} />
              <span className="relative h-6 w-10 shrink-0 overflow-hidden rounded-md bg-slate-900 ring-1 ring-black/5">
                <img
                  src={f.img}
                  alt={formatDisplayMessage('{{0}} preview', f.name)}
                  loading="lazy"
                  className="h-full w-full object-cover block"
                />
                <span
                  className={`absolute end-0.5 top-0.5 ltr:right-0.5 ltr:left-auto rtl:left-0.5 rtl:right-auto h-1.5 w-1.5 rounded-full ring-2 ring-white/80 ${up ? "bg-emerald-400" : "bg-amber-400"}`}
                  title={translateText(up ? "Performing well" : "Needs attention")}
                />
              </span>
              <span className="flex-1 min-w-0 leading-tight text-start">
                <span className={`block truncate text-[11px] font-semibold ${H}`}>
                  {f.name}
                </span>
                <span className={`block truncate text-[10px] mt-0.5 ${MUTED}`}>
                  {localizeNode(f.leads)}{translateText(" Leads")}{localizeNode(" ")}
                  <span className="mx-0.5 text-slate-300">|</span> {localizeNode(f.conv)}{localizeNode(" ")}{translateText("Conv.")}</span>
              </span>
              <span
                className={`inline-flex shrink-0 items-center gap-0.5 text-[10.5px] font-bold ${up ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"}`}
              >
                {up ? (
                  <ArrowUp size={10} strokeWidth={2.8} />
                ) : (
                  <ArrowDown size={10} strokeWidth={2.8} />
                )}
                {localizeNode(Math.abs(f.trend))}%
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function TopProducts() {
  const m = React.useContext(DashboardMetricsContext)!;
  const PRODUCTS = React.useMemo(
    () => {
      // Single pass over paid orders instead of products × orders scans.
      const totals = new Map<string, { sales: number; rev: number }>();
      for (const order of m.paid) {
        if (!order.productId) continue;
        const entry = totals.get(order.productId) ?? { sales: 0, rev: 0 };
        entry.sales += 1;
        if (order.currency === m.currency && typeof order.amount === 'number') entry.rev += order.amount;
        totals.set(order.productId, entry);
      }
      return m.products
        .map(product => {
          const entry = totals.get(product.id) ?? { sales: 0, rev: 0 };
          return { name: product.name, sales: entry.sales, revenue: m.money(entry.rev), img: product.image ?? '' };
        })
        .sort((a, b) => b.sales - a.sales);
    },
    [m.products, m.paid, m.currency, m.money]
  );
  useUILanguage();
  const navigate = useNavigate();
  const { canAccess } = useWorkspaceAccess();
  const canViewProducts = canAccess('products');
  return (
    <section data-dashboard-section="products" className={`${CARD} flex flex-col p-3 h-full min-h-0 overflow-hidden`}>
      <SectionHeader
        title={translateText("Top Products")}
        action={canViewProducts ? "View All" : undefined}
        onAction={canViewProducts ? () => navigate("/dashboard/products") : undefined}
      />
      <ul className="mt-1.5 flex flex-1 flex-col justify-between min-h-0 space-y-0.5 overflow-hidden">
        {!PRODUCTS.length && <li className="py-2.5 text-xs text-slate-500">{translateText("Create a product to start tracking sales.")}</li>}{PRODUCTS.slice(0, 3).map((p, i) => (
          <li
            key={p.name}
            className="flex items-center gap-2 rounded-lg px-1.5 py-1 transition hover:bg-slate-50 dark:hover:bg-white/5"
          >
            <RankBadge n={i + 1} />
            <img
              src={p.img}
              alt={p.name}
              loading="lazy"
              className="h-6 w-6 shrink-0 rounded-lg object-cover ring-1 ring-black/5"
            />
            <span className="flex-1 min-w-0 leading-tight text-start">
              <span className={`block truncate text-[11px] font-semibold ${H}`}>
                {p.name}
              </span>
              <span className={`block truncate text-[10px] mt-0.5 ${MUTED}`}>
                {localizeNode(p.sales)}{translateText(" sales")}</span>
            </span>
            <span className={`shrink-0 text-xs font-bold ${H}`}>
              {localizeNode(p.revenue)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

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

function CardSkeleton({ section, rows = 4, chart = false }: { section: string; rows?: number; chart?: boolean }) {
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
}

function KpiSkeleton() {
  return (
    <section aria-hidden="true" data-dashboard-section="metrics" className="grid shrink-0 grid-cols-2 gap-2 xl:grid-cols-4">
      {[0, 1, 2, 3].map(i => (
        <article key={i} className={`${CARD} gos-card-skeleton flex items-center gap-2.5 px-3.5 py-2.5 min-h-[68px]`}>
          <span className={`${SKELETON_BAR} h-8 w-8 shrink-0 rounded-lg`} />
          <span className="flex flex-1 flex-col gap-1.5">
            <span className={`${SKELETON_BAR} h-2.5 w-1/2`} />
            <span className={`${SKELETON_BAR} h-4 w-2/3`} />
          </span>
        </article>
      ))}
    </section>
  );
}

function Streamed({ resources, fallback, children }: { resources: readonly string[]; fallback: React.ReactNode; children: React.ReactNode }) {
  return <>{useStreamReady(resources) ? children : fallback}</>;
}

const KPI_RESOURCES = ['leads', 'transactions', 'bookings', 'events'] as const;
const REVENUE_RESOURCES = ['transactions'] as const;
const ACTIVITY_RESOURCES = ['events'] as const;
const FUNNEL_RESOURCES = ['assets', 'events'] as const;
const PRODUCT_RESOURCES = ['products', 'transactions'] as const;
const HERO_RESOURCES = ['leads', 'transactions', 'conversations'] as const;

export function HomeDashboard() {
  useUILanguage();
  // Automatic save records are left out here so the figures do not depend on which screen was opened first.
  const metrics = useBusinessMetrics({ days: 30, excludeSaves: true });
  // Load the other screens in the background after the figures arrive, or after 3 s at the latest.
  const figuresReady = useWorkspaceResourcesReady(KPI_RESOURCES);
  React.useEffect(() => {
    if (figuresReady) { warmUserDashboardRoutes(); return; }
    const timer = window.setTimeout(warmUserDashboardRoutes, 3000);
    return () => window.clearTimeout(timer);
  }, [figuresReady]);
  // The layout tree is static; only context consumers re-render when workspace data streams in.
  const layout = React.useMemo(() => (
    <div
      className="gos-home-dashboard flex origin-top-left rtl:origin-top-right flex-col gap-2 bg-slate-50/50 font-sans dark:bg-transparent w-full flex-1 min-h-0"
    >
      <div className="home-command-section"><HeroBanner /><QuickActions /></div>
      <Streamed resources={KPI_RESOURCES} fallback={<KpiSkeleton />}><KpiRow /></Streamed>
      <div className="gos-row gos-row--middle grid grid-cols-1 lg:grid-cols-2 items-stretch gap-2 flex-1 min-h-0">
        <ToolsGrid />
        <Streamed resources={REVENUE_RESOURCES} fallback={<CardSkeleton section="revenue" chart />}><RevenueOverview /></Streamed>
      </div>
      <div className="gos-row gos-row--bottom grid grid-cols-1 md:grid-cols-3 items-stretch gap-2 flex-1 min-h-0">
        <Streamed resources={ACTIVITY_RESOURCES} fallback={<CardSkeleton section="activity" />}><RecentActivity /></Streamed>
        <Streamed resources={FUNNEL_RESOURCES} fallback={<CardSkeleton section="funnels" rows={3} />}><TopFunnels /></Streamed>
        <Streamed resources={PRODUCT_RESOURCES} fallback={<CardSkeleton section="products" rows={3} />}><TopProducts /></Streamed>
      </div>
    </div>
  ), []);

  return (
    <DashboardMetricsContext.Provider value={metrics}>
      {layout}
    </DashboardMetricsContext.Provider>
  );
}
