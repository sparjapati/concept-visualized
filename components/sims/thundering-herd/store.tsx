"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { herdReducer, initialHerdState } from "./state";

const store = createSimStore("Herd", herdReducer, initialHerdState);

/** Shares the stampede run between the sim and the "show me" buttons in the page's prose. */
export const HerdProvider = store.Provider;
export const useHerd = store.useSim;
/** A prose button that runs one mitigation from the start. */
export const ShowMeHerd = store.ShowMe;
