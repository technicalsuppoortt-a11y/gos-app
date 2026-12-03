import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { LiveBrandConfiguration } from "./liveBrand";
import {
  previewConfigHash,
  previewSnapshotVersion,
  readPreviewSnapshot,
  savePreviewSnapshot,
  subscribePreviewSnapshots,
} from "./previewSnapshot";
import { GosPreviewSkeleton } from "./GosPreviewSkeleton";
import "./gosLive.css";

// gos-app's Demo Account mode starts when the frame's window name is this value
// (gos-app src/demo/mode.ts). It runs the real gos pages on sample data and
// never reads or writes a real gos account.
const GOS_DEMO_WINDOW = "gos-demo-account";
const DESKTOP_WIDTH = 1440;
const DESKTOP_HEIGHT = 900;
// Readiness is checked strictly first, then progressively relaxed, so a missing
// optional stylesheet or a theme-attribute race can never leave the preview stuck.
const STRICT_READY_MS = 4000;
const FORCE_READY_MS = 9000;
const SLOW_NOTICE_MS = 20000;

type Readiness = "strict" | "relaxed" | "force";

function hasPageStructure(doc: Document, path: string) {
  if (path === "/") return Boolean(doc.querySelector(".lp-header") && doc.querySelector(".lp-hero"));
  return Boolean(
    doc.querySelector(".layout-dashboard-shell") &&
      doc.querySelector(".layout-header") &&
      doc.querySelector(".gos-home-dashboard"),
  );
}

function hasRenderedApp(doc: Document) {
  const first = doc.getElementById("root")?.firstElementChild;
  return Boolean(first && first.id !== "app-preloader");
}

function isPageStyledAndReady(
  target: Window,
  doc: Document,
  path: string,
  expectedMode: "light" | "dark",
  readiness: Readiness,
  allowInteractiveTheme = false,
): boolean {
  // An iframe can briefly expose an empty document while navigating.
  const root = doc.documentElement;
  if (!root || !doc.body) return false;
  if (readiness === "force") return hasPageStructure(doc, path) || hasRenderedApp(doc);
  const currentTheme = root.dataset.theme;
  if (readiness === "strict") {
    if (currentTheme !== expectedMode && !(allowInteractiveTheme && (currentTheme === "light" || currentTheme === "dark"))) {
      return false;
    }
    if (doc.querySelector(".workspace-loading")) return false;
    const links = doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]');
    for (const link of Array.from(links)) {
      if (link.href && link.href.startsWith(window.location.origin) && !link.sheet) return false;
    }
  } else if (currentTheme !== "light" && currentTheme !== "dark") {
    return false;
  }
  if (!hasPageStructure(doc, path)) return false;
  if (readiness !== "strict") return true;
  if (path === "/") {
    const header = doc.querySelector(".lp-header");
    return Boolean(header) && target.getComputedStyle(header!).position === "sticky";
  }
  const shell = doc.querySelector(".layout-dashboard-shell")!;
  const header = doc.querySelector(".layout-header")!;
  return target.getComputedStyle(shell).display === "flex" && target.getComputedStyle(header).display === "flex";
}

/** A snapshot is only worth keeping when the real, styled page is on screen. */
function canCaptureSnapshot(doc: Document, path: string) {
  const theme = doc.documentElement?.dataset.theme;
  return (theme === "light" || theme === "dark") && !doc.querySelector(".workspace-loading") && hasPageStructure(doc, path);
}

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

/**
 * A live view of a real gos-app page (served from this same site), with the
 * brand being designed applied on top. Changes to gos pages show up here as
 * soon as gos-app is deployed. Nothing in Launch Brand is copied from gos.
 */
