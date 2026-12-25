"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialMfaState, mfaReducer } from "./state";

const store = createSimStore("Mfa", mfaReducer, initialMfaState);

/** Shares the login method, attack and recovery path between the sim and the page's "show me" buttons. */
export const MfaProvider = store.Provider;
export const useMfa = store.useSim;
export const ShowMeMfa = store.ShowMe;
