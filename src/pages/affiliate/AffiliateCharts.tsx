import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { BarChart3, Filter, MousePointerClick, TrendingUp, UserCheck, Users } from 'lucide-react';
import { translateText as t } from '../../i18n/display';
import type {
  AffiliateClickRecord,
  AffiliateCommissionRecord,
  AffiliateProgramSettings,
  AffiliateRecord,
  AffiliateReferralRecord,
} from '../../backend/affiliates';
import { effectiveAffiliateRate } from '../../backend/affiliates';

export type AffiliateDateRange = '7d' | '30d' | '90d' | '1y' | 'all';

const RANGE_OPTIONS: readonly { id: AffiliateDateRange; label: string }[] = [
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
  { id: '90d', label: '90D' },
  { id: '1y', label: '1Y' },
  { id: 'all', label: 'All' },
] as const;

export function formatUsd(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `$${safe.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function daysForRange(range: AffiliateDateRange, earliestIso?: string): number {
  if (range === '7d') return 7;
  if (range === '30d') return 30;
  if (range === '90d') return 90;
  if (range === '1y') return 365;
  if (earliestIso) {
    const diff = Math.ceil((Date.now() - new Date(earliestIso).getTime()) / 86_400_000) + 1;
    if (Number.isFinite(diff) && diff > 1) return Math.min(365, Math.max(14, diff));
  }
  return 30;
}

interface TimeBucket {
  key: string;
  label: string;
  grossUsd: number;
  commissionUsd: number;
  clicks: number;
  signups: number;
}

function buildTimeSeries(
  range: AffiliateDateRange,
  commissions: AffiliateCommissionRecord[],
  clicks: AffiliateClickRecord[],
  referrals: AffiliateReferralRecord[],
): TimeBucket[] {
  const validCommissions = commissions.filter(c => c.status !== 'reversed');
  const allDates = [
    ...validCommissions.map(c => c.createdAt),
    ...clicks.map(c => c.createdAt),
    ...referrals.map(r => r.signupDate),
  ].filter(Boolean);
  const earliest = allDates.length ? [...allDates].sort()[0] : undefined;
  const totalDays = daysForRange(range, earliest);

  // Group by month when > 90 days, otherwise by day
  if (totalDays > 90) {
    const monthsCount = Math.min(12, Math.max(4, Math.ceil(totalDays / 30)));
    const buckets = new Map<string, TimeBucket>();
    const now = new Date();
    for (let i = monthsCount - 1; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const ym = d.toISOString().slice(0, 7);
      const shortMonth = d.toLocaleString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
      buckets.set(ym, { key: ym, label: shortMonth, grossUsd: 0, commissionUsd: 0, clicks: 0, signups: 0 });
    }
    for (const c of validCommissions) {
      const ym = (c.day || c.createdAt).slice(0, 7);
      const b = buckets.get(ym);
      if (b) {
        b.grossUsd = Math.round((b.grossUsd + c.grossAmount) * 100) / 100;
        b.commissionUsd = Math.round((b.commissionUsd + c.commissionAmount) * 100) / 100;
      }
    }
    for (const cl of clicks) {
      const ym = (cl.day || cl.createdAt).slice(0, 7);
      const b = buckets.get(ym);
      if (b) b.clicks += 1;
    }
    for (const r of referrals) {
      const ym = r.signupDate.slice(0, 7);
      const b = buckets.get(ym);
      if (b) b.signups += 1;
    }
    return [...buckets.values()];
  }

  const buckets = new Map<string, TimeBucket>();
  const nowMs = Date.now();
  for (let i = totalDays - 1; i >= 0; i--) {
    const d = new Date(nowMs - i * 86_400_000);
    const day = d.toISOString().slice(0, 10);
    const label = d.toLocaleString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    buckets.set(day, { key: day, label, grossUsd: 0, commissionUsd: 0, clicks: 0, signups: 0 });
  }
  for (const c of validCommissions) {
    const day = (c.day || c.createdAt).slice(0, 10);
    const b = buckets.get(day);
    if (b) {
      b.grossUsd = Math.round((b.grossUsd + c.grossAmount) * 100) / 100;
      b.commissionUsd = Math.round((b.commissionUsd + c.commissionAmount) * 100) / 100;
    }
  }
  for (const cl of clicks) {
    const day = (cl.day || cl.createdAt).slice(0, 10);
    const b = buckets.get(day);
    if (b) b.clicks += 1;
  }
  for (const r of referrals) {
    const day = r.signupDate.slice(0, 10);
    const b = buckets.get(day);
    if (b) b.signups += 1;
  }
  return [...buckets.values()];
}

/* ------------------------------------------------------------------ */
/* 1. Revenue & Commission Area / Line Chart                           */
/* ------------------------------------------------------------------ */

export const AffiliateTimeSeriesChart: React.FC<{
  title: string;
  subtitle: string;
  commissions: AffiliateCommissionRecord[];
  clicks: AffiliateClickRecord[];
  referrals: AffiliateReferralRecord[];
  showGrossRevenue?: boolean;
}> = ({ title, subtitle, commissions, clicks, referrals, showGrossRevenue = true }) => {
  const [range, setRange] = useState<AffiliateDateRange>('30d');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const reducedMotion = useReducedMotion();

  const series = useMemo(
    () => buildTimeSeries(range, commissions, clicks, referrals),
    [range, commissions, clicks, referrals],
  );

  const totals = useMemo(
    () =>
      series.reduce(
        (acc, item) => ({
          gross: Math.round((acc.gross + item.grossUsd) * 100) / 100,
          commission: Math.round((acc.commission + item.commissionUsd) * 100) / 100,
          clicks: acc.clicks + item.clicks,
          signups: acc.signups + item.signups,
        }),
        { gross: 0, commission: 0, clicks: 0, signups: 0 },
      ),
    [series],
  );

  const hasAnyActivity =
    totals.gross > 0 || totals.commission > 0 || totals.clicks > 0 || totals.signups > 0;

  const width = 680;
  const height = 230;
  const padLeft = 52;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxPrimary = useMemo(() => {
    const rawMax = Math.max(
      10,
      ...series.map(s => (showGrossRevenue ? Math.max(s.grossUsd, s.commissionUsd) : s.commissionUsd)),
    );
    return Math.ceil(rawMax * 1.15);
  }, [series, showGrossRevenue]);

  const xAt = (idx: number) =>
    series.length <= 1 ? padLeft + plotW / 2 : padLeft + (idx / (series.length - 1)) * plotW;
  const yAt = (val: number) => padTop + plotH - Math.min(1, Math.max(0, val / maxPrimary)) * plotH;

  const buildPath = (getter: (b: TimeBucket) => number) => {
    if (!series.length) return { line: '', area: '' };
    const pts = series.map((b, i) => ({ x: xAt(i), y: yAt(getter(b)) }));
    const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const area = `${line} L${pts[pts.length - 1]!.x.toFixed(1)},${(padTop + plotH).toFixed(1)} L${pts[0]!.x.toFixed(1)},${(padTop + plotH).toFixed(1)} Z`;
    return { line, area };
  };

  const grossPaths = useMemo(() => buildPath(b => b.grossUsd), [series, maxPrimary]);
  const commPaths = useMemo(() => buildPath(b => b.commissionUsd), [series, maxPrimary]);
  const hovered = hoverIdx !== null && series[hoverIdx] ? series[hoverIdx]! : null;

  return (
    <div className="aff-card">
      <div className="aff-card-head">
        <div>
          <h3 className="aff-card-title">{t(title)}</h3>
          <p className="aff-card-sub">{t(subtitle)}</p>
        </div>
        <div className="aff-range-pills" role="group" aria-label={t('Date range')}>
          {RANGE_OPTIONS.map(opt => (
            <button
              key={opt.id}
              type="button"
              className={`aff-range-pill${range === opt.id ? ' is-active' : ''}`}
              onClick={() => {
                setRange(opt.id);
                setHoverIdx(null);
              }}
            >
              {t(opt.label)}
            </button>
          ))}
        </div>
      </div>

      {/* Period Summary Strip */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 18,
          marginBottom: 14,
          padding: '10px 14px',
          borderRadius: 12,
          background: 'var(--aff-surface-alt)',
          border: '1px solid var(--aff-border)',
          fontSize: 12,
        }}
      >
        {showGrossRevenue && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#7c3aed' }} />
            <span style={{ color: 'var(--aff-muted)' }}>{t('Gross Revenue')}:</span>
            <strong>{formatUsd(totals.gross)}</strong>
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#10b981' }} />
          <span style={{ color: 'var(--aff-muted)' }}>{t('Commissions')}:</span>
          <strong style={{ color: '#10b981' }}>{formatUsd(totals.commission)}</strong>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <span style={{ color: 'var(--aff-muted)' }}>{t('Link Clicks')}:</span>
          <strong>{totals.clicks.toLocaleString()}</strong>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <span style={{ color: 'var(--aff-muted)' }}>{t('Signups')}:</span>
          <strong>{totals.signups.toLocaleString()}</strong>
        </div>
      </div>

      {!hasAnyActivity ? (
        <div className="aff-empty-state">
          <TrendingUp size={26} style={{ color: '#a78bfa' }} />
          <strong style={{ color: 'var(--aff-text)', fontSize: 13.5 }}>
            {t('No revenue or referral activity in this period yet')}
          </strong>
          <span style={{ fontSize: 12 }}>
            {t('Real clicks, signups, and paid subscription commissions will plot here automatically.')}
          </span>
        </div>
      ) : (
        <div style={{ position: 'relative', width: '100%' }}>
          <svg
            viewBox={`0 0 ${width} ${height}`}
            style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
            onMouseLeave={() => setHoverIdx(null)}
          >
            <defs>
              <linearGradient id="affGrossGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#7c3aed" stopOpacity="0.3" />
                <stop offset="100%" stopColor="#7c3aed" stopOpacity="0.01" />
              </linearGradient>
              <linearGradient id="affCommGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Horizontal Grid Lines */}
            {[0, 0.25, 0.5, 0.75, 1].map(ratio => {
              const y = padTop + plotH - ratio * plotH;
              const val = Math.round(maxPrimary * ratio);
              return (
                <g key={ratio}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={width - padRight}
                    y2={y}
                    stroke="var(--aff-border)"
                    strokeDasharray={ratio === 0 ? undefined : '4 4'}
                    strokeWidth="1"
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 4}
                    textAnchor="end"
                    fill="var(--aff-muted)"
                    fontSize="10"
                  >
                    ${val}
                  </text>
                </g>
              );
            })}

            {/* Gross Revenue Area + Line */}
            {showGrossRevenue && (
              <>
                <path d={grossPaths.area} fill="url(#affGrossGrad)" />
                <motion.path
                  d={grossPaths.line}
                  fill="none"
                  stroke="#7c3aed"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={reducedMotion ? false : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.65, ease: 'easeOut' }}
                />
              </>
            )}

            {/* Commission Area + Line */}
            <path d={commPaths.area} fill="url(#affCommGrad)" />
            <motion.path
              d={commPaths.line}
              fill="none"
              stroke="#10b981"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={reducedMotion ? false : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.7, ease: 'easeOut' }}
            />

            {/* X-axis Labels */}
            {series.map((b, idx) => {
              const step = Math.max(1, Math.ceil(series.length / 7));
              if (idx % step !== 0 && idx !== series.length - 1) return null;
              return (
                <text
                  key={b.key}
                  x={xAt(idx)}
                  y={height - 8}
                  textAnchor="middle"
                  fill="var(--aff-muted)"
                  fontSize="10"
                >
                  {b.label}
                </text>
              );
            })}

            {/* Hover Guide & Points */}
            {hoverIdx !== null && hovered && (
              <g>
                <line
                  x1={xAt(hoverIdx)}
                  y1={padTop}
                  x2={xAt(hoverIdx)}
                  y2={padTop + plotH}
                  stroke="#a78bfa"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                />
                {showGrossRevenue && (
                  <circle
                    cx={xAt(hoverIdx)}
                    cy={yAt(hovered.grossUsd)}
                    r="4.5"
                    fill="#7c3aed"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                )}
                <circle
                  cx={xAt(hoverIdx)}
                  cy={yAt(hovered.commissionUsd)}
                  r="4.5"
                  fill="#10b981"
                  stroke="#ffffff"
                  strokeWidth="2"
                />
              </g>
            )}

            {/* Invisible Pointer Hit Slices */}
            {series.map((b, idx) => {
              const sliceW = plotW / Math.max(1, series.length);
              const x = padLeft + idx * sliceW - sliceW / 2;
              return (
                <rect
                  key={b.key}
                  x={Math.max(padLeft, x)}
                  y={padTop}
                  width={sliceW}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoverIdx(idx)}
                />
              );
            })}
          </svg>

          {hovered && hoverIdx !== null && (
            <div
              style={{
                position: 'absolute',
                top: 8,
                insetInlineEnd: 12,
                padding: '8px 12px',
                borderRadius: 10,
                background: 'var(--aff-surface)',
                border: '1px solid var(--aff-border-strong)',
                boxShadow: '0 10px 26px rgba(0, 0, 0, 0.16)',
                fontSize: 11.5,
                pointerEvents: 'none',
                display: 'flex',
                flexDirection: 'column',
                gap: 3,
              }}
            >
              <strong style={{ fontSize: 12 }}>{hovered.label}</strong>
              {showGrossRevenue && (
                <span>
                  {t('Gross')}: <b>{formatUsd(hovered.grossUsd)}</b>
                </span>
              )}
              <span style={{ color: '#10b981' }}>
                {t('Commission')}: <b>{formatUsd(hovered.commissionUsd)}</b>
              </span>
              <span style={{ color: 'var(--aff-muted)' }}>
                {t('Clicks')}: {hovered.clicks} · {t('Signups')}: {hovered.signups}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* 2. Affiliate Leaderboard / Comparison Bar Chart                     */
/* ------------------------------------------------------------------ */

type LeaderboardMetric = 'grossRevenueUsd' | 'totalCommissionUsd' | 'totalSignups' | 'paidConversionsCount';

export const AffiliateLeaderboardChart: React.FC<{
  affiliates: AffiliateRecord[];
  settings: AffiliateProgramSettings;
  onSelectAffiliate?: (affiliate: AffiliateRecord) => void;
}> = ({ affiliates, settings, onSelectAffiliate }) => {
  const [metric, setMetric] = useState<LeaderboardMetric>('grossRevenueUsd');
  const reducedMotion = useReducedMotion();

  const metrics: readonly { id: LeaderboardMetric; label: string; isCurrency: boolean }[] = [
    { id: 'grossRevenueUsd', label: 'Gross Revenue', isCurrency: true },
    { id: 'totalCommissionUsd', label: 'Commission Earned', isCurrency: true },
    { id: 'totalSignups', label: 'Referred Admins', isCurrency: false },
    { id: 'paidConversionsCount', label: 'Paid Conversions', isCurrency: false },
  ];

  const activeMetric = metrics.find(m => m.id === metric) || metrics[0]!;

  const ranked = useMemo(() => {
    return [...affiliates]
      .filter(a => a.status === 'active' || a[metric] > 0)
      .sort((a, b) => b[metric] - a[metric])
      .slice(0, 7);
  }, [affiliates, metric]);

  const maxValue = useMemo(() => Math.max(1, ...ranked.map(a => a[metric])), [ranked, metric]);

  return (
    <div className="aff-card">
      <div className="aff-card-head">
        <div>
          <h3 className="aff-card-title">{t('Affiliate Leaderboard & Comparison')}</h3>
          <p className="aff-card-sub">
            {t('Compare top-performing partners by revenue, conversions, and referred admins')}
          </p>
        </div>
        <div className="aff-range-pills" role="group" aria-label={t('Comparison metric')}>
          {metrics.map(m => (
            <button
              key={m.id}
              type="button"
              className={`aff-range-pill${metric === m.id ? ' is-active' : ''}`}
              onClick={() => setMetric(m.id)}
            >
              {t(m.label)}
            </button>
          ))}
        </div>
      </div>

      {ranked.length === 0 ? (
        <div className="aff-empty-state">
          <BarChart3 size={26} style={{ color: '#a78bfa' }} />
          <strong style={{ color: 'var(--aff-text)', fontSize: 13.5 }}>
            {t('No active affiliates to compare yet')}
          </strong>
          <span style={{ fontSize: 12 }}>
            {t('Once partners are approved and refer clients, their head-to-head performance appears here.')}
          </span>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {ranked.map((aff, index) => {
            const val = aff[metric];
            const pct = val > 0 ? Math.max(4, Math.round((val / maxValue) * 100)) : 0;
            const rate = effectiveAffiliateRate(aff, settings);
            return (
              <div
                key={aff.id}
                onClick={() => onSelectAffiliate?.(aff)}
                style={{
                  cursor: onSelectAffiliate ? 'pointer' : 'default',
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'var(--aff-surface-alt)',
                  border: '1px solid var(--aff-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 7,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                    <span
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 7,
                        background: index === 0 ? '#7c3aed' : 'var(--aff-accent-soft)',
                        color: index === 0 ? '#ffffff' : '#7c3aed',
                        fontSize: 11,
                        fontWeight: 800,
                        display: 'grid',
                        placeItems: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {index + 1}
                    </span>
                    <strong
                      style={{
                        fontSize: 13,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {aff.name}
                    </strong>
                    <span
                      style={{
                        fontSize: 11,
                        padding: '1px 7px',
                        borderRadius: 999,
                        background: 'var(--aff-accent-soft)',
                        color: '#7c3aed',
                        fontWeight: 700,
                      }}
                    >
                      {rate}%
                    </span>
                  </div>
                  <strong style={{ fontSize: 13.5 }}>
                    {activeMetric.isCurrency ? formatUsd(val) : val.toLocaleString()}
                  </strong>
                </div>
                <div
                  style={{
                    height: 8,
                    borderRadius: 999,
                    background: 'var(--aff-border)',
                    overflow: 'hidden',
                  }}
                >
                  <motion.div
                    initial={reducedMotion ? false : { width: 0 }}
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.45, ease: 'easeOut' }}
                    style={{
                      height: '100%',
                      borderRadius: 999,
                      background:
                        metric === 'totalCommissionUsd'
                          ? 'linear-gradient(90deg, #10b981, #34d399)'
                          : 'linear-gradient(90deg, #7c3aed, #a78bfa)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* 3. Conversion Funnel (Clicks -> Signups -> Paid Admins)             */
/* ------------------------------------------------------------------ */

export const AffiliateConversionFunnel: React.FC<{
  clicks: number;
  signups: number;
  paidAdmins: number;
}> = ({ clicks, signups, paidAdmins }) => {
  const reducedMotion = useReducedMotion();
  const clickToSignup = clicks > 0 ? Math.min(100, Math.round((signups / clicks) * 1000) / 10) : 0;
  const signupToPaid = signups > 0 ? Math.min(100, Math.round((paidAdmins / signups) * 1000) / 10) : 0;
  const overallRate = clicks > 0 ? Math.min(100, Math.round((paidAdmins / clicks) * 1000) / 10) : 0;

  const baseMax = Math.max(1, clicks, signups, paidAdmins);
  const stages = [
    {
      label: 'Referral Link Clicks',
      count: clicks,
      pct: clicks > 0 ? Math.max(12, Math.round((clicks / baseMax) * 100)) : 0,
      note: '100%',
      color: 'linear-gradient(90deg, #7c3aed, #a78bfa)',
      icon: MousePointerClick,
    },
    {
      label: 'Referred Admin Signups',
      count: signups,
      pct: signups > 0 ? Math.max(10, Math.round((signups / baseMax) * 100)) : 0,
      note: `${clickToSignup}% ${t('of clicks')}`,
      color: 'linear-gradient(90deg, #3b82f6, #60a5fa)',
      icon: Users,
    },
    {
      label: 'Active Paid Admins',
      count: paidAdmins,
      pct: paidAdmins > 0 ? Math.max(8, Math.round((paidAdmins / baseMax) * 100)) : 0,
      note: `${signupToPaid}% ${t('of signups')}`,
      color: 'linear-gradient(90deg, #10b981, #34d399)',
      icon: UserCheck,
    },
  ];

  return (
    <div className="aff-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
      <div>
        <div className="aff-card-head">
          <div>
            <h3 className="aff-card-title">{t('Conversion Funnel')}</h3>
            <p className="aff-card-sub">{t('Clicks → Admin Signups → Paid Subscriptions')}</p>
          </div>
          <span className="aff-pill">
            <Filter size={12} />
            <span>
              {overallRate}% {t('Click-to-Paid')}
            </span>
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 8 }}>
          {stages.map(stage => {
            const Icon = stage.icon;
            return (
              <div
                key={stage.label}
                style={{
                  padding: '12px 14px',
                  borderRadius: 13,
                  background: 'var(--aff-surface-alt)',
                  border: '1px solid var(--aff-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Icon size={15} style={{ color: '#7c3aed' }} />
                    <span style={{ fontSize: 12.5, fontWeight: 650 }}>{t(stage.label)}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <strong style={{ fontSize: 16 }}>{stage.count.toLocaleString()}</strong>
                    <small style={{ fontSize: 11, color: 'var(--aff-muted)' }}>{stage.note}</small>
                  </div>
                </div>
                <div
                  style={{
                    height: 9,
                    borderRadius: 999,
                    background: 'var(--aff-border)',
                    overflow: 'hidden',
                  }}
                >
                  <motion.div
                    initial={reducedMotion ? false : { width: 0 }}
                    animate={{ width: `${stage.pct}%` }}
                    transition={{ duration: 0.5, ease: 'easeOut' }}
                    style={{ height: '100%', borderRadius: 999, background: stage.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div
        style={{
          marginTop: 16,
          padding: '10px 14px',
          borderRadius: 11,
          background: 'var(--aff-accent-soft)',
          fontSize: 12,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <span style={{ fontWeight: 600 }}>{t('Signup-to-Paid Conversion Rate')}</span>
        <strong style={{ fontSize: 14, color: '#7c3aed' }}>{signupToPaid}%</strong>
      </div>
    </div>
  );
};
