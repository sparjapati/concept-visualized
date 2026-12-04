"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { headersReducer, initialHeadersState } from "./state";

const store = createSimStore("HttpHeaders", headersReducer, initialHeadersState);

/** Shares the scenario between the sim and the "show me" buttons in the page's prose. */
export const HeadersProvider = store.Provider;
export const useHeaders = store.useSim;
/** A prose button that plays one scenario from the start. */
export const ShowMeHeaders = store.ShowMe;
