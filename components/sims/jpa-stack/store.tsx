"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialStackState, stackReducer } from "./state";

const store = createSimStore("Stack", stackReducer, initialStackState);

/** Shares the traced call between the sim and the "show me" buttons in the page's prose. */
export const StackProvider = store.Provider;
export const useStack = store.useSim;
export const ShowMeStack = store.ShowMe;
