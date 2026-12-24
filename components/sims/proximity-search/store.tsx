"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialProximityState, proximityReducer } from "./state";

const store = createSimStore("Proximity", proximityReducer, initialProximityState);

/** Shares the proximity sim between the map and the "show me" buttons in the page's prose. */
export const ProximityProvider = store.Provider;
export const useProximity = store.useSim;
/** A prose button that puts the sim into a preset rider position and settings. */
export const ShowMeProximity = store.ShowMe;
