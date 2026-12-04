"use client";

import { createSimStore } from "@/components/viz/sim-store";
import type { Path } from "@/lib/sim/proxies";

/** Which way the request travels. */
export type PathState = { path: Path };
export type PathAction = { type: "set"; path: Path };

export function pathReducer(_state: PathState, action: PathAction): PathState {
  return { path: action.path };
}

const store = createSimStore("ProxyPath", pathReducer, (): PathState => ({ path: "direct" }));

/** Shares the path between the sim and the "show me" buttons in the page's prose. */
export const PathProvider = store.Provider;
export const usePath = store.useSim;
export const ShowMePath = store.ShowMe;
