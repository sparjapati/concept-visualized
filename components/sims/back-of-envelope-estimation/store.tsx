"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { estimationReducer, initialEstimationState } from "./state";

const store = createSimStore("Estimation", estimationReducer, initialEstimationState);

/** Shares the estimation calculator between the visual and the "show me" buttons in the page's prose. */
export const EstimationProvider = store.Provider;
export const useEstimation = store.useSim;
/** A prose button that loads a worked example or an availability chain into the sim. */
export const ShowMeEstimation = store.ShowMe;
