import type { Asset } from './asset-model';
import type { BuilderSection } from './BuilderWorkspace';
import { buildDefaultStepPage } from './funnel-systeme-model';
import { hexLuminance, normalizeHexColor, readableOn } from './form-theme';

const hydrated = new WeakMap<Asset, Asset>();
const fitnessImage = 'https://images.unsplash.com/photo-1571019614242-c5c5dee9f50b?auto=format&fit=crop&w=1400&q=80';

/** Repair known generated defaults while retaining authored sections and step settings. */
export function hydrateBuilderAsset(asset: Asset): Asset {
  const cached = hydrated.get(asset);
  if (cached) return cached;
  if (asset.formAsset) return asset;
  const pages = asset.document.pages.map((source, index) => {
    const step = asset.document.steps?.find(item => item.pageId === source.id);
    const stepType = step?.type || source.stepType || source.stepCategory || step?.category || '';
    const booking = /booking|calendar|appointment/i.test(stepType);
    const sections = source.sections || [];
    const staleBooking = booking && sections.some(item => /The 5-Minute Weekly Growth Playbook/i.test(item.content.title || '')) && !sections.some(item => item.type === 'Booking');
    const needsDefault = asset.kind === 'funnel' && (source.templateSelected === false && !sections.length || staleBooking);
    const fallback = needsDefault ? buildDefaultStepPage({ id: source.id, name: source.name, path: source.path, stepType, nextPageId: asset.document.funnel.pagesFlow[index + 1], templateSelected: true }) : undefined;
    const page = { ...source, ...(fallback ? { sections: fallback.sections, headline: fallback.headline, subheadline: fallback.subheadline, featuredImage: '' } : {}),
      ...(asset.kind === 'funnel' && (source.templateSelected === false || fallback) ? { templateSelected: true } : {}) };
    const context = `${page.headline} ${page.seoTitle} ${page.sections.map(item => item.content.title || '').join(' ')}`;
    const fitness = /fitness|gym|workout|personal train|لياق|رياض|Fitnesscoaching|Fitnesstraining/i.test(context);
    const repairImage = (value: string) => fitness && /photo-1504307651254-35680f356dfd/.test(value) ? fitnessImage : value;
    page.featuredImage = repairImage(page.featuredImage || '');
    const visit = (items: BuilderSection[], inherited: string): BuilderSection[] => items.map(sourceSection => {
      const item = { ...sourceSection, content: { ...sourceSection.content }, styles: { ...sourceSection.styles } };
      const background = item.content.themeCardBg || (item.styles.backgroundColor !== 'transparent' && item.styles.backgroundColor) || inherited;
      const surface = normalizeHexColor(background);
      for (const key of ['src', 'image', 'backgroundImage']) if (item.content[key]) item.content[key] = repairImage(item.content[key]);
      if (!item.content.templateLayout && !item.content.formLayout && item.type !== 'Hero' && surface) {
        const text = normalizeHexColor(item.content.textColor || item.content.themeTextColor || '');
        const contrast = text ? (Math.max(hexLuminance(text), hexLuminance(surface)) + .05) / (Math.min(hexLuminance(text), hexLuminance(surface)) + .05) : 0;
        if (contrast < 4.5) item.content.textColor = readableOn(surface);
      }
      if (item.children) item.children = item.children.map(column => visit(column, background));
      return item;
    });
    page.sections = visit(page.sections, page.backgroundColor || '#ffffff');
    return page;
  });
  const result = { ...asset, document: { ...asset.document, pages,
    steps: asset.document.steps?.map(step => ({ ...step, templateSelected: pages.find(page => page.id === step.pageId)?.templateSelected ?? step.templateSelected })) || [] } };
  hydrated.set(asset, result);
  hydrated.set(result, result);
  return result;
}
