import { Fragment, useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  AnimatePresence, motion, MotionConfig, useInView, useMotionValue, useReducedMotion, useSpring, useTransform,
} from 'framer-motion';
import {
  ArrowRight, BarChart3, Bot, CalendarDays, CircleDollarSign, FileText, Filter, LayoutDashboard, Mail,
  Megaphone, MessageCircleMore, MessageSquare, MousePointer2, Settings, Share2, UserPlus, Users, Workflow, Zap,
  type LucideIcon,
} from 'lucide-react';
import { MetaInfinityMark, SocialIconTile } from '../components/BrandMarks';
import type { OfficialLandingCopy } from '../locales';
import roomPhoto from '../assets/meta-ad-room.jpg';
import prospectPhoto from '../../../assets/inbox/sarah.jpg';
import { ease, spring, viewport } from './commerceMotion';

type Copy = OfficialLandingCopy['marketing'];
type Module = Copy['features'][number]['module'];
const features = [Zap, Megaphone, MessageCircleMore, Mail, Workflow, CalendarDays, Users, Filter, BarChart3];
const pipeline = [Megaphone, UserPlus, Settings, CalendarDays, CircleDollarSign];
const steps = [UserPlus, MessageSquare, Mail, CalendarDays];
const sidebar: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard, agent: Megaphone, ads: Zap, automation: Workflow, email: Mail,
  minichat: MessageCircleMore, social: Share2, funnels: Filter, inbox: FileText, analytics: BarChart3,
};
const targets = {
  agent: 'laptop', ads: 'ads', minichat: 'chat', inbox: 'chat', email: 'flow',
  automation: 'flow', social: 'dock', funnels: 'laptop', analytics: 'laptop',
} as const;
const stagger = { show: { transition: { staggerChildren: 0.05 } } };
const reveal = {
  hidden: { opacity: 0, y: 15 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease } },
};
const tilt = { stiffness: 120, damping: 18 };
const lines = [
  'M0 111 C20 109 32 93 51 97 S87 87 104 90 S139 69 163 76 S199 55 219 61 S247 43 271 48 S310 30 328 33 S349 18 360 20',
  'M0 102 C17 103 25 82 47 88 S79 59 100 71 S131 48 149 56 S172 28 198 42 S229 20 256 29 S285 3 312 17 S341 9 360 6',
];

function useWave(playing: boolean, count: number, interval: number) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setStep(i => (i + 1) % count), interval);
    return () => window.clearInterval(timer);
  }, [playing, count, interval]);
  return step;
}

function Trend({ playing }: { playing: boolean }) {
  const reduced = useReducedMotion();
  return (
    <svg className="olp-mkt-trend" viewBox="0 0 366 120" preserveAspectRatio="none" aria-hidden>
      {lines.map((line, i) => {
        const color = i ? '#902cef' : '#6540e6';
        const id = 'olp-mkt-fill-' + i;
        return (
          <g key={id}>
            <defs>
              <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
                <stop stopColor={color} stopOpacity=".42" /><stop offset="1" stopColor={color} stopOpacity=".02" />
              </linearGradient>
            </defs>
            <motion.path d={line + ' L360 120 H0 Z'} fill={'url(#' + id + ')'}
              initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={viewport}
              transition={{ duration: 0.7, delay: reduced ? 0 : 0.5 }} />
            <motion.path d={line} fill="none" stroke={color} strokeWidth={i ? 2.6 : 1.4} strokeLinecap="round"
              initial={{ pathLength: reduced ? 1 : 0 }} whileInView={{ pathLength: 1 }} viewport={viewport}
              transition={{ duration: 1.3, ease, delay: i * 0.18 }} />
          </g>
        );
      })}
      <circle cx="360" cy="6" r="4" fill="#8732f2" stroke="white" />
      {playing && <motion.circle cx="360" cy="6" r="5" fill="#a855f7"
        animate={{ scale: [1, 2.6], opacity: [0.65, 0] }} transition={{ repeat: Infinity, duration: 1.8 }} />}
    </svg>
  );
}

