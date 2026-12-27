"use client";

import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { createSimStore } from "@/components/viz/sim-store";
import { DEFAULT_VARIANT, simulate, type Variant } from "@/lib/sim/deployment";

const cache = new Map<string, ReturnType<typeof simulate>>();

/** A whole deployment run for one strategy, release and rolling setting, computed once. */
export function deploymentRun(v: Variant) {
  const key = `${v.strategy}/${v.release}/${v.rolling}`;
  let run = cache.get(key);
  if (!run) {
    run = simulate(v);
    cache.set(key, run);
  }
  return run;
}

export type DeploymentState = FramePlayerState<Variant>;
const reducer = framePlayerReducer<Variant>((v) => deploymentRun(v).frames.length - 1);
const store = createSimStore("Deployment", reducer, () => initialFramePlayer(DEFAULT_VARIANT));

/** Shares the deployment run between the main sim and the prose "show me" buttons. */
export const DeploymentProvider = store.Provider;
export const useDeployment = store.useSim;
/** A prose button that loads a strategy and release and starts the run playing. */
export const ShowDeployment = store.ShowMe;
