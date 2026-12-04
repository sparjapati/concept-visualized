"use client";

import { createSimStore } from "@/components/viz/sim-store";
import type { Strategy } from "@/lib/sim/scheduler";

/** Which strategy runs the timers, and how many timers there are (an index into TIMER_COUNTS). */
export type TimersState = { strategy: Strategy; countIndex: number };
export type TimersAction = { type: "set"; strategy?: Strategy; countIndex?: number };

export function timersReducer(state: TimersState, action: TimersAction): TimersState {
  return { strategy: action.strategy ?? state.strategy, countIndex: action.countIndex ?? state.countIndex };
}

const store = createSimStore("SchedulerTimers", timersReducer, (): TimersState => ({ strategy: "poll", countIndex: 1 }));

/** Shares the strategy and timer count between the sim and the "show me" buttons in the page's prose. */
export const TimersProvider = store.Provider;
export const useTimers = store.useSim;
export const ShowMeTimers = store.ShowMe;
