"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialVtSimState, vtReducer } from "./state";

const store = createSimStore("VirtualThreads", vtReducer, initialVtSimState);

/** Shares the virtual-thread sim between the visual and the "show me" buttons in the page's prose. */
export const VtProvider = store.Provider;
export const useVt = store.useSim;
/** A prose button that starts the sim in a preset configuration. */
export const ShowMeVt = store.ShowMe;
