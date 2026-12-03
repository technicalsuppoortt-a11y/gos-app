import { subscribeSaveNotifications } from "@/modules/brand-engine/services/saveNotifications";
import { useEffect, useRef } from "react";
import { useAppDispatch, useAppSelector } from "@/modules/brand-engine/store/hooks";
import { store } from "@/modules/brand-engine/store";
import { fingerprintBrandPages } from "@/modules/brand-engine/data/brandPages";
import { isBrandDraftSavePaused, retryBrandDraftSave, saveBrandDraft } from "@/modules/brand-engine/services/brandDraft";
import { activityActions } from "@/modules/brand-engine/store/activitySlice";
import { SaveToast } from "./SaveNotifications";
import { subscribeBrandDraft } from "@/modules/brand-engine/services/brandDraftRealtime";
import { saveFailureCode } from "@/modules/brand-engine/data/saveFailure";

function changedPages(previous: string, current: string): string[] {
  try {
    const before = JSON.parse(previous) as { pageId: string; parameters: unknown }[];
    const after = JSON.parse(current) as { pageId: string; parameters: unknown }[];
    return after
      .filter(
        (page) =>
          page.pageId !== "vision_journey" &&
          JSON.stringify(before.find((old) => old.pageId === page.pageId)?.parameters) !==
            JSON.stringify(page.parameters),
      )
      .map((page) => page.pageId);
  } catch {
    return [];
  }
}

export function DraftSync() {
  const dispatch = useAppDispatch();
  const uid = useAppSelector((state) => state.brand.userProfile?.uid || null);
  const retry = useAppSelector((state) => state.activity.retry);
  const acknowledged = useRef<{ uid: string | null; content: string }>({ uid: null, content: "" });
  const lastRetry = useRef({ uid, count: retry });

  useEffect(() => {
    if (!uid) return;
    return subscribeBrandDraft(uid);
  }, [uid, retry]);

  useEffect(() => {
    const initialContent = uid ? fingerprintBrandPages(store.getState().brand) : "";
    acknowledged.current = { uid, content: initialContent };
    dispatch(activityActions.setOwner({ uid, events: [] }));
  }, [uid, dispatch]);

  useEffect(() => {
    if (uid) return subscribeSaveNotifications(uid);
    return undefined;
  }, [uid, retry]);

  useEffect(() => {
    if (!uid) return;
    const reconnect = () => {
      if (!isBrandDraftSavePaused(uid)) dispatch(activityActions.retrySave());
    };
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [uid, dispatch]);

  useEffect(() => {
    const previous = lastRetry.current;
    lastRetry.current = { uid, count: retry };
    if (uid && previous.uid === uid && retry > previous.count) retryBrandDraftSave(uid);
  }, [uid, retry]);

  useEffect(() => {
    if (!uid) return;
    let active = true;
    let saveTimer = 0;
    let statusTimer = 0;
    let idleId: number | null = null;
    let lastBrandRef = store.getState().brand;
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    const cancelIdle = (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;

    const runIdle = (fn: () => void) => {
      if (idleId !== null) { cancelIdle?.(idleId); idleId = null; }
      if (idle) idleId = idle(() => { idleId = null; if (active) fn(); }, { timeout: 1200 });
      else fn();
    };

    const scheduleSave = (immediateStatus = false) => {
      if (!active) return;
      if (isBrandDraftSavePaused(uid)) {
        if (store.getState().activity.status !== "error") {
          dispatch(activityActions.saveFailed("resource-exhausted"));
        }
        return;
      }
      window.clearTimeout(statusTimer);
      window.clearTimeout(saveTimer);
      if (idleId !== null) { cancelIdle?.(idleId); idleId = null; }

      const markSaving = () => {
        if (!active) return;
        const currentContent = fingerprintBrandPages(store.getState().brand);
        if (acknowledged.current.uid === uid && currentContent === acknowledged.current.content) {
          if (store.getState().activity.dirty) dispatch(activityActions.setDirty(false));
          if (store.getState().activity.status === "saving") {
            dispatch(activityActions.setStatus("saved"));
          }
          return;
        }
        if (!store.getState().activity.dirty) dispatch(activityActions.setDirty(true));
        if (store.getState().activity.status !== "saving") {
          dispatch(activityActions.setStatus("saving"));
        }
      };

      if (immediateStatus) {
        runIdle(markSaving);
      } else {
        statusTimer = window.setTimeout(() => runIdle(markSaving), 950);
      }

      saveTimer = window.setTimeout(() => {
        if (!active) return;
        runIdle(() => {
          if (!active) return;
          const content = fingerprintBrandPages(store.getState().brand);
          if (acknowledged.current.uid === uid && content === acknowledged.current.content) {
            if (store.getState().activity.dirty) dispatch(activityActions.setDirty(false));
            if (store.getState().activity.status !== "saved") {
              dispatch(activityActions.setStatus("saved"));
            }
            return;
          }
          if (!store.getState().activity.dirty) dispatch(activityActions.setDirty(true));
          if (store.getState().activity.status !== "saving") {
            dispatch(activityActions.setStatus("saving"));
          }
          saveBrandDraft()
            .then(() => {
              if (!active) return;
              acknowledged.current = { uid, content: fingerprintBrandPages(store.getState().brand) };
              dispatch(activityActions.setStatus("saved"));
            })
            .catch((error: unknown) => {
              if (!active) return;
              const errorCode = saveFailureCode(error);
              dispatch(activityActions.saveFailed(errorCode));
              dispatch(
                activityActions.record({
                  id: crypto.randomUUID(),
                  type: "error",
                  timestamp: Date.now(),
                  pageIds: changedPages(acknowledged.current.content, content),
                  read: false,
                  errorCode,
                }),
              );
            });
        });
      }, 1850);
    };

    // Run once on mount/retry if unsaved changes exist.
    scheduleSave(false);

    const unsubscribe = store.subscribe(() => {
      const nextBrand = store.getState().brand;
      if (nextBrand === lastBrandRef) return;
      lastBrandRef = nextBrand;
      if (nextBrand.userProfile?.uid !== uid) return;
      scheduleSave(false);
    });

    return () => {
      active = false;
      unsubscribe();
      window.clearTimeout(statusTimer);
      window.clearTimeout(saveTimer);
      if (idleId !== null) cancelIdle?.(idleId);
    };
  }, [uid, retry, dispatch]);

  return <SaveToast />;
}
