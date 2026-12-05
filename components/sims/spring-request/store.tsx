"use client";

import { createSimStore } from "@/components/viz/sim-store";
import type { AdviceMode, Fault } from "@/lib/sim/spring-request";

/** Which failure is injected, and what the app's @ControllerAdvice offers. */
export type RequestState = { fault: Fault; advice: AdviceMode };
export type RequestAction = { type: "set"; fault?: Fault; advice?: AdviceMode };

export function requestReducer(state: RequestState, action: RequestAction): RequestState {
  return { fault: action.fault ?? state.fault, advice: action.advice ?? state.advice };
}

const store = createSimStore("SpringRequest", requestReducer, (): RequestState => ({ fault: "none", advice: "specific" }));

/** Shares the injected fault and advice mode between the sim and the "show me" buttons in the prose. */
export const RequestProvider = store.Provider;
export const useRequest = store.useSim;
export const ShowMeRequest = store.ShowMe;
