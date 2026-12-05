"use client";

import { createSimStore } from "@/components/viz/sim-store";
import type { Api, Era, Profile } from "@/lib/sim/dev-random";

/** The boot scenario shared by the sim and the "show me" buttons in the prose. */
export type BootState = { era: Era; profile: Profile; cpuRng: boolean; api: Api; t: number };
export type BootAction = { type: "set"; patch: Partial<BootState> };

export function bootReducer(state: BootState, action: BootAction): BootState {
  return { ...state, ...action.patch };
}

const store = createSimStore("DevRandom", bootReducer, (): BootState => ({ era: "modern", profile: "embedded", cpuRng: false, api: "dev-urandom", t: 1 }));

export const DevRandomProvider = store.Provider;
export const useDevRandom = store.useSim;
export const ShowMeBoot = store.ShowMe;
