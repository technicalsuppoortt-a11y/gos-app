import React, { memo, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useInView } from 'framer-motion';
import {
  ArrowRight,
  ArrowUp,
  Bot,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  Check,
  GraduationCap,
  House,
  MessageSquare,
  Pause,
  Play,
  Presentation,
  Search,
  ShieldCheck,
  ShoppingCart,
  Store,
  Stethoscope,
  UserRound,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Language } from '../../../store/slices/uiSlice';
import { legalLinks } from '../../legal/legalNavigation';
import type { LandingCopy } from '../../landing/landing-content';
import type { WhiteLabelCopy } from '../../landing/white-label/white-label-content';
import { HeroBrandTransformShowcase } from '../../landing/LandingUpgradeSections';
import type { OfficialLandingCopy } from '../locales';

const businessIcons: LucideIcon[] = [
  Presentation,
  BriefcaseBusiness,
  Building2,
  ShoppingCart,
  Store,
  Stethoscope,
  GraduationCap,
  House,
];
const engineStepIcons: LucideIcon[] = [Search, MessageSquare, UserRound, CalendarDays, Users];

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const HeroBusinessStrip = memo(function HeroBusinessStrip({
  title,
  businesses,
  active,
}: {
  title: string;
  businesses: string[];
  active: boolean;
}) {
  const [activeBiz, setActiveBiz] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!active || paused || prefersReducedMotion()) return;
    const id = window.setInterval(() => {
      setActiveBiz(prev => (prev + 1) % businesses.length);
    }, 2600);
    return () => window.clearInterval(id);
  }, [active, paused, businesses.length]);

  return (
    <div className="lp-container lp-business" onMouseLeave={() => setPaused(false)}>
      <p className="lp-business__title">{title}</p>
      <ul className="lp-business__list">
        {businesses.map((name, idx) => {
          const Icon = businessIcons[idx] ?? Store;
          return (
            <li
              key={name}
              className={idx === activeBiz ? 'is-active' : undefined}
              onMouseEnter={() => {
                setPaused(true);
                setActiveBiz(idx);
              }}
              onClick={() => {
                setPaused(true);
                setActiveBiz(idx);
              }}
            >
              <span>
                <Icon size={18} strokeWidth={1.9} />
              </span>
              <small>{name}</small>
            </li>
          );
        })}
      </ul>
    </div>
  );
});

export const OfficialHeroSection = memo(function OfficialHeroSection({
  copy,
  whiteLabel,
  language,
  onStartNow,
}: {
  copy: LandingCopy;
  whiteLabel: WhiteLabelCopy;
  language: Language;
  onStartNow: () => void;
}) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const inView = useInView(sectionRef);

  return (
    <section
      ref={sectionRef}
      data-inview={inView}
      className="lp-hero lp-hero--merged"
      id="top"
      aria-labelledby="olp-hero-title"
    >
      <div className="lp-container lp-hero-merged-head">
        <div className="lp-hero__copy lp-hero__copy--merged">
          <div className="lp-hero__badges">
            <span className="lp-badge lp-badge--default">{copy.hero.badge}</span>
            <span className="lp-badge lp-badge--default wl-badge">
              <span>{whiteLabel.heroTransform.wlPill}</span>
              <b className="wl-badge__tag" dir="ltr">
                {whiteLabel.heroTransform.wlTag}
              </b>
            </span>
          </div>
          <h1 id="olp-hero-title" className="lp-hero__title">
            {copy.hero.titleA} <span className="lp-gradient-text">{copy.hero.titleB}</span>
          </h1>
          <p className="lp-hero__lead">{copy.hero.lead}</p>
          <ul className="lp-checks lp-checks--merged">
            {copy.hero.checks.map(item => (
              <li key={item}>
                <span aria-hidden="true">
                  <Check size={11} strokeWidth={3.2} />
                </span>
                {item}
              </li>
            ))}
          </ul>
          <div className="lp-hero__ctas">
            <button
              id="olp-hero-cta"
              type="button"
              onClick={onStartNow}
              className="lp-btn lp-btn--primary lp-btn--lg"
            >
              <span>{copy.hero.primary}</span>
              <ArrowRight size={16} strokeWidth={2.4} className="lp-flip" aria-hidden="true" />
            </button>
            <p className="lp-hero__note">
              <ShieldCheck size={14} aria-hidden="true" />
              <span>{copy.hero.note}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Reused read-only Orbit / Nova / Peak dual-dashboard live transformation showcase */}
      <HeroBrandTransformShowcase copy={copy} wlCopy={whiteLabel.heroTransform} language={language} brand={null} />

      <HeroBusinessStrip title={copy.hero.builtFor} businesses={copy.hero.businesses} active={inView} />
    </section>
  );
});

const POD_PATH = 'M78 30 Q100 -4 122 30 L188 128 Q208 166 164 166 L36 166 Q-8 166 12 128 Z';

