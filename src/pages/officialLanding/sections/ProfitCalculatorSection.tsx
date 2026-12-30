import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  animate, AnimatePresence, motion, useMotionValue, useReducedMotion, useTransform,
} from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import type { OfficialLandingCopy } from '../locales';
import { ease, revealStagger, revealTransition, spring, useGuaranteedReveal } from './commerceMotion';

const TIER_LIMITS = [
  { max: 50, license: 99 },
  { max: 100, license: 179 },
  { max: 250, license: 349 },
  { max: 500, license: 599 },
  { max: 1000, license: 999 },
] as const;

function resolveAgencyTier(clients: number) {
  return TIER_LIMITS.find(t => clients <= t.max) ?? TIER_LIMITS[TIER_LIMITS.length - 1];
}

const reveal = {
  hidden: { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: revealTransition },
};
const stagger = { visible: revealStagger };

type CounterProps = { value: number; started: boolean; format: (value: number) => string };

function Counter({ value, started, format }: CounterProps) {
  const reduced = useReducedMotion();
  const amount = useMotionValue(0);
  const text = useTransform(amount, n => format(n));
  const previous = useRef<number | null>(null);
  useEffect(() => {
    if (reduced) {
      amount.set(value);
      previous.current = value;
      return;
    }
    if (!started) return;
    const first = previous.current === null;
    previous.current = value;
    const control = animate(amount, value, first
      ? { duration: 1.2, ease }
      : { type: 'spring', duration: 0.35, bounce: 0 });
    return () => control.stop();
  }, [amount, started, value, reduced]);

  return (
    <bdi dir="ltr" className="olp-tabular">
      <span className="olp-counter-final">{format(value)}</span>
      <motion.span aria-hidden>{reduced ? format(value) : text}</motion.span>
    </bdi>
  );
}

function Formula({ template, amounts, ...counter }: Omit<CounterProps, 'value'> & {
  template: string; amounts: Record<string, number>;
}) {
  return template.split(/\{(\w+)\}/).map((part, i) =>
    i % 2 ? <Counter key={part} value={amounts[part]} {...counter} /> : part);
}

