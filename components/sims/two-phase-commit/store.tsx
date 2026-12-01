"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialTwoPhaseSimState, twoPhaseReducer } from "./state";

const store = createSimStore("TwoPhaseCommit", twoPhaseReducer, initialTwoPhaseSimState);

/** Shares one 2PC run between the two-phase commit sim and the "show me" buttons in the page's prose. */
export const TwoPhaseCommitProvider = store.Provider;
export const useTwoPhaseCommit = store.useSim;
/** A prose button that puts the 2PC sim into the scenario its paragraph describes. */
export const ShowMeButton = store.ShowMe;
