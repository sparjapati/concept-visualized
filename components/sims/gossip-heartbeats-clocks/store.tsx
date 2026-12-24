"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialState, reducer } from "./state";

const store = createSimStore("GossipClocks", reducer, initialState);

/** Shares the gossip / failure-detection / clocks sim between the visual and the page's "show me" buttons. */
export const GossipClocksProvider = store.Provider;
export const useGossipClocks = store.useSim;
/** A prose button that puts the sim into a preset. */
export const ShowMeGossip = store.ShowMe;
