import React from "react";
import { ArrowDown, ArrowUp, Check, ChevronDown, TrendingUp } from "lucide-react";
import { localizeNode, translateText, useUILanguage } from "../../i18n/display";

const CARD =
  "rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/10 dark:bg-[#13172b] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_8px_20px_-14px_rgba(3,5,16,0.7)]";
const H = "text-slate-900 dark:text-white";
const MUTED = "text-slate-500 dark:text-slate-400";

const RANGES = {
  "7": { label: "Last 7 Days", compare: "vs previous 7 days" },
  "30": { label: "Last 30 Days", compare: "vs last month" },
} as const;
type RangeKey = keyof typeof RANGES;

export interface DailyRevenuePoint {
  date: string;
  label: string;
  revenue: number;
}

export interface RevenueOverviewCardProps {
  daily: readonly DailyRevenuePoint[];
  money: (amount: number) => string;
  compactMoney: (amount: number) => string;
}

function formatAxisDate(isoDate: string, fallback: string, locale: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return parsed.toLocaleDateString(locale, { month: "short", day: "numeric", timeZone: "UTC" });
}

export const RevenueOverviewCard = React.memo(function RevenueOverviewCard({
  daily,
  money,
  compactMoney,
}: RevenueOverviewCardProps) {
  const lang = useUILanguage();
  const locale = lang.startsWith("ar")
    ? "ar-EG"
    : lang.startsWith("nl")
      ? "nl-NL"
      : lang.startsWith("de")
        ? "de-DE"
        : "en-US";
  const [range, setRange] = React.useState<RangeKey>("30");
  const [menuOpen, setMenuOpen] = React.useState(false);
  const menuRef = React.useRef<HTMLDivElement>(null);

  const data = React.useMemo(() => {
    const slice = range === "30" ? daily : daily.slice(-7);
    return slice.map((day) => ({
      date: day.date,
      value: day.revenue,
      label: formatAxisDate(day.date, day.label, locale),
    }));
  }, [range, daily, locale]);

  const growthPercent = React.useMemo<number | null>(() => {
    if (range === "7" && daily.length >= 14) {
      const currentSum = daily.slice(-7).reduce((acc, d) => acc + d.revenue, 0);
      const prevSum = daily.slice(-14, -7).reduce((acc, d) => acc + d.revenue, 0);
      if (prevSum <= 0) return null;
      return Math.round(((currentSum - prevSum) / prevSum) * 1000) / 10;
    }
    return null;
  }, [range, daily]);

  const defaultActive = data.length - 1;
  const [active, setActive] = React.useState<number | null>(null);
  const activeIndex = active !== null && active < data.length ? active : defaultActive;

  const { total, max, ticks, linePts, areaPts } = React.useMemo(() => {
    let sum = 0;
    let peakVal = 0;
    for (let i = 0; i < data.length; i++) {
      const v = data[i].value;
      sum += v;
      if (v > peakVal) peakVal = v;
    }
    const stepVal = Math.pow(10, Math.max(2, Math.floor(Math.log10(Math.max(1, peakVal)))));
    const maxVal = Math.max(100, Math.ceil(peakVal / stepVal) * stepVal);
    const tickValues =
      sum > 0
        ? [maxVal, maxVal * 0.75, maxVal * 0.5, maxVal * 0.25, 0].map((v) => Math.round(v))
        : [100, 50, 0];
    const coords = data.map((d, i) => ({
      x: ((i + 0.5) / (data.length || 1)) * 100,
      y: 100 - (d.value / maxVal) * 100,
    }));
    const pts = coords.map((c) => `${c.x},${c.y}`).join(" ");
    const area =
      coords.length > 0
        ? `${coords[0].x},100 ${pts} ${coords[coords.length - 1].x},100`
        : "";
    return { total: sum, max: maxVal, ticks: tickValues, linePts: pts, areaPts: area };
  }, [data]);

  React.useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuOpen]);

  const showLabel = (i: number) => range === "7" || i % 5 === 0 || i === data.length - 1;
  const pct = (v: number) => (v / max) * 100;
  const activeDatum = activeIndex >= 0 && activeIndex < data.length ? data[activeIndex] : null;
  const hasRevenue = total > 0;
  const gradId = React.useId().replace(/:/g, "");

  return (
    <section
      data-dashboard-section="revenue"
      className={`${CARD} flex flex-col flex-1 min-h-0 px-3.5 py-2.5`}
    >
      {/* Single-line crisp header: title + total + delta + range selector inline */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 shrink-0">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0 text-start">
          <h2 className={`text-[13px] font-semibold tracking-tight leading-none whitespace-nowrap ${H}`}>
            {translateText("Revenue Overview")}
          </h2>
          <span
            aria-hidden="true"
            className="hidden sm:inline-block h-3 w-px bg-slate-200 dark:bg-white/10 self-center"
          />
          <span
            dir="ltr"
            className={`text-[17px] font-extrabold tracking-tight leading-none tabular-nums ${H}`}
          >
            {localizeNode(money(total))}
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] whitespace-nowrap">
            {growthPercent !== null ? (
              <span
                className={`inline-flex items-center gap-0.5 font-semibold tabular-nums ${
                  growthPercent >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                }`}
              >
                {growthPercent >= 0 ? (
                  <ArrowUp size={11} strokeWidth={2.5} />
                ) : (
                  <ArrowDown size={11} strokeWidth={2.5} />
                )}
                {Math.abs(growthPercent)}%
              </span>
            ) : (
              <span className="font-medium text-slate-400 dark:text-slate-500">—</span>
            )}
            <span className={MUTED}>{localizeNode(RANGES[range].compare)}</span>
          </span>
        </div>

        <div className="relative shrink-0" ref={menuRef}>
          <button
            type="button"
            id="revenue-range"
            aria-haspopup="listbox"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11.5px] font-medium text-slate-700 border border-slate-200/90 bg-slate-50/80 transition-colors hover:border-slate-300 hover:bg-slate-100/80 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
          >
            {localizeNode(RANGES[range].label)}
            <ChevronDown
              size={12}
              className={`text-slate-500 dark:text-slate-400 transition-transform duration-200 ${menuOpen ? "rotate-180" : ""}`}
            />
          </button>
          {menuOpen && (
            <ul
              role="listbox"
              className="absolute end-0 z-20 mt-1 w-36 overflow-hidden rounded-lg border border-slate-200/90 bg-white p-1 shadow-lg dark:border-white/10 dark:bg-[#161d31] ltr:right-0 ltr:left-auto rtl:left-0 rtl:right-auto"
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
                    className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[11.5px] transition-colors hover:bg-slate-100/80 dark:hover:bg-white/[0.06] ${
                      k === range
                        ? "font-semibold text-[#7C3AED] dark:text-purple-300"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {localizeNode(RANGES[k].label)}
                    {k === range && <Check size={12} />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Chart canvas: strictly LTR for SVG/axes, compact when flat-zero */}
      <div
        dir="ltr"
        className={`analytics-chart relative mt-2 flex flex-1 gap-2 ${hasRevenue ? "min-h-[96px]" : "min-h-[76px]"}`}
      >
        {/* Y axis */}
        <div className="relative w-8 shrink-0 text-[10px] font-medium text-slate-400 dark:text-slate-500 tabular-nums">
          <div className="absolute inset-x-0 bottom-[18px] top-1">
            {ticks.map((t, i) => (
              <span
                key={t}
                className="absolute right-0 leading-none -translate-y-1/2 text-right"
                style={{ top: `${(i / (ticks.length - 1)) * 100}%` }}
              >
                {compactMoney(t)}
              </span>
            ))}
          </div>
        </div>

        <div className="relative flex-1 min-w-0">
          {/* Grid lines */}
          <div className="pointer-events-none absolute inset-x-0 bottom-[18px] top-1 flex flex-col justify-between">
            {ticks.map((t, idx) => (
              <div
                key={t}
                className={
                  idx === ticks.length - 1
                    ? "border-t border-slate-200 dark:border-white/10"
                    : "border-t border-dashed border-slate-200/70 dark:border-white/[0.06]"
                }
              />
            ))}
          </div>

          {/* Plot */}
          <div className="absolute inset-x-0 bottom-[18px] top-1">
            {hasRevenue ? (
              <>
                <div className="flex h-full items-end gap-[3px]">
                  {data.map((d, i) => (
                    <button
                      key={d.date}
                      type="button"
                      aria-label={`${d.label}: ${money(d.value)}`}
                      onMouseEnter={() => setActive(i)}
                      onFocus={() => setActive(i)}
                      className="relative flex items-end flex-1 h-full group focus:outline-none"
                    >
                      <span
                        style={{ height: `${pct(d.value)}%` }}
                        className={`w-full rounded-t-[3px] transition-colors duration-200 ${
                          i === activeIndex
                            ? "bg-[#7C3AED] dark:bg-purple-400"
                            : "bg-[#7C3AED]/25 group-hover:bg-[#7C3AED]/45 dark:bg-purple-400/25 dark:group-hover:bg-purple-400/45"
                        }`}
                      />
                    </button>
                  ))}
                </div>

                {/* Trend line + soft area */}
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id={`rev-area-${gradId}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--ws-accent, #7C3AED)" stopOpacity="0.16" />
                      <stop offset="100%" stopColor="var(--ws-accent, #7C3AED)" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {areaPts && <polygon points={areaPts} fill={`url(#rev-area-${gradId})`} />}
                  <polyline
                    points={linePts}
                    fill="none"
                    stroke="var(--ws-accent, #7C3AED)"
                    strokeOpacity="0.65"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>

                {/* Active marker + tooltip */}
                {activeDatum && (
                  <div
                    className="absolute z-10 -translate-x-1/2 pointer-events-none"
                    style={{
                      left: `${((activeIndex + 0.5) / data.length) * 100}%`,
                      bottom: `${pct(activeDatum.value)}%`,
                    }}
                  >
                    <span className="absolute left-1/2 top-0 block h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#7C3AED] ring-2 ring-[#7C3AED]/25 dark:border-[#13172b] dark:ring-purple-400/30" />
                    <div
                      className={`absolute whitespace-nowrap rounded-lg border border-slate-200/90 bg-white px-2 py-1 text-center shadow-md dark:border-white/10 dark:bg-[#1b2238] ${
                        pct(activeDatum.value) > 55 ? "top-2.5" : "bottom-2.5"
                      } ${
                        activeIndex >= data.length - 3
                          ? "right-[-6px]"
                          : activeIndex <= 2
                            ? "left-[-6px]"
                            : "left-1/2 -translate-x-1/2"
                      }`}
                    >
                      <div dir="ltr" className={`text-[11px] font-bold leading-4 tabular-nums ${H}`}>
                        {localizeNode(money(activeDatum.value))}
                      </div>
                      <div dir="auto" className="text-[10px] leading-3 text-slate-500 dark:text-slate-400">
                        {activeDatum.label}
                      </div>
                    </div>
                  </div>
                )}
              </>
            ) : (
              /* Purposeful zero-state baseline + crisp elevated overlay badge */
              <div className="relative flex h-full w-full items-center justify-center">
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  aria-hidden="true"
                >
                  <line
                    x1="0"
                    y1="99"
                    x2="100"
                    y2="99"
                    stroke="var(--ws-accent, #7C3AED)"
                    strokeOpacity="0.5"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                <div
                  dir="auto"
                  className="relative z-10 inline-flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white/95 px-3 py-1.5 text-[11.5px] font-medium text-slate-600 shadow-sm dark:border-white/10 dark:bg-[#191f38]/95 dark:text-slate-300"
                >
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-[#f3efff] text-[#7C3AED] dark:bg-purple-500/20 dark:text-purple-300">
                    <TrendingUp size={12} />
                  </span>
                  <span>{translateText("No verified revenue recorded in this period yet")}</span>
                </div>
              </div>
            )}
          </div>

          {/* X axis */}
          <div className="absolute inset-x-0 bottom-0 flex h-3.5 gap-[3px]">
            {data.map((d, i) => (
              <span
                key={d.date}
                className="relative flex-1 text-center text-[10px] font-medium leading-[14px] text-slate-500 dark:text-slate-400"
              >
                {showLabel(i) && (
                  <span
                    dir="auto"
                    className={`absolute whitespace-nowrap ${
                      i === 0
                        ? "left-0"
                        : i === data.length - 1
                          ? "right-0"
                          : "left-1/2 -translate-x-1/2"
                    }`}
                  >
                    {d.label}
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
});
