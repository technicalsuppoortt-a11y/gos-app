import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronRight,
  Code2,
  Coins,
  CreditCard,
  Database,
  FileText,
  Grid2X2,
  Layers,
  LayoutTemplate,
  MessagesSquare,
  RefreshCw,
  Server,
  Users,
  Workflow,
  X,
  Zap,
} from 'lucide-react';
import { useCurrency } from '../../context/CurrencyContext';
import { translateText, useUILanguage } from '../../i18n/display';
import type { DashboardHealthItem } from '../../backend/adminDashboard';
import { safeDate } from '../../utils/safeDate';
import {
  formatHealthFailureAlert,
  useAdminOverviewData,
  type ChartPoint,
  type OverviewChartMetric,
  type OverviewRange,
} from './useAdminOverviewData';
import './admin-dashboard.css';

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
  const locale = ar ? 'ar-EG-u-nu-latn' : uiLang.startsWith('nl') ? 'nl-NL' : uiLang.startsWith('de') ? 'de-DE' : 'en-US';
  return parsed.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
}

function formatHealthTimestamp(iso: string | undefined): string {
  const parsed = safeDate(iso);
  if (!parsed) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

function buildSmoothSvgPath(coords: Array<{ x: number; y: number }>): string {
  if (!coords.length) return '';
  if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;
  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i === 0 ? i : i - 1];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[i + 2 < coords.length ? i + 2 : i + 1];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

const OverviewLineChart: React.FC<{
  points: ChartPoint[];
  formatVal: (n: number) => string;
  ar: boolean;
}> = ({ points, formatVal, ar }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 620;
  const height = 162;
  const padLeft = 40;
  const padRight = 18;
  const padTop = 22;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const rawMax = Math.max(0, ...points.map(p => p.value));
  const rawMin = Math.min(0, ...points.map(p => p.value));
  const yMax = rawMax === 0 ? 4 : Math.ceil(rawMax * 1.15);
  const yMin = rawMin;
  const ySpan = Math.max(1, yMax - yMin);

  const orderedPoints = ar ? [...points].reverse() : points;

  const coords = orderedPoints.map((pt, i) => {
    const ratioX = orderedPoints.length > 1 ? i / (orderedPoints.length - 1) : 0.5;
    const x = padLeft + ratioX * plotW;
    const y = padTop + plotH - ((pt.value - yMin) / ySpan) * plotH;
    return { x, y, pt, idx: i };
  });

  const linePath = buildSmoothSvgPath(coords);
  const areaPath = coords.length > 1
    ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
    : '';

  // Highlight latest chronological point (index 0 in RTL reversed, last in LTR)
  const latestCoord = ar ? coords[0] : coords[coords.length - 1];
  const activeCoord = hoverIdx !== null ? coords[hoverIdx] : null;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(t => Math.round(yMin + t * ySpan));

  return (
    <div className="adm-ov-line-wrap">
      {activeCoord && (
        <div className="adm-ov-chart-tooltip">
          {activeCoord.pt.label}: <strong>{formatVal(activeCoord.pt.value)}</strong>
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
            <stop offset="0%" stopColor="var(--ws-accent, #7C3AED)" stopOpacity="0.24" />
            <stop offset="100%" stopColor="var(--ws-accent, #7C3AED)" stopOpacity="0.01" />
          </linearGradient>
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
                x={padLeft - 8}
                y={y + 4}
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
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke="var(--ws-accent, #7C3AED)"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {coords.map((c, idx) => {
          const isLatest = latestCoord && c.idx === latestCoord.idx;
          const isHovered = hoverIdx === idx;
          return (
            <g
              key={c.pt.dateKey + idx}
              onMouseEnter={() => setHoverIdx(idx)}
              style={{ cursor: 'pointer' }}
            >
              <rect
                x={c.x - plotW / Math.max(2, coords.length * 2)}
                y={padTop}
                width={plotW / Math.max(1, coords.length)}
                height={plotH}
                fill="transparent"
              />
              <circle
                cx={c.x}
                cy={c.y}
                r={isLatest || isHovered ? 5 : 3.5}
                fill={isLatest || isHovered ? 'var(--ws-accent, #7C3AED)' : 'var(--adm-surface)'}
                stroke="var(--ws-accent, #7C3AED)"
                strokeWidth="2.2"
              />
              <text
                x={c.x}
                y={height - 8}
                textAnchor="middle"
                fill="var(--adm-muted)"
                fontSize="10"
              >
                {c.pt.label}
              </text>
            </g>
          );
        })}

        {latestCoord && (
          <g transform={`translate(${latestCoord.x}, ${Math.max(18, latestCoord.y - 18)})`}>
            <rect
              x="-22"
              y="-12"
              width="44"
              height="20"
              rx="7"
              fill="var(--ws-accent, #7C3AED)"
            />
            <text
              x="0"
              y="2"
              textAnchor="middle"
              fill="#ffffff"
              fontSize="10.5"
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
  );
};

export function AdminDashboard() {
  const { formatPrice } = useCurrency();
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('view') === 'health' ? 'health' : 'overview';

  const [reload, setReload] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const [chartMetric, setChartMetric] = useState<OverviewChartMetric>('leads');
  const [chartRange, setChartRange] = useState<OverviewRange>('30d');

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
  });

  // Automatically default chart metric to 'clients' when leads are empty so real account growth is spotlighted immediately
  useEffect(() => {
    if (!overview.loading && overview.totalLeads === 0 && overview.totalClientAccounts > 0 && chartMetric === 'leads') {
      setChartMetric('clients');
    }
  }, [overview.loading, overview.totalLeads, overview.totalClientAccounts]);

  const switchSubTab = (next: 'overview' | 'health') => {
    if (next === 'health') {
      setSearchParams({ view: 'health' }, { replace: true });
    } else {
      const copy = new URLSearchParams(searchParams);
      copy.delete('view');
      setSearchParams(copy, { replace: true });
    }
  };

  const chartSeries = useMemo(
    () => overview.buildSeries(chartMetric, chartRange),
    [overview, chartMetric, chartRange],
  );

  const renderDelta = (delta: number | null, suffix = '%') => {
    if (delta === null) {
      return <span className="adm-ov-delta is-flat">{translateText('Last 30 days baseline')}</span>;
    }
    const isUp = delta >= 0;
    return (
      <span className={`adm-ov-delta ${isUp ? 'is-up' : 'is-down'}`}>
        {isUp ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
        <span dir="ltr">{isUp ? `+${delta}${suffix}` : `${delta}${suffix}`}</span>
        <span>{translateText('vs last 30 days')}</span>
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
    return item.name;
  };

  const renderServiceMode = (item: DashboardHealthItem) => {
    if (!item.mode || item.mode === 'server' || item.mode === 'unknown') return '';
    if (item.mode.toLowerCase() === 'sandbox') return translateText('Sandbox environment');
    if (item.mode.toLowerCase() === 'live') return translateText('Live environment');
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
    return <CreditCard size={16} />;
  };

  const donutRadius = 44;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutSegments = overview.leadSources.reduce<
    Array<{ key: string; color: string; dash: number; offset: number }>
  >((acc, slice) => {
    const prevSum = acc.reduce((sum, item) => sum + item.dash, 0);
    const dash = (slice.percent / 100) * donutCircumference;
    acc.push({ key: slice.key, color: slice.color, dash, offset: -prevSum });
    return acc;
  }, []);

  const badgeCountFormatted =
    overview.totalClientAccounts < 10 && overview.totalClientAccounts > 0
      ? String(overview.totalClientAccounts).padStart(2, '0')
      : String(overview.totalClientAccounts);

  const primaryRevenueValue =
    overview.mrrUsd > 0 ? overview.mrrUsd : overview.recordedRevenueUsdTotal;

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
          <div className="adm-ov-kpis">
            <article className="adm-ov-kpi">
              <div className="adm-ov-kpi-top">
                <span>{translateText('Total Leads')}</span>
                <span className="adm-ov-kpi-icon" aria-hidden="true">
                  <Users size={15} />
                </span>
              </div>
              <strong className="adm-ov-kpi-value">
                {overview.loading ? '—' : overview.totalLeads.toLocaleString('en-US')}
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
                {overview.loading
                  ? '—'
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
                <span>{translateText('Recurring Revenue (MRR)')}</span>
                <span className="adm-ov-kpi-icon" aria-hidden="true">
                  <Coins size={15} />
                </span>
              </div>
              <strong className="adm-ov-kpi-value">
                {overview.loading ? '—' : formatPrice(primaryRevenueValue, 'USD')}
              </strong>
              <div className="adm-ov-kpi-foot">
                {renderDelta(overview.revenueDeltaPct)}
              </div>
            </article>

            <article className="adm-ov-kpi">
              <div className="adm-ov-kpi-top">
                <span>{translateText('Conversion Rate')}</span>
                <span className="adm-ov-kpi-icon" aria-hidden="true">
                  <BarChart3 size={15} />
                </span>
              </div>
              <strong className="adm-ov-kpi-value">
                {overview.loading ? '—' : `${overview.conversionRate}%`}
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
                    overview.healthReady && overview.failedHealthItems.length === 0 ? 'is-ok' : 'is-warn'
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
          {(overview.expiringSoonSubscriptions.length > 0 || overview.failedHealthItems.length > 0) && (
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
                        {overview.failedHealthItems.map(item => formatHealthFailureAlert(item, ar)).join('  |  ')}
                      </strong>
                      <p>{translateText('One or more backend or payment gateway checks require attention.')}</p>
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

          {/* Row 2: Unified Line Chart + Lead Sources Donut Chart */}
          <div className="adm-ov-charts-row">
            <section className="adm-ov-card">
              <div className="adm-ov-card-head">
                <div className="adm-ov-card-title">
                  <h2>
                    {chartMetric === 'clients'
                      ? translateText('Client Account Growth')
                      : chartRange === '7d'
                        ? translateText('Performance — Last 7 Days')
                        : chartRange === '90d'
                          ? translateText('Performance — Last 90 Days')
                          : translateText('Performance — Last 30 Days')}
                  </h2>
                </div>
                <div className="adm-ov-chart-controls">
                  <select
                    className="adm-ov-select"
                    aria-label={translateText('Chart metric')}
                    value={chartMetric}
                    onChange={e => setChartMetric(e.target.value as OverviewChartMetric)}
                  >
                    <option value="leads">{translateText('Leads')}</option>
                    <option value="clients">{translateText('Client Accounts')}</option>
                    <option value="revenue">{translateText('Revenue')}</option>
                  </select>
                  <select
                    className="adm-ov-select"
                    aria-label={translateText('Reporting period')}
                    value={chartRange}
                    onChange={e => setChartRange(e.target.value as OverviewRange)}
                  >
                    <option value="7d">{translateText('Last 7 days')}</option>
                    <option value="30d">{translateText('Last 30 days')}</option>
                    <option value="90d">{translateText('Last 90 days')}</option>
                  </select>
                </div>
              </div>

              <OverviewLineChart
                points={chartSeries}
                ar={ar}
                formatVal={val =>
                  chartMetric === 'revenue'
                    ? formatPrice(val, 'USD')
                    : val.toLocaleString('en-US')
                }
              />
            </section>

            <section className="adm-ov-card">
              <div className="adm-ov-card-head">
                <div className="adm-ov-card-title">
                  <h2>{translateText('Lead Sources')}</h2>
                </div>
              </div>

              <div className="adm-ov-donut-body">
                <div className="adm-ov-donut-ring-wrap">
                  <svg className="adm-ov-donut-svg" viewBox="0 0 120 120" role="img" aria-label={translateText('Lead Sources')}>
                    <circle
                      cx="60"
                      cy="60"
                      r={donutRadius}
                      fill="none"
                      stroke="var(--adm-soft)"
                      strokeWidth="14"
                    />
                    {donutSegments.map(seg => (
                      <circle
                        key={seg.key}
                        cx="60"
                        cy="60"
                        r={donutRadius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="14"
                        strokeDasharray={`${Math.max(0, seg.dash - 2)} ${donutCircumference}`}
                        strokeDashoffset={seg.offset}
                      />
                    ))}
                  </svg>
                  <div className="adm-ov-donut-center">
                    <strong>{overview.totalLeads.toLocaleString('en-US')}</strong>
                    <span>{translateText('Total')}</span>
                  </div>
                </div>

                {overview.leadSources.length > 0 ? (
                  <div className="adm-ov-donut-legend">
                    {overview.leadSources.map(slice => (
                      <div key={slice.key} className="adm-ov-legend-row">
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
                    ))}
                  </div>
                ) : (
                  <div className="adm-ov-empty" style={{ padding: '8px 6px' }}>
                    {translateText('No lead sources recorded yet.')}
                  </div>
                )}
              </div>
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

              {overview.recentConversations.length > 0 ? (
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

              {overview.topTemplates.length > 0 ? (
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
                        <td className="adm-ov-tpl-uses">{tpl.usageCount.toLocaleString('en-US')}</td>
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

              {overview.recentActivity.length > 0 ? (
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
                  <ChevronRight size={15} className="adm-ov-quick-link-chevron" aria-hidden="true" />
                </Link>

                <Link to="/admin/plans" className="adm-ov-quick-link">
                  <span className="adm-ov-quick-link-main">
                    <span className="adm-ov-quick-link-icon" aria-hidden="true">
                      <CreditCard size={16} />
                    </span>
                    <strong>{translateText('View Subscriptions')}</strong>
                  </span>
                  <ChevronRight size={15} className="adm-ov-quick-link-chevron" aria-hidden="true" />
                </Link>

                <Link to="/admin/templates" className="adm-ov-quick-link">
                  <span className="adm-ov-quick-link-main">
                    <span className="adm-ov-quick-link-icon" aria-hidden="true">
                      <Layers size={16} />
                    </span>
                    <strong>{translateText('Browse Templates')}</strong>
                  </span>
                  <ChevronRight size={15} className="adm-ov-quick-link-chevron" aria-hidden="true" />
                </Link>

                <Link to="/admin/tools" className="adm-ov-quick-link">
                  <span className="adm-ov-quick-link-main">
                    <span className="adm-ov-quick-link-icon" aria-hidden="true">
                      <Grid2X2 size={16} />
                    </span>
                    <strong>{translateText('Platform Tools')}</strong>
                  </span>
                  <ChevronRight size={15} className="adm-ov-quick-link-chevron" aria-hidden="true" />
                </Link>
              </div>
            </section>
          </div>
        </>
      ) : (
        /* System Health Tab View (Image 5) */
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
                    {overview.failedHealthItems.map(item => formatHealthFailureAlert(item, ar)).join('  |  ')}
                  </strong>
                </div>
              </div>
            </div>
          ) : overview.healthReady ? (
            <div className="adm-ov-alert is-success" role="status">
              <div className="adm-ov-alert-main">
                <CheckCircle2 size={19} />
                <div className="adm-ov-alert-copy">
                  <strong>{translateText('All system services and gateways are healthy')}</strong>
                </div>
              </div>
            </div>
          ) : null}

          <div className="adm-health-toolbar">
            <button
              type="button"
              className="adm-health-recheck-btn"
              disabled={!online || overview.health.loading}
              onClick={() => setReload(n => n + 1)}
            >
              <RefreshCw size={15} className={overview.health.loading ? 'adm-spin' : ''} />
              <span>{translateText('Recheck')}</span>
            </button>

            <Link to="/admin/payments-gateways" className="adm-ov-head-btn">
              <span>{translateText('Manage payment gateways')}</span>
              <ArrowUpRight size={14} />
            </Link>
          </div>

          <div className="adm-health-table-box">
            <table className="adm-health-table">
              <thead>
                <tr>
                  <th>{translateText('Service')}</th>
                  <th>{translateText('Status')}</th>
                  <th>{translateText('Last checked')}</th>
                </tr>
              </thead>
              <tbody>
                {overview.healthItems.length > 0 ? (
                  overview.healthItems.map(item => {
                    const modeText = renderServiceMode(item);
                    const isHealthy = item.status === 'healthy';
                    const isFailed = item.status === 'error' || item.status === 'unreachable';
                    const isDisabled = item.status === 'disabled';
                    const pillClass = isHealthy
                      ? 'is-healthy'
                      : isFailed
                        ? 'is-failed'
                        : isDisabled
                          ? 'is-disabled'
                          : 'is-unverified';
                    const pillLabel = isHealthy
                      ? translateText('Healthy')
                      : isFailed
                        ? translateText('Check failed')
                        : isDisabled
                          ? translateText('Disabled')
                          : translateText('Unverified');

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
                                {modeText && <span className="adm-health-svc-mode">{modeText}</span>}
                              </div>
                              <small className="adm-health-svc-detail" dir="auto">
                                {renderServiceDetail(item.detail)}
                              </small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className={`adm-health-pill ${pillClass}`}>
                            {isHealthy ? <Check size={13} /> : isFailed ? <X size={13} /> : null}
                            <span>{pillLabel}</span>
                          </span>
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
                    <td colSpan={3} className="adm-ov-empty">
                      {overview.health.loading
                        ? translateText('Checking backend connections…')
                        : translateText('No health checks available.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
