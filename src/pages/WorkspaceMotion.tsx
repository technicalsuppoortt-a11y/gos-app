import { useLayoutEffect } from 'react';
import { motion, useAnimate, useReducedMotion } from 'framer-motion';

const transition = { duration: 0.18, ease: 'easeOut' } as const;

export function useWorkspaceMotion() {
  const reduced = useReducedMotion();
  return {
    reveal: reduced ? {} : {
      initial: { opacity: 0, y: 7 },
      animate: { opacity: 1, y: 0 },
      transition,
    },
    card: reduced ? {} : {
      whileHover: { y: -3 },
      whileTap: { scale: 0.992 },
      transition,
    },
    modal: reduced ? {} : {
      initial: { opacity: 0, scale: 0.97, y: 6 },
      animate: { opacity: 1, scale: 1, y: 0 },
      transition,
    },
  };
}

export function useActiveLine(group: string) {
  const reduced = useReducedMotion();
  return <motion.span aria-hidden className="aw-active-line"
    layoutId={reduced ? undefined : group} transition={reduced ? { duration: 0 } : transition} />;
}

// Keep the canvas and inspector mounted so switching panes preserves focus targets,
// scrolling, uncommitted text and drag state. Only animate the pane being revealed.
export function usePaneReveal(pane: string, rtl: boolean) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const reduced = useReducedMotion();
  useLayoutEffect(() => {
    const grid = scope.current;
    if (reduced || !grid || pane === 'canvas') return;
    const start = pane === 'blocks' || pane === 'fields';
    const panel = start ? grid.firstElementChild : grid.lastElementChild;
    if (!(panel instanceof HTMLElement) || grid.querySelector('main')?.getClientRects().length) return;
    const controls = animate(panel, { opacity: [0.6, 1], x: [start === rtl ? 12 : -12, 0] }, transition);
    return () => { controls.complete(); };
  }, [animate, pane, reduced, rtl, scope]);
  return scope;
}
