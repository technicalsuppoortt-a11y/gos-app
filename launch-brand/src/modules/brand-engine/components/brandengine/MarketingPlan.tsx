import { useState } from "react";
import { CalendarDays, FileText, Magnet, Megaphone, MessagesSquare, Phone, Target, Video, Zap, type LucideIcon } from "lucide-react";
import { marketingSections } from "@/modules/brand-engine/data/businessPlan";
import { useBusinessPlan } from "@/modules/brand-engine/hooks/useBusinessPlan";
import { usePlanChoice } from "@/modules/brand-engine/hooks/usePlanChoice";
import { actions } from "@/modules/brand-engine/store/brandSlice";
import { useAppDispatch, useAppSelector } from "@/modules/brand-engine/store/hooks";
import { PlanReader } from "./PlanReader";
import "./BusinessPlan.css";

const ICONS: Record<number, LucideIcon> = { 10: Magnet, 11: MessagesSquare, 12: Zap, 13: Video, 14: Phone, 15: CalendarDays, 17: Megaphone };

/** The marketing half of "Marketing & Deployment": the niche of this workspace and the plan's own texts, ready to copy. */
export function MarketingPlan() {
  const dispatch = useAppDispatch(), ar = useAppSelector((state) => state.brand.language) === "ar", plan = useBusinessPlan(), choice = usePlanChoice();
  const [active, setActive] = useState(""), [open, setOpen] = useState(false), t = (en: string, arabic: string) => (ar ? arabic : en);
  const sections = plan ? marketingSections(plan) : [];
  if (!plan || !sections.length) return null;
  const groups = sections.map((section) => ({ key: String(section.id), label: ar ? section.title.ar : section.title.en, sections: [section] }));
  return (
    <section className="marketing-plan" aria-labelledby="marketing-plan-title">
      <header>
        <Megaphone size={18} aria-hidden="true" />
        <div>
          <h2 id="marketing-plan-title">{t("Your marketing, from your plan", "تسويقك من خطتك")}</h2>
          <p>{t(`For “${plan.discovery.subNiche}”. Open a part to read it and copy it.`, `لتخصص «${plan.discovery.subNiche}». افتح أي جزء عشان تقراه وتنسخه.`)}</p>
        </div>
        <div className={`marketing-plan-niche${choice?.confirmed ? " is-confirmed" : ""}`}>
          <Target size={15} aria-hidden="true" />
          <span>{choice ? choice.name : t("No niche chosen yet", "لسه مفيش مجال مختار")}</span>
          {choice?.confirmed ? <small>{t("Confirmed", "تم التأكيد")}</small> : <button type="button" onClick={() => dispatch(actions.setStep(13))}>{t("Confirm it in step 1", "أكّده في الخطوة 1")}</button>}
        </div>
      </header>
      <ul>
        {groups.map(({ key, label }) => {
          const Icon = ICONS[Number(key)] ?? FileText;
          return <li key={key}><button type="button" onClick={() => { setActive(key); setOpen(true); }}><Icon size={16} aria-hidden="true" />{label}</button></li>;
        })}
      </ul>
      <PlanReader plan={plan} groups={groups} active={active} onActive={setActive} open={open} onOpenChange={setOpen} />
    </section>
  );
}
