"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialSearchState, searchReducer } from "./state";

const store = createSimStore("Search", searchReducer, initialSearchState);

/** Shares the search sim between the visual and the "show me" buttons in the page's prose. */
export const SearchProvider = store.Provider;
export const useSearch = store.useSim;
/** A prose button that puts the sim into a preset query and settings. */
export const ShowMeSearch = store.ShowMe;
