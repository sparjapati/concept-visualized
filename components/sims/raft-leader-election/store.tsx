"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialRaftState, raftReducer } from "./state";

const store = createSimStore("Raft", raftReducer, initialRaftState);

/** Shares the Raft sim between the visual and the "show me" buttons in the page's prose. */
export const RaftProvider = store.Provider;
export const useRaft = store.useSim;
/** A prose button that starts the sim in a preset scenario. */
export const ShowMeRaft = store.ShowMe;
