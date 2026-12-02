import { describe, expect, it } from "vitest";
import {
  LEASE_SECONDS,
  PAUSE_SECONDS,
  describeLeaseLine,
  kafkaSends,
  leaseExpired,
  leaseScenario,
  type LeaseConfig,
  type LeaseFrame,
} from "@/lib/sim/lease-fencing";

const end = (frames: LeaseFrame[]) => frames[frames.length - 1];

const ALL_CONFIGS: LeaseConfig[] = (["crash", "pause"] as const).flatMap((worker) =>
  [true, false].flatMap((fencing) => (["acked", "fails"] as const).map((lateSend) => ({ worker, fencing, lateSend }))),
);

describe("leaseScenario: the shared opening", () => {
  const frames = leaseScenario({ worker: "pause", fencing: true, lateSend: "acked" });

  it("starts with row 7 PENDING and unclaimed", () => {
    expect(frames[0].row).toMatchObject({ status: "PENDING", claimedBy: null, claimToken: 0, leaseUntil: null });
    expect(frames[0].now).toBe(0);
  });

  it("A claims row 7 with token 1 and a lease measured on the database clock", () => {
    expect(frames[1].row).toMatchObject({ status: "PROCESSING", claimedBy: "A", claimToken: 1, leaseUntil: LEASE_SECONDS });
    expect(leaseExpired(frames[1])).toBe(false);
  });

  it("A's pause outlasts the lease, which expires", () => {
    expect(PAUSE_SECONDS).toBeGreaterThan(LEASE_SECONDS);
    expect(frames[2].now).toBeGreaterThan(LEASE_SECONDS);
    expect(leaseExpired(frames[2])).toBe(true);
    expect(frames[2].publishers.A.state).toBe("paused");
  });

  it("B re-claims the expired row with a higher token, publishes it and marks it PUBLISHED", () => {
    expect(frames[3].row).toMatchObject({ claimedBy: "B", claimToken: 2, status: "PROCESSING" });
    expect(leaseExpired(frames[3])).toBe(false);
    expect(kafkaSends(frames[4])).toEqual(["B"]);
    expect(frames[5].row).toMatchObject({ status: "PUBLISHED", publishedBy: "B", claimToken: 2 });
  });
});

describe("a crashed publisher", () => {
  it("is recovered by lease expiry alone: published once, no duplicate", () => {
    const frames = leaseScenario({ worker: "crash", fencing: true, lateSend: "acked" });
    expect(frames[2].publishers.A.state).toBe("crashed");
    expect(end(frames).row).toMatchObject({ status: "PUBLISHED", publishedBy: "B" });
    expect(kafkaSends(end(frames))).toEqual(["B"]);
  });

  it("ends the same whatever the fencing and late-send settings, since A never wakes up", () => {
    const a = leaseScenario({ worker: "crash", fencing: true, lateSend: "acked" });
    expect(leaseScenario({ worker: "crash", fencing: true, lateSend: "fails" })).toEqual(a);
    const b = leaseScenario({ worker: "crash", fencing: false, lateSend: "fails" });
    expect(b).toHaveLength(a.length);
    expect(end(b).row).toEqual(end(a).row);
    expect(kafkaSends(end(b))).toEqual(kafkaSends(end(a)));
  });
});

describe("a paused publisher that wakes up", () => {
  it("wakes still believing it owns row 7", () => {
    const frames = leaseScenario({ worker: "pause", fencing: true, lateSend: "acked" });
    const woke = frames.find((f) => f.publishers.A.state === "woke");
    expect(woke).toBeDefined();
    expect(woke!.publishers.A.token).toBe(1);
    expect(woke!.row.claimToken).toBe(2);
  });

  it("with fencing, its late publish still duplicates on Kafka, but its DB write updates 0 rows", () => {
    const frames = leaseScenario({ worker: "pause", fencing: true, lateSend: "acked" });
    const f = end(frames);
    expect(kafkaSends(f)).toEqual(["B", "A"]);
    expect(f.row).toMatchObject({ status: "PUBLISHED", publishedBy: "B", claimedBy: "B", claimToken: 2 });
    expect(f.publishers.A.state).toBe("fenced");
  });

  it("without fencing, its write lands and overwrites B's record of the publish", () => {
    const f = end(leaseScenario({ worker: "pause", fencing: false, lateSend: "acked" }));
    expect(kafkaSends(f)).toEqual(["B", "A"]);
    expect(f.row).toMatchObject({ status: "PUBLISHED", publishedBy: "A", claimedBy: "A" });
  });

  it("with fencing, a failed late send can't reset the row: it stays PUBLISHED, published once", () => {
    const f = end(leaseScenario({ worker: "pause", fencing: true, lateSend: "fails" }));
    expect(kafkaSends(f)).toEqual(["B"]);
    expect(f.row).toMatchObject({ status: "PUBLISHED", publishedBy: "B", attempts: 0 });
  });

  it("without fencing, a failed late send resets the row to PENDING and it gets published again", () => {
    const frames = leaseScenario({ worker: "pause", fencing: false, lateSend: "fails" });
    const reset = frames.find((f) => f.row.status === "PENDING" && f.row.attempts === 1);
    expect(reset).toBeDefined();
    const f = end(frames);
    expect(kafkaSends(f)).toEqual(["B", "B"]);
    expect(f.row).toMatchObject({ status: "PUBLISHED", claimToken: 3 });
  });
});

describe("frames and lines", () => {
  it("time never runs backwards", () => {
    for (const config of ALL_CONFIGS) {
      const frames = leaseScenario(config);
      for (let i = 1; i < frames.length; i++) expect(frames[i].now).toBeGreaterThanOrEqual(frames[i - 1].now);
    }
  });

  it("every frame after the first has a log line of at most 48 characters", () => {
    for (const config of ALL_CONFIGS) {
      const frames = leaseScenario(config);
      expect(frames[0].line).toBeNull();
      for (const f of frames.slice(1)) {
        expect(f.line).not.toBeNull();
        const text = describeLeaseLine(f.line!);
        expect(text.length, `${JSON.stringify(config)}: ${text}`).toBeLessThanOrEqual(48);
      }
    }
  });

  it("every frame has a caption short enough for the sim's fixed-height caption box (240 characters)", () => {
    for (const config of ALL_CONFIGS) {
      for (const f of leaseScenario(config)) {
        expect(f.caption.length).toBeGreaterThan(0);
        expect(f.caption.length, f.caption).toBeLessThanOrEqual(240);
      }
    }
  });
});
