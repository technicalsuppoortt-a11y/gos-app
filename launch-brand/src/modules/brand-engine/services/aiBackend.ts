import { auth } from "@/modules/brand-engine/firebase";
import { isDevPreview } from "@/modules/brand-engine/services/brandDraft";
import { invokeDirectAI, type DirectAIOptions } from "./directAI.js";
import { invokeLocalPreviewAI } from "./localPreviewAI.js";

export type InvokeAIOptions = DirectAIOptions;

// Spark mode: browser provider requests and owner-scoped Firestore persistence.
export async function invokeAI<T>(name: string, input: unknown, options?: InvokeAIOptions): Promise<T> {
  if (!auth.currentUser) throw Object.assign(new Error("Sign in to use AI."), { code: "ai/unauthenticated" });
  const uid = auth.currentUser.uid;
  if (isDevPreview()) {
    const previewResult = (await invokeLocalPreviewAI(name, input)) as T;
    if (options?.signal?.aborted)
      throw Object.assign(new Error("Generation cancelled."), { code: "ai/cancelled", diagnostic: "user-cancelled" });
    if (auth.currentUser?.uid !== uid)
      throw Object.assign(new Error("Account changed."), { code: "ai/unauthenticated" });
    return previewResult;
  }
  const result = (await invokeDirectAI(name, input, options)) as T;
  if (auth.currentUser?.uid !== uid)
    throw Object.assign(new Error("Account changed."), { code: "ai/unauthenticated" });
  return result;
}
