"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { abrReducer, initialAbrState } from "./state";

const store = createSimStore("Abr", abrReducer, initialAbrState);

/** Shares the adaptive-bitrate sim between the visual and the "show me" buttons in the prose. */
export const AbrProvider = store.Provider;
export const useAbr = store.useSim;
/** A prose button that applies settings to the player sim and replays it. */
export const ShowMeAbr = store.ShowMe;
