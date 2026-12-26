"use client";

import { useSyncExternalStore } from "react";
import { createCompletedConcepts, NONE_COMPLETED, completedConcepts } from "@/lib/completed-concepts";

let listeningToOtherTabs = false;

function subscribe(onChange: () => void) {
  if (!listeningToOtherTabs) {
    listeningToOtherTabs = true;
    window.addEventListener("storage", (e) => {
      // `key` is null when another tab cleared all of storage.
      if (e.key === null || e.key === createCompletedConcepts.KEY) completedConcepts.reload();
    });
  }
  return completedConcepts.subscribe(onChange);
}

/**
 * The slugs of the concept pages this reader has marked completed. Server rendering and the first client render both read
 * nothing completed, so hydration matches; the saved marks apply right after.
 */
export function useCompletedConcepts(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, completedConcepts.get, () => NONE_COMPLETED);
}
