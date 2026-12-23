"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { cfReducer, initialCfState } from "./state";

const store = createSimStore("CfSim", cfReducer, initialCfState);

/** Shares the request-pipeline sim between the visual and the "show me" buttons in the page's prose. */
export const CfSimProvider = store.Provider;
export const useCfSim = store.useSim;
/** A prose button that puts the sim in a preset and replays it. */
export const ShowMeCf = store.ShowMe;
