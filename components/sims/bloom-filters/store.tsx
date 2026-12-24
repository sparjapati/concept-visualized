"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { bloomReducer, initialBloomSimState } from "./state";

const store = createSimStore("Bloom", bloomReducer, () => initialBloomSimState());

/** Shares the Bloom filter sim between the visual and the "show me" buttons in the page's prose. */
export const BloomProvider = store.Provider;
export const useBloom = store.useSim;
/** A prose button that puts the sim into a preset state. */
export const ShowMeBloom = store.ShowMe;
