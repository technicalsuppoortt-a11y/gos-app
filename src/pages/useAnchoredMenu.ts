import { useLayoutEffect, useRef, useState } from 'react';

/** Measure the portal itself; never inherit a card's transform or overflow. */
export function useAnchoredMenu(open: boolean, close: () => void, busy = false) {
  const trigger = useRef<HTMLButtonElement>(null), popup = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const closeRef = useRef(close);
  useLayoutEffect(() => { closeRef.current = close; }, [close]);
  useLayoutEffect(() => {
    if (!open) return;
    let frame = 0;
    const measure = () => {
      const anchor = trigger.current?.getBoundingClientRect(), menu = popup.current;
      if (!anchor || !menu) return;
      const width = menu.offsetWidth, height = menu.offsetHeight, gap = 8, viewportWidth = document.documentElement.clientWidth;
      const rtl = getComputedStyle(trigger.current!).direction === 'rtl';
      const top = anchor.bottom + gap + height <= window.innerHeight - gap ? anchor.bottom + gap : anchor.top - height - gap;
      const next = { top: Math.round(Math.max(gap, Math.min(top, window.innerHeight - height - gap))), left: Math.round(Math.max(gap, Math.min(rtl ? anchor.left : anchor.right - width, viewportWidth - width - gap))) };
      setPosition(current => current?.top === next.top && current.left === next.left ? current : next);
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    measure(); schedule();
    popup.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
    const observer = new ResizeObserver(schedule); if (popup.current) observer.observe(popup.current);
    const outside = (event: PointerEvent) => {
      if (!busy && !popup.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) closeRef.current();
    };
    const keyboard = (event: KeyboardEvent) => {
      if (!popup.current?.contains(document.activeElement) && document.activeElement !== trigger.current) return;
      if (event.key === 'Escape' && !busy) { event.preventDefault(); event.stopPropagation(); closeRef.current(); trigger.current?.focus({ preventScroll: true }); }
      if (event.key === 'Tab' && !busy) closeRef.current();
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        const buttons = Array.from(popup.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || []);
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length;
        buttons[next]?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', keyboard);
    window.addEventListener('resize', schedule); window.addEventListener('scroll', schedule, true);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', keyboard); window.removeEventListener('resize', schedule); window.removeEventListener('scroll', schedule, true); };
  }, [open, busy]);
  return { trigger, popup, style: { position: 'fixed' as const, top: position?.top ?? 0, left: position?.left ?? 0, visibility: position ? 'visible' as const : 'hidden' as const, zIndex: 11000 } };
}
