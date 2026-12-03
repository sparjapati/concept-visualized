"use client";

import { createSimStore } from "@/components/viz/sim-store";

/** The sample the main sim shows: how many requests, and what share of them are the 8 s tail. */
export type SampleState = { n: number; tailShare: number };
export type SampleAction = { type: "set"; n?: number; tailShare?: number };

export function sampleReducer(state: SampleState, action: SampleAction): SampleState {
  return { n: action.n ?? state.n, tailShare: action.tailShare ?? state.tailShare };
}

const store = createSimStore("Sample", sampleReducer, (): SampleState => ({ n: 1000, tailShare: 0.02 }));

/** Shares the sample between the sim and the "show me" buttons in the page's prose. */
export const SampleProvider = store.Provider;
export const useSample = store.useSim;
export const ShowMeSample = store.ShowMe;
