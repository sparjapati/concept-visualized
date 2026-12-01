"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { capReducer, initialCapSimState } from "./state";

const store = createSimStore("Cap", capReducer, initialCapSimState);

/** Shares one five-replica cluster between the CAP sim and the "show me" buttons in the page's prose. */
export const CapProvider = store.Provider;
export const useCap = store.useSim;
/** A prose button that puts the CAP sim into the scenario its paragraph describes. */
export const ShowMeButton = store.ShowMe;
