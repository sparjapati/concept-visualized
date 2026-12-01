"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialSagaSimState, sagaReducer } from "./state";

const store = createSimStore("Saga", sagaReducer, initialSagaSimState);

/** Shares one saga run between the saga sim and the "show me" buttons in the page's prose. */
export const SagaProvider = store.Provider;
export const useSaga = store.useSim;
/** A prose button that puts the saga sim into the scenario its paragraph describes. */
export const ShowMeButton = store.ShowMe;
