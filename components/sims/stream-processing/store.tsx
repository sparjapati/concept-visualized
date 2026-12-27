"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { DEFAULT_SIZE, END, SIZES, initialSettings, type StreamSettings } from "@/lib/sim/stream-processing";

export type StreamSimState = StreamSettings & { now: number; playing: boolean };

/** Every action is a patch; switching window type picks that type's default size if needed. */
export function streamReducer(state: StreamSimState, patch: Partial<StreamSimState>): StreamSimState {
  const next = { ...state, ...patch };
  if (!SIZES[next.windowType].includes(next.size)) next.size = DEFAULT_SIZE[next.windowType];
  return next;
}

export const initialStreamState = (): StreamSimState => ({ ...initialSettings, now: END, playing: false });

const store = createSimStore("Stream", streamReducer, initialStreamState);

export const StreamProvider = store.Provider;
export const useStream = store.useSim;
/** A prose button that puts the sim into a preset and shows the whole replay. */
export const ShowStream = store.ShowMe;
