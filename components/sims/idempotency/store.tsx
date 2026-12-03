"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { idemReducer, initialIdemState } from "./state";

const store = createSimStore("Idem", idemReducer, initialIdemState);

/** Shares the order-API run between the sim and the "show me" buttons in the page's prose. */
export const IdemProvider = store.Provider;
export const useIdem = store.useSim;
/** A prose button that runs one scenario against one way of handling keys. */
export const ShowMeIdem = store.ShowMe;
