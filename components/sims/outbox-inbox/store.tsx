"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { initialOutboxState, outboxReducer } from "./state";

const store = createSimStore("Outbox", outboxReducer, initialOutboxState);

/** Shares the outbox → inbox step-through between the visual and the "show me" buttons in the prose. */
export const OutboxProvider = store.Provider;
export const useOutbox = store.useSim;
export const ShowMeOutbox = store.ShowMe;
