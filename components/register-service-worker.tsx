"use client";

import { useEffect } from "react";

/** Registers public/sw.js in production builds only, so `next dev` never serves cached pages. */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // Not fatal: the site works the same without offline support.
    });
  }, []);
  return null;
}
