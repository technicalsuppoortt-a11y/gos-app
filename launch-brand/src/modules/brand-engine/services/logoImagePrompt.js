import sources from '../configuration/prompts/logoDesignSources.json' with { type: 'json' };

export const logoImagePromptVersion = 'native-logo-image-v2-transparent';

// Native image directions deliberately avoid the vector renderer's path contract.
const imageDirections = {
  Geometric: 'Use a disciplined modular construction with consistent angles, an original silhouette and one meaningful cut or interlock. A bare polygon is not a resolved identity.',
  Minimal: 'Reduce a meaningful business idea to a distinctive essential silhouette. Retain one memorable signature detail, balanced proportions and generous open space.',
  Monogram: 'Build an original, identifiable construction from the actual name or initials. Explore shared stems, ligatures or purposeful counters. Avoid a stock letter inside a badge.',
  Organic: 'Use intentional flowing contours, controlled curve tension and balanced positive and negative space. The curve must express a meaningful idea, not a random leaf or blob.',
  Wordmark: 'Develop a distinctive lettering-led identity with carefully resolved proportions, spacing, terminals and visual rhythm. The exact brand name itself is the complete identifier.',
  'Negative Space': 'Create a cohesive outer silhouette whose broad countershape reveals a second relevant idea or actual initial. Both readings must remain clear at a small size.',
  Abstract: 'Translate a specific relationship in the offer into a memorable abstract construction. Use a signature silhouette and purposeful rhythm rather than an anonymous swirl or loop.',
  Pictorial: 'Distill a relevant subject from the business or name into a custom, recognizable pictogram with a signature detail. Avoid stock category icons and literal illustrations.',
  Emblem: 'Create an original cohesive seal-like identity with an appropriate internal motif, carefully balanced lettering and broad clear counters. Avoid copied crests, stock laurels and tiny decoration.',
  Luxury: 'Express premium restraint through confident proportions, generous counters, refined optical balance and considered lettering. Avoid generic crowns, gold effects, stock laurels and fragile decoration.',
  Vintage: 'Reinterpret the business character through a crafted, heritage-informed silhouette and carefully considered lettering. Keep it crisp for digital use without distressing, tiny ornaments or invented dates.',
  Modern: 'Use a contemporary visual language with clean contours, an unexpected meaningful structural relationship and balanced typography. Recognition must come from a signature construction.',
  Bold: 'Use confident filled masses, decisive terminals, strong proportions and broad counters. Balance the symbol and lettering without aggressive clutter or generic lightning bolts.',
  Friendly: 'Express approachable warmth through purposeful rounded contours, open counters and one controlled playful detail related to this business. Keep it mature, clear and professionally composed.',
  Tech: 'Express the actual technology offer through precise modular relationships or a meaningful engineered cutout. Avoid generic circuits, node diagrams, orbit rings and unrelated futuristic decoration.',
  'Line Art': 'Develop one meaningful contour with smooth joins and consistent confident line weight. Keep important lines and open spaces substantial enough to survive small-size use; avoid dense engraving and hairlines.',
  Auto: 'Choose a visual language that fits the confirmed business, audience and name. Refine one distinctive business-specific concept with a coherent silhouette and considered lettering.',
};

const clean = (value, characters, words) => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, characters).split(/\s+/).slice(0, words).join(' ')
  : '';
const hex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() : '';
const list = value => Array.isArray(value) ? value.filter(item => typeof item === 'string').slice(0, 8).join(', ') : value;
const nameOnly = detail => /\b(?:name|text|wordmark)\s*only\b|\b(?:no|without)\s+(?:a\s+)?(?:separate\s+)?(?:symbol|icon)\b|اسم\s*(?:فقط|بس)|بدون\s*(?:رمز|رسمة)/i.test(detail);
const symbolOnly = detail => /\b(?:symbol|icon|mark)\s*only\b|رمز\s*(?:فقط|بس)|بدون\s*(?:اسم|كتابة)/i.test(detail);

export function buildLogoImagePrompt({ brief, answers = {}, previousSuggestions = [], reviewFeedback = '' }) {
  const name = typeof brief?.name === 'string' ? brief.name.trim() : '';
  if (!name || name.length > 160) throw new Error('Choose a valid brand name before generating a logo.');
  const style = Object.hasOwn(imageDirections, answers.preference) ? answers.preference : 'Auto';
  const detail = clean(answers.detail, 600, 90);
  const letteringOnly = style === 'Wordmark' || nameOnly(detail);
  const markOnly = !letteringOnly && symbolOnly(detail);
  const primary = hex(brief.theme?.light?.primary) || '#111111';
  const secondary = hex(brief.theme?.light?.secondary) || primary;
  const arabic = /\p{Script=Arabic}/u.test(name);
  const font = clean(arabic ? brief.theme?.typography?.arabic : brief.theme?.typography?.heading, 80, 10);
  const context = [
    ['Field', [clean(brief.niche, 90, 12), clean(brief.subNiche, 90, 12)].filter(Boolean).join(' · ')],
    ['Offer', clean(brief.businessDescription, 260, 38)],
    ['Audience', clean(brief.audience, 160, 24)],
    ['Voice', clean(list(brief.voices), 110, 14)],
  ].filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`).join(' | ');
  const previous = previousSuggestions.slice(-3)
    .map(item => clean(item?.logo?.concept || item?.rationale, 120, 18)).filter(Boolean);
  const feedback = clean(reviewFeedback, 380, 55);
  const composition = letteringOnly
    ? 'COMPOSITION: Custom wordmark only. The exact brand name is the complete logo — no separate icon, badge or ornament.'
    : markOnly
      ? 'COMPOSITION: Standalone custom symbol mark only — no text or wordmark.'
      : style === 'Emblem'
        ? 'COMPOSITION: Cohesive flat emblem lockup integrating the exact brand name with bold, readable counters.'
        : 'COMPOSITION: Balanced horizontal icon-and-wordmark lockup — one memorable geometric/pictorial mark paired cleanly with the exact brand name.';
  return [
    'Design ONE finished, agency-grade flat vector-style brand logo.',
    markOnly
      ? `Brand context: «${name}».`
      : `Exact visible text ONLY: «${name}» (preserve exact spelling, casing, script and word order; no tagline or extra words).`,
    `Style (${sources.styles.find(item => item.id === style)?.en || 'Modern brand identity'}): ${imageDirections[style]}`,
    composition,
    `Palette: flat solid fills using primary ${primary} and secondary ${secondary} (ensure strong contrast on #FFFFFF; use the darker tone for lettering if primary is light).`,
    !markOnly && font ? `Type feel: ${font} (optical kerning; never print the font name).` : '',
    !markOnly && arabic ? 'Arabic lettering: natural connected letterforms and authentic shaping; never disconnect, mirror or reverse letters.' : '',
    context ? `Brief: ${context}` : '',
    detail ? `Preferences: ${detail}` : '',
    previous.length ? `Distinct from prior concepts: ${previous.join('; ')}.` : '',
    feedback ? `Refinements: ${feedback}` : '',
    'Output: single centered logo on a uniform pure #FFFFFF background with generous margins. Crisp clean edges, bold negative space, scalable to header size. Strictly NO mockups, stationery, photos, frames, shadows, gradients, 3D, textures, checkerboards, grids or multiple variants.',
  ].filter(Boolean).join('\n');
}
