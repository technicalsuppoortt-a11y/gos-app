import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSelector } from 'react-redux';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Coins,
  Cpu,
  ExternalLink,
  Download,
  FileText,
  Layers,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Store,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useCurrency } from '../../context/CurrencyContext';
import { translateText, translateTextForLanguage, useUILanguage } from '../../i18n/display';
import type { RootState } from '../../store';
import { formatCurrencyAmount, SUPPORTED_CURRENCIES, toWesternDigits } from '../../utils/currency';
import { safeDate } from '../../utils/safeDate';
import { showToast } from '../../utils/toast';
import { exportAnalyticsExcel } from './exportAnalyticsExcel';
import { AdminCustomSelect, type AdminSelectOption } from './AdminDashboardControls';

export const AdminDropdown = AdminCustomSelect;
import {
  formatAnalyticsPeriodDisplay,
  resolvePeriodWindow,
  useAdminAnalyticsData,
  type AccountStatusSlice,
  type AIConsumptionRow,
  type AnalyticsPeriodPreset,
  type AnalyticsPeriodState,
  type AnalyticsTabId,
} from './useAdminAnalyticsData';
import {
  parseLocalDateKey,
  resolveAdminDateLocale,
  toLocalDateKey,
  type ChartPoint,
} from './useAdminOverviewData';
import { useOverviewChartMotion } from './useOverviewChartMotion';
import './admin-dashboard.css';
import './admin-controls.css';
import './admin-analytics.css';

/* ==========================================================================
   Formatting & Geometry Helpers
   ========================================================================== */

const ARABIC_CURRENCY_SUFFIX: Record<string, string> = {
  SAR: 'ر.س',
  AED: 'د.إ',
  EGP: 'ج.م',
  QAR: 'ر.ق',
  KWD: 'د.ك',
  BHD: 'د.ب',
  OMR: 'ر.ع',
  JOD: 'د.أ',
  LBP: 'ل.ل',
  MAD: 'د.م',
  TND: 'د.ت',
  DZD: 'د.ج',
  IQD: 'د.ع',
};

function formatAnalyticsMoney(amount: number, currencyCode: string, ar: boolean): string {
  const safeAmt = Number.isFinite(amount) ? amount : 0;
  const code = (currencyCode || 'USD').trim().toUpperCase();
  if (ar && ARABIC_CURRENCY_SUFFIX[code]) {
    const meta = SUPPORTED_CURRENCIES.find(item => item.code === code);
    const decimals = meta && 'decimals' in meta ? meta.decimals : 2;
    const numStr = toWesternDigits(
      new Intl.NumberFormat('en-US', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }).format(safeAmt),
    );
    return `${numStr} ${ARABIC_CURRENCY_SUFFIX[code]}`;
  }
  return formatCurrencyAmount(safeAmt, code);
}

