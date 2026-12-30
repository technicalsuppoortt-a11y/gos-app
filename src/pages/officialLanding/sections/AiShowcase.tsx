import { useCallback, useRef, type ReactNode } from 'react';
import {
  motion, useInView, useMotionValue, useReducedMotion, useSpring, useTransform,
} from 'framer-motion';
import { ArrowRight, CirclePlay, type LucideIcon } from 'lucide-react';
import { ease, revealStagger, revealTransition, useDesktopFinePointer, useGuaranteedReveal, useTiltPointer } from './commerceMotion';

const tiltSpring = { stiffness: 120, damping: 18, mass: 0.5 };
const reveal = {
  hidden: { opacity: 0, y: 16 },
  shown: { opacity: 1, y: 0, transition: revealTransition },
};
const lift = {
  hidden: { opacity: 0, y: 26, rotateX: 8, scale: 0.96 },
  shown: { opacity: 1, y: 0, rotateX: 0, scale: 1, transition: { duration: 0.42, ease } },
};
const stagger = { shown: revealStagger };

type Props = {
  id: 'ai-agents' | 'ai-manager';
  copy: { badge: string; titleA: string; titleHighlight: string; subtitle: string; primaryCta: string };
  benefits: { title: string; text: string }[];
  icons: LucideIcon[];
  badgeIcon: LucideIcon;
  onStartNow: () => void;
  demo?: { label: string; onClick: () => void };
  children: (playing: boolean) => ReactNode;
};

export function AiShowcase({ id, copy, benefits, icons, badgeIcon: Badge, onStartNow, demo, children }: Props) {
  const sectionRef = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const revealed = useGuaranteedReveal(sectionRef);
  const visible = useInView(stage);
  const reduced = useReducedMotion();
  const desktop = useDesktopFinePointer();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotateX = useTransform(useSpring(y, tiltSpring), [-1, 1], [4, -4]);
  const rotateY = useTransform(useSpring(x, tiltSpring), [-1, 1], [-5, 5]);
  const depth = desktop && !reduced;

  const center = useCallback(() => {
    x.set(0);
    y.set(0);
  }, [x, y]);

  const handleMove = useCallback((nx: number, ny: number) => {
    x.set(nx);
    y.set(ny);
  }, [x, y]);

  const pointerHandlers = useTiltPointer({
    enabled: depth && visible,
    targetRef: sceneRef,
    onMove: handleMove,
    onReset: center,
  });

  return (
    <motion.section ref={sectionRef} id={id} aria-labelledby={id + '-title'} className="olp-band olp-ai"
      initial="hidden" animate={revealed ? 'shown' : 'hidden'} variants={stagger}>
      <div className="lp-container ai-layout">
        <motion.div className="ai-copy" variants={stagger}>
          <motion.span className="olp-eyebrow" variants={reveal}>
            <Badge size={16} aria-hidden />{copy.badge}
          </motion.span>
          <motion.h2 id={id + '-title'} className="olp-h2" variants={reveal}>
            {copy.titleA}<span>{copy.titleHighlight}</span>
          </motion.h2>
          <motion.p className="olp-lead" variants={reveal}>{copy.subtitle}</motion.p>
          {benefits.map((item, i) => {
            const Icon = icons[i];
            return (
              <motion.div className="ai-benefit" key={i} variants={reveal}>
                <span><Icon size={23} strokeWidth={2.3} aria-hidden /></span>
                <div><b>{item.title}</b><p>{item.text}</p></div>
              </motion.div>
            );
          })}
          <motion.div className="olp-dual-ctas" variants={reveal}>
            <button type="button" className="olp-btn-primary" onClick={onStartNow}>
              {copy.primaryCta}<ArrowRight size={18} className="olp-flip" aria-hidden />
            </button>
            {demo && <button type="button" className="olp-btn-secondary" onClick={demo.onClick}>
              <CirclePlay size={20} aria-hidden />{demo.label}
            </button>}
          </motion.div>
        </motion.div>
        <motion.div className="ai-stage" ref={stage} variants={depth ? lift : reveal} {...pointerHandlers}>
          <motion.div ref={sceneRef} className="ai-scene" data-depth={depth} style={depth ? { rotateX, rotateY } : undefined}>
            <div className="ai-light ai-layer" aria-hidden />
            {children(visible && !reduced)}
          </motion.div>
        </motion.div>
      </div>
    </motion.section>
  );
}

export function PulseDot({ playing }: { playing: boolean }) {
  return <motion.i aria-hidden className="ai-dot"
    animate={playing ? { opacity: [1, 0.52, 1], scale: [1, 0.85, 1] } : { opacity: 1, scale: 1 }}
    transition={{ duration: 1.75, repeat: playing ? Infinity : 0 }} />;
}

// A short round-capped stroke travels on the exact same curve as its track.
export function LightPacket({ d, delay, duration, cycle, size = 5 }: {
  d: string; delay: number; duration: number; cycle?: number; size?: number;
}) {
  return (
    <g fill="none" strokeLinecap="round">
      {[2.2, 0.85].map((width, i) => (
        <motion.path key={width} d={d} vectorEffect="non-scaling-stroke"
          stroke={['#a855f759', '#fff'][i]} strokeWidth={size * width}
          initial={{ pathLength: 0.001, pathOffset: 0, opacity: 0 }}
          animate={{ pathOffset: 1, opacity: [0, 1, 1, 0] }}
          transition={{ delay, duration, ease: 'easeInOut', times: [0, 0.12, 0.88, 1],
            repeat: cycle ? Infinity : 0, repeatDelay: cycle ? cycle - duration : 0 }} />
      ))}
    </g>
  );
}
