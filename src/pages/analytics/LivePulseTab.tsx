import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Filter,
  Package,
  Radio,
  Sparkles,
  Users,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import type { DateRange, WorkspaceAnalyticsData } from '../../backend/analytics';
import { LivePulseGlobe } from './LivePulseGlobe';
import {
  formatLocationBadge,
  formatRangeCaption,
  formatRelativeTimestamp,
  formatShortDayBadge,
  intlLocaleFor,
  localizeChannelOrMethod,
  localizeCustomerLabel,
  useLivePulseI18n,
  type LivePulseCopyKey,
  type LivePulseLocale,
} from './livePulseI18n';
import {
  computeLivePulseAnalytics,
  type LiveDailyBucket,
  type LiveFeedEventKind,
  type LiveFeedItem,
} from './livePulseModel';
import type { CurrencyConverter } from './model';

type FeedFilter = 'all' | 'orders' | 'leads';

function prefersReducedMotionNow(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Smooth requestAnimationFrame numeric tween without main-thread setInterval jank.
 * Respects `prefers-reduced-motion: reduce`.
 */
function useAnimatedNumber(target: number, durationMs = 620): number {
  const [display, setDisplay] = useState<number>(target);
  const currentRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(false);

  useEffect(() => {
    const reduced = prefersReducedMotionNow();
    const from = mountedRef.current ? currentRef.current : 0;
    mountedRef.current = true;

    let rafId = 0;
    const startAt = performance.now();

    const step = (now: number) => {
      if (reduced || Math.abs(target - from) < 0.005) {
        currentRef.current = target;
        setDisplay(target);
        return;
      }
      const elapsed = now - startAt;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const nextVal = from + (target - from) * eased;
      currentRef.current = nextVal;
      setDisplay(nextVal);
      if (t < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        currentRef.current = target;
        setDisplay(target);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return prefersReducedMotionNow() ? target : display;
}

function createPreciseMoneyFormatter(intlLocale: string, currency: string) {
  let wholeFmt: Intl.NumberFormat;
  let decimalFmt: Intl.NumberFormat;
  try {
    wholeFmt = new Intl.NumberFormat(intlLocale, {
      style: 'currency',
      currency,
      currencyDisplay: 'code',
      maximumFractionDigits: 0,
      numberingSystem: 'latn',
    });
    decimalFmt = new Intl.NumberFormat(intlLocale, {
      style: 'currency',
      currency,
      currencyDisplay: 'code',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      numberingSystem: 'latn',
    });
  } catch {
    wholeFmt = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      currencyDisplay: 'code',
      maximumFractionDigits: 0,
    });
    decimalFmt = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      currencyDisplay: 'code',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  const countFmt = new Intl.NumberFormat(intlLocale, {
    maximumFractionDigits: 0,
    numberingSystem: 'latn',
  });

  const cleanMoney = (formatted: string) =>
    formatted
      .replace(/[\u00A0\u202F]/g, ' ')
      .replace(/[\u200E\u200F]/g, '')
      .trim();

  return {
    wholeMoney: (val: number) => cleanMoney(wholeFmt.format(Math.round(val))),
    preciseMoney: (val: number) => cleanMoney(decimalFmt.format(val)),
    count: (val: number) => countFmt.format(Math.round(val)),
  };
}

function eventKindCopyKey(kind: LiveFeedEventKind): LivePulseCopyKey {
  switch (kind) {
    case 'paid_order':
      return 'eventPaidOrder';
    case 'checkout_request':
      return 'eventPendingCheckout';
    case 'won_lead':
      return 'eventWonLead';
    case 'booking':
      return 'eventBooking';
    default:
      return 'eventNewLead';
  }
}

function LiveDailyBarChart({
  series,
  mode,
  rangeCaption,
  locale,
  tr,
  formatWholeMoney,
  formatCount,
}: {
  series: LiveDailyBucket[];
  mode: 'sales' | 'activity';
  rangeCaption: string;
  locale: LivePulseLocale;
  tr: (key: LivePulseCopyKey) => string;
  formatWholeMoney: (n: number) => string;
  formatCount: (n: number) => string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const intlLoc = intlLocaleFor(locale);

  const values = useMemo(
    () => series.map(item => (mode === 'sales' ? item.revenue : item.activityTotal)),
    [mode, series]
  );

  const maxValue = useMemo(() => Math.max(0, ...values), [values]);
  const hasAnyData = maxValue > 0;
  const ceiling = maxValue > 0 ? maxValue : 1;

  const axisLabels = useMemo(() => {
    if (series.length === 0) return [];
    const tickCount = Math.min(5, series.length);
    if (tickCount === 1) {
      return [{ idx: 0, pct: 50, text: series[0].date }];
    }
    const fmt = new Intl.DateTimeFormat(intlLoc, { month: 'short', day: 'numeric' });
    const out: { idx: number; pct: number; text: string }[] = [];
    for (let i = 0; i < tickCount; i++) {
      const idx = Math.round((i * (series.length - 1)) / (tickCount - 1));
      const pct = series.length > 1 ? ((idx + 0.5) / series.length) * 100 : 50;
      let text = series[idx].date;
      try {
        text = fmt.format(new Date(series[idx].date + 'T12:00:00'));
      } catch {
        // Keep ISO fallback
      }
      out.push({ idx, pct, text });
    }
    return out;
  }, [intlLoc, series]);

  const activeBucket = hoveredIdx !== null ? series[hoveredIdx] : null;
  const activePct =
    hoveredIdx !== null && series.length > 0 ? ((hoveredIdx + 0.5) / series.length) * 100 : 50;

  return (
    <div className="lp-chart-block">
      <div className="lp-chart-head">
        <span className="lp-metric-caption">
          {mode === 'sales' ? tr('salesByDay') : tr('activityByDay')}
        </span>
        <span className="lp-metric-subcaption">
          <bdi>{rangeCaption}</bdi>
        </span>
      </div>

      <div
        className="lp-bars-stage"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <div className="lp-bars-gridline lp-bars-gridline--top" aria-hidden="true" />
        <div className="lp-bars-gridline lp-bars-gridline--mid" aria-hidden="true" />
        <div className="lp-bars-gridline lp-bars-gridline--bot" aria-hidden="true" />

        <div className="lp-bars-row" role="list">
          {series.map((bucket, idx) => {
            const val = values[idx] ?? 0;
            const heightPct = val > 0 ? Math.max(7, Math.round((val / ceiling) * 100)) : 2;
            const isHovered = hoveredIdx === idx;
            const isLatest = idx === series.length - 1 && val > 0;
            return (
              <button
                key={bucket.date}
                type="button"
                role="listitem"
                className={`lp-bar-slot ${isHovered ? 'is-hovered' : ''}`}
                aria-label={`${bucket.date}: ${
                  mode === 'sales' ? formatWholeMoney(bucket.revenue) : formatCount(bucket.activityTotal)
                }`}
                onMouseEnter={() => setHoveredIdx(idx)}
                onFocus={() => setHoveredIdx(idx)}
                onBlur={() => setHoveredIdx(prev => (prev === idx ? null : prev))}
              >
                <span
                  className={`lp-bar-fill ${val > 0 ? 'is-nonzero' : 'is-zero'} ${
                    isLatest ? 'is-latest' : ''
                  }`}
                  style={{ height: `${heightPct}%` }}
                />
              </button>
            );
          })}
        </div>

        {!hasAnyData && (
          <div className="lp-bars-empty-overlay">
            <span>{tr('emptyChartHint')}</span>
          </div>
        )}

        {activeBucket && (
          <div
            className={`lp-bar-tooltip ${
              activePct > 74 ? 'lp-bar-tooltip--end' : activePct < 26 ? 'lp-bar-tooltip--start' : ''
            }`}
            style={{ insetInlineStart: `${activePct}%` }}
          >
            <div className="lp-bar-tooltip-date">
              <bdi>{formatShortDayBadge(activeBucket.date, locale)}</bdi>
            </div>
            <div className="lp-bar-tooltip-val tabular-nums">
              <bdi>{formatWholeMoney(activeBucket.revenue)}</bdi>
            </div>
            <div className="lp-bar-tooltip-sub tabular-nums">
              <bdi>
                {formatCount(activeBucket.orders)} {tr('orders')} · {formatCount(activeBucket.leads)}{' '}
                {tr('filterLeads')}
              </bdi>
            </div>
          </div>
        )}
      </div>

      <div className="lp-bars-axis" aria-hidden="true">
        {axisLabels.map(tick => (
          <span
            key={`${tick.idx}-${tick.text}`}
            style={{ insetInlineStart: `${tick.pct}%` }}
          >
            <bdi>{tick.text}</bdi>
          </span>
        ))}
      </div>
    </div>
  );
}

export function LivePulseTab({
  rows,
  range,
  previousRange,
  compareEnabled,
  currency,
  convertAmount,
}: {
  rows: WorkspaceAnalyticsData;
  range: DateRange;
  previousRange: DateRange;
  compareEnabled: boolean;
  currency: string;
  convertAmount: CurrencyConverter;
}) {
  const { locale, intlLocale, dir, tr } = useLivePulseI18n();
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [focusedGeoKey, setFocusedGeoKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Lightweight 60s clock refresh for live header date & relative timestamps (zero heavy intervals)
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) setNowMs(Date.now());
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const fmt = useMemo(
    () => createPreciseMoneyFormatter(intlLocale, currency),
    [currency, intlLocale]
  );

  const snapshot = useMemo(
    () => computeLivePulseAnalytics(rows, range, previousRange, currency, convertAmount),
    [convertAmount, currency, previousRange, range, rows]
  );

  const animTotalSales = useAnimatedNumber(snapshot.totalSales);
  const animOrders = useAnimatedNumber(snapshot.ordersCount);
  const animCountries = useAnimatedNumber(snapshot.countriesCount);
  const animLatestDaySales = useAnimatedNumber(snapshot.latestDaySales);
  const animAvgOrder = useAnimatedNumber(snapshot.avgOrderValue);

  const rangeCaption = useMemo(
    () => formatRangeCaption(range.start, range.end, locale),
    [locale, range.end, range.start]
  );

  const latestDayBadge = useMemo(
    () => formatShortDayBadge(snapshot.latestDayKey, locale),
    [locale, snapshot.latestDayKey]
  );

  const currentClockBadge = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(intlLocale, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }).format(new Date(nowMs));
    } catch {
      return range.end;
    }
  }, [intlLocale, nowMs, range.end]);

  const filteredFeed = useMemo(() => {
    if (feedFilter === 'orders') {
      return snapshot.feedItems.filter(item => item.isOrderKind);
    }
    if (feedFilter === 'leads') {
      return snapshot.feedItems.filter(item => !item.isOrderKind);
    }
    return snapshot.feedItems;
  }, [feedFilter, snapshot.feedItems]);

  const renderFeedMeta = (item: LiveFeedItem) => {
    const parts: string[] = [];
    if (item.productName) {
      parts.push(item.productName);
    } else if (item.funnelName) {
      parts.push(`${tr('funnelPrefix')}: ${item.funnelName}`);
    }
    if (item.productName && item.funnelName) {
      parts.push(`${tr('funnelPrefix')}: ${item.funnelName}`);
    } else if (item.customerLabel && parts.length < 2) {
      parts.push(localizeCustomerLabel(item.customerLabel, locale));
    }
    if (item.channelOrMethod) {
      parts.push(localizeChannelOrMethod(item.channelOrMethod, locale));
    }
    return parts.slice(0, 2).join(' · ');
  };

  return (
    <div className="lp-surface" dir={dir}>
      {/* Top Status & Workspace Real-Data Entities Strip */}
      <div className="lp-topbar">
        <div className="lp-topbar-start">
          <span className="lp-eyebrow">
            <Radio size={13} className="lp-eyebrow-icon" aria-hidden="true" />
            <span>{tr('dashboardBadge')}</span>
          </span>

          <div className="lp-entity-chips">
            <span className="lp-entity-chip">
              <Package size={12} aria-hidden="true" />
              <strong className="tabular-nums">{fmt.count(snapshot.activeProductsCount)}</strong>
              <span>{tr('activeProducts')}</span>
            </span>
            <span className="lp-entity-chip">
              <Filter size={12} aria-hidden="true" />
              <strong className="tabular-nums">{fmt.count(snapshot.activeFunnelsCount)}</strong>
              <span>{tr('activeFunnels')}</span>
            </span>
            <span className="lp-entity-chip">
              <Users size={12} aria-hidden="true" />
              <strong className="tabular-nums">{fmt.count(snapshot.leadsCount)}</strong>
              <span>{tr('capturedLeads')}</span>
            </span>
            {snapshot.bookingsCount > 0 && (
              <span className="lp-entity-chip">
                <Sparkles size={12} aria-hidden="true" />
                <strong className="tabular-nums">{fmt.count(snapshot.bookingsCount)}</strong>
                <span>{tr('confirmedBookings')}</span>
              </span>
            )}
          </div>
        </div>

        <div className="lp-topbar-end">
          <span className="lp-live-pill" role="status">
            <span className="lp-live-dot" aria-hidden="true" />
            <span>{tr('liveBadge')}</span>
          </span>
          <span className="lp-clock-badge">
            <bdi>{currentClockBadge}</bdi>
          </span>
        </div>
      </div>

      {/* Main 3-Column Live Dashboard Grid (KPIs + Daily Chart | 3D Globe | Live Feed) */}
      <div className="lp-stage-grid">
        {/* Column 1: Hero Total Counter, Secondary KPIs & Daily Bar Visualization */}
        <section className="lp-col lp-col--metrics" aria-label={tr('totalSales')}>
          <div className="lp-hero-metric">
            <div className="lp-metric-label-row">
              <span className="lp-metric-caption">{tr('totalSales')}</span>
              <span className="lp-metric-subcaption">
                <bdi>{rangeCaption}</bdi>
              </span>
            </div>
            <div className="lp-hero-value tabular-nums">
              <bdi>{fmt.wholeMoney(animTotalSales)}</bdi>
            </div>
            {compareEnabled && (
              <div className="lp-compare-hint tabular-nums">
                <bdi>
                  {tr('previousPeriod')}: {fmt.wholeMoney(snapshot.prevTotalSales)}
                </bdi>
              </div>
            )}
          </div>

          <div className="lp-secondary-grid">
            <div className="lp-secondary-item">
              <span className="lp-metric-caption">{tr('orders')}</span>
              <strong className="lp-secondary-value tabular-nums">
                <bdi>{fmt.count(animOrders)}</bdi>
              </strong>
              {compareEnabled && (
                <small className="lp-compare-mini tabular-nums">
                  <bdi>
                    {tr('previousPeriod')}: {fmt.count(snapshot.prevOrdersCount)}
                  </bdi>
                </small>
              )}
            </div>

            <div className="lp-secondary-item">
              <span className="lp-metric-caption">{tr('countries')}</span>
              <strong className="lp-secondary-value tabular-nums">
                <bdi>{fmt.count(animCountries)}</bdi>
              </strong>
            </div>
          </div>

          <div className="lp-daily-kpi">
            <div className="lp-metric-label-row">
              <span className="lp-metric-caption">{tr('salesOnDay')}</span>
              <span className="lp-metric-subcaption">
                <bdi>{latestDayBadge}</bdi>
              </span>
            </div>
            <div className="lp-daily-kpi-values tabular-nums">
              <strong className="lp-daily-kpi-main">
                <bdi>{fmt.wholeMoney(animLatestDaySales)}</bdi>
              </strong>
              <span className="lp-avg-order-pill">
                <bdi className="tabular-nums">
                  {animAvgOrder > 0 && animAvgOrder < 1000
                    ? fmt.preciseMoney(animAvgOrder)
                    : fmt.wholeMoney(animAvgOrder)}
                </bdi>
                <span>{tr('avgOrder')}</span>
              </span>
            </div>
          </div>

          <LiveDailyBarChart
            series={snapshot.dailySeries}
            mode={snapshot.chartMode}
            rangeCaption={rangeCaption}
            locale={locale}
            tr={tr}
            formatWholeMoney={fmt.wholeMoney}
            formatCount={fmt.count}
          />
        </section>

        {/* Column 2: Interactive 3D Glowing Globe */}
        <section className="lp-col lp-col--globe" aria-label={tr('globeAriaLabel')}>
          <LivePulseGlobe
            nodes={snapshot.geoNodes}
            arcs={snapshot.geoArcs}
            focusedGeoKey={focusedGeoKey}
            onSelectGeoKey={setFocusedGeoKey}
            locale={locale}
            dir={dir}
            tr={tr}
            formatMoney={fmt.wholeMoney}
            formatCount={fmt.count}
          />
        </section>

        {/* Column 3: Live Orders & Activity Feed */}
        <section className="lp-col lp-col--feed" aria-label={tr('liveOrdersHeading')}>
          <div className="lp-feed-header">
            <div className="lp-feed-title-wrap">
              <span className="lp-feed-live-dot" aria-hidden="true" />
              <h2 className="lp-feed-title">
                {feedFilter === 'orders' || snapshot.ordersCount > 0
                  ? tr('liveOrdersHeading')
                  : tr('liveActivityHeading')}
              </h2>
            </div>

            <div className="lp-feed-filters" role="group" aria-label={tr('liveActivityHeading')}>
              {(
                [
                  { id: 'all', labelKey: 'filterAll' },
                  { id: 'orders', labelKey: 'filterOrders' },
                  { id: 'leads', labelKey: 'filterLeads' },
                ] as const
              ).map(f => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={feedFilter === f.id}
                  className={`lp-feed-filter-btn ${feedFilter === f.id ? 'is-active' : ''}`}
                  onClick={() => setFeedFilter(f.id)}
                >
                  {tr(f.labelKey)}
                </button>
              ))}
            </div>
          </div>

          {filteredFeed.length > 0 ? (
            <ul className="lp-feed-list" aria-live="polite">
              <AnimatePresence initial={false}>
                {filteredFeed.map(item => {
                  const geoKey = item.geo?.key ?? null;
                  const isGeoFocused = Boolean(geoKey && focusedGeoKey === geoKey);
                  const locationText = formatLocationBadge(
                    item.geo?.city,
                    item.geo?.countryCode,
                    localizeChannelOrMethod(item.channelOrMethod, locale),
                    locale
                  );
                  const subMeta = renderFeedMeta(item);
                  const relTime = formatRelativeTimestamp(item.timestamp, nowMs, locale);

                  return (
                    <motion.li
                      key={item.id}
                      layout="position"
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 6 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className={`lp-feed-item lp-feed-item--${item.kind} ${
                        isGeoFocused ? 'is-focused' : ''
                      }`}
                      onMouseEnter={() => {
                        if (geoKey) setFocusedGeoKey(geoKey);
                      }}
                      onClick={() => {
                        if (geoKey) {
                          setFocusedGeoKey(prev => (prev === geoKey ? null : geoKey));
                        }
                      }}
                    >
                      <div className="lp-feed-row-main">
                        <div className="lp-feed-primary tabular-nums">
                          {item.hasAmount ? (
                            <strong className="lp-feed-amount">
                              <bdi>
                                {item.amount < 1000
                                  ? fmt.preciseMoney(item.amount)
                                  : fmt.wholeMoney(item.amount)}
                              </bdi>
                            </strong>
                          ) : (
                            <span className="lp-feed-event-badge">
                              {tr(eventKindCopyKey(item.kind))}
                            </span>
                          )}
                        </div>

                        <span className="lp-feed-location">
                          <bdi>{locationText}</bdi>
                        </span>
                      </div>

                      <div className="lp-feed-bar-track" aria-hidden="true">
                        <span
                          className={`lp-feed-bar-fill lp-feed-bar-fill--${item.kind}`}
                          style={{ width: `${Math.round(item.barRatio * 100)}%` }}
                        />
                      </div>

                      <div className="lp-feed-row-meta">
                        <span className="lp-feed-meta-text">
                          <bdi>{subMeta || tr(eventKindCopyKey(item.kind))}</bdi>
                        </span>
                        {relTime && (
                          <time className="lp-feed-time tabular-nums">
                            <bdi>{relTime}</bdi>
                          </time>
                        )}
                      </div>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          ) : (
            <div className="lp-feed-empty">
              <div className="lp-feed-empty-icon" aria-hidden="true">
                <Activity size={20} />
              </div>
              <strong className="lp-feed-empty-title">
                {feedFilter === 'orders'
                  ? tr('emptyOrdersFilter')
                  : feedFilter === 'leads'
                    ? tr('emptyLeadsFilter')
                    : tr('emptyFeedTitle')}
              </strong>
              <p className="lp-feed-empty-sub">{tr('emptyFeedSubtitle')}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
