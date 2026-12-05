"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_SPEED, createSpeedSetting, speedSetting, type Speed } from "@/lib/sim-speed";

let listeningToOtherTabs = false;

function subscribe(onChange: () => void) {
  if (!listeningToOtherTabs) {
    listeningToOtherTabs = true;
    window.addEventListener("storage", (e) => {
      if (e.key === null || e.key === createSpeedSetting.KEY) speedSetting.reload();
    });
  }
  return speedSetting.subscribe(onChange);
}

/** The site-wide simulation speed and its setter. Server and first client render read 1×. */
export function useSimSpeed(): [Speed, (s: Speed) => void] {
  const speed = useSyncExternalStore(subscribe, speedSetting.get, () => DEFAULT_SPEED);
  return [speed, speedSetting.set];
}
