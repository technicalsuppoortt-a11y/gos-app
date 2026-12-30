import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { AdminTrialSignupModal } from '../landing/AdminTrialSignupModal';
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

export const OfficialLandingPage: React.FC = () => {
  const language = useSelector((state: RootState) => state.ui.language);
  const official = useMemo(() => getOfficialLandingCopy(language), [language]);
  const baseCopy = useMemo(() => landingContent[language] ?? landingContent.en, [language]);
  const wlBundle = useMemo(() => whiteLabelContent[language] ?? whiteLabelContent.en, [language]);

  const dir = language === 'ar' ? 'rtl' : 'ltr';
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [activeId, setActiveId] = useState('marketing');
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
    const nodes = Array.from(root.querySelectorAll<HTMLElement>('.lp-reveal, .lp-stagger'));
    const revealAll = () => nodes.forEach(node => node.classList.add('is-drawn'));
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
            entry.target.classList.add('is-drawn');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0, rootMargin: '0px 0px -24px 0px' },
    );
    nodes.forEach(node => observer.observe(node));
    return () => observer.disconnect();
  }, [language]);

  // Active scroll-spy for sticky navbar links.
  const sectionIds = useMemo(
    () => [
      ...official.nav.links.map(l => l.id),
      ...official.nav.extraLinks.map(l => l.id),
    ],
    [official.nav.links, official.nav.extraLinks],
  );

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) setActiveId(entry.target.id);
        });
      },
      { rootMargin: '-28% 0px -56% 0px' },
    );
    sectionIds.forEach(id => {
      const node = document.getElementById(id);
      if (node) observer.observe(node);
    });
    return () => observer.disconnect();
  }, [sectionIds]);

  const footerNavLinks = useMemo(
    () => [...official.nav.links, ...official.nav.extraLinks],
    [official.nav.links, official.nav.extraLinks],
  );

  return (
    <MotionConfig reducedMotion="user">
      <div ref={rootRef} className="lp olp landing-page" dir={dir} lang={language}>
        <OfficialNavbar
          copy={official.nav}
          activeId={activeId}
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
          <MergedProblemSection copy={baseCopy} opportunity={wlBundle.s2} />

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
          <LiveMobileAiDemo copy={baseCopy} channelCopy={wlBundle.demoChannels} />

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
          <RealResultsSection copy={baseCopy} upgrade={wlBundle.resultsUpgrade} onStartNow={openTrial} />
        </main>

        <OfficialFooter
          footerCopy={official.footer}
          navLinks={footerNavLinks}
          language={language}
          loginUrl="/login"
          onStartNow={openTrial}
        />

        {videoOpen && <OfficialVideoModal copy={baseCopy} onClose={closeVideo} />}
        <AdminTrialSignupModal
          open={trialOpen}
          onClose={closeTrial}
          copy={wlBundle.trialModal}
          loginUrl="/login"
          language={language}
        />
        <OfficialScrollTop label={baseCopy.nav.top} />
      </div>
    </MotionConfig>
  );
};

export default OfficialLandingPage;
