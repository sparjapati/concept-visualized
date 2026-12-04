"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { electionReducer, initialElectionState } from "./state";

const store = createSimStore("ZkElection", electionReducer, initialElectionState);

/** Shares the run between the sim and the "show me" buttons in the page's prose. */
export const ElectionProvider = store.Provider;
export const useElection = store.useSim;
/** A prose button that plays one run from the start. */
export const ShowMeElection = store.ShowMe;
