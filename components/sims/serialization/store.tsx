"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { DEFAULT_OPTIONS, type RoundTripConfig } from "@/lib/sim/serialization";

export const DEFAULT_CONFIG: RoundTripConfig = { ...DEFAULT_OPTIONS, change: "none", format: "jdk", jsonIdentity: false };

export type RoundTripAction = { type: "set"; patch: Partial<RoundTripConfig> };

export function roundTripReducer(state: RoundTripConfig, action: RoundTripAction): RoundTripConfig {
  return { ...state, ...action.patch };
}

const store = createSimStore("RoundTrip", roundTripReducer, (): RoundTripConfig => DEFAULT_CONFIG);

/** Shares the round-trip settings between the sim and the "show me" buttons in the page's prose. */
export const RoundTripProvider = store.Provider;
export const useRoundTrip = store.useSim;
export const ShowMeRoundTrip = store.ShowMe;