export function GosLiveFrame({
  path,
  title,
  configuration,
  active = true,
  width,
  height,
  fullPage,
  viewport,
  fit = "contain",
  onExitPreview,
  onBackToWorkspace,
  onReady,
}: {
  path: string;
  title: string;
  configuration: LiveBrandConfiguration;
  active?: boolean | undefined;
  width?: number | undefined;
  height?: number | undefined;
  fullPage?: boolean | undefined;
  viewport?: { width: number; height: number } | undefined;
  fit?: "contain" | "width" | undefined;
  onExitPreview?: (() => void) | undefined;
  onBackToWorkspace?: (() => void) | undefined;
  onReady?: (() => void) | undefined;
}) {
  const frame = useRef<HTMLIFrameElement & { __launchBrandConfig?: LiveBrandConfiguration }>(null);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: width ?? 0, height: height ?? 0 });
  const [status, setStatus] = useState<"loading" | "slow" | "error" | "ready">("loading");
  const readyRef = useRef(false);
  const pendingSyncRef = useRef(false);
  const snapshotSavedConfigRef = useRef("");
  const restartReadinessRef = useRef<() => void>(() => {});
  const [attempt, setAttempt] = useState(0);
  const latestConfigRef = useRef(configuration);
  latestConfigRef.current = configuration;
  // Hash once per configuration (the logo can be a large data URL), never per render.
  const configHash = useMemo(() => previewConfigHash(JSON.stringify(configuration)), [configuration]);
  const configHashRef = useRef(configHash);
  configHashRef.current = configHash;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const back = onBackToWorkspace ?? onExitPreview;
  const separator = path.includes("?") ? "&" : "?";
  const source = `${path}${separator}launch-brand-preview=1${back ? "&launch-brand-back=1" : ""}`;

  // Expose configuration synchronously on the frame element so Demo Account's
  // very first render already has the chosen colors, logo, language, and mode.
  if (frame.current) frame.current.__launchBrandConfig = configuration;

  const sendBrand = useCallback((target: Window | null | undefined) => {
    const nextConfig = latestConfigRef.current;
    if (frame.current) frame.current.__launchBrandConfig = nextConfig;
    try {
      target?.postMessage({ type: "launch-brand:brand", configuration: nextConfig }, window.location.origin);
    } catch { /* The frame is navigating; the ready handshake re-sends the brand. */ }
  }, []);

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => {
      const next = { width: width ?? element.clientWidth, height: height ?? element.clientHeight };
      setSize(previous => previous.width === next.width && previous.height === next.height ? previous : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [width, height]);

  const scale = viewport && size.width && size.height
    ? fit === "width"
      ? size.width / viewport.width
      : Math.min(1, size.width / viewport.width, size.height / viewport.height)
    : fullPage || !size.width ? 1 : Math.min(1, size.width / DESKTOP_WIDTH);
  const frameWidth = viewport?.width ?? (scale === 1 ? "100%" : DESKTOP_WIDTH);
  const frameHeight = viewport && fit === "width" && size.height
    ? size.height / scale
    : viewport?.height ?? (scale === 1 ? "100%" : Math.max(size.height / scale, DESKTOP_HEIGHT * 0.6));
  const layoutWidth = Math.round(typeof frameWidth === "number" ? frameWidth : size.width);
  const layoutHeight = Math.round(typeof frameHeight === "number" ? frameHeight : size.height);
  const isAr = configuration.brand.language === "ar";
  const mode = configuration.brand.mode;

  useSyncExternalStore(subscribePreviewSnapshots, previewSnapshotVersion);
  const snapshot = status !== "ready" && layoutWidth && layoutHeight
    ? readPreviewSnapshot(path, layoutWidth, layoutHeight, configHash)
    : null;

  useLayoutEffect(() => {
    readyRef.current = false;
    setStatus("loading");
    const timeout = window.setTimeout(() => {
      setStatus(current => current === "loading" ? "slow" : current);
    }, SLOW_NOTICE_MS);
    return () => window.clearTimeout(timeout);
  }, [source, attempt]);

  const capture = useRef({ path, layoutWidth, layoutHeight });
  capture.current = { path, layoutWidth, layoutHeight };

  // 1. Frame readiness & postMessage handshake (runs only when source/attempt/path changes).
  useLayoutEffect(() => {
    const target = frame.current?.contentWindow;
    if (!target) return;
    let timer = 0;
    let saveTimer = 0;
    let idleId: number | null = null;
    let disposed = false;
    let startedAt = performance.now();
    const { requestIdleCallback: idle, cancelIdleCallback: cancelIdle } = window as IdleWindow;

    const painted = (callback: () => void) => {
      let done = false;
      const run = () => { if (!done && !disposed) { done = true; callback(); } };
      try { target.requestAnimationFrame(() => target.requestAnimationFrame(run)); } catch { /* ignored */ }
      window.setTimeout(run, 120);
    };
    const readiness = (): Readiness => {
      const elapsed = performance.now() - startedAt;
      return elapsed < STRICT_READY_MS ? "strict" : elapsed < FORCE_READY_MS ? "relaxed" : "force";
    };
    const schedule = (ms: number) => {
      window.clearTimeout(timer);
      if (!disposed) timer = window.setTimeout(waitForContent, ms);
    };
    const scheduleSnapshot = () => {
      window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => {
        if (disposed) return;
        const runCapture = () => {
          if (disposed) return;
          let doc: Document;
          try { doc = target.document; } catch { return; }
          const current = capture.current;
          const key = `${current.path}|${current.layoutWidth}x${current.layoutHeight}|${configHashRef.current}`;
          if (snapshotSavedConfigRef.current === key || !canCaptureSnapshot(doc, path)) return;
          snapshotSavedConfigRef.current = key;
          savePreviewSnapshot(current.path, current.layoutWidth, current.layoutHeight, configHashRef.current, doc);
        };
        if (idle) idleId = idle(runCapture, { timeout: 4000 });
        else runCapture();
      }, 2500);
    };
    function waitForContent() {
      window.clearTimeout(timer);
      if (disposed || readyRef.current) return;
      let doc: Document;
      // Never stop polling on a transient navigation/opaque-document error.
      try { doc = target!.document; } catch { schedule(150); return; }
      let ready = false;
      try { ready = isPageStyledAndReady(target!, doc, path, latestConfigRef.current.brand.mode, readiness()); }
      catch { ready = false; }
      if (!ready) { schedule(60); return; }
      painted(() => {
        if (disposed || readyRef.current) return;
        readyRef.current = true;
        setStatus("ready");
        onReadyRef.current?.();
        scheduleSnapshot();
      });
    }
    restartReadinessRef.current = waitForContent;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== target || event.origin !== window.location.origin) return;
      if (event.data?.type === "launch-brand:ready") {
        // A second "ready" means the page inside the frame reloaded (for
        // example after a gos-app deploy); show the skeleton until it repaints.
        if (readyRef.current) {
          readyRef.current = false;
          setStatus("loading");
        }
        startedAt = performance.now();
        sendBrand(target);
        waitForContent();
      }
      if (event.data?.type === "launch-brand:back") back?.();
    };
    window.addEventListener("message", onMessage);
    sendBrand(target);
    waitForContent();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.clearTimeout(saveTimer);
      if (idleId !== null) cancelIdle?.(idleId);
      window.removeEventListener("message", onMessage);
      restartReadinessRef.current = () => {};
    };
  }, [back, sendBrand, source, attempt, path]);

  // 2. Live brand sync: coalesced to one postMessage per frame. Hidden (inactive)
  // previews defer their update until shown (this effect re-runs on `active`),
  // so only the visible gos page re-renders on each brand or mode change.
  useLayoutEffect(() => {
    const target = frame.current?.contentWindow;
    if (!target) return;
    if (!active && readyRef.current) {
      pendingSyncRef.current = true;
      return;
    }
    let disposed = false;
    let saveTimer = 0;
    let idleId: number | null = null;
    const { requestIdleCallback: idle, cancelIdleCallback: cancelIdle } = window as IdleWindow;
    const raf = requestAnimationFrame(() => {
      if (disposed) return;
      pendingSyncRef.current = false;
      sendBrand(frame.current?.contentWindow);
    });
    if (active && readyRef.current) {
      saveTimer = window.setTimeout(() => {
        if (disposed) return;
        const runCapture = () => {
          if (disposed) return;
          let doc: Document;
          try { doc = target.document; } catch { return; }
          const current = capture.current;
          const key = `${current.path}|${current.layoutWidth}x${current.layoutHeight}|${configHashRef.current}`;
          if (snapshotSavedConfigRef.current === key || !canCaptureSnapshot(doc, path)) return;
          snapshotSavedConfigRef.current = key;
          savePreviewSnapshot(current.path, current.layoutWidth, current.layoutHeight, configHashRef.current, doc);
        };
        if (idle) idleId = idle(runCapture, { timeout: 4000 });
        else runCapture();
      }, 5000);
    }
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(saveTimer);
      if (idleId !== null) cancelIdle?.(idleId);
    };
  }, [active, configuration, path, sendBrand]);

  const snapshotScale = snapshot && layoutWidth ? (layoutWidth / snapshot.width) * scale : scale;
  const snapshotHeight = snapshot && layoutWidth ? Math.round(layoutHeight * snapshot.width / layoutWidth) : 0;
  const showSnapshot = Boolean(snapshot?.html?.trim()) && status !== "ready";
  // The skeleton paints on the first frame and stays under any snapshot, so the
  // preview is never an empty white box while the live page starts.
  const showSkeleton = status !== "ready" && status !== "error";

  return (
    <div
      ref={box}
      className="gos-live-frame"
      data-status={status}
      style={{ position: "relative", overflow: "hidden", width: width ?? "100%", height: height ?? "100%" }}
    >
      <iframe
        key={`${source}:${attempt}`}
        ref={frame}
        className="gos-live-iframe"
        name={GOS_DEMO_WINDOW}
        title={title}
        src={source}
        onLoad={() => {
          sendBrand(frame.current?.contentWindow);
          restartReadinessRef.current();
        }}
        onError={() => setStatus("error")}
        style={{ border: 0, display: "block", width: frameWidth, height: frameHeight, transform: scale === 1 ? undefined : `scale(${scale})`, transformOrigin: isAr ? "top right" : "top left", position: scale === 1 ? undefined : "absolute", top: 0, [isAr ? "right" : "left"]: 0, opacity: status === "ready" ? 1 : 0 }}
      />
      {showSkeleton && <GosPreviewSkeleton variant={path === "/" ? "landing" : "dashboard"} mode={mode} rtl={isAr} />}
      {showSnapshot && snapshot && <iframe title={`${title} snapshot`} srcDoc={snapshot.html}
        sandbox="" aria-hidden="true" tabIndex={-1}
        style={{ border: 0, display: "block", width: snapshot.width, height: snapshotHeight, transform: `scale(${snapshotScale})`, transformOrigin: isAr ? "top right" : "top left", position: "absolute", top: 0, [isAr ? "right" : "left"]: 0, zIndex: 2, pointerEvents: "none" }} />}
      {(status === "error" || status === "slow") && <div className={`gos-live-loading gos-live-loading--action${status === "slow" ? " gos-live-loading--notice" : ""}`} role={status === "error" ? "alert" : "status"} aria-live="polite" dir={isAr ? "rtl" : "ltr"}>
        <span>{status === "slow" ? (isAr ? "المعاينة تستغرق وقتًا أطول من المتوقع." : "The preview is taking longer than expected.")
          : (isAr ? "تعذر تحميل المعاينة." : "The preview could not be loaded.")}</span>
        <span className="gos-live-loading-detail">{isAr ? "تعديلاتك ما زالت في المحرر. يمكنك إعادة تحميل المعاينة." : "Your edits are still in the editor. You can reload the preview."}</span>
        <button type="button" className="gos-live-retry" onClick={() => setAttempt(current => current + 1)}>{isAr ? "إعادة تحميل المعاينة" : "Reload preview"}</button>
      </div>}
    </div>
  );
}
