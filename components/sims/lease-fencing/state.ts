import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { leaseScenario, type LeaseConfig, type LeaseFrame } from "@/lib/sim/lease-fencing";

const cache = new Map<string, LeaseFrame[]>();
const keyOf = (c: LeaseConfig) => `${c.worker}|${c.fencing}|${c.lateSend}`;

/** Every frame of one lease scenario, computed once per distinct config. */
export function leaseFrames(config: LeaseConfig): LeaseFrame[] {
  const key = keyOf(config);
  let frames = cache.get(key);
  if (!frames) {
    frames = leaseScenario(config);
    cache.set(key, frames);
  }
  return frames;
}

/** The scenarios the prose's "show me" buttons put the sim into. */
export const LEASE_PRESETS = {
  crash: { worker: "crash", fencing: true, lateSend: "acked" },
  fenced: { worker: "pause", fencing: true, lateSend: "acked" },
  unfenced: { worker: "pause", fencing: false, lateSend: "acked" },
  unfencedReset: { worker: "pause", fencing: false, lateSend: "fails" },
} as const satisfies Record<string, LeaseConfig>;

export type LeaseSimState = FramePlayerState<LeaseConfig>;
export const leaseReducer = framePlayerReducer<LeaseConfig>((c) => leaseFrames(c).length - 1);
export const initialLeaseState = (): LeaseSimState => initialFramePlayer<LeaseConfig>({ ...LEASE_PRESETS.fenced });
