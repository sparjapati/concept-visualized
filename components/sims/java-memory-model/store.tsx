"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { SCENARIOS, scenarioById } from "@/lib/sim/java-memory-model";

/** Which litmus test and how its fields are declared; `selected` is the outcome key whose execution is drawn. */
export type JmmState = { scenario: string; variant: string; selected: string | null };
export type JmmAction = { type: "set"; scenario?: string; variant?: string } | { type: "select"; key: string };

export const initialJmmState = (): JmmState => ({ scenario: SCENARIOS[0].id, variant: SCENARIOS[0].variants[0].id, selected: null });

export function jmmReducer(state: JmmState, action: JmmAction): JmmState {
  if (action.type === "select") return { ...state, selected: action.key };
  const scenario = scenarioById(action.scenario ?? state.scenario);
  const changedScenario = scenario.id !== state.scenario;
  const wanted = action.variant ?? (changedScenario ? scenario.variants[0].id : state.variant);
  const variant = scenario.variants.find((v) => v.id === wanted) ?? scenario.variants[0];
  return { scenario: scenario.id, variant: variant.id, selected: null };
}

const store = createSimStore("Jmm", jmmReducer, initialJmmState);

/** Shares the chosen litmus test between the simulator and the "show me" buttons in the prose. */
export const JmmProvider = store.Provider;
export const useJmm = store.useSim;
export const ShowMeJmm = store.ShowMe;
