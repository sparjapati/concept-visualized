"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { deadlockReducer, initialDeadlockState } from "./state";

const store = createSimStore("Deadlock", deadlockReducer, initialDeadlockState);

/** Shares the wait-for-graph sim between the visual, the conditions checklist and the prose "show me" buttons. */
export const DeadlockProvider = store.Provider;
export const useDeadlock = store.useSim;
/** A prose button that puts the sim into a mode's demo and plays it. */
export const ShowMeDeadlock = store.ShowMe;
