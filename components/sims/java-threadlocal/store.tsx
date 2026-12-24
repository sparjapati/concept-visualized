"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { DEFAULT_TL_CONFIG, configKey, threadLocalFrames, type TlConfig, type TlFrame } from "@/lib/sim/java-threadlocal";

const cache = new Map<string, TlFrame[]>();
export function cachedTlFrames(config: TlConfig): TlFrame[] {
  const key = configKey(config);
  let frames = cache.get(key);
  if (!frames) {
    frames = threadLocalFrames(config);
    cache.set(key, frames);
  }
  return frames;
}

/** The ThreadLocal sim: which config (mode and toggles), which step, and whether auto-play is on. */
export type TlState = FramePlayerState<TlConfig>;
export const tlReducer = framePlayerReducer<TlConfig>((c) => cachedTlFrames(c).length - 1);
export const initialTl = (): TlState => initialFramePlayer<TlConfig>(DEFAULT_TL_CONFIG);

const store = createSimStore("ThreadLocal", tlReducer, initialTl);
/** Shares the ThreadLocal sim between the visual and the "show me" buttons in the page's prose. */
export const TlProvider = store.Provider;
export const useTl = store.useSim;
/** A prose button that puts the sim in a preset config and plays it. */
export const ShowMeTl = store.ShowMe;
