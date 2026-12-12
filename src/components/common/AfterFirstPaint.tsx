import { useEffect, useState, type ReactNode } from 'react';

/** Keep auxiliary subscriptions out of the route's first paint. */
export function AfterFirstPaint({ children, defer = true }: { children: ReactNode; defer?: boolean }) {
  const [painted, setPainted] = useState(false);
  useEffect(() => {
    if (!defer || painted) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setPainted(true));
    });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, [defer, painted]);
  return !defer || painted ? children : null;
}
