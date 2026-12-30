import React, { Suspense, lazy, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { landingContent } from '../landing/landing-content';
import { whiteLabelContent } from '../landing/white-label/white-label-content';
import { OfficialArchitecture } from './sections/OfficialArchitecture';
import {
  LiveMobileAiDemo,
  MergedProblemSection,
  RealResultsSection,
} from '../landing/LandingUpgradeSections';
import '../landing/landing.css';
import '../landing/launch-brand-preview.css';
import '../landing/landing-sections-polish.css';
import '../landing/landing-upgrade.css';
import './official-landing.css';
import { getOfficialLandingCopy } from './locales';
import { OfficialNavbar } from './components/OfficialNavbar';
import {
  OfficialFooter,
  OfficialHeroSection,
  OfficialScrollTop,
  OfficialSolutionSection,
  OfficialVideoModal,
} from './components/OfficialHeroAndFoundation';
import { MarketingSuiteSection } from './sections/MarketingSuiteSection';
import { FunnelsBookingSection } from './sections/FunnelsBookingSection';
import { ProductsPaymentsSection } from './sections/ProductsPaymentsSection';
import { AiSalesMeetingSection } from './sections/AiSalesMeetingSection';
import { AiBusinessManagerSection } from './sections/AiBusinessManagerSection';
import { OfficialComparisonSection } from './sections/OfficialComparisonSection';
import { ProfitCalculatorSection } from './sections/ProfitCalculatorSection';
import { OfficialPricingFaqSection } from './sections/OfficialPricingFaqSection';
import { revealMargin } from './sections/commerceMotion';

const LazyAdminTrialSignupModal = lazy(() =>
  import('../landing/AdminTrialSignupModal').then(m => ({ default: m.AdminTrialSignupModal })),
);
const MemoMergedProblemSection = memo(MergedProblemSection);
const MemoLiveMobileAiDemo = memo(LiveMobileAiDemo);
const MemoRealResultsSection = memo(RealResultsSection);

export const OfficialLandingPage: React.FC = () => {
  const { hash } = useLocation();
  const language = useSelector((state: RootState) => state.ui.language);
  const official = useMemo(() => getOfficialLandingCopy(language), [language]);
  const baseCopy = useMemo(() => landingContent[language] ?? landingContent.en, [language]);
  const wlBundle = useMemo(() => whiteLabelContent[language] ?? whiteLabelContent.en, [language]);

  const dir = language === 'ar' ? 'rtl' : 'ltr';
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [videoOpen, setVideoOpen] = useState(false);
  const [trialOpen, setTrialOpen] = useState(false);

  const openTrial = useCallback(() => {
    const pricing = document.getElementById('pricing');
    if (pricing) {
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      pricing.scrollIntoView({
        behavior: reduced ? 'auto' : 'smooth',
        block: 'start',
      });
      return;
    }
    setTrialOpen(true);
  }, []);
  const closeTrial = useCallback(() => setTrialOpen(false), []);
  const openVideo = useCallback(() => setVideoOpen(true), []);
  const closeVideo = useCallback(() => setVideoOpen(false), []);

  // The registration link can arrive before the route or its fonts have loaded.
  useLayoutEffect(() => {
    if (hash !== '#pricing') return;
    const pricing = rootRef.current?.querySelector('#pricing');
    if (!pricing) return;
    const controller = new AbortController();
    const stop = () => controller.abort();
    const align = () => {
      if (!controller.signal.aborted) pricing.scrollIntoView({ block: 'start', behavior: 'instant' });
    };
    for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
      window.addEventListener(event, stop, { passive: true, signal: controller.signal });
    }
    align();
    void document.fonts.ready.then(() => {
      align();
      stop();
    });
    return stop;
  }, [hash]);

  useEffect(() => {
    document.title = official.meta.title;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'description';
      document.head.appendChild(meta);
    }
    meta.content = official.meta.description;
  }, [official.meta.title, official.meta.description]);

  // Reveal reused `/` sections (.lp-reveal / .lp-stagger) cleanly without touching `/` files.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const nodes = Array.from(root.querySelectorAll<HTMLElement>('.lp-reveal, .lp-stagger, .olp-architecture'));
    const markNode = (node: Element) => {
      node.classList.add('is-in', 'is-drawn');
    };
    const revealAll = () => nodes.forEach(markNode);
    if (
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      revealAll();
      return;
    }
    const observer = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            markNode(entry.target);
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: revealMargin },
    );
    nodes.forEach(node => observer.observe(node));
    return () => observer.disconnect();
  }, [language]);

  const footerNavLinks = useMemo(
    () => [...official.nav.links, ...official.nav.extraLinks],
    [official.nav.links, official.nav.extraLinks],
  );

  return (
    <MotionConfig reducedMotion="user">
      <div ref={rootRef} className="lp olp landing-page" dir={dir} lang={language}>
        <OfficialNavbar
          copy={official.nav}
          loginUrl="/login"
          onStartNow={openTrial}
        />

        <main>
          {/* Cloned Foundation: Hero + Orbit/Nova/Peak White-Label Transformation Showcase */}
          <OfficialHeroSection
            copy={baseCopy}
            whiteLabel={wlBundle}
            language={language}
            onStartNow={openTrial}
          />

          {/* Cloned Foundation: Problem & Opportunity */}
          <MemoMergedProblemSection copy={baseCopy} opportunity={wlBundle.s2} />

          {/* Cloned Foundation: AI Follow-Up System Diagram */}
          <OfficialSolutionSection copy={baseCopy} />

          {/* NEW #2: Marketing Suite (3x3 Interactive Grid + Laptop + Automation + Mini Chat + Meta Ads + 5-Stage Strip) */}
          <MarketingSuiteSection copy={official.marketing} rtl={dir === 'rtl'} />

          {/* NEW #3: Websites, Funnels & Booking (Builder + Steps + Booking Widget) */}
          <FunnelsBookingSection
            copy={official.funnels}
            onStartNow={openTrial}
            onWatchDemo={openVideo}
          />

          {/* NEW #4: Products, Payments & Checkout (Storefront + Global/MENA/Personal Segmented Tabs + Logo Strip) */}
          <ProductsPaymentsSection
            rtl={dir === 'rtl'}
            copy={official.payments}
            onStartNow={openTrial}
            onWatchDemo={openVideo}
          />

          {/* Cloned Foundation: Live 4-Channel AI Follow-Up Phone Demo */}
          <MemoLiveMobileAiDemo copy={baseCopy} channelCopy={wlBundle.demoChannels} />

          {/* NEW #5: Live AI Sales Meeting (Ad Campaign -> Live Video Call + AI Co-Pilot Checklist) */}
          <AiSalesMeetingSection
            copy={official.salesMeeting}
            onStartNow={openTrial}
            onWatchDemo={openVideo}
          />

          {/* NEW #6: AI Business Manager (Status Bar + Central Violet Hub + 5 Stages + Interactive Prompt Bar) */}
          <AiBusinessManagerSection copy={official.aiManager} onStartNow={openTrial} />

          {/* UPGRADED #7: Comparison Table (Expanded 6-Registrar Domains + New Social/Mini Chat Row + Exact Sum) */}
          <OfficialComparisonSection copy={official.compare} onStartNow={openTrial} />

          {/* Cloned Foundation: 5-Pillar White-Label Architecture Tabs */}
          <OfficialArchitecture copy={wlBundle} labels={official.architectureTabs} />

          {/* NEW #8: WHAT YOU KEEP Interactive Profit Calculator (Re-themed to Violet Indigo + SaaS Tiers) */}
          <ProfitCalculatorSection language={language} copy={official.calculator} onStartNow={openTrial} />

          {/* REPLACED #9: 4 Powerful Plans (with Dynamic Agency Sub-Accounts Dropdown) + Preserved FAQ */}
          <OfficialPricingFaqSection copy={official.pricing} onStartNow={openTrial} />

          {/* Cloned Foundation: Real Results */}
          <MemoRealResultsSection copy={baseCopy} upgrade={wlBundle.resultsUpgrade} onStartNow={openTrial} />
        </main>

        <OfficialFooter
          footerCopy={official.footer}
          navLinks={footerNavLinks}
          language={language}
          loginUrl="/login"
          onStartNow={openTrial}
        />

        {videoOpen && <OfficialVideoModal copy={baseCopy} onClose={closeVideo} />}
        {trialOpen && (
          <Suspense fallback={null}>
            <LazyAdminTrialSignupModal
              open={trialOpen}
              onClose={closeTrial}
              copy={wlBundle.trialModal}
              loginUrl="/login"
              language={language}
            />
          </Suspense>
        )}
        <OfficialScrollTop label={baseCopy.nav.top} />
      </div>
    </MotionConfig>
  );
};

export default OfficialLandingPage;
