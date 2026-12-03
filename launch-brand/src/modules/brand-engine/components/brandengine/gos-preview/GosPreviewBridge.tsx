import { useLiveBrandConfiguration } from "../gos-live/liveBrand";
import { GosLiveFrame } from "../gos-live/GosLiveFrame";

/**
 * The only adapter to Brand Engine. Reads identity; never changes the draft.
 * gos-app: shows gos-app's real user dashboard live (Demo Account data) with
 * this brand applied, instead of the frozen dashboard snapshots used on Joe Academy.
 */
export function GosPreviewBridge({
  active = true,
  width,
  height,
  fullPage,
  viewport,
  fit,
  onExitPreview,
  onBackToWorkspace,
  onReady,
  language,
}: {
  active?: boolean | undefined;
  width?: number | undefined;
  height?: number | undefined;
  fullPage?: boolean | undefined;
  viewport?: { width: number; height: number } | undefined;
  fit?: "contain" | "width" | undefined;
  onExitPreview?: (() => void) | undefined;
  onBackToWorkspace?: (() => void) | undefined;
  onReady?: (() => void) | undefined;
  autoRotate?: boolean;
  language?: "ar" | "en";
}) {
  const configuration = useLiveBrandConfiguration(language);
  return (
    <GosLiveFrame
      path="/dashboard"
      title="Dashboard"
      configuration={configuration}
      active={active}
      width={width}
      height={height}
      fullPage={fullPage}
      viewport={viewport}
      fit={fit}
      onExitPreview={onExitPreview}
      onBackToWorkspace={onBackToWorkspace}
      onReady={onReady}
    />
  );
}
