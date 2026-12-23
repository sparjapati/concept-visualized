"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { bufferReducer, initialBufferSimState } from "./state";

const store = createSimStore("Buffer", bufferReducer, initialBufferSimState);

/** Shares the bounded-buffer sim between the visual and the "show me" buttons in the prose. */
export const BufferProvider = store.Provider;
export const useBuffer = store.useSim;
/** A prose button that puts the sim into a mode's demo and plays it. */
export const ShowMeBuffer = store.ShowMe;
