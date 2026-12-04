"use client";

import { createSimStore } from "@/components/viz/sim-store";
import type { Op, Place } from "@/lib/sim/blob-storage";

/** Where the photos live, and which operation runs. */
export type BlobState = { place: Place; op: Op };
export type BlobAction = { type: "set"; place?: Place; op?: Op };

export function blobReducer(state: BlobState, action: BlobAction): BlobState {
  return { place: action.place ?? state.place, op: action.op ?? state.op };
}

const store = createSimStore("BlobPlacement", blobReducer, (): BlobState => ({ place: "row", op: "list" }));

/** Shares the placement and operation between the sim and the "show me" buttons in the page's prose. */
export const BlobProvider = store.Provider;
export const useBlob = store.useSim;
export const ShowMeBlob = store.ShowMe;
