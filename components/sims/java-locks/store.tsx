"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialLocksState, locksReducer } from "./state";

const store = createSimStore("Locks", locksReducer, initialLocksState);

/** Shares the readers-and-writers sim between the visual, the comparison table and the prose. */
export const LocksProvider = store.Provider;
export const useLocks = store.useSim;
/** A prose button that loads a preset into the sim and plays it. */
export const ShowMeLocks = store.ShowMe;
