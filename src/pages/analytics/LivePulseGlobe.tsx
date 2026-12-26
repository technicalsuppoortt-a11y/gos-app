import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Globe2, Pause, Play, RotateCcw } from 'lucide-react';
import {
  getContinentSphereDots,
  latLngToUnitVec,
  type SphereDot,
} from './liveGlobeGeo';
import {
  formatLocationBadge,
  type LivePulseCopyKey,
  type LivePulseLocale,
} from './livePulseI18n';
import type { LiveGeoArc, LiveGeoNode } from './livePulseModel';

interface ProjectedNode {
  node: LiveGeoNode;
  sx: number;
  sy: number;
  z: number;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function projectPoint(
  pt: SphereDot,
  cosYaw: number,
  sinYaw: number,
  cosPitch: number,
  sinPitch: number
): { x: number; y: number; z: number } {
  const x1 = pt.x * cosYaw - pt.z * sinYaw;
  const z1 = pt.x * sinYaw + pt.z * cosYaw;
  const y1 = pt.y;

  const y2 = y1 * cosPitch - z1 * sinPitch;
  const z2 = y1 * sinPitch + z1 * cosPitch;
  return { x: x1, y: y2, z: z2 };
}

function slerpVec(a: SphereDot, b: SphereDot, t: number): SphereDot {
  const dot = Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z));
  const omega = Math.acos(dot);
  if (omega < 1e-4) return a;
  const sinOmega = Math.sin(omega);
  const w1 = Math.sin((1 - t) * omega) / sinOmega;
  const w2 = Math.sin(t * omega) / sinOmega;
  return {
    x: a.x * w1 + b.x * w2,
    y: a.y * w1 + b.y * w2,
    z: a.z * w1 + b.z * w2,
  };
}

