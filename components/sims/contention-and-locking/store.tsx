"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { contentionReducer, initialContentionState } from "./state";

const store = createSimStore("Contention", contentionReducer, initialContentionState);

/** Shares the seat-booking sim between the visual and the "show me" buttons in the page's prose. */
export const ContentionProvider = store.Provider;
export const useContention = store.useSim;
/** A prose button that starts the sim with preset settings. */
export const ShowMeContention = store.ShowMe;
