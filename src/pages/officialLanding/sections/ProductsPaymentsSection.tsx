import { memo, useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useInView, useReducedMotion } from 'framer-motion';
import {
  CalendarDays, Check, ClipboardList, CreditCard, Ellipsis, Globe, House, Lock, MapPin,
  MousePointer2, Package, Repeat, ShieldCheck, ShoppingBag, ShoppingCart, Tag, UserRound, Users,
} from 'lucide-react';
import consulting from '../assets/product-consulting.svg';
import course from '../assets/product-course.svg';
import ebook from '../assets/product-ebook.svg';
import parcel from '../assets/product-parcel.svg';
import { PaymentBrandStrip } from '../components/BrandMarks';
import type { OfficialLandingCopy } from '../locales';
import { Editorial, TiltScene } from './CommerceShowcase';
import { ease, spring, useGuaranteedReveal } from './commerceMotion';

type Copy = OfficialLandingCopy['payments'];
type Group = Copy['paymentTabs'][number]['id'];
const features = [Package, ShoppingCart, CreditCard, Repeat, Tag, ClipboardList];
const sidebar = [House, ShoppingBag, CreditCard, ShoppingCart, Users, Repeat];
const thumbnails = [consulting, course, ebook, parcel];
const tabIcons = { global: Globe, mena: MapPin, personal: UserRound };

