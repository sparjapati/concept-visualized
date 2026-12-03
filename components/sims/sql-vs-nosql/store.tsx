"use client";

import { createSimStore } from "@/components/viz/sim-store";
import type { Model, Op } from "@/lib/sim/sql-vs-nosql";

/** Which shape the data is held in, and which operation runs against it. */
export type ShapesState = { model: Model; op: Op };
export type ShapesAction = { type: "set"; model?: Model; op?: Op };

export function shapesReducer(state: ShapesState, action: ShapesAction): ShapesState {
  return { model: action.model ?? state.model, op: action.op ?? state.op };
}

const store = createSimStore("SqlShapes", shapesReducer, (): ShapesState => ({ model: "sql", op: "profile" }));

/** Shares the model and operation between the sim and the "show me" buttons in the page's prose. */
export const ShapesProvider = store.Provider;
export const useShapes = store.useSim;
export const ShowMeShapes = store.ShowMe;
