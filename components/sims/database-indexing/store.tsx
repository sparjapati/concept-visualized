"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { indexReducer, initialIndexState } from "./state";

const store = createSimStore("Index", indexReducer, initialIndexState);

/** Shares the B+tree sim between the visual and the "show me" buttons in the page's prose. */
export const IndexProvider = store.Provider;
export const useIndexSim = store.useSim;
/** A prose button that puts the B+tree sim into a preset state. */
export const ShowMeIndex = store.ShowMe;
