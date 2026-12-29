import { useEffect, useState } from "react";
import type { BusinessPlan } from "@/modules/brand-engine/data/businessPlan";
import { loadBusinessPlan } from "@/modules/brand-engine/services/businessPlan";
import { useAppSelector } from "@/modules/brand-engine/store/hooks";

// A newer plan arrives only with a new opening from the academy, so one read for each opening is enough.
let kept: { owner: string; plan: Promise<BusinessPlan | null> } | null = null;

/** The Business Builder plan of the signed-in student, or null when there is none. */
export function useBusinessPlan(): BusinessPlan | null {
  const owner = useAppSelector((state) => state.brand.userProfile?.uid);
  const [plan, setPlan] = useState<BusinessPlan | null>(null);
  useEffect(() => {
    setPlan(null);
    if (!owner) return undefined;
    let current = true;
    if (kept?.owner !== owner) kept = { owner, plan: loadBusinessPlan(owner) };
    kept.plan.then((value) => { if (current) setPlan(value); }, (error) => {
      kept = null;
      console.warn("[Launch Brand] Business Builder plan was not loaded", { code: (error as { code?: string }).code });
    });
    return () => { current = false; };
  }, [owner]);
  return plan;
}
