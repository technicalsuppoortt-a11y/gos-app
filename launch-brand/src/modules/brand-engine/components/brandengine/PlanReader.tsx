import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/modules/brand-engine/components/ui/sheet";
import { sectionText, type BusinessPlan, type PlanSection } from "@/modules/brand-engine/data/businessPlan";
import { useAppSelector } from "@/modules/brand-engine/store/hooks";
import { PlanBlocks } from "./PlanBlocks";

export type PlanGroup = { key: string; label: string; sections: PlanSection[] };

function CopyButton({ section }: { section: PlanSection }) {
  const ar = useAppSelector((state) => state.brand.language) === "ar", [state, setState] = useState<"" | "copied" | "failed">("");
  const copy = () => navigator.clipboard.writeText(sectionText(section)).then(() => setState("copied"), () => setState("failed"));
  return (
    <button type="button" className="business-plan-copy" onClick={() => void copy()} onBlur={() => setState("")}>
      {state === "copied" ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
      <span role="status">{state === "copied" ? (ar ? "اتنسخ" : "Copied") : state === "failed" ? (ar ? "النسخ ماشتغلش، حدد النص وانسخه" : "Copying did not work. Select the text instead") : ar ? "انسخ الجزء ده" : "Copy this part"}</span>
    </button>
  );
}

/** Parts of the plan in a side sheet, as they were written. For reading and copying only. */
export function PlanReader({ plan, groups, active, onActive, open, onOpenChange }: {
  plan: BusinessPlan; groups: PlanGroup[]; active: string; onActive: (key: string) => void; open: boolean; onOpenChange: (open: boolean) => void;
}) {
  const ar = useAppSelector((state) => state.brand.language) === "ar", t = (en: string, arabic: string) => (ar ? arabic : en);
  const { key, sections } = groups.find((group) => group.key === active) ?? groups[0] ?? { key: "", sections: [] };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="business-plan-sheet" side={ar ? "left" : "right"} dir={ar ? "rtl" : "ltr"}>
        <SheetHeader>
          <SheetTitle>{plan.brand.name || t("Your plan", "خطتك")}</SheetTitle>
          <SheetDescription>{t(`Version ${plan.version}. For reading: change the plan in Joe Academy.`, `النسخة ${plan.version}. للقراءة: التعديل بيكون من Joe Academy.`)}{plan.example ? ` ${t("Example content, not real research.", "محتوى تجريبي، مش بحث حقيقي.")}` : ""}</SheetDescription>
        </SheetHeader>
        <nav aria-label={t("Parts of the plan", "أجزاء الخطة")}>{groups.map((group) => <button key={group.key} type="button" aria-current={group.key === key ? "true" : undefined} onClick={() => onActive(group.key)}>{group.label}</button>)}</nav>
        <article key={key} dir={plan.language === "ar" ? "rtl" : "ltr"} lang={plan.language} tabIndex={0}>
          {sections.map((section) => <details key={section.id} open={section === sections[0]}><summary>{plan.language === "ar" ? section.title.ar : section.title.en}</summary><CopyButton section={section} /><PlanBlocks blocks={section.blocks} /></details>)}
        </article>
      </SheetContent>
    </Sheet>
  );
}
