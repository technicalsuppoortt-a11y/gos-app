import { useUILanguage, localizeNode } from '../i18n/display';
import React, { useLayoutEffect, useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../store';
import i18n from '../i18n/i18n';
import { storageSet } from '../utils/browserStorage';
import { usePhoenixBrand } from '../backend/phoenixBrand';
import './phoenix-brand.css';
import { bindCapturedBrandColors } from '../branding/themeColors';
import { normalizeDashboardModeColors, resolveDashboardBrandTokens } from '../branding/dashboardBrandTokens';
import fontCatalog from '../branding/brandFontCatalog.json';
import { useWorkspacePreferences } from '../backend/workspacePreferences';
import { workspaceTheme } from '../branding/workspaceTheme';
import { WorkspaceCustomization } from './WorkspaceCustomization';
import { isLandingBrandContext, isLaunchBrandPreview } from '../branding/launchBrandPreview';
import { isPreviewLoaderPath } from '../branding/preloaderBrand';

interface ThemeProviderProps {
  children: React.ReactNode;
  publicPage?: boolean;
  routePathname?: string;
  isolatedPreview?: boolean;
}

let brandCssLoaded = false;
function ensureBrandCssLoaded() {
  if (brandCssLoaded) return;
  brandCssLoaded = true;
  void ('CSSScopeRule' in window ? import('./phoenix-brand-scoped.css') : import('./phoenix-brand-generated.css'));
}

export const ThemeProvider: React.FC<ThemeProviderProps> = ({ children, publicPage, routePathname, isolatedPreview }) => (
  <WorkspaceCustomization publicPage={publicPage} routePathname={routePathname} isolatedPreview={isolatedPreview}>
    <ThemeTokenSync publicPage={publicPage} routePathname={routePathname} isolatedPreview={isolatedPreview} />
    <ThemeContent>{children}</ThemeContent>
  </WorkspaceCustomization>
);

const ThemeContent: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  useUILanguage();
  return localizeNode(children);
};

