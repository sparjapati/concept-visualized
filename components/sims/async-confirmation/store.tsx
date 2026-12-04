"use client";

import { createSimStore } from "@/components/viz/sim-store";
import type { Channel, Situation } from "@/lib/sim/async-confirmation";

/** Which channel tells the app the result, and what the user does meanwhile. */
export type ConfirmState = { channel: Channel; situation: Situation };
export type ConfirmAction = { type: "set"; channel?: Channel; situation?: Situation };

export function confirmReducer(state: ConfirmState, action: ConfirmAction): ConfirmState {
  return { channel: action.channel ?? state.channel, situation: action.situation ?? state.situation };
}

const store = createSimStore("AsyncConfirm", confirmReducer, (): ConfirmState => ({ channel: "poll", situation: "foreground" }));

/** Shares the channel and situation between the sim and the "show me" buttons in the page's prose. */
export const ConfirmProvider = store.Provider;
export const useConfirm = store.useSim;
export const ShowMeConfirm = store.ShowMe;
