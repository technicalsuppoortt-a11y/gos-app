import { useEffect, useMemo, useState } from "react";
import { shallowEqual } from "react-redux";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/modules/brand-engine/firebase";
import { useAppSelector } from "@/modules/brand-engine/store/hooks";
import { dashboardBrand } from "@/modules/brand-engine/data/dashboardBrand";
import { ref, getDownloadURL } from "firebase/storage";
import { storage } from '../../../../lib/firebase';
import { cachedBrandAssetUrl, resolveFirestoreBrandImage } from "@/modules/brand-engine/services/brandAssets";
import { brandLogoImageUrl, resolveBrandLogoImage } from '../../services/brandLogo';
import type { BrandIdentity } from '../../data/types';
import type { BrandState } from "@/modules/brand-engine/store/brandSlice";

type BrandLogoAsset = { assetId?: string; url?: string; origin?: string; identity?: BrandIdentity };
export function useDashboardBrand(assetOverride?: BrandLogoAsset) {
  const slice = useAppSelector(
    (root) => ({
      uid: root.brand.userProfile?.uid,
      uploadedLogo: root.brand.pageParameters["branding"]?.["uploadedLogo"] as BrandLogoAsset | undefined,
      brandMode: root.brand.pageParameters["branding"]?.["brandMode"],
      brandTheme: root.brand.brandTheme,
      brandPalette: root.brand.brandPalette,
      fontPersonality: root.brand.fontPersonality,
      brandName: root.brand.brandName,
      tagline: root.brand.tagline,
      selectedBrandIdentity: root.brand.selectedBrandIdentity,
      business: root.brand.business,
      subNiche: root.brand.subNiche,
      brandDescription: root.brand.brandDescription,
      businessDescription: root.brand.businessDescription,
      targetAudience: root.brand.targetAudience,
      brandKeywords: root.brand.brandKeywords,
      brandVoices: root.brand.brandVoices,
      brandLanguage: root.brand.brandLanguage,
      theme: root.brand.theme,
    }),
    shallowEqual,
  );
  const uid = slice.uid;
  const asset = assetOverride ?? slice.uploadedLogo;
  const assetId = asset?.assetId;
  const [logo, setLogo] = useState<{ key: string; url: string } | null>(null);
  const [logoError, setLogoError] = useState(false);
  const key = `${uid}:${assetId}`;
  const nativeIdentity = asset?.origin === 'generated_logo' && asset.identity?.logo?.image?.assetId === assetId ? asset.identity : undefined;
  const cachedUrl = nativeIdentity ? brandLogoImageUrl(nativeIdentity) : uid && assetId ? cachedBrandAssetUrl(uid, assetId) : undefined;
  useEffect(() => {
    setLogoError(false);
    if (!uid || !assetId || cachedUrl) return;
    let active = true;
    if (nativeIdentity) {
      resolveBrandLogoImage(nativeIdentity).then(url => { if (active) setLogo({ key, url }); })
        .catch(() => { if (active) setLogoError(true); });
      return () => { active = false; };
    }
    getDoc(doc(db, "users", uid, "assets", assetId))
      .then(async (snapshot) => {
        const data = snapshot.data();
        const path = data?.["storagePath"];
        const dataUrl =
          data?.["kind"] === "storage_image" &&
          typeof path === "string" &&
          path.startsWith(`users/${uid}/brandAssets/${assetId}/`)
            ? await getDownloadURL(ref(storage, path))
            : data
              ? await resolveFirestoreBrandImage(uid, assetId, data)
              : undefined;
        if (!active) return;
        if (
          typeof dataUrl === "string" &&
          (/^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(dataUrl) ||
            /^https:\/\//.test(dataUrl))
        )
          setLogo({ key, url: dataUrl });
        else setLogoError(true);
      })
      .catch(() => {
        if (active) setLogoError(true);
      });
    return () => {
      active = false;
    };
  }, [uid, assetId, key, cachedUrl, nativeIdentity]);
  const derived = useMemo(
    () =>
      dashboardBrand({
        ...slice,
        pageParameters: {
          branding: {
            ...(slice.brandMode ? { brandMode: slice.brandMode } : {}),
            ...(slice.uploadedLogo ? { uploadedLogo: slice.uploadedLogo } : {}),
          },
        },
      } as unknown as BrandState),
    [slice],
  );
  return {
    ...derived,
    logoUrl: cachedUrl || (logo?.key === key ? logo.url : undefined),
    logoError,
    generatedLogo: asset?.origin === "generated_logo",
    setLogoError,
  };
}
