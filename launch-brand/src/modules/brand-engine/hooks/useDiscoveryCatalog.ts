import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/modules/brand-engine/firebase";
import { starterCatalog } from "@/modules/brand-engine/configuration/catalog";
import type { DiscoveryCatalog } from "@/modules/brand-engine/data/discovery";
import { subscribeDiscoveryCatalog } from "@/modules/brand-engine/services/discoveryCatalog";

/** Only the published catalog reaches business owners. Seed optimistically with bundled starterCatalog so Step 1 renders in 0ms without waiting on Firestore WebChannel. */
export function useDiscoveryCatalog() {
  const [catalog, setCatalog] = useState<DiscoveryCatalog | null>(() => starterCatalog);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let stopCatalog: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stopCatalog?.();
      setError(null);
      if (!user) {
        setCatalog(starterCatalog);
        setLoading(false);
        return;
      }
      stopCatalog = subscribeDiscoveryCatalog(
        (value) => {
          setCatalog(value ?? starterCatalog);
          setLoading(false);
          setError(null);
        },
        (cause) => {
          // Keep starterCatalog interactive unless there is no catalog at all.
          setCatalog((current) => current ?? starterCatalog);
          setLoading(false);
          setError(cause.message);
        },
      );
    });
    return () => {
      stopAuth();
      stopCatalog?.();
    };
  }, [attempt]);
  useEffect(() => {
    if (!error) return;
    const reconnect = () => {
      if (auth.currentUser) setAttempt((value) => value + 1);
    };
    window.addEventListener("focus", reconnect);
    window.addEventListener("online", reconnect);
    return () => {
      window.removeEventListener("focus", reconnect);
      window.removeEventListener("online", reconnect);
    };
  }, [error]);
  return {
    catalog,
    loading,
    error,
    source: error ? ("error" as const) : catalog ? ("published" as const) : ("missing" as const),
    retry: () => setAttempt((value) => value + 1),
  };
}
