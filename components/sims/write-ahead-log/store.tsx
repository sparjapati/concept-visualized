"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialWalState, walReducer } from "./state";

const store = createSimStore("Wal", walReducer, initialWalState);

/** Shares the transfer run between the sim and the "show me" buttons in the page's prose. */
export const WalProvider = store.Provider;
export const useWal = store.useSim;
/** A prose button that plays one run from the start. */
export const ShowMeWal = store.ShowMe;
