"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { cachingReducer, initialCachingState } from "./state";

const store = createSimStore("Caching", cachingReducer, initialCachingState);

/** Shares the cache-pattern run between the sim and the "show me" buttons in the page's prose. */
export const CachingProvider = store.Provider;
export const useCaching = store.useSim;
/** A prose button that runs one caching pattern from the start. */
export const ShowMeCaching = store.ShowMe;