export const ProfitCalculatorSection = memo(function ProfitCalculatorSection({ copy, language, onStartNow }: {
  copy: OfficialLandingCopy['calculator']; language: string; onStartNow: () => void;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const revealed = useGuaranteedReveal(sectionRef);
  const started = useGuaranteedReveal(card);
  const reduced = useReducedMotion();
  const [clients, setClients] = useState<number | ''>(10);
  const [price, setPrice] = useState(297);
  const [usage, setUsage] = useState(30);
  const [markup, setMarkup] = useState(2);
  const numbers = useMemo(() => new Intl.NumberFormat(language, { numberingSystem: 'latn' }), [language]);
  const format = (value: number) => (value <= -0.5 ? '-$' : '$') + numbers.format(Math.round(Math.abs(value)));
  const counter = { started, format };
  const count = clients || 1;
  const tier = resolveAgencyTier(count);
  const plans = count * price;
  const wholesale = count * usage;
  const billed = wholesale * markup;
  const paid = plans + billed;
  const cost = tier.license + wholesale;
  const keep = paid - cost;
  const tierPill = copy.tierPillTemplate.replace('{max}', numbers.format(tier.max)).replace('{price}', format(tier.license));
  const sliders = [
    { id: 'clients', label: copy.clientsLabel, min: 1, max: 1000, step: 1, value: count, change: setClients },
    { id: 'price', label: copy.priceLabel, min: 29, max: 997, step: 1, value: price, change: setPrice },
    { id: 'usage', label: copy.usageLabel, min: 0, max: 200, step: 5, value: usage, change: setUsage },
    { id: 'markup', label: copy.markupLabel, min: 1, max: 5, step: 0.5, value: markup, change: setMarkup },
  ];

  return (
    <motion.section ref={sectionRef} className="olp-band olp-band--tinted" id="profit-calc" aria-labelledby="olp-calc-title"
      initial="hidden" animate={revealed ? 'visible' : 'hidden'} variants={stagger}>
      <div className="lp-container">
          <motion.span variants={reveal} className="olp-eyebrow">{copy.eyebrow}</motion.span>
          <motion.h2 variants={reveal} id="olp-calc-title" className="olp-h2">{copy.title}</motion.h2>
          <motion.p variants={reveal} className="olp-lead">{copy.subtitle}</motion.p>
          <motion.div className="olp-calc-card" ref={card} variants={{
            hidden: { opacity: 0, y: 22, scale: 0.97 },
            visible: { opacity: 1, y: 0, scale: 1, transition: revealTransition },
          }}>
            <motion.div className="olp-calc-sliders" variants={stagger}>
              {sliders.map(({ id, label, min, max, step, value, change }) => (
                <motion.div key={id} className="olp-slider-row" variants={reveal}>
                  <div className="olp-slider-head">
                    <label htmlFor={'olp-calc-' + id}>{label}</label>
                    {id === 'clients' ? (
                      <input id="olp-calc-clients-num" className="olp-clients-input" type="number" aria-label={label}
                        dir="ltr" min={min} max={max} step={step} value={clients}
                        onBlur={() => setClients(count)}
                        onChange={e => setClients(e.target.value === '' ? ''
                          : Math.max(min, Math.min(max, Math.round(Number(e.target.value)))))} />
                    ) : (
                      <span className="olp-slider-val" dir="ltr">
                        {id === 'markup' ? numbers.format(value) + copy.markupSuffix : format(value)}
                      </span>
                    )}
                  </div>
                  <div className="olp-track">
                    <motion.i aria-hidden initial={false}
                      animate={{ scaleX: started || reduced ? (value - min) / (max - min) : 0 }}
                      transition={spring} />
                    <input id={'olp-calc-' + id} type="range" className="olp-range" min={min} max={max}
                      step={step} value={value} onChange={e => change(Number(e.target.value))} />
                  </div>
                </motion.div>
              ))}
              <p className="olp-calc-disclaimer">{copy.disclaimer}</p>
            </motion.div>

            <motion.div className="olp-calc-summary" variants={reveal}>
              <div className="olp-calc-line">
                <div className="olp-calc-line__top">
                  <span>{copy.clientsPayLabel}</span><strong><Counter value={paid} {...counter} /></strong>
                </div>
                <small><Formula template={copy.clientsPayFormula} amounts={{ plans, usage: billed }} {...counter} /></small>
              </div>
              <div className="olp-calc-line">
                <div className="olp-calc-line__top">
                  <span>{copy.weChargeLabel}</span>
                  <strong className="is-minus"><Counter value={-cost} {...counter} /></strong>
                </div>
                <small><Formula template={copy.weChargeFormula} amounts={{ license: tier.license, usage: wholesale }} {...counter} /></small>
                <div className="olp-tier-slot">
                  <AnimatePresence initial={false}>
                    <motion.span className="olp-tier-pill" key={tier.max}
                      initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18 }}>{tierPill}</motion.span>
                  </AnimatePresence>
                </div>
              </div>
              <div>
                <div className="olp-calc-hero__label">{copy.youKeepLabel}</div>
                <motion.div className="olp-calc-hero__num" dir="ltr" aria-live="polite"
                  animate={started && !reduced ? { scale: [1, 1.035, 1], opacity: [0.9, 1, 1] } : {}}
                  transition={{ delay: 0.95, duration: 0.45 }}>
                  <Counter value={keep} {...counter} />
                </motion.div>
                <p className="olp-calc-hero__year">
                  <Formula template={copy.yearlyTemplate} amounts={{ yearly: keep * 12 }} {...counter} />
                </p>
                <motion.button type="button" className="olp-btn-primary" onClick={onStartNow}
                  whileTap={{ scale: 0.97 }} transition={spring} whileHover="sweep">
                  <motion.i aria-hidden variants={{ sweep: { x: '600%' } }} initial={{ x: '-120%' }}
                    transition={{ duration: 0.58, ease }} />
                  {copy.cta}<ArrowRight size={16} className="olp-flip" aria-hidden />
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        </div>
      </motion.section>
  );
});
