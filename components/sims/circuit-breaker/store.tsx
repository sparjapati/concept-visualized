"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { breakerReducer, initialBreakerSimState } from "./state";

const store = createSimStore("Breaker", breakerReducer, initialBreakerSimState);

/** Shares the breaker sim between the visual and the "show me" buttons in the page's prose. */
export const BreakerProvider = store.Provider;
export const useBreaker = store.useSim;
/** A prose button that starts the sim in a preset scenario. */
export const ShowMeBreaker = store.ShowMe;
