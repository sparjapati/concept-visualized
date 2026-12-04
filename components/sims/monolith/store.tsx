"use client";

import { createSimStore } from "@/components/viz/sim-store";
import type { Arch, Situation } from "@/lib/sim/monolith-vs-microservices";

/** Which architecture runs the checkout, and in what situation. */
export type CheckoutState = { arch: Arch; situation: Situation };
export type CheckoutAction = { type: "set"; arch?: Arch; situation?: Situation };

export function checkoutReducer(state: CheckoutState, action: CheckoutAction): CheckoutState {
  return { arch: action.arch ?? state.arch, situation: action.situation ?? state.situation };
}

const store = createSimStore("MonolithCheckout", checkoutReducer, (): CheckoutState => ({ arch: "monolith", situation: "normal" }));

/** Shares the architecture and situation between the sim and the "show me" buttons in the page's prose. */
export const CheckoutProvider = store.Provider;
export const useCheckout = store.useSim;
export const ShowMeCheckout = store.ShowMe;
