"use client";

import { useSyncExternalStore } from "react";
import { createVisitedConcepts, NO_VISITS, visitedConcepts } from "@/lib/visited-concepts";

let listeningToOtherTabs = false;

function subscribe(onChange: () => void) {
  if (!listeningToOtherTabs) {
    listeningToOtherTabs = true;
    window.addEventListener("storage", (e) => {
      // `key` is null when another tab cleared all of storage.
      if (e.key === null || e.key === createVisitedConcepts.KEY) visitedConcepts.reload();
    });
  }
  return visitedConcepts.subscribe(onChange);
}

/**
 * The slugs of the concept pages this reader has opened. Server rendering and the first client render both read
 * nothing visited, so hydration matches; the saved visits apply right after.
 */
export function useVisitedConcepts(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, visitedConcepts.get, () => NO_VISITS);
}
