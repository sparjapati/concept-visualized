"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { cdnReducer, initialCdnState } from "./state";

const store = createSimStore("Cdn", cdnReducer, initialCdnState);

/** Shares the CDN sim between the visual and the "show me" buttons in the page's prose. */
export const CdnProvider = store.Provider;
export const useCdn = store.useSim;
/** A prose button that puts the sim into a preset state and plays it. */
export const ShowMeCdn = store.ShowMe;
