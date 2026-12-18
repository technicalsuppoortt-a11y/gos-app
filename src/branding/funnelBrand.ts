import type { Asset } from '../pages/asset-model';
import { hydrateBuilderAsset } from '../pages/builder-hydration';
import type { BuilderDocument, BuilderPage, BuilderSection } from '../pages/BuilderWorkspace';
import type { ActiveBrandKit } from './activeBrandKit';
import { hexLuminance, normalizeHexColor, readableOn } from '../pages/form-theme';

const brandedAssets = new WeakMap<Asset, { kit: ActiveBrandKit; result: Asset }>();

/** Synchronize design tokens, including saved composite parts and device overrides. */
export function applyFunnelBrand(asset: Asset, kit: ActiveBrandKit): Asset {
  asset = hydrateBuilderAsset(asset);
  const existingBrand = asset.document?.brandKit as (Partial<ActiveBrandKit> & { aiGenerated?: boolean; logo?: string; logoSvg?: string; primaryColor?: string; accentColor?: string }) | undefined;
  const funnelMeta = asset.document?.funnel as { goalType?: string; generationMode?: string } | undefined;
  const isBespokeAiAsset =
    funnelMeta?.goalType === 'ai' ||
    funnelMeta?.generationMode === 'bespoke' ||
    Boolean(existingBrand?.aiGenerated) ||
    Boolean(existingBrand?.logoSvg);

  if (asset.kind !== 'funnel' || asset.formAsset || isBespokeAiAsset) {
    // Preserve AI-authored brand identity, colors, and logo while normalizing required CSS font/color fields so previews never crash.
    if (existingBrand && (!existingBrand.headingFont || !existingBrand.bodyFont || !existingBrand.primary)) {
      const primary = existingBrand.primary || existingBrand.primaryColor || asset.settings?.color || kit.primary;
      const accent = existingBrand.accent || existingBrand.accentColor || primary;
      const font = existingBrand.headingFont || asset.document?.theme?.font || kit.headingFont || 'Manrope';
      return {
        ...asset,
        document: {
          ...asset.document,
          brandKit: {
            ...kit,
            ...existingBrand,
            isCustom: true,
            name: existingBrand.name || asset.name || kit.name,
            logoUrl: existingBrand.logoUrl || existingBrand.logo || '',
            primary,
            primaryHover: existingBrand.primaryHover || primary,
            accent,
            headingFont: font,
            bodyFont: existingBrand.bodyFont || font,
            buttonRadius: existingBrand.buttonRadius || '12px',
          } as ActiveBrandKit,
        },
      };
    }
    return asset;
  }
  const cached = brandedAssets.get(asset);
  if (cached?.kit === kit) return cached.result;
  const result = { ...asset, settings: { ...asset.settings, color: kit.primary }, document: applyFunnelDocumentBrand(asset.document, kit, asset.settings.color) };
  brandedAssets.set(asset, { kit, result });
  return result;
}

export function applyFunnelDocumentBrand(document: BuilderDocument, kit: ActiveBrandKit, currentColor = document.theme?.color): BuilderDocument {
  const previous = document.brandKit;
  const oldColors = new Set([currentColor, document.theme?.color, previous?.primary, previous?.accent,
    '#6366f1', '#4f46e5', '#7c3aed', '#8b5cf6', '#a78bfa'].filter(Boolean).map(c => normalizeHexColor(c!)));
  const copy = (value: string) => {
    let result = value.replace(/Martina Coaching|FitZone/gi, () => kit.name);
    if (previous?.name && previous.name !== kit.name) result = result.split(previous.name).join(kit.name);
    return result;
  };
  const color = (value: string) => value.replace(/#[\da-f]{6}\b|#[\da-f]{3}\b/gi, token => {
    const hex = normalizeHexColor(token);
    if (previous?.accent && hex === normalizeHexColor(previous.accent) && previous.accent !== previous.primary) return kit.accent;
    if (oldColors.has(hex)) return kit.primary;
    // Template decorative colors follow the brand; neutral surfaces retain their contrast.
    const channels = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const luminance = hexLuminance(hex);
    return Math.max(...channels) - Math.min(...channels) > 50 && luminance > .08 && luminance < .88 ? kit.primary : token;
  });
  const design = (value: unknown, key = ''): unknown => {
    if (Array.isArray(value)) return value.map(v => design(v, key));
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, design(v, k)]));
    if (typeof value !== 'string') return value;
    if (/^(part:|device:)|^(cards|items|plans|slides|testimonials)$/.test(key)) {
      try { return JSON.stringify(design(JSON.parse(value))); } catch { return value; }
    }
    if (/color|background|border|shadow|gradient/i.test(key)) return color(value);
    if (/fontFamily|typography/.test(key) && value && !['Default', 'Brand heading', 'Brand body'].includes(value)) return kit.bodyFont;
    if (key === 'brandName') return kit.name;
    if (key === 'brandSlogan' && kit.tagline) return kit.tagline;
    if (key === 'body' && kit.tagline && value === 'Unlock your potential and achieve your dreams with personalized guidance.') return kit.tagline;
    if (/^(title|body|headline|subheadline|seoTitle|seoDescription|eyebrow|caption|alt|brandName|brand|text)$/.test(key)) return copy(value);
    return value;
  };
  const sections = (items: BuilderSection[], background: string): BuilderSection[] => items.map(source => {
    const item = design(source) as BuilderSection;
    const bg = item.styles.backgroundColor && item.styles.backgroundColor !== 'transparent' ? item.styles.backgroundColor : background;
    const surface = item.type === 'Hero' && !item.content.templateLayout ? '#0f172a' : bg;
    const text = normalizeHexColor(item.content.textColor || '');
    const base = normalizeHexColor(surface);
    if (base && text) {
      const a = hexLuminance(text), b = hexLuminance(base);
      if ((Math.max(a, b) + .05) / (Math.min(a, b) + .05) < 4.5) item.content.textColor = readableOn(base);
    }
    if (item.children) item.children = item.children.map(column => sections(column, bg));
    return item;
  });
  const page = (source: BuilderPage): BuilderPage => {
    const result = design(source) as BuilderPage;
    return { ...result, sections: sections(source.sections, result.backgroundColor || '#ffffff') };
  };
  return { ...document, brandKit: kit,
    theme: { ...document.theme, color: kit.primary, font: kit.headingFont, corners: document.theme?.corners || 'Rounded' },
    pages: document.pages.map(page),
    ...(document.inactivePage ? { inactivePage: page(document.inactivePage) } : {}) };
}