function formatDateTimeShort(iso: string, uiLang: string): string {
  const dt = safeDate(iso);
  if (!dt) return '—';
  const locale = resolveAdminDateLocale(uiLang);
  return dt.toLocaleDateString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildMonotoneCubicPath(coords: Array<{ x: number; y: number }>): string {
  const n = coords.length;
  if (n === 0) return '';
  if (n === 1) return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  if (n === 2) {
    const dx = (coords[1].x - coords[0].x) / 3;
    return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)} C ${(coords[0].x + dx).toFixed(1)} ${coords[0].y.toFixed(1)}, ${(coords[1].x - dx).toFixed(1)} ${coords[1].y.toFixed(1)}, ${coords[1].x.toFixed(1)} ${coords[1].y.toFixed(1)}`;
  }

  const dx: number[] = [];
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const spanX = coords[i + 1].x - coords[i].x || 1;
    const spanY = coords[i + 1].y - coords[i].y;
    dx.push(spanX);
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

function AnalyticsSkeleton({ kind = 'rows' }: { kind?: 'rows' | 'chart' | 'ring' | 'value' }) {
  return (
    <span
      className={`adm-ov-skeleton adm-ov-skeleton-${kind}`}
      role="status"
      aria-label={translateText('Syncing live data…')}
    >
      {kind === 'ring' && <span className="adm-ov-skeleton-ring-shape" aria-hidden="true" />}
      <span className="adm-ov-skeleton-bar" aria-hidden="true" />
      {kind !== 'value' && (
        <>
          <span className="adm-ov-skeleton-bar" aria-hidden="true" />
          <span className="adm-ov-skeleton-bar" aria-hidden="true" />
        </>
      )}
    </span>
  );
}

/* ==========================================================================
   Custom Period Control (Dropdown Trigger + Presets + Single/Range Calendar)
   ========================================================================== */

interface AnalyticsPeriodControlProps {
  value: AnalyticsPeriodState;
  onChange: (next: AnalyticsPeriodState) => void;
  ariaLabel: string;
  fullWidth?: boolean;
}

const AnalyticsPeriodControl: React.FC<AnalyticsPeriodControlProps> = ({
  value,
  onChange,
  ariaLabel,
  fullWidth = false,
}) => {
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const locale = resolveAdminDateLocale(uiLang);

  const [isOpen, setIsOpen] = useState(false);
  const triggerWrapRef = useRef<HTMLDivElement>(null);
  const triggerBtnRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const resolvedWin = useMemo(() => resolvePeriodWindow(value), [value]);
  const [mode, setMode] = useState<'single' | 'range'>('range');
  const [draftStart, setDraftStart] = useState<string>(resolvedWin.startDateKey);
  const [draftEnd, setDraftEnd] = useState<string>(resolvedWin.endDateKey);
  const [rangeAnchor, setRangeAnchor] = useState<string>('');
  const [viewMonth, setViewMonth] = useState<Date>(() => {
    const dt = parseLocalDateKey(resolvedWin.endDateKey) ?? new Date();
    return new Date(dt.getFullYear(), dt.getMonth(), 1);
  });

  const [todayKey] = useState(() => toLocalDateKey(new Date()));

  const handleToggleOpen = () => {
    if (!isOpen) {
      const win = resolvePeriodWindow(value);
      const single = value.preset === 'custom' && win.startDateKey === win.endDateKey;
      setMode(single ? 'single' : 'range');
      setDraftStart(win.startDateKey);
      setDraftEnd(win.endDateKey);
      setRangeAnchor('');
      const parsed = parseLocalDateKey(win.endDateKey) ?? new Date();
      setViewMonth(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
    }
    setIsOpen(prev => !prev);
  };

  useEffect(() => {
    if (!isOpen) return;
    const updatePosition = () => {
      const rect = triggerWrapRef.current?.getBoundingClientRect();
      if (!rect) return;
      const popWidth = Math.min(328, window.innerWidth - 20);
      const measuredHeight = popoverRef.current?.offsetHeight || 396;
      const top =
        rect.bottom + measuredHeight + 12 > window.innerHeight && rect.top > measuredHeight
          ? Math.max(10, rect.top - measuredHeight - 6)
          : Math.min(rect.bottom + 6, Math.max(10, window.innerHeight - measuredHeight - 10));
      const preferredLeft = ar ? rect.right - popWidth : rect.left;
      const left = Math.max(10, Math.min(preferredLeft, window.innerWidth - popWidth - 10));
      setCoords({ top, left });
    };

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!triggerWrapRef.current?.contains(target) && !popoverRef.current?.contains(target)) {
        setIsOpen(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsOpen(false);
        triggerBtnRef.current?.focus();
      }
    };

    updatePosition();
    const rafId = requestAnimationFrame(updatePosition);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, ar]);

  const weekdays = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) =>
        new Date(2026, 10, 1 + i).toLocaleDateString(locale, { weekday: 'short' }).slice(0, 3),
      ),
    [locale],
  );

  const year = viewMonth.getFullYear();
  const monthIdx = viewMonth.getMonth();
  const firstDayOffset = new Date(year, monthIdx, 1).getDay();
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const totalCells = Math.ceil((firstDayOffset + daysInMonth) / 7) * 7;
  const monthTitle = viewMonth.toLocaleDateString(locale, { month: 'long', year: 'numeric' });

  const selectPreset = (preset: AnalyticsPeriodPreset) => {
    onChange({ preset, custom: null });
    setIsOpen(false);
    triggerBtnRef.current?.focus();
  };

  const handleDayClick = (dayKey: string) => {
    if (mode === 'single') {
      setDraftStart(dayKey);
      setDraftEnd(dayKey);
      onChange({ preset: 'custom', custom: { start: dayKey, end: dayKey } });
      setIsOpen(false);
      triggerBtnRef.current?.focus();
      return;
    }
    if (!rangeAnchor) {
      setRangeAnchor(dayKey);
      setDraftStart(dayKey);
      setDraftEnd(dayKey);
    } else {
      const [s, e] = [rangeAnchor, dayKey].sort();
      setDraftStart(s);
      setDraftEnd(e);
      setRangeAnchor('');
    }
  };

  const handleApplyCustom = () => {
    if (!parseLocalDateKey(draftStart)) return;
    const validEnd = parseLocalDateKey(draftEnd) ? draftEnd : draftStart;
    const [s, e] = mode === 'single' ? [draftStart, draftStart] : [draftStart, validEnd].sort();
    onChange({ preset: 'custom', custom: { start: s, end: e } });
    setIsOpen(false);
    triggerBtnRef.current?.focus();
  };

  const handleReset = () => {
    onChange({ preset: '30d', custom: null });
    setIsOpen(false);
    triggerBtnRef.current?.focus();
  };

  const displayLabel = formatAnalyticsPeriodDisplay(value, uiLang);
  const isDefault = value.preset === '30d' && !value.custom;

  return (
    <div
      ref={triggerWrapRef}
      className={`adm-an-period-wrap${fullWidth ? ' is-full' : ''}${isOpen ? ' is-open' : ''}`}
    >
      <button
        ref={triggerBtnRef}
        type="button"
        className="adm-an-period-btn"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={handleToggleOpen}
      >
        <span className="adm-an-period-btn-main">
          <CalendarDays size={14} className="adm-an-period-cal-icon" aria-hidden="true" />
          <span className="adm-an-period-text">{displayLabel}</span>
        </span>
        <ChevronDown size={13} className="adm-an-period-chevron" aria-hidden="true" />
      </button>

      {!isDefault && (
        <button
          type="button"
          className="adm-an-period-reset"
          aria-label={translateText('Reset period filter')}
          title={translateText('Reset period filter')}
          onClick={e => {
            e.stopPropagation();
            onChange({ preset: '30d', custom: null });
          }}
        >
          <X size={12} aria-hidden="true" />
        </button>
      )}

      {isOpen &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-modal="false"
            dir={ar ? 'rtl' : 'ltr'}
            aria-label={ariaLabel}
            className="adm-an-period-popover"
            style={{ top: coords.top, left: coords.left }}
          >
            <div className="adm-an-preset-grid" role="group" aria-label={translateText('Quick periods')}>
              {(
                [
                  ['7d', translateText('Last 7 days')],
                  ['this_month', translateText('This month')],
                  ['30d', translateText('Last 30 days')],
                  ['90d', translateText('Last 90 days')],
                  ['all', translateText('All recorded time')],
                ] as const
              ).map(([presetKey, label]) => (
                <button
                  key={presetKey}
                  type="button"
                  className={`adm-an-preset-chip${value.preset === presetKey ? ' is-active' : ''}`}
                  onClick={() => selectPreset(presetKey)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div
              className="adm-date-mode-tabs"
              role="tablist"
              aria-label={translateText('Date selection mode')}
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'single'}
                className={`adm-date-mode-tab${mode === 'single' ? ' is-active' : ''}`}
                onClick={() => {
                  setMode('single');
                  setRangeAnchor('');
                  setDraftEnd(draftStart);
                }}
              >
                {translateText('Single Date')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'range'}
                className={`adm-date-mode-tab${mode === 'range' ? ' is-active' : ''}`}
                onClick={() => {
                  setMode('range');
                  setRangeAnchor('');
                }}
              >
                {translateText('Date Range')}
              </button>
            </div>

            <div className="adm-date-nav-row">
              <button
                type="button"
                className="adm-date-nav-btn"
                aria-label={translateText('Previous month')}
                onClick={() => setViewMonth(new Date(year, monthIdx - 1, 1))}
              >
                <ChevronLeft size={14} />
              </button>
              <strong className="adm-date-month-title">{monthTitle}</strong>
              <button
                type="button"
                className="adm-date-nav-btn"
                aria-label={translateText('Next month')}
                onClick={() => setViewMonth(new Date(year, monthIdx + 1, 1))}
              >
                <ChevronRight size={14} />
              </button>
            </div>

            <div className="adm-date-cal-grid" role="grid" aria-label={monthTitle}>
              {weekdays.map((wd, idx) => (
                <span key={`wd-${idx}`} className="adm-date-weekday" aria-hidden="true">
                  {wd}
                </span>
              ))}

              {Array.from({ length: totalCells }, (_, cellIdx) => {
                const dayNum = cellIdx - firstDayOffset + 1;
                if (dayNum < 1 || dayNum > daysInMonth) {
                  return <span key={`empty-${cellIdx}`} className="adm-an-day-empty" aria-hidden="true" />;
                }
                const cellKey = toLocalDateKey(new Date(year, monthIdx, dayNum));
                const [low, high] = [draftStart, draftEnd].sort();
                const isStart = cellKey === low;
                const isEnd = cellKey === high;
                const isInRange = mode === 'range' && cellKey > low && cellKey < high;
                const isToday = cellKey === todayKey;
                const classes = [
                  'adm-date-day-btn',
                  isStart || isEnd ? 'is-selected' : '',
                  isInRange ? 'is-in-range' : '',
                  isToday ? 'is-today' : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <button
                    key={cellKey}
                    type="button"
                    className={classes}
                    aria-pressed={isStart || isEnd}
                    onClick={() => handleDayClick(cellKey)}
                  >
                    {dayNum}
                  </button>
                );
              })}
            </div>

            <div className="adm-date-popover-foot">
              <button type="button" className="adm-date-foot-btn" onClick={handleReset}>
                {translateText('Reset')}
              </button>
              <button type="button" className="adm-date-foot-btn is-primary" onClick={handleApplyCustom}>
                {translateText('Apply')}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};

/* ==========================================================================
   Smooth SVG Trend Line Chart (with Motion & Latest Callout Pill)
   ========================================================================== */

interface AnalyticsTrendChartProps {
  points: ChartPoint[];
  formatVal: (val: number) => string;
  ar: boolean;
  ariaLabel: string;
  gradientId: string;
}

const AnalyticsTrendChart = React.memo(function AnalyticsTrendChart({
  points,
  formatVal,
  ar,
  ariaLabel,
  gradientId,
}: AnalyticsTrendChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 620;
  const height = 174;
  const padLeft = 46;
  const padRight = 22;
  const padTop = 26;
  const padBottom = 26;
  const plotInsetLeft = 22;
  const plotInsetRight = 14;
  const plotW = width - padLeft - padRight;
  const innerPlotW = Math.max(40, plotW - plotInsetLeft - plotInsetRight);
  const plotH = height - padTop - padBottom;

  const values = points.map(p => p.value);
  const rawMax = values.length ? Math.max(0, ...values) : 0;
  const rawMin = values.length ? Math.min(...values) : 0;

  let yMin = Math.min(0, rawMin);
  let yMax = rawMax === 0 ? 4 : Math.ceil(rawMax * 1.15);
  if (rawMin > 0 && rawMax > rawMin && rawMax - rawMin < rawMax * 0.65) {
    const spread = Math.max(4, rawMax - rawMin);
    yMin = Math.max(0, Math.floor((rawMin - spread * 0.45) / 5) * 5);
    yMax = Math.max(yMin + 4, Math.ceil((rawMax + Math.max(2, spread * 0.28)) / 5) * 5);
  } else if (rawMin > 0 && rawMax === rawMin) {
    yMin = Math.max(0, Math.floor(rawMin * 0.75));
    yMax = Math.max(yMin + 4, Math.ceil(rawMax * 1.25));
  }
  const ySpan = Math.max(1, yMax - yMin);

  const orderedPoints = ar ? [...points].reverse() : points;

  const targetCoords = orderedPoints.map((pt, i) => {
    const ratioX = orderedPoints.length > 1 ? i / (orderedPoints.length - 1) : 0.5;
    const x = padLeft + plotInsetLeft + ratioX * innerPlotW;
    const y = padTop + plotH - ((pt.value - yMin) / ySpan) * plotH;
    const chronoIdx = ar ? orderedPoints.length - 1 - i : i;
    const prevVal = chronoIdx > 0 ? points[chronoIdx - 1].value : null;
    return { x, y, pt, idx: i, prevVal };
  });

  const animatedCoords = useOverviewChartMotion(targetCoords, padTop + plotH);
  const coords = targetCoords.map((point, index) => ({ ...point, ...animatedCoords[index] }));

  const linePath = buildMonotoneCubicPath(coords);
  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const latestCoord = ar ? coords[0] : coords[coords.length - 1];
  const activeCoord = hoverIdx !== null ? coords[hoverIdx] : null;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(t => Math.round(yMin + t * ySpan));

  const tooltipLeftPct = activeCoord
    ? Math.max(12, Math.min(88, (activeCoord.x / width) * 100))
    : 50;

  const badgeText = latestCoord ? latestCoord.pt.value.toLocaleString('en-US') : '0';
  const badgeWidth = Math.max(42, badgeText.length * 7.2 + 16);

  return (
    <div className="adm-an-line-stage">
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
                {(activeCoord.pt.value - activeCoord.prevVal).toLocaleString('en-US')}
              </span>
            )}
          </div>
        </div>
      )}

      <svg
        className="adm-an-line-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={ariaLabel}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--ws-accent, #7C3AED)" stopOpacity="0.26" />
            <stop offset="62%" stopColor="var(--ws-accent, #7C3AED)" stopOpacity="0.08" />
            <stop offset="100%" stopColor="var(--ws-accent, #7C3AED)" stopOpacity="0.01" />
          </linearGradient>
          <filter id={`${gradientId}-glow`} x="-8%" y="-20%" width="116%" height="150%">
            <feDropShadow
              dx="0"
              dy="2.5"
              stdDeviation="2.5"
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
                fontSize="10"
                fontFamily="Inter, system-ui, sans-serif"
              >
                {val >= 1000 ? `${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k` : val}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}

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
            strokeWidth="2.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter={`url(#${gradientId}-glow)`}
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
                  r={isHovered ? 9 : 7}
                  fill="var(--ws-accent, #7C3AED)"
                  fillOpacity={isHovered ? '0.18' : '0.12'}
                />
              )}
              <circle
                cx={c.x}
                cy={c.y}
                r={isHovered ? 4.8 : isLatest ? 4.2 : 2.8}
                fill={isLatest || isHovered ? 'var(--ws-accent, #7C3AED)' : 'var(--adm-surface)'}
                stroke="var(--ws-accent, #7C3AED)"
                strokeWidth={isHovered || isLatest ? '2.3' : '1.8'}
              />
              <text
                x={c.x}
                y={height - 6}
                textAnchor="middle"
                fill={isHovered ? 'var(--adm-text)' : 'var(--adm-muted)'}
                fontWeight={isHovered ? '700' : '500'}
                fontSize="9.8"
              >
                {c.pt.label}
              </text>
            </g>
          );
        })}

        {latestCoord && hoverIdx === null && (
          <g
            transform={`translate(${Math.min(width - padRight - badgeWidth / 2, Math.max(padLeft + badgeWidth / 2 + 4, latestCoord.x))}, ${Math.max(14, latestCoord.y - 18)})`}
          >
            <rect
              x={-badgeWidth / 2}
              y="-10.5"
              width={badgeWidth}
              height="19"
              rx="6.5"
              fill="var(--ws-accent, #7C3AED)"
            />
            <text
              x="0"
              y="2.5"
              textAnchor="middle"
              direction="ltr"
              style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
              fill="#ffffff"
              fontSize="10"
              fontWeight="700"
            >
              {badgeText}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
});

