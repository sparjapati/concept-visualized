"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialSyncStore, syncReducer } from "./state";

const store = createSimStore("Synchronized", syncReducer, initialSyncStore);

/** Shares the monitor sim between the visual and the "show me" buttons in the page's prose. */
export const SynchronizedProvider = store.Provider;
export const useSynchronized = store.useSim;
/** A prose button that loads and plays a preset scenario. */
export const ShowMeSynchronized = store.ShowMe;
