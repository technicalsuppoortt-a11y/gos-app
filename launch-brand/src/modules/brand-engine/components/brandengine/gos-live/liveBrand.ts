import { useEffect, useMemo, useState } from "react";
import { useAppSelector } from "@/modules/brand-engine/store/hooks";
import { useDashboardBrand } from "../useDashboardBrand";
import { createBrandLogoSvg, prepareBrandLogoSvg, tightenBrandLogoSvg, logoDataUrl } from "@/modules/brand-engine/services/brandLogo";
import { dashboardLogo } from "../gos-preview/model/dashboardLogo";
import { resolveBrandMode } from "@/modules/brand-engine/data/studioColorPresets";
import type { DiscoveryDraft } from "@/modules/brand-engine/data/discoveryProfile";
import { joeAcademyLogoUrl } from "@/components/ui/JoeAcademyLogo";

/**
 * The brand being designed, in the shape gos-app's own dashboard reads
 * (backend/phoenixBrand.ts PhoenixConfiguration). Sent to the live gos pages
 * shown inside Launch Brand; nothing is saved on the gos side.
 */
export type LiveBrandConfiguration = {
  uid: string;
  brand: {
    name: string; tagline: string; description: string; business: string;
    language: "ar" | "en"; mode: "light" | "dark"; theme: unknown;
  };
  logo: string;
  logoHasWordmark: boolean;
  pages: Record<string, never>;
};

const EMPTY_PAGES: Record<string, never> = {};

/** Lightweight memoized brand configuration without rebuilding full settings tables on every keystroke. */
export function useLiveBrandConfiguration(languageOverride?: "ar" | "en"): LiveBrandConfiguration {
  const uid = useAppSelector((s) => s.brand.userProfile?.uid ?? "signed-out");
  const uiLanguage = useAppSelector((s) => s.brand.language);
  const rawDiscoverDraft = useAppSelector(
    (s) => s.brand.pageParameters["business_discovery"]?.["discoverDraft"] as Partial<DiscoveryDraft> | undefined,
  );
  const rawUploadedLogo = useAppSelector(
    (s) => s.brand.pageParameters["branding"]?.["uploadedLogo"] as { assetId?: string; url?: string } | undefined,
  );
  const rawBrandMode = useAppSelector((s) => s.brand.pageParameters["branding"]?.["brandMode"]);
  const brandThemeState = useAppSelector((s) => s.brand.brandTheme);
  const brandPalette = useAppSelector((s) => s.brand.brandPalette);
  const hostTheme = useAppSelector((s) => s.brand.theme);
  const business = useAppSelector((s) => s.brand.business);
  const brandDescription = useAppSelector((s) => s.brand.brandDescription);
  const businessDescription = useAppSelector((s) => s.brand.businessDescription);

  const brand = useDashboardBrand();
  const showAcademyLogo = !brand.name && !brand.identity.logo;
  const hasExplicitLogo = Boolean(brand.logoUrl || rawUploadedLogo?.url);
  const signature = useMemo(
    () => (hasExplicitLogo || showAcademyLogo ? "" : JSON.stringify({ identity: brand.identity, primary: brand.primary })),
    [hasExplicitLogo, showAcademyLogo, brand.identity, brand.primary],
  );
  const [prepared, setPrepared] = useState<{ signature: string; url: string } | null>(null);
  useEffect(() => {
    let active = true;
    if (!showAcademyLogo && !hasExplicitLogo && !rawUploadedLogo?.assetId && signature) {
      const timer = window.setTimeout(() => {
        prepareBrandLogoSvg(brand.identity, brand.primary)
          .then((svg) => { if (active) setPrepared({ signature, url: logoDataUrl(tightenBrandLogoSvg(svg)) }); })
          .catch(() => {});
      }, 240);
      return () => {
        active = false;
        window.clearTimeout(timer);
      };
    }
    return () => { active = false; };
  }, [signature, showAcademyLogo, hasExplicitLogo, rawUploadedLogo?.assetId, brand.identity, brand.primary]);

  const fallbackVector = useMemo(
    () => (showAcademyLogo || hasExplicitLogo ? "" : logoDataUrl(tightenBrandLogoSvg(createBrandLogoSvg(brand.identity, brand.primary)))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showAcademyLogo, hasExplicitLogo, signature],
  );
  const currentVector = prepared?.signature === signature ? prepared.url : fallbackVector;
  const logo = dashboardLogo(brand.logoUrl, rawUploadedLogo, showAcademyLogo ? joeAcademyLogoUrl : currentVector);

  const preferredLanguage = rawDiscoverDraft?.profile?.language === "both"
    ? rawDiscoverDraft.profile.defaultLanguage
    : rawDiscoverDraft?.profile?.language;
  const resolvedLanguage = languageOverride ?? (preferredLanguage === "ar" || preferredLanguage === "en" ? preferredLanguage : uiLanguage);
  const mode = resolveBrandMode({
    pageParameters: { branding: { brandMode: rawBrandMode } },
    brandTheme: brandThemeState,
    brandPalette,
    theme: hostTheme,
  });
  const description = brandDescription || businessDescription || "";
  const logoHasWordmark = logo !== joeAcademyLogoUrl && (brand.generatedLogo || (!brand.logoUrl && !rawUploadedLogo?.url));
  const resolvedName = logo === joeAcademyLogoUrl ? "Joe Academy" : brand.name;

  const brandTheme = brand.theme;
  return useMemo(
    () => ({
      uid,
      brand: {
        name: resolvedName,
        tagline: brand.tagline,
        description,
        business: business || "",
        language: resolvedLanguage,
        mode,
        theme: brandTheme,
      },
      logo,
      logoHasWordmark,
      pages: EMPTY_PAGES,
    }),
    [uid, resolvedName, brand.tagline, description, business, resolvedLanguage, mode, brandTheme, logo, logoHasWordmark],
  );
}