export const OfficialSolutionSection = memo(function OfficialSolutionSection({ copy }: { copy: LandingCopy }) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const inView = useInView(sectionRef);
  const steps = copy.solution.steps;
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!inView || paused || prefersReducedMotion()) return;
    const timer = window.setInterval(() => setActive(i => (i + 1) % steps.length), 2400);
    return () => window.clearInterval(timer);
  }, [inView, paused, steps.length]);

  const nodes = copy.solution.nodes;
  const pods = [
    { key: 'ai', pos: 'top', Icon: Bot, node: nodes.ai },
    { key: 'team', pos: 'left', Icon: Users, node: nodes.team },
    { key: 'automation', pos: 'right', Icon: Zap, node: nodes.automation },
  ] as const;

  return (
    <section
      ref={sectionRef}
      data-inview={inView}
      className="lp-section lp-solution"
      id="solution"
      aria-labelledby="olp-solution-title"
    >
      <div className="lp-container lp-split">
        <div className="lp-reveal">
          <span className="lp-badge lp-badge--default">{copy.solution.badge}</span>
          <h2 id="olp-solution-title" className="lp-h2">
            {copy.solution.titleA}
            <br />
            <span className="lp-gradient-text">{copy.solution.titleB}</span>
          </h2>
          <p className="lp-lead">{copy.solution.text}</p>
          <blockquote className="lp-quote">
            <p>
              {copy.solution.quoteA}
              <br />
              {copy.solution.quoteB} <b>{copy.solution.quoteBold}</b>
            </p>
            <span className="lp-quote__mark" aria-hidden="true">
              &rdquo;
            </span>
          </blockquote>
        </div>

        <div className="lp-engine lp-reveal" onMouseLeave={() => setPaused(false)}>
          <div className="lp-engine__stage">
            <span className="lp-engine__orbit" aria-hidden="true" />
            <span className="lp-engine__glow" aria-hidden="true" />
            {pods.map(({ key, pos, Icon, node }) => (
              <div key={key} className={`lp-pod lp-pod--${pos}`}>
                <svg className="lp-pod__shape" viewBox="0 0 200 170" preserveAspectRatio="none" aria-hidden="true">
                  <defs>
                    <linearGradient id={`olp-pod-fill-${key}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--lp-pod-stop-1, #f1ecff)" />
                      <stop offset="100%" stopColor="var(--lp-pod-stop-2, #f8f6ff)" />
                    </linearGradient>
                  </defs>
                  <path
                    d={POD_PATH}
                    fill={`url(#olp-pod-fill-${key})`}
                    stroke="var(--lp-pod-stroke, rgba(107,70,254,0.08))"
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                <span className="lp-pod__icon">
                  <Icon size={17} strokeWidth={2.3} aria-hidden="true" />
                </span>
                <b>{node.title}</b>
                <small>{node.text}</small>
              </div>
            ))}
            <div className="lp-engine__core">
              <span className="lp-engine__ring" aria-hidden="true" />
              <b>{copy.solution.engine.title}</b>
              <small>{copy.solution.engine.sub}</small>
            </div>
          </div>

          <ol className="lp-engine__strip">
            {steps.map((step, index) => {
              const Icon = engineStepIcons[index] ?? Users;
              return (
                <React.Fragment key={step.label}>
                  <li>
                    <button
                      type="button"
                      title={step.detail}
                      className={index === active ? 'is-active' : ''}
                      onMouseEnter={() => {
                        setPaused(true);
                        setActive(index);
                      }}
                      onClick={() => {
                        setPaused(true);
                        setActive(index);
                      }}
                      aria-pressed={index === active}
                    >
                      <span>
                        <Icon size={15} strokeWidth={2.2} aria-hidden="true" />
                      </span>
                      <small>{step.label}</small>
                    </button>
                  </li>
                  {index < steps.length - 1 && (
                    <li className="lp-engine__arrow" aria-hidden="true">
                      <ArrowRight size={13} className="lp-flip" />
                    </li>
                  )}
                </React.Fragment>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
});

export function OfficialVideoModal({ copy, onClose }: { copy: LandingCopy; onClose: () => void }) {
  const steps = copy.solution.steps;
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setIndex(v => (v + 1) % steps.length), 2600);
    return () => window.clearTimeout(timer);
  }, [playing, index, steps.length]);

  const Icon = engineStepIcons[index] ?? Users;
  return (
    <div
      className="lp-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="olp-video-title"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="lp-modal__card">
        <div className="lp-modal__head">
          <b id="olp-video-title">{copy.video.title}</b>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={copy.video.close}>
            <X size={18} />
          </button>
        </div>
        <div className="lp-player">
          <div className="lp-player__stage" key={index}>
            <span className="lp-player__icon">
              <Icon size={34} strokeWidth={1.8} />
            </span>
            <small>
              {String(index + 1).padStart(2, '0')} / {String(steps.length).padStart(2, '0')}
            </small>
            <b>{steps[index].label}</b>
            <p>{steps[index].detail}</p>
          </div>
          <div className="lp-player__bar">
            <button
              type="button"
              onClick={() => setPlaying(v => !v)}
              aria-label={playing ? copy.video.pause : copy.video.play}
            >
              {playing ? (
                <Pause size={14} fill="currentColor" strokeWidth={0} />
              ) : (
                <Play size={14} fill="currentColor" strokeWidth={0} />
              )}
            </button>
            <div className="lp-player__track">
              {steps.map((step, stepIndex) => (
                <button
                  key={step.label}
                  type="button"
                  aria-label={step.label}
                  onClick={() => setIndex(stepIndex)}
                  className={
                    stepIndex < index
                      ? 'is-done'
                      : stepIndex === index
                        ? `is-current${playing ? ' is-playing' : ''}`
                        : ''
                  }
                >
                  <i />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export const OfficialFooter = memo(function OfficialFooter({
  footerCopy,
  navLinks,
  language,
  loginUrl,
  onStartNow,
}: {
  footerCopy: OfficialLandingCopy['footer'];
  navLinks: { id: string; label: string }[];
  language: Language;
  loginUrl: string;
  onStartNow: () => void;
}) {
  const legal = [...legalLinks(language), { to: '/data-deletion', label: footerCopy.deletion }];
  const go = (event: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    event.preventDefault();
    document.getElementById(id)?.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  };
  return (
    <footer className="lp-site-footer">
      <div className="lp-container lp-site-footer__grid">
        <div className="lp-site-footer__brand">
          <a href="#top" className="lp-site-footer__logo" onClick={e => go(e, 'top')}>
            <img src="/upclick-logo-light.svg" alt="UpKlick" width={136} height={38} loading="lazy" decoding="async" />
          </a>
          <p>{footerCopy.tagline}</p>
          <button type="button" className="lp-btn lp-btn--primary lp-btn--sm" onClick={onStartNow}>
            <span>{footerCopy.cta}</span>
            <ArrowRight size={14} strokeWidth={2.4} className="lp-flip" aria-hidden="true" />
          </button>
        </div>
        <nav className="lp-site-footer__col" aria-label={footerCopy.explore}>
          <b>{footerCopy.explore}</b>
          <ul>
            {navLinks.map(link => (
              <li key={link.id}>
                <a href={`#${link.id}`} onClick={e => go(e, link.id)}>
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <nav className="lp-site-footer__col" aria-label={footerCopy.account}>
          <b>{footerCopy.account}</b>
          <ul>
            <li>
              <Link to={loginUrl}>{footerCopy.login}</Link>
            </li>
            <li>
              <Link to="/affiliate/apply">UpKlick Partners</Link>
            </li>
            <li>
              <button type="button" className="lp-footer-action-link" onClick={onStartNow}>
                {footerCopy.cta}
              </button>
            </li>
          </ul>
        </nav>
        <nav className="lp-site-footer__col" aria-label={footerCopy.legal}>
          <b>{footerCopy.legal}</b>
          <ul>
            {legal.map(item => (
              <li key={item.to}>
                <Link to={item.to}>{item.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="lp-container lp-site-footer__bottom">
        <p className="lp-cms-footer">{footerCopy.rights}</p>
        <nav className="lp-site-footer__legal" aria-label={footerCopy.legal}>
          {legal.map((item, idx) => (
            <React.Fragment key={item.to}>
              {idx > 0 && <span aria-hidden="true">•</span>}
              <Link to={item.to}>{item.label}</Link>
            </React.Fragment>
          ))}
        </nav>
      </div>
    </footer>
  );
});

export const OfficialScrollTop = memo(function OfficialScrollTop({ label }: { label: string }) {
  const [visible, setVisible] = useState(false);
  const barRef = useRef<SVGCircleElement | null>(null);
  const maxScrollRef = useRef(0);
  const visibleRef = useRef(false);
  const circumference = 2 * Math.PI * 21;

  useEffect(() => {
    let frame = 0;
    const measureMax = () => {
      maxScrollRef.current = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    };
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const nextVisible = y > 320;
      if (nextVisible !== visibleRef.current) {
        visibleRef.current = nextVisible;
        setVisible(nextVisible);
      }
      if (barRef.current) {
        const max = maxScrollRef.current;
        const progress = max > 0 ? Math.min(1, y / max) : 0;
        barRef.current.style.strokeDashoffset = String(circumference * (1 - progress));
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const onResize = () => {
      measureMax();
      onScroll();
    };
    measureMax();
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            measureMax();
            onScroll();
          })
        : null;
    ro?.observe(document.documentElement);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [circumference]);

  return (
    <button
      type="button"
      className={`lp-scroll-top${visible ? ' is-visible' : ''}`}
      aria-label={label}
      title={label}
      tabIndex={visible ? 0 : -1}
      aria-hidden={!visible}
      onClick={() => window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })}
    >
      <svg className="lp-scroll-top__ring" viewBox="0 0 46 46" aria-hidden="true">
        <circle cx="23" cy="23" r="21" className="lp-scroll-top__track" />
        <circle
          ref={barRef}
          cx="23"
          cy="23"
          r="21"
          className="lp-scroll-top__bar"
          strokeDasharray={circumference}
          strokeDashoffset={circumference}
        />
      </svg>
      <ArrowUp size={18} strokeWidth={2.4} aria-hidden="true" />
    </button>
  );
});
