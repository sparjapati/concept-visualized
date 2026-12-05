"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { PRINCIPLES, SCENARIOS, type Principle, type Side } from "@/lib/sim/solid";

/** Which principle, which design, and which change requests are selected for each principle. */
export type BlastState = { principle: Principle; side: Side; selected: Record<Principle, string[]> };
export type BlastAction =
  | { type: "set"; principle?: Principle; side?: Side; changes?: string[] }
  | { type: "toggle"; id: string };

export function blastReducer(state: BlastState, action: BlastAction): BlastState {
  if (action.type === "toggle") {
    const current = state.selected[state.principle];
    const next = current.includes(action.id) ? current.filter((x) => x !== action.id) : [...current, action.id];
    return { ...state, selected: { ...state.selected, [state.principle]: next } };
  }
  const principle = action.principle ?? state.principle;
  return {
    principle,
    side: action.side ?? state.side,
    selected: action.changes ? { ...state.selected, [principle]: action.changes } : state.selected,
  };
}

function init(): BlastState {
  const selected = Object.fromEntries(PRINCIPLES.map((p) => [p, SCENARIOS[p].defaultChanges])) as Record<Principle, string[]>;
  return { principle: "ocp", side: "before", selected };
}

const store = createSimStore("Blast", blastReducer, init);

/** Shares the principle, design and selected changes between the sim and the "show me" buttons in the prose. */
export const BlastProvider = store.Provider;
export const useBlast = store.useSim;
export const ShowMeBlast = store.ShowMe;
