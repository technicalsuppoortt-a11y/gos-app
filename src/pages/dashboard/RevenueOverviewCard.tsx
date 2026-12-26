import React from "react";
import { ArrowUp, Check, ChevronDown } from "lucide-react";
import { localizeNode, translateText, useUILanguage } from "../../i18n/display";

const CARD =
  "rounded-xl border border-slate-200/80 bg-white shadow-sm dark:border-purple-300/[0.14] dark:bg-[#13172b] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.045),0_12px_28px_-18px_rgba(3,5,16,0.84)]";
const H = "text-slate-900 dark:text-white";
const MUTED = "text-slate-500 dark:text-slate-300";

const RANGES = {
  "7": { label: "Last 7 Days", growth: "9.4%", compare: "vs previous week" },
  "30": { label: "Last 30 Days", growth: "—", compare: "vs last month" },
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

export const RevenueOverviewCard = React.memo(function RevenueOverviewCard({
  daily,
  money,
  compactMoney,
}: RevenueOverviewCardProps) {
  useUILanguage();
  const [range, setRange] = React.useState<RangeKey>("30");
  const [menuOpen, setMenuOpen] = React.useState(false);
  const menuRef = React.useRef<HTMLDivElement>(null);

  const data = React.useMemo(() => {
    const slice = range === "30" ? daily : daily.slice(-7);
    return slice.map((day) => ({ value: day.revenue, label: day.label }));
  }, [range, daily]);

  const defaultActive = data.length - 1;
  const [active, setActive] = React.useState<number | null>(null);
  const activeIndex = active !== null && active < data.length ? active : defaultActive;

  const { total, max, ticks, linePts } = React.useMemo(() => {
    let sum = 0;
    let peakVal = 0;
    for (let i = 0; i < data.length; i++) {
      const v = data[i].value;
      sum += v;
      if (v > peakVal) peakVal = v;
    }
    const stepVal = Math.pow(10, Math.max(2, Math.floor(Math.log10(Math.max(1, peakVal)))));
    const maxVal = Math.max(100, Math.ceil(peakVal / stepVal) * stepVal);
    const tickValues = [maxVal, maxVal * 0.75, maxVal * 0.5, maxVal * 0.25, 0].map((v) =>
      Math.round(v),
    );
    const pts = data
      .map((d, i) => `${((i + 0.5) / (data.length || 1)) * 100},${100 - (d.value / maxVal) * 100}`)
      .join(" ");
    return { total: sum, max: maxVal, ticks: tickValues, linePts: pts };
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

  const showLabel = (i: number) => range === "7" || i % 5 === 0;
  const pct = (v: number) => (v / max) * 100;
  const activeDatum = activeIndex >= 0 && activeIndex < data.length ? data[activeIndex] : null;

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
              {localizeNode(money(total))}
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
      <div dir="ltr" className="analytics-chart mt-1.5 flex flex-1 gap-2 min-h-[86px]">
        {/* Y axis */}
        <div className="relative w-8 shrink-0 text-[10px] font-medium text-slate-400 tabular-nums">
          <div className="absolute inset-x-0 bottom-[18px] top-1.5">
            {localizeNode(
              ticks.map((t, i) => (
                <span
                  key={t}
                  className="absolute right-0 leading-none -translate-y-1/2 text-right"
                  style={{ top: `${(i / (ticks.length - 1)) * 100}%` }}
                >
                  {compactMoney(t)}
                </span>
              )),
            )}
          </div>
        </div>
        <div className="relative flex-1 min-w-0">
          {/* Grid */}
          <div className="pointer-events-none absolute inset-x-0 bottom-[18px] top-1.5 flex flex-col justify-between">
            {localizeNode(
              ticks.map((t) => (
                <div
                  key={t}
                  className="border-t border-dashed border-slate-100 dark:border-white/5"
                />
              )),
            )}
          </div>
          {/* Plot */}
          <div className="absolute inset-x-0 bottom-[18px] top-1.5">
            <div className="flex h-full items-end gap-[3px]">
              {localizeNode(
                data.map((d, i) => (
                  <button
                    key={d.label}
                    type="button"
                    aria-label={translateText(`${d.label}: ${money(d.value)}`)}
                    onMouseEnter={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    className="relative flex items-end flex-1 h-full group focus:outline-none"
                  >
                    <span
                      style={{ height: `${pct(d.value)}%` }}
                      className={`w-full rounded-t-[3px] bg-gradient-to-t transition-all duration-300 ${i === activeIndex ? "from-[#7C3AED] to-[#A78BFA] shadow-[0_6px_14px_-4px_rgba(109,74,255,0.6)]" : "from-[#A78BFA] to-[#EDE9FE] group-hover:from-[#A78BFA] group-hover:to-[#A78BFA] dark:from-purple-500/40 dark:to-purple-400/20"}`}
                    />
                  </button>
                )),
              )}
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
                  <div dir="ltr" className={`text-[11px] font-bold leading-4 ${H}`}>
                    {localizeNode(money(activeDatum.value))}
                  </div>
                  <div dir="auto" className="text-[10px] leading-3 text-slate-400">
                    {localizeNode(activeDatum.label)}
                  </div>
                </div>
              </div>
            )}
          </div>
          {/* X axis */}
          <div className="absolute inset-x-0 bottom-0 flex h-3.5 gap-[3px]">
            {localizeNode(
              data.map((d, i) => (
                <span
                  key={d.label}
                  className="relative flex-1 text-center text-[10px] font-medium leading-[14px] text-slate-400"
                >
                  {localizeNode(
                    showLabel(i) && (
                      <span dir="auto" className="absolute -translate-x-1/2 left-1/2 whitespace-nowrap">
                        {localizeNode(d.label)}
                      </span>
                    ),
                  )}
                </span>
              )),
            )}
          </div>
        </div>
      </div>
    </section>
  );
});
