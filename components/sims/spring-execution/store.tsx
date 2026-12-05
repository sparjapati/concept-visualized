"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { framePlayerReducer, initialFramePlayer, type FramePlayerAction, type FramePlayerState } from "@/components/viz/frame-player";
import { DEFAULT_INPUTS, totalSteps, type Inputs } from "@/lib/sim/spring-execution";

export type ExecState = FramePlayerState<Inputs>;
export type ExecAction = FramePlayerAction<Inputs>;

const base = framePlayerReducer<Inputs>(totalSteps);

/** Frame-player reducer, except that changing an input shows the finished run (a show-me plays it from the start). */
export function execReducer(state: ExecState, action: ExecAction): ExecState {
  const next = base(state, action);
  return action.type === "setVariant" && !action.play ? { ...next, step: totalSteps(next.variant) } : next;
}

const store = createSimStore("SpringExecution", execReducer, (): ExecState => ({
  ...initialFramePlayer(DEFAULT_INPUTS),
  step: totalSteps(DEFAULT_INPUTS),
}));

/** Shares the chosen context and inputs between the sim and the "show me" buttons in the prose. */
export const ExecProvider = store.Provider;
export const useExec = store.useSim;
export const ShowMeExec = store.ShowMe;
