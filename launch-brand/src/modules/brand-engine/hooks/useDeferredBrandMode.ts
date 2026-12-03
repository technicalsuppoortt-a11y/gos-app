import { useCallback, useEffect, useRef, useState } from "react";
import { actions } from "@/modules/brand-engine/store/brandSlice";
import { useAppDispatch } from "@/modules/brand-engine/store/hooks";

type BrandMode = "light" | "dark";

/** Runs `callback` after the browser has painted the current frame. */
export function scheduleAfterPaint(callback: () => void): () => void {
  let timeout = 0;
  const frame = requestAnimationFrame(() => {
    timeout = window.setTimeout(callback, 0);
  });
  return () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(timeout);
  };
}

/**
 * Light/Dark brand mode with optimistic feedback: the pressed control and the
 * preview surface switch on the very next paint, then the (heavier) brand
 * state and live-preview sync run right after that paint instead of blocking it.
 */
export function useDeferredBrandMode(currentMode: BrandMode) {
  const dispatch = useAppDispatch();
  const [pendingMode, setPendingMode] = useState<BrandMode | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelRef.current?.(), []);
  const selectMode = useCallback((mode: BrandMode) => {
    cancelRef.current?.();
    setPendingMode(mode);
    cancelRef.current = scheduleAfterPaint(() => {
      cancelRef.current = null;
      dispatch(actions.setPageParameter({ pageId: "branding", key: "brandMode", value: mode }));
      setPendingMode(null);
    });
  }, [dispatch]);
  return [pendingMode ?? currentMode, selectMode] as const;
}
