import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { buildRun, type Attack, type Ceremony, type Run } from "@/lib/sim/passkeys";

/** One run: a ceremony, optionally under attack. */
export type PasskeyVariant = { ceremony: Ceremony; attack: Attack };

const cache = new Map<string, Run>();

/** The whole run, computed once per variant. */
export function passkeyRun({ ceremony, attack }: PasskeyVariant): Run {
  const key = `${ceremony}/${attack}`;
  let run = cache.get(key);
  if (!run) {
    run = buildRun(ceremony, attack);
    cache.set(key, run);
  }
  return run;
}

export type PasskeySimState = FramePlayerState<PasskeyVariant>;
export const passkeyReducer = framePlayerReducer<PasskeyVariant>((v) => passkeyRun(v).steps.length - 1);
export const initialPasskeyState = (): PasskeySimState => initialFramePlayer<PasskeyVariant>({ ceremony: "login", attack: "none" });
