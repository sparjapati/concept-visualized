"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { memoryFrames, type Alignment, type MemFrame, type Scenario } from "@/lib/sim/java-memory";

const cache = new Map<Scenario, MemFrame[]>();
export function cachedMemoryFrames(scenario: Scenario): MemFrame[] {
  let frames = cache.get(scenario);
  if (!frames) {
    frames = memoryFrames(scenario);
    cache.set(scenario, frames);
  }
  return frames;
}

/** The program sim: which scenario, which step, and whether auto-play is on. */
export type MemoryState = FramePlayerState<Scenario>;
export const memoryReducer = framePlayerReducer<Scenario>((s) => cachedMemoryFrames(s).length - 1);
export const initialMemory = (): MemoryState => initialFramePlayer<Scenario>("call-return");

const memory = createSimStore("Memory", memoryReducer, initialMemory);
export const MemoryProvider = memory.Provider;
export const useMemory = memory.useSim;
export const ShowMeMemory = memory.ShowMe;

/** The compressed-oops sim: the maximum heap, the object alignment and whether compact object headers are on. */
export type OopsState = { heapGb: number; alignment: Alignment; compact: boolean };
export type OopsAction = { type: "set"; heapGb?: number; alignment?: Alignment; compact?: boolean };
export const initialOops = (): OopsState => ({ heapGb: 31, alignment: 8, compact: false });
export function oopsReducer(state: OopsState, action: OopsAction): OopsState {
  return {
    heapGb: action.heapGb ?? state.heapGb,
    alignment: action.alignment ?? state.alignment,
    compact: action.compact ?? state.compact,
  };
}

const oops = createSimStore("Oops", oopsReducer, initialOops);
export const OopsProvider = oops.Provider;
export const useOops = oops.useSim;
export const ShowMeOops = oops.ShowMe;
