import { arabicBrandFonts, isArabicBrandFont, isBrandFont, type ArabicBrandFont, type BrandFont } from "./brandFonts.ts";
import type { DiscoveryCatalog } from "./discovery.ts";
import { emptyDiscoveryProfile, type DiscoveryDraft, type DiscoveryProfile } from "./discoveryProfile.ts";

/** What Joe Academy's Business Builder sends. Its format is LAUNCH_BRAND_SCHEMA in functions/src/businessBuilder/launchBrand.js there. */
export const PLAN_SCHEMA = 1;
type Two = { ar: string; en: string };
type Cell = { text: string };
export type PlanBlock =
  | { type: "h" | "h3" | "p" | "lead" | "quote"; text: string }
  | { type: "list"; ordered: boolean; items: Cell[] }
  | { type: "facts"; items: { label: string; value: string }[] }
  | { type: "table"; head: string[]; rows: Cell[][]; marked: number }
  | { type: "cards"; items: { title: string; tag: string; lines: string[]; marked: boolean }[] }
  | { type: "steps"; items: { title: string; meta: string; lines: string[] }[] }
  | { type: "message"; label: string; meta: string; main: string; second: string }
  | { type: "note"; tone: string; text: string }
  | { type: "swatches"; colors: { hex: string; name: string; use: string }[] }
  | { type: "todo"; items: string[] };
export type PlanSection = { id: number; title: Two; blocks: PlanBlock[] };
export type PlanStage = "platform" | "website" | "marketing";
export type BusinessPlan = {
  schema: number; planId: string; version: number; example: boolean; language: "ar" | "en";
  discovery: {
    /** Id in the published catalog, chosen by the agent for this sub-niche. Older plans have none. */
    specialization?: string;
    niche: string; subNiche: string; subNicheText: string; market: string; marketName: Two; salesLanguage: string; salesCurrency: string | null;
    business: string; audience: string; problem: string; outcome: string;
  };
  brand: {
    name: string; tagline: { main: string; second: string }; description: string; audience: string; keywords: string[];
    colors: Record<string, string>; fonts: { heading: string; body: string };
  };
  pages: Partial<Record<PlanStage, PlanSection[]>>;
};
/** Which plan the workspace was filled from, or which newer one the person decided not to use. */
export type PlanMark = { planId: string; version: number; used: boolean };

export function parseBusinessPlan(json: unknown): BusinessPlan | null {
  try {
    const plan = typeof json === "string" ? (JSON.parse(json) as BusinessPlan) : null;
    return plan?.schema === PLAN_SCHEMA && plan.planId && plan.version > 0 && plan.discovery && plan.brand ? plan : null;
  } catch {
    return null;
  }
}

