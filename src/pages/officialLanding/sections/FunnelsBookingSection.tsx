import { Fragment, memo, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  animate, AnimatePresence, LayoutGroup, motion, useInView, useMotionValue,
  useReducedMotion, useTransform,
} from 'framer-motion';
import {
  ArrowLeft, ArrowRight, CalendarDays, Check, CirclePlay, CreditCard, FileText, Filter,
  Image as ImageIcon, Layers, LayoutGrid, Monitor, MousePointer2, RectangleHorizontal,
  Smartphone, Sparkles, Tablet, Type, UserRound, Video,
} from 'lucide-react';
import { Editorial, TiltScene } from './CommerceShowcase';
import { ease, spring, useGuaranteedReveal } from './commerceMotion';
import consultant from '../assets/consultant-portrait.png';
import type { OfficialLandingCopy } from '../locales';

type Copy = OfficialLandingCopy['funnels'];
type Props = { copy: Copy; onStartNow: () => void; onWatchDemo: () => void };

const featureIcons = [Monitor, CalendarDays, Filter, FileText, MousePointer2, Layers];
const blockIcons = [Type, ImageIcon, Video, RectangleHorizontal, FileText, CalendarDays, CreditCard, LayoutGrid];
const devices = [Monitor, Tablet, Smartphone];
const flowIcons = [UserRound, CalendarDays, CreditCard];
function Selection({ id }: { id: string }) {
  return <motion.span aria-hidden className="fb-selection" layoutId={id} transition={spring} />;
}

// One timeline keeps the cursor's tap and the tile pulse in sync, including after a pause.
function BuilderCursor({ paused }: { paused: boolean }) {
  const phase = useMotionValue(0);
  const timeline = useRef<ReturnType<typeof animate> | null>(null);
  useEffect(() => {
    const loop = animate(phase, [0, 1, 1, 0, 0], {
      times: [0, 0.24, 0.81, 0.96, 1], duration: 7, ease: 'easeInOut', repeat: Infinity,
    });
    timeline.current = loop;
    return () => loop.stop();
  }, [phase]);
  useEffect(() => {
    if (paused) timeline.current?.pause();
    else timeline.current?.play();
  }, [paused]);
  const x = useTransform(phase, [0, 1], ['14%', '79%']);
  const y = useTransform(phase, [0, 1], ['7%', '71%']);
  const scale = useTransform(phase, [0, 0.93, 0.98, 1], [1, 1, 0.95, 1]);
  const opacity = useTransform(phase, [0, 0.92, 0.99, 1], [0, 0, 0.7, 0]);
  return (
    <motion.div aria-hidden className="fb-cursor" animate={{ opacity: paused ? 0 : 1 }}>
      <motion.div style={{ x, y }}>
        <motion.span style={{ scale }}><MousePointer2 fill="currentColor" /></motion.span>
        <motion.i style={{ opacity }} />
      </motion.div>
    </motion.div>
  );
}

