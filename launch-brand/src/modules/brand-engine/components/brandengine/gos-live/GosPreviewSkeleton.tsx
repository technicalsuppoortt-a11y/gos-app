import "./gosLive.css";

export type GosPreviewSkeletonVariant = "dashboard" | "landing";

function previewLoadingLabel(rtl: boolean) {
  if (rtl) return "جارٍ تجهيز المعاينة…";
  const lang = typeof document !== "undefined" ? (document.documentElement.lang || "").toLowerCase() : "";
  if (lang.startsWith("nl")) return "Voorbeeld wordt voorbereid…";
  if (lang.startsWith("de")) return "Vorschau wird vorbereitet…";
  return "Preparing preview…";
}

const NAV_WIDTHS = [72, 58, 84, 64, 78, 52, 70, 60];

/**
 * Lightweight, theme-aware placeholder shaped like the real gos page. Pure CSS
 * (one composited shimmer layer), so it paints on the first frame and never
 * competes with the live preview for the main thread.
 */
export function GosPreviewSkeleton({
  variant,
  mode,
  rtl,
}: {
  variant: GosPreviewSkeletonVariant;
  mode: "light" | "dark";
  rtl: boolean;
}) {
  const label = previewLoadingLabel(rtl);
  return (
    <div
      className={`gos-skeleton gos-skeleton--${variant}`}
      data-mode={mode}
      dir={rtl ? "rtl" : "ltr"}
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      {variant === "dashboard" ? (
        <>
          <div className="gos-skeleton__sidebar" aria-hidden="true">
            <span className="gos-skeleton__logo" />
            {NAV_WIDTHS.map((width, index) => (
              <span
                key={index}
                className={`gos-skeleton__nav${index === 1 ? " is-active" : ""}`}
                style={{ width: `${width}%` }}
              />
            ))}
          </div>
          <div className="gos-skeleton__main" aria-hidden="true">
            <div className="gos-skeleton__topbar">
              <span className="gos-skeleton__crumb" />
              <span className="gos-skeleton__search" />
              <span className="gos-skeleton__avatar" />
            </div>
            <div className="gos-skeleton__hero" />
            <div className="gos-skeleton__row gos-skeleton__actions">
              {Array.from({ length: 6 }, (_, index) => <span key={index} />)}
            </div>
            <div className="gos-skeleton__row gos-skeleton__kpis">
              {Array.from({ length: 4 }, (_, index) => <span key={index} className="gos-skeleton__card" />)}
            </div>
            <div className="gos-skeleton__row gos-skeleton__panels">
              <span className="gos-skeleton__card" />
              <span className="gos-skeleton__card gos-skeleton__chart" />
            </div>
            <div className="gos-skeleton__row gos-skeleton__lists">
              {Array.from({ length: 3 }, (_, index) => <span key={index} className="gos-skeleton__card" />)}
            </div>
          </div>
        </>
      ) : (
        <div className="gos-skeleton__page" aria-hidden="true">
          <div className="gos-skeleton__lp-nav">
            <span className="gos-skeleton__logo" />
            <span className="gos-skeleton__lp-links" />
            <span className="gos-skeleton__lp-cta" />
          </div>
          <div className="gos-skeleton__lp-hero">
            <div className="gos-skeleton__lp-copy">
              <span className="gos-skeleton__line is-xl" />
              <span className="gos-skeleton__line is-lg" />
              <span className="gos-skeleton__line" />
              <span className="gos-skeleton__line is-sm" />
              <span className="gos-skeleton__lp-buttons" />
            </div>
            <span className="gos-skeleton__lp-media" />
          </div>
          <div className="gos-skeleton__row gos-skeleton__lp-features">
            {Array.from({ length: 3 }, (_, index) => <span key={index} className="gos-skeleton__card" />)}
          </div>
        </div>
      )}
      <span className="gos-skeleton__shimmer" aria-hidden="true" />
    </div>
  );
}
