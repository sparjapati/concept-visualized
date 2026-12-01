"use client";

import { useSyncExternalStore } from "react";
import { createResumeSetting, resumeSetting } from "@/lib/resume-setting";

let listeningToOtherTabs = false;

function subscribe(onChange: () => void) {
  if (!listeningToOtherTabs) {
    listeningToOtherTabs = true;
    window.addEventListener("storage", (e) => {
      // `key` is null when another tab cleared all of storage, which can include this setting.
      if (e.key === null || e.key === createResumeSetting.KEY) resumeSetting.reload();
    });
  }
  return resumeSetting.subscribe(onChange);
}

/**
 * The "Resume simulations when I come back" setting and its setter. Server rendering and the
 * first client render both read off, so hydration matches; the saved value applies right after.
 */
export function useResumeSetting(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, resumeSetting.get, () => false);
  return [on, resumeSetting.set];
}
