"use client";

import { createSimStore } from "@/components/viz/sim-store";
import type { Attack, Mechanism } from "@/lib/sim/auth";

/** Which login mechanism, and which attack against it. */
export type AttackState = { mechanism: Mechanism; attack: Attack };
export type AttackAction = { type: "set"; mechanism?: Mechanism; attack?: Attack };

export function attackReducer(state: AttackState, action: AttackAction): AttackState {
  return { mechanism: action.mechanism ?? state.mechanism, attack: action.attack ?? state.attack };
}

const store = createSimStore("AuthAttack", attackReducer, (): AttackState => ({ mechanism: "basic", attack: "intercept" }));

/** Shares the mechanism and attack between the sim and the "show me" buttons in the page's prose. */
export const AttackProvider = store.Provider;
export const useAttack = store.useSim;
export const ShowMeAttack = store.ShowMe;
