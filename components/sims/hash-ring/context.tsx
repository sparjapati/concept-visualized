"use client";

import { createContext, useContext, useReducer, useRef, type ActionDispatch, type RefObject } from "react";
import { initialRingState, ringReducer, type RingAction, type RingState } from "./state";

type HashRingContextValue = {
  state: RingState;
  dispatch: ActionDispatch<[RingAction]>;
  /** The sim's root element, so prose "show me" buttons can scroll it into view. */
  simRef: RefObject<HTMLDivElement | null>;
};

const HashRingContext = createContext<HashRingContextValue | null>(null);

/** Shares one ring between the sim and the "show me" buttons in the page's prose. */
export function HashRingProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(ringReducer, undefined, initialRingState);
  const simRef = useRef<HTMLDivElement>(null);
  return <HashRingContext value={{ state, dispatch, simRef }}>{children}</HashRingContext>;
}

export function useHashRing(): HashRingContextValue {
  const value = useContext(HashRingContext);
  if (!value) throw new Error("useHashRing must be used inside <HashRingProvider>");
  return value;
}
