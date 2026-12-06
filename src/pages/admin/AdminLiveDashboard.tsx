import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Code2,
  Coins,
  CreditCard,
  Database,
  FileText,
  Globe,
  Grid2X2,
  Layers,
  LayoutTemplate,
  Mail,
  MessageCircle,
  MessagesSquare,
  Plug,
  RefreshCw,
  Server,
  Users,
  Wallet,
  Webhook,
  Workflow,
  X,
  Zap,
} from 'lucide-react';
import { useCurrency } from '../../context/CurrencyContext';
import { translateText, useUILanguage } from '../../i18n/display';
import type { DashboardHealthItem } from '../../backend/adminDashboard';
import { safeDate } from '../../utils/safeDate';
import { FacebookIcon, InstagramIcon } from '../inbox/ChannelIcons';
import {
  AdminCustomSelect,
  AdminDateFilterPopover,
  type AdminDateFilterValue,
} from './AdminDashboardControls';
import {
  formatAdminDateRangeLabel,
  formatHealthFailureAlert,
  resolveAdminDateLocale,
  toLocalDateKey,
  useAdminOverviewData,
  type ChartPoint,
  type OverviewChartMetric,
  type OverviewRange,
} from './useAdminOverviewData';
import './admin-dashboard.css';
import { useOverviewChartMotion } from './useOverviewChartMotion';

type HealthFilterTab = 'all' | 'service' | 'payment' | 'connection';

function OverviewSkeleton({ kind = 'rows' }: { kind?: 'rows' | 'chart' | 'ring' | 'value' }) {
  return (
    <span className={`adm-ov-skeleton adm-ov-skeleton-${kind}`} role="status" aria-label={translateText('Syncing live data...')}>
      {kind === 'ring' && <span className="adm-ov-skeleton-ring-shape" aria-hidden="true" />}
      <span className="adm-ov-skeleton-bar" aria-hidden="true" />
      {kind !== 'value' && <>
        <span className="adm-ov-skeleton-bar" aria-hidden="true" />
        <span className="adm-ov-skeleton-bar" aria-hidden="true" />
      </>}
    </span>
  );
}

function formatRelativeTime(iso: string, ar: boolean, uiLang: string): string {
  const parsed = safeDate(iso);
  if (!parsed) return '—';
  const diffSec = Math.max(0, Math.round((Date.now() - parsed.getTime()) / 1000));
  if (diffSec < 60) return ar ? 'الآن' : translateText('Just now');
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) {
    if (ar) return `منذ ${mins} دقيقة`;
    if (uiLang.startsWith('nl')) return `${mins} min geleden`;
    if (uiLang.startsWith('de')) return `vor ${mins} Min.`;
    return `${mins}m ago`;
  }
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    if (ar) return hours === 2 ? 'منذ ساعتين' : `منذ ${hours} ساعة`;
    if (uiLang.startsWith('nl')) return `${hours} uur geleden`;
    if (uiLang.startsWith('de')) return `vor ${hours} Std.`;
    return `${hours}h ago`;
  }
  const days = Math.floor(hours / 24);
  if (days <= 7) {
    if (ar) return days === 2 ? 'منذ يومين' : `منذ ${days} أيام`;
    if (uiLang.startsWith('nl')) return `${days}d geleden`;
    if (uiLang.startsWith('de')) return `vor ${days} T.`;
    return `${days}d ago`;
  }
  const locale = resolveAdminDateLocale(uiLang);
  return parsed.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
}

