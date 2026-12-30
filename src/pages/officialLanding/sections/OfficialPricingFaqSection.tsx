import { memo, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight, CalendarDays, Check, ChevronDown, Crown, Gift, Info, Infinity as InfinityIcon,
  Layers, Rocket, Settings, ShieldCheck, ShoppingCart, Users, Zap,
} from 'lucide-react';
import type { OfficialLandingCopy } from '../locales';
import { ease, revealStagger, revealTransition, spring, useGuaranteedReveal } from './commerceMotion';

type Pricing = OfficialLandingCopy['pricing'];
const trustIcons = [Check, Layers, InfinityIcon, Zap, Settings, Gift];
const plans = [
  { key: 'direct', Icon: ShoppingCart },
  { key: 'saas', Icon: Layers },
  { key: 'setup', Icon: Rocket },
  { key: 'affiliate', Icon: Users },
] as const;
const lift = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: revealTransition },
};
const roll = {
  initial: { opacity: 0, y: 7 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -7 },
  transition: { duration: 0.18, ease },
};

function Price({ strike, price, unit, monthly }: {
  strike: string; price: string; unit: string; monthly: boolean;
}) {
  return (
    <div className="olp-plan-price">
      <AnimatePresence initial={false}>
        <motion.div key={price} {...roll}>
          <span><s dir="ltr">{strike}</s>{monthly && <small>{unit}</small>}</span>
          <span><strong dir="ltr">{price}</strong><small>{unit}</small></span>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function AccountPicker({ copy, index, select }: {
  copy: Pricing; index: number; select: (i: number) => void;
}) {
  const { tiers } = copy.saas;
  const tier = tiers[index];
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(index);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!container.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  function choose(i: number) {
    select(i);
    setOpen(false);
    trigger.current?.focus();
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>) {
    const key = event.key;
    if (key === 'Escape') { setOpen(false); return; }
    if (open && (key === 'Enter' || key === ' ')) {
      event.preventDefault();
      choose(highlight);
      return;
    }
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return;
    event.preventDefault();
    setOpen(true);
    if (key === 'Home') setHighlight(0);
    else if (key === 'End') setHighlight(tiers.length - 1);
    else setHighlight(((open ? highlight : index) + (key === 'ArrowDown' ? 1 : -1) + tiers.length) % tiers.length);
  }

  return (
    <div className="olp-subacct-box" ref={container}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
      <div className="olp-subacct-label">
        <span id="olp-account-label">{copy.subAccountsLabel}</span>
        <button type="button" aria-label={copy.subAccountsHint} className="olp-tier-info">
          <Info size={14} aria-hidden /><span role="tooltip">{copy.subAccountsHint}</span>
        </button>
      </div>
      <div className="olp-subacct-row">
        <button type="button" role="combobox" id="olp-subacct-trigger" className="olp-subacct-trigger"
          ref={trigger} aria-labelledby="olp-account-label" aria-controls="olp-tier-options"
          aria-expanded={open} aria-activedescendant={open ? tiers[highlight].id : undefined}
          onKeyDown={navigate} onClick={() => { setHighlight(index); setOpen(v => !v); }}>
          {tier.accountsLabel}<ChevronDown size={15} aria-hidden />
        </button>
        <span className="olp-subacct-eq" dir="ltr">
          <AnimatePresence initial={false}>
            <motion.span key={tier.id} {...roll}><span>= ${tier.priceMonthly}</span><small><bdi>{copy.perMonth}</bdi></small></motion.span>
          </AnimatePresence>
        </span>
      </div>
      <AnimatePresence>
        {open && <motion.div id="olp-tier-options" role="listbox" aria-labelledby="olp-account-label"
          className="olp-subacct-menu" {...roll} onMouseDown={e => e.preventDefault()}>
          {tiers.map((option, i) => (
            <div id={option.id} key={option.id} role="option" aria-selected={i === index}
              className={'olp-subacct-opt' + (highlight === i ? ' is-focused' : '')}
              onMouseEnter={() => setHighlight(i)} onClick={() => choose(i)}>
              <span>{option.accountsLabel}</span>
              <span dir="ltr">${option.priceMonthly} {copy.perMonth}</span>
              {index === i && <Check size={15} strokeWidth={3} aria-hidden />}
            </div>
          ))}
        </motion.div>}
      </AnimatePresence>
    </div>
  );
}

function Benefits({ lines, summary = false }: { lines: string[]; summary?: boolean }) {
  return (
    <ul className={summary ? 'olp-plan-summary' : 'olp-plan-features'}>
      {lines.map(line => <li key={line}>
        <Check size={15} strokeWidth={2.6} aria-hidden /><span>{line}</span>
      </li>)}
    </ul>
  );
}

export const OfficialPricingFaqSection = memo(function OfficialPricingFaqSection({ copy }: { copy: Pricing; onStartNow?: () => void }) {
  const headRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const headRevealed = useGuaranteedReveal(headRef);
  const gridRevealed = useGuaranteedReveal(gridRef);
  const [selected, setSelected] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const tier = copy.saas.tiers[selected];
  const trialArrow = <ArrowRight size={17} className="olp-flip" aria-hidden />;

  return (
    <section className="olp-band" id="pricing" aria-labelledby="olp-pricing-title">
      <div className="lp-container olp-pricing-inner">
        <motion.div ref={headRef} className="olp-pricing-head" variants={lift} initial="hidden" animate={headRevealed ? 'visible' : 'hidden'}>
          <span className="olp-eyebrow">{copy.eyebrow}</span>
          <h2 id="olp-pricing-title" className="olp-h2">{copy.title}</h2>
          <p className="olp-lead">{copy.subtitle}</p>
          <div className="olp-trust-bar">
            {copy.trustPills.map((pill, idx) => {
              const Icon = trustIcons[idx];
              return <span key={pill}><Icon size={18} strokeWidth={2.6} aria-hidden />{pill}</span>;
            })}
          </div>
        </motion.div>
        <motion.div ref={gridRef} className="olp-plans-grid" initial="hidden" animate={gridRevealed ? 'visible' : 'hidden'}
          variants={{ visible: revealStagger }}>
            {plans.map(({ key, Icon }) => {
              const plan = copy[key];
              const popular = key === 'saas';
              return (
                <motion.article key={key} className={'olp-plan-card' + (popular ? ' is-popular' : '')}
                  variants={lift} whileHover={{ y: -5 }} transition={spring}>
                  {popular && <span className="olp-popular-badge"><Crown size={15} aria-hidden />{copy.mostPopular}</span>}
                  <div className="olp-plan-head">
                    <Icon size={36} strokeWidth={2.1} fill="currentColor" fillOpacity={0.1} aria-hidden />
                    <div><h3>{plan.name}</h3><p>{plan.tagline}</p></div>
                  </div>
                  {popular ? <>
                    <Price strike={'$' + tier.strikeMonthly.toLocaleString('en-US')} price={'$' + tier.priceMonthly}
                      unit={copy.perMonth} monthly />
                    <AccountPicker copy={copy} index={selected} select={setSelected} />
                  </> : 'summary' in plan && <>
                    {'strike' in plan
                      ? <Price strike={plan.strike} price={plan.price} unit={key === 'direct' ? copy.perMonth : copy.oneTime}
                          monthly={key === 'direct'} />
                      : <div className="olp-plan-price is-free">{plan.price}</div>}
                    <Benefits lines={plan.summary} summary />
                  </>}
                  <b className="olp-plan-list-head">{plan.listHeading}</b>
                  <Benefits lines={plan.features} />
                  <div className="olp-plan-cta-wrap">
                    {key === 'setup'
                      ? <Link to="/register/business-setup" className="olp-plan-cta">{plan.cta}<CalendarDays size={17} aria-hidden /></Link>
                      : key === 'affiliate'
                        ? <Link to="/register/affiliate-partner" className="olp-plan-cta">{plan.cta}{trialArrow}</Link>
                        : key === 'saas'
                          ? <Link to={`/register/saas-agency?accounts=${tier.accounts}`} className="olp-plan-cta">{plan.cta}{trialArrow}</Link>
                          : <Link to="/register/direct-sales" className="olp-plan-cta">{plan.cta}{trialArrow}</Link>}
                    <p className="olp-plan-microcopy">
                      <ShieldCheck size={13} strokeWidth={2.2} aria-hidden="true" />
                      <span>{copy.noCreditCard}</span>
                    </p>
                  </div>
                </motion.article>
              );
            })}
          </motion.div>
        </div>
        <div className="lp-container">
          <div className="olp-faq-wrap" id="faq">
            <div className="olp-faq-head">
              <span className="olp-eyebrow">{copy.faqBadge}</span>
              <h2 className="olp-h2" style={{ fontSize: 'clamp(22px, 2.3vw, 30px)' }}>
                {copy.faqTitle}
              </h2>
              <p className="olp-lead" style={{ marginInline: 'auto' }}>
                {copy.faqSubtitle}
              </p>
            </div>

            <div className="olp-faq-list">
              {copy.faq.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className={`olp-faq-item${isOpen ? ' is-open' : ''}`}>
                    <button
                      type="button"
                      id={`olp-faq-q-${idx}`}
                      className="olp-faq-q"
                      aria-expanded={isOpen}
                      aria-controls={`olp-faq-a-${idx}`}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                    >
                      <span>{item.q}</span>
                      <ChevronDown size={17} className="olp-faq-chev" aria-hidden="true" />
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          id={`olp-faq-a-${idx}`}
                          role="region"
                          aria-labelledby={`olp-faq-q-${idx}`}
                          initial={{ opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.18, ease }}
                        >
                          <p className="olp-faq-a">{item.a}</p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
  );
});
