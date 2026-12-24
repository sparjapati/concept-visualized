"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialMapSimState, mapSimReducer } from "./state";

const store = createSimStore("SharedMap", mapSimReducer, initialMapSimState);

/** Shares the shared-map sim between the visual and the "show me" buttons in the prose. */
export const SharedMapProvider = store.Provider;
export const useSharedMap = store.useSim;
export const ShowMeMap = store.ShowMe;
