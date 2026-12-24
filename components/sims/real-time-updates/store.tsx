"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialUpdatesState, updatesReducer } from "./state";

const store = createSimStore("Updates", updatesReducer, initialUpdatesState);

/** Shares the real-time updates sim between the visual and the "show me" buttons in the page's prose. */
export const UpdatesProvider = store.Provider;
export const useUpdates = store.useSim;
/** A prose button that starts the sim with preset settings. */
export const ShowMeUpdates = store.ShowMe;
