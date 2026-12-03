import { useLiveBrandConfiguration } from "../gos-live/liveBrand";
import { GosLiveFrame } from "../gos-live/GosLiveFrame";

/**
 * The sole read-only boundary between the template and the Brand Engine.
 * gos-app: shows gos-app's real website page live with this brand applied,
 * instead of the copied landing page used on Joe Academy.
 */
export function LandingPreviewBridge({ active = true, title, viewport, fit, onReady }: {
  active?: boolean | undefined;
  title?: string;
  viewport?: { width: number; height: number };
  fit?: "contain" | "width";
  onReady?: (() => void) | undefined;
}) {
  const configuration = useLiveBrandConfiguration();
  const previewTitle = title ?? (configuration.brand.language === "ar" ? "معاينة الموقع" : "Website preview");
  return <GosLiveFrame path="/" title={previewTitle} configuration={configuration} active={active} viewport={viewport} fit={fit} onReady={onReady} fullPage />;
}
