"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { claimingReducer, initialClaimingState } from "./state";

const store = createSimStore("Claiming", claimingReducer, initialClaimingState);

/** Shares the work-claiming sim between the visual and the "show me" buttons in the prose. */
export const ClaimingProvider = store.Provider;
export const useClaiming = store.useSim;
export const ShowMeClaiming = store.ShowMe;
