import { useEffect, useMemo, useRef, useState } from 'react';

type Coordinate = { x: number; y: number };

/** Animate from the currently displayed geometry, including interrupted range changes. */
export function useOverviewChartMotion(target: Coordinate[], baseline: number) {
  const signature = JSON.stringify(target.map(({ x, y }) => ({ x, y })));
  const destination = useMemo<Coordinate[]>(() => JSON.parse(signature), [signature]);
  const [displayed, setDisplayed] = useState<Coordinate[]>(() =>
    destination.map(point => ({ x: point.x, y: baseline })),
  );
  const current = useRef(displayed);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    const finish = () => {
      cancelAnimationFrame(frame);
      current.current = destination;
      setDisplayed(destination);
    };
    if (preference.matches || !destination.length) {
      finish();
      return;
    }
    // Resample the previous curve so changes between 6/7/8 date buckets can morph.
    const previous = current.current;
    const from = destination.map((point, index) => {
      if (!previous.length) return { x: point.x, y: baseline };
      const position = destination.length > 1 ? index * (previous.length - 1) / (destination.length - 1) : 0;
      const left = Math.floor(position);
      const right = Math.min(previous.length - 1, left + 1);
      const weight = position - left;
      return {
        x: previous[left].x + (previous[right].x - previous[left].x) * weight,
        y: previous[left].y + (previous[right].y - previous[left].y) * weight,
      };
    });
    const start = performance.now();
    const tick = (time: number) => {
      const progress = Math.min(1, (time - start) / 320);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = destination.map((point, index) => ({
        x: from[index].x + (point.x - from[index].x) * eased,
        y: from[index].y + (point.y - from[index].y) * eased,
      }));
      current.current = next;
      setDisplayed(next);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const onPreference = () => { if (preference.matches) finish(); };
    preference.addEventListener('change', onPreference);
    return () => {
      cancelAnimationFrame(frame);
      preference.removeEventListener('change', onPreference);
    };
  }, [destination, baseline]);

  // Keep the new point metadata and geometry aligned before the first animation frame.
  return target.map((point, index) => displayed.length === target.length ? displayed[index] :
    { x: point.x, y: displayed[Math.min(index, displayed.length - 1)]?.y ?? baseline });
}
