import { GosPreviewBridge } from "./gos-preview/GosPreviewBridge";

/** Every dashboard surface is a presentation-only GOS preview. */
export function BrandedDashboard({
  active = true,
  width,
  height,
  fullPage,
  viewport,
  fit,
  onExitPreview,
  onBackToWorkspace,
  onReady,
}: {
  active?: boolean | undefined;
  preview?: boolean;
  readOnly?: boolean;
  fullPage?: boolean | undefined;
  width?: number | undefined;
  height?: number | undefined;
  viewport?: { width: number; height: number } | undefined;
  fit?: "contain" | "width" | undefined;
  onExitPreview?: (() => void) | undefined;
  onBackToWorkspace?: (() => void) | undefined;
  onReady?: (() => void) | undefined;
} = {}) {
  return <GosPreviewBridge active={active} width={width} height={height} fullPage={fullPage} viewport={viewport} fit={fit} onExitPreview={onExitPreview} onBackToWorkspace={onBackToWorkspace} onReady={onReady} />;
}
