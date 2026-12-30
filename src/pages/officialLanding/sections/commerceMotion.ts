import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';

export const ease = [0.22, 1, 0.36, 1] as const;
export const viewport = { once: true, amount: 'some' } as const;
export const spring = { type: 'spring', stiffness: 420, damping: 34 } as const;

export const DESKTOP_TILT_QUERY =
  '(min-width: 1024px) and (hover: hover) and (pointer: fine) and (not (any-pointer: coarse))';

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

export function useDesktopFinePointer(): boolean {
  const [desktop, setDesktop] = useState(
    () => typeof window !== 'undefined' && Boolean(window.matchMedia?.(DESKTOP_TILT_QUERY).matches),
  );
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const media = window.matchMedia(DESKTOP_TILT_QUERY);
    const sync = () => setDesktop(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  return desktop;
}

// All targets are layout boxes. Observe them once, without forcing layout on scroll
// or playing every skipped section when a visitor jumps directly to pricing.
export const revealMargin = '96px 0px';
export const revealTransition = { duration: 0.34, ease };
export const revealStagger = { transition: { staggerChildren: 0.025 } };

export function useGuaranteedReveal(ref: RefObject<Element | null>): boolean {
  const [revealed, setRevealed] = useState(
    () => prefersReducedMotion() || typeof IntersectionObserver === 'undefined',
  );

  useEffect(() => {
    const node = ref.current;
    if (revealed || !node) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        setRevealed(true);
      }
    }, { rootMargin: revealMargin });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, revealed]);

  return revealed;
}

/**
 * Throttled pointer-driven 3D tilt handler: caches bounding box on enter,
 * updates at most once per animation frame, and scopes `data-tilting="true"`
 * (used for `will-change: transform`) strictly while the pointer is active.
 */
export function useTiltPointer({
  enabled,
  targetRef,
  onMove,
  onReset,
}: {
  enabled: boolean;
  targetRef: RefObject<HTMLElement | null>;
  onMove: (nx: number, ny: number) => void;
  onReset: () => void;
}) {
  const boundsRef = useRef<DOMRect | null>(null);
  const rafRef = useRef(0);
  const pointRef = useRef<{ x: number; y: number } | null>(null);
  const onMoveRef = useRef(onMove);
  const onResetRef = useRef(onReset);
  useEffect(() => {
    onMoveRef.current = onMove;
    onResetRef.current = onReset;
  }, [onMove, onReset]);

  const stopTilting = useCallback(() => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    pointRef.current = null;
    boundsRef.current = null;
    targetRef.current?.removeAttribute('data-tilting');
    onResetRef.current();
  }, [targetRef]);

  useEffect(() => {
    if (!enabled) {
      stopTilting();
    }
  }, [enabled, stopTilting]);

  useEffect(() => {
    const target = targetRef.current;
    return () => {
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      target?.removeAttribute('data-tilting');
    };
  }, [targetRef]);

  const onPointerEnter = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (!enabled || event.pointerType === 'touch') return;
      boundsRef.current = event.currentTarget.getBoundingClientRect();
      targetRef.current?.setAttribute('data-tilting', 'true');
    },
    [enabled, targetRef],
  );

  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (!enabled || event.pointerType === 'touch') return;
      if (!boundsRef.current) {
        boundsRef.current = event.currentTarget.getBoundingClientRect();
        targetRef.current?.setAttribute('data-tilting', 'true');
      }
      pointRef.current = { x: event.clientX, y: event.clientY };
      if (rafRef.current) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = 0;
        const bounds = boundsRef.current;
        const point = pointRef.current;
        if (!bounds || !point || bounds.width === 0 || bounds.height === 0) return;
        const nx = (2 * (point.x - bounds.left)) / bounds.width - 1;
        const ny = (2 * (point.y - bounds.top)) / bounds.height - 1;
        onMoveRef.current(nx, ny);
      });
    },
    [enabled, targetRef],
  );

  const onPointerLeave = useCallback(() => {
    stopTilting();
  }, [stopTilting]);

  const onPointerCancel = useCallback(() => {
    stopTilting();
  }, [stopTilting]);

  return { onPointerEnter, onPointerMove, onPointerLeave, onPointerCancel };
}
