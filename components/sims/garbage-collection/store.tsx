"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { graphReducer, initialGraph, type GraphAction, type GraphState, type Mode } from "@/lib/sim/garbage-collection";

/** Everything the graph reducer takes, plus a preset: start in `mode` and then apply `steps`. */
export type ReclaimAction = GraphAction | { type: "scenario"; mode: Mode; steps: GraphAction[] };

export function reclaimReducer(state: GraphState, action: ReclaimAction): GraphState {
  if (action.type === "scenario") return action.steps.reduce(graphReducer, initialGraph(action.mode));
  return graphReducer(state, action);
}

const store = createSimStore("Reclaim", reclaimReducer, (): GraphState => initialGraph("tracing"));

/** Shares the object graph between the main sim and the "show me" buttons in the page's prose. */
export const ReclaimProvider = store.Provider;
export const useReclaim = store.useSim;
export const ShowMeReclaim = store.ShowMe;
