"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialRingState, ringReducer } from "./state";

const store = createSimStore("HashRing", ringReducer, initialRingState);

/** Shares one ring between the sim and the "show me" buttons in the page's prose. */
export const HashRingProvider = store.Provider;
export const useHashRing = store.useSim;
/** A prose button that puts the ring sim into the state its paragraph describes. */
export const ShowMeButton = store.ShowMe;
