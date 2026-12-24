"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { atomicsReducer, initialAtomicsState } from "./state";

const store = createSimStore("Atomics", atomicsReducer, initialAtomicsState);

/** Shares the counter-race / ABA sim between the visual and the "show me" buttons in the prose. */
export const AtomicsProvider = store.Provider;
export const useAtomics = store.useSim;
/** A prose button that puts the sim into a preset and plays it. */
export const ShowMeAtomics = store.ShowMe;
