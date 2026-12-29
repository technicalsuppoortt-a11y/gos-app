import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import { motion, MotionConfig } from 'framer-motion';
import { ConsolidatedHorizontalBars } from '../../landing/white-label/WhiteLabelJourney';
import type { OfficialLandingCopy } from '../locales';
import { spring } from './commerceMotion';

export function OfficialArchitecture({ copy, labels }: {
  copy: ComponentProps<typeof ConsolidatedHorizontalBars>['copy'];
  labels: OfficialLandingCopy['architectureTabs'];
}) {
  const root = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<HTMLElement | null>(null);
  const localized = useMemo(() => ({
    ...copy,
    s6: { ...copy.s6, badge: labels[0] },
    s3: { ...copy.s3, badge: labels[1] },
    s4: { ...copy.s4, badge: labels[2] },
    s5: { ...copy.s5, badge: labels[3] },
    s8: { ...copy.s8, badge: labels[4] },
  }), [copy, labels]);

  // The shared panel owns selection, including keyboard and previous/next navigation.
  // Mount only the official-page underline in its selected tab.
  useEffect(() => {
    const container = root.current;
    if (!container) return;
    const sync = () => setTab(container.querySelector('.lp-wl-tab[aria-selected="true"]'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(container, { subtree: true, attributeFilter: ['aria-selected'] });
    return () => observer.disconnect();
  }, [localized]);

  return (
    <MotionConfig reducedMotion="user">
      <div ref={root} className="olp-architecture">
        <ConsolidatedHorizontalBars copy={localized} />
        {tab && createPortal(
          <motion.span aria-hidden className="olp-tab-underline" layoutId="olp-architecture-line" transition={spring} />,
          tab, tab.id,
        )}
      </div>
    </MotionConfig>
  );
}
