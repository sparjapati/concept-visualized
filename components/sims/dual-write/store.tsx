"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { dualWriteReducer, initialDualWriteState } from "./state";

const store = createSimStore("DualWrite", dualWriteReducer, initialDualWriteState);

/** Shares the run between the sim and the "show me" buttons in the page's prose. */
export const DualWriteProvider = store.Provider;
export const useDualWrite = store.useSim;
/** A prose button that plays one run from the start. */
export const ShowMeDualWrite = store.ShowMe;
