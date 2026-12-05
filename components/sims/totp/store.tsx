"use client";

import { createSimStore } from "@/components/viz/sim-store";

/** The reader's clock, the phone's drift, and the server's tolerance. */
export type ClockState = {
  /** Seconds past the sim's base time (0-179). */
  elapsed: number;
  /** Seconds the phone's clock is ahead (+) or behind (-) the server's. */
  skew: number;
  /** Steps either side of the server's current step that it accepts. */
  window: number;
  /** Whether the server has already accepted this code once. */
  used: boolean;
};
export type ClockAction = { type: "set"; patch: Partial<ClockState> };

export const SKEW_MAX = 90;
export const ELAPSED_MAX = 179;

export function clockReducer(state: ClockState, action: ClockAction): ClockState {
  return { ...state, ...action.patch };
}

const store = createSimStore("TotpClock", clockReducer, (): ClockState => ({ elapsed: 7, skew: 0, window: 1, used: false }));

/** Shares the clock, skew and window between the sim and the "show me" buttons in the page's prose. */
export const ClockProvider = store.Provider;
export const useClock = store.useSim;
export const ShowMeClock = store.ShowMe;
