import { memo, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Laptop, Maximize2, Moon, Smartphone, Sun, Tablet } from 'lucide-react';
import { useAppSelector } from "@/modules/brand-engine/store/hooks";
import { resolveBrandMode } from "@/modules/brand-engine/data/studioColorPresets";
import { useDeferredBrandMode } from "@/modules/brand-engine/hooks/useDeferredBrandMode";
import { LandingPreviewBridge } from "./landing-preview/LandingPreviewBridge";
import { BrandedDashboard } from "./BrandedDashboard";
import "./StudioPreviewSurface.css";

export type StudioPreviewSurface = "landing" | "dashboard";
const layer = { width: "100%", height: "100%" } as const;
export type StudioPreviewDevice = "desktop" | "tablet" | "mobile";

const DEVICE_SIZES: Record<StudioPreviewDevice, { width: number; height: number }> = {
  desktop: { width: 1400, height: 780 },
  tablet: { width: 768, height: 1024 },
  mobile: { width: 390, height: 844 },
};
// Desktop adapts its virtual height to the stage so the page fills the frame
// edge to edge (no letterbox bands above or below the dashboard).
const DESKTOP_MIN_HEIGHT = 640;
const DESKTOP_MAX_HEIGHT = 1400;
// The hidden sibling preview starts only after the visible one is ready, so the
// first preview never competes with a second full page for the main thread.
const SIBLING_FALLBACK_MS = 7000;

