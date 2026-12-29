import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import {
  MotionConfig, motion, useInView, useMotionValue, useReducedMotion, useSpring, useTransform,
} from 'framer-motion';
import { ArrowRight, CirclePlay, type LucideIcon } from 'lucide-react';
import { ease, viewport } from './commerceMotion';

const tiltSpring = { stiffness: 120, damping: 18, mass: 0.5 };
const reveal = {
  hidden: { opacity: 0, y: 16 },
  shown: { opacity: 1, y: 0, transition: { duration: 0.5, ease } },
};
const lift = {
  hidden: { opacity: 0, y: 26, rotateX: 8, scale: 0.96 },
  shown: { opacity: 1, y: 0, rotateX: 0, scale: 1, transition: { duration: 0.7, ease } },
};
const stagger = { shown: { transition: { staggerChildren: 0.05 } } };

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
  const stage = useRef<HTMLDivElement>(null);
  const visible = useInView(stage);
  const reduced = useReducedMotion();
  const [desktop, setDesktop] = useState(false);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotateX = useTransform(useSpring(y, tiltSpring), [-1, 1], [4, -4]);
  const rotateY = useTransform(useSpring(x, tiltSpring), [-1, 1], [-5, 5]);
  const depth = desktop && !reduced;

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine) and (not (any-pointer: coarse))');
    const update = () => setDesktop(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  function center() {
    x.set(0);
    y.set(0);
  }

  function track(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'touch') return;
    const bounds = event.currentTarget.getBoundingClientRect();
    x.set(2 * (event.clientX - bounds.left) / bounds.width - 1);
    y.set(2 * (event.clientY - bounds.top) / bounds.height - 1);
  }

  return (
    <MotionConfig reducedMotion="user">
      <motion.section id={id} aria-labelledby={id + '-title'} className="olp-band olp-ai"
        initial="hidden" whileInView="shown" viewport={viewport} variants={stagger}>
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
          <motion.div className="ai-stage" ref={stage} variants={depth ? lift : reveal}
            onPointerMove={depth ? track : undefined} onPointerLeave={center} onPointerCancel={center}>
            <motion.div className="ai-scene" data-depth={depth} style={depth ? { rotateX, rotateY } : undefined}>
              <div className="ai-light ai-layer" aria-hidden />
              {children(visible && !reduced)}
            </motion.div>
          </motion.div>
        </div>
      </motion.section>
    </MotionConfig>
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
      {[2.5, 1.55, 0.76].map((width, i) => (
        <motion.path key={width} d={d} vectorEffect="non-scaling-stroke"
          stroke={['#a855f74d', '#9333ea', '#fff'][i]} strokeWidth={size * width}
          initial={{ pathLength: 0.001, pathOffset: 0, opacity: 0 }}
          animate={{ pathOffset: 1, opacity: [0, 1, 1, 0] }}
          transition={{ delay, duration, ease: 'easeInOut', times: [0, 0.12, 0.88, 1],
            repeat: cycle ? Infinity : 0, repeatDelay: cycle ? cycle - duration : 0 }} />
      ))}
    </g>
  );
}
