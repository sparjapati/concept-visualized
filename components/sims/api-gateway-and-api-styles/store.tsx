"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { apiReducer, initialApiState } from "./state";

const store = createSimStore("Api", apiReducer, initialApiState);

/** Shares the API gateway sim between the visual and the "show me" buttons in the page's prose. */
export const ApiProvider = store.Provider;
export const useApi = store.useSim;
/** A prose button that loads a path, style and request into the sim and plays it. */
export const ShowMeApi = store.ShowMe;
