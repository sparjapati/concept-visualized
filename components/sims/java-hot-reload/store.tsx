"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { hotReloadReducer, initialHotReload } from "@/lib/sim/java-hot-reload";

const store = createSimStore("HotReload", hotReloadReducer, initialHotReload);

/** Shares the hot-reload sim between the visual and the "show me" buttons in the page's prose. */
export const HotReloadProvider = store.Provider;
export const useHotReload = store.useSim;
/** A prose button that applies a preset change with a preset mechanism. */
export const ShowMeHotReload = store.ShowMe;
