"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialRaceState, raceReducer } from "./state";

const store = createSimStore("RedisRace", raceReducer, initialRaceState);

/** Shares the counter run between the sim and the "show me" buttons in the page's prose. */
export const RedisRaceProvider = store.Provider;
export const useRedisRace = store.useSim;
/** A prose button that plays one run from the start. */
export const ShowMeRedisRace = store.ShowMe;
