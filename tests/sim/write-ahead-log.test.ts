import { describe, expect, it } from "vitest";
import {
  CHECKPOINT_INTERVALS,
  FSYNC_MS,
  RUNS,
  START,
  TOTAL,
  TRANSFER,
  checkpointHour,
  simulateCommits,
  walFrames,
  type WalFrame,
} from "@/lib/sim/write-ahead-log";

const balances = (pages: WalFrame["disk"] | null) => Object.fromEntries((pages ?? []).map((p) => [p.id, p.balance]));
const last = (run: (typeof RUNS)[number]) => walFrames(run).at(-1)!;

describe("walFrames", () => {
  it("loses the money with no log: A debited, B never credited", () => {
    const f = last("no-log");
    expect(balances(f.memory)).toEqual({ A: START.A - TRANSFER, B: START.B });
    expect(f.outcome?.tone).toBe("failure");
    expect(walFrames("no-log")[0].log).toEqual([]);
  });

  it("keeps the acknowledged transfer through a crash with a WAL", () => {
    const frames = walFrames("wal");
    const f = frames.at(-1)!;
    expect(balances(f.memory)).toEqual({ A: START.A - TRANSFER, B: START.B + TRANSFER });
    expect(f.outcome?.tone).toBe("success");
    // The data files were never written: recovery came entirely from the log.
    expect(balances(f.disk)).toEqual({ A: START.A, B: START.B });
  });

  it("loses an acknowledged write when the ack comes before the fsync", () => {
    const frames = walFrames("ack-early");
    const acked = frames.find((f) => f.client === "ok")!;
    expect(acked.log.find((r) => r.kind === "commit")?.state).toBe("cached");
    const f = frames.at(-1)!;
    expect(f.client).toBe("ok");
    expect(balances(f.memory)).toEqual({ A: START.A, B: START.B });
    expect(f.log.filter((r) => r.state === "lost")).toHaveLength(3);
  });

  it("recovers T1 and rolls back T2 after a crash mid-transaction", () => {
    const frames = walFrames("crash-mid");
    const f = frames.at(-1)!;
    expect(balances(f.memory)).toEqual({ A: START.A - TRANSFER, B: START.B + TRANSFER });
    expect(f.memory!.reduce((s, p) => s + p.balance, 0)).toBe(TOTAL);
    expect(f.log.find((r) => r.lsn === 105)?.state).toBe("truncated");
    expect(f.log.at(-1)?.kind).toBe("undo");
    // Uncommitted data reached the data file before the crash: that is why UNDO is needed.
    const flushed = frames.find((x) => x.step === "Page B flushed early")!;
    expect(balances(flushed.disk).B).toBe(START.B + TRANSFER - 300);
  });

  it("REDO skips records a page already reflects", () => {
    const frames = walFrames("crash-mid");
    const redo = frames.find((f) => f.step === "REDO")!;
    const b = redo.memory!.find((p) => p.id === "B")!;
    expect(b.lsn).toBe(104);
  });

  it.each(["wal", "ack-early", "crash-mid"] as const)("%s never writes a data page ahead of its durable log record", (run) => {
    for (const f of walFrames(run)) {
      const durable = Math.max(...f.log.filter((r) => r.state === "durable").map((r) => r.lsn));
      for (const p of f.disk) expect(p.lsn <= 100 || p.lsn <= durable).toBe(true);
    }
  });

  it.each(["wal", "crash-mid"] as const)("%s only tells the client OK once a commit record is durable", (run) => {
    for (const f of walFrames(run).filter((x) => x.client === "ok")) {
      expect(f.log.some((r) => r.kind === "commit" && r.state === "durable")).toBe(true);
    }
  });

  it("drops a client still waiting at the crash, but not one already told OK", () => {
    expect(last("no-log").client).toBe("dropped");
    expect(last("crash-mid").client).toBe("dropped");
    expect(last("ack-early").client).toBe("ok");
    expect(last("wal").client).toBe("ok");
  });

  it.each(RUNS)("%s has no memory exactly while the machine is down", (run) => {
    for (const f of walFrames(run)) expect(f.memory === null).toBe(f.phase === "crashed");
  });
});

describe("simulateCommits", () => {
  it("one client gets one flush per commit either way", () => {
    expect(simulateCommits(1, true)).toEqual(simulateCommits(1, false));
    expect(simulateCommits(1, true).meanLatencyMs).toBe(FSYNC_MS);
  });

  it("group commit multiplies throughput without adding a queue", () => {
    const grouped = simulateCommits(50, true);
    const solo = simulateCommits(50, false);
    expect(grouped.fsyncsPerSec).toBe(1000 / FSYNC_MS);
    expect(solo.fsyncsPerSec).toBe(1000 / FSYNC_MS);
    expect(grouped.commitsPerSec).toBeGreaterThan(20 * solo.commitsPerSec);
    expect(grouped.meanLatencyMs).toBeLessThan(2 * FSYNC_MS);
    expect(solo.meanLatencyMs).toBeGreaterThan(40 * FSYNC_MS);
  });

  it("never makes a commit faster than one flush", () => {
    for (const n of [1, 10, 50]) expect(simulateCommits(n, true).meanLatencyMs).toBeGreaterThanOrEqual(FSYNC_MS);
  });
});

describe("checkpointHour", () => {
  it("writes less in total, and recovers more slowly, as checkpoints get rarer", () => {
    const hours = CHECKPOINT_INTERVALS.map((i) => checkpointHour(i, false));
    for (let i = 1; i < hours.length; i++) {
      expect(hours[i].totalGb).toBeLessThanOrEqual(hours[i - 1].totalGb);
      expect(hours[i].worstRecoverySec).toBeGreaterThan(hours[i - 1].worstRecoverySec);
    }
    expect(hours[0].totalGb).toBeGreaterThan(hours.at(-1)!.totalGb);
  });

  it("spreading keeps the total, lowers the peak and lengthens the worst recovery", () => {
    const burst = checkpointHour(15, false);
    const spread = checkpointHour(15, true);
    expect(spread.totalGb).toBeCloseTo(burst.totalGb);
    expect(spread.peakGbPerMin).toBeLessThan(burst.peakGbPerMin / 5);
    expect(spread.worstRecoverySec).toBeGreaterThan(burst.worstRecoverySec);
  });
});
