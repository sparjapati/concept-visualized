"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialPwaState, pwaReducer } from "./state";

const store = createSimStore("Pwa", pwaReducer, initialPwaState);

/** Shares the service-worker sim between the visual and the "show me" buttons in the page's prose. */
export const PwaProvider = store.Provider;
export const usePwa = store.useSim;
/** A prose button that puts the sim into a preset state and fires one request. */
export const ShowMePwa = store.ShowMe;