export function LivePulseGlobe({
  nodes,
  arcs,
  focusedGeoKey,
  onSelectGeoKey,
  locale,
  dir,
  tr,
  formatMoney,
  formatCount,
}: {
  nodes: LiveGeoNode[];
  arcs: LiveGeoArc[];
  focusedGeoKey: string | null;
  onSelectGeoKey: (key: string | null) => void;
  locale: LivePulseLocale;
  dir: 'rtl' | 'ltr';
  tr: (key: LivePulseCopyKey) => string;
  formatMoney: (val: number) => string;
  formatCount: (val: number) => string;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );
  const [autoRotate, setAutoRotate] = useState<boolean>(true);
  const [hoveredNode, setHoveredNode] = useState<{
    node: LiveGeoNode;
    x: number;
    y: number;
  } | null>(null);

  // Default orientation centers MENA / Europe / Americas horizon cleanly, or primary active hub
  const initialAngles = useMemo(() => {
    if (nodes.length > 0) {
      return {
        yaw: (nodes[0].lng * Math.PI) / 180,
        pitch: Math.max(-0.55, Math.min(0.68, (nodes[0].lat * Math.PI) / 180)),
      };
    }
    return { yaw: 0.42, pitch: 0.38 };
  }, [nodes]);

  const rotationRef = useRef<{
    yaw: number;
    pitch: number;
    velYaw: number;
    velPitch: number;
    targetYaw: number | null;
    targetPitch: number | null;
    dragging: boolean;
    lastX: number;
    lastY: number;
  }>({
    yaw: initialAngles.yaw,
    pitch: initialAngles.pitch,
    velYaw: 0,
    velPitch: 0,
    targetYaw: null,
    targetPitch: null,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  const projectedNodesRef = useRef<ProjectedNode[]>([]);

  // Precompute unit sphere vectors for nodes and arcs
  const nodeVecs = useMemo(
    () =>
      nodes.map(node => ({
        node,
        vec: latLngToUnitVec(node.lat, node.lng),
      })),
    [nodes]
  );

  const arcSegments = useMemo(
    () =>
      arcs.map(arc => {
        const from = latLngToUnitVec(arc.fromLat, arc.fromLng);
        const to = latLngToUnitVec(arc.toLat, arc.toLng);
        const steps = 26;
        const pts: { vec: SphereDot; lift: number }[] = [];
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          pts.push({
            vec: slerpVec(from, to, t),
            lift: 1 + 0.095 * Math.sin(Math.PI * t),
          });
        }
        return { id: arc.id, pts };
      }),
    [arcs]
  );

  // Smoothly glide camera whenever focusedGeoKey changes externally (e.g. feed hover or region pill)
  useEffect(() => {
    if (!focusedGeoKey) {
      rotationRef.current.targetYaw = null;
      rotationRef.current.targetPitch = null;
      return;
    }
    const target = nodes.find(n => n.key === focusedGeoKey);
    if (target) {
      rotationRef.current.targetYaw = (target.lng * Math.PI) / 180;
      rotationRef.current.targetPitch = Math.max(
        -0.65,
        Math.min(0.75, (target.lat * Math.PI) / 180)
      );
    }
  }, [focusedGeoKey, nodes]);

  // Watch html.dark class changes for instant Light/Dark globe repainting
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const syncTheme = () => setIsDark(root.classList.contains('dark'));
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  // Watch prefers-reduced-motion media query
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Main 3D Canvas Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const continentDots = getContinentSphereDots();
    let width = 320;
    let height = 320;
    let dpr = 1;

    const updateSize = () => {
      const rect = stage.getBoundingClientRect();
      const side = Math.max(200, Math.min(rect.width || 320, rect.height || 320, 430));
      width = side;
      height = side;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(stage);

    let rafId = 0;
    let pausedByVisibility = document.hidden;

    const drawFrame = (nowMs: number) => {
      const rot = rotationRef.current;

      if (!rot.dragging) {
        if (rot.targetYaw !== null && rot.targetPitch !== null) {
          const dYaw = shortestAngleDiff(rot.yaw, rot.targetYaw);
          const dPitch = rot.targetPitch - rot.pitch;
          rot.yaw += dYaw * 0.085;
          rot.pitch += dPitch * 0.085;
          if (Math.abs(dYaw) < 0.003 && Math.abs(dPitch) < 0.003) {
            rot.yaw = rot.targetYaw;
            rot.pitch = rot.targetPitch;
          }
        } else {
          if (Math.abs(rot.velYaw) > 0.00005 || Math.abs(rot.velPitch) > 0.00005) {
            rot.yaw += rot.velYaw;
            rot.pitch = Math.max(-0.85, Math.min(0.85, rot.pitch + rot.velPitch));
            rot.velYaw *= 0.92;
            rot.velPitch *= 0.92;
          } else if (autoRotate && !reducedMotion) {
            rot.yaw -= 0.0028;
          }
        }
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;
      const radius = width * 0.415;

      const cosYaw = Math.cos(rot.yaw);
      const sinYaw = Math.sin(rot.yaw);
      const cosPitch = Math.cos(rot.pitch);
      const sinPitch = Math.sin(rot.pitch);

      // 1. Outer Atmospheric Halo
      const halo = ctx.createRadialGradient(cx, cy, radius * 0.82, cx, cy, radius * 1.2);
      if (isDark) {
        halo.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
        halo.addColorStop(0.5, 'rgba(79, 70, 229, 0.10)');
        halo.addColorStop(1, 'rgba(5, 9, 25, 0)');
      } else {
        halo.addColorStop(0, 'rgba(59, 130, 246, 0.18)');
        halo.addColorStop(0.55, 'rgba(124, 58, 237, 0.07)');
        halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
      }
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.2, 0, Math.PI * 2);
      ctx.fill();

      // 2. Sphere Ocean Body
      const ocean = ctx.createRadialGradient(
        cx - radius * 0.3,
        cy - radius * 0.32,
        radius * 0.08,
        cx,
        cy,
        radius
      );
      if (isDark) {
        ocean.addColorStop(0, '#162d6b');
        ocean.addColorStop(0.55, '#0b1638');
        ocean.addColorStop(1, '#050a1c');
      } else {
        ocean.addColorStop(0, '#f5f9ff');
        ocean.addColorStop(0.58, '#dbeafe');
        ocean.addColorStop(1, '#bfdbfe');
      }
      ctx.fillStyle = ocean;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();

      // 3. Subtle Graticule Parallels & Meridians
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();

      ctx.strokeStyle = isDark ? 'rgba(96, 165, 250, 0.085)' : 'rgba(59, 130, 246, 0.16)';
      ctx.lineWidth = 0.8;

      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        let started = false;
        for (let lng = -180; lng <= 180; lng += 8) {
          const p = projectPoint(
            latLngToUnitVec(lat, lng),
            cosYaw,
            sinYaw,
            cosPitch,
            sinPitch
          );
          if (p.z >= 0) {
            const sx = cx + radius * p.x;
            const sy = cy - radius * p.y;
            if (!started) {
              ctx.moveTo(sx, sy);
              started = true;
            } else {
              ctx.lineTo(sx, sy);
            }
          } else {
            started = false;
          }
        }
        ctx.stroke();
      }

      for (let lng = -150; lng <= 180; lng += 30) {
        ctx.beginPath();
        let started = false;
        for (let lat = -80; lat <= 80; lat += 8) {
          const p = projectPoint(
            latLngToUnitVec(lat, lng),
            cosYaw,
            sinYaw,
            cosPitch,
            sinPitch
          );
          if (p.z >= 0) {
            const sx = cx + radius * p.x;
            const sy = cy - radius * p.y;
            if (!started) {
              ctx.moveTo(sx, sy);
              started = true;
            } else {
              ctx.lineTo(sx, sy);
            }
          } else {
            started = false;
          }
        }
        ctx.stroke();
      }

      // 4. Continent Dot-Matrix
      const dotBaseRadius = Math.max(1.05, radius * 0.0092);
      for (let i = 0; i < continentDots.length; i++) {
        const p = projectPoint(continentDots[i], cosYaw, sinYaw, cosPitch, sinPitch);
        if (p.z < -0.25) continue;

        const sx = cx + radius * p.x;
        const sy = cy - radius * p.y;

        if (p.z < 0) {
          ctx.fillStyle = isDark ? 'rgba(96, 165, 250, 0.045)' : 'rgba(71, 85, 105, 0.05)';
          ctx.beginPath();
          ctx.arc(sx, sy, dotBaseRadius * 0.8, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const depthAlpha = 0.2 + 0.52 * p.z;
          ctx.fillStyle = isDark
            ? `rgba(125, 179, 255, ${depthAlpha.toFixed(3)})`
            : `rgba(51, 85, 142, ${depthAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sx, sy, dotBaseRadius * (0.85 + 0.3 * p.z), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // 5. 3D Great-Circle Glowing Arcs between Active Regions
      const pulsePhase = reducedMotion ? 0.5 : (nowMs * 0.00055) % 1;
      for (let aIdx = 0; aIdx < arcSegments.length; aIdx++) {
        const seg = arcSegments[aIdx];
        ctx.beginPath();
        let started = false;
        let cometPos: { x: number; y: number } | null = null;
        const targetIdx = Math.floor(((pulsePhase + aIdx * 0.23) % 1) * (seg.pts.length - 1));

        for (let i = 0; i < seg.pts.length; i++) {
          const item = seg.pts[i];
          const p = projectPoint(item.vec, cosYaw, sinYaw, cosPitch, sinPitch);
          if (p.z > -0.05) {
            const sx = cx + radius * p.x * item.lift;
            const sy = cy - radius * p.y * item.lift;
            if (!started) {
              ctx.moveTo(sx, sy);
              started = true;
            } else {
              ctx.lineTo(sx, sy);
            }
            if (i === targetIdx && p.z > 0.05) {
              cometPos = { x: sx, y: sy };
            }
          } else {
            started = false;
          }
        }
        ctx.strokeStyle = isDark ? 'rgba(251, 191, 36, 0.34)' : 'rgba(124, 58, 237, 0.34)';
        ctx.lineWidth = 1.35;
        ctx.stroke();

        if (cometPos && !reducedMotion) {
          ctx.fillStyle = isDark ? '#fef08a' : '#7c3aed';
          ctx.beginPath();
          ctx.arc(cometPos.x, cometPos.y, 2.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 6. Active Real Location Beacons
      const nextProjected: ProjectedNode[] = [];
      for (let idx = 0; idx < nodeVecs.length; idx++) {
        const { node, vec } = nodeVecs[idx];
        const p = projectPoint(vec, cosYaw, sinYaw, cosPitch, sinPitch);
        if (p.z < -0.04) continue;

        const sx = cx + radius * p.x;
        const sy = cy - radius * p.y;
        nextProjected.push({ node, sx, sy, z: p.z });

        const limbFade = Math.min(1, Math.max(0.18, (p.z + 0.04) * 3.4));
        const isFocused = focusedGeoKey === node.key;
        const glowRadius = (10 + node.intensity * 13 + (isFocused ? 5 : 0)) * (0.8 + 0.2 * p.z);

        // Warm golden halo matching video_1.mp4
        const beaconGlow = ctx.createRadialGradient(sx, sy, 1, sx, sy, glowRadius);
        if (isDark) {
          beaconGlow.addColorStop(0, `rgba(254, 240, 138, ${(0.88 * limbFade).toFixed(3)})`);
          beaconGlow.addColorStop(0.35, `rgba(251, 191, 36, ${(0.48 * limbFade).toFixed(3)})`);
          beaconGlow.addColorStop(1, 'rgba(245, 158, 11, 0)');
        } else {
          beaconGlow.addColorStop(0, `rgba(234, 88, 12, ${(0.72 * limbFade).toFixed(3)})`);
          beaconGlow.addColorStop(0.4, `rgba(245, 158, 11, ${(0.34 * limbFade).toFixed(3)})`);
          beaconGlow.addColorStop(1, 'rgba(245, 158, 11, 0)');
        }
        ctx.fillStyle = beaconGlow;
        ctx.beginPath();
        ctx.arc(sx, sy, glowRadius, 0, Math.PI * 2);
        ctx.fill();

        // Expanding pulse ripple on top 5 active hubs or focused hub
        if ((!reducedMotion && idx < 5) || isFocused) {
          const rippleT = reducedMotion ? 0.6 : ((nowMs * 0.0008 + idx * 0.29) % 1);
          const rippleR = 4 + rippleT * (14 + node.intensity * 8);
          const rippleAlpha = (1 - rippleT) * 0.65 * limbFade;
          ctx.strokeStyle = isDark
            ? `rgba(253, 224, 71, ${rippleAlpha.toFixed(3)})`
            : `rgba(217, 119, 6, ${rippleAlpha.toFixed(3)})`;
          ctx.lineWidth = isFocused ? 1.8 : 1.2;
          ctx.beginPath();
          ctx.arc(sx, sy, rippleR, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Crisp core point
        const coreR = 2.5 + node.intensity * 2.1 + (isFocused ? 1.1 : 0);
        ctx.fillStyle = isDark ? '#fef9c3' : '#d97706';
        ctx.beginPath();
        ctx.arc(sx, sy, coreR, 0, Math.PI * 2);
        ctx.fill();

        if (!isDark) {
          ctx.fillStyle = '#fffbeb';
          ctx.beginPath();
          ctx.arc(sx, sy, coreR * 0.48, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      projectedNodesRef.current = nextProjected;

      // 7. Outer Specular Rim Ring (signature glowing rim from video_1.mp4)
      ctx.strokeStyle = isDark ? 'rgba(96, 165, 250, 0.52)' : 'rgba(59, 130, 246, 0.36)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();

      if (!pausedByVisibility) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    const onVisibility = () => {
      pausedByVisibility = document.hidden;
      if (!pausedByVisibility) {
        window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(drawFrame);
      } else {
        window.cancelAnimationFrame(rafId);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.cancelAnimationFrame(rafId);
    };
  }, [arcSegments, autoRotate, focusedGeoKey, isDark, nodeVecs, reducedMotion]);

  // Pointer drag + node hover hit-testing
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rot = rotationRef.current;
    rot.dragging = true;
    rot.targetYaw = null;
    rot.targetPitch = null;
    rot.lastX = e.clientX;
    rot.lastY = e.clientY;
    rot.velYaw = 0;
    rot.velPitch = 0;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rot = rotationRef.current;
    const rect = e.currentTarget.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;

    if (rot.dragging) {
      const dx = e.clientX - rot.lastX;
      const dy = e.clientY - rot.lastY;
      rot.lastX = e.clientX;
      rot.lastY = e.clientY;
      const sensitivity = 0.0065;
      rot.yaw -= dx * sensitivity;
      rot.pitch = Math.max(-0.85, Math.min(0.85, rot.pitch + dy * sensitivity));
      rot.velYaw = -dx * sensitivity * 0.45;
      rot.velPitch = dy * sensitivity * 0.45;
      setHoveredNode(null);
      return;
    }

    // Hit test visible projected nodes
    let closest: ProjectedNode | null = null;
    let bestDist = 18;
    for (const item of projectedNodesRef.current) {
      const dist = Math.hypot(item.sx - localX, item.sy - localY);
      if (dist < bestDist) {
        bestDist = dist;
        closest = item;
      }
    }
    if (closest) {
      setHoveredNode({ node: closest.node, x: closest.sx, y: closest.sy });
    } else if (hoveredNode) {
      setHoveredNode(null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    rotationRef.current.dragging = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleResetView = () => {
    onSelectGeoKey(null);
    rotationRef.current.targetYaw = initialAngles.yaw;
    rotationRef.current.targetPitch = initialAngles.pitch;
  };

  const activeTooltipNode = useMemo(() => {
    if (hoveredNode) return hoveredNode;
    if (focusedGeoKey) {
      const found = nodes.find(n => n.key === focusedGeoKey);
      if (found) return { node: found, x: -1, y: -1 };
    }
    return null;
  }, [focusedGeoKey, hoveredNode, nodes]);

  return (
    <div className="lp-globe-shell">
      <div className="lp-globe-toolbar">
        <span className="lp-globe-hint">
          <Globe2 size={13} aria-hidden="true" />
          <span>{nodes.length > 0 ? tr('dragToRotateHint') : tr('awaitingGeoSignals')}</span>
        </span>
        <div className="lp-globe-controls">
          <button
            type="button"
            className="lp-globe-ctrl-btn"
            onClick={() => setAutoRotate(v => !v)}
            aria-label={autoRotate ? tr('pauseRotation') : tr('resumeRotation')}
            title={autoRotate ? tr('pauseRotation') : tr('resumeRotation')}
          >
            {autoRotate ? <Pause size={13} /> : <Play size={13} />}
          </button>
          <button
            type="button"
            className="lp-globe-ctrl-btn"
            onClick={handleResetView}
            aria-label={tr('resetGlobeView')}
            title={tr('resetGlobeView')}
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </div>

      <div className="lp-globe-stage" dir="ltr" ref={stageRef}>
        <canvas
          ref={canvasRef}
          className="lp-globe-canvas"
          role="img"
          aria-label={tr('globeAriaLabel')}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => {
            if (!rotationRef.current.dragging) setHoveredNode(null);
          }}
        />

        {activeTooltipNode && (
          <div
            className={`lp-globe-tooltip ${activeTooltipNode.x < 0 ? 'lp-globe-tooltip--pinned' : ''}`}
            dir={dir}
            style={
              activeTooltipNode.x >= 0
                ? {
                    left: `${activeTooltipNode.x}px`,
                    top: `${Math.max(12, activeTooltipNode.y - 12)}px`,
                  }
                : undefined
            }
          >
            <div className="lp-globe-tooltip-title">
              <span className="lp-globe-tooltip-dot" aria-hidden="true" />
              <bdi>
                {formatLocationBadge(
                  activeTooltipNode.node.city,
                  activeTooltipNode.node.countryCode,
                  '',
                  locale
                )}
              </bdi>
            </div>
            <div className="lp-globe-tooltip-metrics tabular-nums">
              {activeTooltipNode.node.revenue > 0 && (
                <strong>
                  <bdi>{formatMoney(activeTooltipNode.node.revenue)}</bdi>
                </strong>
              )}
              <span>
                <bdi>
                  {activeTooltipNode.node.ordersCount > 0
                    ? `${formatCount(activeTooltipNode.node.ordersCount)} ${tr('orders')}`
                    : `${formatCount(activeTooltipNode.node.eventsCount)} ${tr('eventsLabel')}`}
                </bdi>
              </span>
            </div>
          </div>
        )}
      </div>

      {nodes.length > 0 && (
        <div className="lp-region-pills" role="list" aria-label={tr('activeRegionsTitle')}>
          {nodes.slice(0, 5).map(node => {
            const isSelected = focusedGeoKey === node.key;
            return (
              <button
                key={node.key}
                type="button"
                role="listitem"
                className={`lp-region-pill ${isSelected ? 'is-active' : ''}`}
                onClick={() => onSelectGeoKey(isSelected ? null : node.key)}
              >
                <span className="lp-region-pill-dot" aria-hidden="true" />
                <span className="lp-region-pill-name">
                  <bdi>{formatLocationBadge(node.city, node.countryCode, '', locale)}</bdi>
                </span>
                <strong className="lp-region-pill-count tabular-nums">
                  {formatCount(node.ordersCount > 0 ? node.ordersCount : node.eventsCount)}
                </strong>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
