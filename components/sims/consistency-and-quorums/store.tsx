"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialQuorumState, quorumReducer } from "./state";

const store = createSimStore("Quorum", quorumReducer, initialQuorumState);

/** Shares the quorum sim between the visual and the "show me" buttons in the page's prose. */
export const QuorumProvider = store.Provider;
export const useQuorum = store.useSim;
/** A prose button that puts the sim into a preset and plays a run that shows it. */
export const ShowMeQuorum = store.ShowMe;
