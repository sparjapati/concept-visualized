import { describe, expect, it } from "vitest";
import {
  LOCAL_COMMIT_MS,
  NETWORK_PATHS,
  SAMPLE_REPLIES,
  classifyReply,
  stalenessWindowMs,
  writeLatencyMs,
} from "@/lib/sim/pacelc";

describe("pacelc: latency on a healthy network", () => {
  it("lists the round trips from the note's table", () => {
    expect(NETWORK_PATHS.map((p) => [p.label, p.rttLabel])).toEqual([
      ["Same availability zone", "~0.5 ms"],
      ["Cross-AZ, same region", "~1–2 ms"],
      ["Mumbai ↔ Singapore", "~60 ms"],
      ["Mumbai ↔ Virginia", "~200 ms"],
    ]);
  });

  it("EL acknowledges locally whatever the distance", () => {
    expect(writeLatencyMs("EL", [200], 2)).toBe(LOCAL_COMMIT_MS);
    expect(writeLatencyMs("EL", [0.5, 60, 200], 3)).toBe(LOCAL_COMMIT_MS);
  });

  it("EC waits for the slowest acknowledgement its quorum needs", () => {
    expect(writeLatencyMs("EC", [200], 2)).toBe(LOCAL_COMMIT_MS + 200);
    // 3 replicas, quorum of 2: local + the nearest remote.
    expect(writeLatencyMs("EC", [200, 60], 2)).toBe(LOCAL_COMMIT_MS + 60);
    expect(writeLatencyMs("EC", [200, 60], 3)).toBe(LOCAL_COMMIT_MS + 200);
    expect(writeLatencyMs("EC", [200, 60], 1)).toBe(LOCAL_COMMIT_MS);
  });

  it("rejects an impossible ack count", () => {
    expect(() => writeLatencyMs("EC", [60], 3)).toThrow(RangeError);
    expect(() => writeLatencyMs("EC", [60], 0)).toThrow(RangeError);
  });

  it("only EL leaves a staleness window: at least the one-way trip to the farthest replica", () => {
    expect(stalenessWindowMs("EC", [200, 60])).toBe(0);
    expect(stalenessWindowMs("EL", [200, 60])).toBe(100);
    expect(stalenessWindowMs("EL", [])).toBe(0);
  });
});

describe("pacelc: a partition is a timeout", () => {
  it("has the sample replies the visual shows", () => {
    expect(SAMPLE_REPLIES.map((r) => r.delayMs)).toEqual([2, 300, 4000, null]);
  });

  it("a reply within the timeout is healthy", () => {
    expect(classifyReply(300, 1000)).toEqual({ verdict: "healthy", declaredAfterMs: null });
    expect(classifyReply(1000, 1000)).toEqual({ verdict: "healthy", declaredAfterMs: null });
  });

  it("a slow but alive node past the timeout is declared partitioned: a false alarm", () => {
    expect(classifyReply(4000, 1000)).toEqual({ verdict: "false-alarm", declaredAfterMs: 1000 });
  });

  it("a real cut is only noticed once the timeout expires", () => {
    expect(classifyReply(null, 10_000)).toEqual({ verdict: "partition", declaredAfterMs: 10_000 });
    expect(classifyReply(null, 250)).toEqual({ verdict: "partition", declaredAfterMs: 250 });
  });
});
