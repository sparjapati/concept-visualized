"use client";

import { createSimStore } from "@/components/viz/sim-store";
import type { Mode } from "@/lib/sim/redis-persistence";

/** Which persistence mode is on, and when the crash happens, in seconds. */
export type CrashState = { mode: Mode; crashAt: number };
export type CrashAction = { type: "set"; mode?: Mode; crashAt?: number };

export function crashReducer(state: CrashState, action: CrashAction): CrashState {
  return { mode: action.mode ?? state.mode, crashAt: action.crashAt ?? state.crashAt };
}

const store = createSimStore("RedisCrash", crashReducer, (): CrashState => ({ mode: "rdb", crashAt: 45 }));

/** Shares the crash settings between the sim and the "show me" buttons in the page's prose. */
export const RedisCrashProvider = store.Provider;
export const useRedisCrash = store.useSim;
export const ShowMeRedisCrash = store.ShowMe;
