"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialLeaseState, leaseReducer } from "./state";

const store = createSimStore("Lease", leaseReducer, initialLeaseState);

/** Shares the lease and fencing sim between the visual and the "show me" buttons in the prose. */
export const LeaseProvider = store.Provider;
export const useLease = store.useSim;
export const ShowMeLease = store.ShowMe;
