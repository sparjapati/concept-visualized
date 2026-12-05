"use client";

import { createSimStore } from "@/components/viz/sim-store";
import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { CALL_STEPS, loadFrames, type Setup, type Shape } from "@/lib/sim/java-execution";

/** The method-journey sim: what kind of method, how many calls (an index into CALL_STEPS), and the deopt trigger. */
export type JourneyState = { shape: Shape; callIndex: number; deopt: boolean; deoptIndex: number };
export type JourneyAction = { type: "set"; shape?: Shape; callIndex?: number; deopt?: boolean; deoptIndex?: number };

export const initialJourney = (): JourneyState => ({ shape: "plain", callIndex: CALL_STEPS.indexOf(10_000), deopt: false, deoptIndex: CALL_STEPS.indexOf(5000) });

export function journeyReducer(state: JourneyState, action: JourneyAction): JourneyState {
  return {
    shape: action.shape ?? state.shape,
    callIndex: action.callIndex ?? state.callIndex,
    deopt: action.deopt ?? state.deopt,
    deoptIndex: action.deoptIndex ?? state.deoptIndex,
  };
}

const journey = createSimStore("Journey", journeyReducer, initialJourney);
export const JourneyProvider = journey.Provider;
export const useJourney = journey.useSim;
export const ShowMeJourney = journey.ShowMe;

/** The class-loading stepper: which class is being loaded, in which setup, and where it is in the steps. */
export type LoadVariant = { name: string; setup: Setup };
export type LoadingState = FramePlayerState<LoadVariant>;

const frameCache = new Map<string, ReturnType<typeof loadFrames>>();
export function cachedLoadFrames(v: LoadVariant) {
  const key = `${v.name}|${v.setup}`;
  let frames = frameCache.get(key);
  if (!frames) {
    frames = loadFrames(v.name, v.setup);
    frameCache.set(key, frames);
  }
  return frames;
}

export const loadingReducer = framePlayerReducer<LoadVariant>((v) => cachedLoadFrames(v).length - 1);
export const initialLoading = (): LoadingState => initialFramePlayer<LoadVariant>({ name: "com.example.Demo", setup: "plain" });

const loading = createSimStore("ClassLoading", loadingReducer, initialLoading);
export const LoadingProvider = loading.Provider;
export const useLoading = loading.useSim;
export const ShowMeLoading = loading.ShowMe;
