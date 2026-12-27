"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { DEFAULT_CLIP } from "@/lib/sim/music-recognition";
import { musicReducer } from "./state";

const store = createSimStore("Music", musicReducer, () => DEFAULT_CLIP);

/** Shares the fingerprint matcher between the visual, the prose's "show me" buttons and the side charts. */
export const MusicProvider = store.Provider;
export const useMusic = store.useSim;
/** A prose button that puts the matcher into a preset state. */
export const ShowMeMusic = store.ShowMe;
