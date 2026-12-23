"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { fjReducer, initialFjState } from "./state";

const store = createSimStore("ForkJoin", fjReducer, initialFjState);

/** Shares the ForkJoin sim between the visual and the "show me" buttons in the page's prose. */
export const ForkJoinProvider = store.Provider;
export const useForkJoin = store.useSim;
/** A prose button that starts the sim in a preset configuration. */
export const ShowMeForkJoin = store.ShowMe;
