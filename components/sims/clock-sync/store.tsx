"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { clockReducer, initialClockState } from "./state";

const store = createSimStore("ClockSync", clockReducer, initialClockState);

/** Shares the NTP exchange's settings and frame between the sim and the page's "show me" buttons. */
export const ClockSyncProvider = store.Provider;
export const useClockSync = store.useSim;
export const ShowMeClockSync = store.ShowMe;