function Builder({ copy, step, selectStep, block, setBlock, running }: {
  copy: Copy; step: number; block: string; setBlock: (id: string) => void; selectStep: (index: number) => void; running: boolean;
}) {
  const [device, setDevice] = useState(0);
  const [tab, setTab] = useState(0);

  const [hovered, setHovered] = useState<string>();
  const [interacting, setInteracting] = useState(false);
  const [focused, setFocused] = useState(false);
  const [published, setPublished] = useState(false);
  const [preview, setPreview] = useState(false);
  const active = hovered ?? block;
  const current = copy.steps[step];
  const tag = hovered || block !== 'booking'
    ? copy.blocks.find(item => item.id === active)?.label
    : step === 2 ? copy.sitePill : current.label;

  return (
    <div className="fb-bezel" onPointerEnter={() => setInteracting(true)} onPointerLeave={() => setInteracting(false)}
      onFocus={() => setFocused(true)} onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}>
      <div className="fb-window">
        <div className="fb-toolbar">
          <strong dir="ltr"><span>Up</span>Klick</strong>
          <b><ArrowLeft className="fb-arrow" aria-hidden />{copy.builderTitle}</b>
          <div className="fb-devices" role="group" aria-label={copy.previewBtn}>
            {devices.map((Icon, i) => (
              <button type="button" key={i} aria-label={copy.devices[i]} aria-pressed={device === i}
                title={copy.devices[i]} onClick={() => setDevice(i)}>
                {device === i && <Selection id="device" />}<Icon aria-hidden />
              </button>
            ))}
          </div>
          <button type="button" aria-pressed={preview} onClick={() => setPreview(!preview)}>{copy.previewBtn}</button>
          <button type="button" className="fb-primary" aria-pressed={published} onClick={() => setPublished(!published)}>
            {published ? '✓ ' + copy.publishedLabel : copy.publishBtn}
          </button>
        </div>
        <div className="fb-workspace" data-preview={preview}>
          <div className="fb-palette">
            <div className="fb-tabs">
              {copy.tabs.map((label, i) => (
                <button type="button" key={label} aria-pressed={tab === i} onClick={() => setTab(i)}>{label}</button>
              ))}
            </div>
            <div className="fb-tiles">
              {copy.blocks.map(({ id, label }, i) => {
                const Icon = blockIcons[i] ?? Type;
                return (
                  <button key={id} type="button" aria-pressed={block === id} data-active={active === id}
                    onPointerEnter={e => { if (e.pointerType === 'mouse') setHovered(id); }}
                    onPointerLeave={() => setHovered(undefined)}
                    onClick={() => {
                      setBlock(id);
                      if (id === 'booking') selectStep(2);
                      if (id === 'payment') selectStep(3);
                    }}>
                    <Icon aria-hidden />{label}
                  </button>
                );
              })}
            </div>
            {running && <BuilderCursor paused={interacting || focused || block !== 'booking' || tab !== 0} />}
          </div>
          <motion.div className="fb-canvas" data-device={device} layout="position" transition={spring}>
            <div className="fb-nav">
              <b>{copy.siteBrand}</b>
              <div>{copy.siteNav.map(link => <span key={link}>{link}</span>)}</div>
              <span className="fb-primary">{copy.siteBookBtn}</span>
            </div>
            <div className="fb-hero">
              <img src={consultant} alt="" width="1024" height="1024" loading="lazy" decoding="async" />
              <div className="fb-message">
                <div className="fb-tag">
                  <AnimatePresence initial={false} mode="popLayout">
                    <motion.span key={tag} initial={{ opacity: 0, y: 2 }} animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
                      <Sparkles aria-hidden />{tag}
                    </motion.span>
                  </AnimatePresence>
                </div>
                <div className="fb-caption" aria-live="polite">
                  <AnimatePresence initial={false} mode="popLayout">
                    <motion.div key={step} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
                      <h3>{step === 2 ? copy.siteHeading : current.previewHeading}</h3>
                      <p>{step === 2 ? copy.siteBody : current.previewBody}</p>
                    </motion.div>
                  </AnimatePresence>
                </div>
                <div className="fb-actions">
                  <span className="fb-primary">{copy.siteCtaPrimary}<ArrowRight className="fb-arrow" aria-hidden /></span>
                  <span><CirclePlay aria-hidden />{copy.siteCtaSecondary}</span>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}

function FloatingCard({ order, className, running, revealed, children }: {
  order: number; className: string; running: boolean; revealed: boolean; children: ReactNode;
}) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 16, scale: 0.96 }}
      animate={revealed ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 16, scale: 0.96 }}
      transition={{ duration: 0.54, ease, delay: 0.14 + order * 0.1 }}>
      <motion.div className="fb-card" animate={{ y: running ? [0, -4, 0] : 0 }}
        transition={running ? { duration: 5.7 + order * 0.8, repeat: Infinity, ease: 'easeInOut', delay: 0.9 + order * 0.45 } : { duration: 0 }}>
        {children}
      </motion.div>
    </motion.div>
  );
}

function Connector({ running, revealed }: { running: boolean; revealed: boolean }) {
  const curve = 'M92 1 C92 60 10 38 10 94';
  return (
    <motion.svg className="fb-connector" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden
      fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <motion.path d={curve} vectorEffect="non-scaling-stroke" initial={{ pathLength: 0 }}
        animate={{ pathLength: revealed ? 1 : 0 }} transition={{ delay: 0.45, duration: 0.75, ease }} />
      <motion.path d="M3 85 L10 95 L17 85" vectorEffect="non-scaling-stroke" initial={{ opacity: 0 }}
        animate={{ opacity: revealed ? 1 : 0 }} transition={{ delay: 1.0 }} />
      {running && <motion.path d={curve} strokeWidth={6} stroke="var(--fb-accent)"
        initial={{ pathLength: 0.001, pathOffset: 0, opacity: 0 }}
        animate={{ pathOffset: [0, 1], opacity: [0, 1, 1, 0] }}
        transition={{ repeat: Infinity, repeatDelay: 0.9, duration: 2.1, delay: 1.25, ease: 'easeInOut' }} />}
    </motion.svg>
  );
}

