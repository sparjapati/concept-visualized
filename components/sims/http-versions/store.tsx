"use client";

import { createSimStore } from "@/components/viz/sim-store";
import type { Protocol } from "@/lib/sim/http-versions";

/** Which protocol the page loads over, and whether one packet is lost. */
export type LoadState = { protocol: Protocol; lossy: boolean };
export type LoadAction = { type: "set"; protocol?: Protocol; lossy?: boolean };

export function loadReducer(state: LoadState, action: LoadAction): LoadState {
  return { protocol: action.protocol ?? state.protocol, lossy: action.lossy ?? state.lossy };
}

const store = createSimStore("PageLoad", loadReducer, (): LoadState => ({ protocol: "h1.1", lossy: false }));

/** Shares the waterfall's settings between the sim and the "show me" buttons in the page's prose. */
export const PageLoadProvider = store.Provider;
export const usePageLoad = store.useSim;
export const ShowMePageLoad = store.ShowMe;
