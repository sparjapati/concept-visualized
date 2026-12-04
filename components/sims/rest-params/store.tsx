"use client";

import { createSimStore } from "@/components/viz/sim-store";
import type { Intent, Style } from "@/lib/sim/rest-params";

/** What the client wants, and where the value goes. */
export type UrlState = { intent: Intent; style: Style };
export type UrlAction = { type: "set"; intent?: Intent; style?: Style };

export function urlReducer(state: UrlState, action: UrlAction): UrlState {
  return { intent: action.intent ?? state.intent, style: action.style ?? state.style };
}

const store = createSimStore("RestUrl", urlReducer, (): UrlState => ({ intent: "one", style: "path" }));

/** Shares the intent and style between the sim and the "show me" buttons in the page's prose. */
export const UrlProvider = store.Provider;
export const useUrl = store.useSim;
export const ShowMeUrl = store.ShowMe;
