"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialThreadsStore, threadsReducer } from "./state";

const store = createSimStore("Threads", threadsReducer, initialThreadsStore);

/** Shares the thread-state sim between the visual and the "show me" buttons in the page's prose. */
export const ThreadsProvider = store.Provider;
export const useThreads = store.useSim;
/** A prose button that loads and plays a preset scenario. */
export const ShowMeThreads = store.ShowMe;
