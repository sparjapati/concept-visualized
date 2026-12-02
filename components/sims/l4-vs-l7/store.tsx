"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialL47State, l47Reducer } from "./state";

const store = createSimStore("L47", l47Reducer, initialL47State);

/** Shares the L4 vs L7 run between the sim and the "show me" buttons in the page's prose. */
export const L47Provider = store.Provider;
export const useL47 = store.useSim;
/** A prose button that runs a scenario through an L4 or L7 balancer. */
export const ShowMeL47 = store.ShowMe;
