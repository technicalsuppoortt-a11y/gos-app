import { useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ease, useGuaranteedReveal } from '../sections/commerceMotion';

export function MetaInfinityMark({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 36 22" width={size} height={Math.round(size * 0.61)} aria-hidden="true">
      <path
        d="M10.2 17.5c-3.5 0-6.2-2.7-6.2-6.5S6.7 4.5 10.2 4.5c3 0 5.1 2.2 7.8 6.5 2.7 4.3 4.8 6.5 7.8 6.5 3.5 0 6.2-2.7 6.2-6.5S29.3 4.5 25.8 4.5c-2.6 0-4.6 1.7-6.8 5"
        fill="none"
        stroke="#0081FB"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SocialIconTile({ channel }: { channel: 'fb' | 'ig' | 'wa' | 'ms' }) {
  if (channel === 'fb') {
    return (
      <span className="olp-social-tile is-fb" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="19" height="19">
          <circle cx="12" cy="12" r="11" fill="#1877F2" />
          <path
            fill="#fff"
            d="M13.5 19v-6.3h2.1l.3-2.5h-2.4V8.6c0-.7.2-1.2 1.2-1.2h1.3V5.2c-.2 0-1-.1-1.9-.1-1.9 0-3.2 1.2-3.2 3.3v1.8H8.8v2.5h2.1V19h2.6Z"
          />
        </svg>
      </span>
    );
  }
  if (channel === 'ig') {
    return (
      <span className="olp-social-tile is-ig" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="19" height="19">
          <defs>
            <radialGradient id="olp-ig-grad" cx="30%" cy="107%" r="150%">
              <stop offset="0%" stopColor="#FDF497" />
              <stop offset="45%" stopColor="#FD5949" />
              <stop offset="65%" stopColor="#D6249F" />
              <stop offset="95%" stopColor="#285AEB" />
            </radialGradient>
          </defs>
          <rect x="2" y="2" width="20" height="20" rx="6" fill="url(#olp-ig-grad)" />
          <rect x="5.5" y="5.5" width="13" height="13" rx="4" fill="none" stroke="#fff" strokeWidth="1.8" />
          <circle cx="12" cy="12" r="3.1" fill="none" stroke="#fff" strokeWidth="1.8" />
          <circle cx="16.2" cy="7.8" r="1" fill="#fff" />
        </svg>
      </span>
    );
  }
  if (channel === 'wa') {
    return (
      <span className="olp-social-tile is-wa" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="19" height="19">
          <path fill="#25D366" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Z" />
          <path
            fill="#fff"
            d="M17.3 14.4c-.3-.1-1.7-.8-1.9-.9-.3-.1-.5-.1-.7.1l-.9 1.1c-.2.2-.3.2-.6.1a7.6 7.6 0 0 1-3.8-3.3c-.3-.5.3-.5.8-1.5.1-.2 0-.4 0-.5l-.9-2c-.2-.6-.5-.5-.7-.5h-.6a1.1 1.1 0 0 0-.8.4 3.3 3.3 0 0 0-1 2.5 5.9 5.9 0 0 0 1.2 3.1 13.2 13.2 0 0 0 5.1 4.5c1.9.8 2.6.9 3.6.7a3 3 0 0 0 2-1.4 2.4 2.4 0 0 0 .2-1.4c-.1-.1-.3-.2-.6-.4Z"
          />
        </svg>
      </span>
    );
  }
  return (
    <span className="olp-social-tile is-ms" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="19" height="19">
        <defs>
          <linearGradient id="olp-ms-grad" x1="0" y1="1" x2="1" y2="0">
            <stop stopColor="#0099FF" />
            <stop offset="0.6" stopColor="#A033FF" />
            <stop offset="1" stopColor="#FF5280" />
          </linearGradient>
        </defs>
        <path
          fill="url(#olp-ms-grad)"
          d="M12 2C6.4 2 2 6.1 2 11.7c0 2.9 1.2 5.4 3.1 7.2.2.1.3.3.3.6v1.7c0 .6.6.9 1.1.7l2-.9c.2-.1.4-.1.5 0 .9.2 1.9.4 2.9.4 5.6 0 10-4.1 10-9.7S17.6 2 12 2Z"
        />
        <path
          fill="#fff"
          d="m6.8 14.5 2.9-4.7a1.5 1.5 0 0 1 2.2-.4l2.3 1.8c.2.1.5.1.7 0l3.2-2.4c.4-.3 1 .2.7.6l-2.9 4.7a1.5 1.5 0 0 1-2.2.4l-2.3-1.8a.6.6 0 0 0-.7 0l-3.2 2.4c-.4.3-1-.2-.7-.6Z"
        />
      </svg>
    </span>
  );
}

/** Global & MENA payment brand wordmarks for Products & Payments bottom strip. */
export function PaymentBrandStrip({
  active,
  globalTitle,
  menaTitle,
  personalTitle,
  personalDesc,
}: {
  active: 'global' | 'mena' | 'personal';
  globalTitle: string;
  menaTitle: string;
  personalTitle: string;
  personalDesc: string;
}) {
  const stripRef = useRef<HTMLDivElement>(null);
  const revealed = useGuaranteedReveal(stripRef);
  const highlight = (id: typeof active) => (
    <AnimatePresence>
      {active === id && (
        <motion.i aria-hidden className="pp-zone" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          exit={{ opacity: 0 }} transition={{ duration: 0.25 }} />
      )}
    </AnimatePresence>
  );
  return (
    <motion.div ref={stripRef} className="olp-pay-strip" initial={{ opacity: 0, y: 15 }}
      animate={revealed ? { opacity: 1, y: 0 } : { opacity: 0, y: 15 }}
      transition={{ duration: 0.45, delay: 0.12, ease }}>
      <div className="olp-pay-strip__group">
        {highlight('global')}
        <span className="olp-pay-strip__label">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
            <ellipse cx="12" cy="12" rx="4.2" ry="9.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <line x1="2.5" y1="12" x2="21.5" y2="12" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          <b>{globalTitle}</b>
        </span>
        <div className="olp-pay-logos" dir="ltr">
          <span className="olp-pay-badge is-visa">VISA</span>
          <span className="olp-pay-badge is-mc" aria-label="Mastercard">
            <svg viewBox="0 0 32 20" width="26" height="16" aria-hidden="true">
              <circle cx="11.5" cy="10" r="8" fill="#EB001B" />
              <circle cx="20.5" cy="10" r="8" fill="#F79E1B" fillOpacity="0.92" />
            </svg>
          </span>
          <span className="olp-pay-badge is-amex">AMEX</span>
          <span className="olp-pay-badge is-paypal">
            <strong>Pay</strong>
            <em>Pal</em>
          </span>
          <span className="olp-pay-badge is-apple" aria-label="Apple Pay">
            <svg viewBox="0 0 18 21" width="14" height="16" fill="currentColor" aria-hidden>
              <path d="M12.9 0C13 2.7 11.3 4.6 9 4.7 8.8 2.4 10.8.3 12.9 0ZM17 6.9c-3.7 2.4-3 6 .5 7.7-.6 2.2-2.7 6-4.7 6-1.4 0-2.2-.9-3.8-.9-1.5 0-2.5.9-3.7.9C3.1 20.6.3 15.1.3 11.3.3 7.4 2.6 5 5.7 5 7 5 8.2 6 9 6c1.1 0 2.3-1 4.1-1 1.6 0 2.9.6 3.9 1.9Z"/>
            </svg>Pay
          </span>
          <span className="olp-pay-badge is-gpay">
            <b style={{ color: '#4285F4' }}>G</b> Pay
          </span>
        </div>
      </div>


      <div className="olp-pay-strip__group">
        {highlight('mena')}
        <span className="olp-pay-strip__label">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path d="M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21Z" fill="none" stroke="currentColor" strokeWidth="1.8" />
            <circle cx="12" cy="9.5" r="2.4" fill="currentColor" />
          </svg>
          <b>{menaTitle}</b>
        </span>
        <div className="olp-pay-logos" dir="ltr">
          <span className="olp-pay-badge is-stc">
            <strong>stc</strong> pay
          </span>
          <span className="olp-pay-badge is-urpay">urpay</span>
          <span className="olp-pay-badge is-fawry">Fawry</span>
          <span className="olp-pay-badge is-meeza" dir="rtl" lang="ar">ميزة</span>
          <span className="olp-pay-badge is-mada">
            <i /> mada
          </span>
        </div>
      </div>


      <div className="olp-pay-strip__personal">
        {highlight('personal')}
        <span className="olp-pay-strip__bank-ico" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18">
            <path d="M3 10 12 4l9 6H3Z" fill="currentColor" />
            <path d="M5 12h2v6H5zm6 0h2v6h-2zm6 0h2v6h-2zM3 19h18v2H3z" fill="currentColor" opacity="0.88" />
          </svg>
        </span>
        <div>
          <b>{personalTitle}</b>
          <small>{personalDesc}</small>
        </div>
      </div>
    </motion.div>
  );
}
