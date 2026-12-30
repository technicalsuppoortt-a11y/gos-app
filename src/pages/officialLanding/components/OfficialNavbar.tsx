import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, ChevronDown, Menu, X } from 'lucide-react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../../store';
import { ThemeToggle } from '../../../components/ui/ThemeToggle';
import { LanguageSwitcher } from '../../../components/ui/LanguageSwitcher';
import type { OfficialLandingCopy, OfficialNavLink } from '../locales';
import { prefersReducedMotion } from '../sections/commerceMotion';

export const OfficialNavbar = memo(function OfficialNavbar({
  copy,
  loginUrl,
  onStartNow,
}: {
  copy: OfficialLandingCopy['nav'];
  loginUrl: string;
  onStartNow: () => void;
}) {
  const uiTheme = useSelector((state: RootState) => state.ui.theme);
  const [activeId, setActiveId] = useState('marketing');
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  const sectionIds = useMemo(
    () => [
      ...copy.links.map(l => l.id),
      ...copy.extraLinks.map(l => l.id),
    ],
    [copy.links, copy.extraLinks],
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

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        setMoreOpen(false);
      }
    };
    const onOutside = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onOutside);
    };
  }, []);

  const primaryDesktopLinks = copy.links.slice(0, 5);
  const secondaryDesktopLinks = copy.links.slice(5);
  const allMoreLinks: OfficialNavLink[] = [...secondaryDesktopLinks, ...copy.extraLinks];
  const allMobileLinks: OfficialNavLink[] = [...copy.links, ...copy.extraLinks];

  const scrollToSection = (event: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    event.preventDefault();
    setMobileOpen(false);
    setMoreOpen(false);
    document.getElementById(id)?.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  return (
    <header className={`olp-header${scrolled ? ' is-scrolled' : ''}`}>
      <div className="olp-header__beam" aria-hidden="true" />
      <div className="lp-container olp-header__inner">
        <a
          href="#top"
          className="olp-header__brand"
          aria-label="UpKlick"
          onClick={e => scrollToSection(e, 'top')}
        >
          <img
            src={uiTheme === 'dark' ? '/upclick-logo-light.svg' : '/upclick-logo.svg'}
            alt="UpKlick"
            width={136}
            height={38}
            decoding="async"
            fetchPriority="high"
          />
        </a>

        <nav className="olp-header__nav" aria-label={copy.ariaLabel}>
          {primaryDesktopLinks.map(link => {
            const isActive = activeId === link.id;
            return (
              <a
                key={link.id}
                href={`#${link.id}`}
                className={`olp-nav-link${isActive ? ' is-active' : ''}`}
                aria-current={isActive ? 'location' : undefined}
                onClick={e => scrollToSection(e, link.id)}
              >
                <span>{link.label}</span>
                {isActive && (
                  <motion.i
                    layoutId="olp-nav-spy"
                    className="olp-nav-link__bar"
                    transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                  />
                )}
              </a>
            );
          })}

          {secondaryDesktopLinks.map(link => {
            const isActive = activeId === link.id;
            return (
              <a
                key={link.id}
                href={`#${link.id}`}
                className={`olp-nav-link olp-nav-link--wide${isActive ? ' is-active' : ''}`}
                aria-current={isActive ? 'location' : undefined}
                onClick={e => scrollToSection(e, link.id)}
              >
                <span>{link.label}</span>
                {isActive && (
                  <motion.i
                    layoutId="olp-nav-spy"
                    className="olp-nav-link__bar"
                    transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                  />
                )}
              </a>
            );
          })}

          {/* Mid-laptop (1024px–1379px) compact "More" popover prevents 2-line wrapping */}
          <div className="olp-nav-more" ref={moreRef}>
            <button
              type="button"
              className={`olp-nav-more__btn${allMoreLinks.some(l => l.id === activeId) ? ' is-active' : ''}`}
              aria-expanded={moreOpen}
              aria-haspopup="menu"
              onClick={() => setMoreOpen(v => !v)}
            >
              <span>{copy.moreLabel}</span>
              <ChevronDown
                size={14}
                className={`olp-nav-more__chev${moreOpen ? ' is-open' : ''}`}
                aria-hidden="true"
              />
            </button>
            <AnimatePresence>
              {moreOpen && (
                <motion.div
                  role="menu"
                  initial={{ opacity: 0, y: 6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.97 }}
                  transition={{ duration: 0.16 }}
                  className="olp-nav-more__menu"
                >
                  {allMoreLinks.map(link => (
                    <a
                      key={link.id}
                      role="menuitem"
                      href={`#${link.id}`}
                      className={activeId === link.id ? 'is-active' : ''}
                      onClick={e => scrollToSection(e, link.id)}
                    >
                      {link.label}
                    </a>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </nav>

        <div className="olp-header__actions">
          <div className="olp-header__prefs">
            <ThemeToggle />
            <LanguageSwitcher triggerId="olp-lang-toggle" className="lp-lang-dropdown" />
          </div>
          <span className="olp-header__sep" aria-hidden="true" />
          <Link to={loginUrl} className="olp-header__login">
            {copy.login}
          </Link>
          <button
            type="button"
            id="olp-header-cta"
            className="lp-btn lp-btn--primary lp-btn--sm olp-header__cta"
            onClick={() => {
              setMobileOpen(false);
              onStartNow();
            }}
          >
            <span>{copy.cta}</span>
            <ArrowRight size={14} strokeWidth={2.4} className="lp-flip" aria-hidden="true" />
          </button>
          <button
            type="button"
            id="olp-mobile-toggle"
            className="olp-header__menu"
            aria-expanded={mobileOpen}
            aria-controls="olp-mobile-drawer"
            aria-label={mobileOpen ? copy.closeLabel : copy.menuLabel}
            onClick={() => setMobileOpen(v => !v)}
          >
            {mobileOpen ? <X size={19} /> : <Menu size={19} />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            id="olp-mobile-drawer"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="olp-mobile-drawer"
          >
            <div className="olp-mobile-drawer__links">
              {allMobileLinks.map((link, idx) => (
                <a
                  key={link.id}
                  href={`#${link.id}`}
                  className={activeId === link.id ? 'is-active' : ''}
                  onClick={e => scrollToSection(e, link.id)}
                >
                  <span className="olp-mobile-drawer__row">
                    <em dir="ltr">{String(idx + 1).padStart(2, '0')}</em>
                    <span>{link.label}</span>
                  </span>
                  <ArrowRight size={14} className="lp-flip" aria-hidden="true" />
                </a>
              ))}
            </div>
            <div className="olp-mobile-drawer__foot">
              <div className="olp-mobile-drawer__prefs">
                <ThemeToggle />
                <LanguageSwitcher />
              </div>
              <div className="olp-mobile-drawer__auth">
                <Link to={loginUrl} className="lp-btn lp-btn--ghost lp-btn--md" onClick={() => setMobileOpen(false)}>
                  {copy.login}
                </Link>
                <button
                  type="button"
                  className="lp-btn lp-btn--primary lp-btn--md"
                  onClick={() => {
                    setMobileOpen(false);
                    onStartNow();
                  }}
                >
                  <span>{copy.cta}</span>
                  <ArrowRight size={15} strokeWidth={2.4} className="lp-flip" aria-hidden="true" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
});
