import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { idempotencyFrames, type ClientScenario, type IdemFrame, type ServerMode } from "@/lib/sim/idempotency";

/** One run: a client scenario against one way of handling keys. */
export type IdemVariant = { mode: ServerMode; scenario: ClientScenario };

const cache = new Map<string, IdemFrame[]>();

/** Every frame of a run, computed once. */
export function idemFrames({ mode, scenario }: IdemVariant): IdemFrame[] {
  const key = `${mode}/${scenario}`;
  let frames = cache.get(key);
  if (!frames) {
    frames = idempotencyFrames(mode, scenario);
    cache.set(key, frames);
  }
  return frames;
}

export type IdemSimState = FramePlayerState<IdemVariant>;
export const idemReducer = framePlayerReducer<IdemVariant>((v) => idemFrames(v).length - 1);
export const initialIdemState = (): IdemSimState => initialFramePlayer<IdemVariant>({ mode: "no-key", scenario: "lost-response" });
