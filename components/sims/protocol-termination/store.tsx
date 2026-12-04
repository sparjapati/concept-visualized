"use client";

import { createSimStore } from "@/components/viz/sim-store";
import type { Backend, Edge } from "@/lib/sim/protocol-termination";

/** The protocol on each side of the proxy. */
export type TerminationState = { edge: Edge; backend: Backend };
export type TerminationAction = { type: "set"; edge?: Edge; backend?: Backend };

export function terminationReducer(state: TerminationState, action: TerminationAction): TerminationState {
  return { edge: action.edge ?? state.edge, backend: action.backend ?? state.backend };
}

const store = createSimStore("Termination", terminationReducer, (): TerminationState => ({ edge: "h2", backend: "keepalive" }));

/** Shares the two protocols between the sim and the "show me" buttons in the page's prose. */
export const TerminationProvider = store.Provider;
export const useTermination = store.useSim;
export const ShowMeTermination = store.ShowMe;
