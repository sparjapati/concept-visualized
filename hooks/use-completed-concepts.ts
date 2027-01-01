"use client";

import { useSyncExternalStore } from "react";
import { solved, SOLVED_KEY, bookmarks, BOOKMARK_KEY, createCompletedConcepts, NONE_COMPLETED, completedConcepts } from "@/lib/completed-concepts";

let listeningToOtherTabs = false;

function listenToStorage() {
  if (!listeningToOtherTabs) {
    listeningToOtherTabs = true;
    window.addEventListener("storage", (e) => {
      // `key` is null when another tab cleared all of storage.
      if (e.key === null || e.key === createCompletedConcepts.KEY) completedConcepts.reload();
      if (e.key === null || e.key === BOOKMARK_KEY) bookmarks.reload();
      if (e.key === null || e.key === SOLVED_KEY) solved.reload();
    });
  }
}

function subscribe(onChange: () => void) {
  listenToStorage();
  return completedConcepts.subscribe(onChange);
}

function subscribeBookmarks(onChange: () => void) {
  listenToStorage();
  return bookmarks.subscribe(onChange);
}

export function useBookmarks() {
  return useSyncExternalStore(subscribeBookmarks, bookmarks.get, () => NONE_COMPLETED);
}

/**
 * The slugs of the concept pages this reader has marked completed. Server rendering and the first client render both read
 * nothing completed, so hydration matches; the saved marks apply right after.
 */
export function useCompletedConcepts(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, completedConcepts.get, () => NONE_COMPLETED);
}

function subscribeSolved(update: () => void) {
  listenToStorage();
  return solved.subscribe(update);
}

export function useSolved() {
  return useSyncExternalStore(subscribeSolved, solved.get, () => NONE_COMPLETED);
}