function Chat({ copy, playing }: { copy: Copy; playing: boolean }) {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setTyping(t => !t), typing ? 1400 : 5500);
    return () => window.clearTimeout(timer);
  }, [playing, typing]);
  return (
    <>
      <b><MessageCircleMore size={19} aria-hidden />{copy.autoReplyTitle}</b>
      <span className="olp-chat-row">
        <img src={prospectPhoto} width={36} height={36} loading="lazy" alt="" />
        <span>{copy.autoReplyUser}</span>
      </span>
      <span className="olp-chat-row">
        <Bot size={22} aria-hidden />
        <span className="olp-chat-answer">
          <span aria-hidden>{copy.autoReplyBot}</span>
          <AnimatePresence mode="wait" initial={false}>
            {playing && typing
              ? <motion.span key="typing" className="olp-typing" exit={{ opacity: 0 }} aria-hidden>
                  {[0, 1, 2].map(i => <motion.i key={i} animate={{ y: [0, -4, 0], opacity: [0.45, 1, 0.45] }}
                    transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.15 }} />)}
                </motion.span>
              : <motion.span key="reply" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                  transition={spring} exit={{ opacity: 0 }}>{copy.autoReplyBot}</motion.span>}
          </AnimatePresence>
        </span>
      </span>
    </>
  );
}