function Laptop({ copy, onStartNow, revealed }: { copy: Copy; onStartNow: () => void; revealed: boolean }) {
  const [modes, setModes] = useState([true, true]);
  const [detail, setDetail] = useState<number>();
  return (
    <motion.div className="pp-laptop" initial={{ opacity: 0, y: 24, scale: 0.96 }}
      animate={revealed ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 24, scale: 0.96 }}
      transition={{ duration: 0.6, ease }}>
      <div className="pp-screen">
        <div className="pp-admin">
          <aside>
            <strong dir="ltr"><span>Up</span>Klick</strong>
            {copy.sidebar.map((item, i) => {
              const Icon = sidebar[i] ?? Package;
              return <div key={item} data-selected={i === 1}><Icon aria-hidden />{item}</div>;
            })}
          </aside>
          <div className="pp-main">
            <div className="pp-head">
              <b>{copy.productsTitle}</b>
              <button type="button" className="fb-primary" onClick={onStartNow}>{copy.addProductBtn}</button>
            </div>
            <div className="pp-products">
              {copy.products.map((product, i) => {
                const recurring = i === 4;
                const enabled = modes[recurring ? 1 : 0];
                const highlighted = enabled && !modes[recurring ? 0 : 1];
                const Icon = recurring ? Users : CalendarDays;
                return (
                  <motion.div key={product.name} className="pp-product" data-tone={product.tone}
                    animate={{ opacity: enabled ? 1 : 0.52 }} whileHover="hover" variants={{ hover: { y: -2, opacity: 1 } }}>
                    <motion.i className="pp-glow" animate={{ opacity: highlighted ? 1 : 0 }} aria-hidden />
                    <div className="pp-thumb">
                      {thumbnails[i] ? (
                        <img src={thumbnails[i]} alt="" loading="lazy" decoding="async" width="400" height="250" />
                      ) : <Icon aria-hidden strokeWidth={2.1} />}
                    </div>
                    <b>{product.name}</b>
                    <strong dir="ltr">{product.price}</strong>
                    <div className="pp-meta">
                      <span>{product.tag}</span>
                      <button type="button" aria-label={product.name} aria-expanded={detail === i}
                        onBlur={() => setDetail(undefined)} onClick={() => setDetail(detail === i ? undefined : i)}>
                        <Ellipsis aria-hidden />
                      </button>
                    </div>
                    <AnimatePresence>
                      {detail === i && (
                        <motion.div className="pp-detail" initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                          {recurring ? copy.recurringLabel : copy.oneTimeLabel}
                        </motion.div>
                      )}
                    </AnimatePresence>
                    <span className="pp-shine" aria-hidden>
                      <motion.span initial={{ x: '-100%' }} variants={{ hover: { x: '100%' } }} transition={{ duration: 0.5 }} />
                    </span>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </div>
        <div className="pp-checkout">
          <b><ShoppingCart aria-hidden />{copy.checkoutOptionsLabel}</b>
          {[copy.oneTimeLabel, copy.recurringLabel].map((label, i) => (
            <button key={label} type="button" aria-pressed={modes[i]}
              onClick={() => setModes(old => old.map((enabled, j) => i === j ? !enabled : enabled))}>
              <span>
                <motion.span animate={{ opacity: modes[i] ? 1 : 0, scale: modes[i] ? 1 : 0.6 }} transition={spring}>
                  <Check strokeWidth={3} aria-hidden />
                </motion.span>
              </span>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="pp-base" aria-hidden />
    </motion.div>
  );
}

function PaymentOptions({ copy, active, select, running, revealed, rtl }: {
  copy: Copy; active: Group; select: (group: Group) => void; running: boolean; revealed: boolean; rtl: boolean;
}) {
  const [connected, setConnected] = useState(false);
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!connected) return;
    const timer = window.setTimeout(() => setConnected(false), 2200);
    return () => window.clearTimeout(timer);
  }, [connected]);

  const offsetX = rtl ? -24 : 24;
  return (
    <motion.div className="pp-options" initial={{ opacity: 0, x: offsetX }}
      animate={revealed ? { opacity: 1, x: 0 } : { opacity: 0, x: offsetX }}
      transition={{ delay: 0.18, duration: 0.52, ease }}>
      <motion.div className="pp-panel" animate={{ y: running ? [0, -5, 0] : 0 }}
        transition={running ? { duration: 6, repeat: Infinity, ease: 'easeInOut' } : { duration: 0 }}
        onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}
        onFocus={() => setFocused(true)} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false); }}>
        <div className="pp-heading">
          <ShieldCheck aria-hidden />
          <div><b>{copy.paymentCardTitle}</b><p>{copy.paymentCardSubtitle}</p></div>
        </div>
        <div className="pp-tabs" role="group" aria-label={copy.paymentCardTitle}>
          {copy.paymentTabs.map(({ id, label }) => {
            const Icon = tabIcons[id];
            return (
              <button key={id} type="button" aria-pressed={active === id} onClick={() => { select(id); setConnected(false); }}>
                {active === id && <motion.span className="fb-primary" layoutId="payment-tab" transition={spring} />}
                <Icon aria-hidden />{label}
              </button>
            );
          })}
          {running && !hover && !focused && (
            <div className="pp-track" aria-hidden>
              <motion.div className="pp-cursor"
              animate={{ x: [13, 13, 51, 51, 87, 87, 13].map(pos => (rtl ? -pos : pos) + '%') }}
              transition={{ duration: 8.4, repeat: Infinity, ease: 'easeInOut', times: [0, 0.12, 0.27, 0.45, 0.6, 0.85, 1] }}>
              <motion.span animate={{ scale: [1, 0.88, 1, 1] }}
                transition={{ times: [0, 0.05, 0.12, 1], duration: 2.8, repeat: Infinity }}>
                <MousePointer2 fill="currentColor" />
              </motion.span>
              </motion.div>
            </div>
          )}
        </div>
        <div className="pp-list">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.div key={active} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
              {copy.paymentMethods.map(({ group, title, sub }) => (
                <div className="pp-method" key={title} data-highlight={group === active}>
                  <Check aria-hidden strokeWidth={3.5} />
                  <span><b>{title}</b> <bdi>({sub})</bdi></span>
                </div>
              ))}
            </motion.div>
          </AnimatePresence>
        </div>
        <button type="button" className="pp-connect fb-primary" onClick={() => setConnected(true)} aria-live="polite">
          <motion.span key={String(connected)} initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }} transition={{ ...spring, damping: 17 }}>
            {connected ? <><Check aria-hidden />{copy.connectedLabel}</> : <><Lock aria-hidden />{copy.connectPaymentBtn}</>}
          </motion.span>
        </button>
      </motion.div>
    </motion.div>
  );
}

type Props = { copy: Copy; onStartNow: () => void; onWatchDemo: () => void; rtl: boolean };

export const ProductsPaymentsSection = memo(function ProductsPaymentsSection({ rtl, ...props }: Props) {
  const [active, setActive] = useState<Group>('mena');
  const { copy } = props;
  const group = useId();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const revealed = useGuaranteedReveal(ref);
  const reduced = useReducedMotion();
  return (
    <LayoutGroup id={group}>
      <section className="olp-band" id="payments" aria-labelledby="olp-payments-title">
        <div className="lp-container">
          <div className="fb-layout">
            <Editorial {...props} section="payments" icons={features} />
            <div ref={ref}>
              <TiltScene running={inView && !reduced} className="pp-scene">
                <Laptop copy={copy} onStartNow={props.onStartNow} revealed={revealed} />
                <PaymentOptions copy={copy} active={active} select={setActive} running={inView && !reduced} revealed={revealed} rtl={rtl} />
              </TiltScene>
            </div>
          </div>
          <PaymentBrandStrip active={active} globalTitle={copy.stripGlobalTitle} menaTitle={copy.stripMenaTitle}
            personalTitle={copy.stripPersonalTitle} personalDesc={copy.stripPersonalDesc} />
        </div>
      </section>
    </LayoutGroup>
  );
});
