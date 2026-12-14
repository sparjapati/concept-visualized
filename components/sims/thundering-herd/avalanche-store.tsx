"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { avalancheReducer, initialAvalancheState } from "./avalanche-state";

const store = createSimStore("Avalanche", avalancheReducer, initialAvalancheState);

/** Shares the stampede-vs-avalanche run between its sim and the "show me" buttons in the prose. */
export const AvalancheProvider = store.Provider;
export const useAvalanche = store.useSim;
/** A prose button that runs one scenario under one fix from the start. */
export const ShowMeAvalanche = store.ShowMe;