function MarketingStage({ copy, rtl, active, pick }: {
  copy: Copy; rtl: boolean; active: Module | null; pick: (key: Module) => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const visible = useInView(stage);
  const reduced = useReducedMotion();
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine) and (not (any-pointer: coarse))');
    const sync = () => setDesktop(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  const depth = desktop && !reduced;
  const playing = visible && !reduced;
  const float = depth && visible;
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const base = rtl ? 9 : -9;
  const rotateX = useTransform(useSpring(my, tilt), [-1, 1], [7, -1]);
  const rotateY = useTransform(useSpring(mx, tilt), [-1, 1], [base - 4, base + 4]);
  function move(event: PointerEvent<HTMLDivElement>) {
    if (!depth || event.pointerType === 'touch') return;
    const bounds = event.currentTarget.getBoundingClientRect();
    mx.set(2 * (event.clientX - bounds.left) / bounds.width - 1);
    my.set(2 * (event.clientY - bounds.top) / bounds.height - 1);
  }
  function reset() { mx.set(0); my.set(0); }
  const flow = useWave(playing, steps.length, 1450);
  const target = active && targets[active];
  const sideActive = active ?? 'agent';
  const widget = (key: Module, duration: number, delay: number) => ({
    type: 'button' as const,
    'aria-pressed': target === targets[key],
    onMouseEnter: () => pick(key), onFocus: () => pick(key), onClick: () => pick(key),
    animate: { y: float ? [0, -5, 0] : 0 },
    transition: { duration: float ? duration : 0, delay: float ? delay : 0, repeat: float ? Infinity : 0, ease: 'easeInOut' as const },
  });
  const loop = { duration: 4.8, repeat: playing ? Infinity : 0, ease };

  return (
    <div ref={stage} className="olp-mkt-stage" onPointerMove={move} onPointerLeave={reset} onPointerCancel={reset}>
      <motion.div className="olp-mkt-tilt" data-depth={depth} style={{ rotateX: depth ? rotateX : 0, rotateY: depth ? rotateY : 0 }}
        variants={stagger} initial="hidden" whileInView="show" viewport={viewport}>
        <i className="olp-mkt-halo" aria-hidden />
        <i className="olp-mkt-shadow" aria-hidden />
        <motion.div className="olp-laptop" style={{ z: 0 }} variants={reveal}>
          <div className="olp-laptop-frame" data-selected={target === 'laptop'}>
            <div className="olp-mini-side">
              <b dir="ltr">Up<span>Klick</span></b>
              {copy.sidebarItems.map(side => {
                const Icon = sidebar[side.key];
                const key = copy.features.find(f => f.module === side.key)?.module ?? 'agent';
                return <button key={side.key} type="button" data-current={side.key === sideActive}
                  onMouseEnter={() => pick(key)} onFocus={() => pick(key)} onClick={() => pick(key)}>
                  <Icon size={12} aria-hidden />{side.label}
                </button>;
              })}
            </div>
            <button type="button" className="olp-mini-main" onMouseEnter={() => pick('analytics')}
              onFocus={() => pick('analytics')} onClick={() => pick('analytics')}>
              <b>{copy.dashboardTitle}</b>
              <span className="olp-mini-kpis">
                {copy.kpis.map(kpi => <span key={kpi.label}>
                  <small>{kpi.label}</small><strong dir="ltr">{kpi.value}</strong><em dir="ltr">↑ {kpi.delta}</em>
                </span>)}
              </span>
              <Trend playing={playing} />
            </button>
          </div>
          <div className="olp-laptop-base" aria-hidden />
        </motion.div>

        <motion.div className="olp-mkt-flow" style={{ z: depth ? 44 : 0 }} variants={reveal}>
          <motion.button className="olp-widget" {...widget('automation', 6, 0)}>
            <b><Zap size={20} aria-hidden />{copy.automationTitle}</b>
            <span className="olp-flow-steps">
              {copy.automationSteps.map((label, i) => {
                const Icon = steps[i];
                return (
                  <Fragment key={label}>
                    {i > 0 && <ArrowRight className="olp-flip" size={15} strokeWidth={2.8} aria-hidden />}
                    <span className="olp-flow-step">
                      <span>
                        {flow === i && <motion.i layoutId="olp-flow-halo" transition={spring} />}
                        <Icon size={20} strokeWidth={2.4} aria-hidden />
                      </span>
                      {label}
                      {flow === i && playing && <motion.i className="olp-flow-dot" layoutId="olp-flow-dot" transition={{ duration: 0.6, ease }} />}
                    </span>
                  </Fragment>
                );
              })}
            </span>
          </motion.button>
        </motion.div>

        <motion.div className="olp-mkt-social" style={{ z: depth ? 52 : 0 }} variants={reveal}>
          <motion.button className="olp-widget" aria-label={copy.features.find(f => f.module === 'social')?.title}
            {...widget('social', 7, 3.1)}>
            {(['fb', 'ig', 'wa', 'ms'] as const).map(channel => <SocialIconTile key={channel} channel={channel} />)}
          </motion.button>
        </motion.div>
        <motion.div className="olp-mkt-chat" style={{ z: depth ? 58 : 0 }} variants={reveal}>
          <motion.button className="olp-widget" {...widget('minichat', 5.8, 0.7)}>
            <Chat copy={copy} playing={playing} />
          </motion.button>
        </motion.div>
        <motion.div className="olp-mkt-ads" style={{ z: depth ? 68 : 0 }} variants={reveal}>
          <motion.button className="olp-widget" {...widget('ads', 6.8, 3.4)}>
            <b><MetaInfinityMark size={23} />{copy.metaAdsTitle}
              <span className="olp-mkt-running">
                <motion.i animate={{ opacity: playing ? [1, 0.32, 1] : 1 }}
                  transition={{ duration: 1.8, repeat: playing ? Infinity : 0 }} />{copy.metaAdsStatus}
              </span>
            </b>
            <img src={roomPhoto} alt="" width={960} height={540} loading="lazy" decoding="async" />
            <motion.span className="olp-create-ad" animate={{ scale: playing ? [1, 1, 0.96, 1, 1] : 1 }}
              transition={{ ...loop, times: [0, 0.42, 0.47, 0.54, 1] }}>
              {copy.metaAdsCta}
              {playing && <motion.i aria-hidden animate={{ opacity: [0, 0, 0.85, 0, 0], scale: [0.2, 0.2, 0.5, 2, 2] }}
                transition={{ ...loop, times: [0, 0.44, 0.47, 0.66, 1] }} />}
            </motion.span>
          </motion.button>
        </motion.div>
        <div className="olp-mkt-cursor" aria-hidden>
          <motion.div animate={{ y: float ? [0, -5, 0] : 0 }}
            transition={{ delay: float ? 3.4 : 0, duration: 6.8, repeat: float ? Infinity : 0, ease: 'easeInOut' }}>
            <motion.div animate={playing ? { x: [11, 11, 0, 0, 11], y: [10, 10, 0, 0, 10] } : { x: 0, y: 0 }}
              transition={{ ...loop, times: [0, 0.18, 0.42, 0.64, 1] }}>
              <MousePointer2 fill="#100920" stroke="white" strokeWidth={1.5} size={28} />
            </motion.div>
          </motion.div>
        </div>
      </motion.div>
    </div>
  );
}

function Pipeline({ copy }: { copy: Copy }) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref);
  const reduced = useReducedMotion();
  const wave = useWave(visible && !reduced, pipeline.length, 1400);
  return (
    <motion.div ref={ref} className="olp-pipeline-strip" variants={reveal} initial="hidden" whileInView="show" viewport={viewport}>
      <div><b>{copy.pipelineTitle}</b><p>{copy.pipelineSubtitle}</p></div>
      <div className="olp-pipeline-steps">
        {copy.pipelineSteps.map((step, i) => {
          const Icon = pipeline[i];
          return <Fragment key={step.title}>
            {i > 0 && <motion.span className="olp-pipeline-arrow" animate={{ scale: i === wave ? 1.2 : 1 }} transition={spring}>
              <ArrowRight size={17} className="olp-flip" strokeWidth={3} aria-hidden />
            </motion.span>}
            <div className="olp-pipeline-step">
              {!reduced && wave === i && <motion.i layoutId="olp-mkt-wave" transition={{ duration: 0.6, ease }} />}
              <Icon size={26} strokeWidth={2.3} aria-hidden /><b>{step.title}</b><small>{step.sub}</small>
            </div>
          </Fragment>;
        })}
      </div>
    </motion.div>
  );
}

