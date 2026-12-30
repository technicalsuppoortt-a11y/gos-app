import React, { memo, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Check, Crown, Globe, ShieldCheck } from 'lucide-react';
import type { OfficialLandingCopy } from '../locales';
import { ease, useGuaranteedReveal } from './commerceMotion';

export const OfficialComparisonSection = memo(function OfficialComparisonSection({
  copy,
  onStartNow,
}: {
  copy: OfficialLandingCopy['compare'];
  onStartNow: () => void;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const revealed = useGuaranteedReveal(shellRef);
  const totalOtherMonthly = useMemo(
    () => copy.rows.reduce((sum, row) => sum + row.monthlyUsd, 0),
    [copy.rows],
  );

  const formattedTotal = useMemo(
    () => `$${totalOtherMonthly.toLocaleString('en-US')}+`,
    [totalOtherMonthly],
  );

  return (
    <section className="olp-cmp-section" id="compare" aria-labelledby="olp-cmp-title">
      <div className="lp-container">
        <motion.div
          ref={shellRef}
          className="olp-cmp-shell"
          initial={{ opacity: 0, y: 22 }}
          animate={revealed ? { opacity: 1, y: 0 } : { opacity: 0, y: 22 }}
          transition={{ duration: 0.5, ease }}
        >
          <div className="olp-cmp-head">
            <span className="lp-badge lp-badge--light">{copy.badge}</span>
            <h2 id="olp-cmp-title">{copy.title}</h2>
            <p>{copy.subtitle}</p>
          </div>

          <div className="olp-cmp-scroll">
            <div className="olp-cmp-table" role="table" aria-labelledby="olp-cmp-title">
              <div className="olp-cmp-thead" role="row">
                <div role="columnheader">{copy.colFeature}</div>
                <div role="columnheader">{copy.colReplaces}</div>
                <div role="columnheader">{copy.colOther}</div>
                <div role="columnheader" style={{ textAlign: 'center' }}>
                  <span className="olp-cmp-brand-pill">
                    <img src="/upclick-mark.svg" alt="" width={16} height={17} loading="lazy" decoding="async" />
                    <span dir="ltr">{copy.colPlatform}</span>
                  </span>
                </div>
              </div>

              <div role="rowgroup" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {copy.rows.map(row => {
                  const isFeatured = row.id === 'domains' || row.id === 'social-minichat';
                  return (
                    <div
                      key={row.id}
                      role="row"
                      className={`olp-cmp-row${isFeatured ? ' is-featured' : ''}`}
                    >
                      <div role="cell" className="olp-cmp-feat">
                        <b>{row.feature}</b>
                        {row.highlightNote && (
                          <span className="olp-cmp-highlight-note">
                            <Globe size={11} style={{ flexShrink: 0 }} aria-hidden="true" />
                            <span>{row.highlightNote}</span>
                          </span>
                        )}
                      </div>

                      <div role="cell">
                        {row.replaces.length > 0 ? (
                          <ul className="olp-cmp-badges" aria-label={row.replaces.map(b => b.name).join(', ')}>
                            {row.replaces.map(item => (
                              <li
                                key={item.id}
                                style={{ '--brand-c': item.color } as React.CSSProperties}
                              >
                                <i dir="ltr">{item.short}</i>
                                <span dir="ltr">{item.name}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <span className="olp-cmp-brand-pill" style={{ fontSize: 10.5, padding: '4px 10px' }}>
                            <Crown size={12} aria-hidden="true" />
                            <span dir="ltr">{copy.colPlatform}</span>
                          </span>
                        )}
                      </div>

                      <div role="cell" className="olp-cmp-cost" dir="ltr">
                        {row.otherCostLabel}
                      </div>

                      <div role="cell" className="olp-cmp-upklick">
                        <span className="olp-cmp-check" aria-label={copy.includedLabel}>
                          <Check size={14} strokeWidth={3.2} />
                        </span>
                        {row.upklickPill && (
                          <span className="olp-cmp-pill">{row.upklickPill}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="olp-cmp-total">
            <div className="olp-cmp-total__label">
              <b>{copy.overallLabel}</b>
              <small>
                <ShieldCheck size={12} style={{ display: 'inline', marginInlineEnd: 4, verticalAlign: '-2px' }} aria-hidden="true" />
                {copy.overallNote} · {copy.trialPill}
              </small>
            </div>
            <div className="olp-cmp-total__nums" dir="ltr">
              <s>{formattedTotal} /mo</s>
              <span>
                <strong>{copy.overallPrice}</strong>
                <em>{copy.overallPeriod}</em>
              </span>
            </div>
          </div>

          <div className="olp-cmp-cta">
            <button type="button" className="olp-btn-primary" onClick={onStartNow}>
              <span>{copy.cta}</span>
              <ArrowRight size={16} strokeWidth={2.5} className="lp-flip" aria-hidden="true" />
            </button>
          </div>
        </motion.div>
      </div>
    </section>
  );
});
