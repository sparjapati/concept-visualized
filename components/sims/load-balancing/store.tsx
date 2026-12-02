"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialLbSimState, lbSimReducer } from "./state";

const store = createSimStore("LoadBalancer", lbSimReducer, initialLbSimState);

/** Shares one balancer run between the fleet sim and the "show me" buttons in the page's prose. */
export const LoadBalancerProvider = store.Provider;
export const useLoadBalancer = store.useSim;
/** A prose button that puts the balancer sim into the state its paragraph describes. */
export const ShowMeButton = store.ShowMe;
