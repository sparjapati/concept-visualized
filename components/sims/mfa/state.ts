import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { buildRun, type Attack, type Method, type RecoveryPath, type Run } from "@/lib/sim/mfa";

/** One attempt: what the login asks for, the attack, and (for recovery abuse) the recovery path. */
export type MfaVariant = { method: Method; attack: Attack; recovery: RecoveryPath };

const cache = new Map<string, Run>();

/** The whole run, computed once per variant. */
export function mfaRun({ method, attack, recovery }: MfaVariant): Run {
  const key = `${method}/${attack}/${recovery}`;
  let run = cache.get(key);
  if (!run) {
    run = buildRun(method, attack, recovery);
    cache.set(key, run);
  }
  return run;
}

export type MfaSimState = FramePlayerState<MfaVariant>;
export const mfaReducer = framePlayerReducer<MfaVariant>((v) => mfaRun(v).steps.length - 1);
export const initialMfaState = (): MfaSimState => initialFramePlayer<MfaVariant>({ method: "totp", attack: "aitm", recovery: "helpdesk" });
