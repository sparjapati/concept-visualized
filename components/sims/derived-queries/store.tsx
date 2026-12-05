"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { PRESETS } from "@/lib/sim/derived-queries";

/** The method name being parsed. */
export type QueryState = { name: string };
export type QueryAction = { type: "set"; name: string };

export function queryReducer(_state: QueryState, action: QueryAction): QueryState {
  return { name: action.name };
}

export const initialQueryState = (): QueryState => ({ name: PRESETS[0].name });

const store = createSimStore("DerivedQuery", queryReducer, initialQueryState);

/** Shares the method name between the parser sim and the "show me" buttons in the page's prose. */
export const QueryProvider = store.Provider;
export const useQuery = store.useSim;
export const ShowMeQuery = store.ShowMe;