export function MarketingSuiteSection({ copy, rtl }: { copy: Copy; rtl: boolean }) {
  const [active, setActive] = useState<Module | null>(null);
  return (
    <MotionConfig reducedMotion="user">
      <section className="olp-band" id="marketing" aria-labelledby="olp-marketing-title">
        <div className="lp-container">
          <div className="olp-mkt-grid">
            <motion.div variants={stagger} initial="hidden" whileInView="show" viewport={viewport}>
              <motion.span variants={reveal} className="olp-eyebrow"><Megaphone size={15} aria-hidden />{copy.badge}</motion.span>
              <motion.h2 variants={reveal} className="olp-h2" id="olp-marketing-title">
                {copy.titleA}<span>{copy.titleHighlight}</span>
              </motion.h2>
              <motion.p variants={reveal} className="olp-lead">{copy.subtitle}</motion.p>
              <motion.div variants={stagger} className="olp-mkt-cards">
                {copy.features.map((feature, i) => {
                  const Icon = features[i];
                  const selected = feature.module === active;
                  const pick = () => setActive(feature.module);
                  return <motion.button key={feature.id} type="button" aria-pressed={selected} variants={reveal}
                    onMouseEnter={pick} onClick={pick} onFocus={pick} whileHover={{ y: -3 }}>
                    {selected && <motion.i layoutId="olp-mkt-active" transition={spring} aria-hidden />}
                    <Icon size={25} strokeWidth={2.3} fill="currentColor" fillOpacity={0.1} aria-hidden />
                    <span><b>{feature.title}{feature.badge && <em>{feature.badge}</em>}</b>{feature.text}</span>
                  </motion.button>;
                })}
              </motion.div>
            </motion.div>
            <MarketingStage copy={copy} active={active} pick={setActive} rtl={rtl} />
          </div>
          <Pipeline copy={copy} />
        </div>
      </section>
    </MotionConfig>
  );
}
