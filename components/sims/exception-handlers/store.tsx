"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialConfig, type Advice, type Config } from "@/lib/sim/exception-handlers";

export type HandlersState = Config;
export type HandlersAction =
  | { type: "set"; patch: Partial<Config> }
  | { type: "advice"; slot: "a" | "b"; patch: Partial<Advice> }
  /** Replace the whole setup: what a prose "show me" button does. */
  | { type: "load"; config: Partial<Config> };

export function handlersReducer(state: HandlersState, action: HandlersAction): HandlersState {
  switch (action.type) {
    case "set":
      return { ...state, ...action.patch };
    case "advice":
      return { ...state, [action.slot]: { ...state[action.slot], ...action.patch } };
    case "load":
      return { ...initialConfig(), ...action.config };
  }
}

const store = createSimStore("ExceptionHandlers", handlersReducer, (): HandlersState => initialConfig());

/** Shares the thrown exception, where it was thrown and the app's handler setup between the sims and the prose buttons. */
export const HandlersProvider = store.Provider;
export const useHandlers = store.useSim;
export const ShowMeHandlers = store.ShowMe;
