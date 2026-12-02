import { describe, expect, it } from "vitest";
import { claimingFrames, claimingReducer, initialClaimingState } from "@/components/sims/work-claiming/state";
import { LEASE_PRESETS, initialLeaseState, leaseFrames, leaseReducer } from "@/components/sims/lease-fencing/state";
import { initialOutboxState, outboxFrames, outboxReducer } from "@/components/sims/outbox-inbox/state";
import { duplicateSends } from "@/lib/sim/work-claiming";
import { kafkaSends } from "@/lib/sim/lease-fencing";

describe("claiming sim state", () => {
  it("starts on FOR UPDATE, step 0, stopped", () => {
    expect(initialClaimingState()).toEqual({ variant: "for-update", step: 0, playing: false });
  });

  it("caches frames per mode and runs to the last one", () => {
    expect(claimingFrames("atomic")).toBe(claimingFrames("atomic"));
    const total = claimingFrames("skip-locked").length - 1;
    const s = claimingReducer(initialClaimingState(), { type: "setVariant", variant: "skip-locked" });
    const e = claimingReducer(s, { type: "setStep", step: 999 });
    expect(e.step).toBe(total);
    expect(duplicateSends(claimingFrames("skip-locked")[e.step]).length).toBeGreaterThan(0);
  });

  it("a show-me picks a mode and starts playing it", () => {
    const s = claimingReducer(initialClaimingState(), { type: "setVariant", variant: "atomic", play: true });
    expect(s).toEqual({ variant: "atomic", step: 0, playing: true });
  });
});

describe("lease sim state", () => {
  it("starts paused-with-fencing, step 0", () => {
    expect(initialLeaseState()).toMatchObject({ variant: { worker: "pause", fencing: true, lateSend: "acked" }, step: 0 });
  });

  it("caches frames per config, including equal configs built separately", () => {
    expect(leaseFrames({ worker: "pause", fencing: false, lateSend: "fails" })).toBe(
      leaseFrames({ worker: "pause", fencing: false, lateSend: "fails" }),
    );
  });

  it("each preset ends where its show-me says", () => {
    const endOf = (key: keyof typeof LEASE_PRESETS) => {
      const s = leaseReducer(initialLeaseState(), { type: "setVariant", variant: LEASE_PRESETS[key], play: true });
      const e = leaseReducer(s, { type: "setStep", step: 999 });
      return leaseFrames(e.variant)[e.step];
    };
    expect(kafkaSends(endOf("crash"))).toEqual(["B"]);
    expect(endOf("fenced").publishers.A.state).toBe("fenced");
    expect(endOf("unfenced").row.publishedBy).toBe("A");
    expect(endOf("unfencedReset").row.claimToken).toBe(3);
  });
});

describe("outbox sim state", () => {
  it("starts on the happy path and steps through every frame", () => {
    const s = initialOutboxState();
    expect(s.variant).toBe("happy");
    const e = outboxReducer(s, { type: "setStep", step: 999 });
    expect(e.step).toBe(outboxFrames("happy").length - 1);
  });
});
