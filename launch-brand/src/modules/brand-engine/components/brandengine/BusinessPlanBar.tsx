import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, Check, FileText, RefreshCw } from "lucide-react";
import { matchSpecialization, planFields, type BusinessPlan, type PlanMark, type PlanStage } from "@/modules/brand-engine/data/businessPlan";
import { getDiscoverySelection } from "@/modules/brand-engine/data/discovery";
import type { DiscoveryDraft } from "@/modules/brand-engine/data/discoveryProfile";
import { useBusinessPlan } from "@/modules/brand-engine/hooks/useBusinessPlan";
import { useDiscoveryCatalog } from "@/modules/brand-engine/hooks/useDiscoveryCatalog";
import { usePlanChoice } from "@/modules/brand-engine/hooks/usePlanChoice";
import { store } from "@/modules/brand-engine/store";
import { actions } from "@/modules/brand-engine/store/brandSlice";
import { useAppDispatch, useAppSelector } from "@/modules/brand-engine/store/hooks";
import { PlanReader } from "./PlanReader";
import "./BusinessPlan.css";

const PAGE = "business_discovery", KEY = "businessPlan";
const STAGES: Record<PlanStage, { ar: string; en: string }> = {
  platform: { ar: "النظام والعميل", en: "System and customer" }, website: { ar: "العرض والسعر", en: "Offer and price" }, marketing: { ar: "المحتوى والبيع", en: "Content and sales" },
};

/**
 * The finished Business Builder plan of Joe Academy inside Launch Brand. An empty workspace is filled from it at once.
 * A workspace that already has work in it changes only after the person says so.
 */
export function BusinessPlanBar() {
  const dispatch = useAppDispatch(), ar = useAppSelector((s) => s.brand.language) === "ar", plan = useBusinessPlan(), choice = usePlanChoice();
  const mark = useAppSelector((s) => s.brand.pageParameters[PAGE]?.[KEY]) as PlanMark | undefined, { catalog } = useDiscoveryCatalog();
  const [open, setOpen] = useState(false), [stage, setStage] = useState<string>("platform"), first = useRef("");
  const t = (en: string, arabic: string) => (ar ? arabic : en);

  const remember = useCallback((value: BusinessPlan, used: boolean) => dispatch(actions.setPageParameter({ pageId: PAGE, key: KEY, value: { planId: value.planId, version: value.version, used } satisfies PlanMark })), [dispatch]);
  const fill = useCallback((value: BusinessPlan) => {
    const before = store.getState().brand.pageParameters[PAGE]?.["discoverDraft"] as DiscoveryDraft | undefined, fields = planFields(value, catalog, before);
    dispatch(actions.setPageParameter({ pageId: PAGE, key: "discoverDraft", value: fields.draft }));
    if (fields.description) dispatch(actions.setBusinessDescription(fields.description));
    if (fields.audience) dispatch(actions.setTargetAudience(fields.audience));
    if (fields.keywords.length) dispatch(actions.setBrandKeywords(fields.keywords));
    if (fields.name) dispatch(actions.setBrandName(fields.name));
    if (fields.tagline) dispatch(actions.setTagline(fields.tagline));
    const id = `plan-v${value.version}`;
    if (fields.coreColors) dispatch(actions.applyBrandElement({ element: "colors", candidate: { id, rationale: "", coreColors: fields.coreColors } }));
    if (fields.typography) dispatch(actions.applyBrandElement({ element: "typography", candidate: { id, rationale: "", typography: fields.typography } }));
    remember(value, true);
  }, [catalog, dispatch, remember]);

  // The person pressed "Continue to Launch Your Brand" in the academy, so an untouched workspace needs no second question.
  useEffect(() => {
    if (!plan || !catalog || mark || first.current === plan.planId) return;
    const { brandName, pageParameters } = store.getState().brand, discovery = pageParameters[PAGE];
    first.current = plan.planId;
    if (!brandName && !getDiscoverySelection(discovery?.["nicheSelection"]) && !(discovery?.["discoverDraft"] as DiscoveryDraft | undefined)?.selection) fill(plan);
  }, [plan, catalog, mark, fill]);

  if (!plan) return null;
  const seen = mark?.planId === plan.planId && mark.version === plan.version, stages = (Object.keys(STAGES) as PlanStage[]).filter((key) => plan.pages[key]?.length);
  const hint = !seen
    ? t("Using it replaces the specialization, business, audience, brand name, tagline, colors and fonts.", "استخدامها بيغيّر التخصص والبيزنس والجمهور واسم البراند والجملة التعريفية والألوان والخطوط.")
    : !mark.used ? t("Your own values were kept.", "قيمك زي ما هي.")
    : !choice ? t(`“${plan.discovery.subNiche}” has no match in the list. Choose the closest specialization yourself.`, `«${plan.discovery.subNiche}» مالوش مقابل في القائمة. اختار أقرب تخصص بنفسك.`)
    : !matchSpecialization(plan, catalog) ? t(`Chosen here: ${choice.name}. Your plan’s own sub-niche, “${plan.discovery.subNiche}”, is not in the list, so check that this is still the closest.`, `المختار هنا: ${choice.name}. تخصص خطتك «${plan.discovery.subNiche}» مش موجود في القائمة، فراجع إن ده لسه الأقرب.`)
    : choice.confirmed ? t(`Niche and sub-niche: ${choice.name}. Confirmed.`, `المجال والتخصص: ${choice.name}. تم التأكيد.`)
    : t(`Niche and sub-niche: ${choice.name}. Check every field, then press “Confirm & Continue”.`, `المجال والتخصص: ${choice.name}. راجع كل خانة، وبعدها اضغط «تأكيد ومتابعة».`);
  return (
    <>
      <div className={`business-plan-bar${seen ? "" : " is-new"}`} role="status">
        {seen && mark.used ? <Check size={18} aria-hidden="true" /> : <FileText size={18} aria-hidden="true" />}
        <p>
          <strong>{seen ? (mark.used ? t(`Filled in from your plan, version ${plan.version}`, `اتملّى من خطتك، النسخة ${plan.version}`) : t(`Your plan, version ${plan.version}`, `خطتك، النسخة ${plan.version}`)) : mark ? t(`Version ${plan.version} of your plan is here`, `النسخة ${plan.version} من خطتك وصلت`) : t("Your Business Builder plan is here", "خطتك من Business Builder وصلت")}</strong>
          <span>{hint}</span>
        </p>
        <div>
          {!seen && <button type="button" className="is-main" disabled={!catalog} onClick={() => fill(plan)}><RefreshCw size={15} aria-hidden="true" />{mark ? t("Use the new version", "استخدم النسخة الجديدة") : t("Use my plan", "استخدم خطتي")}</button>}
          {!seen && <button type="button" onClick={() => remember(plan, false)}>{t("Keep what I have", "سيب اللي عندي")}</button>}
          {stages.length > 0 && <button type="button" onClick={() => { setStage(stages[0]!); setOpen(true); }}><BookOpen size={15} aria-hidden="true" />{t("Read the plan", "اقرأ الخطة")}</button>}
        </div>
      </div>
      <PlanReader plan={plan} groups={stages.map((key) => ({ key, label: ar ? STAGES[key].ar : STAGES[key].en, sections: plan.pages[key]! }))} active={stage} onActive={setStage} open={open} onOpenChange={setOpen} />
    </>
  );
}
