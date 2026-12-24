"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialLockSimState, lockSimReducer } from "./state";

const store = createSimStore("DistributedLocks", lockSimReducer, initialLockSimState);

/** Shares the lock sim between the visual and the "show me" buttons in the page's prose. */
export const LockProvider = store.Provider;
export const useLockSim = store.useSim;
/** A prose button that starts the sim with a preset lock style and fault. */
export const ShowMeLock = store.ShowMe;