function formatHealthTimestamp(iso: string | undefined): string {
  const parsed = safeDate(iso);
  if (!parsed) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

/**
 * Fritsch–Carlson monotone cubic Hermite spline -> SVG cubic Bezier path.
 * Produces a silky-smooth curve without overshooting or inventing dips below baseline.
 */
function buildMonotoneCubicSvgPath(coords: Array<{ x: number; y: number }>): string {
  const n = coords.length;
  if (n === 0) return '';
  if (n === 1) return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  if (n === 2) {
    const dx = (coords[1].x - coords[0].x) / 3;
    return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)} C ${(coords[0].x + dx).toFixed(1)} ${coords[0].y.toFixed(1)}, ${(coords[1].x - dx).toFixed(1)} ${coords[1].y.toFixed(1)}, ${coords[1].x.toFixed(1)} ${coords[1].y.toFixed(1)}`;
  }

  const dx: number[] = [];
  const dy: number[] = [];
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const spanX = coords[i + 1].x - coords[i].x || 1;
    const spanY = coords[i + 1].y - coords[i].y;
    dx.push(spanX);
    dy.push(spanY);
    slopes.push(spanY / spanX);
  }

  const tangents: number[] = [slopes[0]];
  for (let i = 1; i < n - 1; i++) {
    const m0 = slopes[i - 1];
    const m1 = slopes[i];
    if (m0 * m1 <= 0) {
      tangents.push(0);
    } else {
      const common = dx[i - 1] + dx[i];
      tangents.push((3 * common) / ((common + dx[i]) / m0 + (common + dx[i - 1]) / m1));
    }
  }
  tangents.push(slopes[n - 2]);

  for (let i = 0; i < n - 1; i++) {
    const s = slopes[i];
    if (Math.abs(s) < 1e-6) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / s;
      const b = tangents[i + 1] / s;
      const mag = a * a + b * b;
      if (mag > 9) {
        const tau = 3 / Math.sqrt(mag);
        tangents[i] = tau * a * s;
        tangents[i + 1] = tau * b * s;
      }
    }
  }

  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const seg = dx[i] / 3;
    const cp1x = p0.x + seg;
    const cp1y = p0.y + tangents[i] * seg;
    const cp2x = p1.x - seg;
    const cp2y = p1.y - tangents[i + 1] * seg;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

const OverviewLineChart = React.memo(function OverviewLineChart({ points, metric, formatVal, ar }: {
  points: ChartPoint[];
  metric: OverviewChartMetric;
  formatVal: (n: number) => string;
  ar: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 620;
  const height = 186;
  const padLeft = 42;
  const padRight = 20;
  const padTop = 26;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const values = points.map(p => p.value);
  const rawMax = values.length ? Math.max(0, ...values) : 0;
  const rawMin = values.length ? Math.min(...values) : 0;

  // Dynamic baseline for cumulative Client Account Growth when spread is narrow so the curve breathes naturally
  let yMin = Math.min(0, rawMin);
  let yMax = rawMax === 0 ? 4 : Math.ceil(rawMax * 1.15);
  if (metric === 'clients' && rawMin > 0 && rawMax > rawMin && rawMax - rawMin < rawMax * 0.65) {
    const spread = Math.max(4, rawMax - rawMin);
    yMin = Math.max(0, Math.floor((rawMin - spread * 0.45) / 5) * 5);
    yMax = Math.max(yMin + 4, Math.ceil((rawMax + Math.max(2, spread * 0.28)) / 5) * 5);
  }
  const ySpan = Math.max(1, yMax - yMin);

  const orderedPoints = ar ? [...points].reverse() : points;

  const targetCoords = orderedPoints.map((pt, i) => {
    const ratioX = orderedPoints.length > 1 ? i / (orderedPoints.length - 1) : 0.5;
    const x = padLeft + ratioX * plotW;
    const y = padTop + plotH - ((pt.value - yMin) / ySpan) * plotH;
    // Chronological previous point for hover step-change indicator
    const chronoIdx = ar ? orderedPoints.length - 1 - i : i;
    const prevVal = chronoIdx > 0 ? points[chronoIdx - 1].value : null;
    return { x, y, pt, idx: i, prevVal };
  });

  const animatedCoords = useOverviewChartMotion(targetCoords, padTop + plotH);
  const coords = targetCoords.map((point, index) => ({ ...point, ...animatedCoords[index] }));

  const linePath = buildMonotoneCubicSvgPath(coords);
  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const latestCoord = ar ? coords[0] : coords[coords.length - 1];
  const activeCoord = hoverIdx !== null ? coords[hoverIdx] : null;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(t => Math.round(yMin + t * ySpan));

  const firstChrono = points[0]?.value ?? 0;
  const lastChrono = points[points.length - 1]?.value ?? 0;
  const periodSum = points.reduce((acc, p) => acc + p.value, 0);
  const peakVal = rawMax;
  const netGrowth = lastChrono - firstChrono;

  const tooltipLeftPct = activeCoord
    ? Math.max(12, Math.min(88, (activeCoord.x / width) * 100))
    : 50;

  return (
    <div className="adm-ov-line-wrap">
      <div className="adm-ov-line-stage">
        {activeCoord && (
          <div
            className="adm-ov-chart-tooltip"
            style={{
              left: `${tooltipLeftPct}%`,
              transform: 'translateX(-50%)',
            }}
          >
            <span className="adm-ov-tooltip-date">
              {activeCoord.pt.fullLabel || activeCoord.pt.label}
            </span>
            <div className="adm-ov-tooltip-row">
              <strong>{formatVal(activeCoord.pt.value)}</strong>
              {activeCoord.prevVal !== null && activeCoord.pt.value !== activeCoord.prevVal && (
                <span
                  className={`adm-ov-tooltip-delta ${
                    activeCoord.pt.value >= activeCoord.prevVal ? 'is-up' : 'is-down'
                  }`}
                  dir="ltr"
                >
                  {activeCoord.pt.value >= activeCoord.prevVal ? '+' : ''}
                  {metric === 'revenue'
                    ? formatVal(activeCoord.pt.value - activeCoord.prevVal)
                    : (activeCoord.pt.value - activeCoord.prevVal).toLocaleString('en-US')}
                </span>
              )}
            </div>
          </div>
        )}

        <svg
          className="adm-ov-line-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={translateText('Performance trend chart')}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="admOverviewAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--ws-accent, #7C3AED)" stopOpacity="0.28" />
              <stop offset="58%" stopColor="var(--ws-accent, #7C3AED)" stopOpacity="0.09" />
              <stop offset="100%" stopColor="var(--ws-accent, #7C3AED)" stopOpacity="0.01" />
            </linearGradient>
            <filter id="admOverviewLineGlow" x="-8%" y="-20%" width="116%" height="150%">
              <feDropShadow
                dx="0"
                dy="3"
                stdDeviation="3"
                floodColor="var(--ws-accent, #7C3AED)"
                floodOpacity="0.22"
              />
            </filter>
          </defs>

          {yTicks.map((val, idx) => {
            const y = padTop + plotH - ((val - yMin) / ySpan) * plotH;
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="var(--adm-border)"
                  strokeDasharray={idx === 0 ? undefined : '4 4'}
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 9}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="var(--adm-muted)"
                  fontSize="10.5"
                  fontFamily="Inter, system-ui, sans-serif"
                >
                  {val >= 1000 ? `${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k` : val}
                </text>
              </g>
            );
          })}

          {areaPath && <path d={areaPath} fill="url(#admOverviewAreaGrad)" />}

          {activeCoord && (
            <line
              x1={activeCoord.x}
              y1={padTop}
              x2={activeCoord.x}
              y2={padTop + plotH}
              stroke="var(--ws-accent, #7C3AED)"
              strokeOpacity="0.32"
              strokeWidth="1.2"
              strokeDasharray="3 3"
            />
          )}

          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="var(--ws-accent, #7C3AED)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              filter="url(#admOverviewLineGlow)"
            />
          )}

          {coords.map((c, idx) => {
            const isLatest = Boolean(latestCoord && c.idx === latestCoord.idx);
            const isHovered = hoverIdx === idx;
            return (
              <g
                key={c.pt.dateKey + idx}
                onMouseEnter={() => setHoverIdx(idx)}
                style={{ cursor: 'pointer' }}
              >
                <rect
                  x={c.x - plotW / Math.max(2, coords.length * 2)}
                  y={padTop - 8}
                  width={plotW / Math.max(1, coords.length)}
                  height={plotH + 16}
                  fill="transparent"
                />
                {(isHovered || isLatest) && (
                  <circle
                    cx={c.x}
                    cy={c.y}
                    r={isHovered ? 9.5 : 7.5}
                    fill="var(--ws-accent, #7C3AED)"
                    fillOpacity={isHovered ? '0.18' : '0.12'}
                  />
                )}
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={isHovered ? 5 : isLatest ? 4.5 : 2.8}
                  fill={isLatest || isHovered ? 'var(--ws-accent, #7C3AED)' : 'var(--adm-surface)'}
                  stroke="var(--ws-accent, #7C3AED)"
                  strokeWidth={isHovered || isLatest ? '2.4' : '1.9'}
                />
                <text
                  x={c.x}
                  y={height - 7}
                  textAnchor="middle"
                  fill={isHovered ? 'var(--adm-text)' : 'var(--adm-muted)'}
                  fontWeight={isHovered ? '700' : '500'}
                  fontSize="10"
                >
                  {c.pt.label}
                </text>
              </g>
            );
          })}

          {latestCoord && hoverIdx === null && (
            <g transform={`translate(${latestCoord.x}, ${Math.max(16, latestCoord.y - 19)})`}>
              <rect
                x="-22"
                y="-11"
                width="44"
                height="19"
                rx="6.5"
                fill="var(--ws-accent, #7C3AED)"
              />
              <text
                x="0"
                y="2"
                textAnchor="middle"
                fill="#ffffff"
                fontSize="10.2"
                fontWeight="700"
              >
                {latestCoord.pt.value >= 1000
                  ? `${(latestCoord.pt.value / 1000).toFixed(1)}k`
                  : latestCoord.pt.value}
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Balanced Chart Summary Strip matching Lead Sources visual weight */}
      <div className="adm-ov-line-summary">
        {metric === 'clients' ? (
          <>
            <div className="adm-ov-line-stat">
              <span className="adm-ov-line-stat-dot" aria-hidden="true" />
              <span>{translateText('Current total')}</span>
              <strong>{formatVal(lastChrono)}</strong>
            </div>
            <div className="adm-ov-line-stat">
              <span>{translateText('Net growth')}</span>
              <strong
                className={netGrowth > 0 ? 'is-up' : undefined}
                dir="ltr"
              >
                {netGrowth >= 0 ? `+${netGrowth.toLocaleString('en-US')}` : netGrowth.toLocaleString('en-US')}
              </strong>
            </div>
            <div className="adm-ov-line-stat">
              <span>{translateText('Period start')}</span>
              <strong>{formatVal(firstChrono)}</strong>
            </div>
          </>
        ) : (
          <>
            <div className="adm-ov-line-stat">
              <span className="adm-ov-line-stat-dot" aria-hidden="true" />
              <span>{translateText('Period total')}</span>
              <strong>{formatVal(Math.round(periodSum * 100) / 100)}</strong>
            </div>
            <div className="adm-ov-line-stat">
              <span>{translateText('Peak')}</span>
              <strong>{formatVal(peakVal)}</strong>
            </div>
            <div className="adm-ov-line-stat">
              <span>{translateText('Latest')}</span>
              <strong>{formatVal(lastChrono)}</strong>
            </div>
          </>
        )}
      </div>
    </div>
  );
});

export function AdminDashboard() {
  const { formatPrice } = useCurrency();
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const reducedMotion = useReducedMotion();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('view') === 'health' ? 'health' : 'overview';

  const [reload, setReload] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const [chartMetric, setChartMetric] = useState<OverviewChartMetric>('leads');
  const [chartRange, setChartRange] = useState<OverviewRange>('30d');
  const [customDateFilter, setCustomDateFilter] = useState<AdminDateFilterValue | null>(null);
  const [datePopoverOpen, setDatePopoverOpen] = useState(false);
  const [hoveredDonutKey, setHoveredDonutKey] = useState<string | null>(null);
  const [healthFilter, setHealthFilter] = useState<HealthFilterTab>('all');
  const [healthPage, setHealthPage] = useState(1);
  const [healthPageSize, setHealthPageSize] = useState(10);

  useEffect(() => {
    const update = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) setReload(n => n + 1);
    };
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const overview = useAdminOverviewData({
    reload,
    enabled: true,
    workspaceScope: 'all',
    ar,
    uiLang,
    dateFilter: customDateFilter,
    healthImmediate: activeTab === 'health',
  });

  const isChartLoading =
    chartMetric === 'revenue'
      ? overview.revenueLoading
      : chartMetric === 'clients'
        ? overview.clientsLoading
        : overview.leadsLoading;

  // Automatically default chart metric to 'clients' when leads are empty so real account growth is spotlighted immediately
  useEffect(() => {
    if (
      !overview.loading &&
      !customDateFilter &&
      overview.totalLeads === 0 &&
      overview.totalClientAccounts > 0 &&
      chartMetric === 'leads'
    ) {
      setChartMetric('clients');
    }
  }, [overview.loading, customDateFilter, overview.totalLeads, overview.totalClientAccounts]);

  const switchSubTab = (next: 'overview' | 'health') => {
    if (next === 'health') {
      setSearchParams({ view: 'health' }, { replace: true });
    } else {
      const copy = new URLSearchParams(searchParams);
      copy.delete('view');
      setSearchParams(copy, { replace: true });
    }
  };

  const handleRangeSelectChange = (nextVal: string) => {
    if (nextVal === 'custom') {
      if (!customDateFilter) {
        const today = toLocalDateKey(new Date());
        setCustomDateFilter({ start: today, end: today });
      }
      setChartRange('custom');
      setDatePopoverOpen(true);
      return;
    }
    setCustomDateFilter(null);
    setChartRange(nextVal as OverviewRange);
  };

  const handleCustomDateChange = (next: AdminDateFilterValue | null) => {
    setCustomDateFilter(next);
    if (next) {
      setChartRange('custom');
    } else if (chartRange === 'custom') {
      setChartRange('30d');
    }
  };

  const { buildSeries } = overview;
  const chartSeries = useMemo(
    () => buildSeries(chartMetric, customDateFilter ? 'custom' : chartRange, customDateFilter),
    [buildSeries, chartMetric, chartRange, customDateFilter],
  );
  const formatChartValue = useCallback(
    (val: number) => chartMetric === 'revenue' ? formatPrice(val, 'USD') : val.toLocaleString('en-US'),
    [chartMetric, formatPrice],
  );

  const metricOptions = useMemo(
    () => [
      { value: 'leads', label: translateText('Leads'), icon: <Users size={12} /> },
      { value: 'clients', label: translateText('Client Accounts'), icon: <Building2 size={12} /> },
      { value: 'revenue', label: translateText('Revenue'), icon: <Coins size={12} /> },
    ],
    [uiLang],
  );

  const rangeOptions = useMemo(
    () => [
      { value: '7d', label: translateText('Last 7 days'), icon: <Clock size={12} /> },
      { value: '30d', label: translateText('Last 30 days'), icon: <Clock size={12} /> },
      { value: '90d', label: translateText('Last 90 days'), icon: <Clock size={12} /> },
      {
        value: 'custom',
        label: customDateFilter
          ? formatAdminDateRangeLabel(customDateFilter, uiLang)
          : translateText('Custom date…'),
        icon: <CalendarDays size={12} />,
      },
    ],
    [uiLang, customDateFilter],
  );

  const comparisonLabel = customDateFilter
    ? translateText('vs previous period')
    : translateText('vs last 30 days');

  const renderDelta = (delta: number | null, suffix = '%') => {
    if (delta === null) {
      return (
        <span className="adm-ov-delta is-flat">
          {customDateFilter
            ? translateText('Selected date baseline')
            : translateText('Last 30 days baseline')}
        </span>
      );
    }
    const isUp = delta >= 0;
    return (
      <span className={`adm-ov-delta ${isUp ? 'is-up' : 'is-down'}`}>
        {isUp ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
        <span dir="ltr">{isUp ? `+${delta}${suffix}` : `${delta}${suffix}`}</span>
        <span>{comparisonLabel}</span>
      </span>
    );
  };

  const renderServiceName = (item: DashboardHealthItem) => {
    if (item.id === 'firestore' || /firestore|cloud data/i.test(item.name)) {
      return translateText('Cloud Data Sync');
    }
    if (item.id === 'functions' || /functions|backend services/i.test(item.name)) {
      return translateText('Backend Services');
    }
    if (item.id === 'gos-api') return 'GOS API';
    if (item.id === 'meta-messenger') return translateText('Meta — Facebook Messenger');
    if (item.id === 'meta-instagram') return translateText('Meta — Instagram');
    if (item.id === 'meta-whatsapp') return translateText('Meta — WhatsApp Business');
    if (item.id === 'marketing-tracking') return translateText('Meta Pixel & Marketing Tracking');
    if (item.id === 'integration-gmail') return translateText('Gmail / Google Workspace');
    if (item.id === 'integration-google-calendar') return translateText('Google Calendar');
    if (item.id === 'platform-smtp') return translateText('Platform Email (SMTP)');
    if (item.id === 'custom-domains') return translateText('Custom Domains & SSL');
    return translateText(item.name);
  };

  const renderServiceMode = (item: DashboardHealthItem) => {
    const m = (item.mode || '').toLowerCase();
    if (!m || m === 'server' || m === 'unknown') return '';
    if (m === 'sandbox') return translateText('Sandbox environment');
    if (m === 'live') return translateText('Live environment');
    if (m === 'manual') return translateText('Manual method');
    if (m === 'oauth') return translateText('OAuth / Cloud API');
    if (m === 'ssl') return 'DNS & SSL';
    if (m === 'cloud') return translateText('Cloud sync');
    if (m === 'webhook') return 'Webhook';
    return item.mode;
  };

  const renderServiceDetail = (detail: string) => {
    const cleaned = detail.replace(/firebase|firestore|database/gi, 'Cloud').trim();
    if (/^server read completed\.?$/i.test(cleaned)) {
      return translateText('Server read completed.');
    }
    if (/^authenticated dashboard callable completed\.?$/i.test(cleaned)) {
      return translateText('Authenticated dashboard callable completed.');
    }
    if (/^health endpoint responded successfully\.?$/i.test(cleaned)) {
      return translateText('Health endpoint responded successfully.');
    }
    if (/^not connected yet\.?$/i.test(cleaned)) {
      return translateText('Not connected yet.');
    }
    if (/^disabled in payment settings\.?$/i.test(cleaned)) {
      return translateText('Disabled in payment settings.');
    }
    if (/^manual payment method configured and active\.?$/i.test(cleaned)) {
      return translateText('Manual payment method configured and active.');
    }
    if (/^channel connected and active\.?$/i.test(cleaned)) {
      return translateText('Channel connected and active.');
    }
    if (/^no custom domains connected yet\.?$/i.test(cleaned)) {
      return translateText('No custom domains connected yet.');
    }
    if (/^no meta pixel, ga4, or marketing webhook configured\.?$/i.test(cleaned)) {
      return translateText('No Meta Pixel, GA4, or marketing webhook configured.');
    }
    const connectedMatch = cleaned.match(/^Connected \((.+)\)\.?$/i);
    if (connectedMatch) {
      return `${translateText('Connected')} (${connectedMatch[1]})`;
    }
    const activeMatch = cleaned.match(/^Active \((.+)\)\.?$/i);
    if (activeMatch) {
      return `${translateText('Active')} (${activeMatch[1]})`;
    }
    const httpFail = cleaned.match(/^provider check failed \((HTTP \d{3})\)\.?$/i);
    if (httpFail) {
      return `${translateText('Provider check failed')} (${httpFail[1].toUpperCase()})`;
    }
    return translateText(cleaned);
  };

  const renderServiceIcon = (item: DashboardHealthItem) => {
    if (item.id === 'firestore') return <Database size={16} />;
    if (item.id === 'functions') return <Server size={16} />;
    if (item.id === 'gos-api') return <Code2 size={16} />;
    if (item.id === 'meta-messenger') return <FacebookIcon size={16} />;
    if (item.id === 'meta-instagram') return <InstagramIcon size={16} />;
    if (item.id === 'meta-whatsapp') return <MessageCircle size={16} />;
    if (item.id === 'marketing-tracking') return <Webhook size={16} />;
    if (item.id === 'integration-gmail' || item.id === 'platform-smtp') return <Mail size={16} />;
    if (item.id === 'integration-google-calendar') return <CalendarDays size={16} />;
    if (item.id === 'custom-domains') return <Globe size={16} />;
    if (item.id.startsWith('manual-') || item.mode === 'manual') return <Wallet size={16} />;
    if (item.category === 'connection') return <Plug size={16} />;
    return <CreditCard size={16} />;
  };

  const filteredHealthItems = useMemo(() => {
    if (healthFilter === 'all') return overview.healthItems;
    return overview.healthItems.filter(item => {
      const cat =
        item.category ??
        (['firestore', 'functions', 'gos-api'].includes(item.id) ? 'service' : 'payment');
      return cat === healthFilter;
    });
  }, [overview.healthItems, healthFilter]);
  const healthPageCount = Math.max(1, Math.ceil(filteredHealthItems.length / healthPageSize));
  const currentHealthPage = Math.min(healthPage, healthPageCount);
  const healthStart = (currentHealthPage - 1) * healthPageSize;
  const pagedHealthItems = filteredHealthItems.slice(healthStart, healthStart + healthPageSize);
  if (healthPage !== currentHealthPage) setHealthPage(currentHealthPage);

  const healthCounts = useMemo(() => {
    let service = 0;
    let payment = 0;
    let connection = 0;
    for (const item of overview.healthItems) {
      const cat =
        item.category ??
        (['firestore', 'functions', 'gos-api'].includes(item.id) ? 'service' : 'payment');
      if (cat === 'service') service++;
      else if (cat === 'payment') payment++;
      else connection++;
    }
    return {
      all: overview.healthItems.length,
      service,
      payment,
      connection,
    };
  }, [overview.healthItems]);

  const donutRadius = 44;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutSegments = overview.leadSources.reduce<
    Array<{
      key: string;
      color: string;
      dash: number;
      offset: number;
      label: string;
      count: number;
      percent: number;
    }>
  >((acc, slice) => {
    const prevSum = acc.reduce((sum, item) => sum + item.dash, 0);
    const dash = (slice.percent / 100) * donutCircumference;
    acc.push({
      key: slice.key,
      color: slice.color,
      dash,
      offset: -prevSum,
      label: ar ? slice.labelAr : translateText(slice.labelEn),
      count: slice.count,
      percent: slice.percent,
    });
    return acc;
  }, []);

  const hoveredDonutSlice = hoveredDonutKey
    ? donutSegments.find(s => s.key === hoveredDonutKey) ?? null
    : null;

  const badgeCountFormatted =
    overview.allTimeClientAccounts < 10 && overview.allTimeClientAccounts > 0
      ? String(overview.allTimeClientAccounts).padStart(2, '0')
      : String(overview.allTimeClientAccounts);

  const primaryRevenueValue = customDateFilter
    ? overview.recordedRevenueUsdTotal > 0
      ? overview.recordedRevenueUsdTotal
      : overview.mrrUsd
    : overview.mrrUsd > 0
      ? overview.mrrUsd
      : overview.recordedRevenueUsdTotal;

  const chartHeadingText = useMemo(() => {
    if (chartMetric === 'clients') {
      return translateText('Client Account Growth');
    }
    if (customDateFilter) {
      return `${translateText('Performance')} — ${formatAdminDateRangeLabel(customDateFilter, uiLang)}`;
    }
    if (chartRange === '7d') return translateText('Performance — Last 7 Days');
    if (chartRange === '90d') return translateText('Performance — Last 90 Days');
    return translateText('Performance — Last 30 Days');
  }, [chartMetric, chartRange, customDateFilter, uiLang]);

  return (
    <div className="adm-workspace adm-live-dashboard adm-ov-root" data-live-dashboard>
      {/* Top Page Heading */}
      <div className="adm-ov-head">
        <div>
          <div className="adm-ov-title-row">
            <h1>{translateText('Dashboard')}</h1>
            {!overview.loading && (
              <span className="adm-ov-count-pill" title={translateText('Client accounts')}>
                {badgeCountFormatted}
              </span>
            )}
            {customDateFilter && (
              <span className="adm-ov-active-date-pill">
                <CalendarDays size={11} aria-hidden="true" />
                <span>{formatAdminDateRangeLabel(customDateFilter, uiLang)}</span>
                <button
                  type="button"
                  aria-label={translateText('Clear date filter')}
                  onClick={() => handleCustomDateChange(null)}
                >
                  <X size={11} aria-hidden="true" />
                </button>
              </span>
            )}
          </div>
          <p className="adm-ov-subtitle">
            {translateText('Welcome, here is a quick overview of your account performance today.')}
          </p>
        </div>

        <div className="adm-ov-head-actions">
          {!online ? (
            <span className="adm-ov-sync-pill" role="status">
              {translateText('Offline · Live data unavailable')}
            </span>
          ) : overview.syncing ? (
            <span className="adm-ov-sync-pill" role="status">
              <span className="adm-ov-sync-dot" aria-hidden="true" />
              <span>{translateText('Syncing live data…')}</span>
            </span>
          ) : null}

          <button
            type="button"
            className="adm-btn-refresh"
            onClick={() => setReload(n => n + 1)}
            disabled={!online || overview.health.loading}
            aria-label={translateText('Check Status')}
          >
            <RefreshCw size={14} className={overview.health.loading ? 'adm-spin' : ''} />
            <span>{translateText('Check Status')}</span>
          </button>
        </div>
      </div>

      {/* Sub-Tabs: نظرة عامة | صحة النظام */}
      <div className="adm-ov-subtabs" role="tablist" aria-label={translateText('Dashboard views')}>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overview'}
          className={`adm-ov-subtab${activeTab === 'overview' ? ' is-active' : ''}`}
          onClick={() => switchSubTab('overview')}
        >
          <span>{translateText('Overview')}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'health'}
          className={`adm-ov-subtab${activeTab === 'health' ? ' is-active' : ''}`}
          onClick={() => switchSubTab('health')}
        >
          <span>{translateText('System Health')}</span>
          {overview.healthReady && (
            <span
              className={`adm-ov-subtab-dot${overview.failedHealthItems.length === 0 ? ' is-ok' : ''}`}
              aria-hidden="true"
            />
          )}
        </button>
      </div>

      {overview.error && (
        <div className="adm-ov-alert is-danger" role="alert">
          <div className="adm-ov-alert-main">
            <AlertCircle size={18} />
            <div className="adm-ov-alert-copy">
              <strong>{translateText('Live records unavailable')}</strong>
              <p>{overview.error}</p>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'overview' ? (
        <>
          {/* 4 Deduplicated Top KPI Cards */}
          <div className="adm-ov-kpis" aria-busy={overview.loading} data-loading={overview.loading || undefined}>
            <article className="adm-ov-kpi">
              <div className="adm-ov-kpi-top">
                <span>{translateText('Total Leads')}</span>
                <span className="adm-ov-kpi-icon" aria-hidden="true">
                  <Users size={15} />
                </span>
              </div>
              <strong className="adm-ov-kpi-value">
                {overview.leadsLoading ? <OverviewSkeleton kind="value" /> : overview.totalLeads.toLocaleString('en-US')}
              </strong>
              <div className="adm-ov-kpi-foot">
                {renderDelta(overview.leadsDeltaPct)}
                <span className="adm-ov-kpi-sub">
                  {overview.totalClientAccounts} {translateText('Client accounts')}
                </span>
              </div>
            </article>

            <article className="adm-ov-kpi">
              <div className="adm-ov-kpi-top">
                <span>{translateText('Active Deals & Subscriptions')}</span>
                <span className="adm-ov-kpi-icon" aria-hidden="true">
                  <Zap size={15} />
                </span>
              </div>
              <strong className="adm-ov-kpi-value">
                {overview.dealsSubsLoading
                  ? <OverviewSkeleton kind="value" />
                  : (overview.activeSubscriptions.length + overview.activeDealsCount).toLocaleString('en-US')}
              </strong>
              <div className="adm-ov-kpi-foot">
                {renderDelta(overview.activeDealsOrSubsDeltaPct)}
                <span className="adm-ov-kpi-sub">
                  {overview.activeSubscriptions.length} {translateText('subscriptions')}
                </span>
              </div>
            </article>

            <article className="adm-ov-kpi">
              <div className="adm-ov-kpi-top">
                <span>
                  {customDateFilter
                    ? translateText('Period Revenue')
                    : translateText('Recurring Revenue (MRR)')}
                </span>
                <span className="adm-ov-kpi-icon" aria-hidden="true">
                  <Coins size={15} />
                </span>
              </div>
              <strong className="adm-ov-kpi-value">
                {overview.revenueLoading ? <OverviewSkeleton kind="value" /> : formatPrice(primaryRevenueValue, 'USD')}
              </strong>
              <div className="adm-ov-kpi-foot">{renderDelta(overview.revenueDeltaPct)}</div>
            </article>

            <article className="adm-ov-kpi">
              <div className="adm-ov-kpi-top">
                <span>{translateText('Conversion Rate')}</span>
                <span className="adm-ov-kpi-icon" aria-hidden="true">
                  <BarChart3 size={15} />
                </span>
              </div>
              <strong className="adm-ov-kpi-value">
                {overview.leadsLoading ? <OverviewSkeleton kind="value" /> : `${overview.conversionRate}%`}
              </strong>
              <div className="adm-ov-kpi-foot">
                {overview.conversionDeltaPts !== null ? (
                  renderDelta(overview.conversionDeltaPts, ` ${translateText('pts')}`)
                ) : (
                  <span className="adm-ov-kpi-sub">
                    {overview.wonLeadsTotal} {translateText('won')}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => switchSubTab('health')}
                  className={`adm-ov-health-mini-btn ${
                    overview.healthReady && overview.failedHealthItems.length === 0
                      ? 'is-ok'
                      : 'is-warn'
                  }`}
                  title={translateText('System Health')}
                >
                  {overview.healthReady ? (
                    <>
                      <CheckCircle2 size={11} />
                      <span>
                        {overview.healthyChecks.length} / {overview.enabledChecks.length}{' '}
                        {translateText('healthy')}
                      </span>
                    </>
                  ) : (
                    <span>{translateText('Checking…')}</span>
                  )}
                </button>
              </div>
            </article>
          </div>

          {/* Conditional Real Alerts (Expiring Subscriptions & Gateway Failures) */}
          {(overview.expiringSoonSubscriptions.length > 0 ||
            overview.failedHealthItems.length > 0) && (
            <div className="adm-ov-alerts">
              {overview.expiringSoonSubscriptions.length > 0 && (
                <div className="adm-ov-alert is-warning" role="status">
                  <div className="adm-ov-alert-main">
                    <AlertTriangle size={19} />
                    <div className="adm-ov-alert-copy">
                      <strong>{translateText('Alert: Subscriptions expiring soon')}</strong>
                      <p>
                        {ar
                          ? `يوجد ${overview.expiringSoonSubscriptions.length} اشتراكات ستنتهي خلال 7 أيام. راجعها لتجنب توقف الخدمات.`
                          : `${overview.expiringSoonSubscriptions.length} ${translateText('subscriptions will expire within 7 days. Review them to avoid service interruption.')}`}
                      </p>
                    </div>
                  </div>
                  <Link to="/admin/plans" className="adm-ov-alert-cta">
                    <span>{translateText('View Subscriptions')}</span>
                  </Link>
                </div>
              )}

              {overview.failedHealthItems.length > 0 && (
                <div className="adm-ov-alert is-danger" role="alert">
                  <div className="adm-ov-alert-main">
                    <AlertCircle size={19} />
                    <div className="adm-ov-alert-copy">
                      <strong dir="ltr">
                        {overview.failedHealthItems
                          .map(item => formatHealthFailureAlert(item, ar))
                          .join('  |  ')}
                      </strong>
                      <p>
                        {translateText(
                          'One or more backend or payment gateway checks require attention.',
                        )}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="adm-ov-alert-cta"
                    onClick={() => switchSubTab('health')}
                  >
                    <span>{translateText('System Health')}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Row 2: Unified Smooth Line Chart + Lead Sources Donut Chart */}
          <div className="adm-ov-charts-row">
            <section className="adm-ov-card">
              <div className="adm-ov-card-head">
                <div className="adm-ov-card-title">
                  <h2>{chartHeadingText}</h2>
                </div>
                <div className="adm-ov-chart-controls">
                  <AdminCustomSelect
                    ariaLabel={translateText('Chart metric')}
                    value={chartMetric}
                    options={metricOptions}
                    onChange={val => setChartMetric(val as OverviewChartMetric)}
                  />
                  <AdminCustomSelect
                    ariaLabel={translateText('Reporting period')}
                    value={customDateFilter ? 'custom' : chartRange}
                    options={rangeOptions}
                    onChange={handleRangeSelectChange}
                  />
                  <AdminDateFilterPopover
                    value={customDateFilter}
                    onChange={handleCustomDateChange}
                    open={datePopoverOpen}
                    onOpenChange={setDatePopoverOpen}
                  />
                </div>
              </div>

              {isChartLoading ? <OverviewSkeleton kind="chart" /> : <OverviewLineChart
                points={chartSeries}
                metric={chartMetric}
                ar={ar}
                formatVal={formatChartValue}
              />}
            </section>

            <section className="adm-ov-card">
              <div className="adm-ov-card-head">
                <div className="adm-ov-card-title">
                  <h2>{translateText('Lead Sources')}</h2>
                </div>
                {customDateFilter && (
                  <span className="adm-ov-card-subpill">
                    {formatAdminDateRangeLabel(customDateFilter, uiLang)}
                  </span>
                )}
              </div>

              {overview.leadsLoading ? <OverviewSkeleton kind="ring" /> : <div className="adm-ov-donut-body">
                <div
                  className="adm-ov-donut-ring-wrap"
                  onMouseLeave={() => setHoveredDonutKey(null)}
                >
                  <svg
                    className="adm-ov-donut-svg"
                    viewBox="0 0 120 120"
                    role="img"
                    aria-label={translateText('Lead Sources')}
                  >
                    <circle
                      cx="60"
                      cy="60"
                      r={donutRadius}
                      fill="none"
                      stroke="var(--adm-soft)"
                      strokeWidth="14"
                    />
                    <AnimatePresence>
                    {donutSegments.map(seg => {
                      const isHovered = hoveredDonutKey === seg.key;
                      return (
                        <motion.circle
                          key={seg.key}
                          cx="60"
                          cy="60"
                          r={donutRadius}
                          fill="none"
                          stroke={seg.color}
                          strokeWidth={isHovered ? '16' : '14'}
                          initial={{ strokeDasharray: `0 ${donutCircumference}`, strokeDashoffset: seg.offset, opacity: 0 }}
                          animate={{
                            strokeDasharray: `${Math.max(0, seg.dash - 2)} ${donutCircumference}`,
                            strokeDashoffset: seg.offset,
                            opacity: hoveredDonutKey && !isHovered ? 0.62 : 1,
                          }}
                          exit={{ strokeDasharray: `0 ${donutCircumference}`, opacity: 0 }}
                          transition={{ duration: reducedMotion ? 0 : 0.32, ease: [0.22, 1, 0.36, 1] }}
                          style={{
                            cursor: 'pointer',
                            transition: 'stroke-width 0.16s ease, opacity 0.16s ease',
                          }}
                          onMouseEnter={() => setHoveredDonutKey(seg.key)}
                        />
                      );
                    })}
                    </AnimatePresence>
                  </svg>
                  <div className="adm-ov-donut-center">
                    <strong>
                      {hoveredDonutSlice
                        ? hoveredDonutSlice.count.toLocaleString('en-US')
                        : overview.totalLeads.toLocaleString('en-US')}
                    </strong>
                    <span>
                      {hoveredDonutSlice ? hoveredDonutSlice.label : translateText('Total')}
                    </span>
                  </div>
                </div>

                {overview.leadSources.length > 0 ? (
                  <div className="adm-ov-donut-legend">
                    {overview.leadSources.map(slice => {
                      const active = hoveredDonutKey === slice.key;
                      return (
                        <div
                          key={slice.key}
                          className={`adm-ov-legend-row${active ? ' is-hovered' : ''}`}
                          onMouseEnter={() => setHoveredDonutKey(slice.key)}
                          onMouseLeave={() => setHoveredDonutKey(null)}
                        >
                          <span className="adm-ov-legend-label">
                            <span
                              className="adm-ov-legend-dot"
                              style={{ background: slice.color }}
                              aria-hidden="true"
                            />
                            <span>{ar ? slice.labelAr : translateText(slice.labelEn)}</span>
                          </span>
                          <span className="adm-ov-legend-pct">{slice.percent}%</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="adm-ov-empty" style={{ padding: '8px 6px' }}>
                    {customDateFilter
                      ? translateText('No leads recorded for the selected date.')
                      : translateText('No lead sources recorded yet.')}
                  </div>
                )}
              </div>}
            </section>
          </div>

          {/* Row 3: Recent Conversations + Top Templates */}
          <div className="adm-ov-pair-row">
            <section className="adm-ov-card">
              <div className="adm-ov-card-head">
                <div className="adm-ov-card-title">
                  <MessagesSquare size={17} />
                  <h2>{translateText('Recent Conversations')}</h2>
                </div>
                <Link to="/admin/conversations" className="adm-ov-head-btn">
                  <span>{translateText('View all')}</span>
                </Link>
              </div>

              {overview.conversationsLoading ? <OverviewSkeleton /> : overview.recentConversations.length > 0 ? (
                <div className="adm-ov-conv-list">
                  {overview.recentConversations.map(conv => (
                    <Link key={conv.id} to="/admin/conversations" className="adm-ov-conv-item">
                      <div className="adm-ov-conv-main">
                        <span className="adm-ov-conv-avatar">{conv.initials}</span>
                        <div className="adm-ov-conv-copy">
                          <strong>{conv.customerName}</strong>
                          <p>{conv.snippet || conv.workspaceName}</p>
                        </div>
                      </div>
                      <span className="adm-ov-conv-time">
                        <span className="adm-ov-conv-dot" aria-hidden="true" />
                        <span>{formatRelativeTime(conv.timestampIso, ar, uiLang)}</span>
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="adm-ov-empty">
                  {translateText('No conversations recorded across workspaces yet.')}
                </div>
              )}
            </section>

            <section className="adm-ov-card">
              <div className="adm-ov-card-head">
                <div className="adm-ov-card-title">
                  <Layers size={17} />
                  <h2>{translateText('Top Templates Used')}</h2>
                </div>
                <Link to="/admin/templates" className="adm-ov-head-btn">
                  <span>{translateText('Browse templates')}</span>
                </Link>
              </div>

              {overview.templatesLoading ? <OverviewSkeleton /> : overview.topTemplates.length > 0 ? (
                <table className="adm-ov-tpl-table">
                  <thead>
                    <tr>
                      <th>{translateText('Template')}</th>
                      <th>{translateText('Usage')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.topTemplates.map(tpl => (
                      <tr key={tpl.id}>
                        <td>
                          <div className="adm-ov-tpl-cell">
                            <span className="adm-ov-tpl-icon" aria-hidden="true">
                              {/form/i.test(tpl.category) ? (
                                <FileText size={15} />
                              ) : /automation|workflow/i.test(tpl.category) ? (
                                <Workflow size={15} />
                              ) : (
                                <LayoutTemplate size={15} />
                              )}
                            </span>
                            <strong title={tpl.name}>{tpl.name}</strong>
                          </div>
                        </td>
                        <td className="adm-ov-tpl-uses">
                          {tpl.usageCount.toLocaleString('en-US')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="adm-ov-empty">
                  {translateText('No templates published in the library yet.')}
                </div>
              )}
            </section>
          </div>

          {/* Row 4: Recent Activity + Quick Links */}
          <div className="adm-ov-pair-row is-asymmetric">
            <section className="adm-ov-card">
              <div className="adm-ov-card-head">
                <div className="adm-ov-card-title">
                  <Activity size={17} />
                  <h2>{translateText('Recent Activity')}</h2>
                </div>
                <Link to="/admin/analytics" className="adm-ov-head-btn">
                  <span>{translateText('View all')}</span>
                </Link>
              </div>

              {overview.activityLoading ? <OverviewSkeleton /> : overview.recentActivity.length > 0 ? (
                <div className="adm-ov-activity-list">
                  {overview.recentActivity.map(act => (
                    <div key={act.id} className="adm-ov-activity-row">
                      <div className="adm-ov-activity-main">
                        <span className="adm-ov-activity-icon" aria-hidden="true">
                          {act.kind === 'subscription' ? (
                            <CreditCard size={15} />
                          ) : act.kind === 'account' ? (
                            <Users size={15} />
                          ) : act.kind === 'template' ? (
                            <Layers size={15} />
                          ) : (
                            <Activity size={15} />
                          )}
                        </span>
                        <strong>{ar ? act.titleAr : act.titleEn}</strong>
                      </div>
                      <span className="adm-ov-activity-time">
                        {formatRelativeTime(act.timestampIso, ar, uiLang)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="adm-ov-empty">
                  {translateText('No operational events recorded.')}
                </div>
              )}
            </section>

            <section className="adm-ov-card">
              <div className="adm-ov-card-head">
                <div className="adm-ov-card-title">
                  <h2>{translateText('Quick Links')}</h2>
                </div>
              </div>

              <div className="adm-ov-quick-links">
                <Link to="/admin/users" className="adm-ov-quick-link">
                  <span className="adm-ov-quick-link-main">
                    <span className="adm-ov-quick-link-icon" aria-hidden="true">
                      <Users size={16} />
                    </span>
                    <strong>{translateText('Manage Client Accounts')}</strong>
                  </span>
                  <ChevronRight
                    size={15}
                    className="adm-ov-quick-link-chevron"
                    aria-hidden="true"
                  />
                </Link>

                <Link to="/admin/plans" className="adm-ov-quick-link">
                  <span className="adm-ov-quick-link-main">
                    <span className="adm-ov-quick-link-icon" aria-hidden="true">
                      <CreditCard size={16} />
                    </span>
                    <strong>{translateText('View Subscriptions')}</strong>
                  </span>
                  <ChevronRight
                    size={15}
                    className="adm-ov-quick-link-chevron"
                    aria-hidden="true"
                  />
                </Link>

                <Link to="/admin/templates" className="adm-ov-quick-link">
                  <span className="adm-ov-quick-link-main">
                    <span className="adm-ov-quick-link-icon" aria-hidden="true">
                      <Layers size={16} />
                    </span>
                    <strong>{translateText('Browse Templates')}</strong>
                  </span>
                  <ChevronRight
                    size={15}
                    className="adm-ov-quick-link-chevron"
                    aria-hidden="true"
                  />
                </Link>

                <Link to="/admin/tools" className="adm-ov-quick-link">
                  <span className="adm-ov-quick-link-main">
                    <span className="adm-ov-quick-link-icon" aria-hidden="true">
                      <Grid2X2 size={16} />
                    </span>
                    <strong>{translateText('Platform Tools')}</strong>
                  </span>
                  <ChevronRight
                    size={15}
                    className="adm-ov-quick-link-chevron"
                    aria-hidden="true"
                  />
                </Link>
              </div>
            </section>
          </div>
        </>
      ) : (
        /* System Health Tab View — Core Services, Payment Gateways/Methods & Meta/External Connections */
        <section className="adm-health-card" aria-label={translateText('System Health')}>
          {overview.health.error ? (
            <div className="adm-ov-alert is-danger" role="alert">
              <div className="adm-ov-alert-main">
                <AlertCircle size={19} />
                <div className="adm-ov-alert-copy">
                  <strong>{translateText('Check failed')}</strong>
                  <p>{overview.health.error}</p>
                </div>
              </div>
            </div>
          ) : overview.failedHealthItems.length > 0 ? (
            <div className="adm-ov-alert is-danger" role="alert">
              <div className="adm-ov-alert-main">
                <AlertCircle size={19} />
                <div className="adm-ov-alert-copy">
                  <strong dir="ltr">
                    {overview.failedHealthItems
                      .map(item => formatHealthFailureAlert(item, ar))
                      .join('  |  ')}
                  </strong>
                </div>
              </div>
            </div>
          ) : overview.healthReady ? (
            <div className="adm-ov-alert is-success" role="status">
              <div className="adm-ov-alert-main">
                <CheckCircle2 size={19} />
                <div className="adm-ov-alert-copy">
                  <strong>
                    {translateText(
                      'All active system services, payment methods, and connections are healthy',
                    )}
                  </strong>
                  <p>
                    {overview.healthyChecks.length} / {overview.enabledChecks.length}{' '}
                    {translateText('active checks verified')}
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          <div className="adm-health-toolbar">
            <div className="adm-health-toolbar-start">
              <button
                type="button"
                className="adm-health-recheck-btn"
                disabled={!online || overview.health.loading}
                onClick={() => setReload(n => n + 1)}
              >
                <RefreshCw size={15} className={overview.health.loading ? 'adm-spin' : ''} />
                <span>{translateText('Recheck')}</span>
              </button>

              <div
                className="adm-health-filter-pills"
                role="tablist"
                aria-label={translateText('Filter health checks')}
              >
                {(
                  [
                    { id: 'all', label: translateText('All'), count: healthCounts.all },
                    {
                      id: 'service',
                      label: translateText('Core Services'),
                      count: healthCounts.service,
                    },
                    {
                      id: 'payment',
                      label: translateText('Payment Methods'),
                      count: healthCounts.payment,
                    },
                    {
                      id: 'connection',
                      label: translateText('Meta & Connections'),
                      count: healthCounts.connection,
                    },
                  ] as const
                ).map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={healthFilter === tab.id}
                    className={`adm-health-filter-pill${healthFilter === tab.id ? ' is-active' : ''}`}
                    onClick={() => { setHealthFilter(tab.id); setHealthPage(1); }}
                  >
                    <span>{tab.label}</span>
                    <span className="adm-health-filter-count">{tab.count}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="adm-health-toolbar-actions">
              <Link to="/admin/payments-gateways" className="adm-ov-head-btn">
                <span>{translateText('Manage payment gateways')}</span>
                <ArrowUpRight size={14} />
              </Link>
              <Link to="/admin/integrations" className="adm-ov-head-btn">
                <span>{translateText('Manage integrations')}</span>
                <ArrowUpRight size={14} />
              </Link>
            </div>
          </div>

          <div className="adm-health-table-box">
            <table className="adm-health-table">
              <thead>
                <tr>
                  <th>{translateText('Service / Integration')}</th>
                  <th>{translateText('Category')}</th>
                  <th>{translateText('Status')}</th>
                  <th>{translateText('Last checked')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredHealthItems.length > 0 ? (
                  pagedHealthItems.map(item => {
                    const modeText = renderServiceMode(item);
                    const isHealthy = item.status === 'healthy';
                    const isFailed = item.status === 'error' || item.status === 'unreachable';
                    const isDisabled = item.status === 'disabled';
                    const isNotConfigured = item.status === 'not_configured';
                    const isConnection = item.category === 'connection';

                    const pillClass = isHealthy
                      ? 'is-healthy'
                      : isFailed
                        ? 'is-failed'
                        : isDisabled || isNotConfigured
                          ? 'is-disabled'
                          : 'is-unverified';
                    const pillLabel = isHealthy
                      ? isConnection
                        ? translateText('Connected')
                        : translateText('Healthy')
                      : isFailed
                        ? item.status === 'unreachable'
                          ? translateText('Unreachable')
                          : translateText('Check failed')
                        : isConnection
                          ? translateText('Not connected')
                          : isDisabled
                            ? translateText('Disabled')
                            : isNotConfigured
                              ? translateText('Not configured')
                              : translateText('Unverified');

                    const categoryLabel =
                      item.category === 'connection'
                        ? translateText(item.kind || 'External integration')
                        : item.category === 'payment'
                          ? translateText(item.kind || 'Payment gateway')
                          : translateText(item.kind || 'Infrastructure');

                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="adm-health-svc-cell">
                            <span className="adm-health-svc-icon" aria-hidden="true">
                              {renderServiceIcon(item)}
                            </span>
                            <div>
                              <div className="adm-health-svc-title">
                                <strong>{renderServiceName(item)}</strong>
                                {modeText && (
                                  <span className="adm-health-svc-mode">{modeText}</span>
                                )}
                              </div>
                              <small className="adm-health-svc-detail" dir="auto">
                                {renderServiceDetail(item.detail)}
                              </small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="adm-health-kind-tag">{categoryLabel}</span>
                        </td>
                        <td>
                          <div className="adm-health-status-wrap">
                            <span className={`adm-health-pill ${pillClass}`}>
                              {isHealthy ? (
                                <Check size={13} />
                              ) : isFailed ? (
                                <X size={13} />
                              ) : null}
                              <span>{pillLabel}</span>
                            </span>
                            {item.manageTo && (isFailed || isNotConfigured) && (
                              <Link to={item.manageTo} className="adm-health-row-link">
                                <span>{translateText('Configure')}</span>
                                <ArrowUpRight size={11} />
                              </Link>
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="adm-health-checked-cell" dir="ltr">
                            <span>{formatHealthTimestamp(overview.health.data?.checkedAt)}</span>
                            {item.latencyMs !== null && (
                              <span className="adm-health-latency">({item.latencyMs} ms)</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={4} className="adm-ov-empty">
                      {overview.health.loading
                        ? translateText('Checking backend connections…')
                        : translateText('No health checks available in this category.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="adm-health-pagination">
            <div className="adm-health-page-size">
              <span>{translateText('Rows per page')}</span>
              <AdminCustomSelect value={String(healthPageSize)} options={[5, 10, 20, 50].map(size => ({ value: String(size), label: String(size) }))} ariaLabel={translateText('Rows per page')} onChange={value => { setHealthPageSize(Number(value)); setHealthPage(1); }} size="xs" />
            </div>
            <span role="status" className="adm-health-page-summary">{translateText(`Showing ${filteredHealthItems.length ? healthStart + 1 : 0}–${Math.min(healthStart + healthPageSize, filteredHealthItems.length)} of ${filteredHealthItems.length}`)}</span>
            <nav aria-label={translateText('Pagination')}>
              <button type="button" disabled={currentHealthPage === 1} onClick={() => setHealthPage(currentHealthPage - 1)}>{translateText('Previous')}</button>
              <span>{currentHealthPage} / {healthPageCount}</span>
              <button type="button" disabled={currentHealthPage === healthPageCount} onClick={() => setHealthPage(currentHealthPage + 1)}>{translateText('Next')}</button>
            </nav>
          </div>
        </section>
      )}
    </div>
  );
}
