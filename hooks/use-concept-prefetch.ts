"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

type Connection = { saveData?: boolean; effectiveType?: string };

export function canPrefetchConcept(href: string, viewport = false) {
  const { connection } = navigator as Navigator & { connection?: Connection };
  return href.startsWith("/concepts/") && navigator.onLine && !connection?.saveData &&
    !(viewport && connection?.effectiveType === "3g") &&
    !["slow-2g", "2g"].includes(connection?.effectiveType ?? "");
}

// Wait for typing or keyboard navigation to settle before warming one result.
export function useConceptPrefetch(href: string | null) {
  const router = useRouter();
  useEffect(() => {
    if (!href || !canPrefetchConcept(href)) return;
    const timer = window.setTimeout(() => router.prefetch(href), 180);
    return () => window.clearTimeout(timer);
  }, [href, router]);
}
