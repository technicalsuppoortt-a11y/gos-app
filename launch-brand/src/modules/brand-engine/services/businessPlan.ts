import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/modules/brand-engine/firebase";
import { parseBusinessPlan, type BusinessPlan } from "../data/businessPlan";

/** The plan that came from Joe Academy with the last opening. Only the server writes it. */
export async function loadBusinessPlan(uid: string): Promise<BusinessPlan | null> {
  if (auth.currentUser?.uid !== uid) return null;
  return parseBusinessPlan((await getDoc(doc(db, "users", uid, "businessPlan", "current"))).data()?.["json"]);
}
