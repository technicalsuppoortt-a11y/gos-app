import { useCallback, useRef, type ReactNode } from 'react';
import {
  ArrowRight, CirclePlay, Layers, ShoppingCart, type LucideIcon,
} from 'lucide-react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { revealStagger, revealTransition, spring, useDesktopFinePointer, useGuaranteedReveal, useTiltPointer } from './commerceMotion';
import type { OfficialLandingCopy } from '../locales';

type EditorialProps = {
  copy: OfficialLandingCopy['funnels' | 'payments'];
  icons: LucideIcon[];
  onStartNow: () => void;
  onWatchDemo: () => void;
  section: 'funnels' | 'payments';
};

const rise = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: revealTransition },
};
const cascade = { visible: revealStagger };

export function Editorial({ copy, icons, section, onStartNow, onWatchDemo }: EditorialProps) {
  const Badge = section === 'funnels' ? Layers : ShoppingCart;
  const copyRef = useRef<HTMLDivElement>(null);
  const revealed = useGuaranteedReveal(copyRef);
  return (
    <motion.div ref={copyRef} className="fb-copy" initial="hidden" animate={revealed ? 'visible' : 'hidden'} variants={cascade}>
      <motion.span variants={rise} className="olp-eyebrow">
        <Badge size={17} aria-hidden />{copy.badge}
      </motion.span>
      <motion.h2 variants={rise} id={`olp-${section}-title`} className="olp-h2">
        {copy.titleA}<span>{copy.titleHighlight}</span>
      </motion.h2>
      <motion.p variants={rise} className="olp-lead">{copy.subtitle}</motion.p>
      <motion.div className="fb-features" variants={cascade}>
        {copy.features.map((feature, i) => {
          const Icon = icons[i] ?? Layers;
          return (
            <motion.div key={i} variants={rise}>
              <Icon size={24} strokeWidth={1.9} aria-hidden />
              <div><b>{feature.title}</b><p>{feature.text}</p></div>
            </motion.div>
          );
        })}
      </motion.div>
      <motion.div className="olp-dual-ctas" variants={rise}>
        <button type="button" className="olp-btn-primary" onClick={onStartNow}>
          {copy.primaryCta}<ArrowRight size={17} className="fb-arrow" aria-hidden />
        </button>
        <button type="button" className="olp-btn-secondary" onClick={onWatchDemo}>
          <CirclePlay size={19} aria-hidden />{copy.secondaryCta}
        </button>
      </motion.div>
    </motion.div>
  );
}

export function TiltScene({ children, running, className }: {
  children: ReactNode; running: boolean; className: string;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const desktop = useDesktopFinePointer();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotateX = useTransform(useSpring(y, spring), [-0.5, 0.5], [2.5, -2.5]);
  const rotateY = useTransform(useSpring(x, spring), [-0.5, 0.5], [-2.5, 2.5]);
  const handleMove = useCallback((nx: number, ny: number) => {
    x.set(nx * 0.5);
    y.set(ny * 0.5);
  }, [x, y]);
  const reset = useCallback(() => {
    x.set(0);
    y.set(0);
  }, [x, y]);
  const pointerHandlers = useTiltPointer({
    enabled: running && desktop,
    targetRef: stageRef,
    onMove: handleMove,
    onReset: reset,
  });
  return (
    <div ref={stageRef} className="fb-stage" {...pointerHandlers}>
      <motion.div className={className} style={running && desktop ? { rotateX, rotateY } : undefined}>
        {children}
      </motion.div>
    </div>
  );
}