/** Roots of the words in a text, so "عيادات الأسنان" meets "عيادة أسنان" and "clinics" meets "clinic". */
function roots(text: string): Set<string> {
  const plain = text.toLowerCase().replace(/[\u064b-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه");
  const words = plain.split(/[^\p{L}\p{N}]+/u).map((word) => word.replace(/^(?:وال|بال|لل|ال)(?=.{3})/, ""));
  return new Set(words.filter((word) => word.length > 2 || word === "ai").map((word) => (/[\u0600-\u06ff]/.test(word) ? word.slice(0, 4) : word.slice(0, 5))));
}
/** Words that say how a business is run, not what it does. Alone they are no reason to choose a specialization. */
const GENERAL = roots("management studios services brands products private small centres إدارة استوديوهات خدمات علامات منتجات خاصة صغيرة مراكز");
/** The specialization the plan names, or else the closest one in the published catalog. Nothing is chosen when two are equally close. */
export function matchSpecialization(plan: BusinessPlan, catalog: DiscoveryCatalog | null): { nicheId: string; subNicheId: string } | null {
  if (!catalog) return null;
  const own = catalog.subNiches.find((item) => item.id === plan.discovery.specialization && item.status === "active");
  if (own) return { nicheId: own.nicheId, subNicheId: own.id };
  const { niche, subNiche, subNicheText } = plan.discovery, main = roots(subNiche), wide = roots(`${niche} ${subNicheText}`);
  const entries = catalog.subNiches.map((item) => ({ item, name: roots(`${item.nameEn} ${item.nameAr}`), people: roots(`${item.targetAudienceEn} ${item.targetAudienceAr}`) }));
  // A word that many specializations share, such as "clinics", says less than a word that only one has.
  const shared = new Map<string, number>();
  for (const { name } of entries) for (const root of name) shared.set(root, (shared.get(root) ?? 0) + 1);
  const score = ({ name, people }: (typeof entries)[number]) => {
    let total = 0, general = 0;
    for (const root of name) {
      const points = (main.has(root) ? 3 : wide.has(root) ? 1 : 0) / shared.get(root)!;
      if (GENERAL.has(root)) general += points; else total += points;
    }
    if (total) total += general;
    for (const root of people) if (main.has(root) && !name.has(root)) total += 0.2;
    return total;
  };
  const ranked = entries.map((entry) => ({ item: entry.item, score: score(entry) })).sort((a, b) => b.score - a.score), [best, next] = ranked;
  return best && best.score >= 1 && best.score > (next?.score ?? 0) ? { nicheId: best.item.nicheId, subNicheId: best.item.id } : null;
}

/** The interest card of step 1 that belongs to a niche, and the specializations that have a closer one. */
const INTERESTS: Record<string, string> = {
  coaching: "coaching", consulting: "professional", agencies: "professional", creators: "education", clinics: "health", "real-estate": "real-estate", ecommerce: "ecommerce",
  "fitness-coaching": "fitness", "fitness-creators": "fitness", "fitness-studios-gyms": "fitness", "aesthetic-beauty-clinics": "beauty", "finance-investment-creators": "finance",
  "ai-consulting": "technology", "web-development-agencies": "technology", "ai-automation-agencies": "technology",
};
type Choice = { nicheId: string; subNicheId: string };
/** An interest the person chose stays. One that only followed from the earlier choice of the plan changes with it. */
function interestsFor(selection: Choice | null, before?: DiscoveryDraft): string[] {
  const kept = before?.profile?.interests ?? [], of = (choice?: Choice | null) => (choice ? INTERESTS[choice.subNicheId] ?? INTERESTS[choice.nicheId] : undefined), next = of(selection);
  return next && (!kept.length || (kept.length === 1 && kept[0] === of(before?.selection))) ? [next] : kept;
}

const HEX = /^#[0-9a-f]{6}$/i;
/** Everything the plan can fill in, in the shape the workspace keeps. A value the plan does not have stays as it is. */
export function planFields(plan: BusinessPlan, catalog: DiscoveryCatalog | null, before?: DiscoveryDraft) {
  const { discovery, brand } = plan, selection = matchSpecialization(plan, catalog);
  const language = discovery.salesLanguage === "ar_en" ? "both" : discovery.salesLanguage === "ar" ? "ar" : "en";
  const country = /^[A-Z]{2}$/.test(discovery.market);
  const profile: DiscoveryProfile = {
    ...(before?.profile ?? emptyDiscoveryProfile()), revision: `plan-${plan.planId}-v${plan.version}`,
    market: country ? discovery.market : "custom", customMarket: country ? "" : discovery.marketName.en, language, ...(language === "both" ? { defaultLanguage: plan.language } : {}),
    interests: interestsFor(selection, before), selling: "b2b", ...(discovery.salesCurrency ? { currency: discovery.salesCurrency } : {}),
  };
  const draft: DiscoveryDraft = {
    ...before, profile, offer: discovery.business || undefined, audience: discovery.audience || undefined, committedRevision: undefined,
    selection: selection ? { ...selection, source: "manual" } : before?.selection,
  };
  const { primary, secondary, accent } = brand.colors, colors = [primary, secondary].every((hex) => HEX.test(hex ?? ""));
  const { heading, body } = brand.fonts, arabic = [heading, body].find((font) => isArabicBrandFont(font));
  return {
    draft, matched: Boolean(selection), name: brand.name, tagline: brand.tagline.main, description: discovery.business || brand.description, audience: brand.audience || discovery.audience, keywords: brand.keywords,
    coreColors: colors ? { primary: primary!, secondary: secondary!, buttonBackground: HEX.test(accent ?? "") ? accent! : primary! } : undefined,
    typography: isBrandFont(heading) && isBrandFont(body) ? { heading: heading as BrandFont, body: body as BrandFont, arabic: (arabic ?? arabicBrandFonts[0]) as ArabicBrandFont } : undefined,
  };
}

/** The parts of the plan for the Marketing & Deployment stage, in the order a student needs them. */
export const MARKETING_PARTS = [12, 15, 13, 10, 11, 14, 17];
export function marketingSections(plan: BusinessPlan): PlanSection[] {
  const all = Object.values(plan.pages).flat();
  return MARKETING_PARTS.flatMap((id) => all.find((section) => section.id === id) ?? []);
}

/** A section as plain text, ready to paste somewhere else. */
export function sectionText(section: PlanSection): string {
  const lines = section.blocks.map((block): string => {
    switch (block.type) {
      case "list": return block.items.map((item, index) => `${block.ordered ? `${index + 1}.` : "-"} ${item.text}`).join("\n");
      case "todo": return block.items.map((item) => `- ${item}`).join("\n");
      case "facts": return block.items.map((item) => `${item.label}: ${item.value || "–"}`).join("\n");
      case "table": return [block.head, ...block.rows.map((row) => row.map((cell) => cell.text))].map((row) => row.join(" | ")).join("\n");
      case "cards": return block.items.map((item) => [item.title, ...item.lines].join("\n")).join("\n\n");
      case "steps": return block.items.map((item) => [item.title, item.meta, ...item.lines].filter(Boolean).join("\n")).join("\n\n");
      case "message": return [block.label, block.main, block.second].filter(Boolean).join("\n");
      case "swatches": return block.colors.map((color) => `${color.name}: ${color.hex}`).join("\n");
      default: return block.text;
    }
  });
  return lines.filter(Boolean).join("\n\n");
}
