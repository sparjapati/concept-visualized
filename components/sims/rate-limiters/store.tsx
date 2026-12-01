"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialLimiterState, limiterReducer } from "./state";

const store = createSimStore("RateLimiter", limiterReducer, initialLimiterState);

/** Shares one request stream between the limiter sim and the "show me" buttons in the page's prose. */
export const RateLimiterProvider = store.Provider;
export const useRateLimiter = store.useSim;
/** A prose button that puts the limiter sim into the state its paragraph describes. */
export const ShowMeButton = store.ShowMe;
