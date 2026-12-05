"use client";

import { createSimStore } from "@/components/viz/sim-store";

export type ZipMode = "inspect" | "list" | "extract";
export type ZipVariant = "original" | "appended" | "deleted";
export type ZipDamage = "none" | "data" | "directory" | "eocd";

/** Which archive, what the reader does with it, and what has been damaged. `selected` is a region id (-1 = none). */
export type ZipState = { mode: ZipMode; variant: ZipVariant; damage: ZipDamage; target: number; selected: number };
export type ZipAction = { type: "set"; patch: Partial<ZipState> };

export function zipReducer(state: ZipState, action: ZipAction): ZipState {
  const next = { ...state, ...action.patch };
  // A different archive or damage means different regions: drop a selection that may no longer exist.
  if (action.patch.variant !== undefined && action.patch.variant !== state.variant && action.patch.selected === undefined) next.selected = -1;
  if (next.variant === "deleted" && next.target === 1) next.target = 0;
  return next;
}

const store = createSimStore("Zip", zipReducer, (): ZipState => ({ mode: "inspect", variant: "original", damage: "none", target: 0, selected: 0 }));

/** Shares the archive state between the byte map and the "show me" buttons in the prose. */
export const ZipProvider = store.Provider;
export const useZip = store.useSim;
export const ShowMeZip = store.ShowMe;

/** The DEFLATE demo's text, so the page's "show me" buttons can load examples into it. */
export type DeflateState = { text: string };
export type DeflateAction = { type: "set"; text: string };

const deflateStore = createSimStore(
  "Deflate",
  (state: DeflateState, action: DeflateAction): DeflateState => ({ ...state, text: action.text }),
  (): DeflateState => ({ text: "to be or not to be, that is the question: to be or not to be" }),
);
export const DeflateProvider = deflateStore.Provider;
export const useDeflate = deflateStore.useSim;
export const ShowMeDeflate = deflateStore.ShowMe;
