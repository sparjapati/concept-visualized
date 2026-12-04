"use client";

import { createSimStore } from "@/components/viz/sim-store";
import type { Transport } from "@/lib/sim/websockets";

/** Which transport delivers the chat. */
export type ChatState = { transport: Transport };
export type ChatAction = { type: "set"; transport: Transport };

export function chatReducer(_state: ChatState, action: ChatAction): ChatState {
  return { transport: action.transport };
}

const store = createSimStore("WsChat", chatReducer, (): ChatState => ({ transport: "poll-10" }));

/** Shares the transport between the sim and the "show me" buttons in the page's prose. */
export const ChatProvider = store.Provider;
export const useChat = store.useSim;
export const ShowMeChat = store.ShowMe;