/* ==========================================================================
   Main AdminAnalytics Hub (/admin/analytics)
   ========================================================================== */

export function AdminAnalytics() {
  const { currency: workspaceCurrency, convertAmount } = useCurrency();
  const topbarCurrency = useSelector((s: RootState) => s.ui.currency);
  const activeTopbarCurrency = topbarCurrency || workspaceCurrency || 'USD';
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const [searchParams, setSearchParams] = useSearchParams();

  // Resolve active tab from ?tab=overview|revenue|ai (also supporting legacy ?tab=0|1|2)
  const rawTab = (searchParams.get('tab') || '').toLowerCase();
  const activeTab: AnalyticsTabId =
    rawTab === 'revenue' || rawTab === '1'
      ? 'revenue'
      : rawTab === 'ai' || rawTab === '2'
        ? 'ai'
        : 'overview';

  const switchTab = useCallback(
    (next: AnalyticsTabId) => {
      setSearchParams(
        prev => {
          const copy = new URLSearchParams(prev);
          if (next === 'overview') copy.delete('tab');
          else copy.set('tab', next);
          return copy;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const [reload, setReload] = useState(0);
  const [exporting, setExporting] = useState(false);
  const exportingRef = useRef(false);
  const dashboardRef = useRef<HTMLDivElement>(null);
  const [online, setOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onStatus = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) setReload(n => n + 1);
    };
    window.addEventListener('online', onStatus);
    window.addEventListener('offline', onStatus);
    return () => {
      window.removeEventListener('online', onStatus);
      window.removeEventListener('offline', onStatus);
    };
  }, []);

  // Filter states per tab
  const [overviewScope, setOverviewScope] = useState<string>('all');
  const [overviewPeriod, setOverviewPeriod] = useState<AnalyticsPeriodState>({
    preset: '30d',
    custom: null,
  });
  const [hoveredStatusKey, setHoveredStatusKey] = useState<'active' | 'inactive' | null>(null);

  const [revenueWorkspace, setRevenueWorkspace] = useState<string>('all');
  const [revenueCurrencySelection, setRevenueCurrencySelection] = useState<{
    topbar: string;
    selected: string;
  } | null>(null);
  const revenueCurrency =
    revenueCurrencySelection?.topbar === activeTopbarCurrency
      ? revenueCurrencySelection.selected
      : activeTopbarCurrency;
  const [revenuePeriod, setRevenuePeriod] = useState<AnalyticsPeriodState>({
    preset: '30d',
    custom: null,
  });
  const [revPage, setRevPage] = useState(1);

  const [aiPeriod, setAiPeriod] = useState<AnalyticsPeriodState>({
    preset: '30d',
    custom: null,
  });
  const [aiClient, setAiClient] = useState<string>('all');
  const [aiTool, setAiTool] = useState<string>('all');
  const [aiRowsPerPage, setAiRowsPerPage] = useState<string>('5');
  const [aiPage, setAiPage] = useState(1);
  const [selectedAiRow, setSelectedAiRow] = useState<AIConsumptionRow | null>(null);

  useEffect(() => {
    if (!selectedAiRow) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedAiRow(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selectedAiRow]);

  const data = useAdminAnalyticsData({
    reload,
    uiLang,
    ar,
    overviewScope,
    overviewPeriod,
    revenueWorkspace,
    revenueCurrency,
    revenuePeriod,
    aiPeriod,
    aiClient,
    aiTool,
    convertAmount,
  });

  // Dropdown Options
  const workspaceScopeOptions = useMemo<AdminSelectOption[]>(
    () => [
      {
        value: 'all',
        label: translateTextForLanguage('All workspaces', uiLang),
        icon: <Layers size={12} />,
      },
      {
        value: 'self',
        label: translateTextForLanguage('Current workspace', uiLang),
        icon: <Briefcase size={12} />,
      },
      ...data.workspaces.map(ws => ({
        value: ws.id,
        label: ws.name,
        icon: <Building2 size={12} />,
      })),
    ],
    [data.workspaces, uiLang],
  );

  // Match exact currency list, order & flags from Topbar CurrencySelector
  const currencySelectOptions = useMemo<AdminSelectOption[]>(
    () =>
      SUPPORTED_CURRENCIES.map(item => ({
        value: item.code,
        label: `${item.code} · ${translateTextForLanguage(item.name, uiLang)}`,
        icon: (
          <img
            className="adm-an-currency-flag"
            alt=""
            src={new URL(`../../assets/currency-flags/${item.flag}.svg`, import.meta.url).href}
          />
        ),
      })),
    [uiLang],
  );

  const aiPageSizeOptions = useMemo<AdminSelectOption[]>(
    () => [
      { value: '5', label: '5' },
      { value: '10', label: '10' },
      { value: '20', label: '20' },
      { value: '50', label: '50' },
      { value: 'all', label: translateTextForLanguage('All', uiLang) },
    ],
    [uiLang],
  );

  const aiClientOptions = useMemo<AdminSelectOption[]>(
    () => [
      { value: 'all', label: translateTextForLanguage('All clients', uiLang), icon: <Users size={12} /> },
      ...data.ai.clientOptions.map(c => ({
        value: c.id,
        label: c.name,
        icon: <Building2 size={12} />,
      })),
    ],
    [data.ai.clientOptions, uiLang],
  );

  const aiToolOptions = useMemo<AdminSelectOption[]>(
    () => [
      { value: 'all', label: translateTextForLanguage('All tools', uiLang), icon: <Sparkles size={12} /> },
      ...data.ai.toolOptions.map(t => ({
        value: t.key,
        label: ar ? t.labelAr : translateTextForLanguage(t.labelEn, uiLang),
        icon: <Cpu size={12} />,
      })),
    ],
    [data.ai.toolOptions, ar, uiLang],
  );

  // Delta renderer matching reference pills (+12.4% ↑ مقارنة بالفترة السابقة)
  const renderPeriodDelta = (delta: number | null) => {
    if (delta === null) {
      return (
        <div className="adm-an-kpi-foot">
          <span className="adm-an-delta-note">{translateText('All recorded time')}</span>
        </div>
      );
    }
    const isUp = delta > 0;
    const isDown = delta < 0;
    const toneClass = isUp ? 'is-up' : isDown ? 'is-down' : 'is-flat';
    const formatted = `${isUp ? '+' : ''}${delta.toFixed(1)}%`;
    return (
      <div className="adm-an-kpi-foot">
        <span className={`adm-an-delta-pill ${toneClass}`} dir="ltr">
          {isUp ? <ArrowUp size={11} /> : isDown ? <ArrowDown size={11} /> : null}
          <span>{formatted}</span>
        </span>
        <span className="adm-an-delta-note">{translateText('vs previous period')}</span>
      </div>
    );
  };

  // Donut Ring Geometry (Overview Account Status Distribution)
  const donutRadius = 54;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutArcs = useMemo(() => {
    return data.overview.statusSlices.reduce<
      Array<AccountStatusSlice & { dash: number; offset: number; label: string }>
    >((acc, slice) => {
      const prevSum = acc.reduce((sum, item) => sum + item.dash, 0);
      const dash = (slice.percent / 100) * donutCircumference;
      acc.push({
        ...slice,
        dash,
        offset: -prevSum,
        label:
          slice.key === 'active'
            ? ar
              ? 'نشطة'
              : translateTextForLanguage('Active', uiLang)
            : ar
              ? 'غير نشطة'
              : translateTextForLanguage('Inactive', uiLang),
      });
      return acc;
    }, []);
  }, [data.overview.statusSlices, donutCircumference, ar, uiLang]);

  const hoveredStatusArc = hoveredStatusKey
    ? donutArcs.find(s => s.key === hoveredStatusKey) ?? null
    : null;

  const invoicesHref = data.superAdmin
    ? '/super-admin/plans?tab=invoices'
    : '/admin/plans?tab=invoices';

  // Pagination for Revenue & AI Consumption tables (compact above-the-fold)
  const revPageSize = 5;
  const revTotalPages = Math.max(1, Math.ceil(data.revenue.transactions.length / revPageSize));
  const revCurrentPage = Math.min(revPage, revTotalPages);
  const pagedRevTransactions = data.revenue.transactions.slice(
    (revCurrentPage - 1) * revPageSize,
    revCurrentPage * revPageSize,
  );

  const aiPageSize =
    aiRowsPerPage === 'all'
      ? Math.max(1, data.ai.rows.length)
      : Math.max(1, Number(aiRowsPerPage) || 5);
  const aiTotalPages = Math.max(1, Math.ceil(data.ai.rows.length / aiPageSize));
  const aiCurrentPage = Math.min(aiPage, aiTotalPages);
  const pagedAiRows = data.ai.rows.slice(
    (aiCurrentPage - 1) * aiPageSize,
    aiCurrentPage * aiPageSize,
  );

  const tabDefinitions: Array<{ id: AnalyticsTabId; label: string }> = [
    { id: 'overview', label: translateText('Overview') },
    { id: 'revenue', label: translateText('Revenue') },
    { id: 'ai', label: translateText('AI Consumption') },
  ];

  const countBadgeText =
    data.overview.subscribedCount > 0 && data.overview.subscribedCount < 10
      ? String(data.overview.subscribedCount).padStart(2, '0')
      : String(data.overview.subscribedCount);

  const exportCurrentTab = async () => {
    if (exportingRef.current || data.loading || data.syncing || data.error || !dashboardRef.current) return;
    exportingRef.current = true;
    setExporting(true);
    const selectedWorkspace = activeTab === 'overview' ? overviewScope : revenueWorkspace;
    const workspaceLabel = workspaceScopeOptions.find(option => option.value === selectedWorkspace)?.label ?? selectedWorkspace;
    try {
      const result = await exportAnalyticsExcel({
        tab: activeTab, data,
        period: activeTab === 'overview' ? overviewPeriod : activeTab === 'revenue' ? revenuePeriod : aiPeriod,
        filters: activeTab === 'ai'
          ? [
              ['Client', String(aiClientOptions.find(option => option.value === aiClient)?.label ?? aiClient)],
              ['Tool', String(aiToolOptions.find(option => option.value === aiTool)?.label ?? aiTool)],
            ]
          : activeTab === 'revenue'
            ? [['Workspace', String(workspaceLabel)], ['Currency', revenueCurrency]]
            : [['Scope', String(workspaceLabel)]],
        currency: revenueCurrency, language: uiLang, dashboard: dashboardRef.current,
      });
      if (result.imageIncluded) showToast.success(translateText('Excel report exported.'));
      else showToast.info(translateText('Excel exported, but the dashboard image could not be included.'));
    } catch {
      showToast.error(translateText('Could not export the Excel report. Please try again.'));
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  };

  return (
    <div ref={dashboardRef} className="adm-workspace adm-an-root" data-admin-analytics>
      {/* Top Page Title + Sync Status */}
      <div className="adm-an-head">
        <div className="adm-an-title-group">
          <span className="adm-an-title-icon" aria-hidden="true">
            <BarChart3 size={20} />
          </span>
          <h1>{translateText('Analytics')}</h1>
          {!data.loading && (
            <span className="adm-ov-count-pill" title={translateText('Subscribed Accounts')}>
              {countBadgeText}
            </span>
          )}
        </div>

        <div className="adm-an-head-actions" data-analytics-export-ignore>
          <button
            type="button"
            className="adm-btn-refresh"
            onClick={() => void exportCurrentTab()}
            disabled={exporting || data.loading || data.syncing || !!data.error}
            aria-busy={exporting}
            title={`${translateText('Export Excel')} · ${tabDefinitions.find(tab => tab.id === activeTab)?.label}`}
          >
            {exporting ? <RefreshCw size={13.5} className="adm-spin" /> : <Download size={13.5} />}
            <span>{translateText(exporting ? 'Exporting…' : 'Export Excel')}</span>
          </button>
          {!online ? (
            <span className="adm-ov-sync-pill" role="status">
              {translateText('Offline · Live data unavailable')}
            </span>
          ) : data.syncing ? (
            <span className="adm-ov-sync-pill" role="status">
              <span className="adm-ov-sync-dot" aria-hidden="true" />
              <span>{translateText('Syncing live data…')}</span>
            </span>
          ) : null}

          <button
            type="button"
            className="adm-btn-refresh"
            onClick={() => setReload(n => n + 1)}
            disabled={!online || data.loading}
            aria-label={translateText('Refresh')}
          >
            <RefreshCw size={13.5} className={data.syncing ? 'adm-spin' : ''} />
            <span>{translateText('Refresh')}</span>
          </button>
        </div>
      </div>

      {/* Primary Section Tabs: نظرة عامة | الإيرادات | استهلاك الذكاء الاصطناعي */}
      <div className="adm-an-tabs" role="tablist" aria-label={translateText('Analytics sections')}>
        {tabDefinitions.map((tItem, idx) => {
          const selected = activeTab === tItem.id;
          return (
            <button
              key={tItem.id}
              id={`adm-an-tab-${tItem.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`adm-an-panel-${tItem.id}`}
              tabIndex={selected ? 0 : -1}
              className={`adm-an-tab${selected ? ' is-active' : ''}`}
              onClick={() => switchTab(tItem.id)}
              onKeyDown={e => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
                e.preventDefault();
                const nextIdx =
                  e.key === 'Home'
                    ? 0
                    : e.key === 'End'
                      ? tabDefinitions.length - 1
                      : (idx + ((e.key === 'ArrowRight') !== ar ? 1 : -1) + tabDefinitions.length) %
                        tabDefinitions.length;
                const nextId = tabDefinitions[nextIdx].id;
                switchTab(nextId);
                requestAnimationFrame(() =>
                  document.getElementById(`adm-an-tab-${nextId}`)?.focus(),
                );
              }}
            >
              <span>{tItem.label}</span>
            </button>
          );
        })}
      </div>

      {data.error && (
        <div className="adm-ov-alert is-danger" role="alert">
          <div className="adm-ov-alert-main">
            <AlertCircle size={17} />
            <div className="adm-ov-alert-copy">
              <strong>{translateText('Live records unavailable')}</strong>
              <p>{data.error}</p>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
         TAB 1: OVERVIEW (نظرة عامة)
         ==================================================================== */}
      {activeTab === 'overview' && (
        <section
          id="adm-an-panel-overview"
          role="tabpanel"
          aria-labelledby="adm-an-tab-overview"
          style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          {/* Scope & Time Period Filter Bar */}
          <div className="adm-an-inline-filters">
            <div className="adm-an-inline-filter-item">
              <span className="adm-an-filter-label-inline">{translateText('Scope')}</span>
              <AdminCustomSelect
                value={overviewScope}
                options={workspaceScopeOptions}
                onChange={setOverviewScope}
                ariaLabel={translateText('Scope')}
                className="adm-an-inline-select"
              />
            </div>

            <div className="adm-an-inline-filter-item">
              <span className="adm-an-filter-label-inline">{translateText('Time Period')}</span>
              <AnalyticsPeriodControl
                value={overviewPeriod}
                onChange={setOverviewPeriod}
                ariaLabel={translateText('Time Period')}
              />
            </div>
          </div>

          {/* 3 Top KPI Cards */}
          <div className="adm-an-kpis-3" aria-busy={data.loading}>
            <article className="adm-an-kpi-card">
              <div className="adm-an-kpi-head">
                <div className="adm-an-kpi-head-copy">
                  <span className="adm-an-kpi-label">{translateText('Subscribed Accounts')}</span>
                  <div className="adm-an-kpi-val">
                    {data.loading ? (
                      <AnalyticsSkeleton kind="value" />
                    ) : (
                      data.overview.subscribedCount.toLocaleString('en-US')
                    )}
                  </div>
                </div>
                <span className="adm-an-kpi-icon" aria-hidden="true">
                  <Users size={17} />
                </span>
              </div>
              {!data.loading && renderPeriodDelta(data.overview.subscribedDeltaPct)}
            </article>

            <article className="adm-an-kpi-card">
              <div className="adm-an-kpi-head">
                <div className="adm-an-kpi-head-copy">
                  <span className="adm-an-kpi-label">{translateText('Active Accounts')}</span>
                  <div className="adm-an-kpi-val">
                    {data.loading ? (
                      <AnalyticsSkeleton kind="value" />
                    ) : (
                      data.overview.activeCount.toLocaleString('en-US')
                    )}
                  </div>
                </div>
                <span className="adm-an-kpi-icon" aria-hidden="true">
                  <Zap size={17} />
                </span>
              </div>
              {!data.loading && renderPeriodDelta(data.overview.activeDeltaPct)}
            </article>

            <article className="adm-an-kpi-card">
              <div className="adm-an-kpi-head">
                <div className="adm-an-kpi-head-copy">
                  <span className="adm-an-kpi-label">{translateText('Workspaces')}</span>
                  <div className="adm-an-kpi-val">
                    {data.loading ? (
                      <AnalyticsSkeleton kind="value" />
                    ) : (
                      data.overview.workspacesCount.toLocaleString('en-US')
                    )}
                  </div>
                </div>
                <span className="adm-an-kpi-icon" aria-hidden="true">
                  <Briefcase size={17} />
                </span>
              </div>
              {!data.loading && renderPeriodDelta(data.overview.workspacesDeltaPct)}
            </article>
          </div>

          {/* Two Side-by-Side Chart Cards */}
          <div className="adm-an-charts-grid">
            {/* Chart 1: Active Accounts Over Period */}
            <article className="adm-an-card">
              <div className="adm-an-card-head">
                <h2>{translateText('Active Accounts Over Period')}</h2>
              </div>
              {data.loading ? (
                <AnalyticsSkeleton kind="chart" />
              ) : (
                <AnalyticsTrendChart
                  points={data.overview.activeAccountsSeries}
                  formatVal={n => n.toLocaleString('en-US')}
                  ar={ar}
                  ariaLabel={translateText('Active Accounts Over Period')}
                  gradientId="admAnActiveAccountsGrad"
                />
              )}
            </article>

            {/* Chart 2: Account Distribution by Status */}
            <article className="adm-an-card">
              <div className="adm-an-card-head">
                <h2>{translateText('Account Distribution by Status')}</h2>
              </div>

              {data.loading ? (
                <AnalyticsSkeleton kind="ring" />
              ) : (
                <div className="adm-an-donut-split">
                  <div className="adm-an-donut-ring-box">
                    <svg
                      className="adm-an-donut-svg"
                      viewBox="0 0 142 142"
                      role="img"
                      aria-label={translateText('Account Distribution by Status')}
                      onMouseLeave={() => setHoveredStatusKey(null)}
                    >
                      <circle
                        cx="71"
                        cy="71"
                        r={donutRadius}
                        fill="none"
                        stroke="var(--adm-soft)"
                        strokeWidth="15"
                      />
                      {donutArcs.map(seg => {
                        if (seg.dash <= 0) return null;
                        const isHovered = hoveredStatusKey === seg.key;
                        return (
                          <circle
                            key={seg.key}
                            className="adm-an-donut-arc"
                            cx="71"
                            cy="71"
                            r={donutRadius}
                            fill="none"
                            stroke={seg.color}
                            strokeWidth={isHovered ? '17.5' : '15'}
                            strokeDasharray={`${seg.dash} ${donutCircumference}`}
                            strokeDashoffset={seg.offset}
                            strokeLinecap="butt"
                            opacity={hoveredStatusKey && !isHovered ? 0.55 : 1}
                            style={{ cursor: 'pointer' }}
                            onMouseEnter={() => setHoveredStatusKey(seg.key)}
                          />
                        );
                      })}
                    </svg>

                    <div className="adm-an-donut-center">
                      <strong>
                        {hoveredStatusArc
                          ? hoveredStatusArc.count.toLocaleString('en-US')
                          : data.overview.subscribedCount.toLocaleString('en-US')}
                      </strong>
                      <span>
                        {hoveredStatusArc
                          ? hoveredStatusArc.label
                          : translateText('Total accounts')}
                      </span>
                    </div>
                  </div>

                  <div className="adm-an-status-legend">
                    {donutArcs.map(seg => (
                      <div
                        key={seg.key}
                        className={`adm-an-status-item${hoveredStatusKey === seg.key ? ' is-hovered' : ''}`}
                        onMouseEnter={() => setHoveredStatusKey(seg.key)}
                        onMouseLeave={() => setHoveredStatusKey(null)}
                      >
                        <div className="adm-an-status-top">
                          <span
                            className="adm-an-status-swatch"
                            style={{ background: seg.color }}
                            aria-hidden="true"
                          />
                          <span>{seg.label}</span>
                        </div>
                        <div className="adm-an-status-metrics">
                          <strong>{seg.count.toLocaleString('en-US')}</strong>
                          <span dir="ltr">({seg.percent.toFixed(1)}%)</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </article>
          </div>

          {/* Two Bottom Quick-Navigation Summary Cards */}
          <div className="adm-an-nav-cards">
            <button
              type="button"
              className="adm-an-nav-card"
              onClick={() => switchTab('revenue')}
            >
              <div className="adm-an-nav-card-main">
                <span className="adm-an-nav-card-icon" aria-hidden="true">
                  <Coins size={18} />
                </span>
                <div className="adm-an-nav-card-copy">
                  <strong>{translateText('Revenue')}</strong>
                  <span>{translateText('Analyze revenue and subscription growth over time.')}</span>
                </div>
              </div>
              <span className="adm-an-nav-card-arrow" aria-hidden="true">
                <ChevronRight size={17} />
              </span>
            </button>

            <button
              type="button"
              className="adm-an-nav-card"
              onClick={() => switchTab('ai')}
            >
              <div className="adm-an-nav-card-main">
                <span className="adm-an-nav-card-icon" aria-hidden="true">
                  <Cpu size={18} />
                </span>
                <div className="adm-an-nav-card-copy">
                  <strong>{translateText('AI Consumption')}</strong>
                  <span>{translateText('Track credit usage and costs across tools.')}</span>
                </div>
              </div>
              <span className="adm-an-nav-card-arrow" aria-hidden="true">
                <ChevronRight size={17} />
              </span>
            </button>
          </div>
        </section>
      )}

      {/* ====================================================================
         TAB 2: REVENUE (الإيرادات)
         ==================================================================== */}
      {activeTab === 'revenue' && (
        <section
          id="adm-an-panel-revenue"
          role="tabpanel"
          aria-labelledby="adm-an-tab-revenue"
          style={{ display: 'flex', flexDirection: 'column', gap: 11 }}
        >
          {/* 3-Column Filter Controls: مساحة العمل | العملة | الفترة */}
          <div className="adm-an-grid-filters">
            <div className="adm-an-field">
              <span className="adm-an-field-label">{translateText('Workspace')}</span>
              <AdminCustomSelect
                value={revenueWorkspace}
                options={workspaceScopeOptions}
                onChange={val => {
                  setRevenueWorkspace(val);
                  setRevPage(1);
                }}
                ariaLabel={translateText('Workspace')}
                fullWidth
              />
            </div>

            <div className="adm-an-field">
              <span className="adm-an-field-label">{translateText('Currency')}</span>
              <AdminDropdown
                value={revenueCurrency}
                options={currencySelectOptions}
                onChange={val => {
                  setRevenueCurrencySelection({
                    topbar: activeTopbarCurrency,
                    selected: val,
                  });
                  setRevPage(1);
                }}
                ariaLabel={translateText('Currency')}
                fullWidth
              />
            </div>

            <div className="adm-an-field">
              <span className="adm-an-field-label">{translateText('Period')}</span>
              <AnalyticsPeriodControl
                value={revenuePeriod}
                onChange={next => {
                  setRevenuePeriod(next);
                  setRevPage(1);
                }}
                ariaLabel={translateText('Period')}
                fullWidth
              />
            </div>
          </div>

          {/* 3 Revenue Summary Cards */}
          <div className="adm-an-kpis-3" aria-busy={data.loading}>
            <article className="adm-an-kpi-card">
              <div className="adm-an-kpi-head">
                <div className="adm-an-kpi-head-copy">
                  <span className="adm-an-kpi-label">{translateText('Total Revenue')}</span>
                  <div className="adm-an-kpi-val">
                    {data.loading ? (
                      <AnalyticsSkeleton kind="value" />
                    ) : (
                      formatAnalyticsMoney(data.revenue.totalRevenue, revenueCurrency, ar)
                    )}
                  </div>
                </div>
                <span className="adm-an-kpi-icon" aria-hidden="true">
                  <Coins size={17} />
                </span>
              </div>
            </article>

            <article className="adm-an-kpi-card">
              <div className="adm-an-kpi-head">
                <div className="adm-an-kpi-head-copy">
                  <span className="adm-an-kpi-label">{translateText('Completed Payments')}</span>
                  <div className="adm-an-kpi-val">
                    {data.loading ? (
                      <AnalyticsSkeleton kind="value" />
                    ) : (
                      data.revenue.completedPaymentsCount.toLocaleString('en-US')
                    )}
                  </div>
                </div>
                <span className="adm-an-kpi-icon" aria-hidden="true">
                  <CheckCircle2 size={17} />
                </span>
              </div>
            </article>

            <article className="adm-an-kpi-card">
              <div className="adm-an-kpi-head">
                <div className="adm-an-kpi-head-copy">
                  <span className="adm-an-kpi-label">{translateText('Refunded Amounts')}</span>
                  <div className="adm-an-kpi-val">
                    {data.loading ? (
                      <AnalyticsSkeleton kind="value" />
                    ) : (
                      formatAnalyticsMoney(data.revenue.refundedAmount, revenueCurrency, ar)
                    )}
                  </div>
                </div>
                <span className="adm-an-kpi-icon" aria-hidden="true">
                  <RotateCcw size={17} />
                </span>
              </div>
            </article>
          </div>

          {/* Revenue Breakdown or Clean Empty State */}
          {data.loading ? (
            <div className="adm-an-card">
              <AnalyticsSkeleton kind="chart" />
            </div>
          ) : data.revenue.transactions.length === 0 ? (
            <div className="adm-an-rev-empty">
              <div className="adm-an-rev-illustration" aria-hidden="true">
                <svg width="46" height="46" viewBox="0 0 48 48" fill="none">
                  <rect
                    x="10"
                    y="6"
                    width="24"
                    height="32"
                    rx="5"
                    fill="var(--adm-surface)"
                    stroke="var(--ws-accent, #7C3AED)"
                    strokeOpacity="0.38"
                    strokeWidth="2"
                  />
                  <line
                    x1="16"
                    y1="15"
                    x2="28"
                    y2="15"
                    stroke="var(--ws-accent, #7C3AED)"
                    strokeOpacity="0.35"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <line
                    x1="16"
                    y1="21"
                    x2="26"
                    y2="21"
                    stroke="var(--ws-accent, #7C3AED)"
                    strokeOpacity="0.35"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <line
                    x1="16"
                    y1="27"
                    x2="22"
                    y2="27"
                    stroke="var(--ws-accent, #7C3AED)"
                    strokeOpacity="0.35"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <circle cx="33" cy="34" r="8.5" fill="var(--ws-accent, #7C3AED)" />
                  <path
                    d="M30.2 31.2L35.8 36.8M35.8 31.2L30.2 36.8"
                    stroke="#ffffff"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <h2>{translateText('No completed payments in this period')}</h2>
              <p>{translateText('No completed payments were recorded during the selected period.')}</p>
              <Link to={invoicesHref} className="adm-an-primary-cta">
                <FileText size={15} />
                <span>{translateText('View Invoices')}</span>
              </Link>
            </div>
          ) : (
            <div className="adm-an-rev-content-grid">
              <article className="adm-an-card">
                <div className="adm-an-card-head">
                  <h2>{translateText('Revenue Trend Over Period')}</h2>
                  <Link to={invoicesHref} className="adm-ov-head-btn">
                    <FileText size={12} />
                    <span>{translateText('View Invoices')}</span>
                  </Link>
                </div>
                <AnalyticsTrendChart
                  points={data.revenue.revenueSeries}
                  formatVal={val => formatAnalyticsMoney(val, revenueCurrency, ar)}
                  ar={ar}
                  ariaLabel={translateText('Revenue Trend Over Period')}
                  gradientId="admAnRevenueGrad"
                />
              </article>

              <article className="adm-an-card">
                <div className="adm-an-card-head">
                  <h2>{translateText('Recorded Payments & Refunds')}</h2>
                  <span className="adm-ov-card-subpill">
                    {data.revenue.transactions.length.toLocaleString('en-US')}{' '}
                    {translateText('records')}
                  </span>
                </div>

                <div className="adm-an-table-wrap">
                  <table className="adm-an-table">
                    <thead>
                      <tr>
                        <th>{translateText('Reference')}</th>
                        <th>{translateText('Workspace')}</th>
                        <th>{translateText('Method')}</th>
                        <th>{translateText('Status')}</th>
                        <th>{translateText('Amount')}</th>
                        <th>{translateText('Date')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedRevTransactions.map(txn => (
                        <tr key={txn.id}>
                          <td style={{ fontWeight: 700 }}>{txn.reference}</td>
                          <td>{txn.workspaceName}</td>
                          <td>{txn.paymentMethod}</td>
                          <td>
                            <span
                              className={`adm-an-src-pill ${
                                txn.kind === 'completed' ? 'is-extra' : 'is-plan'
                              }`}
                            >
                              {translateText(txn.statusLabelEn)}
                            </span>
                          </td>
                          <td className="adm-an-credits-num">
                            {formatAnalyticsMoney(txn.amountSelected, revenueCurrency, ar)}
                          </td>
                          <td style={{ color: 'var(--adm-muted)', fontSize: 11.5 }}>
                            {formatDateTimeShort(txn.timestampIso, uiLang)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {revTotalPages > 1 && (
                  <div className="adm-an-pagination">
                    <span>
                      {translateText('Page')} {revCurrentPage} / {revTotalPages}
                    </span>
                    <div className="adm-an-page-btns">
                      <button
                        type="button"
                        className="adm-an-page-btn"
                        disabled={revCurrentPage <= 1}
                        onClick={() => setRevPage(p => Math.max(1, p - 1))}
                      >
                        {translateText('Previous')}
                      </button>
                      <button
                        type="button"
                        className="adm-an-page-btn"
                        disabled={revCurrentPage >= revTotalPages}
                        onClick={() => setRevPage(p => Math.min(revTotalPages, p + 1))}
                      >
                        {translateText('Next')}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            </div>
          )}
        </section>
      )}

      {/* ====================================================================
         TAB 3: AI CONSUMPTION (استهلاك الذكاء الاصطناعي)
         ==================================================================== */}
      {activeTab === 'ai' && (
        <section
          id="adm-an-panel-ai"
          role="tabpanel"
          aria-labelledby="adm-an-tab-ai"
          className="adm-an-ai-shell"
        >
          <div className="adm-an-ai-head">
            <h2>{translateText('AI Consumption')}</h2>
            <p>
              {translateText(
                'Detailed AI credit usage across accounts and tools during the selected period.',
              )}
            </p>
          </div>

          {/* 3-Column Filter Controls: الفترة | العميل | الأداة */}
          <div className="adm-an-grid-filters">
            <div className="adm-an-field">
              <span className="adm-an-field-label">{translateText('Period')}</span>
              <AnalyticsPeriodControl
                value={aiPeriod}
                onChange={next => {
                  setAiPeriod(next);
                  setAiPage(1);
                }}
                ariaLabel={translateText('Period')}
                fullWidth
              />
            </div>

            <div className="adm-an-field">
              <span className="adm-an-field-label">{ar ? 'العميل' : translateText('Client')}</span>
              <AdminCustomSelect
                value={aiClient}
                options={aiClientOptions}
                onChange={val => {
                  setAiClient(val);
                  setAiPage(1);
                }}
                ariaLabel={ar ? 'العميل' : translateText('Client')}
                fullWidth
              />
            </div>

            <div className="adm-an-field">
              <span className="adm-an-field-label">{translateText('Tool')}</span>
              <AdminCustomSelect
                value={aiTool}
                options={aiToolOptions}
                onChange={val => {
                  setAiTool(val);
                  setAiPage(1);
                }}
                ariaLabel={translateText('Tool')}
                fullWidth
              />
            </div>
          </div>

          {/* 3 AI Consumption KPI Summary Cards */}
          <div className="adm-an-kpis-3" aria-busy={data.loading}>
            <article className="adm-an-kpi-card adm-an-ai-kpi">
              <div className="adm-an-ai-kpi-copy">
                <strong>
                  {data.loading ? (
                    <AnalyticsSkeleton kind="value" />
                  ) : (
                    `${data.ai.totalCreditsConsumed.toLocaleString('en-US')} ${translateText('credits')}`
                  )}
                </strong>
                <span>{translateText('Total credits consumed')}</span>
              </div>
              <span className="adm-an-kpi-icon" aria-hidden="true">
                <Coins size={17} />
              </span>
            </article>

            <article className="adm-an-kpi-card adm-an-ai-kpi">
              <div className="adm-an-ai-kpi-copy">
                <strong>
                  {data.loading ? (
                    <AnalyticsSkeleton kind="value" />
                  ) : (
                    `${data.ai.aiOperationsCount.toLocaleString('en-US')} ${translateText('operations')}`
                  )}
                </strong>
                <span>{translateText('AI operations count')}</span>
              </div>
              <span className="adm-an-kpi-icon" aria-hidden="true">
                <Zap size={17} />
              </span>
            </article>

            <article className="adm-an-kpi-card adm-an-ai-kpi">
              <div className="adm-an-ai-kpi-copy">
                <strong>
                  {data.loading ? (
                    <AnalyticsSkeleton kind="value" />
                  ) : (
                    `${data.ai.aiActiveAccountsCount.toLocaleString('en-US')} ${translateText('accounts')}`
                  )}
                </strong>
                <span>{translateText('Accounts that used AI')}</span>
              </div>
              <span className="adm-an-kpi-icon" aria-hidden="true">
                <Users size={17} />
              </span>
            </article>
          </div>

          {/* Detailed Breakdown Table */}
          {data.loading ? (
            <AnalyticsSkeleton kind="rows" />
          ) : data.ai.rows.length === 0 ? (
            <div className="adm-ov-empty" style={{ padding: '26px 14px' }}>
              <strong style={{ display: 'block', color: 'var(--adm-text)', marginBottom: 4 }}>
                {translateText('No AI credit operations recorded in this period')}
              </strong>
              <span>
                {translateText(
                  'Operations appear here automatically as accounts use AI Copilot, Voice, Knowledge Base, or Smart Follow-Up tools.',
                )}
              </span>
              {(aiClient !== 'all' || aiTool !== 'all' || aiPeriod.preset !== 'all') && (
                <div style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="adm-ov-head-btn"
                    onClick={() => {
                      setAiClient('all');
                      setAiTool('all');
                      setAiPeriod({ preset: 'all', custom: null });
                    }}
                  >
                    <RefreshCw size={12} />
                    <span>{translateText('Show all recorded AI activity')}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="adm-an-table-wrap">
                <table className="adm-an-table">
                  <thead>
                    <tr>
                      <th>{translateText('Account')}</th>
                      <th>{translateText('Task')}</th>
                      <th>{translateText('Source')}</th>
                      <th>{ar ? 'الكريديت' : translateText('Credits')}</th>
                      <th style={{ textAlign: 'end' }}>{translateText('Details')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedAiRows.map(row => {
                      const taskText = ar ? row.taskLabelAr : translateText(row.taskLabelEn);
                      return (
                        <tr key={row.id}>
                          <td>
                            <span className="adm-an-acct-cell">
                              <span className="adm-an-acct-icon" aria-hidden="true">
                                {row.accountKind === 'agency' ? (
                                  <Building2 size={13.5} />
                                ) : (
                                  <Store size={13.5} />
                                )}
                              </span>
                              <span dir="auto">{row.accountName}</span>
                            </span>
                          </td>
                          <td dir="auto">{taskText}</td>
                          <td>
                            <span
                              className={`adm-an-src-pill ${
                                row.sourceKind === 'extra' ? 'is-extra' : 'is-plan'
                              }`}
                            >
                              {row.sourceKind === 'extra'
                                ? translateText('Extra balance')
                                : translateText('Plan credits')}
                            </span>
                          </td>
                          <td className="adm-an-credits-num">
                            {row.credits > 0
                              ? row.credits.toLocaleString('en-US')
                              : row.tokens > 0
                                ? `${row.tokens.toLocaleString('en-US')} tok`
                                : '0'}
                          </td>
                          <td style={{ textAlign: 'end' }}>
                            <button
                              type="button"
                              className="adm-an-details-btn"
                              onClick={() => setSelectedAiRow(row)}
                            >
                              <span>{translateText('Details')}</span>
                              <ExternalLink size={12.5} aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="adm-an-pagination">
                <div className="adm-an-pagination-meta">
                  <div className="adm-an-rows-control">
                    <span>{translateText('Rows per page')}</span>
                    <AdminDropdown
                      value={aiRowsPerPage}
                      options={aiPageSizeOptions}
                      onChange={nextSize => {
                        setAiRowsPerPage(nextSize);
                        setAiPage(1);
                      }}
                      ariaLabel={translateText('Rows per page')}
                      size="xs"
                      className="adm-an-rows-select"
                    />
                  </div>
                  <span>
                    {translateText('Page')} {aiCurrentPage} / {aiTotalPages}
                  </span>
                </div>

                {aiTotalPages > 1 && (
                  <div className="adm-an-page-btns">
                    <button
                      type="button"
                      className="adm-an-page-btn"
                      disabled={aiCurrentPage <= 1}
                      onClick={() => setAiPage(p => Math.max(1, p - 1))}
                    >
                      {translateText('Previous')}
                    </button>
                    <button
                      type="button"
                      className="adm-an-page-btn"
                      disabled={aiCurrentPage >= aiTotalPages}
                      onClick={() => setAiPage(p => Math.min(aiTotalPages, p + 1))}
                    >
                      {translateText('Next')}
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {/* AI Operation Details Modal */}
      {selectedAiRow &&
        createPortal(
          <div
            className="adm-an-modal-backdrop"
            role="presentation"
            onClick={() => setSelectedAiRow(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              dir={ar ? 'rtl' : 'ltr'}
              aria-label={translateText('AI Operation Details')}
              className="adm-an-modal"
              onClick={e => e.stopPropagation()}
            >
              <div className="adm-an-modal-head">
                <div>
                  <h3>{translateText('AI Operation Details')}</h3>
                  <p>{formatDateTimeShort(selectedAiRow.timestampIso, uiLang)}</p>
                </div>
                <button
                  type="button"
                  className="adm-an-modal-close"
                  aria-label={translateText('Close')}
                  onClick={() => setSelectedAiRow(null)}
                >
                  <X size={15} />
                </button>
              </div>

              <div className="adm-an-detail-grid">
                <div className="adm-an-detail-box">
                  <span>{translateText('Account')}</span>
                  <strong dir="auto">{selectedAiRow.accountName}</strong>
                </div>

                <div className="adm-an-detail-box">
                  <span>{translateText('Tool')}</span>
                  <strong>
                    {ar
                      ? selectedAiRow.toolLabelAr
                      : translateText(selectedAiRow.toolLabelEn)}
                  </strong>
                </div>

                <div className="adm-an-detail-box is-wide">
                  <span>{translateText('Task')}</span>
                  <strong dir="auto">
                    {ar
                      ? selectedAiRow.taskLabelAr
                      : translateText(selectedAiRow.taskLabelEn)}
                  </strong>
                </div>

                <div className="adm-an-detail-box">
                  <span>{translateText('Source')}</span>
                  <strong>
                    {selectedAiRow.sourceKind === 'extra'
                      ? translateText('Extra balance')
                      : translateText('Plan credits')}
                  </strong>
                </div>

                <div className="adm-an-detail-box">
                  <span>{ar ? 'الكريديت' : translateText('Credits')}</span>
                  <strong>{selectedAiRow.credits.toLocaleString('en-US')}</strong>
                </div>

                {selectedAiRow.tokens > 0 && (
                  <div className="adm-an-detail-box">
                    <span>{translateText('Tokens')}</span>
                    <strong>{selectedAiRow.tokens.toLocaleString('en-US')}</strong>
                  </div>
                )}

                {selectedAiRow.balanceAfter !== null && (
                  <div className="adm-an-detail-box">
                    <span>{translateText('Remaining Balance')}</span>
                    <strong>{selectedAiRow.balanceAfter.toLocaleString('en-US')}</strong>
                  </div>
                )}

                <div className="adm-an-detail-box is-wide">
                  <span>{translateText('Reference')}</span>
                  <strong style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 11.5 }}>
                    {selectedAiRow.referenceId}
                  </strong>
                </div>
              </div>

              <div className="adm-an-modal-foot">
                <Link
                  to="/admin/ai-usage"
                  className="adm-ov-head-btn"
                  onClick={() => setSelectedAiRow(null)}
                >
                  <Cpu size={12.5} />
                  <span>{translateText('Open AI Models & Usage')}</span>
                </Link>
                <button
                  type="button"
                  className="adm-an-primary-cta"
                  style={{ marginTop: 0, height: 32, minHeight: 32 }}
                  onClick={() => setSelectedAiRow(null)}
                >
                  {translateText('Close')}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