const ThemeTokenSync: React.FC<{ publicPage?: boolean; routePathname?: string; isolatedPreview?: boolean }> = ({
  publicPage,
  routePathname,
  isolatedPreview,
}) => {
  const rawUiTheme = useSelector((state: RootState) => state.ui.theme);
  const language = useSelector((state: RootState) => state.ui.language);
  const phoenixTheme = usePhoenixBrand()?.brand.theme;
  const { effective, hasWorkspaceTheme } = useWorkspacePreferences();
  const inLaunchBrandPreview = isLaunchBrandPreview();
  const isIsolatedPreviewRoute =
    isolatedPreview ?? isPreviewLoaderPath(routePathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/'));
  const theme: 'light' | 'dark' =
    inLaunchBrandPreview && (effective.mode === 'light' || effective.mode === 'dark')
      ? effective.mode
      : rawUiTheme;
  const palette = 'violet' as const;
  const themeBrightness = !isIsolatedPreviewRoute && Number.isFinite(effective.themeBrightness)
    ? Math.max(-40, Math.min(40, Math.round(effective.themeBrightness!)))
    : 0;

  const workspace = useMemo(() => workspaceTheme(palette, themeBrightness), [palette, themeBrightness]);
  const defaultVioletTheme = useMemo(() => workspaceTheme('violet', 0), []);
  const allowPhoenix = isIsolatedPreviewRoute ? false : publicPage ? isLandingBrandContext() : !hasWorkspaceTheme;
  const usePhoenixDesign =
    (inLaunchBrandPreview || allowPhoenix) &&
    Boolean(phoenixTheme) &&
    phoenixTheme?.paletteId !== 'dashboard-default';
  const design = useMemo(
    () =>
      usePhoenixDesign && phoenixTheme
        ? phoenixTheme
        : phoenixTheme?.paletteId === 'dashboard-default' && (inLaunchBrandPreview || allowPhoenix)
          ? defaultVioletTheme
          : workspace,
    [usePhoenixDesign, phoenixTheme, inLaunchBrandPreview, allowPhoenix, defaultVioletTheme, workspace],
  );
  const customWorkspace = design === workspace && themeBrightness !== 0;
  const isCustomBrand = (customWorkspace || usePhoenixDesign) && design.paletteId !== 'dashboard-default';

  const weights: Record<string, number[]> = { ...fontCatalog.latin, ...fontCatalog.arabic };
  const fontFamiliesKey = [...new Set(Object.values(design.typography))]
    .filter(name => weights[name])
    .map(name => `family=${encodeURIComponent(name).replaceAll('%20', '+')}:wght@${weights[name]!.join(';')}`)
    .join('&');

  // 1. Lightweight CSS custom property & attribute updates (< 0.2ms; zero DOM tree walk or React child re-render).
  useLayoutEffect(() => {
    const root = document.documentElement;
    const set = (key: string, value: string) => {
      const property = key.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase());
      root.style.setProperty('--gp-' + property, value);
    };
    if (isCustomBrand) {
      root.dataset.gpBrand = 'true';
      ensureBrandCssLoaded();
    } else {
      delete root.dataset.gpBrand;
    }
    if (design === workspace && customWorkspace) root.dataset.gpWorkspace = '';
    else delete root.dataset.gpWorkspace;

    const rawModeColors = design[theme] as Record<string, string>;
    const modeColors =
      !usePhoenixDesign
        ? rawModeColors
        : normalizeDashboardModeColors(rawModeColors, theme, design.light?.primary);
    for (const [key, value] of Object.entries(modeColors)) {
      if (typeof value === 'string' && CSS.supports('color', value)) set(key, value);
    }
    const resolvedTokens = resolveDashboardBrandTokens(modeColors, theme, {
      isWorkspacePalette: !usePhoenixDesign,
      lightPrimary: design.light?.primary,
      explicitShade: !usePhoenixDesign && themeBrightness !== 0,
    });
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isCustomBrand ? resolvedTokens.actionBg : '#7C3AED');
    }
    if (!usePhoenixDesign) {
      const workspaceGradients = (design as ReturnType<typeof workspaceTheme>).gradients[theme];
      for (const [key, value] of Object.entries(workspaceGradients)) {
        if (CSS.supports('background-image', value)) set(key, value);
      }
      if (
        customWorkspace &&
        resolvedTokens.actionBg.toLowerCase() !== (modeColors.buttonBackground || '').toLowerCase()
      ) {
        set('button-gradient', resolvedTokens.actionGradient);
        set('nav-gradient', resolvedTokens.actionGradient);
      }
    } else {
      set('nav-gradient', resolvedTokens.actionGradient);
      set('button-gradient', resolvedTokens.actionGradient);
    }
    set('action-bg', resolvedTokens.actionBg);
    set('action-hover', resolvedTokens.actionHover);
    set('on-action', resolvedTokens.onAction);
    set('action-gradient', resolvedTokens.actionGradient);
    set('button-background', resolvedTokens.buttonBackground);
    set('on-primary', resolvedTokens.onPrimary);
    set('on-brand', resolvedTokens.onBrand);
    set('accent-text', resolvedTokens.accentText);
    set('soft', resolvedTokens.soft);
    set('hover', resolvedTokens.hover);
    set('header-text', resolvedTokens.headerText);
    set('footer-text', resolvedTokens.footerText);

    const setSemantic = (name: string, val: string) => root.style.setProperty(name, val);
    setSemantic('--switch-bg-checked', resolvedTokens.actionBg);
    setSemantic('--switch-bg-checked-hover', resolvedTokens.actionHover);
    setSemantic('--switch-bg-unchecked', theme === 'dark' ? '#334155' : '#cbd5e1');
    setSemantic('--switch-bg-unchecked-hover', theme === 'dark' ? '#475569' : '#94a3b8');
    setSemantic('--switch-thumb', '#ffffff');
    setSemantic('--switch-thumb-checked', resolvedTokens.onAction);
    setSemantic('--switch-border', theme === 'dark' ? 'rgba(255, 255, 255, 0.18)' : 'rgba(15, 23, 42, 0.14)');
    setSemantic('--hover-bg', resolvedTokens.soft);
    setSemantic('--hover-text', resolvedTokens.accentText);
    setSemantic('--border-color', modeColors.border || (theme === 'dark' ? '#2d3558' : '#cbd5e1'));

    const font = (value: string) => `"${value.replace(/["\\]/g, '')}", sans-serif`;
    set('body-font', font(language === 'ar' ? design.typography.arabic : design.typography.body));
    set('heading-font', font(language === 'ar' ? design.typography.arabic : design.typography.heading));
    set('arabic-font', font(design.typography.arabic));
    set('radius', `${design.appearance.radius}px`);
    set('button-radius', design.buttons.shape === 'pill' ? '999px' : design.buttons.shape === 'square' ? '0px' : `${design.appearance.radius}px`);
    root.dataset.gpButtons = design.buttons.variant;
    set('shadow', design.appearance.shadow === 'none' ? 'none' : '0 4px 18px color-mix(in srgb, var(--gp-text) 7%, transparent)');
  }, [customWorkspace, design, isCustomBrand, language, theme, themeBrightness, usePhoenixDesign, workspace]);

  // 2. Clean up root tokens only when ThemeRuntime unmounts.
  useLayoutEffect(() => () => {
    const root = document.documentElement;
    delete root.dataset.gpBrand;
    delete root.dataset.gpWorkspace;
    delete root.dataset.gpButtons;
    for (const key of Array.from(root.style)) {
      if (key.startsWith('--gp-') || key.startsWith('--switch-') || key === '--hover-bg' || key === '--hover-text' || key === '--border-color') {
        root.style.removeProperty(key);
      }
    }
  }, []);

  // 3. Load Google Fonts stylesheet only when typography families actually change.
  useLayoutEffect(() => {
    if (!fontFamiliesKey) return;
    const fontSheet = document.createElement('link');
    fontSheet.rel = 'stylesheet';
    fontSheet.href = `https://fonts.googleapis.com/css2?${fontFamiliesKey}&display=swap`;
    document.head.append(fontSheet);
    return () => {
      fontSheet.remove();
    };
  }, [fontFamiliesKey]);

  // 4. Bind inline SVG/chart colors once while custom brand mode is active; CSS variables update them live.
  useLayoutEffect(() => {
    if (!isCustomBrand) return;
    const brandSignature = `${design.paletteId}:${themeBrightness}`;
    const restorers = new WeakMap<Element, Array<() => void>>();
    const pendingRoots = new Set<Element>();
    let rafId = 0;

    const bind = (element: Element, isAttributeChange = false) => {
      if (!isAttributeChange && element.classList.contains('gos-keepalive-slot')) {
        if (element.getAttribute('data-gp-bound-sig') === brandSignature) return;
        element.setAttribute('data-gp-bound-sig', brandSignature);
      }
      bindCapturedBrandColors(element, (target, restore) => {
        const changes = restorers.get(target) ?? [];
        changes.push(restore);
        restorers.set(target, changes);
      });
      const buttons = Array.from(element.querySelectorAll('button'));
      if (element instanceof HTMLButtonElement) buttons.unshift(element);
      for (const button of buttons) {
        if (button.closest('.aw-live-preview,.pf-page,.pf-renderer,.pf-canvas,.landing-page,.lp,.ws-switcher-popover')) continue;
        if (button.getAttribute('role') === 'switch' || /\b(?:ob-toggle|adm-tool-switch|st-toggle|ws-switcher-action-btn|ws-switcher-pin-btn|ws-switcher-manage-btn|au-view-pill-btn|ob-icon)\b/.test(button.className)) {
          button.removeAttribute('data-phoenix-action');
          continue;
        }
        button.toggleAttribute('data-phoenix-action', /primary|(?<!hover:)bg-(?:purple|violet|indigo)-(?:500|600|700)|st-save|send-button|fb-publish|layout-header-cta/.test(button.className));
      }
    };
    const flushPending = () => {
      rafId = 0;
      const roots = Array.from(pendingRoots);
      pendingRoots.clear();
      for (const root of roots) {
        if (root.isConnected) bind(root);
      }
    };
    const observer = new MutationObserver(records => {
      let needsFlush = false;
      for (const record of records) {
        if (record.type === 'attributes' && record.target instanceof Element) {
          bind(record.target, true);
          continue;
        }
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.classList.contains('gos-keepalive-slot') && node.getAttribute('data-gp-bound-sig') === brandSignature) {
            continue;
          }
          pendingRoots.add(node);
          needsFlush = true;
        }
      }
      if (needsFlush && !rafId) {
        rafId = requestAnimationFrame(flushPending);
      }
    });
    bind(document.body);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'fill', 'stroke', 'stop-color'] });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      pendingRoots.clear();
      observer.disconnect();
      for (const slot of document.querySelectorAll('.gos-keepalive-slot[data-gp-bound-sig]')) {
        slot.removeAttribute('data-gp-bound-sig');
      }
      for (const element of document.querySelectorAll('[style], [fill], [stroke], [stop-color]')) {
        restorers.get(element)?.reverse().forEach(restore => restore());
      }
    };
  }, [isCustomBrand, design.paletteId, themeBrightness]);

  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    if (!inLaunchBrandPreview) storageSet('theme', theme);
  }, [theme, inLaunchBrandPreview]);

  useLayoutEffect(() => {
    const direction = language === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.dir = direction;
    document.documentElement.lang = language;
    document.body.dir = direction;
    if (i18n.language !== language) void i18n.changeLanguage(language);
  }, [language]);

  return null;
};
