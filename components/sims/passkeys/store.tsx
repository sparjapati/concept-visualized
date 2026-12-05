"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialPasskeyState, passkeyReducer } from "./state";

const store = createSimStore("Passkey", passkeyReducer, initialPasskeyState);

/** Shares the ceremony and attack between the sim and the "show me" buttons in the page's prose. */
export const PasskeyProvider = store.Provider;
export const usePasskey = store.useSim;
export const ShowMePasskey = store.ShowMe;
