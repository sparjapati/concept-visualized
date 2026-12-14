"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialRetryState, retryReducer } from "./state";

const store = createSimStore("Retry", retryReducer, initialRetryState);

/** Shares the retry run between the sim and the "show me" buttons in the page's prose. */
export const RetryProvider = store.Provider;
export const useRetry = store.useSim;
/** A prose button that runs one strategy from the start. */
export const ShowMeRetry = store.ShowMe;
