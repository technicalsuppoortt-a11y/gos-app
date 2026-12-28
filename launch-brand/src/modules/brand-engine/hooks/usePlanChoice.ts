import { getDiscoverySelection } from "@/modules/brand-engine/data/discovery";
import type { DiscoveryDraft } from "@/modules/brand-engine/data/discoveryProfile";
import { useAppSelector } from "@/modules/brand-engine/store/hooks";
import { useDiscoveryCatalog } from "./useDiscoveryCatalog";

/** The niche and sub-niche of this workspace: what is chosen in step 1, and whether the person confirmed it. */
export function usePlanChoice() {
  const page = useAppSelector((state) => state.brand.pageParameters["business_discovery"]), ar = useAppSelector((state) => state.brand.language) === "ar", { catalog } = useDiscoveryCatalog();
  const saved = getDiscoverySelection(page?.["nicheSelection"]), chosen = (page?.["discoverDraft"] as DiscoveryDraft | undefined)?.selection;
  const niche = catalog?.niches.find((item) => item.id === chosen?.nicheId), subNiche = catalog?.subNiches.find((item) => item.id === chosen?.subNicheId);
  if (niche && subNiche) return { name: ar ? `${niche.nameAr} › ${subNiche.nameAr}` : `${niche.nameEn} › ${subNiche.nameEn}`, confirmed: saved?.subNicheId === subNiche.id };
  return saved ? { name: ar ? `${saved.nicheNameAr} › ${saved.subNicheNameAr}` : `${saved.nicheNameEn} › ${saved.subNicheNameEn}`, confirmed: true } : null;
}
