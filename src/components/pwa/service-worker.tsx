"use client";

import { useEffect } from "react";

/** Registers /sw.js (offline page only; no data caching). Production builds only. */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Installation still works without it; nothing to show the user.
    });
  }, []);
  return null;
}