function StudioPreviewSurfaceComponent({ surface, device, onSurfaceChange, onDeviceChange,
  expanded = false, onExpand,
}: {
  surface: StudioPreviewSurface; device: StudioPreviewDevice;
  onSurfaceChange: (surface: StudioPreviewSurface) => void;
  onDeviceChange: (device: StudioPreviewDevice) => void;
  expanded?: boolean; onExpand?: () => void;
}) {
  const ar = useAppSelector((s) => s.brand.language === "ar");
  const rawBrandMode = useAppSelector((s) => s.brand.pageParameters["branding"]?.["brandMode"]);
  const paletteId = useAppSelector((s) => s.brand.brandTheme?.paletteId);
  const brandPalette = useAppSelector((s) => s.brand.brandPalette);
  const hostTheme = useAppSelector((s) => s.brand.theme);
  const storedBrandMode = resolveBrandMode({
    pageParameters: { branding: { brandMode: rawBrandMode } },
    brandTheme: paletteId ? ({ paletteId } as never) : null,
    brandPalette,
    theme: hostTheme,
  });
  const [brandMode, selectBrandMode] = useDeferredBrandMode(storedBrandMode);
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const id = useId();
  const host = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  // Measure before paint so the device frame and skeleton appear on the first frame.
  useLayoutEffect(() => {
    const stage = host.current;
    if (!stage) return;
    const measure = () => {
      const next = { width: Math.max(0, stage.clientWidth), height: Math.max(0, stage.clientHeight) };
      setStageSize(previous => previous.width === next.width && previous.height === next.height ? previous : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  const { width, height: deviceHeight } = DEVICE_SIZES[device];
  const measured = stageSize.width > 0 && stageSize.height > 0;
  const height = device === "desktop" && measured
    ? Math.min(DESKTOP_MAX_HEIGHT, Math.max(DESKTOP_MIN_HEIGHT, (width * stageSize.height) / stageSize.width))
    : deviceHeight;
  const scale = measured ? Math.min(1, stageSize.width / width, stageSize.height / height) : 0;
  const frameSize = scale ? { width: width * scale, height: height * scale } : null;

  // Mount the active preview immediately; warm up the sibling tab once the
  // visible preview is ready (or after a fallback delay) in idle time.
  const [mounted, setMounted] = useState<Record<StudioPreviewSurface, boolean>>(() => ({
    dashboard: surface === "dashboard",
    landing: surface === "landing",
  }));
  const [activeReady, setActiveReady] = useState(false);
  const handleReady = useCallback(() => setActiveReady(true), []);
  useEffect(() => {
    setMounted(current => current[surface] ? current : { ...current, [surface]: true });
  }, [surface]);
  useEffect(() => {
    if (mounted.dashboard && mounted.landing) return;
    let idleId: number | null = null;
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    const cancelIdle = (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
    const timer = window.setTimeout(() => {
      if (idle) idleId = idle(() => setMounted({ dashboard: true, landing: true }), { timeout: 2000 });
      else setMounted({ dashboard: true, landing: true });
    }, activeReady ? 800 : SIBLING_FALLBACK_MS);
    return () => {
      window.clearTimeout(timer);
      if (idleId !== null) cancelIdle?.(idleId);
    };
  }, [mounted.dashboard, mounted.landing, activeReady]);

  const surfaces = ["dashboard", "landing"] as const;
  const viewport = { width, height };
  return <div className={`studio-live-preview studio-live-preview--compact${expanded ? " is-expanded" : ""}`} dir={ar ? "rtl" : "ltr"} data-brand-mode={brandMode}>
    <div className="studio-preview-controls">
      <div className="studio-preview-surfaces" role="tablist" aria-label={t("Preview surface", "نوع المعاينة")}>
        {surfaces.map((value, index) => <button key={value} type="button" role="tab"
          id={`${id}-${value}`} aria-controls={`${id}-panel`} aria-selected={surface === value}
          tabIndex={surface === value ? 0 : -1} onClick={() => onSurfaceChange(value)}
          onMouseEnter={() => setMounted(current => current[value] ? current : { ...current, [value]: true })}
          onFocus={() => setMounted(current => current[value] ? current : { ...current, [value]: true })}
          onKeyDown={(event) => {
            let next = index;
            if (event.key === "ArrowRight") next = (index + (ar ? -1 : 1) + surfaces.length) % surfaces.length;
            else if (event.key === "ArrowLeft") next = (index + (ar ? 1 : -1) + surfaces.length) % surfaces.length;
            else if (event.key === "Home") next = 0;
            else if (event.key === "End") next = surfaces.length - 1;
            else return;
            event.preventDefault(); onSurfaceChange(surfaces[next]!);
            document.getElementById(`${id}-${surfaces[next]}`)?.focus();
          }}>
          {value === "landing" ? t("Landing Page", "صفحة الهبوط") : t("Dashboard", "الداشبورد")}
        </button>)}
      </div>
      <div className="studio-preview-modes" role="group" aria-label={t("Preview color mode", "وضع إضاءة المعاينة")}>
        {(["light", "dark"] as const).map((modeValue) => {
          const activeMode = brandMode === modeValue;
          const label = modeValue === "light" ? t("Light", "فاتح") : t("Dark", "داكن");
          return (
            <button
              key={modeValue}
              type="button"
              aria-label={label}
              title={label}
              aria-pressed={activeMode}
              onClick={() => selectBrandMode(modeValue)}
            >
              {modeValue === "light" ? <Sun size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />}
              <span>{label}</span>
            </button>
          );
        })}
      </div>
      <div className="studio-preview-devices" role="group" aria-label={t("Preview device", "جهاز المعاينة")}>
        {(["desktop", "tablet", "mobile"] as const).map(value => {
          const label = value === "desktop" ? t("Desktop", "كمبيوتر") : value === "tablet" ? t("Tablet", "تابلت") : t("Mobile", "موبايل");
          return <button key={value} type="button" aria-label={label} title={label}
            aria-pressed={device === value} onClick={() => onDeviceChange(value)}>
            {value === "desktop" ? <Laptop size={15} aria-hidden="true" /> : value === "tablet" ? <Tablet size={15} aria-hidden="true" /> : <Smartphone size={15} aria-hidden="true" />}
          </button>;
        })}
        {onExpand && <button type="button" aria-label={t("Expand preview", "تكبير المعاينة")}
          title={t("Expand preview", "تكبير المعاينة")} onClick={onExpand}><Maximize2 size={15} aria-hidden="true" /></button>}
      </div>
    </div>
    <div ref={host} className="studio-preview-stage" data-preview-stage data-preview-device={device} data-brand-mode={brandMode}
      id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${surface}`} tabIndex={0}>
      {frameSize && <div className="studio-preview-device-frame" style={{ position: "relative", width: frameSize.width, height: frameSize.height }}>
        {/* Both previews stay loaded at real dimensions so switching tabs or devices never reloads them. */}
        {mounted.dashboard && <div className="studio-preview-layer" data-inactive={surface !== "dashboard" ? "true" : undefined} aria-hidden={surface !== "dashboard" || undefined} inert={surface !== "dashboard"} style={layer}>
          <BrandedDashboard active={surface === "dashboard"} readOnly viewport={viewport} onReady={surface === "dashboard" ? handleReady : undefined} />
        </div>}
        {mounted.landing && <div className="studio-preview-layer" data-inactive={surface !== "landing" ? "true" : undefined} aria-hidden={surface !== "landing" || undefined} inert={surface !== "landing"} style={layer}>
          <LandingPreviewBridge active={surface === "landing"} viewport={viewport} onReady={surface === "landing" ? handleReady : undefined} title={t("Live landing page preview", "معاينة صفحة الهبوط الحالية")} />
        </div>}
      </div>}
    </div>
    <span className="studio-preview-caption"><span dir="ltr">{width} × {Math.round(height)}</span> · {t("Current draft · preview only", "المسودة الحالية · للمعاينة فقط")}</span>
  </div>;
}

export const StudioPreviewSurface = memo(StudioPreviewSurfaceComponent);
