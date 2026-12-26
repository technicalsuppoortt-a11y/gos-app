import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../store';
import { usePhoenixBrand } from '../backend/phoenixBrand';
import {
  clampLogoSize,
  clampThemeBrightness,
  DEFAULT_BRAND_NAME,
  isDefaultBrandLogo,
  useWorkspacePreferences,
} from '../backend/workspacePreferences';
import { extractThemeBrightnessFromPaletteId, workspaceTheme } from './workspaceTheme';
import { isLaunchBrandPreview } from './launchBrandPreview';
import { parseBrandColorRgb, readableSurfaceForeground, rgbToHex } from './dashboardBrandTokens';

/**
 * Single source of truth for the active workspace "Brand Kit" used by
 * customer-facing previews (funnels, hero blocks, booking, portal, forms).
 * Precedence mirrors the dashboard ThemeProvider/Sidebar: a saved workspace
 * theme wins; otherwise the prepared Phoenix brand; otherwise defaults.
 */
export type ActiveBrandKit = {
  /** True when the user has a real brand (workspace theme, custom logo/name or Phoenix brand). */
  isCustom: boolean;
  name: string;
  tagline: string;
  logoUrl: string;
  logoSize: number;
  logoHasWordmark: boolean;
  primary: string;
  primaryHover: string;
  accent: string;
  onPrimary: string;
  headingFont: string;
  bodyFont: string;
  buttonRadius: string;
};

const DEFAULT_PRIMARY = '#7c3aed';

function hex(value: string | undefined, fallback: string): string {
  const rgb = parseBrandColorRgb(value);
  return rgb ? rgbToHex(rgb) : fallback;
}

export function resolveActiveBrandKit(input: {
  hasWorkspaceTheme: boolean;
  workspace: {
    name: string;
    logoUrl: string;
    logoSize?: number;
    theme: Parameters<typeof workspaceTheme>[0];
    themeBrightness?: number;
  };
  phoenix: ReturnType<typeof usePhoenixBrand>;
  tenantName?: string;
}): ActiveBrandKit {
  const { hasWorkspaceTheme, workspace, phoenix, tenantName } = input;
  const preview = isLaunchBrandPreview();
  const usePhoenix = Boolean(phoenix) && (preview || !hasWorkspaceTheme);
  const phoenixTheme = usePhoenix && phoenix?.brand.theme && phoenix.brand.theme.paletteId !== 'dashboard-default' ? phoenix.brand.theme : null;
  const themeBrightness = clampThemeBrightness(workspace.themeBrightness);
  const phoenixBrightness = extractThemeBrightnessFromPaletteId(
    phoenix?.brand.theme?.paletteId,
    phoenix?.brand.theme?.themeBrightness,
  );
  const resolvedBrightness = preview
    ? phoenixBrightness
    : hasWorkspaceTheme || themeBrightness !== 0
      ? themeBrightness
      : phoenixBrightness;
  const logoSize = clampLogoSize(workspace.logoSize);
  const violetDesign = workspaceTheme('violet', resolvedBrightness);
  const design = phoenixTheme
    ? {
        ...violetDesign,
        typography: phoenixTheme.typography ?? violetDesign.typography,
        buttons: phoenixTheme.buttons ?? violetDesign.buttons,
        appearance: phoenixTheme.appearance ?? violetDesign.appearance,
      }
    : violetDesign;
  const light = violetDesign.light as Record<string, string>;
  const primary = hex(light.buttonBackground || light.primary, DEFAULT_PRIMARY);
  const primaryHover = hex(light.hover, primary);
  const accent = hex(light.accent || (violetDesign.dark as Record<string, string>)?.primary, primary);
  const workspaceName = workspace.name && workspace.name !== DEFAULT_BRAND_NAME ? workspace.name.trim() : '';
  const phoenixName = phoenix?.brand.name?.trim() || '';
  const name = (usePhoenix ? phoenixName || workspaceName : workspaceName || phoenixName) || (tenantName || '').trim() || DEFAULT_BRAND_NAME;
  const workspaceLogo = !isDefaultBrandLogo(workspace.logoUrl) ? workspace.logoUrl : '';
  const logoUrl = (usePhoenix ? phoenix?.logo || workspaceLogo : workspaceLogo || phoenix?.logo) || '';
  const radius = design.appearance?.radius ?? 12;
  const shape = design.buttons?.shape;
  return {
    isCustom: Boolean(
      resolvedBrightness !== 0 ||
      workspaceName ||
      phoenixName ||
      logoUrl,
    ),
    name,
    tagline: (usePhoenix ? phoenix?.brand.tagline : '') || '',
    logoUrl,
    logoSize,
    logoHasWordmark: Boolean(usePhoenix && phoenix?.logo && logoUrl === phoenix.logo && phoenix.logoHasWordmark),
    primary,
    primaryHover,
    accent,
    onPrimary: readableSurfaceForeground(primary),
    headingFont: design.typography?.heading || 'Inter',
    bodyFont: design.typography?.body || 'Inter',
    buttonRadius: shape === 'pill' ? '999px' : shape === 'square' ? '0px' : `${radius}px`,
  };
}

export function useActiveBrandKit(): ActiveBrandKit {
  const phoenix = usePhoenixBrand();
  const { effective, hasWorkspaceTheme } = useWorkspacePreferences();
  const tenantName = useSelector((state: RootState) => state.auth.tenant?.name || '');
  return useMemo(
    () =>
      resolveActiveBrandKit({
        hasWorkspaceTheme,
        workspace: {
          name: effective.name,
          logoUrl: effective.logoUrl,
          logoSize: effective.logoSize,
          theme: effective.theme,
          themeBrightness: effective.themeBrightness,
        },
        phoenix,
        tenantName,
      }),
    [hasWorkspaceTheme, effective.name, effective.logoUrl, effective.logoSize, effective.theme, effective.themeBrightness, phoenix, tenantName],
  );
}

/** CSS custom properties exposing the Brand Kit to a preview subtree. */
export function brandKitCssVars(kit: Partial<ActiveBrandKit> & { primaryColor?: string; accentColor?: string }): Record<string, string> {
  const primary = kit.primary || kit.primaryColor || DEFAULT_PRIMARY;
  const accent = kit.accent || kit.accentColor || primary;
  const headingFont = String(kit.headingFont || 'Manrope').replace(/["\\]/g, '') || 'Manrope';
  const bodyFont = String(kit.bodyFont || headingFont || 'Manrope').replace(/["\\]/g, '') || 'Manrope';
  return {
    '--brand-kit-primary': primary,
    '--brand-kit-primary-hover': kit.primaryHover || primary,
    '--brand-kit-accent': accent,
    '--brand-kit-on-primary': kit.onPrimary || readableSurfaceForeground(primary),
    '--brand-kit-heading-font': `"${headingFont}", system-ui, sans-serif`,
    '--brand-kit-body-font': `"${bodyFont}", system-ui, sans-serif`,
    '--brand-kit-button-radius': kit.buttonRadius || '12px',
  };
}
