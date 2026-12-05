"use client";

import { createSimStore } from "@/components/viz/sim-store";

export const THREAD_OPTIONS = [10, 25, 50, 100, 200, 400] as const;
export const DURATION_OPTIONS = [10, 50, 100, 250, 500, 1000, 2000] as const;
export const RATE_OPTIONS = [50, 100, 250, 500, 1000, 2000] as const;
/** Share of requests that hang for 5 s, in percent. */
export const SLOW_OPTIONS = [0, 1, 2, 3, 5, 10] as const;

/** Slider positions (indices into the option lists above) plus the virtual-threads switch. */
export type LoadState = { threads: number; duration: number; rate: number; slow: number; virtual: boolean };
export type LoadAction = { type: "set"; threads?: number; duration?: number; rate?: number; slow?: number; virtual?: boolean };

export function loadReducer(state: LoadState, action: LoadAction): LoadState {
  return {
    threads: action.threads ?? state.threads,
    duration: action.duration ?? state.duration,
    rate: action.rate ?? state.rate,
    slow: action.slow ?? state.slow,
    virtual: action.virtual ?? state.virtual,
  };
}

const store = createSimStore("TomcatLoad", loadReducer, (): LoadState => ({ threads: 4, duration: 2, rate: 3, slow: 0, virtual: false }));

/** Shares the pool size, request duration and arrival rate between the sim and the "show me" buttons in the prose. */
export const LoadProvider = store.Provider;
export const useLoad = store.useSim;
export const ShowMeLoad = store.ShowMe;