function Booking({ copy }: { copy: Copy }) {
  const [day, setDay] = useState(1);
  const [time, setTime] = useState(1);
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    if (!confirmed) return;
    const timeout = window.setTimeout(() => setConfirmed(false), 2200);
    return () => window.clearTimeout(timeout);
  }, [confirmed]);

  return (
    <>
      <b className="fb-card-title"><CalendarDays aria-hidden />{copy.bookingWidgetTitle}</b>
      <div className="fb-picker">
        <div className="fb-days">
          {copy.days.map(({ num, short }, i) => (
            <button key={num} type="button" aria-pressed={day === i} onClick={() => { setDay(i); setConfirmed(false); }}>
              {day === i && <Selection id="day" />}
              <span>{short}</span><b dir="ltr">{num}</b>
            </button>
          ))}
        </div>
        <div className="fb-times">
          {copy.times.map((label, i) => (
            <button key={label} type="button" dir="ltr" aria-pressed={time === i}
              onClick={() => { setTime(i); setConfirmed(false); }}>
              {time === i && <Selection id="time" />}{label}
            </button>
          ))}
        </div>
      </div>
      <button type="button" className="fb-confirm fb-primary" aria-live="polite" onClick={() => setConfirmed(true)}>
          <motion.span key={String(confirmed)} initial={{ opacity: 0, scale: 0.88 }} animate={{ opacity: 1, scale: 1 }}
            transition={{ ...spring, damping: 18 }}>
            {confirmed ? <><Check aria-hidden />{copy.bookingConfirmed} {copy.days[day].short} {copy.days[day].num} · <bdi dir="ltr">{copy.times[time]}</bdi></>
              : <>{copy.confirmBooking}<ArrowRight className="fb-arrow" aria-hidden /></>}
          </motion.span>
      </button>
    </>
  );
}

function Stage({ copy }: { copy: Copy }) {
  const stage = useRef<HTMLDivElement>(null);
  const inView = useInView(stage);
  const revealed = useGuaranteedReveal(stage);
  const reduced = useReducedMotion();
  const running = inView && !reduced;
  const [step, setStep] = useState(2);
  const [block, setBlock] = useState('booking');
  const group = useId();
  return (
    <LayoutGroup id={group}>
      <div ref={stage}>
        <TiltScene className="fb-scene" running={running}>
          <motion.div className="fb-base" initial={{ opacity: 0, scale: 0.96, y: 20 }}
            animate={revealed ? { opacity: 1, scale: 1, y: 0 } : { opacity: 0, scale: 0.96, y: 20 }}
            transition={{ duration: 0.6, ease }}>
            <Builder copy={copy} step={step} selectStep={setStep} block={block} setBlock={setBlock} running={running} />
          </motion.div>
          <div className="fb-rail">
            <FloatingCard order={0} className="fb-steps" running={running} revealed={revealed}>
              <b className="fb-card-title"><Filter aria-hidden />{copy.stepsTitle}</b>
              {copy.steps.map(({ label }, i) => (
                <button type="button" key={label} aria-pressed={step === i} onClick={() => { setStep(i); setBlock('booking'); }}>
                  {step === i && <Selection id="step" />}
                  <span data-filled={i <= step}>{i < step ? <Check strokeWidth={3} aria-hidden /> : i + 1}</span>
                  {label}
                </button>
              ))}
            </FloatingCard>
            <Connector running={running} revealed={revealed} />
          </div>
          <FloatingCard order={1} className="fb-booking" running={running} revealed={revealed}><Booking copy={copy} /></FloatingCard>
          <FloatingCard order={2} className="fb-flow" running={running} revealed={revealed}>
            {copy.flowStrip.map((label, i) => {
              const Icon = flowIcons[i];
              return (
                <Fragment key={label}>
                  {i > 0 && <ArrowRight className="fb-arrow" aria-hidden />}
                  <div>
                    <motion.span animate={running ? { scale: [1, 1.13, 1, 1], opacity: [0.78, 1, 0.78, 0.78] } : { scale: 1, opacity: 1 }}
                      transition={{ times: [0, 0.1, 0.23, 1], duration: 4.5, repeat: running ? Infinity : 0, delay: i * 0.52 }}>
                      <Icon size={22} strokeWidth={2.3} aria-hidden />
                    </motion.span>
                    {label}
                  </div>
                </Fragment>
              );
            })}
          </FloatingCard>
        </TiltScene>
      </div>
    </LayoutGroup>
  );
}

export const FunnelsBookingSection = memo(function FunnelsBookingSection(props: Props) {
  return (
    <section className="olp-band" id="funnels-booking" aria-labelledby="olp-funnels-title">
      <div className="lp-container">
        <div className="fb-layout">
          <Editorial {...props} section="funnels" icons={featureIcons} />
          <Stage copy={props.copy} />
        </div>
      </div>
    </section>
  );
});
