import type { PointerEvent, ReactNode } from 'react';
import {
  ArrowRight, CirclePlay, Layers, ShoppingCart, type LucideIcon,
} from 'lucide-react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { ease, spring, viewport } from './commerceMotion';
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
  visible: { opacity: 1, y: 0, transition: { duration: 0.55, ease } },
};
const cascade = { visible: { transition: { staggerChildren: 0.045 } } };

export function Editorial({ copy, icons, section, onStartNow, onWatchDemo }: EditorialProps) {
  const Badge = section === 'funnels' ? Layers : ShoppingCart;
  return (
    <motion.div className="fb-copy" initial="hidden" whileInView="visible" viewport={viewport} variants={cascade}>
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
      <motion.div className="olp-dual-ctas" variants={{ ...rise, visible: { ...rise.visible, transition: { ...rise.visible.transition, delay: 0.24 } } }}>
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
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotateX = useTransform(useSpring(y, spring), [-0.5, 0.5], [2.5, -2.5]);
  const rotateY = useTransform(useSpring(x, spring), [-0.5, 0.5], [-2.5, 2.5]);
  function tilt(event: PointerEvent<HTMLDivElement>) {
    if (!running || event.pointerType !== 'mouse' ||
        !window.matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine)').matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    x.set((event.clientX - rect.left) / rect.width - 0.5);
    y.set((event.clientY - rect.top) / rect.height - 0.5);
  }
  function reset() {
    x.set(0);
    y.set(0);
  }
  return (
    <div className="fb-stage" onPointerMove={tilt} onPointerLeave={reset} onPointerCancel={reset}>
      <motion.div className={className} style={running ? { rotateX, rotateY } : {}}>
        {children}
      </motion.div>
    </div>
  );
}
