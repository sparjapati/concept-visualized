"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialPoolSimState, poolReducer } from "./state";

const store = createSimStore("Pool", poolReducer, initialPoolSimState);

/** Shares the thread-pool sim between the visual and the "show me" buttons in the page's prose. */
export const PoolProvider = store.Provider;
export const usePool = store.useSim;
/** A prose button that starts the sim in a preset configuration. */
export const ShowMePool = store.ShowMe;
