"use client";

import { createContext, useContext, useReducer, useRef, type ActionDispatch, type RefObject } from "react";
import { ShowMeButton } from "./show-me-button";

export type SimStore<S, A> = {
  state: S;
  dispatch: ActionDispatch<[A]>;
  /** The visual's root element, so prose buttons can scroll it into view. */
  simRef: RefObject<HTMLDivElement | null>;
};

/**
 * One sim's state shared between the visual and the page's prose. Call it once per sim in a
 * "use client" module and export the pieces:
 *
 *   const store = createSimStore("RateLimiter", reducer, initialState);
 *   export const RateLimiterProvider = store.Provider;   // wraps the page content
 *   export const useRateLimiter = store.useSim;          // inside the visual
 *   export const ShowMe = store.ShowMe;                  // <ShowMe action={…}>Show me: …</ShowMe>
 */
export function createSimStore<S, A>(name: string, reducer: (state: S, action: A) => S, init: () => S) {
  const Context = createContext<SimStore<S, A> | null>(null);

  function Provider({ children }: { children: React.ReactNode }) {
    const [state, dispatch] = useReducer(reducer, undefined, init);
    const simRef = useRef<HTMLDivElement>(null);
    return <Context value={{ state, dispatch, simRef }}>{children}</Context>;
  }

  function useSim(): SimStore<S, A> {
    const value = useContext(Context);
    if (!value) throw new Error(`use${name} must be used inside <${name}Provider>`);
    return value;
  }

  function ShowMe({ action, children }: { action: A; children: React.ReactNode }) {
    const { dispatch, simRef } = useSim();
    return (
      <ShowMeButton onShow={() => dispatch(action)} target={simRef}>
        {children}
      </ShowMeButton>
    );
  }

  return { Provider, useSim, ShowMe };
}
