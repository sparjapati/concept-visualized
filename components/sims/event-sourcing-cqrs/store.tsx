"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { esReducer, initialEsState } from "./state";

const store = createSimStore("EventSourcing", esReducer, initialEsState);

/** Shares the event-sourced account sim between the visual and the "show me" buttons in the prose. */
export const EventSourcingProvider = store.Provider;
export const useEventSourcing = store.useSim;
/** A prose button that puts the sim into a preset state. */
export const ShowMeEventSourcing = store.ShowMe;
