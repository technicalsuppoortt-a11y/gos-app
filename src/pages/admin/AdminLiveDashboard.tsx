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
  ChevronRight,
  Clock,
  Coins,
  CreditCard,
  FileText,
  Grid2X2,
  Layers,
  LayoutTemplate,
  MessagesSquare,
  RefreshCw,
  Users,
  Workflow,
  X,
  Zap,
} from 'lucide-react';
import { useCurrency } from '../../context/CurrencyContext';
import { translateText, useUILanguage } from '../../i18n/display';
import { safeDate } from '../../utils/safeDate';
import {
  AdminCustomSelect,
  AdminDateFilterPopover,
  type AdminDateFilterValue,
} from './AdminDashboardControls';
import {
  formatAdminDateRangeLabel,
  resolveAdminDateLocale,
  toLocalDateKey,
  useAdminOverviewData,
  type ChartPoint,
  type OverviewChartMetric,
  type OverviewRange,
} from './useAdminOverviewData';
import './admin-dashboard.css';
import { useOverviewChartMotion } from './useOverviewChartMotion';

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
  const padLeft = 46;
  const padRight = 22;
  const padTop = 26;
  const padBottom = 28;
  const plotInsetLeft = 22;
  const plotInsetRight = 14;
  const plotW = width - padLeft - padRight;
  const innerPlotW = Math.max(40, plotW - plotInsetLeft - plotInsetRight);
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
    const x = padLeft + plotInsetLeft + ratioX * innerPlotW;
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
                  x={padLeft - 10}
                  y={y + 3.5}
                  textAnchor="end"
                  direction="ltr"
                  style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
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

          {latestCoord && hoverIdx === null && (() => {
            const latestLabel = latestCoord.pt.value >= 1000
              ? `${(latestCoord.pt.value / 1000).toFixed(1)}k`
              : String(latestCoord.pt.value);
            const pillW = Math.max(44, latestLabel.length * 7.2 + 16);
            const pillX = Math.min(
              width - padRight - pillW / 2,
              Math.max(padLeft + pillW / 2 + 4, latestCoord.x),
            );
            return (
              <g transform={`translate(${pillX}, ${Math.max(16, latestCoord.y - 19)})`}>
                <rect
                  x={-pillW / 2}
                  y="-11"
                  width={pillW}
                  height="19"
                  rx="6.5"
                  fill="var(--ws-accent, #7C3AED)"
                />
                <text
                  x="0"
                  y="2"
                  textAnchor="middle"
                  direction="ltr"
                  style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
                  fill="#ffffff"
                  fontSize="10.2"
                  fontWeight="700"
                >
                  {latestLabel}
                </text>
              </g>
            );
          })()}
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

  const [reload, setReload] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const [chartMetric, setChartMetric] = useState<OverviewChartMetric>('leads');
  const [chartRange, setChartRange] = useState<OverviewRange>('30d');
  const [customDateFilter, setCustomDateFilter] = useState<AdminDateFilterValue | null>(null);
  const [datePopoverOpen, setDatePopoverOpen] = useState(false);
  const [hoveredDonutKey, setHoveredDonutKey] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams.has('view')) {
      const copy = new URLSearchParams(searchParams);
      copy.delete('view');
      setSearchParams(copy, { replace: true });
    }
  }, [searchParams, setSearchParams]);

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
    healthImmediate: false,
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

  const donutRadius = 52;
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
            disabled={!online || overview.syncing}
            aria-label={translateText('Refresh')}
          >
            <RefreshCw size={14} className={overview.syncing ? 'adm-spin' : ''} />
            <span>{translateText('Refresh')}</span>
          </button>
        </div>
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
              </div>
            </article>
          </div>

          {/* Conditional Real Alerts (Expiring Subscriptions) */}
          {overview.expiringSoonSubscriptions.length > 0 && (
            <div className="adm-ov-alerts">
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
                    viewBox="0 0 136 136"
                    role="img"
                    aria-label={translateText('Lead Sources')}
                  >
                    <circle
                      cx="68"
                      cy="68"
                      r={donutRadius}
                      fill="none"
                      stroke="var(--adm-soft)"
                      strokeWidth="12"
                    />
                    <AnimatePresence>
                    {donutSegments.map(seg => {
                      const isHovered = hoveredDonutKey === seg.key;
                      return (
                        <motion.circle
                          key={seg.key}
                          cx="68"
                          cy="68"
                          r={donutRadius}
                          fill="none"
                          stroke={seg.color}
                          strokeWidth={isHovered ? '13.5' : '12'}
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
    </div>
  );
}
