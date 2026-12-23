"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialRunSimState, runReducer } from "./state";

const store = createSimStore("Threads", runReducer, initialRunSimState);

/** Shares the run sim between the visual and the "show me" buttons in the page's prose. */
export const ThreadsProvider = store.Provider;
export const useThreads = store.useSim;
/** A prose button that runs the sim under a preset step. */
export const ShowMeThreads = store.ShowMe;
