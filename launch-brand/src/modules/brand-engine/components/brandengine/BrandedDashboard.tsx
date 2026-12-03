import { GosPreviewBridge } from "./gos-preview/GosPreviewBridge";

/** Every dashboard surface is a presentation-only GOS preview. */
export function BrandedDashboard({
  active = true,
  width,
  height,
  fullPage,
  viewport,
  onExitPreview,
  onBackToWorkspace,
}: {
  active?: boolean | undefined;
  preview?: boolean;
  readOnly?: boolean;
  fullPage?: boolean | undefined;
  width?: number | undefined;
  height?: number | undefined;
  viewport?: { width: number; height: number } | undefined;
  onExitPreview?: (() => void) | undefined;
  onBackToWorkspace?: (() => void) | undefined;
} = {}) {
  return <GosPreviewBridge active={active} width={width} height={height} fullPage={fullPage} viewport={viewport} onExitPreview={onExitPreview} onBackToWorkspace={onBackToWorkspace} />;
}
